import test from 'node:test';
import assert from 'node:assert/strict';
import { runIfComposerBuildCurrent } from '../src/creature-lab-build-generation.ts';

test('stale staged Composer build failures cannot commit cleanup or UI error state', () => {
  const effects = [];
  assert.equal(runIfComposerBuildCurrent(4, 5, () => effects.push('stale failure cleanup')), false);
  assert.deepEqual(effects, []);
  assert.equal(runIfComposerBuildCurrent(5, 5, () => effects.push('current failure cleanup')), true);
  assert.deepEqual(effects, ['current failure cleanup']);
});
