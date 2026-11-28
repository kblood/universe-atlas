import test from 'node:test';
import assert from 'node:assert/strict';
import {addShipModule,createDockedCraftBlueprint,dockCraft,generateCompactCraftDesign,generateCustomDesign,generateFreighterDesign,launchCraft,nextDockedCraftId,parseShipDesign,removeShipModule,serializeShipDesign,shipHangarBerthMetrics} from '../src/ship-lab/design.ts';
import {dockedCraftToWalkableDesign,shipDesignToWalkableLayout} from '../src/spaceship-lab/blueprint.ts';
import {createShipState,FIRE_SPREAD_IGNITION_THRESHOLD,stepShip} from '../src/spaceship-lab/simulation.ts';
import {compartmentRoute} from '../src/spaceship-lab/layout.ts';

const shuttle={id:'midge-01',name:'Midge shuttle',widthM:6,lengthM:12,heightM:4,massT:48};

test('freighter blueprint is deterministic, connected and has a two-craft internal hangar',()=>{
  const design=generateFreighterDesign('WAYFARER-17');
  assert.deepEqual(generateFreighterDesign('WAYFARER-17'),design);
  assert.notDeepEqual(generateFreighterDesign('WAYFARER-18'),design,'the seed changes the procedural hull/module arrangement');
  assert.ok(design.modules.every(module=>module.x+module.widthM<=design.hullWidthM&&module.z+module.lengthM<=design.hullLengthM));
  assert.equal(design.modules.filter(module=>module.kind==='hangar').length,1);
  assert.deepEqual(design.dockedCraft,[]);
  assert.ok(design.modules.some(module=>module.kind==='quarters'),'freighter contains walkable residential compartments');
});

test('freighter can receive two shuttles, rejects an oversized craft and releases a slot on launch',()=>{
  let design=generateFreighterDesign();
  design=dockCraft(design,shuttle);design=dockCraft(design,{...shuttle,id:'midge-02',name:'Midge shuttle 2'});
  assert.deepEqual(design.dockedCraft.map(craft=>craft.slot),[0,1]);
  assert.throws(()=>dockCraft(design,{...shuttle,id:'too-wide',widthM:10}),/No free hangar slot/);
  design=launchCraft(design,'midge-01');
  assert.deepEqual(design.dockedCraft.map(craft=>craft.id),['midge-02']);
  assert.equal(dockCraft(design,{...shuttle,id:'midge-03'}).dockedCraft[1].slot,0);
  const rotated=dockCraft(generateFreighterDesign(),{...shuttle,id:'rotated-shuttle',widthM:12,lengthM:6});
  assert.equal(rotated.dockedCraft[0].rotated,true,'a craft can use its alternate orientation when the bay permits it');
});

test('local craft IDs skip IDs already present in imported or restored blueprints',()=>{
  let design=dockCraft(generateFreighterDesign(),{...shuttle,id:'craft-1'});
  assert.deepEqual(nextDockedCraftId(design,0),{id:'craft-2',sequence:2});
  design=dockCraft(design,{...shuttle,id:'craft-3',name:'Sparse ID shuttle'});
  assert.deepEqual(nextDockedCraftId(design,2),{id:'craft-4',sequence:4});
  const imported=parseShipDesign(JSON.parse(serializeShipDesign(design)));
  assert.deepEqual(nextDockedCraftId(imported,0),{id:'craft-2',sequence:2},'serialized imports allocate from their actual carried IDs');
  assert.throws(()=>nextDockedCraftId(imported,-1),/nonnegative safe integer/);
});

test('custom ship modules snap to the metric grid, stay connected and preserve required systems',()=>{
  let design=generateCustomDesign();
  const next=addShipModule(design,{id:'forward-lab',kind:'quarters',deck:0,x:28,z:16,widthM:12,lengthM:8});
  assert.equal(next.modules.length,design.modules.length+1);
  assert.equal(design.modules.length+1,next.modules.length,'addition does not mutate the applied design');
  assert.throws(()=>addShipModule(design,{id:'floating',kind:'cargo',deck:0,x:40,z:48,widthM:12,lengthM:12}),/connect to the walkable/);
  assert.throws(()=>addShipModule(design,{id:'overlap',kind:'cargo',deck:0,x:20,z:0,widthM:12,lengthM:12}),/overlap/);
  assert.throws(()=>addShipModule(design,{id:'off-grid',kind:'cargo',deck:0,x:21,z:0,widthM:12,lengthM:12}),/2 m design grid/);
  assert.throws(()=>removeShipModule(design,'bridge'),/required/);
  assert.throws(()=>removeShipModule(design,'spine-forward'),/connect to the walkable/);
});

