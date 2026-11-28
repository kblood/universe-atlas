import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const filename = 'exact-population-comparison.json';
const body = 'stub:s01:b0';
const lineageId = `lin:${body}`;
const arcId = `arc:${body}:${lineageId}:0`;
const pinnedPopulation = '9007199254740993';
const currentPopulation = '9007199254741011';
const digest = '0'.repeat(64);
const annualOutcome = { status: 'not-modelled', reason: 'This fixture supplies no annual outcome model.' };
const observation = (year, sourceTick, population, era) => ({
  year, sourceTick, annualOutcome, eventIds: [],
  status: population === null ? 'not-inspected' : 'observed', population, era,
  arcs: population === null ? [] : [{ id: arcId, lineageId, population, era }],
});
const artifact = {
  schemaVersion: 'civ-lab-annual-body-observations-1', scope: 'authored-scenario', body,
  provenance: {
    domainId: 'comparison-export-browser-test', seed: 'comparison-export-seed', modelVersion: 'fixture-model-1',
    inputBundleDigest: digest, manifestDigest: digest, recipeDigest: digest, resultDigest: digest,
    validation: 'source-consistency-and-result-roots; inspection-payloads-not-replayed',
  },
  interval: { fromYear: 0, compiledUntilYear: 30, configuredUntilYear: 30 },
  observationScope: 'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope: 'domain-wide-compiled-events-through-last-requested-year', events: [],
  observations: [
    observation(0, '0', pinnedPopulation, 2),
    observation(10, '1', currentPopulation, 3),
    observation(20, '2', null, null),
  ],
};

function assertReviewIdentity(exported) {
  assert.equal(exported.format, 'civ-observation-arc-comparison-review');
  assert.equal(exported.version, 1);
  assert.equal(exported.status, 'local-review-unverified');
  assert.equal(exported.providerReady, false);
  assert.equal(exported.coverageVerified, false);
  assert.equal(exported.provenanceVerified, false);
  assert.equal(exported.labValidation, 'not-performed');
  assert.equal(exported.populationEncoding, 'base-10-integer-string');
  assert.equal(exported.populationDifferenceDirection, 'current-minus-pinned');
  assert.match(exported.interpretation, /Exact supplied endpoints only; no inferred origin, extinction, transition date or cause/);
  assert.match(exported.interpretation, /Not a source observation import or provider event/);
  assert.deepEqual(exported.declaredSource, {
    filename, schemaVersion: artifact.schemaVersion, scope: artifact.scope, body,
    provenance: artifact.provenance, interval: artifact.interval,
    observationScope: artifact.observationScope, eventScope: artifact.eventScope,
  });
  assert.deepEqual(exported.identity, { arcId, lineageId });
  assert.deepEqual(exported.pinned, {
    year: 0, observationStatus: 'observed', sourceTick: '0', annualOutcome,
    arcState: 'supplied', population: pinnedPopulation, era: 2,
  });
}

async function selectYear(page, year) {
  await page.locator('#sample-year-input').fill(String(year));
  await page.locator('#go-to-sample-year').click();
  await page.waitForFunction(expected => document.querySelector('#sample-year').textContent === String(expected), year);
  assert.equal(await page.locator('#comparison-current-year').textContent(), String(year));
}

async function downloadComparison(page, year, pinnedYear = 0) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-arc-comparison').click(),
  ]);
  try {
    assert.equal(download.suggestedFilename(), `civilization-arc-comparison-${pinnedYear}-${year}.json`);
    const downloadPath = await download.path();
    assert.ok(downloadPath, 'the comparison must produce a readable temporary download');
    return JSON.parse(await readFile(downloadPath, 'utf8'));
  } finally {
    await download.delete();
  }
}

