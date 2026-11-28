import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const lod0 = resolve(process.env.ATLAS_TREE_LOD0 ?? 'public/assets/forest/desktop-v1/branching/oak-lod0.glb');
const lod1 = resolve(process.env.ATLAS_TREE_LOD1 ?? 'public/assets/forest/desktop-v1/branching/oak-lod1.glb');
const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/tree-asset-lab.html';
test('Tree Asset Lab single specimen height commits, discards and persists predictably', { timeout: 120000 }, async () => {
  let browser, gpuLock;
  try {
    gpuLock = await acquireGpuLock({ owner: 'Tree Asset Lab single specimen height', retryMs: 30000 });
    browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__treeAssetLab, undefined, { timeout: 30000 });

  const height = page.locator('#single-specimen-height');
  assert.equal(await height.isDisabled(), true, 'height remains unavailable before loading and selecting one specimen');
  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => window.__treeAssetLab?.diagnostics().ready && !window.__treeAssetLab.diagnostics().loading, undefined, { timeout: 60000 });
  await page.locator('#population').selectOption('1');
  await page.waitForFunction(() => !document.querySelector('#single-specimen-height').disabled);

  const initial = await page.evaluate(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight);
  assert.equal(initial.preferredM, 16);
  assert.equal(initial.appliedM, 16);
  assert.equal(await height.getAttribute('min'), String(initial.rangeM[0]));
  assert.equal(await height.getAttribute('max'), String(initial.rangeM[1]));
  await page.locator('#fit-population').click();
  const cameraBefore = await page.evaluate(() => window.__treeAssetLab.camera.position.toArray());

  await height.fill('18');
  await height.press('Escape');
  assert.equal(await height.inputValue(), '16', 'Escape restores the applied height draft');
  assert.equal(await height.getAttribute('aria-invalid'), null);
  assert.equal((await page.evaluate(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight)).appliedM, 16,
    'discarding a draft leaves the rendered specimen unchanged');

  await height.fill(String(initial.rangeM[0] - 1));
  await height.press('Enter');
  assert.equal(await height.getAttribute('aria-invalid'), 'true', 'out-of-range heights are rejected');
  assert.match(await page.locator('#single-specimen-height-status').textContent(), /applied scene is unchanged/i);
  assert.equal((await page.evaluate(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight)).appliedM, 16);
  await height.press('Escape');
  assert.equal(await height.inputValue(), '16');
  assert.equal(await height.getAttribute('aria-invalid'), null, 'Escape clears the rejected draft state');

  await height.fill('12');
  await height.press('Enter');
  await page.waitForFunction(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight.appliedM === 12);
  assert.match(await page.locator('#population-description').textContent(), /One centred 12 m physical skeleton specimen/);
  const cameraAfter = await page.evaluate(() => window.__treeAssetLab.camera.position.toArray());
  assert.ok(cameraAfter.every((value, index) => Math.abs(value - cameraBefore[index]) < 1e-9),
    'applying a height retains camera framing');

  await page.locator('#population').selectOption('3');
  await page.waitForFunction(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight.appliedM === null);
  assert.equal(await height.isDisabled(), true, 'single-specimen height is disabled for a population');
  await page.locator('#population').selectOption('1');
  await page.waitForFunction(() => !document.querySelector('#single-specimen-height').disabled);
  assert.equal(await height.inputValue(), '12', 'the committed preference survives population changes');
  assert.equal((await page.evaluate(() => window.__treeAssetLab.diagnostics().singleSpecimenSkeletonHeight)).appliedM, 12);
  assert.deepEqual(errors, [], 'the browser reports no page errors');
  console.log(JSON.stringify({ ok: true, base, initialHeightM: 16, committedHeightM: 12,
    escapeDiscardsDraft: true, invalidApplyPreservesScene: true, cameraFramingRetained: true,
    preferenceRetainedAcrossPopulationChange: true, pageErrors: errors.length }));
  } finally {
    try { await browser?.close(); }
    finally { await gpuLock?.release(); }
  }
});
