import {captureFaunaNormalAndCensus,captureRenderCanvas} from './helpers/fauna-normal-census.mjs';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {startDistPreview,stopServer} from './helpers/free-port.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {samplePlanetCpuWindow} from './helpers/planet-frame-window.mjs';
import {CURRENT_VERSIONS,MODEL_MANIFEST_ID,encodeVersions} from '../src/time-nav.ts';
const out=process.env.ATLAS_RESULTS;await mkdir(out,{recursive:true});const world=JSON.parse(await readFile('C:/LLM/IWSDK/Assets/_assetctl/life-presentation-20261009/baseline-flight/replay.json','utf8')).worlds[1],pose=world.views.find(v=>v.clearance===30);
let server,lock,browser,operationFailed=false;const pages=[],report={ok:false,errors:[],runs:[],scope:'Same build generic versus opt-in equal bone fetch; Anitar30 high quality; exact paused main/shadow before timing. Moving wall-clock windows include real cold churn.'};
try{
 server=await startDistPreview({dist:process.env.ATLAS_DIST});report.build=server.build;lock=await acquireGpuLock({owner:'equal bone fetch Anitar parity and timings',capture:true,retryMs:30000});browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu']});
 for(const [order,enabled] of [[0,false],[0,true],[1,true],[1,false]]){
  const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});pages.push({page,cdp:await page.context().newCDPSession(page)});page.on('pageerror',e=>report.errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')report.errors.push(m.text());});const params=new URLSearchParams({seed:'LETHRA-001',g:'G001',system:world.bodyId.split('/planet/')[0],body:world.bodyId,date:world.date,wv:encodeVersions(CURRENT_VERSIONS),mv:MODEL_MANIFEST_ID,'fauna-lod-prototype':'float'});if(enabled)params.set('fauna-bone-fetch-reuse','1');await page.goto(server.base+'?'+params);await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.terrain.tiles.ready,undefined,{timeout:180000});
  await page.evaluate(({pose,date})=>{const a=window.__atlas;a.setRenderQuality('high');a.setExplorationPaused(true);a.seek(date);a.setPose(pose.p,pose.q,pose.clearance);},{pose,date:world.date});await page.waitForTimeout(6000);await page.waitForFunction(()=>{const a=window.__atlas,p=a.renderDebug().planet,b=a.perfSample().backlog,l=p.faunaLod?.diagnostics();return b.terrainPending===0&&b.lifePending===0&&b.faunaTerrainPending===0&&!a.forestAssets.loading&&l&&l.coldJobs===0&&l.pendingResults===0&&p.faunaLod.idle;},undefined,{timeout:180000});
  const fixed=await page.evaluate(async()=>{const a=window.__atlas,d=a.renderDebug(),r=d.renderer,calls=[],original=r.renderBufferDirect;a.setShadowCache(false);r.renderBufferDirect=function(camera,scene,g,m,o,group){calls.push({pass:camera===d.camera?'main':'shadow',name:o.name,type:o.type,triangles:(group?.count??g.index?.count??g.attributes.position?.count??0)/3*(o.isInstancedMesh?o.count:1)});return original.apply(this,arguments);};await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));r.renderBufferDirect=original;const target=d.light.shadow.map,pixels=new Uint8Array(target.width*target.height*4);r.readRenderTargetPixels(target,0,0,target.width,target.height,pixels);const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels))).map(v=>v.toString(16).padStart(2,'0')).join('');a.setShadowCache(true);return {lod:a.faunaLodTrace(),shadow:{sha256:digest,width:target.width,height:target.height,type:target.texture.type,nonzero:pixels.some(v=>v!==0)},calls:calls.slice(Math.floor(calls.length/2)).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))),origin:d.planet.faunaRenderer.group.position.toArray(),settings:{quality:a.qualitySettings().renderQuality,pixelRatio:r.getPixelRatio(),canvas:[r.domElement.width,r.domElement.height],shadowMap:d.light.shadow.mapSize.toArray(),clouds:a.terrain.tiles.clouds}};});
  report.runs.push({order,enabled,fixed,windows:[]});await writeFile(out+'/report.json',JSON.stringify(report,null,2));const adapter=fixed.lod.lod.adapter;for(const pool of [adapter.close,adapter.middle]){assert.equal(pool.reuseEqualBoneIndices,enabled);assert(pool.active>0);}assert(fixed.shadow.nonzero);assert(Math.hypot(...fixed.origin)>1e-3);await captureRenderCanvas(page,out+'/'+(enabled?'reuse':'control')+'-'+order+'.png');report.runs.at(-1).census=await captureFaunaNormalAndCensus(page,out+'/'+(enabled?'reuse-normal':'control-normal')+'-'+order+'.png');report.runs.at(-1).repeatCensus=await captureFaunaNormalAndCensus(page,out+'/'+(enabled?'reuse-normal-repeat':'control-normal-repeat')+'-'+order+'.png');await captureRenderCanvas(page,out+'/'+(enabled?'reuse-repeat':'control-repeat')+'-'+order+'.png');await pages.at(-1).cdp.send('Page.setWebLifecycleState',{state:'frozen'});
 }
 const semanticOwner=rows=>rows.map(({poseBuilds,...row})=>row);
 for(const run of report.runs){const base=report.runs[0];assert.deepEqual(base.fixed.lod.canonical,run.fixed.lod.canonical);assert.deepEqual(semanticOwner(base.fixed.lod.ownership),semanticOwner(run.fixed.lod.ownership));assert.deepEqual(base.fixed.shadow,run.fixed.shadow);assert.deepEqual(base.fixed.calls,run.fixed.calls);assert.deepEqual(base.census,run.census);assert.deepEqual(run.census,run.repeatCensus);}
 const pixelScript=`from PIL import Image
from pathlib import Path
import sys,json
p=Path(sys.argv[1]);result=[]
def check(a,b,tolerance):
 aa=Image.open(p/a).convert('RGBA');bb=Image.open(p/b).convert('RGBA');assert aa.size == bb.size, {'a':a,'b':b,'aSize':aa.size,'bSize':bb.size};x=aa.tobytes();y=bb.tobytes();ds=[abs(v-w) for v,w in zip(x,y)];diff=[{'x':(i//4)%aa.width,'y':(i//4)//aa.width,'channel':i%4,'control':x[i],'candidate':y[i]} for i,d in enumerate(ds) if d];r={'a':a,'b':b,'maximumChannelDifference':max(ds),'differentChannels':len(diff),'examples':diff[:20]};result.append(r);assert max(ds)<=tolerance,r
for order in [0,1]:
 for mode in ['control','reuse']:
  check(f'{mode}-{order}.png',f'{mode}-repeat-{order}.png',0)
  check(f'{mode}-normal-{order}.png',f'{mode}-normal-repeat-{order}.png',1)
 check(f'control-{order}.png',f'reuse-{order}.png',0)
 check(f'control-normal-{order}.png',f'reuse-normal-{order}.png',1)
(p/'pixel-parity.json').write_text(json.dumps(result,indent=2))`;
 execFileSync('python',['-c',pixelScript,out]);report.functionalParity=true;report.normalTolerance={maximumChannelDifference:1,reviewedBy:'root',scope:'posed-normal debug output only; actual lit and shadow remain byte-exact'};
 for(let i=0;i<pages.length;i++){const {page,cdp}=pages[i];await cdp.send('Page.setWebLifecycleState',{state:'active'});await page.bringToFront();await page.waitForTimeout(1000);
  for(const phase of ['paused','first-moving','continued-moving']){const state=()=>page.evaluate(()=>{const a=window.__atlas,r=a.renderDebug().renderer;return {date:a.date.offsetNs,lod:a.faunaLodTrace(),quality:a.qualitySettings().renderQuality,pixelRatio:r.getPixelRatio(),canvas:[r.domElement.width,r.domElement.height]};});const before=await state();if(phase==='first-moving')await page.evaluate(()=>window.__atlas.setExplorationPaused(false));await page.evaluate(()=>{const c=window.__atlas.renderDebug().planet.faunaLod,s=window.__stream={frames:0,workerFrames:0,pendingFrames:0,stopped:false};const tick=()=>{if(s.stopped)return;s.frames++;if(c.running)s.workerFrames++;if(c.pending)s.pendingFrames++;requestAnimationFrame(tick);};requestAnimationFrame(tick);});const timing=await samplePlanetCpuWindow(page,{frames:180});const streaming=await page.evaluate(()=>{window.__stream.stopped=true;return window.__stream;});const after=await state();report.runs[i].windows.push({phase,before,after,streaming,timing});assert.equal(timing.profile.disjointQueries,0);assert.equal(timing.profile.skippedQueries,0);console.log(JSON.stringify({order:report.runs[i].order,enabled:report.runs[i].enabled,phase,streaming,cpu:timing.profile.statistics['cpu/frameWorkMs'],gpu:timing.profile.statistics['gpu/framePassSumMs']}));await writeFile(out+'/report.json',JSON.stringify(report,null,2));
  }await page.evaluate(()=>window.__atlas.setExplorationPaused(true));await cdp.send('Page.setWebLifecycleState',{state:'frozen'});
 }assert.deepEqual(report.errors,[]);report.ok=true;
}catch(error){operationFailed=true;report.ok=false;throw error;}
finally{
 let finalizationFailed=false,finalizationError;
 const finalize=async action=>{try{await action();}catch(error){report.ok=false;if(!finalizationFailed){finalizationFailed=true;finalizationError=error;}}};
 await finalize(()=>browser?.close());
 await finalize(()=>lock?.release());
 await finalize(()=>server&&stopServer(server.child));
 await finalize(()=>writeFile(out+'/report.json',JSON.stringify(report,null,2)));
 if(!operationFailed&&finalizationFailed)throw finalizationError;
}
