/** Isolated renderer comparison; no production flags or app assets changed. */
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {startOnFreePort,stopServer} from './helpers/free-port.mjs';
const out=process.env.ATLAS_RESULTS||'test-results/body-lod-gpu';await mkdir(out,{recursive:true});
let server,browser,lock,page,operationFailed=false;const streaming=new URLSearchParams({paletteRingSize:process.env.BODY_LOD_RING_SIZE||'1',paletteUploadMode:process.env.BODY_LOD_UPLOAD_MODE||'full',movingStride:process.env.BODY_LOD_MOVING_STRIDE||'1'});
if(process.env.BODY_LOD_DATA)streaming.set('data',process.env.BODY_LOD_DATA);
if(process.env.BODY_LOD_COMPACT)streaming.set('compact',process.env.BODY_LOD_COMPACT);
const report={prototypeOnly:true,errors:[],rows:[],scope:'one desktop prototype; full update CPU includes activity+selectedpose+submission; no release gate',poseMode:process.env.BODY_LOD_POSE_MODE||'canonical',paletteStreaming:Object.fromEntries(streaming)};
try{
  server=await startOnFreePort({url:p=>`http://127.0.0.1:${p}/tests/fauna-body-lod-lab.html`,spawnServer:p=>
    spawn(process.execPath,['node_modules/vite/bin/vite.js','--host','127.0.0.1','--port',String(p),'--strictPort'],{stdio:'ignore'})});
  lock=await acquireGpuLock({owner:'body LOD GPU prototype',capture:true,retryMs:30000});
  browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu','--disable-renderer-backgrounding','--disable-background-timer-throttling']});
  page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('pageerror',e=>report.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});
  await page.goto(`http://127.0.0.1:${server.port}/tests/fauna-body-lod-lab.html?${streaming}`);await page.waitForFunction(()=>window.__lodLab,undefined,{timeout:90000});
  report.renderer=await page.evaluate(()=>{const gl=window.__lodLab.renderer.getContext(),e=gl.getExtension('WEBGL_debug_renderer_info');return gl.getParameter(e.UNMASKED_RENDERER_WEBGL);});
  if(process.env.BODY_LOD_REST_GALLERY==='1'){
    for(const [mode,target] of [['source',0],['derived',1500],['derived',500]])for(let sample=0;sample<6;sample++){
      await page.evaluate(({mode,target,sample})=>{const l=window.__lodLab;l.setRestPose(true);l.choose(mode,target,6);l.closeup(sample);},{mode,target,sample});
      await page.waitForTimeout(400);await page.screenshot({path:out+`/rest-${mode}-${target}-sample${sample}.png`});
    }
    assert.deepEqual(report.errors,[],'rest gallery shader errors');report.ok=true;report.restPalette='identity for source and every derived bone; original attributes';
    await writeFile(out+'/report.json',JSON.stringify(report,null,2));
  }else{
  for(const [mode,target,method] of JSON.parse(process.env.BODY_LOD_VARIANTS||'[["body2",500],["derived",1500],["derived",500],["derived",200]]')){
    for(const paused of [true,false]){
      await page.evaluate(({mode,target,method,paused,poseMode,count})=>{const l=window.__lodLab;l.setRestPose(false);l.choose(mode,target,count,method);l.setPoseMode(poseMode);l.field();l.setPaused(paused);},{mode,target,method,paused,poseMode:process.env.BODY_LOD_POSE_MODE||'canonical',count:Number(process.env.BODY_LOD_COUNT||512)});
      await page.waitForTimeout(2000);
      const timings=await page.evaluate(()=>new Promise((resolve,reject)=>{
        const REQUIRED_FRAMES=120,SAMPLING_TIMEOUT_MS=30_000;
        const l=window.__lodLab,gl=l.renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),cpu=[],renderCpu=[],gpu=[],pending=[];
        const original=l.renderer.render,ownedQueries=new Set();
        let frames=0,invalidGpuSamples=0,allocatedQueries=0,allocationFailures=0,capacitySkippedFrames=0,disjointGpuSamples=0,settled=false,deadline,activeQuery=null;
        function finish(succeeded,value){
          if(settled)return;
          settled=true;
          let cleanupFailed=false,cleanupError;
          const cleanup=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
          cleanup(()=>{if(deadline!==undefined){clearTimeout(deadline);deadline=undefined;}});
          cleanup(()=>{if(l.renderer.render===sampleRender)l.renderer.render=original;});
          cleanup(()=>{if(activeQuery&&ext&&!gl.isContextLost()&&gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)===activeQuery)gl.endQuery(ext.TIME_ELAPSED_EXT);});
          activeQuery=null;
          for(const q of ownedQueries)cleanup(()=>gl.deleteQuery(q));
          ownedQueries.clear();pending.length=0;
          if(!succeeded)reject(value);else if(cleanupFailed)reject(cleanupError);else resolve(value);
        }
        function sampleRender(...args){
          if(settled)return;
          try{
            for(let i=pending.length-1;i>=0;i--){const q=pending[i];if(gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){
              if(!gl.getParameter(ext.GPU_DISJOINT_EXT)){
                const elapsedNs=/** @type {unknown} */(gl.getQueryParameter(q,gl.QUERY_RESULT));
                if(typeof elapsedNs==='number'&&Number.isFinite(elapsedNs)&&elapsedNs>=0)gpu.push(elapsedNs/1e6);
                else invalidGpuSamples++;
              }else disjointGpuSamples++;
              gl.deleteQuery(q);ownedQueries.delete(q);pending.splice(i,1);
            }}
            if(ext&&pending.length<8&&gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==null)throw new Error('Fauna LOD sampling cannot begin while another GPU timer query is active');
            const q=ext&&pending.length<8?gl.createQuery():null;
            if(ext){if(pending.length>=8)capacitySkippedFrames++;else if(q===null)allocationFailures++;}
            if(q){allocatedQueries++;ownedQueries.add(q);activeQuery=q;gl.beginQuery(ext.TIME_ELAPSED_EXT,q);}
            const renderStarted=performance.now();original.apply(l.renderer,args);
            if(settled)return;
            renderCpu.push(performance.now()-renderStarted);
            if(q){
              if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==q)throw new Error('Fauna LOD sampling lost GPU timer query ownership');
              gl.endQuery(ext.TIME_ELAPSED_EXT);activeQuery=null;pending.push(q);
            }
            cpu.push(l.info().lastCpu);
            if(++frames>=REQUIRED_FRAMES){
              const stats=a=>{a.sort((x,y)=>x-y);return {samples:a.length,p50:a[Math.floor(a.length*.5)]??null,p95:a[Math.floor(a.length*.95)]??null,max:a.at(-1)??null};};
              const pendingAtStop=pending.length,validCollected=gpu.length;
              const coverage={support:Boolean(ext),allocated:allocatedQueries,allocationFailures,capacitySkippedFrames,disjoint:disjointGpuSamples,invalidResults:invalidGpuSamples,pendingAtStop,validCollected,
                status:!ext?'unavailable':validCollected===0?'no-valid-samples':
                  allocatedQueries===validCollected&&!allocationFailures&&!capacitySkippedFrames&&!disjointGpuSamples&&!invalidGpuSamples&&!pendingAtStop?'complete':'partial'};
              finish(true,{cpu:stats(cpu),renderCpu:stats(renderCpu),gpu:{...stats(gpu),invalidSampleCount:invalidGpuSamples,coverage},info:l.info()});
            }
          }catch(error){finish(false,error);throw error;}
        }
        try{
          deadline=setTimeout(()=>finish(false,new Error(`Fauna LOD sampling timed out after ${SAMPLING_TIMEOUT_MS} ms: collected ${frames}/${REQUIRED_FRAMES} frames`)),SAMPLING_TIMEOUT_MS);
          l.renderer.render=sampleRender;
        }catch(error){finish(false,error);}
      }));
      report.rows.push({mode,target,method,paused,...timings});await writeFile(out+'/report.json',JSON.stringify(report,null,2));
      if(process.env.BODY_LOD_COMPACT&&mode==='derived'){
        const b=timings.info.backend;assert.equal(b.prepared,Number(process.env.BODY_LOD_COUNT||512));assert.equal(b.geometryEntries,b.prepared);
        assert.equal(b.cacheBytes,0);assert.equal(b.basisCacheBytes,0);assert.equal(b.pendingGeometryEntries,0);assert.equal(b.pendingAppearanceGeometry,false);assert.equal(b.rejected,0);
        if(paused)assert.equal(b.paletteUploadBytes,0);
        report.admissionScope='Distinct owner keys each registered/prepared interleaved; frozen fixture genomes reused, not a distinct-genome quality corpus';
      }
      console.log(JSON.stringify({mode,target,paused,cpu:timings.cpu,renderCpu:timings.renderCpu,gpu:timings.gpu,draw:timings.info.render,backend:timings.info.backend}));
    }
    await page.evaluate(fixed=>{if(fixed){window.__lodLab.setRestPose(true);window.__lodLab.setPaused(true);}window.__lodLab.closeup(0);},process.env.BODY_LOD_FIXED_CAPTURE==='1');await page.waitForTimeout(1000);
    await page.screenshot({path:out+`/${mode}-${target}${method?'-'+method:''}-close.png`});
  }
  assert.deepEqual(report.errors,[],'no shader/page errors in measured variants');
  report.ok=true;await writeFile(out+'/report.json',JSON.stringify(report,null,2));
  }
}catch(error){
  operationFailed=true;
  try{report.failure=String(error);}catch{report.failure='Unprintable failure';}
  try{await writeFile(out+'/report.json',JSON.stringify(report,null,2));}catch{/* Preserve the exact primary failure if reporting fails. */}
  throw error;
}finally{
  let cleanupFailed=false,cleanupError;
  const cleanup=async action=>{try{await action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
  if(browser)await cleanup(()=>browser.close());
  if(lock)await cleanup(()=>lock.release());
  if(server)await cleanup(()=>stopServer(server.child));
  if(!operationFailed&&cleanupFailed)throw cleanupError;
}
