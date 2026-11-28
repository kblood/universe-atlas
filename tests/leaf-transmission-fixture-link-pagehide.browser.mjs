import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Leaf Transmission fixture-link pagehide recovery', capture: false, timeoutMs: 30000 });
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}leaf-transmission-lab.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !document.querySelector('#copy-fixture-link')?.disabled, undefined, { timeout: 30000 });

  await page.locator('#factor').evaluate(element => {
    element.value = '0.37';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => {
    const state = { calls: [], deferred: [] };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(url) {
          state.calls.push(url);
          if (state.calls.length !== 1 && state.calls.length !== 3 && state.calls.length !== 4) return Promise.resolve();
          const pending = {};
          pending.promise = new Promise((resolve, reject) => {
            pending.resolve = resolve;
            pending.reject = reject;
          });
          state.deferred.push(pending);
          return pending.promise;
        },
      },
    });
    window.__leafFixturePagehideTest = state;
  });

  const copyButton = page.locator('#copy-fixture-link');
  const status = page.locator('#fixture-link-status');
  await copyButton.click();
  assert.equal(await status.textContent(), 'Copying the captured fixture link…');
  assert.equal(await copyButton.isDisabled(), true, 'one unresolved clipboard write disables duplicate copy attempts');
  await page.locator('#factor').evaluate(element => {
    element.value = '0.81';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const capturedBeforeEdit = new URL(await page.evaluate(() => window.__leafFixturePagehideTest.calls[0]));
  assert.deepEqual(capturedBeforeEdit.searchParams.getAll('leafFixture.factor'), ['0.37'],
    'the pending clipboard write keeps the fixture values captured when copy began');

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const interruptedStatus = 'Fixture-link copy interrupted by page navigation. The clipboard outcome is unknown; the browser write may still complete. Retry when this page is available.';
  assert.equal(await status.textContent(), interruptedStatus);
  assert.equal(await copyButton.isDisabled(), true, 'copy remains disabled while the page is hidden');
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')));
  assert.equal(await copyButton.isEnabled(), true, 'copy becomes available after the page returns');
  await copyButton.click();
  await page.waitForFunction(() => document.querySelector('#fixture-link-status')?.textContent
    === 'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.');
  const calls = await page.evaluate(() => [...window.__leafFixturePagehideTest.calls]);
  assert.equal(calls.length, 2, 'fresh copy issues a new clipboard request');
  const link = new URL(calls[1]);
  assert.deepEqual(link.searchParams.getAll('leafFixture.version'), ['1']);
  assert.deepEqual(link.searchParams.getAll('leafFixture.factor'), ['0.81'],
    'retry captures the current fixture values instead of reusing the stale link');
  assert.deepEqual(link.searchParams.getAll('leafFixture.mode'), ['front']);
  await page.evaluate(async () => {
    const pending = window.__leafFixturePagehideTest.deferred[0];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await status.textContent(),
    'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.',
    'a late success from the pagehide-interrupted copy cannot replace the successful retry feedback');
  assert.equal(await page.locator('#fixture-link-fallback').evaluate(element => element.hidden), true,
    'the stale clipboard success does not reveal a manual-copy fallback after the retry');

  await page.locator('#factor').evaluate(element => {
    element.value = '0.53';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await copyButton.click();
  assert.equal(await status.textContent(), 'Copying the captured fixture link…');
  await page.waitForFunction(() => window.__leafFixturePagehideTest.calls.length === 3
    && window.__leafFixturePagehideTest.deferred.length === 2);
  const hiddenTabCapturedLink = new URL(await page.evaluate(() => window.__leafFixturePagehideTest.calls[2]));
  assert.deepEqual(hiddenTabCapturedLink.searchParams.getAll('leafFixture.factor'), ['0.53'],
    'the pending tab-switch copy retains the UI state captured when it began');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    window.dispatchEvent(new Event('blur'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(await status.textContent(), 'Copying the captured fixture link…',
    'a tab switch alone does not retire an active clipboard request');
  assert.equal(await copyButton.isDisabled(), true, 'duplicate copy stays gated while the clipboard promise is pending');
  await page.evaluate(async () => {
    const pending = window.__leafFixturePagehideTest.deferred[1];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await status.textContent(), 'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.',
    'a valid clipboard success remains reportable while the page is hidden');
  assert.equal(await copyButton.isEnabled(), true, 'clipboard settlement releases the copy control while hidden');
  assert.equal(await page.locator('#fixture-link-fallback').evaluate(element => element.hidden), true,
    'successful hidden-tab completion does not reveal the manual-copy fallback');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
  assert.equal(await status.textContent(), 'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.',
    'returning to the visible tab preserves its completed copy result');
  assert.equal(await page.locator('#fixture-link-fallback').evaluate(element => element.hidden), true);

  await page.locator('#factor').evaluate(element => {
    element.value = '0.29';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.evaluate(() => {
    const state = window.__leafFixturePagehideTest;
    state.timeouts = [];
    state.nativeSetTimeout = window.setTimeout.bind(window);
    state.nativeClearTimeout = window.clearTimeout.bind(window);
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 15_000) return state.nativeSetTimeout(callback, delay, ...args);
      const timeout = { callback, timer: undefined, cleared: false };
      timeout.timer = state.nativeSetTimeout(() => {}, 60_000);
      state.timeouts.push(timeout);
      return timeout.timer;
    };
    window.clearTimeout = timer => {
      for (const timeout of state.timeouts) if (timeout.timer === timer) timeout.cleared = true;
      return state.nativeClearTimeout(timer);
    };
  });
  await copyButton.click();
  await page.waitForFunction(() => window.__leafFixturePagehideTest.calls.length === 4
    && window.__leafFixturePagehideTest.timeouts.length === 1
    && document.querySelector('#fixture-link-status').textContent === 'Copying the captured fixture link…');
  const timedOutLink = await page.evaluate(() => window.__leafFixturePagehideTest.calls[3]);
  assert.deepEqual(new URL(timedOutLink).searchParams.getAll('leafFixture.factor'), ['0.29'],
    'the timed-out clipboard request captures the current fixture settings');
  await page.evaluate(() => window.__leafFixturePagehideTest.timeouts[0].callback());
  await page.waitForFunction(() => document.querySelector('#fixture-link-status').textContent
    .includes('Clipboard confirmation did not arrive within 15 seconds.'));
  const timeoutFeedback = await status.textContent();
  assert.equal(await copyButton.isEnabled(), true, 'clipboard timeout makes fixture copying retryable');
  assert.equal(await page.locator('#fixture-link-fallback').isVisible(), true,
    'clipboard timeout reveals the manual-copy fallback');
  assert.equal(await page.locator('#fixture-link').inputValue(), timedOutLink,
    'manual fallback retains the exact fixture link captured by the timed-out request');
  assert.equal(await page.evaluate(() => window.__leafFixturePagehideTest.timeouts[0].cleared), true,
    'the timed-out clipboard deadline is cleared when the request is retired');
  await page.evaluate(async () => {
    const pending = window.__leafFixturePagehideTest.deferred[2];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await status.textContent(), timeoutFeedback,
    'a late clipboard success cannot replace the timeout and manual-copy feedback');
  assert.equal(await page.locator('#fixture-link-fallback').isVisible(), true,
    'a late clipboard success cannot hide the fallback after timeout');

  await copyButton.click();
  await page.waitForFunction(() => document.querySelector('#fixture-link-status')?.textContent
    === 'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.');
  const retryLink = await page.evaluate(() => window.__leafFixturePagehideTest.calls[4]);
  assert.deepEqual(new URL(retryLink).searchParams.getAll('leafFixture.factor'), ['0.29'],
    'retry uses the current fixture settings after the old request timed out');
  assert.equal(await page.locator('#fixture-link-fallback').isHidden(), true,
    'a successful retry retires the manual-copy fallback');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, lateClipboardSuccessIgnored: true,
    lateClipboardSuccessAfterRetryIgnored: true, interruptionFeedbackRetained: true,
    pendingCopyRetainsCapturedFactor: '0.37', freshCopyUsesEditedFactor: '0.81',
    hiddenTabCopyRetainsCapturedFactor: '0.53', hiddenTabSuccessRetained: true,
    timeoutShowsManualFallback: true, lateTimeoutSuccessIgnored: true,
    timeoutRetryUsesCurrentFixture: true }));
} finally {
  await browser.close();
  await gpuLock.release();
}
