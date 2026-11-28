import test from 'node:test';
import assert from 'node:assert/strict';
import { createBiosphereLabSnapshotArtifact } from '../src/biosphere-export-artifact.ts';

test('Biosphere Lab JSON snapshot identifies its format independently from its model version', () => {
  const body = {
    world: { version: 'biosphere-lab-4', digest: '12345678' },
    dated: { dateMyr: 100, digest: '87654321' },
    mode: 'community',
  };
  const artifact = createBiosphereLabSnapshotArtifact(body);

  assert.equal(artifact.schemaVersion, 1);
  assert.equal(artifact.artifact, 'biosphere-lab-snapshot');
  assert.equal(artifact.world.version, 'biosphere-lab-4', 'the generated-world version remains separate');
  assert.deepEqual({ world: artifact.world, dated: artifact.dated, mode: artifact.mode }, body,
    'the complete existing payload is preserved');

  const malformedEnvelope = createBiosphereLabSnapshotArtifact({ ...body, schemaVersion: 99, artifact: 'other' });
  assert.equal(malformedEnvelope.schemaVersion, 1, 'payload fields cannot override the format identity');
  assert.equal(malformedEnvelope.artifact, 'biosphere-lab-snapshot');
});
