// Current-HEAD desktop visual qualification for packaged branching/spire trees.
// Captures a grounded view and exact 50/160/500 m clearances from one forest site.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {browserArgs} from './browser-options.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5196/';
const out=process.env.ATLAS_RESULTS||'test-results/forest-current-head-visual/run';
const bodyId='G001/C2128,0,1/0/planet/1';
const query=new URLSearchParams({seed:'LETHRA-001',g:'G001',system:'G001/C2128,0,1/0',body:bodyId,trees:'1'});
await mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,args:browserArgs});
const page=await browser.newPage({viewport:{width:1440,height:1000},deviceScaleFactor:1});
const errors=[];
page.on('pageerror',e=>errors.push(`page: ${e.message}`));
page.on('console',m=>{if(m.type()==='error'&&!m.text().startsWith('[vite] failed to connect to websocket.'))errors.push(`console: ${m.text()}`);});
if(typeof page.routeWebSocket==='function')await page.routeWebSocket('**/*',s=>s.close());
const waitFor=(fn,arg,timeout=240000)=>page.waitForFunction(fn,arg,{timeout});
const stable=async()=>{
  await waitFor(()=>{
    const a=window.__atlas,t=a?.terrain?.tiles,f=t?.forest,d=f?.detailedTrees,fa=a?.forestAssets,c=f?.fullCanopy;
    return a?.ready&&t&&f&&f.selectionPending===false&&f.pending===0&&t.pending===0&&t.faunaTerrainPending===0&&
      (!c||(c.ready&&!c.reusePending&&!c.selectionApplyPending&&!c.selectionPending&&c.queuedPatches===0&&c.jobsInFlight===0))&&
      fa?.enabled&&!fa.loading&&fa.ready&&!fa.error&&d?.ready&&!d.loading&&!d.error&&
      (d.families??[]).length>0&&(d.families??[]).every(x=>d.farAtlas?.adopted?.includes(x.kind));
  });
  await page.waitForTimeout(1200);
};
const snapshot=()=>page.evaluate(()=>{
  const a=window.__atlas,t=a.terrain.tiles,f=t.forest,d=f.detailedTrees,fa=a.forestAssets;
  return {clearanceM:a.travel.surface?.terrainClearance??null,renderer:(()=>{const gl=document.querySelector('canvas')?.getContext('webgl2'),e=gl?.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'unavailable';})(),
    forest:{visible:f.visible,near:f.near,pending:f.pending,selectionPending:f.selectionPending,detailedVisible:d.visible,
      families:d.families.map(x=>({kind:x.kind,submitted:x.submitted,retainedSlots:x.retainedSlots})),farRepresentation:d.farRepresentation,
      farAtlas:{version:d.farAtlas.version,adopted:d.farAtlas.adopted,error:d.farAtlas.error,families:d.farAtlas.families.map(x=>({kind:x.kind,state:x.state,views:x.views,members:x.members}))}},
    assets:{enabled:fa.enabled,ready:fa.ready,error:fa.error,loadedFamilies:fa.loadedFamilies??null},
    terrain:{resident:t.resident,pending:t.pending,visible:t.visible,surfaceReady:t.surfaceReady},date:a.date};
});
const capture=async name=>{
  await stable();
  const state=await snapshot();
  await page.screenshot({path:`${out}/${name}.png`});
  report.views.push({name,...state,screenshot:`${name}.png`});
  console.log(`${name}: clearance=${state.clearanceM?.toFixed(1)}m, forest=${state.forest.visible}, near=${state.forest.near}, detailed=${state.forest.detailedVisible.join('/')}, far=${state.forest.farAtlas.adopted.join(',')}`);
};
const landAndFreeze=async()=>{
  await page.evaluate(()=>window.__atlas.setExplorationPaused(false));
  await page.locator('#walk-surface').click();
  await waitFor(()=>window.__atlas.travel.walking?.grounded===true);
  await stable();
  await page.evaluate(()=>window.__atlas.setExplorationPaused(true));
};
const launch=async clearanceM=>{
  await page.evaluate(()=>window.__atlas.setExplorationPaused(false));
  await page.evaluate(h=>window.__atlas.launchTo(h),clearanceM);
  await waitFor(h=>!window.__atlas.travel.walking&&!window.__atlas.travel.landing&&Math.abs((window.__atlas.travel.surface?.terrainClearance??0)-h)<Math.max(3,h*.05),clearanceM,120000);
  await page.evaluate(()=>window.__atlas.setExplorationPaused(true));
};
const report={ok:false,base,out,bodyId,viewport:[1440,1000],startedAt:new Date().toISOString(),errors,views:[]};
let operationFailed=false;
try{
  await page.goto(`${base}?${query}`,{waitUntil:'networkidle'});
  await waitFor(id=>window.__atlas?.ready&&window.__atlas.state.level==='body'&&window.__atlas.state.body?.id===id,bodyId);
  await page.locator('#find-forest').click();
  await waitFor(()=>window.__atlas.travel.terrainCruise!==null);
  await page.keyboard.down('q');
  await waitFor(()=>window.__atlas.travel.surface?.terrainClearance<100,undefined,180000);
  await page.keyboard.up('q');
  await waitFor(()=>window.__atlas.terrain?.tiles?.forest?.visible>200,undefined,180000);
  await stable();
  await page.evaluate(()=>window.__atlas.setExplorationPaused(true));
  await capture('approach');

  // Reuse the same resolved ground point; landing is not restored through a
  // bookmark, which would start cold contact-tile refinement again.
  await landAndFreeze();
  await capture('ground');
  // One radial launch reaches the far view; then move down through the same
  // forest site so contact-tile landing is needed only once.
  await launch(500);
  await capture('alt-500m');
  for(const height of [160,50]){
    await page.evaluate(()=>window.__atlas.setExplorationPaused(false));
    const current=await page.evaluate(()=>window.__atlas.travel.surface?.terrainClearance??0);
    const key=current>height?'q':'e';
    await page.keyboard.down(key);
    try{await waitFor(h=>Math.abs((window.__atlas.travel.surface?.terrainClearance??0)-h)<Math.max(5,h*.05),height,120000);}
    finally{await page.keyboard.up(key);}
    await page.evaluate(()=>window.__atlas.setExplorationPaused(true));
    await capture(`alt-${height}m`);
  }
  report.renderer=report.views[0].renderer;
  assert.deepEqual(errors,[],'browser has no page or console errors');
  assert.ok(report.views.some(v=>v.name==='ground'&&v.forest.near>0),'ground view has near trees');
  assert.ok(report.views.every(v=>v.forest.farAtlas.adopted.includes('branching')&&v.forest.farAtlas.adopted.includes('spire')),'both far-atlas families are adopted');
  report.ok=true;
}catch(error){
  operationFailed=true;
  report.ok=false;
  report.failure=String(error?.stack??error);
  await page.screenshot({path:`${out}/failure.png`}).catch(()=>{});
  throw error;
}finally{
  report.finishedAt=new Date().toISOString();
  let finalizationFailed=false,finalizationError;
  try{
    await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
  }catch(error){
    finalizationFailed=true;
    finalizationError=error;
  }
  try{
    await browser.close();
  }catch(error){
    if(!finalizationFailed){
      finalizationFailed=true;
      finalizationError=error;
    }
  }
  if(!operationFailed&&finalizationFailed)throw finalizationError;
}
