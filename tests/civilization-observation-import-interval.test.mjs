import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {decodeCivilizationObservationExport} from '../src/civilization-observation-import.ts';

const digest='0'.repeat(64);
const event={id:'lab:planet|CULTURE|1|timeline-event-10',dateYear:10,phase:0,ownerId:'lab:planet',kind:'CULTURE',kindRank:0,intentKey:'timeline-event-10',tick:'1',
  modelVersion:'fixture-model-1',precision:'year',resolution:'accepted',reason:null,data:{stage:null,outcome:null},causes:[]};
const observation=(year,sourceTick,eventIds,status='not-inspected',population=null,era=null,arcs=[])=>({year,sourceTick,
  annualOutcome:{status:'not-modelled',reason:'This fixture supplies no annual outcome model.'},eventIds,status,population,era,arcs});
const artifact=()=>({schemaVersion:'civ-lab-annual-body-observations-1',scope:'authored-scenario',body:'lab:planet',
  provenance:{domainId:'interval-domain',seed:'interval-fixture',modelVersion:'fixture-model-1',inputBundleDigest:digest,manifestDigest:digest,recipeDigest:digest,resultDigest:digest,
    validation:'source-consistency-and-result-roots; inspection-payloads-not-replayed'},
  interval:{fromYear:0,compiledUntilYear:20,configuredUntilYear:20},observationScope:'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope:'domain-wide-compiled-events-through-last-requested-year',events:[event],observations:[observation(0,'0',[]),
    observation(20,'1',[event.id],'observed','42',5,[{id:'arc:lab:planet:lin:source:planet:0',lineageId:'lin:source:planet',population:'42',era:5}])]});
const artifactV2=()=>{
  const value=artifact();value.schemaVersion='civ-lab-annual-body-observations-2';
  value.arcEventScope='compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year';
  value.observations[1].arcs[0].eventIds=[event.id];return value;
};

test('civilization export keeps the compiled-until observation as a boundary sample',()=>{
  const decoded=decodeCivilizationObservationExport(artifact());
  assert.deepEqual(decoded.artifact.observations.map(row=>row.year),[0,20]);
  assert.equal(decoded.artifact.observations.at(-1).year,decoded.artifact.interval.compiledUntilYear);
});

test('civilization importer accepts a dense 10,000-year range through its exact compiled boundary',()=>{
  const value=artifact();
  value.interval={fromYear:0,compiledUntilYear:10_000,configuredUntilYear:10_000};
  value.observations=Array.from({length:10_000},(_,index)=>{
    const year=index+1,sourceTick=String(year===10_000?999:Math.floor(year/10));
    return observation(year,sourceTick,year>=event.dateYear?[event.id]:[]);
  });
  const decoded=decodeCivilizationObservationExport(value).artifact;
  assert.equal(decoded.observations.length,10_000);
  assert.equal(decoded.observations[0].year,1);
  assert.equal(decoded.observations.at(-1).year,10_000);
  assert.equal(decoded.observations.at(-1).sourceTick,'999',
    'the final configured decade boundary uses the preceding source tick');
  assert.deepEqual(decoded.observations.at(-1).eventIds,[event.id],
    'the final dense sample retains all domain events through its exact year');

  value.observations.push(observation(10_001,'1000',[event.id]));
  assert.throws(()=>decodeCivilizationObservationExport(value),/observations has invalid array length/,
    'one row beyond the shared export/import limit is rejected rather than truncated');
});

test('civilization JSON import rejects duplicate object keys including escaped aliases',()=>{
  const serialized=JSON.stringify(artifact());
  const cases=[
    serialized.replace('"body":"lab:planet"','"body":"other:planet","body":"lab:planet"'),
    serialized.replace('"body":"lab:planet"','"bo\\u0064y":"other:planet","body":"lab:planet"'),
    serialized.replace('"domainId":"interval-domain"','"domainId":"other-domain","domainId":"interval-domain"'),
  ];
  for(const duplicate of cases){
    assert.notEqual(duplicate,serialized,'the regression inserts a duplicate decoded key');
    assert.throws(()=>decodeCivilizationObservationExport(duplicate),/duplicate JSON object key/);
  }
});

