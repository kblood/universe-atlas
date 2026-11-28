import test from 'node:test';
import assert from 'node:assert/strict';
import {breathable,BREATHABLE_THRESHOLDS,canIgniteFire,cloneShipState,createShipState,CO2_AMBIENT_PARTIAL_PRESSURE,CO2_NOMINAL_PARTIAL_PRESSURE_LIMIT,CREW_CARBON_DIOXIDE_OUTPUT_KG_PER_DAY,CREW_OXYGEN_USE_KG_PER_DAY,FIRE_IGNITION_THRESHOLDS,FIRE_MAINTENANCE_THRESHOLDS,FIRE_SPREAD_IGNITION_THRESHOLD,hasFireSupply,repairComponent,repairHull,SHIP_CABIN_TEMPERATURE_K,SHIP_DECK_HEIGHT_METERS,SHIP_FIXED_STEP_SECONDS,stepShip} from '../src/spaceship-lab/simulation.ts';
import {containmentDrillDepressurized,containmentDrillObjectives,createContainmentDrill} from '../src/spaceship-lab/drill.ts';
import {canWalk,compartmentRoute,generateShip} from '../src/spaceship-lab/layout.ts';
import {isFireVisible} from '../src/spaceship-lab/scene.ts';

test('flames remain visible for small active fires and hide when extinguished',()=>{
  assert.equal(isFireVisible(.005),true,'residual active fire remains visible');
  assert.equal(isFireVisible(0),false,'extinguished fire is hidden');
});

function isolatedLayout(){
  return {
    version:2,seed:'vent-fire-isolation',width:4,length:2,
    crewSpawn:{roomId:'bridge',x:0,z:0},
    rooms:[
      {id:'bridge',name:'Bridge',x:0,z:0,width:2,depth:2,color:0,component:'console'},
      {id:'cargo',name:'Cargo hold',x:2,z:0,width:2,depth:2,color:0,component:'storage'},
    ],
    doors:[{id:'bridge-cargo',a:'bridge',b:'cargo',x:1,z:0,axis:'x'}],
  };
}

test('crew metabolism exchanges oxygen for carbon dioxide at nominal mass rates',()=>{
  const layout=isolatedLayout(),state=createShipState(layout);
  layout.rooms[1].x=3;
  layout.rooms[1].width=4;
  state.lifeSupportEnabled=false;
  const bridge=state.rooms.get('bridge'),cargo=state.rooms.get('cargo');
  assert.ok(bridge&&cargo);
  const bridgeOxygen=bridge.oxygen,bridgeCo2=bridge.co2,cargoOxygen=cargo.oxygen,cargoCo2=cargo.co2,bridgePressure=bridge.pressure;
  const dt=SHIP_FIXED_STEP_SECONDS;

  stepShip(layout,state,dt,'bridge');

  const oxygenPressureLoss=bridgeOxygen-bridge.oxygen;
  const co2PressureRise=bridge.co2-bridgeCo2;
  const bridgeVolumeM3=layout.rooms[0].width*layout.rooms[0].depth*SHIP_DECK_HEIGHT_METERS;
  const oxygenMolesUsed=oxygenPressureLoss*101300*bridgeVolumeM3/(8.314462618*SHIP_CABIN_TEMPERATURE_K);
  const co2MolesProduced=co2PressureRise*101300*bridgeVolumeM3/(8.314462618*SHIP_CABIN_TEMPERATURE_K);
  const expectedOxygenMoles=CREW_OXYGEN_USE_KG_PER_DAY/86400/0.031998*dt;
  const expectedCo2Moles=CREW_CARBON_DIOXIDE_OUTPUT_KG_PER_DAY/86400/0.04401*dt;
  assert.ok(Math.abs(oxygenMolesUsed-expectedOxygenMoles)<1e-12,'oxygen loss follows the nominal daily mass rate');
  assert.ok(Math.abs(co2MolesProduced-expectedCo2Moles)<1e-12,'exhaled carbon dioxide follows the nominal daily mass rate');
  assert.ok(bridge.pressure<bridgePressure,'net exhaled gas moles slightly below consumed oxygen moles lower total pressure');
  assert.equal(cargo.oxygen,cargoOxygen,'unoccupied compartments do not consume crew oxygen');
  assert.equal(cargo.co2,cargoCo2,'unoccupied compartments do not emit crew carbon dioxide');
  assert.ok(bridge.oxygen>=0&&bridge.oxygen<=bridge.pressure,'oxygen remains bounded by total pressure');
  assert.ok(bridge.co2>=0&&bridge.oxygen+bridge.co2<=bridge.pressure,'tracked gases remain bounded by total pressure');
});

test('crew metabolism rejects an unknown compartment before mutating ship state',()=>{
  const layout=isolatedLayout(),state=createShipState(layout),before=cloneShipState(state);
  assert.throws(()=>stepShip(layout,state,SHIP_FIXED_STEP_SECONDS,'missing'),{name:'RangeError',message:'Crew compartment missing is unavailable'});
  assert.deepEqual(state,before,'invalid occupancy leaves the complete ship state unchanged');
});

test('existing fire supply uses strict oxygen, pressure and combustible-material thresholds',()=>{
  const room={pressure:.5,oxygen:.15,fuel:.5};
  assert.equal(hasFireSupply(room),true,'all three maintenance supplies begin above threshold');

  room.oxygen=FIRE_MAINTENANCE_THRESHOLDS.oxygen;
  assert.equal(hasFireSupply(room),false,'oxygen equality fails the strict maintenance check');
  room.oxygen=FIRE_MAINTENANCE_THRESHOLDS.oxygen+Number.EPSILON;
  assert.equal(hasFireSupply(room),true,'oxygen just above threshold passes');

  room.pressure=FIRE_MAINTENANCE_THRESHOLDS.pressure;
  assert.equal(hasFireSupply(room),false,'pressure equality fails the strict maintenance check');
  room.pressure=FIRE_MAINTENANCE_THRESHOLDS.pressure+Number.EPSILON;
  assert.equal(hasFireSupply(room),true,'pressure just above threshold passes');

  room.fuel=0;
  assert.equal(hasFireSupply(room),false,'empty combustible material cannot maintain fire');
  room.fuel=Number.MIN_VALUE;
  assert.equal(hasFireSupply(room),true,'any positive combustible material passes its strict check');
});