const lock = await acquireGpuLock({ owner: 'Civilization Observation comparison export browser test', capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ acceptDownloads: true });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { holdCleanup: false, created: [], revoked: [], heldTimers: [], clearedTimers: [] };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const set = window.setTimeout.bind(window), clear = window.clearTimeout.bind(window);
    URL.createObjectURL = blob => { const url = create(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); revoke(url); };
    window.setTimeout = (callback, delay, ...args) => {
      if (state.holdCleanup && delay === 1000) {
        const timer = set(() => {}, 60_000);
        state.heldTimers.push(timer);
        return timer;
      }
      return set(callback, delay, ...args);
    };
    window.clearTimeout = timer => { state.clearedTimers.push(timer); return clear(timer); };
    window.__civilizationComparisonExportTest = state;
  });
  await page.goto(new URL('civilization-observation-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.locator('#observation-file').setInputFiles({
    name: filename, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(artifact)),
  });
  await page.waitForFunction(name => {
    const status = document.querySelector('#import-status').textContent;
    return status.includes(`Loaded ${name}`) || status.includes(`Could not import ${name}`);
  }, filename);
  assert.match(await page.locator('#import-status').textContent(), /Loaded exact-population-comparison\.json/);
  assert.equal(await page.locator('#sample-year').textContent(), '0');
  await page.getByRole('button', { name: `Pin arc ${arcId} at scenario year 0`, exact: true }).click();
  await selectYear(page, 10);
  assert.equal(await page.locator('#comparison-pinned-population').textContent(), pinnedPopulation);
  assert.equal(await page.locator('#comparison-current-population').textContent(), currentPopulation);
  assert.equal(await page.locator('#comparison-population-difference').textContent(), '+18');
  assert.equal(await page.locator('#comparison-year-difference').textContent(), '+10');

  const supplied = await downloadComparison(page, 10);
  assertReviewIdentity(supplied);
  assert.deepEqual(supplied.current, {
    year: 10, observationStatus: 'observed', sourceTick: '1', annualOutcome,
    arcState: 'supplied', population: currentPopulation, era: 3,
  });
  assert.deepEqual(supplied.populationDifference, { state: 'exact-supplied-endpoints', value: '18' });

  await selectYear(page, 20);
  const unknownLabel = 'Unknown · not inspected';
  assert.equal(await page.locator('#comparison-pinned-population').textContent(), pinnedPopulation);
  for (const id of ['comparison-current-population', 'comparison-current-level', 'comparison-population-difference']) {
    assert.equal(await page.locator(`#${id}`).textContent(), unknownLabel);
  }
  assert.match(await page.locator('#arc-comparison-status').textContent(), /No population or population difference is inferred/);
  const unknown = await downloadComparison(page, 20);
  assertReviewIdentity(unknown);
  assert.deepEqual(unknown.current, {
    year: 20, observationStatus: 'not-inspected', sourceTick: '2', annualOutcome,
    arcState: 'unknown-not-inspected', population: null, era: null,
  });
  assert.deepEqual(unknown.populationDifference, { state: 'unknown-not-inspected', value: null });

  await selectYear(page, 10);
  await page.getByRole('button', { name: `Pin arc ${arcId} at scenario year 10`, exact: true }).click();
  await selectYear(page, 0);
  assert.equal(await page.locator('#comparison-pinned-population').textContent(), currentPopulation);
  assert.equal(await page.locator('#comparison-current-population').textContent(), pinnedPopulation);
  assert.equal(await page.locator('#comparison-population-difference').textContent(), '-18');
  assert.equal(await page.locator('#comparison-year-difference').textContent(), '-10');
  const reversed = await downloadComparison(page, 0, 10);
  assert.equal(reversed.populationDifferenceDirection, 'current-minus-pinned');
  assert.deepEqual(reversed.pinned, {
    year: 10, observationStatus: 'observed', sourceTick: '1', annualOutcome,
    arcState: 'supplied', population: currentPopulation, era: 3,
  });
  assert.deepEqual(reversed.current, {
    year: 0, observationStatus: 'observed', sourceTick: '0', annualOutcome,
    arcState: 'supplied', population: pinnedPopulation, era: 2,
  });
  assert.deepEqual(reversed.populationDifference, { state: 'exact-supplied-endpoints', value: '-18' });

  const replacementFilename = 'replacement-source.json';
  const replacementPinned = '9007199254742001', replacementCurrent = '9007199254742021';
  const replacementArtifact = {
    ...artifact,
    provenance: { ...artifact.provenance, domainId: 'replacement-domain', seed: 'replacement-source-seed' },
    observations: [observation(0, '0', replacementPinned, 4), observation(10, '1', replacementCurrent, 5)],
  };
  await page.locator('#observation-file').setInputFiles({
    name: replacementFilename, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(replacementArtifact)),
  });
  await page.waitForFunction(name => document.querySelector('#import-status').textContent.includes(`Loaded ${name}`), replacementFilename);
  assert.equal(await page.locator('#sample-year').textContent(), '0', 'a replacement artifact selects its first supplied year');
  await page.getByRole('button', { name: `Pin arc ${arcId} at scenario year 0`, exact: true }).click();
  await selectYear(page, 10);
  const replacementExport = await downloadComparison(page, 10);
  assert.equal(replacementExport.declaredSource.filename, replacementFilename);
  assert.deepEqual(replacementExport.declaredSource.provenance, replacementArtifact.provenance,
    'export provenance follows the currently applied replacement artifact');
  assert.deepEqual(replacementExport.identity, { arcId, lineageId });
  assert.deepEqual(replacementExport.pinned, {
    year: 0, observationStatus: 'observed', sourceTick: '0', annualOutcome,
    arcState: 'supplied', population: replacementPinned, era: 4,
  });
  assert.deepEqual(replacementExport.current, {
    year: 10, observationStatus: 'observed', sourceTick: '1', annualOutcome,
    arcState: 'supplied', population: replacementCurrent, era: 5,
  }, 'export endpoints follow the newly selected year in the replacement artifact');

  await page.evaluate(() => { window.__civilizationComparisonExportTest.holdCleanup = true; });
  const beforePendingExport = await page.evaluate(() => ({
    created: window.__civilizationComparisonExportTest.created.length,
    revoked: [...window.__civilizationComparisonExportTest.revoked],
  }));
  const [pendingDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#export-arc-comparison').click(),
  ]);
  const pendingPath = await pendingDownload.path();
  assert.ok(pendingPath, 'the click-time comparison export remains readable while its URL is pending');
  const pendingBytes = await readFile(pendingPath);
  const capturedExport = JSON.parse(pendingBytes.toString('utf8'));
  assert.equal(capturedExport.format, 'civ-observation-arc-comparison-review');
  assert.equal(capturedExport.status, 'local-review-unverified');
  assert.equal(capturedExport.providerReady, false);
  assert.equal(capturedExport.coverageVerified, false);
  assert.equal(capturedExport.provenanceVerified, false);
  assert.equal(capturedExport.labValidation, 'not-performed');
  assert.equal(capturedExport.populationEncoding, 'base-10-integer-string');
  assert.equal(capturedExport.populationDifferenceDirection, 'current-minus-pinned');
  assert.equal(capturedExport.declaredSource.filename, replacementFilename);
  assert.deepEqual(capturedExport.declaredSource.provenance, replacementArtifact.provenance);
  assert.deepEqual(capturedExport.identity, replacementExport.identity);
  assert.deepEqual(capturedExport.pinned, replacementExport.pinned);
  assert.equal(capturedExport.current.year, 10);
  assert.equal(capturedExport.current.population, replacementCurrent);
  const pendingUrlState = await page.evaluate(() => ({
    created: [...window.__civilizationComparisonExportTest.created],
    revoked: [...window.__civilizationComparisonExportTest.revoked],
    heldTimers: [...window.__civilizationComparisonExportTest.heldTimers],
  }));
  assert.equal(pendingUrlState.created.length, beforePendingExport.created + 1,
    'the comparison action owns one new export URL');
  const pendingUrl = pendingUrlState.created.at(-1);
  const pendingTimer = pendingUrlState.heldTimers.at(-1);
  assert.ok(pendingUrl && pendingTimer !== undefined);
  assert.deepEqual(pendingUrlState.revoked, beforePendingExport.revoked,
    'the captured export URL is still pending before the source changes');

  const afterExportFilename = 'after-export-source.json';
  const afterExportArtifact = {
    ...replacementArtifact,
    provenance: { ...replacementArtifact.provenance, domainId: 'after-export-domain', seed: 'after-export-seed' },
    observations: [observation(0, '0', '101', 6), observation(10, '1', '202', 7)],
  };
  await page.locator('#observation-file').setInputFiles({
    name: afterExportFilename, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(afterExportArtifact)),
  });
  await page.waitForFunction(name => document.querySelector('#import-status').textContent.includes(`Loaded ${name}`), afterExportFilename);
  assert.equal(await page.locator('#sample-year').textContent(), '0',
    'the active UI now shows the new artifact while the earlier download URL is pending');
  assert.equal(await page.evaluate(url => window.__civilizationComparisonExportTest.revoked.includes(url), pendingUrl), false,
    'artifact replacement does not revoke the already requested comparison URL');
  assert.deepEqual(await readFile(pendingPath), pendingBytes,
    'artifact replacement cannot alter the downloaded comparison payload');

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const afterPagehide = await page.evaluate(({ url, timer }) => ({
    revoked: window.__civilizationComparisonExportTest.revoked.includes(url),
    timerCleared: window.__civilizationComparisonExportTest.clearedTimers.includes(timer),
  }), { url: pendingUrl, timer: pendingTimer });
  assert.deepEqual(afterPagehide, { revoked: true, timerCleared: true },
    'pagehide releases the pending comparison URL and its cleanup timer');
  await pendingDownload.delete();
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, exactPopulationStrings: true, currentMinusPinned: '18',
    reverseYearNavigationKeepsSignedDifferences: true,
    uninspectedRemainsUnknown: true, replacementExportTracksNewSource: true,
    pendingExportRetainsClickTimeArtifactIdentity: true, pagehideReleasesPendingComparisonUrl: true }));
} finally {
  try {
    await browser?.close();
  } finally {
    await lock.release();
  }
}
