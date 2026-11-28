import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const digest = '0'.repeat(64);
const annualOutcome = { status: 'not-modelled', reason: 'This UI fixture supplies no annual outcome model.' };
const domainEvent = {
  id: 'arc:stub:s01:b0|CULTURE|1|fixture-event-10', dateYear: 10, phase: 0,
  ownerId: 'arc:stub:s01:b0', kind: 'CULTURE', kindRank: 0, intentKey: 'fixture-event-10',
  tick: '1', modelVersion: 'fixture-model-1', precision: 'year', resolution: 'accepted',
  reason: null, data: { stage: null, outcome: null }, causes: [],
};
const sampledEvent = { ...domainEvent, id: 'arc:stub:s01:b0|CULTURE|2|fixture-event-20', dateYear: 20, intentKey: 'fixture-event-20', tick: '2' };
const laterPageEvents = Array.from({ length: 50 }, (_, index) => {
  const ownerId = `arc:stub:s01:b0:extra-${String(index).padStart(2, '0')}`;
  const intentKey = 'fixture-event-20';
  return { ...sampledEvent, ownerId, intentKey, id: `${ownerId}|CULTURE|2|${intentKey}` };
});
const events = [domainEvent, sampledEvent, ...laterPageEvents];
const observation = (year, sourceTick, eventIds = []) => ({
  year, sourceTick, annualOutcome, eventIds, status: 'not-inspected',
  population: null, era: null, arcs: [],
});
const artifact = {
  schemaVersion: 'civ-lab-annual-body-observations-1',
  scope: 'authored-scenario',
  body: 'stub:s01:b0',
  provenance: {
    domainId: 'observation-year-ui-test', seed: 'observation-year-ui-seed', modelVersion: 'fixture-model-1',
    inputBundleDigest: digest, manifestDigest: digest, recipeDigest: digest, resultDigest: digest,
    validation: 'source-consistency-and-result-roots; inspection-payloads-not-replayed',
  },
  interval: { fromYear: 0, compiledUntilYear: 40, configuredUntilYear: 50 },
  observationScope: 'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope: 'domain-wide-compiled-events-through-last-requested-year',
  events,
  observations: [observation(0, '0'), observation(20, '2', events.map(event => event.id)), observation(40, '3', events.map(event => event.id))],
};

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}civilization-observation-lab.html`, { waitUntil: 'networkidle' });
  await page.locator('#observation-file').setInputFiles({
    name: 'supplied-years.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(artifact)),
  });
  await page.waitForFunction(() => !document.querySelector('#review').hidden
    && document.querySelector('#import-status').textContent.includes('Loaded supplied-years.json'));

  assert.equal(await page.locator('#compiled-interval').textContent(), '[0, 40) scenario years');
  assert.equal(await page.locator('#sample-year').textContent(), '0');
  await page.locator('#sample-year-input').fill('10');
  await page.locator('#sample-year-input').press('Enter');
  assert.equal(await page.locator('#sample-year').textContent(), '0', 'a missing year must not select or interpolate a row');
  assert.match(await page.locator('#sample-year-status').textContent(), /No observation was supplied for year 10.*missing years are not interpolated/);

  await page.locator('#sample-year-input').fill('20');
  await page.locator('#sample-year-input').press('Enter');
  assert.equal(await page.locator('#sample-year').textContent(), '20', 'Enter selects the exact supplied sparse sample');
  assert.match(await page.locator('#sample-year-status').textContent(), /Selected the supplied observation for year 20/);
  const missingEventSample = page.locator('.event-record').filter({ hasText: 'Year 10' });
  const missingEventButton = missingEventSample.locator('button');
  assert.equal(await missingEventButton.textContent(), 'No supplied observation for year 10');
  assert.equal(await missingEventButton.isDisabled(), true);
  assert.match(await missingEventSample.locator('.hint').textContent(), /No observation was supplied for recorded year 10.*Missing samples are not interpolated/);
  assert.equal(await page.locator('#sample-year').textContent(), '20', 'a domain event without a body observation must not move the selected year');

  await page.locator('#sample-year-input').fill('40');
  await page.locator('#go-to-sample-year').click();
  assert.equal(await page.locator('#sample-year').textContent(), '40', 'the explicitly supplied compiled-end boundary row remains selectable');
  assert.match(await page.locator('#sample-time-context').textContent(), /Compiled-end boundary sample.*does not establish a following year's development level/);
  assert.match(await page.locator('#sample-year-status').textContent(), /Selected the supplied observation for year 40/);

  await page.locator('#sample-year-input').fill('41');
  await page.locator('#go-to-sample-year').click();
  assert.equal(await page.locator('#sample-year').textContent(), '40', 'a year beyond the last supplied row must leave selection unchanged');
  assert.match(await page.locator('#sample-year-status').textContent(), /No observation was supplied for year 41/);

  await page.locator('#observation-file').setInputFiles({
    name: 'invalid-replacement.json', mimeType: 'application/json', buffer: Buffer.from('{ invalid json'),
  });
  await page.waitForFunction(() => document.querySelector('#import-status').textContent.includes('Could not import invalid-replacement.json'));
  assert.match(await page.locator('#import-status').textContent(), /Still displaying supplied-years\.json/);
  assert.equal(await page.locator('#loaded-file').textContent(), 'Displaying: supplied-years.json');
  assert.equal(await page.locator('#sample-year').textContent(), '40', 'a failed replacement must preserve the applied supplied year');
  await page.locator('#previous-sample').click();
  assert.equal(await page.locator('#sample-year').textContent(), '20', 'the retained observation artifact remains navigable after a failed replacement');
  await page.locator('#observation-file').setInputFiles({
    name: 'invalid-utf8-replacement.json', mimeType: 'application/json', buffer: Buffer.from([0xc3, 0x28]),
  });
  await page.waitForFunction(() => document.querySelector('#import-status').textContent.includes('Could not import invalid-utf8-replacement.json'));
  assert.match(await page.locator('#import-status').textContent(), /Still displaying supplied-years\.json/);
  assert.equal(await page.locator('#loaded-file').textContent(), 'Displaying: supplied-years.json');
  assert.equal(await page.locator('#sample-year').textContent(), '20', 'invalid UTF-8 must retain the current artifact and selected sample');

  await page.locator('#sample-year-input').fill('40');
  await page.locator('#go-to-sample-year').click();
  await page.locator('#next-events').click();
  assert.match(await page.locator('#event-position').textContent(), /Showing 51–52 of 52 matching supplied events/);
  const sampledEventRecord = page.locator('.event-record').filter({ hasText: laterPageEvents.at(-1).ownerId });
  await sampledEventRecord.locator('summary').click();
  const sampledEventButton = sampledEventRecord.locator('button');
  assert.equal(await sampledEventButton.textContent(), 'Open listed not-inspected year 20');
  await sampledEventButton.click();
  assert.equal(await page.locator('#sample-year').textContent(), '20', 'a domain event with an exact body sample returns the timeline to that supplied year');
  assert.match(await page.locator('#event-position').textContent(), /Showing 51–52 of 52 matching supplied events/,
    'event navigation keeps the clicked later-page event visible after changing the selected sample');
  const revealedEvent = page.locator('.event-record').filter({ hasText: laterPageEvents.at(-1).ownerId });
  assert.equal(await revealedEvent.count(), 1, 'the event that drove year navigation remains on the active page');
  assert.equal(await revealedEvent.evaluate(element => element.open), true, 'the navigated-to event is reopened in context');
  assert.equal(await page.locator('#sample-status').textContent(), 'not-inspected', 'event navigation must not turn a listed year into an inspection');
  assert.match(await page.locator('#sample-year-status').textContent(), /Opened listed year 20, which was not inspected.*Event precision remains year; this domain-wide event may concern other bodies/);

  const freshArtifact={...artifact,body:'stub:s02:b0',
    provenance:{...artifact.provenance,domainId:'fresh-observation-import',seed:'fresh-observation-import-seed'},
    interval:{fromYear:100,compiledUntilYear:120,configuredUntilYear:130},events:[],
    observations:[observation(100,'10'),observation(120,'11')],
  };
  await page.evaluate(()=>{
    const original=Blob.prototype.arrayBuffer;
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    window.__releaseStaleObservationRead=()=>{Blob.prototype.arrayBuffer=original;release();};
    window.__staleObservationReadFinished=false;
    Blob.prototype.arrayBuffer=async function(){
      if(this instanceof File&&this.name==='slow-stale.json'){
        await gate;
        const bytes=await original.call(this);
        window.__staleObservationReadFinished=true;
        return bytes;
      }
      return original.call(this);
    };
  });
  await page.locator('#observation-file').setInputFiles({
    name:'slow-stale.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact)),
  });
  await page.waitForFunction(()=>document.querySelector('#import-status').textContent.includes('Reading slow-stale.json'));
  await page.locator('#observation-file').setInputFiles({
    name:'fresh-years.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(freshArtifact)),
  });
  await page.waitForFunction(()=>/Loaded fresh-years\.json|Could not import fresh-years\.json/.test(document.querySelector('#import-status').textContent));
  assert.match(await page.locator('#import-status').textContent(),/Loaded fresh-years\.json/,'the latest valid request should commit');
  assert.equal(await page.locator('#sample-year').textContent(),'100','the latest valid request replaces the earlier applied artifact');
  await page.evaluate(()=>window.__releaseStaleObservationRead());
  await page.waitForFunction(()=>window.__staleObservationReadFinished===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#loaded-file').textContent(),'Displaying: fresh-years.json','a slower superseded file cannot replace the newer artifact');
  assert.equal(await page.locator('#sample-year').textContent(),'100','the latest sample remains selected after the stale file read finishes');
  assert.match(await page.locator('#import-status').textContent(),/Loaded fresh-years\.json/,'a stale completion cannot overwrite current import feedback');
  assert.deepEqual(pageErrors, []);
  console.log('Civilization Observation supplied-year UI PASS: gaps and post-end years are rejected; event navigation selects only an exact supplied row and keeps not-inspected/body-scope uncertainty; the compiled-endpoint row is selectable.');
} finally {
  await browser.close();
}
