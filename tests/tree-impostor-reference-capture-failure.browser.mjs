import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=new URL('tree-impostor-reference-lab.html',process.env.ATLAS_URL||'http://127.0.0.1:5186/').href;
const near=await readFile(resolve(process.env.ATLAS_TREE_LOD0??'public/assets/forest/desktop-v1/branching/oak-lod0.glb'));
const mid=await readFile(resolve(process.env.ATLAS_TREE_LOD1??'public/assets/forest/desktop-v1/branching/oak-lod1.glb'));
const lock=await acquireGpuLock({owner:'Tree Impostor Reference capture failure recovery',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(window.__impostorReferenceLab),undefined,{timeout:30000});

  const result=await page.evaluate(async({near,mid})=>{
    const lab=window.__impostorReferenceLab,renderer=lab.renderer;
    const sceneBefore=lab.scene.children.map(child=>child.uuid);
    const originalSetRenderTarget=renderer.setRenderTarget,originalDispose=renderer.dispose;
    let injectedTargets=0,rendererDisposals=0;
    renderer.setRenderTarget=function(target,...args){
      if(target){injectedTargets++;throw new Error('controlled reference render-target failure');}
      return Reflect.apply(originalSetRenderTarget,this,[target,...args]);
    };
    renderer.dispose=function(...args){rendererDisposals++;return Reflect.apply(originalDispose,this,args);};
    let captureError;
    try{
      await lab.load(new Uint8Array(near).buffer,new Uint8Array(mid).buffer,{grid:8,textureSize:1024});
    }catch(error){captureError=error instanceof Error?error.message:String(error);}
    const after={captureError,injectedTargets,rendererDisposals,ready:lab.ready,
      scene:lab.scene.children.map(child=>child.uuid),
      proxyCreated:!!lab.proxy,loadDisabled:document.querySelector('#load').disabled,
      loadLabel:document.querySelector('#load').textContent,
      feedback:document.querySelector('#capture-feedback').textContent,
      diagnosticsDisabled:document.querySelector('#diagnostics-download').disabled,
      comparisonDisabled:document.querySelector('#compare-silhouette').disabled};
    try{lab.dispose();}catch(error){after.repeatDisposeError=error instanceof Error?error.message:String(error);}
    after.rendererDisposalsAfterRepeat=rendererDisposals;
    try{await lab.load(new Uint8Array(near).buffer,new Uint8Array(mid).buffer,{grid:8,textureSize:1024});}
    catch(error){after.retryError=error instanceof Error?error.message:String(error);}
    return {...after,sceneBefore};
  },{near:new Uint8Array(near),mid:new Uint8Array(mid)});

  assert.equal(result.captureError,'controlled reference render-target failure','the injected error occurs after native validation begins capture');
  assert.ok(result.injectedTargets>0,'the failure is injected at a real capture target');
  assert.equal(result.rendererDisposals,1,'a failed attempted capture disposes the renderer');
  assert.equal(result.rendererDisposalsAfterRepeat,1,'repeated disposal after failure is idempotent');
  assert.equal(result.ready,false,'a partial capture is never exposed as ready');
  assert.deepEqual(result.scene,result.sceneBefore,'the failed capture attaches no partial comparison objects');
  assert.equal(result.proxyCreated,false,'a failed proxy constructor is not published');
  assert.equal(result.loadDisabled,true,'capture cannot retry in the one-capture page');
  assert.equal(result.loadLabel,'Reload for another capture');
  assert.match(result.feedback,/Capture failed\. Reload this page before another capture/);
  assert.equal(result.diagnosticsDisabled,true);
  assert.equal(result.comparisonDisabled,true);
  assert.equal(result.retryError,'Reference lab is disposed','terminal state rejects a second capture before starting work');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['captureFailureAfterAttempt','noPartialScene','rendererDisposedOnce','reloadRequiredState','terminalRetryRejected'],injectedTargets:result.injectedTargets}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
