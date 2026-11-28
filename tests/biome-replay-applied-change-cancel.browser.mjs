import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/biome-lab.html';
const lock = await acquireGpuLock({ owner: 'Biome Lab applied replay change cancels pending copy', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { writes: [], deadlines: [], deadlineCallbacks: [], cleared: [], pending: [], holdNext: false };
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(url) {
          state.writes.push(url);
          if (state.writes.length > 1 && !state.holdNext) return Promise.resolve();
          state.holdNext = false;
          return new Promise(resolve => {
            state.pending.push({ resolve });
            if (state.writes.length === 1) window.__resolveFirstBiomeReplayCopy = resolve;
          });
        },
      },
    });
    window.setTimeout = (callback, delay, ...args) => {
      const timer = set(callback, delay, ...args);
      if (delay === 15_000) { state.deadlines.push(timer); state.deadlineCallbacks.push(callback); }
      return timer;
    };
    window.clearTimeout = timer => {
      if (state.deadlines.includes(timer)) state.cleared.push(timer);
      return clear(timer);
    };
    window.__biomeReplayChangeCopy = state;
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biomeLab?.ready === true, undefined, { timeout: 180000 });
  const initiallyApplied = await page.evaluate(() => window.__biomeLab.config);

  const initialUrl = page.url();
  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => window.__biomeReplayChangeCopy.writes.length === 1);
  assert.equal(await page.evaluate(() => window.__biomeReplayChangeCopy.writes[0]), initialUrl,
    'the pending clipboard write captures the current applied replay URL');
  await page.waitForFunction(() => window.__biomeReplayChangeCopy.deadlines.length === 1);
  const deadline = await page.evaluate(() => window.__biomeReplayChangeCopy.deadlines[0]);

  await page.locator('#show-vegetation').uncheck();
  await page.waitForFunction(() => new URL(location.href).searchParams.get('vegetation') === '0');
  const cancelled = await page.evaluate(() => ({
    cleared: [...window.__biomeReplayChangeCopy.cleared],
    fallbackHidden: document.querySelector('#replay-link-fallback').hidden,
  }));
  assert.ok(cancelled.cleared.includes(deadline), 'applying a changed replay URL clears the stale clipboard timeout');
  assert.equal(cancelled.fallbackHidden, true, 'cancelling the stale copy does not reveal a fallback for the old URL');

  await page.evaluate(() => window.__resolveFirstBiomeReplayCopy());
  await page.waitForTimeout(20);
  assert.doesNotMatch(await page.locator('#status').textContent(), /Replay link copied/,
    'late clipboard success cannot claim that the superseded replay URL was copied');
  assert.equal(await page.locator('#replay-link-fallback').isHidden(), true);

  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Replay link copied'));
  const writes = await page.evaluate(() => [...window.__biomeReplayChangeCopy.writes]);
  assert.equal(writes.length, 2, 'a fresh copy can start without waiting for superseded clipboard work');
  assert.equal(new URL(writes[1]).searchParams.get('vegetation'), '0', 'the retry captures the current applied setting');

  await page.evaluate(() => { window.__biomeReplayChangeCopy.holdNext = true; });
  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => window.__biomeReplayChangeCopy.writes.length === 3
    && window.__biomeReplayChangeCopy.deadlines.length === 3);
  const timedOutUrl = await page.evaluate(() => window.__biomeReplayChangeCopy.writes[2]);
  assert.equal(timedOutUrl, await page.evaluate(() => location.href), 'the timed-out request retains the current applied replay URL');
  await page.evaluate(() => window.__biomeReplayChangeCopy.deadlineCallbacks[2]());
  await page.waitForFunction(() => document.querySelector('#status')?.textContent
    .includes('Clipboard confirmation did not arrive within 15 seconds.'));
  const timeoutStatus = await page.locator('#status').textContent();
  assert.equal(await page.locator('#replay-link-fallback').isVisible(), true, 'the clipboard timeout reveals the manual replay URL');
  assert.equal(await page.locator('#replay-link-url').inputValue(), timedOutUrl,
    'manual fallback preserves the exact URL captured before timeout');
  assert.ok(await page.evaluate(() => window.__biomeReplayChangeCopy.cleared.includes(window.__biomeReplayChangeCopy.deadlines[2])),
    'the timed-out request clears its deadline when retired');
  await page.evaluate(async () => {
    const pending = window.__biomeReplayChangeCopy.pending[1];
    pending.resolve();
    await Promise.resolve();
  });
  await page.waitForTimeout(20);
  assert.equal(await page.locator('#status').textContent(), timeoutStatus,
    'a late clipboard success cannot overwrite the timeout feedback');
  assert.equal(await page.locator('#replay-link-fallback').isVisible(), true, 'a late clipboard success cannot hide the manual URL fallback');

  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Replay link copied. It restores the seed'));
  const timeoutRetryUrl = new URL(await page.evaluate(() => window.__biomeReplayChangeCopy.writes.at(-1)));
  assert.equal(timeoutRetryUrl.searchParams.get('vegetation'), '0', 'retry after timeout uses the currently applied vegetation setting');
  assert.equal(await page.locator('#replay-link-fallback').isHidden(), true, 'successful retry hides the manual URL fallback');

  const currentAppliedUrl = page.url();
  await page.evaluate(() => { window.__biomeReplayChangeCopy.holdNext = true; });
  await page.locator('#copy-replay-link').click();
  await page.waitForFunction(() => window.__biomeReplayChangeCopy.writes.length === 5
    && window.__biomeReplayChangeCopy.deadlines.length === 5);
  await page.locator('#biome-seed').fill('unapplied-seed-during-replay-copy');
  await page.locator('#primary-biome').selectOption('tundra');
  await page.locator('#blend-biome').selectOption('wetland');
  assert.equal(await page.locator('#draft-settings-notice').isVisible(), true,
    'changing seed and biome fields during clipboard wait leaves them as visible drafts');
  assert.equal(page.url(), currentAppliedUrl,
    'draft-only edits do not change the replay URL captured by the pending copy');
  await page.evaluate(() => {
    document.querySelector('#status').textContent = 'Draft-only edits applied while clipboard confirmation is pending.';
    window.__biomeReplayChangeCopy.pending.at(-1).resolve();
  });
  await page.waitForFunction(() => document.querySelector('#status')?.textContent
    .startsWith('Replay link copied. It restores the seed'));
  const draftSafeUrl = new URL(await page.evaluate(() => window.__biomeReplayChangeCopy.writes.at(-1)));
  assert.equal(draftSafeUrl.href, currentAppliedUrl, 'the completed copy still contains the applied replay URL');
  assert.equal(draftSafeUrl.searchParams.get('seed'), initiallyApplied.seed,
    'the copied URL retains the applied seed rather than the draft');
  assert.equal(draftSafeUrl.searchParams.get('primary'), initiallyApplied.biome,
    'the copied URL retains the applied primary biome rather than the draft');
  assert.notEqual(draftSafeUrl.searchParams.get('seed'), 'unapplied-seed-during-replay-copy');
  assert.notEqual(draftSafeUrl.searchParams.get('primary'), 'tundra');
  assert.notEqual(draftSafeUrl.searchParams.get('blend'), 'wetland');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, appliedChangeCancelsPendingCopy: true,
    staleSuccessIgnored: true, timeoutCleared: true, retryUsesCurrentAppliedUrl: true,
    timeoutShowsAppliedUrlFallback: true, lateTimeoutSuccessIgnored: true, timeoutRetryUsesCurrentAppliedUrl: true,
    draftOnlyChangesPreserveAppliedReplayCopy: true }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
