import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const out = process.env.ATLAS_RESULTS || 'test-results/cloud-comparison';
const scenarioMap = [
  ['orbit', 'orbital'], ['flight', 'flight'], ['inside', 'inside'],
  ['surface', 'surface'], ['nightside', 'night'],
];
const requestedViews = process.env.CLOUD_VIEWS?.split(',');
if (requestedViews) {
  const acceptedViews = scenarioMap.map(([view]) => view);
  const invalidViews = requestedViews.filter(view => !acceptedViews.includes(view));
  if (invalidViews.length) {
    throw new Error(`Invalid CLOUD_VIEWS entries: ${JSON.stringify(invalidViews)}. Accepted values: ${acceptedViews.join(', ')}.`);
  }
}
const scenarios = requestedViews ? scenarioMap.filter(([view]) => requestedViews.includes(view)) : scenarioMap;
const errors = [];
let browser, page, gpuLock, operationFailed = false;
async function select(selector, value) {
  await page.locator(selector).selectOption(value);
  await page.waitForTimeout(450);
}
async function canvasPng() {
  return page.locator('#view canvas').screenshot({
    // The caption overlays the canvas, so hide it only for measurement captures.
    style: '#stamp { visibility: hidden !important; }',
  });
}
async function pixelDelta(a, b, region = null) {
  return page.evaluate(async ({ urls, region }) => {
    const rgba = async (url) => {
      const image = new Image(); image.src = url; await image.decode();
      const canvas = document.createElement('canvas'); canvas.width = image.width; canvas.height = image.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(image, 0, 0);
      return {data:ctx.getImageData(0, 0, canvas.width, canvas.height).data,width:canvas.width,height:canvas.height};
    };
    const [xx, yy] = await Promise.all([rgba(urls[0]), rgba(urls[1])]),x=xx.data,y=yy.data;
    let total = 0, changed = 0, pixels = 0;
    const box=region||{x:0,y:0,width:xx.width,height:xx.height};
    for (let row=box.y;row<box.y+box.height;row++) for(let col=box.x;col<box.x+box.width;col++) {
      const i=(row*xx.width+col)*4;
      const d = (Math.abs(x[i]-y[i]) + Math.abs(x[i+1]-y[i+1]) + Math.abs(x[i+2]-y[i+2])) / 3;
      total += d; pixels++; if (d > 2) changed++;
    }
    return { meanRGBDelta: total / pixels, changedFraction: changed / pixels, pixels };
  }, {urls:[`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`],region});
}
try {
  gpuLock = await acquireGpuLock({ owner: 'Cloud Lab comparison', capture: true, retryMs: 30000, timeoutMs: 300000 });
  await mkdir(out, { recursive: true });
  await Promise.all(['report.json', 'failure-state.json', 'failure.png'].map(name => rm(`${out}/${name}`, { force: true })));
  browser = await chromium.launch({ headless: true, args: browserArgs });
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !m.text().startsWith('[vite] failed to connect to websocket.')) errors.push(m.text()); });
  try {
  if (typeof page.routeWebSocket === 'function') await page.routeWebSocket('**/*', ws => ws.close());
  await page.goto(base + 'tests/cloud-comparison.html', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__cloudLab?.volume && window.__cloudLab.renderer.capabilities.isWebGL2, undefined, { timeout: 30000 });
  const rows = [];
  const images = new Map();
  const canvasImages = new Map();
  for (const [view, tag] of scenarios) {
    await select('#viewpoint', view);
    for (const [mode, label] of [['shell', 'shell'], ['volume', 'volume'], ['clear', 'clear']]) {
      await select('#mode', mode);
      const status = await page.evaluate(() => ({
        diagnostics: window.__cloudLab.volume.diagnostics(),
        shaderFeatures: { regional: window.__cloudLab.volume.material.fragmentShader.includes('float regional=textureLod'), footprintLod: window.__cloudLab.volume.material.fragmentShader.includes('float footprint='), mipSampling: window.__cloudLab.volume.material.fragmentShader.includes('textureLod') },
        uniforms: (() => {
          const u = window.__cloudLab.volume.material.uniforms;
          return { enabled: u.cloudsEnabled.value, eyeKm: u.eyeKm.value.toArray(), sun: u.sun.value.toArray(),
            renderUnitsPerKm: u.renderUnitsPerKm.value, coverageScale: u.coverageScale.value,
            extinctionScale: u.extinctionScale.value, heightsKm: u.heights.value.toArray(), radiusKm: u.radiusKm.value,
            inverseProjection: u.inverseProjection.value.elements, viewToPlanet: u.viewToPlanet.value.elements };
        })(),
        weather: (() => { const d=window.__cloudLab.volume.weather.image.data; let s=0,m=0,n=255; for(let i=0;i<d.length;i+=4){s+=d[i];m=Math.max(m,d[i]);n=Math.min(n,d[i]);}return {mean:s/(d.length/4),max:m,min:n}; })(),
        renderer: window.__cloudLab.renderer.getContext().getParameter(window.__cloudLab.renderer.getContext().RENDERER),
        unmaskedRenderer: (() => { const gl=window.__cloudLab.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?{vendor:gl.getParameter(ext.UNMASKED_VENDOR_WEBGL),renderer:gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)}:null; })(),
        frameCount: window.__cloudLab.renderer.info.render.frame,
        cloudTarget: (()=>{const lab=window.__cloudLab,r=lab.renderer,t=lab.volume['cloudTargets'][0];if(!t)return null;const w=t.width,h=t.height,b=new Uint16Array(w*h*4);try{r.readRenderTargetPixels(t,0,0,w,h,b);const f=x=>{const s=(x>>15)?-1:1,e=(x>>10)&31,m=x&1023;if(e===0)return s*Math.pow(2,-14)*(m/1024);if(e===31)return s*(m?NaN:Infinity);return s*Math.pow(2,e-15)*(1+m/1024);};let max=0,sum=0,n=0;for(let i=3;i<b.length;i+=4){const a=f(b[i]);if(Number.isFinite(a)){max=Math.max(max,a);sum+=a;n++;}}return {width:w,height:h,maxAlpha:max,meanAlpha:sum/n};}catch(e){return {error:String(e)}}})(),
      }));
      const path = `${out}/${tag}-${label}.png`;
      const png = await page.screenshot({ path });
      images.set(`${view}:${mode}`, png);
      const canvas = await canvasPng();
      canvasImages.set(`${view}:${mode}`, canvas);
      if (view === 'flight' && mode === 'volume') {
        await page.waitForTimeout(200);
        const repeat = await canvasPng();
        const repeatMeasurementPath = `${out}/${tag}-${label}-repeat-measurement.png`;
        await writeFile(repeatMeasurementPath, repeat);
        rows.push({ view, mode, repeatMeasurementImage: repeatMeasurementPath, repeatFrameDelta: await pixelDelta(canvas, repeat) });
      }
      const measurementPath = `${out}/${tag}-${label}-measurement.png`;
      await writeFile(measurementPath, canvas);
      rows.push({ view, mode, ...status, image: path, measurementImage: measurementPath });
    }
    if (images.has(`${view}:volume`) && images.has(`${view}:clear`)) {
      const volumeVsClear = await pixelDelta(canvasImages.get(`${view}:volume`), canvasImages.get(`${view}:clear`));
      rows.push({ view, volumeVsClear });
      if (view === 'surface') rows.push({ view, terrainOcclusion: await pixelDelta(images.get('surface:volume'), images.get('surface:clear'), { x: 300, y: 885, width: 1140, height: 115 }) });
    }
  }
  const variants=[];
  for(const [view,tag] of [['orbit','orbital'],['flight','flight'],['inside','inside'],['surface','surface']]){
    await select('#viewpoint',view);await select('#mode','volume');
    for(const [name,cover,extinction] of [['balanced',.68,.72],['soft',.68,.24],['broken',.42,.24]]){
      await page.evaluate(([c,e])=>{const coverage=document.querySelector('#coverage');coverage.step='0.01';coverage.value=String(c);coverage.dispatchEvent(new Event('input',{bubbles:true}));window.__cloudLab.volume.extinctionScale=e;},[cover,extinction]);
      await page.waitForTimeout(350);
      const path=`${out}/${tag}-volume-${name}.png`;await page.screenshot({path});
      const canvas=await canvasPng();
      const measurementPath=`${out}/${tag}-volume-${name}-measurement.png`;await writeFile(measurementPath,canvas);
      variants.push({view,name,coverageScale:cover,extinctionScale:extinction,image:path,measurementImage:measurementPath,vsDefault:canvasImages.has(`${view}:volume`)?await pixelDelta(canvas,canvasImages.get(`${view}:volume`)):null,
        diagnostics:await page.evaluate(()=>window.__cloudLab.volume.diagnostics())});
    }
  }
  await page.evaluate(()=>{const coverage=document.querySelector('#coverage');coverage.step='0.05';coverage.value='1';coverage.dispatchEvent(new Event('input',{bubbles:true}));window.__cloudLab.volume.extinctionScale=2.2;});
  const temporal = [];
  await select('#viewpoint', 'flight'); await select('#mode', 'volume');
  const initial = await canvasPng();
  const initialPath = `${out}/flight-volume-time-initial-measurement.png`;
  await writeFile(initialPath, initial);
  await page.locator('#date').evaluate(e=>{e.value='3790';e.dispatchEvent(new Event('input',{bubbles:true}));}); await page.waitForTimeout(500);
  const advected = await canvasPng(), advectedPath = `${out}/flight-volume-time-advanced-measurement.png`;
  await writeFile(advectedPath, advected);
  temporal.push({ intervalSeconds: 90, initialImage: initialPath, advancedImage: advectedPath, pixelDelta: await pixelDelta(initial, advected) });
  await page.locator('#date').evaluate(e=>{e.value='3700';e.dispatchEvent(new Event('input',{bubbles:true}));}); await page.waitForTimeout(500);
  const replay = await canvasPng(), replayPath = `${out}/flight-volume-time-replay-measurement.png`;
  await writeFile(replayPath, replay);
  temporal.push({ initialImage: initialPath, replayImage: replayPath, replayPixelDelta: await pixelDelta(initial, replay) });
  const performance = {};
  for (const view of ['orbit', 'inside', 'surface']) {
    await select('#viewpoint', view);
    await select('#mode', 'volume');
    performance[view] = await page.evaluate(async () => {
      const lab=window.__cloudLab,gl=lab.renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const original=lab.volume.render,canvas=gl.canvas,captureMs=5000,drainMs=2000;
      const pending=new Set(),gpuMs=[],cpuMs=[],rafDeltas=[],cleanupErrors=[];
      const started=performance.now(),captureDeadline=started+captureMs,drainDeadline=captureDeadline+drainMs;
      let previous=started,rafId=null,capturing=true,status='complete',error=null;
      let allocated=0,discarded=0,disjoint=0,allocationFailures=0,pendingAtEnd=0;
      const fail=(reason,cause=null)=>{if(status==='complete'){status=reason;error=cause===null?null:String(cause);}capturing=false;};
      const contextLost=()=>fail('context-lost');
      const summarize=values=>{
        const s=values.slice(60).sort((a,b)=>a-b),at=p=>s.length?s[Math.floor((s.length-1)*p)]:null;
        return {frames:s.length,medianMs:at(.5),p95Ms:at(.95),maxMs:s.at(-1)??null};
      };
      const tick=now=>{
        rafId=null;
        if(!capturing||now>=captureDeadline)return;
        rafDeltas.push(now-previous);previous=now;rafId=requestAnimationFrame(tick);
      };
      try {
        canvas.addEventListener('webglcontextlost',contextLost);
        if(gl.isContextLost())contextLost();
        if(ext)lab.volume.render=function(...args){
          if(!capturing||performance.now()>=captureDeadline)return original.apply(this,args);
          const start=performance.now();let query=null,active=false;
          try {
            if(gl.isContextLost())contextLost();
            else {
              query=gl.createQuery();
              if(query===null){allocationFailures++;fail(gl.isContextLost()?'context-lost':'query-allocation-failed');}
              else {allocated++;pending.add(query);gl.beginQuery(ext.TIME_ELAPSED_EXT,query);active=true;}
            }
            return original.apply(this,args);
          } catch(cause) {
            fail('render-error',cause);throw cause;
          } finally {
            try {if(active)gl.endQuery(ext.TIME_ELAPSED_EXT);}
            catch(cause){fail('query-end-error',cause);}
            cpuMs.push(performance.now()-start);
          }
        };
        if(capturing)rafId=requestAnimationFrame(tick);
        while(status==='complete'){
          const now=performance.now();
          if(gl.isContextLost()){contextLost();break;}
          if(now>=captureDeadline)capturing=false;
          if(ext){
            if(gl.getParameter(ext.GPU_DISJOINT_EXT)){disjoint++;fail('gpu-disjoint');break;}
            if(!capturing&&pending.size&&now>=drainDeadline){fail('query-drain-timeout');break;}
            for(const query of pending){
              if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE))continue;
              const ns=gl.getQueryParameter(query,gl.QUERY_RESULT);
              if(gl.isContextLost()){contextLost();break;}
              if(gl.getParameter(ext.GPU_DISJOINT_EXT)){disjoint++;fail('gpu-disjoint');break;}
              if(!Number.isFinite(ns)||ns<0){fail('invalid-query-result');break;}
              gl.deleteQuery(query);pending.delete(query);gpuMs.push(ns/1e6);
            }
          }
          if(!capturing&&(!ext||pending.size===0))break;
          await new Promise(resolve=>setTimeout(resolve,0));
        }
      } catch(cause) {
        fail(gl.isContextLost()?'context-lost':'measurement-error',cause);
      } finally {
        capturing=false;
        try {lab.volume.render=original;}
        catch(cause){cleanupErrors.push(`restore render: ${String(cause)}`);}
        finally {
          try {if(rafId!==null)cancelAnimationFrame(rafId);}
          catch(cause){cleanupErrors.push(`cancel RAF: ${String(cause)}`);}
          finally {
            try {canvas.removeEventListener('webglcontextlost',contextLost);}
            catch(cause){cleanupErrors.push(`remove context listener: ${String(cause)}`);}
            finally {
              pendingAtEnd=pending.size;
              for(const query of pending){
                try{gl.deleteQuery(query);}
                catch(cause){cleanupErrors.push(`delete query: ${String(cause)}`);}
                finally {discarded++;}
              }
              pending.clear();
            }
          }
        }
      }
      if(cleanupErrors.length&&status==='complete')status='cleanup-error';
      const common={status,error,captureMs,drainMs:ext?drainMs:0,
        // Pending is the stop-time snapshot; those queries are discarded by cleanup.
        samples:{kind:ext?'gpu-query':'raf-frame-interval',collected:ext?gpuMs.length:rafDeltas.length,
          pendingAtStop:pendingAtEnd,discarded,allocated:ext?allocated:null,allocationFailures:ext?allocationFailures:null},
        rafSamples:{status:status==='complete'&&rafDeltas.length<=60?'insufficient-post-warmup-samples':status,
          collected:rafDeltas.length,warmupDiscarded:Math.min(60,rafDeltas.length),postWarmupCollected:Math.max(0,rafDeltas.length-60)},
        cleanupErrors,rafFrameInterval:summarize(rafDeltas)};
      if(!ext)return {method:'warm RAF frame interval (GPU timer extension unavailable)',...common,
        gpuStatus:status==='complete'?'extension-unavailable':status,gpu:null,cpuSubmission:null,...summarize(rafDeltas)};
      const gpuStatus=status==='complete'&&gpuMs.length<=60?'insufficient-post-warmup-samples':status;
      return {method:'EXT_disjoint_timer_query_webgl2 around volume.render (capture + raymarch + resolve)',...common,
        gpuStatus,gpu:gpuStatus==='complete'?summarize(gpuMs):null,
        gpuSamples:{collected:gpuMs.length,warmupDiscarded:Math.min(60,gpuMs.length),postWarmupCollected:Math.max(0,gpuMs.length-60)},
        cpuSubmission:summarize(cpuMs),disjointQueries:disjoint};
    });
  }
  const resizeBudget = [];
  for (const size of [{width:3840,height:2160},{width:1280,height:720}]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(700);
    const memory=await page.evaluate(()=>window.__cloudLab.volume.diagnostics());
    resizeBudget.push({size,...memory});
    assert.ok(memory.estimatedBytes<=memory.targetBudgetBytes,`cloud render targets exceed memory budget at ${size.width}x${size.height}`);
  }
  const result = { base, renderer: rows[0]?.unmaskedRenderer, rows, variants, temporal, performance, errors };
  result.resizeBudget=resizeBudget;
  await writeFile(`${out}/report.json`, JSON.stringify(result, null, 2));
  assert.deepEqual(errors, [], 'browser and WebGL errors');
  assert.ok(rows.some(r => r.mode === 'volume' && r.diagnostics?.representation === 'raymarched-volume'));
  assert.ok(temporal[0].pixelDelta.meanRGBDelta > 0, 'cloud advection changes the rendered image with time');
  assert.ok(temporal[1].replayPixelDelta.meanRGBDelta < .1, 'seeking back to the same date reproduces the same image');
  console.log(JSON.stringify({ ok: true, renderer: result.renderer, temporal, performance, repeatedFrame: rows.find(r => r.repeatFrameDelta)?.repeatFrameDelta, errors }, null, 2));
  } catch (error) {
    try { await page.screenshot({ path: `${out}/failure.png` }); } catch { /* Failure capture is best effort. */ }
    try { await writeFile(`${out}/failure-state.json`, JSON.stringify(await page.evaluate(() => ({ status: window.__cloudLab?.status?.textContent, diagnostics: window.__cloudLab?.volume?.diagnostics() })).catch(() => null), null, 2)); } catch { /* Failure reporting is best effort. */ }
    throw error;
  }
} catch (error) {
  operationFailed = true;
  throw error;
} finally {
  let cleanupFailed = false, cleanupError;
  const cleanup = async action => { try { await action(); } catch (error) { if (!cleanupFailed) { cleanupFailed = true; cleanupError = error; } } };
  if (browser) await cleanup(() => browser.close());
  if (gpuLock) await cleanup(() => gpuLock.release());
  if (!operationFailed && cleanupFailed) throw cleanupError;
}
