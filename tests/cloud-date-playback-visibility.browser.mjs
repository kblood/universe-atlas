import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab date playback visibility recovery', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => {
    try {
      const diagnostics = JSON.parse(document.querySelector('#diagnostics').textContent);
      return diagnostics.lab === 'cloud-comparison'
        && diagnostics.applied.worldDateSeconds === 3700
        && !document.querySelector('#date-playback').disabled;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  await page.evaluate(() => {
    window.__cloudPlaybackHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__cloudPlaybackHidden });
    const nativeSetTimeout = window.setTimeout.bind(window), nativeClearTimeout = window.clearTimeout.bind(window);
    const state = { scheduled: [], cleared: [], fired: [], callbacks: new Map() };
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 250) return nativeSetTimeout(callback, delay, ...args);
      const timer = nativeSetTimeout(() => {}, 60_000);
      state.scheduled.push(timer);
      state.callbacks.set(timer, () => callback(...args));
      return timer;
    };
    window.clearTimeout = timer => {
      if (state.callbacks.has(timer)) state.cleared.push(timer);
      return nativeClearTimeout(timer);
    };
    state.fireNext = () => {
      const timer = state.scheduled.find(id => !state.cleared.includes(id) && !state.fired.includes(id));
      if (timer === undefined) throw new Error('No active Cloud date playback timer is queued.');
      state.fired.push(timer);
      nativeClearTimeout(timer);
      state.callbacks.get(timer)?.();
      return timer;
    };
    state.fireStale = timer => {
      nativeClearTimeout(timer);
      state.callbacks.get(timer)?.();
    };
    state.activeCount = () => state.scheduled.filter(timer =>
      !state.cleared.includes(timer) && !state.fired.includes(timer)).length;
    window.__cloudPlaybackTimers = state;
  });
  const playback = page.locator('#date-playback');
  await playback.click();
  await page.waitForFunction(() => document.querySelector('#date-playback').getAttribute('aria-pressed') === 'true');
  assert.equal(await page.locator('#date-direction').isDisabled(), true,
    'playback direction cannot be changed while date ticks are active');
  const hiddenPlaybackTimer = await page.evaluate(() => window.__cloudPlaybackTimers.scheduled.at(-1));

  await page.evaluate(() => {
    window.__cloudPlaybackHidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.querySelector('#date-playback').getAttribute('aria-pressed') === 'false'
    && document.querySelector('#date-playback-status').textContent.includes('Paused because the page is hidden'));
  assert.equal(await page.locator('#date-direction').isDisabled(), false,
    'pausing for a hidden page restores direction selection');
  assert.equal(await page.locator('#date').inputValue(), '3700', 'hiding pauses before a later playback tick changes the applied date');
  assert.ok(await page.evaluate(timer => window.__cloudPlaybackTimers.cleared.includes(timer), hiddenPlaybackTimer),
    'hiding clears the active playback timer');

  await page.evaluate(() => {
    window.__cloudPlaybackHidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => !document.querySelector('#date-playback').disabled);
  assert.equal(await playback.getAttribute('aria-pressed'), 'false', 'returning to the page does not resume playback automatically');
  assert.equal(await page.locator('#date').inputValue(), '3700', 'the paused applied date is retained on return');

  await playback.click();
  const resumedPlaybackTimer = await page.evaluate(() => window.__cloudPlaybackTimers.scheduled.at(-1));
  await page.evaluate(timer => window.__cloudPlaybackTimers.fireStale(timer), hiddenPlaybackTimer);
  assert.equal(await page.locator('#date').inputValue(), '3700',
    'a queued callback from before hiding cannot advance a manually resumed playback');
  assert.equal(await page.evaluate(() => window.__cloudPlaybackTimers.activeCount()), 1,
    'the stale callback cannot orphan the current timer or schedule a second playback chain');
  assert.equal(await page.evaluate(() => window.__cloudPlaybackTimers.scheduled.at(-1)), resumedPlaybackTimer,
    'the resumed playback keeps ownership of its timer');
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '3710'
    && JSON.parse(document.querySelector('#diagnostics').textContent).applied.worldDateSeconds === 3710,
  undefined, { timeout: 10000 });
  assert.equal(await playback.getAttribute('aria-pressed'), 'true', 'manual resume remains available after returning');

  const pagehidePlaybackTimer = await page.evaluate(() => window.__cloudPlaybackTimers.scheduled.at(-1));
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.waitForFunction(() => document.querySelector('#date-playback').getAttribute('aria-pressed') === 'false'
    && document.querySelector('#date-playback-status').textContent.includes('Paused because the page was left'));
  assert.equal(await page.locator('#date').inputValue(), '3710', 'pagehide pauses before another playback tick changes the applied date');
  assert.ok(await page.evaluate(timer => window.__cloudPlaybackTimers.cleared.includes(timer), pagehidePlaybackTimer),
    'pagehide clears the active playback timer');
  await page.evaluate(timer => window.__cloudPlaybackTimers.fireStale(timer), pagehidePlaybackTimer);
  assert.equal(await page.locator('#date').inputValue(), '3710', 'a late pagehide timer callback cannot advance the date while away');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  assert.equal(await playback.getAttribute('aria-pressed'), 'false', 'BFCache return does not resume date playback automatically');
  assert.equal(await page.locator('#date').inputValue(), '3710', 'BFCache return retains the last applied date');
  await playback.click();
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '3720'
    && JSON.parse(document.querySelector('#diagnostics').textContent).applied.worldDateSeconds === 3720,
  undefined, { timeout: 10000 });
  assert.equal(await playback.getAttribute('aria-pressed'), 'true', 'manual playback resumes from the retained date after pagehide');

  await playback.click();
  await page.waitForFunction(() => document.querySelector('#date-playback').getAttribute('aria-pressed') === 'false');
  await page.evaluate(() => {
    const date = document.querySelector('#date');
    date.max = '3730';
    date.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await page.locator('#date').inputValue(), '3720', 'the bounded fixture starts one step before its forward limit');
  await playback.click();
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '3730'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'false'
    && document.querySelector('#date-playback-status').textContent.includes('Reached 3730 seconds'),
  undefined, { timeout: 10000 });
  assert.equal(await playback.isDisabled(), true, 'forward playback cannot restart while already at its maximum');
  await page.locator('#date-direction').selectOption('backward');
  assert.equal(await playback.isDisabled(), false, 'changing direction at the maximum enables playback back into the range');
  await playback.click();
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '3720'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'true',
  undefined, { timeout: 10000 });
  await playback.click();
  assert.equal(await playback.getAttribute('aria-pressed'), 'false', 'playback can be paused after reversing at the boundary');

  await page.locator('#date').evaluate(element => {
    element.value = '10';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('#date').value === '10'
    && JSON.parse(document.querySelector('#diagnostics').textContent).applied.worldDateSeconds === 10);
  assert.equal(await page.locator('#date-direction').inputValue(), 'backward');
  assert.equal(await playback.isEnabled(), true, 'backward playback can start one step above the lower boundary');
  await playback.click();
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '0'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'false'
    && document.querySelector('#date-playback-status').textContent.includes('Reached 0 seconds'),
  undefined, { timeout: 10000 });
  assert.equal(await playback.isDisabled(), true, 'backward playback cannot restart at its minimum');
  await page.locator('#date-direction').selectOption('forward');
  assert.equal(await playback.isEnabled(), true, 'forward playback can restart from the lower boundary');
  await playback.click();
  await page.evaluate(() => window.__cloudPlaybackTimers.fireNext());
  await page.waitForFunction(() => document.querySelector('#date').value === '10'
    && document.querySelector('#date-playback').getAttribute('aria-pressed') === 'true',
  undefined, { timeout: 10000 });
  await playback.click();
  assert.equal(await playback.getAttribute('aria-pressed'), 'false', 'forward playback from the minimum remains manually pausable');

  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, hiddenPagePausedPlayback: true, hiddenTimerDidNotAdvance: true,
    hiddenAndPagehideTimersCancelled: true, staleTimerCannotJoinResumedPlayback: true, noWallClockPlaybackWaits: true,
    visiblePageDidNotAutoResume: true, manualResumeAdvancedOneStep: true,
    pagehidePausedPlayback: true, pagehideTimerDidNotAdvance: true, pageshowRequiresManualResume: true,
    forwardBoundaryPaused: true, backwardDirectionRestartsFromBoundary: true,
    backwardBoundaryPaused: true, forwardDirectionRestartsFromMinimum: true }));
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