test('civilization import accepts v2 arc event IDs while preserving v1 artifacts',()=>{
  const value=artifactV2(),decoded=decodeCivilizationObservationExport(value);
  assert.equal(decoded.artifact.schemaVersion,'civ-lab-annual-body-observations-2');
  assert.equal(decoded.artifact.arcEventScope,value.arcEventScope);
  assert.deepEqual(decoded.artifact.observations[1].arcs[0].eventIds,[event.id]);
  assert.deepEqual(decodeCivilizationObservationExport(artifact()).artifact.observations[1].arcs[0],
    {id:'arc:lab:planet:lin:source:planet:0',lineageId:'lin:source:planet',population:42n,era:5},
    'legacy v1 arc records keep their original shape');
});

test('civilization import rejects v2 arc events outside the observation source decade',()=>{
  const value=artifactV2(),earlier={...event,id:'lab:planet|CULTURE|0|timeline-event-9',dateYear:9,tick:'0',intentKey:'timeline-event-9'};
  value.events=[earlier,event];value.observations[1].eventIds=[earlier.id,event.id];
  value.observations[1].arcs[0].eventIds=[earlier.id];
  assert.throws(()=>decodeCivilizationObservationExport(value),/outside its source decade or observation year/);
});

test('civilization import preserves dated arc-level changes between annual rows sharing a source tick',()=>{
  const value=artifact(),id='arc:lab:planet:lin:source:planet:0',lineageId='lin:source:planet';
  const row=(year,population,era)=>observation(year,'1',[event.id],'observed',population,era,
    [{id,lineageId,population,era}]);
  value.observations=[observation(0,'0',[]),row(10,'42',2),row(19,'7',4),row(20,'7',4)];

  const decoded=decodeCivilizationObservationExport(value),dated=decoded.artifact.observations.slice(1);
  assert.deepEqual(dated.map(sample=>sample.sourceTick),['1','1','1'],
    'the three annual/boundary records share the same coarse source tick');
  assert.deepEqual(dated.map(sample=>({year:sample.year,population:sample.population,era:sample.era,
    arc:sample.arcs.map(({id,population,era})=>({id,population,era}))})),[
    {year:10,population:42n,era:2,arc:[{id,population:42n,era:2}]},
    {year:19,population:7n,era:4,arc:[{id,population:7n,era:4}]},
    {year:20,population:7n,era:4,arc:[{id,population:7n,era:4}]},
  ],'each exact annual sample keeps its own supplied development level and population');
});

test('Atlas imports a real Civilization Lab era-regression export without conflating levels and extinction',()=>{
  const path=new URL('./fixtures/civilization/annual-era-regression-v2.json',import.meta.url);
  const imported=decodeCivilizationObservationExport(readFileSync(path,'utf8'));
  const rows=imported.artifact.observations,arcId='arc:stub:s00:b0:lin:stub:s00:b0:0';
  assert.equal(imported.artifact.schemaVersion,'civ-lab-annual-body-observations-2');
  assert.equal(imported.artifact.provenance.seed,'m2-reach:TECH_LOSS');
  assert.deepEqual(rows.map(row=>row.year),[0,9,10,19]);
  assert.deepEqual(rows.map(row=>row.era),[4,4,0,0]);
  assert.deepEqual(rows.map(row=>row.arcs.map(arc=>arc.id)),Array.from({length:4},()=>[arcId]),
    'each observed row must retain its stable lineage arc identity');
  assert.deepEqual(rows.map(row=>row.arcs[0]?.era),[4,4,0,0],
    'the real export keeps E4 through year 9 and commits E0 at year 10 without interpolation');
  assert.ok(rows.every(row=>row.status==='observed'&&row.population!==null&&row.population>0n),
    'positive population distinguishes low-development E0 from extinction');
  assert.ok(rows.every(row=>row.annualOutcome.status==='not-modelled'),
    'the import does not infer annual lineage outcomes from the era regression');
  assert.equal(imported.provenanceVerified,false,'Atlas retains, but does not authenticate, source digests');
  assert.equal(imported.coverageVerified,false,'these four authored observations do not establish complete coverage');
  assert.equal(imported.labValidation,'not-performed');
});

