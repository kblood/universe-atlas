import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=new URL('tree-impostor-reference-lab.html',process.env.ATLAS_URL||'http://127.0.0.1:5186/').href;
const near=await readFile(resolve(process.env.ATLAS_TREE_LOD0??'public/assets/forest/desktop-v1/branching/oak-lod0.glb'));
const mid=await readFile(resolve(process.env.ATLAS_TREE_LOD1??'public/assets/forest/desktop-v1/branching/oak-lod1.glb'));
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=','base64');
const lock=await acquireGpuLock({owner:'Tree Impostor Reference signed-difference PNG retry',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    const capture={callbacks:[],urls:[],revoked:[],holdUrlCleanup:false,heldTimers:new Map(),nextTimer:-1};
    const setTimeout=window.setTimeout.bind(window),clearTimeout=window.clearTimeout.bind(window);
    window.setTimeout=(callback,delay,...args)=>{
      if(capture.holdUrlCleanup&&delay===1000){
        const id=capture.nextTimer--;
        capture.heldTimers.set(id,()=>callback(...args));
        return id;
      }
      return setTimeout(callback,delay,...args);
    };
    window.clearTimeout=id=>{
      if(capture.heldTimers.delete(id))return;
      clearTimeout(id);
    };
    const createObjectURL=URL.createObjectURL.bind(URL),revokeObjectURL=URL.revokeObjectURL.bind(URL);
    URL.createObjectURL=blob=>{const url=createObjectURL(blob);capture.urls.push(url);return url;};
    URL.revokeObjectURL=url=>{capture.revoked.push(url);revokeObjectURL(url);};
    Object.defineProperty(window,'__signedDifferenceEncodeTest',{value:capture});
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(window.__impostorReferenceLab),undefined,{timeout:30000});
  await page.evaluate(async({near,mid})=>window.__impostorReferenceLab.load(
    Uint8Array.from(near).buffer,Uint8Array.from(mid).buffer,{grid:8,textureSize:1024}),
  {near:new Uint8Array(near),mid:new Uint8Array(mid)});
  await page.waitForFunction(()=>window.__impostorReferenceLab.ready&&!document.querySelector('#compare-silhouette').disabled,{timeout:60000});
  await page.locator('#compare-silhouette').click();
  await page.waitForFunction(()=>document.querySelector('#silhouette-status').textContent.startsWith('Comparison complete:'),{timeout:30000});
  await page.evaluate(()=>{
    const canvas=document.querySelector('#silhouette-difference-canvas');
    canvas.toBlob=callback=>window.__signedDifferenceEncodeTest.callbacks.push(callback);
  });

  const downloadButton=page.locator('#download-signed-difference');
  await page.evaluate(()=>{window.__signedDifferenceEncodeTest.holdUrlCleanup=true;});
  await downloadButton.click();
  await page.waitForFunction(()=>window.__signedDifferenceEncodeTest.callbacks.length===1,{timeout:10000});
  await page.evaluate(()=>window.__signedDifferenceEncodeTest.callbacks[0](null));
  const failed=await page.evaluate(()=>({
    feedback:document.querySelector('#signed-difference-download-feedback').textContent,
    enabled:!document.querySelector('#download-signed-difference').disabled,
    comparisonRetained:document.querySelector('#silhouette-summary').hidden===false,
    differenceRetained:document.querySelector('#silhouette-difference').hidden===false,
  }));
  assert.match(failed.feedback,/browser did not produce a PNG image.*Try again/i);
  assert.equal(failed.enabled,true,'encoding failure restores retry availability');
  assert.equal(failed.comparisonRetained,true,'encoding failure retains the completed silhouette report');
  assert.equal(failed.differenceRetained,true,'encoding failure retains the displayed signed difference');

  await downloadButton.click();
  await page.waitForFunction(()=>window.__signedDifferenceEncodeTest.callbacks.length===2,{timeout:10000});
  const downloadPromise=page.waitForEvent('download',{timeout:10000});
  await page.evaluate(bytes=>window.__signedDifferenceEncodeTest.callbacks[1](new Blob([Uint8Array.from(bytes)],{type:'image/png'})),[...png]);
  const download=await downloadPromise,path=await download.path();
  assert.match(download.suggestedFilename(),/^tree-impostor-reference-signed-difference-128x128\.png$/);
  assert.ok(path,'retry produces a browser download');
  assert.deepEqual(await readFile(path),png,'retry downloads the encoded PNG bytes');
  assert.match(await page.locator('#signed-difference-download-feedback').innerText(),/Download requested: signed difference map/);
  const urlBeforeChange=await page.evaluate(async()=>{
    const state=window.__signedDifferenceEncodeTest,url=state.urls.at(-1);
    return {url,bytes:Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),heldTimers:state.heldTimers.size};
  });
  assert.deepEqual(urlBeforeChange.bytes,[...png],'the accepted export URL serves the encoded click-time PNG');
  assert.equal(urlBeforeChange.heldTimers,1,'the browser-consumption grace timer is held for the lifecycle check');

  await page.locator('#silhouette-pixels').selectOption('64');
  const afterComparisonChange=await page.evaluate(async url=>{
    const state=window.__signedDifferenceEncodeTest;
    try{return {fetchSucceeded:true,bytes:Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),revoked:state.revoked.includes(url),heldTimers:state.heldTimers.size};}
    catch{return {fetchSucceeded:false,revoked:state.revoked.includes(url),heldTimers:state.heldTimers.size};}
  },urlBeforeChange.url);
  assert.equal(afterComparisonChange.fetchSucceeded,true,'changing comparison settings keeps an accepted PNG available during the grace period');
  assert.deepEqual(afterComparisonChange.bytes,[...png],'the pending URL continues to serve the original click-time PNG bytes');
  assert.equal(afterComparisonChange.revoked,false,'comparison invalidation does not revoke an accepted download URL');
  assert.equal(afterComparisonChange.heldTimers,1,'comparison invalidation leaves the browser-consumption timer intact');

  const pagehide=await page.evaluate(url=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    const state=window.__signedDifferenceEncodeTest;
    return {revoked:state.revoked.includes(url),heldTimers:state.heldTimers.size};
  },urlBeforeChange.url);
  assert.equal(pagehide.revoked,true,'pagehide releases the pending download URL');
  assert.equal(pagehide.heldTimers,0,'pagehide also cancels its retained grace timer');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,failedEncodingRetainedReport:true,failedEncodingRetainedDifference:true,retryEnabled:true,retryDownloadSucceeded:true,clickTimeBytesSurviveComparisonChange:true,pagehideReleasesPendingDownload:true,filename:download.suggestedFilename()}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
