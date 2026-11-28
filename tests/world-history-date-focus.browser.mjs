import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {formatAddress,parseAddress} from '../src/address.ts';
import {galaxies,refByAddress,system} from '../src/catalog.ts';
import {planetLifecycle,planetStateAt,starLifecycle} from '../src/stellar-evolution.ts';
import {CATALOGUE_EPOCH_NS} from '../src/world-time.ts';
import {CURRENT_VERSIONS,encodeVersions} from '../src/time-nav.ts';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const seed='world-history-date-focus-pass687';
let target;
for(const galaxy of galaxies(seed)){
  for(let x=-4;x<=4&&!target;x++)for(let y=-4;y<=4&&!target;y++)for(let z=-4;z<=4&&!target;z++)for(let ordinal=0;ordinal<3&&!target;ordinal++){
    const ref=refByAddress(galaxy,`${galaxy.id}/C${x},${y},${z}/${ordinal}`);
    if(!ref)continue;
    const generated=system(ref),systemAddress=parseAddress(ref.id);
    if(!systemAddress||'slot'in systemAddress)continue;
    const star=generated.stars[0];
    const starLife=starLifecycle(seed,{...systemAddress,slot:'star/0'},star);
    for(const [index,body] of generated.planets.entries()){
      const address=parseAddress(formatAddress({...systemAddress,slot:`planet/${index}`}));
      if(!address||!('slot'in address))continue;
      const life=planetLifecycle(seed,address,body,starLife);
      if(planetStateAt(life,starLife,CATALOGUE_EPOCH_NS).stage==='solid'
        &&(life.engulfedNs===null||CATALOGUE_EPOCH_NS<life.engulfedNs)
        &&life.coolingNs!==CATALOGUE_EPOCH_NS){
        target={galaxy,ref,body,life};break;
      }
    }
  }
}
assert.ok(target,'fixture seed contains a planet that is solid at the catalogue date');

const lock=await acquireGpuLock({owner:'World History event date focus regression',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const url=new URL('index.html',base);
  for(const [key,value] of Object.entries({seed,g:target.galaxy.id,system:target.ref.id,body:target.body.id,
    date:String(CATALOGUE_EPOCH_NS),wv:encodeVersions(CURRENT_VERSIONS)}))url.searchParams.set(key,value);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='body',undefined,{timeout:90000});
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(CATALOGUE_EPOCH_NS));
  const solidGround=page.locator('.world-history button[data-history-date]').filter({hasText:'Solid ground'});
  await solidGround.waitFor({state:'visible'});
  await solidGround.focus();
  await solidGround.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date,
    String(target.life.coolingNs),{timeout:15000});
  assert.equal(await solidGround.evaluate(element=>document.activeElement===element),true,
    'keyboard seeking a world-history date keeps focus on the same event after the panel rebuilds');
  assert.equal(await page.locator('.world-history').evaluate(element=>element.open),true,
    'the open World History disclosure remains open after an in-place date seek');
  await page.locator('#follow-planet').click();
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date,String(target.life.formationNs),{timeout:15000});
  const nextMilestone=page.locator('#next-planet-event');
  await nextMilestone.waitFor({state:'visible'});
  await nextMilestone.focus();
  await nextMilestone.press('Enter');
  await page.waitForFunction(date=>window.__atlas.date.offsetNs===date,String(target.life.coolingNs),{timeout:15000});
  assert.equal(await nextMilestone.evaluate(element=>document.activeElement===element),true,
    'keyboard activation of Next milestone keeps focus on the control after the World History panel rebuilds');
  assert.equal(await page.locator('.world-history').evaluate(element=>element.open),true,
    'the open World History disclosure remains open after advancing to the next milestone');
  const milestoneDate=await page.evaluate(()=>window.__atlas.date.offsetNs);
  await page.evaluate(()=>window.__atlas.setPlaying(true));
  try{
    await page.waitForFunction(date=>window.__atlas.date.offsetNs!==date,milestoneDate,{timeout:15000});
    await page.waitForTimeout(1200);
    assert.equal(await page.locator('#next-planet-event').evaluate(element=>document.activeElement===element),true,
      'following-planet playback refreshes only the history region and keeps keyboard focus on its milestone control');
    assert.equal(await page.locator('.world-history').evaluate(element=>element.open),true,
      'the open World History disclosure remains open through a live playback refresh');
  }finally{
    await page.evaluate(()=>window.__atlas.setPlaying(false));
  }
  const stopFollowing=page.locator('#stop-planet-follow');
  await stopFollowing.waitFor({state:'visible'});
  await stopFollowing.focus();
  await stopFollowing.press('Enter');
  await page.locator('#stop-planet-follow').waitFor({state:'detached'});
  assert.equal(await page.locator('#follow-planet').evaluate(element=>document.activeElement===element),true,
    'keyboard activation of Stop following moves focus to the replacement Follow control');
  assert.equal(await page.locator('.world-history').evaluate(element=>element.open),true,
    'the open World History disclosure remains open when following stops');

  await page.locator('#breadcrumbs [data-level="system"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='system');
  await page.locator(`#panel-content [data-select="${target.body.id}"]`).click();
  const systemHistory=page.locator('.world-history');
  await systemHistory.waitFor({state:'visible'});
  const accretion=systemHistory.locator('button[data-history-date]').filter({hasText:'Accretion disc'});
  const accretionDate=await accretion.getAttribute('data-history-date');
  assert.ok(accretionDate,'the selected planet exposes its accretion event from the system view');
  await accretion.focus();
  await accretion.press('Enter');
  await page.waitForFunction(({date,body})=>window.__atlas.state.level==='system'
    &&window.__atlas.selected===body&&window.__atlas.date.offsetNs===date,
    {date:accretionDate,body:target.body.id},{timeout:15000});
  assert.equal(await accretion.evaluate(element=>document.activeElement===element),true,
    'system-level keyboard seeking retains the selected planet and focus after rebuilding World History');
  assert.equal(await systemHistory.evaluate(element=>element.open),true,
    'system-level date seeking keeps the selected planet history open');

  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,seed,body:target.body.id,initialDateNs:String(CATALOGUE_EPOCH_NS),
    selectedEvent:'Solid ground',selectedDateNs:String(target.life.coolingNs),focusRestored:true,playbackRefreshFocusPreserved:true,
    stopFollowFocusPreserved:true,systemSelectedBodyDateSeek:true,systemDateNs:accretionDate}));
  await page.close();
}finally{
  try{await browser?.close();}finally{await lock.release();}
}
