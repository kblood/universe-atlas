import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const lod0=resolve(process.env.ATLAS_TREE_LOD0??'public/assets/forest/desktop-v1/branching/oak-lod0.glb');
const lod1=resolve(process.env.ATLAS_TREE_LOD1??'public/assets/forest/desktop-v1/branching/oak-lod1.glb');
const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/tree-asset-lab.html';
const [bytes0,bytes1]=await Promise.all([readFile(lod0),readFile(lod1)]);
const sha0=createHash('sha256').update(bytes0).digest('hex'),sha1=createHash('sha256').update(bytes1).digest('hex');
const gpuLock=await acquireGpuLock({owner:'Tree Asset Lab preview pagehide browser test',capture:false});
let browser;
let operationFailed=false;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const state={created:[],revoked:[],heldTimers:[],clearedTimers:[],holdCleanup:false};
    const nativeCreate=URL.createObjectURL.bind(URL),nativeRevoke=URL.revokeObjectURL.bind(URL);
    const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
    Object.defineProperty(window,'__treePreviewLifecycle',{value:state});
    URL.createObjectURL=blob=>{const url=nativeCreate(blob);state.created.push(url);return url;};
    URL.revokeObjectURL=url=>{state.revoked.push(url);nativeRevoke(url);};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdCleanup&&delay===1000){const timer=nativeSet(()=>{},60000);state.heldTimers.push(timer);return timer;}
      return nativeSet(callback,delay,...args);
    };
    window.clearTimeout=timer=>{state.clearedTimers.push(timer);return nativeClear(timer);};
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.__treeAssetLab,{timeout:30000});
  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(()=>window.__treeAssetLab?.diagnostics().ready&&!window.__treeAssetLab.diagnostics().loading,{timeout:60000});
  await page.waitForFunction(()=>document.querySelector('#save-preview')?.disabled===false,{timeout:30000});
  const state=await page.evaluate(()=>window.__treeAssetLab.diagnostics());
  assert.equal(state.inputIdentifiers.lod0.sha256,sha0);
  assert.equal(state.inputIdentifiers.lod1.sha256,sha1);
  assert.equal(state.inputIdentifiers.lod0.hashStatus,'available');
  assert.equal(state.inputIdentifiers.lod1.hashStatus,'available');

  await page.evaluate(()=>{window.__treePreviewLifecycle.holdCleanup=true;});
  const downloadPromise=page.waitForEvent('download');
  await page.locator('#save-preview').click();
  const download=await downloadPromise;
  const {width,height}=state.viewConfiguration.drawingBuffer;
  const expected=`tree-preview-source-lod0-sha256-${sha0}-lod1-sha256-${sha1}-lod${state.lod}-${state.population}trees-${state.date}ns-${width}x${height}.png`;
  assert.equal(download.suggestedFilename(),expected);
  const path=await download.path();
  assert.ok(path,'preview PNG was produced');
  const png=await readFile(path);
  assert.deepEqual([...png.subarray(0,8)],[137,80,78,71,13,10,26,10],'download is a PNG');
  const pending=await page.evaluate(()=>({created:[...window.__treePreviewLifecycle.created],
    revoked:[...window.__treePreviewLifecycle.revoked],heldTimers:[...window.__treePreviewLifecycle.heldTimers]}));
  assert.ok(pending.created.length>=1,'preview capture produced a tracked object URL');
  assert.ok(pending.created.some(url=>!pending.revoked.includes(url)),'the captured PNG URL remains pending before pagehide');
  assert.equal(pending.heldTimers.length,1,'the 1-second URL timeout is held to isolate pagehide cleanup');
  const afterPagehide=await page.evaluate(()=>{
    let observed=false;
    window.addEventListener('pagehide',()=>{observed=true;},{once:true});
    window.dispatchEvent(new Event('pagehide'));
    return {observed,created:[...window.__treePreviewLifecycle.created],
      revoked:[...window.__treePreviewLifecycle.revoked],heldTimers:[...window.__treePreviewLifecycle.heldTimers],
      clearedTimers:[...window.__treePreviewLifecycle.clearedTimers]};
  });
  assert.equal(afterPagehide.observed,true,'pagehide was delivered to the tree preview page');
  assert.deepEqual([...afterPagehide.revoked].sort(),[...afterPagehide.created].sort(),
    'pagehide releases every outstanding Tree Asset Lab object URL');
  assert.ok(afterPagehide.clearedTimers.includes(afterPagehide.heldTimers[0]),'pagehide cancels the pending preview URL timer');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,base,lod0Sha256:sha0,lod1Sha256:sha1,filename:download.suggestedFilename(),bytes:png.length,pagehideRevokesPendingUrl:true,pagehideClearsTimer:true}));
}catch(error){
  operationFailed=true;
  throw error;
}finally{
  try{await browser?.close();}
  catch(error){if(!operationFailed)throw error;}
  finally{await gpuLock.release();}
}