test('supplied fire consumes oxygen and combustible material while damaging ship structure',()=>{
  const layout=isolatedLayout(),state=createShipState(layout),room=state.rooms.get('bridge'),door=state.doors.get('bridge-cargo');
  assert.ok(room&&door);
  state.lifeSupportEnabled=false;room.fire=.5;
  const before={fire:room.fire,oxygen:room.oxygen,co2:room.co2,fuel:room.fuel,hull:room.hull,componentHealth:room.componentHealth,doorHealth:door.health};
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.ok(room.fire>before.fire,'a fire with oxygen, pressure and fuel grows');
  assert.ok(room.oxygen<before.oxygen,'active combustion consumes oxygen');
  assert.ok(room.co2>before.co2,'the fire proxy moves consumed oxygen into carbon dioxide');
  assert.ok(room.fuel<before.fuel,'active combustion consumes finite room fuel');
  assert.ok(room.hull<before.hull&&room.componentHealth<before.componentHealth,'active fire damages hull and room components');
  assert.ok(door.health<before.doorHealth,'active fire wears a closed bulkhead');
});

test('unsupported residual flames do not consume gas or damage ship structure',()=>{
  const cases=[
    {name:'vacuum',pressure:0,oxygen:0,co2:0,fuel:1},
    {name:'low oxygen',pressure:1,oxygen:FIRE_MAINTENANCE_THRESHOLDS.oxygen,co2:CO2_AMBIENT_PARTIAL_PRESSURE,fuel:1},
    {name:'low pressure',pressure:FIRE_MAINTENANCE_THRESHOLDS.pressure,oxygen:.12,co2:CO2_AMBIENT_PARTIAL_PRESSURE,fuel:1},
    {name:'exhausted fuel',pressure:1,oxygen:.21,co2:CO2_AMBIENT_PARTIAL_PRESSURE,fuel:0},
  ];
  for(const scenario of cases){
    const layout=isolatedLayout(),state=createShipState(layout),room=state.rooms.get('cargo'),door=state.doors.get('bridge-cargo');
    assert.ok(room&&door);
    state.lifeSupportEnabled=false;
    Object.assign(room,{pressure:scenario.pressure,oxygen:scenario.oxygen,co2:scenario.co2,fuel:scenario.fuel,fire:.8,hull:90,componentHealth:80});
    const before={oxygen:room.oxygen,co2:room.co2,fuel:room.fuel,hull:room.hull,componentHealth:room.componentHealth,doorHealth:door.health};
    stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
    assert.ok(room.fire<.8&&room.fire>0,`${scenario.name}: the extinguishing animation may decay residual flame`);
    assert.equal(room.oxygen,before.oxygen,`${scenario.name}: no-supply flame consumes no oxygen`);
    assert.equal(room.co2,before.co2,`${scenario.name}: no-supply flame creates no carbon dioxide`);
    assert.equal(room.fuel,before.fuel,`${scenario.name}: no-supply flame consumes no fuel`);
    assert.equal(room.hull,before.hull,`${scenario.name}: no-supply flame does not damage hull`);
    assert.equal(room.componentHealth,before.componentHealth,`${scenario.name}: no-supply flame does not damage equipment`);
    assert.equal(door.health,before.doorHealth,`${scenario.name}: no-supply flame does not damage a sealed bulkhead`);
  }
});

test('new fire ignition requires oxygen and combustible material strictly above their thresholds',()=>{
  const room={pressure:1,oxygen:FIRE_IGNITION_THRESHOLDS.oxygen,fuel:1};
  assert.equal(canIgniteFire(room),false,'oxygen equality does not permit a new fire');

  room.oxygen=FIRE_IGNITION_THRESHOLDS.oxygen+Number.EPSILON;
  assert.equal(canIgniteFire(room),true,'oxygen just above the threshold permits ignition when fuel is present');

  room.fuel=FIRE_IGNITION_THRESHOLDS.fuel;
  assert.equal(canIgniteFire(room),false,'no combustible material prevents ignition even with sufficient oxygen');
  room.fuel=Number.MIN_VALUE;
  assert.equal(canIgniteFire(room),true,'positive combustible material passes the strict fuel check');
});

test('crew breathable-atmosphere gate requires pressure and oxygen partial pressure strictly above threshold',()=>{
  const room={pressure:BREATHABLE_THRESHOLDS.pressure+0.01,oxygen:BREATHABLE_THRESHOLDS.oxygen+0.01};
  assert.equal(breathable(room),true,'both atmosphere measures above their limits are breathable');

  room.pressure=BREATHABLE_THRESHOLDS.pressure;
  assert.equal(breathable(room),false,'pressure equality is not breathable');
  room.pressure=BREATHABLE_THRESHOLDS.pressure+Number.EPSILON;
  assert.equal(breathable(room),true,'pressure just above its limit passes when oxygen is also sufficient');

  room.oxygen=BREATHABLE_THRESHOLDS.oxygen;
  assert.equal(breathable(room),false,'oxygen partial-pressure equality is not breathable');
  room.oxygen=BREATHABLE_THRESHOLDS.oxygen+Number.EPSILON;
  assert.equal(breathable(room),true,'oxygen partial pressure just above its limit passes when total pressure is sufficient');
  room.co2=BREATHABLE_THRESHOLDS.co2;
  assert.equal(breathable(room),false,'carbon dioxide equality at the simulator limit is unsafe');
  room.co2=BREATHABLE_THRESHOLDS.co2-Number.EPSILON;
  assert.equal(breathable(room),true,'carbon dioxide just below the simulator limit passes');
});

test('powered life support scrubs carbon dioxide while disabled support does not',()=>{
  const layout=isolatedLayout();
  layout.rooms[0].component='life-support';layout.rooms[1].component='reactor';
  const state=createShipState(layout),bridge=state.rooms.get('bridge');
  bridge.co2=BREATHABLE_THRESHOLDS.co2*1.5;
  const initial=bridge.co2,initialPressure=bridge.pressure;
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.ok(bridge.co2<initial,'powered local life support removes carbon dioxide');
  assert.ok(Math.abs((initialPressure-bridge.pressure)-(initial-bridge.co2))<1e-12,
    'scrubbed carbon-dioxide moles leave the room total pressure');

  state.lifeSupportEnabled=false;
  bridge.co2=CO2_AMBIENT_PARTIAL_PRESSURE+Number.EPSILON;
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.ok(bridge.co2>=CO2_AMBIENT_PARTIAL_PRESSURE,'scrubbing never pushes the room below ambient carbon dioxide');
  bridge.co2=BREATHABLE_THRESHOLDS.co2*1.5;
  const disabledHigh=bridge.co2;
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.equal(bridge.co2,disabledHigh,'disabled life support does not scrub carbon dioxide');
});

