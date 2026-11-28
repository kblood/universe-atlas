import {chromium} from 'playwright';
import {createServer} from 'vite';
import {mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {watch} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
const sourcePaths=['src/forest-impostor.ts','src/forest-resource-accounting.ts','src/tree-shape.ts','src/forest-patch-selection.ts','src/forest-census.ts','tests/forest-impostor-field-lab.mjs','tests/forest-impostor-field-worker.mjs','tests/forest-impostor-field.browser.mjs'];
const sourceWatchers=[],sourceChanges=[];
const readSourceFiles=()=>Promise.all(sourcePaths.map(async path=>({path,sha256:createHash('sha256').update(await readFile(path)).digest('hex')})));
async function assertSourceUnchanged(source){
  const files=await readSourceFiles();
  assert.deepEqual(files,source.files,'Declared source hashes changed during the field benchmark');
  assert.deepEqual(sourceChanges,[],'Declared source watcher observed a change or failed during the field benchmark');
}
const out=process.env.ATLAS_RESULTS||'test-results/forest-impostor-field';await mkdir(out,{recursive:true});
await Promise.all(['report.json','failure.json'].map(name=>rm(`${out}/${name}`,{force:true})));
const errors=[];
let server,browser,page,gpuLock,operationFailed=false;
try{
  server=await createServer({configFile:false,root:process.cwd(),server:{host:'127.0.0.1',port:0},appType:'custom'});
  await server.listen();
  const base=`http://127.0.0.1:${server.httpServer.address().port}`;
  gpuLock=await acquireGpuLock({owner:'Forest Impostor Field benchmark',capture:true,retryMs:30000});
  browser=await chromium.launch({headless:true,args:browserArgs});
  page=await browser.newPage({viewport:{width:1440,height:900}});
  if(page){page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});}
  for(const path of sourcePaths){
    const watcher=watch(path,event=>sourceChanges.push({path,event}));
    sourceWatchers.push(watcher);
    watcher.on('error',error=>sourceChanges.push({path,error:String(error)}));
  }
  // Hashes plus file watchers detect observed drift; this is not an atomic filesystem snapshot.
  const source={baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),files:await readSourceFiles()};
  await page.route(`${base}/field-test`,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}</style><script type="module" src="/tests/forest-impostor-field-lab.mjs"></script>'}));
  await page.goto(`${base}/field-test`);await page.waitForFunction(()=>window.fieldReady,{}, {timeout:120000});assert.deepEqual(errors,[]);
  await assertSourceUnchanged(source);
  const report={...await page.evaluate(()=>window.fieldLab.summary),source,samples:[],scope:'Isolated full local fixture population within a 4.5 km radius and coarse terrain lab; no live streaming, shadows, aerial perspective, wind or game frame-time claim. ok indicates fixture completion; each sample reports GPU measurement completeness separately. frameElapsedMs includes timer polling waits.'};
  assert.ok(report.trees>140000&&report.trees<160000,'real full forest fixture');
  for(const height of [120,1200])for(const useFar of [false,true]){
    const result=await page.evaluate(async({useFar,height})=>window.fieldLab.benchmark(useFar,height),{useFar,height});report.samples.push(result);
    await page.screenshot({path:`${out}/${useFar?'impostor':'reference'}-${height}m.png`});console.log(JSON.stringify(result));
  }
  report.webglContext=await page.evaluate(()=>window.fieldLab.contextStatus());
  assert.equal(report.webglContext.lost,false,'WebGL context must remain healthy throughout the field benchmark');
  assert.deepEqual(errors,[]);report.ok=true;report.errors=errors;
  report.recordedAt=new Date().toISOString();
  await assertSourceUnchanged(source);
  await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));
  try{await assertSourceUnchanged(source);}catch(error){await rm(`${out}/report.json`,{force:true});throw error;}
}catch(error){
  operationFailed=true;
  let webglContext=null;
  if(page){try{webglContext=await page.evaluate(()=>window.fieldLab?.contextStatus())??null;}catch{/* Context diagnostics are best effort. */}}
  try{await writeFile(`${out}/failure.json`,JSON.stringify({ok:false,error:String(error),errors,webglContext},null,2));}catch{/* Preserve the exact primary failure if reporting fails. */}
  throw error;
}finally{
  let cleanupFailed=false,cleanupError;
  const cleanup=async action=>{try{await action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
  for(const watcher of sourceWatchers)await cleanup(()=>watcher.close());
  if(page)await cleanup(()=>page.evaluate(()=>window.fieldLab?.dispose()));
  if(browser)await cleanup(()=>browser.close());
  if(gpuLock)await cleanup(()=>gpuLock.release());
  if(server)await cleanup(()=>server.close());
  if(!operationFailed&&cleanupFailed){
    let failure;
    try{failure=JSON.stringify({ok:false,error:String(cleanupError),errors,phase:'cleanup'},null,2);}catch{/* Preserve the first cleanup failure. */}
    try{await rm(`${out}/report.json`,{force:true});}catch{
      // If removal fails, overwrite any success report when the path is writable.
      if(failure!==undefined)try{await writeFile(`${out}/report.json`,failure);}catch{/* Preserve the first cleanup failure. */}
    }
    if(failure!==undefined)try{await writeFile(`${out}/failure.json`,failure);}catch{/* Preserve the first cleanup failure. */}
    throw cleanupError;
  }
}
