import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Animal Lab Composer import recovery', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}animal-lab/creature-lab.html?mode=composer`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__creatureLab?.ready, undefined, { timeout: 90000 });

  const originalState = await page.evaluate(() => window.__creatureLab.specimenState);
  const stableState = state => {
    const { time, ...rest } = state;
    return rest;
  };
  assert.equal(originalState.mode, 'composer');
  assert.ok(originalState.recipe, 'the running Composer exposes its complete current recipe');
  assert.ok((await page.evaluate(() => window.__creatureLab.renderer.calls)) > 0, 'Animal Lab renders before import');

  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(Blob.prototype, 'text');
    if (!descriptor) throw new Error('Blob.text is unavailable in this browser');
    window.__oversizedAnimalImportWasRead = false;
    Object.defineProperty(Blob.prototype, 'text', { ...descriptor, value: function () {
      window.__oversizedAnimalImportWasRead = true;
      return descriptor.value.call(this);
    } });
    window.__restoreOversizedAnimalImportRead = () => Object.defineProperty(Blob.prototype, 'text', descriptor);
  });
  await page.locator('#import-file').setInputFiles({
    name: 'oversized-animal.json',
    mimeType: 'application/json',
    buffer: Buffer.alloc(2 * 1024 * 1024 + 1, 0x20),
  });
  await page.waitForFunction(() => document.querySelector('#import-status')?.textContent.includes('exceeds 2 MiB'));
  assert.equal(await page.evaluate(() => window.__oversizedAnimalImportWasRead), false,
    'an oversize file is rejected before Blob.text reads its contents');
  assert.equal(await page.locator('#import-file').inputValue(), '', 'an oversize file selection is cleared for retry');
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(originalState),
    'an oversize file does not replace the applied Composer state');
  assert.equal(await page.evaluate(() => window.__creatureLab.ready), true,
    'oversize rejection keeps the live preview available');
  assert.ok((await page.evaluate(() => window.__creatureLab.renderer.calls)) > 0);
  await page.evaluate(() => window.__restoreOversizedAnimalImportRead());

  await page.evaluate(() => {
    const prototype = Blob.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'text');
    Object.defineProperty(prototype, 'text', { ...descriptor, value: function () {
      if (this instanceof File && this.name === 'unreadable-animal.json') {
        return Promise.reject(new Error('Controlled Animal Lab file read failure'));
      }
      return descriptor.value.call(this);
    } });
    window.__restoreAnimalLabFileRead = () => Object.defineProperty(prototype, 'text', descriptor);
  });
  await page.locator('#import-file').setInputFiles({
    name: 'unreadable-animal.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"state":{}}'),
  });
  await page.waitForFunction(() => document.querySelector('#import-status')?.textContent.includes('Controlled Animal Lab file read failure'));
  assert.equal(await page.locator('#import-file').inputValue(), '', 'a rejected file read clears the selection for retry');
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(originalState),
    'a rejected file read does not replace the applied composer state');
  assert.equal(await page.evaluate(() => window.__creatureLab.ready), true, 'a rejected file read keeps the live preview available');
  await page.evaluate(() => window.__restoreAnimalLabFileRead());

  const acceptedState = { ...originalState, composerSeed: `${originalState.composerSeed}-accepted-import` };
  await page.locator('#import-file').setInputFiles({
    name: 'accepted-animal-lab.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state: acceptedState })),
  });
  await page.waitForFunction(expected => {
    if (!window.__creatureLab?.ready) return false;
    const { time, ...state } = window.__creatureLab.specimenState;
    return JSON.stringify(state) === expected;
  }, JSON.stringify(stableState(acceptedState)), { timeout: 90000 });
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(acceptedState),
    'a valid import replaces the previously applied animal before the malformed replacement check');
  const acceptedRendererCalls = await page.evaluate(() => window.__creatureLab.renderer.calls);
  assert.ok(acceptedRendererCalls > 0, 'the accepted replacement renders before the next import attempt');
  const acceptedSpecimenUrl = await page.evaluate(() => window.__creatureLab.specimenUrl);
  assert.equal(new URL(acceptedSpecimenUrl).searchParams.get('composerSeed'), acceptedState.composerSeed,
    'the share URL identifies the newly imported specimen');
  await page.goto(acceptedSpecimenUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(expected => {
    if (!window.__creatureLab?.ready) return false;
    const { time, ...state } = window.__creatureLab.specimenState;
    return JSON.stringify(state) === expected;
  }, JSON.stringify(stableState(acceptedState)), { timeout: 90000 });
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(acceptedState),
    'opening the imported specimen URL in a fresh document restores the exact accepted Composer state');
  assert.ok((await page.evaluate(() => window.__creatureLab.renderer.calls)) > 0,
    'the restored imported specimen has a live rendered preview');

  await page.locator('#import-file').setInputFiles({
    name: 'invalid-animal.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ notState: true })),
  });
  await page.waitForFunction(() => document.querySelector('#import-status')?.textContent.startsWith('Import failed:'));
  assert.equal(await page.locator('#import-file').inputValue(), '', 'a rejected file selection is cleared for retry');
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(acceptedState),
    'a malformed file does not replace the prior successful import');
  assert.equal(await page.evaluate(() => window.__creatureLab.ready), true, 'failed import keeps the live preview available');
  assert.ok((await page.evaluate(() => window.__creatureLab.renderer.calls)) > 0);

  await page.locator('#import-file').setInputFiles({
    name: 'valid-animal-lab.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ state: originalState })),
  });
  await page.waitForFunction(expected => {
    if (!window.__creatureLab?.ready) return false;
    const { time, ...state } = window.__creatureLab.specimenState;
    return JSON.stringify(state) === expected;
  }, JSON.stringify(stableState(originalState)), { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__creatureLab.mode), 'composer');
  assert.equal(await page.evaluate(() => window.__creatureLab.error), null);
  assert.deepEqual(stableState(await page.evaluate(() => window.__creatureLab.specimenState)), stableState(originalState));
  assert.ok((await page.evaluate(() => window.__creatureLab.renderer.calls)) > 0,
    'a corrected Lab JSON import returns with the Composer preview rendered');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, oversizedFileRejectedBeforeRead: true, fileReadFailurePreservedAppliedAnimal: true,
    acceptedImportUrlRoundtrip: true, validImportThenMalformedPreservedPriorImport: true, retryImportRestoredComposer: true }));
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