test('equal-pressure open bulkheads mix and conserve volume-weighted carbon dioxide',()=>{
  const layout=isolatedLayout(),state=createShipState(layout);
  state.lifeSupportEnabled=false;
  const bridge=state.rooms.get('bridge'),cargo=state.rooms.get('cargo');
  bridge.co2=0.02;cargo.co2=0;
  const before=bridge.co2*4+cargo.co2*4;
  state.doors.get('bridge-cargo').open=true;
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.ok(bridge.co2<0.02&&cargo.co2>0,'open equal-pressure rooms exchange carbon dioxide');
  assert.ok(Math.abs(bridge.co2*4+cargo.co2*4-before)<1e-12,'carbon-dioxide partial-pressure inventory is conserved');
});

test('ship solver rejects oversized steps before changing simulation state',()=>{
  const layout=isolatedLayout(),state=createShipState(layout),before=cloneShipState(state);
  assert.throws(()=>stepShip(layout,state,SHIP_FIXED_STEP_SECONDS+Number.EPSILON),{
    name:'RangeError',message:/fixed 50 ms solver step/,
  });
  assert.deepEqual(state,before,'rejected timesteps leave all ship state untouched');
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
  assert.equal(state.elapsed,SHIP_FIXED_STEP_SECONDS,'the exact solver step remains valid');
});

test('zero-duration ship steps do not ignite accumulated spread or mutate state',()=>{
  const layout=isolatedLayout(),state=createShipState(layout);
  state.lifeSupportEnabled=false;
  state.rooms.get('cargo').spread=FIRE_SPREAD_IGNITION_THRESHOLD+1;
  const before=cloneShipState(state);
  stepShip(layout,state,0);
  assert.deepEqual(state,before,'a zero-duration step cannot advance fire spread, atmosphere or other simulation state');
});

test('ship solver rejects compartments without a finite positive footprint before mutation',()=>{
  const layout=isolatedLayout(),state=createShipState(layout),before=cloneShipState(state);
  layout.rooms[1].width=0;
  assert.throws(()=>stepShip(layout,state,SHIP_FIXED_STEP_SECONDS),{
    name:'RangeError',message:/finite positive volume/,
  });
  assert.deepEqual(state,before,'invalid room geometry cannot partially advance the solver');
});

test('ship solver rejects room or bulkhead state that does not match its layout before mutation',()=>{
  const cases=[
    {label:'missing room',message:'Ship room state does not match the current layout',mutate:state=>state.rooms.delete('cargo')},
    {label:'extra room',message:'Ship room state does not match the current layout',mutate:state=>state.rooms.set('unexpected',{...state.rooms.get('cargo')})},
    {label:'missing bulkhead',message:'Ship bulkhead state does not match the current layout',mutate:state=>state.doors.delete('bridge-cargo')},
    {label:'extra bulkhead',message:'Ship bulkhead state does not match the current layout',mutate:state=>state.doors.set('unexpected',{open:false,health:100})},
  ];
  for(const {label,message,mutate} of cases){
    const layout=isolatedLayout(),state=createShipState(layout);
    mutate(state);
    const before=cloneShipState(state);
    assert.throws(()=>stepShip(layout,state,SHIP_FIXED_STEP_SECONDS),{name:'RangeError',message},label);
    assert.deepEqual(state,before,`${label} cannot partially advance ship state`);
  }
});

test('ship solver rejects corrupt runtime values before mutating any simulation state',()=>{
  const cases=[
    {label:'non-finite room pressure',mutate:state=>{state.rooms.get('cargo').pressure=NaN;},message:/pressure must be finite/},
    {label:'non-finite oxygen',mutate:state=>{state.rooms.get('cargo').oxygen=Infinity;},message:/oxygen must be finite/},
    {label:'non-finite carbon dioxide',mutate:state=>{state.rooms.get('cargo').co2=NaN;},message:/carbon dioxide must be finite/},
    {label:'invalid room damage',mutate:state=>{state.rooms.get('cargo').componentHealth=Infinity;},message:/component health must be finite/},
    {label:'unsealed zero-integrity hull',mutate:state=>{state.rooms.get('cargo').hull=0;},message:/zero-integrity hull must be breached/},
    {label:'negative fire spread exposure',mutate:state=>{state.rooms.get('cargo').spread=-1;},message:/fire spread must be finite and between/},
    {label:'invalid bulkhead integrity',mutate:state=>{state.doors.get('bridge-cargo').health=NaN;},message:/integrity must be finite/},
    {label:'invalid throttle',mutate:state=>{state.throttle=1.1;},message:/Throttle must be finite/},
  ];
  for(const scenario of cases){
    const layout=isolatedLayout(),state=createShipState(layout);
    scenario.mutate(state);
    const before=cloneShipState(state);
    assert.throws(()=>stepShip(layout,state,SHIP_FIXED_STEP_SECONDS),scenario.message,scenario.label);
    assert.deepEqual(state,before,`${scenario.label} is rejected before elapsed time, atmosphere or systems change`);
  }
});

test('multi-door atmosphere exchange is independent of door order and conserves gas, oxygen and carbon dioxide',()=>{
  const rooms=[
    {id:'source',name:'Source',x:-2,z:0,width:2,depth:2,color:0,component:'storage'},
    {id:'junction',name:'Junction',x:0,z:0,width:2,depth:2,color:0,component:'console'},
    {id:'sink',name:'Sink',x:2,z:0,width:2,depth:2,color:0,component:'storage'},
  ];
  const doors=[
    {id:'source-junction',a:'source',b:'junction',x:-1,z:0,axis:'x'},
    {id:'junction-sink',a:'junction',b:'sink',x:1,z:0,axis:'x'},
  ];
  const makeLayout=orderedDoors=>({version:2,seed:'simultaneous-door-flow',width:6,length:2,
    crewSpawn:{roomId:'source',x:-2,z:0},rooms,doors:orderedDoors});
  const run=orderedDoors=>{
    const layout=makeLayout(orderedDoors),state=createShipState(layout);
    state.lifeSupportEnabled=false;
    state.rooms.get('source').oxygen=.21;
    state.rooms.get('junction').oxygen=0;
    state.rooms.get('sink').oxygen=0;
    state.rooms.get('source').co2=.006;
    state.rooms.get('junction').co2=.001;
    state.rooms.get('sink').co2=.0002;
    for(const door of state.doors.values())door.open=true;
    stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
    return state;
  };
  const forward=run(doors),reversed=run([...doors].reverse());
  for(const room of rooms){
    const a=forward.rooms.get(room.id),b=reversed.rooms.get(room.id);
    assert.ok(a&&b);
    assert.ok(Math.abs(a.pressure-b.pressure)<1e-12,`${room.id} pressure is independent of door order`);
    assert.ok(Math.abs(a.oxygen-b.oxygen)<1e-12,`${room.id} oxygen is independent of door order`);
    assert.ok(Math.abs(a.co2-b.co2)<1e-12,`${room.id} carbon dioxide is independent of door order`);
    assert.ok(a.oxygen>=0&&a.oxygen<=a.pressure,`${room.id} oxygen remains within total pressure`);
    assert.ok(a.co2>=0&&a.oxygen+a.co2<=a.pressure,`${room.id} tracked gases remain within total pressure`);
  }
  const totalPressure=[...forward.rooms.values()].reduce((sum,room)=>sum+room.pressure,0);
  const totalOxygen=[...forward.rooms.values()].reduce((sum,room)=>sum+room.oxygen,0);
  const totalCo2=[...forward.rooms.values()].reduce((sum,room)=>sum+room.co2,0);
  assert.ok(Math.abs(totalPressure-3)<1e-12,'open-door transfer conserves total compartment pressure');
  assert.ok(Math.abs(totalOxygen-.21)<1e-12,'open-door mixing conserves oxygen partial pressure');
  assert.ok(Math.abs(totalCo2-.0072)<1e-12,'open-door mixing conserves carbon-dioxide partial pressure');
});

