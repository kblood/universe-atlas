import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biome-lab.html';
const browser=await chromium.launch({headless:true,args:browserArgs});
const errors=[];
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('crash',()=>errors.push('page crashed'));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biomeLab?.ready===true&&window.__biomeLab.renderer.fresh,undefined,{timeout:180000});
  const before=await page.evaluate(()=>({digest:window.__biomeLab.digest,triangles:window.__biomeLab.renderer.triangles}));
  const lost=page.waitForFunction(()=>window.__biomeLab?.renderer.previewState==='unavailable'&&
    document.querySelector('#render-calls').textContent==='Unavailable'&&
    document.querySelector('#renderer-status').textContent.includes('WebGL context lost'));
  const extension=await page.evaluate(()=>{
    const context=document.querySelector('canvas').getContext('webgl2')||document.querySelector('canvas').getContext('webgl');
    const extension=context?.getExtension('WEBGL_lose_context');
    if(!extension)return false;
    window.__webglLossExtension=extension;
    extension.loseContext();
    return true;
  });
  assert.ok(extension,'browser exposes WEBGL_lose_context for the renderer');
  await lost;

  await page.evaluate(()=>window.__webglLossExtension.restoreContext());
  await page.waitForFunction(()=>window.__biomeLab?.ready===true&&window.__biomeLab.renderer.fresh&&
    window.__biomeLab.renderer.previewState==='available'&&
    document.querySelector('#render-calls').textContent!=='Unavailable'&&
    document.querySelector('#renderer-status').textContent==='',undefined,{timeout:30000});
  const after=await page.evaluate(()=>({digest:window.__biomeLab.digest,triangles:window.__biomeLab.renderer.triangles}));
  assert.deepEqual(after,before,'context restoration recovers the same applied patch and rendered geometry');
  assert.deepEqual(errors,[],'context loss and restoration produce no uncaught page errors');
  console.log(JSON.stringify({ok:true,checks:['contextLossAnnounced','previewRecovered','appliedPatchPreserved'],before,after,errors}));
}catch(error){
  console.log(JSON.stringify({ok:false,errors,message:error.message}));
  throw error;
}finally{
  await browser.close();
}