test('ship blueprint round-trip validates nested craft and rejects duplicate or mismatched hangar slots',()=>{
  const design=dockCraft(generateFreighterDesign(),shuttle);
  const roundTrip=parseShipDesign(JSON.parse(serializeShipDesign(design)));
  assert.deepEqual(roundTrip,design);
  const bad=structuredClone(design);bad.dockedCraft[0].bayModuleId='engineering';
  assert.throws(()=>parseShipDesign(bad),/Invalid or duplicate docked craft/);
  const duplicate=structuredClone(design);duplicate.dockedCraft.push({...duplicate.dockedCraft[0],id:'second'});
  assert.throws(()=>parseShipDesign(duplicate),/Hangar slot already occupied/);
});

test('custom hull silhouettes survive blueprint import and the SpaceshipLab handoff',()=>{
  for(const hullShape of ['fuselage','delta','capsule']){
    const authored=dockCraft(generateFreighterDesign(`HULL-${hullShape.toUpperCase()}`),{
      ...shuttle,id:`craft-${hullShape}`,style:'custom',customization:{hullShape,wing:'none',engineCount:2,cargoPodCount:0},
    });
    const imported=parseShipDesign(JSON.parse(serializeShipDesign(authored)));
    assert.equal(imported.dockedCraft[0].customization.hullShape,hullShape,
      `${hullShape} is preserved by the version-1 blueprint format`);
    const walkable=shipDesignToWalkableLayout(imported).layout;
    assert.equal(walkable.dockedCraft[0].customization.hullShape,hullShape,
      `${hullShape} reaches the shared SpaceshipLab craft model`);
  }
  const malformed=generateFreighterDesign('HULL-INVALID');
  malformed.dockedCraft=[{...shuttle,id:'invalid-hull',style:'custom',customization:{hullShape:'sphere',wing:'none',engineCount:2,cargoPodCount:0},bayModuleId:'vehicle-hangar',slot:0,rotated:false}];
  assert.throws(()=>parseShipDesign(malformed),/Invalid or duplicate docked craft identity\/slot/,
    'an unknown hull silhouette is rejected before replacing an authored blueprint');
});

test('compact authored interior accepts its exact one-decimal clearance envelope',()=>{
  const blueprint=createDockedCraftBlueprint(generateCompactCraftDesign('CLEARANCE-ROUNDING'));
  const craft={id:'rounded-clearance',name:blueprint.name,style:'custom',customization:{wing:'none',engineCount:2,cargoPodCount:0},widthM:4,lengthM:14,heightM:3.9,massT:48,blueprint};
  assert.doesNotThrow(()=>dockCraft(generateFreighterDesign(),craft),
    '3.6 m deck clearance plus 0.3 m hull margin fits a 3.9 m craft despite binary floating point rounding');
  assert.throws(()=>dockCraft(generateFreighterDesign(),{...craft,heightM:3.89}),/physical interior/,
    'a craft that is meaningfully below the authored interior envelope remains rejected');
});

test('expanded TARDIS-style interior stays separate from the docked craft envelope',()=>{
  const interior=createDockedCraftBlueprint(generateCompactCraftDesign('EXPANDED-INTERIOR'),true);
  assert.equal(interior.interiorMode,'expanded');
  const craft={id:'expanded-midge',name:interior.name,style:'custom',customization:{wing:'none',engineCount:2,cargoPodCount:0},
    widthM:4,lengthM:8,heightM:4,massT:48,blueprint:interior};
  const landed=dockCraft(generateFreighterDesign('TARDIS-FREIGHTER'),craft);
  const imported=parseShipDesign(JSON.parse(serializeShipDesign(landed)));
  assert.equal(imported.dockedCraft[0].blueprint.hullLengthM,interior.hullLengthM,
    'the authored interior dimensions survive save/load independently of the small exterior craft');
  assert.equal(dockedCraftToWalkableDesign(imported,'expanded-midge').hullLengthM,interior.hullLengthM,
    'boarding opens the authored expanded walkable layout');
  assert.throws(()=>dockCraft(generateFreighterDesign(),{...craft,id:'too-small-envelope',widthM:4,lengthM:4}),/expanded interior/,
    'expanded interior area remains bounded by a believable exterior envelope');
});

