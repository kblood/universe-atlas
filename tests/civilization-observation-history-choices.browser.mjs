import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const digest='0'.repeat(64);
const arcs=Array.from({length:120},(_,index)=>{
  const origin=`origin-${String(index).padStart(3,'0')}`;
  const lineageId=`lin:${origin}`;
  return {id:`arc:stub:s01:b0:${lineageId}:0`,lineageId,population:'1',era:0};
});
const observation=(year,sourceTick)=>({
  year,sourceTick,
  annualOutcome:{status:'not-modelled',reason:'This fixture supplies no annual outcome model.'},
  eventIds:[],status:'observed',population:String(arcs.length),era:0,arcs,
});
const artifact={
  schemaVersion:'civ-lab-annual-body-observations-1',scope:'authored-scenario',body:'stub:s01:b0',
  provenance:{domainId:'history-choice-ui-test',seed:'history-choice-ui-seed',modelVersion:'fixture-model-1',inputBundleDigest:digest,manifestDigest:digest,recipeDigest:digest,resultDigest:digest,validation:'source-consistency-and-result-roots; inspection-payloads-not-replayed'},
  interval:{fromYear:0,compiledUntilYear:20,configuredUntilYear:20},
  observationScope:'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope:'domain-wide-compiled-events-through-last-requested-year',
  events:[],observations:[observation(0,'0'),observation(10,'1')],
};

const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('civilization-observation-lab.html',base).href,{waitUntil:'networkidle'});
  await page.locator('#observation-file').setInputFiles({
    name:'many-history-choices.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(artifact)),
  });
  await page.waitForFunction(()=>!document.querySelector('#review').hidden
    &&document.querySelector('#import-status').textContent.includes('Loaded many-history-choices.json'));

  const choicePosition=page.locator('#history-choice-position');
  await page.locator('#next-history-choices').click();
  await page.locator('#next-history-choices').click();
  assert.match(await choicePosition.textContent(),/201–240 of 240 matching arc and lineage choices/);
  const selectedKey=await page.locator('#history-arc option:not([disabled])').last().getAttribute('value');
  assert.ok(selectedKey?.startsWith('lineage:'),'the last page includes a selectable shared-lineage history');
  await page.locator('#history-arc').selectOption(selectedKey);
  await page.locator('#sample-year-input').fill('10');
  await page.locator('#go-to-sample-year').click();
  assert.equal(await page.locator('#sample-year').textContent(),'10');
  const before=await page.locator('#history-rows tr').count();
  assert.equal(before,2,'selected lineage keeps its two exact supplied samples');

  await page.locator('#history-id-filter').fill('no-such-history-choice');
  assert.equal(await page.locator('#history-arc').inputValue(),'');
  assert.match(await page.locator('#history-arc option:checked').textContent(),/Current history is outside this filter/);
  assert.equal(await page.locator('#reveal-current-history-choice').isEnabled(),true);
  await page.locator('#reveal-current-history-choice').click();

  assert.equal(await page.locator('#history-id-filter').inputValue(),'','revealing an excluded selection clears only the conflicting search');
  assert.equal(await page.locator('#history-arc').inputValue(),selectedKey,'the selected lineage remains applied');
  assert.match(await choicePosition.textContent(),/201–240 of 240 matching arc and lineage choices/,'the selected choice page is restored');
  assert.equal(await page.locator('#sample-year').textContent(),'10','the selected supplied year is retained');
  assert.equal(await page.locator('#history-rows tr').count(),before,'the selected timeline history remains unchanged');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'history-arc','keyboard focus returns to the revealed choice');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,base,choices:240,selectedKey,selectedYear:10,historyRows:before}));
}finally{
  await browser.close();
}
