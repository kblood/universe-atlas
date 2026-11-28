import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { addVerticalConnector, dockCraft, generateCompactCraftDesign, generateFreighterDesign, serializeShipDesign } from '../src/ship-lab/design.ts';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'Ship Lab to SpaceshipLab blueprint walkthrough', capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const reachLandingEnvelope = async () => {
    const scene = page.locator('#landing-scene-host canvas');
    await scene.waitFor();
    assert.equal(await scene.getAttribute('data-ship-approach-scene'), 'true', 'the hangar approach is a live 3D scene');
    await page.locator('#approach-camera-mode').click();
    assert.equal(await page.locator('#approach-camera-mode').getAttribute('data-mode'), 'chase', 'the approach supports a chase camera');
    await page.locator('#approach-camera-mode').click();
    for (let step = 0; step < 80; step++) {
      const state = await scene.evaluate(canvas => Object.fromEntries(['rangeM', 'lateralM', 'closingSpeedMps', 'lateralSpeedMps', 'headingDeg', 'targetHeadingDeg'].map(key => [key, Number(canvas.dataset[key])] )));
      const { rangeM: range, lateralM, closingSpeedMps: speed, lateralSpeedMps, headingDeg, targetHeadingDeg } = state;
      const positionAndSpeedReady = Math.abs(range) <= 0.5 && Math.abs(lateralM) <= 0.5 && Math.abs(speed) <= 0.25 && Math.abs(lateralSpeedMps) <= 0.25;
      if (positionAndSpeedReady && Math.abs(headingDeg-targetHeadingDeg) <= 5) return;
      if (Math.abs(headingDeg-targetHeadingDeg) > 5 && Math.abs(range) < 18) {
        await page.keyboard.down('s');
        await page.waitForTimeout(200);
        await page.keyboard.up('s');
        continue;
      }
      if (Math.abs(headingDeg-targetHeadingDeg) > 5) {
        const turnKey = headingDeg > targetHeadingDeg ? 'q' : 'e';
        await page.keyboard.down(turnKey);
        await page.waitForTimeout(200);
        await page.keyboard.up(turnKey);
        continue;
      }
      const rangeClosing = Math.abs(range) <= 0.5 ? 0 : Math.sign(range) * Math.min(6, Math.sqrt(10 * Math.max(0, Math.abs(range) - 0.2)));
      const lateralTarget = Math.abs(lateralM) <= 0.5 ? 0 : -Math.sign(lateralM) * Math.min(3, Math.sqrt(5 * Math.max(0, Math.abs(lateralM) - 0.2)));
      const yaw = headingDeg * Math.PI / 180;
      const forwardTarget = rangeClosing * Math.cos(yaw) + lateralTarget * Math.sin(yaw);
      const strafeTarget = rangeClosing * Math.sin(yaw) + lateralTarget * Math.cos(yaw);
      const drive = (current, target, positive, negative) => current < target - 0.12 ? positive : current > target + 0.12 ? negative : null;
      const keys = [drive(speed, forwardTarget, 'w', 's'), drive(lateralSpeedMps, strafeTarget, 'd', 'a')].filter(Boolean);
      for (const key of keys) await page.keyboard.down(key);
      await page.waitForTimeout(200);
      for (const key of keys) await page.keyboard.up(key);
    }
    const finalRange = Number(await scene.getAttribute('data-range-m'));
    const finalSpeed = Number(await scene.getAttribute('data-closing-speed-mps'));
    assert.ok(Math.abs(finalRange) <= 0.5 && Math.abs(finalSpeed) <= 0.25,
      `feedback-controlled approach reaches the tested landing envelope (${finalRange} m, ${finalSpeed} m/s)`);
  };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('ship-lab.html', base).href, { waitUntil: 'domcontentloaded' });
  if (new URL(base).port === '4190') assert.equal(await page.title(), 'Ship Lab', 'standalone output uses independent Ship Lab branding');
  await page.locator('#plan-summary').waitFor();
  await page.locator('#add-deck').click();
  assert.match(await page.locator('#module-status').textContent(),
    /Deck 2 added.*connect each populated deck.*adjacent pressure hatches.*for walk mode/,
    'deck authoring explains the hatch path required for connected multi-deck walking');
  await page.locator('#deck-select').selectOption('0');
  await page.locator('#craft-blueprint-file').setInputFiles({
    name: 'compact-custom-craft.json', mimeType: 'application/json',
    buffer: Buffer.from(serializeShipDesign(generateCompactCraftDesign('NEEDLE-CUSTOM'))),
  });
  await page.waitForFunction(() => {
    const status=document.querySelector('#craft-blueprint-status')?.textContent ?? '';
    const name=document.querySelector('#craft-name')?.value ?? '';
    return name==='Small craft · NEEDLE-CUSTOM'
      && (/Authored interior loaded: Small craft · NEEDLE-CUSTOM/.test(status)||/Custom physical interior imported: \d+ × \d+ m inside/.test(status));
  });
  await reachLandingEnvelope();
  const authoredHeight = await page.locator('#craft-height').inputValue();
  await page.locator('#craft-height').fill('1');
  assert.equal(await page.locator('#dock-craft').isDisabled(), true, 'authored interiors that exceed the current craft envelope are rejected before landing');
  assert.match(await page.locator('#approach-guidance').textContent(), /Landing held:.*(interior|height)/i);
  await page.locator('#craft-height').fill(authoredHeight);
  assert.equal(await page.locator('#dock-craft').isDisabled(), false, 'correcting an authored craft revalidates its pending blueprint immediately');
  await page.locator('#dock-craft').click();
  await page.getByText('Small craft · NEEDLE-CUSTOM', { exact: true }).waitFor();
  await page.locator('#clear-craft-blueprint').click();
  await page.locator('#craft-style').selectOption('shuttle');
  await page.locator('#craft-name').fill('Needle shuttle');
  await page.locator('#craft-width').fill('12');
  await page.locator('#craft-length').fill('6');
  await reachLandingEnvelope();
  assert.equal(await page.locator('#landing-scene-host canvas').getAttribute('data-target-heading-deg'), '-90.000', 'a rotated-only fit exposes its quarter-turn berth orientation');
  await page.locator('#dock-craft').click();
  await page.getByText('Needle shuttle', { exact: true }).waitFor();
  await page.locator('[data-board="craft-1"]').click();
  await page.waitForURL(url => url.pathname.endsWith('/spaceship-lab.html') && url.searchParams.get('shipBlueprint') === '1' && url.searchParams.get('returnToShipLab') === '1', { timeout: 30000 });
  await page.locator('#room-name').waitFor({ state: 'visible' });
  assert.match(await page.locator('#ship-name').textContent(), /Small craft · NEEDLE-CUSTOM/, 'boarding opens the imported custom craft by its authored name');
  assert.equal(await page.locator('#deck-map button').count(), 4, 'the child craft retains its four authored interior compartments');
  assert.match(await page.locator('#layout-summary').textContent(), /4 COMPARTMENTS/, 'the custom craft boots with its own walkable ship systems layout');
  await page.locator('header a.back').click();
  await page.waitForURL(url => url.pathname.endsWith('/ship-lab.html') && url.searchParams.get('restoreCarrier') === '1', { timeout: 30000 });
  await page.locator('#plan-summary').waitFor();
  assert.equal(await page.locator('[data-board]').count(), 2, 'returning from the child restores the freighter and both docked craft');
  await page.getByText('Small craft · NEEDLE-CUSTOM', { exact: true }).waitFor();
  await page.getByText('Needle shuttle', { exact: true }).waitFor();
  await page.locator('#walk-blueprint').click();
  await page.waitForURL(url => url.pathname.endsWith('/spaceship-lab.html') && url.searchParams.get('shipBlueprint') === '1', { timeout: 30000 });
  await page.locator('#room-name').waitFor({ state: 'visible' });

  assert.match(await page.locator('#ship-name').textContent(), /Wayfarer/);
  assert.equal(await page.locator('#deck-map button').count(), 10, 'all freighter modules load as selectable walk-through compartments');
  assert.match(await page.locator('#layout-summary').textContent(), /10 COMPARTMENTS · \d+ BULKHEADS/);
  assert.match(await page.locator('#notice').textContent(), /2 docked craft (are included, but the 3D preview is unavailable|models are visible in the Vehicle hangar)/);
  assert.equal(await page.locator('#layout-summary').getAttribute('data-docked-craft-count'), '2', 'the walk-through imports both landed craft into its layout');
  const canvas = page.locator('#viewport canvas');
  if (await canvas.count()) {
    assert.equal(await canvas.getAttribute('data-docked-craft-count'), '2', 'the 3D cutaway builds both landed shuttle models');
    assert.equal(await canvas.getAttribute('data-boarding-access-marker-count'), '8', 'each craft has four deterministic approach markers');
    assert.equal(await canvas.getAttribute('data-boarding-access-markers-visible'), 'false', 'boarding markers stay hidden in cutaway');
  }
  const boardingButtons = page.locator('[data-board-craft]');
  assert.equal(await boardingButtons.count(), 2, 'each docked craft has its own boarding action');
  assert.equal(await boardingButtons.nth(0).isDisabled(), true, 'a remote crew member cannot board a craft from the bridge');
  await page.locator('#walk').click();
  assert.equal(await canvas.getAttribute('data-boarding-access-markers-visible'), 'true', 'walking mode shows the per-craft hangar markers');
  assert.equal(await page.evaluate(() => sessionStorage.getItem('universe-atlas-ship-lab-blueprint-v1')), null, 'the one-time handoff is consumed after import');
  assert.equal(await page.locator('#copy-layout-link').isDisabled(), true, 'a seed link cannot falsely claim to reproduce an imported custom layout');
  assert.deepEqual(errors, [], 'the Ship Lab handoff and SpaceshipLab boot without page errors');

  const existingCraft = { id: 'craft-1', name: 'Restored Midge', widthM: 6, lengthM: 12, heightM: 4, massT: 48 };
  const importedCarrier = dockCraft(generateFreighterDesign('IMPORTED-CARRIER'), existingCraft);
  await page.goto(new URL('ship-lab.html', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('#import-design').setInputFiles({
    name: 'imported-carrier.json', mimeType: 'application/json',
    buffer: Buffer.from(serializeShipDesign(importedCarrier)),
  });
  await page.waitForFunction(() => /^Loaded .* module, per-deck connection, vertical-shaft and docking checks passed\./.test(document.querySelector('#file-status')?.textContent ?? ''));
  await reachLandingEnvelope();
  await page.locator('#craft-width').fill('18');
  await page.locator('#craft-length').fill('18');
  assert.equal(await page.locator('#dock-craft').isDisabled(), true, 'an oversized craft cannot land or pass through the freighter hull');
  assert.match(await page.locator('#approach-guidance').textContent(), /Landing held:.*No free hangar slot.*100 t/);
  assert.equal(await page.locator('[data-board]').count(), 1, 'preflight does not add a craft to the imported carrier');
  await page.locator('#craft-width').fill('6');
  await page.locator('#craft-length').fill('12');
  for (const [field, invalid, valid] of [['height', '99', '4'], ['mass', '101', '48']]) {
    await page.locator(`#craft-${field}`).fill(invalid);
    assert.equal(await page.locator('#dock-craft').isDisabled(), true, `out-of-envelope ${field} is rejected before landing`);
    assert.match(await page.locator('#approach-guidance').textContent(), /Landing held:.*100 t/);
    await page.locator(`#craft-${field}`).fill(valid);
  }
  await page.locator('#craft-style').selectOption('custom');
  await page.locator('#craft-engines').fill('0');
  assert.equal(await page.locator('#dock-craft').isDisabled(), true, 'invalid custom craft equipment is rejected before landing');
  await page.locator('#craft-engines').fill('2');
  assert.equal(await page.locator('#dock-craft').isDisabled(), false, 'correcting all craft fields releases landing without repeating the approach');
  await page.locator('#dock-craft').click();
  assert.equal(await page.locator('[data-board="craft-2"]').count(), 1, 'rejected preflights preserve the next ID, then a craft can be added after importing a carrier that contains craft-1');

  const restoredCarrier = dockCraft(generateFreighterDesign('RESTORED-CARRIER'), existingCraft);
  await page.evaluate(payload => sessionStorage.setItem('universe-atlas-ship-lab-carrier-return-v1', payload), serializeShipDesign(restoredCarrier));
  await page.goto(new URL('ship-lab.html?restoreCarrier=1', base).href, { waitUntil: 'domcontentloaded' });
  await reachLandingEnvelope();
  await page.locator('#dock-craft').click();
  assert.equal(await page.locator('[data-board="craft-2"]').count(), 1, 'a craft can be added after restoring a carrier that already contains craft-1');

  let multiDeck = generateFreighterDesign('STACKED-SYSTEMS-WALKTHROUGH');
  multiDeck.modules.push(...multiDeck.modules.map(module => ({
    ...module,
    id: `upper-${module.id}`,
    kind: module.kind === 'bridge' || module.kind === 'engineering' ? 'corridor' : module.kind,
    deck: 1,
  })));
  multiDeck = addVerticalConnector(multiDeck, 'bridge', 'upper-bridge');
  await page.goto(new URL('ship-lab.html', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('#import-design').setInputFiles({
    name: 'stacked-freighter.json', mimeType: 'application/json', buffer: Buffer.from(serializeShipDesign(multiDeck)),
  });
  await page.waitForFunction(() => /^Loaded .* module, per-deck connection, vertical-shaft and docking checks passed\./.test(document.querySelector('#file-status')?.textContent ?? ''));
  await page.locator('#walk-blueprint').click();
  await page.waitForURL(url => url.pathname.endsWith('/spaceship-lab.html') && url.searchParams.get('shipBlueprint') === '1');
  await page.locator('#room-name').waitFor({ state: 'visible' });
  const stackedCanvas = page.locator('#viewport canvas');
  assert.equal(await stackedCanvas.getAttribute('data-deck-count'), '2', 'the multi-deck cutaway renders a two-deck stack');
  assert.equal(await stackedCanvas.getAttribute('data-walking-supported'), 'true', 'a valid shaft path enables walking across the two populated decks');
  assert.equal(await page.locator('#walk').isDisabled(), false, 'connected multi-deck layouts can enter walk mode');
  const upperRoom = page.locator('#deck-map button[aria-label^="Deck 2,"]').first();
  await upperRoom.click();
  assert.match(await page.locator('#room-name').textContent(), /upper-/i, 'upper-deck compartments remain selectable by their deck-labeled map entries');
  assert.match(await page.locator('#notice').textContent(), /Loaded .* from Ship Lab.*craft model.*visible/i);
  assert.deepEqual(errors, [], 'import, restore and subsequent docking have no page errors');
  console.log(JSON.stringify({ ok: true, modules: 20, decks: 2, landedCraft: 2, handedOff: true, handoffConsumed: true, importedDocking: true, restoredDocking: true, upperDeckSelectable: true, connectedDeckWalkEnabled: true, pageErrors: errors.length }));
} finally {
  await browser?.close();
  await lock.release();
}
