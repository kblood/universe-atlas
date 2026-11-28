import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { dockCraft, generateFreighterDesign } from '../src/ship-lab/design.ts';
import { shipDesignToWalkableLayout } from '../src/spaceship-lab/blueprint.ts';
import { dockedCraftBoardingAccess } from '../src/spaceship-lab/boarding-access.ts';
import { createShipState } from '../src/spaceship-lab/simulation.ts';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'SpaceshipLab live hangar boarding safety', capture: false, timeoutMs: 30000 });
let browser;
const seed = 'boarding-safety-ui-regression';
const design = dockCraft(generateFreighterDesign(seed), {
  id: 'craft-0', name: 'Safety test shuttle', widthM: 6, lengthM: 12, heightM: 4, massT: 48,
});
const { layout } = shipDesignToWalkableLayout(design);
const craft = layout.dockedCraft[0];
const access = dockedCraftBoardingAccess(layout, craft.id);
assert.ok(access, 'the imported craft has a validated hangar boarding point');

function checkpoint(fire) {
  const ship = createShipState(layout);
  ship.rooms.get(access.roomId).fire = fire;
  const point = access.points[0];
  return {
    format: 'universe-atlas-spaceship-lab-checkpoint', formatVersion: 2,
    layout: { version: layout.version, seed: layout.seed },
    ship: { ...ship, rooms: [...ship.rooms].map(([id, room]) => ({ id, ...room })),
      doors: [...ship.doors].map(([id, state]) => ({ id, ...state })) },
    player: { x: point.x, z: point.z, yaw: Math.PI, pitch: 0 }, crewHealth: 100, selected: access.roomId,
  };
}

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(payload => sessionStorage.setItem('universe-atlas-ship-lab-blueprint-v1', payload), JSON.stringify(design));
  const url = new URL('spaceship-lab.html?shipBlueprint=1', base);
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.locator('#layout-summary').waitFor();
  const board = page.locator(`[data-board-craft="${craft.id}"]`);
  await board.waitFor();
  await page.locator('#pause').click();

  const loadCheckpoint = async (payload, name) => {
    await page.locator('#load-checkpoint-file').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)),
    });
    await page.waitForFunction(() => /Checkpoint file (loaded|rejected)/.test(
      document.querySelector('#checkpoint-file-status')?.textContent ?? ''));
    assert.match(await page.locator('#checkpoint-file-status').innerText(),
      /Checkpoint file loaded into the saved slot/, `the ${name} fixture must be accepted before restore`);
    await page.locator('#restore-checkpoint').click();
  };

  await loadCheckpoint(checkpoint(0.5), 'unsafe-hangar.json');
  assert.equal(await board.isDisabled(), true, 'a crew member beside the craft cannot board through an active hangar fire');
  assert.match(await board.getAttribute('title'), /Extinguish the hangar fire/);
  assert.match(await page.locator(`[id="${await board.getAttribute('aria-describedby').then(value => value.split(' ')[1])}"]`).innerText(), /Extinguish the hangar fire/,
    'the visible boarding help explains the live safety block');

  await loadCheckpoint(checkpoint(0), 'safe-hangar.json');
  await page.waitForFunction(id => {
    const button = document.querySelector(`[data-board-craft="${CSS.escape(id)}"]`);
    return button instanceof HTMLButtonElement && !button.disabled;
  }, craft.id);
  assert.equal(await board.isDisabled(), false, 'the same boarding point becomes available when the hangar is safe');
  assert.match(await board.getAttribute('title'), /Board this craft/);
  assert.deepEqual(errors, [], 'live boarding-safety feedback produces no browser errors');
  console.log(JSON.stringify({ ok: true, checks: ['unsafeHangarBlocksBoarding', 'visibleReasonTracksLiveSafety', 'safeHangarRestoresBoarding'], errors: errors.length }));
} finally {
  await browser?.close();
  await lock.release();
}