test('open bulkheads conserve volume-weighted gas and oxygen in unequal compartments',()=>{
  const rooms=[
    {id:'small',name:'Small',x:0,z:0,width:1,depth:1,color:0,component:'storage'},
    {id:'medium',name:'Medium',x:1,z:0,width:2,depth:1,color:0,component:'console'},
    {id:'large',name:'Large',x:3.5,z:0,width:3,depth:1,color:0,component:'storage'},
  ];
  const doors=[
    {id:'small-medium',a:'small',b:'medium',x:.5,z:0,axis:'x'},
    {id:'medium-large',a:'medium',b:'large',x:2.5,z:0,axis:'x'},
  ];
  const makeLayout=orderedDoors=>({version:2,seed:'unequal-compartment-atmosphere',width:7,length:1,
    crewSpawn:{roomId:'small',x:0,z:0},rooms,doors:orderedDoors});
  const run=orderedDoors=>{
    const layout=makeLayout(orderedDoors),state=createShipState(layout);
    state.lifeSupportEnabled=false;
    for(const [id,pressure,oxygen,co2] of [['small',1,.21,.002],['medium',.5,.1,.001],['large',.2,.02,.0004]]){
      const room=state.rooms.get(id);assert.ok(room);
      room.pressure=pressure;room.oxygen=oxygen;room.co2=co2;
    }
    for(const door of state.doors.values())door.open=true;
    const initialGas=[...state.rooms].reduce((sum,[id,room])=>sum+room.pressure*rooms.find(spec=>spec.id===id).width*rooms.find(spec=>spec.id===id).depth,0);
    const initialOxygen=[...state.rooms].reduce((sum,[id,room])=>sum+room.oxygen*rooms.find(spec=>spec.id===id).width*rooms.find(spec=>spec.id===id).depth,0);
    const initialCo2=[...state.rooms].reduce((sum,[id,room])=>sum+room.co2*rooms.find(spec=>spec.id===id).width*rooms.find(spec=>spec.id===id).depth,0);
    stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);
    return {state,initialGas,initialOxygen,initialCo2};
  };
  const forward=run(doors),reversed=run([...doors].reverse());
  const weighted=(state,field)=>[...state.rooms].reduce((sum,[id,room])=>{
    const spec=rooms.find(candidate=>candidate.id===id);
    return sum+room[field]*spec.width*spec.depth;
  },0);
  for(const spec of rooms){
    const a=forward.state.rooms.get(spec.id),b=reversed.state.rooms.get(spec.id);
    assert.ok(a&&b);
    assert.ok(Math.abs(a.pressure-b.pressure)<1e-12,`${spec.id} pressure is independent of door order`);
    assert.ok(Math.abs(a.oxygen-b.oxygen)<1e-12,`${spec.id} oxygen is independent of door order`);
    assert.ok(Math.abs(a.co2-b.co2)<1e-12,`${spec.id} carbon dioxide is independent of door order`);
    assert.ok(a.oxygen>=0&&a.oxygen<=a.pressure,`${spec.id} oxygen remains bounded by total pressure`);
    assert.ok(a.co2>=0&&a.oxygen+a.co2<=a.pressure,`${spec.id} tracked gases remain within total pressure`);
  }
  assert.ok(Math.abs(weighted(forward.state,'pressure')-forward.initialGas)<1e-12,
    'open-door flow conserves pressure-volume across differently sized compartments');
  assert.ok(Math.abs(weighted(forward.state,'oxygen')-forward.initialOxygen)<1e-12,
    'open-door flow conserves oxygen partial-pressure-volume across differently sized compartments');
  assert.ok(Math.abs(weighted(forward.state,'co2')-forward.initialCo2)<1e-12,
    'open-door flow conserves carbon-dioxide partial-pressure-volume across differently sized compartments');
  assert.ok(forward.state.rooms.get('small').pressure<1&&forward.state.rooms.get('large').pressure>.2,
    'pressure flows from the small high-pressure room through the network into the larger low-pressure room');
});

test('seeded procedural layouts keep every compartment reachable and each generated doorway walkable',()=>{
  for(let index=0;index<128;index++){
    const layout=generateShip(`layout-contract-${index}`),bridge=layout.rooms.find(room=>room.name==='Bridge');
    assert.ok(bridge,`layout ${index} has a bridge`);
    assert.equal(layout.crewSpawn.roomId,bridge.id,`layout ${index} spawns the crew on the bridge`);
    const openDoors=new Map(layout.doors.map(door=>[door.id,{open:true,health:100}]));
    for(const room of layout.rooms){
      const route=compartmentRoute(layout,openDoors,bridge.id,room.id);
      assert.ok(route?.includes(room.id),`layout ${index} can route from the bridge to ${room.name}`);
    }
    for(const door of layout.doors){
      assert.equal(canWalk(layout,openDoors,door.x,door.z),true,`layout ${index} doorway ${door.id} admits the crew capsule`);
    }
  }
});

