import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findAnimalWorlds, assertAnimalWorldSearchResult, ANIMAL_WORLD_MAX_SYSTEMS, ANIMAL_WORLD_MAX_RESULTS} from '../src/animal-world-finder.ts';
import {galaxies, refByAddress, system, sector} from '../src/catalog.ts';
import {parseAddress} from '../src/address.ts';
import {starLifecycle, planetLifecycle, planetStateAt} from '../src/stellar-evolution.ts';
import {biosphereStateAt, planetEnvironmentAt} from '../src/world-surface.ts';
import {CURRENT_VERSIONS} from '../src/time-nav.ts';
import {CATALOGUE_EPOCH_NS, UNIVERSE_END_NS} from '../src/world-time.ts';
import {forestBodyEligible} from '../src/surface-biomes.ts';

const seed = 'LETHRA-001', galaxy = galaxies(seed)[0];
const reference = refByAddress(galaxy, 'G001/C2128,0,1/0');
const options = {seed, galaxy, refs: [reference], dateNs: CATALOGUE_EPOCH_NS, versions: CURRENT_VERSIONS};
const refs = [...new Map([reference, ...sector(galaxy, [266,0,0], 8).refs].map(ref => [ref.id, ref])).values()];

test('finds real animal-bearing planets at the exact catalogue date with resolvable IDs and counts', () => {
  const result = findAnimalWorlds(options);
  assert.ok(result.worlds.some(world => world.id === 'G001/C2128,0,1/0/planet/1'));
  assert.equal(result.dateNs, CATALOGUE_EPOCH_NS.toString());
  assert.equal(result.galaxyId, galaxy.id);
  assert.equal(result.scannedSystems, 1);
  assert.ok(result.worlds.length > 0 && result.worlds.length <= 5);
  for (const world of result.worlds) {
    const ref = refByAddress(galaxy, world.systemId), sys = system(ref), body = sys.planets.find(body => body.id === world.id);
    assert.ok(body && body.kind === 'planet' && body.type !== 'Gas giant');
    assert.equal(body.name, world.name); assert.equal(sys.name, world.systemName);
    const address = parseAddress(ref.id), star = starLifecycle(seed, {...address, slot: 'star/0'}, sys.stars[0]);
    const planet = planetLifecycle(seed, {...address, slot: body.id.split(ref.id + '/')[1]}, body, star);
    assert.equal(planetStateAt(planet, star, options.dateNs).stage, 'solid');
    assert.equal(planetEnvironmentAt(body, planet, star, options.dateNs).biosphereSuitable, true);
    const dated = biosphereStateAt(seed, body.id, body, options.dateNs, 'baseline', CURRENT_VERSIONS, star);
    assert.equal(world.stage, 'complex'); assert.equal(dated.stage, 'complex');
    assert.equal(world.animalSpeciesCount, dated.species.filter(species => species.kind === 'animal' && species.creature).length);
    assert.equal(world.plantSpeciesCount, dated.species.filter(species => species.kind !== 'animal').length);
    assert.equal(world.forestPossible, forestBodyEligible(body)&&dated.species.some(species=>species.kind==='tree'));
    assert.ok(world.animalSpeciesCount > 0);
    assert.ok(!sys.moons.some(moon => moon.id === world.id));
  }
});

test('cold Daunune offers open vegetation while temperate Maithea can offer forest habitat',()=>{
  const coldRef=refByAddress(galaxy,'G001/C2456,274,-369/0');
  const cold=findAnimalWorlds({...options,refs:[coldRef]}).worlds.find(world=>world.id===coldRef.id+'/planet/1');
  assert.ok(cold&&cold.animalSpeciesCount>0&&cold.plantSpeciesCount>0);
  assert.equal(cold.forestPossible,false);
  const temperate=findAnimalWorlds(options).worlds.find(world=>world.id==='G001/C2128,0,1/0/planet/1');
  assert.equal(temperate.forestPossible,true);
});

test('unformed and terminal future dates return no animals without changing the requested date', () => {
  for (const dateNs of [0n, UNIVERSE_END_NS]) {
    const result = findAnimalWorlds({...options, dateNs});
    assert.deepEqual(result.worlds, []);
    assert.equal(result.dateNs, dateNs.toString());
    assert.equal(result.scannedSystems, 1); assert.equal(result.exhausted, true);
    assert.equal(result.limitedBy, 'exhausted');
  }
});

