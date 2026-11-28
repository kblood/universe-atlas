import test from 'node:test';
import assert from 'node:assert/strict';
import {treeCaptureFilteringState,treeCaptureInputSelectionStatus,treeCaptureLoadFailureMessage,nextTreeCaptureInputSelectionRevision,indexTreeCaptureFolderFiles} from '../src/tree-impostor-lab-state.ts';

const legacy='legacy-unassociated',weighted='coverage-weighted';

test('unloaded capture has no active filtering and selection applies on load',()=>{
  for(const requested of [legacy,weighted]){
    assert.deepEqual(treeCaptureFilteringState(null,requested),{
      filtering:null,requestedFiltering:requested,reloadRequired:false,
      message:'No capture loaded; selected mode will be used on load',
    });
  }
});

test('changing the pending mode leaves active filtering unchanged and requires reload',()=>{
  const state=treeCaptureFilteringState(legacy,weighted);
  assert.equal(state.filtering,legacy);
  assert.equal(state.requestedFiltering,weighted);
  assert.equal(state.reloadRequired,true);
  assert.match(state.message,/Active filtering: legacy-unassociated/);
  assert.match(state.message,/Selected mode: coverage-weighted/);
  assert.match(state.message,/Reload required/);
  assert.equal(treeCaptureFilteringState(legacy,legacy).reloadRequired,false,'reverting the selection cancels the mismatch');
});

test('successful matching load reports the installed mode and clears reload required',()=>{
  const pending=treeCaptureFilteringState(legacy,weighted);
  const loaded=treeCaptureFilteringState(pending.requestedFiltering,pending.requestedFiltering);
  assert.equal(loaded.filtering,weighted);
  assert.equal(loaded.requestedFiltering,weighted);
  assert.equal(loaded.reloadRequired,false);
  assert.match(loaded.message,/Active and selected modes match/);
});

test('failed reload reports old active filtering plus the new request',()=>{
  const pending=treeCaptureFilteringState(legacy,weighted);
  // A failed transaction leaves the installed capture unchanged, not the requested mode.
  const failed=treeCaptureFilteringState(legacy,pending.requestedFiltering);
  assert.deepEqual(failed,pending);
  assert.equal(failed.filtering,legacy);
  assert.equal(failed.requestedFiltering,weighted);
  assert.equal(failed.reloadRequired,true);
});

test('completion uses its loaded mode without replacing a newer pending selection',()=>{
  const started=treeCaptureFilteringState(null,legacy);
  const selectedDuringLoad=treeCaptureFilteringState(null,weighted);
  const completed=treeCaptureFilteringState(started.requestedFiltering,selectedDuringLoad.requestedFiltering);
  assert.equal(completed.filtering,legacy);
  assert.equal(completed.requestedFiltering,weighted);
  assert.equal(completed.reloadRequired,true);
  assert.match(completed.message,/Reload required/);
});

test('failed replacement states which committed source identity remains displayed',()=>{
  assert.equal(treeCaptureLoadFailureMessage('capture hash mismatch',true),
    'Capture load failed: capture hash mismatch. The source identity below still describes the last committed comparison; the rejected replacement did not change it.');
  assert.equal(treeCaptureLoadFailureMessage('missing capture folder',false),
    'Capture load failed: missing capture folder. No source comparison is committed.');
});

test('capture input selection status distinguishes drafts, committed inputs and changes during loading',()=>{
  assert.match(treeCaptureInputSelectionStatus(undefined,0),/drafts/);
  assert.match(treeCaptureInputSelectionStatus(3,3),/match the snapshot/);
  assert.match(treeCaptureInputSelectionStatus(3,4),/preview still shows the committed comparison/);
  assert.throws(()=>treeCaptureInputSelectionStatus(-1,0),/Invalid committed/);
  assert.throws(()=>treeCaptureInputSelectionStatus(0,NaN),/Invalid current/);
});

test('only source file selection advances its revision; filtering has its own draft state',()=>{
  const revision=nextTreeCaptureInputSelectionRevision(3);
  assert.equal(revision,4);
  assert.match(treeCaptureInputSelectionStatus(3,revision),/Inputs have changed/);
  const filtering=treeCaptureFilteringState(legacy,weighted);
  assert.equal(filtering.reloadRequired,true,'filtering changes require a capture reload independently');
  assert.match(treeCaptureInputSelectionStatus(3,3),/Selected inputs match/,'filtering state does not imply source files changed');
  assert.throws(()=>nextTreeCaptureInputSelectionRevision(Number.MAX_SAFE_INTEGER),/Invalid current/);
});

test('capture folder indexing binds attachments to one unambiguous root manifest',()=>{
  const manifest={name:'capture-manifest.json',webkitRelativePath:'oak/capture-manifest.json'},
    colour={name:'mip-0.colour.f32',webkitRelativePath:'oak/view-000/mip-0.colour.f32'},
    data={name:'mip-0.data.f32',webkitRelativePath:'oak/view-000/mip-0.data.f32'};
  const indexed=indexTreeCaptureFolderFiles([manifest,colour,data]);
  assert.equal(indexed.manifestFile,manifest);
  assert.equal(indexed.fileMap.get('view-000/mip-0.colour.f32'),colour);
  assert.equal(indexed.fileMap.get('view-000/mip-0.data.f32'),data);
  assert.equal(indexed.fileMap.size,3,'the root manifest itself stays addressable as a selected file');
});

test('capture folder indexing rejects nested or duplicate manifests and mixed roots',()=>{
  const manifest={name:'capture-manifest.json',webkitRelativePath:'oak/capture-manifest.json'};
  assert.throws(()=>indexTreeCaptureFolderFiles([]),/exactly one capture directory/);
  assert.throws(()=>indexTreeCaptureFolderFiles([{name:'capture-manifest.json',webkitRelativePath:'oak/nested/capture-manifest.json'}]),/exactly one capture directory/,
    'a nested manifest cannot stand in for the selected root manifest');
  assert.throws(()=>indexTreeCaptureFolderFiles([manifest,{...manifest}]),/exactly one capture directory/);
  assert.throws(()=>indexTreeCaptureFolderFiles([manifest,{name:'mip.f32',webkitRelativePath:'pine/view-000/mip.f32'}]),/same directory/);
});

test('capture folder indexing rejects traversal, empty path components, and duplicate relative paths',()=>{
  const manifest={name:'capture-manifest.json',webkitRelativePath:'oak/capture-manifest.json'};
  assert.throws(()=>indexTreeCaptureFolderFiles([manifest,{name:'payload',webkitRelativePath:'oak/../outside/payload'}]),/invalid or duplicate relative path/);
  assert.throws(()=>indexTreeCaptureFolderFiles([manifest,{name:'payload',webkitRelativePath:'oak/view-000//payload'}]),/invalid or duplicate relative path/);
  assert.throws(()=>indexTreeCaptureFolderFiles([manifest,
    {name:'first',webkitRelativePath:'oak/view-000/payload'},
    {name:'second',webkitRelativePath:'oak/view-000/payload'}]),/invalid or duplicate relative path/);
});
