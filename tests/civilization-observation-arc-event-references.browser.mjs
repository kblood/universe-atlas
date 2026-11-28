import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const digest='0'.repeat(64),body='lab:planet',eventId=`${body}|CULTURE|1|arrival-010`;
const eventFor=index=>({id:`${body}|CULTURE|1|arrival-${String(index).padStart(3,'0')}`,dateYear:10,phase:0,ownerId:body,kind:'CULTURE',kindRank:0,intentKey:`arrival-${String(index).padStart(3,'0')}`,tick:'1',
  modelVersion:'fixture-model-1',precision:'year',resolution:'accepted',reason:null,data:{stage:null,outcome:null},causes:[]});
const event=eventFor(10);
const annualOutcome={status:'not-modelled',reason:'This fixture supplies no annual outcome model.'};
const makeArtifact=version=>{
  const v2=version===2;
  const events=v2?Array.from({length:101},(_,index)=>eventFor(index)):[event];
  const eventIds=events.map(item=>item.id);
  const arcs=[
    {id:'arc:lab:planet:lin:source:planet:0',lineageId:'lin:source:planet',population:'42',era:5},
    {id:'arc:lab:planet:lin:source:planet:1',lineageId:'lin:source:planet',population:'0',era:null},
  ];
  if(v2){arcs[0].eventIds=eventIds;arcs[1].eventIds=[];}
  return{
    schemaVersion:`civ-lab-annual-body-observations-${version}`,scope:'authored-scenario',body,
    provenance:{domainId:`arc-event-ui-v${version}`,seed:'arc-event-ui-seed',modelVersion:'fixture-model-1',
      inputBundleDigest:digest,manifestDigest:digest,recipeDigest:digest,resultDigest:digest,
      validation:'source-consistency-and-result-roots; inspection-payloads-not-replayed'},
    interval:{fromYear:0,compiledUntilYear:20,configuredUntilYear:20},
    observationScope:'stepped-civilisation-arcs-in-supplied-inspections',
    eventScope:'domain-wide-compiled-events-through-last-requested-year',
    ...(v2?{arcEventScope:'compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year',
      civilisationEventScope:'compiled event IDs associated with observed civilisation arcs for this body in supplied inspections, filtered through the observation year; null when the source decade is not inspected'}:{}),
    events,observations:[
      {year:0,sourceTick:'0',annualOutcome,eventIds:[],status:'not-inspected',population:null,era:null,arcs:[],...(v2?{civilisationEventIds:null}:{})},
      {year:20,sourceTick:'1',annualOutcome,eventIds,status:'observed',population:'42',era:5,arcs,...(v2?{civilisationEventIds:eventIds}:{})},
    ],
  };
};
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(new URL('civilization-observation-lab.html',base).href,{waitUntil:'networkidle'});
  const load=async(name,value)=>{
    await page.locator('#observation-file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value))});
    await page.waitForFunction(expected=>{
      const status=document.querySelector('#import-status').textContent;
      return status.includes(`Loaded ${expected}`)||status.includes(`Could not import ${expected}`);
    },name);
    assert.match(await page.locator('#import-status').textContent(),new RegExp(`Loaded ${name}`));
    await page.locator('#next-sample').click();
    await page.waitForFunction(()=>document.querySelector('#sample-year').textContent==='20');
  };

  await load('legacy-v1.json',makeArtifact(1));
  assert.equal(await page.locator('#arc-rows tr').count(),2);
  assert.match(await page.locator('#arc-rows tr').first().locator('td').nth(4).textContent(),/Not included in v1 export/,
    'legacy artifacts distinguish unavailable arc-event IDs from an empty v2 list');

  await load('arc-events-v2.json',makeArtifact(2));
  const scopeHelp=await page.locator('#arc-event-scope-help').textContent();
  assert.match(scopeHelp,/source decade/i);
  assert.match(scopeHelp,/do not establish causal relevance, body-address binding/i);
  assert.match(scopeHelp,/complete event coverage/i);
  assert.match(await page.locator('#events-heading').textContent(),/Domain-wide events through this year/,
    'the existing event panel remains explicitly domain-wide');
  const rows=page.locator('#arc-rows tr');
  const linkedCell=rows.nth(0).locator('td').nth(4);
  assert.equal(await linkedCell.locator('details summary').textContent(),'101 source-decade event IDs');
  await linkedCell.locator('details summary').click();
  const arcEventIds=(await linkedCell.locator('pre').textContent()).trim().split('\n');
  assert.equal(arcEventIds.length,101);
  assert.ok(arcEventIds.includes(eventId),'the observed arc exposes its exact v2 event reference');
  assert.match(await rows.nth(1).locator('td').nth(4).textContent(),/No event IDs listed by this inspection/,
    'an empty v2 event list is distinguishable from a missing v1 field');
  const bodyEvents=page.locator('#body-civilisation-event-list .event-record');
  const bodyPosition=page.locator('#body-civilisation-event-position');
  assert.equal(await bodyEvents.count(),50,'body-associated event details are paged to 50 records');
  assert.match(await bodyPosition.textContent(),/Showing 1–50 of 101 body-associated events · page 1 of 3/);
  assert.match(await page.locator('#body-civilisation-event-status').textContent(),/101 supplied event IDs/,
    'the status retains the complete body-associated ID count');
  await page.locator('#next-body-civilisation-events').click();
  assert.equal(await bodyEvents.count(),50);
  assert.match(await bodyEvents.first().locator('p').textContent(),/arrival-050/,
    'the second page continues in source chronology');
  await bodyEvents.first().locator('summary').click();
  await page.locator('#event-kind-filter').fill('CULTURE');
  assert.match(await bodyPosition.textContent(),/Showing 51–100 of 101 body-associated events · page 2 of 3/,
    'unrelated domain filters retain the independent body-event page');
  assert.equal(await bodyEvents.first().getAttribute('open')!==null,true,
    'unrelated domain filters do not rebuild or collapse body-associated event details');
  await page.locator('#next-body-civilisation-events').click();
  assert.equal(await bodyEvents.count(),1,'the final page contains only the remaining record');
  assert.match(await bodyPosition.textContent(),/Showing 101–101 of 101 body-associated events · page 3 of 3/);
  await page.locator('#previous-body-civilisation-events').click();
  assert.equal(await bodyEvents.count(),50);
  await page.locator('#previous-sample').click();
  assert.match(await page.locator('#body-civilisation-event-status').textContent(),/source decade was not inspected/,
    'date selection restores the existing unknown-association state');
  assert.equal(await page.locator('#body-civilisation-event-list .event-record').count(),0);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,legacyScopeExplicit:true,arcEventIdVisible:true,emptyV2DistinctFromV1:true,domainWideEventsRetained:true,bodyEventsPaged:true,chronologyRetained:true,bodyPageIndependent:true,unknownStateRetained:true}));
}finally{await browser.close();}
