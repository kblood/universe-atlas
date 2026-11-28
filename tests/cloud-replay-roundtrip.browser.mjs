import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser;
let gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab replay roundtrip', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const first = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  const pageErrors = [];
  first.on('pageerror', error => pageErrors.push(error.message));
  await first.goto(new URL('tests/cloud-comparison.html', base).href, { waitUntil: 'networkidle' });
  await first.waitForFunction(() => {
    try {
      return JSON.parse(document.querySelector('#diagnostics').textContent).lab === 'cloud-comparison'
        && !document.querySelector('#download-diagnostics').disabled;
    }
    catch { return false; }
  }, undefined, { timeout: 30000 });

  const appliedBeforeInvalidSeed = await first.evaluate(() => ({
    seed: window.__cloudLab.seed,
    diagnostics: document.querySelector('#diagnostics').textContent,
    url: location.href,
  }));
  await first.locator('#weather-seed').evaluate(input => {
    input.value = 'invalid\u0001seed';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  assert.equal(await first.locator('#discard-weather-seed-draft').isEnabled(), true,
    'an invalid seed draft remains explicitly discardable');
  await first.locator('#apply-weather-seed').click();
  assert.equal(await first.locator('#weather-seed').getAttribute('aria-invalid'), 'true');
  assert.match(await first.locator('#weather-seed-error').textContent(), /C0 or DEL control characters/);
  assert.equal(await first.locator('#discard-weather-seed-draft').isEnabled(), true,
    'rejecting an invalid seed keeps its draft available for correction or discard');
  assert.deepEqual(await first.evaluate(() => ({
    seed: window.__cloudLab.seed,
    diagnostics: document.querySelector('#diagnostics').textContent,
    url: location.href,
  })), appliedBeforeInvalidSeed,
  'invalid input leaves the applied seed, rendered diagnostic snapshot and replay URL unchanged');

  await first.locator('#weather-seed').fill('CLOUD-REPLAY-ROUNDTRIP-2026');
  await first.locator('#apply-weather-seed').click();
  await first.waitForFunction(() => window.__cloudLab.seed === 'CLOUD-REPLAY-ROUNDTRIP-2026'
    && !document.querySelector('#weather-seed').hasAttribute('aria-invalid')
    && document.querySelector('#weather-seed-error').textContent === ''
    && document.querySelector('#discard-weather-seed-draft').disabled
    && new URL(location.href).searchParams.get('seed') === 'CLOUD-REPLAY-ROUNDTRIP-2026');
  await first.locator('#mode').selectOption('volume');
  await first.locator('#viewpoint').selectOption('flight');
  await first.locator('#quality').selectOption('floor');
  await first.locator('#scene-samples').selectOption('4');
  await first.locator('#coverage').evaluate(element => {
    element.value = '0.65';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await first.locator('#date').evaluate(element => {
    element.value = '3710';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await first.waitForFunction(() => {
    try {
      const output = JSON.parse(document.querySelector('#diagnostics').textContent);
      return !document.querySelector('#download-diagnostics').disabled
        && output.seed === 'CLOUD-REPLAY-ROUNDTRIP-2026'
        && output.applied.mode === 'volume'
        && output.applied.viewpoint === 'flight'
        && output.applied.volumetricCoverageScale === 0.65
        && output.applied.requestedSceneSamples === 4
        && output.applied.volumetricQuality.name === 'floor'
        && output.applied.worldDateSeconds === 3710;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  await first.evaluate(() => {
    window.__cloudReplayRoundtripUrl = '';
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async url => { window.__cloudReplayRoundtripUrl = url; } },
    });
  });
  await first.locator('#copy-replay-link').click();
  await first.waitForFunction(() => document.querySelector('#status')?.textContent.includes('Replay link copied'));
  const copiedUrl = await first.evaluate(() => window.__cloudReplayRoundtripUrl);
  assert.ok(copiedUrl, 'copy action should provide a replay URL');
  const target = new URL(copiedUrl);
  for (const [key, value] of Object.entries({
    seed: 'CLOUD-REPLAY-ROUNDTRIP-2026', mode: 'volume', viewpoint: 'flight',
    coverage: '0.65', date: '3710', sceneSamples: '4', quality: 'floor',
  })) assert.deepEqual(target.searchParams.getAll(key), [value], `${key} should be encoded once in the copied link`);

  await first.close();
  const restoredPage = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  restoredPage.on('pageerror', error => pageErrors.push(error.message));
  await restoredPage.goto(copiedUrl, { waitUntil: 'networkidle' });
  await restoredPage.waitForFunction(() => {
    try {
      const output = JSON.parse(document.querySelector('#diagnostics').textContent);
      return output.lab === 'cloud-comparison'
        && output.seed === 'CLOUD-REPLAY-ROUNDTRIP-2026'
        && output.applied.mode === 'volume'
        && output.applied.viewpoint === 'flight'
        && output.applied.volumetricCoverageScale === 0.65
        && output.applied.requestedSceneSamples === 4
        && output.applied.volumetricQuality.name === 'floor'
        && output.applied.worldDateSeconds === 3710
        && output.fieldSample.worldDateSeconds === 3710
        && output.renderedFrame.canvas.widthPx > 0
        && output.renderedFrame.canvas.heightPx > 0;
    } catch { return false; }
  }, undefined, { timeout: 30000 });
  const restored = await restoredPage.evaluate(() => {
    const output = JSON.parse(document.querySelector('#diagnostics').textContent);
    return {
      seed: output.seed,
      mode: output.applied.mode,
      viewpoint: output.applied.viewpoint,
      coverage: output.applied.volumetricCoverageScale,
      date: output.applied.worldDateSeconds,
      sceneSamples: output.applied.requestedSceneSamples,
      quality: output.applied.volumetricQuality.name,
      sampledDate: output.fieldSample.worldDateSeconds,
      replayNotice: document.querySelector('#replay-notice').textContent,
    };
  });
  assert.deepEqual(restored, {
    seed: 'CLOUD-REPLAY-ROUNDTRIP-2026', mode: 'volume', viewpoint: 'flight',
    coverage: 0.65, date: 3710, sceneSamples: 4, quality: 'floor',
    sampledDate: 3710, replayNotice: '',
  }, 'fresh-page render should reproduce the copied Cloud Lab replay state');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, roundTripRestored: true, target: restored }));
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
