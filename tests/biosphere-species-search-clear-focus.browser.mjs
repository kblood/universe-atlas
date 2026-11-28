import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Biosphere species-search clear focus regression', capture: false, timeoutMs: 30000 });
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}biosphere-lab.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready, undefined, { timeout: 30000 });

  const search = page.locator('#species-search');
  const clear = page.locator('#clear-species-search');
  await search.fill('no-match-species-query');
  assert.equal(await clear.isDisabled(), false, 'a nonempty search enables Clear species search');
  await clear.focus();
  await clear.press('Enter');

  assert.equal(await search.inputValue(), '', 'clearing restores the complete species search');
  assert.equal(await clear.isDisabled(), true, 'the clear action disables once the query is empty');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'species-search',
    'keyboard focus returns to the search field after the clear button disables');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, clearActionDisables: true, searchFocusRestored: true, pageErrors: 0 }));
} finally {
  await browser.close();
  await gpuLock.release();
}
