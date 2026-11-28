import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const lod0 = resolve(process.env.ATLAS_TREE_LOD0 ?? 'public/assets/forest/desktop-v1/branching/oak-lod0.glb');
const lod1 = resolve(process.env.ATLAS_TREE_LOD1 ?? 'public/assets/forest/desktop-v1/branching/oak-lod1.glb');
const replacementLod0 = resolve(process.env.ATLAS_TREE_REPLACEMENT_LOD0 ?? 'public/assets/forest/desktop-v1/spire/conifer-lod0.glb');
const replacementLod1 = resolve(process.env.ATLAS_TREE_REPLACEMENT_LOD1 ?? 'public/assets/forest/desktop-v1/spire/conifer-lod1.glb');
const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/tree-asset-lab.html';
let browser, gpuLock;
try {
  gpuLock = await acquireGpuLock({ owner: 'Tree Asset Lab replacement', retryMs: 30000 });
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.__treeAssetTestHidden = false;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__treeAssetTestHidden });
    const nativeSetTimeout=window.setTimeout.bind(window),nativeClearTimeout=window.clearTimeout.bind(window);
    const nativeCreateObjectURL=URL.createObjectURL.bind(URL),nativeRevokeObjectURL=URL.revokeObjectURL.bind(URL);
    const state={urls:[],revoked:[],heldTimers:new Map(),nextTimer:-1,holdCleanup:false,restoreTimers:undefined};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdCleanup&&delay===1000){const id=state.nextTimer--;state.heldTimers.set(id,()=>callback(...args));return id;}
      return nativeSetTimeout(callback,delay,...args);
    };
    window.clearTimeout=id=>{if(state.heldTimers.delete(id))return;nativeClearTimeout(id);};
    URL.createObjectURL=blob=>{const url=nativeCreateObjectURL(blob);state.urls.push(url);return url;};
    URL.revokeObjectURL=url=>{state.revoked.push(url);nativeRevokeObjectURL(url);};
    state.restoreTimers=()=>{window.setTimeout=nativeSetTimeout;window.clearTimeout=nativeClearTimeout;};
    Object.defineProperty(window,'__treeAssetDiagnosticExport',{value:state});
  });
  await page.goto(base, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => !!window.__treeAssetLab, undefined, { timeout: 30000 });
  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').focus();
  await page.locator('#load-assets').press('Enter');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'status',
    'keyboard focus moves to the live status while the Load trees button is disabled');
  await page.waitForFunction(() => {
    const lab = window.__treeAssetLab;
    return lab?.diagnostics().ready && !lab.diagnostics().loading;
  }, undefined, { timeout: 60000 });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'load-assets',
    'focus returns to Load trees after the applied pair finishes loading');
  for (const width of [320, 390, 560, 768, 850]) {
    await page.setViewportSize({ width, height: 768 });
    const table = await page.locator('#source-texture-table-scroll').evaluate(region => ({
      tabIndex: region.tabIndex,
      width: region.clientWidth,
      scrollWidth: region.scrollWidth,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      tableWidth: region.querySelector('table').getBoundingClientRect().width,
      rows: region.querySelectorAll('tbody tr').length,
      columnWidths: [...region.querySelectorAll('thead th')].map(cell => cell.getBoundingClientRect().width),
    }));
    assert.equal(table.tabIndex, 0, 'the overflowing texture table has a keyboard-focusable scroll region');
    assert.ok(table.scrollWidth > table.width, `texture rows remain horizontally scrollable at ${width}px: ${JSON.stringify(table)}`);
    assert.ok(table.tableWidth >= 480 && table.columnWidths.every(column => column >= 115),
      `texture labels retain readable column width at ${width}px: ${JSON.stringify(table)}`);
    assert.equal(table.rows, 4, 'the responsive table still shows every loaded GLB texture');
    assert.ok(table.documentWidth <= table.viewportWidth,
      `the table does not widen the whole page at ${width}px: ${JSON.stringify(table)}`);
  }
  await page.locator('#source-texture-table-scroll').focus();
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'source-texture-table-scroll',
    'keyboard users can focus the horizontally scrollable source table');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => {
    const lab = window.__treeAssetLab;
    window.__treeAssetLabPrior = { family: lab.family, batches: [...lab.batches], inputIdentifiers: lab.diagnostics().inputIdentifiers };
  });

  await page.locator('#lod1-file').setInputFiles([]);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => document.querySelector('#status').textContent === 'Select both exported GLBs.');
  const missingLod = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    return {
      sameFamily: lab.family === prior.family,
      sameBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch === prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(lab.diagnostics().inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
      previewEnabled: !document.querySelector('#save-preview').disabled,
      loadEnabled: !document.querySelector('#load-assets').disabled,
    };
  });
  assert.equal(missingLod.sameFamily, true, 'an incomplete replacement must keep the applied tree family');
  assert.equal(missingLod.sameBatches, true, 'an incomplete replacement must keep all scene batches');
  assert.equal(missingLod.sameInputIdentifiers, true, 'an incomplete replacement must keep committed source-byte identities');
  assert.equal(missingLod.previewEnabled, true, 'the existing tree preview remains available when one replacement LOD is missing');
  assert.equal(missingLod.loadEnabled, true, 'the missing file can be supplied and retried');
  await page.locator('#lod1-file').setInputFiles(lod1);

  await page.evaluate(() => {
    const original = Blob.prototype.arrayBuffer;
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    window.__releaseTreeAssetReads = () => { Blob.prototype.arrayBuffer = original; release(); };
    Blob.prototype.arrayBuffer = async function() { await gate; return original.call(this); };
  });
  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').focus();
  await page.locator('#load-assets').press('Enter');
  await page.waitForFunction(() => window.__treeAssetLab?.diagnostics().loading, undefined, { timeout: 30000 });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'status',
    'keyboard focus stays on the live status while replacement reads are held');
  const pending = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    return {
      sameFamily: lab.family === prior.family,
      sameBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch === prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(lab.diagnostics().inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
      status: document.querySelector('#status').textContent,
      controlsDisabled: ['lod0-file', 'lod1-file', 'coverage', 'transmission', 'load-assets'].every(id => document.querySelector(`#${id}`).disabled),
      previewDisabled: document.querySelector('#save-preview').disabled,
    };
  });
  assert.equal(pending.sameFamily, true, 'the current tree family remains applied while replacement files are read');
  assert.equal(pending.sameBatches, true, 'the current preview batches stay attached while replacement files are read');
  assert.equal(pending.sameInputIdentifiers, true, 'source-byte identity remains tied to the applied pair');
  assert.match(pending.status, /currently applied pair stays in the preview until replacement validation succeeds/);
  assert.equal(pending.controlsDisabled, true, 'source and load settings cannot change during the request');
  assert.equal(pending.previewDisabled, true, 'a PNG cannot be captured across a pending source replacement');
  await page.locator('#date').focus();
  await page.evaluate(() => window.__releaseTreeAssetReads());
  await page.waitForFunction(() => {
    const diagnostics = window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready && !diagnostics.loading && !diagnostics.error;
  }, undefined, { timeout: 60000 });
  const committed = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    const value = {
      replacedFamily: lab.family !== prior.family,
      replacedBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch !== prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(lab.diagnostics().inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
    };
    window.__treeAssetLabPrior = { family: lab.family, batches: [...lab.batches], inputIdentifiers: lab.diagnostics().inputIdentifiers };
    return value;
  });
  assert.equal(committed.replacedFamily, true, 'the prepared replacement becomes the applied source only after it is ready');
  assert.equal(committed.replacedBatches, true, 'the replacement batches commit together');
  assert.equal(committed.sameInputIdentifiers, true, 'the replacement is identified by the same exact GLB bytes');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'date',
    'completion does not steal focus if the user moves away from the progress status');

  await page.evaluate(() => {
    const original = Blob.prototype.arrayBuffer;
    window.__restoreTreeAssetReadFailure = () => { Blob.prototype.arrayBuffer = original; };
    Blob.prototype.arrayBuffer = async function() {
      if (this instanceof File && this.name === 'unreadable.glb') throw new Error('controlled tree asset read failure');
      return original.call(this);
    };
  });
  await page.locator('#lod0-file').setInputFiles({ name: 'unreadable.glb', mimeType: 'model/gltf-binary', buffer: readFileSync(lod0) });
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => {
    const diagnostics = window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready && !diagnostics.loading && diagnostics.error?.includes('controlled tree asset read failure')
      && !document.querySelector('#save-preview').disabled;
  }, undefined, { timeout: 30000 });
  const readFailure = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    return {
      sameFamily: lab.family === prior.family,
      sameBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch === prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(lab.diagnostics().inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
      retryEnabled: !document.querySelector('#load-assets').disabled,
      sourceInputsEnabled: !document.querySelector('#lod0-file').disabled && !document.querySelector('#lod1-file').disabled,
      previewEnabled: !document.querySelector('#save-preview').disabled,
    };
  });
  assert.equal(readFailure.sameFamily, true, 'a rejected browser file read must preserve the applied tree family');
  assert.equal(readFailure.sameBatches, true, 'a rejected browser file read must preserve the preview batches');
  assert.equal(readFailure.sameInputIdentifiers, true, 'source identity stays bound to the applied pair');
  assert.equal(readFailure.retryEnabled, true, 'the file read can be retried after failure');
  assert.equal(readFailure.sourceInputsEnabled, true);
  assert.equal(readFailure.previewEnabled, true);
  await page.evaluate(() => window.__restoreTreeAssetReadFailure());

  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  const postParsePreparationFailure = await page.evaluate(async () => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    const sceneChildCount = lab.scene.children.length;
    const buffers = await Promise.all(['#lod0-file', '#lod1-file'].map(selector =>
      document.querySelector(selector).files[0].arrayBuffer()));
    const context = new OffscreenCanvas(1, 1).getContext('2d');
    const contextPrototype = Object.getPrototypeOf(context), originalGetImageData = contextPrototype.getImageData;
    let injected = false, rejected = false;
    contextPrototype.getImageData = function (...args) {
      if (!injected) {
        injected = true;
        throw new Error('controlled post-parse tree texture readback failure');
      }
      return originalGetImageData.apply(this, args);
    };
    try { await lab.load(buffers); } catch { rejected = true; }
    finally { contextPrototype.getImageData = originalGetImageData; }
    const diagnostics = lab.diagnostics();
    return {
      injected, rejected, error: diagnostics.error,
      sameFamily: lab.family === prior.family,
      sameBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch === prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(diagnostics.inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
      sceneChildCountUnchanged: lab.scene.children.length === sceneChildCount,
      ready: diagnostics.ready, loading: diagnostics.loading,
      previewEnabled: !document.querySelector('#save-preview').disabled,
      retryEnabled: !document.querySelector('#load-assets').disabled,
    };
  });
  assert.equal(postParsePreparationFailure.injected, true, 'the valid GLBs must reach texture-statistics preparation before failure');
  assert.equal(postParsePreparationFailure.rejected, true, 'a post-parse family preparation failure rejects the replacement');
  assert.match(postParsePreparationFailure.error, /controlled post-parse tree texture readback failure/);
  assert.equal(postParsePreparationFailure.sameFamily, true, 'the previously applied family remains active');
  assert.equal(postParsePreparationFailure.sameBatches, true, 'the previously applied preview batches remain active');
  assert.equal(postParsePreparationFailure.sameInputIdentifiers, true, 'the committed source identities remain unchanged');
  assert.equal(postParsePreparationFailure.sceneChildCountUnchanged, true, 'failed family preparation adds no staged objects to the scene');
  assert.equal(postParsePreparationFailure.ready, true, 'the previous family remains ready after the failed replacement');
  assert.equal(postParsePreparationFailure.loading, false, 'the lab leaves its loading state after preparation failure');
  assert.equal(postParsePreparationFailure.previewEnabled, true, 'the previous preview remains usable after preparation failure');
  assert.equal(postParsePreparationFailure.retryEnabled, true, 'the replacement can be retried after preparation failure');

  await page.locator('#lod').selectOption('1');
  assert.equal(await page.locator('#lod').inputValue(),'1','LOD1 is the applied detail before the rejected replacement');
  await page.locator('#lod0-file').setInputFiles({ name: 'malformed.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from([0, 1, 2, 3]) });
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').focus();
  await page.locator('#load-assets').press('Enter');
  await page.waitForFunction(() => {
    const lab = window.__treeAssetLab, diagnostics = lab?.diagnostics();
    return diagnostics?.ready && !diagnostics.loading && typeof diagnostics.error === 'string' && diagnostics.error.length > 0
      && ['lod0-file', 'lod1-file', 'coverage', 'transmission', 'load-assets'].every(id => !document.querySelector(`#${id}`).disabled)
      && !document.querySelector('#save-preview').disabled
      && !document.querySelector('#download-diagnostics').disabled;
  }, undefined, { timeout: 30000 });
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'load-assets',
    'focus returns to Load trees after a rejected replacement so it can be retried');

  const state = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior;
    const diagnostics = lab.diagnostics();
    return {
      error: diagnostics.error,
      sameFamily: lab.family === prior.family,
      sameBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch === prior.batches[index]),
      sameInputIdentifiers: JSON.stringify(diagnostics.inputIdentifiers) === JSON.stringify(prior.inputIdentifiers),
      loadControlsEnabled: ['lod0-file', 'lod1-file', 'coverage', 'transmission', 'load-assets'].every(id => !document.querySelector(`#${id}`).disabled),
      previewEnabled: !document.querySelector('#save-preview').disabled,
      diagnosticsEnabled: !document.querySelector('#download-diagnostics').disabled,
      selectedLOD:document.querySelector('#lod').value,
      diagnosticLOD:diagnostics.lod,
      selectedLODRow:document.querySelector('#source-triangles-lod1').getAttribute('aria-current'),
    };
  });
  assert.ok(state.error, 'malformed replacement should report its load error');
  assert.equal(state.sameFamily, true, 'failed replacement must retain the applied asset family');
  assert.equal(state.sameBatches, true, 'failed replacement must retain all applied scene batches');
  assert.equal(state.sameInputIdentifiers, true, 'failed replacement must retain the applied source-byte identities');
  assert.equal(state.loadControlsEnabled, true, 'a failed replacement must allow the user to retry');
  assert.equal(state.previewEnabled, true, 'the preserved applied tree pair must remain available for PNG capture');
  assert.equal(state.diagnosticsEnabled, true, 'the fresh preserved preview must remain available for diagnostics');
  assert.equal(state.selectedLOD,'1','a rejected pair must not reset the selected detail');
  assert.equal(state.diagnosticLOD,1,'diagnostics remain bound to the selected LOD1');
  assert.equal(state.selectedLODRow,'true','the source geometry table keeps LOD1 marked as selected');

  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => {
    const diagnostics=window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready&&!diagnostics.loading&&!diagnostics.error;
  },undefined,{timeout:60000});
  assert.equal(await page.locator('#lod').inputValue(),'1','a valid retry keeps the chosen detail');
  assert.equal(await page.evaluate(()=>window.__treeAssetLab.diagnostics().lod),1,
    'the committed retry renders and reports the same selected LOD');
  assert.deepEqual(await page.evaluate(()=>window.__treeAssetLab.diagnostics().inputIdentifiers),
    await page.evaluate(()=>window.__treeAssetLabPrior.inputIdentifiers),
    'a successful retry of the same source pair preserves exact source-byte identity');

  const oakIdentity = await page.evaluate(() => window.__treeAssetLab.diagnostics().inputIdentifiers);
  const coniferHashes = [replacementLod0, replacementLod1].map(path => createHash('sha256').update(readFileSync(path)).digest('hex'));
  await page.locator('#lod0-file').setInputFiles(replacementLod0);
  await page.locator('#lod1-file').setInputFiles(replacementLod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => {
    const diagnostics = window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready && !diagnostics.loading && !diagnostics.error
      && !document.querySelector('#save-preview').disabled;
  }, undefined, { timeout: 60000 });
  const replacement = await page.evaluate(() => {
    const lab = window.__treeAssetLab, prior = window.__treeAssetLabPrior, diagnostics = lab.diagnostics();
    return {
      replacedFamily: lab.family !== prior.family,
      replacedBatches: lab.batches.length === prior.batches.length && lab.batches.every((batch, index) => batch !== prior.batches[index]),
      inputIdentifiers: diagnostics.inputIdentifiers,
      selectedLOD: document.querySelector('#lod').value,
      diagnosticLOD: diagnostics.lod,
      selectedLODRow: document.querySelector('#source-triangles-lod1').getAttribute('aria-current'),
    };
  });
  assert.equal(replacement.replacedFamily, true, 'the new family must become the applied source after successful validation');
  assert.equal(replacement.replacedBatches, true, 'both scene batches must move to the replacement family');
  assert.notDeepEqual(replacement.inputIdentifiers, oakIdentity, 'a successful different-family replacement must replace both source identities');
  assert.equal(replacement.inputIdentifiers.lod0.sha256, coniferHashes[0], 'LOD0 identity must match the exact replacement GLB bytes');
  assert.equal(replacement.inputIdentifiers.lod1.sha256, coniferHashes[1], 'LOD1 identity must match the exact replacement GLB bytes');
  assert.equal(replacement.selectedLOD, '1', 'a successful replacement retains the selected LOD');
  assert.equal(replacement.diagnosticLOD, 1, 'diagnostics stay bound to the selected LOD after replacement');
  assert.equal(replacement.selectedLODRow, 'true', 'the geometry table follows the selected LOD after replacement');

  await page.evaluate(() => {
    const capture={callbacks:[],createdUrls:0,originalToBlob:HTMLCanvasElement.prototype.toBlob,originalCreateObjectURL:URL.createObjectURL};
    window.__treeAssetPreviewCapture=capture;
    HTMLCanvasElement.prototype.toBlob=function(callback){capture.callbacks.push(callback);};
    URL.createObjectURL=function(blob){capture.createdUrls++;return capture.originalCreateObjectURL.call(URL,blob);};
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetPreviewCapture.callbacks.length===1,{timeout:10000});
  const pagehide=await page.evaluate(()=>{
    window.dispatchEvent(new Event('pagehide'));
    return {status:document.querySelector('#preview-export-status').textContent,saveDisabled:document.querySelector('#save-preview').disabled};
  });
  assert.match(pagehide.status,/Page was hidden while preparing the PNG/i,'pagehide reports preview-encoding cancellation');
  assert.equal(pagehide.saveDisabled,false,'the current preview can be captured again once page activity returns');
  const staleCapture=await page.evaluate(()=>{
    const capture=window.__treeAssetPreviewCapture;
    capture.callbacks[0](new Blob([Uint8Array.from([1,2,3])],{type:'image/png'}));
    const result={createdUrls:capture.createdUrls,status:document.querySelector('#preview-export-status').textContent};
    HTMLCanvasElement.prototype.toBlob=capture.originalToBlob;
    URL.createObjectURL=capture.originalCreateObjectURL;
    return result;
  });
  assert.equal(staleCapture.createdUrls,0,'late PNG encoding after pagehide creates no download URL');
  assert.equal(staleCapture.status,pagehide.status,'late PNG completion does not overwrite cancellation feedback');

  await page.evaluate(() => {
    const capture={callbacks:[],createdUrls:0,originalToBlob:HTMLCanvasElement.prototype.toBlob,originalCreateObjectURL:URL.createObjectURL};
    window.__treeAssetVisibilityCapture=capture;
    HTMLCanvasElement.prototype.toBlob=function(callback){capture.callbacks.push(callback);};
    URL.createObjectURL=function(blob){capture.createdUrls++;return capture.originalCreateObjectURL.call(URL,blob);};
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetVisibilityCapture.callbacks.length===1,{timeout:10000});
  const hiddenCapture=await page.evaluate(()=>{
    window.__treeAssetTestHidden=true;
    document.dispatchEvent(new Event('visibilitychange'));
    return {status:document.querySelector('#preview-export-status').textContent,saveDisabled:document.querySelector('#save-preview').disabled};
  });
  assert.match(hiddenCapture.status,/tab became hidden while preparing the PNG/i,'tab suspension explains why preview encoding was cancelled');
  assert.equal(hiddenCapture.saveDisabled,true,'a hidden tab cannot start another preview capture');
  await page.evaluate(()=>{
    window.__treeAssetTestHidden=false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>!document.querySelector('#save-preview').disabled,{timeout:10000});
  const staleHiddenCapture=await page.evaluate(()=>{
    const capture=window.__treeAssetVisibilityCapture;
    capture.callbacks[0](new Blob([Uint8Array.from([1,2,3])],{type:'image/png'}));
    const result={createdUrls:capture.createdUrls,status:document.querySelector('#preview-export-status').textContent};
    return result;
  });
  assert.equal(staleHiddenCapture.createdUrls,0,'late encoding after tab suspension cannot create a stale PNG download');
  assert.equal(staleHiddenCapture.status,hiddenCapture.status,'late PNG completion preserves the hidden-tab cancellation reason');
  const visibilityRetryPromise=page.waitForEvent('download',{timeout:10000});
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetVisibilityCapture.callbacks.length===2,{timeout:10000});
  await page.evaluate(()=>window.__treeAssetVisibilityCapture.callbacks[1](new Blob([Uint8Array.from([137,80,78,71])],{type:'image/png'})));
  const visibilityRetry=await visibilityRetryPromise;
  assert.match(visibilityRetry.suggestedFilename(),/^tree-preview-source-lod0-sha256-/,'a fresh preview can be downloaded after returning to the visible tab');
  await page.evaluate(()=>{
    const capture=window.__treeAssetVisibilityCapture;
    HTMLCanvasElement.prototype.toBlob=capture.originalToBlob;
    URL.createObjectURL=capture.originalCreateObjectURL;
  });

  await page.evaluate(() => {
    const capture={callbacks:[],createdUrls:0,originalToBlob:HTMLCanvasElement.prototype.toBlob,originalCreateObjectURL:URL.createObjectURL};
    window.__treeAssetLodCapture=capture;
    HTMLCanvasElement.prototype.toBlob=function(callback){capture.callbacks.push(callback);};
    URL.createObjectURL=function(blob){capture.createdUrls++;return capture.originalCreateObjectURL.call(URL,blob);};
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetLodCapture.callbacks.length===1,undefined,{timeout:10000});
  await page.locator('#lod').selectOption('0');
  await page.waitForFunction(()=>!document.querySelector('#save-preview').disabled,undefined,{timeout:10000});
  const lodChange=await page.evaluate(()=>({status:document.querySelector('#preview-export-status').textContent,
    selectedLOD:document.querySelector('#lod').value,saveDisabled:document.querySelector('#save-preview').disabled}));
  assert.match(lodChange.status,/Preview changed while preparing the PNG/i,'changing LOD cancels an encoding request for the previous applied view');
  assert.equal(lodChange.selectedLOD,'0');
  assert.equal(lodChange.saveDisabled,false,'a fresh preview can be requested for the newly selected LOD');
  const staleLodCapture=await page.evaluate(()=>{
    const capture=window.__treeAssetLodCapture;
    capture.callbacks[0](new Blob([Uint8Array.from([1,2,3])],{type:'image/png'}));
    const result={createdUrls:capture.createdUrls,status:document.querySelector('#preview-export-status').textContent};
    HTMLCanvasElement.prototype.toBlob=capture.originalToBlob;
    URL.createObjectURL=capture.originalCreateObjectURL;
    return result;
  });
  assert.equal(staleLodCapture.createdUrls,0,'late PNG encoding for the superseded LOD creates no download URL');
  assert.equal(staleLodCapture.status,lodChange.status,'late encoding does not replace the LOD-change cancellation feedback');
  await page.locator('#lod').selectOption('1');

  const [previewDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-preview').click(),
  ]);
  await page.waitForFunction(() => document.querySelector('#preview-export-status').textContent.startsWith('Preview PNG download requested'));
  assert.match(previewDownload.suggestedFilename(), new RegExp(`source-lod0-sha256-${coniferHashes[0]}-lod1-sha256-${coniferHashes[1]}-lod1-`),
    'preview export identity and selected LOD must follow the successfully applied replacement pair');

  await page.evaluate(()=>{
    const state={originalToBlob:HTMLCanvasElement.prototype.toBlob,nullNext:true};
    HTMLCanvasElement.prototype.toBlob=function(callback,...args){
      if(state.nullNext){state.nullNext=false;callback(null);return;}
      return state.originalToBlob.call(this,callback,...args);
    };
    window.__treeAssetNullPng=state;
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>document.querySelector('#preview-export-status').textContent
    ==='Could not save preview PNG: The browser did not produce a PNG image.');
  assert.equal(await page.locator('#save-preview').isEnabled(),true,'a null PNG encoder result releases the preview save control');
  assert.equal(await page.locator('#download-diagnostics').isEnabled(),true,'a null PNG result leaves tree diagnostics available');
  const nullEncoderRetryPromise=page.waitForEvent('download');
  await page.locator('#save-preview').click();
  const nullEncoderRetry=await nullEncoderRetryPromise;
  assert.match(nullEncoderRetry.suggestedFilename(),/^tree-preview-source-lod0-sha256-/,
    'the next native PNG encode downloads successfully after the null result');
  await page.waitForFunction(()=>document.querySelector('#preview-export-status').textContent.startsWith('Preview PNG download requested'));
  await page.evaluate(()=>{HTMLCanvasElement.prototype.toBlob=window.__treeAssetNullPng.originalToBlob;});

  await page.waitForFunction(()=>!document.querySelector('#download-diagnostics').disabled,{timeout:30000});
  await page.evaluate(()=>{window.__treeAssetDiagnosticExport.holdCleanup=true;});
  const diagnosticsDownloadPromise=page.waitForEvent('download',{timeout:10000});
  await page.locator('#download-diagnostics').click();
  const diagnosticsDownload=await diagnosticsDownloadPromise;
  assert.match(diagnosticsDownload.suggestedFilename(),/^tree-asset-diagnostics-\d+\.json$/);
  const exportedDiagnostics=JSON.parse(readFileSync(await diagnosticsDownload.path(),'utf8'));
  assert.equal(exportedDiagnostics.diagnostics.inputIdentifiers.lod0.sha256,coniferHashes[0],
    'diagnostics export records the committed conifer LOD0 source bytes');
  assert.equal(exportedDiagnostics.diagnostics.inputIdentifiers.lod1.sha256,coniferHashes[1],
    'diagnostics export records the committed conifer LOD1 source bytes');
  const pendingDiagnostics=await page.evaluate(async()=>{
    const state=window.__treeAssetDiagnosticExport,url=state.urls.at(-1);
    return {url,text:await (await fetch(url)).text(),heldTimers:state.heldTimers.size};
  });
  assert.equal(pendingDiagnostics.heldTimers,1,'the diagnostics Blob remains in its browser-consumption grace period');

  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(identity=>{
    const diagnostics=window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready&&!diagnostics.loading&&!diagnostics.error
      &&diagnostics.inputIdentifiers?.lod0.sha256===identity.lod0.sha256;
  },oakIdentity,{timeout:60000});
  const afterDifferentPair=await page.evaluate(async url=>({
    current:window.__treeAssetLab.diagnostics().inputIdentifiers,
    text:await (await fetch(url)).text(),
    revoked:window.__treeAssetDiagnosticExport.revoked.includes(url),
  }),pendingDiagnostics.url);
  assert.deepEqual(afterDifferentPair.current,oakIdentity,'the live lab has applied the different oak source pair');
  assert.equal(afterDifferentPair.text,pendingDiagnostics.text,'the pending diagnostics URL retains the exact click-time conifer snapshot');
  assert.equal(afterDifferentPair.revoked,false,'source replacement does not revoke an accepted diagnostics download URL');
  const diagnosticsUrlCleanup=await page.evaluate(url=>{
    const state=window.__treeAssetDiagnosticExport;
    [...state.heldTimers.values()][0]?.();
    const result={revoked:state.revoked.includes(url),heldTimers:state.heldTimers.size};
    return result;
  },pendingDiagnostics.url);
  assert.deepEqual(diagnosticsUrlCleanup,{revoked:true,heldTimers:0},'the normal grace timer still releases the diagnostics URL');

  const pagehideDiagnosticsPromise=page.waitForEvent('download',{timeout:10000});
  await page.locator('#download-diagnostics').click();
  await pagehideDiagnosticsPromise;
  const pendingPagehideDiagnostics=await page.evaluate(()=>({
    url:window.__treeAssetDiagnosticExport.urls.at(-1),
    heldTimers:window.__treeAssetDiagnosticExport.heldTimers.size,
  }));
  assert.equal(pendingPagehideDiagnostics.heldTimers,1,'a second diagnostics URL is still in its browser-consumption grace period');
  const pagehideDiagnosticsCleanup=await page.evaluate(url=>{
    const state=window.__treeAssetDiagnosticExport;
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    return {revoked:state.revoked.includes(url),heldTimers:state.heldTimers.size,
      status:document.querySelector('#diagnostics-download-status').textContent};
  },pendingPagehideDiagnostics.url);
  assert.equal(pagehideDiagnosticsCleanup.revoked,true,'pagehide immediately revokes a pending diagnostics URL');
  assert.equal(pagehideDiagnosticsCleanup.heldTimers,0,'pagehide clears the diagnostics grace timer');
  assert.match(pagehideDiagnosticsCleanup.status,/Download requested/,'pagehide cleanup preserves completed download feedback');
  await page.evaluate(()=>window.__treeAssetDiagnosticExport.restoreTimers());

  await page.evaluate(()=>{
    const prototype=Blob.prototype,descriptor=Object.getOwnPropertyDescriptor(prototype,'arrayBuffer'),original=descriptor.value;
    const state={reads:[],restore:()=>Object.defineProperty(prototype,'arrayBuffer',descriptor)};
    Object.defineProperty(prototype,'arrayBuffer',{...descriptor,value:function(){
      if(this.name!=='conifer-lod0.glb'&&this.name!=='conifer-lod1.glb')return original.call(this);
      const read={file:this,name:this.name,resolve:undefined,promise:undefined};
      read.promise=new Promise(resolve=>{read.resolve=resolve;});
      state.reads.push(read);
      return read.promise;
    }});
    state.resolveRange=async(start,end)=>{
      const reads=state.reads.slice(start,end);
      await Promise.all(reads.map(async read=>read.resolve(await original.call(read.file))));
      await Promise.all(reads.map(read=>read.promise));
    };
    window.__treeAssetFileReads=state;
  });
  await page.locator('#lod0-file').setInputFiles(replacementLod0);
  await page.locator('#lod1-file').setInputFiles(replacementLod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(()=>window.__treeAssetFileReads.reads.length===2,{timeout:10000});
  await page.evaluate(()=>{
    window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));
    window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));
  });
  assert.match(await page.locator('#status').textContent(),/cancelled while leaving this page/i,
    'pagehide explains that the pending file read was cancelled');
  assert.equal(await page.locator('#load-assets').isEnabled(),true,'returning releases the cancelled file-read controls');
  assert.deepEqual(await page.evaluate(()=>window.__treeAssetLab.diagnostics().inputIdentifiers),oakIdentity,
    'cancelling the pending read retains the last committed source pair');

  await page.locator('#load-assets').click();
  await page.waitForFunction(()=>window.__treeAssetFileReads.reads.length===4,{timeout:10000});
  await page.evaluate(()=>window.__treeAssetFileReads.resolveRange(0,2));
  await page.waitForTimeout(0);
  assert.equal(await page.locator('#load-assets').isDisabled(),true,
    'a stale read completion cannot release the newer replacement retry');
  assert.match(await page.locator('#status').textContent(),/Reading selected tree asset files/,
    'the stale cancellation cannot replace the retry feedback');
  assert.deepEqual(await page.evaluate(()=>window.__treeAssetLab.diagnostics().inputIdentifiers),oakIdentity,
    'the cancelled completion cannot commit its prepared source pair');

  await page.evaluate(()=>window.__treeAssetFileReads.resolveRange(2,4));
  await page.waitForFunction(identity=>{
    const diagnostics=window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready&&!diagnostics.loading&&!diagnostics.error
      &&diagnostics.inputIdentifiers?.lod0.sha256===identity;
  },coniferHashes[0],{timeout:60000});
  const retryIdentity=await page.evaluate(()=>window.__treeAssetLab.diagnostics().inputIdentifiers);
  assert.equal(retryIdentity.lod0.sha256,coniferHashes[0],
    'a fresh retry commits the selected replacement LOD0 after the cancelled read is ignored');
  assert.equal(retryIdentity.lod1.sha256,coniferHashes[1],
    'a fresh retry commits the selected replacement LOD1 after the cancelled read is ignored');
  await page.evaluate(()=>window.__treeAssetFileReads.restore());

  await page.evaluate(()=>{
    const originalToBlob=HTMLCanvasElement.prototype.toBlob;
    const originalSetTimeout=window.setTimeout.bind(window),originalClearTimeout=window.clearTimeout.bind(window);
    const state={callbacks:[],deadline:undefined,deadlineCleared:false,createdUrls:0,
      originalCreateObjectURL:URL.createObjectURL,holdDeadline:true};
    HTMLCanvasElement.prototype.toBlob=function(callback){state.callbacks.push(callback);};
    URL.createObjectURL=function(blob){state.createdUrls++;return state.originalCreateObjectURL.call(URL,blob);};
    window.setTimeout=(callback,delay,...args)=>{
      if(state.holdDeadline&&delay===15000){state.deadline=callback;return -500;}
      return originalSetTimeout(callback,delay,...args);
    };
    window.clearTimeout=id=>{if(id===-500){state.deadlineCleared=true;return;}originalClearTimeout(id);};
    state.restore=()=>{HTMLCanvasElement.prototype.toBlob=originalToBlob;URL.createObjectURL=state.originalCreateObjectURL;
      window.setTimeout=originalSetTimeout;window.clearTimeout=originalClearTimeout;};
    window.__treeAssetPreviewTimeout=state;
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetPreviewTimeout.callbacks.length===1,{timeout:10000});
  const timeoutStatus=await page.evaluate(()=>{
    window.__treeAssetPreviewTimeout.deadline();
    return {status:document.querySelector('#preview-export-status').textContent,
      saveDisabled:document.querySelector('#save-preview').disabled,
      diagnosticsDisabled:document.querySelector('#download-diagnostics').disabled,
      deadlineCleared:window.__treeAssetPreviewTimeout.deadlineCleared};
  });
  assert.match(timeoutStatus.status,/encoding exceeded 15 seconds/i,'the stalled encoder reports its timeout');
  assert.equal(timeoutStatus.saveDisabled,false,'the timed-out preview releases the save control');
  assert.equal(timeoutStatus.diagnosticsDisabled,false,'the timed-out preview leaves diagnostics available');
  assert.equal(timeoutStatus.deadlineCleared,true,'invalidating the timed-out request clears its deadline');
  const staleTimeoutEncode=await page.evaluate(()=>{
    const state=window.__treeAssetPreviewTimeout;
    state.callbacks[0](new Blob([Uint8Array.from([1,2,3])],{type:'image/png'}));
    return {createdUrls:state.createdUrls,status:document.querySelector('#preview-export-status').textContent};
  });
  assert.equal(staleTimeoutEncode.createdUrls,0,'a late encoder callback after timeout cannot create a download');
  assert.equal(staleTimeoutEncode.status,timeoutStatus.status,'a late callback preserves timeout feedback');
  const timedRetry=page.waitForEvent('download',{timeout:10000});
  await page.evaluate(()=>{window.__treeAssetPreviewTimeout.holdDeadline=false;});
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>window.__treeAssetPreviewTimeout.callbacks.length===2,{timeout:10000});
  await page.evaluate(()=>window.__treeAssetPreviewTimeout.callbacks[1](new Blob([Uint8Array.from([137,80,78,71])],{type:'image/png'})));
  const timedRetryDownload=await timedRetry;
  assert.match(timedRetryDownload.suggestedFilename(),/^tree-preview-source-lod0-sha256-/,
    'a fresh preview downloads successfully after timeout');
  await page.evaluate(()=>window.__treeAssetPreviewTimeout.restore());

  await page.evaluate(()=>{
    const prototype=HTMLCanvasElement.prototype,original=prototype.getContext;
    const state={failed:false};
    prototype.getContext=function(type,...args){
      if(type==='2d'&&!state.failed){state.failed=true;return null;}
      return original.call(this,type,...args);
    };
    state.restore=()=>{prototype.getContext=original;};
    window.__treeAssetSnapshotContextFailure=state;
  });
  await page.locator('#save-preview').click();
  await page.waitForFunction(()=>document.querySelector('#preview-export-status').textContent
    ==='Could not save preview PNG: The browser could not allocate a PNG snapshot canvas.');
  assert.equal(await page.locator('#save-preview').isEnabled(),true,
    'a snapshot context allocation failure releases the preview save control');
  assert.equal(await page.locator('#download-diagnostics').isEnabled(),true,
    'snapshot allocation failure leaves diagnostics available');
  await page.evaluate(()=>window.__treeAssetSnapshotContextFailure.restore());
  const contextRetry=page.waitForEvent('download',{timeout:10000});
  await page.locator('#save-preview').click();
  const contextRetryDownload=await contextRetry;
  assert.match(contextRetryDownload.suggestedFilename(),/^tree-preview-source-lod0-sha256-/,
    'preview saving succeeds after snapshot context allocation recovers');

  await page.evaluate(() => {
    const retired = window.__treeAssetLab.family;
    let calls = 0;
    retired.dispose = () => { calls++; throw new Error('controlled retired family disposal failure'); };
    window.__treeAssetRetiredFamily = retired;
    window.__treeAssetRetiredDisposeCalls = () => calls;
  });
  await page.locator('#lod0-file').setInputFiles(lod0);
  await page.locator('#lod1-file').setInputFiles(lod1);
  await page.locator('#load-assets').click();
  await page.waitForFunction(() => {
    const diagnostics = window.__treeAssetLab?.diagnostics();
    return diagnostics?.ready && !diagnostics.loading
      && diagnostics.error?.includes('old-resource cleanup failed')
      && !document.querySelector('#save-preview').disabled
      && !document.querySelector('#download-diagnostics').disabled;
  }, undefined, { timeout: 60000 });
  const cleanupFailure = await page.evaluate(() => {
    const lab = window.__treeAssetLab, diagnostics = lab.diagnostics();
    return {
      retiredFamilyDisposeCalls: window.__treeAssetRetiredDisposeCalls(),
      newFamilyApplied: lab.family !== window.__treeAssetRetiredFamily,
      ready: diagnostics.ready,
      loading: diagnostics.loading,
      error: diagnostics.error,
      lod0: diagnostics.inputIdentifiers?.lod0.sha256,
      lod1: diagnostics.inputIdentifiers?.lod1.sha256,
      retryEnabled: !document.querySelector('#load-assets').disabled,
      previewEnabled: !document.querySelector('#save-preview').disabled,
      diagnosticsEnabled: !document.querySelector('#download-diagnostics').disabled,
    };
  });
  assert.equal(cleanupFailure.retiredFamilyDisposeCalls, 1, 'retired-family cleanup failure is observed once');
  assert.equal(cleanupFailure.newFamilyApplied, true, 'a retired-resource cleanup failure does not roll back the committed replacement');
  assert.equal(cleanupFailure.ready, true, 'the newly applied tree family remains ready');
  assert.equal(cleanupFailure.loading, false, 'the replacement leaves its loading state after cleanup failure');
  assert.match(cleanupFailure.error, /old-resource cleanup failed: controlled retired family disposal failure/,
    'the preserved new family reports that retired resources may remain');
  assert.equal(cleanupFailure.lod0, oakIdentity.lod0.sha256, 'the applied LOD0 identity belongs to the committed oak pair');
  assert.equal(cleanupFailure.lod1, oakIdentity.lod1.sha256, 'the applied LOD1 identity belongs to the committed oak pair');
  assert.equal(cleanupFailure.retryEnabled, true, 'the user can retry after the cleanup warning');
  assert.equal(cleanupFailure.previewEnabled, true, 'the new pair remains available for PNG capture');
  assert.equal(cleanupFailure.diagnosticsEnabled, true, 'the new pair remains available for diagnostics');

  assert.deepEqual(errors, []);
  console.log('Tree Asset Lab replacement PASS: staged replacement stays atomic; stale file reads and PNG callbacks are rejected; a null PNG encoder result remains retryable.');
} finally {
  if (browser) await browser.close();
  if (gpuLock) await gpuLock.release();
}
