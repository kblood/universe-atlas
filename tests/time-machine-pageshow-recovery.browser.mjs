import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const browser = await chromium.launch({ headless: true, args: browserArgs });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}time-machine-lab.html`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    const nativeSetTimeout = window.setTimeout.bind(window);
    const heldTransitWaits = [];
    window.setTimeout = ((callback, delay, ...args) => {
      if (delay === 0) {
        heldTransitWaits.push(callback);
        return nativeSetTimeout(() => {}, 60_000);
      }
      return nativeSetTimeout(callback, delay, ...args);
    });
    const replaceState = history.replaceState.bind(history);
    window.__failNextTransitDraftSave = false;
    history.replaceState = (state, title, url) => {
      if (window.__failNextTransitDraftSave && state?.atlasTemporalTransitDraft) {
        window.__failNextTransitDraftSave = false;
        throw new DOMException('Controlled draft-history failure', 'SecurityError');
      }
      return replaceState(state, title, url);
    };
    window.__heldTransitWaits = heldTransitWaits;
  });

  await page.locator('[data-lever="coordinates"]').click();
  await page.locator('[data-lever="lock"]').click();
  await page.evaluate(() => { window.__failNextTransitDraftSave = true; });
  await page.locator('#transit-years').fill('100000000');
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('could not save this draft for reload restoration'));
  assert.equal(await page.evaluate(() => window.__failNextTransitDraftSave), false,
    'the injected history failure is limited to the single destination draft write');
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step',
    'a draft-save failure still resets a changed destination to the first lever');
  assert.equal(await page.locator('[data-lever="lock"]').getAttribute('aria-current'), null,
    'a draft-save failure cannot leave a stale lock confirmation active');

  await page.locator('[data-lever="coordinates"]').click();
  await page.locator('[data-lever="lock"]').click();
  await page.locator('[data-lever="dematerialize"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Searching the Atlas catalogue'));
  assert.equal(await page.evaluate(() => window.__heldTransitWaits.length), 1, 'the first search wait stays pending for the lifecycle interruption');
  assert.equal(await page.locator('#transit-years').isDisabled(), true);
  assert.equal(await page.locator('[data-lever="coordinates"]').isDisabled(), true);

  const urlBeforeInterruption = page.url();
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Transit was interrupted before departure'));

  assert.equal(page.url(), urlBeforeInterruption, 'an interrupted search does not navigate to a destination');
  assert.equal(await page.locator('#transit-years').isDisabled(), false, 'the destination time is editable again');
  assert.equal(await page.locator('#use-departure-time').isDisabled(), false);
  assert.equal(await page.locator('#transit-checkpoint').isDisabled(), false);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    assert.equal(await page.locator(`[data-lever="${lever}"]`).isDisabled(), false, `${lever} is enabled for a retry`);
  }
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step', 'recovery restarts at coordinates');
  assert.equal(await page.locator('[data-lever="lock"]').getAttribute('aria-current'), null);
  assert.equal(await page.locator('[data-lever="dematerialize"]').getAttribute('aria-current'), null);

  await page.locator('[data-lever="coordinates"]').click();
  assert.equal(await page.locator('[data-lever="lock"]').getAttribute('aria-current'), 'step', 'the recovered sequence accepts its first retry step');
  await page.locator('[data-lever="lock"]').click();
  await page.locator('[data-lever="dematerialize"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Searching the Atlas catalogue'));
  assert.equal(await page.evaluate(() => window.__heldTransitWaits.length), 2, 'the retry starts an independent search wait');
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Transit was interrupted before departure'));
  assert.equal(await page.locator('#transit-years').isDisabled(), false, 'the newer attempt also recovers after its own interruption');

  await page.locator('[data-lever="coordinates"]').click();
  await page.locator('[data-lever="lock"]').click();
  await page.locator('[data-lever="dematerialize"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Searching the Atlas catalogue'));
  assert.equal(await page.evaluate(() => window.__heldTransitWaits.length), 3,
    'a third independent transit attempt reaches its pending catalogue wait');
  const urlBeforeHiddenInterruption = page.url();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  const hiddenStatus = 'Transit was interrupted because the page was hidden. Pull coordinates and set the lock again to retry.';
  await page.waitForFunction(expected => document.querySelector('#status').textContent === expected, hiddenStatus, { timeout: 5000 });
  assert.equal(page.url(), urlBeforeHiddenInterruption, 'a hidden pending transit cannot navigate to a destination');
  assert.equal(await page.locator('#transit-years').isDisabled(), false, 'hidden-page cancellation restores the destination input');
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step',
    'hidden-page recovery restarts the lever sequence at coordinates');
  assert.equal(await page.locator('[data-lever="lock"]').isDisabled(), false);

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  assert.equal(page.url(), urlBeforeHiddenInterruption, 'returning to a visible page does not navigate to the abandoned destination');
  assert.equal(await page.locator('#status').textContent(), hiddenStatus,
    'returning to a visible page retains the hidden-transit interruption feedback');
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step',
    'returning to the visible page keeps retry available without restarting transit');

  const maxDraft = 'x'.repeat(4096);
  await page.locator('#transit-years').fill(maxDraft);
  assert.equal(await page.evaluate(() => history.state?.atlasTemporalTransitDraft?.years?.length), 4096,
    'a draft at the history-state size limit is retained');
  assert.doesNotMatch(await page.locator('#status').textContent(), /could not save this draft/,
    'a draft at the limit reports no persistence warning');
  const oversizedDraft = 'x'.repeat(4097);
  await page.locator('#transit-years').fill(oversizedDraft);
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('could not save this draft for reload restoration'));
  assert.equal(await page.locator('#transit-years').inputValue(), oversizedDraft,
    'the unsaved oversized value remains available in the current page');
  assert.equal(await page.evaluate(() => history.state?.atlasTemporalTransitDraft), undefined,
    'an oversized draft is not left in history state while claiming persistence');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#transit-years');
  assert.notEqual(await page.locator('#transit-years').inputValue(), oversizedDraft,
    'reload does not silently imply that an oversized draft was restored');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, heldSearch: true, interruptedNavigationPrevented: true, controlsRestored: true,
    retryStartsAtCoordinates: true, retryStartsIndependently: true, hiddenTransitCancelled: true,
    hiddenStatusRestoredOnVisible: true, visibleRetryAvailable: true, oversizedDraftPersistenceWarning: true }));
} finally {
  await browser.close();
}