test('a custom ship can add its own hangar and cannot delete a hangar that still contains a craft',()=>{
  let design=generateCustomDesign();
  design=addShipModule(design,{id:'custom-hangar',kind:'hangar',deck:0,x:28,z:16,widthM:16,lengthM:20});
  design=dockCraft(design,{...shuttle,id:'custom-bay-shuttle'});
  assert.throws(()=>removeShipModule(design,'custom-hangar'),/Launch docked craft/);
  design=launchCraft(design,'custom-bay-shuttle');
  assert.equal(removeShipModule(design,'custom-hangar').modules.some(item=>item.id==='custom-hangar'),false);
});

test('docking uses the selected custom hangar berth dimensions and end clearance',()=>{
  const withHangar=(lengthM)=>addShipModule(generateCustomDesign('CUSTOM-BERTH-1'),{
    id:'custom-hangar',kind:'hangar',deck:0,x:28,z:16,widthM:16,lengthM,
  });
  const short=withHangar(8);
  assert.deepEqual(shipHangarBerthMetrics(short.modules.find(module=>module.id==='custom-hangar')),
    {slots:2,widthM:8,lengthM:6});
  assert.throws(()=>dockCraft(short,{...shuttle,id:'too-long-for-short-bay'}),/No free hangar slot/,
    'a globally valid shuttle cannot overhang a shorter custom bay');
  const importedOverhang=structuredClone(short);
  importedOverhang.dockedCraft=[{...shuttle,bayModuleId:'custom-hangar',slot:0,rotated:false}];
  assert.throws(()=>parseShipDesign(importedOverhang),/selected hangar berth's usable dimensions/,
    'JSON import validation applies the same actual-bay envelope as the docking action');
  const exact=withHangar(14);
  assert.equal(dockCraft(exact,{...shuttle,id:'exact-length-fit'}).dockedCraft[0].lengthM,12,
    'a craft fits exactly inside the bay after one-metre end clearance');
  const rotated=dockCraft(exact,{...shuttle,id:'rotated-exact-fit',widthM:12,lengthM:6});
  assert.equal(rotated.dockedCraft[0].rotated,true,
    'the alternate orientation is selected only when it fits the actual custom berth');
  const tooShort=withHangar(12);
  assert.throws(()=>dockCraft(tooShort,{...shuttle,id:'rotated-too-long',widthM:12,lengthM:6}),/No free hangar slot/,
    'rotating does not bypass the actual berth length');
});

test('walk-through handoff carries each docked craft into its actual hangar berth',()=>{
  const design=dockCraft(generateFreighterDesign('HANGAR-WALKTHROUGH'),shuttle);
  const {layout}=shipDesignToWalkableLayout(design);
  const bay=design.modules.find(module=>module.id==='vehicle-hangar');
  const berth=shipHangarBerthMetrics(bay);
  assert.deepEqual(layout.dockedCraft,[{
    id:shuttle.id,name:shuttle.name,
    x:bay.x+berth.widthM/2-design.hullWidthM/2,
    z:bay.z+bay.lengthM/2-design.hullLengthM/2,
    widthM:shuttle.widthM,lengthM:shuttle.lengthM,heightM:shuttle.heightM,rotated:false,deck:0,
  }]);
  const placed=layout.dockedCraft[0];
  assert.ok(placed.x-placed.widthM/2>=bay.x-design.hullWidthM/2,'the first shuttle stays inside the left edge of the hangar');
  assert.ok(placed.x+placed.widthM/2<=bay.x+berth.widthM-design.hullWidthM/2,'the first shuttle stays inside its berth');
  const rotated=dockCraft(generateFreighterDesign('HANGAR-WALKTHROUGH'),{...shuttle,id:'rotated',widthM:12,lengthM:6});
  const rotatedView=shipDesignToWalkableLayout(rotated).layout.dockedCraft?.[0];
  assert.equal(rotatedView?.rotated,true,
    'the visual footprint preserves the berth orientation selected by docking');
  const rotatedBay=rotated.modules.find(module=>module.id==='vehicle-hangar');
  const rotatedBerth=shipHangarBerthMetrics(rotatedBay);
  assert.ok(rotatedView);
  assert.ok(rotatedView.x-rotatedView.lengthM/2>=rotatedBay.x-rotated.hullWidthM/2,'a rotated shuttle stays inside the berth on its left edge');
  assert.ok(rotatedView.x+rotatedView.lengthM/2<=rotatedBay.x+rotatedBerth.widthM-rotated.hullWidthM/2,'a rotated shuttle stays inside the berth on its right edge');
});

