/** Exact annual-sample illustration review; never manufactures a composition packet. */
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesOwner,type AnnualSpeciesFileRole} from './annual-species-population-import.ts';
import {readBiologicalPackage,type BiologicalPackage} from './species-biological-package.ts';
import {sameCompositionJson} from './species-composition-bytes.ts';
import {refKey,type JsonObject} from './species-composition-sources.ts';

type ExactRef=Readonly<{id:string;revision:number}>;
type RepresentativeIdentity=Readonly<{kind:'representative';sampleKey:string;derivation:{algorithm:{id:string;version:string};seed:string}}>;
type AnnualSpecimenSubject=Readonly<{kind:'species';ref:ExactRef}|{kind:'individual';ref:ExactRef;name:string;identity:RepresentativeIdentity}>;
export type AnnualSpecimenProvenance=Readonly<{kind:'charactercreator-glb'|'imported-glb';exporter:{id:string;version:string};glb:{id:string;path:string;sha256:string;byteLength:number};credits:JsonObject;assetInventory:'declared-complete';assetCount:number;declaredLicenseCount:number;unresolvedLicenseCount:number}>;
export type AnnualSpecimenChoice=Readonly<{id:string;revision:number;name:string;species:ExactRef;speciesName:string;subject:AnnualSpecimenSubject;provenance:AnnualSpecimenProvenance}>;
export type AnnualSpecimenReview={biological:BiologicalPackage;choices:readonly AnnualSpecimenChoice[];row:JsonObject};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual specimen: ${message}`);};
const equal=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
function snapshot(bytes:Uint8Array,max:number):Uint8Array{
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original missing or exceeds its byte limit');
 need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return bytes.slice();
}
/** Every preview reopens the annual originals and full artifact closure. Decoded
 * bundle/entries are transient; callers retain only ZIP original and choice labels. */
export async function reviewAnnualSpeciesSpecimen(input:Uint8Array,annual:AnnualSpeciesAttachment,row:JsonObject,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AnnualSpecimenReview>{
 need(annual.refinement.rows.includes(row),'sample is not the inspected retained annual row');
 const zip=snapshot(input,32*1024*1024),limits={refinement:32*1024*1024,speciesCompositionLedger:32*1024*1024,compositionSource:16*1024*1024,annualBody:16*1024*1024};
 const originals=Object.fromEntries((Object.keys(limits) as AnnualSpeciesFileRole[]).map(role=>[role,snapshot(annual.originals[role],limits[role])])) as AnnualSpeciesAttachment['originals'];
 const context={...owner,envelopeBytes:snapshot(owner.envelopeBytes,1024*1024),annualBytes:snapshot(owner.annualBytes,16*1024*1024)};
 const selected=JSON.parse(JSON.stringify(row)) as JsonObject,refinementPin=annual.refinement.refinementSha256,bundlePin=annual.refinement.speciesSource.bundleSha256;
 const pins=JSON.parse(JSON.stringify(annual.pins)) as AnnualSpeciesAttachment['pins'],guard=()=>need(current(),'owner/sample/request retired');guard();
 const fresh=await reviewAnnualSpeciesPopulationOriginals(originals,context);guard();
 need(fresh.refinement.refinementSha256===refinementPin&&fresh.refinement.speciesSource.bundleSha256===bundlePin,'fresh refinement or exact bundle pin differs');
 need(sameCompositionJson(fresh.pins,pins),'fresh annual original pins differ');
 const inspected=fresh.refinement.rows.find((item:JsonObject)=>item.year===selected.year&&item.effectiveNs===selected.effectiveNs&&item.sourceTick===selected.sourceTick);
 need(inspected&&sameCompositionJson(inspected,selected),'fresh exact inspected annual row differs');
 const biological=await readBiologicalPackage(new Blob([zip.slice().buffer]),new Set([bundlePin]));guard();
 need(biological.bundleSha256===bundlePin,'packaged original bundle.json differs from exact refinement Species pin');
 const choices=annualSpecimenChoices(biological,inspected);
 guard();need(annual.refinement.rows.includes(row)&&sameCompositionJson(row,selected)&&annual.refinement.refinementSha256===refinementPin&&annual.refinement.speciesSource.bundleSha256===bundlePin&&sameCompositionJson(annual.pins,pins),'retained sample or pins changed during review');
 for(const role of Object.keys(limits) as AnnualSpeciesFileRole[])need(equal(annual.originals[role],originals[role]),'retained annual original changed during review');
 need(equal(owner.envelopeBytes,context.envelopeBytes)&&equal(owner.annualBytes,context.annualBytes),'retained owner original changed during review');
 need(equal(input,zip),'retained ZIP original changed during review');
 return {biological,choices,row:inspected};
}
/** Shared exact-sample eligibility for a reviewed base or proven appearance package. */
export function annualSpecimenChoices(biological:BiologicalPackage,inspected:JsonObject):AnnualSpecimenChoice[]{
 return speciesSpecimenChoicesAtInstant(biological,BigInt(inspected.effectiveNs),(inspected.population?.assignments??[]).map((assignment:JsonObject)=>assignment.species));
}
/** Shared illustrative GLB eligibility at an explicit instant and exact species
 * revisions. These references do not establish any annual assignment or count. */
export function speciesSpecimenChoicesAtInstant(biological:BiologicalPackage,instant:bigint,species:readonly ExactRef[]):AnnualSpecimenChoice[]{
 const definitions=new Map<string,JsonObject>(biological.bundle.species.map((definition:JsonObject)=>[refKey(definition),definition]));
 const individuals=new Map<string,JsonObject>(biological.bundle.individuals.map((individual:JsonObject)=>[refKey(individual),individual]));
 const containsSample=(definition:JsonObject)=>instant>=BigInt(definition.temporal.validFromNs)&&(definition.temporal.validUntilNs===null||instant<BigInt(definition.temporal.validUntilNs));
 const assignments=new Set<string>(species.map(refKey));
 // Resolve every exact assignment, including zero counts. No newer revision or
 // descendant substitutes, and a missing definition rejects the complete review.
 for(const key of assignments)need(definitions.has(key),'exact assigned species revision absent from complete bundle');
 const choices:AnnualSpecimenChoice[]=[];
 for(const representation of biological.bundle.representations){
  if(representation.kind==='recipe-reference')continue;
  // Individual-subject GLBs qualify only for an explicitly authored illustrative
  // representative, never for a named identity.kind='individual' record.
  const individual=representation.subject.kind==='individual'?individuals.get(refKey(representation.subject.ref)):null;
  if(representation.subject.kind==='individual'&&(!individual||individual.identity.kind!=='representative'||!containsSample(individual)))continue;
  const key=refKey(individual?individual.species:representation.subject.ref);if(!assignments.has(key))continue;
  const species=definitions.get(key)!;
  if(!containsSample(species))continue;
  const subject:AnnualSpecimenSubject=individual?{kind:'individual',ref:{id:individual.id,revision:individual.revision},name:individual.name,
   identity:{kind:'representative',sampleKey:individual.identity.sampleKey,derivation:{algorithm:{id:individual.identity.derivation.algorithm.id,version:individual.identity.derivation.algorithm.version},seed:individual.identity.derivation.seed}}}:
   {kind:'species',ref:{id:species.id,revision:species.revision}};
  const assets=representation.assets as JsonObject[],glb=representation.artifacts.glb as JsonObject,exporter=representation.exporter as JsonObject;
  choices.push({id:representation.id,revision:representation.revision,name:representation.name,species:{id:species.id,revision:species.revision},speciesName:species.name,subject,
   provenance:{kind:representation.kind,exporter:{id:exporter.id,version:exporter.version},glb:{id:glb.id,path:glb.path,sha256:glb.sha256,byteLength:glb.byteLength},credits:representation.credits as JsonObject,
    assetInventory:representation.assetInventory as 'declared-complete',assetCount:assets.length,
    declaredLicenseCount:assets.filter((asset:JsonObject)=>asset.license.status==='declared').length,
    unresolvedLicenseCount:assets.filter((asset:JsonObject)=>asset.license.status==='unresolved').length}});
 }
 return choices;
}
export function annualSpecimenCandidate(review:AnnualSpecimenReview,choice:AnnualSpecimenChoice):{representation:JsonObject;bytes:Uint8Array}{
 const exact=review.choices.find(item=>item.id===choice.id&&item.revision===choice.revision&&refKey(item.species)===refKey(choice.species)&&sameCompositionJson(item.subject,choice.subject));need(exact,'explicit exact representation/subject no longer qualifies at the inspected sample');
 const representation=review.biological.bundle.representations.find((item:JsonObject)=>item.id===choice.id&&item.revision===choice.revision)!;
 const bytes=review.biological.entries.get(representation.artifacts.glb.path);need(bytes,'exact representation GLB missing');return {representation,bytes:bytes!.slice()};
}