test('deterministic bounded batches, result caps and exhausted supplied refs', () => {
  assert.equal(ANIMAL_WORLD_MAX_SYSTEMS, 512); assert.equal(ANIMAL_WORLD_MAX_RESULTS, 5);
  assert.deepEqual(findAnimalWorlds({...options, refs}), findAnimalWorlds({...options, refs}));
  const batch = findAnimalWorlds({...options, refs, maxSystems: 1, dateNs: 0n});
  assert.equal(batch.scannedSystems, 1); assert.equal(batch.nextIndex, 1);
  assert.deepEqual(batch.nextCursor, {systemIndex:1,planetIndex:0});
  assert.equal(batch.exhausted, false); assert.equal(batch.limitedBy, 'systems');
  const next = findAnimalWorlds({...options, refs, maxSystems: 1, cursor: batch.nextCursor, dateNs: 0n});
  assert.equal(next.nextIndex, 2); assert.equal(next.scannedSystems, 1);
  const capped = findAnimalWorlds({...options, refs, maxResults: 1});
  assert.equal(capped.worlds.length, 1); assert.equal(capped.scannedSystems, 1);
  assert.equal(capped.limitedBy, 'results'); assert.equal(capped.exhausted, false);
  assert.ok(capped.nextCursor && capped.nextCursor.systemIndex === 0 && capped.nextCursor.planetIndex > 0);
  const cappedAtListEnd = findAnimalWorlds({...options, maxResults: 1});
  assert.equal(cappedAtListEnd.nextIndex, cappedAtListEnd.totalSystems);
  assert.equal(cappedAtListEnd.limitedBy, 'results');
  assert.ok(cappedAtListEnd.nextCursor && cappedAtListEnd.nextCursor.systemIndex === 0 && cappedAtListEnd.nextCursor.planetIndex > 0,
    'a result cap in the final supplied system retains the next planet position');
  let cursor = cappedAtListEnd.nextCursor, pages = [cappedAtListEnd], pageCount = 0;
  while (cursor && pageCount++ < 16) {
    const page = findAnimalWorlds({...options, maxResults:1, cursor});
    pages.push(page); cursor = page.nextCursor;
  }
  assert.equal(cursor, null, 'planet-level continuation eventually exhausts the supplied list');
  const pagedWorldIds = pages.flatMap(page => page.worlds.map(world => world.id));
  assert.equal(new Set(pagedWorldIds).size, pagedWorldIds.length, 'continuation does not repeat the result at the cursor boundary');
  assert.ok(pagedWorldIds.includes('G001/C2128,0,1/0/planet/1'));
  const end = findAnimalWorlds({...options, refs, startIndex: refs.length});
  assert.deepEqual(end.worlds, []); assert.equal(end.scannedSystems, 0);
  assert.equal(end.exhausted, true); assert.equal(end.limitedBy, 'exhausted'); assert.equal(end.nextCursor,null);
  const terminalCursor = findAnimalWorlds({...options, refs, cursor: {systemIndex: refs.length, planetIndex: 0}});
  assert.deepEqual(terminalCursor, end,
    'the explicit terminal cursor is equivalent to starting at the end of the supplied refs');
  assert.deepEqual(findAnimalWorlds({...options, refs: []}).worlds, []);
});

test('input seed, galaxy, refs and model versions remain unchanged', () => {
  const request = structuredClone(options), original = structuredClone(request);
  Object.freeze(request.versions); Object.freeze(request.galaxy); Object.freeze(request.refs[0]); Object.freeze(request.refs);
  findAnimalWorlds(request);
  assert.deepEqual(request, original);
});

