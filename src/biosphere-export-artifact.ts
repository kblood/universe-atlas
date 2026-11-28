/** Version of the JSON export envelope, independent of the generated-world version. */
export const BIOSPHERE_EXPORT_SCHEMA_VERSION = 1 as const;

/** Mark one complete lab snapshot with stable format identity. */
export function createBiosphereLabSnapshotArtifact<T extends Record<string, unknown>>(body: T) {
  return {
    ...body,
    schemaVersion: BIOSPHERE_EXPORT_SCHEMA_VERSION,
    artifact: 'biosphere-lab-snapshot' as const,
  };
}
