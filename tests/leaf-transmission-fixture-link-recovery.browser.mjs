import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Leaf Transmission fixture-link recovery', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const context = await browser.newContext();
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  const malformed = new URL('leaf-transmission-lab.html', base);
  for (const [field, value] of Object.entries({
    version: '1', light: 'spot', mode: 'back', tintR: '0.23', tintG: '0.47', tintB: '0.71',
    normalMap: 'true', normalScale: '1.5', shadowBlocker: 'true', angle: '30',
  })) malformed.searchParams.set(`leafFixture.${field}`, value);
  malformed.searchParams.append('leafFixture.factor', '0.41');
  malformed.searchParams.append('leafFixture.factor', '0.62');
malformed.searchParams.append('shell', 'atlas');
malformed.searchParams.append('shell', 'lab');
malformed.hash = '#outer-fixture-context';

  await page.goto(malformed.href, { waitUntil: 'networkidle' });
  const originalPageUrl = page.url();
  await page.waitForFunction(() => {
    try {
      const report = JSON.parse(document.querySelector('#report').textContent);
      return report.format === 'universe-atlas-thin-leaf-lighting-report'
        && Number.isFinite(report.result.effective.factor)
        && !document.querySelector('#copy-fixture-link').disabled;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  assert.match(await page.locator('#fixture-link-status').textContent(), /Fixture link rejected; all fixture defaults retained\./);
  assert.match(await page.locator('#fixture-link-status').textContent(), /factor must occur exactly once/);
  assert.equal(await page.locator('#light').inputValue(), 'directional');
  assert.equal(await page.locator('#front').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.locator('#back').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('#factor').inputValue(), '0');
  assert.equal(await page.locator('#tint-red').inputValue(), '1');
  assert.equal(await page.locator('#tint-green').inputValue(), '1');
  assert.equal(await page.locator('#tint-blue').inputValue(), '1');
  assert.equal(await page.locator('#normal-map').isChecked(), false);
  assert.equal(await page.locator('#normal-scale').inputValue(), '1');
  assert.equal(await page.locator('#shadow-blocker').isChecked(), false);
  assert.equal(await page.locator('#angle').inputValue(), '0');
  const defaultReport = JSON.parse(await page.locator('#report').textContent());
  assert.equal(defaultReport.result.effective.light, 'directional');
  assert.equal(defaultReport.result.effective.factor, 0);

  await page.evaluate(() => {
    window.__leafFixtureCopiedUrl = null;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async url => { window.__leafFixtureCopiedUrl = url; } },
    });
  });
  await page.locator('#light').selectOption('spot');
  await page.locator('#back').click();
  for (const [selector, value] of [['#factor', '0.37'], ['#tint-red', '0.23'], ['#tint-green', '0.64'],
    ['#tint-blue', '0.71'], ['#normal-scale', '1.25'], ['#angle', '-17']]) {
    await page.locator(selector).evaluate((element, next) => {
      element.value = next;
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    }, value);
  }
  await page.locator('#normal-map').check();
  await page.locator('#shadow-blocker').check();
  await page.waitForFunction(() => {
    try {
      const result = JSON.parse(document.querySelector('#report').textContent).result;
      return result.effective.light === 'spot' && result.effective.factor === 0.37;
    } catch { return false; }
  });

  await page.locator('#copy-fixture-link').click();
  await page.waitForFunction(() => document.querySelector('#fixture-link-status').textContent
    === 'Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.');
  const copiedUrl = await page.evaluate(() => window.__leafFixtureCopiedUrl);
  assert.ok(copiedUrl, 'corrected fixture can be copied after a malformed link was rejected');
  const copied = new URL(copiedUrl);
  assert.equal(page.url(), originalPageUrl, 'copying fixture settings leaves the current page URL unchanged');
  assert.deepEqual(copied.searchParams.getAll('shell'), ['atlas', 'lab'],
    'fixture links preserve unrelated repeated query parameters from the host page');
  assert.equal(copied.hash, '#outer-fixture-context', 'fixture links preserve the host page fragment');
  const fields = ['version', 'light', 'mode', 'factor', 'tintR', 'tintG', 'tintB', 'normalMap', 'normalScale', 'shadowBlocker', 'angle'];
  for (const field of fields) {
    assert.equal(copied.searchParams.getAll(`leafFixture.${field}`).length, 1, `${field} is serialized exactly once`);
  }
  assert.deepEqual(fields.map(field => copied.searchParams.get(`leafFixture.${field}`)), [
    '1', 'spot', 'back', '0.37', '0.23', '0.64', '0.71', 'true', '1.25', 'true', '-17',
  ]);
  assert.equal(copied.searchParams.has('leafFixture.unknown'), false);

  const restored = await context.newPage();
  restored.on('pageerror', error => pageErrors.push(error.message));
  await restored.goto(copiedUrl, { waitUntil: 'networkidle' });
  await restored.waitForFunction(() => {
    try {
      const report = JSON.parse(document.querySelector('#report').textContent);
      return report.format === 'universe-atlas-thin-leaf-lighting-report'
        && report.result.effective.light === 'spot'
        && report.result.effective.factor === 0.37
        && document.querySelector('#fixture-link-status').textContent.startsWith('Fixture link restored.');
    } catch { return false; }
  }, undefined, { timeout: 30000 });
  assert.equal(await restored.locator('#back').getAttribute('aria-pressed'), 'true');
  assert.equal(await restored.locator('#factor').inputValue(), '0.37');
  assert.equal(await restored.locator('#tint-red').inputValue(), '0.23');
  assert.equal(await restored.locator('#tint-green').inputValue(), '0.64');
  assert.equal(await restored.locator('#tint-blue').inputValue(), '0.71');
  assert.equal(await restored.locator('#normal-map').isChecked(), true);
  assert.equal(await restored.locator('#normal-scale').inputValue(), '1.25');
  assert.equal(await restored.locator('#shadow-blocker').isChecked(), true);
  assert.equal(await restored.locator('#angle').inputValue(), '-17');

  const sharedFixtureUrl = restored.url();
  await restored.locator('#reset-fixture').click();
  assert.equal(await restored.locator('#light').inputValue(), 'directional');
  assert.equal(await restored.locator('#front').getAttribute('aria-pressed'), 'true');
  assert.equal(await restored.locator('#factor').inputValue(), '0');
  assert.equal(await restored.locator('#tint-red').inputValue(), '1');
  assert.equal(await restored.locator('#tint-green').inputValue(), '1');
  assert.equal(await restored.locator('#tint-blue').inputValue(), '1');
  assert.equal(await restored.locator('#normal-map').isChecked(), false);
  assert.equal(await restored.locator('#normal-scale').inputValue(), '1');
  assert.equal(await restored.locator('#shadow-blocker').isChecked(), false);
  assert.equal(await restored.locator('#angle').inputValue(), '0');
  assert.equal(restored.url(), sharedFixtureUrl, 'reset changes controls without silently rewriting the shared page URL');
  assert.equal(await restored.locator('#fixture-link-status').textContent(),
    'Fixture controls reset to defaults. The page URL still contains its original shared fixture; refreshing restores that link.');

  await page.close();
  await restored.close();

  const unknownField = new URL('leaf-transmission-lab.html', base);
  for (const [field, value] of Object.entries({version:'1',light:'spot',mode:'back',factor:'0.41',unknown:'ignored'})) {
    unknownField.searchParams.set(`leafFixture.${field}`,value);
  }
  const unknownPage=await context.newPage();
  unknownPage.on('pageerror',error=>pageErrors.push(error.message));
  await unknownPage.goto(unknownField.href,{waitUntil:'networkidle'});
  await unknownPage.waitForFunction(()=>{
    try {
      const report=JSON.parse(document.querySelector('#report').textContent);
      return report.format==='universe-atlas-thin-leaf-lighting-report'
        &&Number.isFinite(report.result.effective.factor)
        &&!document.querySelector('#copy-fixture-link').disabled;
    } catch { return false; }
  },undefined,{timeout:30000});
  assert.match(await unknownPage.locator('#fixture-link-status').textContent(),/Fixture link rejected; all fixture defaults retained\./);
  assert.match(await unknownPage.locator('#fixture-link-status').textContent(),/Unknown fixture field/);
  assert.equal(await unknownPage.locator('#light').inputValue(),'directional');
  assert.equal(await unknownPage.locator('#front').getAttribute('aria-pressed'),'true');
  assert.equal(await unknownPage.locator('#back').getAttribute('aria-pressed'),'false');
  assert.equal(await unknownPage.locator('#factor').inputValue(),'0',
    'an unknown query field rejects the otherwise valid fixture as one atomic record');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, duplicateFieldRejectedAtomically: true, unknownFieldRejectedAtomically:true,
    defaultsRetained: true, correctedLinkCopied: true, correctedLinkRestored: true }));
  await context.close();
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