test('route guidance chooses a clear bypass and respects closed or failed-open bulkheads',()=>{
  const layout={version:2,seed:'hazard-filter-route',width:8,length:2,
    crewSpawn:{roomId:'bridge',x:0,z:0},
    rooms:[
      {id:'bridge',name:'Bridge',x:0,z:0,width:2,depth:2,color:0,component:'console'},
      {id:'reactor',name:'Reactor',x:2,z:0,width:2,depth:2,color:0,component:'reactor'},
      {id:'bypass',name:'Bypass',x:4,z:0,width:2,depth:2,color:0,component:'storage'},
      {id:'destination',name:'Destination',x:6,z:0,width:2,depth:2,color:0,component:'console'},
    ],
    doors:[
      {id:'bridge-reactor',a:'bridge',b:'reactor',x:1,z:0,axis:'x'},
      {id:'reactor-destination',a:'reactor',b:'destination',x:3,z:0,axis:'x'},
      {id:'bridge-bypass',a:'bridge',b:'bypass',x:2,z:0,axis:'x'},
      {id:'bypass-destination',a:'bypass',b:'destination',x:5,z:0,axis:'x'},
    ]};
  const doors=new Map(layout.doors.map(door=>[door.id,{open:true,health:100}]));
  assert.deepEqual(compartmentRoute(layout,doors,'bridge','destination'),
    ['bridge','reactor','destination'],'without a filter, stable door order chooses the shortest path');
  assert.deepEqual(compartmentRoute(layout,doors,'bridge','destination',new Set(['reactor'])),
    ['bridge','bypass','destination'],'excluding a hazardous intermediate room finds the alternate open route');
  assert.equal(compartmentRoute(layout,doors,'bridge','destination',new Set(['reactor','bypass'])),undefined,
    'the filter reports no route when every intermediate compartment is excluded');
  doors.get('bridge-bypass').open=false;
  assert.equal(compartmentRoute(layout,doors,'bridge','destination',new Set(['reactor'])),undefined,
    'a closed healthy bulkhead cannot be treated as an available detour');
  doors.get('bridge-bypass').health=0;
  assert.deepEqual(compartmentRoute(layout,doors,'bridge','destination',new Set(['reactor'])),
    ['bridge','bypass','destination'],'a failed-open bulkhead remains a real atmosphere-connected route');
});

test('procedural ship seeds reproduce exact room geometry and place doors on shared wall edges',()=>{
  const seed='procedural-layout-contract-20261023',layout=generateShip(seed);
  assert.deepEqual(generateShip(seed),layout,'rebuilding an applied seed preserves all room, door and spawn data');
  const other=generateShip('procedural-layout-contract-alt-20261023');
  assert.ok(layout.width!==other.width||layout.length!==other.length
    ||layout.rooms.some((room,index)=>room.name!==other.rooms[index]?.name),
  'changing the seed changes generated dimensions or room assignments');
  assert.equal(layout.version,2);
  assert.equal(layout.rooms.length,9);
  assert.equal(new Set(layout.rooms.map(room=>room.id)).size,layout.rooms.length);
  assert.equal(new Set(layout.rooms.map(room=>room.name)).size,layout.rooms.length);
  assert.deepEqual(layout.rooms.map(room=>room.name).sort(),[
    'Bridge','Cargo hold','Crew quarters','Engineering','Life support','Med bay','Reactor','Sensor bay','Transit hub',
  ].sort());
  const rooms=new Map(layout.rooms.map(room=>[room.id,room]));
  assert.equal(new Set(layout.doors.map(door=>door.id)).size,layout.doors.length);
  for(const room of layout.rooms){
    assert.ok(room.x-room.width/2>=-layout.width/2-1e-9&&room.x+room.width/2<=layout.width/2+1e-9,
      `${room.name} remains within the generated hull width`);
    assert.ok(room.z-room.depth/2>=-layout.length/2-1e-9&&room.z+room.depth/2<=layout.length/2+1e-9,
      `${room.name} remains within the generated hull length`);
  }
  for(const door of layout.doors){
    const a=rooms.get(door.a),b=rooms.get(door.b);
    assert.ok(a&&b&&a.id!==b.id,`${door.id} connects two generated compartments`);
    if(door.axis==='x'){
      assert.ok(Math.abs(a.z-b.z)<1e-9,`${door.id} joins rooms in one row`);
      assert.ok(Math.abs(Math.abs(a.x-b.x)-(a.width+b.width)/2)<1e-9,`${door.id} lies between adjacent room edges`);
      assert.ok(Math.abs(door.x-(a.x+b.x)/2)<1e-9,`${door.id} is centered on the shared X wall`);
      assert.ok(Math.abs(door.z-a.z)<=Math.min(a.depth,b.depth)/2+1e-9,`${door.id} fits the shared wall span`);
    }else{
      assert.equal(door.axis,'z');
      assert.ok(Math.abs(a.x-b.x)<1e-9,`${door.id} joins rooms in one column`);
      assert.ok(Math.abs(Math.abs(a.z-b.z)-(a.depth+b.depth)/2)<1e-9,`${door.id} lies between adjacent room edges`);
      assert.ok(Math.abs(door.z-(a.z+b.z)/2)<1e-9,`${door.id} is centered on the shared Z wall`);
      assert.ok(Math.abs(door.x-a.x)<=Math.min(a.width,b.width)/2+1e-9,`${door.id} fits the shared wall span`);
    }
  }
});

test('controlled vent extinguishes an isolated fire while a closed bulkhead preserves the adjacent atmosphere',()=>{
  const layout=isolatedLayout(),state=createShipState(layout);
  const cargo=state.rooms.get('cargo'),bridge=state.rooms.get('bridge'),door=state.doors.get('bridge-cargo');
  assert.ok(cargo&&bridge&&door);
  cargo.co2=.02;cargo.vent=true;cargo.fire=.35;state.lifeSupportEnabled=false;

  for(let step=0;step<400&&(cargo.fire>0||cargo.pressure*101.3>5.1);step++)stepShip(layout,state,.05);

  assert.equal(cargo.fire,0,'the sustained low-pressure state removes fire supply and the fire decays to zero');
  assert.ok(cargo.pressure*101.3<=5.1,'the controlled vent reaches the drill depressurization threshold');
  assert.equal(door.open,false);
  assert.ok(door.health>0,'the sealed bulkhead remains intact');
  assert.equal(bridge.pressure,1,'gas loss remains in the vented compartment');
  assert.equal(bridge.oxygen,.21,'oxygen partial pressure in the adjacent compartment is preserved');
  assert.ok(cargo.co2<.02,'the vent leaks carbon dioxide along with pressure and oxygen');
  assert.equal(bridge.fire,0,'fire does not cross the intact closed bulkhead');
});

