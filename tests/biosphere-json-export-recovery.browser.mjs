import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const lock=await acquireGpuLock({owner:'Biosphere JSON export failure and retry',capture:false,timeoutMs:30000});
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage(),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    const state={created:[],revoked:[],failNext:true,holdCleanup:false,heldTimers:[],heldCallbacks:new Map(),clearedTimers:[]};
    Object.defineProperty(window,'__biosphereExportTest',{value:state});
    const create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
    const schedule=window.setTimeout.bind(window),cancel=window.clearTimeout.bind(window);
    URL.createObjectURL=blob=>{const url=create(blob);state.created.push(url);return url;};
    URL.revokeObjectURL=url=>{state.revoked.push(url);revoke(url);};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdCleanup&&delay===1000){
        const timer=schedule(()=>{},60000);state.heldTimers.push(timer);
        state.heldCallbacks.set(timer,()=>callback(...args));
        return timer;
      }
      return schedule(callback,delay,...args);
    };
    window.clearTimeout=timer=>{state.clearedTimers.push(timer);state.heldCallbacks.delete(timer);return cancel(timer);};
    const click=HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click=function(){
      if(state.failNext&&this.download.startsWith('biosphere-')){
        state.failNext=false;
        throw new Error('Controlled JSON download trigger failure');
      }
      return click.call(this);
    };
  });
  await page.goto(new URL('biosphere-lab.html',base).href,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biosphereLab?.ready,undefined,{timeout:60000});
  const identity=await page.evaluate(()=>({seed:window.__biosphereLab.world.seed,digest:window.__biosphereLab.world.digest,date:window.__biosphereLab.dated.dateMyr}));
  const seedDraft='UNAPPLIED-BIOSPHERE-SEED-DRAFT';
  await page.locator('#biosphere-seed').fill(seedDraft);
  assert.equal(await page.evaluate(()=>window.__biosphereLab.world.seed),identity.seed,
    'editing the seed draft does not replace the applied biosphere');
  const dateInput=page.locator('#date-myr');
  const dateMin=Number(await dateInput.getAttribute('min')),dateMax=Number(await dateInput.getAttribute('max'));
  const dateDraft=identity.date<dateMax?identity.date+1:identity.date-1;
  assert.ok(dateDraft>=dateMin&&dateDraft<=dateMax&&dateDraft!==identity.date);
  await dateInput.fill(String(dateDraft));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),identity.date,
    'typing a valid historical date keeps the applied Biosphere date until the draft is committed');

  await page.evaluate(()=>document.querySelector('#export-json').click());
  const failedStatus=page.locator('#export-json-status');
  await page.waitForFunction(()=>document.querySelector('#export-json-status')?.textContent.includes('JSON export request failed'));
  assert.match(await failedStatus.innerText(),/Controlled JSON download trigger failure/);
  assert.ok((await failedStatus.innerText()).includes(`${identity.digest} · ${identity.date} Myr`),
    'failure feedback retains the applied world and date identity');
  assert.equal(await page.locator('#export-json').isEnabled(),true,'a failed download trigger leaves export retry available');
  let urls=await page.evaluate(()=>({created:[...window.__biosphereExportTest.created],revoked:[...window.__biosphereExportTest.revoked]}));
  assert.equal(urls.created.length,1,'the first export creates one object URL');
  assert.deepEqual(urls.revoked,urls.created,'the failed trigger immediately revokes its partially created object URL');

  await page.evaluate(()=>{window.__biosphereExportTest.holdCleanup=true;});
  const downloadPromise=page.waitForEvent('download');
  await page.evaluate(()=>document.querySelector('#export-json').click());
  const download=await downloadPromise;
  assert.equal(download.suggestedFilename(),`biosphere-${identity.digest}-${identity.date}Myr.json`);
  const path=await download.path();
  assert.ok(path,'the successful retry produces a browser download');
  const outputText=await readFile(path,'utf8'),output=JSON.parse(outputText);
  assert.equal(output.schemaVersion,1,'the downloaded snapshot declares its JSON envelope version');
  assert.equal(output.artifact,'biosphere-lab-snapshot','the downloaded snapshot identifies its artifact type');
  assert.equal(output.world.seed,identity.seed,'JSON export excludes an unapplied seed draft');
  assert.notEqual(output.world.seed,seedDraft);
  assert.equal(output.world.digest,identity.digest);
  assert.equal(output.dated.dateMyr,identity.date);
  assert.equal(await dateInput.inputValue(),String(dateDraft),
    'exporting without committing the focused date field leaves the applied-date draft intact');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),identity.date,
    'the exported JSON and live world retain the same applied date while the draft is uncommitted');
  assert.match(await failedStatus.innerText(),/Download requested/,'successful retry replaces failure feedback');

  await dateInput.fill(String(identity.date));
  await dateInput.press('Enter');
  await page.waitForFunction(date=>window.__biosphereLab?.dated.dateMyr===date,identity.date);

  const successfulUrl=await page.evaluate(()=>window.__biosphereExportTest.created.at(-1));
  const replacementSeed='BIOSPHERE-JSON-SNAPSHOT-REPLACEMENT';
  await page.locator('#biosphere-seed').fill(replacementSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biosphereLab?.ready&&window.__biosphereLab.world.seed===seed,
    replacementSeed,{timeout:60000});
  const pendingSnapshot=await page.evaluate(async url=>({
    appliedSeed:window.__biosphereLab.world.seed,
    appliedDigest:window.__biosphereLab.world.digest,
    appliedDate:window.__biosphereLab.dated.dateMyr,
    text:await (await fetch(url)).text(),
    revoked:window.__biosphereExportTest.revoked.includes(url),
  }),successfulUrl);
  assert.equal(pendingSnapshot.appliedSeed,replacementSeed,'the live lab has generated a different applied biosphere');
  assert.notEqual(pendingSnapshot.appliedDigest,identity.digest,'the replacement world has a new deterministic identity');
  assert.equal(await page.locator('#export-json-status').textContent(),
    `Previous download · ${identity.digest} · ${identity.date} Myr. Current biosphere · ${pendingSnapshot.appliedDigest} · ${pendingSnapshot.appliedDate} Myr; export again to capture it.`,
    'regenerating a world labels the old JSON download and current world separately');
  assert.equal(pendingSnapshot.text,outputText,'the pending JSON export remains the exact click-time applied-world snapshot');
  assert.equal(pendingSnapshot.revoked,false,'generating a new biosphere does not revoke an accepted export URL');

  const replacementDate=pendingSnapshot.appliedDate<dateMax?pendingSnapshot.appliedDate+1:pendingSnapshot.appliedDate-1;
  assert.ok(replacementDate>=dateMin&&replacementDate<=dateMax&&replacementDate!==pendingSnapshot.appliedDate);
  await dateInput.fill(String(replacementDate));
  await dateInput.press('Enter');
  await page.waitForFunction(date=>window.__biosphereLab?.ready&&window.__biosphereLab.dated.dateMyr===date,replacementDate);
  assert.equal(await page.locator('#export-json-status').textContent(),
    `Previous download · ${identity.digest} · ${identity.date} Myr. Current biosphere · ${pendingSnapshot.appliedDigest} · ${replacementDate} Myr; export again to capture it.`,
    'applying a new historical date refreshes the current side of export feedback');
  const snapshotCleanup=await page.evaluate(url=>{
    const state=window.__biosphereExportTest,timer=state.heldTimers.at(-1);
    state.heldCallbacks.get(timer)?.();
    state.heldTimers.pop();
    return {revoked:state.revoked.includes(url),timerCleared:state.clearedTimers.includes(timer)};
  },successfulUrl);
  assert.deepEqual(snapshotCleanup,{revoked:true,timerCleared:true},'the held export URL is still released by its own cleanup timer');

  await page.waitForFunction(()=>window.__biosphereExportTest.revoked.length===2,undefined,{timeout:5000});
  urls=await page.evaluate(()=>({created:[...window.__biosphereExportTest.created],revoked:[...window.__biosphereExportTest.revoked]}));
  assert.deepEqual(urls.revoked,urls.created,'the successful retry releases its object URL after the download window');

  const pagehideDownloadPromise=page.waitForEvent('download');
  await page.locator('#export-json').click();
  const pagehideDownload=await pagehideDownloadPromise;
  assert.equal(pagehideDownload.suggestedFilename(),`biosphere-${pendingSnapshot.appliedDigest}-${replacementDate}Myr.json`);
  const pagehidePath=await pagehideDownload.path();
  assert.ok(pagehidePath,'the replacement world and date export is readable');
  const pagehideOutput=JSON.parse(await readFile(pagehidePath,'utf8'));
  assert.equal(pagehideOutput.world.digest,pendingSnapshot.appliedDigest);
  assert.equal(pagehideOutput.dated.dateMyr,replacementDate);
  assert.equal(await page.locator('#export-json-status').textContent(),
    `Download requested · ${pendingSnapshot.appliedDigest} · ${replacementDate} Myr.`,
    'a successful export retry reports the current world and applied historical date');
  const pending=await page.evaluate(()=>({
    created:[...window.__biosphereExportTest.created],
    revoked:[...window.__biosphereExportTest.revoked],
    heldTimers:[...window.__biosphereExportTest.heldTimers],
  }));
  assert.equal(pending.created.length,3,'the pagehide case created a third export URL');
  assert.equal(pending.revoked.length,2,'the third URL remains pending before pagehide');
  assert.equal(pending.heldTimers.length,1,'the browser timeout is held to isolate pagehide cleanup');
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  await page.waitForFunction(()=>window.__biosphereExportTest.revoked.length===3);
  const afterPagehide=await page.evaluate(()=>({
    created:[...window.__biosphereExportTest.created],
    revoked:[...window.__biosphereExportTest.revoked],
    heldTimers:[...window.__biosphereExportTest.heldTimers],
    clearedTimers:[...window.__biosphereExportTest.clearedTimers],
  }));
  assert.deepEqual(afterPagehide.revoked,afterPagehide.created,'pagehide immediately releases every outstanding export URL');
  assert.ok(afterPagehide.clearedTimers.includes(afterPagehide.heldTimers[0]),'pagehide cancels the deferred URL-revocation timer');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,exportIdentity:identity,failedTriggerRevoked:true,retryDownloadValid:true,
    regenerationUpdatesExportIdentity:true,dateApplicationUpdatesExportIdentity:true,
    pagehideRevokesPendingUrl:true,pagehideClearsTimer:true,allObjectUrlsReleased:true}));
}finally{
  await browser.close();
  await lock.release();
}
