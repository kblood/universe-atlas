import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const root = new URL(base);
const browser = await chromium.launch({ headless: true, args: browserArgs });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const savedBigRipOrigin = new URL('index.html?fate=big-rip', root).href;
  await page.addInitScript(({ origin }) => {
    const url = new URL(location.href);
    const draftKind = url.searchParams.get('restore-invalid-draft');
    if (!location.pathname.endsWith('/time-machine-lab.html') || !draftKind) return;
    const state = history.state && typeof history.state === 'object' ? history.state : {};
    history.replaceState({ ...state, atlasTemporalTransitDraft: {
      years: draftKind === 'out-of-range' ? '22000000001' : 'not-a-time',
      origin,
      hasAtlasReferrer: true,
    } }, '');
  }, { origin: savedBigRipOrigin });
  await page.route('**/*', route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.pathname === root.pathname && route.request().method() === 'GET') {
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><a id="launch" href="time-machine-lab.html">Open transit</a>' });
    }
    return route.continue();
  });

  await page.goto(`${root.origin}${root.pathname}?fate=big-rip`, { waitUntil: 'domcontentloaded' });
  await page.locator('#launch').click();
  await page.locator('#transit-scenario-end').waitFor({ state: 'visible' });
  const date = page.locator('#transit-years');
  const previous = page.locator('#transit-previous-era');
  const next = page.locator('#transit-next-era');

  await page.locator('#transit-scenario-end').click();
  assert.equal(await date.inputValue(), '22000000000', 'the illustrative Big Rip end is selectable at its inclusive boundary');
  assert.equal(await page.locator('#transit-destination-checkpoint-context').isVisible(), false,
    'an exact scenario checkpoint uses its own description instead of baseline destination context');
  assert.equal(await previous.isEnabled(), true, 'an earlier baseline era remains reachable at the scenario end');
  assert.equal(await next.isEnabled(), false, 'baseline checkpoints beyond the scenario end stay unavailable');
  assert.match(await page.locator('#transit-scenario-interval').textContent(), /at the inclusive scenario end/);

  await previous.click();
  assert.ok(BigInt(await date.inputValue()) < 22_000_000_000n, 'previous-era navigation moves to an earlier baseline checkpoint');
  assert.equal(await page.locator('#transit-destination-checkpoint-context').isVisible(), false,
    'an exact baseline checkpoint is not duplicated as destination context');
  assert.equal(await next.isEnabled(), false, 'the scenario ceiling still excludes later baseline checkpoints');

  await page.locator('#transit-scenario-end').click();
  await date.fill('21000000000');
  const destinationContext = page.locator('#transit-destination-checkpoint-context');
  assert.equal(await destinationContext.isVisible(), true,
    'a valid date between checkpoints shows baseline navigation context');
  assert.match(await destinationContext.textContent(), /baseline Atlas checkpoint at or before the entered destination/);
  assert.match(await destinationContext.textContent(), /chosen Illustrative Big Rip scenario retains its own boundary and uncertainty/);

  await date.fill('not-a-time');
  assert.equal(await destinationContext.isVisible(), false,
    'an invalid destination draft hides checkpoint context from the previous valid date');

  await date.fill('22000000001');
  assert.equal(await destinationContext.isVisible(), false,
    'a date beyond the inherited scenario boundary has no baseline destination context');
  assert.equal(await previous.isEnabled(), false, 'out-of-range drafts disable adjacent navigation');
  assert.equal(await next.isEnabled(), false);
  await page.locator('[data-lever="coordinates"]').click();
  await page.locator('[data-lever="lock"]').click();
  await page.locator('[data-lever="dematerialize"]').click();
  assert.equal(await date.getAttribute('aria-invalid'), 'true', 'transit rejects a date beyond the inclusive scenario end');
  assert.match(await page.locator('#transit-time-error').textContent(), /timeline ends at 22000000000/);

  await page.locator('#transit-scenario-end').click();
  assert.equal(await date.inputValue(), '22000000000', 'selecting the valid scenario end replaces the invalid draft');
  assert.equal(await date.getAttribute('aria-invalid'), null, 'selecting a valid scenario date clears validation feedback');
  assert.equal(await destinationContext.isVisible(), false,
    'recovering to an exact scenario checkpoint does not revive stale interpolated context');
  assert.equal(await page.locator('[data-lever="coordinates"]').getAttribute('aria-current'), 'step', 'scenario-date selection disarms the prior lever sequence');

  for (const [kind, savedYears] of [['out-of-range', '22000000001'], ['malformed', 'not-a-time']]) {
    await page.goto(new URL(`time-machine-lab.html?restore-invalid-draft=${kind}`, root).href, { waitUntil: 'domcontentloaded' });
    const restoredDate = page.locator('#transit-years');
    assert.equal(await restoredDate.inputValue(), savedYears, 'an invalid saved destination is preserved verbatim for correction');
    assert.equal(await restoredDate.getAttribute('aria-invalid'), 'true', 'a restored invalid destination is marked immediately');
    assert.equal(await page.locator('#transit-time-error').isVisible(), true, 'startup explains why the saved destination cannot be used');
    assert.match(await page.locator('#transit-time-error').textContent(), /Saved destination draft is invalid/);
    assert.equal(await page.evaluate(() => history.state.atlasTemporalTransitDraft.years), savedYears,
      'startup validation does not overwrite the saved draft');
    await restoredDate.fill('22000000000');
    assert.equal(await restoredDate.getAttribute('aria-invalid'), null, 'editing the restored draft clears its startup error');
    assert.equal(await page.locator('#transit-time-error').isVisible(), false);
  }

  assert.deepEqual(pageErrors, []);
  console.log('Temporal Transit scenario boundary PASS: inclusive end selection works, invalid dates are rejected, scenario controls recover the draft, and malformed/out-of-range saved drafts are retained with immediate feedback.');
} finally {
  await browser.close();
}
