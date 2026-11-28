import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab diagnostics frame recovery', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1100, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#diagnostics')?.textContent).applied.worldDateSeconds === 3700
        && !document.querySelector('#download-diagnostics').disabled;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  const [initialDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-diagnostics').click(),
  ]);
  const initialPath = await initialDownload.path();
  assert.ok(initialPath, 'the original diagnostics snapshot downloads before the frame failure');
  const originalSnapshot = JSON.parse(await readFile(initialPath, 'utf8'));
  assert.equal(originalSnapshot.applied.worldDateSeconds, 3700);

  await page.evaluate(() => {
    const lab = window.__cloudLab;
    const state = { originalRender: lab.renderer.render, failures: 0, hold: true };
    window.__cloudFrameRecoveryTest = state;
    lab.renderer.render = function (...args) {
      if (state.hold && Number(document.querySelector('#date').value) === 3710) {
        state.failures++;
        throw new Error('controlled cloud frame failure');
      }
      return Reflect.apply(state.originalRender, this, args);
    };
    const date = document.querySelector('#date');
    date.value = '3710';
    date.dispatchEvent(new Event('input', { bubbles: true }));
  });
  try {
    await page.waitForFunction(() => window.__cloudFrameRecoveryTest.failures > 0
      && document.querySelector('#status').textContent.includes('Cloud preview frame failed'), undefined, { timeout: 10000 });
    assert.equal(await page.locator('#download-diagnostics').isDisabled(), true,
      'a failed preview frame withdraws the diagnostics report for the old date');
    assert.match(await page.locator('#diagnostics').textContent(), /unavailable until a successful preview frame/,
      'stale diagnostics are not presented while the current frame is failing');
    assert.equal(await page.locator('#diagnostics-download-status').textContent(),
      'Previous diagnostics download remains a snapshot · current diagnostics are updating.',
      'the earlier successful report remains identified as a snapshot during recovery');

    await page.evaluate(() => { window.__cloudFrameRecoveryTest.hold = false; });
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Cloud preview frame resumed after failure')
      && JSON.parse(document.querySelector('#diagnostics').textContent).applied.worldDateSeconds === 3710
      && !document.querySelector('#download-diagnostics').disabled, undefined, { timeout: 10000 });
    assert.equal(await page.locator('#diagnostics-download-status').textContent(),
      'Previous diagnostics download remains a snapshot · current diagnostics changed; download the current snapshot.',
      'the recovered report is bound to the new date while the earlier export remains a snapshot');
    assert.equal(JSON.parse(await readFile(initialPath, 'utf8')).applied.worldDateSeconds, 3700,
      'the downloaded original report remains immutable after renderer recovery');
  } finally {
    await page.evaluate(() => {
      const state = window.__cloudFrameRecoveryTest;
      if (!state) return;
      state.hold = false;
      window.__cloudLab.renderer.render = state.originalRender;
      delete window.__cloudFrameRecoveryTest;
    });
  }

  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, failedFrameWithdrawsStaleReport: true,
    recoveredReportUsesCurrentDate: true, priorExportRemainsImmutable: true }));
  await page.close();
} finally {
  try { await browser?.close(); }
  finally { await gpuLock?.release(); }
}
