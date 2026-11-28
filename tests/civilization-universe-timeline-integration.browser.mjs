import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {formatAddress,parseAddress} from '../src/address.ts';
import {galaxies,refByAddress,system} from '../src/catalog.ts';
import {CURRENT_VERSIONS,encodeVersions} from '../src/time-nav.ts';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const seed='civ-atlas-timeline-integration';
const yearNs=31557600000000000n;
const originNs=13_700_000_000n*yearNs+123456789n;
const expectedSampleDate=originNs+20n*yearNs;
const expectedEarlyTerminalDate=originNs+10n*yearNs;
const expectedRegressionBeforeDate=originNs+9n*yearNs;
const expectedRegressionAfterDate=originNs+10n*yearNs;
const expectedEarlyArcDate=originNs+11n*yearNs;
const expectedLateArcDate=originNs+19n*yearNs;
const expectedEventDate=originNs+19n*yearNs;
const expectedMissingEventDate=originNs+10n*yearNs;
const digest='0'.repeat(64);
const annualOutcome={status:'not-modelled',reason:'This integration fixture supplies no annual outcome model.'};

let planet;
for(const galaxy of galaxies(seed)){
  for(let x=-4;x<=4&&!planet;x++)for(let y=-4;y<=4&&!planet;y++)for(let z=-4;z<=4&&!planet;z++)for(let ordinal=0;ordinal<3&&!planet;ordinal++){
    const ref=refByAddress(galaxy,`${galaxy.id}/C${x},${y},${z}/${ordinal}`);
    if(!ref)continue;
    const generated=system(ref);
    if(!generated.planets.length)continue;
    const body=generated.planets[0];
    const parsed=parseAddress(ref.id);
    assert.ok(parsed&&!('slot'in parsed),'generated system ref resolves to a system address');
    planet={galaxy,ref,body,planets:generated.planets,bodyAddress:formatAddress({...parsed,slot:`planet/${generated.planets.indexOf(body)}`})};
  }
}
assert.ok(planet,'fixture seed provides a generated planet');
const secondBody=planet.planets[1];
assert.ok(secondBody,'fixture system provides a second generated planet');
const parsedSystemAddress=parseAddress(planet.ref.id);
const secondBodyAddress=formatAddress({...parsedSystemAddress,slot:`planet/${planet.planets.indexOf(secondBody)}`});

const evidenceId='atlas-point-sample';
const field=(pointer)=>({pointer,source:'authored-policy',rationale:'Controlled browser fixture; this declaration does not assert verified provenance.',evidenceIds:[]});
const envelope={
  version:'atlas-civilization-authoring-envelope-1',fidelity:'authored-scenario',
  policy:{id:'browser-fixture',version:'1',rationale:'Exercise the Atlas timeline binding with a synthetic local sample.'},
  binding:{universeSeed:seed,bodyAddress:planet.bodyAddress,domainId:'atlas-timeline-domain',labBody:'lab:planet',originNs:String(originNs),fromYear:0,untilYear:20,
    labSystem:'lab-system',sourceFixture:'system.json',sourceBody:'source:planet'},
  evidence:[{id:evidenceId,exporterVersion:'atlas-civilization-environment-evidence-1',bodyAddress:planet.bodyAddress,universeSeed:seed,
    artifactPath:'evidence.json',sha256:digest,coverage:'sampled-points-and-instants'}],
  labInputs:{contract:'civ-transition-table-1',domain:{fixture:'domain.json',sha256:digest,allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,fields:[field('/id')]},
    systems:[{fixture:'system.json',sha256:digest,allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,fields:[field('/id')],id:'lab-system',bodyPrefix:'lab'}]},
};
const events=Array.from({length:30},(_,index)=>{
  const intentKey=`timeline-event-${String(index).padStart(2,'0')}`;
  return {id:`lab:planet|CULTURE|1|${intentKey}`,dateYear:index===29?19:10,phase:0,ownerId:'lab:planet',kind:'CULTURE',kindRank:0,intentKey,tick:'1',
    modelVersion:'fixture-model-1',precision:'year',resolution:'accepted',reason:null,data:{stage:null,outcome:null},causes:[],params:null,refs:[]};
});
const event=events.at(-1);
const arc={id:'arc:lab:planet:lin:source:planet:0',lineageId:'lin:source:planet',population:'42',era:5};
const concurrentArc={id:'arc:lab:planet:lin:source:planet:1',lineageId:'lin:source:planet',population:'17',era:2};
const eventsThrough=year=>events.filter(item=>item.dateYear<=year).map(item=>item.id);
const observation=(year,sourceTick,eventIds,arcs=[],civilisationEventIds=null)=>({year,sourceTick,annualOutcome,eventIds,
  status:arcs.length?'observed':'not-inspected',population:arcs.length?arcs.reduce((sum,item)=>sum+BigInt(item.population),0n).toString():null,
  era:arcs.length?Math.max(...arcs.map(item=>item.era??-1)):null,
  arcs:arcs.map(item=>({...item,eventIds:civilisationEventIds??eventsThrough(year)})),civilisationEventIds});
