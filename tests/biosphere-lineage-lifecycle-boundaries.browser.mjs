import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Biosphere lineage lifecycle boundaries',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('biosphere-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biosphereLab?.ready===true,undefined,{timeout:30000});

  const extinct=await page.evaluate(()=>window.__biosphereLab.world.species.find(species=>species.deathMyr!==null));
  assert.ok(extinct,'the deterministic world includes an extinct founder');
  await page.locator('#species-select').selectOption(extinct.id);
  await page.locator('#lab-mode').selectOption('lineage');
  const lineageRow=page.locator(`#lineage-scroll [data-species-id="${extinct.id}"]`);
  await lineageRow.waitFor({state:'visible'});
  assert.equal(await lineageRow.getAttribute('role'),'button','lineage rows expose an interactive button role');
  assert.equal(await lineageRow.getAttribute('tabindex'),'0','lineage rows are reachable by keyboard');
  await lineageRow.focus();
  await lineageRow.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-species-id')),extinct.id,
    'Enter selection returns keyboard focus to the rebuilt lineage row');
  assert.equal(await page.locator(`#lineage-scroll [data-species-id="${extinct.id}"]`).getAttribute('aria-current'),'true',
    'the focused row exposes the selected species state');
  const focusedLineageRow=page.locator(`#lineage-scroll [data-species-id="${extinct.id}"]`);
  await focusedLineageRow.press('Space');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-species-id')),extinct.id,
    'Space selection also returns keyboard focus to the rebuilt lineage row');

  const rowTitle=()=>page.evaluate(id=>{
    const row=[...document.querySelectorAll('#lineage-scroll [data-species-id]')]
      .find(candidate=>candidate.dataset.speciesId===id);
    return row?.querySelector('title')?.textContent??null;
  },extinct.id);
  const detailStatus=()=>page.evaluate(()=>[...document.querySelectorAll('#species-detail .detail-row')]
    .find(row=>row.querySelector('b')?.textContent==='status')?.querySelector('span')?.textContent??null);
  const assertTimelineSelection=async expectedDate=>{
    const state=await page.evaluate(id=>{
      const svg=document.querySelector('#lineage-scroll > svg');
      const row=[...(svg?.querySelectorAll('[data-species-id]')??[])].find(candidate=>candidate.getAttribute('data-species-id')===id);
      return {selected:row?.getAttribute('aria-current')??null,marker:svg?.querySelector('g[aria-hidden="true"] text')?.textContent??null};
    },extinct.id);
    assert.equal(state.selected,'true',`the selected species remains highlighted at ${expectedDate} Myr`);
    assert.equal(state.marker,`selected ${expectedDate}`,`the lineage timeline marker follows the applied ${expectedDate} Myr date`);
  };
  const applyDate=async date=>{
    await page.locator('#date-myr').fill(String(date));
    await page.locator('#date-myr').press('Enter');
    await page.waitForFunction(expected=>window.__biosphereLab?.ready
      &&window.__biosphereLab.dated.dateMyr===expected,date);
  };

  const originButton=page.locator('#go-to-species-origin'),extinctionButton=page.locator('#go-to-species-extinction');
  assert.equal(await originButton.isEnabled(),true,'the selected species origin can be used as a timeline destination');
  assert.equal(await extinctionButton.isEnabled(),true,'the selected species extinction can be used as a timeline destination');
  assert.match(await page.locator('#species-origin-hint').textContent(),new RegExp(`Origin destination: ${extinct.birthMyr} Myr`));
  assert.match(await page.locator('#species-extinction-hint').textContent(),new RegExp(`Extinction destination: ${extinct.deathMyr} Myr`));
  const appliedBeforeMilestone=await page.evaluate(()=>window.__biosphereLab.dated.dateMyr);
  const originDraft=extinct.birthMyr<20000?extinct.birthMyr+1:extinct.birthMyr-1;
  await page.locator('#date-myr').fill(String(originDraft));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),appliedBeforeMilestone,
    'editing the date before a milestone jump leaves the currently applied timeline date unchanged');
  await originButton.click();
  await page.waitForFunction(expected=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===expected,extinct.birthMyr);
  assert.equal(await page.locator('#date-myr').inputValue(),String(extinct.birthMyr),
    'the origin control applies the exact birth year, replacing any date draft');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),extinct.id,
    'the origin jump keeps the species that supplied the milestone');
  assert.equal(await detailStatus(),'living','the exact origin jump lands on the inclusive first living date');
  const extinctionDraft=extinct.deathMyr>-20000?extinct.deathMyr-1:extinct.deathMyr+1;
  await page.locator('#date-myr').fill(String(extinctionDraft));
  await extinctionButton.click();
  await page.waitForFunction(expected=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===expected,extinct.deathMyr);
  assert.equal(await page.locator('#date-myr').inputValue(),String(extinct.deathMyr),
    'the extinction control applies the exact death year, replacing any later draft');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.selectedSpeciesId),extinct.id,
    'the extinction jump keeps the species that supplied the milestone');
  assert.equal(await detailStatus(),'extinct','the exact extinction jump lands on the first date outside the living interval');

  await applyDate(extinct.birthMyr-1);
  assert.equal(await detailStatus(),'unborn / archive');
  assert.match(await rowTitle(),new RegExp(`unborn \/ archive at selected date ${extinct.birthMyr-1} Myr`));
  await assertTimelineSelection(extinct.birthMyr-1);

  await applyDate(extinct.birthMyr);
  assert.equal(await detailStatus(),'living','the birth date is included in the living interval');
  assert.match(await rowTitle(),new RegExp(`born at ${extinct.birthMyr} Myr; extinct from ${extinct.deathMyr} Myr; living at selected date ${extinct.birthMyr} Myr`));
  await assertTimelineSelection(extinct.birthMyr);

  await applyDate(extinct.deathMyr-1);
  assert.equal(await detailStatus(),'living','the day before extinction remains inside the living interval');
  await assertTimelineSelection(extinct.deathMyr-1);
  await applyDate(extinct.deathMyr);
  assert.equal(await detailStatus(),'extinct','the extinction date is the first date outside the living interval');
  assert.match(await rowTitle(),new RegExp(`extinct from ${extinct.deathMyr} Myr; extinct at selected date ${extinct.deathMyr} Myr`));
  await assertTimelineSelection(extinct.deathMyr);

  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['lineageRowsAreKeyboardButtons','enterRestoresRowFocus','spaceRestoresRowFocus','prebirthArchive','birthDateInclusive','dayBeforeExtinctionLiving','extinctionDateExclusive','selectedLineageAndMarkerTrackDate','originControlJumpsToExactBirthDate','extinctionControlJumpsToExactDeathDate','milestoneJumpsReplaceDateDraft','milestoneJumpsKeepSelectedSpecies'],speciesId:extinct.id,birthMyr:extinct.birthMyr,deathMyr:extinct.deathMyr}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
