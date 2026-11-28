import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const yearNs=31557600000000000n;
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage();
  const pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('civilization-observation-lab.html',base).href,{waitUntil:'networkidle'});
  await page.evaluate(async()=>{
    const {CivilizationObservationPanel}=await import('/src/civilization-observation-panel.ts');
    const {YEAR_NS}=await import('/src/world-time.ts');
    const panel=new CivilizationObservationPanel(),seed='universe-arc-history-seed';
    const bodyAddress='G001/C2128,0,1/0/planet/1',otherBodyAddress='G001/C2128,0,2/0/planet/1',gapBodyAddress='G001/C2128,0,3/0/planet/1',lineageId='lin:history-origin',arcId='arc:history-body:lin:history-origin:0';
    const arc=(era,population)=>({id:arcId,lineageId,population:String(population),era});
    const row=(year,level)=>({year,sourceTick:String(year===50?4:Math.floor(year/10)),annualOutcome:{status:'not-modelled',reason:'Annual lineage outcomes are not supplied.'},
      eventIds:year>=3?['first-domain-event']:[],status:'observed',population:'7',era:level,arcs:[arc(level,7)]});
    const event=(id,dateYear)=>({id,dateYear,phase:0,ownerId:`owner-${id}`,kind:'DOMAIN_NOTE',kindRank:0,intentKey:id,
      precision:'year',resolution:'committed',reason:null,data:{stage:'declared',outcome:'unknown'},params:null,refs:[]});
    const rows=Array.from({length:51},(_,year)=>row(year,year===20?4:year===45?7:2)),loaded={
      authoring:{envelope:{binding:{universeSeed:seed,bodyAddress,domainId:'history-domain',labBody:'history-body'}}},
      observations:{artifact:{body:'history-body',provenance:{domainId:'history-domain',seed:'history-scenario'},
        interval:{fromYear:0,compiledUntilYear:50,configuredUntilYear:50},eventScope:'fixture domain events',events:[event('first-domain-event',3)],observations:rows}},
      originNs:0n,rowIndices:new Map(rows.map((item,index)=>[item.year,index])),
    };
    const otherRows=[row(0,6),row(20,7)],otherLoaded={
      authoring:{envelope:{binding:{universeSeed:seed,bodyAddress:otherBodyAddress,domainId:'other-history-domain',labBody:'other-history-body'}}},
      observations:{artifact:{body:'other-history-body',provenance:{domainId:'other-history-domain',seed:'other-history-scenario'},
        interval:{fromYear:0,compiledUntilYear:20,configuredUntilYear:20},eventScope:'other fixture domain events',events:[event('second-domain-event',7)],observations:otherRows}},
      originNs:100000n,rowIndices:new Map([[0,0],[20,1]]),
    };
    const gapRows=[row(0,1),row(40,6)].map(item=>({...item,eventIds:[]})),gapLoaded={
      authoring:{envelope:{binding:{universeSeed:seed,bodyAddress:gapBodyAddress,domainId:'gap-history-domain',labBody:'gap-history-body'}}},
      observations:{artifact:{body:'gap-history-body',provenance:{domainId:'gap-history-domain',seed:'gap-history-scenario'},
        interval:{fromYear:0,compiledUntilYear:40,configuredUntilYear:40},eventScope:'gap fixture events',events:[],observations:gapRows}},
      originNs:100000n,rowIndices:new Map([[0,0],[40,1]]),
    };
    panel.syncContext({universeSeed:seed,bodyAddress,dateNs:20n*YEAR_NS},seed);
    panel.loaded=loaded;panel.key=JSON.stringify([seed,bodyAddress]);panel.universeOpen=true;
    panel.registry.set(JSON.stringify([seed,otherBodyAddress]),{loaded:otherLoaded,sourceBytes:2,page:0,year:null});
    panel.registry.set(JSON.stringify([seed,gapBodyAddress]),{loaded:gapLoaded,sourceBytes:3,page:0,year:null});
    panel.registryOpen=true;
    const target=document.createElement('div');target.id='civ-universe-test';document.body.append(target);
    let universeDate=20n*YEAR_NS+100000n;
    const ctx=()=>({universeSeed:seed,dateNs:universeDate});
    window.__universeArcHistoryResult=null;
    const seek=(date,binding)=>{window.__universeArcHistoryResult={date:String(date),seed:binding.universeSeed,address:binding.bodyAddress};};
    const refresh=()=>{target.innerHTML=panel.universeHtml(ctx());panel.bindUniverse(target,ctx,refresh,seek);};
    window.__setUniverseArcHistoryDate=year=>{universeDate=BigInt(year)*YEAR_NS+100000n;};
    window.__setUniverseArcHistoryExactDate=year=>{universeDate=BigInt(year)*YEAR_NS;};
    window.__refreshUniverseArcHistory=refresh;
    refresh();

    const presenceAddress='G001/C2128,0,4/0/planet/1',presencePanel=new CivilizationObservationPanel();
    const otherArc={id:'arc:history-body:lin:other-origin:0',lineageId:'lin:other-origin',population:'9',era:1};
    const uninspected=year=>({...row(year,null),sourceTick:'1',eventIds:[],status:'not-inspected',population:null,era:null,arcs:[]});
    const noActive=year=>({...row(year,null),sourceTick:'3',eventIds:[],status:'no-active-arc-observed',population:'0',era:null,arcs:[]});
    const otherOnly=year=>({...row(year,1),sourceTick:'4',eventIds:[],population:'9',era:1,arcs:[otherArc]});
    const presenceRows=[row(0,2),uninspected(10),uninspected(20),noActive(30),otherOnly(40),otherOnly(50)];
    const presenceLoaded={authoring:{envelope:{binding:{universeSeed:seed,bodyAddress:presenceAddress,domainId:'presence-domain',labBody:'presence-body'}}},
      observations:{artifact:{body:'presence-body',provenance:{domainId:'presence-domain',seed:'presence-scenario'},interval:{fromYear:0,compiledUntilYear:50,configuredUntilYear:50},
        eventScope:'presence fixture events',events:[],observations:presenceRows}},originNs:0n,rowIndices:new Map(presenceRows.map((item,index)=>[item.year,index]))};
    presencePanel.syncContext({universeSeed:seed,bodyAddress:presenceAddress,dateNs:0n},seed);
    presencePanel.loaded=presenceLoaded;presencePanel.key=JSON.stringify([seed,presenceAddress]);presencePanel.universeOpen=true;presencePanel.arcHistory={id:arcId,lineageId,page:0};
    const presenceTarget=document.createElement('div');presenceTarget.id='civ-universe-arc-presence-test';document.body.append(presenceTarget);
    const presenceContext=()=>({universeSeed:seed,dateNs:0n});
    const presenceSeek=(date,binding)=>{window.__arcPresenceSeek={date:String(date),seed:binding.universeSeed,address:binding.bodyAddress};};
    const presenceRefresh=()=>{presenceTarget.innerHTML=presencePanel.universeHtml(presenceContext());presencePanel.bindUniverse(presenceTarget,presenceContext,presenceRefresh,presenceSeek);};
    window.__refreshArcPresence=presenceRefresh;
    presenceRefresh();
    presencePanel.open=true;
    const presencePlanetTarget=document.createElement('div');presencePlanetTarget.id='civ-planet-arc-presence-test';document.body.append(presencePlanetTarget);
    const presencePlanetContext=()=>({universeSeed:seed,bodyAddress:presenceAddress,dateNs:0n});
    const presencePlanetRefresh=()=>{presencePlanetTarget.innerHTML=presencePanel.html(presencePlanetContext());
      presencePanel.bind(presencePlanetTarget,presencePlanetContext,presencePlanetRefresh,date=>{window.__arcPresencePlanetSeek=String(date);});};
    presencePlanetRefresh();
  });

  const firstPlanetTimeline=page.locator('#civ-universe-test #civilization-universe-events');
  const firstPlanetText=await firstPlanetTimeline.innerText();
  assert.match(firstPlanetText,/G001\/C2128,0,1\/0\/planet\/1/);
  assert.match(firstPlanetText,/Observeret arc-æra: E4/,
    'the active planet shows the level supplied at this shared Universe date');
  assert.doesNotMatch(firstPlanetText,/Observeret arc-æra: E6|Observeret arc-æra: E7/,
    'the active planet does not borrow another planet’s supplied level');
  await page.evaluate(()=>{window.__setUniverseArcHistoryExactDate(45);window.__refreshUniverseArcHistory();});
  const lateSample=page.locator('#civ-universe-test #civilization-universe-events [data-civ-universe-sample-seek="45"]');
  assert.equal(await lateSample.count(),1,'the exact current sample is moved onto the visible date page after a timeline date change');
  assert.equal(await lateSample.getAttribute('aria-current'),'date','the matching late sample is marked current');
  assert.match(await lateSample.innerText(),/Importeret år 45/);
  await page.evaluate(()=>{window.__setUniverseArcHistoryDate(20);window.__refreshUniverseArcHistory();});
  const retainedPlanets=page.locator('#civ-universe-test #civilization-universe-registry [data-civ-registry-key]');
  assert.equal(await retainedPlanets.count(),2,'both other completed planet imports are retained separately');
  const retainedPlanet=retainedPlanets.filter({hasText:'G001/C2128,0,2/0/planet/1'});
  assert.equal(await retainedPlanet.count(),1,'the exact-date companion planet has its own registry entry');
  const retainedPlanetText=await retainedPlanet.innerText();
  assert.match(retainedPlanetText,/G001\/C2128,0,2\/0\/planet\/1/);
  assert.ok(retainedPlanetText.includes(`Deklareret sampledato: ${100000n+20n*yearNs} ns`),
    'the retained planet reports its own exact sample origin at the current Universe date');
  assert.match(retainedPlanetText,/Observeret arc-æra: E7/,
    'the other planet keeps its separately supplied level at the same Universe date');
  assert.doesNotMatch(retainedPlanetText,/Observeret arc-æra: E6/,
    'the second planet does not substitute its earlier supplied level for the current sample');
  const gapPlanet=retainedPlanets.filter({hasText:'G001/C2128,0,3/0/planet/1'});
  assert.equal(await gapPlanet.count(),1,'the planet with a gap at this shared Universe date has its own registry entry');
  const gapPlanetText=await gapPlanet.innerText();
  assert.match(gapPlanetText,/Ukendt · ingen leveret observation for denne planets lokale år\/dato/,
    'a retained planet with only year-0 and year-40 samples remains unknown at the shared year-20 date');
  assert.doesNotMatch(gapPlanetText,/Observeret arc-æra: E[1-7]|arc:history-body:/,
    'the gap planet does not inherit either neighboring level or arc identity');

  const openHistory=page.locator('#civ-universe-test [data-civ-arc-history-open="universe-current"]');
  assert.equal(await openHistory.count(),1,'the selected simultaneous Universe sample exposes its exact arc-history action');
  await page.evaluate(()=>{window.__staleCurrentArcHistoryButton=document.querySelector('#civ-universe-test [data-civ-arc-history-open="universe-current"]');});
  await page.evaluate(()=>window.__setUniverseArcHistoryDate(0));
  await page.evaluate(()=>window.__staleCurrentArcHistoryButton.click());
  assert.equal(await page.locator('#civ-universe-test section[aria-label="Præcis importeret arc-historik"]').count(),0,
    'an action created for the former current year cannot open history after the Atlas date changes');
  await page.evaluate(()=>{window.__setUniverseArcHistoryDate(20);window.__refreshUniverseArcHistory();});
  const sourceArcIdentity=await openHistory.evaluate(button=>({
    section:button.dataset.civArcHistoryOpen,row:button.dataset.civArcHistoryRow,index:button.dataset.civArcHistoryIndex,
  }));
  await openHistory.click();
  const history=page.locator('#civ-universe-test section[aria-label="Præcis importeret arc-historik"]');
  await history.waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'civ-arc-history-close',
    'opening exact arc history moves keyboard focus to its close control after the panel rerenders');
  await history.getByRole('button',{name:'Luk arc-historik'}).click();
  assert.deepEqual(await page.evaluate(()=>({
    section:document.activeElement?.getAttribute('data-civ-arc-history-open'),
    row:document.activeElement?.getAttribute('data-civ-arc-history-row'),
    index:document.activeElement?.getAttribute('data-civ-arc-history-index'),
  })),sourceArcIdentity,'closing arc history restores focus to the exact source arc action');
  await openHistory.click();
  await history.waitFor({state:'visible'});
  assert.match(await history.innerText(),/Alle leverede observationsrækker vises kronologisk/);
  assert.match(await history.innerText(),/Forskelle i observeret niveau er ikke overgangsdatoer eller milepæle/);
  assert.match(await history.innerText(),/Observeret arc-æra: E2/);
  assert.match(await history.innerText(),/Observeret arc-æra: E4/);
  await history.getByRole('button',{name:'Gå til deklareret sampledato · år 0'}).click();
  await page.waitForFunction(()=>window.__universeArcHistoryResult!==null);
  assert.deepEqual(await page.evaluate(()=>window.__universeArcHistoryResult),{
    date:'0',seed:'universe-arc-history-seed',address:'G001/C2128,0,1/0/planet/1',
  },'history navigation preserves exact sample date and captured Universe/planet binding');
  await page.evaluate(()=>{window.__universeArcHistoryResult=null;});
  const firstEventSeek=page.locator('#civ-universe-test #civilization-universe-events [data-civ-event-seek="0"]');
  assert.equal(await firstEventSeek.count(),1,'the imported domain event has an exact-date seek action');
  await firstEventSeek.click();
  await page.waitForFunction(()=>window.__universeArcHistoryResult!==null);
  assert.deepEqual(await page.evaluate(()=>window.__universeArcHistoryResult),{
    date:await page.evaluate(async()=>{const {YEAR_NS}=await import('/src/world-time.ts');return String(3n*YEAR_NS);}),seed:'universe-arc-history-seed',address:'G001/C2128,0,1/0/planet/1',
  },'a domain event adds its nonzero local year to the active imported planet origin');
  await page.evaluate(()=>{
    window.__universeArcHistoryResult=null;
    window.__stalePlanetHistoryButton=document.querySelector('#civ-universe-test #civilization-universe-events [data-civ-universe-sample-seek="0"]');
    window.__stalePlanetEventButton=document.querySelector('#civ-universe-test #civilization-universe-events [data-civ-event-seek="0"]');
  });
  await retainedPlanet.locator('[data-civ-registry-activate]').click();
  await page.waitForFunction(()=>document.querySelector('#civilization-universe-events summary').textContent.includes('G001/C2128,0,2/0/planet/1'));
  const secondPlanetText=await page.locator('#civ-universe-test #civilization-universe-events').innerText();
  assert.match(secondPlanetText,/Observeret arc-æra: E7/,
    'activating the retained import switches the active timeline to that planet’s current level');
  assert.doesNotMatch(secondPlanetText,/Observeret arc-æra: E4/,
    'activation does not combine levels from the previous planet');
  await page.evaluate(()=>window.__stalePlanetHistoryButton.click());
  assert.equal(await page.evaluate(()=>window.__universeArcHistoryResult),null,'a detached history action from the previous planet cannot seek under the newly active import');
  await page.evaluate(()=>window.__stalePlanetEventButton.click());
  assert.equal(await page.evaluate(()=>window.__universeArcHistoryResult),null,'a detached domain-event action from the previous planet cannot seek under the newly active import');
  await page.locator('#civ-universe-test #civilization-universe-events [data-civ-universe-sample-seek="0"]').click();
  await page.waitForFunction(()=>window.__universeArcHistoryResult!==null);
  assert.deepEqual(await page.evaluate(()=>window.__universeArcHistoryResult),{
    date:'100000',seed:'universe-arc-history-seed',address:'G001/C2128,0,2/0/planet/1',
  },'the second imported planet keeps its own declared origin and address when activated from the Universe registry');
  await page.evaluate(()=>{window.__universeArcHistoryResult=null;});
  const secondEventSeek=page.locator('#civ-universe-test #civilization-universe-events [data-civ-event-seek="0"]');
  assert.equal(await secondEventSeek.count(),1,'the newly active planet has its own imported domain event');
  await secondEventSeek.click();
  await page.waitForFunction(()=>window.__universeArcHistoryResult!==null);
  assert.deepEqual(await page.evaluate(()=>window.__universeArcHistoryResult),{
    date:await page.evaluate(async()=>{const {YEAR_NS}=await import('/src/world-time.ts');return String(100000n+7n*YEAR_NS);}),seed:'universe-arc-history-seed',address:'G001/C2128,0,2/0/planet/1',
  },'the second domain event adds its nonzero year to its own origin and retains the second planet binding');
  const presenceTimeline=page.locator('#civ-universe-arc-presence-test section[aria-label="Præcis importeret arc-historik"]');
  assert.match(await presenceTimeline.innerText(),/1–6 af 6 leverede observationsrækker for denne arc/,
    'selected arc history includes every supplied annual row, not just rows where the arc is present');
  const presenceText=await presenceTimeline.innerText();
  assert.match(presenceText,/Importeret år 0[\s\S]*Observeret arc-æra: E2/,
    'an exact matching row shows its supplied development level');
  assert.match(presenceText,/Importeret år 10[\s\S]*not-inspected[\s\S]*dette år blev ikke inspiceret/,
    'a supplied uninspected row is explicit and keeps arc state unknown');
  assert.match(presenceText,/Importeret år 20[\s\S]*not-inspected[\s\S]*dette år blev ikke inspiceret/,
    'all annual rows sharing the uninspected source tick retain that state');
  assert.match(presenceText,/Importeret år 30[\s\S]*no-active-arc-observed[\s\S]*Ingen stepped arc leveret/,
    'a no-active-arc inspection remains distinct from an uninspected year');
  assert.match(presenceText,/Importeret år 40[\s\S]*observed[\s\S]*leverede ikke denne præcise arc/,
    'an inspected row containing another arc does not invent this arc’s level or population');
  assert.match(presenceText,/Ikke-inspicerede år, rækker uden denne arc og år uden en leveret sample er ukendte/,
    'timeline guidance keeps missing observations distinct from inferred transitions');
  await presenceTimeline.getByRole('button',{name:'Gå til deklareret sampledato · år 40'}).click();
  await page.waitForFunction(()=>window.__arcPresenceSeek!==undefined);
  assert.deepEqual(await page.evaluate(()=>window.__arcPresenceSeek),{
    date:String(40n*yearNs),seed:'universe-arc-history-seed',address:'G001/C2128,0,4/0/planet/1',
  },'a row without the selected arc still navigates to its exact declared sample under the bound planet identity');
  const planetPresence=page.locator('#civ-planet-arc-presence-test section[aria-label="Præcis importeret arc-historik"]');
  assert.match(await planetPresence.innerText(),/1–6 af 6 leverede observationsrækker for denne arc/,
    'the planet-level arc timeline uses the same complete supplied-row scope');
  await planetPresence.getByRole('button',{name:'Gå til deklareret sampledato · år 40'}).click();
  assert.equal(await page.evaluate(()=>window.__arcPresencePlanetSeek),String(40n*yearNs),
    'the planet panel can inspect an exact supplied row where this arc has no record');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,arcHistoryRows:51,arcObservationStates:['present','not-inspected','no-active-arc-observed','inspected-without-selected-arc'],developmentLevelsByPlanet:{first:['E2','E4'],second:['E6','E7']},sameDateLevels:['E4','E7'],gapPlanetUnknownAtSharedDate:true,currentSamplePaginationFollowsDate:true,inferredMilestones:false,staleCurrentDateActionDiscarded:true,stalePlanetSeekDiscarded:true,staleEventSeekDiscarded:true,secondPlanetBindingRetained:true,domainEventBindings:2}));
}finally{
  await browser.close();
}
