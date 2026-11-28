export type CivilizationObservationArcRow = Readonly<{
  year:number;
  arcs:readonly Readonly<{id:string;lineageId:string;era:number|null}>[];
}>;
export type CivilizationObservationArcSample = Readonly<{year:number;era?:number|null}>;

/** Keep only exact samples for one arc/lineage pair; absent rows stay unknown. */
export function civilizationObservationArcTimeline(
  rows:readonly CivilizationObservationArcRow[],arcId:string,lineageId:string,
):CivilizationObservationArcSample[]{
  return rows.map(row=>{
    const arc=row.arcs.find(candidate=>candidate.id===arcId&&candidate.lineageId===lineageId);
    return arc?{year:row.year,era:arc.era}:{year:row.year};
  });
}
