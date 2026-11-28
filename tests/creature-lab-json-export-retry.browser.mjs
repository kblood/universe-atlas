import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const stableSpecimenUrl = value => { const url = new URL(value); url.searchParams.delete('time'); return url.href; };
const gpuLock = await acquireGpuLock({ owner: 'Creature Lab JSON export retry', capture: false, timeoutMs: 30000 });
let browser;

try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { created: [], revoked: [], heldTimers: [], clearedTimers: [], holdCleanup: false };
    const nativeCreate = URL.createObjectURL.bind(URL), nativeRevoke = URL.revokeObjectURL.bind(URL);
    const nativeSet = window.setTimeout.bind(window), nativeClear = window.clearTimeout.bind(window);
    Object.defineProperty(window, '__creatureJsonExportLifecycle', { value: state });
    URL.createObjectURL = blob => { const url = nativeCreate(blob); state.created.push(url); return url; };
    URL.revokeObjectURL = url => { state.revoked.push(url); nativeRevoke(url); };
    window.setTimeout = (callback, delay, ...args) => {
      if (state.holdCleanup && delay === 1000) {
        const timer = nativeSet(() => {}, 60000); state.heldTimers.push(timer); return timer;
      }
      return nativeSet(callback, delay, ...args);
    };
    window.clearTimeout = timer => { state.clearedTimers.push(timer); return nativeClear(timer); };
  });
  await page.goto(`${base}creature-lab.html?mode=composer`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__creatureLab?.ready && !window.__creatureLab.error, undefined, { timeout: 90000 });

  const applied = await page.evaluate(() => ({
    mode: window.__creatureLab.mode,
    specimenUrl: window.__creatureLab.specimenUrl,
    digest: window.__creatureLab.world.digest,
    speciesId: window.__creatureLab.selectedSpeciesId,
    displayedSpeciesIds: window.__creatureLab.displayedSpeciesIds,
    state: (() => { const { time, ...state } = window.__creatureLab.specimenState; return state; })(),
  }));
  assert.equal(applied.mode, 'composer');
  assert.ok(applied.digest);

  const draftSeed = `${applied.state.composerSeed}-unapplied-draft`;
  await page.locator('#composer-seed').fill(draftSeed);
  assert.match(await page.locator('#composer-seed-status').innerText(), /^Unapplied seed\./);
  const appliedWithDraft = await page.evaluate(() => ({
    specimenUrl: window.__creatureLab.specimenUrl,
    digest: window.__creatureLab.world.digest,
    composer: window.__creatureLab.composer,
  }));
  assert.equal(stableSpecimenUrl(appliedWithDraft.specimenUrl), stableSpecimenUrl(applied.specimenUrl),
    'an unapplied Composer seed draft does not replace the shareable applied specimen');
  assert.equal(appliedWithDraft.digest, applied.digest,
    'an unapplied Composer seed draft does not change the applied world');
  assert.equal(appliedWithDraft.composer.seed, applied.state.composerSeed);
  assert.equal(appliedWithDraft.composer.seedDraft, draftSeed);
  assert.equal(appliedWithDraft.composer.seedPending, true);

  await page.evaluate(() => {
    window.__originalCreatureLabCreateObjectURL = URL.createObjectURL.bind(URL);
    window.__failCreatureLabJsonExport = true;
    URL.createObjectURL = blob => {
      if (window.__failCreatureLabJsonExport) {
        window.__failCreatureLabJsonExport = false;
        throw new Error('Controlled Creature Lab JSON export failure');
      }
      return window.__originalCreatureLabCreateObjectURL(blob);
    };
  });
  await page.locator('#export-json').click();
  await page.waitForFunction(() => document.querySelector('#json-export-status')?.textContent.includes('Lab JSON request failed'));
  assert.match(await page.locator('#json-export-status').textContent(), /Controlled Creature Lab JSON export failure.*Try exporting again/);
  assert.equal(await page.locator('#export-json').isEnabled(), true, 'a failed download remains retryable');
  const afterFailure = await page.evaluate(() => ({
    mode: window.__creatureLab.mode,
    specimenUrl: window.__creatureLab.specimenUrl,
    digest: window.__creatureLab.world.digest,
    speciesId: window.__creatureLab.selectedSpeciesId,
    displayedSpeciesIds: window.__creatureLab.displayedSpeciesIds,
    state: (() => { const { time, ...state } = window.__creatureLab.specimenState; return state; })(),
  }));
  const { specimenUrl: failedSpecimenUrl, ...failedStableState } = afterFailure;
  const { specimenUrl: appliedSpecimenUrl, ...appliedStableState } = applied;
  assert.deepEqual(failedStableState, appliedStableState, 'export failure preserves the applied animal and all stable lab state');
  assert.equal(stableSpecimenUrl(failedSpecimenUrl), stableSpecimenUrl(appliedSpecimenUrl),
    'export failure preserves specimen identity while animation time continues');

  await page.evaluate(() => { window.__creatureJsonExportLifecycle.holdCleanup = true; });
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-json').click(),
  ]);
  assert.match(download.suggestedFilename(), /^creature-lab-.+\.json$/);
  const path = await download.path();
  assert.ok(path, 'the retry produces a downloadable JSON file');
  const exported = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(stableSpecimenUrl(exported.specimenUrl), stableSpecimenUrl(applied.specimenUrl),
    'JSON export preserves the applied shareable specimen identity while excluding transient frame time');
  const exportedSpecimenUrl = new URL(exported.specimenUrl);
  assert.equal(exportedSpecimenUrl.searchParams.get('composerSeed'), applied.state.composerSeed);
  assert.equal(exportedSpecimenUrl.searchParams.get('recipe'), applied.state.recipe);
  assert.equal(exported.world.digest, applied.digest);
  assert.equal(exported.mode, applied.mode);
  assert.equal(exported.selectedSpeciesId, applied.speciesId);
  assert.deepEqual(exported.displayedSpeciesIds, applied.displayedSpeciesIds);
  assert.equal(exported.individuals.length, exported.composer.actors.length,
    'Composer JSON exports its actual built actors even though the legacy displayed-species list is empty');
  assert.equal(exported.composer.seed, applied.state.composerSeed,
    'JSON export identifies the currently applied Composer seed');
  assert.equal(exported.composer.seedDraft, draftSeed,
    'JSON diagnostics retain the visible unapplied seed draft without applying it');
  assert.equal(exported.composer.seedPending, true,
    'JSON diagnostics preserve the draft status while the specimen identity stays applied');
  assert.equal(await page.locator('#export-json').isEnabled(), true);
  assert.match(await page.locator('#json-export-status').textContent(), /^Download requested · Complete lab JSON/);
  const pending = await page.evaluate(() => {
    return {
      created: [...window.__creatureJsonExportLifecycle.created],
      revoked: [...window.__creatureJsonExportLifecycle.revoked],
      heldTimers: [...window.__creatureJsonExportLifecycle.heldTimers],
    };
  });
  assert.equal(pending.created.length, 1, 'the successful retry creates one tracked JSON download URL');
  assert.deepEqual(pending.revoked, [], 'the URL remains pending before its cleanup timer');
  assert.equal(pending.heldTimers.length, 1, 'the normal cleanup timer is held to isolate pagehide');
  const statusBeforeBuildAttempt = await page.locator('#json-export-status').textContent();
  const replacementSeed = `${applied.state.composerSeed}-applied-after-export`;
  await page.locator('#composer-seed').fill(replacementSeed);
  await page.locator('#composer-randomize').click();
  await page.waitForFunction(expected => window.__creatureLab?.ready
    && window.__creatureLab.composer?.seed === expected && !window.__creatureLab.composer.building,
  replacementSeed, { timeout: 90000 });
  const replacementSpecimenUrl = await page.evaluate(() => window.__creatureLab.specimenUrl);
  assert.notEqual(stableSpecimenUrl(replacementSpecimenUrl), stableSpecimenUrl(applied.specimenUrl),
    'regeneration applies a distinct specimen while the prior download URL is still pending');
  const afterReplacementPending = await page.evaluate(() => ({
    created: [...window.__creatureJsonExportLifecycle.created],
    revoked: [...window.__creatureJsonExportLifecycle.revoked],
  }));
  assert.equal(afterReplacementPending.created.length, 1);
  assert.deepEqual(afterReplacementPending.revoked, [], 'applying another specimen does not revoke the pending download');
  const downloadedAfterReplacement = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(downloadedAfterReplacement.world.digest, applied.digest,
    'the already-requested file remains a snapshot of the specimen applied when export was clicked');
  assert.equal(new URL(downloadedAfterReplacement.specimenUrl).searchParams.get('composerSeed'), applied.state.composerSeed);
  assert.equal(await page.locator('#json-export-status').textContent(), statusBeforeBuildAttempt,
    'regeneration does not replace the successful export feedback');

  await page.evaluate(() => {
    const state = { hold: false, nextId: 2_000_000_000, frames: [], nativeRequest: window.requestAnimationFrame.bind(window),
      nativeCancel: window.cancelAnimationFrame.bind(window) };
    window.__creatureComposerRafGate = state;
    window.requestAnimationFrame = callback => {
      if (state.hold && window.__creatureLab?.composer?.building) {
        const frame = { id: state.nextId++, callback, cancelled: false };
        state.frames.push(frame); return frame.id;
      }
      return state.nativeRequest(callback);
    };
    window.cancelAnimationFrame = id => {
      const frame = state.frames.find(item => item.id === id);
      if (frame) { frame.cancelled = true; return; }
      state.nativeCancel(id);
    };
    state.hold = true;
  });
  await page.locator('#composer-herd').selectOption('12');
  await page.waitForFunction(() => window.__creatureLab.composer.building
    && window.__creatureComposerRafGate.frames.some(frame => !frame.cancelled));
  await page.locator('#export-json').click();
  await page.waitForFunction(() => document.querySelector('#json-export-status')?.textContent
    .includes('Wait for the preview to finish before exporting lab JSON'));
  assert.equal(await page.locator('#export-json').isEnabled(), true,
    'a blocked in-progress export remains available to retry after the build');
  assert.equal(await page.evaluate(() => window.__creatureJsonExportLifecycle.created.length), 1,
    'export during a staged Composer build creates no partial JSON download');

  await page.evaluate(async () => {
    const gate = window.__creatureComposerRafGate;
    let steps = 0;
    while (window.__creatureLab.composer.building && steps < 32) {
      const frame = gate.frames.find(item => !item.cancelled);
      if (!frame) { await new Promise(resolve => gate.nativeRequest(() => resolve())); continue; }
      frame.cancelled = true; frame.callback(performance.now()); steps++;
    }
    if (window.__creatureLab.composer.building) throw new Error('Controlled Composer herd build did not finish');
    gate.hold = false;
    for (const frame of gate.frames.splice(0)) if (!frame.cancelled) frame.callback(performance.now());
    window.requestAnimationFrame = gate.nativeRequest;
    window.cancelAnimationFrame = gate.nativeCancel;
  });
  const [herdDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#export-json').click(),
  ]);
  const herdPath = await herdDownload.path();
  assert.ok(herdPath, 'a complete Composer snapshot can be exported after the rebuild commits');
  const exportedHerd = JSON.parse(await readFile(herdPath, 'utf8'));
  assert.equal(exportedHerd.composer.herd, 12);
  assert.equal(exportedHerd.individuals.length, 12,
    'the completed Composer export pairs its applied herd setting with all committed individuals');
  assert.deepEqual(exportedHerd.individuals.map(individual => individual.composer.encoded),
    exportedHerd.composer.actors.map(actor => actor.encoded),
    'top-level individual records correspond to the committed Composer actors');
  assert.deepEqual(exportedHerd.individuals.map(individual => individual.composer.individual.seed),
    exportedHerd.composer.actors.map(actor => actor.individual.seed),
    'each exported Composer individual retains its own deterministic seed');

  const statusBeforePagehide = await page.locator('#json-export-status').textContent();
  const afterPagehide = await page.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return {
      created: [...window.__creatureJsonExportLifecycle.created],
      revoked: [...window.__creatureJsonExportLifecycle.revoked],
      heldTimers: [...window.__creatureJsonExportLifecycle.heldTimers],
      clearedTimers: [...window.__creatureJsonExportLifecycle.clearedTimers],
    };
  });
  assert.deepEqual(afterPagehide.revoked, afterPagehide.created, 'pagehide immediately releases the pending JSON object URL');
  assert.ok(afterPagehide.clearedTimers.includes(afterPagehide.heldTimers[0]), 'pagehide cancels its delayed URL cleanup timer');
  assert.equal(await page.locator('#json-export-status').textContent(), statusBeforePagehide,
    'pagehide cleanup keeps the successful download feedback intact');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, unappliedDraftExportUsesAppliedSpecimen: true,
    failedExportPreservedSpecimen: true, retryDownloadedCurrentLabJson: true,
    appliedSpecimenChangeKeepsPendingDownloadImmutable: true,
    exportWaitsForComposerBuild: true, completedHerdExportIsConsistent: true,
    pagehideRevokesPendingUrl: true, pagehideClearsTimer: true, pagehidePreservesStatus: true }));
  await context.close();
} finally {
  try { await browser?.close(); } finally { await gpuLock.release(); }
}
