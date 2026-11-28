import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Lab Center Animal Lab card navigation', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const centerUrl = new URL('lab-center.html?q=Animal%20Lab&category=worlds', base);
  await page.goto(centerUrl.href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#lab-search-controls')?.hidden === false);

  const card = page.locator('main > section a.card').filter({ has: page.getByRole('heading', { name: 'Animal Lab', exact: true }) });
  assert.equal(await card.count(), 1);
  await card.click();
  await page.waitForURL(url => url.pathname.endsWith('/animal-lab/creature-lab.html') && url.search === '?mode=composer');
  await page.waitForFunction(() => window.__creatureLab?.ready, undefined, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__creatureLab.mode), 'composer');
  assert.ok(await page.evaluate(() => window.__creatureLab.renderer.calls) > 0, 'the card opens the actual rendered Composer editor');

  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#lab-search-controls')?.hidden === false);
  assert.equal(page.url(), centerUrl.href, 'browser Back returns to the filtered Lab Center URL');
  assert.equal(await page.locator('#lab-search').inputValue(), 'Animal Lab');
  assert.equal(await page.locator('#lab-category').inputValue(), 'worlds');
  assert.equal(await page.locator('main > section a.card:not([hidden]) h3').filter({ hasText: /^Animal Lab$/ }).count(), 1);
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, directComposerLaunch: true, filteredLabCenterRestored: true }));
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
