import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Biome Lab discard after rebuild failure',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('biome-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biomeLab?.ready===true,undefined,{timeout:180000});
  const applied=await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest}));

  await page.evaluate(()=>{
    const prototype=CanvasRenderingContext2D.prototype;
    window.__biomeOriginalCreateImageData=prototype.createImageData;
    window.__biomeFailCreateImageData=true;
    prototype.createImageData=function(...args){
      if(window.__biomeFailCreateImageData){window.__biomeFailCreateImageData=false;throw new Error('controlled biome ground image allocation failure');}
      return window.__biomeOriginalCreateImageData.apply(this,args);
    };
    const seed=document.querySelector('#biome-seed');
    seed.value='discard-recovers-prior-applied-patch';
    seed.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await page.locator('#regenerate').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('controlled biome ground image allocation failure'));

  const failed=await page.evaluate(()=>({ready:window.__biomeLab.ready,config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    seed:document.querySelector('#biome-seed').value,noticeHidden:document.querySelector('#draft-settings-notice').hidden,
    discardHidden:document.querySelector('#discard-draft-settings').hidden,discardDisabled:document.querySelector('#discard-draft-settings').disabled,
    status:document.querySelector('#status').textContent}));
  assert.equal(failed.ready,false,'the failed new build is unavailable for export');
  assert.equal(failed.config.seed,'discard-recovers-prior-applied-patch','the deterministic patch data remains readable for recovery');
  assert.notEqual(failed.digest,applied.digest,'the failure happened after the new patch identity was prepared');
  assert.equal(failed.seed,'discard-recovers-prior-applied-patch');
  assert.equal(failed.noticeHidden,false,'the draft remains visibly distinct from the applied settings');
  assert.equal(failed.discardHidden,false,'discard remains available after a failed build leaves a valid applied snapshot');
  assert.equal(failed.discardDisabled,false,'the last applied settings can be selected for recovery');
  assert.match(failed.status,/Could not generate biome patch: controlled biome ground image allocation failure/);

  await page.evaluate(()=>{CanvasRenderingContext2D.prototype.createImageData=window.__biomeOriginalCreateImageData;});
  await page.locator('#discard-draft-settings').click();
  const afterDiscard=await page.evaluate(()=>({ready:window.__biomeLab.ready,config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    seed:document.querySelector('#biome-seed').value,noticeHidden:document.querySelector('#draft-settings-notice').hidden,
    status:document.querySelector('#status').textContent}));
  assert.equal(afterDiscard.ready,true,'discard restores a usable applied patch after recovery');
  assert.deepEqual(afterDiscard.config,applied.config,'discard rebuilds the last fully applied settings');
  assert.equal(afterDiscard.digest,applied.digest,'recovery returns to the last committed deterministic patch');
  assert.equal(afterDiscard.seed,applied.config.seed);
  assert.equal(afterDiscard.noticeHidden,true);
  assert.match(afterDiscard.status,/Generated \d+ placed elements/);
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['postMutationFailureKeepsDraftVisible','discardRebuildsLastAppliedPatch','recoveredPatchIsReady'],
    result:{appliedDigest:applied.digest,recoveredDigest:afterDiscard.digest,failedStatus:failed.status}}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