test('two real exports from one colony run preserve different planet eras and stable lineage identity',()=>{
  const load=name=>decodeCivilizationObservationExport(readFileSync(new URL(`./fixtures/civilization/${name}`,import.meta.url),'utf8'));
  const home=load('annual-multiplanet-home-v2.json'),colony=load('annual-multiplanet-colony-v2.json');
  const homeRows=home.artifact.observations,colonyRows=colony.artifact.observations;
  assert.equal(home.artifact.provenance.domainId,colony.artifact.provenance.domainId);
  assert.equal(home.artifact.provenance.seed,colony.artifact.provenance.seed);
  assert.equal(home.artifact.provenance.resultDigest,colony.artifact.provenance.resultDigest);
  assert.deepEqual(homeRows.map(row=>row.year),[10,19,20,29]);
  assert.deepEqual(colonyRows.map(row=>row.year),[10,19,20,29]);
  assert.deepEqual(homeRows.map(row=>row.arcs.map(arc=>arc.era)),[[0],[0],[0],[0]]);
  assert.deepEqual(colonyRows.map(row=>row.arcs.map(arc=>arc.era)),[[5],[5],[5],[5]]);
  assert.equal(homeRows[0].arcs[0].lineageId,colonyRows[0].arcs[0].lineageId,
    'the source and colony keep their common founding lineage');
  assert.notEqual(homeRows[0].arcs[0].id,colonyRows[0].arcs[0].id,
    'each planet has its own stable arc identity within that lineage');
  assert.equal(homeRows[0].population,10_000n);
  assert.equal(colonyRows[0].population,4_000n);
  assert.equal(home.provenanceVerified,false);
  assert.equal(colony.provenanceVerified,false);
});

test('Atlas projects only the envelope-selected body from a same-run annual bundle',()=>{
  const read=name=>JSON.parse(readFileSync(new URL(`./fixtures/civilization/${name}`,import.meta.url),'utf8'));
  const bundle=read('annual-multiplanet-bundle-v1.json');
  assert.equal(bundle.schemaVersion,'civ-lab-annual-body-observation-bundle-1');
  const home=decodeCivilizationObservationExport(read('annual-multiplanet-home-v2.json')).artifact;
  const colony=decodeCivilizationObservationExport(read('annual-multiplanet-colony-v2.json')).artifact;
  const selectedHome=decodeCivilizationObservationExport(bundle,'stub:s00:b0');
  const selectedColony=decodeCivilizationObservationExport(bundle,'stub:s00:b1');
  assert.deepEqual(selectedHome.artifact,home,'the home member projects exactly to its standalone v2 artifact');
  assert.deepEqual(selectedColony.artifact,colony,'the colony member projects exactly to its standalone v2 artifact');
  assert.deepEqual(selectedHome.artifact.observations.map(row=>row.arcs[0]?.era),[0,0,0,0]);
  assert.deepEqual(selectedColony.artifact.observations.map(row=>row.arcs[0]?.era),[5,5,5,5]);
  assert.equal(selectedHome.provenanceVerified,false);
  assert.equal(selectedColony.provenanceVerified,false);
  assert.throws(()=>decodeCivilizationObservationExport(bundle),/requires a matching authored Lab-body binding/);
  assert.throws(()=>decodeCivilizationObservationExport(bundle,'stub:s01:b0'),/is not in the bundle/);

  const unsorted=structuredClone(bundle);unsorted.bodyObservations.reverse();
  assert.throws(()=>decodeCivilizationObservationExport(unsorted,'stub:s00:b0'),/body IDs must be unique and sorted/);
  const mismatchedYears=structuredClone(bundle);mismatchedYears.bodyObservations[1].observations[1].year=18;
  assert.throws(()=>decodeCivilizationObservationExport(mismatchedYears,'stub:s00:b0'),/share the same annual sample years/);
});

