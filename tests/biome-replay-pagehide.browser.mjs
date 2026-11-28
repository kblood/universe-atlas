import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/biome-lab.html';
const lock = await acquireGpuLock({ owner: 'Biome Lab replay-link pagehide recovery', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biomeLab?.ready === true, undefined, { timeout: 180000 });

  await page.evaluate(() => {
    const state = { writes: [], pending: [] };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText(url) {
          state.writes.push(url);
          if (state.writes.length > 1) return Promise.resolve();
          const pending = {};
          pending.promise = new Promise((resolve, reject) => {
            pending.resolve = resolve;
            pending.reject = reject;
          });
          state.pending.push(pending);
          return pending.promise;
        },
      },
    });
    window.__biomeReplayPagehideTest = state;
  });

  const status = page.locator('#status');
  const fallback = page.locator('#replay-link-fallback');
  const copyButton = page.locator('#copy-replay-link');
  const previousStatus = await status.textContent();
  await copyButton.click();
  await page.waitForFunction(() => window.__biomeReplayPagehideTest?.writes.length === 1);
  const capturedUrl = await page.evaluate(() => window.__biomeReplayPagehideTest.writes[0]);
  assert.equal(new URL(capturedUrl).href, await page.evaluate(() => location.href), 'clipboard captures the current applied replay URL');
  assert.equal(await fallback.isHidden(), true, 'manual URL fallback stays hidden while clipboard confirmation is pending');

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.evaluate(async () => {
    const pending = window.__biomeReplayPagehideTest.pending[0];
    pending.resolve();
    await Promise.allSettled([pending.promise]);
  });
  assert.equal(await status.textContent(), previousStatus, 'late clipboard success cannot claim the replay link was copied');
  assert.equal(await fallback.isHidden(), true, 'a retired copy request cannot reveal stale fallback text');
  assert.equal(await page.locator('#replay-link-url').inputValue(), '', 'late success leaves the manual URL empty');

  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await copyButton.click();
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Replay link copied. It restores the seed'));
  assert.equal(await page.evaluate(() => window.__biomeReplayPagehideTest.writes.length), 2, 'copy can be retried after returning');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, staleClipboardResultIgnored: true, fallbackStayedHidden: true, copyRetrySucceeded: true }));
} finally {
  try { await browser?.close(); }
  finally { await lock.release(); }
}
