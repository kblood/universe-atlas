import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { generateBiomePatch } from '../src/biome-ecology.ts';
import { createBiomePatchArtifact } from '../src/biome-patch-artifact.ts';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'Biome Lab verified patch JSON import', capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('biome-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biomeLab?.ready === true, undefined, { timeout: 180000 });
  const initial = await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest }));

  const patch = generateBiomePatch({ seed: 'biome-imported-file-acceptance', biome: 'wetland', blendBiome: 'tundra', sizeM: 128, originX: -64, originZ: -64 });
  const artifact = createBiomePatchArtifact(patch);
  const source = JSON.stringify(artifact);
  await page.locator('#import-json').setInputFiles({ name: 'wetland-ecotone.json', mimeType: 'application/json', buffer: Buffer.from(source) });
  await page.waitForFunction(digest => document.querySelector('#json-import-status')?.textContent.includes(`Loaded wetland-ecotone.json · ${digest}`), patch.digest);
  const imported = await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest }));
  assert.deepEqual(imported, { config: patch.config, digest: patch.digest }, 'the artifact config regenerates the exact deterministic patch');
  assert.notEqual(imported.digest, initial.digest);

  const tampered = structuredClone(artifact);
  tampered.placements[0].x += 0.25;
  await page.locator('#import-json').setInputFiles({ name: 'tampered.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(tampered)) });
  await page.waitForFunction(() => document.querySelector('#json-import-status')?.textContent.includes('displayed patch and settings remain unchanged'));
  assert.deepEqual(await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest })), imported,
    'a changed placement is rejected without replacing the applied patch');

  const duplicate = source.replace('"schemaVersion":', '"schemaVersion":1,"schemaVersion":');
  await page.locator('#import-json').setInputFiles({ name: 'ambiguous.json', mimeType: 'application/json', buffer: Buffer.from(duplicate) });
  await page.waitForFunction(() => document.querySelector('#json-import-status')?.textContent.includes('duplicate JSON object key'));
  assert.deepEqual(await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest })), imported,
    'an ambiguous duplicate-key artifact is rejected atomically');

  const slowPatch = generateBiomePatch({ seed: 'biome-slow-import-superseded', biome: 'tundra', blendBiome: 'woodland', sizeM: 128, originX: -64, originZ: -64 });
  const fastPatch = generateBiomePatch({ seed: 'biome-fast-import-wins', biome: 'hot-desert', blendBiome: 'wetland', sizeM: 128, originX: -64, originZ: -64 });
  await page.evaluate(() => {
    const nativeArrayBuffer = File.prototype.arrayBuffer;
    window.__heldBiomeImportReads = [];
    File.prototype.arrayBuffer = function () {
      const file = this;
      if (file.name !== 'slow-patch.json') return nativeArrayBuffer.call(file);
      return new Promise(resolve => window.__heldBiomeImportReads.push(async () => resolve(await nativeArrayBuffer.call(file))));
    };
  });
  await page.locator('#import-json').setInputFiles({ name: 'slow-patch.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(createBiomePatchArtifact(slowPatch))) });
  await page.waitForFunction(() => window.__heldBiomeImportReads?.length === 1
    && document.querySelector('#json-import-status')?.textContent.includes('Reading slow-patch.json'));
  assert.deepEqual(await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest })), imported,
    'the slow first read does not replace the currently applied patch while pending');

  await page.locator('#import-json').setInputFiles({ name: 'fast-patch.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(createBiomePatchArtifact(fastPatch))) });
  await page.waitForFunction(digest => document.querySelector('#json-import-status')?.textContent.includes(`Loaded fast-patch.json · ${digest}`), fastPatch.digest);
  const fastApplied = { config: fastPatch.config, digest: fastPatch.digest };
  assert.deepEqual(await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest })), fastApplied,
    'the later completed import becomes the applied patch');
  await page.evaluate(() => window.__heldBiomeImportReads[0]());
  await page.waitForTimeout(0);
  assert.deepEqual(await page.evaluate(() => ({ config: window.__biomeLab.config, digest: window.__biomeLab.digest })), fastApplied,
    'the superseded slow import cannot replace the newer applied patch');
  assert.match(await page.locator('#json-import-status').textContent(), new RegExp(`Loaded fast-patch\.json · ${fastPatch.digest}`),
    'a superseded import cannot overwrite feedback for the winning file');

  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ok: true, importedDigest: imported.digest, completeArtifactVerified: true, tamperedArtifactRejected: true,
    duplicateKeysRejected: true, appliedPatchRetained: true, overlappingImportsSuperseded: true, pageErrors: errors.length }));
} finally {
  await browser?.close();
  await lock.release();
}
