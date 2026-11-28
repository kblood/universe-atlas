import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}tests/cloud-comparison.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    const output = document.querySelector('#diagnostics')?.textContent;
    const button = document.querySelector('#download-diagnostics');
    try { return JSON.parse(output).lab === 'cloud-comparison' && !button.disabled; }
    catch { return false; }
  }, undefined, { timeout: 30000 });

  const initialFrame = JSON.parse(await page.locator('#diagnostics').textContent());
  await page.setViewportSize({ width: 1400, height: 700 });
  await page.waitForFunction(() => {
    const button = document.querySelector('#download-diagnostics');
    const output = JSON.parse(document.querySelector('#diagnostics').textContent);
    const canvas = document.querySelector('#view canvas');
    const gl = window.__cloudLab.renderer.getContext();
    return !button.disabled
      && output.renderedFrame.canvas.clientWidthCssPx === canvas.clientWidth
      && output.renderedFrame.canvas.clientHeightCssPx === canvas.clientHeight
      && output.renderedFrame.canvas.widthPx === canvas.width
      && output.renderedFrame.canvas.heightPx === canvas.height
      && output.renderedFrame.drawingBuffer.widthPx === gl.drawingBufferWidth
      && output.renderedFrame.drawingBuffer.heightPx === gl.drawingBufferHeight;
  }, undefined, { timeout: 30000 });
  const resizedFrame = JSON.parse(await page.locator('#diagnostics').textContent()).renderedFrame;
  assert.notEqual(resizedFrame.canvas.clientWidthCssPx, initialFrame.renderedFrame.canvas.clientWidthCssPx, 'resize should produce a new diagnostic frame identity');

  await page.locator('#mode').selectOption('volume');
  await page.locator('#viewpoint').selectOption('flight');
  await page.locator('#quality').selectOption('floor');
  await page.locator('#scene-samples').selectOption('4');
  await page.locator('#coverage').evaluate(element => { element.value = '0.65'; element.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.locator('#date').evaluate(element => { element.value = '3710'; element.dispatchEvent(new Event('input', { bubbles: true })); });
  await page.waitForFunction(() => {
    const button = document.querySelector('#download-diagnostics');
    const output = JSON.parse(document.querySelector('#diagnostics').textContent);
    return !button.disabled
      && output.applied.mode === 'volume'
      && output.applied.viewpoint === 'flight'
      && output.applied.volumetricCoverageScale === 0.65
      && output.applied.requestedSceneSamples === 4
      && output.applied.volumetricQuality.name === 'floor'
      && output.applied.worldDateSeconds === 3710;
  }, undefined, { timeout: 30000 });
  const expectedApplied = await page.evaluate(() => {
    const output = JSON.parse(document.querySelector('#diagnostics').textContent);
    return { seed: output.seed, applied: output.applied };
  });

  const savePreview = page.locator('#save-preview-png');
  await page.waitForFunction(() => !document.querySelector('#save-preview-png').disabled);
  await page.evaluate(() => {
    window.__nativeCloudToBlob = HTMLCanvasElement.prototype.toBlob;
    window.__heldCloudPngCallbacks = [];
    window.__cloudPngUrlCount = 0;
    HTMLCanvasElement.prototype.toBlob = function (callback) { window.__heldCloudPngCallbacks.push(callback); };
    window.__nativeCloudCreateObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = (...args) => {
      window.__cloudPngUrlCount++;
      return window.__nativeCloudCreateObjectURL(...args);
    };
  });
  await savePreview.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent === 'Preparing preview PNG…'
    && window.__heldCloudPngCallbacks.length === 1);

  const beforeFailedExport = await page.locator('#diagnostics').textContent();
  await page.evaluate(() => {
    window.__cloudOriginalCreateObjectURL = URL.createObjectURL.bind(URL);
    URL.createObjectURL = () => { throw new Error('controlled diagnostics export failure'); };
  });
  await page.locator('#download-diagnostics').click();
  await page.evaluate(() => { URL.createObjectURL = window.__cloudOriginalCreateObjectURL; });
  await page.waitForFunction(() => document.querySelector('#diagnostics-download-status').textContent.includes('controlled diagnostics export failure'));
  assert.equal(await page.locator('#diagnostics').textContent(), beforeFailedExport, 'a failed export must preserve the current diagnostic snapshot');
  assert.equal(await page.locator('#download-diagnostics').isDisabled(), false, 'a failed export must remain retryable');

  await page.evaluate(() => {
    window.__cloudDiagnosticsCreatedUrls = [];
    window.__cloudDiagnosticsRevokedUrls = [];
    window.__cloudNativeRevokeObjectURL = URL.revokeObjectURL.bind(URL);
    window.__cloudNativeAnchorClick = HTMLAnchorElement.prototype.click;
    URL.createObjectURL = blob => {
      const url = window.__nativeCloudCreateObjectURL(blob);
      if (blob.type === 'application/json') window.__cloudDiagnosticsCreatedUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      if (window.__cloudDiagnosticsCreatedUrls.includes(url)) window.__cloudDiagnosticsRevokedUrls.push(url);
      return window.__cloudNativeRevokeObjectURL(url);
    };
    HTMLAnchorElement.prototype.click = function () {
      if (this.download === 'cloud-comparison-diagnostics.json') throw new Error('controlled diagnostics anchor failure');
      return window.__cloudNativeAnchorClick.call(this);
    };
  });
  await page.locator('#download-diagnostics').click();
  await page.waitForFunction(() => document.querySelector('#diagnostics-download-status').textContent.includes('controlled diagnostics anchor failure'));
  assert.equal(await page.evaluate(() => window.__cloudDiagnosticsCreatedUrls.length), 1,
    'the controlled failure occurs after the diagnostics object URL is allocated');
  assert.deepEqual(await page.evaluate(() => window.__cloudDiagnosticsRevokedUrls),
    await page.evaluate(() => window.__cloudDiagnosticsCreatedUrls),
    'a failed anchor click revokes the object URL allocated for that attempt');
  assert.equal(await page.locator('#diagnostics').textContent(), beforeFailedExport,
    'an anchor failure preserves the current diagnostic snapshot');
  assert.equal(await page.locator('#download-diagnostics').isDisabled(), false,
    'an anchor failure leaves diagnostics export retryable');
  await page.evaluate(() => {
    URL.createObjectURL = window.__cloudOriginalCreateObjectURL;
    URL.revokeObjectURL = window.__cloudNativeRevokeObjectURL;
    HTMLAnchorElement.prototype.click = window.__cloudNativeAnchorClick;
  });

  await page.evaluate(() => {
    const canvas = window.__cloudLab.renderer.domElement;
    const gl = window.__cloudLab.renderer.getContext();
    const lose = gl.getExtension('WEBGL_lose_context');
    if (!lose) throw new Error('WEBGL_lose_context is unavailable');
    window.__cloudContextRecovery = lose;
    window.__cloudLost = new Promise(resolve => canvas.addEventListener('webglcontextlost', resolve, { once: true }));
    lose.loseContext();
  });
  await page.evaluate(() => window.__cloudLost);
  await page.waitForFunction(() => {
    const button = document.querySelector('#download-diagnostics');
    return button.disabled
      && document.querySelector('#status').textContent.includes('WebGL context lost')
      && document.querySelector('#diagnostics').textContent.includes('Rendering paused because the WebGL context was lost');
  });
  const lostPngStatus = await page.locator('#preview-png-status').textContent();
  assert.equal(await savePreview.isDisabled(), true, 'context loss cancels and disables the pending PNG export');
  assert.match(lostPngStatus, /PNG export unavailable while the WebGL preview is lost/);
  await page.evaluate(() => window.__heldCloudPngCallbacks[0](new Blob(['stale lost-context PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 0, 'the encoder callback after context loss creates no download URL');
  assert.equal(await page.locator('#preview-png-status').textContent(), lostPngStatus,
    'the stale callback cannot replace context-loss feedback');

  await page.locator('#date-exact').fill('3720');
  await page.locator('#replay').click();
  assert.equal(await page.locator('#date').inputValue(), '3720',
    'replay applies the selected date while the WebGL context is lost');
  assert.equal(await page.evaluate(() => new URL(location.href).searchParams.get('date')), '3720',
    'the replay URL tracks the newly selected date during context loss');
  assert.equal(await page.locator('#download-diagnostics').isDisabled(), true,
    'date selection cannot make stale diagnostics downloadable while rendering is paused');

  await page.evaluate(() => {
    const canvas = window.__cloudLab.renderer.domElement;
    window.__cloudRestored = new Promise(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }));
    window.__cloudContextRecovery.restoreContext();
  });
  await page.evaluate(() => window.__cloudRestored);
  await page.waitForFunction(() => {
    const button = document.querySelector('#download-diagnostics');
    const output = document.querySelector('#diagnostics').textContent;
    if (button.disabled || !document.querySelector('#status').textContent.includes('diagnostics are current')) return false;
    let parsed;
    try { parsed = JSON.parse(output); } catch { return false; }
    const frame = parsed.renderedFrame;
    const canvas = document.querySelector('#view canvas');
    const gl = window.__cloudLab.renderer.getContext();
    return parsed.lab === 'cloud-comparison'
      && parsed.applied.worldDateSeconds === 3720
      && parsed.fieldSample.worldDateSeconds === 3720
      && new URL(parsed.replayUrl).searchParams.get('date') === '3720'
      && frame.canvas.clientWidthCssPx === canvas.clientWidth
      && frame.canvas.clientHeightCssPx === canvas.clientHeight
      && frame.canvas.widthPx === canvas.width
      && frame.canvas.heightPx === canvas.height
      && frame.drawingBuffer.widthPx === gl.drawingBufferWidth
      && frame.drawingBuffer.heightPx === gl.drawingBufferHeight;
  }, undefined, { timeout: 30000 });
  const restoredFrame = JSON.parse(await page.locator('#diagnostics').textContent()).renderedFrame;
  await page.waitForFunction(() => !document.querySelector('#save-preview-png').disabled
    && document.querySelector('#preview-png-status').textContent.includes('PNG export available again after a successful restored preview render.'));
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__nativeCloudToBlob; });
  const [previewDownload] = await Promise.all([page.waitForEvent('download'), savePreview.click()]);
  assert.match(previewDownload.suggestedFilename(), /^cloud-LETHRA-CLOUD-LAB-volume-flight-3720s-/,
    'PNG export after restoration captures the latest replay date selected while the context was lost');
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent.includes('Preview PNG download requested'));
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 1, 'only the successful post-recovery PNG creates a download URL');

  await page.evaluate(() => {
    HTMLCanvasElement.prototype.toBlob = function (callback) { callback(null); };
  });
  await savePreview.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent
    === 'PNG export failed: The browser returned no PNG data.');
  assert.equal(await savePreview.isEnabled(), true, 'a null PNG result releases the export control for retry');
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 1,
    'a null PNG result does not allocate an object URL');

  await page.evaluate(() => {
    window.__cloudDeterministicRetryCallbacks = 0;
    HTMLCanvasElement.prototype.toBlob = callback => {
      window.__cloudDeterministicRetryCallbacks++;
      callback(new Blob(['deterministic cloud PNG retry'], { type: 'image/png' }));
    };
  });
  const retryDownloadPromise = page.waitForEvent('download', { timeout: 5000 }).catch(async error => {
    const state = await page.evaluate(() => ({
      status: document.querySelector('#preview-png-status')?.textContent,
      disabled: document.querySelector('#save-preview-png')?.disabled,
      renderer: window.__cloudLab?.renderer.previewState,
      callbacks: window.__cloudDeterministicRetryCallbacks,
      objectUrls: window.__cloudPngUrlCount,
    }));
    throw new Error(`PNG retry download did not start: ${JSON.stringify(state)}; ${error.message}`);
  });
  const [retryDownload] = await Promise.all([retryDownloadPromise, savePreview.click()]);
  assert.match(retryDownload.suggestedFilename(), /^cloud-LETHRA-CLOUD-LAB-volume-flight-3720s-/,
    'PNG export succeeds on a retry after the browser returned no data');
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent.includes('Preview PNG download requested'));
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 2,
    'only the two successful PNG attempts create object URLs');

  await page.evaluate(() => {
    window.__cloudPngTimeouts = [];
    window.__cloudNativeSetTimeout = window.setTimeout.bind(window);
    window.__cloudNativeClearTimeout = window.clearTimeout.bind(window);
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 15_000) return window.__cloudNativeSetTimeout(callback, delay, ...args);
      const timeout = { callback, timer: undefined, cleared: false };
      timeout.timer = window.__cloudNativeSetTimeout(() => {}, 60_000);
      window.__cloudPngTimeouts.push(timeout);
      return timeout.timer;
    };
    window.clearTimeout = timer => {
      for (const timeout of window.__cloudPngTimeouts) {
        if (timeout.timer === timer) timeout.cleared = true;
      }
      return window.__cloudNativeClearTimeout(timer);
    };
    HTMLCanvasElement.prototype.toBlob = function (callback) { window.__heldCloudPngCallbacks.push(callback); };
  });
  await savePreview.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent === 'Preparing preview PNG…'
    && window.__heldCloudPngCallbacks.length === 2 && window.__cloudPngTimeouts.length === 1);
  await page.evaluate(() => window.__cloudPngTimeouts[0].callback());
  const timeoutMessage = 'PNG export failed: encoding did not finish within 15 seconds. Try saving again.';
  await page.waitForFunction(expected => document.querySelector('#preview-png-status').textContent === expected, timeoutMessage);
  assert.equal(await savePreview.isEnabled(), true, 'an encoder timeout releases the PNG control for retry');
  assert.equal(await page.evaluate(() => window.__cloudPngTimeouts[0].cleared), true,
    'the expired encoder timeout is cleared when the request is invalidated');
  await page.evaluate(() => window.__heldCloudPngCallbacks[1](new Blob(['late timed-out PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 2,
    'a late encoder callback after timeout cannot create a download URL');
  assert.equal(await page.locator('#preview-png-status').textContent(), timeoutMessage,
    'a late encoder callback cannot overwrite the timeout feedback');
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__nativeCloudToBlob; });
  const [timeoutRetryDownload] = await Promise.all([page.waitForEvent('download'), savePreview.click()]);
  assert.match(timeoutRetryDownload.suggestedFilename(), /^cloud-LETHRA-CLOUD-LAB-volume-flight-3720s-/,
    'PNG export succeeds after an encoder timeout');
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent.includes('Preview PNG download requested'));
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 3,
    'only the successful export attempts create object URLs');

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-diagnostics').click(),
  ]);
  assert.equal(download.suggestedFilename(), 'cloud-comparison-diagnostics.json');
  const path = await download.path();
  assert.ok(path, 'download should complete to a temporary file');
  const exported = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.lab, 'cloud-comparison');
  assert.equal(exported.seed, expectedApplied.seed);
  assert.equal(exported.applied.worldDateSeconds, 3720);
  assert.equal(exported.applied.mode, 'volume');
  assert.equal(exported.applied.viewpoint, 'flight');
  assert.equal(exported.applied.volumetricCoverageScale, 0.65);
  assert.equal(exported.applied.requestedSceneSamples, 4);
  assert.equal(exported.applied.volumetricQuality.name, 'floor');
  assert.equal(exported.applied.camera.aspect, expectedApplied.applied.camera.aspect);
  assert.equal(exported.fieldSample.worldDateSeconds, exported.applied.worldDateSeconds);
  assert.deepEqual(exported.renderedFrame, restoredFrame,
    'the downloaded snapshot must preserve the complete frame dimensions from the restored WebGL context');
  const replay = new URL(exported.replayUrl);
  assert.equal(replay.searchParams.get('seed'), exported.seed);
  assert.equal(replay.searchParams.get('mode'), exported.applied.mode);
  assert.equal(replay.searchParams.get('viewpoint'), exported.applied.viewpoint);
  assert.equal(replay.searchParams.get('coverage'), '0.65');
  assert.equal(replay.searchParams.get('sceneSamples'), '4');
  assert.equal(replay.searchParams.get('quality'), 'floor');
  assert.equal(replay.searchParams.get('date'), '3720');

  assert.equal(await page.locator('#diagnostics-download-status').textContent(),
    'Download requested · cloud-comparison-diagnostics.json.');
  const replacementSeed = 'CLOUD-DIAGNOSTICS-REPLACEMENT';
  await page.locator('#weather-seed').fill(replacementSeed);
  await page.locator('#apply-weather-seed').click();
  await page.waitForFunction(seed => !document.querySelector('#download-diagnostics').disabled
    && JSON.parse(document.querySelector('#diagnostics').textContent).seed === seed,
  replacementSeed, { timeout: 30000 });
  assert.equal(await page.locator('#diagnostics-download-status').textContent(),
    'Previous diagnostics download remains a snapshot · current diagnostics changed; download the current snapshot.',
    'applying a new replay seed marks the prior diagnostics file as a snapshot of the older field');
  const afterSeedChange = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(afterSeedChange.seed, expectedApplied.seed,
    'the earlier diagnostics file retains its original seed after a new seed is applied');
  assert.equal(afterSeedChange.applied.worldDateSeconds, 3720,
    'the earlier diagnostics file retains its original date after a new seed is applied');

  await page.locator('#date-exact').fill('3730');
  await page.locator('#date-exact').press('Enter');
  await page.waitForFunction(() => !document.querySelector('#download-diagnostics').disabled
    && JSON.parse(document.querySelector('#diagnostics').textContent).applied.worldDateSeconds === 3730,
  undefined, { timeout: 30000 });
  assert.equal(await page.locator('#diagnostics-download-status').textContent(),
    'Previous diagnostics download remains a snapshot · current diagnostics changed; download the current snapshot.',
    'a refreshed date marks the previous download as a stale snapshot');
  assert.equal(JSON.parse(await readFile(path, 'utf8')).applied.worldDateSeconds, 3720,
    'the earlier file remains an immutable snapshot of its original applied date');

  const [replacementDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-diagnostics').click(),
  ]);
  const replacementPath = await replacementDownload.path();
  assert.ok(replacementPath, 'the refreshed diagnostics snapshot is downloadable');
  const replacementOutput = JSON.parse(await readFile(replacementPath, 'utf8'));
  assert.equal(replacementOutput.seed, replacementSeed,
    'the refreshed diagnostics export captures the newly applied replay seed');
  assert.equal(replacementOutput.applied.worldDateSeconds, 3730);
  assert.equal(await page.locator('#diagnostics-download-status').textContent(),
    'Download requested · cloud-comparison-diagnostics.json.',
    'a successful current export restores the requested status');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, replayDateAppliedDuringContextLoss: true,
    replayUrlTracksDeferredDate: true, contextRestoreRendersLatestReplayDate: true,
    pngExportUsesRestoredReplayDate: true, laterSeedChangeKeepsPriorDiagnosticsSnapshot: true,
    laterDateChangeKeepsPriorDiagnosticsSnapshot: true,
    pngRetryAndTimeoutRecovery: true }));
  await context.close();
} finally {
  await browser.close();
}
