import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/biome-lab.html';
const lock = await acquireGpuLock({ owner: 'Biome Lab preview PNG applied-change cancellation', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { callbacks: [], created: [], revoked: [], heldTimers: [], clearedTimers: [], immediateNext: false, immediateBlob: null };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      if (state.immediateNext) { state.immediateNext = false; callback(state.immediateBlob); return; }
      state.callbacks.push(callback);
    };
    URL.createObjectURL = blob => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
    window.setTimeout = (callback, delay, ...args) => {
      if (delay === 1000) {
        const timer = set(() => {}, 60000);
        state.heldTimers.push(timer);
        return timer;
      }
      return set(callback, delay, ...args);
    };
    window.clearTimeout = timer => { state.clearedTimers.push(timer); return clear(timer); };
    Object.defineProperty(window, '__biomePngAppliedChangeTest', { value: state });
  });

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biomeLab?.ready === true, undefined, { timeout: 180000 });
  const save = page.locator('#save-preview');
  await page.waitForFunction(() => !document.querySelector('#save-preview').disabled);

  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngAppliedChangeTest.callbacks.length === 1);
  assert.equal(await save.isDisabled(), true, 'a pending encoder holds the preview save control');

  await page.locator('#overhead-view').click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent
    === 'Named view changed. Save a new PNG for this view.' && !document.querySelector('#save-preview').disabled);
  const updatedCamera = await page.evaluate(() => window.__biomeLab.camera);
  assert.ok(updatedCamera.position[1] > 100, 'the applied named view changed before the stale callback is released');
  const [width, height] = await page.locator('canvas').evaluate(canvas => [canvas.width, canvas.height]);

  const downloadPromise = page.waitForEvent('download');
  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngAppliedChangeTest.callbacks.length === 2);
  assert.equal(await save.isDisabled(), true, 'the retry owns a fresh pending request');

  await page.evaluate(() => window.__biomePngAppliedChangeTest.callbacks[0](new Blob(['stale PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__biomePngAppliedChangeTest.created.length), 0,
    'the superseded callback cannot create a download URL');
  assert.equal(await page.locator('#preview-export-status').textContent(), 'Preparing preview PNG…',
    'the superseded callback cannot replace the retry status');
  assert.equal(await save.isDisabled(), true, 'the superseded callback cannot release the current request control');

  await page.evaluate(() => window.__biomePngAppliedChangeTest.callbacks[1](new Blob(['current PNG'], { type: 'image/png' })));
  const download = await downloadPromise;
  const digest = await page.evaluate(() => window.__biomeLab.digest);
  assert.equal(download.suggestedFilename(), `biome-preview-${digest}-${width}x${height}.png`);
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent.startsWith('Saved preview'));
  assert.equal(await save.isEnabled(), true, 'the successful fresh callback releases the save control');

  const cameraBeforePan = await page.evaluate(() => window.__biomeLab.camera);
  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngAppliedChangeTest.callbacks.length === 3);
  const canvasBounds = await page.locator('canvas').boundingBox();
  assert.ok(canvasBounds, 'the Biome preview canvas is available for a user pan');
  const panStartX = canvasBounds.x + canvasBounds.width * .5, panStartY = canvasBounds.y + canvasBounds.height * .5;
  await page.mouse.move(panStartX, panStartY);
  await page.mouse.down();
  await page.mouse.move(panStartX + 72, panStartY + 36, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(250);
  const panDiagnostics = await page.evaluate(({x, y}) => ({
    status: document.querySelector('#preview-export-status').textContent,
    camera: window.__biomeLab.camera,
    hit: document.elementFromPoint(x, y)?.tagName,
    canvasRect: document.querySelector('canvas').getBoundingClientRect().toJSON(),
  }), {x: panStartX + 36, y: panStartY + 18});
  assert.equal(panDiagnostics.status, 'Camera changed. Save a new PNG when the view is settled.',
    `a real pointer pan should invalidate the PNG request: ${JSON.stringify(panDiagnostics)}`);
  assert.equal(await save.isEnabled(), true, 'panning cancels the pending PNG and re-enables Save');
  const cameraAfterPan = await page.evaluate(() => window.__biomeLab.camera);
  assert.notDeepEqual(cameraAfterPan.position, cameraBeforePan.position, 'the real pointer drag changed the applied camera pose');
  await page.evaluate(() => window.__biomePngAppliedChangeTest.callbacks[2](new Blob(['panned stale PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__biomePngAppliedChangeTest.created.length), 1,
    'the stale callback after panning cannot create an additional download URL');
  assert.equal(await page.locator('#preview-export-status').textContent(), 'Camera changed. Save a new PNG when the view is settled.',
    'the stale callback preserves camera-change feedback');
  await page.waitForFunction(() => {
    const current = window.__biomeLab.camera;
    const prior = window.__biomeStableCamera;
    const delta = prior ? Math.max(...current.position.map((value, index) => Math.abs(value - prior.position[index])),
      ...current.target.map((value, index) => Math.abs(value - prior.target[index]))) : Infinity;
    if (delta < 1e-4) window.__biomeStableCameraFrames++;
    else window.__biomeStableCameraFrames = 0;
    window.__biomeStableCamera = current;
    return window.__biomeStableCameraFrames >= 3;
  }, undefined, { timeout: 10000 });

  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngAppliedChangeTest.callbacks.length === 4);
  const appliedReplayIdentity = await page.evaluate(() => ({
    href: location.href,
    config: window.__biomeLab.config,
    digest: window.__biomeLab.digest,
  }));
  await page.evaluate(() => {
    const canvas = document.querySelector('canvas');
    const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
    const extension = context?.getExtension('WEBGL_lose_context');
    if (!extension) throw new Error('WEBGL_lose_context is unavailable');
    window.__biomePendingContextLoss = new Promise(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
    window.__biomeContextLossExtension = extension;
    extension.loseContext();
  });
  await page.evaluate(() => window.__biomePendingContextLoss);
  assert.equal(await page.evaluate(() => window.__biomeLab.renderer.previewState), 'unavailable',
    'context loss marks the renderer unavailable while the PNG is pending');
  assert.match(await page.locator('#preview-export-status').textContent(), /^Preview PNG unavailable while WebGL is lost\./);
  const contextLossStatus = await page.locator('#preview-export-status').textContent();
  assert.equal(await save.isDisabled(), true, 'context loss cancels the encoder and disables preview saving');
  await page.evaluate(() => window.__biomePngAppliedChangeTest.callbacks[3](new Blob(['lost-context PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__biomePngAppliedChangeTest.created.length), 1,
    'a late encoder callback after context loss cannot create another download URL');
  assert.equal(await page.locator('#preview-export-status').textContent(), contextLossStatus,
    'the stale callback cannot replace context-loss feedback');

  await page.evaluate(() => window.__biomeContextLossExtension.restoreContext());
  await page.waitForFunction(() => window.__biomeLab.renderer.previewState === 'available'
    && window.__biomeLab.renderer.fresh && !document.querySelector('#save-preview').disabled, undefined, { timeout: 30000 });
  await page.waitForFunction(() => {
    const current = window.__biomeLab.camera;
    const prior = window.__biomeStableCamera;
    const delta = prior ? Math.max(...current.position.map((value, index) => Math.abs(value - prior.position[index])),
      ...current.target.map((value, index) => Math.abs(value - prior.target[index]))) : Infinity;
    if (delta < 1e-4) window.__biomeStableCameraFrames++;
    else window.__biomeStableCameraFrames = 0;
    window.__biomeStableCamera = current;
    return window.__biomeStableCameraFrames >= 3;
  }, undefined, { timeout: 10000 });
  const restoredReplayIdentity = await page.evaluate(() => ({
    href: location.href,
    config: window.__biomeLab.config,
    digest: window.__biomeLab.digest,
  }));
  assert.deepEqual(restoredReplayIdentity, appliedReplayIdentity,
    'context recovery and the stale PNG callback preserve the exact applied patch and replay URL');
  const restoredDownloadPromise = page.waitForEvent('download');
  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngAppliedChangeTest.callbacks.length === 5);
  await page.evaluate(() => window.__biomePngAppliedChangeTest.callbacks[4](new Blob(['restored PNG'], { type: 'image/png' })));
  const restoredDownload = await restoredDownloadPromise;
  assert.match(restoredDownload.suggestedFilename(), /^biome-preview-.*x.*\.png$/);
  await page.waitForFunction(() => {
    const status = document.querySelector('#preview-export-status')?.textContent ?? '';
    return status.startsWith('Saved preview') || status === 'Camera changed. Save a new PNG when the view is settled.';
  });

  await page.waitForFunction(() => {
    const current = window.__biomeLab.camera;
    const prior = window.__biomeStableCamera;
    const delta = prior ? Math.max(...current.position.map((value, index) => Math.abs(value - prior.position[index])),
      ...current.target.map((value, index) => Math.abs(value - prior.target[index]))) : Infinity;
    if (delta < 1e-4) window.__biomeStableCameraFrames++;
    else window.__biomeStableCameraFrames = 0;
    window.__biomeStableCamera = current;
    return window.__biomeStableCameraFrames >= 3;
  }, undefined, { timeout: 10000 });
  const beforeNullEncode = await page.evaluate(() => ({
    status: document.querySelector('#preview-export-status').textContent,
    saveDisabled: document.querySelector('#save-preview').disabled,
    renderer: window.__biomeLab.renderer,
  }));
  assert.equal(beforeNullEncode.saveDisabled, false, JSON.stringify(beforeNullEncode));
  await page.evaluate(() => { window.__biomePngAppliedChangeTest.immediateNext = true; window.__biomePngAppliedChangeTest.immediateBlob = null; });
  await save.click();
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent.startsWith('Could not save preview PNG:'), undefined, { timeout: 10000 });
  assert.equal(await page.locator('#preview-export-status').textContent(),
    'Could not save preview PNG: The browser did not produce a PNG image.');
  assert.equal(await save.isEnabled(), true, 'a null encoder result releases the save control for retry');
  assert.equal(await page.evaluate(() => window.__biomePngAppliedChangeTest.created.length), 2,
    'a null encoder result never creates an object URL');
  await page.evaluate(() => {
    window.__biomePngAppliedChangeTest.immediateNext = true;
    window.__biomePngAppliedChangeTest.immediateBlob = new Blob(['null-result retry PNG'], { type: 'image/png' });
  });
  const nullRetryPromise = page.waitForEvent('download');
  await save.click();
  const nullRetry = await nullRetryPromise;
  assert.match(nullRetry.suggestedFilename(), /^biome-preview-.*x.*\.png$/);
  await page.waitForFunction(() => !document.querySelector('#save-preview').disabled);
  assert.doesNotMatch(await page.locator('#preview-export-status').textContent(), /Could not save preview PNG: The browser did not produce a PNG image/,
    'a successful retry clears the null-encoder failure feedback');

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const cleanup = await page.evaluate(() => ({
    created: [...window.__biomePngAppliedChangeTest.created],
    revoked: [...window.__biomePngAppliedChangeTest.revoked],
    heldTimers: [...window.__biomePngAppliedChangeTest.heldTimers],
    clearedTimers: [...window.__biomePngAppliedChangeTest.clearedTimers],
  }));
  assert.deepEqual(cleanup.revoked, cleanup.created, 'pagehide releases the successful retry URL');
  assert.equal(cleanup.heldTimers.length, 3, 'each successful retry has a deferred URL cleanup timer');
  assert.ok(cleanup.heldTimers.every(timer => cleanup.clearedTimers.includes(timer)), 'pagehide clears the deferred URL cleanup timer');
  assert.deepEqual(pageErrors, []);

  await page.close();
  const timeoutPage = await browser.newPage();
  const timeoutPageErrors = [];
  timeoutPage.on('pageerror', error => timeoutPageErrors.push(error.message));
  await timeoutPage.addInitScript(() => {
    const state = { callbacks: [], created: [], revoked: [], deadlines: [], cleared: [], immediate: false };
    const nativeSet = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window);
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    HTMLCanvasElement.prototype.toBlob = callback => {
      if (state.immediate) { state.immediate = false; callback(new Blob(['timeout retry PNG'], { type: 'image/png' })); }
      else state.callbacks.push(callback);
    };
    URL.createObjectURL = blob => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
    window.setTimeout = (callback, delay, ...args) => {
      if (delay === 15000) {
        const timer = nativeSet(() => {}, 60000);
        state.deadlines.push({ callback, args, timer });
        return timer;
      }
      return nativeSet(callback, delay, ...args);
    };
    window.clearTimeout = timer => { state.cleared.push(timer); return nativeClear(timer); };
    Object.defineProperty(window, '__biomePngTimeoutTest', { value: state });
  });
  await timeoutPage.goto(base, { waitUntil: 'networkidle' });
  await timeoutPage.waitForFunction(() => window.__biomeLab?.ready === true && !document.querySelector('#save-preview').disabled,
    undefined, { timeout: 180000 });
  await timeoutPage.evaluate(() => {
    const state = window.__biomePngTimeoutTest;
    document.querySelector('#save-preview').click();
    const deadline = state.deadlines[0];
    const status = document.querySelector('#preview-export-status').textContent;
    if (!deadline || state.callbacks.length !== 1 || status !== 'Preparing preview PNG…') {
      throw new Error(`PNG timeout fixture did not start an encoding request: ${JSON.stringify({status, callbacks: state.callbacks.length, deadlines: state.deadlines.length})}`);
    }
    deadline.callback(...deadline.args);
  });
  const timeoutStatus = 'Could not save preview PNG: PNG encoding timed out after 15 seconds. Try saving again.';
  assert.equal(await timeoutPage.locator('#preview-export-status').textContent(), timeoutStatus,
    'the stalled encoder reports the specific PNG timeout and retry guidance');
  assert.equal(await timeoutPage.locator('#save-preview').isEnabled(), true, 'the PNG timeout releases the save control');
  assert.equal(await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.cleared.includes(window.__biomePngTimeoutTest.deadlines[0].timer)), true,
    'the fired encoding deadline is cleared');
  await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.callbacks[0](new Blob(['late timeout PNG'], { type: 'image/png' })));
  await timeoutPage.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.created.length), 0,
    'a late encoder callback after timeout cannot create a download URL');
  assert.equal(await timeoutPage.locator('#preview-export-status').textContent(), timeoutStatus,
    'a stale encoder callback cannot replace timeout feedback');
  await timeoutPage.evaluate(() => { window.__biomePngTimeoutTest.immediate = true; });
  const [timeoutRetry] = await Promise.all([
    timeoutPage.waitForEvent('download'),
    timeoutPage.locator('#save-preview').click(),
  ]);
  assert.match(timeoutRetry.suggestedFilename(), /^biome-preview-.*x.*\.png$/);
  assert.equal(await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.created.length), 1,
    'a successful retry creates one URL after the stale callback was ignored');
  assert.match(await timeoutPage.locator('#preview-export-status').textContent(), /^Saved preview/);
  await timeoutPage.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.deepEqual(await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.revoked),
    await timeoutPage.evaluate(() => window.__biomePngTimeoutTest.created), 'pagehide releases the timeout-retry URL');
  assert.deepEqual(timeoutPageErrors, []);

  await timeoutPage.close();
  const patchPage = await browser.newPage();
  const patchPageErrors = [];
  patchPage.on('pageerror', error => patchPageErrors.push(error.message));
  await patchPage.addInitScript(() => {
    const state = { callbacks: [], created: [], revoked: [] };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    HTMLCanvasElement.prototype.toBlob = callback => state.callbacks.push(callback);
    URL.createObjectURL = blob => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
    Object.defineProperty(window, '__biomePngPatchChangeTest', { value: state });
  });
  await patchPage.goto(base, { waitUntil: 'networkidle' });
  await patchPage.waitForFunction(() => window.__biomeLab?.ready === true
    && window.__biomeLab.renderer.fresh && !document.querySelector('#save-preview').disabled,
  undefined, { timeout: 180000 });
  const patchSave = patchPage.locator('#save-preview');
  const oldPatchDigest = await patchPage.evaluate(() => window.__biomeLab.digest);
  await patchSave.click();
  await patchPage.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngPatchChangeTest.callbacks.length === 1);
  await patchPage.locator('#biome-seed').fill('biome-pending-png-patch-replacement');
  await patchPage.locator('#regenerate').click();
  await patchPage.waitForFunction(digest => window.__biomeLab?.ready === true
    && window.__biomeLab.digest !== digest && window.__biomeLab.renderer.fresh
    && !document.querySelector('#save-preview').disabled, oldPatchDigest, { timeout: 180000 });
  const patchFeedback = await patchPage.locator('#preview-export-status').textContent();
  assert.match(patchFeedback, /Patch regeneration started|Save a new PNG/,
    'applying a new patch retires the prior preview export request');
  await patchPage.evaluate(() => window.__biomePngPatchChangeTest.callbacks[0](new Blob(['old patch PNG'], { type: 'image/png' })));
  assert.equal(await patchPage.evaluate(() => window.__biomePngPatchChangeTest.created.length), 0,
    'the old patch encoder callback cannot create a download after replacement');
  assert.equal(await patchPage.locator('#preview-export-status').textContent(), patchFeedback,
    'the stale callback cannot replace feedback for the newly applied patch');
  const newPatchDigest = await patchPage.evaluate(() => window.__biomeLab.digest);
  const [patchWidth, patchHeight] = await patchPage.locator('canvas').evaluate(canvas => [canvas.width, canvas.height]);
  const patchDownloadPromise = patchPage.waitForEvent('download');
  await patchSave.click();
  await patchPage.waitForFunction(() => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
    && window.__biomePngPatchChangeTest.callbacks.length === 2);
  await patchPage.evaluate(() => window.__biomePngPatchChangeTest.callbacks[1](new Blob(['new patch PNG'], { type: 'image/png' })));
  const patchDownload = await patchDownloadPromise;
  assert.equal(patchDownload.suggestedFilename(), `biome-preview-${newPatchDigest}-${patchWidth}x${patchHeight}.png`,
    'the retry exports the newly applied patch and current preview size');
  await patchPage.waitForFunction(() => document.querySelector('#preview-export-status').textContent.startsWith('Saved preview'));
  await patchPage.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.deepEqual(await patchPage.evaluate(() => window.__biomePngPatchChangeTest.revoked),
    await patchPage.evaluate(() => window.__biomePngPatchChangeTest.created),
    'pagehide releases the successful replacement-patch preview URL');
  assert.deepEqual(patchPageErrors, []);

  console.log(JSON.stringify({ ok: true, appliedChangeCancelsOldPng: true, cameraPanCancelsPendingPng: true,
    staleCallbackIgnoredDuringRetry: true, retryUsesUpdatedView: true, contextLossCancelsPendingPng: true,
    lateContextLossCallbackIgnored: true, contextRecoveryPreservesReplayIdentity: true,
    restoredPreviewRetry: true, nullEncoderResultRemainsRetryable: true, pagehideReleasesRetryUrls: true,
    pngTimeoutReleasesSaveControl: true, staleTimeoutCallbackIgnored: true, timeoutRetrySucceeds: true,
    appliedPatchChangeCancelsOldPng: true, newPatchPngRetrySucceeds: true }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
