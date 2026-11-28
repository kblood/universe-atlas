import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Biosphere inspection replay roundtrip', capture: false, timeoutMs: 30000 });
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}biosphere-lab.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready, undefined, { timeout: 30000 });

  const seed = 'REPLAY-ROUNDTRIP-BIOSPHERE-2026-\u{1f30c}';
  for (const { codeUnit, label, submit } of [
    { codeUnit: 0xd800, label: 'isolated high surrogate', submit: 'enter' },
    { codeUnit: 0xdc00, label: 'isolated low surrogate', submit: 'button' },
  ]) {
    const priorDigest = await page.evaluate(() => window.__biosphereLab.world.digest);
    await page.evaluate(unit => {
      const input = document.querySelector('#biosphere-seed');
      input.value = String.fromCharCode(unit);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, codeUnit);
    if (submit === 'enter') await page.locator('#biosphere-seed').press('Enter');
    else await page.locator('#regenerate').click();
    const rejected = await page.evaluate(() => ({
      ready: window.__biosphereLab.ready,
      error: window.__biosphereLab.error,
      digest: window.__biosphereLab.world.digest,
      status: document.querySelector('#status').textContent,
      copyDisabled: document.querySelector('#copy-inspection-link').disabled,
    }));
    assert.equal(rejected.ready, true, `${label} must leave the previously applied biosphere ready`);
    assert.equal(rejected.error, null, `${label} is a rejected draft, not a failure of the applied world`);
    assert.match(rejected.status, /Could not regenerate biosphere: Biosphere seed.*unpaired UTF-16 surrogates.*remain unchanged/, label);
    assert.equal(rejected.digest, priorDigest, `${label} must not replace the generated world`);
    assert.equal(rejected.copyDisabled, false, `${label} must preserve the copy action for the applied inspection`);

    await page.locator('#biosphere-seed').fill(seed);
    await page.locator('#biosphere-seed').press('Enter');
    await page.waitForFunction(expectedSeed => window.__biosphereLab?.ready
      && window.__biosphereLab.world.seed === expectedSeed
      && window.__biosphereLab.error === null, seed);
    assert.equal(await page.locator('#copy-inspection-link').isEnabled(), true,
      `valid supplementary Unicode seed should recover after ${label}`);
  }
  await page.locator('#planet-profile').selectOption('arid');
  await page.waitForFunction(() => window.__biosphereLab?.ready
    && window.__biosphereLab.world.profile === 'arid');

  const identities = await page.evaluate(() => ({
    speciesId: window.__biosphereLab.world.species.at(-1)?.id,
    habitatId: window.__biosphereLab.world.habitats.at(-1)?.id,
  }));
  assert.ok(identities.speciesId, 'fixture should generate a species identity');
  assert.ok(identities.habitatId, 'fixture should generate a habitat identity');
  await page.locator('#species-select').selectOption(identities.speciesId);
  await page.locator('#habitat-select').selectOption(identities.habitatId);
  await page.locator('#lab-mode').selectOption('lineage');
  await page.locator('#growth-stage').selectOption('juvenile');
  await page.locator('#neutral-material').check();

  const date = 1234;
  await page.locator('#date-myr').fill(String(date));
  await page.locator('#date-myr').press('Enter');
  await page.waitForFunction(expected => window.__biosphereLab?.ready
    && window.__biosphereLab.dated.dateMyr === expected, date);

  let copiedUrl = '';
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async text => { window.__biosphereReplayRoundtripCopied = text; } },
    });
  });
  await page.locator('#copy-inspection-link').click();
  await page.waitForFunction(() => document.querySelector('#inspection-link-status')?.textContent
    === 'Applied inspection link copied. Camera is not included.');
  copiedUrl = await page.evaluate(() => window.__biosphereReplayRoundtripCopied);
  const expected = await page.evaluate(() => ({
    seed: window.__biosphereLab.world.seed,
    profile: window.__biosphereLab.world.profile,
    dateMyr: window.__biosphereLab.dated.dateMyr,
    speciesId: window.__biosphereLab.selectedSpeciesId,
    habitatId: window.__biosphereLab.habitatId,
    mode: window.__biosphereLab.mode,
    preferredGrowthStage: document.querySelector('#growth-stage').value,
    neutralMaterial: document.querySelector('#neutral-material').checked,
    biosphereVersion: new URL(window.__biosphereReplayRoundtripCopied).searchParams.get('biosphereVersion'),
  }));
  assert.ok(copiedUrl, 'copy action should produce a replay URL');
  assert.equal(expected.seed, seed);
  const copiedParams = new URL(copiedUrl).searchParams;
  assert.equal(copiedParams.get('seed'), seed, 'copied link must preserve the exact supplementary Unicode seed');
  assert.equal(copiedParams.get('selectedSpeciesId'), identities.speciesId);
  assert.equal(copiedParams.get('habitatId'), identities.habitatId);
  assert.equal(expected.profile, 'arid');
  assert.equal(expected.dateMyr, date);
  assert.equal(expected.speciesId, identities.speciesId);
  assert.equal(expected.habitatId, identities.habitatId);
  assert.equal(expected.mode, 'lineage');
  assert.equal(expected.preferredGrowthStage, 'juvenile');
  assert.equal(expected.neutralMaterial, true);
  assert.ok(expected.biosphereVersion, 'replay URL should identify the world generator version');

  await page.goto(copiedUrl, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready
    && window.__biosphereLab.dated.dateMyr === 1234
    && window.__biosphereLab.mode === 'lineage'
    && window.__biosphereLab.selectedSpeciesId
    && window.__biosphereLab.habitatId);
  const restored = await page.evaluate(() => ({
    seed: window.__biosphereLab.world.seed,
    profile: window.__biosphereLab.world.profile,
    dateMyr: window.__biosphereLab.dated.dateMyr,
    speciesId: window.__biosphereLab.selectedSpeciesId,
    habitatId: window.__biosphereLab.habitatId,
    mode: window.__biosphereLab.mode,
    preferredGrowthStage: document.querySelector('#growth-stage').value,
    neutralMaterial: document.querySelector('#neutral-material').checked,
    replayNoticeHidden: document.querySelector('#replay-notice').hidden,
  }));
  assert.deepEqual(restored, {
    seed: expected.seed,
    profile: expected.profile,
    dateMyr: expected.dateMyr,
    speciesId: expected.speciesId,
    habitatId: expected.habitatId,
    mode: expected.mode,
    preferredGrowthStage: expected.preferredGrowthStage,
    neutralMaterial: expected.neutralMaterial,
    replayNoticeHidden: true,
  }, 'fresh page should restore the complete inspection target from the copied link');

  const staleVersionUrl = new URL(copiedUrl);
  staleVersionUrl.searchParams.set('biosphereVersion', `older-than-${expected.biosphereVersion}`);
  await page.goto(staleVersionUrl.href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready
    && window.__biosphereLab.dated.dateMyr === 1234
    && window.__biosphereLab.mode === 'lineage'
    && document.querySelector('#replay-notice')?.hidden === false);
  const versionMismatch = await page.evaluate(() => ({
    seed: window.__biosphereLab.world.seed,
    profile: window.__biosphereLab.world.profile,
    dateMyr: window.__biosphereLab.dated.dateMyr,
    speciesId: window.__biosphereLab.selectedSpeciesId,
    habitatId: window.__biosphereLab.habitatId,
    mode: window.__biosphereLab.mode,
    preferredGrowthStage: document.querySelector('#growth-stage').value,
    neutralMaterial: document.querySelector('#neutral-material').checked,
    notice: document.querySelector('#replay-notice').textContent,
  }));
  assert.equal(versionMismatch.seed, expected.seed, 'a stale generator link still restores its explicit world seed');
  assert.equal(versionMismatch.profile, expected.profile, 'a stale generator link still restores its explicit planet profile');
  assert.equal(versionMismatch.dateMyr, expected.dateMyr, 'a stale generator link still restores its explicit timeline date');
  assert.notEqual(versionMismatch.speciesId, expected.speciesId,
    'a stale generator version cannot claim an old selected species identity');
  assert.notEqual(versionMismatch.habitatId, expected.habitatId,
    'a stale generator version cannot claim an old habitat identity');
  assert.equal(versionMismatch.mode, expected.mode, 'version-independent inspection mode remains restorable');
  assert.equal(versionMismatch.preferredGrowthStage, expected.preferredGrowthStage,
    'version-independent growth-stage preference remains restorable');
  assert.equal(versionMismatch.neutralMaterial, expected.neutralMaterial,
    'version-independent material preference remains restorable');
  assert.match(versionMismatch.notice, /species identities and histories may differ/i);
  assert.match(versionMismatch.notice, /species and habitat identities were not restored/i);
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, unpairedSurrogatesRejected: true, recoveryVerified: true, roundTripRestored: true, staleVersionWithholdsIdentities: true, target: restored }));
} finally {
  await browser.close();
  await gpuLock.release();
}
