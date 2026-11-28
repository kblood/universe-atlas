import test from 'node:test';
import assert from 'node:assert/strict';
import { canReapplyBiosphereDate } from '../src/biosphere-retained-date.ts';

test('Biosphere retained date can retry a failed view rebuild at the same date', () => {
  assert.equal(canReapplyBiosphereDate(12, '12', false, false), true);
  assert.equal(canReapplyBiosphereDate(12, '12', false, true), false);
});

test('Biosphere retained date remains available for a changed or invalid draft', () => {
  assert.equal(canReapplyBiosphereDate(12, '13', false, true), true);
  assert.equal(canReapplyBiosphereDate(12, '12', true, true), true);
  assert.equal(canReapplyBiosphereDate(undefined, '12', true, false), false);
});

test('Biosphere retained date treats integer-equivalent draft formatting as the applied date', () => {
  assert.equal(canReapplyBiosphereDate(12, '12.0', false, true), false);
  assert.equal(canReapplyBiosphereDate(12, ' 12 ', false, true), false);
  assert.equal(canReapplyBiosphereDate(12, '12.5', false, true), true);
  assert.equal(canReapplyBiosphereDate(12, '', false, true), true);
});
