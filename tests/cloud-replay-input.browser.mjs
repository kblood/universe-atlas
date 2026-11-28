import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const url = new URL('tests/cloud-comparison.html', base);
url.search = new URLSearchParams([
  ['mode', 'bogus'], ['mode', 'volume'],
  ['viewpoint', 'flight'],
  ['coverage', '1.03'], ['date', '21610'],
  ['sceneSamples', '3'], ['quality', 'bogus'], ['seed', '  '],
  ['keep', 'retained'], ['keep', 'secondary'],
]).toString();
url.hash = '#external-shell-state';

let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab replay input', retryMs: 30000 });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1100, height: 800 } });
  await page.addInitScript(() => {
    const original = History.prototype.replaceState;
    window.__replaceStateCalls = 0;
    History.prototype.replaceState = function (...args) {
      window.__replaceStateCalls++;
      if (window.__replaceStateCalls === 1) throw new DOMException('controlled address update failure', 'SecurityError');
      return original.apply(this, args);
    };
  });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__cloudLab?.renderer?.capabilities.isWebGL2, undefined, { timeout: 30000 });
  await page.waitForFunction(() => {
    try {
      const output = JSON.parse(document.querySelector('#diagnostics').textContent);
      return output.lab === 'cloud-comparison'
        && output.seed === 'LETHRA-CLOUD-LAB'
        && output.address === 'G001/C2128,0,1/0/planet/1'
        && output.applied.mode === 'shell'
        && output.applied.viewpoint === 'flight'
        && output.applied.worldDateSeconds === 3700
        && output.fieldSample.worldDateSeconds === output.applied.worldDateSeconds
        && output.renderedFrame.canvas.widthPx > 0
        && output.renderedFrame.canvas.heightPx > 0;
    } catch { return false; }
  }, undefined, { timeout: 30000 });

  const initialRenderedState = JSON.parse(await page.locator('#diagnostics').textContent());
  assert.deepEqual(initialRenderedState.applied.camera.position,
    await page.evaluate(() => window.__cloudLab.camera.position.toArray()),
    'the diagnostics camera matches the camera that rendered the initially restored replay');

  const state = await page.evaluate(() => ({
    mode: document.querySelector('#mode').value,
    viewpoint: document.querySelector('#viewpoint').value,
    coverage: document.querySelector('#coverage').value,
    date: document.querySelector('#date').value,
    sceneSamples: document.querySelector('#scene-samples').value,
    quality: document.querySelector('#quality').value,
    seed: window.__cloudLab.seed,
    address: window.__cloudLab.address,
    notice: document.querySelector('#replay-notice').textContent,
    syncStatus: document.querySelector('#replay-sync-status').textContent,
    syncStatusHidden: document.querySelector('#replay-sync-status').hidden,
  }));

  assert.equal(state.mode, 'shell', 'duplicate unsupported mode values must leave the fixture default applied');
  assert.equal(state.viewpoint, 'flight', 'a valid replay setting must still be restored');
  assert.equal(state.coverage, '1');
  assert.equal(state.date, '3700');
  assert.equal(state.sceneSamples, '0');
  assert.equal(state.quality, 'high');
  assert.equal(state.seed, 'LETHRA-CLOUD-LAB');
  assert.equal(state.address, 'G001/C2128,0,1/0/planet/1', 'replay input cannot change the fixed comparison body');
  for (const key of ['mode', 'coverage', 'date', 'sceneSamples', 'quality', 'seed']) assert.ok(state.notice.includes(key), `${key} should be reported as ignored`);
  assert.match(state.syncStatus, /browser address could not be updated/i);
  assert.equal(state.syncStatusHidden, false, 'the transient canonicalization failure is exposed as a live status');

  await page.locator('#viewpoint').selectOption('nightside');
  await page.waitForFunction(() => document.querySelector('#replay-sync-status').hidden
    && new URL(location.href).searchParams.get('viewpoint') === 'nightside'
    && new URL(location.href).searchParams.getAll('mode').length === 1);
  assert.equal(await page.evaluate(() => window.__replaceStateCalls), 2,
    'the next applied control change retries URL canonicalization after the transient failure');
  await page.waitForFunction(() => {
    try {
      const output = JSON.parse(document.querySelector('#diagnostics').textContent);
      return output.seed === 'LETHRA-CLOUD-LAB'
        && output.applied.mode === 'shell'
        && output.applied.viewpoint === 'nightside'
        && output.applied.worldDateSeconds === 3700
        && output.fieldSample.worldDateSeconds === output.applied.worldDateSeconds
        && output.renderedFrame.canvas.widthPx > 0
        && output.renderedFrame.canvas.heightPx > 0;
    } catch { return false; }
  }, undefined, { timeout: 30000 });
  const retriedRenderedState = JSON.parse(await page.locator('#diagnostics').textContent());
  const liveCameraAfterRetry = await page.evaluate(() => window.__cloudLab.camera.position.toArray());
  assert.equal(retriedRenderedState.address, initialRenderedState.address, 'URL retry and render preserve the fixed comparison fixture');
  assert.deepEqual(retriedRenderedState.applied.camera.position, liveCameraAfterRetry,
    'the diagnostics camera matches the camera that rendered the retried viewpoint');
  assert.notDeepEqual(retriedRenderedState.applied.camera.quaternion, initialRenderedState.applied.camera.quaternion,
    'the successful retry is reflected in a newly applied camera orientation');

  const canonical = new URL(await page.evaluate(() => location.href));
  for (const [key, value] of Object.entries({ mode: 'shell', viewpoint: 'nightside', coverage: '1', date: '3700', sceneSamples: '0', quality: 'high', seed: 'LETHRA-CLOUD-LAB' })) {
    assert.deepEqual(canonical.searchParams.getAll(key), [value], `${key} should be canonicalized to one applied value`);
  }
  assert.deepEqual(canonical.searchParams.getAll('keep'), ['retained', 'secondary'], 'all unrelated repeated query values should be preserved');
  assert.equal(canonical.hash, '#external-shell-state', 'replay canonicalization should preserve the caller-owned URL fragment');
  assert.deepEqual(pageErrors, []);
  console.log('Cloud replay input PASS: invalid and duplicate values were ignored, valid values restored, and the URL canonicalized.');
} finally {
  if (browser) await browser.close();
  if (gpuLock) await gpuLock.release();
}
