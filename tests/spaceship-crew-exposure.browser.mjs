import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';
import {generateShip} from '../src/spaceship-lab/layout.ts';
import {createShipState} from '../src/spaceship-lab/simulation.ts';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/spaceship-lab.html';
const seed='crew-atmosphere-exposure-regression-20261023';
const layout=generateShip(seed),cargo=layout.rooms.find(room=>room.name==='Cargo hold');
assert.ok(cargo,'generated ship includes the cargo compartment');
const ship=createShipState(layout);
for(const door of ship.doors.values()) door.open=false;
const room=ship.rooms.get(cargo.id);
room.pressure=0;room.oxygen=0;room.fire=0;room.vent=true;
const checkpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
  layout:{version:layout.version,seed},
  ship:{...ship,rooms:[...ship.rooms].map(([id,state])=>({id,...state})),doors:[...ship.doors].map(([id,state])=>({id,...state}))},
  player:{x:cargo.x,z:cargo.z,yaw:0,pitch:0},crewHealth:5,selected:cargo.id};
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage();
  const url=new URL(base);url.searchParams.set('seed',seed);
  await page.goto(url.href,{waitUntil:'networkidle'});
  await page.locator('#pause').click();
  await page.locator('#load-checkpoint-file').setInputFiles({name:'crew-exposure-checkpoint.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(checkpoint))});
  await page.waitForFunction(()=>document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();
  assert.match(await page.locator('#health').innerText(),/Crew health 5% · No suit · Crew location: Cargo hold/);

  await page.locator('#walk').click();
  await page.waitForFunction(()=>document.querySelector('#walk')?.getAttribute('aria-pressed')==='true',null,{timeout:3000});
  await page.waitForFunction(()=>document.querySelector('#health')?.textContent?.includes('Crew exposure paused'),null,{timeout:3000});
  assert.match(await page.locator('#health').innerText(),/Crew exposure paused/,'walking mode reports that the paused simulation protects the crew');
  await page.locator('#pause').click();
  await page.waitForFunction(()=>{
    const text=document.querySelector('#health')?.textContent??'';
    return text.includes('Crew health 0%')&&text.includes('Crew location: Cargo hold')&&text.includes('Atmospheric exposure active');
  },null,{timeout:10000});
  await page.waitForFunction(()=>document.querySelector('#rescue')?.hidden===false,null,{timeout:3000});

  await page.locator('#pause').click();
  await page.waitForFunction(()=>document.querySelector('#runtime')?.textContent?.startsWith('PAUSED'));
  const pausedHealth=await page.locator('#health').innerText();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('#health').innerText(),pausedHealth,'pausing the simulation freezes atmospheric crew exposure');
  assert.match(pausedHealth,/Crew exposure paused/);

  await page.locator('#rescue').click();
  await page.waitForFunction(()=>document.querySelector('#health')?.textContent?.includes('Crew health 100% · No suit · Crew location: Bridge'),null,{timeout:3000});
  assert.match(await page.locator('#health').innerText(),/Crew health 100% · No suit · Crew location: Bridge/,'bridge rescue restores the incapacitated crew and ends walk mode');
  assert.equal(await page.locator('#walk').innerText(),'Walk aboard');

  const recoveryShip=createShipState(layout);
  for(const door of recoveryShip.doors.values()) door.open=false;
  const recoveryRoom=recoveryShip.rooms.get(cargo.id);
  recoveryRoom.pressure=.99;recoveryRoom.oxygen=.119;recoveryRoom.fire=0;recoveryRoom.vent=false;
  recoveryRoom.hull=50;recoveryRoom.breach=true;
  recoveryShip.lifeSupportEnabled=false;
  const recoveryCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...recoveryShip,rooms:[...recoveryShip.rooms].map(([id,state])=>({id,...state})),doors:[...recoveryShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:cargo.x,z:cargo.z,yaw:0,pitch:0},crewHealth:64,selected:cargo.id};
  await page.waitForFunction(()=>document.querySelector('#runtime')?.textContent?.startsWith('PAUSED'));
  await page.locator('#load-checkpoint-file').setInputFiles({name:'crew-hull-recovery-checkpoint.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(recoveryCheckpoint))});
  await page.waitForFunction(()=>document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();
  assert.match(await page.locator('#health').innerText(),/Crew health 64% · No suit · Crew location: Cargo hold/);
  await page.locator('#repair-hull').click();
  assert.match(await page.locator('#notice').innerText(),/Cargo hold: hull repaired to 75%\. Hull breach sealed\./,
    'repairing the occupied Cargo hold hull seals its breach');
  const healthAtRepair=Number((await page.locator('#health').innerText()).match(/Crew health (\d+)%/)?.[1]);
  assert.equal(healthAtRepair,64,'the crew remains at reduced health while repairs are applied in the paused cutaway');
  await page.locator('#pause').click();
  await page.locator('#walk').click();
  await page.waitForFunction(()=>document.querySelector('#walk')?.getAttribute('aria-pressed')==='true');
  await page.waitForFunction(()=>{
    const healthText=document.querySelector('#health')?.textContent??'';
    const health=Number(healthText.match(/Crew health (\d+)%/)?.[1]);
    return healthText.includes('Atmospheric exposure active')
      && health<64
      && document.querySelector('#condition')?.textContent?.includes('UNSAFE ATMOSPHERE');
  },null,{timeout:5000});
  const healthWhileUnbreathable=Number((await page.locator('#health').innerText()).match(/Crew health (\d+)%/)?.[1]);
  assert.ok(healthWhileUnbreathable<healthAtRepair,
    'sealing a hull breach does not protect crew health before life support restores breathable air');
  await page.locator('#life-support').click();
  await page.waitForFunction(()=>document.querySelector('#life-support')?.textContent?.includes('Life support: ON'));
  await page.waitForFunction(()=>document.querySelector('#condition')?.textContent?.includes('Breathable'),null,{timeout:10000});

  const recoveringShip=createShipState(layout),recoveringRoom=recoveringShip.rooms.get(cargo.id);
  assert.ok(recoveringRoom);
  recoveringRoom.pressure=1;recoveringRoom.oxygen=.21;recoveringRoom.fire=0;recoveringRoom.vent=false;
  recoveringShip.lifeSupportEnabled=true;
  const healthRecoveryCheckpoint={format:'universe-atlas-spaceship-lab-checkpoint',formatVersion:1,
    layout:{version:layout.version,seed},
    ship:{...recoveringShip,rooms:[...recoveringShip.rooms].map(([id,state])=>({id,...state})),doors:[...recoveringShip.doors].map(([id,state])=>({id,...state}))},
    player:{x:cargo.x,z:cargo.z,yaw:0,pitch:0},crewHealth:64.99,selected:cargo.id};
  await page.locator('#pause').click();
  await page.locator('#overview').click();
  await page.locator('#load-checkpoint-file').setInputFiles({name:'crew-health-recovery-checkpoint.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(healthRecoveryCheckpoint))});
  await page.waitForFunction(()=>document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.waitForFunction(()=>document.querySelector('#restore-checkpoint')?.disabled===false);
  await page.locator('#restore-checkpoint').click();
  await page.waitForFunction(()=>document.querySelector('#health')?.textContent?.includes('Crew health 65%')
    &&document.querySelector('#condition')?.textContent?.includes('Breathable'));
  await page.locator('#pause').click();
  await page.locator('#walk').click();
  await page.waitForFunction(()=>document.querySelector('#health')?.textContent?.includes('Crew health 66%'),null,{timeout:7000});
  assert.match(await page.locator('#health').innerText(),/Crew health 66%/,
    'crew health recovers from just below a visible threshold in breathable air');
  console.log(JSON.stringify({ok:true,seed,unsafeAtmosphereDamagesCrew:true,pauseStopsExposure:true,bridgeRescueRestoresCrew:true,
    hullRepairStopsBreach:true,crewExposedUntilAirIsBreathable:true,lifeSupportRestoresBreathableAir:true,
    crewHealthRecoversAfterAtmosphereRestored:true}));
}finally{
  await browser.close();
}
