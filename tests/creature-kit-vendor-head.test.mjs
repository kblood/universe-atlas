import test from 'node:test';
import assert from 'node:assert/strict';
import {readVendor,vendorHeadStatus} from '../scripts/sync-creature-kit.mjs';

test('Creature Kit receipt distinguishes committed Atlas baseline from working-tree drift',()=>{
  const vendor=readVendor(),status=vendorHeadStatus();
  assert.ok(status,'the Atlas checkout must have a readable committed HEAD');
  assert.equal(status.checked,vendor.files.length,'every declared vendor file is checked against committed HEAD');
  assert.deepEqual(status.mismatches,[],'the committed Atlas source baseline matches its vendor receipt');
  assert.deepEqual(status.unavailable,[],'all receipt paths are available in committed HEAD');
});
