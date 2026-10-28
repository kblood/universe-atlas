/** Independently reviewed annual count policies from several authored anchors.
 * Each entry keeps its own claims and originals; this is not a population model. */
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesFileRole,type AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {sameCompositionJson as same} from './species-composition-bytes.ts';
import {reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';

export const ANNUAL_SPECIES_SERIES_LIMITS=Object.freeze({entries:8,sourceBytes:32*1024*1024,derivedCategoryCells:100000});
export type AnnualSpeciesOriginalSet=Record<AnnualSpeciesFileRole,Uint8Array>;
export type AnnualSpeciesSeriesEntry={anchorId:string;attachment:AnnualSpeciesAttachment};
export type AnnualSpeciesSeries={entries:AnnualSpeciesSeriesEntry[];sourceBytes:number;target:JsonObject;
  meaning:'separately-authored-anchor-policy-contexts';derivedCategoryCells:number};
export type AnnualSpeciesSeriesAtEntry={anchorId:string;attachment:AnnualSpeciesAttachment;row:JsonObject|null;
  gaps:JsonObject[];status:'derived'|'unknown';reason:string|null};
export type AnnualSpeciesSeriesAt={effectiveNs:string;meaning:AnnualSpeciesSeries['meaning'];entries:AnnualSpeciesSeriesAtEntry[]};

const ROLES=['annualBody','compositionSource','speciesCompositionLedger','refinement'] as const;
const MAX=ANNUAL_SPECIES_SERIES_LIMITS.sourceBytes,YEAR_NS=31557600000000000n;
const LIMITS:Record<AnnualSpeciesFileRole,number>={refinement:MAX,speciesCompositionLedger:MAX,compositionSource:16*1024*1024,annualBody:16*1024*1024};
const fail=(message:string):never=>{throw new TypeError(`Annual species series: ${message}`);};
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
function current(isCurrent:()=>boolean):void {if(!isCurrent())fail('owner or selected originals changed during review');}

/** Review every four-file set anew against one exact currently retained owner.
 * Retention charges each copied original, including repeated ledgers. Only the
 * current annual original can be shared, using the existing reader's byte rule.
 * No partial series is returned if review, compatibility or freshness fails. */
export async function reviewAnnualSpeciesSeries(originalSets:readonly AnnualSpeciesOriginalSet[],owner:AnnualSpeciesOwner,isCurrent:()=>boolean):Promise<AnnualSpeciesSeries>{
  current(isCurrent);
  if(!Array.isArray(originalSets)||originalSets.length<1||originalSets.length>ANNUAL_SPECIES_SERIES_LIMITS.entries)
    fail('supply one to eight complete original sets');
  // Inspect the complete retained budget before allocating detached originals.
  let sourceBytes=0;
  for(const set of originalSets)for(const role of ROLES){
    const bytes=set?.[role];
    if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>LIMITS[role])fail(`invalid ${role} original`);
    if(role==='annualBody'&&!bytesEqual(bytes,owner.annualBytes))fail('annual original differs from current owner');
    const shared=(role==='annualBody'||role==='compositionSource')&&bytesEqual(bytes,owner.annualBytes);
    if(!shared)sourceBytes+=bytes.length;
    if(sourceBytes>MAX)fail('retained series originals exceed 32 MiB');
  }
  const inputs=originalSets.map(set=>{
    const originals={} as AnnualSpeciesOriginalSet;let retained=0;
    for(const role of ROLES){
      const bytes=set[role],shared=(role==='annualBody'||role==='compositionSource')&&bytesEqual(bytes,owner.annualBytes);
      originals[role]=shared?owner.annualBytes:bytes.slice();if(!shared)retained+=bytes.length;
    }
    return {originals,sourceBytes:retained};
  });
  current(isCurrent);
  const context={...owner};
  const entries:AnnualSpeciesSeriesEntry[]=[],anchors=new Set<string>(),anchorTimes=new Set<string>();
  const originalsByPin=new Map<string,Uint8Array>(),knownRows=new Map<number,JsonObject>(),events=new Map<string,JsonObject>();
  const derivedTimes=new Set<string>();let target:JsonObject|null=null,derivedCategoryCells=0;
  const ledger=inputs[0]!.originals.speciesCompositionLedger,annual=inputs[0]!.originals.annualBody;
  for(const input of inputs){
    if(!bytesEqual(input.originals.speciesCompositionLedger,ledger))fail('all entries must supply the exact same complete ledger original');
    if(!bytesEqual(input.originals.annualBody,annual))fail('all entries must supply the exact same annual body original');
    current(isCurrent);
    const reviewed=await reviewAnnualSpeciesPopulationOriginals(input.originals,context);
    current(isCurrent);
    const r=reviewed.refinement;
    if(target&&!same(target,r.target))fail('target run, body, arc, lineage or Atlas binding differs');
    target??=r.target;
    const anchorId=r.parents.compositionRecordSha256 as string,anchorTime=r.anchor.effectiveNs as string;
    if(anchors.has(anchorId)||anchorTimes.has(anchorTime))fail('repeated authored anchor identity or exact anchor time');
    anchors.add(anchorId);anchorTimes.add(anchorTime);
    for(const role of ROLES){
      const pin=reviewed.pins[role],bytes=input.originals[role],before=originalsByPin.get(pin.sha256);
      if(before&&!bytesEqual(before,bytes))fail('one original SHA-256 identity names contradictory bytes');
      originalsByPin.set(pin.sha256,bytes);
    }
    // Distinct composition exports may cover different inspections, but a
    // shared run/year or event ID cannot declare contradictory known content.
    for(const role of ['annualBody','compositionSource'] as const){
      const source=reviewCompositionCivSource(reviewed.parsed[role],r.target.body);
      for(const row of source.observations as JsonObject[]){
        if(row.status==='not-inspected')continue;
        const before=knownRows.get(row.year);
        if(before&&!same(before,row))fail('same-run known observation contradicts another supplied original');
        knownRows.set(row.year,row);
      }
      for(const event of reviewed.parsed[role].events as JsonObject[]){
        const before=events.get(event.id);
        if(before&&!same(before,event))fail('same-run event identity contradicts another supplied original');
        events.set(event.id,event);
      }
    }
    for(const row of r.rows as JsonObject[])if(row.status==='derived'){
      if(derivedTimes.has(row.effectiveNs))fail('two authored anchors claim derived counts at the same exact time');
      derivedTimes.add(row.effectiveNs);
      derivedCategoryCells+=row.population.assignments.length+1;
      if(derivedCategoryCells>ANNUAL_SPECIES_SERIES_LIMITS.derivedCategoryCells)fail('aggregate derived category budget exceeded');
    }
    entries.push({anchorId,attachment:{refinement:r,originals:input.originals,pins:reviewed.pins,sourceBytes:input.sourceBytes}});
  }
  entries.sort((a,b)=>{
    const left=BigInt(a.attachment.refinement.anchor.effectiveNs),right=BigInt(b.attachment.refinement.anchor.effectiveNs);
    return left<right?-1:left>right?1:0;
  });
  current(isCurrent);
  return {entries,sourceBytes,target:target!,meaning:'separately-authored-anchor-policy-contexts',derivedCategoryCells};
}