test('worker result contract rejects malformed pagination and planet fields',()=>{
  const valid=findAnimalWorlds(options);
  const finalBatch=findAnimalWorlds({...options,dateNs:UNIVERSE_END_NS});
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(valid,galaxy.id,CATALOGUE_EPOCH_NS.toString(),options.refs));
  const invalid=[
    {...valid,nextCursor:{systemIndex:valid.totalSystems,planetIndex:0}},
    {...valid,totalSystems:3,nextIndex:1,nextCursor:{systemIndex:2,planetIndex:0},exhausted:false,limitedBy:'systems'},
    {...finalBatch,nextIndex:0},
    {...valid,exhausted:!valid.exhausted},
    {...valid,limitedBy:valid.exhausted?'results':'exhausted'},
    {...valid,scannedSystems:0},
    {galaxyId:galaxy.id,dateNs:CATALOGUE_EPOCH_NS.toString(),worlds:[],scannedSystems:0,totalSystems:1,
      nextIndex:0,nextCursor:{systemIndex:0,planetIndex:0},exhausted:false,limitedBy:'systems'},
    {...valid,worlds:[],nextCursor:{systemIndex:0,planetIndex:0},exhausted:false,limitedBy:'results'},
    {...valid,scannedSystems:ANIMAL_WORLD_MAX_SYSTEMS+1},
    {...valid,worlds:[...valid.worlds,...valid.worlds]},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,animalSpeciesCount:0})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,forestPossible:1})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,name:''})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,systemName:'  '})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,id:world.id.replace(world.systemId,'G002/C2128,0,1/0')})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,id:`${world.id}/moon/1`})},
    {...valid,worlds:valid.worlds.map((world,index)=>index?world:{...world,systemId:'G002/C2128,0,1/0'})},
    {...valid,scannedSystems:valid.totalSystems+1},
  ];
  for(const result of invalid)assert.throws(()=>assertAnimalWorldSearchResult(result,galaxy.id,CATALOGUE_EPOCH_NS.toString(),options.refs),/invalid result/i);
  assert.throws(()=>assertAnimalWorldSearchResult(valid,'G002',CATALOGUE_EPOCH_NS.toString(),options.refs),/invalid result/i);
  assert.throws(()=>assertAnimalWorldSearchResult(valid,galaxy.id,'0',options.refs),/invalid result/i);
});

test('worker cursor progress must account for exactly the systems scanned in this batch',()=>{
  const cursor={systemIndex:5,planetIndex:0};
  const requestRefs=[...refs.filter(ref=>ref.id!==reference.id).slice(0,5),reference,
    ...refs.filter(ref=>ref.id!==reference.id).slice(5,9)];
  const systemBatch={galaxyId:galaxy.id,dateNs:CATALOGUE_EPOCH_NS.toString(),worlds:[],
    scannedSystems:1,totalSystems:requestRefs.length,nextIndex:6,nextCursor:{systemIndex:6,planetIndex:0},
    exhausted:false,limitedBy:'systems'};
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(systemBatch,galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor));
  assert.throws(()=>assertAnimalWorldSearchResult({...systemBatch,nextIndex:7,nextCursor:{systemIndex:7,planetIndex:0}},
    galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor),/invalid result/i,
  'a continuation cannot skip an unscanned system');

  const planetBatch={...systemBatch,nextIndex:6,nextCursor:{systemIndex:5,planetIndex:3},limitedBy:'results',
    worlds:[{id:'G001/C2128,0,1/0/planet/2',name:'Vespara',systemId:'G001/C2128,0,1/0',systemName:'Maithea',
      animalSpeciesCount:1,plantSpeciesCount:0,forestPossible:false,stage:'complex'}]};
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(planetBatch,galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor));
  assert.throws(()=>assertAnimalWorldSearchResult({...planetBatch,worlds:[{...planetBatch.worlds[0],id:'G001/C2128,0,1/0/planet/1'}]},
    galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor),/invalid result/i,
  'an in-system cursor must point immediately after the last returned planet');
  assert.throws(()=>assertAnimalWorldSearchResult({...planetBatch,limitedBy:'systems'},galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor),
    /invalid result/i,'a system-budget response cannot advertise a continuation inside the current system');
  assert.throws(()=>assertAnimalWorldSearchResult({...planetBatch,nextIndex:7,nextCursor:{systemIndex:6,planetIndex:3}},
    galaxy.id,CATALOGUE_EPOCH_NS.toString(),requestRefs,cursor),/invalid result/i,
  'an in-system continuation cannot claim more scanned systems than it processed');
});

test('worker worlds must belong to the exact supplied refs and scanned batch interval',()=>{
  const otherRef=refByAddress(galaxy,'G001/C2456,274,-369/0');
  const requestRefs=[reference,otherRef];
  const batch=findAnimalWorlds({...options,refs:requestRefs,maxSystems:1});
  const otherWorld=findAnimalWorlds({...options,refs:[otherRef]}).worlds[0];
  assert.ok(otherWorld,'the unscanned system has a real canonical animal world in the same galaxy');
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(batch,galaxy.id,batch.dateNs,requestRefs));
  assert.throws(()=>assertAnimalWorldSearchResult({...batch,worlds:[otherWorld]},galaxy.id,batch.dateNs,requestRefs),
    /invalid result/i,'a canonical same-galaxy body outside this batch is rejected');
  assert.throws(()=>assertAnimalWorldSearchResult({...batch,totalSystems:requestRefs.length+1},galaxy.id,batch.dateNs,requestRefs),
    /invalid result/i,'the worker cannot change the supplied catalogue length');
  const resumed=findAnimalWorlds({...options,refs:requestRefs,cursor:{systemIndex:1,planetIndex:0}});
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(resumed,galaxy.id,resumed.dateNs,requestRefs,{systemIndex:1,planetIndex:0}));
  assert.throws(()=>assertAnimalWorldSearchResult({...resumed,worlds:[batch.worlds[0]]},galaxy.id,resumed.dateNs,requestRefs,
    {systemIndex:1,planetIndex:0}),/invalid result/i,'a body before the starting system is rejected');
  assert.throws(()=>assertAnimalWorldSearchResult({...batch,worlds:[otherWorld]},galaxy.id,batch.dateNs,[reference,...refs.filter(ref=>ref.id!==reference.id&&ref.id!==otherRef.id).slice(0,1)]),
    /invalid result/i,'a system absent from the request catalogue is rejected');
});

