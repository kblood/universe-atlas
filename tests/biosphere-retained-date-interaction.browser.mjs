import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Biosphere retained-date interaction',capture:false,timeoutMs:30000});
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),pageErrors=[],expectedRecoveryErrors=[];
  let expectInjectedViewFailure=false;
  page.on('pageerror',error=>{
    if(expectInjectedViewFailure){expectedRecoveryErrors.push(error.message);expectInjectedViewFailure=false;}
    else pageErrors.push(error.message);
  });
  await page.goto(`${base}biosphere-lab.html`,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biosphereLab?.ready,undefined,{timeout:30000});
  const date=page.locator('#date-myr'),reapply=page.locator('#reapply-retained-date');
  const retainedDate=await page.evaluate(()=>window.__biosphereLab.dated.dateMyr);
  assert.equal(await date.inputValue(),String(retainedDate));
  assert.equal(await reapply.isDisabled(),true,'the retained date is already applied');
  await date.fill(`${retainedDate}.0`);
  assert.equal(await date.inputValue(),`${retainedDate}.0`,'the integer-equivalent date draft retains its input formatting');
  assert.equal(await reapply.isDisabled(),true,'an integer-equivalent draft does not offer a redundant retained-date reapply');
  await date.fill(String(retainedDate));

  const appliedSeed=await page.evaluate(()=>window.__biosphereLab.world.seed),seedInput=page.locator('#biosphere-seed');
  const seedDraft='retained-date-unapplied-seed';
  await seedInput.fill(seedDraft);
  assert.equal(await page.locator('#seed-draft-notice').isHidden(),false,'the different seed is clearly marked as an unapplied draft');
  assert.match(await page.locator('#seed-draft-notice').innerText(),new RegExp(appliedSeed));

  const validDraft=retainedDate<20000?retainedDate+1:retainedDate-1;
  await date.fill(String(validDraft));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),retainedDate,
    'typing a valid date leaves the retained date applied');
  assert.equal(await reapply.isEnabled(),true);
  await reapply.click();
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,retainedDate);
  assert.equal(await date.inputValue(),String(retainedDate),
    'pointer activation reapplies the retained date without committing the focused valid draft');
  assert.equal(await reapply.isDisabled(),true);
  assert.equal(await page.evaluate(()=>window.__biosphereLab.world.seed),appliedSeed,
    'reapplying the retained date keeps the previously generated world instead of applying the seed draft');
  assert.equal(await seedInput.inputValue(),seedDraft,'the unapplied seed text remains available for an explicit regenerate');
  assert.equal(await page.locator('#seed-draft-notice').isHidden(),false,
    'reapplying a date does not dismiss the pending-seed notice');
  await page.locator('#discard-seed-draft').click();
  assert.equal(await seedInput.inputValue(),appliedSeed,'the seed draft can still be explicitly discarded afterward');

  const retainedHistoryEventId=await page.evaluate(()=>window.__biosphereLab.world.events[0]?.id);
  assert.ok(retainedHistoryEventId,'the current world has a dated history event to preserve through recovery');
  await page.locator('#history-event-select').selectOption(retainedHistoryEventId);
  await date.fill('20001');
  await date.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#date-myr')?.getAttribute('aria-invalid')==='true');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.ready),false,
    'a committed invalid date marks the displayed view as needing recovery');
  assert.equal(await page.locator('#history-event-select').inputValue(),retainedHistoryEventId,
    'an invalid date retains the exact selected history event while recovery is required');
  assert.equal(await reapply.isEnabled(),true,'the retained applied date remains available for recovery');
  await reapply.click();
  await page.waitForFunction(expected=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===expected,retainedDate);
  assert.equal(await date.inputValue(),String(retainedDate));
  assert.equal(await date.getAttribute('aria-invalid'),null);
  assert.equal(await page.locator('#date-error').isHidden(),true);
  assert.equal(await page.locator('#history-event-select').inputValue(),retainedHistoryEventId,
    'reapplying the retained date preserves the selected event identity');
  assert.equal(await page.locator('#go-to-history-event').isEnabled(),true,
    'the retained history event is actionable again after date recovery');

  const recoveryDate=retainedDate<20000?retainedDate+1:retainedDate-1;
  await date.fill(String(recoveryDate));
  await date.press('Enter');
  await page.waitForFunction(expected=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===expected,recoveryDate);
  const retainedSelection=await page.evaluate(()=>({speciesId:window.__biosphereLab.selectedSpeciesId,habitatId:window.__biosphereLab.habitatId}));
  assert.ok(retainedSelection.speciesId,'the generated world has a selected species to preserve through view recovery');
  assert.ok(retainedSelection.habitatId,'the generated world has a selected habitat to preserve through view recovery');
  await page.locator('#lab-mode').selectOption('lineage');
  await page.waitForFunction(()=>window.__biosphereLab?.ready&&window.__biosphereLab.mode==='lineage');
  await page.evaluate(()=>{
    const scroll=document.querySelector('#lineage-scroll'),parent=scroll?.parentNode;
    if(!scroll||!parent)throw new Error('lineage recovery fixture is missing its scroll container');
    window.__biosphereRecoveryFixture={scroll,parent,next:scroll.nextSibling};
    scroll.remove();
  });
  expectInjectedViewFailure=true;
  await page.locator('#lab-mode').selectOption('community');
  await page.waitForFunction(()=>window.__biosphereLab?.ready===false
    &&document.querySelector('#status').textContent.includes('Could not rebuild biosphere view'));
  const failedView=await page.evaluate(()=>({error:window.__biosphereLab.error,ready:window.__biosphereLab.ready,
    date:window.__biosphereLab.dated.dateMyr,speciesId:window.__biosphereLab.selectedSpeciesId,habitatId:window.__biosphereLab.habitatId,
    reapplyDisabled:document.querySelector('#reapply-retained-date').disabled}));
  assert.equal(failedView.ready,false,'a failed view rebuild marks the displayed preview unavailable');
  assert.equal(failedView.date,recoveryDate,'the failure retains the exact applied date for recovery');
  assert.equal(failedView.speciesId,retainedSelection.speciesId,'a failed representation redraw retains the selected species identity');
  assert.equal(failedView.habitatId,retainedSelection.habitatId,'a failed representation redraw retains the selected habitat identity');
  assert.equal(failedView.reapplyDisabled,false,'the retained date remains actionable after a view-build failure');
  assert.ok(failedView.error,'the injected build failure is reported');
  assert.equal(expectedRecoveryErrors.length,1,'the browser observes exactly the controlled view-build error');
  assert.match(expectedRecoveryErrors[0],/clientWidth/);
  await page.evaluate(()=>{
    const fixture=window.__biosphereRecoveryFixture;
    fixture.parent.insertBefore(fixture.scroll,fixture.next?.parentNode===fixture.parent?fixture.next:null);
    delete window.__biosphereRecoveryFixture;
  });
  await page.locator('#reapply-retained-date').click();
  await page.waitForFunction(expected=>window.__biosphereLab?.ready
    &&window.__biosphereLab.dated.dateMyr===expected&&window.__biosphereLab.mode==='community',recoveryDate);
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),retainedSelection.speciesId,
    'reapplying the retained date restores the view without replacing the inspected species');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.habitatId),retainedSelection.habitatId,
    'reapplying the retained date restores the view without replacing the selected habitat');
  assert.equal(await page.locator('#reapply-retained-date').isDisabled(),true,
    'a successful rebuild returns to the ordinary applied-date state');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({validDraftDiscarded:true,invalidCommitRecovered:true,invalidRecoveryRetainsHistorySelection:true,failedViewRebuilt:true,
    failedViewRetainsSelectedSpeciesAndHabitat:true,
    integerEquivalentDraftUsesAppliedDate:true,recoveryDate,retainedDate}));
}finally{
  await browser.close();
  await lock.release();
}
