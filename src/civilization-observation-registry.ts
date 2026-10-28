export const CIVILIZATION_OBSERVATION_REGISTRY_LIMITS = Object.freeze({
  imports: 32,
  sourceBytes: 32 * 1024 * 1024,
});

export function canRetainCivilizationObservationImport(
  importCount: number,
  retainedSourceBytes: number,
  incomingSourceBytes: number,
  replacedSourceBytes?: number,
): boolean {
  const { imports, sourceBytes } = CIVILIZATION_OBSERVATION_REGISTRY_LIMITS;
  if (!Number.isSafeInteger(importCount) || importCount < 0
    || !Number.isSafeInteger(retainedSourceBytes) || retainedSourceBytes < 0 || retainedSourceBytes > sourceBytes
    || !Number.isSafeInteger(incomingSourceBytes) || incomingSourceBytes < 0) return false;
  const replacing = replacedSourceBytes !== undefined;
  if (replacing && (!Number.isSafeInteger(replacedSourceBytes) || replacedSourceBytes! < 0
    || replacedSourceBytes! > retainedSourceBytes || importCount < 1)) return false;
  const nextCount = importCount - (replacing ? 1 : 0);
  const otherSourceBytes = retainedSourceBytes - (replacedSourceBytes ?? 0);
  return nextCount < imports && incomingSourceBytes <= sourceBytes - otherSourceBytes;
}