test('a failed-closed bulkhead connects a vented fire compartment to the neighboring atmosphere',()=>{
  const run=doorHealth=>{
    const layout=isolatedLayout(),state=createShipState(layout);
    const bridge=state.rooms.get('bridge'),cargo=state.rooms.get('cargo'),door=state.doors.get('bridge-cargo');
    assert.ok(bridge&&cargo&&door);
    state.lifeSupportEnabled=false;cargo.vent=true;cargo.fire=.35;door.open=false;door.health=doorHealth;
    let steps=0;
    while(cargo.fire>0&&steps<400){stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);steps++;}
    return {bridge,cargo,door,steps};
  };
  const isolated=run(100),failedOpen=run(0);

  assert.equal(isolated.cargo.fire,0,'venting still extinguishes fire behind an intact closed bulkhead');
  assert.equal(isolated.bridge.pressure,1,'an intact closed bulkhead isolates neighboring pressure');
  assert.equal(isolated.bridge.oxygen,.21,'an intact closed bulkhead isolates neighboring oxygen');
  assert.equal(failedOpen.door.open,false,'the failed bulkhead retains its closed command');
  assert.equal(failedOpen.door.health,0,'the connected state is caused by a failed-open bulkhead');
  assert.equal(failedOpen.cargo.fire,0,'a leaking neighbor only delays suppression; fire still extinguishes as the connected atmosphere is depleted');
  assert.ok(failedOpen.steps>isolated.steps,'the connected neighbor atmosphere sustains fire longer than the isolated cargo volume');
  assert.ok(failedOpen.bridge.pressure<1,'the failed-open bulkhead draws neighboring pressure into the vented fire compartment');
  assert.ok(failedOpen.bridge.oxygen<.21,'neighboring oxygen follows the pressure loss into the vented compartment');
  assert.ok(failedOpen.bridge.pressure>failedOpen.cargo.pressure,'the vent leaves the connected bridge at higher pressure than the fire room');
});

test('fire crossing the last closed-bulkhead integrity point spreads only until repair restores isolation',()=>{
  const layout=isolatedLayout(),state=createShipState(layout);
  const bridge=state.rooms.get('bridge'),cargo=state.rooms.get('cargo'),door=state.doors.get('bridge-cargo');
  assert.ok(bridge&&cargo&&door);
  state.lifeSupportEnabled=false;
  bridge.fire=.5;
  door.open=false;door.health=.01;

  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);

  assert.equal(door.health,0,'fire can fail the last remaining bulkhead integrity in a single fixed step');
  assert.equal(door.open,false,'failure retains the commanded closed state');
  assert.ok(cargo.spread>0,'the newly failed bulkhead exposes the adjacent compartment to hot-gas spread immediately');

  door.health=100;
  const isolatedOxygen=cargo.oxygen,isolatedPressure=cargo.pressure,spreadBeforeRepairStep=cargo.spread;
  const adjacentFireBeforeRepairStep=bridge.fire;
  stepShip(layout,state,SHIP_FIXED_STEP_SECONDS);

  assert.ok(Math.abs(door.health-(100-adjacentFireBeforeRepairStep*SHIP_FIXED_STEP_SECONDS*.7))<1e-12,
    'the repaired bulkhead remains intact while normal adjacent fire wear continues');
  assert.equal(door.open,false,'repair restores containment without changing the retained closed command');
  assert.equal(cargo.oxygen,isolatedOxygen,'repaired containment prevents further oxygen exchange from the burning compartment');
  assert.equal(cargo.pressure,isolatedPressure,'repaired containment prevents further pressure exchange');
  assert.ok(cargo.spread<spreadBeforeRepairStep,'fire spread exposure decays after repair instead of continuing across the sealed bulkhead');
  assert.equal(cargo.fire,0,'the neighboring compartment remains unignited after repair interrupts exposure');
});

test('spread ignition rechecks oxygen after later door transfers and venting',()=>{
  const layout={
    version:2,seed:'spread-oxygen-ordering',width:6,length:4,
    crewSpawn:{roomId:'donor',x:-2,z:0},
    rooms:[
      {id:'donor',name:'Donor',x:-2,z:0,width:2,depth:2,color:0,component:'storage'},
      {id:'hub',name:'Hub',x:0,z:0,width:2,depth:2,color:0,component:'console'},
      {id:'vacuum1',name:'Vacuum 1',x:2,z:0,width:2,depth:2,color:0,component:'storage'},
      {id:'vacuum2',name:'Vacuum 2',x:0,z:2,width:2,depth:2,color:0,component:'storage'},
    ],
    doors:[
      {id:'donor-hub',a:'donor',b:'hub',x:-1,z:0,axis:'x'},
      {id:'hub-vacuum1',a:'hub',b:'vacuum1',x:1,z:0,axis:'x'},
      {id:'hub-vacuum2',a:'hub',b:'vacuum2',x:0,z:1,axis:'z'},
    ],
  };
  for(const initialOxygen of [.10001,.21]){
    const state=createShipState(layout),donor=state.rooms.get('donor'),hub=state.rooms.get('hub');
    assert.ok(donor&&hub);
    state.lifeSupportEnabled=false;
    for(const door of state.doors.values())door.open=true;
    for(const room of [donor,hub]){room.pressure=initialOxygen/.21;room.oxygen=initialOxygen;}
    for(const id of ['vacuum1','vacuum2']){
      const room=state.rooms.get(id);
      assert.ok(room);
      room.pressure=0;room.oxygen=0;
    }
    donor.fire=1;hub.spread=6.99;hub.vent=true;
    assert.equal(canIgniteFire(hub),true,'the hub can accumulate exposure at the first door');

    stepShip(layout,state,.05);

    if(initialOxygen===.10001){
      assert.ok(Math.abs(hub.oxygen-initialOxygen*.92*.9625)<1e-12,'simultaneous open-door transfers and the vent remove oxygen after exposure accumulates');
      assert.ok(hub.oxygen<.1,'final oxygen no longer meets ignition requirements');
      assert.ok(hub.spread>7,'exposure crossed the ignition threshold before oxygen was lost');
      assert.equal(hub.fire,0,'insufficient final oxygen prevents ignition');
      assert.equal(hub.componentHealth,100,'prevented ignition causes no component damage');
      assert.equal(hub.hull,100,'prevented ignition causes no hull damage');
      assert.equal(hub.fuel,1,'prevented ignition consumes no combustible material');
    }else{
      assert.ok(hub.oxygen>.1,'the positive control retains sufficient oxygen');
      assert.ok(hub.fire>0,'a supplied atmosphere still ignites from accumulated exposure');
      assert.equal(hub.spread,0,'successful ignition consumes the accumulated exposure');
      assert.ok(hub.componentHealth<100&&hub.hull<100,'the positive-control fire applies damage');
    }
  }
});

