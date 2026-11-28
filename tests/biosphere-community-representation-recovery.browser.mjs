import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Biosphere community representation recovery',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('biosphere-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biosphereLab?.ready===true,undefined,{timeout:30000});
  const habitatHelp=await page.locator('#habitat-membership-help').textContent();
  assert.match(habitatHelp,/placement eligibility only, not observed presence, population abundance or real-world extinction/);
  const initialMembership=await page.locator('#membership-list').innerText();
  assert.match(initialMembership,/MODELLED: (?:ELIGIBLE|INELIGIBLE)/,'habitat outcomes are explicitly modelled eligibility');
  assert.doesNotMatch(initialMembership,/(?:^|\s)(?:OCCUPIED|ABSENT)(?:\s|$)/,'the range view does not state unobserved occupancy as fact');

  const target=await page.evaluate(async()=>{
    const {biosphereAt,communityPlacements}=await import('/src/biosphere-model.ts');
    const world=window.__biosphereLab.world;
    const dates=new Set([0,100,1000,5000,10000,15000,19999]);
    for(const species of world.species){
      for(const date of [species.birthMyr,species.birthMyr+1,species.deathMyr===null?null:species.deathMyr-1]){
        if(date!==null&&Number.isInteger(date)&&date>=0&&date<=20000)dates.add(date);
      }
    }
    for(const date of [...dates].sort((a,b)=>a-b)){
      const dated=biosphereAt(world,date);
      if(!dated.surfaceAvailable||dated.stage!=='complex')continue;
      const placements=world.habitats.flatMap(habitat=>communityPlacements(world,habitat.id,date)
        .map(placement=>({habitatId:habitat.id,placement})));
      for(const species of world.species){
        if(species.birthMyr>date||species.deathMyr!==null&&species.deathMyr<=date)continue;
        const matching=placements.filter(entry=>entry.placement.speciesId===species.id);
        if(matching.length>2){
          const followUpDate=date+1;
          if(species.deathMyr!==null&&species.deathMyr<=followUpDate)continue;
          const followUpPlacementIds=communityPlacements(world,matching[0].habitatId,followUpDate)
            .filter(placement=>placement.speciesId===species.id).map(placement=>placement.id);
          if(followUpPlacementIds.length)return {date,habitatId:matching[0].habitatId,speciesId:species.id,representationCount:matching.length,
            placementIds:matching.slice(0,3).map(entry=>entry.placement.id),followUpDate,followUpPlacementIds};
        }
      }
    }
    return null;
  });
  assert.ok(target,'the default deterministic world has a species with multiple community placements');
  await page.locator('#date-myr').fill(String(target.date));
  await page.locator('#date-myr').press('Enter');
  await page.waitForFunction(date=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===date,target.date);
  await page.locator('#habitat-select').selectOption(target.habitatId);
  await page.locator('#species-select').selectOption(target.speciesId);
  await page.locator('#lab-mode').selectOption('community');
  await page.waitForFunction(()=>window.__biosphereLab?.ready&&window.__biosphereLab.mode==='community'
    &&document.querySelector('#community-representation-status').textContent.startsWith('Representation 1 of '));

  const next=page.locator('#next-community-representation'),previous=page.locator('#previous-community-representation');
  await next.click();
  assert.match(await page.locator('#community-representation-status').textContent(),/^Representation 2 of /);
  const secondPlacement=await page.locator('#community-placement-id').textContent();
  assert.equal(secondPlacement,target.placementIds[1]);

  await page.locator('#date-myr').fill('20001');
  assert.equal(await next.isDisabled(),true,'an invalid date draft pauses camera-driven representation navigation');
  assert.equal(await previous.isDisabled(),true);
  assert.equal(await page.locator('#community-representation-details').isHidden(),false,
    'the applied CPU placement stays inspectable while the date draft is invalid');
  assert.equal(await page.locator('#community-placement-id').textContent(),secondPlacement,
    'the draft does not discard or replace the selected representation');
  assert.match(await page.locator('#community-representation-status').textContent(),/Invalid date draft/);

  await page.locator('#date-myr').fill(String(target.date));
  assert.equal(await next.isEnabled(),true,'correcting the draft restores representation browsing');
  assert.equal(await page.locator('#community-placement-id').textContent(),secondPlacement,
    'correcting the draft retains the applied representation index');
  await next.click();
  assert.match(await page.locator('#community-representation-status').textContent(),/^Representation 3 of /);
  assert.equal(await page.locator('#community-placement-id').textContent(),target.placementIds[2]);
  const [exportDownload]=await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-json').click(),
  ]);
  const exportPath=await exportDownload.path();
  assert.ok(exportPath,'complete biosphere export produces a downloadable file');
  const exported=JSON.parse(await readFile(exportPath,'utf8'));
  assert.equal(exported.mode,'community','the export retains the applied community mode');
  assert.equal(exported.selectedSpeciesId,target.speciesId,'the export retains the inspected species');
  assert.equal(exported.dated.dateMyr,target.date,'the export retains the applied date, not the corrected draft');
  assert.equal(exported.communityRepresentation.representationCount,target.representationCount,
    'the export records the selected species representation count');
  assert.equal(exported.communityRepresentation.selectedIndex,2,
    'the export records the current zero-based community placement cursor');
  assert.equal(exported.communityRepresentation.selectedPlacementId,target.placementIds[2],
    'the exported placement identity matches the selected representation shown in the lab');

  const oldFocus=await page.evaluate(()=>window.__biosphereLab.camera.target);
  await page.locator('#date-myr').fill(String(target.followUpDate));
  await page.locator('#date-myr').press('Enter');
  await page.waitForFunction(date=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===date,target.followUpDate);
  assert.equal(await page.evaluate(()=>window.__biosphereLab.mode),'community','applying a date keeps the active community comparison');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),target.speciesId,
    'applying a date keeps the inspected species identity');
  assert.match(await page.locator('#community-representation-status').textContent(),/^Representation 1 of /,
    'the new applied date starts the rebuilt species representation list at its first current member');
  const continuedView=await page.evaluate(()=>{
    const lab=window.__biosphereLab,placementId=document.querySelector('#community-placement-id')?.textContent;
    const placement=lab.placements.find(candidate=>candidate.id===placementId);
    return {placementId,placement,cameraTarget:lab.camera.target};
  });
  assert.equal(continuedView.placementId,target.followUpPlacementIds[0],
    'the displayed representation belongs to the newly applied date');
  assert.ok(continuedView.placement,'the selected placement exists in the rebuilt community');
  assert.ok(Math.hypot(continuedView.cameraTarget[0]-continuedView.placement.x,
    continuedView.cameraTarget[2]-continuedView.placement.z)<4,
  'the focused camera follows the newly selected placement after a date rebuild');
  assert.notDeepEqual(continuedView.cameraTarget,oldFocus,
    'the camera no longer remains focused on the previous date’s selected placement');

  const emptyHabitat=await page.evaluate(async({speciesId,currentHabitat,date})=>{
    const {communityPlacements}=await import('/src/biosphere-model.ts');
    const lab=window.__biosphereLab,world=lab.world;
    return world.habitats.find(habitat=>habitat.id!==currentHabitat
      &&!communityPlacements(world,habitat.id,date).some(placement=>placement.speciesId===speciesId))?.id??null;
  },{speciesId:target.speciesId,currentHabitat:target.habitatId,date:target.followUpDate});
  assert.ok(emptyHabitat,'the deterministic fixture has another habitat without this species');
  await page.locator('#habitat-select').selectOption(emptyHabitat);
  await page.waitForFunction(()=>window.__biosphereLab?.ready
    &&document.querySelector('#community-representation-status')?.textContent.includes('has no representation'));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.mode),'community',
    'changing habitat keeps the community comparison active');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),target.speciesId,
    'the inspected species identity stays selected in the empty habitat');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.habitatId),emptyHabitat);
  assert.equal(await page.locator('#community-representation-details').isHidden(),true,
    'details from the prior habitat are cleared when the selected species has no placement');
  assert.equal(await page.locator('#previous-community-representation').isDisabled(),true);
  assert.equal(await page.locator('#next-community-representation').isDisabled(),true);
  assert.equal(await page.locator('#focus-view').isDisabled(),true,
    'the removed specimen cannot remain a focus target in the empty habitat');
  assert.deepEqual(await page.evaluate(()=>window.__biosphereLab.camera.target),[0,1.2,0],
    'the camera returns to the ground overview instead of retaining stale specimen framing');

  await page.locator('#habitat-select').selectOption(target.habitatId);
  await page.waitForFunction(()=>window.__biosphereLab?.ready
    &&document.querySelector('#community-representation-status')?.textContent.startsWith('Representation 1 of '));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),target.speciesId);
  assert.equal(await page.locator('#focus-view').isEnabled(),true,
    'the current representation is focusable again after returning to a habitat where it exists');
  assert.deepEqual(await page.evaluate(()=>window.__biosphereLab.camera.target),[0,1.2,0],
    'habitat recovery keeps the deliberate overview until the user focuses the current specimen');
  await page.locator('#focus-view').click();
  const recoveredFocus=await page.evaluate(()=>{
    const lab=window.__biosphereLab,id=document.querySelector('#community-placement-id')?.textContent;
    const placement=lab.placements.find(candidate=>candidate.id===id);
    return {id,placement,target:lab.camera.target};
  });
  assert.equal(recoveredFocus.id,target.followUpPlacementIds[0]);
  assert.ok(recoveredFocus.placement);
  assert.ok(Math.hypot(recoveredFocus.target[0]-recoveredFocus.placement.x,
    recoveredFocus.target[2]-recoveredFocus.placement.z)<4,
  'the explicit focus action frames the restored current representation');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['habitatStatusExplicitlyModelled','nonEligibilityNotPresentedAsObservedAbsence','invalidDraftPausesNavigation','selectedPlacementRetained','correctedDraftResumesNavigation','exportRetainsCommunityCursorAndPlacementIdentity','appliedDatePreservesSpeciesAndRefocusesCurrentRepresentation','emptyHabitatDropsStaleFocus','habitatRecoveryRestoresExplicitFocus'],communityRepresentation:exported.communityRepresentation,target,emptyHabitat}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
