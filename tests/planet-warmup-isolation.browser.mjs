/**
 * One-world cold shader diagnostic. Each cloud condition gets a fresh Chromium
 * process with the shader disk cache disabled; this is diagnostic, not an
 * acceptance or GPU-budget gate. Run against an already built dist.
 */
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {withGpuLock} from './helpers/gpu-lock.mjs';
import {startDistPreview,stopServer} from './helpers/free-port.mjs';
import {CURRENT_VERSIONS,MODEL_MANIFEST_ID,encodeVersions} from '../src/time-nav.ts';

const root=process.cwd(),out=process.env.ATLAS_RESULTS??resolve(root,'test-results','planet-warmup-isolation');
const fixturePath=process.env.WARMUP_FIXTURE??'tests/fixtures/planet-composer-migration-scenarios.json';
const fixtureText=await readFile(fixturePath,'utf8'),fixture=JSON.parse(fixtureText);
const world=fixture.worlds[Number(process.env.WARMUP_WORLD_INDEX??1)];
if(!world?.bodyId||!world?.worldNs||!world?.arrival?.p||!world?.arrival?.q)throw new Error('Fixture world must contain bodyId, worldNs, and arrival pose');
await mkdir(out,{recursive:true});
const report={classification:'cold shader diagnostic only; fresh browser process per cloud condition; no performance acceptance',
  fixturePath,fixtureSha256:createHash('sha256').update(fixtureText).digest('hex'),world:world.bodyId,conditions:[],errors:[]};
