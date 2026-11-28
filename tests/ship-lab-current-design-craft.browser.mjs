import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { generateCustomDesign, serializeShipDesign } from '../src/ship-lab/design.ts';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'Ship Lab current custom plan to carried craft', capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('ship-lab.html', base).href, { waitUntil: 'domcontentloaded' });
  await page.locator('#plan-summary').waitFor();

  const slowBlueprint = generateCustomDesign('IMPORT-SLOW'); slowBlueprint.name = 'Slow blueprint';
  const latestBlueprint = generateCustomDesign('IMPORT-LATEST'); latestBlueprint.name = 'Latest blueprint';
  await page.evaluate(() => {
    window.__shipLabImportReads = new Map();
    window.__shipLabOriginalFileText = File.prototype.text;
    File.prototype.text = function () {
      return new Promise(resolve => window.__shipLabImportReads.set(this.name, resolve));
    };
  });
  const importInput = page.locator('#import-design');
  await importInput.setInputFiles({ name: 'slow-blueprint.json', mimeType: 'application/json', buffer: Buffer.from('deferred') });
  await page.waitForFunction(() => window.__shipLabImportReads?.has('slow-blueprint.json'));
  await importInput.setInputFiles({ name: 'latest-blueprint.json', mimeType: 'application/json', buffer: Buffer.from('deferred') });
  await page.waitForFunction(() => window.__shipLabImportReads?.has('latest-blueprint.json'));
  await page.evaluate(text => window.__shipLabImportReads.get('latest-blueprint.json')(text), serializeShipDesign(latestBlueprint));
  await page.waitForFunction(() => document.querySelector('#file-status')?.textContent?.startsWith('Loaded Latest blueprint;'));
  const latestStatus = await page.locator('#file-status').textContent();
  await page.evaluate(() => window.__shipLabImportReads.get('slow-blueprint.json')('invalid JSON from superseded request'));
  await page.waitForTimeout(20);
  assert.equal(await page.locator('#ship-name').inputValue(), 'Latest blueprint',
    'a late failure from an older file selection cannot replace the latest imported design');
  assert.equal(await page.locator('#file-status').textContent(), latestStatus,
    'a superseded failure cannot replace feedback for the latest successful import');
  await page.evaluate(() => {
    File.prototype.text = window.__shipLabOriginalFileText;
    delete window.__shipLabOriginalFileText;
    delete window.__shipLabImportReads;
  });

  const beforeRejectedImport = {
    name: await page.locator('#ship-name').inputValue(),
    seed: await page.locator('#seed').inputValue(),
    template: await page.locator('#template').inputValue(),
    summary: await page.locator('#plan-summary').textContent(),
    plan: await page.locator('.plan-shell').innerHTML(),
  };
  await importInput.setInputFiles({ name: 'invalid-blueprint.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 999 })) });
  await page.waitForFunction(() => document.querySelector('#file-status')?.textContent
    ?.startsWith('Blueprint was not applied:'));
  assert.match(await page.locator('#file-status').textContent(), /current design remains unchanged/);
  assert.deepEqual({
    name: await page.locator('#ship-name').inputValue(),
    seed: await page.locator('#seed').inputValue(),
    template: await page.locator('#template').inputValue(),
    summary: await page.locator('#plan-summary').textContent(),
    plan: await page.locator('.plan-shell').innerHTML(),
  }, beforeRejectedImport, 'a rejected latest blueprint preserves the full applied design and visible plan');
  assert.equal(await importInput.inputValue(), '', 'a rejected import clears the file input for a same-file retry');

  await page.locator('#template').selectOption('small-craft');
  await page.locator('#seed').fill('NEEDLE-DIRECT');
  await page.locator('#ship-name').fill('Small craft · NEEDLE-DIRECT');
  await page.locator('#build-form button[type="submit"]').click();
  await page.locator('#craft-style').selectOption('custom');
  await page.locator('#craft-hull-shape').selectOption('delta');
  await page.locator('#use-current-design-as-craft').click();
  assert.match(await page.locator('#craft-blueprint-status').textContent(), /Current custom plan selected as craft interior: Small craft · NEEDLE-DIRECT/);
  assert.equal(await page.locator('#craft-height').inputValue(), '3.9', 'the carried interior keeps its own envelope while no carrier is selected');

  await page.locator('#template').selectOption('freighter');
  await page.locator('#seed').fill('WAYFARER-DIRECT');
  await page.locator('#ship-name').fill('Wayfarer · WAYFARER-DIRECT');
  await page.locator('#build-form button[type="submit"]').click();
  assert.match(await page.locator('#craft-blueprint-status').textContent(), /Current custom plan selected as craft interior: Small craft · NEEDLE-DIRECT/);
  assert.equal(await page.locator('#craft-height').inputValue(), '3.9');
  assert.equal(await page.locator('#landing-scene-host canvas').getAttribute('data-ship-approach-scene'), 'true');

  const canvas = page.locator('#landing-scene-host canvas');
  for (let step = 0; step < 80; step++) {
    const state = await canvas.evaluate(node => Object.fromEntries(['rangeM', 'lateralM', 'closingSpeedMps', 'lateralSpeedMps', 'headingDeg', 'targetHeadingDeg'].map(key => [key, Number(node.dataset[key])])));
    const { rangeM, lateralM, closingSpeedMps, lateralSpeedMps, headingDeg, targetHeadingDeg } = state;
    const ready = Math.abs(rangeM) <= 0.5 && Math.abs(lateralM) <= 0.5 && Math.abs(closingSpeedMps) <= 0.25
      && Math.abs(lateralSpeedMps) <= 0.25 && Math.abs(headingDeg - targetHeadingDeg) <= 5;
    if (ready) break;
    const positionAndSpeedReady = Math.abs(rangeM) <= 0.5 && Math.abs(lateralM) <= 0.5 && Math.abs(closingSpeedMps) <= 0.25 && Math.abs(lateralSpeedMps) <= 0.25;
    if (positionAndSpeedReady) {
      await page.keyboard.down(headingDeg > targetHeadingDeg ? 'q' : 'e');
      await page.waitForTimeout(200);
      await page.keyboard.up(headingDeg > targetHeadingDeg ? 'q' : 'e');
      continue;
    }
    const target = Math.abs(rangeM) <= 0.5 ? 0 : Math.sign(rangeM) * Math.min(6, Math.sqrt(10 * Math.max(0, Math.abs(rangeM) - 0.2)));
    const key = Math.abs(target) < 0.01 ? (Math.abs(closingSpeedMps) > 0.1 ? 'x' : null)
      : closingSpeedMps * target < 0 ? (target < 0 ? 's' : 'w')
        : Math.abs(closingSpeedMps) > Math.abs(target) + 0.12 ? 'x'
          : Math.abs(closingSpeedMps) < Math.abs(target) - 0.12 ? (target < 0 ? 's' : 'w') : null;
    if (key) await page.keyboard.down(key);
    await page.waitForTimeout(200);
    if (key) await page.keyboard.up(key);
  }
  assert.equal(await page.locator('#dock-craft').isDisabled(), false,
    `${await page.locator('#approach-guidance').textContent()} · ${await page.locator('#approach-readout').textContent()}`);
  await page.locator('#dock-craft').click();
  await page.getByText('Small craft · NEEDLE-DIRECT', { exact: true }).waitFor();
  await page.locator('[data-board="craft-1"]').click();
  await page.waitForURL(url => url.pathname.endsWith('/spaceship-lab.html') && url.searchParams.get('returnToShipLab') === '1', { timeout: 30000 });
  await page.locator('#room-name').waitFor({ state: 'visible' });
  assert.match(await page.locator('#ship-name').textContent(), /Small craft · NEEDLE-DIRECT/);
  assert.equal(await page.locator('#deck-map button').count(), 4, 'the craft carries its four authored walkable rooms');
  const firstVisitHull = await page.evaluate(() => {
    const carrier = JSON.parse(sessionStorage.getItem('universe-atlas-ship-lab-carrier-return-v1'));
    return carrier.dockedCraft.find(craft => craft.id === 'craft-1')?.customization?.hullShape;
  });
  assert.equal(firstVisitHull, 'delta', 'boarding stores the chosen outer hull shape with the carrier blueprint');
  await page.locator('header a.back').click();
  await page.waitForURL(url => url.pathname.endsWith('/ship-lab.html') && url.searchParams.get('restoreCarrier') === '1', { timeout: 30000 });
  assert.equal(await page.locator('[data-board="craft-1"]').count(), 1, 'the freighter and occupied berth return intact');
  await page.locator('[data-board="craft-1"]').click();
  await page.waitForURL(url => url.pathname.endsWith('/spaceship-lab.html') && url.searchParams.get('returnToShipLab') === '1', { timeout: 30000 });
  await page.locator('#room-name').waitFor({ state: 'visible' });
  const reboardedHull = await page.evaluate(() => {
    const carrier = JSON.parse(sessionStorage.getItem('universe-atlas-ship-lab-carrier-return-v1'));
    return carrier.dockedCraft.find(craft => craft.id === 'craft-1')?.customization?.hullShape;
  });
  assert.equal(reboardedHull, 'delta', 'the selected hull shape remains in the carrier blueprint after return and reboarding');
  await page.locator('header a.back').click();
  await page.waitForURL(url => url.pathname.endsWith('/ship-lab.html') && url.searchParams.get('restoreCarrier') === '1', { timeout: 30000 });
  assert.equal(await page.locator('[data-board="craft-1"]').count(), 1, 'the reboarded craft returns to its original berth');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ok: true, directPlan: true, landedCraft: true, hullShape: 'delta', boardedInteriorRooms: 4, returnedToCarrier: true, reboarded: true, pageErrors: errors.length }));
} finally {
  await browser?.close();
  await lock.release();
}
