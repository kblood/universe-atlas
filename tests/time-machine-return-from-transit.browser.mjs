import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { yearsToDate } from '../src/world-time.ts';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const indexUrl = new URL('index.html', base);
const labUrl = new URL('time-machine-lab.html', base);
const lock = await acquireGpuLock({ owner: 'Temporal Transit return-from-transit recovery', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(labUrl.href, { waitUntil: 'networkidle' });

  const targetDate = '100000000.25';
  await page.locator('#transit-seed-input').fill('RETURN-TRANSIT-2026');
  await page.locator('#apply-transit-seed').click();
  await page.evaluate(() => {
    const nativeReplaceState = history.replaceState.bind(history);
    history.replaceState({ appRouter: { entryId: 'transit-history-preservation' } }, '', location.href);
    history.replaceState = (state, title, url) => {
      if (url && new URL(String(url), location.href).searchParams.has('tmReturn')) {
        sessionStorage.setItem('__transitHistoryStateAtDeparture', JSON.stringify(state));
      }
      return nativeReplaceState(state, title, url);
    };
  });
  await page.locator('#transit-years').fill(targetDate);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    await page.locator(`[data-lever="${lever}"]`).click();
  }
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  await page.waitForLoadState('domcontentloaded', { timeout: 60000 });
  const departureHistoryState = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__transitHistoryStateAtDeparture') || 'null'));
  assert.deepEqual(departureHistoryState.appRouter, { entryId: 'transit-history-preservation' },
    'saving a return query preserves unrelated host-router state on the history entry');
  assert.equal(Object.hasOwn(departureHistoryState, 'atlasTemporalTransitDraft'), false,
    'starting transit removes only Temporal Transit draft data from history state');

  await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname);
  await page.waitForFunction(expected => document.querySelector('#transit-years')?.value === expected
    && document.querySelector('#transit-seed-value')?.textContent === 'RETURN-TRANSIT-2026', targetDate);
  const returnedConsoleUrl = new URL(page.url());
  assert.deepEqual(returnedConsoleUrl.searchParams.getAll('tmReturn'), ['1']);
  assert.deepEqual(returnedConsoleUrl.searchParams.getAll('tmSeed'), ['RETURN-TRANSIT-2026']);
  assert.deepEqual(returnedConsoleUrl.searchParams.getAll('tmYears'), [targetDate]);
  assert.deepEqual(returnedConsoleUrl.searchParams.getAll('tmAtlasReferrer'), ['0']);
  assert.deepEqual(returnedConsoleUrl.searchParams.getAll('tmTrip'), ['1']);
  assert.equal(await page.locator('#transit-years').inputValue(), targetDate,
    'returning from a completed transit preserves the chosen destination time');
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'RETURN-TRANSIT-2026',
    'returning preserves the applied destination seed');
  assert.equal(await page.locator('#transit-years').isEnabled(), true);
  assert.equal(await page.locator('#use-departure-time').isEnabled(), true);
  assert.equal(await page.locator('#transit-checkpoint').isEnabled(), true);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    assert.equal(await page.locator(`[data-lever="${lever}"]`).isEnabled(), true, `${lever} is available for another transit`);
  }
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step');
  assert.equal(await page.locator('[data-lever="lock"]').getAttribute('aria-current'), null);
  assert.equal(await page.locator('[data-lever="dematerialize"]').getAttribute('aria-current'), null);

  await page.locator('[data-lever="coordinates"]').click();
  assert.equal(await page.locator('[data-lever="lock"]').getAttribute('aria-current'), 'step',
    'a new transit can begin at coordinates after browser Back');
  const revisedDate = '200000000.5';
  await page.locator('#transit-years').fill(revisedDate);
  assert.equal(await page.locator('#transit-years').inputValue(), revisedDate);
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step',
    'changing the restored destination disarms the old partial sequence');
  const revisedUrl = new URL(page.url());
  for (const key of ['tmReturn', 'tmSeed', 'tmYears', 'tmOrigin', 'tmAtlasReferrer', 'tmTrip']) {
    assert.deepEqual(revisedUrl.searchParams.getAll(key), [], `editing the destination removes stale ${key} return state`);
  }
  assert.match(await page.locator('#status').textContent(), /Destination time changed/);

  const preservedOrigin = await page.locator('#return-origin').getAttribute('href');
  await page.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 30000 });
  await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname, { timeout: 30000 });
  await page.waitForFunction(expected => document.querySelector('#transit-years')?.value === expected,
    revisedDate, { timeout: 10000 });
  assert.equal(await page.locator('#transit-years').inputValue(), revisedDate,
    'Forward then Back preserves the locally edited destination draft');
  assert.equal(await page.locator('#return-origin').getAttribute('href'), preservedOrigin,
    'history restoration keeps the original departure return address after stale return-query cleanup');
  const historyRestoredUrl = new URL(page.url());
  for (const key of ['tmReturn', 'tmSeed', 'tmYears', 'tmOrigin', 'tmAtlasReferrer', 'tmTrip']) {
    assert.deepEqual(historyRestoredUrl.searchParams.getAll(key), [], `the restored draft does not revive stale ${key} state`);
  }

  const invalidDraft = 'not-a-destination-time';
  await page.locator('#transit-years').fill(invalidDraft);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    await page.locator(`[data-lever="${lever}"]`).click();
  }
  assert.equal(await page.locator('#transit-years').inputValue(), invalidDraft,
    'an invalid destination remains editable after transit validation rejects it');
  assert.equal(await page.locator('#transit-years').getAttribute('aria-invalid'), 'true');
  assert.match(await page.locator('#transit-time-error').textContent(), /Destination time is invalid/);
  assert.equal(new URL(page.url()).pathname, labUrl.pathname,
    'invalid destination validation keeps the user in the console');

  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(expected => document.querySelector('#transit-years')?.value === expected,
    invalidDraft, { timeout: 10000 });
  assert.equal(await page.locator('#transit-years').inputValue(), invalidDraft,
    'reloading the console restores the raw invalid destination draft');
  assert.equal(await page.locator('#return-origin').getAttribute('href'), preservedOrigin,
    'reloading the invalid draft retains its departure address');
  const reloadedDraftUrl = new URL(page.url());
  for (const key of ['tmReturn', 'tmSeed', 'tmYears', 'tmOrigin', 'tmAtlasReferrer', 'tmTrip']) {
    assert.deepEqual(reloadedDraftUrl.searchParams.getAll(key), [], `reload does not revive stale ${key} return state`);
  }

  const correctedDate = '300000000.75';
  await page.locator('#transit-years').fill(correctedDate);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    await page.locator(`[data-lever="${lever}"]`).click();
  }
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  assert.equal(new URL(page.url()).searchParams.get('date'), yearsToDate(correctedDate).toString(),
    'correcting the restored invalid draft enables a new transit');

  const atlasOrigin = new URL(page.url());
  assert.equal(atlasOrigin.searchParams.get('seed'), 'RETURN-TRANSIT-2026',
    'the Atlas origin seed differs from the returned destination seed');
  const returnedFromAtlas = new URL(labUrl);
  for (const [key, value] of Object.entries({
    tmReturn: '1', tmSeed: 'DESTINATION-B', tmYears: targetDate,
    tmOrigin: atlasOrigin.href, tmAtlasReferrer: '1', tmTrip: '1',
  })) returnedFromAtlas.searchParams.set(key, value);
  await page.goto(returnedFromAtlas.href, { waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'DESTINATION-B');
  assert.equal(await page.locator('#return-origin').getAttribute('href'), atlasOrigin.href);
  await page.evaluate(() => {
    const nativeReplaceState = history.replaceState.bind(history);
    window.__failReturnQueryCleanup = true;
    history.replaceState = (state, title, url) => {
      const current = new URL(location.href);
      const target = new URL(typeof url === 'string' ? url : location.href, location.href);
      if (window.__failReturnQueryCleanup && current.searchParams.has('tmReturn')
        && !target.searchParams.has('tmReturn')) {
        window.__failReturnQueryCleanup = false;
        throw new DOMException('Controlled URL and draft write failure', 'SecurityError');
      }
      return nativeReplaceState(state, title, url);
    };
  });
  await page.locator('#transit-years').fill('150000000.125');
  assert.equal(new URL(page.url()).searchParams.get('tmReturn'), '1',
    'a failed atomic draft write leaves the return URL record intact');
  assert.equal(await page.evaluate(() => history.state?.atlasTemporalTransitDraft), undefined,
    'a failed atomic draft write does not leave a newer draft paired with the old return URL');
  assert.match(await page.locator('#status').textContent(), /could not save this draft for reload restoration/,
    'a failed atomic write reports that reload restoration was not saved');
  await page.locator('#transit-seed-input').fill('UNAPPLIED-SEED-C');
  await page.locator('#transit-years').fill(revisedDate);
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'DESTINATION-B',
    'editing time leaves the unapplied seed draft separate from the destination seed');
  assert.deepEqual(new URL(page.url()).searchParams.getAll('tmSeed'), [],
    'editing time clears the stale return seed from the URL');
  await page.reload({ waitUntil: 'domcontentloaded' });
  assert.equal(await page.locator('#transit-years').inputValue(), revisedDate);
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'DESTINATION-B',
    'reloading a date draft keeps the applied destination seed instead of the Atlas origin seed');
  assert.equal(await page.locator('#transit-seed-input').inputValue(), 'DESTINATION-B',
    'reloading drops the unapplied seed input draft');
  assert.equal(await page.locator('#return-origin').getAttribute('href'), atlasOrigin.href,
    'reloading keeps the Atlas return address');
  for (const lever of ['coordinates', 'lock', 'dematerialize']) {
    await page.locator(`[data-lever="${lever}"]`).click();
  }
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  assert.equal(new URL(page.url()).searchParams.get('seed'), 'DESTINATION-B',
    'the next transit uses the destination seed restored from the date draft');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, returnedToLab: true, destinationPreserved: true, sequenceRestarted: true,
    unrelatedHistoryStatePreserved: true,
    editedReturnRecordCleared: true, forwardBackPreservedDraft: true, forwardBackPreservedOrigin: true,
    invalidDraftValidationBlocksTransit: true, invalidDraftSurvivesReload: true, correctedDraftCanTransit: true }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
