import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/spaceship-lab.html';
const gpuLock = await acquireGpuLock({ owner: 'SpaceshipLab download pagehide cleanup', capture: false });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ acceptDownloads: true });
  await page.addInitScript(() => {
    const create = URL.createObjectURL.bind(URL);
    const revoke = URL.revokeObjectURL.bind(URL);
    const nativeSetTimeout = window.setTimeout.bind(window);
    window.__spaceshipDownloadUrls = new Map();
    window.__heldSpaceshipDownloadTimers = [];
    window.__failNextSpaceshipObjectUrl = false;
    URL.createObjectURL = blob => {
      if (window.__failNextSpaceshipObjectUrl) {
        window.__failNextSpaceshipObjectUrl = false;
        throw new Error('deliberate checkpoint object URL failure');
      }
      const url = create(blob);
      window.__spaceshipDownloadUrls.set(url, false);
      return url;
    };
    URL.revokeObjectURL = url => {
      if (window.__spaceshipDownloadUrls.has(url)) window.__spaceshipDownloadUrls.set(url, true);
      revoke(url);
    };
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 1000) return nativeSetTimeout(callback, delay, ...args);
      const timer = nativeSetTimeout(() => {}, 120000);
      window.__heldSpaceshipDownloadTimers.push(timer);
      return timer;
    };
  });

  await page.goto(base, { waitUntil: 'networkidle' });
  await page.locator('#pause').click();
  await page.waitForFunction(() => document.querySelector('#save-checkpoint')?.disabled === false);
  await page.locator('#save-checkpoint').click();

  const exports = [
    { button: '#download-checkpoint', filename: /-checkpoint\.json$/ },
    { button: '#download-deck-plan', filename: /\.svg$/ },
    { button: '#export-systems', filename: /-systems\.json$/ },
  ];
  for (const item of exports) {
    if (item.button === '#download-checkpoint') {
      await page.evaluate(() => { window.__failNextSpaceshipObjectUrl = true; });
      const beforeFailure = await page.evaluate(() => window.__spaceshipDownloadUrls.size);
      await page.locator(item.button).click();
      await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes(
        'Checkpoint download failed: deliberate checkpoint object URL failure Try downloading again.',
      ));
      assert.equal(await page.locator(item.button).isDisabled(), false,
        'an object URL failure preserves the saved checkpoint download action');
      assert.notEqual(await page.locator('#checkpoint-summary').innerText(), 'No saved checkpoint to inspect.',
        'an object URL failure does not discard the saved checkpoint');
      assert.equal(await page.evaluate(() => window.__spaceshipDownloadUrls.size), beforeFailure,
        'a failed object URL creation adds no pending download URL');
    }
    const priorUrls = await page.evaluate(() => [...window.__spaceshipDownloadUrls.keys()]);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator(item.button).click(),
    ]);
    assert.match(download.suggestedFilename(), item.filename, `${item.button} requests the expected file`);
    const created = await page.evaluate(prior => [...window.__spaceshipDownloadUrls.keys()].filter(url => !prior.includes(url)), priorUrls);
    assert.equal(created.length, 1, `${item.button} creates one tracked Blob URL`);
    assert.deepEqual(await page.evaluate(url => window.__spaceshipDownloadUrls.get(url), created[0]), false,
      `${item.button} keeps its URL alive until pagehide cleanup`);

    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    assert.deepEqual(await page.evaluate(url => window.__spaceshipDownloadUrls.get(url), created[0]), true,
      `${item.button} revokes its pending URL on pagehide`);
  }

  const result = await page.evaluate(() => ({
    created: window.__spaceshipDownloadUrls.size,
    revoked: [...window.__spaceshipDownloadUrls.values()].filter(Boolean).length,
    heldTimers: window.__heldSpaceshipDownloadTimers.length,
  }));
  assert.deepEqual(result, { created: 3, revoked: 3, heldTimers: 3 });
  console.log(JSON.stringify({ ok: true, checkpointObjectUrlFailureRetryable: true, checkpointDownloadPagehideCleanup: true, deckPlanPagehideCleanup: true, systemsSnapshotPagehideCleanup: true }));
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
