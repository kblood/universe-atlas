import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {watch} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
const sourcePaths=['src/forest-impostor.ts','src/tree-shape.ts','tests/forest-impostor-lab.mjs','tests/forest-impostor.browser.mjs'];
const sourceWatchers=[],sourceChanges=[];
const readSourceFiles=()=>Promise.all(sourcePaths.map(async path=>({path,sha256:createHash('sha256').update(await readFile(path)).digest('hex')})));
async function assertSourceUnchanged(source){
  assert.deepEqual(await readSourceFiles(),source.files,'Declared source hashes changed during the silhouette benchmark');
  assert.deepEqual(sourceChanges,[],'Declared source watcher observed a change or failed during the silhouette benchmark');
}
const out=process.env.ATLAS_RESULTS||'test-results/forest-impostor';await mkdir(out,{recursive:true});
await Promise.all(['report.json','failure.json'].map(name=>rm(`${out}/${name}`,{force:true})));
const errors=[];
let server,browser,page,gpuLock,report,operationFailed=false;
try{
  server=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0},appType:'custom'});
  await server.listen();
  const base=`http://127.0.0.1:${server.httpServer.address().port}`;
  gpuLock=await acquireGpuLock({owner:'Forest Impostor silhouette capture',capture:true,retryMs:30000});
  browser=await chromium.launch({headless:true,args:browserArgs});
  page=await browser.newPage({viewport:{width:520,height:520}});
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  try{
  for(const path of sourcePaths){
    const watcher=watch(path,event=>sourceChanges.push({path,event}));sourceWatchers.push(watcher);
    watcher.on('error',error=>sourceChanges.push({path,error:String(error)}));
  }
  // Hashes plus watchers detect observed drift; this is not an atomic filesystem snapshot.
  const source={baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),files:await readSourceFiles()};
  await page.route(`${base}/impostor-test`,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0;background:#223}</style><script type="module" src="/tests/forest-impostor-lab.mjs"></script>'}));
  await page.goto(`${base}/impostor-test`);await page.waitForFunction(()=>window.labReady,{}, {timeout:90000});assert.deepEqual(errors,[]);
  await assertSourceUnchanged(source);
  report=await page.evaluate(async()=>{
    const lab=window.impostorLab;lab.far.uniforms.treeFaceted.value=0;const full=lab.compare(1);
    let low=.75,high=1;for(let i=0;i<8;i++){const scale=(low+high)/2,result=lab.compare(scale),mean=result.ratios.reduce((s,v)=>s+v,0)/64;if(mean>1)high=scale;else low=scale;}
    const fitted=lab.compare((low+high)/2);lab.far.uniforms.treeFaceted.value=1;
    const faceted=lab.compare(1),inflated=lab.compare(1,2),masks=lab.verifyMasks(),perspective=[1,1e-3,1e-6].flatMap(scale=>lab.verifyDepthAndPerspective(scale)),antialiasing=lab.verifyAntialiasing();
    const ownership=await lab.verifyOwnership();
    lab.assertHealthy('measurements complete');
    const gl=lab.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    return {acceptedRepresentation:'faceted mesh planes',acceptedScale:1,rejectedRepresentation:'fitted smooth ellipsoids',
      renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',poses:lab.poses,referenceAreas:lab.referenceAreas,
      uncalibrated:full,fitted,faceted,inflated,masks,perspective,antialiasing,ownership,meanError:faceted.ratios.reduce((s,v)=>s+Math.abs(v-1),0)/64,maxError:Math.max(...faceted.ratios.map(v=>Math.abs(v-1)))};
  });
  assert.ok(report.referenceAreas.every(x=>x>100),'reference draws visible silhouettes');
  assert.ok(report.fitted.areas.every(x=>x>100),'impostor draws visible silhouettes');
  // Rasterization/interpolation can disagree at a boundary. Check actual masks,
  // not net area alone: every changed pixel must touch the one-pixel silhouette edge.
  assert.ok(report.maxError<.001,'faceted shape preserves projected area to 0.1%');
  for(const sample of report.ownership){assert.equal(sample.interior,0,'paired near/far hash has no interior coverage holes');assert.ok(sample.changed<=32,'ownership partition differs only at silhouette edges');}
  assert.deepEqual(report.antialiasing.map(aa=>aa.requestedSamples),[0,2,4]);
  for(const aa of report.antialiasing){
    assert.equal(aa.shaderSampleAA,Number(aa.requestedSamples>1),'shader AA flag follows the requested target setting');
    if(aa.actualSamples!==null){
      assert.ok(Number.isInteger(aa.actualSamples)&&aa.actualSamples>=0,'observed framebuffer samples are a nonnegative integer');
      assert.equal(aa.actualMatchesRequest,aa.actualSamples===aa.requestedSamples);
      assert.equal(aa.shaderMatchesActual,aa.shaderSampleAA===Number(aa.actualSamples>1));
      if(aa.requestedSamples===0)assert.equal(aa.actualSamples,0,'single-sample request uses a single-sample framebuffer');
      // Drivers may round a supported MSAA request upward. Three clamps the
      // requested allocation to maxSamples; equality with the request is not guaranteed.
      if(Number.isInteger(aa.maxSamples)&&aa.maxSamples>=0){
        assert.ok(aa.actualSamples<=aa.maxSamples,'observed samples stay within the renderer capability');
        if(aa.requestedSamples>0)assert.ok(aa.actualSamples>=Math.min(aa.requestedSamples,aa.maxSamples),'observed samples meet the clamped MSAA request');
      }
    }else{
      assert.equal(aa.actualMatchesRequest,null);assert.equal(aa.shaderMatchesActual,null);
      assert.ok(aa.sampleObservationReason,'unavailable framebuffer samples have an explicit reason');
    }
    assert.ok(aa.maxRelativeAreaError<.01,'requested AA configuration projected coverage stays within 1%');
  }
  // Regional flight and walking use metre view units. An additional 1e-6
  // stress case intentionally records log(1+depth) precision loss, not support
  // for drawing close trees in compressed astronomical coordinates.
  report.compressedScaleStress={accepted:false,viewUnitsPerMetre:1e-6,
    reason:'Installed logarithmic depth loses precision adding tiny view depths to 1; close vegetation requires regional metre coordinates',
    results:report.perspective.filter(p=>p.viewUnitsPerMetre===1e-6)};
  for(const masks of [...report.masks,...report.perspective.filter(p=>p.viewUnitsPerMetre>=1e-3)])for(const key of ['reference','bounds']){
    assert.equal(masks[key].interior,0,`${key} has no interior silhouette mismatch`);
    assert.ok(masks[key].changed<=32,`${key} has at most 32 edge pixel differences`);
  }
  await page.evaluate(()=>window.impostorLab.show(false));await page.screenshot({path:`${out}/reference.png`});
  await page.evaluate(()=>window.impostorLab.show(true));await page.screenshot({path:`${out}/impostor.png`});
  await page.evaluate(()=>window.impostorLab.show(false,[1,.4,2],1,true));await page.screenshot({path:`${out}/reference-lit.png`});
  await page.evaluate(()=>window.impostorLab.show(true,[1,.4,2],1,true));await page.screenshot({path:`${out}/impostor-lit.png`});
  assert.deepEqual(errors,[]);report.errors=errors;report.scope='Isolated 64-view silhouettes; perspective bounds/opaque depth at 24/64/650/4000m in metre and 1e-3 view units; six actual-shader ownership partitions. The 1e-6 compressed-coordinate stress case is NOT accepted. Not full game/streaming acceptance.';
  report.recordedAt=new Date().toISOString();report.source=source;
  await page.evaluate(()=>window.impostorLab.assertHealthy('report acceptance'));assert.deepEqual(errors,[]);report.ok=true;
  await assertSourceUnchanged(source);
  await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
  await page.evaluate(()=>window.impostorLab.assertHealthy('report persisted'));assert.deepEqual(errors,[]);
  await assertSourceUnchanged(source);
  }catch(error){
    if(report)report.ok=false;
    try{await rm(`${out}/report.json`,{force:true});}catch{/* Preserve the measurement failure if report removal fails. */}
    try{await writeFile(`${out}/failure.json`,JSON.stringify({error:String(error),errors,report},null,2));}catch{/* Failure reporting is best effort. */}
    try{await page.screenshot({path:`${out}/failure.png`});}catch{/* Failure capture is best effort. */}
    throw error;
  }
}catch(error){
  operationFailed=true;
  throw error;
}finally{
  let cleanupFailed=false,cleanupError;
  const cleanup=async action=>{try{await action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
  for(const watcher of sourceWatchers)await cleanup(()=>watcher.close());
  if(page)await cleanup(()=>page.evaluate(()=>window.impostorLab?.dispose()));
  if(browser)await cleanup(()=>browser.close());
  if(gpuLock)await cleanup(()=>gpuLock.release());
  if(server)await cleanup(()=>server.close());
  if(!operationFailed&&cleanupFailed){
    if(report)report.ok=false;
    let failure;
    try{failure=JSON.stringify({ok:false,error:String(cleanupError),errors,phase:'cleanup',report},null,2);}catch{/* Preserve the first cleanup failure. */}
    try{await rm(`${out}/report.json`,{force:true});}catch{
      // If removal fails, overwrite any success report when the path is writable.
      if(failure!==undefined)try{await writeFile(`${out}/report.json`,failure);}catch{/* Preserve the first cleanup failure. */}
    }
    if(failure!==undefined)try{await writeFile(`${out}/failure.json`,failure);}catch{/* Preserve the first cleanup failure. */}
    throw cleanupError;
  }
}
if(!operationFailed)console.log(JSON.stringify({ok:true,renderer:report.renderer,acceptedScale:report.acceptedScale,rejectedEllipsoidFitScale:report.fitted.scale,meanError:report.meanError,maxError:report.maxError}));
