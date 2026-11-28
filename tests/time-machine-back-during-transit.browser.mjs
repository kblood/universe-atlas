import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Time Machine browser Back during pending transit', retryMs: 30000, capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await page.goto(new URL('guide/time.html', base).href, { waitUntil: 'domcontentloaded' });
  await page.goto(new URL('time-machine-lab.html', base).href, { waitUntil: 'networkidle' });
  const holdSearchWait = () => page.evaluate(() => {
    const nativeSetTimeout = window.setTimeout.bind(window);
    window.__heldTransitSearches = [];
    window.setTimeout = (callback, delay, ...args) => {
      if (delay === 0) {
        window.__heldTransitSearches.push(callback);
        return nativeSetTimeout(() => {}, 60_000);
      }
      return nativeSetTimeout(callback, delay, ...args);
    };
  });
  await holdSearchWait();
  await page.locator('#transit-years').fill('100000000');
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator('[data-lever="' + lever + '"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Searching the Atlas catalogue'));
  assert.equal(await page.evaluate(() => window.__heldTransitSearches.length), 1,
    'the destination search remains pending when browser navigation begins');
  const pendingUrl = page.url();

  await page.goBack({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.pathname.endsWith('/guide/time.html'), { timeout: 10000 });
  await page.goForward({ waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForURL(url => url.pathname.endsWith('/time-machine-lab.html'), { timeout: 10000 });
  await page.waitForFunction(() => document.querySelector('#transit-years')
    && !document.querySelector('#transit-years').disabled
    && !document.querySelector('[data-lever=\"coordinates\"]').disabled);

  assert.equal(page.url(), pendingUrl, 'Back/Forward returns to the same transit console, not an Atlas destination');
  assert.equal(await page.locator('#transit-years').inputValue(), '100000000',
    'the pending destination draft survives actual browser Back and Forward');
  assert.equal(await page.evaluate(() => history.state?.atlasTemporalTransitDraft?.years), '100000000',
    'the restored history entry retains the exact transit draft');
  assert.equal(await page.locator('[data-lever=\"coordinates\"]').getAttribute('aria-current'), 'step',
    'a returned console starts a fresh lever sequence');
  assert.doesNotMatch(await page.locator('#status').textContent(), /Searching the Atlas catalogue/,
    'returning does not present an abandoned search as still running');

  await holdSearchWait();
  for (const lever of ['coordinates', 'lock', 'dematerialize']) await page.locator('[data-lever=\"' + lever + '\"]').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Searching the Atlas catalogue'));
  assert.equal(page.url(), pendingUrl, 'the returned console accepts a new transit attempt without stale navigation');
  assert.equal(await page.evaluate(() => window.__heldTransitSearches.length), 1,
    'the retried catalogue wait belongs to the fresh attempt');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, pendingTransitCancelledByBack: true, draftRestored: true,
    leverSequenceReset: true, retryStarted: true, noStaleNavigation: true }));
} finally {
  try { await browser?.close(); }
  finally { await gpuLock.release(); }
}
