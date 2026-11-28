import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Animal World Finder pagination',capture:false,timeoutMs:30000});
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    window.__animalWorldCursorCalls=[];
    const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker{
      postMessage(message,...transfer){
        if(message?.kind!=='animal-worlds')return super.postMessage(message,...transfer);
        const freshSearch=window.__animalWorldFreshSearch;
        if(freshSearch){
          freshSearch.dateNs=message.args.dateNs;window.__animalWorldFreshSearchResult={dateNs:message.args.dateNs};window.__animalWorldFreshSearch=null;
          const world={id:'G001/C2128,0,1/0/planet/3',name:'Vespara',systemId:'G001/C2128,0,1/0',systemName:'Maithea system',
            animalSpeciesCount:1,plantSpeciesCount:1,forestPossible:false,stage:'complex'};
          const result={worlds:[world],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'};
          queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:message.id,result:{...result,
            galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs}}})));
          return;
        }
        const systemContinuation=window.__animalWorldSystemContinuation;
        if(systemContinuation){
          systemContinuation.cursors.push(message.args.cursor??null);
          const result=systemContinuation.pages[systemContinuation.calls++];
          queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:message.id,result:{...result,
            galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs}}})));
          return;
        }
        const staleContinuation=window.__animalWorldStaleContinuation;
        if(staleContinuation){
          staleContinuation.cursors.push(message.args.cursor??null);
          const first={id:'G001/C2128,0,1/0/planet/1',name:'Maithea',systemId:'G001/C2128,0,1/0',systemName:'Maithea system',
            animalSpeciesCount:3,plantSpeciesCount:2,forestPossible:true,stage:'complex'};
          const second={...first,id:'G001/C2128,0,1/0/planet/2',name:'Tarell'};
          const callIndex=staleContinuation.calls++;
          if(callIndex===1&&staleContinuation.failNext){
            staleContinuation.failNext=false;
            const data={id:message.id,error:'controlled continuation worker failure'};
            queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
            return;
          }
          if(callIndex===1&&staleContinuation.sameCursorNext){
            staleContinuation.sameCursorNext=false;
            const result={worlds:[second],scannedSystems:1,totalSystems:1,nextIndex:1,
              nextCursor:{systemIndex:0,planetIndex:2},exhausted:false,limitedBy:'results'};
            const data={id:message.id,result:{...result,galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs}};
            queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
            return;
          }
          const result=callIndex===0?{worlds:[first],scannedSystems:1,totalSystems:1,nextIndex:1,
            nextCursor:{systemIndex:0,planetIndex:2},exhausted:false,limitedBy:'results'}:
            callIndex===1&&staleContinuation.duplicateNext
              ?{worlds:[first],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'}
              :{worlds:[second],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'};
          if(callIndex===1&&staleContinuation.duplicateNext)staleContinuation.duplicateNext=false;
          const data={id:message.id,result:{...result,galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs}};
          if(callIndex>0&&staleContinuation.delayNext){
            staleContinuation.delayNext=false;
            window.__releaseAnimalWorldContinuation=()=>queueMicrotask(()=>{
              this.dispatchEvent(new MessageEvent('message',{data}));window.__animalWorldContinuationDelivered=true;
            });
            return;
          }
          queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
          return;
        }
        const calls=window.__animalWorldCursorCalls,callIndex=calls.length;
        calls.push(message.args.cursor??null);
        const first={id:'G001/C2128,0,1/0/planet/1',name:'Maithea',systemId:'G001/C2128,0,1/0',systemName:'Maithea system',
          animalSpeciesCount:3,plantSpeciesCount:2,forestPossible:true,stage:'complex'};
        const second={...first,id:'G001/C2128,0,1/0/planet/2',name:'Tarell'};
        const result=callIndex===0?{worlds:[first],scannedSystems:1,totalSystems:1,nextIndex:1,
          nextCursor:{systemIndex:0,planetIndex:2},exhausted:false,limitedBy:'results'}:
          {worlds:[second],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'};
        queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:message.id,result:{...result,
          galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs}}})));
      }
    };
  });
  await page.goto(`${base}?seed=LETHRA-001&g=G001`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy',undefined,{timeout:90000});

  await page.locator('#find-animal-worlds').focus();
  await page.locator('#find-animal-worlds').press('Enter');
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'find-animal-worlds',
    'a keyboard-started search returns focus to its available search control after results replace the busy panel');
  assert.equal(await page.locator('#more-animal-worlds').textContent(),'Continue within this system');
  assert.match(await page.locator('#animal-world-finder').innerText(),/continue at planet 3 in the current system/i);
  const mobileTargetHeights=[];
  for(const width of [320,520,800]){
    await page.setViewportSize({width,height:800});
    mobileTargetHeights.push(await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth,
      buttons:[...document.querySelectorAll('#animal-world-finder button')].map(button=>({id:button.id||button.dataset.animalWorld,
        height:button.getBoundingClientRect().height}))})));
  }
  assert.ok(mobileTargetHeights.every(layout=>layout.documentWidth<=layout.width),
    'the Finder remains within the mobile/tablet viewport');
  assert.ok(mobileTargetHeights.every(layout=>layout.buttons.length===3&&layout.buttons.every(button=>button.height>=44)),
    'search, planet-result and continuation buttons all meet the 44 px target through 800 px');
  await page.setViewportSize({width:1280,height:900});

  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,'continuation retains the earlier result');
  assert.deepEqual(await page.evaluate(()=>window.__animalWorldCursorCalls),[null,{systemIndex:0,planetIndex:2}],
    'the UI passes the exact in-system cursor to the worker');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^2 planets found at /);
  assert.equal(await page.locator('#more-animal-worlds').count(),0,'an exhausted supplied list has no continuation button');

  await page.evaluate(()=>{window.__animalWorldSystemContinuation={calls:0,cursors:[],pages:[
    {worlds:[{id:'G001/C2128,0,1/0/planet/1',name:'Maithea',systemId:'G001/C2128,0,1/0',systemName:'Maithea system',
      animalSpeciesCount:3,plantSpeciesCount:2,forestPossible:true,stage:'complex'}],scannedSystems:1,totalSystems:2,nextIndex:1,
      nextCursor:{systemIndex:1,planetIndex:0},exhausted:false,limitedBy:'systems'},
    {worlds:[{id:'G001/C2128,0,2/0/planet/1',name:'Orvessa',systemId:'G001/C2128,0,2/0',systemName:'Orvessa system',
      animalSpeciesCount:2,plantSpeciesCount:1,forestPossible:false,stage:'complex'}],scannedSystems:1,totalSystems:2,nextIndex:2,
      nextCursor:null,exhausted:true,limitedBy:'exhausted'},
  ]};});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  assert.equal(await page.locator('#more-animal-worlds').textContent(),'Search more stars',
    'a system-level cursor offers continuation into later supplied stars');
  assert.match(await page.locator('#animal-world-finder').innerText(),/Paused at the per-batch system budget/);
  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,2/0/planet/1"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,
    'continuing to another star retains the first system result and appends the second');
  assert.deepEqual(await page.evaluate(()=>window.__animalWorldSystemContinuation.cursors),[
    null,{systemIndex:1,planetIndex:0},
  ],'the UI forwards the system-level cursor unchanged');
  assert.equal(await page.locator('#more-animal-worlds').count(),0,
    'an exhausted multi-system continuation removes the continuation control');

  await page.evaluate(()=>{window.__animalWorldSystemContinuation=null;
    window.__animalWorldStaleContinuation={calls:0,delayNext:false,failNext:true,cursors:[]};});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.locator('#more-animal-worlds').focus();
  await page.locator('#more-animal-worlds').press('Enter');
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent
    .includes('The previous 1 result'));
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'more-animal-worlds',
    'a failed keyboard continuation returns focus to the retry control');
  assert.equal(await page.locator('[data-animal-world]').count(),1,
    'a failed continuation retains the earlier result batch');
  assert.equal(await page.locator('#more-animal-worlds').isEnabled(),true,
    'a failed continuation keeps its cursor available for retry');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/retry Search more stars/);
  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,
    'retry appends the next page to the retained results without duplication');
  assert.deepEqual(await page.evaluate(()=>window.__animalWorldStaleContinuation.cursors),[
    null,{systemIndex:0,planetIndex:2},{systemIndex:0,planetIndex:2},
  ],'the retry sends the exact failed continuation cursor again');

  await page.evaluate(()=>{window.__animalWorldStaleContinuation={calls:0,delayNext:false,failNext:false,duplicateNext:true,cursors:[]};});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.locator('#more-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent
    .includes('The previous 1 result'));
  assert.equal(await page.locator('[data-animal-world]').count(),1,
    'a continuation that repeats a prior planet is rejected without duplicating the valid result');
  assert.equal(await page.locator('#more-animal-worlds').isEnabled(),true,
    'rejecting a duplicate preserves the failed page cursor for retry');
  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,
    'retry from the retained cursor appends the next unique planet once');
  assert.deepEqual(await page.evaluate(()=>window.__animalWorldStaleContinuation.cursors),[
    null,{systemIndex:0,planetIndex:2},{systemIndex:0,planetIndex:2},
  ],'duplicate-page rejection retries the exact continuation cursor');

  await page.evaluate(()=>{window.__animalWorldStaleContinuation={calls:0,delayNext:false,sameCursorNext:true,cursors:[]};});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.locator('#more-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent
    .includes('The previous 1 result'));
  assert.equal(await page.locator('[data-animal-world]').count(),1,
    'a continuation that repeats its cursor is rejected without replacing prior results');
  assert.equal(await page.locator('#more-animal-worlds').isEnabled(),true,
    'rejecting a non-advancing cursor keeps the prior cursor available for retry');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/cursor did not advance/i);
  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,
    'a corrected retry advances from the retained cursor and appends exactly one result');
  assert.deepEqual(await page.evaluate(()=>window.__animalWorldStaleContinuation.cursors),[
    null,{systemIndex:0,planetIndex:2},{systemIndex:0,planetIndex:2},
  ],'the retry repeats the exact prior cursor after rejecting a non-advancing response');

  await page.evaluate(()=>{window.__animalWorldStaleContinuation={calls:0,delayNext:false,cursors:[]};});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.evaluate(()=>{window.__animalWorldStaleContinuation.delayNext=true;window.__animalWorldContinuationDelivered=false;});
  await page.locator('#more-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.locator('#timeline').evaluate(element=>{if(!element.open)element.querySelector('summary').click();});
  await page.locator('#date-years').fill('0');
  await page.locator('#time-apply').click();
  await page.waitForFunction(()=>window.__atlas?.date.offsetNs==='0');
  assert.equal(await page.locator('[data-animal-world]').count(),0,'changing the query date clears the earlier batch during a pending continuation');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/);
  await page.evaluate(()=>window.__releaseAnimalWorldContinuation());
  await page.waitForFunction(()=>window.__animalWorldContinuationDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('[data-animal-world]').count(),0,'a late continuation cannot append prior-date planets to the fresh Finder');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/);
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,'an abandoned continuation cannot leave search disabled');

  await page.evaluate(()=>{window.__animalWorldStaleContinuation={calls:0,delayNext:false,cursors:[]};});
  await page.locator('#timeline').evaluate(element=>{if(element.open)element.querySelector('summary').click();});
  assert.equal(await page.locator('#timeline').evaluate(element=>element.open),false);
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.locator('#more-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),2,'the old date has two visible result planets before replacement');
  await page.evaluate(()=>{window.__animalWorldFreshSearch={dateNs:null};});
  await page.locator('#timeline').evaluate(element=>{if(!element.open)element.querySelector('summary').click();});
  await page.locator('#date-years').fill('1');
  await page.locator('#time-apply').click();
  await page.waitForFunction(()=>window.__atlas?.date.offsetNs==='31557600000000000');
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'a date change removes the earlier two-planet batch');
  assert.equal(await page.locator('#more-animal-worlds').count(),0,
    'a previous date cursor cannot continue against the new timeline date');
  await page.locator('#timeline').evaluate(element=>{if(element.open)element.querySelector('summary').click();});
  assert.equal(await page.locator('#timeline').evaluate(element=>element.open),false);
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/3"]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-animal-world]').count(),1,
    'a fresh shorter result replaces the earlier two-planet page instead of appending to it');
  assert.equal(await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').count(),0);
  assert.equal(await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/2"]').count(),0);
  assert.equal(await page.locator('#more-animal-worlds').count(),0,
    'the fresh exhausted query does not retain the previous date cursor');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /);
  assert.equal(await page.evaluate(()=>window.__animalWorldFreshSearchResult.dateNs),'31557600000000000',
    'the smaller replacement page is bound to the newly selected exact date');

  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({cursorForwarded:true,priorResultsRetained:true,lastSystemContinuation:true,
    systemContinuationForwarded:true,multiSystemResultsRetained:true,
    freshDateResultsReplacePriorBatch:true,
    staleContinuationDiscarded:true,searchRetryAvailable:true,duplicateContinuationRejected:true,
    duplicateRejectionPreservesRetryCursor:true,nonAdvancingContinuationRejected:true,
    nonAdvancingContinuationRetrySucceeded:true,mobileFinderTouchTargets:true}));
}finally{
  await browser.close();
  await lock.release();
}
