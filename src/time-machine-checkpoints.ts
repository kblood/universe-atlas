import type { EraCheckpoint } from './cosmology.ts';

export type EraNavigationDirection = 'previous' | 'next';

/** Find the nearest baseline era strictly before/after a destination.
 * An optional inclusive ceiling keeps navigation inside alternate timelines. */
export function adjacentEraCheckpoint(
  checkpoints: readonly EraCheckpoint[],
  destination: bigint,
  direction: EraNavigationDirection,
  inclusiveCeiling: bigint | null = null,
): EraCheckpoint | undefined {
  if (direction !== 'previous' && direction !== 'next') throw new RangeError('Era navigation direction must be previous or next');
  if (inclusiveCeiling !== null && destination > inclusiveCeiling) return undefined;

  let nearest: EraCheckpoint | undefined;
  for (const checkpoint of checkpoints) {
    if (inclusiveCeiling !== null && checkpoint.tNs > inclusiveCeiling) continue;
    const isAdjacent = direction === 'previous'
      ? checkpoint.tNs < destination
      : checkpoint.tNs > destination;
    if (!isAdjacent) continue;

    if (!nearest || (direction === 'previous'
      ? checkpoint.tNs > nearest.tNs
      : checkpoint.tNs < nearest.tNs)) nearest = checkpoint;
  }
  return nearest;
}