/** Look up separately attributed exact rows. Missing years are reported only
 * on their exact annual coordinate; unsupplied instants stay unknown. Anchor
 * transitions describe authored count policy, not migration or evolution. */
export function annualSpeciesSeriesAt(series:AnnualSpeciesSeries,exactNs:bigint|string):AnnualSpeciesSeriesAt {
  if(typeof exactNs!=='bigint'&&(typeof exactNs!=='string'||exactNs.length>128||!/^(0|[1-9][0-9]*|-[1-9][0-9]*)$/.test(exactNs)))
    fail('exact time must be a canonical integer string or bigint');
  const ns=BigInt(exactNs),effectiveNs=ns.toString();
  return {effectiveNs,meaning:series.meaning,entries:series.entries.map((entry):AnnualSpeciesSeriesAtEntry=>{
    const r=entry.attachment.refinement,row=(r.rows as JsonObject[]).find(item=>item.effectiveNs===effectiveNs)??null;
    const offset=ns-BigInt(r.target.atlasBinding.originNs),onAnnualCoordinate=offset%YEAR_NS===0n,year=offset/YEAR_NS;
    const gaps=onAnnualCoordinate?(r.gaps as JsonObject[]).filter(gap=>year>=BigInt(gap.fromYear)&&year<=BigInt(gap.untilYear)):[];
    const outside=ns<BigInt(r.coverage.fromYear)*YEAR_NS+BigInt(r.target.atlasBinding.originNs)||
      ns>BigInt(r.coverage.untilYear)*YEAR_NS+BigInt(r.target.atlasBinding.originNs);
    return {...entry,row,gaps,status:row?.status==='derived'?'derived':'unknown',
      reason:row?row.reason:gaps.length?'years-not-supplied':outside?'outside-entry-coverage':'no-exact-supplied-sample'};
  })};
}
