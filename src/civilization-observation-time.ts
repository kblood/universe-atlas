import { YEAR_NS, type Ns } from './world-time.ts';

export type CivilizationObservationTimeWindow = Readonly<{
  fromYear: number;
  compiledUntilYear: number;
}>;

export type CivilizationObservationNeighbors = Readonly<{
  previousIndex: number | null;
  nextIndex: number | null;
}>;

/** Find the nearest supplied sample dates on either side of an Atlas date.
 * The caller may offer these rows for direct navigation; this never fills a gap. */
export function civilizationObservationNeighborsAt(
  dateNs: Ns,
  originNs: Ns,
  rows: readonly Readonly<{year:number}>[],
): CivilizationObservationNeighbors {
  let lower=0,upper=rows.length;
  while(lower<upper){
    const middle=Math.floor((lower+upper)/2),sampleNs=originNs+BigInt(rows[middle]!.year)*YEAR_NS;
    if(sampleNs<dateNs)lower=middle+1;else upper=middle;
  }
  return {previousIndex:lower>0?lower-1:null,nextIndex:lower<rows.length?lower:null};
}

/** Return the supplied annual row covering an absolute Atlas date.
 * The compiled end is a single boundary sample, not another annual interval. */
export function civilizationObservationIndexAt(
  dateNs: Ns,
  originNs: Ns,
  interval: CivilizationObservationTimeWindow,
  rowIndices: ReadonlyMap<number, number>,
): number | null {
  const fromNs = originNs + BigInt(interval.fromYear) * YEAR_NS;
  const untilNs = originNs + BigInt(interval.compiledUntilYear) * YEAR_NS;
  if (dateNs < fromNs || dateNs > untilNs) return null;

  if (dateNs === untilNs) return rowIndices.get(interval.compiledUntilYear) ?? null;
  const localYear = Number((dateNs - originNs) / YEAR_NS);
  return rowIndices.get(localYear) ?? null;
}