test('component and hull repairs stay independent, and hull repair seals only at 75 percent',()=>{
  const state=createShipState(isolatedLayout()),room=state.rooms.get('cargo');
  assert.ok(room);
  room.componentHealth=40;room.hull=0;room.breach=true;

  assert.equal(repairComponent(room),true);
  assert.equal(room.componentHealth,65);
  assert.equal(room.hull,0);
  assert.equal(room.breach,true,'component repair never seals a hull breach');

  assert.equal(repairHull(room),true);
  assert.equal(room.hull,25);
  assert.equal(room.breach,true);
  assert.equal(repairHull(room),true);
  assert.equal(room.hull,50);
  assert.equal(room.breach,true,'a repaired but sub-threshold hull remains breached');
  assert.equal(repairHull(room),true);
  assert.equal(room.hull,75);
  assert.equal(room.breach,false,'the breach seals once hull integrity reaches the documented threshold');

  room.componentHealth=90;
  assert.equal(repairComponent(room),true);
  assert.equal(room.componentHealth,100,'component repair caps at full health');
  assert.equal(repairHull(room),true);
  assert.equal(room.hull,100,'hull repair caps at full integrity');
  assert.equal(repairComponent(room),false,'a full component reports no change');
  assert.equal(repairHull(room),false,'a full, sealed hull reports no change');
});

test('component and hull repairs preserve active fire and compartment atmosphere',()=>{
  const state=createShipState(isolatedLayout()),room=state.rooms.get('cargo');
  assert.ok(room);
  room.componentHealth=40;room.hull=0;room.breach=true;
  room.fire=.42;room.spread=.31;room.pressure=.18;room.oxygen=.025;room.vent=true;
  const environment=()=>({fire:room.fire,spread:room.spread,pressure:room.pressure,oxygen:room.oxygen,vent:room.vent});
  const before=environment();

  assert.equal(repairComponent(room),true);
  assert.deepEqual(environment(),before,'component maintenance does not extinguish fire, refill air, or change vent state');
  assert.equal(repairHull(room),true);
  assert.equal(room.breach,true,'sub-threshold hull maintenance leaves the breach open');
  assert.deepEqual(environment(),before,'partial hull maintenance preserves the active leak and atmosphere');
  assert.equal(repairHull(room),true);
  assert.equal(repairHull(room),true);
  assert.equal(room.breach,false,'hull maintenance seals the breach only at the existing threshold');
  assert.deepEqual(environment(),before,'sealing the hull does not instantaneously change stored fire or atmosphere');
});

test('component and hull repair reject invalid integrity without claiming success or mutating the room',()=>{
  const state=createShipState(isolatedLayout()),room=state.rooms.get('cargo');
  assert.ok(room);
  for(const invalid of [-1,100.001,NaN,Infinity,-Infinity]){
    room.componentHealth=invalid;
    const beforeComponent={...room};
    assert.throws(()=>repairComponent(room),/Component integrity must be finite and between 0 and 100/);
    assert.deepEqual(room,beforeComponent,'invalid component integrity remains unchanged after rejected repair');

    room.componentHealth=65;
    room.hull=invalid;
    const beforeHull={...room};
    assert.throws(()=>repairHull(room),/Hull integrity must be finite and between 0 and 100/);
    assert.deepEqual(room,beforeHull,'invalid hull integrity and breach state remain unchanged after rejected repair');
  }
});

test('a vented compartment repressurizes only after vent closure and repaired powered life support',()=>{
  const base=isolatedLayout(),layout={...base,rooms:[
    ...base.rooms,
    {id:'reactor',name:'Reactor',x:0,z:2,width:2,depth:2,color:0,component:'reactor'},
    {id:'life-support',name:'Life support',x:2,z:2,width:2,depth:2,color:0,component:'life-support'},
  ],width:4,length:4,doors:[
    ...base.doors,
    {id:'bridge-reactor',a:'bridge',b:'reactor',x:0,z:1,axis:'z'},
    {id:'bridge-life-support',a:'bridge',b:'life-support',x:1,z:1,axis:'z'},
  ]};
  const state=createShipState(layout),cargo=state.rooms.get('cargo'),reactor=state.rooms.get('reactor'),rack=state.rooms.get('life-support');
  assert.ok(cargo&&reactor&&rack);
  cargo.pressure=.04;cargo.oxygen=.0084;cargo.fire=0;cargo.vent=true;
  for(let step=0;step<50;step++)stepShip(layout,state,.05);
  assert.ok(cargo.pressure<.04,'an open vent continues removing atmosphere while life support is switched on');

  cargo.vent=false;reactor.componentHealth=0;rack.componentHealth=0;
  const closedPressure=cargo.pressure,closedOxygen=cargo.oxygen;
  state.lifeSupportEnabled=false;
  for(let step=0;step<20;step++)stepShip(layout,state,.05);
  assert.equal(cargo.pressure,closedPressure,'disabled life support does not recover pressure');
  assert.equal(cargo.oxygen,closedOxygen,'disabled life support does not recover oxygen');

  state.lifeSupportEnabled=true;
  for(let step=0;step<20;step++)stepShip(layout,state,.05);
  assert.equal(cargo.pressure,closedPressure,'the switch alone cannot overcome failed reactor and life-support components');
  assert.equal(cargo.oxygen,closedOxygen);
  assert.equal(repairComponent(reactor),true);
  assert.equal(repairComponent(rack),true);

  let steps=0;
  while(!breathable(cargo)&&steps<4000){stepShip(layout,state,.05);steps++;}
  assert.ok(steps<4000,'repaired powered life support restores a breathable atmosphere');
  assert.ok(cargo.pressure>BREATHABLE_THRESHOLDS.pressure);
  assert.ok(cargo.oxygen>BREATHABLE_THRESHOLDS.oxygen);
  assert.ok(cargo.oxygen<=cargo.pressure,'oxygen remains a partial pressure bounded by total pressure');
});

