import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const filename = 'event-kind-export-scope.json';
const body = 'stub:s01:b0';
const digest = '0'.repeat(64);
const annualOutcome = { status: 'not-modelled', reason: 'This fixture supplies no annual outcome model.' };
const event = (dateYear, kind, kindRank, intentKey, resolution) => {
  const ownerId = body;
  const tick = String(BigInt(dateYear) / 10n);
  return {
    id: `${ownerId}|${kind}|${tick}|${intentKey}`, dateYear, phase: 0, ownerId,
    kind, kindRank, intentKey, tick, modelVersion: 'fixture-model-1', precision: 'year',
    resolution, reason: null, data: { stage: null, outcome: null }, causes: [],
  };
};
const events = [
  event(0, 'CULTURE', 0, 'event-0', 'accepted'),
  event(10, 'CULTURE', 0, 'event-10-accepted', 'accepted'),
  event(10, 'CULTURE', 1, 'event-10-preempted', 'pre-empted'),
  event(10, 'culture', 2, 'event-10-lowercase', 'accepted'),
  event(20, 'CULTURE ', 0, 'event-20-trailing-space', 'pre-empted'),
];
const externalCauseId = 'earlier-request|CULTURE|0|origin-event';
const causedEventId = events[1].id;
events[1].causes = [{ eventId: externalCauseId, edge: 'TRIGGERED', weightPermille: 750 }];
const observation = (year, sourceTick, population, era) => ({
  year, sourceTick, annualOutcome, eventIds: events.filter(item => item.dateYear <= year).map(item => item.id),
  status: population === null ? 'not-inspected' : 'observed', population, era,
  arcs: population === null ? [] : [{ id: `arc:${body}:lin:${body}:0`, lineageId: `lin:${body}`, population, era }],
});
const artifact = {
  schemaVersion: 'civ-lab-annual-body-observations-1', scope: 'authored-scenario', body,
  provenance: {
    domainId: 'event-kind-export-browser-test', seed: 'event-kind-export-seed', modelVersion: 'fixture-model-1',
    inputBundleDigest: digest, manifestDigest: digest, recipeDigest: digest, resultDigest: digest,
    validation: 'source-consistency-and-result-roots; inspection-payloads-not-replayed',
  },
  interval: { fromYear: 0, compiledUntilYear: 30, configuredUntilYear: 30 },
  observationScope: 'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope: 'domain-wide-compiled-events-through-last-requested-year', events,
  observations: [
    observation(0, '0', '100', 2),
    observation(10, '1', '120', 3),
    observation(20, '2', null, null),
  ],
};

