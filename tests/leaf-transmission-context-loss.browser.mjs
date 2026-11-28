import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Leaf Transmission WebGL context-loss contract', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('leaf-transmission-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#report')?.textContent).format === 'universe-atlas-thin-leaf-lighting-report'
        && document.querySelector('#download-report')?.disabled === false;
    } catch { return false; }
  }, undefined, { timeout: 30000 });
  assert.equal(await page.locator('#copy-fixture-link').isEnabled(), true);
  const interactiveControls=['#light','#front','#back','#baseline','#compare-back-lit','#compare-leaf-faces','#compare-rotations',
    '#compare-factor-series','#compare-specular-isolation','#reset-fixture','#copy-fixture-link','#fixture-link','#normal-map',
    '#normal-scale','#shadow-blocker','#factor','#tint-red','#tint-green','#tint-blue','#angle','#download-report'];
  assert.equal(interactiveControls.length,21,'the context-loss gate covers every current fixture, comparison, copy and report control');

  await page.evaluate(() => {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: () => promise },
    });
    window.__leafContextLossClipboard = { promise, resolve };
  });
  await page.locator('#copy-fixture-link').click();
  assert.equal(await page.locator('#fixture-link-status').textContent(), 'Copying the captured fixture link…',
    'the context-loss case begins with a pending asynchronous clipboard copy');

  const loss = await page.evaluate(() => {
    const canvas = window.__leafTransmissionLab.renderer.domElement;
    const event = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(event);
    return { prevented: event.defaultPrevented, report: document.querySelector('#report').textContent,
      comparison: document.querySelector('#comparison-status').textContent };
  });
  assert.equal(loss.prevented, true, 'the lab claims context-loss handling so the browser can keep the page available for recovery messaging');
  assert.match(loss.report, /generated environment PMREM was lost/);
  assert.match(loss.comparison, /Reload this page to rebuild the calibration environment/);
  assert.match(await page.locator('#fixture-link-status').textContent(), /interrupted by WebGL context loss/,
    'context loss retires the pending copy with explicit unknown-outcome feedback');
  for (const selector of interactiveControls) {
    assert.equal(await page.locator(selector).isDisabled(), true, `${selector} is disabled after context loss`);
  }

  await page.evaluate(async () => {
    window.__leafContextLossClipboard.resolve();
    await Promise.allSettled([window.__leafContextLossClipboard.promise]);
  });
  assert.match(await page.locator('#fixture-link-status').textContent(), /interrupted by WebGL context loss/,
    'late clipboard success cannot overwrite the context-loss outcome');

  await page.evaluate(() => window.__leafTransmissionLab.renderer.domElement.dispatchEvent(new Event('webglcontextrestored')));
  assert.match(await page.locator('#comparison-status').textContent(), /environment fixture was lost\. Reload this page/,
    'restoring the raw WebGL context does not imply the generated calibration environment is valid again');
  for (const selector of interactiveControls) {
    assert.equal(await page.locator(selector).isDisabled(), true, `${selector} stays disabled after the raw WebGL context is restored`);
  }
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  for (const selector of interactiveControls) {
    assert.equal(await page.locator(selector).isDisabled(), true, `${selector} stays disabled after pageshow without rebuilding the calibration environment`);
  }
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, checks: ['contextLossPreventsDefault', 'all21InteractiveControlsStayDisabled',
    'pendingClipboardRetired', 'lateClipboardSuccessIgnored', 'pageshowKeepsReloadGate', 'contextRestoreKeepsReloadGate'] }));
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