let server;
try{
  server=await startDistPreview({root,dist:root+'/dist'});
  report.build=server.build;
  await withGpuLock({owner:'planet cloud cold shader isolation',capture:true,retryMs:30000},async()=>{
    for(const cloudCapture of [true,false]){
      const condition={cloudCapture,errors:[],windows:[]};report.conditions.push(condition);
      const browser=await chromium.launch({headless:true,args:['--use-angle=d3d11','--enable-gpu','--disable-gpu-shader-disk-cache']});
      try{
        const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
        await page.addInitScript(cloudCapture=>{
          const defineProperty=Object.defineProperty;
          Object.defineProperty=function(target,key,descriptor){
            if(target===window&&key==='__atlas'&&typeof descriptor?.value?.setSystemVisible==='function')
              descriptor.value.setSystemVisible('clouds',cloudCapture);
            return defineProperty.call(Object,target,key,descriptor);
          };
          const probe=window.__warmupIsolation={gl:[],longTasks:[],frames:[],phase:'load'};
          new PerformanceObserver(list=>{for(const e of list.getEntries())probe.longTasks.push({start:e.startTime,duration:e.duration,phase:probe.phase});}).observe({type:'longtask',buffered:true});
          for(const proto of [WebGLRenderingContext.prototype,WebGL2RenderingContext.prototype])
            for(const name of ['compileShader','linkProgram','getProgramInfoLog','getShaderInfoLog','getProgramParameter']){
              const original=proto[name];if(!original)continue;
              proto[name]=function(...args){const start=performance.now();try{return original.apply(this,args);}finally{
                const ms=performance.now()-start;
                if((name!=='getProgramParameter'||ms>.5)&&(ms>20||name==='compileShader'||name==='linkProgram'))
                  probe.gl.push({name,start,ms,phase:probe.phase,stack:ms>20?new Error().stack?.split('\n').slice(1,30):undefined});
              }};
            }
          let previous;function tick(){const now=performance.now();if(previous!==undefined)probe.frames.push({start:previous,ms:now-previous,phase:probe.phase});previous=now;requestAnimationFrame(tick);}requestAnimationFrame(tick);
        },cloudCapture);
        page.on('pageerror',e=>condition.errors.push(String(e)));
        page.on('console',m=>{if(m.type()==='error')condition.errors.push(m.text());});
        const system=world.bodyId.split('/planet/')[0];
        const params=new URLSearchParams({seed:'LETHRA-001',g:'G001',system,body:world.bodyId,date:world.worldNs,wv:encodeVersions(CURRENT_VERSIONS),mv:MODEL_MANIFEST_ID});
        await page.goto(server.base+'?'+params);
        await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.terrain?.tiles?.ready,undefined,{timeout:180000});
        condition.load=await page.evaluate(()=>{const p=window.__warmupIsolation,gl=p.gl.filter(e=>e.phase==='load'),tasks=p.longTasks.filter(e=>e.phase==='load');return {glCalls:gl.length,getProgramInfoLogCalls:gl.filter(x=>x.name==='getProgramInfoLog').length,
          slowGlCalls:gl.filter(x=>x.ms>20).map(x=>({name:x.name,ms:x.ms,stack:x.stack})),longTasks:tasks.length,maxLongTaskMs:Math.max(0,...tasks.map(x=>x.duration))};});
        await page.evaluate(enabled=>{const a=window.__atlas;a.setExplorationPaused(true);a.setSystemVisible('clouds',enabled);},cloudCapture);
        for(const [phase,clearance,ms] of [['pre-descent',1800,4000],['shadow-entry',600,4000],['cold-habitat',20,8000],['warm-habitat',20,8000]]){
          const windowResult=await page.evaluate(async({phase,clearance,ms,pose})=>{
            const a=window.__atlas,p=window.__warmupIsolation;p.phase=phase;
            if(phase!=='warm-habitat')a.setPose(pose.p,pose.q,clearance);
            a.setProfiling(true);a.resetProfile();
            const started=performance.now();await new Promise(resolve=>{function tick(){if(performance.now()-started>=ms)resolve();else requestAnimationFrame(tick);}requestAnimationFrame(tick);});
            const frames=p.frames.filter(f=>f.start>=started&&f.phase===phase).map(f=>f.ms).sort((x,y)=>x-y);
            const gl=p.gl.filter(e=>e.phase===phase),tasks=p.longTasks.filter(e=>e.start>=started&&e.phase===phase);
            const percentile=q=>frames.length?frames[Math.min(frames.length-1,Math.floor(frames.length*q))]:null;
            return {phase,requestedMs:ms,frameCount:frames.length,p95FrameMs:percentile(.95),maxFrameMs:frames.at(-1)??null,
              longTasks:tasks.length,maxLongTaskMs:Math.max(0,...tasks.map(x=>x.duration)),glCalls:gl.length,
              getProgramInfoLogCalls:gl.filter(x=>x.name==='getProgramInfoLog').length,
              slowGlCalls:gl.filter(x=>x.ms>20).map(x=>({name:x.name,ms:x.ms,stack:x.stack})),
              renderProfile:a.renderProfileSamples(['sceneCapture','clouds','shadow'])};
          },{phase,clearance,ms,pose:world.arrival});
          condition.windows.push(windowResult);
          await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));
        }
        condition.cloudDiagnostics=await page.evaluate(()=>{
          const d=window.__atlas.renderDebug();return {programs:d.renderer.info.programs.length,shaderErrorsEnabled:d.renderer.debug.checkShaderErrors,
            shadowWarmup:window.__atlas.qualitySettings().shadowWarmup};
        });
        await context.close();
      }finally{await browser.close();}
    }
  });
}catch(error){report.failure=String(error.stack);process.exitCode=1;}
finally{if(server?.child)stopServer(server.child);await writeFile(resolve(out,'report.json'),JSON.stringify(report,null,2));}
console.log(JSON.stringify({out,build:report.build,world:report.world,failure:report.failure,
  conditions:report.conditions.map(c=>({cloudCapture:c.cloudCapture,errors:c.errors,windows:c.windows.map(w=>({phase:w.phase,p95FrameMs:w.p95FrameMs,maxFrameMs:w.maxFrameMs,maxLongTaskMs:w.maxLongTaskMs,getProgramInfoLogCalls:w.getProgramInfoLogCalls,slowGlCalls:w.slowGlCalls.length}))}))},null,2));
