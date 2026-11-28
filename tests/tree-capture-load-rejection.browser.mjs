import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Tree Capture rejected-load recovery',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('tree-impostor-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(window.__treeImpostorLab));

  const result=await page.evaluate(async()=>{
    const lab=window.__treeImpostorLab;
    const pairNames=['atlas-branching-v1.glb','atlas-branching-v1.lod1.glb'];
    const paths=['/assets/forest/desktop-v1/branching/oak-lod0.glb','/assets/forest/desktop-v1/branching/oak-lod1.glb'];
    const responses=await Promise.all(paths.map(path=>fetch(path)));
    if(responses.some(response=>!response.ok))throw new Error('Could not fetch the checked-in oak GLB pair');
    const [lod0,lod1]=await Promise.all(responses.map(response=>response.arrayBuffer()));
    const sha=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),value=>value.toString(16).padStart(2,'0')).join('');
    const hashes=await Promise.all([sha(lod0),sha(lod1)]);
    const baseManifest={input:{files:{[pairNames[0]]:hashes[0],[pairNames[1]]:hashes[1]}},options:{lod:0}};
    const read=async()=>new ArrayBuffer(0);
    const initial={sceneChildren:lab.scene.children.length,sourceIdentity:document.querySelector('#source-identity-status').textContent};
    const wrongHashes=structuredClone(baseManifest);
    wrongHashes.input.files[pairNames[0]]='0'.repeat(64);
    let firstError='';
    try{await lab.load(lod0,lod1,wrongHashes,read);}catch(error){firstError=error.message;}
    const afterFirst={ready:lab.ready,loading:document.querySelector('#load').disabled,
      family:lab.family,sceneChildren:lab.scene.children.length,
      status:document.querySelector('#load-status').textContent,sourceIdentity:document.querySelector('#source-identity-status').textContent};
    const invalidCaptureManifest={...baseManifest,schemaVersion:0};
    let retryError='';
    try{await lab.load(lod0,lod1,invalidCaptureManifest,read);}catch(error){retryError=error.message;}
    return {initial,firstError,afterFirst,retryError,afterRetry:{ready:lab.ready,family:lab.family,
      sceneChildren:lab.scene.children.length,status:document.querySelector('#load-status').textContent,
      sourceIdentity:document.querySelector('#source-identity-status').textContent},loadEnabled:!document.querySelector('#load').disabled};
  });

  assert.match(result.firstError,/Selected mesh pair does not match capture input hashes/);
  assert.equal(result.afterFirst.ready,false);
  assert.equal(result.afterFirst.family??null,null);
  assert.equal(result.afterFirst.sceneChildren,result.initial.sceneChildren,'a rejected source identity does not attach partial preview objects');
  assert.equal(result.afterFirst.sourceIdentity,result.initial.sourceIdentity,'the uncommitted source pair is not presented as loaded');
  assert.match(result.afterFirst.status,/No source comparison is committed/);
  assert.match(result.retryError,/Unsupported tree capture contract/,'the corrected source hashes reach capture-contract validation');
  assert.equal(result.afterRetry.ready,false);
  assert.equal(result.afterRetry.family??null,null,'failed capture validation releases the prepared GLB family');
  assert.equal(result.afterRetry.sceneChildren,result.initial.sceneChildren,'failed capture validation leaves no partial scene objects');
  assert.equal(result.afterRetry.sourceIdentity,result.initial.sourceIdentity);
  assert.match(result.afterRetry.status,/No source comparison is committed/);
  assert.equal(result.loadEnabled,true,'the load action remains available after both rejected attempts');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['sourceHashFailureIsRetryable','correctedPairReachesContractValidation','failedPreparationLeavesNoPartialComparison'],result}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
