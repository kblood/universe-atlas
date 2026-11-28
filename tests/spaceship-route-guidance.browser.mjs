import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import assert from 'node:assert/strict';
import {generateShip} from '../src/spaceship-lab/layout.ts';
import {createShipState} from '../src/spaceship-lab/simulation.ts';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/spaceship-lab.html';
const lock=await acquireGpuLock({owner:'SpaceshipLab route guidance UI regression',capture:true,timeoutMs:30000});
let browser;
const seed='route-guidance-ui-regression';
const layout=generateShip(seed);
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage();
  const url=new URL(base);url.searchParams.set('seed',seed);
  await page.goto(url.toString(),{waitUntil:'networkidle'});
  await page.locator('#notice').waitFor({state:'attached'});
  await page.locator('#pause').click();
  const loadCheckpoint=async(checkpoint,name)=>{
    await page.locator('#load-checkpoint-file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(checkpoint))});
    await page.waitForFunction(()=>/Checkpoint file (loaded|rejected)/.test(document.querySelector('#checkpoint-file-status').textContent));
    const status=await page.locator('#checkpoint-file-status').innerText();
    assert.match(status,/Checkpoint file loaded into the saved slot/,status);
    await page.locator('#restore-checkpoint').click();
  };

  const ship=createShipState(layout);
  for(const door of ship.doors.values())door.open=true;
  const checkpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...ship,rooms:[...ship.rooms].map(([id,room])=>({id,...room})),doors:[...ship.doors].map(([id,state])=>({id,...state}))},
    player:{x:layout.crewSpawn.x,z:layout.crewSpawn.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:layout.crewSpawn.roomId};
  await loadCheckpoint(checkpoint,'route-checkpoint.json');

  const destination=layout.rooms.find(room=>room.id!==layout.crewSpawn.roomId);
  assert.ok(destination,'generated ship provides a route destination distinct from the crew compartment');
  await page.locator('#deck-map button').filter({hasText:destination.name}).click();
  await page.locator('#set-route-destination').click();
  const openRoute=await page.locator('#compartment-route').innerText();
  assert.match(openRoute,/Compartment route \(crew → destination\):/,'open bulkheads show a current route');
  assert.ok(openRoute.includes(destination.name),'route identifies the pinned destination');

  await page.locator('#seal-all').click();
  const sealedRoute=await page.locator('#compartment-route').innerText();
  assert.match(sealedRoute,/No open-bulkhead route/,'sealing bulkheads synchronously removes stale route guidance');
  assert.ok(sealedRoute.includes(destination.name),'unreachable feedback retains the requested destination');

  await page.locator('#open-all').click();
  const restoredRoute=await page.locator('#compartment-route').innerText();
  assert.match(restoredRoute,/Compartment route \(crew → destination\):/,'reopening bulkheads synchronously recalculates the route without repinning');
  assert.ok(restoredRoute.includes(destination.name),'recalculated route retains the same destination');

  const bridge=layout.rooms.find(room=>room.name==='Bridge');
  const hub=layout.rooms.find(room=>room.name==='Transit hub');
  const engineering=layout.rooms.find(room=>room.name==='Engineering');
  assert.ok(bridge&&hub&&engineering,'the central spine provides start, hazardous intermediate and destination rooms');
  const hazardShip=createShipState(layout);
  for(const state of hazardShip.doors.values())state.open=false;
  for(const [a,b] of [[bridge.id,hub.id],[hub.id,engineering.id]]){
    const spec=layout.doors.find(door=>(door.a===a&&door.b===b)||(door.a===b&&door.b===a));
    assert.ok(spec,`central spine includes a bulkhead between ${a} and ${b}`);
    hazardShip.doors.get(spec.id).open=true;
  }
  const hazardousHub=hazardShip.rooms.get(hub.id);
  hazardousHub.fire=.5;hazardousHub.pressure=0;hazardousHub.oxygen=0;
  const hazardCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...hazardShip,rooms:[...hazardShip.rooms].map(([id,room])=>({id,...room})),doors:[...hazardShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:bridge.x,z:bridge.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:bridge.id};
  await loadCheckpoint(hazardCheckpoint,'hazard-route-checkpoint.json');
  const hazardFilter=page.locator('#avoid-hazardous-route-rooms');
  await hazardFilter.check();
  await page.locator('#deck-map button').filter({hasText:hub.name}).click();
  await page.locator('#set-route-destination').click();
  const hazardousEndpoint=await page.locator('#compartment-route').innerText();
  assert.match(hazardousEndpoint,/Bridge → Transit hub/,'the hazard filter keeps an unsafe destination reachable');
  assert.match(hazardousEndpoint,/Hazardous intermediate rooms excluded; start and destination remain allowed\./);
  assert.match(hazardousEndpoint,/Current hazards: Transit hub: fire, unsafe atmosphere/,
    'the route still discloses hazards when the destination itself is unsafe');

  await page.locator('#deck-map button').filter({hasText:engineering.name}).click();
  await page.locator('#set-route-destination').click();
  const excludedIntermediate=await page.locator('#compartment-route').innerText();
  assert.match(excludedIntermediate,/No open-bulkhead route meets the current hazard filter/,
    'the same unsafe room is excluded when it becomes an intermediate compartment');
  await hazardFilter.uncheck();
  const unfilteredRoute=await page.locator('#compartment-route').innerText();
  assert.match(unfilteredRoute,/Bridge → Transit hub → Engineering/,
    'disabling the filter restores the physical route through the hazardous room');
  assert.match(unfilteredRoute,/Current hazards: Transit hub: fire, unsafe atmosphere/);

  await page.locator('#deck-map button').filter({hasText:hub.name}).click();
  await page.locator('#extinguish').click();
  await page.locator('#extinguish').click();
  assert.match(await page.locator('#notice').innerText(),/Fire extinguished/,
    'the intermediate room fire can be extinguished without changing the pinned destination');
  await page.waitForFunction(()=>{
    const route=document.querySelector('#compartment-route')?.textContent??'';
    return route.includes('Current hazards: Transit hub: unsafe atmosphere')
      &&!route.includes('Current hazards: Transit hub: fire');
  });
  const extinguishedRoute=await page.locator('#compartment-route').innerText();
  assert.match(extinguishedRoute,/Bridge → Transit hub → Engineering/,
    'the pinned route remains while its intermediate hazard state is refreshed');
  assert.match(extinguishedRoute,/Current hazards: Transit hub: unsafe atmosphere/,
    'route hazards update live after extinguishing fire while low pressure remains');

  const bridgeDoor=layout.doors.find(door=>door.a===layout.crewSpawn.roomId||door.b===layout.crewSpawn.roomId);
  assert.ok(bridgeDoor,'the crew compartment has a direct bulkhead route to another compartment');
  const repairDestinationId=bridgeDoor.a===layout.crewSpawn.roomId?bridgeDoor.b:bridgeDoor.a;
  const repairShip=createShipState(layout);
  for(const state of repairShip.doors.values())state.open=false;
  const failedDoor=repairShip.doors.get(bridgeDoor.id);
  assert.ok(failedDoor);
  failedDoor.health=0;
  const repairCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...repairShip,rooms:[...repairShip.rooms].map(([id,room])=>({id,...room})),doors:[...repairShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:layout.crewSpawn.x,z:layout.crewSpawn.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:layout.crewSpawn.roomId};
  await loadCheckpoint(repairCheckpoint,'failed-route-checkpoint.json');
  const repairDestination=layout.rooms.find(room=>room.id===repairDestinationId);
  assert.ok(repairDestination);
  await page.locator('#deck-map button').filter({hasText:repairDestination.name}).click();
  await page.locator('#set-route-destination').click();
  const failedOpenRoute=await page.locator('#compartment-route').innerText();
  assert.ok(failedOpenRoute.includes(`${layout.rooms.find(room=>room.id===layout.crewSpawn.roomId).name} → ${repairDestination.name}`),
    'a failed-open bulkhead still provides route guidance before repair');
  await page.locator('#repair-door').click();
  assert.match(await page.locator('#notice').innerText(),/1 connected bulkhead mechanism repaired to 100% integrity/,
    'the pinned destination can repair its connected failed bulkhead');
  const repairedRoute=await page.locator('#compartment-route').innerText();
  assert.match(repairedRoute,/No open-bulkhead route/,
    'repairing a failed door with its closed command removes the route that depended on its failed-open state');
  assert.ok(repairedRoute.includes(repairDestination.name),
    'repair-driven route recalculation retains the pinned destination for later recovery');

  const crewRoom=layout.rooms.find(room=>room.id===layout.crewSpawn.roomId);
  const adjacentDoor=layout.doors.find(door=>door.a===crewRoom.id||door.b===crewRoom.id);
  assert.ok(crewRoom&&adjacentDoor,'generated crew compartment has a bulkhead for the synchronous route check');
  const adjacentRoomId=adjacentDoor.a===crewRoom.id?adjacentDoor.b:adjacentDoor.a;
  const adjacentRoom=layout.rooms.find(room=>room.id===adjacentRoomId);
  assert.ok(adjacentRoom,'the direct bulkhead has a destination compartment');
  const toggleShip=createShipState(layout);
  for(const state of toggleShip.doors.values())state.open=false;
  const toggleCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...toggleShip,rooms:[...toggleShip.rooms].map(([id,room])=>({id,...room})),doors:[...toggleShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:layout.crewSpawn.x,z:layout.crewSpawn.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:crewRoom.id};
  await loadCheckpoint(toggleCheckpoint,'single-door-route-checkpoint.json');
  await page.locator('#deck-map button').filter({hasText:adjacentRoom.name}).click();
  await page.locator('#clear-route-destination').click();
  await page.locator('#set-route-destination').click();
  await page.locator('#deck-map button').filter({hasText:crewRoom.name}).click();
  assert.match(await page.locator('#compartment-route').innerText(),/No open-bulkhead route/,
    'the sealed individual bulkhead initially leaves the pinned destination unreachable');
  const immediateToggleRoute=await page.evaluate(destinationName=>{
    const doorButton=[...document.querySelectorAll('#doors button')]
      .find(button=>button.getAttribute('aria-label')?.includes(`${destinationName} bulkhead`));
    if(!doorButton)throw new Error(`No individual bulkhead control found for ${destinationName}`);
    doorButton.click();
    return document.querySelector('#compartment-route')?.textContent??'';
  },adjacentRoom.name);
  assert.match(immediateToggleRoute,/Compartment route \(crew → destination\):/,
    'opening one bulkhead synchronously recalculates route guidance before the next render frame');
  assert.ok(immediateToggleRoute.includes(`${crewRoom.name} → ${adjacentRoom.name}`),
    'immediate route guidance includes the newly opened bulkhead');

  console.log(JSON.stringify({ok:true,seed,destination:destination.name,openRoute,sealedRoute,restoredRoute,
    hazardousEndpointAllowed:true,hazardousIntermediateExcluded:true,unfilteredRouteRestored:true,
    fireRemovalRefreshesPinnedRoute:true,
    failedOpenRoute:failedOpenRoute,repairedRoute,repairedBulkheadInvalidatesRoute:true,
    immediateToggleRoute,individualBulkheadToggleRefreshesRoute:true}));
}catch(error){
  console.error(error);
  process.exitCode=1;
}finally{
  await browser?.close();
  await lock.release();
}
