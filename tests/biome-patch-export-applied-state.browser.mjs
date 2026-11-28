import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biome-lab.html';
const lock=await acquireGpuLock({owner:'Biome Lab applied patch export with draft inputs',capture:false,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.addInitScript(()=>{
    const state={created:[],revoked:[],heldTimers:[],clearedTimers:[],holdCleanup:true};
    const nativeCreate=URL.createObjectURL.bind(URL),nativeRevoke=URL.revokeObjectURL.bind(URL);
    const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
    URL.createObjectURL=blob=>{const url=nativeCreate(blob);state.created.push(url);return url;};
    URL.revokeObjectURL=url=>{state.revoked.push(url);nativeRevoke(url);};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdCleanup&&delay===1000){const timer=nativeSet(()=>{},60000);state.heldTimers.push(timer);return timer;}
      return nativeSet(callback,delay,...args);
    };
    window.clearTimeout=timer=>{state.clearedTimers.push(timer);return nativeClear(timer);};
    window.__biomePatchExportLifecycle=state;
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biomeLab?.ready===true,undefined,{timeout:180000});
  const applied=await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    counts:window.__biomeLab.counts,recipeCounts:window.__biomeLab.recipeCounts}));

  const draft={seed:'unapplied-json-export-draft',primary:'tundra',blend:'wetland'};
  await page.locator('#biome-seed').fill(draft.seed);
  await page.locator('#primary-biome').selectOption(draft.primary);
  await page.locator('#blend-biome').selectOption(draft.blend);
  assert.equal(await page.locator('#draft-settings-notice').isVisible(),true,'unapplied settings are visibly identified');
  assert.deepEqual(await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    counts:window.__biomeLab.counts,recipeCounts:window.__biomeLab.recipeCounts})),applied,
    'editing the form does not mutate the complete applied patch');

  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export-json').click()]);
  assert.match(download.suggestedFilename(),new RegExp(`^biome-patch-${applied.digest}\\.json$`),
    'the filename identifies the applied patch rather than the draft');
  const path=await download.path();
  assert.ok(path,'the patch export is readable');
  const output=JSON.parse(await readFile(path,'utf8'));
  assert.equal(output.schemaVersion,1,'the file declares its artifact-envelope schema independently from generator version');
  assert.equal(output.artifact,'biome-patch','the file identifies itself as a generated patch rather than a comparison');
  assert.equal(output.digest,applied.digest);
  assert.deepEqual(output.config,applied.config);
  assert.deepEqual(output.counts,applied.counts);
  assert.deepEqual(output.recipeCounts,applied.recipeCounts);
  assert.notEqual(output.config.seed,draft.seed,'unapplied draft values do not enter exported metadata');
  assert.equal(await page.locator('#json-export-status').textContent(),`Download requested · ${applied.digest}.`);

  const replacementSeed='biome-json-export-after-applied-change';
  await page.locator('#biome-seed').fill(replacementSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===seed,
    replacementSeed, {timeout:180000});
  const replacement=await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest}));
  assert.notEqual(replacement.digest,applied.digest,'regeneration applies a new patch after the first JSON download');
  assert.equal(await page.locator('#json-export-status').textContent(),
    `Previous download · ${applied.digest}. Current patch · ${replacement.digest}; export again to download it.`,
    'the old successful export is identified separately from the newly applied patch');
  assert.deepEqual(JSON.parse(await readFile(path,'utf8')),output,
    'the requested file remains an immutable snapshot of the patch applied at export time');

  const [replacementDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#export-json').click()]);
  assert.equal(replacementDownload.suggestedFilename(),`biome-patch-${replacement.digest}.json`,
    'retry exports the newly applied patch identity');
  const replacementPath=await replacementDownload.path();
  assert.ok(replacementPath,'the replacement patch export is readable');
  const replacementOutput=JSON.parse(await readFile(replacementPath,'utf8'));
  assert.equal(replacementOutput.digest,replacement.digest);
  assert.deepEqual(replacementOutput.config,replacement.config);
  assert.equal(await page.locator('#json-export-status').textContent(),`Download requested · ${replacement.digest}.`);

  await page.evaluate(() => {
    const nativeClick = HTMLAnchorElement.prototype.click;
    window.__failBiomePatchDownloadOnce = true;
    HTMLAnchorElement.prototype.click = function () {
      if (window.__failBiomePatchDownloadOnce && this.download.startsWith('biome-patch-')) {
        window.__failBiomePatchDownloadOnce = false;
        throw new Error('Controlled biome download click failure');
      }
      return nativeClick.call(this);
    };
    window.__restoreBiomePatchDownloadClick = () => {
      HTMLAnchorElement.prototype.click = nativeClick;
      delete window.__restoreBiomePatchDownloadClick;
    };
  });
  await page.locator('#export-json').click();
  await page.waitForFunction(() => document.querySelector('#json-export-status')?.textContent
    .includes('Controlled biome download click failure'));
  const failedRequest=await page.evaluate(()=>({created:[...window.__biomePatchExportLifecycle.created],
    revoked:[...window.__biomePatchExportLifecycle.revoked],heldTimers:[...window.__biomePatchExportLifecycle.heldTimers],
    clearedTimers:[...window.__biomePatchExportLifecycle.clearedTimers]}));
  assert.equal(failedRequest.created.length,3,'the failed request created one disposable object URL');
  assert.ok(failedRequest.revoked.includes(failedRequest.created[2]),'a failed click immediately revokes its object URL');
  assert.ok(failedRequest.clearedTimers.includes(failedRequest.heldTimers[2]),'a failed click clears its pending cleanup timer');
  assert.match(await page.locator('#json-export-status').textContent(),/Try exporting again/,
    'failed download feedback explicitly leaves retry available');
  await page.evaluate(()=>window.__restoreBiomePatchDownloadClick());
  const [retryDownload]=await Promise.all([page.waitForEvent('download'),page.locator('#export-json').click()]);
  assert.equal(retryDownload.suggestedFilename(),`biome-patch-${replacement.digest}.json`,
    'retry downloads the same currently applied patch after a transient request failure');
  const retryPath=await retryDownload.path();
  assert.ok(retryPath);
  assert.equal(JSON.parse(await readFile(retryPath,'utf8')).digest,replacement.digest);
  assert.equal(await page.locator('#json-export-status').textContent(),`Download requested · ${replacement.digest}.`);

  const pending=await page.evaluate(()=>({created:[...window.__biomePatchExportLifecycle.created],
    revoked:[...window.__biomePatchExportLifecycle.revoked],heldTimers:[...window.__biomePatchExportLifecycle.heldTimers]}));
  assert.equal(pending.created.length,4,'each patch export attempt creates one tracked download URL');
  assert.deepEqual(pending.revoked,[pending.created[2]],'only the failed request URL is released before pagehide');
  assert.equal(pending.heldTimers.length,4,'each export attempt registers its normal URL cleanup timer');
  const afterPagehide=await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    return {created:[...window.__biomePatchExportLifecycle.created],
      revoked:[...window.__biomePatchExportLifecycle.revoked],heldTimers:[...window.__biomePatchExportLifecycle.heldTimers],
      clearedTimers:[...window.__biomePatchExportLifecycle.clearedTimers]};
  });
  assert.deepEqual([...afterPagehide.revoked].sort(),[...pending.created].sort(),
    'the failure and pagehide together release every ordinary patch export URL');
  assert.ok(pending.heldTimers.every(timer=>afterPagehide.clearedTimers.includes(timer)),
    'the failure and pagehide cancel every normal URL cleanup timer');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({ok:true,appliedDigest:applied.digest,appliedSeed:applied.config.seed,draftSeed:draft.seed,
    replacementDigest:replacement.digest,exportStatusTracksAppliedPatch:true,exportedAppliedPatch:true,
    failedExportCanRetry:true,failedExportUrlReleased:true,pagehideRevokesPendingPatchUrls:true,pagehideClearsCleanupTimers:true}));
}finally{
  await browser?.close();
  await lock.release();
}