async function downloadJson(page, buttonId, filenameSuffix) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator(`#${buttonId}`).click(),
  ]);
  try {
    assert.equal(download.suggestedFilename(), filenameSuffix);
    const path = await download.path();
    assert.ok(path, 'the JSON export must produce a readable temporary download');
    return JSON.parse(await readFile(path, 'utf8'));
  } finally {
    await download.delete();
  }
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ acceptDownloads: true });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(new URL('civilization-observation-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.locator('#observation-file').setInputFiles({
    name: filename, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(artifact)),
  });
  await page.waitForFunction(name => document.querySelector('#import-status').textContent.includes(`Loaded ${name}`), filename);
  await page.locator('#sample-year-input').fill('10');
  await page.locator('#go-to-sample-year').click();
  assert.equal(await page.locator('#sample-year').textContent(), '10');

  await page.locator('#event-kind-filter').fill('culture');
  await page.locator('#event-resolution-filter').selectOption('accepted');
  await page.locator('#event-kind-order').selectOption('total');
  const causedRecord = await page.evaluate(id => {
    const row = [...document.querySelectorAll('#event-list details')].find(detail => detail.dataset.eventId === id);
    const raw = row?.querySelector('pre')?.textContent;
    return raw ? JSON.parse(raw) : null;
  }, causedEventId);
  assert.ok(causedRecord, 'the filtered timeline retains the event that owns the out-of-window cause');
  assert.deepEqual(causedRecord.causes, [{ eventId: externalCauseId, edge: 'TRIGGERED', weightPermille: 750 }],
    'the event detail preserves its declared causal relation exactly');
  const renderedEventIds = await page.locator('#event-list details').evaluateAll(rows => rows.map(row => row.dataset.eventId));
  assert.equal(renderedEventIds.includes(externalCauseId), false,
    'an external cause reference is not synthesized as a timeline event in this export window');
  const counts = await downloadJson(page, 'download-event-kind-counts', 'civilization-event-kind-counts-through-year-10.json');
  assert.equal(counts.format, 'civ-observation-event-kind-counts-review');
  assert.equal(counts.status, 'derived-local-review-unverified');
  assert.equal(counts.providerReady, false);
  assert.equal(counts.coverageVerified, false);
  assert.equal(counts.provenanceVerified, false);
  assert.equal(counts.labValidation, 'not-performed');
  assert.equal(counts.selectedYear, 10);
  assert.equal(counts.yearScope, 'through-year');
  assert.equal(counts.totalScopedEvents, 4, 'through-year includes domain events at years 0 and 10');
  assert.equal(counts.distinctKinds, 2);
  assert.deepEqual(counts.kinds, [{ kind: 'CULTURE', count: 3 }, { kind: 'culture', count: 1 }],
    'export uses the complete exact-label aggregate in lexical order, unaffected by event filters or table order');
  assert.equal(counts.declaredSource.filename, filename);
  assert.equal(counts.declaredSource.body, body);
  assert.match(counts.interpretation, /no inferred body relevance or outcome/);

  const resolutions = await downloadJson(page, 'download-event-kind-resolutions', 'civilization-event-kind-resolutions-through-year-10.json');
  assert.equal(resolutions.format, 'civ-observation-event-kind-resolutions-review');
  assert.equal(resolutions.selectedYear, 10);
  assert.equal(resolutions.yearScope, 'through-year');
  assert.equal(resolutions.totalScopedEvents, 4);
  assert.deepEqual(resolutions.kinds, [
    { kind: 'CULTURE', total: 3, accepted: 2, preEmpted: 1 },
    { kind: 'culture', total: 1, accepted: 1, preEmpted: 0 },
  ], 'resolution export matches the same full aggregate and preserves supplied outcomes as resolutions only');
  assert.equal(resolutions.interpretation.includes('Accepted is a supplied resolution, not a success'), true);

  await page.locator('#event-year-scope').selectOption('recorded-year');
  const recorded = await downloadJson(page, 'download-event-kind-counts', 'civilization-event-kind-counts-recorded-year-10.json');
  assert.equal(recorded.yearScope, 'recorded-year');
  assert.equal(recorded.totalScopedEvents, 3);
  assert.deepEqual(recorded.kinds, [{ kind: 'CULTURE', count: 2 }, { kind: 'culture', count: 1 }],
    'recorded-year includes only events stored at the selected year');

  await page.locator('#sample-year-input').fill('20');
  await page.locator('#go-to-sample-year').click();
  assert.equal(await page.locator('#sample-status').textContent(), 'not-inspected');
  const unknownBody = await downloadJson(page, 'download-event-kind-counts', 'civilization-event-kind-counts-recorded-year-20.json');
  assert.equal(unknownBody.totalScopedEvents, 1);
  assert.deepEqual(unknownBody.kinds, [{ kind: 'CULTURE ', count: 1 }],
    'domain-wide events remain exportable for an uninspected body and exact trailing whitespace is preserved');
  await page.locator('#event-kind-filter').fill('culture');
  await page.locator('#event-resolution-filter').selectOption('pre-empted');
  await page.locator('#clear-event-filters').click();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'event-position',
    'clearing filters moves keyboard focus to the updated event-result status after its button disables');
  assert.equal(await page.locator('#clear-event-filters').isDisabled(), true);
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ ok: true, filteredScopeIgnored: true, exactLabelsRetained: true,
    throughYearAndRecordedYear: true, unknownBodyStillDomainWide: true, countsAndResolutionsMatch: true,
    causeEdgesPreservedInEventDetails: true, clearFiltersFocusRestored: true }));
} finally {
  await browser.close();
}