test('civilization import preserves the new declared event digest without authenticating it',()=>{
  const value=artifact();
  value.provenance.eventsDigest=digest;
  value.provenance.validation='source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed';
  const decoded=decodeCivilizationObservationExport(value);
  assert.equal(decoded.artifact.provenance.eventsDigest,digest);
  assert.equal(decoded.artifact.provenance.validation,value.provenance.validation);
  assert.equal(decoded.provenanceVerified,false,'the declared digest is retained, not authenticated by the Atlas importer');
});

test('civilization import rejects new validation metadata without its event digest',()=>{
  const value=artifact();
  value.provenance.validation='source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed';
  assert.throws(()=>decodeCivilizationObservationExport(value),/unsupported source validation declaration/);
});

test('civilization import retains well-formed causal edges without requiring their target in this export window',()=>{
  const value=artifact();
  value.events[0].causes=[{eventId:'earlier-window|CULTURE|0|origin-event',edge:'TRIGGERED',weightPermille:750}];
  const decoded=decodeCivilizationObservationExport(value);
  assert.deepEqual(decoded.artifact.events[0].causes.map(cause=>({...cause})),value.events[0].causes);
});

test('civilization import rejects malformed, out-of-range, duplicate or unordered causal edges',()=>{
  const invalid=[
    {causes:[{eventId:'cause',edge:'UNKNOWN',weightPermille:500}],error:/invalid, duplicate or unordered event cause/},
    {causes:[{eventId:'cause',edge:'TRIGGERED',weightPermille:1001}],error:/invalid, duplicate or unordered event cause/},
    {causes:[{eventId:'cause',edge:'TRIGGERED'}],error:/missing or extra fields/},
    {causes:[{eventId:'cause',edge:'TRIGGERED',weightPermille:500},{eventId:'cause',edge:'TRIGGERED',weightPermille:500}],error:/invalid, duplicate or unordered event cause/},
    {causes:[{eventId:'later',edge:'TRIGGERED',weightPermille:500},{eventId:'earlier',edge:'TRIGGERED',weightPermille:500}],error:/invalid, duplicate or unordered event cause/},
  ];
  for(const {causes,error} of invalid){
    const value=artifact();value.events=[{...event,causes}];
    assert.throws(()=>decodeCivilizationObservationExport(value),error);
  }
});

test('civilization export rejects observation rows beyond the compiled interval',()=>{
  const value=artifact();
  value.observations.push(observation(30,'2',[event.id]));
  assert.throws(()=>decodeCivilizationObservationExport(value),/duplicate, nonmonotonic or out-of-interval observation year/);
});

test('civilization export treats the event interval end as exclusive',()=>{
  const value=artifact();
  value.events=[{...event,id:'lab:planet|CULTURE|2|timeline-event-20',dateYear:20,tick:'2',intentKey:'timeline-event-20'}];
  value.observations[1].eventIds=[value.events[0].id];
  assert.throws(()=>decodeCivilizationObservationExport(value),/event outside compiled\/requested interval or model/);
});

test('civilization import rejects accessors without executing caller code',()=>{
  const value=artifact();let getterRead=false;
  Object.defineProperty(value.provenance,'seed',{enumerable:true,configurable:true,get(){getterRead=true;return 'changed-after-validation';}});
  assert.throws(()=>decodeCivilizationObservationExport(value),/enumerable data properties required/);
  assert.equal(getterRead,false,'the decoder inspects property descriptors before reading untrusted values');
});

test('civilization import returns a detached frozen review without mutating its input',()=>{
  const value=artifact(),decoded=decodeCivilizationObservationExport(value);
  assert.equal(Object.isFrozen(value),false,'the caller retains ownership of the submitted artifact');
  assert.equal(Object.isFrozen(decoded),true);
  assert.equal(Object.isFrozen(decoded.artifact.observations[0]),true);
  value.observations[0].year=10;
  assert.equal(value.observations[0].year,10,'the input remains mutable and unchanged by decoding');
  assert.equal(decoded.artifact.observations[0].year,0,'later caller edits cannot mutate the active review');
});
