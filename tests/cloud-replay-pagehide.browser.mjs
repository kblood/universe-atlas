import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab replay clipboard pagehide recovery', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    window.__cloudClipboardWrites = [];
    let resolveFirstWrite;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(value) {
          window.__cloudClipboardWrites.push(value);
          if (window.__cloudClipboardWrites.length === 1) {
            return new Promise(resolve => { resolveFirstWrite = resolve; });
          }
          return Promise.resolve();
        },
      },
    });
    window.__resolveFirstCloudClipboardWrite = () => resolveFirstWrite?.();
  });
  await page.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => JSON.parse(document.querySelector('#diagnostics').textContent).lab === 'cloud-comparison', undefined, { timeout: 30000 });

  const appliedUrl = await page.evaluate(() => location.href);
  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => window.__cloudClipboardWrites.length === 1);
  assert.equal(await page.evaluate(() => window.__cloudClipboardWrites[0]), appliedUrl, 'the clipboard request captures the applied replay URL');
  assert.equal(await page.locator('#replay-link-fallback').isHidden(), true, 'the manual fallback stays hidden while clipboard confirmation is pending');

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.evaluate(() => window.__resolveFirstCloudClipboardWrite());
  await page.waitForTimeout(20);
  assert.doesNotMatch(await page.locator('#status').textContent(), /Replay link copied/, 'a late clipboard success after pagehide is ignored');
  assert.equal(await page.locator('#replay-link-fallback').isHidden(), true, 'a cancelled request does not reveal stale fallback UI');
  assert.equal(await page.evaluate(() => location.href), appliedUrl);

  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Replay link copied'));
  assert.equal(await page.evaluate(() => window.__cloudClipboardWrites.length), 2, 'copy remains retryable after returning to the page');

  const savePng = page.locator('#save-preview-png');
  await page.waitForFunction(() => !document.querySelector('#save-preview-png').disabled);
  await page.evaluate(() => {
    window.__nativeCloudToBlob = HTMLCanvasElement.prototype.toBlob;
    window.__heldCloudPngCallbacks = [];
    HTMLCanvasElement.prototype.toBlob = function (callback) { window.__heldCloudPngCallbacks.push(callback); };
    window.__nativeCloudCreateObjectURL = URL.createObjectURL.bind(URL);
    window.__cloudPngUrlCount = 0;
    URL.createObjectURL = (...args) => {
      window.__cloudPngUrlCount++;
      return window.__nativeCloudCreateObjectURL(...args);
    };
  });
  await savePng.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent === 'Preparing preview PNG…'
    && window.__heldCloudPngCallbacks.length === 1);
  await page.locator('#viewpoint').selectOption('flight');
  await page.waitForFunction(() => {
    if (document.querySelector('#save-preview-png').disabled) return false;
    try { return JSON.parse(document.querySelector('#diagnostics').textContent).applied.viewpoint === 'flight'; }
    catch { return false; }
  });
  assert.match(await page.locator('#preview-png-status').textContent(), /PNG export cancelled because the applied preview changed/,
    'changing an applied setting cancels the pending image from the previous preview');
  await page.evaluate(() => window.__heldCloudPngCallbacks[0]?.(new Blob(['stale PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 0, 'a stale callback after an applied change cannot create a download URL');
  assert.match(await page.locator('#preview-png-status').textContent(), /PNG export cancelled because the applied preview changed/,
    'a late PNG callback cannot replace applied-change cancellation feedback');
  await savePng.click();
  await page.waitForFunction(() => window.__heldCloudPngCallbacks.length === 2
    && document.querySelector('#preview-png-status').textContent === 'Preparing preview PNG…');
  await page.evaluate(() => window.__heldCloudPngCallbacks[1]?.(new Blob(['current PNG'], { type: 'image/png' })));
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent.includes('Preview PNG download requested'));
  assert.match(await page.locator('#preview-png-status').textContent(), /flight/,
    'the retry reports the newly applied viewpoint');
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 1, 'the current retry creates one download URL');

  await savePng.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent === 'Preparing preview PNG…'
    && window.__heldCloudPngCallbacks.length === 3);
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  assert.match(await page.locator('#preview-png-status').textContent(), /PNG export cancelled because the page was left/);
  assert.equal(await savePng.isEnabled(), true, 'pagehide releases the PNG control for retry');
  await page.evaluate(() => window.__heldCloudPngCallbacks[2]?.(new Blob(['late PNG'], { type: 'image/png' })));
  await page.waitForTimeout(20);
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 1, 'a late canvas callback cannot create another download URL');
  assert.match(await page.locator('#preview-png-status').textContent(), /PNG export cancelled because the page was left/,
    'a late canvas callback cannot overwrite pagehide cancellation feedback');
  await page.evaluate(() => { HTMLCanvasElement.prototype.toBlob = window.__nativeCloudToBlob; });
  await savePng.click();
  await page.waitForFunction(() => document.querySelector('#preview-png-status').textContent.includes('Preview PNG download requested'));
  assert.equal(await page.evaluate(() => window.__cloudPngUrlCount), 2, 'PNG export succeeds after the cancelled attempt');
  await page.evaluate(() => {
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    window.__cloudDiagnosticsUrls = [];
    window.__cloudDiagnosticsRevoked = [];
    window.__cloudDiagnosticsTimers = [];
    window.__cloudDiagnosticsClearedTimers = [];
    URL.createObjectURL = blob => {
      const url = create(blob);
      if (blob.type === 'application/json') window.__cloudDiagnosticsUrls.push(url);
      return url;
    };
    URL.revokeObjectURL = url => {
      if (window.__cloudDiagnosticsUrls.includes(url)) window.__cloudDiagnosticsRevoked.push(url);
      return revoke(url);
    };
    window.setTimeout = (callback, delay, ...args) => {
      const timer = set(callback, delay, ...args);
      if (delay === 1000) window.__cloudDiagnosticsTimers.push(timer);
      return timer;
    };
    window.clearTimeout = timer => {
      if (window.__cloudDiagnosticsTimers.includes(timer)) window.__cloudDiagnosticsClearedTimers.push(timer);
      return clear(timer);
    };
  });
  await page.locator('#download-diagnostics').click();
  await page.waitForFunction(() => document.querySelector('#diagnostics-download-status').textContent.includes('Download requested'));
  const pendingDiagnostics = await page.evaluate(() => ({
    url: window.__cloudDiagnosticsUrls[0], timer: window.__cloudDiagnosticsTimers[0],
    status: document.querySelector('#diagnostics-download-status').textContent,
  }));
  assert.ok(pendingDiagnostics.url, 'diagnostics export creates a tracked object URL');
  assert.ok(pendingDiagnostics.timer, 'diagnostics export schedules its download handoff cleanup');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  const releasedDiagnostics = await page.evaluate(() => ({
    revoked: [...window.__cloudDiagnosticsRevoked], cleared: [...window.__cloudDiagnosticsClearedTimers],
    status: document.querySelector('#diagnostics-download-status').textContent,
  }));
  assert.ok(releasedDiagnostics.revoked.includes(pendingDiagnostics.url), 'pagehide revokes the pending diagnostics object URL');
  assert.ok(releasedDiagnostics.cleared.includes(pendingDiagnostics.timer), 'pagehide clears the diagnostics cleanup timer');
  assert.equal(releasedDiagnostics.status, pendingDiagnostics.status, 'pagehide cleanup preserves completed download feedback');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, staleClipboardSuccessIgnored: true, fallbackStayedHidden: true, copyRetrySucceeded: true,
    stalePngEncodingIgnored: true, appliedChangeCancelsPng: true, staleAppliedPngIgnored: true,
    pngRetryUsesUpdatedViewpoint: true, pngRetrySucceeded: true, diagnosticsPagehideRevokesUrl: true,
    diagnosticsPagehideClearsTimer: true, diagnosticsPagehidePreservesStatus: true }));
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
