import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biome-lab.html';
const lock=await acquireGpuLock({owner:'Biome Lab comparison export pagehide browser test',capture:false});
let browser;
let operationFailed=false;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    const state={created:[],revoked:[],heldTimers:[],clearedTimers:[],holdCleanup:false};
    const nativeCreate=URL.createObjectURL.bind(URL),nativeRevoke=URL.revokeObjectURL.bind(URL);
    const nativeSet=window.setTimeout.bind(window),nativeClear=window.clearTimeout.bind(window);
    Object.defineProperty(window,'__biomeExportLifecycle',{value:state});
    URL.createObjectURL=blob=>{const url=nativeCreate(blob);state.created.push(url);return url;};
    URL.revokeObjectURL=url=>{state.revoked.push(url);nativeRevoke(url);};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdCleanup&&delay===1000){const timer=nativeSet(()=>{},60000);state.heldTimers.push(timer);return timer;}
      return nativeSet(callback,delay,...args);
    };
    window.clearTimeout=timer=>{state.clearedTimers.push(timer);return nativeClear(timer);};
  });
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biomeLab?.ready===true,undefined,{timeout:180000});
  const reference=await page.evaluate(()=>({
    config:window.__biomeLab.config,
    counts:window.__biomeLab.counts,
    recipeCounts:window.__biomeLab.recipeCounts,
    digest:window.__biomeLab.digest,
  }));

  await page.locator('#pin-patch-reference').click();
  assert.equal(await page.locator('#export-patch-comparison').isEnabled(),true);
  const nextSeed='comparison-export-current';
  await page.locator('#biome-seed').fill(nextSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===seed,nextSeed,{timeout:180000});
  const current=await page.evaluate(()=>({
    config:window.__biomeLab.config,
    counts:window.__biomeLab.counts,
    recipeCounts:window.__biomeLab.recipeCounts,
    digest:window.__biomeLab.digest,
  }));
  assert.notEqual(current.digest,reference.digest);

  const draft={seed:'comparison-export-unapplied',primary:'tundra',blend:'wetland'};
  await page.locator('#biome-seed').fill(draft.seed);
  await page.locator('#primary-biome').selectOption(draft.primary);
  await page.locator('#blend-biome').selectOption(draft.blend);
  assert.equal(await page.locator('#draft-settings-notice').isVisible(),true,'the draft state is visible before comparison export');
  assert.equal(await page.locator('#export-patch-comparison').isEnabled(),true,'the complete applied comparison remains exportable with drafts present');
  assert.equal(await page.locator('#biome-seed').inputValue(),draft.seed);
  assert.equal(await page.locator('#primary-biome').inputValue(),draft.primary);
  assert.equal(await page.locator('#blend-biome').inputValue(),draft.blend);
  const appliedDuringDraft=await page.evaluate(()=>(
    {config:window.__biomeLab.config,digest:window.__biomeLab.digest,counts:window.__biomeLab.counts,recipeCounts:window.__biomeLab.recipeCounts}
  ));
  assert.deepEqual(appliedDuringDraft,current,'editing comparison drafts does not alter the complete applied patch');

  const panelBeforeExportFailure=await page.locator('#patch-comparison').textContent();
  await page.evaluate(()=>{
    window.__originalBiomeCreateObjectURL=URL.createObjectURL.bind(URL);
    URL.createObjectURL=()=>{throw new Error('controlled comparison export failure');};
  });
  await page.locator('#export-patch-comparison').click();
  await page.waitForFunction(()=>document.querySelector('#comparison-export-status').textContent.includes('controlled comparison export failure'));
  await page.evaluate(()=>{URL.createObjectURL=window.__originalBiomeCreateObjectURL;delete window.__originalBiomeCreateObjectURL;});
  assert.equal(await page.locator('#export-patch-comparison').isEnabled(),true,'failed file creation must leave comparison export retryable');
  assert.equal(await page.locator('#patch-comparison').textContent(),panelBeforeExportFailure,'failed export preserves the visible pinned reference and applied comparison');
  assert.deepEqual(await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,counts:window.__biomeLab.counts,recipeCounts:window.__biomeLab.recipeCounts})),current,
    'failed export leaves the applied current patch unchanged');
  assert.deepEqual(await page.evaluate(()=>({seed:document.querySelector('#biome-seed').value,primary:document.querySelector('#primary-biome').value,blend:document.querySelector('#blend-biome').value})),draft,
    'failed export also leaves the independent drafts untouched');

  const downloadPromise=page.waitForEvent('download');
  await page.locator('#export-patch-comparison').click();
  const download=await downloadPromise;
  assert.equal(download.suggestedFilename(),`biome-comparison-${current.digest}-minus-${reference.digest}.json`);
  const downloadPath=await download.path();
  assert.ok(downloadPath,'comparison export produced a readable download');
  const output=JSON.parse(await readFile(downloadPath,'utf8'));
  assert.equal(output.artifact,'biome-patch-comparison');
  assert.equal(output.differenceDirection,'current-minus-reference');
  assert.equal(output.differences.areaHa,output.current.areaHa-output.reference.areaHa);
  assert.match(await page.locator('#patch-comparison').textContent(),/Patch area: Reference .* ha · Current .* ha · Difference .* ha \(current minus reference; not normalized\)/);
  assert.equal(output.reference.digest,reference.digest,'export keeps the pinned patch as reference');
  assert.equal(output.current.digest,current.digest,'export uses the newly applied patch as current');
  assert.deepEqual(output.reference.config,reference.config);
  assert.deepEqual(output.current.config,current.config);
  assert.deepEqual(output.reference.counts,reference.counts);
  assert.deepEqual(output.current.counts,current.counts);
  assert.deepEqual(output.reference.recipeCounts,reference.recipeCounts);
  assert.deepEqual(output.current.recipeCounts,current.recipeCounts);
  assert.notEqual(output.current.config.seed,draft.seed,'comparison export uses the applied current seed, never the seed draft');
  assert.notEqual(output.current.config.biome,draft.primary,'comparison export uses the applied primary biome, never the draft');
  assert.notEqual(output.current.config.blendBiome,draft.blend,'comparison export uses the applied ecotone, never the draft');
  assert.equal('placements' in output.reference,false);
  assert.equal('placements' in output.current,false);

  await page.locator('#discard-draft-settings').click();
  const discardedEcotoneOptions=await page.evaluate(formerPrimary=>{
    const primary=document.querySelector('#primary-biome'),blend=document.querySelector('#blend-biome');
    return {primary:primary.value,referencePrimaryDisabled:[...blend.options].find(option=>option.value===primary.value)?.disabled,
      formerPrimaryDisabled:[...blend.options].find(option=>option.value===formerPrimary)?.disabled};
  },draft.primary);
  assert.equal(discardedEcotoneOptions.primary,current.config.biome,'discard restores the applied primary biome');
  assert.equal(discardedEcotoneOptions.referencePrimaryDisabled,true,'discard disables the restored primary as an ecotone choice');
  assert.equal(discardedEcotoneOptions.formerPrimaryDisabled,false,'discard re-enables the previous draft primary as a valid ecotone');

  await page.locator('#biome-seed').fill(draft.seed);
  await page.locator('#primary-biome').selectOption(draft.primary);
  await page.locator('#blend-biome').selectOption(draft.blend);

  const lateFailureSeed='comparison-late-render-failure';
  await page.locator('#biome-seed').fill(lateFailureSeed);
  await page.evaluate(()=>{
    const prototype=CanvasRenderingContext2D.prototype,original=prototype.createImageData;
    window.__failBiomeGroundTextureOnce=true;
    prototype.createImageData=function(width,height){
      if(window.__failBiomeGroundTextureOnce&&width===128&&height===128){
        window.__failBiomeGroundTextureOnce=false;
        throw new Error('controlled late ground-texture failure');
      }
      return original.call(this,width,height);
    };
    window.__restoreBiomeCreateImageData=()=>{
      prototype.createImageData=original;
      delete window.__restoreBiomeCreateImageData;
    };
  });
  await page.locator('#regenerate').click();
  await page.waitForFunction(()=>window.__biomeLab?.ready===false
    &&window.__biomeLab.lastError?.includes('controlled late ground-texture failure'));
  assert.match(await page.locator('#patch-comparison').textContent(),/Reference .*Current unavailable\. Regenerate a complete patch to compare; any pinned reference is retained\./,
    'a late render failure keeps the pinned reference visible while making current comparison unavailable');
  assert.equal(await page.locator('#pin-patch-reference').isEnabled(),false);
  assert.equal(await page.locator('#replace-patch-reference').isEnabled(),false);
  assert.equal(await page.locator('#export-patch-comparison').isEnabled(),false);
  assert.equal(await page.locator('#use-reference-settings').isEnabled(),true,
    'pinned settings remain available after a late rebuild failure');
  await page.locator('#use-reference-settings').click();
  assert.equal(await page.locator('#biome-seed').inputValue(),reference.config.seed);
  assert.equal(await page.locator('#primary-biome').inputValue(),reference.config.biome);
  assert.equal(await page.locator('#blend-biome').inputValue(),reference.config.blendBiome??'');
  const restoredEcotoneOptions=await page.evaluate(formerPrimary=>{
    const primary=document.querySelector('#primary-biome'),blend=document.querySelector('#blend-biome');
    return {primary:primary.value,referencePrimaryDisabled:[...blend.options].find(option=>option.value===primary.value)?.disabled,
      formerPrimaryDisabled:[...blend.options].find(option=>option.value===formerPrimary)?.disabled};
  },draft.primary);
  assert.equal(restoredEcotoneOptions.referencePrimaryDisabled,true,'reference restore disables its primary biome as an ecotone choice');
  assert.equal(restoredEcotoneOptions.formerPrimaryDisabled,false,'reference restore re-enables the draft primary as an ecotone choice');
  assert.equal(await page.evaluate(()=>window.__biomeLab.ready),false,
    'copying the reference settings changes drafts only and does not clear the failed-build state');
  assert.match(await page.evaluate(()=>window.__biomeLab.lastError),/controlled late ground-texture failure/);
  await page.evaluate(()=>window.__restoreBiomeCreateImageData());
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biomeLab?.ready===true
    &&window.__biomeLab.config.seed===seed,reference.config.seed,{timeout:180000});
  const recovered=await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    counts:window.__biomeLab.counts,recipeCounts:window.__biomeLab.recipeCounts}));
  assert.equal(await page.evaluate(()=>window.__biomeLab.lastError),null);
  assert.deepEqual(recovered,reference,'regenerating the pinned settings restores the exact complete reference patch');
  assert.equal(await page.locator('#export-patch-comparison').isEnabled(),true,
    'a complete retry restores comparison export');
  await page.evaluate(()=>{window.__biomeExportLifecycle.holdCleanup=true;});
  const recoveredDownload=page.waitForEvent('download');
  await page.locator('#export-patch-comparison').click();
  const recoveredFile=await recoveredDownload, recoveredPath=await recoveredFile.path();
  assert.ok(recoveredPath);
  const recoveredArtifact=JSON.parse(await readFile(recoveredPath,'utf8'));
  assert.deepEqual(recoveredArtifact.reference,recoveredArtifact.current,
    'comparison export after recovery carries the same pinned and regenerated patch identities');
  assert.deepEqual(recoveredArtifact.differences.counts,{tree:0,shrub:0,grass:0,rock:0});
  const exportStatusBeforeReplacement=await page.locator('#comparison-export-status').textContent();
  const replacementSeed='comparison-applied-after-export';
  await page.locator('#biome-seed').fill(replacementSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===seed,
    replacementSeed,{timeout:180000});
  const replacement=await page.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest}));
  assert.notEqual(replacement.digest,recovered.digest,'the applied patch changes while the prior comparison URL remains pending');
  assert.match(await page.locator('#patch-comparison').textContent(),new RegExp(replacement.digest));
  assert.equal(await page.locator('#comparison-export-status').textContent(),exportStatusBeforeReplacement,
    'regenerating the current patch does not rewrite feedback for its completed comparison download');
  const recoveredFileAfterReplacement=JSON.parse(await readFile(recoveredPath,'utf8'));
  assert.deepEqual(recoveredFileAfterReplacement,recoveredArtifact,
    'the pending download file remains the exact comparison snapshot created before patch regeneration');
  const replacementPending=await page.evaluate(()=>({created:[...window.__biomeExportLifecycle.created],
    revoked:[...window.__biomeExportLifecycle.revoked]}));
  assert.ok(replacementPending.created.some(url=>!replacementPending.revoked.includes(url)),
    'regenerating the patch does not revoke a comparison download URL that is still pending');
  const pending=await page.evaluate(()=>({created:[...window.__biomeExportLifecycle.created],
    revoked:[...window.__biomeExportLifecycle.revoked],heldTimers:[...window.__biomeExportLifecycle.heldTimers]}));
  assert.ok(pending.created.length>=1,'the recovered comparison created a tracked object URL');
  assert.ok(pending.created.some(url=>!pending.revoked.includes(url)),'the latest tracked URL remains pending until pagehide');
  assert.equal(pending.heldTimers.length,1,'the normal URL timeout is held to isolate pagehide cleanup');
  const afterPagehide=await page.evaluate(()=>{
    let observed=false;
    window.addEventListener('pagehide',()=>{observed=true;},{once:true});
    const dispatched=window.dispatchEvent(new Event('pagehide'));
    return {observed,dispatched,created:[...window.__biomeExportLifecycle.created],
    revoked:[...window.__biomeExportLifecycle.revoked],heldTimers:[...window.__biomeExportLifecycle.heldTimers],
    clearedTimers:[...window.__biomeExportLifecycle.clearedTimers]};
  });
  assert.equal(afterPagehide.observed,true,'the browser dispatched a pagehide event to the window');
  assert.deepEqual([...afterPagehide.revoked].sort(),[...afterPagehide.created].sort(),
    'pagehide releases every pending comparison download URL, including any earlier still-pending export');
  assert.ok(afterPagehide.clearedTimers.includes(afterPagehide.heldTimers[0]),'pagehide cancels the held revocation timeout');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,base,reference:reference.digest,current:current.digest,filename:download.suggestedFilename(),
    lateFailureRecovered:true,appliedPatchReplacementKeepsExportSnapshot:true,
    pagehideRevokesPendingUrl:true,pagehideClearsTimer:true}));
}catch(error){
  operationFailed=true;
  throw error;
}finally{
  try{await browser?.close();}
  catch(error){if(!operationFailed)throw error;}
  finally{await lock.release();}
}
