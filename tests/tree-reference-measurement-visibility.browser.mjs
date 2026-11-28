import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/tree-reference-lab.html';
const atlas0 = await readFile(resolve(process.env.ATLAS_TREE_LOD0 || 'public/assets/forest/desktop-v1/branching/oak-lod0.glb'));
const atlas1 = await readFile(resolve(process.env.ATLAS_TREE_LOD1 || 'public/assets/forest/desktop-v1/branching/oak-lod1.glb'));
const entries = new Map(), artifacts = [];
for (const path of ['full.json', 'wood-reduced.json', 'upstream-lod1.json', 'upstream-lod2.json']) {
  const id = path.slice(0, -5);
  const part = { position: [0, 0, 0, 0, 1, 0, 1, 1, 0], normal: [0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 0, 1, 1, 1], index: [0, 1, 2] };
  const bytes = Buffer.from(JSON.stringify({ id, wood: part, leaves: part, triangles: 2 }));
  entries.set(path, bytes);
  artifacts.push({ path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
}
const manifest = {
  operation: 'atlas-ez-tree-reference-1',
  source: { revision: 'dcf309bd86bd521083d9c70f01f2de45fdc7c457' },
  preset: 'measurement-visibility-fixture', height: 16, artifacts,
  metrics: { lods: artifacts.map(({ path }) => ({ id: path.slice(0, -5), triangles: 2, bounds: { max: [1, 1, 0] } })) },
};
const gpuLock = await acquireGpuLock({ owner: 'Tree Reference measurement visibility cancellation', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__treeReferenceLab, undefined, { timeout: 30000 });
  await page.evaluate(async ({ near, mid, manifest, referenceEntries }) => {
    const buffers = new Map(referenceEntries.map(([path, bytes]) => [path, Uint8Array.from(bytes).buffer]));
    await window.__treeReferenceLab.load(Uint8Array.from(near).buffer, Uint8Array.from(mid).buffer, manifest,
      async path => buffers.get(path)?.slice(0) ?? new ArrayBuffer(0));
  }, { near: [...atlas0], mid: [...atlas1], manifest, referenceEntries: [...entries].map(([path, bytes]) => [path, [...bytes]]) });
  await page.waitForFunction(() => window.__treeReferenceLab.ready && !document.querySelector('#measure').disabled, undefined, { timeout: 60000 });
  await page.locator('#measured-frames').selectOption('10');
  await page.locator('#measure').click();
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent.includes('Warming up 20 frames'), undefined, { timeout: 10000 });

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent.includes('Measurement interrupted because the tab became hidden'), undefined, { timeout: 10000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), true, 'hidden-page cancellation publishes no partial measurement');
  assert.equal(await page.locator('#export-measurement').isEnabled(), false, 'partial timings cannot be exported');
  assert.equal(await page.locator('#measure').isDisabled(), true, 'new measurements remain disabled while the tab is hidden');

  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(() => !document.querySelector('#measure').disabled, undefined, { timeout: 10000 });
  await page.locator('#measure').click();
  await page.waitForFunction(() => /Measurement (complete|collected)\./.test(document.querySelector('#measurement-status').textContent), undefined, { timeout: 30000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), false, 'a fresh visible-page run publishes a complete measurement');
  assert.equal(await page.locator('#export-measurement').isEnabled(), true, 'the completed retry can be exported');

  await page.locator('#pin-measurement').click();
  assert.equal(await page.locator('#clear-pinned-measurement').isEnabled(), true,
    'the completed visible-page measurement can be retained as a pin');
  await page.locator('#measure').click();
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent === 'Measuring 10 requested frames…', undefined, { timeout: 15000 });
  await page.setViewportSize({ width: 1280, height: 768 });
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent.includes('Viewport changed; retry measurement'), undefined, { timeout: 10000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), true,
    'a viewport change during measurement publishes no partial result');
  assert.equal(await page.locator('#export-measurement').isEnabled(), false,
    'the interrupted viewport measurement cannot be exported');
  assert.equal(await page.locator('#measure').isEnabled(), true,
    'the measurement can be retried after the viewport changes');
  assert.equal(await page.locator('#pin-measurement').innerText(), 'Replace pinned measurement',
    'viewport interruption retains the completed pinned baseline');
  assert.equal(await page.locator('#clear-pinned-measurement').isEnabled(), true,
    'the pinned baseline remains clearable after viewport interruption');
  assert.match(await page.locator('#measurement-comparison').textContent(), /Pinned[\s\S]*Unavailable/,
    'the comparison continues to show its retained pin while the interrupted current run is unavailable');

  await page.locator('#measure').click();
  await page.waitForFunction(() => /Measurement (complete|collected)\./.test(document.querySelector('#measurement-status').textContent), undefined, { timeout: 30000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), false,
    'a fresh measurement succeeds at the new viewport');
  assert.equal(await page.locator('#clear-pinned-measurement').isEnabled(), true,
    'the pinned baseline remains available beside the fresh current measurement');
  assert.equal(await page.locator('#export-comparison').isEnabled(), true,
    'the pinned and freshly measured viewport runs can be compared');

  await page.locator('#measure').click();
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent === 'Measuring 10 requested frames…', undefined, { timeout: 15000 });
  assert.equal(await page.locator('#cancel-measurement').isEnabled(), true, 'the active measurement exposes its cancel control');
  await page.locator('#cancel-measurement').click();
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent === 'Measurement cancelled. You can measure again.', undefined, { timeout: 10000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), true, 'manual cancellation publishes no partial measurement');
  assert.equal(await page.locator('#export-measurement').isEnabled(), false, 'manual cancellation leaves no partial measurement to export');
  assert.equal(await page.locator('#measure').isEnabled(), true, 'the measurement can be retried after manual cancellation');
  assert.equal(await page.locator('#cancel-measurement').isDisabled(), true, 'the cancel control resets after cancelling the run');

  await page.locator('#measure').click();
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent === 'Measuring 10 requested frames…', undefined, { timeout: 15000 });
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent
    .includes('Measurement interrupted because the page was left'), undefined, { timeout: 10000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), true, 'pagehide cancels the active measurement without publishing partial timings');
  assert.equal(await page.locator('#export-measurement').isEnabled(), false, 'pagehide leaves no partial measurement to export');
  assert.equal(await page.locator('#measure').isDisabled(), true, 'measurement stays unavailable while the page is away');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await page.waitForFunction(() => !document.querySelector('#measure').disabled, undefined, { timeout: 10000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), true, 'BFCache return does not resume or publish the interrupted run');
  await page.locator('#measure').click();
  await page.waitForFunction(() => /Measurement (complete|collected)\./.test(document.querySelector('#measurement-status').textContent), undefined, { timeout: 30000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), false, 'a fresh measurement succeeds after pagehide recovery');
  assert.equal(await page.locator('#export-measurement').isEnabled(), true, 'the post-pagehide measurement is exportable');

  await page.evaluate(() => {
    const controls = window.__treeReferenceLab.controls;
    controls.target.x += 0.5;
    controls.update();
  });
  await page.waitForFunction(() => document.querySelector('#measurement-status').textContent === 'View changed; measure again.');
  assert.equal(await page.locator('#measurement-result').isHidden(), true,
    'changing the orbit after a completed run removes the stale measurement report');
  assert.equal(await page.locator('#export-measurement').isEnabled(), false,
    'a report captured from the previous camera cannot be exported as current');
  assert.equal(await page.locator('#pin-measurement').innerText(), 'Replace pinned measurement',
    'camera invalidation retains the independent pinned baseline');
  assert.equal(await page.locator('#clear-pinned-measurement').isEnabled(), true,
    'the pinned baseline remains available after current-view invalidation');
  assert.match(await page.locator('#measurement-comparison').textContent(), /Current measurement unavailable/,
    'the comparison labels the current camera measurement unavailable while retaining the pin');

  await page.locator('#measure').click();
  await page.waitForFunction(() => /Measurement (complete|collected)\./.test(document.querySelector('#measurement-status').textContent), undefined, { timeout: 30000 });
  assert.equal(await page.locator('#measurement-result').isHidden(), false,
    'a fresh run at the changed camera restores the current measurement');
  assert.equal(await page.locator('#export-measurement').isEnabled(), true,
    'the fresh current-view result becomes exportable');
  assert.equal(await page.locator('#export-comparison').isEnabled(), true,
    'the fresh current-view result can be compared against the retained pin');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, hiddenMeasurementCancelledWithoutPartialResult: true, visibleMeasurementRetryCompleted: true,
    viewportChangeInterruptsWithoutPartialResult: true, pinnedBaselineRetainedAcrossViewportInterruption: true,
    viewportMeasurementCanRetryAndCompare: true,
    manualMeasurementCancellationPublishesNoPartialResult: true, manualCancellationRemainsRetryable: true,
    pagehideCancelsMeasurementWithoutPartialResult: true, pageshowRequiresFreshMeasurement: true,
    completedMeasurementInvalidatedByCameraChange: true, pinnedBaselineRetainedAcrossCameraChange: true,
    freshCameraMeasurementCanBeExportedAndCompared: true }));
  await page.close();
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
