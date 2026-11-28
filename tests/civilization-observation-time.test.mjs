import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import { civilizationObservationIndexAt,civilizationObservationNeighborsAt } from '../src/civilization-observation-time.ts';
import { civilizationArcTimelineSvg } from '../src/civilization-observation-timeline.ts';
import { CivilizationObservationPanel } from '../src/civilization-observation-panel.ts';
import {decodeCivilizationObservationExport} from '../src/civilization-observation-import.ts';
import { civilizationAt,serializeCivilizationQuery } from '../src/civilization-query.ts';
import { CATALOGUE_EPOCH_NS, UNIVERSE_END_NS, YEAR_NS } from '../src/world-time.ts';

const interval = { fromYear: 10, compiledUntilYear: 30 };
const rows = new Map([[10, 0], [20, 1], [29, 3], [30, 2]]);

test('arc level timeline draws only supplied era samples and keeps missing distinct from null',()=>{
  const svg=civilizationArcTimelineSvg([
    {year:10,era:2},
    {year:12},
    {year:19,era:null},
    {year:40,era:5},
  ],'arc:<alpha>','lineage&one');
  assert.match(svg,/role="img" aria-label="Diskret arc-tidslinje for arc:&lt;alpha&gt;, lineage lineage&amp;one"/);
  assert.match(svg,/prikker forbindes ikke/i);
  assert.match(svg,/data-era="2" data-years="10" data-samples="1"/);
  assert.match(svg,/data-era="null" data-years="19" data-samples="1"/);
  assert.match(svg,/data-era="5" data-years="40" data-samples="1"/);
  assert.doesNotMatch(svg,/data-years="12"/,'a row without this exact arc has no invented level point');
  const pointPaths=[...svg.matchAll(/<path class="arc-timeline-dots [^"]+"[^>]* d="([^"]*)"\/>/g)];
  assert.equal(pointPaths.length,3,'known eras and an actual null-era record are separate point groups');
  for(const [,path] of pointPaths)assert.doesNotMatch(path,/[Ll]/,'sample marks are isolated and do not imply transitions between dates');
  assert.match(svg,/Uden prik: arc-state ukendt/);
  const activeMissingYear=civilizationArcTimelineSvg([{year:10,era:2},{year:12},{year:19,era:null}],'arc','lin',12);
  assert.match(activeMissingYear,/<line class="arc-timeline-current" data-active-year="12"/,
    'the current Atlas year is marked even when that exact year has no supplied arc observation');
  assert.match(activeMissingYear,/markerer aktuelt Atlas-år 12; den tilføjer ingen observation/,
    'the accessible description distinguishes the time cursor from supplied observations');
  assert.doesNotMatch(civilizationArcTimelineSvg([{year:10,era:2},{year:12},{year:19,era:null}],'arc','lin',30),/arc-timeline-current/,
    'an active year outside the supplied timeline range is not clamped to an endpoint');
  assert.throws(()=>civilizationArcTimelineSvg([{year:4,era:2},{year:4,era:3}],'arc','lin'),/strictly increasing/);
  assert.throws(()=>civilizationArcTimelineSvg([{year:4,era:8}],'arc','lin'),/E0–E7/);
  assert.throws(()=>civilizationArcTimelineSvg([{year:4,era:2}],'arc','lin',-1),/active year/);
});

test('arc history panel embeds exact per-row level dots without connecting missing years',()=>{
  const origin=CATALOGUE_EPOCH_NS,id='arc:history',lineageId='lineage:history';
  const rows=[
    {year:10,sourceTick:'1',status:'observed',arcs:[{id,lineageId,population:5n,era:2}]},
    {year:12,sourceTick:'1',status:'not-inspected',arcs:[]},
    {year:19,sourceTick:'1',status:'observed',arcs:[{id,lineageId,population:4n,era:null}]},
    {year:40,sourceTick:'2',status:'observed',arcs:[{id,lineageId,population:7n,era:5}]},
  ];
  const panel=new CivilizationObservationPanel();
  panel.loaded={observations:{artifact:{observations:rows,interval:{fromYear:0,compiledUntilYear:40}}},originNs:origin};
  panel.arcHistory={id,lineageId,page:0,returnFocus:{section:'selected',rowIndex:0,arcIndex:0}};

  const html=panel.arcHistoryHtml();
  assert.match(html,/<svg class="arc-timeline-chart"/,'the opened arc-history panel includes the discrete timeline');
  assert.match(html,/data-era="2" data-years="10" data-samples="1"/);
  assert.match(html,/data-era="null" data-years="19" data-samples="1"/);
  assert.match(html,/data-era="5" data-years="40" data-samples="1"/);
  assert.doesNotMatch(html,/data-years="12"/,'an inspection row without this arc remains blank');
  assert.match(html,/Importeret år 12[\s\S]*Ukendt arc-tilstand/,'the source table still explains why the missing dot is unknown');
  assert.match(html,/Gå til deklareret sampledato · år 40/,'the exact source date remains navigable from the same panel');
  assert.match(panel.arcHistoryHtml(12),/data-active-year="12"/,
    'the arc-history chart can mark an Atlas year with no supplied sample without fabricating a point');
  assert.equal(panel.currentLocalYear(origin+12n*YEAR_NS),12,'the panel preserves the current Atlas year even when that year has no observation row');
  assert.equal(panel.currentLocalYear(origin-1n),null,'dates before the declared interval do not produce an active-year marker');
});

test('actual Civilization Lab annual export snapshot satisfies the Atlas offline review contract',async()=>{
  const artifactBytes=await readFile(new URL('./fixtures/civilization-observations/colony-arrival-v1.json',import.meta.url));
  const producer=JSON.parse(await readFile(new URL('./fixtures/civilization-observations/provenance.json',import.meta.url),'utf8'));
  assert.equal(createHash('sha256').update(artifactBytes).digest('hex'),producer.artifact.sha256,
    'the compatibility artifact remains bound to its captured bytes');
  assert.equal(producer.producer.workingTreeStatus,'dirty');
  assert.ok(producer.producer.dirtyFileEntries>0,'this sample is not presented as an official released artifact');
  assert.equal(producer.sourceFilePins.find(row=>row.path===producer.producer.producerPath)?.sha256,producer.producer.producerSha256,
    'the exporter source hash is retained among the captured input pins');

  const imported=decodeCivilizationObservationExport(artifactBytes.toString('utf8'));
  assert.equal(imported.status,'offline-review-observations');
  assert.equal(imported.providerReady,false);
  assert.equal(imported.coverageVerified,false);
  assert.equal(imported.provenanceVerified,false);
  assert.equal(imported.artifact.body,producer.capture.body);
  assert.deepEqual(imported.artifact.interval,{fromYear:10,compiledUntilYear:30,configuredUntilYear:30},
    'the configured horizon and the actually compiled horizon remain explicit across the offline contract boundary');
  assert.deepEqual(imported.artifact.observations.map(row=>row.year),[10,11,19,20]);
  assert.deepEqual(imported.artifact.observations.map(row=>row.sourceTick),['1','1','1','2']);
  assert.deepEqual(imported.artifact.observations.map(row=>row.population),[4000n,4040n,4364n,4405n]);
  assert.deepEqual(imported.artifact.observations.map(row=>row.era),[5,5,5,5],
    'the arrived colony retains its era from its first populated year');
  const arrival=imported.artifact.events.find(event=>event.kind==='COLONY_FOUNDED');
  assert.equal(arrival?.dateYear,10);
  assert.ok(imported.artifact.observations.every(row=>row.eventIds.includes(arrival.id)),
    'domain-wide arrival evidence is retained through every later requested year');
});

test('civilization timeline maps sub-year queries to exact annual snapshots without future events',()=>{
  const originNs=CATALOGUE_EPOCH_NS+123456789n,dateNs=originNs+10n*YEAR_NS+42n;
  const binding={universeSeed:'civilization-query-time',address:'G001/C2128,0,1/0/planet/1',domainId:'query-domain',
    labBody:'lab:planet',originNs,fromYear:0,untilYear:20};
  const digest='a'.repeat(64),lineageId='lin:source:planet';
  const event=(dateYear,intentKey)=>({id:`lab:planet|CULTURE|${BigInt(dateYear)/10n}|${intentKey}`,dateYear,phase:0,
    ownerId:'lab:planet',kind:'CULTURE',kindRank:0,intentKey,precision:'year',resolution:'accepted',reason:null,
    data:{stage:null,outcome:null},causes:[],modelVersion:'fixture-model-1'});
  let capturedRequest;
  const result=civilizationAt(binding,dateNs,request=>{
    capturedRequest=request;
    return {status:'known',worldSeed:request.worldSeed,body:request.labBody,year:request.year,modelVersion:'fixture-model-1',
      population:59n,era:5,arcs:[
        {id:`arc:lab:planet:${lineageId}:0`,lineageId,population:42n,era:5},
        {id:`arc:lab:planet:${lineageId}:1`,lineageId,population:17n,era:2},
      ],annualOutcome:{status:'not-modelled',reason:'Fixture has no annual outcome model.'},manifestDigest:digest,
      recipeDigest:digest,resultDigest:digest,inputBundleDigest:digest,eventScope:'domain-wide-compiled-events-through-last-requested-year',
      events:[event(9,'year-9'),event(10,'year-10'),event(11,'year-11')],
    };
  });

  assert.equal(capturedRequest.year,10,'the absolute BigInt date selects its exact local annual sample');
  assert.equal(capturedRequest.remainderNs,42n,'sub-year remainder remains exact');
  assert.equal(result.status,'known');
  assert.equal(result.sampleFromNs,originNs+10n*YEAR_NS);
  assert.equal(result.sampleUntilNs,originNs+11n*YEAR_NS);
  assert.deepEqual(result.events.map(item=>[item.id,item.dateNs]),[
    ['lab:planet|CULTURE|0|year-9',originNs+9n*YEAR_NS],
    ['lab:planet|CULTURE|1|year-10',originNs+10n*YEAR_NS],
  ],'the timeline keeps prior and current events at their absolute dates and omits the future sample');
  const serialized=JSON.parse(serializeCivilizationQuery(result));
  assert.equal(serialized.request.remainderNs,'42');
  assert.equal(serialized.snapshot.population,'59');
  assert.deepEqual(serialized.snapshot.arcs.map(arc=>arc.population),['42','17'],
    'concurrent arcs preserve their exact full-precision population values through JSON export');
  assert.equal(serialized.events[1].dateNs,String(originNs+10n*YEAR_NS));
});

test('observation file controls preserve prior imports until a matching replacement commits', () => {
  const context={universeSeed:'replacement-notice-seed',bodyAddress:'G001/C2128,0,1/0/planet/1',dateNs:CATALOGUE_EPOCH_NS};
  const panel=new CivilizationObservationPanel();panel.syncContext(context);
  assert.match(panel.html(context), /<p id="civ-import-replacement-help">Én import pr\. planet\. Den tidligere import beholdes, indtil et matchende nyt filpar er valideret; en afvist import ændrer ikke registeret\. Vælg et matchende filpar fra samme eksport\.<\/p>[\s\S]*<input id="civ-envelope-file"[^>]*aria-describedby="civ-import-replacement-help"[^>]*>[\s\S]*<input id="civ-observations-file"[^>]*aria-describedby="civ-import-replacement-help"[^>]*>/);
});

test('leaving and reselecting a planet retires its pending import before retry', async () => {
  const context={universeSeed:'pending-context-retry-seed',bodyAddress:'G001/C2128,0,1/0/planet/1',dateNs:CATALOGUE_EPOCH_NS};
  let currentContext=context,releasePending;
  let refreshes=0;
  const refresh=()=>refreshes++;
  const panel=new CivilizationObservationPanel();panel.syncContext(context);
  const invalidFile=name=>{const bytes=new TextEncoder().encode('{ invalid json');return {name,size:bytes.byteLength,arrayBuffer:async()=>bytes.slice().buffer};};
  const pendingFile={name:'departed-planet-envelope.json',size:1,
    arrayBuffer:()=>new Promise((_resolve,reject)=>{releasePending=reject;})};
  panel.files.observations=invalidFile('departed-planet-observations.json');
  const staleImport=panel.selectFile('envelope',pendingFile,()=>currentContext,refresh);
  assert.equal(panel.busy,true,'the original planet starts a pending import');
  assert.equal(typeof releasePending,'function');

  currentContext=null;panel.syncContext(null,context.universeSeed);
  currentContext=context;panel.syncContext(context);
  panel.files.observations=invalidFile('reselected-planet-observations.json');
  await panel.selectFile('envelope',invalidFile('reselected-planet-envelope.json'),()=>currentContext,refresh);
  assert.equal(panel.busy,false,'the reselected planet finishes its own replacement attempt');
  assert.ok(panel.error,'the fresh malformed pair reports its own validation error');
  const currentError=panel.error,refreshesAfterCurrentImport=refreshes;

  releasePending(new Error('late file read rejection from the departed selection'));
  await staleImport;
  assert.equal(panel.key,JSON.stringify([context.universeSeed,context.bodyAddress]));
  assert.equal(panel.loaded,null,'the departed read cannot apply observations to the reselected planet');
  assert.equal(panel.error,currentError,'the stale rejection cannot overwrite the new selection error');
  assert.equal(panel.busy,false,'the stale completion cannot relock the retry controls');
  assert.equal(refreshes,refreshesAfterCurrentImport,'the stale completion does not trigger a misleading refresh');
  assert.equal(panel.registry.size,0);
});

test('civilization observations use exact local years from a nonzero catalogue origin', () => {
  const origin = CATALOGUE_EPOCH_NS;
  const from = origin + 10n * YEAR_NS;
  const until = origin + 30n * YEAR_NS;
  assert.equal(civilizationObservationIndexAt(from - 1n, origin, interval, rows), null);
  assert.equal(civilizationObservationIndexAt(from, origin, interval, rows), 0);
  assert.equal(civilizationObservationIndexAt(from + YEAR_NS - 1n, origin, interval, rows), 0);
  assert.equal(civilizationObservationIndexAt(origin + 20n * YEAR_NS, origin, interval, rows), 1);
  assert.equal(civilizationObservationIndexAt(until - 1n, origin, interval, rows), 3);
  assert.equal(civilizationObservationIndexAt(until, origin, interval, rows), 2,
    'the compiled-until row is available at its exact boundary instant');
  assert.equal(civilizationObservationIndexAt(until + 1n, origin, interval, rows), null);
});

test('late-era local-year selection subtracts BigInt origin before Number conversion', () => {
  const origin = UNIVERSE_END_NS - 30n * YEAR_NS;
  const until = origin + 30n * YEAR_NS;
  assert.equal(until, UNIVERSE_END_NS);
  assert.equal(civilizationObservationIndexAt(origin + 10n * YEAR_NS + 1n, origin, interval, rows), 0);
  assert.equal(civilizationObservationIndexAt(origin + 20n * YEAR_NS, origin, interval, rows), 1);
  assert.equal(civilizationObservationIndexAt(UNIVERSE_END_NS, origin, interval, rows), 2);
  assert.equal(civilizationObservationIndexAt(UNIVERSE_END_NS + 1n, origin, interval, rows), null);
  assert.equal(civilizationObservationIndexAt(origin + 15n * YEAR_NS, origin, interval,
    new Map([[10, 0], [30, 2]])), null, 'a missing supplied annual row remains unknown');
});

test('sparse body timelines offer exact neighbor dates without moving the selected sample',()=>{
  const origin=CATALOGUE_EPOCH_NS,years=[0,10,20,40],rows=years.map(year=>({year,sourceTick:String(year/10),
    annualOutcome:{status:'not-modelled',reason:'Fixture has no annual outcome model.'},eventIds:[],status:'not-inspected',population:null,era:null,arcs:[]}));
  assert.deepEqual(civilizationObservationNeighborsAt(origin+15n*YEAR_NS,origin,rows),{previousIndex:1,nextIndex:2});
  assert.deepEqual(civilizationObservationNeighborsAt(origin-1n,origin,rows),{previousIndex:null,nextIndex:0});
  assert.deepEqual(civilizationObservationNeighborsAt(origin+41n*YEAR_NS,origin,rows),{previousIndex:3,nextIndex:null});
  assert.deepEqual(civilizationObservationNeighborsAt(origin+20n*YEAR_NS,origin,rows),{previousIndex:1,nextIndex:2},
    'an exact sample is the next boundary row, not an interpolated previous row');

  const context={universeSeed:'sparse-review-seed',bodyAddress:'G001/C2128,0,1/0/planet/1',dateNs:origin+15n*YEAR_NS};
  const panel=new CivilizationObservationPanel();panel.syncContext(context);
  panel.loaded={authoring:{envelope:{binding:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress}}},
    observations:{artifact:{body:'atlas-body',provenance:{domainId:'fixture-domain',seed:'fixture-seed'},
      interval:{fromYear:0,compiledUntilYear:40,configuredUntilYear:40},eventScope:'domain-wide fixture events',events:[],observations:rows}},
    originNs:origin,rowIndices:new Map(rows.map((row,index)=>[row.year,index]))};
  panel.selectedIndex=1;
  const gapHtml=panel.html(context),currentStart=gapHtml.indexOf('<h4>Aktuel planetdato'),selectedStart=gapHtml.indexOf('<h4>Valgt importeret sample');
  const gapCurrent=gapHtml.slice(currentStart,selectedStart),selected=gapHtml.slice(selectedStart);
  assert.match(gapCurrent,/Ukendt · ingen leveret observation/);
  assert.match(gapCurrent,/data-civ-seek="1"[^>]*>Gå til forrige leverede sampledato · år 10/);
  assert.match(gapCurrent,/data-civ-seek="2"[^>]*>Gå til næste leverede sampledato · år 20/);
  assert.match(selected,/Importeret år 10/,'Atlas-date navigation leaves the independently selected observation visible');

  const exactHtml=panel.html({...context,dateNs:origin+20n*YEAR_NS});
  const exactStart=exactHtml.indexOf('<h4>Aktuel planetdato'),nextSelectedStart=exactHtml.indexOf('<h4>Valgt importeret sample');
  assert.match(exactHtml.slice(exactStart,nextSelectedStart),/Importeret år 20/);
  assert.match(exactHtml.slice(nextSelectedStart),/Importeret år 10/,'the selected row remains independent when the Atlas date reaches a supplied year');
});

