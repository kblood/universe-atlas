import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRetainCivilizationObservationImport,
  CIVILIZATION_OBSERVATION_REGISTRY_LIMITS,
} from '../src/civilization-observation-registry.ts';

const { imports, sourceBytes } = CIVILIZATION_OBSERVATION_REGISTRY_LIMITS;

test('the Universe registry can retain thirty-two distinct planet imports', () => {
  assert.equal(imports, 32);
  for (let count = 0; count < imports; count++) {
    assert.equal(canRetainCivilizationObservationImport(count, 0, 1), true,
      `a small import fits while ${count} entries are retained`);
  }
  assert.equal(canRetainCivilizationObservationImport(imports, 0, 1), false,
    'the thirty-third import is rejected');
});

test('the existing 32 MiB aggregate source-byte limit remains exact', () => {
  assert.equal(sourceBytes, 32 * 1024 * 1024);
  assert.equal(canRetainCivilizationObservationImport(15, sourceBytes - 1, 1), true,
    'an import that exactly reaches the shared byte budget fits');
  assert.equal(canRetainCivilizationObservationImport(15, sourceBytes, 1), false,
    'the first byte beyond the aggregate limit is rejected');
  assert.equal(canRetainCivilizationObservationImport(15, sourceBytes + 1, 0), false,
    'an already over-budget retained registry is rejected');
});

test('replacing an existing planet import reclaims its slot and source bytes during admission', () => {
  assert.equal(canRetainCivilizationObservationImport(imports, sourceBytes, 1), false,
    'a new planet cannot exceed either full registry limit');
  assert.equal(canRetainCivilizationObservationImport(imports, sourceBytes, 1, 1), true,
    'a replacement at both limits counts the old entry and bytes as retired before admission');
  assert.equal(canRetainCivilizationObservationImport(imports, sourceBytes, 0, 0), true,
    'a zero-byte existing entry still frees one registry slot');
  assert.equal(canRetainCivilizationObservationImport(imports, sourceBytes, 1, sourceBytes + 1), false,
    'replacement accounting cannot subtract bytes that the registry does not contain');
  assert.equal(canRetainCivilizationObservationImport(0, 0, 0, 0), false,
    'replacement accounting requires an existing registry entry');
});

test('capacity checks reject unsafe or negative counts and sizes', () => {
  for (const [count, retained, incoming] of [
    [-1, 0, 0], [Number.MAX_SAFE_INTEGER + 1, 0, 0],
    [0, -1, 0], [0, Number.MAX_SAFE_INTEGER + 1, 0],
    [0, 0, -1], [0, 0, Number.MAX_SAFE_INTEGER + 1],
  ]) {
    assert.equal(canRetainCivilizationObservationImport(count, retained, incoming), false,
      `invalid capacity tuple ${count}/${retained}/${incoming} is rejected`);
  }
});
