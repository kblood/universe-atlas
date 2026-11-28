import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {galaxies} from '../src/catalog.ts';
import {findAnimalWorlds} from '../src/animal-world-finder.ts';
import {starMap} from '../src/star-map.ts';
import {CATALOGUE_EPOCH_NS} from '../src/world-time.ts';
import {CURRENT_VERSIONS} from '../src/time-nav.ts';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const seed='LETHRA-001',galaxy=galaxies(seed).find(item=>item.id==='G001');
assert.ok(galaxy,'fixture seed contains the target galaxy');
const fixtureResult=findAnimalWorlds({seed,galaxy,refs:starMap(galaxy).refs,dateNs:CATALOGUE_EPOCH_NS,
  versions:CURRENT_VERSIONS,maxResults:1});
assert.equal(fixtureResult.worlds.length,1,'fixture seed has a current animal world in the bounded first page');
const worldId=fixtureResult.worlds[0].id;
const lock=await acquireGpuLock({owner:'Animal World Finder same-date apply',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(validResult=>{
    window.__animalWorldIdentityMismatch=null;
    window.__holdAnimalWorldVisit=false;
    const NativeWorker=window.Worker;
    window.Worker=class extends NativeWorker{
      postMessage(message,...transfer){
        if(message?.kind==='system-surfaces'&&window.__holdAnimalWorldVisit===true){
          window.__holdAnimalWorldVisit=false;
          window.__releaseAnimalWorldVisit=()=>queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data:{id:message.id,error:'Controlled delayed system navigation failure'}})));
          return;
        }
        if(message?.kind==='system-surfaces'&&window.__failNextAnimalWorldVisit===true){
          window.__failNextAnimalWorldVisit=false;
          const data={id:message.id,error:'Controlled system navigation failure'};
          queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
          return;
        }
        if(message?.kind!=='animal-worlds')return super.postMessage(message,...transfer);
        const result=structuredClone(validResult);
        if(window.__animalWorldIdentityMismatch==='date')result.dateNs=(BigInt(result.dateNs)+1n).toString();
        if(window.__animalWorldIdentityMismatch==='galaxy')result.galaxyId='G999';
        const data={id:message.id,result};
        queueMicrotask(()=>this.dispatchEvent(new MessageEvent('message',{data})));
      }
    };
  },fixtureResult);
  await page.goto(`${base}?seed=${seed}&g=G001`,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy',undefined,{timeout:90000});
  const appliedDate=await page.evaluate(()=>window.__atlas.date.offsetNs);
  await page.locator('#find-animal-worlds').click();
  await page.locator(`[data-animal-world="${worldId}"]`).waitFor({state:'visible'});

  await page.locator('#timeline > summary').click();
  const dateInput=page.locator('#date-years');
  const sameDateText=await dateInput.inputValue();
  await page.locator('#time-apply').click();
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),appliedDate,'reapplying the displayed date does not move time');
  assert.equal(await page.locator('[data-animal-world]').count(),1,'applying the unchanged date preserves valid finder results');
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /);
  await page.locator('#timeline > summary').click();

  for(const mismatch of ['date','galaxy']){
    await page.evaluate(value=>window.__animalWorldIdentityMismatch=value,mismatch);
    await page.locator('#find-animal-worlds').click();
    await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('Search failed at '));
    assert.equal(await page.locator('[data-animal-world]').count(),0,`${mismatch}-mismatched worker results are not presented as current`);
    assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^Search failed at /);
  }
  await page.evaluate(()=>window.__animalWorldIdentityMismatch=null);
  await page.locator('#find-animal-worlds').click();
  await page.locator(`[data-animal-world="${worldId}"]`).waitFor({state:'visible'});
  assert.match(await page.locator('#animal-world-finder [role="status"]').textContent(),/^1 planet found at /,
    'a fresh correctly bound worker result succeeds after rejected responses');
  await page.evaluate(()=>window.__holdAnimalWorldVisit=true);
  const visitResult=page.locator(`[data-animal-world="${worldId}"]`);
  await visitResult.focus();
  await visitResult.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#animal-world-finder [role="status"]')?.textContent==='Preparing planet visit…');
  assert.equal(await page.locator('#find-animal-worlds').isDisabled(),true,
    'a second search cannot replace results while a selected planet visit is pending');
  assert.equal(await page.locator('#more-animal-worlds').isDisabled(),true,
    'pagination cannot replace its cursor while a selected planet visit is pending');
  await page.evaluate(()=>window.__releaseAnimalWorldVisit());
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='galaxy'&&
    document.querySelector('#animal-world-finder [role="status"]')?.textContent.startsWith('1 planet found at '),undefined,{timeout:90000});
  assert.equal(await page.locator('[data-animal-world]').count(),1,
    'a failed system navigation preserves the successful finder result for retry');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-animal-world')),worldId,
    'a failed keyboard visit restores focus to the same result so the user can retry');
  const successfulVisit=page.locator(`[data-animal-world="${worldId}"]`);
  await successfulVisit.focus();
  await successfulVisit.press('Enter');
  await page.waitForFunction(id=>window.__atlas?.ready&&window.__atlas.state.level==='body'&&window.__atlas.state.body?.id===id,
    worldId,undefined,{timeout:90000});
  await page.waitForFunction(()=>document.activeElement?.id==='find-life',undefined,{timeout:15000});
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'find-life',
    'a successful keyboard visit moves focus from the removed result to the recommended living-habitat action');
  assert.equal(await page.locator('#find-life').isVisible(),true,
    'the focused action belongs to the exact visited planet');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,appliedDate,sameDateText,worldId,resultPreserved:true,mismatchedDateAndGalaxyRejected:true,retrySucceeded:true}));
}finally{
  await browser?.close();
  await lock.release();
}
