import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Animal World Finder stale worker',capture:false,timeoutMs:30000});
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    const NativeWorker=window.Worker;
    window.__animalWorldWorkerTerminations=0;
    const nativeSetTimeout=window.setTimeout.bind(window);
    window.__animalWorldSearchTimeouts=[];
    window.setTimeout=(callback,delay,...args)=>{
      if(delay!==60000)return nativeSetTimeout(callback,delay,...args);
      const timer=nativeSetTimeout(()=>{},delay);
      window.__animalWorldSearchTimeouts.push({timer,fired:false,fire:()=>callback(...args)});
      return timer;
    };
    window.__fireLatestAnimalWorldSearchTimeout=()=>{
      const timeout=[...window.__animalWorldSearchTimeouts].reverse().find(entry=>!entry.fired);
      if(!timeout)throw new Error('No pending animal-world timeout is available');
      timeout.fired=true;timeout.fire();
    };
    window.Worker=class extends NativeWorker{
      constructor(...args){
        if(window.__animalWorldThrowNextWorkerConstruction===true&&String(args[0]).includes('animal-world-worker')){
          window.__animalWorldThrowNextWorkerConstruction=false;
          throw new Error('controlled animal-world worker construction failure');
        }
        super(...args);
      }
      postMessage(message,...transfer){
        if(message?.kind!=='animal-worlds')return super.postMessage(message,...transfer);
        this.__animalWorldSearchWorker=true;
        const worker=this;
        if(window.__animalWorldFailNextSearch===true){
          window.__animalWorldFailNextSearch=false;
          const data={id:message.id,error:'controlled animal-world worker failure'};
          queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data})));
          return;
        }
        if(window.__animalWorldStallNextSearch===true){
          window.__animalWorldStallNextSearch=false;
          return;
        }
        if(window.__animalWorldMessageError===true){
          window.__animalWorldMessageError=false;
          window.__animalWorldMessageErrorSent=true;
          window.__animalWorldMessageErrorHandler=typeof worker.onmessageerror;
          queueMicrotask(()=>window.__animalWorldMessageErrorDispatchResult=worker.dispatchEvent(new Event('messageerror')));
          return;
        }
        if(window.__animalWorldMalformedResponse===true){
          window.__animalWorldMalformedResponse=false;
          queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data:null})));
          return;
        }
        if(window.__animalWorldDelayFailure===true){
          window.__animalWorldDelayFailure=false;
          const data={id:message.id,error:'controlled stale animal-world worker failure'};
          window.__releaseAnimalWorldSearchFailure=()=>queueMicrotask(()=>{
            worker.dispatchEvent(new MessageEvent('message',{data}));window.__animalWorldFailureDelivered=true;
          });
          return;
        }
        if(window.__animalWorldEmptyNextSearch===true){
          window.__animalWorldEmptyNextSearch=false;
          const data={id:message.id,result:{galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs,
            worlds:[],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'}};
          queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data})));
          return;
        }
        if(window.__animalWorldKnownWorldSearch===true){
          window.__animalWorldKnownWorldSearch=false;
          const data={id:message.id,result:{galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs,
            worlds:[{id:'G001/C2128,0,1/0/planet/1',name:'Maithea',systemId:'G001/C2128,0,1/0',systemName:'Maithea system',
              animalSpeciesCount:3,plantSpeciesCount:2,forestPossible:true,stage:'complex'}],
            scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'}};
          queueMicrotask(()=>worker.dispatchEvent(new MessageEvent('message',{data})));
          return;
        }
        if(window.__animalWorldDelayedSearch!==true)return super.postMessage(message,...transfer);
        window.__animalWorldDelayedSearch=false;
        const data={id:message.id,result:{galaxyId:message.args.galaxy.id,dateNs:message.args.dateNs,
          worlds:[],scannedSystems:1,totalSystems:1,nextIndex:1,nextCursor:null,exhausted:true,limitedBy:'exhausted'}};
        window.__releaseAnimalWorldSearch=()=>queueMicrotask(()=>{
          worker.dispatchEvent(new MessageEvent('message',{data}));window.__animalWorldSearchDelivered=true;
        });
      }
      terminate(){if(this.__animalWorldSearchWorker)window.__animalWorldWorkerTerminations++;
        return super.terminate();}
    };
  });
  await page.goto(`${base}?seed=LETHRA-001&g=G001`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy',undefined,{timeout:90000});
  const referenceDate=await page.evaluate(()=>window.__atlas.date.offsetNs);
  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');

  await page.locator('#timeline > summary').click();
  await page.locator('#date-years').fill('0');
  await page.locator('#time-apply').click();
  await page.waitForFunction(()=>window.__atlas?.date.offsetNs==='0');
  assert.equal(await page.evaluate(()=>window.__animalWorldWorkerTerminations),1,
    'changing the Atlas date terminates the isolated stale search worker immediately');
  assert.equal(await page.locator('[data-animal-world]').count(),0,'seeking during a pending search clears its in-flight results');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/);

  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('[data-animal-world]').count(),0,'the late worker response cannot repopulate the cleared search');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'late completion does not overwrite the current-date finder state');

  await page.locator('#time-reset').click();
  await page.waitForFunction(date=>window.__atlas?.date.offsetNs===date,referenceDate);
  await page.locator('#timeline > summary').click();
  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.locator('#breadcrumbs button[data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='universe',undefined,{timeout:90000});

  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#animal-world-finder').count(),0,'the Finder is absent after leaving the source galaxy');

  const sourceGalaxy=page.locator('#panel-content [data-select="G001"]');
  assert.equal(await sourceGalaxy.count(),1,`the source galaxy remains selectable in the universe view; panel: ${await page.locator('#panel-content').innerText()}`);
  await sourceGalaxy.click();
  await page.locator('#panel-content #explore').click();
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy'
    &&window.__atlas.state.galaxy?.id==='G001',undefined,{timeout:90000});
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'a late worker result delivered while away is not shown when returning to the source galaxy');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'returning to the galaxy does not leave the abandoned search busy');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true);

  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.locator('#breadcrumbs button[data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='universe',undefined,{timeout:90000});
  const returningGalaxy=page.locator('#panel-content [data-select="G001"]');
  await returningGalaxy.click();
  await page.locator('#panel-content #explore').click();
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy'&&window.__atlas.state.galaxy?.id==='G001',undefined,{timeout:90000});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'returning to a galaxy exposes a fresh finder while its abandoned request is still pending');
  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('[data-animal-world]').count(),0,'a pending request abandoned before leaving cannot repopulate the Finder after returning to the same galaxy');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'a result delivered after returning cannot replace the fresh-search prompt');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,'the abandoned completion cannot leave the current Finder busy');

  await page.evaluate(()=>{window.__animalWorldDelayFailure=true;window.__animalWorldFailureDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.locator('#timeline').evaluate(element=>{if(!element.open)element.querySelector('summary').click();});
  await page.locator('#date-years').fill('0');
  await page.locator('#time-apply').click();
  await page.waitForFunction(()=>window.__atlas?.date.offsetNs==='0');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'changing the date abandons the pending failure and restores the fresh-query prompt');
  await page.evaluate(()=>window.__releaseAnimalWorldSearchFailure());
  await page.waitForFunction(()=>window.__animalWorldFailureDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'a stale worker rejection cannot overwrite the current-date Finder state');
  assert.doesNotMatch(await page.locator('#animal-world-finder [role="status"]').textContent(),/Search failed at /);
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'a stale failed request cannot leave the current Finder busy or disabled');
  await page.locator('#time-reset').click();
  await page.waitForFunction(date=>window.__atlas?.date.offsetNs===date,referenceDate);
  await page.locator('#timeline').evaluate(element=>{if(element.open)element.querySelector('summary').click();});

  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  const playbackStartDate=await page.evaluate(()=>window.__atlas.date.offsetNs);
  await page.evaluate(()=>window.__atlas.setPlaying(true));
  await page.waitForFunction(date=>window.__atlas?.date.offsetNs!==date,playbackStartDate,{timeout:10000});
  await page.evaluate(()=>window.__atlas.setPlaying(false));
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'playback invalidates a pending search when its date advances without an explicit seek');
  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'a late result from before playback cannot repopulate the current-date Finder');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/);
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'the abandoned playback search does not leave the Finder busy');

  await page.evaluate(()=>{window.__animalWorldFailNextSearch=true;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('Search failed at '));
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,'a failed worker request leaves search retry enabled');
  assert.equal(await page.locator('[data-animal-world]').count(),0);
  await page.evaluate(()=>{window.__animalWorldThrowNextWorkerConstruction=true;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('Search failed at '));
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),
    /Reason: controlled animal-world worker construction failure\./,
    'a Worker construction failure explains why the search could not start');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'a Worker construction failure releases the Finder for retry');
  await page.evaluate(()=>{window.__animalWorldKnownWorldSearch=true;});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /,
    'a fresh worker succeeds after a construction failure');
  const terminationsBeforeMessageError=await page.evaluate(()=>window.__animalWorldWorkerTerminations);
  await page.evaluate(()=>{window.__animalWorldMessageError=true;window.__animalWorldMessageErrorSent=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>window.__animalWorldMessageErrorSent===true,undefined,{timeout:5000})
    .catch(async error=>{
      const state=await page.evaluate(()=>({flag:window.__animalWorldMessageError,sent:window.__animalWorldMessageErrorSent,
        status:document.querySelector('#animal-world-finder [role="status"]')?.textContent,
        disabled:document.querySelector('#find-animal-worlds')?.disabled,terminations:window.__animalWorldWorkerTerminations}));
      throw new Error(`${error.message}; messageerror state: ${JSON.stringify(state)}`);
    });
  await page.waitForFunction(expected=>window.__animalWorldWorkerTerminations===expected,
    terminationsBeforeMessageError+1,{timeout:5000})
    .catch(async error=>{
      const state=await page.evaluate(before=>({status:document.querySelector('#animal-world-finder [role="status"]')?.textContent,
        disabled:document.querySelector('#find-animal-worlds')?.disabled,terminations:window.__animalWorldWorkerTerminations,
        before,handler:window.__animalWorldMessageErrorHandler,dispatched:window.__animalWorldMessageErrorDispatchResult}),
        terminationsBeforeMessageError);
      throw new Error(`${error.message}; messageerror handling state: ${JSON.stringify(state)}`);
    });
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^Search failed at /);
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'a messageerror leaves the Finder ready for retry');

  const terminationsBeforeMalformedResponse=await page.evaluate(()=>window.__animalWorldWorkerTerminations);
  await page.evaluate(()=>{window.__animalWorldMalformedResponse=true;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(expected=>window.__animalWorldWorkerTerminations===expected,
    terminationsBeforeMalformedResponse+1,{timeout:5000});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^Search failed at /);
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'an invalid response leaves the Finder ready for retry');

  const terminationsBeforeTimeout=await page.evaluate(()=>window.__animalWorldWorkerTerminations);
  await page.evaluate(()=>{window.__animalWorldStallNextSearch=true;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  assert.ok(await page.evaluate(()=>window.__animalWorldSearchTimeouts.some(timeout=>!timeout.fired)),
    'a silent worker has a pending 60-second request deadline');
  await page.evaluate(()=>window.__fireLatestAnimalWorldSearchTimeout());
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('Search failed at '));
  assert.equal(await page.evaluate(()=>window.__animalWorldWorkerTerminations),terminationsBeforeTimeout+1,
    'the worker is terminated when its bounded search deadline expires');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'a timed-out search releases the Finder for an explicit retry');
  await page.evaluate(()=>{window.__animalWorldEmptyNextSearch=true;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('0 planets found at '),undefined,{timeout:5000})
    .catch(async error=>{
      const state=await page.evaluate(()=>({status:document.querySelector('#animal-world-finder [role="status"]')?.textContent,
        timeoutCount:window.__animalWorldSearchTimeouts.length,workerTerminations:window.__animalWorldWorkerTerminations,
        emptySearchStillQueued:window.__animalWorldEmptyNextSearch}));
      throw new Error(`${error.message}; retry state: ${JSON.stringify(state)}`);
    });
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,'a successful retry clears the worker failure and settles the control');
  assert.equal(await page.locator('[data-animal-world]').count(),0);

  await page.evaluate(()=>{window.__animalWorldKnownWorldSearch=true;});
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  await page.evaluate(()=>{window.__staleAnimalWorldVisit=document.querySelector('[data-animal-world="G001/C2128,0,1/0/planet/1"]');});
  await page.locator('#timeline').evaluate(element=>{if(!element.open)element.querySelector('summary').click();});
  await page.locator('#date-years').fill('0');
  await page.locator('#time-apply').click();
  await page.waitForFunction(()=>window.__atlas?.date.offsetNs==='0');
  assert.equal(await page.locator('[data-animal-world]').count(),0,'applying a different query date removes the prior result actions');
  await page.evaluate(()=>window.__staleAnimalWorldVisit.click());
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.evaluate(()=>window.__atlas.state.level),'galaxy','clicking a detached old-date result cannot navigate to the previously listed planet');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'the new-date Finder keeps its fresh-query prompt after a detached result action');

  await page.locator('#timeline').evaluate(element=>{if(element.open)element.querySelector('summary').click();});
  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  const nextSeed='ANIMAL-WORLD-STALE-SEED-RESET';
  await page.locator('#seed').fill(nextSeed);
  await page.locator('#generate').click();
  await page.waitForFunction(expected=>window.__atlas?.seed===expected&&window.__atlas.state.level==='universe',nextSeed,{timeout:90000});
  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(await page.locator('#animal-world-finder').count(),0,'the old-seed Finder is gone after generating another universe');
  await page.locator('#timeline').evaluate(element=>{if(!element.open)element.querySelector('summary').click();});
  await page.locator('#time-reset').click();
  await page.waitForFunction(date=>window.__atlas?.date.offsetNs===date,referenceDate);
  await page.locator('#timeline').evaluate(element=>{if(element.open)element.querySelector('summary').click();});
  const nextSeedGalaxy=page.locator('#panel-content [data-select="G001"]');
  await nextSeedGalaxy.click();
  await page.locator('#panel-content #explore').click();
  await page.waitForFunction(expected=>window.__atlas?.seed===expected&&window.__atlas.state.level==='galaxy'
    &&window.__atlas.state.galaxy?.id==='G001',nextSeed,{timeout:90000});
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'a late result from the previous seed cannot populate the same galaxy address in the new universe');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/Find a few planets in this galaxy/,
    'the new-seed Finder starts with its own current-query prompt');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'an old-seed completion does not leave the new Finder busy');

  const terminationsBeforeHiddenSearch=await page.evaluate(()=>window.__animalWorldWorkerTerminations);
  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent
    ==='Search cancelled because the page was hidden. Start a new search to continue.');
  assert.equal(await page.evaluate(()=>window.__animalWorldWorkerTerminations),terminationsBeforeHiddenSearch+1,
    'hiding the page terminates the in-flight bounded worker search');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'a hidden-page cancellation immediately enables an explicit retry');
  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.waitForTimeout(20);
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'the cancelled hidden-page result cannot repopulate the Finder');
  assert.equal(await page.locator('#animal-world-finder [role="status"]').textContent(),
    'Search cancelled because the page was hidden. Start a new search to continue.',
    'the late worker reply cannot replace the cancellation feedback');

  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
    window.__animalWorldKnownWorldSearch=true;
  });
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /,
    'a fresh visible-page retry clears the cancellation state and returns current results');
  const terminationsBeforePagehide=await page.evaluate(()=>window.__animalWorldWorkerTerminations);
  await page.evaluate(()=>{window.__animalWorldDelayedSearch=true;window.__animalWorldSearchDelivered=false;});
  await page.locator('#find-animal-worlds').click();
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Searching for living animal species…');
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent
    ==='Search cancelled because the page was hidden. Start a new search to continue.');
  assert.equal(await page.evaluate(()=>window.__animalWorldWorkerTerminations),terminationsBeforePagehide+1,
    'pagehide terminates a pending bounded worker even when visibilitychange did not fire');
  assert.equal(await page.locator('#find-animal-worlds').isEnabled(),true,
    'pagehide releases the in-flight search so a restored page can retry');
  await page.evaluate(()=>window.__releaseAnimalWorldSearch());
  await page.waitForFunction(()=>window.__animalWorldSearchDelivered===true);
  await page.waitForTimeout(20);
  assert.equal(await page.locator('[data-animal-world]').count(),0,
    'a late pre-pagehide worker result cannot repopulate the cancelled search');
  assert.equal(await page.locator('#animal-world-finder [role="status"]').textContent(),
    'Search cancelled because the page was hidden. Start a new search to continue.',
    'the late pagehide callback cannot replace the interruption feedback');
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
    window.__animalWorldKnownWorldSearch=true;
  });
  await page.locator('#find-animal-worlds').click();
  await page.locator('[data-animal-world="G001/C2128,0,1/0/planet/1"]').waitFor({state:'visible'});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /,
    'an explicit retry after pageshow returns current results');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,referenceDate,searchTerminatedOnDateChange:true,lateSearchDiscarded:true,staleFailureDiscarded:true,playbackSearchDiscarded:true,galaxySearchDiscarded:true,returnedGalaxySearchDiscarded:true,workerFailureRetry:true,workerConstructionFailureRetry:true,workerTimeoutRetry:true,workerMessageErrorRetry:true,malformedResponseRetry:true,staleDateVisitDiscarded:true,staleSearchDiscardedOnSeedChange:true,hiddenSearchCancelled:true,lateHiddenSearchDiscarded:true,visibleSearchRetry:true,pagehideSearchCancelled:true,latePagehideSearchDiscarded:true,pageshowRetry:true,newSeed:nextSeed}));
}finally{
  await browser.close();
  await lock.release();
}
