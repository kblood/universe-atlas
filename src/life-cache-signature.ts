type LifeCacheInputs = {
  floraStage: string;
  faunaStage: string;
  floraAvailableKinds?: readonly string[];
  faunaAvailableArchetypes?: readonly string[];
  faunaSpecies?: readonly {id: string; creature: unknown}[];
};

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value)
      .sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

/** Identifies every input that determines cached flora residents and fauna genomes. */
export function lifeCacheSignature(waterBucket: number, life: LifeCacheInputs): string {
  const species = life.faunaSpecies?.map(({id, creature}) => [id, stableValue(creature)] as const)
    .sort(([aId, aGenome], [bId, bGenome]) => (aId < bId ? -1 : aId > bId ? 1 : 0)
      || (JSON.stringify(aGenome) < JSON.stringify(bGenome) ? -1 : JSON.stringify(aGenome) > JSON.stringify(bGenome) ? 1 : 0));
  return JSON.stringify([
    waterBucket,
    life.floraStage,
    life.faunaStage,
    life.floraAvailableKinds ?? null,
    life.faunaAvailableArchetypes ?? null,
    species ?? null,
  ]);
}