const artifact={schemaVersion:'civ-lab-annual-body-observations-2',scope:'authored-scenario',body:'lab:planet',
  provenance:{domainId:'atlas-timeline-domain',seed:'independent-lab-scenario-seed',modelVersion:'fixture-model-1',inputBundleDigest:digest,manifestDigest:digest,recipeDigest:digest,resultDigest:digest,
    validation:'source-consistency-and-result-roots; inspection-payloads-not-replayed'},
  interval:{fromYear:0,compiledUntilYear:20,configuredUntilYear:20},observationScope:'stepped-civilisation-arcs-in-supplied-inspections',
  arcEventScope:'compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year',
  civilisationEventScope:'compiled event IDs associated with observed civilisation arcs for this body in supplied inspections, filtered through the observation year; null when the source decade is not inspected',
  eventScope:'domain-wide-compiled-events-through-last-requested-year',events,observations:[
    observation(0,'0',[],[],null),
    observation(11,'1',eventsThrough(11),[{...arc,population:'40',era:2},{...concurrentArc,population:'15',era:1}],eventsThrough(11)),
    observation(19,'1',eventsThrough(19),[{...arc,population:'35',era:5},{...concurrentArc,population:'12',era:2}],[event.id]),
    observation(20,'1',eventsThrough(20),[arc,concurrentArc],eventsThrough(20)),
  ]};

