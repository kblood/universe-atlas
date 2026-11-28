import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {startDistPreview,stopServer} from './helpers/free-port.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {sampleDeterministicPlanetWindow} from './helpers/deterministic-planet-window.mjs';
import {CURRENT_VERSIONS,MODEL_MANIFEST_ID,encodeVersions} from '../src/time-nav.ts';
const out=process.env.ATLAS_RESULTS;await mkdir(out,{recursive:true});const world=JSON.parse(await readFile('C:/LLM/IWSDK/Assets/_assetctl/life-presentation-20261009/baseline-flight/replay.json','utf8')).worlds[1],pose=world.views.find(v=>v.clearance===30);
const report={ok:false,errors:[],runs:[],scope:'Same build, both orders; exact180 simulation steps of1ms, real CPU/GPU profiler clocks. Steady motion diagnostic, not natural gameplay FPS. Default overflow primitives and opt-in connected skins differ in geometry quality.'};let server,lock,browser,primaryFailed=false;
const hash=buffer=>createHash('sha256').update(buffer).digest('hex');
const stats=values=>{const sorted=[...values].sort((a,b)=>a-b),at=q=>sorted[Math.min(sorted.length-1,Math.ceil(q*sorted.length)-1)];return {samples:sorted.length,p50:at(.5),p95:at(.95),p99:at(.99),max:sorted.at(-1)};};
try{
 server=await startDistPreview({dist:process.env.ATLAS_DIST});report.build=server.build;lock=await acquireGpuLock({owner:'exact-date steady Anitar runtime comparison',capture:true,retryMs:30000});browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu']});report.browser=browser.version();
 for(const [order,enabled] of (process.env.ATLAS_DIAGNOSTIC_ONLY==='1'?[[0,true]]:[[0,false],[0,true],[1,true],[1,false]])){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  const params=new URLSearchParams({seed:'LETHRA-001',g:'G001',system:world.bodyId.split('/planet/')[0],body:world.bodyId,date:world.date,horizon:'0',wv:encodeVersions(CURRENT_VERSIONS),mv:MODEL_MANIFEST_ID});params.set('fauna-lod-prototype',enabled?'float':'off');await page.goto(server.base+'?'+params);await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.terrain.tiles.ready,undefined,{timeout:180000});
  await page.evaluate(({pose,date})=>{const a=window.__atlas;a.setRenderQuality('high');a.setExplorationPaused(true);a.seek(date);a.setPose(pose.p,pose.q,pose.clearance);},{pose,date:world.date});await page.waitForTimeout(6000);
  const setupReceipts=[];const inspect=()=>page.evaluate(()=>{const a=window.__atlas,p=a.renderDebug().planet,f=a.terrain.tiles.forest?.detailedTrees,l=p.faunaLod?.diagnostics();return {date:a.date.offsetNs,backlog:a.perfSample().backlog,assets:a.forestAssets.loading,forest:{ready:f?.ready,families:f?.farAtlas?.families?.map(x=>({state:x.state}))},lod:l?{idle:p.faunaLod.idle,coldJobs:l.coldJobs,pendingResults:l.pendingResults,desired:l.desired,prepared:l.prepared,submitted:l.submitted,rejected:l.rejected,coldJobCauses:l.coldJobCauses,admissionBlocked:l.admissionBlocked,close:{active:l.adapter?.close?.active,prepared:l.adapter?.close?.prepared},middle:{active:l.adapter?.middle?.active,prepared:l.adapter?.middle?.prepared}}:null};});
  let settled=false;for(let attempt=0;attempt<12;attempt++){const receipt=await inspect();setupReceipts.push(receipt);const b=receipt.backlog,l=receipt.lod;settled=b.terrainPending===0&&b.lifePending===0&&b.faunaTerrainPending===0&&!receipt.assets&&receipt.forest.ready&&receipt.forest.families?.every(x=>x.state==='ready')&&(!enabled||(l&&l.coldJobs===0&&l.pendingResults===0&&l.idle));console.log(JSON.stringify({setup:true,order,enabled,attempt,...receipt}));await writeFile(out+`/setup-${order}-${enabled}.json`,JSON.stringify(setupReceipts,null,2));if(settled)break;await page.waitForTimeout(15000);}
  if(process.env.ATLAS_DIAGNOSTIC_ONLY==='1'){report.setupOnly={settled,receipts:setupReceipts};await page.close();break;}assert(settled,'Premeasurement setup did not settle; inspect bounded setup receipt');
  const state=()=>page.evaluate(()=>{const a=window.__atlas,d=a.renderDebug(),r=d.renderer,gl=r.getContext(),extension=gl.getExtension('WEBGL_debug_renderer_info');return {date:a.date.offsetNs,lod:a.faunaLodTrace(),backlog:a.perfSample().backlog,settings:{horizon:a.qualitySettings().url.horizon,quality:a.qualitySettings().renderQuality,pixelRatio:r.getPixelRatio(),canvas:[r.domElement.width,r.domElement.height],drawingBuffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],hardware:extension?gl.getParameter(extension.UNMASKED_RENDERER_WEBGL):null,shadow:{enabled:r.shadowMap.enabled,type:r.shadowMap.type,mapSize:d.light.shadow.mapSize.toArray(),bias:d.light.shadow.bias,normalBias:d.light.shadow.normalBias},clouds:a.terrain.tiles.clouds},clock:a.explorationStep};});
  const before=await state(),result=await sampleDeterministicPlanetWindow(page),after=await state();assert.deepEqual(before.settings.quality,after.settings.quality);assert.equal(before.settings.pixelRatio,after.settings.pixelRatio);assert.deepEqual(before.settings.drawingBuffer,after.settings.drawingBuffer);assert.deepEqual(before.settings.shadow,after.settings.shadow);
  assert.equal(result.clock.ticks,180);assert(result.clock.held);assert.equal(BigInt(result.clock.endEpochNs)-BigInt(result.clock.startEpochNs),180000000n);assert.equal(result.dates.length,180);for(let i=0;i<180;i++)assert.equal(BigInt(result.dates[i]),BigInt(result.clock.startEpochNs)+BigInt(i+1)*1000000n);
  const prefix=`order${order}-${enabled?'on':'off'}`,buffers={};for(const [name,encoded] of Object.entries(result.buffers)){const data=Buffer.from(encoded,'base64');const file=prefix+'-'+name+'.bin';await writeFile(out+'/'+file,data);buffers[name]={file,bytes:data.length,sha256:hash(data)};}delete result.buffers;
  const workerData=await readFile(out+'/'+buffers.worker.file),workers=new Uint32Array(workerData.buffer,workerData.byteOffset,workerData.length/4);for(let f=0;f<180;f++){assert.equal(workers[f*4],0,'Unexpected cold worker in steady diagnostic');assert.equal(workers[f*4+1],0,'Unexpected pending result in steady diagnostic');}
  const timing=Object.fromEntries(Object.entries(result.raw).map(([name,values])=>[name,stats(values)]));const run={order,enabled,before,after,...result,buffers,timing,dateHash:hash(Buffer.from(result.dates.join('\n')))};report.runs.push(run);await page.close();await writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({order,enabled,cpu:timing['cpu/frameWorkMs'],gpu:timing['gpu/framePassSumMs'],ticks:result.clock.ticks,held:result.clock.held}));
 }
 if(process.env.ATLAS_DIAGNOSTIC_ONLY==='1'){report.ok=report.setupOnly.settled;assert.deepEqual(report.errors,[]);}else {
 const base=report.runs[0];for(const run of report.runs){assert.equal(run.dateHash,base.dateHash);assert.deepEqual(run.ids,base.ids);assert.deepEqual(run.nearIds,base.nearIds);assert.deepEqual(run.initialGenotypes,base.initialGenotypes);for(const name of ['poses','present','camera','near','nearWorld'])assert.equal(run.buffers[name].sha256,base.buffers[name].sha256,`Changed ${name} input`);}
 const on=report.runs.filter(x=>x.enabled);assert.equal(on[0].buffers.palettes.sha256,on[1].buffers.palettes.sha256);assert.deepEqual(on[0].poolSlots,on[1].poolSlots);const source=run=>run.before.lod.ownership.filter(x=>x.sourceDigest).map(({id,sourceDigest,genomeKey})=>({id,sourceDigest,genomeKey}));assert.deepEqual(source(on[0]),source(on[1]));report.inputGate={dates:true,canonicalActivitiesAndWorldPoses:true,camera:true,visibleIds:true,sharedNearPalettes:true,sharedNearWorldMatrices:true,optInPalettesBothOrders:true,optInSourceDigests:true,coldWorkers:0};assert.deepEqual(report.errors,[]);report.ok=true;}
}catch(error){primaryFailed=true;report.ok=false;throw error;}
finally{
 let finalizationFailed=false,finalizationError;
 const finalize=async action=>{
  try{await action();}
  catch(error){report.ok=false;if(!finalizationFailed){finalizationFailed=true;finalizationError=error;}}
 };
 await finalize(()=>browser?.close());
 await finalize(()=>lock?.release());
 await finalize(()=>server&&stopServer(server.child));
 await finalize(()=>writeFile(out+'/report.json',JSON.stringify(report,null,2)));
 if(!primaryFailed&&finalizationFailed)throw finalizationError;
}