test('activating a retained planet timeline resets its active sample while preserving other registered planets',()=>{
  const origin=CATALOGUE_EPOCH_NS,seed='multi-planet-registry-seed';
  const makeLoaded=(bodyAddress,year,domainId)=>{
    const context={universeSeed:seed,bodyAddress,dateNs:origin+BigInt(year)*YEAR_NS};
    const row={year,sourceTick:String(year),annualOutcome:{status:'not-modelled',reason:'Fixture has no annual outcome model.'},
      eventIds:[],status:'observed',population:'1',era:2,arcs:[{id:`arc:${domainId}`,lineageId:`lin:${domainId}`,population:'1',era:2}]};
    const loaded={authoring:{envelope:{binding:{universeSeed:seed,bodyAddress,domainId,labBody:`lab-${domainId}`}}},
      observations:{artifact:{body:`lab-${domainId}`,provenance:{domainId,seed:domainId},interval:{fromYear:0,compiledUntilYear:year,configuredUntilYear:year},
        eventScope:'domain-wide fixture events',events:[],observations:[row]}},originNs:origin,rowIndices:new Map([[year,0]])};
    return {context,loaded};
  };
  const first=makeLoaded('G001/C2128,0,1/0/planet/1',10,'planet-one');
  const second=makeLoaded('G001/C2128,0,1/0/planet/2',30,'planet-two');
  const panel=new CivilizationObservationPanel();panel.syncContext(first.context);
  const firstKey=JSON.stringify([seed,first.context.bodyAddress],null,0);
  const secondKey=JSON.stringify([seed,second.context.bodyAddress],null,0);
  const firstEntry={loaded:first.loaded,sourceBytes:100,page:0,year:10};
  const secondEntry={loaded:second.loaded,sourceBytes:120,page:3,year:30};
  panel.registry.set(firstKey,firstEntry);panel.registry.set(secondKey,secondEntry);
  panel.loaded=first.loaded;panel.key=firstKey;panel.selectedIndex=0;panel.indexDraft='7';
  panel.selectedArcPage=4;panel.currentArcPage=2;panel.universeSample={page:5,year:10};
  panel.universeDatesPage=2;panel.universeLevelFilter=2;panel.eventPages={planet:{page:3,count:40},universe:{page:2,count:30}};

  panel.activateRetained(secondKey,secondEntry);

  assert.equal(panel.loaded,second.loaded,'the requested retained artifact becomes the active timeline');
  assert.equal(panel.key,secondKey);
  assert.equal(panel.registry.size,2,'activation preserves all completed planet imports');
  assert.equal(panel.registry.get(firstKey),firstEntry,'the previously active planet remains registered');
  assert.equal(panel.registry.get(secondKey),secondEntry,'the activated planet keeps its registry identity and source bytes');
  assert.equal(panel.selectedIndex,0,'the selected sample resets to the activated artifact’s first supplied row');
  assert.equal(panel.indexDraft,null);
  assert.equal(panel.universeLevelFilter,'all','an active artifact switch clears the prior planet’s level filter');
  assert.deepEqual(panel.eventPages,{planet:{page:0,count:null},universe:{page:0,count:null}},'active event pagination resets');

  const html=panel.universeHtml({universeSeed:seed,dateNs:origin+30n*YEAR_NS});
  assert.match(html,/2\/32 imports · 220\/33554432 kildebytes/,'the shared registry count includes both retained source entries');
  assert.match(html,/data-civ-registry-key="\[&quot;multi-planet-registry-seed&quot;,&quot;G001\/C2128,0,1\/0\/planet\/1&quot;\]"/,
    'the other planet remains visible as an independently retained registry card');
  assert.doesNotMatch(html,/data-civ-registry-key="\[&quot;multi-planet-registry-seed&quot;,&quot;G001\/C2128,0,1\/0\/planet\/2&quot;\]"/,
    'the active artifact is not duplicated as a registry card');
  assert.match(html,/domainId|planet-two/);
  assert.match(html,/Importeret år 30/,'the active Universe timeline renders its exact supplied sample');
});