test('fire suppression does not recover atmosphere through an unrepaired hull breach',()=>{
  const base=isolatedLayout(),layout={...base,rooms:[
    ...base.rooms,
    {id:'reactor',name:'Reactor',x:0,z:2,width:2,depth:2,color:0,component:'reactor'},
    {id:'life-support',name:'Life support',x:2,z:2,width:2,depth:2,color:0,component:'life-support'},
  ],width:4,length:4,doors:[
    ...base.doors,
    {id:'bridge-reactor',a:'bridge',b:'reactor',x:0,z:1,axis:'z'},
    {id:'bridge-life-support',a:'bridge',b:'life-support',x:1,z:1,axis:'z'},
  ]};
  const state=createShipState(layout),cargo=state.rooms.get('cargo'),bridge=state.rooms.get('bridge');
  assert.ok(cargo&&bridge);
  cargo.vent=true;cargo.fire=.35;cargo.hull=51;cargo.breach=true;
  state.lifeSupportEnabled=false;

  for(let step=0;step<400&&(cargo.fire>0||cargo.pressure*101.3>5.1);step++)stepShip(layout,state,.05);
  assert.equal(cargo.fire,0,'controlled depressurization extinguishes the fire');
  assert.ok(cargo.pressure*101.3<=5.1,'the compartment reaches the depressurization target');
  assert.equal(cargo.breach,true,'fire suppression leaves the damaged hull breached');
  assert.equal(bridge.pressure,1,'the sealed bulkhead protects the adjacent compartment');
  assert.equal(bridge.oxygen,.21);

  cargo.vent=false;state.lifeSupportEnabled=true;
  const unsealedPressure=cargo.pressure,unsealedOxygen=cargo.oxygen;
  for(let step=0;step<20;step++)stepShip(layout,state,.05);
  assert.ok(cargo.pressure<unsealedPressure,'closing the vent does not stop pressure loss through the breach');
  assert.ok(cargo.oxygen<unsealedOxygen,'closing the vent does not stop oxygen loss through the breach');
  assert.equal(cargo.breach,true,'powered life support cannot restore an unsealed compartment');

  assert.equal(repairHull(cargo),true,'hull maintenance repairs and seals the breach at the 75% threshold');
  assert.equal(cargo.breach,false);
  const sealedPressure=cargo.pressure,sealedOxygen=cargo.oxygen;
  for(let step=0;step<2000&&cargo.pressure<=sealedPressure;step++)stepShip(layout,state,.05);
  assert.ok(cargo.pressure>sealedPressure,'powered life support restores pressure after the hull is sealed');
  assert.ok(cargo.oxygen>sealedOxygen,'powered life support restores oxygen after the hull is sealed');
  assert.equal(cargo.fire,0,'repressurization does not reignite the extinguished fire');
  assert.equal(bridge.pressure,1,'atmosphere recovery stays contained by the closed bulkhead');
});

test('containment drill records the vent-pressure milestone and keeps it after atmosphere recovery',()=>{
  const layout=generateShip('drill-pressure-milestone');
  const {state,roomId}=createContainmentDrill(layout),drill={roomId,depressurized:false};
  const cargo=state.rooms.get(roomId);
  assert.ok(cargo);
  assert.equal(layout.rooms.find(room=>room.id===roomId)?.name,'Cargo hold');
  assert.equal(containmentDrillObjectives(layout,state,drill).complete,false);
  assert.equal(containmentDrillDepressurized(state,drill),false,'nominal pressure does not meet the milestone');

  cargo.vent=true;
  cargo.pressure=5/101.3;
  assert.equal(containmentDrillDepressurized(state,drill),true,'the threshold is expressed in kPa');
  drill.depressurized=containmentDrillDepressurized(state,drill);

  cargo.vent=false; cargo.pressure=1; cargo.oxygen=.21; cargo.fire=0;
  cargo.componentHealth=100; cargo.hull=100; cargo.breach=false;
  for(const door of layout.doors.filter(candidate=>candidate.a===roomId||candidate.b===roomId)){
    const doorState=state.doors.get(door.id);
    assert.ok(doorState);
    doorState.open=false; doorState.health=100;
  }
  const recovered=containmentDrillObjectives(layout,state,drill);
  assert.equal(recovered.depressurized,true,'the demonstrated pressure milestone survives repressurization');
  assert.equal(recovered.complete,true,'all current recovery conditions can be restored after the historical milestone');

  const connectedDoor=layout.doors.find(candidate=>candidate.a===roomId||candidate.b===roomId);
  assert.ok(connectedDoor);
  const reopenedDoor=state.doors.get(connectedDoor.id);
  assert.ok(reopenedDoor);
  reopenedDoor.open=true;
  const reopened=containmentDrillObjectives(layout,state,drill);
  assert.equal(reopened.depressurized,true);
  assert.equal(reopened.isolated,false,'the live bulkhead condition can revoke completion without erasing the demonstration');
  assert.equal(reopened.complete,false);
});

test('a failed closed-command bulkhead leaks atmosphere until repaired, then remains sealed',()=>{
  const layout=isolatedLayout(),failed=createShipState(layout),control=createShipState(layout);
  const failedBridge=failed.rooms.get('bridge'),failedCargo=failed.rooms.get('cargo'),failedDoor=failed.doors.get('bridge-cargo');
  const controlBridge=control.rooms.get('bridge'),controlCargo=control.rooms.get('cargo'),controlDoor=control.doors.get('bridge-cargo');
  assert.ok(failedBridge&&failedCargo&&failedDoor&&controlBridge&&controlCargo&&controlDoor);
  failedBridge.pressure=controlBridge.pressure=1;
  failedBridge.oxygen=controlBridge.oxygen=.21;
  failedCargo.pressure=controlCargo.pressure=.04;
  failedCargo.oxygen=controlCargo.oxygen=.0084;
  failedDoor.open=false;failedDoor.health=0;
  controlDoor.open=true;controlDoor.health=100;
  failed.lifeSupportEnabled=control.lifeSupportEnabled=false;

  const initialPressure=failedBridge.pressure+failedCargo.pressure;
  const initialOxygen=failedBridge.oxygen+failedCargo.oxygen;
  stepShip(layout,failed,.05);
  stepShip(layout,control,.05);

  assert.equal(failedDoor.open,false,'the failed bulkhead retains its closed command');
  assert.equal(failedDoor.health,0);
  assert.deepEqual(failedBridge,{...controlBridge},'the failed closed-command door transports gas like an open door');
  assert.deepEqual(failedCargo,{...controlCargo});
  const equalVolumeTransfer=(1-.04)*SHIP_FIXED_STEP_SECONDS*.8;
  assert.ok(Math.abs(failedBridge.pressure-(1-equalVolumeTransfer))<1e-12,
    'the established per-step pressure response is retained when compartment volumes match');
  assert.ok(Math.abs(failedCargo.pressure-(.04+equalVolumeTransfer))<1e-12);
  assert.ok(failedBridge.pressure<1&&failedCargo.pressure>.04,'pressure crosses the failed-open bulkhead');
  assert.ok(failedBridge.oxygen<.21&&failedCargo.oxygen>.0084,'oxygen partial pressure crosses the failed-open bulkhead');
  assert.ok(Math.abs(failedBridge.pressure+failedCargo.pressure-initialPressure)<1e-12,'gas transfer conserves total pressure across equal-volume rooms');
  assert.ok(Math.abs(failedBridge.oxygen+failedCargo.oxygen-initialOxygen)<1e-12,'gas transfer conserves oxygen partial pressure');

  failedDoor.health=100;
  const repairedRooms=[...failed.rooms].map(([id,room])=>[id,{...room}]);
  stepShip(layout,failed,.05);
  assert.equal(failedDoor.open,false,'repair restores the retained closed command');
  assert.deepEqual([...failed.rooms],repairedRooms,'repaired closed bulkhead prevents further atmosphere transfer');
});
