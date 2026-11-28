import test from 'node:test';
import assert from 'node:assert/strict';
import {TREE_CAPTURE_MANIFEST_MAX_BYTES,validateTreeCaptureManifestFileSize} from '../src/tree-impostor-lab-state.ts';

test('browser capture manifest byte cap accepts the exact 8 MiB boundary',()=>{
  assert.equal(TREE_CAPTURE_MANIFEST_MAX_BYTES,8*1024*1024);
  assert.equal(validateTreeCaptureManifestFileSize(0),undefined);
  assert.equal(validateTreeCaptureManifestFileSize(TREE_CAPTURE_MANIFEST_MAX_BYTES),undefined);
});

test('browser capture manifest byte cap rejects oversized text before reading',()=>{
  assert.throws(()=>validateTreeCaptureManifestFileSize(TREE_CAPTURE_MANIFEST_MAX_BYTES+1),/exceeds the 8 MiB text file input limit/);
});

test('browser capture manifest byte cap rejects invalid file sizes',()=>{
  for(const size of [-1,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
    assert.throws(()=>validateTreeCaptureManifestFileSize(size),/must be a nonnegative safe integer/);
  }
});