test('worker continuation cannot return an earlier planet and keeps catalogue and planet order',()=>{
  const inputCursor={systemIndex:0,planetIndex:2};
  const earlier=findAnimalWorlds(options).worlds.find(world=>world.id===reference.id+'/planet/1');
  assert.ok(earlier);
  const later={...earlier,id:reference.id+'/planet/2'};
  const batch={galaxyId:galaxy.id,dateNs:CATALOGUE_EPOCH_NS.toString(),worlds:[later],
    scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'};
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(batch,galaxy.id,batch.dateNs,options.refs,inputCursor));
  assert.throws(()=>assertAnimalWorldSearchResult({...batch,worlds:[earlier]},galaxy.id,batch.dateNs,options.refs,inputCursor),
    /invalid result/i,'an exhausted continuation still cannot repeat a planet before its input cursor');
  assert.throws(()=>assertAnimalWorldSearchResult({...batch,worlds:[later,earlier]},galaxy.id,batch.dateNs,options.refs),
    /invalid result/i,'planet slots must ascend within a system');
  const otherRef=refByAddress(galaxy,'G001/C2456,274,-369/0');
  const otherWorld=findAnimalWorlds({...options,refs:[otherRef]}).worlds[0];
  const multiSystem={...batch,worlds:[earlier,otherWorld],scannedSystems:2,totalSystems:2,nextIndex:2};
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(multiSystem,galaxy.id,batch.dateNs,[reference,otherRef]));
  assert.throws(()=>assertAnimalWorldSearchResult({...multiSystem,worlds:[otherWorld,earlier]},galaxy.id,batch.dateNs,[reference,otherRef]),
    /invalid result/i,'systems must follow supplied catalogue order');
  const resumed=findAnimalWorlds({...options,maxResults:1,cursor:inputCursor});
  assert.doesNotThrow(()=>assertAnimalWorldSearchResult(resumed,galaxy.id,resumed.dateNs,options.refs,inputCursor));
});

test('invalid params and foreign, duplicated or forged refs fail explicitly', () => {
  for (const overrides of [{seed: ''}, {seed: 'OTHER'}, {dateNs: -1n}, {dateNs: UNIVERSE_END_NS + 1n},
    {dateNs: Number(CATALOGUE_EPOCH_NS)}, {maxSystems: 0}, {maxSystems: 513}, {maxSystems: 1.5},
    {maxResults: 0}, {maxResults: 6}, {startIndex: -1}, {startIndex: 2}, {cursor:null}, {cursor:[]},
    {cursor:{systemIndex:2,planetIndex:0}}, {cursor:{systemIndex:1,planetIndex:1}},
    {cursor:{systemIndex:0}}, {cursor:{systemIndex:0,planetIndex:-1}},
    {cursor:{systemIndex:0,planetIndex:1.5}}, {cursor:{systemIndex:0,planetIndex:Number.MAX_SAFE_INTEGER+1}},
    {cursor:{systemIndex:0,planetIndex:0},startIndex:0}, {versions: {}}, {refs: null},
    {galaxy: {...galaxy, seed: 'bad json'}}, {galaxy: {...galaxy, rotation: null}},
    {galaxy: {...galaxy, radiusLy: NaN}}, {galaxy: {...galaxy, type: 'Unknown'}}, {refs: [reference, reference]},
    {refs: [{...reference, galaxyId: 'G002'}]}, {refs: [{...reference, seed: 'FORGED'}]},
    {refs: [{...reference, ordinal: 999999}]}, {refs: [{...reference, id: 'G001/C2128,0,1/999999'}]}]) {
    assert.throws(() => findAnimalWorlds({...options, ...overrides}), /Invalid|different seed|duplicate/);
  }
});
