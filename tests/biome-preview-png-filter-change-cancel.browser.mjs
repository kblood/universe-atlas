import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/biome-lab.html';
const lock = await acquireGpuLock({ owner: 'Biome Lab pending filter PNG cancellation', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    const state = { callbacks: [], urls: [] };
    HTMLCanvasElement.prototype.toBlob = callback => state.callbacks.push(callback);
    const create = URL.createObjectURL.bind(URL);
    URL.createObjectURL = blob => { const url = create(blob); state.urls.push(url); return url; };
    Object.defineProperty(window, '__biomeFilterPngTest', { value: state });
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biomeLab?.ready === true, undefined, { timeout: 180000 });
  const save = page.locator('#save-preview');
  const status = page.locator('#preview-export-status');
  const beginPendingPng = async count => {
    await page.waitForFunction(() => !document.querySelector('#save-preview').disabled);
    await save.click();
    await page.waitForFunction(expected => document.querySelector('#preview-export-status').textContent === 'Preparing preview PNG…'
      && window.__biomeFilterPngTest.callbacks.length === expected, count);
  };
  const staleCallbackCannotDownload = async index => {
    const feedback = await status.textContent();
    await page.evaluate(i => window.__biomeFilterPngTest.callbacks[i](new Blob(['stale filtered preview'], { type: 'image/png' })), index);
    await page.waitForTimeout(20);
    assert.equal(await page.evaluate(() => window.__biomeFilterPngTest.urls.length), 0,
      'an encoder invalidated by a filter change cannot create a download URL');
    assert.equal(await status.textContent(), feedback, 'a stale callback cannot replace filter-change feedback');
    assert.equal(await save.isEnabled(), true, 'filter changes release Save immediately without waiting for the encoder');
  };

  await beginPendingPng(1);
  await page.locator('#show-vegetation').uncheck();
  assert.equal(await status.textContent(), 'Visible recipes changed. Save a new PNG for this inspection.');
  await staleCallbackCannotDownload(0);

  await page.locator('#show-vegetation').check();
  await beginPendingPng(2);
  await page.locator('#inspect-recipe').selectOption({ index: 1 });
  assert.equal(await status.textContent(), 'Visible recipes changed. Save a new PNG for this inspection.');
  await staleCallbackCannotDownload(1);
  assert.deepEqual(errors, [], 'filter changes and stale encoder completions produce no browser errors');
  console.log(JSON.stringify({ ok: true, checks: ['vegetationToggleCancelsPendingPng', 'recipeFilterCancelsPendingPng', 'staleCallbacksIgnored'], errors: errors.length }));
} finally {
  await browser?.close();
  await lock.release();
}
