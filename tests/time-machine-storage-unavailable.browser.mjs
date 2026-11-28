import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { BUILD_VERSION, CURRENT_VERSIONS, MODEL_MANIFEST_ID, decodeVersions, resolveTimeFromUrl } from '../src/time-nav.ts';
import { galaxies, refByAddress } from '../src/catalog.ts';
import { chooseDestination } from '../src/time-machine.ts';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const indexUrl = new URL('index.html', base);
const labUrl = new URL('time-machine-lab.html', base);
const seed = 'NO-STORAGE-TRANSIT';
const dateYears = '100000000.25';
const expectedDateNs = 100_000_000n * 31_557_600_000_000_000n + 31_557_600_000_000_000n / 4n;
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  const destinations = [];
  let servedLaunch = false;
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    for (const key of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, key, {
        configurable: true,
        get() { throw new DOMException('Storage is disabled for this test', 'SecurityError'); },
      });
    }
    const replaceState = history.replaceState.bind(history);
    let failedReturnStateWrite = false;
    history.replaceState = (state, title, url) => {
      const target = typeof url === 'string' ? new URL(url, location.href) : undefined;
      if (!failedReturnStateWrite && target?.searchParams.get('testFailReturnStateSave') === '1'
        && target.searchParams.get('tmReturn') === '1') {
        failedReturnStateWrite = true;
        throw new DOMException('Injected history-state failure', 'SecurityError');
      }
      return replaceState(state, title, url);
    };
  });
  await page.route('**/*', async route => {
    const request = route.request(), url = new URL(request.url());
    if (!request.isNavigationRequest() || request.resourceType() !== 'document'
      || url.origin !== indexUrl.origin || url.pathname !== indexUrl.pathname) return route.continue();
    if (!servedLaunch) {
      servedLaunch = true;
      return route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><a id="launch" href="time-machine-lab.html">Open transit</a>',
      });
    }
    destinations.push(url);
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><p id="destination">Reached</p>' });
  });

  const departure = new URL(indexUrl);
  departure.searchParams.set('seed', 'DEPARTURE-SEED');
  departure.searchParams.set('system', 'departure-system');
  await page.goto(departure.href, { waitUntil: 'domcontentloaded' });
  await Promise.all([
    page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname),
    page.locator('#launch').click(),
  ]);
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'DEPARTURE-SEED',
    'the real Atlas referrer supplies its seed when optional storage is unavailable');

  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.set('testFailReturnStateSave', '1');
    history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  });
  await page.locator('#transit-seed-input').fill(seed);
  await page.locator('#apply-transit-seed').click();
  await page.locator('#transit-years').fill(dateYears);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator(`[data-lever="${lever}"]`).click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Transit search failed. Start the sequence again to retry.');
  assert.equal(destinations.length, 0, 'a failed return-state write does not navigate');
  assert.equal(await page.locator('#transit-years').isDisabled(), false, 'a failed return-state write unlocks the console for retry');
  await page.evaluate(() => {
    const url = new URL(location.href);
    url.searchParams.delete('testFailReturnStateSave');
    history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`);
  });
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator(`[data-lever="${lever}"]`).click();
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  await page.locator('#destination').waitFor({ state: 'visible' });

  assert.equal(destinations.length, 1, 'a single transit still completes with storage denied');
  const destination = destinations[0];
  assert.equal(destination.searchParams.get('seed'), seed, 'the applied seed drives the destination');
  assert.equal(destination.searchParams.get('date'), expectedDateNs.toString(), 'the exact destination date survives storage denial');
  assert.equal(resolveTimeFromUrl(destination.searchParams), expectedDateNs);
  assert.deepEqual(decodeVersions(destination.searchParams.get('wv') || ''), CURRENT_VERSIONS);
  assert.equal(destination.searchParams.get('mv'), MODEL_MANIFEST_ID);
  assert.equal(destination.searchParams.get('bv'), BUILD_VERSION);
  const galaxy = galaxies(seed).find(candidate => candidate.id === destination.searchParams.get('g'));
  assert.ok(galaxy, 'the chosen galaxy resolves from the applied seed');
  assert.ok(refByAddress(galaxy, destination.searchParams.get('system') || ''),
    'the bounded fallback still chooses a real generated system');

  const firstTrip = chooseDestination(seed, 8, 8, `${seed}/temporal-transit/1`);
  assert.ok(firstTrip, 'the deterministic first fallback trip has a destination');
  assert.equal(destination.searchParams.get('g'), firstTrip.galaxy.id,
    'the first storage-denied trip uses the first in-memory trip seed');
  assert.equal(destination.searchParams.get('system'), firstTrip.ref.id);

  assert.equal(destination.searchParams.get('g'), firstTrip.galaxy.id,
    'a failed transit attempt does not consume the deterministic trip identity');
  assert.equal(destination.searchParams.get('system'), firstTrip.ref.id);

  await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname);
  await page.waitForFunction(expected => !document.querySelector('#transit-years')?.disabled
    && document.querySelector('#transit-years')?.value === expected
    && document.querySelector('#transit-seed-value')?.textContent === 'NO-STORAGE-TRANSIT', dateYears);
  assert.deepEqual(new URL(page.url()).searchParams.getAll('tmTrip'), ['1'],
    'the URL return record preserves the completed trip count when sessionStorage is unavailable');
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator(`[data-lever="${lever}"]`).click();
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  await page.locator('#destination').waitFor({ state: 'visible' });
  assert.equal(destinations.length, 2, 'a second transit can complete after browser Back without storage');
  const secondTrip = chooseDestination(seed, 8, 8, `${seed}/temporal-transit/2`);
  assert.ok(secondTrip, 'the deterministic second fallback trip has a destination');
  assert.equal(destinations[1].searchParams.get('g'), secondTrip.galaxy.id,
    'the in-memory fallback counter advances after returning to the console');
  assert.equal(destinations[1].searchParams.get('system'), secondTrip.ref.id);
  assert.deepEqual(pageErrors, [], 'optional storage failures do not escape as browser errors');
  console.log(JSON.stringify({ ok: true, storageDenied: true, repeatTransit: true, exactDateNs: expectedDateNs.toString() }));
} finally {
  await browser.close();
}
