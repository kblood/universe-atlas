import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab replay copy applied-change cancellation', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { writes: [], deadlines: [], cleared: [] };
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(url) {
          state.writes.push(url);
          if (state.writes.length > 1) return Promise.resolve();
          return new Promise(resolve => { window.__resolveFirstCloudReplayCopy = resolve; });
        },
      },
    });
    window.setTimeout = (callback, delay, ...args) => {
      const timer = set(callback, delay, ...args);
      if (delay === 15_000) state.deadlines.push(timer);
      return timer;
    };
    window.clearTimeout = timer => {
      if (state.deadlines.includes(timer)) state.cleared.push(timer);
      return clear(timer);
    };
    window.__cloudReplayCopyState = state;
  });
  await page.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    try { return JSON.parse(document.querySelector('#diagnostics').textContent).lab === 'cloud-comparison'; }
    catch { return false; }
  }, undefined, { timeout: 30000 });

  const appliedDate=JSON.parse(await page.locator('#diagnostics').textContent()).applied.worldDateSeconds;
  const exactDate=page.locator('#date-exact');
  await exactDate.fill(String(appliedDate+1));
  await exactDate.press('Enter');
  assert.equal(await exactDate.getAttribute('aria-invalid'),'true',
    'a one-second exact-date draft is rejected by the ten-second sampling interval');
  assert.equal(Number(await page.locator('#date').inputValue()),appliedDate,
    'rejecting the exact-date draft keeps the applied slider date unchanged');

  const initialUrl = page.url();
  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => window.__cloudReplayCopyState.writes.length === 1);
  assert.equal(await page.evaluate(() => window.__cloudReplayCopyState.writes[0]), initialUrl,
    'the pending clipboard write captures the current applied replay URL');
  assert.equal(new URL(await page.evaluate(() => window.__cloudReplayCopyState.writes[0])).searchParams.get('date'),
    String(appliedDate),'the replay excludes the invalid exact-date draft and retains the applied date');
  assert.equal(await exactDate.inputValue(),String(appliedDate+1),
    'copying the replay leaves the rejected exact-date draft visible for correction');
  assert.equal(await exactDate.getAttribute('aria-invalid'),'true',
    'copying the replay does not erase the rejected date validation');
  await page.waitForFunction(() => window.__cloudReplayCopyState.deadlines.length === 1);
  const deadline = await page.evaluate(() => window.__cloudReplayCopyState.deadlines[0]);

  await page.locator('#coverage').evaluate(element => {
    element.value = '0.65';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => new URL(location.href).searchParams.get('coverage') === '0.65');
  const cancelled = await page.evaluate(() => ({
    cleared: [...window.__cloudReplayCopyState.cleared],
    status: document.querySelector('#status').textContent,
    fallbackHidden: document.querySelector('#replay-link-fallback').hidden,
  }));
  assert.ok(cancelled.cleared.includes(deadline), 'applying a changed replay URL clears the stale clipboard timeout');
  assert.equal(cancelled.fallbackHidden, true, 'cancelling stale work does not reveal the old replay fallback');

  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Replay link copied'));
  const writes = await page.evaluate(() => [...window.__cloudReplayCopyState.writes]);
  assert.equal(writes.length, 2, 'a fresh copy can start without waiting for the superseded clipboard write');
  assert.equal(new URL(writes[1]).searchParams.get('coverage'), '0.65', 'the retry captures the current applied setting');
  assert.equal(new URL(writes[1]).searchParams.get('date'),String(appliedDate),
    'the retry still uses the applied date while the invalid exact-date draft remains');
  await page.evaluate(() => window.__resolveFirstCloudReplayCopy());
  await page.waitForTimeout(20);
  assert.match(await page.locator('#status').textContent(), /Replay link copied/,
    'a late success from the superseded URL cannot overwrite the newer copy confirmation');
  assert.equal(await page.locator('#replay-link-fallback').isHidden(), true,
    'a stale clipboard completion cannot reveal its obsolete fallback after the current URL was copied');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, appliedChangeCancelsPendingCopy: true,
    staleSuccessIgnored: true, staleSuccessAfterRetryIgnored: true, timeoutCleared: true, retryUsesCurrentAppliedUrl: true }));
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
