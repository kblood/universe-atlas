import type { BiomePatch } from './biome-ecology.ts';
import { BIOME_ECOLOGY_VERSION, generateBiomePatch, normalizeBiomePatchConfig, type BiomePatchConfig } from './biome-ecology.ts';
import { parseUniqueJson } from './unique-json.ts';

/** Version of the downloadable patch envelope; independent from generator version/digest. */
export const BIOME_PATCH_ARTIFACT_SCHEMA_VERSION = 1 as const;
export const BIOME_PATCH_ARTIFACT_MAX_BYTES = 16 * 1024 * 1024;

/** Build a detached, explicitly typed export of one complete applied patch. */
export function createBiomePatchArtifact(patch: BiomePatch) {
  return {
    schemaVersion: BIOME_PATCH_ARTIFACT_SCHEMA_VERSION,
    artifact: 'biome-patch' as const,
    version: patch.version,
    config: { ...patch.config },
    digest: patch.digest,
    counts: { ...patch.counts },
    recipeCounts: { ...patch.recipeCounts },
    metrics: {
      counts: { ...patch.counts },
      recipeCounts: { ...patch.recipeCounts },
      areaHa: patch.areaHa,
      canopyCoverEstimate: patch.canopyCoverEstimate,
      groundCoverEstimate: patch.groundCoverEstimate,
      rejected: { ...patch.rejected },
    },
    placements: patch.placements.map(placement => ({ ...placement })),
  } as const;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isWellFormedUtf16(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      index++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}

function equalJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (Array.isArray(left) || Array.isArray(right)) {
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length
      && left.every((value, index) => equalJson(value, right[index]));
  }
  if (record(left) || record(right)) {
    if (!record(left) || !record(right)) return false;
    const leftKeys = Object.keys(left).sort(), rightKeys = Object.keys(right).sort();
    return leftKeys.length === rightKeys.length && leftKeys.every((key, index) =>
      key === rightKeys[index] && equalJson(left[key], right[key]));
  }
  return false;
}

/** Count UTF-8 bytes without allocating a second buffer for an imported file. */
function exceedsUtf8ByteLimit(value: string, limit: number): boolean {
  let bytes = 0;
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit <= 0x7f) bytes++;
    else if (unit <= 0x7ff) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        index++;
      } else bytes += 3; // TextEncoder encodes an unpaired surrogate as U+FFFD.
    } else bytes += 3;
    if (bytes > limit) return true;
  }
  return false;
}

/** Parse and verify a complete exported patch against the current deterministic generator. */
export function parseBiomePatchArtifact(source: string) {
  if (typeof source !== 'string' || exceedsUtf8ByteLimit(source, BIOME_PATCH_ARTIFACT_MAX_BYTES)) {
    throw new Error(`Biome patch JSON must be no larger than ${BIOME_PATCH_ARTIFACT_MAX_BYTES} bytes`);
  }
  const value = parseUniqueJson(source, 32);
  if (!record(value) || value.schemaVersion !== BIOME_PATCH_ARTIFACT_SCHEMA_VERSION || value.artifact !== 'biome-patch') {
    throw new Error('Unsupported biome patch JSON artifact');
  }
  if (value.version !== BIOME_ECOLOGY_VERSION) {
    throw new Error(`Biome patch uses generator ${String(value.version)}; this lab uses ${BIOME_ECOLOGY_VERSION}`);
  }
  if (!record(value.config)) throw new Error('Biome patch JSON is missing its complete generator config');
  const configKeys = Object.keys(value.config).sort();
  const requiredConfigKeys = ['biome', 'originX', 'originZ', 'seed', 'sizeM'];
  const allowedConfigKeys = [...requiredConfigKeys, 'blendBiome'].sort();
  if (!requiredConfigKeys.every(key => configKeys.includes(key)) || configKeys.some(key => !allowedConfigKeys.includes(key))) {
    throw new Error('Biome patch JSON config has missing or unsupported fields');
  }
  const config = normalizeBiomePatchConfig(value.config as unknown as BiomePatchConfig);
  if (config.seed.trim() !== config.seed || config.seed.length > 80 || /[\r\n]/.test(config.seed) || !isWellFormedUtf16(config.seed)) {
    throw new Error('Biome patch JSON seed is not canonical for this lab');
  }
  if (config.blendBiome === config.biome) throw new Error('Biome patch JSON cannot blend a biome with itself');
  if (config.sizeM !== 128 || config.originX !== -64 || config.originZ !== -64) {
    throw new Error('Biome patch JSON does not describe this lab’s 128 × 128 m composition area');
  }
  if (typeof value.digest !== 'string' || !/^[0-9a-f]{16}$/.test(value.digest)) {
    throw new Error('Biome patch JSON digest is malformed');
  }
  const regenerated = generateBiomePatch(config);
  if (regenerated.digest !== value.digest) throw new Error('Biome patch JSON digest does not match its regenerated placements');
  if (!equalJson(value, createBiomePatchArtifact(regenerated))) {
    throw new Error('Biome patch JSON contents do not match the deterministic patch generated from its config');
  }
  return { config: regenerated.config, digest: regenerated.digest, version: regenerated.version };
}
