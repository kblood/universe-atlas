import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { galaxies, refByAddress } from '../src/catalog.ts';
import {
  BUILD_VERSION, CURRENT_VERSIONS, MODEL_MANIFEST_ID, decodeVersions, resolveTimeFromUrl,
} from '../src/time-nav.ts';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const indexUrl = new URL('index.html', base);
const labUrl = new URL('time-machine-lab.html', base);
const seed = 'test-seed';
// Independent integer expectation: Julian years, including the exact quarter year.
const yearNs = 31_557_600_000_000_000n;
const expectedDate = 100_000_000n * yearNs + yearNs / 4n;
const cases = [
  {
    name: 'supported preferences',
    origin: { fate: 'big-rip', quality: 'floor', detail: '0', lighting: '1', trees: '0', horizon: '0' },
    propagated: { fate: 'big-rip', quality: 'floor', detail: '0', trees: '0', horizon: '0' },
  },
  {
    name: 'unsupported values with supported lighting disabled',
    origin: { fate: 'unsupported-fate', quality: 'ultra', detail: 'false', lighting: '0', trees: '1', horizon: 'off' },
    propagated: { lighting: '0' },
  },
];
const lock = await acquireGpuLock({ owner: 'Temporal Transit successful navigation regression', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  for (const scenario of cases) {
    // Each page gets its own context, so seed storage and trip counters start empty.
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    try {
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      const destinations = [];
      let servedLaunch = false;
      await page.route('**/*', async route => {
        const request = route.request();
        const url = new URL(request.url());
        if (request.isNavigationRequest() && request.resourceType() === 'document'
          && url.origin === indexUrl.origin && url.pathname === indexUrl.pathname) {
          if (!servedLaunch) {
            servedLaunch = true;
            return route.fulfill({
              status: 200, contentType: 'text/html',
              body: '<!doctype html><a id="launch" href="time-machine-lab.html">Open transit</a>',
            });
          }
          destinations.push(url);
          // Observe the real navigation without starting the full Atlas renderer.
          return route.fulfill({
            status: 200, contentType: 'text/html',
            body: '<!doctype html><p id="destination">Transit destination reached</p>',
          });
        }
        return route.continue();
      });

      const departure = new URL(indexUrl);
      for (const [key, value] of Object.entries({
        seed: 'departure-seed', g: 'old-galaxy', system: 'old-system', body: 'old-body',
        date: '1', wv: 'old-world-version', mv: 'old-model', bv: 'old-build',
        unrelated: 'do-not-propagate', ...scenario.origin,
      })) departure.searchParams.set(key, value);
      await page.goto(departure.href, { waitUntil: 'domcontentloaded' });
      await Promise.all([
        page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname),
        page.locator('#launch').click(),
      ]);
      await page.locator('#transit-seed-input').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#return-origin').getAttribute('href'), departure.href,
        `${scenario.name}: the console uses the actual Atlas referrer`);
      await page.locator('#transit-seed-input').fill(`  ${seed}  `);
      await page.locator('#apply-transit-seed').click();
      assert.equal(await page.locator('#transit-seed-value').textContent(), seed);
      assert.equal(await page.locator('#transit-seed-input').inputValue(), seed);
      await page.locator('#transit-years').fill('100000000.25');
      await page.locator('[data-lever="coordinates"]').click();
      await page.locator('[data-lever="lock"]').click();
      assert.equal(await page.locator('[data-lever="dematerialize"]').getAttribute('aria-current'), 'step');
      await Promise.all([
        page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 }),
        page.locator('[data-lever="dematerialize"]').click(),
      ]);
      await page.locator('#destination').waitFor({ state: 'visible' });
      assert.equal(destinations.length, 1, `${scenario.name}: one completed destination navigation`);
      const destination = destinations[0];
      assert.equal(page.url(), destination.href);
      const params = destination.searchParams;
      assert.equal(params.get('seed'), seed, 'the applied normalized seed replaces the departure seed');
      assert.equal(params.get('date'), expectedDate.toString(), 'fractional years become exact absolute nanoseconds');
      assert.equal(resolveTimeFromUrl(params), expectedDate, 'the versioned URL does not apply a legacy epoch offset');
      assert.deepEqual(decodeVersions(params.get('wv') || ''), CURRENT_VERSIONS);
      assert.equal(params.get('mv'), MODEL_MANIFEST_ID);
      assert.equal(params.get('bv'), BUILD_VERSION);

      const galaxy = galaxies(seed).find(candidate => candidate.id === params.get('g'));
      assert.ok(galaxy, 'the selected galaxy belongs to the newly applied seed');
      const system = refByAddress(galaxy, params.get('system') || '');
      assert.ok(system, 'the destination system resolves inside the selected generated galaxy');
      assert.equal(system.galaxyId, galaxy.id);
      assert.equal(system.id, params.get('system'));
      for (const [key, value] of Object.entries(scenario.propagated)) {
        assert.equal(params.get(key), value, `${scenario.name}: ${key} is preserved`);
      }
      const expectedKeys = ['seed', 'g', 'system', 'date', 'wv', 'mv', 'bv', ...Object.keys(scenario.propagated)].sort();
      assert.deepEqual([...params.keys()].sort(), expectedKeys,
        `${scenario.name}: unsupported values, old body/address/version fields, and unrelated parameters are omitted`);
      assert.deepEqual(pageErrors, [], `${scenario.name}: no browser page errors`);
    } finally {
      await page.close();
    }
  }
  const departureBodyPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  try {
    const pageErrors = [];
    const departureBodies = [];
    let servedDeparture = false;
    departureBodyPage.on('pageerror', error => pageErrors.push(error.message));
    await departureBodyPage.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.isNavigationRequest() && request.resourceType() === 'document'
        && url.origin === indexUrl.origin && url.pathname === indexUrl.pathname) {
        if (!servedDeparture) {
          servedDeparture = true;
          return route.fulfill({
            status: 200, contentType: 'text/html',
            body: '<!doctype html><a id="launch" href="time-machine-lab.html">Open transit</a>',
          });
        }
        departureBodies.push(url);
        return route.fulfill({
          status: 200, contentType: 'text/html',
          body: '<!doctype html><p id="departure-body">Departure body opened</p>',
        });
      }
      return route.continue();
    });

    const departureBody = new URL(indexUrl);
    for (const [key, value] of Object.entries({
      seed: 'DEPARTURE-BODY-SEED', g: 'departure-galaxy', system: 'departure-system', body: 'departure-body',
      date: '100', fate: 'big-rip', quality: 'floor', detail: '0', lighting: '0', trees: '0', horizon: '0',
      wv: 'old-world-version', mv: 'old-model', bv: 'old-build', unrelated: 'preserve-origin-address',
    })) departureBody.searchParams.set(key, value);
    await departureBodyPage.goto(departureBody.href, { waitUntil: 'domcontentloaded' });
    await Promise.all([
      departureBodyPage.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname),
      departureBodyPage.locator('#launch').click(),
    ]);
    const openDepartureBody = departureBodyPage.locator('#open-departure-location');
    await openDepartureBody.waitFor({ state: 'visible' });
    assert.equal(await openDepartureBody.isEnabled(), true, 'a valid departure body exposes its selected-date action');
    await departureBodyPage.locator('#transit-years').fill('22000000001');
    assert.equal(await openDepartureBody.isDisabled(), true, 'a selected date past the departure timeline boundary cannot open the body');
    const selectedYears = '21000000000';
    const selectedDateNs = 21_000_000_000n * yearNs;
    await departureBodyPage.locator('#transit-years').fill(selectedYears);
    assert.equal(await openDepartureBody.isEnabled(), true, 'a valid date within the inclusive departure timeline boundary restores the action');
    await departureBodyPage.locator('#transit-seed-input').fill('A-DIFFERENT-DESTINATION-SEED');
    await departureBodyPage.locator('#apply-transit-seed').click();
    assert.equal(await departureBodyPage.locator('#transit-seed-value').textContent(), 'A-DIFFERENT-DESTINATION-SEED');
    assert.equal(await openDepartureBody.isEnabled(), true, 'changing the transit destination seed preserves the departure-body action');

    await Promise.all([
      departureBodyPage.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname
        && url.searchParams.get('date') === selectedDateNs.toString(), { timeout: 30000 }),
      openDepartureBody.click(),
    ]);
    await departureBodyPage.locator('#departure-body').waitFor({ state: 'visible' });
    assert.equal(departureBodies.length, 1, 'the action navigates once to the departure body');
    const params = departureBodies[0].searchParams;
    assert.deepEqual(Object.fromEntries(['seed', 'g', 'system', 'body', 'fate', 'quality', 'detail', 'lighting', 'trees', 'horizon', 'unrelated']
      .map(key => [key, params.get(key)])), {
      seed: 'DEPARTURE-BODY-SEED', g: 'departure-galaxy', system: 'departure-system', body: 'departure-body',
      fate: 'big-rip', quality: 'floor', detail: '0', lighting: '0', trees: '0', horizon: '0',
      unrelated: 'preserve-origin-address',
    }, 'the departure universe, body address, timeline branch and saved view preferences remain bound to the origin');
    assert.equal(params.get('date'), selectedDateNs.toString(), 'the selected destination time is written into the departure-body address');
    assert.deepEqual(decodeVersions(params.get('wv') || ''), CURRENT_VERSIONS, 'the date uses the current world-version bundle');
    assert.equal(params.get('mv'), MODEL_MANIFEST_ID);
    assert.equal(params.get('bv'), BUILD_VERSION);
    assert.deepEqual(pageErrors, [], 'the departure-body action opens without browser errors');
  } finally {
    await departureBodyPage.close();
  }
  console.log(JSON.stringify({ ok: true, exactDateNs: expectedDate.toString(), cases: cases.map(item => item.name),
    departureBody: true, selectedDate: '21000000000', alternateTimelineBoundary: true, pageErrors: 0 }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
