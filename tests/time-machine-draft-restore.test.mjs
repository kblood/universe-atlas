import test from 'node:test';
import assert from 'node:assert/strict';
import {transitDraftRestoreStatus} from '../src/time-machine.ts';

test('saved transit draft status distinguishes absent, valid and rejected history records',()=>{
  const key='atlasTemporalTransitDraft',valid={years:'100',origin:'https://atlas.invalid/',hasAtlasReferrer:false};
  assert.equal(transitDraftRestoreStatus(null,key,undefined),'absent');
  assert.equal(transitDraftRestoreStatus({other:'state'},key,undefined),'absent');
  assert.equal(transitDraftRestoreStatus({[key]:null},key,undefined),'rejected');
  assert.equal(transitDraftRestoreStatus({[key]:{years:10}},key,undefined),'rejected');
  assert.equal(transitDraftRestoreStatus({[key]:valid},key,valid),'restored');
  const inherited=Object.create({[key]:valid});
  assert.equal(transitDraftRestoreStatus(inherited,key,undefined),'absent');
});
