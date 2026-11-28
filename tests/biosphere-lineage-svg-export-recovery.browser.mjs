import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Biosphere lineage SVG export recovery', retryMs: 30000, capture: false });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    const state = { created: [], revoked: [], heldTimers: [], clearedTimers: [], holdCleanup: false, failNext: true };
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
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (state.failNext && this.download.startsWith('biosphere-lineage-')) {
        state.failNext = false;
        throw new Error('Controlled lineage SVG download trigger failure');
      }
      return click.call(this);
    };
    window.__biosphereLineageSvgTest = state;
  });
  await page.goto(new URL('biosphere-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready
    && document.querySelector('#lineage-scroll > svg')
    && !document.querySelector('#save-lineage-svg')?.disabled, undefined, { timeout: 180000 });
  await page.locator('#lab-mode').selectOption('lineage');
  await page.waitForFunction(() => {
    const button = document.querySelector('#save-lineage-svg');
    return button?.offsetParent !== null && !button.disabled;
  });
  await page.locator('#lineage-scope').selectOption('selected-ancestry');
  await page.waitForFunction(() => document.querySelector('#lineage-scroll > svg')?.dataset.lineageScope === 'selected-ancestry');
  const expected = await page.evaluate(() => ({
    digest: window.__biosphereLab.world.digest,
    date: window.__biosphereLab.dated.dateMyr,
    scope: document.querySelector('#lineage-scroll > svg').dataset.lineageScope,
    selectedSpeciesId: window.__biosphereLab.selectedSpeciesId,
  }));

  const dateInput = page.locator('#date-myr');
  await dateInput.fill(String(expected.date + 1));
  assert.equal(await page.locator('#save-lineage-svg').isDisabled(), true,
    'an unapplied date draft cannot export the still-displayed lineage chart as if it matched');
  assert.match(await page.locator('#lineage-svg-status').textContent(), /Apply the edited date before saving the displayed lineage chart/);
  assert.equal(await page.evaluate(() => window.__biosphereLab.dated.dateMyr), expected.date,
    'editing the draft alone does not change the applied lineage date');
  await dateInput.fill(String(expected.date));
  await page.waitForFunction(() => !document.querySelector('#save-lineage-svg')?.disabled);
  assert.match(await page.locator('#lineage-svg-status').textContent(), /Ready to save the displayed/,
    'restoring the exact applied date makes the existing chart exportable again');

  await page.locator('#save-lineage-svg').click();
  const failedStatus = page.locator('#lineage-svg-status');
  await page.waitForFunction(() => document.querySelector('#lineage-svg-status')?.textContent.includes('SVG export request failed'));
  assert.match(await failedStatus.textContent(), /Controlled lineage SVG download trigger failure/);
  assert.ok((await failedStatus.textContent()).includes(`${expected.digest} · ${expected.date} Myr`),
    'failure feedback retains the applied world and date identity');
  assert.equal(await page.locator('#save-lineage-svg').isEnabled(), true, 'a failed download trigger leaves SVG retry available');
  let urls = await page.evaluate(() => ({
    created: [...window.__biosphereLineageSvgTest.created],
    revoked: [...window.__biosphereLineageSvgTest.revoked],
  }));
  assert.equal(urls.created.length, 1, 'the failed SVG export creates one object URL');
  assert.deepEqual(urls.revoked, urls.created, 'the failed trigger immediately revokes its partial object URL');

  await page.evaluate(() => { window.__biosphereLineageSvgTest.holdCleanup = true; });

  const downloadPromise = page.waitForEvent('download', { timeout: 5000 }).catch(error => error);
  await page.locator('#save-lineage-svg').click();
  const downloadResult = await downloadPromise;
  if (downloadResult instanceof Error) {
    const state = await page.evaluate(() => ({
      status: document.querySelector('#lineage-svg-status').textContent,
      disabled: document.querySelector('#save-lineage-svg').disabled,
      created: window.__biosphereLineageSvgTest.created.length,
      pageErrors: window.__biosphereLineageSvgTest.pageErrors,
    }));
    throw new Error(`Lineage SVG download did not start: ${JSON.stringify(state)}; ${downloadResult.message}`);
  }
  const download = downloadResult;
  assert.equal(download.suggestedFilename(), `biosphere-lineage-${expected.digest}-${expected.date}Myr-${expected.scope}-${encodeURIComponent(expected.selectedSpeciesId)}.svg`);
  const path = await download.path();
  assert.ok(path, 'the SVG download is readable');
  const svg = await readFile(path, 'utf8');
  assert.match(svg, /<svg[\s>]/, 'the export is a standalone SVG document');
  const parsedSvg = await page.evaluate(text => {
    const document = new DOMParser().parseFromString(text, 'image/svg+xml');
    const root = document.documentElement;
    return {
      rootName: root.localName,
      namespace: root.namespaceURI,
      parserErrors: document.querySelectorAll('parsererror').length,
      directMetadata: root.querySelector(':scope > metadata')?.textContent ?? null,
    };
  }, svg);
  assert.equal(parsedSvg.rootName, 'svg', 'the downloaded document parses with an SVG root');
  assert.equal(parsedSvg.namespace, 'http://www.w3.org/2000/svg', 'the standalone root carries the SVG namespace');
  assert.equal(parsedSvg.parserErrors, 0, 'the downloaded artifact is well-formed XML');
  assert.ok(parsedSvg.directMetadata, 'the provenance metadata is a direct child of the SVG root');
  assert.doesNotThrow(() => JSON.parse(parsedSvg.directMetadata), 'the XML metadata text remains valid JSON');
  assert.match(svg, /<metadata>\s*\{/);
  assert.match(svg, new RegExp(`"worldDigest":\\s*"${expected.digest}"`));
  assert.match(svg, new RegExp(`"appliedDateMyr":\\s*${expected.date}`));
  assert.match(svg, new RegExp(`"scope":\\s*"${expected.scope}"`));
  const metadata = JSON.parse(svg.match(/<metadata>([\s\S]*?)<\/metadata>/)?.[1] ?? 'null');
  assert.equal(metadata.selectedSpecies?.id ?? '', expected.selectedSpeciesId,
    'the export metadata records the selected lineage at click time');
  assert.match(await page.locator('#lineage-svg-status').textContent(), /Download requested/);

  const pending = await page.evaluate(() => ({
    created: [...window.__biosphereLineageSvgTest.created],
    revoked: [...window.__biosphereLineageSvgTest.revoked],
    heldTimers: [...window.__biosphereLineageSvgTest.heldTimers],
  }));
  assert.equal(pending.created.length, 2, 'the failed attempt and successful retry each create one object URL');
  assert.deepEqual(pending.revoked, [pending.created[0]], 'the failed URL is revoked while the successful retry remains pending');
  assert.equal(pending.heldTimers.length, 1, 'the normal URL revocation timer is held for pagehide');

  const dateInputMax = Number(await dateInput.getAttribute('max'));
  const dateInputMin = Number(await dateInput.getAttribute('min'));
  const changedDate = expected.date < dateInputMax ? expected.date + 1 : expected.date - 1;
  assert.ok(changedDate >= dateInputMin && changedDate <= dateInputMax && changedDate !== expected.date);
  await dateInput.fill(String(changedDate));
  await dateInput.press('Enter');
  await page.waitForFunction(date => window.__biosphereLab?.ready
    && window.__biosphereLab.dated.dateMyr === date, changedDate);
  const alternateSpeciesRow = await page.locator('#lineage-scroll [data-species-id]').evaluateAll((rows, currentId) =>
    rows.findIndex(row => row.dataset.speciesId !== currentId), expected.selectedSpeciesId);
  assert.notEqual(alternateSpeciesRow, -1, 'a different lineage is available for selection');
  await page.locator('#lineage-scroll [data-species-id]').nth(alternateSpeciesRow).click();
  await page.waitForFunction(id => window.__biosphereLab?.selectedSpeciesId
    && window.__biosphereLab.selectedSpeciesId !== id, expected.selectedSpeciesId);
  const changedAppliedState = await page.evaluate(() => ({
    date: window.__biosphereLab.dated.dateMyr,
    selectedSpeciesId: window.__biosphereLab.selectedSpeciesId,
    scope: document.querySelector('#lineage-scroll > svg').dataset.lineageScope,
    revoked: [...window.__biosphereLineageSvgTest.revoked],
  }));
  await page.locator('#lineage-scope').selectOption('selected-descendants');
  await page.waitForFunction(() => document.querySelector('#lineage-scroll > svg')?.dataset.lineageScope === 'selected-descendants');
  changedAppliedState.scope = await page.locator('#lineage-scroll > svg').getAttribute('data-lineage-scope');
  assert.equal(changedAppliedState.date, changedDate, 'the live chart now shows the changed applied date');
  assert.notEqual(changedAppliedState.selectedSpeciesId, expected.selectedSpeciesId,
    'the live chart now has a different selected lineage');
  assert.equal(expected.scope, 'selected-ancestry', 'the click-time SVG is captured from the selected ancestry view');
  assert.equal(changedAppliedState.scope, 'selected-descendants', 'the live chart can switch to the other lineage scope while a download is pending');
  assert.deepEqual(changedAppliedState.revoked, [pending.created[0]],
    'the original successful export URL remains alive while its timer is pending');
  assert.equal(await readFile(path, 'utf8'), svg,
    'changing the applied date and selected lineage cannot alter the pending export snapshot');

  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const afterPagehide = await page.evaluate(() => ({
    created: [...window.__biosphereLineageSvgTest.created],
    revoked: [...window.__biosphereLineageSvgTest.revoked],
    heldTimers: [...window.__biosphereLineageSvgTest.heldTimers],
    clearedTimers: [...window.__biosphereLineageSvgTest.clearedTimers],
  }));
  assert.deepEqual(afterPagehide.revoked, afterPagehide.created, 'pagehide revokes the outstanding lineage SVG URL');
  assert.ok(afterPagehide.clearedTimers.includes(afterPagehide.heldTimers[0]), 'pagehide clears the deferred revocation timer');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, exportIdentity: expected, pendingDateDraftBlocksStaleExport: true, failedTriggerRevoked: true, retryDownloadValid: true,
    pendingExportPreservesAppliedDateSelectionAndLineageScope: true, pagehideRevokesUrl: true, pagehideClearsTimer: true }));
  await context.close();
} finally {
  try { if (browser) await browser.close(); }
  finally { if (gpuLock) await gpuLock.release(); }
}