test('authored vertical connectors become controllable atmosphere and fire bulkheads between decks',()=>{
  const design=generateFreighterDesign('VERTICAL-HATCH-SYSTEMS'),lower=design.modules.find(module=>module.id==='vehicle-hangar');
  assert.ok(lower);
  const upper={...lower,id:'upper-cargo',kind:'cargo',deck:1};
  design.modules.push(upper);
  const unconnectedLayout=shipDesignToWalkableLayout(design).layout;
  const connector={id:'service-shaft',lowerDeck:0,upperDeck:1,lowerModuleId:lower.id,upperModuleId:upper.id,
    x:lower.x+Math.floor((lower.widthM-2)/4)*2,z:lower.z+Math.floor((lower.lengthM-2)/4)*2,widthM:2,lengthM:2};
  design.verticalConnectors=[connector];
  const {layout}=shipDesignToWalkableLayout(design),hatch=layout.doors.find(door=>door.connectorId===connector.id);
  const restored=parseShipDesign(JSON.parse(serializeShipDesign(design)));
  assert.deepEqual(restored.verticalConnectors,[connector],'the authored connector survives the Ship Lab save/load blueprint round-trip');
  const restoredLayout=shipDesignToWalkableLayout(restored).layout;
  assert.deepEqual(restoredLayout.doors.find(door=>door.connectorId===connector.id),hatch,
    'the restored connector rebuilds the same named inter-deck hatch for SpaceshipLab');
  assert.equal(restoredLayout.seed,layout.seed,'the restored connector preserves the systems checkpoint identity');
  assert.equal(layout.version,4,'stacked ship keeps the existing cutaway layout version');
  assert.deepEqual(hatch,{id:'vertical-hatch-service-shaft',connectorId:'service-shaft',a:lower.id,b:upper.id,
    x:connector.x+1-design.hullWidthM/2,z:connector.z+1-design.hullLengthM/2,axis:'vertical',deck:0,upperDeck:1},
  'the validated connector retains its room pair and centered footprint in the systems layout');
  assert.notEqual(layout.seed,unconnectedLayout.seed,'checkpoint layout identity changes when the authored connector graph changes');

  const state=createShipState(layout);state.lifeSupportEnabled=false;
  const lowerAir=state.rooms.get(lower.id),upperAir=state.rooms.get(upper.id),hatchState=state.doors.get(hatch.id);
  assert.ok(lowerAir&&upperAir&&hatchState);
  assert.equal(compartmentRoute(layout,state.doors,lower.id,upper.id),undefined,'a sealed vertical hatch blocks the inter-deck route');
  hatchState.open=true;
  assert.deepEqual(compartmentRoute(layout,state.doors,lower.id,upper.id),[lower.id,upper.id],'opening the vertical hatch joins only its named endpoint compartments');
  hatchState.open=false;
  lowerAir.pressure=1;lowerAir.oxygen=.21;upperAir.pressure=.5;upperAir.oxygen=.105;
  lowerAir.fire=.8;upperAir.spread=FIRE_SPREAD_IGNITION_THRESHOLD;
  stepShip(layout,state,.05);
  assert.equal(upperAir.pressure,.5,'a sealed vertical hatch isolates pressure');
  assert.equal(upperAir.fire,0,'a sealed vertical hatch blocks fire exposure');
  hatchState.open=true;upperAir.spread=FIRE_SPREAD_IGNITION_THRESHOLD;
  stepShip(layout,state,.05);
  assert.ok(upperAir.pressure>.5,'opening the vertical hatch transfers atmosphere between decks');
  assert.ok(upperAir.fire>0,'the same open hatch carries fire exposure between decks');
});
