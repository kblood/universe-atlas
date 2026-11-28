import test from 'node:test';
import assert from 'node:assert/strict';
import { generateBiomePatch } from '../src/biome-ecology.ts';
import { BIOME_PATCH_ARTIFACT_MAX_BYTES, createBiomePatchArtifact, parseBiomePatchArtifact } from '../src/biome-patch-artifact.ts';

test('Biome Patch JSON import verifies the complete deterministic artifact', () => {
  const patch = generateBiomePatch({ seed: 'portable-wetland-ecotone', biome: 'wetland', blendBiome: 'tundra', sizeM: 128, originX: -64, originZ: -64 });
  const artifact = createBiomePatchArtifact(patch);
  const source = JSON.stringify(artifact);

  assert.deepEqual(parseBiomePatchArtifact(source), { config: patch.config, digest: patch.digest, version: patch.version });

  const wrongDigest = structuredClone(artifact);
  wrongDigest.digest = `${wrongDigest.digest.slice(0, -1)}${wrongDigest.digest.endsWith('0') ? '1' : '0'}`;
  assert.throws(() => parseBiomePatchArtifact(JSON.stringify(wrongDigest)), /digest does not match/);

  const wrongPlacement = structuredClone(artifact);
  wrongPlacement.placements[0].x += 0.25;
  assert.throws(() => parseBiomePatchArtifact(JSON.stringify(wrongPlacement)), /contents do not match/);

  const wrongVersion = structuredClone(artifact);
  wrongVersion.version = 'biome-ecology-older';
  assert.throws(() => parseBiomePatchArtifact(JSON.stringify(wrongVersion)), /uses generator biome-ecology-older/);

  const malformedSeed = structuredClone(artifact);
  malformedSeed.config.seed = '\ud800';
  assert.throws(() => parseBiomePatchArtifact(JSON.stringify(malformedSeed)), /seed is not canonical/);

  const duplicateSchema = source.replace('"schemaVersion":', '"schemaVersion":1,"schemaVersion":');
  assert.throws(() => parseBiomePatchArtifact(duplicateSchema), /duplicate JSON object key/);
});

test('oversized patch JSON is rejected without allocating an encoded copy', () => {
  const original = globalThis.TextEncoder;
  globalThis.TextEncoder = class {
    constructor() { throw new Error('unexpected UTF-8 buffer allocation'); }
  };
  try {
    assert.throws(() => parseBiomePatchArtifact('x'.repeat(BIOME_PATCH_ARTIFACT_MAX_BYTES + 1)), /no larger than/,
      'ASCII input beyond the byte limit is rejected before encoding');
    const fourByteText = '\u{1f600}'.repeat(Math.floor(BIOME_PATCH_ARTIFACT_MAX_BYTES / 4) + 1);
    assert.ok(fourByteText.length <= BIOME_PATCH_ARTIFACT_MAX_BYTES,
      'four-byte Unicode input stays below the UTF-16 code-unit bound');
    assert.throws(() => parseBiomePatchArtifact(fourByteText), /no larger than/,
      'the UTF-8 byte count rejects oversized supplementary Unicode without encoding a copy');
  } finally {
    globalThis.TextEncoder = original;
  }
});
