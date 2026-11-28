/** Atlas-owned illustration proposal; never a Civ or settlement binding. */
import type {AnnualSettlementSpeciesAttachment} from './annual-settlement-species-import.ts';
import type {WorldVersions} from './address.ts';
import type {JsonObject} from './species-composition-sources.ts';
import {atlasSettlementCanonicalJson,atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import type {AtlasAnnualCohortMarkerPresentation} from './atlas-settlement-marker.ts';

export type AnnualCohortIllustrationSelection={record:JsonObject;destination:JsonObject;assignment:JsonObject};
export function annualCohortIllustrationSelection(attachment:AnnualSettlementSpeciesAttachment,recordSha256:string|null,
  destinationIndex:number,speciesIndex:number|null,dateNs:string):AnnualCohortIllustrationSelection|null {
  const record=attachment.document.ledger.records.find((row:JsonObject)=>row.recordSha256===recordSha256);
  if(!record||record.sample.effectiveNs!==dateNs||!attachment.active.some(row=>
    row.record.recordSha256===record.recordSha256&&row.status==='current-supplied-sources-only'))return null;
  if(!Number.isInteger(destinationIndex)||destinationIndex<0||speciesIndex===null||!Number.isInteger(speciesIndex)||speciesIndex<0)return null;
  const destination=record.destinations[destinationIndex],assignment=destination?.assignments[speciesIndex];
  if(!destination||!assignment||typeof assignment.count!=='string'||!(/^[1-9][0-9]{0,4095}(?![\s\S])/).test(assignment.count))return null;
  return {record,destination,assignment};
}

export type AnnualCohortIllustrationProposal={document:JsonObject;originalBytes:Uint8Array;sha256:string;
  presentation:Omit<AtlasAnnualCohortMarkerPresentation,'token'>};
export type AnnualCohortIllustrationReplay={proposal:AnnualCohortIllustrationProposal;recordSha256:string;destinationIndex:number;speciesIndex:number;
  direction:[string,string,string];rationale:string};
const sameBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
/** Rebuild a downloaded proposal from the freshly reviewed current transport.
 * Exact canonical-byte equality checks every stored source/context/selection
 * join, schema discriminator and false claim without treating the proposal as
 * a new source of truth. */
export async function reviewAnnualCohortIllustrationReplay(bytes:Uint8Array,input:{attachment:AnnualSettlementSpeciesAttachment;universeSeed:string;
  bodyAddress:string;versions:WorldVersions;dateNs:string}):Promise<AnnualCohortIllustrationReplay>{
  if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>1024*1024)throw new TypeError('Proposal must be 1 byte–1 MiB.');
  const original=bytes.slice(),source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(original),parsed=parseAtlasSettlementJson(source);
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new TypeError('Proposal root must be an object.');
  const document=parsed as JsonObject;
  if(document.version!=='atlas-annual-cohort-illustration-1'||document.intent!=='authored-cohort-illustration')throw new TypeError('Unsupported annual cohort illustration proposal.');
  if(atlasSettlementCanonicalJson(document)!==source)throw new TypeError('Proposal bytes are not the canonical Atlas encoding.');
  const selection=document.selection as JsonObject,point=document.point as JsonObject,species=selection?.species as JsonObject;
  const recordSha256=selection?.recordSha256,destinationIndex=selection?.destinationIndex,rationale=document.rationale,direction=point?.direction;
  if(typeof recordSha256!=='string'||!Number.isSafeInteger(destinationIndex)||destinationIndex<0||
    typeof species?.id!=='string'||!Number.isSafeInteger(species.revision)||typeof species.count!=='string'||
    !Array.isArray(direction)||direction.length!==3||!direction.every(value=>typeof value==='number')||typeof rationale!=='string')
    throw new TypeError('Proposal selection, direction or rationale is malformed.');
  const record=input.attachment.document.ledger.records.find((row:JsonObject)=>row.recordSha256===recordSha256);
  const destination=record?.destinations[destinationIndex];
  const matches=(destination?.assignments as JsonObject[]|undefined)?.map((row,index)=>({row,index})).filter(({row})=>
    row.species?.id===species.id&&row.species?.revision===species.revision&&row.count===species.count)??[];
  if(matches.length!==1)throw new TypeError('Proposal species/count does not identify one assignment in the current annual transport.');
  const speciesIndex=matches[0]!.index;
  const proposal=await createAnnualCohortIllustration({attachment:input.attachment,recordSha256,destinationIndex,speciesIndex,
    universeSeed:input.universeSeed,bodyAddress:input.bodyAddress,versions:input.versions,dateNs:input.dateNs,
    direction:direction.map(value=>String(value)) as [string,string,string],rationale});
  if(!sameBytes(original,proposal.originalBytes))throw new TypeError('Proposal does not match the current transport, active parents, exact sample, Atlas context, selection or claims.');
  return {proposal,recordSha256,destinationIndex,speciesIndex,direction:direction.map(value=>String(value)) as [string,string,string],rationale};
}
export async function createAnnualCohortIllustration(input:{attachment:AnnualSettlementSpeciesAttachment;recordSha256:string;
  destinationIndex:number;speciesIndex:number;universeSeed:string;bodyAddress:string;versions:WorldVersions;dateNs:string;
  direction:readonly [string,string,string];rationale:string}):Promise<AnnualCohortIllustrationProposal>{
  const selection=annualCohortIllustrationSelection(input.attachment,input.recordSha256,input.destinationIndex,input.speciesIndex,input.dateNs);
  if(!selection)throw new TypeError('Illustrationen kræver en positiv valgt cohort ved præcis aktuel sample og aktive leverede parents.');
  const direction=input.direction.map(value=>value.trim()?Number(value):NaN) as [number,number,number];
  if(!direction.every(Number.isFinite)||Math.abs(Math.hypot(...direction)-1)>1e-12)throw new TypeError('Angiv en eksplicit enhedsretning X/Y/Z (længde 1). Retningen normaliseres ikke automatisk.');
  if(!input.rationale.trim()||input.rationale.length>4096)throw new TypeError('Angiv en begrundelse på 1–4096 tegn.');
  const {record,destination,assignment}=selection;
  const binding=record.refinement.target.atlasBinding;
  if(binding.universeSeed!==input.universeSeed||binding.bodyAddress!==input.bodyAddress)throw new TypeError('Annual-transportens præcise seed/body afviger fra illustrationens Atlas-kontekst.');
  const document={version:'atlas-annual-cohort-illustration-1',intent:'authored-cohort-illustration',
    sources:{annualTransport:{sha256:input.attachment.sha256,byteLength:input.attachment.sourceBytes}},
    atlas:{universeSeed:input.universeSeed,bodyAddress:input.bodyAddress,versions:input.versions,sampleNs:input.dateNs},
    selection:{recordSha256:record.recordSha256,observationKey:record.observationKey,anchorObservationKey:record.anchorObservationKey,
      residentObservationKey:record.residentObservationKey,refinementSha256:record.refinement.refinementSha256,
      parents:{speciesCompositionRecordSha256:record.parents.speciesComposition.recordSha256,residentAllocationRecordSha256:record.parents.residentAllocation.recordSha256},
      sample:record.sample,destinationIndex:input.destinationIndex,destination:{kind:destination.kind,settlementId:destination.settlementId??null,
        regionId:destination.regionId,cellId:destination.cellId,siteId:destination.siteId},species:{id:assignment.species.id,revision:assignment.species.revision,count:assignment.count}},
    point:{frame:'body-fixed-unit-direction',direction,projection:'reference-sphere-illustration'},rationale:input.rationale,
    claims:{residents:false,settlementExistence:false,presence:false,populationActors:false,terrainContact:false,providerReady:false}};
  const canonical=atlasSettlementCanonicalJson(document),originalBytes=new TextEncoder().encode(canonical);
  // Hash the exact downloadable canonical JSON bytes, rather than a binding or
  // a producer artifact. Re-read guards belong to the owning panel's request.
  const sha256=await atlasSettlementSha256(originalBytes);
  return {document:JSON.parse(canonical),originalBytes,sha256,presentation:{kind:'annual-cohort',annualTransportSha256:input.attachment.sha256,
    recordSha256:record.recordSha256,universeSeed:input.universeSeed,bodyAddress:input.bodyAddress,sampleNs:input.dateNs,destinationIndex:input.destinationIndex,
    destinationLabel:destination.kind==='settlement'?destination.settlementId:`Cell residual ${destination.regionId} / ${destination.cellId}`,
    decisionId:record.decision.id,direction:Object.freeze(direction),species:Object.freeze({id:assignment.species.id,revision:assignment.species.revision,selectedCohortCount:assignment.count})}};
}
