import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { CATALOGUE_EPOCH_NS, dateYears } from '../src/world-time.ts';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const indexUrl = new URL('index.html', base);
const labUrl = new URL('time-machine-lab.html', base);
const lock = await acquireGpuLock({ owner: 'Temporal Transit alternate-scenario return', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  const destinations = [];
  let servedLaunch = false;
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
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
  departure.searchParams.set('seed', 'BIG-RIP-RETURN-ORIGIN');
  departure.searchParams.set('system', 'departure-system');
  departure.searchParams.set('body', 'departure-planet');
  departure.searchParams.set('fate', 'big-rip');
  await page.goto(departure.href, { waitUntil: 'domcontentloaded' });
  await Promise.all([
    page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname),
    page.locator('#launch').click(),
  ]);

  const targetDate = '21000000000';
  await page.locator('#transit-years').fill(targetDate);
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator(`[data-lever="${lever}"]`).click();
  await page.waitForURL(url => url.origin === indexUrl.origin && url.pathname === indexUrl.pathname, { timeout: 60000 });
  await page.locator('#destination').waitFor({ state: 'visible' });
  assert.equal(destinations.length, 1);
  assert.equal(destinations[0].searchParams.get('fate'), 'big-rip', 'transit keeps the departure timeline branch');

  await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.origin === labUrl.origin && url.pathname === labUrl.pathname);
  await page.waitForFunction(expected => document.querySelector('#transit-years')?.value === expected
    && document.querySelector('#transit-scenario-end')?.hidden === false, targetDate);

  assert.equal(await page.locator('#return-origin').getAttribute('href'), departure.href,
    'return state restores the exact alternate-timeline origin');
  assert.match(await page.locator('#transit-scenario-boundary').textContent(), /Big Rip/,
    'the returned console restores its branch boundary');
  assert.equal(await page.locator('#transit-years').inputValue(), targetDate,
    'the applied destination time survives return inside the branch');
  assert.match(await page.locator('#transit-scenario-interval').textContent(), /1000000000 years/,
    'the returned destination retains its one-billion-year interval to the scenario end');

  await page.locator('#transit-scenario-end').click();
  assert.equal(await page.locator('#transit-years').inputValue(), '22000000000',
    'the inclusive Big Rip end remains selectable after return');
  assert.equal(await page.locator('#transit-next-era').isEnabled(), false,
    'the restored branch still prevents navigation beyond its end');
  assert.match(await page.locator('#transit-scenario-interval').textContent(), /at the inclusive scenario end/);

  const staleReturn = new URL(labUrl);
  staleReturn.searchParams.set('tmReturn', '1');
  staleReturn.searchParams.set('tmSeed', 'BIG-RIP-RETURN-SEED');
  staleReturn.searchParams.set('tmYears', '22000000001');
  staleReturn.searchParams.set('tmOrigin', departure.href);
  staleReturn.searchParams.set('tmAtlasReferrer', '1');
  staleReturn.searchParams.set('tmTrip', '2');
  await page.goto(staleReturn.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#transit-scenario-end').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#transit-years').inputValue(), dateYears(CATALOGUE_EPOCH_NS),
    'a syntactically valid return record beyond its departure scenario falls back to the in-branch departure date');
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'BIG-RIP-RETURN-SEED',
    'rejecting the out-of-boundary date preserves the valid returned destination seed');
  assert.equal(await page.locator('#return-origin').getAttribute('href'), departure.href,
    'the safe fallback retains its verified Big Rip departure origin');
  assert.match(await page.locator('#transit-scenario-boundary').textContent(), /Big Rip/,
    'the return still enforces the inherited timeline boundary');
  await page.locator('#transit-scenario-end').click();
  assert.equal(await page.locator('#transit-years').inputValue(), '22000000000',
    'the valid inclusive boundary remains selectable after rejecting the stale return date');
  assert.equal(await page.locator('#transit-next-era').isEnabled(), false,
    'the stale return date cannot enable navigation past the inherited boundary');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, branchOriginRestored: true, destinationRestored: true, inclusiveBoundaryRestored: true,
    outOfBoundaryReturnFallsBack: true, staleReturnCannotCrossBranchEnd: true }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
