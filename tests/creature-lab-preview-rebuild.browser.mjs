import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Creature Lab preview rebuild', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}creature-lab.html?mode=anatomy`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__creatureLab?.ready && !window.__creatureLab.error, undefined, { timeout: 90000 });

  const species = await page.locator('#species option').evaluateAll(options => options.map(option => option.value));
  assert.ok(species.length > 1, 'the selected biosphere offers another species for the rebuild check');
  const selectedBefore = await page.evaluate(() => window.__creatureLab.selectedSpeciesId);
  const nextSpecies = species.find(id => id !== selectedBefore);
  assert.ok(nextSpecies);

  await page.evaluate(next => {
    const canvas = HTMLCanvasElement.prototype;
    window.__creatureLabOriginalToBlob = canvas.toBlob;
    window.__creatureLabPendingPngEncodes = [];
    canvas.toBlob = function (callback, ...args) {
      window.__creatureLabPendingPngEncodes.push(() => callback(new Blob(['stale preview'], { type: 'image/png' })));
    };
    document.querySelector('#save-preview').click();
    const select = document.querySelector('#species');
    select.value = next;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }, nextSpecies);

  await page.waitForFunction(() => window.__creatureLab?.ready && document.querySelector('#preview-export-status')?.textContent.includes('selected specimen or view changed'), undefined, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__creatureLab.selectedSpeciesId), nextSpecies);
  assert.equal(await page.locator('#save-preview').isEnabled(), true, 'cancelled capture releases the save control after the replacement preview is ready');
  assert.equal(await page.evaluate(() => window.__creatureLabPendingPngEncodes.length), 0, 'the old species frame never reaches PNG encoding');

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = callback => callback(null);
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status')?.textContent.includes('could not encode this frame'));
  assert.equal(await page.locator('#save-preview').isEnabled(), true, 'a null PNG encode releases the save control for retry');
  assert.match(await page.locator('#preview-export-status').textContent(), /could not encode this frame.*Try saving again/);

  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__creatureLabOriginalToBlob; });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-preview').click(),
  ]);
  assert.match(download.suggestedFilename(), /^creature-lab-anatomy-.+\.png$/);
  assert.match(await page.locator('#preview-export-status').textContent(), /Download requested · Preview PNG/);

  await page.evaluate(() => {
    window.__creatureLabContextLossCallbacks = [];
    window.__creatureLabContextLossUrls = [];
    const createObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => {
      window.__creatureLabContextLossUrls.push(blob);
      return createObjectURL(blob);
    };
    HTMLCanvasElement.prototype.toBlob = callback => window.__creatureLabContextLossCallbacks.push(callback);
    document.querySelector('#save-preview').click();
  });
  await page.waitForFunction(() => document.querySelector('#preview-export-status')?.textContent.includes('Encoding PNG')
    && window.__creatureLabContextLossCallbacks.length === 1, undefined, { timeout: 15000 });
  await page.evaluate(() => {
    const canvas = document.querySelector('#viewport canvas');
    const context = canvas?.getContext('webgl2') || canvas?.getContext('webgl');
    const extension = context?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context is unavailable');
    window.__creatureLabContextLost = new Promise(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
    window.__creatureLabContextLossExtension = extension;
    extension.loseContext();
  });
  await page.evaluate(() => window.__creatureLabContextLost);
  assert.equal(await page.evaluate(() => window.__creatureLab.renderer.previewState), 'unavailable',
    'WebGL loss marks the preview unavailable while PNG encoding is pending');
  assert.equal(await page.locator('#save-preview').isDisabled(), true,
    'WebGL loss cancels the pending capture and disables another preview save');
  const contextLossStatus = await page.locator('#preview-export-status').textContent();
  assert.match(contextLossStatus, /WebGL context was lost/);
  await page.evaluate(() => window.__creatureLabContextLossCallbacks[0](new Blob(['stale context PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__creatureLabContextLossUrls.length), 0,
    'a late PNG encoder callback after WebGL loss cannot create a download URL');
  assert.equal(await page.locator('#preview-export-status').textContent(), contextLossStatus,
    'a stale encoder callback cannot overwrite context-loss feedback');

  await page.locator('#species').selectOption(selectedBefore);
  await page.waitForFunction(expected => window.__creatureLab?.ready
    && window.__creatureLab.selectedSpeciesId === expected
    && window.__creatureLab.individuals[0]?.speciesId === expected
    && window.__creatureLab.renderer.previewState === 'unavailable', selectedBefore, { timeout: 90000 });
  assert.equal(await page.locator('#save-preview').isDisabled(), true,
    'a successful specimen rebuild during WebGL loss does not make PNG capture available');

  await page.evaluate(() => window.__creatureLabContextLossExtension.restoreContext());
  await page.waitForFunction(() => window.__creatureLab.renderer.previewState === 'available'
    && !document.querySelector('#save-preview').disabled, undefined, { timeout: 30000 });
  assert.equal(await page.evaluate(() => window.__creatureLab.individuals[0]?.speciesId), selectedBefore,
    'WebGL restoration displays the specimen selected while the context was lost');
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob(['restored context PNG'], { type: 'image/png' })); });
  const [restoredDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-preview').click(),
  ]);
  assert.match(restoredDownload.suggestedFilename(), /^creature-lab-anatomy-.+\.png$/);
  assert.equal(await page.evaluate(() => window.__creatureLabContextLossUrls.length), 1,
    'a fresh save after restoration creates exactly one download URL');
  assert.match(await page.locator('#preview-export-status').textContent(), /Download requested · Preview PNG/);
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__creatureLabOriginalToBlob; });

  await page.evaluate(() => {
    window.__creatureLabOriginalSetTimeout = window.setTimeout;
    window.__creatureLabOriginalClearTimeout = window.clearTimeout;
    const nativeSetTimeout = window.setTimeout.bind(window);
    const nativeClearTimeout = window.clearTimeout.bind(window);
    window.__creatureLabTimeoutCallbacks = [];
    window.__creatureLabTimeoutCleared = [];
    window.__creatureLabTimeoutEncodes = [];
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 15000) return nativeSetTimeout(callback, delay, ...args);
      const entry = { callback, args, handle: nativeSetTimeout(() => {}, delay), fired: false };
      window.__creatureLabTimeoutCallbacks.push(entry);
      return entry.handle;
    };
    window.clearTimeout = handle => {
      window.__creatureLabTimeoutCleared.push(handle);
      return nativeClearTimeout(handle);
    };
    const createObjectURL = URL.createObjectURL.bind(URL);
    window.__creatureLabTimeoutUrls = [];
    URL.createObjectURL = blob => {
      window.__creatureLabTimeoutUrls.push(blob);
      return createObjectURL(blob);
    };
    HTMLCanvasElement.prototype.toBlob = callback => window.__creatureLabTimeoutEncodes.push(callback);
    document.querySelector('#save-preview').click();
  });
  await page.waitForFunction(() => document.querySelector('#preview-export-status')?.textContent.includes('Encoding PNG')
    && window.__creatureLabTimeoutCallbacks.length === 1
    && window.__creatureLabTimeoutEncodes.length === 1, undefined, { timeout: 15000 });
  await page.evaluate(() => {
    const entry = window.__creatureLabTimeoutCallbacks[0];
    entry.fired = true;
    entry.callback(...entry.args);
  });
  const timeoutStatus = 'Preview PNG timed out after 15 seconds. Try saving again.';
  assert.equal(await page.locator('#preview-export-status').textContent(), timeoutStatus,
    'the PNG encoding deadline tells the user what failed and how to retry');
  assert.equal(await page.locator('#save-preview').isEnabled(), true,
    'the PNG timeout releases the save control');
  assert.equal(await page.evaluate(() => {
    const entry = window.__creatureLabTimeoutCallbacks[0];
    return window.__creatureLabTimeoutCleared.includes(entry.handle);
  }), true, 'the fired encoding deadline is cleared');
  await page.evaluate(() => window.__creatureLabTimeoutEncodes[0](new Blob(['late timeout PNG'], { type: 'image/png' })));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(() => window.__creatureLabTimeoutUrls.length), 0,
    'a late encoder callback after timeout cannot create a download URL');
  assert.equal(await page.locator('#preview-export-status').textContent(), timeoutStatus,
    'a stale encoder callback cannot replace timeout feedback');

  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob(['retry PNG'], { type: 'image/png' })); });
  const [retryDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-preview').click(),
  ]);
  assert.match(retryDownload.suggestedFilename(), /^creature-lab-anatomy-.+\.png$/);
  assert.equal(await page.evaluate(() => window.__creatureLabTimeoutUrls.length), 1,
    'a successful retry creates one download URL after the stale callback was ignored');
  assert.match(await page.locator('#preview-export-status').textContent(), /Download requested · Preview PNG/);
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = () => { throw new Error('controlled synchronous PNG encode failure'); }; });
  await page.locator('#save-preview').click();
  const syncEncodeFailure = 'Preview PNG failed: controlled synchronous PNG encode failure. Try saving again.';
  assert.equal(await page.locator('#preview-export-status').textContent(), syncEncodeFailure,
    'a synchronous canvas encoder exception is reported with a retry action');
  assert.equal(await page.locator('#save-preview').isEnabled(), true,
    'a synchronous canvas encoder exception releases the save control');
  assert.equal(await page.evaluate(() => window.__creatureLabTimeoutUrls.length), 1,
    'a synchronous canvas encoder exception cannot create a download URL');
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = callback => callback(new Blob(['sync throw retry PNG'], { type: 'image/png' })); });
  const [syncThrowRetryDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-preview').click(),
  ]);
  assert.match(syncThrowRetryDownload.suggestedFilename(), /^creature-lab-anatomy-.+\.png$/);
  assert.equal(await page.evaluate(() => window.__creatureLabTimeoutUrls.length), 2,
    'a successful retry after a synchronous encoder exception creates exactly one additional download URL');
  assert.match(await page.locator('#preview-export-status').textContent(), /Download requested · Preview PNG/);
  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = window.__creatureLabOriginalToBlob;
    window.setTimeout = window.__creatureLabOriginalSetTimeout ?? window.setTimeout;
    window.clearTimeout = window.__creatureLabOriginalClearTimeout ?? window.clearTimeout;
  });

  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, pendingCaptureCancelledOnRebuild: true,
    nullPngEncodeRemainsRetryable: true, replacementPreviewCanBeSaved: true,
    contextLossCancelsPendingCapture: true, staleContextEncodeCannotDownload: true,
    restoredPreviewCanBeSaved: true, pngTimeoutReleasesSaveControl: true,
    staleTimeoutEncodeCannotDownload: true, pngTimeoutRetrySucceeds: true,
    syncToBlobExceptionReleasesSaveControl: true, syncToBlobRetrySucceeds: true }));
  await context.close();
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
