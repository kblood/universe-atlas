import test from 'node:test';
import assert from 'node:assert/strict';
import {canonicalTreeCaptureAttachmentIdentity} from '../src/tree-capture-identity.ts';

const hash='a'.repeat(64);
const first={path:'view-000/mip-0.colour.f32',bytes:64,sha256:hash};
const second={path:'view-000/mip-0.data.f32',bytes:64,sha256:'b'.repeat(64)};

test('capture attachment identity is order-independent and changes with verified input identity',()=>{
  const forward=canonicalTreeCaptureAttachmentIdentity([first,second]);
  assert.equal(canonicalTreeCaptureAttachmentIdentity([second,first]),forward);
  assert.notEqual(canonicalTreeCaptureAttachmentIdentity([{...first,sha256:'c'.repeat(64)},second]),forward);
  assert.notEqual(canonicalTreeCaptureAttachmentIdentity([{...first,bytes:68},second]),forward);
});

test('capture attachment identity rejects duplicate or malformed records',()=>{
  assert.throws(()=>canonicalTreeCaptureAttachmentIdentity([]),/at least one verified attachment/);
  assert.throws(()=>canonicalTreeCaptureAttachmentIdentity([first,first]),/duplicate/);
  assert.throws(()=>canonicalTreeCaptureAttachmentIdentity([{...first,path:'../capture.f32'}]),/Invalid/);
  assert.throws(()=>canonicalTreeCaptureAttachmentIdentity([{...first,sha256:'bad'}]),/Invalid/);
});
