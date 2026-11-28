import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBiomePatch } from '../src/biome-ecology.ts';
import { createBiomePatchArtifact } from '../src/biome-patch-artifact.ts';

test('biome patch export identifies its envelope separately from its generator version', () => {
  const patch = generateBiomePatch({ seed: 'artifact-schema', biome: 'woodland' });
  const artifact = createBiomePatchArtifact(patch);

  assert.equal(artifact.schemaVersion, 1);
  assert.equal(artifact.artifact, 'biome-patch');
  assert.equal(artifact.version, patch.version, 'the generator version remains independently available');
  assert.equal(artifact.digest, patch.digest, 'format metadata does not change the applied patch identity');
  assert.deepEqual(artifact.config, patch.config);
  assert.deepEqual(artifact.counts, patch.counts);
  assert.deepEqual(artifact.recipeCounts, patch.recipeCounts);
  assert.deepEqual(artifact.metrics, {
    counts: patch.counts,
    recipeCounts: patch.recipeCounts,
    areaHa: patch.areaHa,
    canopyCoverEstimate: patch.canopyCoverEstimate,
    groundCoverEstimate: patch.groundCoverEstimate,
    rejected: patch.rejected,
  });
  assert.deepEqual(artifact.placements, patch.placements);

  const original = structuredClone(artifact);
  patch.config.seed = 'mutated after export';
  patch.counts.tree++;
  patch.recipeCounts.oak = (patch.recipeCounts.oak ?? 0) + 1;
  patch.placements[0].x++;
  assert.deepEqual(artifact, original, 'the exported artifact is detached from later applied-state mutation');
});
