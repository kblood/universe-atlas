import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Tree Capture successful commit and replacement',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    const read=File.prototype.arrayBuffer;
    const gate={armed:false,started:false,file:undefined,resolve:undefined,done:undefined,blobCallbacks:[],createdUrlTypes:[],
      arm(){this.armed=true;this.started=false;this.file=undefined;this.resolve=undefined;this.done=undefined;},
      async release(){if(!this.started||!this.resolve||!this.file)throw new Error('Tree Capture file-read gate is not pending');this.resolve(await read.call(this.file));await this.done;}};
    const createObjectURL=URL.createObjectURL.bind(URL);
    URL.createObjectURL=blob=>{gate.createdUrlTypes.push(blob.type);return createObjectURL(blob);};
    File.prototype.arrayBuffer=function(){
      if(gate.armed&&!gate.started&&this.name==='atlas-branching-v1.glb'){
        gate.armed=false;gate.started=true;gate.file=this;
        let resolve;const pending=new Promise(done=>{resolve=done;});
        gate.resolve=resolve;gate.done=pending.then(()=>undefined);
        return pending;
      }
      return read.call(this);
    };
    Object.defineProperty(window,'__treeCaptureUiReadGate',{value:gate});
  });
  await page.goto(new URL('tree-impostor-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>Boolean(window.__treeImpostorLab));

  const result=await page.evaluate(async()=>{
    const lab=window.__treeImpostorLab;
    const {treeCaptureViews}=await import('/src/tree-impostor-views.ts');
    const pairNames=['atlas-branching-v1.glb','atlas-branching-v1.lod1.glb'];
    const sourcePaths=['/assets/forest/desktop-v1/branching/oak-lod0.glb','/assets/forest/desktop-v1/branching/oak-lod1.glb'];
    const responses=await Promise.all(sourcePaths.map(path=>fetch(path)));
    if(responses.some(response=>!response.ok))throw new Error('Could not fetch the checked-in oak GLB pair');
    const [lod0,lod1]=await Promise.all(responses.map(response=>response.arrayBuffer()));
    const sha=async buffer=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),value=>value.toString(16).padStart(2,'0')).join('');
    const sourceHashes=await Promise.all([sha(lod0),sha(lod1)]);
    const views=treeCaptureViews(3),size=32;

    async function captureFixture(tone){
      const files=new Map(),artifacts=[];
      for(let mip=0,width=size;width>=1;mip++,width/=2){
        const colour=new Float32Array(width*width*4),data=new Float32Array(width*width*4),classification=new Float32Array(width*width);
        for(let pixel=0;pixel<width*width;pixel++){
          const offset=pixel*4;
          colour.set([tone,.42,.18,.72],offset);
          data.set([0,0,1,.25],offset);
          classification[pixel]=.6;
        }
        for(const view of views)for(const [channel,array] of [['colour',colour],['data',data],['classification',classification]]){
          const path=`view-${String(view.index).padStart(3,'0')}/mip-${mip}.${channel}.f32`;
          const bytes=new Uint8Array(array.buffer.slice(array.byteOffset,array.byteOffset+array.byteLength));
          files.set(path,bytes.buffer);
          artifacts.push({path,bytes:bytes.byteLength,sha256:await sha(bytes.buffer)});
        }
      }
      return {
        files,
        manifest:{schemaVersion:2,operation:'atlas-tree-impostor-capture-2',version:'tree-material-capture-2',
          rowOrder:'bottom-to-top',colour:'linear-unassociated-rgb-area-coverage',
          data:'object-normal-xyz-normalized-frontmost-depth',classification:'leaf-fraction',
          input:{files:{[pairNames[0]]:sourceHashes[0],[pairNames[1]]:sourceHashes[1]}},
          options:{grid:3,size,heightM:16,lod:0},views,radius:8,center:[0,8,0],artifacts},
      };
    }

    const read=files=>async(path,expectedBytes)=>{
      const payload=files.get(path);
      if(!payload)throw new Error(`Missing fixture attachment ${path}`);
      if(expectedBytes!==undefined&&payload.byteLength!==expectedBytes)throw new Error(`Unexpected fixture length for ${path}`);
      return payload.slice(0);
    };
    const attachmentFingerprint=async identifiers=>{
      const sorted=[...identifiers].sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
      const canonical=JSON.stringify(sorted.map(({path,bytes,sha256})=>[path,bytes,sha256]));
      return sha(new TextEncoder().encode(canonical).buffer);
    };
    const sceneChildrenBefore=lab.scene.children.length;
    const first=await captureFixture(.35);
    await lab.load(lod0,lod1,first.manifest,read(first.files));
    const committedFirst={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sourceIdentity:document.querySelector('#source-identity-status').textContent,
      attachmentIdentifiers:lab.capture.verifiedAttachmentIdentifiers,
      sceneChildren:lab.scene.children.length,status:document.querySelector('#load-status').textContent};

    const makeFile=(name,contents,relativePath)=>{
      const file=new File([contents],name);
      if(relativePath!==undefined)Object.defineProperty(file,'webkitRelativePath',{value:relativePath});
      return file;
    };
    const assignFiles=(input,files)=>{
      const transfer=new DataTransfer();
      for(const file of files)transfer.items.add(file);
      input.files=transfer.files;
    };
    const readAttempts={lod0:0,lod1:0,manifest:0};
    const oversizedLod0=makeFile(pairNames[0],lod0);
    Object.defineProperty(oversizedLod0,'size',{value:64*1024*1024});
    Object.defineProperty(oversizedLod0,'arrayBuffer',{value:async()=>{readAttempts.lod0++;return new ArrayBuffer(0);}});
    const untouchedLod1=makeFile(pairNames[1],lod1);
    Object.defineProperty(untouchedLod1,'arrayBuffer',{value:async()=>{readAttempts.lod1++;return new ArrayBuffer(0);}});
    const untouchedManifest=makeFile('capture-manifest.json','{}','fixture/capture-manifest.json');
    Object.defineProperty(untouchedManifest,'text',{value:async()=>{readAttempts.manifest++;return '{}';}});
    assignFiles(document.querySelector('#lod0'),[oversizedLod0]);
    assignFiles(document.querySelector('#lod1'),[untouchedLod1]);
    assignFiles(document.querySelector('#capture'),[untouchedManifest]);
    const sizeGateFailure=await new Promise(resolve=>{
      const button=document.querySelector('#load'),status=document.querySelector('#load-status');
      const observer=new MutationObserver(check);
      const timer=setTimeout(()=>finish(new Error('Oversized UI load did not settle')),10000);
      function finish(error){clearTimeout(timer);observer.disconnect();error?resolve({error:String(error)}):resolve(status.textContent);}
      function check(){if(!button.disabled&&status.textContent.startsWith('Capture load failed'))finish();}
      observer.observe(status,{childList:true,characterData:true,subtree:true});
      button.click();check();
    });
    const afterOversizedUiAttempt={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sourceIdentity:document.querySelector('#source-identity-status').textContent,sceneChildren:lab.scene.children.length,
      previewFeedback:document.querySelector('#preview-feedback').textContent,loadStatus:sizeGateFailure,readAttempts};

    const invalid=await captureFixture(.58);
    invalid.manifest.input.files[pairNames[0]]='0'.repeat(64);
    let sourceHashError='';
    try{await lab.load(lod0,lod1,invalid.manifest,read(invalid.files));}catch(error){sourceHashError=error.message;}
    const afterSourceHashMismatch={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sourceIdentity:document.querySelector('#source-identity-status').textContent,
      sceneChildren:lab.scene.children.length,status:document.querySelector('#load-status').textContent};

    invalid.manifest.input.files[pairNames[0]]=sourceHashes[0];
    invalid.manifest.artifacts[0].sha256='0'.repeat(64);
    let replacementError='';
    try{await lab.load(lod0,lod1,invalid.manifest,read(invalid.files));}catch(error){replacementError=error.message;}
    const afterRejectedReplacement={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sourceIdentity:document.querySelector('#source-identity-status').textContent,
      sceneChildren:lab.scene.children.length,status:document.querySelector('#load-status').textContent};

    const second=await captureFixture(.78);
    const retiredFamily=lab.family;
    retiredFamily.dispose=()=>{throw new Error('controlled old-family disposal failure');};
    assignFiles(document.querySelector('#lod0'),[makeFile(pairNames[0],lod0)]);
    assignFiles(document.querySelector('#lod1'),[makeFile(pairNames[1],lod1)]);
    assignFiles(document.querySelector('#capture'),[
      makeFile('capture-manifest.json',JSON.stringify(second.manifest),'fixture/capture-manifest.json'),
      ...[...second.files].map(([path,payload])=>makeFile(path.split('/').at(-1),payload,`fixture/${path}`)),
    ]);
    await new Promise((resolve,reject)=>{
      const button=document.querySelector('#load'),status=document.querySelector('#load-status');
      const observer=new MutationObserver(check);
      const timer=setTimeout(()=>finish(new Error('UI replacement load did not settle')),30000);
      function finish(error){clearTimeout(timer);observer.disconnect();error?reject(error):resolve();}
      function check(){
        if(status.textContent.startsWith('Capture loaded.'))finish();
        else if(!button.disabled&&status.textContent.startsWith('Capture load failed'))finish(new Error(status.textContent));
      }
      observer.observe(status,{childList:true,characterData:true,subtree:true});
      button.click();check();
    });
    const committedSecond={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sourceIdentity:document.querySelector('#source-identity-status').textContent,
      attachmentIdentifiers:lab.capture.verifiedAttachmentIdentifiers,
      sceneChildren:lab.scene.children.length,status:document.querySelector('#load-status').textContent};
    const third=await captureFixture(.91);
    assignFiles(document.querySelector('#lod0'),[makeFile(pairNames[0],lod0)]);
    assignFiles(document.querySelector('#lod1'),[makeFile(pairNames[1],lod1)]);
    assignFiles(document.querySelector('#capture'),[
      makeFile('capture-manifest.json',JSON.stringify(third.manifest),'fixture/capture-manifest.json'),
      ...[...third.files].map(([path,payload])=>makeFile(path.split('/').at(-1),payload,`fixture/${path}`)),
    ]);
    const compareButton=document.querySelector('#compare-silhouette');
    if(compareButton.disabled)throw new Error('Tree Capture silhouette comparison is unavailable');
    compareButton.click();
    await new Promise((resolve,reject)=>{
      const status=document.querySelector('#silhouette-status'),observer=new MutationObserver(check);
      const timer=setTimeout(()=>finish(new Error('Tree Capture silhouette comparison did not settle')),30000);
      function finish(error){clearTimeout(timer);observer.disconnect();error?reject(error):resolve();}
      function check(){if(status.textContent.startsWith('Current centered orthographic diagnostic.'))finish();}
      observer.observe(status,{childList:true,characterData:true,subtree:true});check();
    });
    const differenceCanvas=document.querySelector('#silhouette-signed-difference-canvas');
    window.__treeCaptureUiReadGate.createdUrlTypes.length=0;
    differenceCanvas.toBlob=callback=>window.__treeCaptureUiReadGate.blobCallbacks.push(callback);
    document.querySelector('#download-signed-difference').click();
    const encodeDeadline=Date.now()+10000;
    while(!window.__treeCaptureUiReadGate.blobCallbacks.length&&Date.now()<encodeDeadline)await new Promise(resolve=>setTimeout(resolve,0));
    if(window.__treeCaptureUiReadGate.blobCallbacks.length!==1)throw new Error('Tree Capture signed-difference PNG encoding did not start');
    window.__treeCaptureUiReadGate.arm();
    const pendingUiLoad=new Promise((resolve,reject)=>{
      const button=document.querySelector('#load'),status=document.querySelector('#load-status');
      const observer=new MutationObserver(()=>{if(status.textContent.includes('cancelled while leaving this page'))finish();});
      const timer=setTimeout(()=>finish(new Error('Tree Capture pagehide did not cancel the pending load')),10000);
      function finish(error){clearTimeout(timer);observer.disconnect();error?reject(error):resolve(status.textContent);}
      observer.observe(status,{childList:true,characterData:true,subtree:true});
      button.click();
      if(status.textContent.includes('cancelled while leaving this page'))finish();
    });
    while(!window.__treeCaptureUiReadGate.started)await new Promise(resolve=>setTimeout(resolve,0));
    const downloadFeedbackBeforeStaleEncoder=document.querySelector('#signed-difference-download-feedback').textContent;
    window.__treeCaptureUiReadGate.blobCallbacks[0](new Blob(['stale capture comparison'],{type:'image/png'}));
    const stalePngDuringReplacement={createdUrlTypes:[...window.__treeCaptureUiReadGate.createdUrlTypes],
      downloadFeedback:document.querySelector('#signed-difference-download-feedback').textContent,
      feedbackUnchanged:document.querySelector('#signed-difference-download-feedback').textContent===downloadFeedbackBeforeStaleEncoder,
      loadPending:document.querySelector('#load-status').textContent==='Checking inputs and loading capture…'};
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    const cancelledStatus=await pendingUiLoad;
    await window.__treeCaptureUiReadGate.release();
    await new Promise(resolve=>setTimeout(resolve,50));
    const afterPagehide={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sceneChildren:lab.scene.children.length,sourceIdentity:document.querySelector('#source-identity-status').textContent,
      status:document.querySelector('#load-status').textContent,buttonDisabled:document.querySelector('#load').disabled};
    const retry=await new Promise((resolve,reject)=>{
      const button=document.querySelector('#load'),status=document.querySelector('#load-status');
      const observer=new MutationObserver(()=>{if(status.textContent.startsWith('Capture loaded.'))finish();else if(!button.disabled&&status.textContent.startsWith('Capture load failed'))finish(new Error(status.textContent));});
      const timer=setTimeout(()=>finish(new Error('Tree Capture retry after pagehide did not settle')),30000);
      function finish(error){clearTimeout(timer);observer.disconnect();error?reject(error):resolve(status.textContent);}
      observer.observe(status,{childList:true,characterData:true,subtree:true});button.click();
      if(status.textContent.startsWith('Capture loaded.'))finish();
    });
    const committedAfterPagehideRetry={ready:lab.ready,family:lab.family,capture:lab.capture,impostor:lab.impostor,
      sceneChildren:lab.scene.children.length,sourceIdentity:document.querySelector('#source-identity-status').textContent,status:retry};
    const previewCanvas=lab.renderer.domElement,previewBlobCallbacks=[];
    lab.setMode('capture');
    previewCanvas.toBlob=callback=>previewBlobCallbacks.push(callback);
    window.__treeCaptureUiReadGate.createdUrlTypes.length=0;
    const savePreview=document.querySelector('#save-preview');
    if(savePreview.disabled)throw new Error('Tree Capture preview PNG is unavailable after a successful retry');
    savePreview.click();
    const previewDeadline=Date.now()+10000;
    while(!previewBlobCallbacks.length&&Date.now()<previewDeadline)await new Promise(resolve=>setTimeout(resolve,0));
    if(previewBlobCallbacks.length!==1)throw new Error('Tree Capture preview PNG encoding did not start');
    const lostEvent=new Event('webglcontextlost',{cancelable:true});
    previewCanvas.dispatchEvent(lostEvent);
    const lostFeedback=document.querySelector('#preview-feedback').textContent;
    previewBlobCallbacks[0](new Blob(['late preview'],{type:'image/png'}));
    await new Promise(resolve=>setTimeout(resolve,0));
    const afterLatePreviewEncoder={createdUrlTypes:[...window.__treeCaptureUiReadGate.createdUrlTypes],
      feedback:document.querySelector('#preview-feedback').textContent,buttonDisabled:savePreview.disabled};
    previewCanvas.dispatchEvent(new Event('webglcontextrestored'));
    const restoreDeadline=Date.now()+10000;
    while(!lab.ready&&Date.now()<restoreDeadline)await new Promise(resolve=>setTimeout(resolve,0));
    if(!lab.ready)throw new Error('Tree Capture preview did not recover after WebGL restoration');
    savePreview.click();
    const retryPreviewDeadline=Date.now()+10000;
    while(previewBlobCallbacks.length<2&&Date.now()<retryPreviewDeadline)await new Promise(resolve=>setTimeout(resolve,0));
    if(previewBlobCallbacks.length!==2)throw new Error('Tree Capture preview PNG could not retry after WebGL restoration');
    previewBlobCallbacks[1](new Blob(['fresh preview'],{type:'image/png'}));
    const downloadDeadline=Date.now()+5000;
    while(!document.querySelector('#preview-feedback').textContent.startsWith('Download requested:')
      &&Date.now()<downloadDeadline)await new Promise(resolve=>setTimeout(resolve,0));
    const restoredPreviewRetry={ready:lab.ready,buttonDisabled:savePreview.disabled,
      createdUrlTypes:[...window.__treeCaptureUiReadGate.createdUrlTypes],feedback:document.querySelector('#preview-feedback').textContent};
    return {sourceHashes,sceneChildrenBefore,firstFingerprint:await attachmentFingerprint(committedFirst.attachmentIdentifiers),
      secondFingerprint:await attachmentFingerprint(committedSecond.attachmentIdentifiers),committedFirst,sizeGateFailure,afterOversizedUiAttempt,
      sourceHashError,afterSourceHashMismatch,replacementError,afterRejectedReplacement,committedSecond,
      stalePngDuringReplacement,pagehideLoad:{cancelledStatus,afterPagehide,committedAfterPagehideRetry},
      contextLoss:{prevented:lostEvent.defaultPrevented,lostFeedback,afterLatePreviewEncoder,restoredPreviewRetry}};
  });

  assert.equal(result.committedFirst.ready,true,'a complete deterministic capture fixture commits to the actual preview');
  assert.ok(result.committedFirst.family&&result.committedFirst.capture&&result.committedFirst.impostor);
  assert.equal(result.committedFirst.sceneChildren,result.sceneChildrenBefore+2,'the source batch and capture proxy attach together');
  assert.match(result.committedFirst.status,/Capture loaded/);
  assert.equal(result.committedFirst.attachmentIdentifiers.length,162);

  assert.match(result.sizeGateFailure,/Capture load failed: Error: Atlas GLB pair exceeds the 64 MiB combined input limit/,
    'the actual UI rejects an oversized selected GLB pair');
  assert.deepEqual(result.afterOversizedUiAttempt.readAttempts,{lod0:0,lod1:0,manifest:0},
    'the file-size gate runs before reading either GLB or the manifest');
  assert.equal(result.afterOversizedUiAttempt.ready,result.committedFirst.ready);
  assert.equal(result.afterOversizedUiAttempt.family,result.committedFirst.family);
  assert.equal(result.afterOversizedUiAttempt.capture,result.committedFirst.capture);
  assert.equal(result.afterOversizedUiAttempt.impostor,result.committedFirst.impostor);
  assert.equal(result.afterOversizedUiAttempt.sceneChildren,result.committedFirst.sceneChildren,
    'rejecting the oversized UI input retains the committed preview resources');
  assert.equal(result.afterOversizedUiAttempt.sourceIdentity,result.committedFirst.sourceIdentity);
  assert.match(result.afterOversizedUiAttempt.previewFeedback,/Previous capture retained; the preview is ready to save again/);

  assert.match(result.sourceHashError,/Selected mesh pair does not match capture input hashes/,
    'a capture manifest bound to different GLB source bytes is rejected');
  assert.equal(result.afterSourceHashMismatch.ready,true,'a source-hash mismatch preserves the ready prior preview');
  assert.equal(result.afterSourceHashMismatch.family,result.committedFirst.family);
  assert.equal(result.afterSourceHashMismatch.capture,result.committedFirst.capture);
  assert.equal(result.afterSourceHashMismatch.impostor,result.committedFirst.impostor);
  assert.equal(result.afterSourceHashMismatch.sceneChildren,result.committedFirst.sceneChildren);
  assert.equal(result.afterSourceHashMismatch.sourceIdentity,result.committedFirst.sourceIdentity);

  assert.match(result.replacementError,/Capture attachment hash mismatch/);
  assert.equal(result.afterRejectedReplacement.ready,true,'failed preparation preserves the ready prior preview');
  assert.equal(result.afterRejectedReplacement.family,result.committedFirst.family);
  assert.equal(result.afterRejectedReplacement.capture,result.committedFirst.capture);
  assert.equal(result.afterRejectedReplacement.impostor,result.committedFirst.impostor);
  assert.equal(result.afterRejectedReplacement.sceneChildren,result.committedFirst.sceneChildren);
  assert.equal(result.afterRejectedReplacement.sourceIdentity,result.committedFirst.sourceIdentity);
  assert.match(result.afterRejectedReplacement.status,/last committed comparison/);

  assert.equal(result.committedSecond.ready,true,'a valid replacement commits after a failed attempt');
  assert.notEqual(result.committedSecond.family,result.committedFirst.family);
  assert.notEqual(result.committedSecond.capture,result.committedFirst.capture);
  assert.notEqual(result.committedSecond.impostor,result.committedFirst.impostor);
  assert.equal(result.committedSecond.sceneChildren,result.committedFirst.sceneChildren,'replacement does not accumulate duplicate scene objects');
  assert.equal(result.committedSecond.sourceIdentity,result.committedFirst.sourceIdentity,'replacement retains the verified source mesh pair identity');
  assert.notEqual(result.secondFingerprint,result.firstFingerprint,'the verified attachment fingerprint changes when capture bytes change');
  assert.match(result.committedSecond.status,/Capture loaded/);
  assert.match(result.committedSecond.status,/old resource cleanup failed \(family\)/,
    'the committed replacement remains active while reporting failed cleanup of the retired family');
  assert.match(result.pagehideLoad.cancelledStatus,/cancelled while leaving this page/);
  assert.equal(result.pagehideLoad.afterPagehide.ready,true,'pagehide retains the last committed capture');
  assert.equal(result.pagehideLoad.afterPagehide.family,result.committedSecond.family);
  assert.equal(result.pagehideLoad.afterPagehide.capture,result.committedSecond.capture);
  assert.equal(result.pagehideLoad.afterPagehide.impostor,result.committedSecond.impostor);
  assert.equal(result.pagehideLoad.afterPagehide.sceneChildren,result.committedSecond.sceneChildren,
    'a file read settling after pagehide cannot attach a prepared capture');
  assert.equal(result.pagehideLoad.afterPagehide.sourceIdentity,result.committedSecond.sourceIdentity);
  assert.equal(result.pagehideLoad.afterPagehide.status,result.pagehideLoad.cancelledStatus,
    'the late read cannot overwrite pagehide cancellation feedback');
  assert.equal(result.pagehideLoad.afterPagehide.buttonDisabled,false,'the file load control is released for retry');
  assert.equal(result.pagehideLoad.committedAfterPagehideRetry.ready,true,'a fresh capture can load after returning');
  assert.notEqual(result.pagehideLoad.committedAfterPagehideRetry.capture,result.committedSecond.capture);
  assert.equal(result.pagehideLoad.committedAfterPagehideRetry.sceneChildren,result.committedSecond.sceneChildren,
    'the successful retry replaces the retained capture without accumulating scene resources');
  assert.deepEqual(result.stalePngDuringReplacement.createdUrlTypes,[],
    'a PNG encoder from the superseded comparison cannot create a download URL during source replacement');
  assert.equal(result.stalePngDuringReplacement.feedbackUnchanged,true,
    'the stale PNG callback cannot overwrite feedback for the new load');
  assert.equal(result.stalePngDuringReplacement.loadPending,true,
    'the replacement remains pending while the stale encoder callback is released');
  assert.equal(result.contextLoss.prevented,true,'the WebGL loss event is prevented so restoration can proceed');
  assert.equal(result.contextLoss.lostFeedback,'Preview PNG unavailable while WebGL is lost. Try again after restoration.');
  assert.deepEqual(result.contextLoss.afterLatePreviewEncoder.createdUrlTypes,[],
    'a PNG encoder callback from the lost preview cannot create a download URL');
  assert.equal(result.contextLoss.afterLatePreviewEncoder.feedback,result.contextLoss.lostFeedback,
    'a stale preview encoder cannot overwrite the context-loss feedback');
  assert.equal(result.contextLoss.afterLatePreviewEncoder.buttonDisabled,true,
    'preview export remains disabled while WebGL is lost');
  assert.equal(result.contextLoss.restoredPreviewRetry.ready,true,'the loaded capture remains usable after preview restoration');
  assert.equal(result.contextLoss.restoredPreviewRetry.buttonDisabled,false,'preview export is enabled again after a successful restored frame');
  assert.deepEqual(result.contextLoss.restoredPreviewRetry.createdUrlTypes,['image/png'],
    'a fresh preview export succeeds after context restoration');
  assert.match(result.contextLoss.restoredPreviewRetry.feedback,/^Download requested: Captured tree preview/);
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['syntheticCaptureCommits','oversizedUiPairRejectedBeforeReads','oversizedUiRejectionRetainsPreview',
    'sourceHashMismatchRetainsCommittedPreview','invalidReplacementRetainsPriorPreview','validReplacementReplacesAllResources','attachmentFingerprintTracksReplacement',
    'pagehideCancelsPendingUiLoad','lateFileReadCannotCommitAfterPagehide','staleDifferencePngCannotCommitAfterSourceReplacement','retryAfterPagehideReplacesRetainedCapture',
    'webglLossCancelsPendingPreviewPng','previewPngRetryAfterContextRestoration'],
    result:{firstFingerprint:result.firstFingerprint,secondFingerprint:result.secondFingerprint,
      sourceIdentityStable:result.committedSecond.sourceIdentity===result.committedFirst.sourceIdentity,
      sceneChildrenBefore:result.sceneChildrenBefore,sceneChildrenAfter:result.committedSecond.sceneChildren}}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
