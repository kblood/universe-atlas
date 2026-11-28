import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/tree-reference-lab.html';
const atlas0=await readFile(resolve(process.env.ATLAS_TREE_LOD0??'public/assets/forest/desktop-v1/branching/oak-lod0.glb'));
const atlas1=await readFile(resolve(process.env.ATLAS_TREE_LOD1??'public/assets/forest/desktop-v1/branching/oak-lod1.glb'));
const entries=new Map(),artifacts=[];
for(const path of ['full.json','wood-reduced.json','upstream-lod1.json','upstream-lod2.json']){
  const id=path.slice(0,-5),part={position:[0,0,0,0,1,0,1,1,0],normal:[0,0,1,0,0,1,0,0,1],uv:[0,0,0,1,1,1],index:[0,1,2]};
  const bytes=Buffer.from(JSON.stringify({id,wood:part,leaves:part,triangles:2}));
  entries.set(path,bytes);
  artifacts.push({path,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
}
const manifest={operation:'atlas-ez-tree-reference-1',source:{revision:'dcf309bd86bd521083d9c70f01f2de45fdc7c457'},preset:'transactional-replacement-fixture',height:16,artifacts,
  metrics:{lods:artifacts.map(({path})=>({id:path.slice(0,-5),triangles:2,bounds:{max:[1,1,0]}}))}};
const lock=await acquireGpuLock({owner:'Tree Reference replacement recovery',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1024,height:768}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>!!window.__treeReferenceLab,{timeout:30000});

  const load=async(sourceManifest,sourceEntries=entries)=>page.evaluate(async({atlas0,atlas1,manifest,entries})=>{
    const buffers=new Map(entries.map(([path,bytes])=>[path,Uint8Array.from(bytes).buffer]));
    try{
      await window.__treeReferenceLab.load(Uint8Array.from(atlas0).buffer,Uint8Array.from(atlas1).buffer,manifest,
        async path=>buffers.get(path)?.slice(0)??new ArrayBuffer(0));
      return null;
    }catch(error){return error instanceof Error?error.message:String(error);}
  },{atlas0:new Uint8Array(atlas0),atlas1:new Uint8Array(atlas1),manifest:sourceManifest,entries:[...sourceEntries].map(([path,bytes])=>[path,[...bytes]])});

  assert.equal(await load(manifest),null,'the baseline comparison loads');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready,{timeout:60000});
  await page.evaluate(()=>window.__treeReferenceLab.setMode('reference'));
  await page.locator('#detail').selectOption('upstream-lod2');
  let baseline=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    manifest:window.__treeReferenceLab.manifest,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
  }));

  await page.evaluate(()=>window.__treeReferenceLab.measure(10));
  await page.locator('#pin-measurement').click();
  let baselineMeasurement=await page.locator('#measurement-result').textContent();
  assert.ok(baselineMeasurement,'the baseline comparison has an exportable current measurement');
  assert.equal(await page.locator('#pin-measurement').innerText(),'Replace pinned measurement',
    'a completed baseline measurement can be pinned before attempting a replacement');
  assert.equal(await page.locator('#clear-pinned-measurement').isEnabled(),true);

  await page.evaluate(({atlas0,atlas1,manifest,entries})=>{
    const install=(id,files)=>{
      const transfer=new DataTransfer();
      for(const item of files){
        const file=new File([Uint8Array.from(item.bytes)],item.name);
        if(item.relativePath)Object.defineProperty(file,'webkitRelativePath',{value:item.relativePath});
        transfer.items.add(file);
      }
      document.querySelector(`#${id}`).files=transfer.files;
    };
    const referenceFiles=[
      {name:'reference-manifest.json',relativePath:'reference/reference-manifest.json',bytes:[...new TextEncoder().encode(JSON.stringify(manifest))]},
      ...entries.map(([path,bytes])=>({name:path,relativePath:`reference/${path}`,bytes})),
    ];
    install('lod0',[{name:'interrupted-lod0.glb',bytes:atlas0}]);
    install('lod1',[{name:'retry-lod1.glb',bytes:atlas1}]);
    install('reference',referenceFiles);
    window.__setTreeReferenceManifest=bytes=>install('reference',[
      {name:'reference-manifest.json',relativePath:'reference/reference-manifest.json',bytes},...referenceFiles.slice(1),
    ]);
    const prototype=Blob.prototype,descriptor=Object.getOwnPropertyDescriptor(prototype,'arrayBuffer');
    const original=descriptor.value;
    let readMode='hold';
    Object.defineProperty(prototype,'arrayBuffer',{...descriptor,value:function(){
      if(this.name==='interrupted-lod0.glb'){
        if(readMode==='reject')return Promise.reject(new Error('Controlled local asset read interruption'));
        if(readMode==='allow')return original.call(this);
        window.__treeReferenceReadSettled=false;
        return new Promise(resolve=>{window.__releaseTreeReferenceRead=()=>resolve(original.call(this));})
          .then(value=>value).finally(()=>{window.__treeReferenceReadSettled=true;});
      }
      return original.call(this);
    }});
    window.__setTreeReferenceReadMode=mode=>{readMode=mode;};
    window.__restoreTreeReferenceFileRead=()=>Object.defineProperty(prototype,'arrayBuffer',descriptor);
  },{atlas0:[...atlas0],atlas1:[...atlas1],manifest,entries:[...entries].map(([path,bytes])=>[path,[...bytes]])});

  const duplicateManifestText=JSON.stringify(manifest).replace('"preset":"transactional-replacement-fixture',
    '"preset":"ambiguous","preset":"transactional-replacement-fixture');
  await page.evaluate(bytes=>{
    window.__setTreeReferenceReadMode('allow');window.__setTreeReferenceManifest(bytes);
  },[...Buffer.from(duplicateManifestText)]);
  await page.locator('#load').click();
  try {
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('duplicate JSON object key'),null,{timeout:60000});
  } catch(error) {
    const diagnostic=await page.evaluate(()=>({status:document.querySelector('#status')?.textContent,loadDisabled:document.querySelector('#load')?.disabled,referenceFiles:(document.querySelector('#reference')?.files??[]).length}));
    throw new Error(`Duplicate manifest import did not report its expected rejection: ${JSON.stringify(diagnostic)} (${error instanceof Error?error.message:String(error)})`);
  }
  await page.waitForFunction(()=>!document.querySelector('#load').disabled);
  const duplicateFileManifestState=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    measurementResult:document.querySelector('#measurement-result').textContent,
    retryEnabled:!document.querySelector('#load').disabled,
  }));
  assert.deepEqual(duplicateFileManifestState.children,baseline.children,
    'ambiguous raw manifest keys reject a replacement while retaining the previous scene');
  assert.equal(duplicateFileManifestState.preset,baseline.manifest.preset,
    'ambiguous manifest parsing does not change the committed reference identity');
  assert.equal(duplicateFileManifestState.measurementResult,baselineMeasurement,
    'ambiguous manifest parsing retains the current scene measurement');
  assert.equal(duplicateFileManifestState.retryEnabled,true);
  await page.evaluate(bytes=>{
    window.__setTreeReferenceManifest(bytes);window.__setTreeReferenceReadMode('hold');
  },[...Buffer.from(JSON.stringify(manifest))]);

  await page.locator('#load').click();
  await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Reading comparison files…'));
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  await page.waitForFunction(()=>!document.querySelector('#load').disabled);
  const cancelledRead=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    pinLabel:document.querySelector('#pin-measurement').textContent,
    clearPinnedDisabled:document.querySelector('#clear-pinned-measurement').disabled,
    measurementResult:document.querySelector('#measurement-result').textContent,
    exportMeasurementDisabled:document.querySelector('#export-measurement').disabled,
    retryEnabled:!document.querySelector('#load').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.deepEqual(cancelledRead.children,baseline.children,'pagehide cancels an in-flight browser file read without replacing the committed scene');
  assert.equal(cancelledRead.preset,baseline.manifest.preset,'the committed reference remains active after the tab returns');
  assert.equal(cancelledRead.retryEnabled,true,'the load control is available after the cancelled read');
  assert.equal(cancelledRead.pinLabel,'Replace pinned measurement','a cancelled source read keeps the valid comparison baseline pinned');
  assert.equal(cancelledRead.clearPinnedDisabled,false);
  assert.equal(cancelledRead.measurementResult,baselineMeasurement,'a cancelled replacement keeps the measurement of the still-committed scene');
  assert.equal(cancelledRead.exportMeasurementDisabled,false,'the retained measurement can still be exported after cancellation');
  assert.match(cancelledRead.status,/cancelled while leaving this page/i,'pagehide explains how to retry the cancelled read');
  await page.evaluate(()=>window.__releaseTreeReferenceRead());
  await page.waitForFunction(()=>window.__treeReferenceReadSettled===true);
  await page.evaluate(()=>new Promise(resolve=>setTimeout(resolve,0)));
  const lateRead=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    pinLabel:document.querySelector('#pin-measurement').textContent,
    clearPinnedDisabled:document.querySelector('#clear-pinned-measurement').disabled,
    retryEnabled:!document.querySelector('#load').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.deepEqual(lateRead.children,baseline.children,'a late file-read completion after pagehide cannot replace the scene');
  assert.equal(lateRead.preset,baseline.manifest.preset,'a late file-read completion cannot change the committed manifest');
  assert.equal(lateRead.retryEnabled,true,'a late file-read completion cannot leave the load controls busy');
  assert.equal(lateRead.pinLabel,'Replace pinned measurement','a late cancelled read cannot discard the pinned baseline');
  assert.equal(lateRead.clearPinnedDisabled,false);
  assert.equal(lateRead.status,cancelledRead.status,'a late file-read completion cannot overwrite cancellation feedback');
  await page.evaluate(()=>window.__setTreeReferenceReadMode('reject'));
  await page.locator('#load').click();
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready
    &&document.querySelector('#status').textContent.includes('Controlled local asset read interruption'),undefined,{timeout:30000});
  const interrupted=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
    pinLabel:document.querySelector('#pin-measurement').textContent,
    clearPinnedDisabled:document.querySelector('#clear-pinned-measurement').disabled,
    retryEnabled:!document.querySelector('#load').disabled,
    previewEnabled:!document.querySelector('#save-preview').disabled,
    measurementResult:document.querySelector('#measurement-result').textContent,
    exportMeasurementDisabled:document.querySelector('#export-measurement').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.deepEqual(interrupted.children,baseline.children,'an interrupted browser file read keeps the committed scene');
  assert.equal(interrupted.preset,baseline.manifest.preset,'the previous reference manifest remains applied');
  assert.equal(interrupted.mode,baseline.mode,'the selected tree representation remains applied');
  assert.equal(interrupted.detail,baseline.detail,'the selected reference detail remains applied');
  assert.equal(interrupted.retryEnabled,true,'the UI load control is restored after the file-read rejection');
  assert.equal(interrupted.pinLabel,'Replace pinned measurement','a rejected source read preserves the pinned baseline');
  assert.equal(interrupted.clearPinnedDisabled,false);
  assert.equal(interrupted.previewEnabled,true,'the prior preview remains available after the file-read rejection');
  assert.equal(interrupted.measurementResult,baselineMeasurement,'a failed replacement read preserves the current measurement');
  assert.equal(interrupted.exportMeasurementDisabled,false,'the current measurement remains exportable after the failed replacement read');
  assert.match(interrupted.status,/Controlled local asset read interruption/);

  await page.evaluate(()=>window.__restoreTreeReferenceFileRead());
  await page.locator('#load').click();
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready
    &&document.querySelector('#status').textContent.includes('transactional-replacement-fixture'),undefined,{timeout:60000});
  const uiRetried=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    manifest:window.__treeReferenceLab.manifest,
    preset:window.__treeReferenceLab.manifest?.preset,
  }));
  assert.equal(uiRetried.children.length,baseline.children.length,'the fresh UI retry replaces the comparison without accumulating scene objects');
  assert.equal(uiRetried.preset,baseline.manifest.preset,'the same local files load after the read interruption is removed');
  assert.equal(await page.locator('#pin-measurement').innerText(),'Pin measurement',
    'committing the replacement comparison clears its source-specific pinned baseline');
  assert.equal(await page.locator('#clear-pinned-measurement').isDisabled(),true);
  assert.equal(await page.locator('#export-measurement').isDisabled(),true,'committing a replacement clears the old scene measurement');
  baseline={...baseline,children:uiRetried.children,manifest:uiRetried.manifest};

  await page.evaluate(()=>{
    const prototype=Blob.prototype,descriptor=Object.getOwnPropertyDescriptor(prototype,'arrayBuffer');
    Object.defineProperty(prototype,'arrayBuffer',{...descriptor,value:function(){
      if(this instanceof File&&this.name==='reference-manifest.json')return Promise.reject(new Error('Controlled reference manifest read interruption'));
      return descriptor.value.call(this);
    }});
    window.__restoreTreeReferenceManifestRead=()=>Object.defineProperty(prototype,'arrayBuffer',descriptor);
  });
  await page.locator('#load').click();
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready
    &&document.querySelector('#status').textContent.includes('Controlled reference manifest read interruption'),undefined,{timeout:30000});
  const manifestReadFailure=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    retryEnabled:!document.querySelector('#load').disabled,
    previewEnabled:!document.querySelector('#save-preview').disabled,
    measurementStatus:document.querySelector('#measurement-status').textContent,
    measurementResult:document.querySelector('#measurement-result').textContent,
    exportMeasurementDisabled:document.querySelector('#export-measurement').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.deepEqual(manifestReadFailure.children,baseline.children,'an interrupted manifest text read preserves the committed scene');
  assert.equal(manifestReadFailure.preset,baseline.manifest.preset,'the prior reference manifest remains applied after its replacement file fails to read');
  assert.equal(manifestReadFailure.retryEnabled,true,'the UI can retry after a manifest text-read rejection');
  assert.equal(manifestReadFailure.previewEnabled,true,'the committed preview remains available after a manifest text-read rejection');
  assert.match(manifestReadFailure.measurementStatus,/measurement remain available/i);
  assert.match(manifestReadFailure.status,/Controlled reference manifest read interruption/);
  await page.evaluate(()=>window.__restoreTreeReferenceManifestRead());
  await page.locator('#load').click();
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready
    &&document.querySelector('#status').textContent.includes('transactional-replacement-fixture'),undefined,{timeout:60000});
  baseline=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    manifest:window.__treeReferenceLab.manifest,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
  }));

  await page.evaluate(({atlas0,atlas1,manifest,entries})=>{
    const buffers=new Map(entries.map(([path,bytes])=>[path,Uint8Array.from(bytes).buffer]));
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    window.__treeReferencePendingReadStarted=false;
    window.__treeReferencePendingLoadResult='pending';
    window.__releaseTreeReferencePendingRead=()=>release();
    const pending=window.__treeReferenceLab.load(Uint8Array.from(atlas0).buffer,Uint8Array.from(atlas1).buffer,manifest,async path=>{
      const bytes=buffers.get(path);
      if(path==='full.json'){
        window.__treeReferencePendingReadStarted=true;
        await gate;
      }
      return bytes?.slice(0)??new ArrayBuffer(0);
    });
    pending.then(()=>{window.__treeReferencePendingLoadResult='resolved';},error=>{
      window.__treeReferencePendingLoadResult=error instanceof Error?error.message:String(error);
    });
  },{atlas0:new Uint8Array(atlas0),atlas1:new Uint8Array(atlas1),manifest,entries:[...entries].map(([path,bytes])=>[path,[...bytes]])});
  await page.waitForFunction(()=>window.__treeReferencePendingReadStarted===true,{},{timeout:30000});
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  const pagehideDuringPreparation=await page.evaluate(()=>({
    ready:window.__treeReferenceLab.ready,
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    retryEnabled:!document.querySelector('#load').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.equal(pagehideDuringPreparation.ready,true,'pagehide retires the active load attempt and restores controls while the stale artifact read remains pending');
  assert.deepEqual(pagehideDuringPreparation.children,baseline.children,'pagehide during reference preparation keeps the committed scene');
  assert.equal(pagehideDuringPreparation.preset,baseline.manifest.preset,'pagehide during reference preparation retains the committed manifest');
  assert.equal(pagehideDuringPreparation.retryEnabled,true,'the user can retry before the stale artifact read settles');
  assert.match(pagehideDuringPreparation.status,/cancelled while leaving this page/i);

  const retryManifest=structuredClone(manifest);
  assert.equal(await load(retryManifest),null,'a fresh load succeeds while the stale artifact read remains pending');
  const committedRetry=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
  }));
  assert.equal(committedRetry.preset,manifest.preset,'the fresh retry becomes the active comparison');
  await page.evaluate(()=>window.__releaseTreeReferencePendingRead());
  await page.waitForFunction(()=>window.__treeReferencePendingLoadResult!=='pending',{},{timeout:30000});
  const lateStaleLoad=await page.evaluate(()=>({
    result:window.__treeReferencePendingLoadResult,
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    ready:window.__treeReferenceLab.ready,
  }));
  assert.match(lateStaleLoad.result,/cancelled while leaving this page/i,'the stale load rejects after its guarded read settles');
  assert.deepEqual(lateStaleLoad.children,committedRetry.children,'late stale preparation cannot replace the newer retry scene');
  assert.equal(lateStaleLoad.preset,manifest.preset,'late stale preparation cannot overwrite the retry manifest');
  assert.equal(lateStaleLoad.ready,true,'late stale completion cannot leave the newer comparison busy');
  baseline=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    manifest:window.__treeReferenceLab.manifest,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
  }));

  await page.evaluate(()=>window.__treeReferenceLab.measure(10));
  await page.locator('#pin-measurement').click();
  baselineMeasurement=await page.locator('#measurement-result').textContent();
  assert.ok(baselineMeasurement,'the replacement comparison has a fresh current measurement');

  const duplicateLodEntries=new Map(entries);
  const duplicateIdBytes=Buffer.from(entries.get('full.json').toString().replace('"id":"full"','"id":"ambiguous","id":"full"'));
  duplicateLodEntries.set('full.json',duplicateIdBytes);
  const duplicateLodJsonManifest=structuredClone(manifest),fullArtifact=duplicateLodJsonManifest.artifacts.find(item=>item.path==='full.json');
  fullArtifact.bytes=duplicateIdBytes.length;fullArtifact.sha256=createHash('sha256').update(duplicateIdBytes).digest('hex');
  assert.equal(await load(duplicateLodJsonManifest,duplicateLodEntries),'duplicate JSON object key',
    'reference LOD JSON duplicate keys are rejected after their declared byte count and digest validate');
  const duplicateLodJsonState=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    measurementResult:document.querySelector('#measurement-result').textContent,
  }));
  assert.deepEqual(duplicateLodJsonState.children,baseline.children,
    'ambiguous LOD JSON rejects the staged groups without replacing the committed scene');
  assert.equal(duplicateLodJsonState.preset,baseline.manifest.preset,
    'ambiguous LOD JSON does not change the committed reference identity');
  assert.equal(duplicateLodJsonState.measurementResult,baselineMeasurement,
    'ambiguous LOD JSON retains the current scene measurement');

  const duplicateArtifactManifest=structuredClone(manifest);
  duplicateArtifactManifest.artifacts.push({...duplicateArtifactManifest.artifacts[0],sha256:'0'.repeat(64)});
  assert.equal(await load(duplicateArtifactManifest),'Invalid or duplicate reference LOD artifact path',
    'duplicate artifact paths are rejected before choosing one source record');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#load').disabled,{timeout:30000});
  const duplicateArtifactState=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    retryEnabled:!document.querySelector('#load').disabled,
  }));
  assert.deepEqual(duplicateArtifactState.children,baseline.children,'duplicate artifact rejection preserves the committed scene');
  assert.equal(duplicateArtifactState.preset,baseline.manifest.preset,'duplicate artifact rejection preserves the active manifest');
  assert.equal(duplicateArtifactState.retryEnabled,true,'the comparison can be retried after duplicate artifact rejection');

  const duplicateMetricManifest=structuredClone(manifest);
  duplicateMetricManifest.metrics.lods.push({...duplicateMetricManifest.metrics.lods[0],triangles:3});
  assert.equal(await load(duplicateMetricManifest),'Invalid or duplicate reference LOD display metadata',
    'duplicate LOD metric identities are rejected instead of selecting the first row');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#load').disabled,{timeout:30000});
  const duplicateMetricState=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    retryEnabled:!document.querySelector('#load').disabled,
  }));
  assert.deepEqual(duplicateMetricState.children,baseline.children,'duplicate LOD metadata rejection preserves the committed scene');
  assert.equal(duplicateMetricState.preset,baseline.manifest.preset,'duplicate LOD metadata rejection preserves the active manifest');
  assert.equal(duplicateMetricState.retryEnabled,true,'the comparison can be retried after duplicate LOD metadata rejection');

  const rejectedManifest=structuredClone(manifest);
  rejectedManifest.metrics.lods[3].triangles=3;
  assert.equal(await load(rejectedManifest),'Reference triangle metadata mismatch',
    'a post-parse reference metadata mismatch rejects the staged replacement');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#save-preview').disabled,{timeout:30000});
  const rejected=await page.evaluate(()=>({
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    sourceRevision:window.__treeReferenceLab.manifest?.source?.revision,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
    retryEnabled:!document.querySelector('#load').disabled,
    previewEnabled:!document.querySelector('#save-preview').disabled,
    measurementStatus:document.querySelector('#measurement-status').textContent,
    measurementResult:document.querySelector('#measurement-result').textContent,
    exportMeasurementDisabled:document.querySelector('#export-measurement').disabled,
    status:document.querySelector('#status').textContent,
  }));
  assert.deepEqual(rejected.children,baseline.children,'failed staged groups add nothing and leave the committed scene untouched');
  assert.equal(rejected.preset,baseline.manifest.preset,'the previous reference manifest remains applied');
  assert.equal(rejected.sourceRevision,baseline.manifest.source.revision);
  assert.equal(rejected.mode,baseline.mode,'the chosen tree representation remains applied');
  assert.equal(rejected.detail,baseline.detail,'the selected reference detail remains applied');
  assert.equal(rejected.retryEnabled,true,'the rejected replacement can be retried');
  assert.equal(rejected.previewEnabled,true,'the prior comparison preview remains available');
  assert.match(rejected.measurementStatus,/measurement remain available/i);
  assert.equal(rejected.measurementResult,baselineMeasurement,'a post-parse candidate failure retains the committed scene measurement');
  assert.equal(rejected.exportMeasurementDisabled,false,'the committed measurement remains exportable after staged replacement failure');
  assert.match(rejected.status,/Reference triangle metadata mismatch/);

  const heightMismatchManifest=structuredClone(manifest);
  heightMismatchManifest.metrics.lods[0].bounds.max[1]+=.5;
  assert.equal(await load(heightMismatchManifest),'Reference LOD height metadata mismatch',
    'the displayed LOD height must agree with the loaded wood and leaf vertex bounds');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#save-preview').disabled,{timeout:30000});
  const heightMismatch=await page.evaluate(()=>( {
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    measurementResult:document.querySelector('#measurement-result').textContent,
    retryEnabled:!document.querySelector('#load').disabled,
  }));
  assert.deepEqual(heightMismatch.children,baseline.children,'height metadata rejection keeps the committed scene intact');
  assert.equal(heightMismatch.preset,baseline.manifest.preset,'height metadata rejection does not replace the active manifest');
  assert.equal(heightMismatch.measurementResult,baselineMeasurement,'height metadata rejection preserves the active measurement');
  assert.equal(heightMismatch.retryEnabled,true,'the comparison can be retried after a height metadata mismatch');

  assert.equal(await load(manifest),null,'retrying the last valid comparison succeeds');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#save-preview').disabled,{timeout:60000});
  assert.equal(await page.locator('#export-measurement').isDisabled(),true,'committing a valid replacement clears the previous scene measurement');
  const retried=await page.evaluate(()=>({
    childCount:window.__treeReferenceLab.scene.children.length,
    preset:window.__treeReferenceLab.manifest?.preset,
    mode:document.querySelector('#mode').value,
    detail:document.querySelector('#detail').value,
  }));
  assert.equal(retried.childCount,baseline.children.length,'successful retry replaces the scene without accumulating groups');
  assert.equal(retried.preset,baseline.manifest.preset);
  assert.equal(retried.mode,baseline.mode);
  assert.equal(retried.detail,baseline.detail);

  const preContextLossScene=await page.evaluate(()=>window.__treeReferenceLab.scene.children.map(child=>child.uuid));
  const contextLossManifest=structuredClone(manifest);contextLossManifest.preset='context-loss-staged-fixture';
  await page.evaluate(({atlas0,atlas1,manifest,entries})=>{
    const buffers=new Map(entries.map(([path,bytes])=>[path,Uint8Array.from(bytes).buffer]));
    window.__treeReferenceContextLoad={settled:false,result:null,readStarted:false};
    window.__treeReferenceContextLoad.promise=window.__treeReferenceLab.load(
      Uint8Array.from(atlas0).buffer,Uint8Array.from(atlas1).buffer,manifest,
      async path=>{
        if(path==='full.json'){
          window.__treeReferenceContextLoad.readStarted=true;
          return new Promise(resolve=>{window.__releaseTreeReferenceContextRead=()=>resolve(buffers.get(path).slice(0));});
        }
        return buffers.get(path)?.slice(0)??new ArrayBuffer(0);
      }).then(()=>{window.__treeReferenceContextLoad.result={ok:true};},error=>{
        window.__treeReferenceContextLoad.result={ok:false,message:error instanceof Error?error.message:String(error)};
      }).finally(()=>{window.__treeReferenceContextLoad.settled=true;});
  },{atlas0:[...atlas0],atlas1:[...atlas1],manifest:contextLossManifest,entries:[...entries].map(([path,bytes])=>[path,[...bytes]])});
  await page.waitForFunction(()=>window.__treeReferenceContextLoad?.readStarted===true);
  await page.evaluate(async()=>{
    const canvas=window.__treeReferenceLab.renderer.domElement;
    const lost=new Promise(resolve=>canvas.addEventListener('webglcontextlost',resolve,{once:true}));
    const extension=window.__treeReferenceLab.renderer.getContext().getExtension('WEBGL_lose_context');
    if(!extension)throw new Error('WEBGL_lose_context is unavailable');
    window.__treeReferenceContextExtension=extension;
    extension.loseContext();
    await lost;
  });
  await page.evaluate(()=>window.__releaseTreeReferenceContextRead());
  await page.waitForFunction(()=>window.__treeReferenceContextLoad?.settled===true);
  const contextLossRejected=await page.evaluate(()=>({
    result:window.__treeReferenceContextLoad.result,
    children:window.__treeReferenceLab.scene.children.map(child=>child.uuid),
    preset:window.__treeReferenceLab.manifest?.preset,
    loadDisabled:document.querySelector('#load').disabled,
    status:document.querySelector('#status').textContent,
    measurementStatus:document.querySelector('#measurement-status').textContent,
  }));
  assert.equal(contextLossRejected.result.ok,false,'a staged replacement rejects after WebGL loss');
  assert.match(contextLossRejected.result.message,/WebGL preview is lost or recovering/i);
  assert.deepEqual(contextLossRejected.children,preContextLossScene,
    'the pre-loss scene remains installed while its renderer is unavailable');
  assert.equal(contextLossRejected.preset,baseline.manifest.preset,'the old reference manifest remains active');
  assert.equal(contextLossRejected.loadDisabled,true,'replacement controls stay disabled while WebGL is lost');
  assert.match(contextLossRejected.status,/WebGL preview is lost or recovering/i);
  assert.match(contextLossRejected.measurementStatus,/previous scene is retained/i);
  await page.evaluate(async()=>{
    const canvas=window.__treeReferenceLab.renderer.domElement;
    const restored=new Promise(resolve=>canvas.addEventListener('webglcontextrestored',resolve,{once:true}));
    window.__treeReferenceContextExtension.restoreContext();
    await restored;
  });
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready&&!document.querySelector('#load').disabled,{timeout:30000});
  assert.equal(await load(manifest),null,'the retained comparison can be retried after WebGL recovery');
  await page.waitForFunction(()=>window.__treeReferenceLab?.ready
    &&document.querySelector('#status').textContent.includes('transactional-replacement-fixture'),undefined,{timeout:60000});
  const contextLossRetried=await page.evaluate(()=>({
    childCount:window.__treeReferenceLab.scene.children.length,
    preset:window.__treeReferenceLab.manifest?.preset,
  }));
  assert.equal(contextLossRetried.childCount,baseline.children.length,'the post-recovery retry replaces without accumulating scene objects');
  assert.equal(contextLossRetried.preset,baseline.manifest.preset);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,checks:['pagehideCancelsPendingUiRead','lateUiReadIgnored','interruptedUiReadRetainsCommittedScene','uiRetryAfterInterruptedRead','pagehideCancelsActivePreparation','retryBeforeStaleReadSettles','lateStaleLoadCannotReplaceRetry','staleCompletionCannotReleaseNewLoad','pinnedBaselineRetainedOnCancelledAndFailedReplacement','pinnedBaselineClearedOnCommittedReplacement','interruptedManifestReadRetainsCommittedScene','uiRetryAfterManifestReadInterruption','duplicateArtifactPathRejected','duplicateLodMetadataRejected','partialReplacementRejected','committedScenePreserved','referenceSelectionPreserved','retryEnabled','previewRetained','lodHeightBoundToGeometry','validRetryReplacesWithoutLeaks','webglLossRejectsStagedReplacement','webglLossRetainsCommittedScene','webglRecoveryAllowsReplacementRetry'],baselineSceneChildren:baseline.children.length}));
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
