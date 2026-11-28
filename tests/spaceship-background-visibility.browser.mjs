import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Spaceship Lab background visibility pause', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    window.__spaceshipTestHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__spaceshipTestHidden });
  });
  await page.goto(new URL('spaceship-lab.html?seed=background-pause-20261023', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelector('#runtime')?.textContent?.startsWith('SIM '), undefined, { timeout: 30000 });
  await page.waitForFunction(() => {
    const value = document.querySelector('#runtime')?.textContent ?? '';
    return value.startsWith('SIM ') && Number(value.slice(-2)) >= 1;
  }, undefined, { timeout: 5000 });

  await page.evaluate(() => {
    window.__spaceshipTestHidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.querySelector('#runtime')?.textContent?.startsWith('PAUSED '), undefined, { timeout: 3000 });
  const pausedAt = await page.locator('#runtime').textContent();
  assert.equal(await page.locator('#pause').innerText(), 'Resume simulation', 'hiding the tab pauses the ship and offers explicit resume');
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#runtime').textContent(), pausedAt, 'simulation time stays fixed while the tab is hidden');

  await page.evaluate(() => {
    window.__spaceshipTestHidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForTimeout(350);
  assert.equal(await page.locator('#runtime').textContent(), pausedAt, 'restoring visibility does not resume the ship automatically');

  const pausedSeconds = Number(pausedAt.slice(-2));
  await page.locator('#advance-second').click();
  await page.waitForFunction(previous => {
    const value = document.querySelector('#runtime')?.textContent ?? '';
    return value.startsWith('PAUSED ') && Number(value.slice(-2)) > previous;
  }, pausedSeconds, { timeout: 3000 });
  await page.locator('#pause').click();
  assert.equal(await page.locator('#pause').innerText(), 'Pause simulation', 'the user can explicitly resume after returning');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, hiddenTabPausesSimulation: true, visibleTabRequiresExplicitResume: true, pausedManualAdvanceWorks: true }));
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