const lock=await acquireGpuLock({owner:'Civilization Observation Atlas timeline integration browser',capture:true,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const url=new URL('index.html',base);
  for(const [key,value] of Object.entries({seed,g:planet.galaxy.id,system:planet.ref.id,body:planet.body.id,date:String(originNs),wv:encodeVersions(CURRENT_VERSIONS)}))url.searchParams.set(key,value);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='body',undefined,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__atlas.seed),seed);
  assert.equal(await page.evaluate(()=>window.__atlas.state.body.id),planet.body.id);
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(originNs));

  const envelopeJson=JSON.stringify(envelope);
  await page.locator('#civ-envelope-file').setInputFiles({name:'atlas-timeline-envelope.json',mimeType:'application/json',buffer:Buffer.from(envelopeJson)});
  await page.locator('#civ-observations-file').setInputFiles({name:'atlas-timeline-observations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact))});
  await page.waitForFunction(()=>document.querySelector('#civilization-observations [role="status"]')?.textContent.includes('Deklarationer matcher denne planets seed/adresse'),undefined,{timeout:15000});

  const observationPanel=page.locator('#civilization-observations');
  if(!await observationPanel.evaluate(element=>element.open))await observationPanel.locator('summary').click();
  await page.locator('#civilization-observations #civ-sample-index').evaluate(input=>{
    input.value='3';input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>document.querySelector('#civilization-observations')?.textContent.includes('Observeret arc-æra: E5'),undefined,{timeout:15000});

  const ambiguousEnvelope=envelopeJson.replace('"domainId":"atlas-timeline-domain"','"domainId":"other-domain","dom\\u0061inId":"atlas-timeline-domain"');
  await page.locator('#civ-envelope-file').setInputFiles({name:'duplicate-binding-envelope.json',mimeType:'application/json',buffer:Buffer.from(ambiguousEnvelope)});
  await page.waitForFunction(()=>{
    const status=document.querySelector('#civilization-observations [role="status"]')?.textContent??'';
    return status.includes('Import afvist; tidligere observationer vises stadig.')&&status.includes('duplicate JSON object key');
  },undefined,{timeout:15000});
  assert.equal(await page.locator('#civilization-observations #civ-sample-index').count(),1,
    'an ambiguous replacement leaves the last successful observation timeline available');
  assert.match(await page.locator('#civilization-observations').innerText(),/Observeret arc-æra: E5/,
    'the retained timeline still shows its prior exact planet development-level sample');

  const malformedUtf8Envelope=Buffer.from(envelopeJson),rationaleOffset=malformedUtf8Envelope.indexOf(Buffer.from('Exercise'));
  assert.notEqual(rationaleOffset,-1,'the fixture has a deterministic authored-text byte to corrupt');
  malformedUtf8Envelope[rationaleOffset]=0xc3;
  await page.locator('#civ-envelope-file').setInputFiles({name:'malformed-utf8-envelope.json',mimeType:'application/json',buffer:malformedUtf8Envelope});
  await page.waitForFunction(()=>document.querySelector('#civilization-observations [role="status"]')?.textContent.includes('Import afvist; tidligere observationer vises stadig.'),undefined,{timeout:15000});
  assert.equal(await page.locator('#civilization-observations #civ-sample-index').count(),1,
    'fatal UTF-8 decoding rejects the malformed replacement while retaining the last successful import');
  assert.match(await page.locator('#civilization-observations').innerText(),/Observeret arc-æra: E5/,
    'malformed UTF-8 cannot replace the previously accepted development-level timeline');

  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe'&&document.querySelector('#civilization-universe-events'),undefined,{timeout:15000});
  await page.locator('#civilization-universe-events summary').click();
  const earlyArcSample=page.locator('#civilization-universe-events [data-civ-universe-sample-seek="1"]');
  const lateArcSample=page.locator('#civilization-universe-events [data-civ-universe-sample-seek="2"]');
  const selectedSample=page.locator('#civilization-universe-events [data-civ-universe-sample-seek="3"]');
  assert.match(await earlyArcSample.innerText(),new RegExp(String(expectedEarlyArcDate)),'the earlier shared-tick sample keeps its exact annual date');
  assert.match(await earlyArcSample.innerText(),/Højeste samtidigt observerede arc-æra: E2/,
    'the earlier year reports its own lower civilization development level');
  assert.match(await lateArcSample.innerText(),new RegExp(String(expectedLateArcDate)),'the later shared-tick sample keeps its exact annual date');
  assert.match(await lateArcSample.innerText(),/Højeste samtidigt observerede arc-æra: E5/,
    'the later year reports the same arc at its higher civilization development level');
  await earlyArcSample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',String(expectedEarlyArcDate),{timeout:15000});
  const earlyLevelText=await page.locator('#civilization-universe-events').innerText();
  assert.match(earlyLevelText,/Observeret arc-æra: E2/,'the exact earlier timeline date shows the arc at E2');
  assert.match(earlyLevelText,/Observeret arc-æra: E1/,'the concurrent arc keeps its separate earlier level');
  await lateArcSample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',String(expectedLateArcDate),{timeout:15000});
  const lateLevelText=await page.locator('#civilization-universe-events').innerText();
  assert.match(lateLevelText,/Observeret arc-æra: E5/,'the exact later timeline date shows the same arc at E5');
  assert.match(lateLevelText,/Observeret arc-æra: E2/,'the concurrent arc retains its independent later level');
  await selectedSample.waitFor({state:'visible'});
  assert.match(await selectedSample.innerText(),new RegExp(String(expectedSampleDate)),'the imported sample exposes its exact origin-plus-year BigInt date');
  assert.match(await selectedSample.innerText(),/Leverede arc-niveauer i denne sample \(2 records\): E2(?: · [^:]+)?: 1 · E5(?: · [^:]+)?: 1/,
    'the dated Universe timeline sample exposes concurrent arcs at separate development levels before seeking it');
  await selectedSample.focus();
  await selectedSample.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',String(expectedSampleDate),{timeout:15000});
  assert.equal(await selectedSample.evaluate(element=>document.activeElement===element),true,
    'keyboard sample-date seek restores focus to the same imported sample after the Universe panel rebuilds');

  const dayNs=86_400_000_000_000n,afterBoundaryDate=expectedSampleDate+dayNs;
  if(!await page.locator('#timeline').evaluate(element=>element.open))await page.locator('#timeline > summary').click();
  await page.locator('#time-day-forward').click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(afterBoundaryDate),{timeout:15000});
  const afterBoundaryUnknown=page.locator('#civilization-universe-events p')
    .filter({hasText:'Ukendt · ingen leveret observation for denne planets lokale år/dato.'});
  assert.equal(await afterBoundaryUnknown.count(),1,
    'one day after the compiled-until boundary does not continue the boundary sample');
  assert.equal(await page.locator('#civ-universe-level-filter').isDisabled(),true,
    'the timeline offers no level filter outside its compiled interval');
  assert.doesNotMatch(await afterBoundaryUnknown.innerText(),/arc|population|udvikling|E[0-7]/i,
    'the boundary sample levels are not carried beyond their exact compiled date');
  if(await page.locator('#timeline').evaluate(element=>element.open))await page.locator('#timeline > summary').click();
  await selectedSample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedSampleDate),{timeout:15000});
  assert.equal(await page.locator('#civ-universe-level-filter').isEnabled(),true,
    'returning to the exact boundary sample restores its level filter');
  if(await page.locator('#timeline').evaluate(element=>element.open))await page.locator('#timeline > summary').click();

  const bindingText=await page.locator('#civilization-universe-events').innerText();
  assert.match(bindingText,new RegExp(planet.bodyAddress.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')),'the Atlas Universe view retains the declared planet address');
  assert.ok(bindingText.includes(seed),'the Atlas Universe view retains the bound Universe seed');
  assert.ok(bindingText.includes(String(expectedSampleDate)),'the active imported timeline reports the exact sought sample date');
  assert.match(bindingText,/Højeste samtidigt observerede arc-æra: E5/,'the imported Universe sample reports the supplied development level');
  assert.match(bindingText,/Observeret arc-æra: E5/,'the corresponding arc retains its exact observed level');
  assert.match(bindingText,/Observeret arc-æra: E2/,'a concurrent arc retains its distinct lower observed level');
  assert.ok(bindingText.includes(arc.id),'the Universe panel keeps the supplied arc identity');
  assert.ok(bindingText.includes(concurrentArc.id),'the Universe panel keeps the concurrent arc identity');
  assert.match(bindingText,/Leverede arc-records fordelt på niveau i denne sample \(2 i alt\):.*E2.*E5/s,
    'the same-date level distribution includes both concurrent arcs');
  const levelFilter=page.locator('#civ-universe-level-filter');
  const domainRecord=page.locator('#civ-universe-event-record-0');
  const bodyRecord=page.locator('#civ-universe-body-event-record-0');
  await bodyRecord.locator('summary').click();
  assert.equal(await bodyRecord.evaluate(element=>element.open),true,'the selected body-associated event record opens independently');
  assert.equal(await domainRecord.evaluate(element=>element.open),false,'the matching domain event record remains closed');
  await levelFilter.selectOption('2');
  const filteredText=await page.locator('#civilization-universe-events').innerText();
  assert.match(filteredText,/Højeste samtidigt observerede arc-æra: E5/,'per-level filtering does not lower the all-arc aggregate');
  assert.match(filteredText,/1 matchende arc-records af 2 leverede arc-records/);
  assert.ok(filteredText.includes(concurrentArc.id));
  assert.ok(!filteredText.includes(arc.id),'the E2 filter hides the separate E5 arc record');
  assert.equal(await page.locator('#civ-universe-body-event-record-0').evaluate(element=>element.open),true,
    'filter refresh preserves the open body-associated record by its own track identity');
  assert.equal(await page.locator('#civ-universe-event-record-0').evaluate(element=>element.open),false,
    'filter refresh does not copy disclosure state onto its matching domain event');
  assert.match(bindingText,/Arc-niveauer E0–E7 er separate observationer, ikke planetens eller universets samlede udviklingsniveau/,
    'the interface states that an observed arc level is not a planet-wide or universe-wide civilization stage');

  const eventTimeline=page.locator('#civilization-universe-events');
  assert.match(await eventTimeline.innerText(),/1–25 af 30 importerede domæne-events gennem denne dato · side 1 af 2/,
    'the timeline reports the first bounded page of the supplied event set');
  await page.locator('#civ-events-next').click();
  const secondPageEvent=page.locator('#civ-universe-domain-event-seek-29');
  await secondPageEvent.waitFor({state:'visible'});
  assert.match(await eventTimeline.innerText(),/26–30 af 30 importerede domæne-events gennem denne dato · side 2 af 2/,
    'event pagination exposes the final supplied records on the second page');
  const eventSeek=secondPageEvent;
  await eventSeek.waitFor({state:'visible'});
  await eventSeek.focus();
  await eventSeek.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',String(expectedEventDate),{timeout:15000});
  assert.equal(await eventSeek.evaluate(element=>document.activeElement===element),true,
    'keyboard event-date seek restores focus to the same imported event after the Universe panel rebuilds');
  const duplicateBodyEventSeek=page.locator('#civ-universe-body-event-seek-29');
  assert.equal(await duplicateBodyEventSeek.count(),1,'the exact-date sample keeps the same event in its body-associated track');
  assert.equal(await duplicateBodyEventSeek.evaluate(element=>document.activeElement===element),false,
    'keyboard seeking keeps focus on the domain-track control instead of its body-associated duplicate');
  const eventViewText=await page.locator('#civilization-universe-events').innerText();
  assert.ok(eventViewText.includes(event.id),'the event-date seek retains its imported domain event and active planet binding');
  assert.ok(eventViewText.includes(String(expectedEventDate)),'Atlas seeks to the declared event year using the exact nonzero origin');
  assert.match(eventViewText,/Højeste samtidigt observerede arc-æra: E5/,
    'the exact event-date sample retains its aggregate development level under the active E2 filter');
  const gapEventSeek=page.locator('#civ-universe-domain-event-seek-28');
  await gapEventSeek.focus();
  await gapEventSeek.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',String(expectedMissingEventDate),{timeout:15000});
  const missingEventDateSample=page.locator('#civilization-universe-events p')
    .filter({hasText:'Ukendt · ingen leveret observation for denne planets lokale år/dato.'});
  assert.equal(await missingEventDateSample.count(),1,
    'seeking a domain event between supplied planet samples leaves the active planet observation unknown');
  assert.doesNotMatch(await missingEventDateSample.innerText(),/arc|population|udvikling|E[0-7]/i,
    'the unsampled event date does not borrow arc levels or populations from the later sample');
  assert.equal(await page.locator('#civ-universe-level-filter').isDisabled(),true,
    'no development-level filter is offered without a sample at the exact event date');
  assert.equal(await page.locator('#civ-universe-level-filter').inputValue(),'2',
    'seeking a domain event preserves the selected development-level filter while its exact sample is unavailable');
  await selectedSample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedSampleDate),{timeout:15000});
  assert.equal(await page.locator('#civ-universe-level-filter').isEnabled(),true,
    'returning to the supplied sample re-enables its selected development-level filter');
  assert.equal(await page.locator('#civ-universe-level-filter').inputValue(),'2',
    'the event seek and return preserve the same development-level choice');
  const returnedFilteredSample=await page.locator('#civilization-universe-events').innerText();
  assert.match(returnedFilteredSample,/1 matchende arc-records af 2 leverede arc-records/);
  assert.ok(returnedFilteredSample.includes(concurrentArc.id),
    'returning to the sample shows the arc matching the retained E2 filter');
  assert.ok(!returnedFilteredSample.includes(arc.id),
    'returning to the sample keeps the different E5 arc filtered out');
  await page.locator('#civ-events-next').click();
  await page.locator('#civ-universe-domain-event-seek-29').waitFor({state:'visible'});
  await page.locator('#civ-universe-domain-event-seek-29').press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedEventDate),{timeout:15000});
  assert.equal(await page.locator('#civ-universe-level-filter').inputValue(),'2',
    'a second event seek still preserves the selected level filter before body round trip');

  await page.locator('#civilization-universe-events [data-civ-universe-sample-seek="0"]').click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(originNs),{timeout:15000});
  const beforeEventsText=await eventTimeline.innerText();
  assert.match(beforeEventsText,/Ingen importerede domæne-events gennem denne dato/,
    'rewinding before the imported events removes them from the currently dated timeline');
  assert.doesNotMatch(beforeEventsText,/side 2 af 2|26–30 af 30/,
    'a later event page cannot remain selected when the earlier date has no events');
  await selectedSample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedSampleDate),{timeout:15000});
  assert.match(await eventTimeline.innerText(),/1–25 af 30 importerede domæne-events gennem denne dato · side 1 af 2/,
    'advancing back into the event interval starts from the first page of the expanded event set');
  await page.locator('#civ-events-next').click();
  await page.locator('#civ-universe-domain-event-seek-29').waitFor({state:'visible'});
  await page.locator('#civ-universe-domain-event-seek-29').click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedEventDate),{timeout:15000});
  await page.locator('#civ-universe-domain-event-seek-28').press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedMissingEventDate),{timeout:15000});

  const catalogueTools=page.locator('#panel-content details').filter({has:page.locator('#address')});
  if(!await catalogueTools.evaluate(element=>element.open))await catalogueTools.locator('summary').click();
  await page.locator('#address').fill(planet.ref.id);
  await page.locator('#find-address').click();
  await page.waitForFunction(date=>window.__atlas.state.level==='system'&&window.__atlas.date.offsetNs===date,
    String(expectedMissingEventDate),{timeout:15000});
  await page.locator(`#panel-content [data-select="${planet.body.id}"]`).click();
  await page.locator('#explore').click();
  await page.waitForFunction(date=>window.__atlas.state.level==='body'&&window.__atlas.date.offsetNs===date,
    String(expectedMissingEventDate),{timeout:15000});
  const bodyObservations=page.locator('#civilization-observations');
  if(!await bodyObservations.evaluate(element=>element.open))await page.locator('#civilization-observations > summary').click();
  const unsampledBodyText=await bodyObservations.innerText();
  assert.ok(unsampledBodyText.includes(String(expectedMissingEventDate)),'returning to the planet preserves the exact nonzero-origin unsampled event date');
  const unsampledCurrentText=await bodyObservations.evaluate(element=>{
    const heading=Array.from(element.querySelectorAll('h4')).find(node=>node.textContent?.includes('Aktuel planetdato'));
    const parts=[];
    for(let node=heading?.nextElementSibling;node&&node.tagName!=='H4';node=node.nextElementSibling)parts.push(node.textContent??'');
    return parts.join('\n');
  });
  assert.match(unsampledCurrentText,/Ukendt · ingen leveret observation for denne planets lokale år\/dato/,
    'the body-level view remains unknown at the unsampled event date');
  assert.doesNotMatch(unsampledCurrentText,/Observeret arc-æra: E5|Observeret arc-æra: E2/,
    'the body-level event date does not borrow the later sample’s development levels');
  assert.ok(!unsampledCurrentText.includes(arc.id)&&!unsampledCurrentText.includes(concurrentArc.id),
    'the unsampled body date does not present later sample arc identities as current');
  const nearestBodySample=bodyObservations.locator('#civ-sample-date-3');
  await nearestBodySample.focus();
  await nearestBodySample.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='body',
    String(expectedSampleDate),{timeout:15000});
  assert.equal(await nearestBodySample.evaluate(element=>document.activeElement===element),true,
    'keyboard body-sample seek restores focus after the observation history section is replaced');
  const suppliedBodyText=await bodyObservations.innerText();
  assert.match(suppliedBodyText,/Observeret arc-æra: E5/,'the body-level view shows the supplied higher arc level at its exact sample date');
  assert.match(suppliedBodyText,/Observeret arc-æra: E2/,'the body-level view keeps the concurrent lower arc level at that sample date');
  assert.ok(suppliedBodyText.includes(arc.id)&&suppliedBodyText.includes(concurrentArc.id),
    'the exact body sample retains both supplied arc identities after the hierarchy round trip');

  const secondEnvelope=structuredClone(envelope);
  secondEnvelope.binding.bodyAddress=secondBodyAddress;
  secondEnvelope.binding.domainId='atlas-second-planet-domain';
  secondEnvelope.binding.labBody='lab:second-planet';
  secondEnvelope.binding.labSystem='lab-second-system';
  secondEnvelope.binding.sourceFixture='system-second.json';
  secondEnvelope.binding.sourceBody='source:second-planet';
  secondEnvelope.evidence[0].bodyAddress=secondBodyAddress;
  secondEnvelope.labInputs.domain.fixture='domain-second.json';
  secondEnvelope.labInputs.systems[0].fixture='system-second.json';
  secondEnvelope.labInputs.systems[0].id='lab-second-system';
  const secondArtifact=structuredClone(artifact);
  secondArtifact.body='lab:second-planet';
  secondArtifact.provenance.domainId='atlas-second-planet-domain';
  secondArtifact.interval={fromYear:0,compiledUntilYear:10,configuredUntilYear:20};
  secondArtifact.events=[];
  secondArtifact.observations=[observation(10,'0',[],[{id:'arc:lab:second-planet:lin:source:second-planet:0',lineageId:'lin:source:second-planet',population:'7',era:1}],[])];
  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:15000});
  const secondCatalogue=page.locator('#panel-content details').filter({has:page.locator('#address')});
  if(!await secondCatalogue.evaluate(element=>element.open))await secondCatalogue.locator('summary').click();
  await page.locator('#address').fill(planet.ref.id);
  await page.locator('#find-address').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='system',undefined,{timeout:15000});
  await page.locator(`#panel-content [data-select="${secondBody.id}"]`).click();
  await page.locator('#explore').click();
  await page.waitForFunction(body=>window.__atlas.state.level==='body'&&window.__atlas.state.body.id===body,secondBody.id,{timeout:15000});
  await page.locator('#civ-envelope-file').setInputFiles({name:'second-planet-envelope.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(secondEnvelope))});
  await page.locator('#civ-observations-file').setInputFiles({name:'second-planet-observations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(secondArtifact))});
  await page.waitForFunction(()=>document.querySelector('#civilization-observations [role="status"]')?.textContent.includes('Deklarationer matcher denne planets seed/adresse'),undefined,{timeout:15000});
  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:15000});
  const registry=page.locator('#civilization-universe-registry');
  if(!await registry.evaluate(element=>element.open))await registry.locator('summary').click();
  assert.match(await registry.innerText(),/2\/\d+ imports/,'the Universe registry retains completed imports for two distinct planets in one seed');
  const firstPlanetEntry=registry.locator('[data-civ-registry-key]').filter({hasText:planet.bodyAddress});
  assert.equal(await firstPlanetEntry.count(),1,'the first imported history remains registered under its own planet address');
  assert.ok((await firstPlanetEntry.innerText()).includes(arc.id),'the first planet registry sample retains only its own civilization arc identity');
  assert.ok(!(await firstPlanetEntry.innerText()).includes('arc:lab:second-planet:'),'the first planet registry does not leak the second planet arc');
  const secondTimeline=page.locator('#civilization-universe-events');
  if(!await secondTimeline.evaluate(element=>element.open))await secondTimeline.locator('summary').click();
  const secondActiveTimeline=await page.locator('#civilization-universe-events').innerText();
  assert.ok(secondActiveTimeline.includes('Ukendt · ingen leveret observation for denne planets lokale år/dato.'),
    'a sample after early terminal completion remains unknown even though the authored envelope runs later');
  assert.ok(!secondActiveTimeline.includes('arc:lab:second-planet:'),
    'the early terminal boundary sample is not carried forward to the configured end date');
  assert.ok(!secondActiveTimeline.includes(arc.id),'the second planet timeline does not leak the first planet arc');
  const secondBoundarySample=secondTimeline.locator('[data-civ-universe-sample-seek="0"]');
  assert.match(await secondBoundarySample.innerText(),/Importeret år 10 · boundary sample/,
    'the early terminal year is retained as the exact compiled-boundary sample');
  await secondBoundarySample.click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedEarlyTerminalDate),{timeout:15000});
  const secondEarlyTerminalTimeline=await secondTimeline.innerText();
  assert.ok(secondEarlyTerminalTimeline.includes('arc:lab:second-planet:'),
    'seeking to the exact early terminal sample restores its own planet arc');
  assert.ok(secondEarlyTerminalTimeline.includes('Observeret arc-æra: E1'),
    'the exact early terminal sample retains its supplied development level');
  assert.ok(secondEarlyTerminalTimeline.includes(String(expectedEarlyTerminalDate)),
    'the early terminal sample maps to the exact envelope-origin-plus-year Atlas date');
  await firstPlanetEntry.locator('[data-civ-registry-activate]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe'&&document.querySelector('#civilization-universe-events')?.textContent.includes('atlas-timeline-domain'),undefined,{timeout:15000});
  await page.locator('#civilization-universe-events [data-civ-universe-sample-seek="3"]').click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date&&window.__atlas.state.level==='universe',
    String(expectedSampleDate),{timeout:15000});
  assert.match(await page.locator('#civilization-universe-events').innerText(),/E5/,'activating the first planet registry entry restores its higher development level');
  assert.doesNotMatch(await page.locator('#civilization-universe-events').innerText(),/arc:lab:second-planet:/,'activating one planet history keeps the other planet arcs out of its timeline');
  const secondPlanetEntry=registry.locator('[data-civ-registry-key]').filter({hasText:secondBodyAddress});
  assert.equal(await secondPlanetEntry.count(),1,'the inactive second planet history remains registered under its own planet address');
  assert.ok((await secondPlanetEntry.innerText()).includes('Ukendt · ingen leveret observation for denne planets lokale år/dato.'),
    'the second planet registry reports unknown at year 20 after its year-10 terminal sample');
  assert.ok(!(await secondPlanetEntry.innerText()).includes('arc:lab:second-planet:'),
    'the inactive registry does not carry the early terminal arc forward to year 20');
  assert.ok(!(await secondPlanetEntry.innerText()).includes(arc.id),'the second planet registry does not leak the first planet arc');
  const returnCatalogue=page.locator('#panel-content details').filter({has:page.locator('#address')});
  if(!await returnCatalogue.evaluate(element=>element.open))await returnCatalogue.locator('summary').click();
  await page.locator('#address').fill(planet.ref.id);
  await page.locator('#find-address').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='system',undefined,{timeout:15000});
  await page.locator(`#panel-content [data-select="${planet.body.id}"]`).click();
  const systemCivilizationPanel=page.locator('#civilization-observations');
  await systemCivilizationPanel.waitFor({state:'attached'});
  await page.waitForFunction(({address,arcIds})=>{
    const text=document.querySelector('#civilization-observations')?.textContent??'';
    return text.includes(address)&&arcIds.every(id=>text.includes(id));
  },{address:planet.bodyAddress,arcIds:[arc.id,concurrentArc.id]},{timeout:15000});
  if(!await systemCivilizationPanel.evaluate(element=>element.open))
    await systemCivilizationPanel.locator('#civ-observations-summary').click();
  const systemCivilizationText=await systemCivilizationPanel.innerText();
  assert.ok(!systemCivilizationText.includes('arc:lab:second-planet:'),
    'the selected system planet does not inherit the other planet’s registered Civilization timeline');
  assert.ok(systemCivilizationText.includes(String(expectedSampleDate)),
    'the system-level import retains its exact annual Atlas sample date');
  await page.locator('#explore').click();
  await page.waitForFunction(body=>window.__atlas.state.level==='body'&&window.__atlas.state.body.id===body,planet.body.id,{timeout:15000});

  const lateEnvelope=structuredClone(envelope);
  lateEnvelope.binding.originNs=String(99_999_999_990n*yearNs+123456789n);
  await page.locator('#civ-envelope-file').setInputFiles({name:'late-timeline-envelope.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(lateEnvelope))});
  await page.locator('#civ-observations-file').setInputFiles({name:'late-timeline-observations.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact))});
  await page.waitForFunction(()=>document.querySelector('#civilization-observations [role="status"]')?.textContent.includes('Deklarationer matcher denne planets seed/adresse'),undefined,{timeout:15000});
  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:15000});
  if(!await page.locator('#timeline').evaluate(element=>element.open))await page.locator('#timeline > summary').click();
  await page.locator('#future-scenario').selectOption('big-crunch');
  await page.waitForFunction(date=>window.__atlas.state.level==='universe'&&window.__atlas.date.offsetNs===date,
    String(expectedSampleDate),{timeout:30000});
  const beyondScenarioSample=page.locator('#civilization-universe-events [data-civ-universe-sample-seek="3"]');
  await beyondScenarioSample.waitFor({state:'visible'});
  if(await page.locator('#timeline').evaluate(element=>element.open))await page.locator('#timeline > summary').click();
  await beyondScenarioSample.click();
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(expectedSampleDate),
    'an imported date past the active Big Crunch ceiling cannot move the Universe timeline');
  assert.equal(await page.evaluate(()=>window.__atlas.state.level),'universe');
  assert.match(await page.locator('#status').textContent(),/importerede tidslinedato ligger uden for den aktive tidsgrænse/i,
    'the rejected sample seek explains why the date was not substituted or clamped');

  if(!await page.locator('#timeline').evaluate(element=>element.open))
    await page.locator('#timeline > summary').click();
  await page.locator('#future-scenario').selectOption('constant-dark-energy');
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:15000});
  if(await page.locator('#timeline').evaluate(element=>element.open))
    await page.locator('#timeline > summary').click();
  const realExportCatalogue=page.locator('#panel-content details').filter({has:page.locator('#address')});
  if(!await realExportCatalogue.evaluate(element=>element.open))await realExportCatalogue.locator('summary').click();
  await page.locator('#address').fill(planet.ref.id);
  await page.locator('#find-address').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='system',undefined,{timeout:15000});
  await page.locator(`#panel-content [data-select="${planet.body.id}"]`).click();
  await page.locator('#explore').click();
  await page.waitForFunction(body=>window.__atlas.state.level==='body'&&window.__atlas.state.body.id===body,planet.body.id,{timeout:15000});
  const realEnvelope=structuredClone(envelope);
  realEnvelope.binding.domainId='standalone:s00';
  realEnvelope.binding.labBody='stub:s00:b0';
  realEnvelope.binding.labSystem='standalone:s00';
  realEnvelope.binding.sourceBody='source:b0';
  realEnvelope.labInputs.systems[0].id='standalone:s00';
  realEnvelope.labInputs.systems[0].bodyPrefix='stub:s00';
  const realArtifact=readFileSync(new URL('./fixtures/civilization/annual-era-regression-v2.json',import.meta.url),'utf8');
  await page.locator('#civ-envelope-file').setInputFiles({name:'real-era-regression-envelope.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(realEnvelope))});
  await page.locator('#civ-observations-file').setInputFiles({name:'annual-era-regression-v2.json',mimeType:'application/json',buffer:Buffer.from(realArtifact)});
  await page.waitForFunction(()=>document.querySelector('#civilization-observations [role="status"]')?.textContent.includes('Deklarationer matcher denne planets seed/adresse'),undefined,{timeout:15000});
  const realBodyPanel=page.locator('#civilization-observations');
  if(!await realBodyPanel.evaluate(element=>element.open))await realBodyPanel.locator('#civ-observations-summary').click();
  await page.locator('#civ-sample-date-1').click();
  await page.waitForFunction(date=>window.__atlas.state.level==='body'&&window.__atlas.date.offsetNs===date,
    String(expectedRegressionBeforeDate),{timeout:15000});
  const realBodyEra4Text=await realBodyPanel.innerText();
  assert.match(realBodyEra4Text,/Observeret arc-æra: E4/,'the real Civilization export shows E4 in the selected planet timeline at year 9');
  assert.ok(realBodyEra4Text.includes('arc:stub:s00:b0:lin:stub:s00:b0:0'),'the planet timeline retains the exported arc identity at E4');
  await page.locator('#civ-sample-date-2').click();
  await page.waitForFunction(date=>window.__atlas.state.level==='body'&&window.__atlas.date.offsetNs===date,
    String(expectedRegressionAfterDate),{timeout:15000});
  const realBodyEra0Text=await realBodyPanel.innerText();
  assert.match(realBodyEra0Text,/Observeret arc-æra: E0/,'the real Civilization export shows E0 at the committed year-10 transition');
  assert.ok(realBodyEra0Text.includes('arc:stub:s00:b0:lin:stub:s00:b0:0'),'the same planet arc identity remains after its era regression');
  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:15000});
  const realUniverseTimeline=page.locator('#civilization-universe-events');
  if(!await realUniverseTimeline.evaluate(element=>element.open))await realUniverseTimeline.locator('summary').click();
  assert.match(await realUniverseTimeline.innerText(),/Observeret arc-æra: E0/,'the Universe timeline reflects the exact current year-10 arc level');
  await realUniverseTimeline.locator('[data-civ-universe-sample-seek="1"]').click();
  await page.waitForFunction(date=>window.__atlas.state.level==='universe'&&window.__atlas.date.offsetNs===date,
    String(expectedRegressionBeforeDate),{timeout:15000});
  const realUniverseEra4Text=await realUniverseTimeline.innerText();
  assert.match(realUniverseEra4Text,/Observeret arc-æra: E4/,'the Universe timeline seeks to the real year-9 E4 sample');
  assert.ok(realUniverseEra4Text.includes('arc:stub:s00:b0:lin:stub:s00:b0:0'),'the Universe timeline retains the same arc identity before the regression');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,seed,body:planet.body.id,bodyAddress:planet.bodyAddress,secondBody:secondBody.id,secondBodyAddress,perPlanetRegistryIsolation:true,earlyTerminalConfiguredHorizon:true,earlyTerminalDateNs:String(expectedEarlyTerminalDate),systemSelectedPlanetImport:true,realExportTimeline:true,realExportEraSequence:[4,4,0,0],realExportYear9DateNs:String(expectedRegressionBeforeDate),realExportYear10DateNs:String(expectedRegressionAfterDate),initialDateNs:String(originNs),sampleYear:20,exactSampleDateNs:String(expectedSampleDate),postBoundaryDateNs:String(afterBoundaryDate),postBoundaryUnknown:true,observedArcEras:[5,2],concurrentLevelDistribution:true,perArcLevelFilter:true,eventYear:19,exactEventDateNs:String(expectedEventDate),unsampledEventYear:10,unsampledEventDateNs:String(expectedMissingEventDate),individualEventDisclosureState:true,duplicateTrackFocusRestored:true,actualSampleSeek:true,actualEventSeek:true,universeLevelRetained:true,unsampledEventDateRemainsUnknown:true,bodyLevelRoundTrip:true,bodySampleSeekRestored:true,scenarioCeilingRejectsImportedSample:true}));
  await page.close();
}finally{
  try{await browser?.close();}finally{await lock.release();}
}
