import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Animal Population Benchmark cancel and retry',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const context=await browser.newContext({acceptDownloads:true});
  const page=await context.newPage(),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('animal-lab/benchmark.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__animalBenchmark?.ready===true,undefined,{timeout:180000});
  await page.locator('#count').selectOption('16');
  await page.waitForFunction(()=>window.__animalBenchmark?.ready===true&&!window.__animalBenchmark.running,undefined,{timeout:180000});
  await page.locator('#duration').selectOption('5');

  await page.locator('#measure').click();
  await page.waitForFunction(()=>window.__animalBenchmark?.results.length===1&&
    document.querySelector('#bench-status').textContent.includes('Benchmark complete'),undefined,{timeout:45000});
  const firstResult=await page.evaluate(()=>window.__animalBenchmark.results[0]);
  assert.equal(firstResult.settings.count,16);
  assert.equal(await page.locator('#export').isEnabled(),true);

  await page.locator('#count').selectOption('64');
  await page.waitForFunction(()=>window.__animalBenchmark?.ready===true&&!window.__animalBenchmark.running,undefined,{timeout:180000});
  assert.deepEqual(await page.evaluate(()=>window.__animalBenchmark.results),[firstResult],
    'changing the next run configuration does not rewrite the completed measurement');

  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.includes('Warming up for 2 seconds'),undefined,{timeout:10000});
  assert.equal(await page.locator('#cancel').isEnabled(),true);
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.startsWith('Measuring for 5 seconds'),
    undefined,{timeout:10000});
  await page.locator('#cancel').click();
  await page.waitForFunction(()=>!window.__animalBenchmark.running&&
    document.querySelector('#bench-status').textContent.includes('Measurement cancelled or scene unavailable'),undefined,{timeout:10000});
  const afterCancel=await page.evaluate(()=>window.__animalBenchmark.results);
  assert.deepEqual(afterCancel,[firstResult],'cancelled work does not replace or append to the completed result history');
  assert.equal(await page.locator('#export').isEnabled(),true,'completed results remain exportable after a later cancellation');

  const injectedFailure=await page.evaluate(()=>{
    const performancePrototype=Object.getPrototypeOf(performance),originalNow=performancePrototype.now;
    window.__failNextAnimalBenchmarkTimingRead=true;
    performancePrototype.now=function(){
      if(window.__failNextAnimalBenchmarkTimingRead){window.__failNextAnimalBenchmarkTimingRead=false;throw new Error('Controlled Animal benchmark timing failure');}
      return originalNow.call(this);
    };
    document.querySelector('#measure').click();
    performancePrototype.now=originalNow;
    return window.__failNextAnimalBenchmarkTimingRead;
  });
  assert.equal(injectedFailure,false,'the controlled timing failure is raised inside the next measurement request');
  await page.waitForFunction(()=>!window.__animalBenchmark.running&&
    document.querySelector('#bench-status').textContent.includes('Controlled Animal benchmark timing failure'),undefined,{timeout:10000});
  const afterFailure=await page.evaluate(()=>window.__animalBenchmark.results);
  assert.deepEqual(afterFailure,[firstResult],'failed calculation preserves the earlier completed result without adding a partial row');
  assert.equal(await page.locator('#measure').isEnabled(),true,'a failed calculation leaves the benchmark retryable');
  assert.equal(await page.locator('#cancel').isEnabled(),false,'a failed calculation releases the active-run state');
  assert.equal(await page.locator('#export').isEnabled(),true,'the earlier completed result remains exportable after failure');

  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
  const exported=JSON.parse(await readFile(await download.path(),'utf8'));
  assert.equal(exported.schema,'animal-population-benchmark-1');
  assert.equal(exported.results.length,1);
  assert.deepEqual(exported.results[0],firstResult,'export retains the exact completed result after cancellation');

  await page.locator('#measure').click();
  await page.waitForFunction(()=>window.__animalBenchmark?.results.length===2&&
    document.querySelector('#bench-status').textContent.includes('Benchmark complete'),undefined,{timeout:45000});
  const afterRetry=await page.evaluate(()=>window.__animalBenchmark.results);
  assert.equal(afterRetry.length,2,'a fresh run succeeds after cancellation');
  assert.deepEqual(afterRetry[0],firstResult,'the retry appends without rewriting the earlier run');
  assert.equal(afterRetry[0].settings.count,16,'the retained result keeps its original population setting');
  assert.equal(afterRetry[1].settings.count,64,'the retry records the newly selected population setting');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,checks:['configurationChangeRetainsCompletedResultIdentity','midMeasurementCancelRetainsCompletedResults',
    'failedCalculationRetainsCompletedResults','failedResultRemainsExportable','freshRunUsesNewConfiguration'],resultCount:afterRetry.length}));
  await context.close();
}finally{
  try{await browser?.close();}
  finally{await lock.release();}
}
