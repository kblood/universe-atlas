/** One optional, direct appearance append beside the immutable annual biology pin. */
import {reviewAnnualSpeciesSpecimen,annualSpecimenChoices,annualSpecimenCandidate,type AnnualSpecimenChoice,type AnnualSpecimenReview} from './annual-species-specimen.ts';
import {reviewSpeciesRepresentationAppendSources,SPECIES_REPRESENTATION_APPEND_LIMITS,type SpeciesRepresentationAppendReview} from './species-representation-append.ts';
import {sameCompositionJson} from './species-composition-bytes.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner,AnnualSpeciesFileRole} from './annual-species-population-import.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualSpecimenAppendSelection=Readonly<{representation:{id:string;revision:number};appendRecordPath:string}>;
export type AnnualSpecimenSourceChoice=AnnualSpecimenChoice&Readonly<{source:'base'|'append'}>;
export type AnnualSpecimenSourcesReview={base:AnnualSpecimenReview;append:SpeciesRepresentationAppendReview|null;choices:readonly AnnualSpecimenSourceChoice[]};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual specimen append: ${message}`);};
const equal=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
function snapshot(bytes:Uint8Array,max:number):Uint8Array{
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original missing or exceeds its byte limit');
 need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return bytes.slice();
}

/** Every call reopens the annual originals and exact base ZIP before proving one
 * append. The appearance package cannot refresh Civ's original biological pin. */
export async function reviewAnnualSpecimenSources(baseBytes:Uint8Array,appearance:Readonly<{bytes:Uint8Array;selection:AnnualSpecimenAppendSelection}>|null,
 annual:AnnualSpeciesAttachment,row:JsonObject,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AnnualSpecimenSourcesReview>{
 need(baseBytes instanceof Uint8Array&&(!appearance||appearance.bytes instanceof Uint8Array),'original ZIP bytes required');
 need(!appearance||baseBytes!==appearance.bytes&&baseBytes.buffer!==appearance.bytes.buffer,'base and appearance ZIPs must not share mutable storage');
 need(baseBytes.length+(appearance?.bytes.length??0)<=SPECIES_REPRESENTATION_APPEND_LIMITS.retainedPackages,'retained ZIPs exceed combined 32 MiB limit');
 const original=snapshot(baseBytes,SPECIES_REPRESENTATION_APPEND_LIMITS.retainedPackages),extended=appearance?snapshot(appearance.bytes,SPECIES_REPRESENTATION_APPEND_LIMITS.retainedPackages):null;
 const selection=appearance?{representation:{...appearance.selection.representation},appendRecordPath:appearance.selection.appendRecordPath}:null;
 const annualPin=annual.refinement.refinementSha256,bundlePin=annual.refinement.speciesSource.bundleSha256;
 const selected=JSON.parse(JSON.stringify(row)) as JsonObject;
 const pins=JSON.parse(JSON.stringify(annual.pins)) as AnnualSpeciesAttachment['pins'];
 const limits={refinement:32*1024*1024,speciesCompositionLedger:32*1024*1024,compositionSource:16*1024*1024,annualBody:16*1024*1024};
 const originals=(Object.keys(limits) as AnnualSpeciesFileRole[]).map(role=>({role,bytes:snapshot(annual.originals[role],limits[role])}));
 const envelope=snapshot(owner.envelopeBytes,1024*1024),annualBytes=snapshot(owner.annualBytes,16*1024*1024);
 const context={universeSeed:owner.universeSeed,bodyAddress:owner.bodyAddress,labBody:owner.labBody};
 const guard=()=>{
  need(current(),'owner/sample/request retired');
  need(equal(baseBytes,original)&&(!appearance||equal(appearance.bytes,extended!)),'retained ZIP original changed');
  need(!appearance||sameCompositionJson(appearance.selection,selection),'explicit append selection changed');
  need(annual.refinement.rows.includes(row)&&sameCompositionJson(row,selected)&&annual.refinement.refinementSha256===annualPin&&annual.refinement.speciesSource.bundleSha256===bundlePin&&sameCompositionJson(annual.pins,pins),'retained annual sample or pins changed');
  for(const {role,bytes} of originals)need(equal(annual.originals[role],bytes),'retained annual original changed');
  need(equal(owner.envelopeBytes,envelope)&&equal(owner.annualBytes,annualBytes)&&owner.universeSeed===context.universeSeed&&owner.bodyAddress===context.bodyAddress&&owner.labBody===context.labBody,'retained owner original or context changed');
 };
 guard();
 const base=await reviewAnnualSpeciesSpecimen(original,annual,row,owner,()=>{guard();return true;});guard();
 const choices:AnnualSpecimenSourceChoice[]=base.choices.map(choice=>({...choice,source:'base'}));
 if(!extended||!selection)return {base,append:null,choices};
 const append=await reviewSpeciesRepresentationAppendSources({compositionBytes:original,appearanceBytes:extended,expectedCompositionBundleSha256:bundlePin,
  appendedRepresentation:selection.representation,appendRecordPath:selection.appendRecordPath},()=>{guard();return true;});guard();
 need(append.composition.archiveSha256===base.biological.archiveSha256&&append.composition.bundleSha256===base.biological.bundleSha256,'append proof reviewed a different exact base');
 const choice=annualSpecimenChoices(append.appearance,base.row).find(candidate=>candidate.id===selection.representation.id&&candidate.revision===selection.representation.revision);
 need(choice,'appended representation is not eligible for the exact assigned species and sample');
 choices.push({...choice!,source:'append'});guard();return {base,append,choices};
}

export function annualSpecimenSourceCandidate(review:AnnualSpecimenSourcesReview,choice:AnnualSpecimenSourceChoice):{representation:JsonObject;bytes:Uint8Array}{
 need(review.choices.some(candidate=>sameCompositionJson(candidate,choice)),'exact representation, subject or source changed');
 if(choice.source==='base')return annualSpecimenCandidate(review.base,choice);
 need(review.append,'appearance append not freshly proven');
 const biological=review.append!.appearance;
 return annualSpecimenCandidate({biological,row:review.base.row,choices:annualSpecimenChoices(biological,review.base.row)},choice);
}
