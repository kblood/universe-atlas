import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/tree-reference-lab.html';
const lod0=await readFile(resolve(process.env.ATLAS_TREE_LOD0??'public/assets/forest/desktop-v1/branching/oak-lod0.glb'));
const lod1=await readFile(resolve(process.env.ATLAS_TREE_LOD1??'public/assets/forest/desktop-v1/branching/oak-lod1.glb'));
const replacementLod0=await readFile(resolve('public/assets/forest/desktop-v1/spire/conifer-lod0.glb'));
const replacementLod1=await readFile(resolve('public/assets/forest/desktop-v1/spire/conifer-lod1.glb'));
const referenceBytes=new Map();
const artifacts=[];
for(const path of ['full.json','wood-reduced.json','upstream-lod1.json','upstream-lod2.json']){
  const bytes=Buffer.from(JSON.stringify({id:path.slice(0,-5),wood:{position:[0,0,0,0,1,0,1,1,0],normal:[0,0,1,0,0,1,0,0,1],uv:[0,0,0,1,1,1],index:[0,1,2]},leaves:{position:[0,0,0,0,1,0,1,1,0],normal:[0,0,1,0,0,1,0,0,1],uv:[0,0,0,1,1,1],index:[0,1,2]},triangles:2}));
  referenceBytes.set(path,bytes);
  artifacts.push({path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const manifest={operation:'atlas-ez-tree-reference-1',source:{revision:'dcf309bd86bd521083d9c70f01f2de45fdc7c457'},preset:'pagehide-recovery-fixture',height:16,artifacts,
  metrics:{lods:artifacts.map(({path})=>({id:path.slice(0,-5),triangles:2,bounds:{max:[1,1,0]}}))}};
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/XioAAAAASUVORK5CYII=','base64');
const gpuLock=await acquireGpuLock({owner:'Tree Reference Lab delayed PNG pagehide browser test',capture:false});
let browser;
let operationFailed=false;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const capture={callbacks:[],createdUrls:[],revokedUrls:[],previewCleanupTimers:[],clearedPreviewCleanupTimers:[]};
    const create=URL.createObjectURL.bind(URL);
    const revoke=URL.revokeObjectURL.bind(URL);
    const setTimeoutOriginal=window.setTimeout.bind(window);
    const clearTimeoutOriginal=window.clearTimeout.bind(window);
    Object.defineProperty(window,'__treeReferenceCapture',{value:capture});
    URL.createObjectURL=blob=>{const url=create(blob);capture.createdUrls.push(url);return url;};
    URL.revokeObjectURL=url=>{capture.revokedUrls.push(url);return revoke(url);};
    window.setTimeout=(callback,delay,...args)=>{
      const timer=setTimeoutOriginal(callback,delay,...args);
      if(delay===1000)capture.previewCleanupTimers.push(timer);
      return timer;
    };
    window.clearTimeout=timer=>{
      if(capture.previewCleanupTimers.includes(timer))capture.clearedPreviewCleanupTimers.push(timer);
      return clearTimeoutOriginal(timer);
    };
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.__treeReferenceLab,{timeout:30000});
  await page.evaluate(async({atlas0,atlas1,manifest,referenceEntries})=>{
    const buffers=new Map(referenceEntries.map(([path,bytes])=>[path,Uint8Array.from(bytes).buffer]));
    await window.__treeReferenceLab.load(Uint8Array.from(atlas0).buffer,Uint8Array.from(atlas1).buffer,manifest,
      async path=>buffers.get(path).slice(0));
  },{atlas0:new Uint8Array(lod0),atlas1:new Uint8Array(lod1),manifest,referenceEntries:[...referenceBytes].map(([path,bytes])=>[path,new Uint8Array(bytes)])});
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#save-preview').disabled,{timeout:60000});
  await page.evaluate(()=>{
    const canvas=window.__treeReferenceLab.renderer.domElement;
    canvas.toBlob=callback=>window.__treeReferenceCapture.callbacks.push(callback);
    window.__treeReferenceCapture.baselineUrls=window.__treeReferenceCapture.createdUrls.length;
  });

  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeReferenceCapture.callbacks.length===1,{timeout:10000});
  const hidden=await page.evaluate(()=>{
    window.dispatchEvent(new Event('pagehide'));
    const status=document.querySelector('#preview-export-status').textContent;
    const disabled=document.querySelector('#save-preview').disabled;
    window.dispatchEvent(new Event('pageshow'));
    return {status,disabled};
  });
  assert.match(hidden.status,/cancelled while leaving this page/i,'pagehide reports the interrupted preview capture');
  assert.equal(hidden.disabled,true,'preview capture stays unavailable while the page is away');
  await page.waitForFunction(()=>!document.querySelector('#save-preview').disabled,{timeout:10000});
  const stale=await page.evaluate(bytes=>{
    const callback=window.__treeReferenceCapture.callbacks[0];
    callback(new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
    return {createdUrls:window.__treeReferenceCapture.createdUrls.length-window.__treeReferenceCapture.baselineUrls,status:document.querySelector('#preview-export-status').textContent};
  },[...png]);
  assert.equal(stale.createdUrls,0,'late toBlob completion after pagehide must not create a download URL');
  assert.match(stale.status,/cancelled while leaving this page/i,'late success must not overwrite the cancellation feedback');

  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeReferenceCapture.callbacks.length===2,{timeout:10000});
  await page.setViewportSize({width:1280,height:800});
  await page.waitForFunction(()=>window.__treeReferenceLab.renderer.domElement.width>=1280,{timeout:10000});
  const resized=await page.evaluate(bytes=>{
    const capture=window.__treeReferenceCapture;
    capture.callbacks[1](new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
    return {createdUrls:capture.createdUrls.length-capture.baselineUrls,status:document.querySelector('#preview-export-status').textContent};
  },[...png]);
  assert.equal(resized.createdUrls,0,'a resize during encoding cannot download the obsolete preview snapshot');
  assert.match(resized.status,/cancelled because the camera changed/i,
    'the resize invalidates the capture before a stale frame can be downloaded');
  await page.waitForFunction(()=>!document.querySelector('#save-preview').disabled,{timeout:10000});

  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeReferenceCapture.callbacks.length===3,{timeout:10000});
  const canvasBounds=await page.locator('canvas').boundingBox();
  assert.ok(canvasBounds,'the reference preview canvas is visible for a camera drag');
  await page.mouse.move(canvasBounds.x+canvasBounds.width/2,canvasBounds.y+canvasBounds.height/2);
  await page.mouse.down();
  await page.mouse.move(canvasBounds.x+canvasBounds.width/2+64,canvasBounds.y+canvasBounds.height/2+28,{steps:3});
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('#preview-export-status').textContent
    .includes('Preview PNG cancelled because the camera changed'),undefined,{timeout:10000});
  const panned=await page.evaluate(bytes=>{
    const capture=window.__treeReferenceCapture;
    capture.callbacks[2](new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
    return {createdUrls:capture.createdUrls.length-capture.baselineUrls,status:document.querySelector('#preview-export-status').textContent};
  },[...png]);
  assert.equal(panned.createdUrls,0,'a camera drag during encoding cannot download the superseded preview snapshot');
  assert.match(panned.status,/cancelled because the camera changed/i,
    'late encoding after a user pan preserves the camera-change cancellation');
  await page.waitForFunction(()=>!document.querySelector('#save-preview').disabled,{timeout:10000});

  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeReferenceCapture.callbacks.length===4,{timeout:10000});
  const lostContext=await page.evaluate(()=>{
    const canvas=window.__treeReferenceLab.renderer.domElement;
    const event=new Event('webglcontextlost',{cancelable:true});
    const dispatchAccepted=canvas.dispatchEvent(event);
    return {dispatchAccepted,prevented:event.defaultPrevented,
      status:document.querySelector('#preview-export-status').textContent,
      saveDisabled:document.querySelector('#save-preview').disabled,
      createdUrls:window.__treeReferenceCapture.createdUrls.length-window.__treeReferenceCapture.baselineUrls};
  });
  assert.equal(lostContext.dispatchAccepted,false,'the renderer cancels a WebGL context-loss event');
  assert.equal(lostContext.prevented,true);
  assert.match(lostContext.status,/cancelled because WebGL was lost/i,'context loss reports the pending preview cancellation');
  assert.equal(lostContext.saveDisabled,true,'preview saving remains disabled while the renderer is lost');
  const staleAfterContextLoss=await page.evaluate(bytes=>{
    const capture=window.__treeReferenceCapture;
    capture.callbacks[3](new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
    return {createdUrls:capture.createdUrls.length-capture.baselineUrls,status:document.querySelector('#preview-export-status').textContent};
  },[...png]);
  assert.equal(staleAfterContextLoss.createdUrls,0,'late PNG encoding after context loss cannot create a download URL');
  assert.match(staleAfterContextLoss.status,/cancelled because WebGL was lost/i,
    'late encoding cannot overwrite the context-loss cancellation feedback');
  await page.evaluate(()=>window.__treeReferenceLab.renderer.domElement.dispatchEvent(new Event('webglcontextrestored')));
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#save-preview').disabled,{timeout:10000});

  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeReferenceCapture.callbacks.length===5,{timeout:10000});
  const committedScene=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
  }));
  const replacementBytes={lod0:new Uint8Array(replacementLod0),lod1:new Uint8Array(replacementLod1)};
  const referenceEntries=[...referenceBytes].map(([path,bytes])=>[path,[...bytes]]);
  const blockedLoad=await page.evaluate(async({lod0,lod1,manifest,referenceEntries})=>{
    try{
      await window.__treeReferenceLab.load(Uint8Array.from(lod0).buffer,Uint8Array.from(lod1).buffer,manifest,
        async path=>new Uint8Array(referenceEntries.find(([entryPath])=>entryPath===path)[1]).buffer);
      return {error:null,children:window.__treeReferenceLab.scene.children.map(child=>child.uuid)};
    }catch(error){
      return {error:error instanceof Error?error.message:String(error),children:window.__treeReferenceLab.scene.children.map(child=>child.uuid)};
    }
  },{...replacementBytes,manifest,referenceEntries});
  assert.equal(blockedLoad.error,'Preview PNG encoding is in progress',
    'the comparison loader refuses to replace the source pair while the PNG callback is pending');
  assert.deepEqual(blockedLoad.children,committedScene.children,
    'a rejected overlapping load retains the complete applied comparison scene');
  assert.equal(await page.locator('#load').isDisabled(),true,
    'the visible Load comparison action is disabled during PNG encoding');
  const downloadPromise=page.waitForEvent('download',{timeout:10000});
  await page.evaluate(bytes=>window.__treeReferenceCapture.callbacks[4](new Blob([Uint8Array.from(bytes)],{type:'image/png'})),[...png]);
  const download=await downloadPromise;
  assert.match(download.suggestedFilename(),/^tree-reference-preview-atlas-1-/,'a fresh capture after pageshow downloads the current preview');
  const path=await download.path();
  assert.ok(path,'fresh preview download has a file');
  assert.deepEqual(await readFile(path),png,'fresh capture returns the encoded PNG bytes');
  await page.evaluate(async({lod0,lod1,manifest,referenceEntries})=>{
    await window.__treeReferenceLab.load(Uint8Array.from(lod0).buffer,Uint8Array.from(lod1).buffer,manifest,
      async path=>new Uint8Array(referenceEntries.find(([entryPath])=>entryPath===path)[1]).buffer);
  },{...replacementBytes,manifest,referenceEntries});
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#load').disabled,{timeout:60000});
  const replacementScene=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
  }));
  assert.notDeepEqual(replacementScene.children,committedScene.children,
    'after encoding settles, the different conifer asset pair replaces the prior oak comparison scene');
  assert.equal(replacementScene.preset,committedScene.preset,
    'the replacement retains the same validated reference fixture while changing the Atlas source pair');
  const cleanup=await page.evaluate(()=>{
    const capture=window.__treeReferenceCapture,url=capture.createdUrls.at(-1),timer=capture.previewCleanupTimers.at(-1);
    const status=document.querySelector('#preview-export-status').textContent;
    window.dispatchEvent(new Event('pagehide'));
    return {urlRevoked:capture.revokedUrls.includes(url),cleanupTimerCleared:capture.clearedPreviewCleanupTimers.includes(timer),statusBefore:status,statusAfter:document.querySelector('#preview-export-status').textContent};
  });
  assert.ok(cleanup.cleanupTimerCleared,'pagehide cancels the pending URL cleanup timer');
  assert.ok(cleanup.urlRevoked,'pagehide immediately revokes an already-created preview URL');
  assert.match(cleanup.statusBefore,/Download requested/,'the capture completed before pagehide');
  assert.equal(cleanup.statusAfter,cleanup.statusBefore,'pagehide cleanup retains completed download feedback');
  assert.deepEqual(errors,[],'the page produced no uncaught browser errors');
  console.log(JSON.stringify({ok:true,lateCaptureIgnored:true,pagehideFeedbackRetained:true,resizeInvalidatesPendingCapture:true,cameraPanInvalidatesPendingCapture:true,
    contextLossInvalidatesPendingCapture:true,lateContextLostCaptureIgnored:true,previewRetryAfterContextRestoration:true,
    loadBlockedDuringPngEncoding:true,comparisonScenePreservedOnBlockedLoad:true,replacementLoadSucceedsAfterEncoding:true,
    resizeRetryDownloadSucceeded:true,pagehideRevokesCreatedUrl:cleanup.urlRevoked,pagehideClearsCleanupTimer:cleanup.cleanupTimerCleared,filename:download.suggestedFilename()}));
}catch(error){
  operationFailed=true;
  throw error;
}finally{
  try{await browser?.close();}
  catch(error){if(!operationFailed)throw error;}
  finally{await gpuLock.release();}
}



