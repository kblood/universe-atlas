import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Animal Population Benchmark visibility cancellation',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(new URL('animal-lab/benchmark.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__animalBenchmark?.ready===true,undefined,{timeout:180000});
  await page.locator('#count').selectOption('16');
  await page.waitForFunction(()=>window.__animalBenchmark?.ready===true&&!window.__animalBenchmark.running,undefined,{timeout:180000});
  await page.locator('#duration').selectOption('5');

  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.includes('Warming up for 2 seconds'),undefined,{timeout:15000});
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>!window.__animalBenchmark.running,undefined,{timeout:10000});
  const warmupCancelled=await page.evaluate(()=>({results:window.__animalBenchmark.results,
    status:document.querySelector('#bench-status').textContent}));
  assert.deepEqual(warmupCancelled.results,[],'hiding during warm-up never saves a partial benchmark result');
  assert.match(warmupCancelled.status,/Measurement cancelled or scene unavailable/,
    'warm-up cancellation reports that no measurement completed');
  assert.equal(await page.locator('#cancel').isEnabled(),false,'warm-up cancellation releases the active-run controls');

  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.startsWith('Measuring for 5 seconds'),undefined,{timeout:15000});
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>!window.__animalBenchmark.running,undefined,{timeout:10000});
  const cancelled=await page.evaluate(()=>({results:window.__animalBenchmark.results,
    status:document.querySelector('#bench-status').textContent}));
  assert.deepEqual(cancelled.results,[],'a hidden-page cancellation never saves a partial benchmark result');
  assert.match(cancelled.status,/Measurement cancelled or scene unavailable/,'the cancelled measurement reports no completed run');
  assert.equal(await page.locator('#cancel').isEnabled(),false,'the hidden cancellation releases the active-run controls');

  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('#measure').click();
  await page.waitForFunction(()=>window.__animalBenchmark?.results.length===1&&
    document.querySelector('#bench-status').textContent.includes('Benchmark complete'),undefined,{timeout:45000});
  const retry=await page.evaluate(()=>window.__animalBenchmark.results[0]);
  assert.equal(retry.settings.count,16);
  assert.equal(await page.locator('#export').isEnabled(),true,'a fresh visible-page retry becomes exportable');

  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.startsWith('Measuring for 5 seconds'),undefined,{timeout:15000});
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>!window.__animalBenchmark.running,undefined,{timeout:10000});
  const hiddenAfterCompleted=await page.evaluate(()=>({results:window.__animalBenchmark.results,
    status:document.querySelector('#bench-status').textContent,exportEnabled:!document.querySelector('#export').disabled}));
  assert.deepEqual(hiddenAfterCompleted.results,[retry],
    'visibility cancellation retains the exact earlier completed result instead of adding partial work');
  assert.match(hiddenAfterCompleted.status,/Measurement cancelled or scene unavailable/,
    'the interrupted follow-up does not report a completed measurement');
  assert.equal(hiddenAfterCompleted.exportEnabled,true,
    'the earlier completed result remains exportable after visibility cancellation');

  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{configurable:true,value:false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.locator('#measure').click();
  await page.waitForFunction(()=>window.__animalBenchmark?.results.length===2&&
    document.querySelector('#bench-status').textContent.includes('Benchmark complete'),undefined,{timeout:45000});
  const visibilityRetry=await page.evaluate(()=>window.__animalBenchmark.results[1]);
  assert.deepEqual(await page.evaluate(()=>window.__animalBenchmark.results[0]),retry,
    'the post-visibility retry preserves the exact first completed result');
  assert.equal(visibilityRetry.settings.count,16,
    'the post-visibility retry records the active configuration');
  assert.equal(await page.locator('#export').isEnabled(),true,
    'both completed results remain exportable after the visibility retry');
  assert.deepEqual(pageErrors,[],'the completed benchmark and visible retry have no page errors before teardown');
  await page.locator('#measure').click();
  await page.waitForFunction(()=>document.querySelector('#bench-status').textContent.includes('Warming up for 2 seconds'),undefined,{timeout:15000});
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await page.waitForFunction(()=>!window.__animalBenchmark.running,undefined,{timeout:10000});
  const pagehideCancelled=await page.evaluate(()=>({results:window.__animalBenchmark.results,
    status:document.querySelector('#bench-status').textContent}));
  assert.equal(pagehideCancelled.results.length,2,'leaving during a fresh warm-up does not append a partial benchmark result');
  assert.equal(pagehideCancelled.results[0].timestamp,retry.timestamp,'pagehide cancellation retains the first fully completed result');
  assert.equal(pagehideCancelled.results[1].timestamp,visibilityRetry.timestamp,'pagehide cancellation retains the latest fully completed result');
  assert.deepEqual(pagehideCancelled.results[1].settings,visibilityRetry.settings,'the retained latest result keeps its completed benchmark settings');
  assert.match(pagehideCancelled.status,/Measurement cancelled or scene unavailable/,
    'pagehide reports cancellation instead of a completed measurement');
  const measuredPage=await browser.newPage({viewport:{width:1280,height:900}}),measuredPageErrors=[];
  measuredPage.on('pageerror',error=>measuredPageErrors.push(error.message));
  await measuredPage.goto(new URL('animal-lab/benchmark.html',base).href,{waitUntil:'networkidle'});
  await measuredPage.waitForFunction(()=>window.__animalBenchmark?.ready===true,undefined,{timeout:180000});
  await measuredPage.locator('#count').selectOption('16');
  await measuredPage.waitForFunction(()=>window.__animalBenchmark?.ready===true&&!window.__animalBenchmark.running,undefined,{timeout:180000});
  await measuredPage.locator('#duration').selectOption('5');
  await measuredPage.locator('#measure').click();
  await measuredPage.waitForFunction(()=>window.__animalBenchmark?.results.length===1&&
    document.querySelector('#bench-status').textContent.includes('Benchmark complete'),undefined,{timeout:45000});
  const measuredRetry=await measuredPage.evaluate(()=>window.__animalBenchmark.results[0]);
  await measuredPage.locator('#measure').click();
  await measuredPage.waitForFunction(()=>document.querySelector('#bench-status').textContent.startsWith('Measuring for 5 seconds'),undefined,{timeout:15000});
  assert.deepEqual(measuredPageErrors,[],'the completed benchmark and active timed interval have no browser errors before pagehide teardown');
  await measuredPage.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
  await measuredPage.waitForFunction(()=>!window.__animalBenchmark.running,undefined,{timeout:10000});
  const pagehideDuringMeasurement=await measuredPage.evaluate(()=>({results:window.__animalBenchmark.results,
    status:document.querySelector('#bench-status').textContent,exportEnabled:!document.querySelector('#export').disabled,
    cancelEnabled:!document.querySelector('#cancel').disabled}));
  assert.deepEqual(pagehideDuringMeasurement.results,[measuredRetry],
    'leaving during the measured interval preserves only the earlier completed result');
  assert.equal(pagehideDuringMeasurement.results[0].timestamp,measuredRetry.timestamp,
    'measurement-phase pagehide retains the exact completed result identity');
  assert.match(pagehideDuringMeasurement.status,/Measurement cancelled or scene unavailable/,
    'measurement-phase pagehide reports cancellation instead of completing the active run');
  assert.equal(pagehideDuringMeasurement.exportEnabled,true,
    'the completed result remains exportable after measurement-phase pagehide');
  assert.equal(pagehideDuringMeasurement.cancelEnabled,false,
    'measurement-phase pagehide releases the active-run cancellation control');
  console.log(JSON.stringify({ok:true,checks:['warmupVisibilityChangeCancelsWithoutPartialResult',
    'measurementVisibilityChangeCancelsWithoutPartialResult','visiblePageCanRetry','visibilityCancelRetainsCompletedHistory',
    'postVisibilityRetryAppendsCompleteResult','pagehideDuringWarmupKeepsCompletedHistory',
    'pagehideDuringMeasurementKeepsCompletedResult','measurementPagehideKeepsCompletedResultExportable'],
    retrySettings:retry.settings,pageErrorsDuringPagehideTeardown:pageErrors,
    measuredPageErrorsDuringPagehideTeardown:measuredPageErrors}));
}finally{
  await browser?.close();
  await lock.release();
}
