import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Civilization Universe level filter regression',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage(),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('civilization-observation-lab.html',base).href,{waitUntil:'networkidle'});
  await page.evaluate(async()=>{
    const {CivilizationObservationPanel}=await import('/src/civilization-observation-panel.ts');
    const {YEAR_NS}=await import('/src/world-time.ts');
    const seed='universe-level-filter-seed',bodyAddress='G001/C2128,0,1/0/planet/1',originNs=0n;
    const arcs=[
      {id:'arc:early-a',lineageId:'lineage:a',population:'2',era:0},
      {id:'arc:early-b',lineageId:'lineage:b',population:'3',era:0},
      {id:'arc:late',lineageId:'lineage:c',population:'5',era:7},
      {id:'arc:unknown',lineageId:'lineage:d',population:'7',era:null},
    ];
    const row={year:20,sourceTick:'2',annualOutcome:{status:'not-modelled',reason:'No annual outcome model is supplied.'},
      eventIds:[],status:'observed',population:'17',era:7,arcs};
    const loaded={authoring:{envelope:{binding:{universeSeed:seed,bodyAddress,domainId:'level-filter-domain',labBody:'level-filter-body'}}},
      observations:{artifact:{body:'level-filter-body',provenance:{domainId:'level-filter-domain',seed:'level-filter-scenario'},
        interval:{fromYear:20,compiledUntilYear:20,configuredUntilYear:20},eventScope:'fixture domain events',events:[],observations:[row]}},
      originNs,rowIndices:new Map([[20,0]])};
    const panel=new CivilizationObservationPanel();let context={universeSeed:seed,dateNs:originNs+20n*YEAR_NS};
    panel.syncContext({...context,bodyAddress},seed);
    panel.loaded=loaded;panel.key=JSON.stringify([seed,bodyAddress]);panel.universeOpen=true;
    const secondBodyAddress='G001/C2128,0,1/0/planet/2';
    const secondDomainId='second-level-filter-domain',secondLabBody='second-level-filter-body';
    const secondRow={...row,population:'23',era:5,arcs:[{id:'arc:second-planet',lineageId:'lineage:second',population:'23',era:5}]};
    const secondLoaded={authoring:{envelope:{binding:{universeSeed:seed,bodyAddress:secondBodyAddress,
      domainId:secondDomainId,labBody:secondLabBody}}},
      observations:{artifact:{...loaded.observations.artifact,body:secondLabBody,
        provenance:{...loaded.observations.artifact.provenance,domainId:secondDomainId},observations:[secondRow]}},
      originNs,rowIndices:new Map([[20,0]])};
    const target=document.createElement('div');target.id='civilization-universe-level-filter-test';document.body.append(target);
    const planetTarget=document.createElement('div');planetTarget.id='civilization-planet-level-filter-test';document.body.append(planetTarget);
    const getContext=()=>context,seek=dateNs=>{context={...context,dateNs};refresh();};
    const refresh=()=>{target.innerHTML=panel.universeHtml(getContext());panel.bindUniverse(target,getContext,refresh,seek);};
    const refreshPlanet=()=>{planetTarget.innerHTML=panel.html({...context,bodyAddress});panel.bind(planetTarget,()=>({...context,bodyAddress}),refreshPlanet,()=>{});};
    window.__civLevelFilterDateTest={sampleDate:String(context.dateNs),seek:dateNs=>seek(BigInt(dateNs)),
      addSecondPlanetImport:()=>{
        loaded.observations.artifact.observations[0]=row;
        panel.registry.set(panel.key,{loaded,sourceBytes:100,page:0,year:null});
        panel.registry.set(JSON.stringify([seed,secondBodyAddress]),{loaded:secondLoaded,sourceBytes:120,page:0,year:null});
        refresh();
      },
      setNoArcStatus:status=>{loaded.observations.artifact.observations[0]={...row,status,population:null,era:null,arcs:[]};refresh();refreshPlanet();}};
    refresh();
    refreshPlanet();
  });

  const sample=page.locator('#civilization-universe-level-filter-test #civilization-universe-events');
  const levelFilter=sample.locator('#civ-universe-level-filter');
  const planetCurrentFilter=page.locator('#civilization-planet-level-filter-test #civ-current-level-filter');
  const planetSelectedFilter=page.locator('#civilization-planet-level-filter-test #civ-selected-level-filter');
  assert.equal(await planetCurrentFilter.isEnabled(),true,'the current planet filter is available when arc records are supplied');
  assert.equal(await planetSelectedFilter.isEnabled(),true,'the selected sample filter is available when arc records are supplied');
  assert.equal(await sample.getByText('Leveret arc-populationssum:',{exact:false}).count(),1);
  assert.match(await sample.innerText(),/Leveret arc-populationssum: 17/);
  assert.match(await sample.innerText(),/E0 · Forager: 2 · E7 · Stellar engineering: 1 · null \(ukendt \/ ingen observeret æra\): 1/);
  assert.match(await sample.innerText(),/4 matchende arc-records af 4 leverede arc-records/);

  await levelFilter.selectOption('0');
  assert.match(await sample.innerText(),/2 matchende arc-records af 4 leverede arc-records/);
  assert.match(await sample.innerText(),/Leveret arc-populationssum: 17/,
    'filtering visible arcs does not replace the imported sample population total');
  assert.match(await sample.innerText(),/E0 · Forager: 2 · E7 · Stellar engineering: 1 · null \(ukendt \/ ingen observeret æra\): 1/,
    'the distribution continues to describe all supplied arc records');
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:early-a'}).count(),1);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:early-b'}).count(),1);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:late'}).count(),0);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:unknown'}).count(),0);

  const sampleDate=BigInt(await page.evaluate(()=>window.__civLevelFilterDateTest.sampleDate));
  await page.evaluate(date=>window.__civLevelFilterDateTest.seek(date),String(sampleDate+86_400_000_000_000n));
  assert.equal(await levelFilter.isDisabled(),true,'the filter is disabled when the timeline date has no exact imported sample');
  assert.equal(await levelFilter.inputValue(),'0','the selected level remains visible while the current date has no sample');
  assert.match(await sample.innerText(),/Ukendt · ingen leveret observation for denne planets lokale år\/dato\./);

  await page.evaluate(date=>window.__civLevelFilterDateTest.seek(date),String(sampleDate));
  assert.equal(await levelFilter.isEnabled(),true,'returning to the exact imported date re-enables the filter');
  assert.equal(await levelFilter.inputValue(),'0',"returning to the sample restores the user's selected level");
  assert.match(await sample.innerText(),/2 matchende arc-records af 4 leverede arc-records/);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:early-a'}).count(),1);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:late'}).count(),0);

  await levelFilter.selectOption('null');
  assert.match(await sample.innerText(),/1 matchende arc-records af 4 leverede arc-records/);
  assert.match(await sample.innerText(),/niveau Ukendt \/ ingen observeret æra \(null\)/);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:unknown'}).count(),1);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:early-a'}).count(),0,
    'unknown remains a distinct filter value instead of being combined with E0');

  await levelFilter.selectOption('7');
  assert.match(await sample.innerText(),/1 matchende arc-records af 4 leverede arc-records/,
    'the highest supported development level remains selectable on the Universe timeline');
  assert.match(await sample.innerText(),/Leveret arc-populationssum: 17/,
    'the upper-level filter leaves the complete supplied population total visible');
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:late'}).count(),1);
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:unknown'}).count(),0,
    'an E7 filter does not include arcs with unknown level');
  await levelFilter.selectOption('all');
  assert.match(await sample.innerText(),/4 matchende arc-records af 4 leverede arc-records/,
    'returning to all levels restores every supplied arc record');
  assert.equal(await sample.locator('p.code').filter({hasText:'Arc: arc:unknown'}).count(),1,
    'all levels restores the distinct unknown-level arc');
  assert.deepEqual(pageErrors,[]);

  for(const status of ['not-inspected','no-active-arc-observed']){
    await page.evaluate(status=>window.__civLevelFilterDateTest.setNoArcStatus(status),status);
    assert.equal(await levelFilter.isDisabled(),true,`${status} has no development level to filter in the Universe timeline`);
    assert.equal(await planetCurrentFilter.isDisabled(),true,`${status} disables the current planet level filter`);
    assert.equal(await planetSelectedFilter.isDisabled(),true,`${status} disables the selected sample level filter`);
    assert.match(await sample.locator('#civ-universe-level-filter-help').innerText(),/Ingen arc-records er leveret.*Det bekræfter ikke fravær eller udryddelse/);
  }
  await page.evaluate(()=>window.__civLevelFilterDateTest.addSecondPlanetImport());
  const registry=page.locator('#civilization-universe-level-filter-test #civilization-universe-registry');
  await registry.locator('summary').click();
  const secondPlanetCard=registry.locator('[data-civ-registry-key]').filter({hasText:'G001/C2128,0,1/0/planet/2'});
  assert.equal(await secondPlanetCard.count(),1,'the retained second planet has its own registry entry');
  assert.match(await secondPlanetCard.innerText(),/arc:second-planet/);
  assert.match(await secondPlanetCard.innerText(),/Observeret arc-æra: E5/,
    'the second planet card shows its own supplied development level');
  await secondPlanetCard.locator('[data-civ-registry-activate]').click();
  const timeline=page.locator('#civilization-universe-level-filter-test #civilization-universe-events');
  assert.match(await timeline.innerText(),/G001\/C2128,0,1\/0\/planet\/2/);
  assert.match(await timeline.innerText(),/arc:second-planet/);
  assert.match(await timeline.innerText(),/Observeret arc-æra: E5/);
  assert.doesNotMatch(await timeline.innerText(),/arc:early-a|arc:early-b|arc:late|arc:unknown/,
    'activating the second planet does not mix arc identities from the first');
  const firstPlanetCard=registry.locator('[data-civ-registry-key]').filter({hasText:'G001/C2128,0,1/0/planet/1'});
  assert.equal(await firstPlanetCard.count(),1,'the first planet remains separately available after activating the second');
  await firstPlanetCard.locator('[data-civ-registry-activate]').click();
  assert.match(await timeline.innerText(),/G001\/C2128,0,1\/0\/planet\/1/);
  assert.match(await timeline.innerText(),/arc:early-a|arc:early-b/);
  assert.doesNotMatch(await timeline.innerText(),/arc:second-planet/,
    'returning to the first planet restores only its own development records');
  await secondPlanetCard.locator('[data-civ-registry-remove]').click();
  const remainingRegistry=page.locator('#civilization-universe-level-filter-test #civilization-universe-registry');
  assert.equal(await remainingRegistry.locator('[data-civ-registry-key]').count(),0,
    'removing the inactive retained import leaves the active registered planet out of the inactive-card list');
  assert.match(await timeline.innerText(),/arc:early-a|arc:early-b/,
    'removing another planet leaves the active timeline intact');
  assert.deepEqual(await page.evaluate(()=>({tag:document.activeElement?.tagName,details:document.activeElement?.parentElement?.id})),
    {tag:'SUMMARY',details:'civilization-universe-registry'},
    'removing a retained card returns keyboard focus to the refreshed registry summary');
  await remainingRegistry.locator('#civ-registry-clear-all').click();
  assert.equal(await remainingRegistry.locator('[data-civ-registry-key]').count(),0,
    'clear all removes every remaining retained import');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'civ-registry-clear-all',
    'clear all restores focus to its control in the refreshed registry');
  assert.equal(await timeline.count(),0,'clearing the registry also retires the active imported timeline');
  console.log(JSON.stringify({ok:true,checks:['levelFilterLimitsVisibleArcs','upperEraSevenRemainsSelectable','allLevelsRestoresUnknownArcs',
    'samplePopulationAndDistributionRemainUnfiltered','unknownIsDistinct','removeImportRestoresFocus','clearAllRestoresFocus',
    'selectedLevelSurvivesUnsampledDateAndReturn','noArcSamplesDisableLevelFilters',
    'multiPlanetRegistryActivatesDistinctTimelines'],arcs:4}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
