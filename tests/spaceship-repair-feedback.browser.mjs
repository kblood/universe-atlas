import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import assert from 'node:assert/strict';
import {generateShip} from '../src/spaceship-lab/layout.ts';
import {createShipState} from '../src/spaceship-lab/simulation.ts';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/spaceship-lab.html';
const lock=await acquireGpuLock({owner:'SpaceshipLab repair feedback regression',capture:true,timeoutMs:30000});
let browser,operationFailed=false;
const seed='doorway-repair-regression';
const layout=generateShip(seed),door=layout.doors[0];
function checkpoint(doorOpen,player){
  const ship=createShipState(layout),doorState=ship.doors.get(door.id);
  doorState.health=0;doorState.open=doorOpen;
  return {format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
    layout:{version:layout.version,seed},
    ship:{...ship,rooms:[...ship.rooms].map(([id,room])=>({id,...room})),doors:[...ship.doors].map(([id,state])=>({id,...state}))},
    player:{...player,yaw:Math.PI,pitch:0},crewHealth:100,selected:door.a};
}
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage();
  const url=new URL(base);url.searchParams.set('seed',seed);
  await page.goto(url.toString(),{waitUntil:'networkidle'});
  await page.locator('#notice').waitFor({state:'attached'});
  const notice=()=>page.locator('#notice').innerText();
  const deckRoomLabel=name=>page.locator('#deck-map button').filter({hasText:name}).first().getAttribute('aria-label');

  const loadCheckpoint=async state=>{
    await page.locator('#load-checkpoint-file').setInputFiles({name:'doorway-checkpoint.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(state))});
    await page.waitForFunction(()=>document.querySelector('#checkpoint-file-status').textContent.includes('Checkpoint file loaded into the saved slot'));
    await page.locator('#restore-checkpoint').click();
  };
  const isolationRoom=layout.rooms.find(room=>layout.doors.filter(spec=>spec.a===room.id||spec.b===room.id).length>=2);
  const isolationDoors=layout.doors.filter(spec=>spec.a===isolationRoom.id||spec.b===isolationRoom.id);
  const connectedRepairsCheckpoint=player=>{
    const ship=createShipState(layout),[repairable,occupied]=isolationDoors;
    ship.doors.get(repairable.id).health=35;
    ship.doors.get(occupied.id).health=0;
    return {format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
      layout:{version:layout.version,seed},
      ship:{...ship,rooms:[...ship.rooms].map(([id,room])=>({id,...room})),doors:[...ship.doors].map(([id,state])=>({id,...state}))},
      player:{...player,yaw:Math.PI,pitch:0},crewHealth:100,selected:isolationRoom.id};
  };
  const failedIsolationDoor=isolationDoors[0],blockedIsolationDoor=isolationDoors[1];
  const isolationShip=createShipState(layout);
  isolationShip.doors.get(failedIsolationDoor.id).health=0;
  isolationShip.doors.get(failedIsolationDoor.id).open=true;
  isolationShip.doors.get(blockedIsolationDoor.id).open=true;
  const isolationCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
    layout:{version:layout.version,seed},
    ship:{...isolationShip,rooms:[...isolationShip.rooms].map(([id,room])=>({id,...room})),doors:[...isolationShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:blockedIsolationDoor.x,z:blockedIsolationDoor.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:isolationRoom.id};
  await page.locator('#pause').click();
  const ignitionRoom=layout.rooms.find(room=>room.id===door.a);
  const lowOxygenCheckpoint=checkpoint(false,{x:ignitionRoom.x+ignitionRoom.width*.3,z:ignitionRoom.z+ignitionRoom.depth*.3});
  lowOxygenCheckpoint.ship.rooms.find(room=>room.id===ignitionRoom.id).oxygen=.1;
  await loadCheckpoint(lowOxygenCheckpoint);
  await page.locator('#ignite').click();
  assert.match(await notice(),/Ignition failed: insufficient oxygen partial pressure > 10\.130 kPa\./,
    'failed ignition reports the current strict oxygen threshold in kPa');
  assert.doesNotMatch(await page.locator('#condition').innerText(),/^FIRE/,
    'an atmosphere at the ignition threshold remains unlit');

  await loadCheckpoint(isolationCheckpoint);
  const pressureBeforeUnsafeVent=await page.locator('#pressure').innerText();
  await page.locator('#vent').click();
  const blockedVentNotice=await notice();
  assert.match(blockedVentNotice,/vent not opened; connected bulkheads still pass atmosphere/,
    'venting is blocked while a connected open or failed-open bulkhead could drain another compartment');
  assert.ok(blockedVentNotice.includes(failedIsolationDoor.id),
    'the blocked vent feedback identifies the failed-open bulkhead');
  assert.ok(blockedVentNotice.includes(blockedIsolationDoor.id),
    'the blocked vent feedback identifies the open bulkhead blocked by crew');
  assert.equal(await page.locator('#vent').innerText(),'Open vent valve','blocked venting leaves the valve closed');
  assert.equal(await page.locator('#pressure').innerText(),pressureBeforeUnsafeVent,'blocked venting leaves room pressure unchanged');
  await page.locator('#isolate').click();
  const isolationNotice=await notice();
  assert.ok(isolationNotice.includes(`Failed bulkheads that still leak: ${layout.rooms.find(room=>room.id===failedIsolationDoor.a)?.name} ↔ ${layout.rooms.find(room=>room.id===failedIsolationDoor.b)?.name} (${failedIsolationDoor.id})`),
    'incomplete isolation identifies the failed bulkhead that still leaks');
  assert.ok(isolationNotice.includes(`Crew-blocked bulkheads left open: ${layout.rooms.find(room=>room.id===blockedIsolationDoor.a)?.name} ↔ ${layout.rooms.find(room=>room.id===blockedIsolationDoor.b)?.name} (${blockedIsolationDoor.id})`),
    'incomplete isolation identifies the doorway blocked by crew');
  const failedIsolationControl=page.locator('#doors .door-row').filter({has:page.locator(`[aria-label*="(${failedIsolationDoor.id})"]`)}).locator('button').first();
  const blockedIsolationControl=page.locator('#doors .door-row').filter({has:page.locator(`[aria-label*="(${blockedIsolationDoor.id})"]`)}).locator('button').first();
  assert.match(await failedIsolationControl.getAttribute('aria-label'),/failed open/);
  assert.match(await blockedIsolationControl.getAttribute('aria-label'),/bulkhead open/);

  const sealedShip=createShipState(layout);
  const failedRecoveryDoor=isolationDoors[0];
  sealedShip.doors.get(failedRecoveryDoor.id).health=0;
  const sealedCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
    layout:{version:layout.version,seed},
    ship:{...sealedShip,rooms:[...sealedShip.rooms].map(([id,room])=>({id,...room})),doors:[...sealedShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:isolationRoom.x+isolationRoom.width*.3,z:isolationRoom.z+isolationRoom.depth*.3,yaw:Math.PI,pitch:0},crewHealth:100,selected:isolationRoom.id};
  await loadCheckpoint(sealedCheckpoint);
  const pressureBeforeFailedDoorRepair=await page.locator('#pressure').innerText();
  await page.locator('#vent').click();
  const failedDoorVentNotice=await notice();
  assert.match(failedDoorVentNotice,/vent not opened; connected bulkheads still pass atmosphere/,
    'a repaired-room vent stays blocked while a failed-open bulkhead prevents isolation');
  assert.ok(failedDoorVentNotice.includes(failedRecoveryDoor.id),
    'the failed-open bulkhead is named in the blocked-vent feedback');
  assert.equal(await page.locator('#vent').innerText(),'Open vent valve');
  assert.equal(await page.locator('#pressure').innerText(),pressureBeforeFailedDoorRepair,
    'blocked venting does not depressurize the room before repair');
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 connected bulkhead mechanism repaired to 100% integrity/,
    'repairing the failed closed-command bulkhead restores its mechanism');
  const repairedRecoveryControl=page.locator('#doors .door-row').filter({has:page.locator(`[aria-label*="(${failedRecoveryDoor.id})"]`)}).locator('button').first();
  assert.match(await repairedRecoveryControl.getAttribute('aria-label'),/bulkhead sealed; bulkhead integrity 100 percent/,
    'repair restores the retained closed command as a sealed bulkhead');
  await page.locator('#isolate').click();
  assert.match(await notice(),/Connected bulkheads sealed/,
    'the repaired connection can now be isolated before opening the vent');
  await page.locator('#vent').click();
  assert.match(await notice(),/Controlled vent OPEN\. Connected bulkheads are sealed; pressure, oxygen and carbon dioxide escape\./,
    'venting can be retried when all connected bulkheads are sealed');
  assert.equal(await page.locator('#vent').innerText(),'Close vent valve');

  const closingShip=createShipState(layout);
  closingShip.rooms.get(isolationRoom.id).vent=true;
  closingShip.doors.get(isolationDoors[0].id).open=true;
  const closingCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
    layout:{version:layout.version,seed},
    ship:{...closingShip,rooms:[...closingShip.rooms].map(([id,room])=>({id,...room})),doors:[...closingShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:isolationRoom.x+isolationRoom.width*.3,z:isolationRoom.z+isolationRoom.depth*.3,yaw:Math.PI,pitch:0},crewHealth:100,selected:isolationRoom.id};
  await loadCheckpoint(closingCheckpoint);
  await page.locator('#vent').click();
  assert.match(await notice(),/Vent valve CLOSED\./,'closing a vent remains available after a connected bulkhead opens');
  assert.equal(await page.locator('#vent').innerText(),'Open vent valve');

  await loadCheckpoint(checkpoint(false,{x:door.x,z:door.z}));
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 repair deferred to avoid closing around the crew/,
    'repair must defer a failed closed-command bulkhead when the crew occupies its doorway');
  const doorRow=page.locator('#doors .door-row').filter({has:page.locator(`[aria-label*="(${door.id})"]`)});
  const doorControl=doorRow.locator('button').first();
  assert.match(await doorControl.getAttribute('aria-label'),/integrity 0 percent/,
    'a blocked repair leaves the failed bulkhead damaged');

  const clearRoom=layout.rooms.find(room=>room.id===door.a);
  await loadCheckpoint(checkpoint(false,{x:clearRoom.x+clearRoom.width*.35,z:clearRoom.z+clearRoom.depth*.35}));
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 connected bulkhead mechanism repaired to 100% integrity/,
    'moving clear lets the retained closed-command bulkhead be repaired');
  assert.match(await doorControl.getAttribute('aria-label'),/bulkhead sealed; bulkhead integrity 100 percent/);

  const [independentDoor,occupiedDoor]=isolationDoors;
  await loadCheckpoint(connectedRepairsCheckpoint({x:occupiedDoor.x,z:occupiedDoor.z}));
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 connected bulkhead mechanism repaired to 100% integrity; 1 repair deferred to avoid closing around the crew/,
    'batch repair reports one successful repair and defers only the occupied doorway');
  const doorControlFor=id=>page.locator('#doors .door-row').filter({has:page.locator(`[aria-label*="(${id})"]`)}).locator('button').first();
  assert.match(await doorControlFor(independentDoor.id).getAttribute('aria-label'),/bulkhead sealed; bulkhead integrity 100 percent/,
    'the safe connected bulkhead is repaired even when another doorway is occupied');
  assert.match(await doorControlFor(occupiedDoor.id).getAttribute('aria-label'),/integrity 0 percent/,
    'the occupied failed bulkhead remains damaged after the partial repair');

  await loadCheckpoint(connectedRepairsCheckpoint({x:isolationRoom.x+isolationRoom.width*.3,z:isolationRoom.z+isolationRoom.depth*.3}));
  await page.locator('#repair-door').click();
  assert.match(await notice(),/2 connected bulkhead mechanisms repaired to 100% integrity/,
    'moving clear permits a fresh batch repair of both retained damaged bulkheads');
  assert.match(await doorControlFor(independentDoor.id).getAttribute('aria-label'),/bulkhead sealed; bulkhead integrity 100 percent/);
  assert.match(await doorControlFor(occupiedDoor.id).getAttribute('aria-label'),/bulkhead sealed; bulkhead integrity 100 percent/);

  await loadCheckpoint(checkpoint(true,{x:door.x,z:door.z}));
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 connected bulkhead mechanism repaired to 100% integrity/);
  assert.match(await doorControl.getAttribute('aria-label'),/bulkhead open; bulkhead integrity 100 percent/,
    'repair preserves the retained open command when the crew occupies the doorway');

  await page.locator('#repair-door').click();
  assert.match(await notice(),/connected bulkheads are already intact at 100% integrity/);
  assert.doesNotMatch(await notice(),/repaired to 100% integrity/);
  await page.locator('#doors .door-row button.danger').first().click();
  assert.match(await notice(),/bulkhead .* integrity 65%/);
  await page.locator('#repair-door').click();
  assert.match(await notice(),/1 connected bulkhead mechanism repaired to 100% integrity/);

  await page.locator('#ignite').click();
  assert.match(await notice(),/Fire started/,'the selected compartment has an active fire before repair');
  await page.locator('#damage').click();
  assert.match(await notice(),/Component damaged by 35 points/);
  await page.locator('#repair-component').click();
  assert.match(await notice(),/component repaired to 90%.*Fire remains active; contain it to prevent further damage/,
    'partial component repair reports that the existing fire remains an active damage source');
  await page.locator('#repair-component').click();
  assert.match(await notice(),/component repaired to 100%.*Fire remains active/,
    'full component integrity does not imply that the room fire was extinguished');
  await page.locator('#repair-component').click();
  assert.match(await notice(),/Component is already at 100%/);
  assert.doesNotMatch(await notice(),/component repaired to/);
  await page.locator('#extinguish').click();
  assert.match(await notice(),/Fire extinguished/);

  await page.locator('#breach').click();
  await page.locator('#repair-component').click();
  assert.match(await notice(),/Component is already at 100%/);
  assert.match(await notice(),/Hull remains 25%.*Use Repair hull/);
  await page.locator('#repair-hull').click();
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 75%.*Hull breach sealed/);
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 100%/);
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/Hull is already at 100%/);
  assert.doesNotMatch(await notice(),/hull repaired to/);

  const hullFeedbackState = (mutate, player) => {
    const ship=createShipState(layout),room=ship.rooms.get(door.a);
    Object.assign(room,mutate);
    return {format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
      layout:{version:layout.version,seed},
      ship:{...ship,rooms:[...ship.rooms].map(([id,state])=>({id,...state})),doors:[...ship.doors].map(([id,state])=>({id,...state}))},
      player:{...player,yaw:Math.PI,pitch:0},crewHealth:100,selected:door.a};
  };
  const repairRoom=layout.rooms.find(room=>room.id===door.a);
  await loadCheckpoint(hullFeedbackState({hull:50},{x:repairRoom.x+repairRoom.width*.3,z:repairRoom.z+repairRoom.depth*.3}));
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 75%/);
  assert.doesNotMatch(await notice(),/Close the vent and restore life support|Restore life support/,
    'a repaired hull in a breathable, sealed room does not show irrelevant atmosphere recovery advice');
  await page.locator('#repair-hull').click();
  assert.doesNotMatch(await notice(),/Close the vent and restore life support|Restore life support/,
    'fully repairing a healthy-atmosphere hull stays free of recovery advice');

  await loadCheckpoint(hullFeedbackState({hull:50,vent:true,pressure:.2,oxygen:.04},
    {x:repairRoom.x+repairRoom.width*.3,z:repairRoom.z+repairRoom.depth*.3}));
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/Close the vent and restore life support/,
    'live vent state prompts atmosphere recovery after hull repair');

  await loadCheckpoint(hullFeedbackState({hull:50,breach:true,pressure:.2,oxygen:.04},
    {x:repairRoom.x+repairRoom.width*.3,z:repairRoom.z+repairRoom.depth*.3}));
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 75%.*Hull breach sealed.*Restore life support/,
    'repairing a breached hull into a sealed but unsafe compartment prompts atmosphere recovery');

  await page.locator('#start-drill').click();
  assert.equal(await page.locator('#room-name').innerText(),'Cargo hold','the containment drill selects its seeded fire compartment');
  assert.match(await page.locator('#health').innerText(),/Crew location: Bridge/,
    'the crew remains at the isolated bridge while the Cargo hold drill begins');
  await page.locator('#isolate').click();
  assert.match(await notice(),/Connected bulkheads sealed/,'all functioning Cargo hold bulkheads can be closed before venting');
  await page.locator('#vent').click();
  assert.match(await notice(),/Controlled vent OPEN/);
  await page.locator('#advance-second').evaluate(button=>{for(let second=0;second<60;second++)button.click();});
  const vacuumPressure=Number.parseFloat(await page.locator('#pressure').innerText());
  assert.ok(vacuumPressure<=5.1,`the isolated compartment reaches the recorded vacuum threshold (${vacuumPressure} kPa)`);
  assert.match(await deckRoomLabel('Cargo hold'),/Cargo hold compartment, [\d.]+ kPa, [\d.]+% oxygen, [\d.]+ mmHg carbon dioxide, unsafe atmosphere, no active fire/,
    'the deck map exposes the depressurized and extinguished Cargo hold state to assistive technology');
  assert.match(await deckRoomLabel('Bridge'),/Bridge compartment, 101\.3 kPa, 21\.0% oxygen, [\d.]+ mmHg carbon dioxide, breathable atmosphere, no active fire/,
    'the isolated bridge remains breathable during Cargo hold fire suppression');
  assert.match(await page.locator('#health').innerText(),/Crew location: Bridge/,
    'crew location remains visible while the adjacent compartment is depressurized');
  assert.doesNotMatch(await page.locator('#condition').innerText(),/^FIRE/,
    'the seeded fire decays to zero after controlled depressurization without using the extinguisher');
  assert.match(await page.locator('#drill-checklist li').nth(0).innerText(),/✓ Met · Isolate Cargo hold/);
  assert.match(await page.locator('#drill-checklist li').nth(1).innerText(),/✓ Met · Demonstrate controlled depressurization/);
  assert.match(await page.locator('#drill-checklist li').nth(2).innerText(),/✓ Met · Extinguish the Cargo hold fire/);

  await page.locator('#vent').click();
  assert.match(await notice(),/Vent valve CLOSED/,'the controlled vent is closed before atmospheric recovery');
  await page.locator('#life-support').click();
  assert.match(await notice(),/Life support shut down/,'life support can be switched off after venting ends');
  await page.locator('#advance-second').evaluate(button=>{for(let second=0;second<60;second++)button.click();});
  assert.doesNotMatch(await page.locator('#condition').innerText(),/Breathable/,
    'a closed vent does not repressurize while life support is shut down');
  await page.locator('#life-support').click();
  assert.match(await notice(),/Life support enabled/,'life support can be restored after a stopped recovery');
  await page.locator('#advance-second').evaluate(button=>{for(let second=0;second<60;second++)button.click();});
  const recoveredCondition=await page.locator('#condition').innerText();
  assert.match(recoveredCondition,/Breathable/,'powered life support restores a breathable atmosphere after the vent closes');
  assert.doesNotMatch(recoveredCondition,/FIRE|active fire/i,'oxygen returning after controlled vacuum does not reignite the extinguished compartment fire');
  assert.match(await deckRoomLabel('Cargo hold'),/Cargo hold compartment, [\d.]+ kPa, [\d.]+% oxygen, [\d.]+ mmHg carbon dioxide, breathable atmosphere, no active fire/,
    'the accessible deck-map status updates when Cargo hold atmosphere is restored');
  assert.match(await page.locator('#drill-checklist li').nth(3).innerText(),/✓ Met · Recover breathable air/);

  for(let repair=0;repair<5&&/Damaged components [1-9]/.test(await page.locator('#ship-maintenance').innerText());repair++)await page.locator('#repair-component').click();
  for(let repair=0;repair<5&&/Hull-damaged rooms [1-9]/.test(await page.locator('#ship-maintenance').innerText());repair++)await page.locator('#repair-hull').click();
  for(let repair=0;repair<5&&/Damaged bulkheads [1-9]/.test(await page.locator('#ship-maintenance').innerText());repair++)await page.locator('#repair-door').click();
  assert.match(await page.locator('#ship-maintenance').innerText(),/Damaged components 0 · Hull-damaged rooms 0 · Damaged bulkheads 0/,
    'each repair control is used until the ship-wide maintenance counters confirm full repair');
  assert.match(await page.locator('#drill-checklist li').nth(4).innerText(),/✓ Met · Repair its component, hull and connected bulkheads/);
  assert.match(await page.locator('#drill-status').innerText(),/All five objectives are currently met/,
    'the integrated drill reaches a complete recovered state');

  const maintenanceShip=createShipState(layout),firstDamaged=layout.rooms[0],secondDamaged=layout.rooms[1];
  maintenanceShip.rooms.get(firstDamaged.id).componentHealth=50;
  maintenanceShip.rooms.get(secondDamaged.id).hull=50;
  const maintenanceCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:2,
    layout:{version:layout.version,seed},
    ship:{...maintenanceShip,rooms:[...maintenanceShip.rooms].map(([id,room])=>({id,...room})),doors:[...maintenanceShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:firstDamaged.x,z:firstDamaged.z,yaw:Math.PI,pitch:0},crewHealth:100,selected:firstDamaged.id};
  await loadCheckpoint(maintenanceCheckpoint);
  const nextMaintenance=page.locator('#inspect-next-maintenance'),previousMaintenance=page.locator('#inspect-previous-maintenance');
  assert.equal(await nextMaintenance.isEnabled(),true,'damaged rooms enable maintenance navigation');
  assert.equal(await page.locator('#room-name').innerText(),firstDamaged.name);
  await nextMaintenance.click();
  assert.equal(await page.locator('#room-name').innerText(),secondDamaged.name,
    'next maintenance follows deck-plan order to the next damaged compartment');
  await previousMaintenance.click();
  assert.equal(await page.locator('#room-name').innerText(),firstDamaged.name,
    'previous maintenance walks the same eligible compartments in reverse order');
  const synchronousRepair=await page.evaluate(()=>{
    const before=document.querySelector('#ship-maintenance').textContent;
    document.querySelector('#repair-component').click();
    const partial=document.querySelector('#ship-maintenance').textContent;
    const firstNotice=document.querySelector('#notice').textContent;
    document.querySelector('#repair-component').click();
    return {before,partial,firstNotice,after:document.querySelector('#ship-maintenance').textContent,secondNotice:document.querySelector('#notice').textContent};
  });
  assert.match(synchronousRepair.before,/Damaged components 1 · Hull-damaged rooms 1/);
  assert.match(synchronousRepair.partial,/Damaged components 1 · Hull-damaged rooms 1/,
    'partial component repair remains counted as damaged');
  assert.match(synchronousRepair.firstNotice,/component repaired to 75%/);
  assert.match(synchronousRepair.after,/Damaged components 0 · Hull-damaged rooms 1/,
    'repair refreshes the ship-wide maintenance status before the next animation frame');
  assert.match(synchronousRepair.secondNotice,/component repaired to 100%/,'the second repair restores the selected component fully');
  await page.waitForFunction(()=>document.querySelector('#ship-maintenance')?.textContent.includes('Damaged components 0 · Hull-damaged rooms 1'));
  assert.match(await page.locator('#ship-maintenance').innerText(),/Damaged components 0 · Hull-damaged rooms 1/,
    'component repair clears only the first room category and preserves the remaining hull work');
  await nextMaintenance.click();
  assert.equal(await page.locator('#room-name').innerText(),secondDamaged.name,
    'maintenance navigation skips the fully repaired room');
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 75%/,'the remaining maintenance room receives the first hull repair');
  await page.locator('#repair-hull').click();
  assert.match(await notice(),/hull repaired to 100%/,'the second hull repair restores the remaining room fully');
  await page.waitForFunction(()=>document.querySelector('#ship-maintenance')?.textContent.includes('Damaged components 0 · Hull-damaged rooms 0 · Damaged bulkheads 0'));
  assert.match(await page.locator('#ship-maintenance').innerText(),/Damaged components 0 · Hull-damaged rooms 0 · Damaged bulkheads 0/,
    'all repair categories clear after restoration');
  assert.equal(await nextMaintenance.isDisabled(),true,'next maintenance disables when all damage is repaired');
  assert.equal(await previousMaintenance.isDisabled(),true,'previous maintenance disables when all damage is repaired');
  console.log(JSON.stringify({ok:true,base,componentNoOp:await notice(),repressurizationKeepsFireOut:true,maintenanceNavigationAfterRepair:true}));
}catch(error){
  operationFailed=true;
  throw error;
}finally{
  try{if(browser)await browser.close();}
  catch(error){if(!operationFailed)throw error;}
  finally{await lock.release();}
}
