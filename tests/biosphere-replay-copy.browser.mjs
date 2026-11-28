import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'Biosphere replay copy date change regression', capture: false, timeoutMs: 30000 });
let browser;
let page;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('biosphere-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready, undefined, { timeout: 60000 });
  const initialDate = await page.evaluate(() => window.__biosphereLab.dated.dateMyr);

  await page.evaluate(() => {
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const state = { calls: [], deferred: [], holdNext: false };
    state.restore = async () => {
      try {
        for (const pending of state.deferred) pending.resolve();
        // The app attached its fulfillment/rejection callbacks before these awaiters.
        await Promise.allSettled(state.deferred.map(pending => pending.promise));
      } finally {
        if (original) Object.defineProperty(navigator, 'clipboard', original);
        else delete navigator.clipboard;
        delete window.__biosphereReplayCopyTest;
      }
    };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(url) {
          state.calls.push(url);
          if (state.calls.length > 2 && !state.holdNext) return Promise.resolve();
          state.holdNext = false;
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
    window.__biosphereReplayCopyTest = state;
  });

  const worldStatus = page.locator('#world-date-link-status');
  const inspectionStatus = page.locator('#inspection-link-status');
  await page.locator('#copy-world-date-link').click();
  assert.equal(await worldStatus.textContent(), 'Copying applied world/date link…');
  await page.locator('#copy-inspection-link').click();
  assert.equal(await inspectionStatus.textContent(), 'Copying applied inspection link…');
  assert.equal(await worldStatus.textContent(), 'Copying applied world/date link…', 'both copy requests stay pending independently');
  const pendingCalls = await page.evaluate(() => [...window.__biosphereReplayCopyTest.calls]);
  assert.equal(pendingCalls.length, 2);
  for (const value of pendingCalls) assert.equal(new URL(value).searchParams.get('dateMyr'), String(initialDate));

  const dateInput = page.locator('#date-myr');
  const minDate = Number(await dateInput.getAttribute('min'));
  const maxDate = Number(await dateInput.getAttribute('max'));
  const nextDate = initialDate < maxDate ? initialDate + 1 : initialDate - 1;
  assert.ok(Number.isInteger(nextDate) && nextDate >= minDate && nextDate <= maxDate);
  await dateInput.fill(String(nextDate));
  await dateInput.press('Enter');
  await page.waitForFunction(expected => window.__biosphereLab?.ready && window.__biosphereLab.dated.dateMyr === expected, nextDate);
  const target = await page.evaluate(() => {
    const lab = window.__biosphereLab;
    return {
      seed: lab.world.seed,
      profile: lab.world.profile,
      date: lab.dated.dateMyr,
      mode: lab.mode,
      speciesId: lab.selectedSpeciesId,
      speciesIds: lab.world.species.map(species => species.id),
      habitatId: lab.habitatId,
      habitatIds: lab.world.habitats.map(habitat => habitat.id),
      preferredGrowthStage: document.querySelector('#growth-stage').value,
      neutralMaterial: String(document.querySelector('#neutral-material').checked),
    };
  });
  const expectedWorldStatus = `Link target: ${target.seed} · ${target.profile} · ${nextDate} Myr.`;
  const expectedInspectionStatus = `Inspection target: ${target.seed} · ${nextDate} Myr · ${target.mode}.`;
  const worldFallbackValue = await page.locator('#world-date-link').inputValue();
  const inspectionFallbackValue = await page.locator('#inspection-link').inputValue();
  async function assertCurrentTarget() {
    assert.equal(await worldStatus.textContent(), expectedWorldStatus);
    assert.equal(await inspectionStatus.textContent(), expectedInspectionStatus);
    assert.equal(await page.locator('#world-date-link').evaluate(input => input.hidden), true);
    assert.equal(await page.locator('#inspection-link').evaluate(input => input.hidden), true);
    assert.equal(await page.locator('#world-date-link').inputValue(), worldFallbackValue, 'stale clipboard results must not replace the world/date fallback value');
    assert.equal(await page.locator('#inspection-link').inputValue(), inspectionFallbackValue, 'stale clipboard results must not replace the inspection fallback value');
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'date-myr', 'stale clipboard results must not take date input focus');
  }
  await assertCurrentTarget();

  await page.evaluate(async () => {
    const pending = window.__biosphereReplayCopyTest.deferred;
    pending[0].resolve();
    pending[1].reject(new Error('Controlled stale inspection clipboard rejection'));
    // Awaiting the same promises drains the app's already registered reactions.
    await Promise.allSettled(pending.map(request => request.promise));
  });
  await assertCurrentTarget();

  await page.locator('#copy-world-date-link').click();
  await page.waitForFunction(() => document.querySelector('#world-date-link-status')?.textContent === 'Applied world/date link copied.');
  await page.locator('#copy-inspection-link').click();
  await page.waitForFunction(() => document.querySelector('#inspection-link-status')?.textContent === 'Applied inspection link copied. Camera is not included.');
  const calls = await page.evaluate(() => [...window.__biosphereReplayCopyTest.calls]);
  assert.equal(calls.length, 4, 'each link can be retried after its pending request became stale');
  const worldUrl = new URL(calls[2]);
  const inspectionUrl = new URL(calls[3]);
  for (const url of [worldUrl, inspectionUrl]) {
    for (const [key, value] of [['seed', target.seed], ['profile', target.profile], ['dateMyr', String(nextDate)]]) {
      assert.deepEqual(url.searchParams.getAll(key), [value], `${key} uses the newly applied world/date`);
    }
    assert.ok(url.searchParams.get('biosphereVersion'), 'the replay URL identifies the biosphere version');
  }
  for (const key of ['inspection', 'selectedSpeciesId', 'mode', 'habitatId', 'preferredGrowthStage', 'neutralMaterial']) {
    assert.equal(worldUrl.searchParams.has(key), false, `world/date replay excludes ${key}`);
  }
  const inspectionFields = {
    inspection: '1', selectedSpeciesId: target.speciesId, mode: target.mode,
    habitatId: target.habitatId, preferredGrowthStage: target.preferredGrowthStage,
    neutralMaterial: target.neutralMaterial,
  };
  for (const [key, value] of Object.entries(inspectionFields)) {
    assert.deepEqual(inspectionUrl.searchParams.getAll(key), [value], `inspection replay preserves the current ${key}`);
  }
  assert.ok(target.speciesIds.includes(target.speciesId), 'inspection targets a species in the applied world');
  assert.ok(target.habitatIds.includes(target.habitatId), 'inspection targets a habitat in the applied world');
  assert.ok(['nursery', 'community', 'lineage'].includes(target.mode));
  assert.ok(['adult', 'juvenile'].includes(target.preferredGrowthStage));
  assert.ok(['true', 'false'].includes(target.neutralMaterial));
  assert.equal(await page.locator('#world-date-link').evaluate(input => input.hidden), true);
  assert.equal(await page.locator('#inspection-link').evaluate(input => input.hidden), true);

  const currentMode=await page.evaluate(()=>window.__biosphereLab.mode);
  const alternateMode=['nursery','community','lineage'].find(mode=>mode!==currentMode);
  assert.ok(alternateMode,'the applied inspection has another supported view mode');
  await page.evaluate(()=>{window.__biosphereReplayCopyTest.holdNext=true;});
  await page.locator('#copy-inspection-link').click();
  await page.waitForFunction(()=>window.__biosphereReplayCopyTest.calls.length===5
    &&document.querySelector('#inspection-link-status')?.textContent==='Copying applied inspection link…');
  await page.locator('#lab-mode').selectOption(alternateMode);
  await page.waitForFunction(mode=>window.__biosphereLab?.ready&&window.__biosphereLab.mode===mode,alternateMode,{timeout:90000});
  const modeTarget=await page.evaluate(()=>({seed:window.__biosphereLab.world.seed,date:window.__biosphereLab.dated.dateMyr,
    mode:window.__biosphereLab.mode}));
  const modeTargetStatus=`Inspection target: ${modeTarget.seed} · ${modeTarget.date} Myr · ${modeTarget.mode}.`;
  assert.equal(await inspectionStatus.textContent(),modeTargetStatus,
    'changing the applied inspection mode cancels the old link and reports the new target');
  await page.evaluate(async()=>{
    const pending=window.__biosphereReplayCopyTest.deferred[2];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await inspectionStatus.textContent(),modeTargetStatus,
    'a late clipboard success for the previous mode cannot replace the current inspection target');
  await page.locator('#copy-inspection-link').click();
  await page.waitForFunction(()=>document.querySelector('#inspection-link-status')?.textContent==='Applied inspection link copied. Camera is not included.');
  const modeRetryUrl=new URL(await page.evaluate(()=>window.__biosphereReplayCopyTest.calls.at(-1)));
  assert.deepEqual(modeRetryUrl.searchParams.getAll('mode'),[modeTarget.mode],
    'retrying the inspection copy uses the newly applied mode');

  await page.evaluate(() => { window.__biosphereReplayCopyTest.holdNext = true; });
  await page.locator('#copy-world-date-link').click();
  await page.waitForFunction(() => window.__biosphereReplayCopyTest.calls.length === 7
    && document.querySelector('#world-date-link-status')?.textContent === 'Copying applied world/date link…');
  await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    window.dispatchEvent(new Event('pageshow'));
  });
  const restoredStatus = 'Page restored. The clipboard result is unknown; check your clipboard or copy this link again.';
  assert.equal(await worldStatus.textContent(), restoredStatus,
    'restoring from BFCache reports an unknown clipboard outcome instead of a false success');
  await page.evaluate(async () => {
    const pending = window.__biosphereReplayCopyTest.deferred.at(-1);
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await worldStatus.textContent(), restoredStatus,
    'a late clipboard success after page restoration cannot overwrite the unknown-outcome status');
  await page.locator('#copy-world-date-link').click();
  await page.waitForFunction(() => document.querySelector('#world-date-link-status')?.textContent === 'Applied world/date link copied.');
  const pagehideRetryUrl = new URL(await page.evaluate(() => window.__biosphereReplayCopyTest.calls.at(-1)));
  assert.deepEqual(pagehideRetryUrl.searchParams.getAll('dateMyr'), [String(nextDate)],
    'a retry after page restoration copies the currently applied date');

  await page.evaluate(() => {
    const state = window.__biosphereReplayCopyTest;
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
    state.holdNext = true;
  });
  await page.locator('#copy-world-date-link').click();
  await page.waitForFunction(() => window.__biosphereReplayCopyTest.calls.length === 9
    && window.__biosphereReplayCopyTest.timeouts.length === 1
    && document.querySelector('#world-date-link-status')?.textContent === 'Copying applied world/date link…');
  const timedOutWorldLink = await page.evaluate(() => window.__biosphereReplayCopyTest.calls[8]);
  await page.evaluate(() => { window.__biosphereReplayCopyTest.holdNext = true; });
  await page.locator('#copy-inspection-link').click();
  await page.waitForFunction(() => window.__biosphereReplayCopyTest.calls.length === 10
    && window.__biosphereReplayCopyTest.timeouts.length === 2
    && document.querySelector('#inspection-link-status')?.textContent === 'Copying applied inspection link…');
  const pendingInspectionLink = await page.evaluate(() => window.__biosphereReplayCopyTest.calls[9]);
  assert.deepEqual(new URL(timedOutWorldLink).searchParams.getAll('dateMyr'), [String(nextDate)]);
  assert.deepEqual(new URL(pendingInspectionLink).searchParams.getAll('mode'), [modeTarget.mode]);

  await page.evaluate(() => window.__biosphereReplayCopyTest.timeouts[0].callback());
  await page.waitForFunction(() => document.querySelector('#world-date-link-status')?.textContent
    .includes('Clipboard did not respond within 15 seconds.'));
  const timeoutStatus = await worldStatus.textContent();
  assert.equal(await page.locator('#world-date-link').isVisible(), true,
    'a timed-out world/date copy exposes its manual fallback');
  assert.equal(await page.locator('#world-date-link').inputValue(), timedOutWorldLink,
    'the fallback retains the exact applied world/date URL captured by the timed-out request');
  assert.equal(await inspectionStatus.textContent(), 'Copying applied inspection link…',
    'timing out the world/date link leaves the independent inspection copy pending');
  assert.equal(await page.locator('#inspection-link').isHidden(), true,
    'the unrelated inspection copy does not reveal a fallback while it remains pending');
  const timeoutTimers = await page.evaluate(() => window.__biosphereReplayCopyTest.timeouts.map(timeout => timeout.cleared));
  assert.deepEqual(timeoutTimers, [true, false], 'only the timed-out world/date deadline is cleared');

  await page.evaluate(async () => {
    const pending = window.__biosphereReplayCopyTest.deferred[5];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await inspectionStatus.textContent(), 'Applied inspection link copied. Camera is not included.',
    'the independent inspection copy can finish successfully after the world/date timeout');
  assert.equal(await page.locator('#inspection-link').isHidden(), true);
  await page.evaluate(async () => {
    const pending = window.__biosphereReplayCopyTest.deferred[4];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await worldStatus.textContent(), timeoutStatus,
    'a late clipboard success cannot overwrite the world/date timeout feedback');
  assert.equal(await page.locator('#world-date-link').inputValue(), timedOutWorldLink,
    'a late clipboard success cannot replace the timed-out world/date fallback');

  await page.locator('#copy-world-date-link').click();
  await page.waitForFunction(() => document.querySelector('#world-date-link-status')?.textContent === 'Applied world/date link copied.');
  const timeoutRetryUrl = new URL(await page.evaluate(() => window.__biosphereReplayCopyTest.calls.at(-1)));
  assert.deepEqual(timeoutRetryUrl.searchParams.getAll('dateMyr'), [String(nextDate)],
    'retry after timeout uses the current applied date');
  assert.equal(await page.locator('#world-date-link').isHidden(), true,
    'successful retry hides the manual fallback');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, initialDate, appliedDate: nextDate, staleSuccessIgnored: true, staleRejectionIgnored: true,
    retryLinksValid: true, inspectionModeChangeInvalidatesPendingCopy: true, modeRetryUsesNewAppliedState: true,
    pagehideUnknownOutcomeRetained: true, pagehideRetryUsesAppliedDate: true,
    worldDateTimeoutShowsFallback: true, timeoutDoesNotCancelInspectionCopy: true,
    lateTimeoutSuccessIgnored: true, timeoutRetryUsesAppliedDate: true }));
} finally {
  try {
    if (page && !page.isClosed()) await page.evaluate(() => window.__biosphereReplayCopyTest?.restore());
  } finally {
    try {
      await browser?.close();
    } finally {
      await lock.release();
    }
  }
}
