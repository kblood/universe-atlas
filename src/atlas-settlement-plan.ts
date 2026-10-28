/** Atlas exact-original-byte attachment and explicit reference-sphere mapping.
 * Building/Species sources are declarations only and never reviewed here. */
import {decodeAtlasSettlementPlanBytes,type AtlasSettlementPlan,samePlanDeclaration,ATLAS_SETTLEMENT_PLAN_LIMITS} from './atlas-settlement-plan-declarations.ts';
import {decodeAtlasSettlementBinding,reviewAtlasSettlementBinding,type AtlasSettlementBindingContext,type AtlasSettlementBinding} from './atlas-settlement-binding.ts';
import {atlasSettlementSha256,atlasSettlementCanonicalJson,parseAtlasSettlementJson,copyAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {reviewAtlasSettlementWorldVersions,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';
import {civilizationCanonicalJson,civilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {parseCivilizationAuthoringEnvelopeJson} from './civilization-authoring-envelope.ts';
import {decodeCivilizationObservationExport} from './civilization-observation-import.ts';
import {reviewCivilizationSpatialAttachment} from './civilization-spatial-observation-import.ts';
import {reviewCivilizationAllocationAttachment,CIVILIZATION_COHORT_REVIEW_VERSION} from './civilization-allocation-import.ts';
import type {WorldVersions} from './address.ts';
export {ATLAS_SETTLEMENT_PLAN_LIMITS};
export const ATLAS_SETTLEMENT_PLAN_PRESENTATION_VERSION='atlas-settlement-plan-presentation-1';
export const ATLAS_SETTLEMENT_PLAN_PRESENTATION_LIMITS=Object.freeze({bytes:65536,basisTolerance:1e-12,instances:4096});
export type PlanBytePin=Readonly<{sha256:string;byteLength:number}>;
export type BodyFixedAxis=readonly [number,number,number];
export type AtlasSettlementPlanPresentation=Readonly<{
  version:typeof ATLAS_SETTLEMENT_PLAN_PRESENTATION_VERSION;id:string;revision:number;integrationStatus:'proposal-only';admission:'not-integrated';
  sources:{plan:PlanBytePin;binding:PlanBytePin};context:{universeSeed:string;bodyAddress:string;sampleNs:string;versions:WorldVersions};
  mapping:{kind:'reference-sphere-local-metres-1';xAxisBodyFixed:BodyFixedAxis;yAxisBodyFixed:BodyFixedAxis;zAxisBodyFixed:BodyFixedAxis};
  claims:{physicalPlacementVerified:false;constructionEstablished:false;populationEstablished:false;suitabilityEstablished:false;sourceAuthenticityVerified:false};
}>;
export type AtlasSettlementPlanReview=Readonly<{
  status:'declarations-consistent-with-current-supplied-civ-context';admission:'not-integrated';
  plan:AtlasSettlementPlan;originalBytes:Uint8Array;originalSha256:string;bindingOriginal:PlanBytePin;
  sourceStates:{civilization:'current-supplied-declarations-only';building:'not-reviewed';species:'not-reviewed'};
  sourceAuthenticityVerified:false;buildingCapacityVerified:false;physiologicalCompatibilityAssessed:false;constructionEstablished:false;
  historicalResidenceEstablished:false;populationEstablished:false;physicalPlacementVerified:false;simulationStateChanged:false;
}>;
export type AtlasSettlementPlanContext={bindingBytes:Uint8Array;allocationBytes:Uint8Array;bindingContext:AtlasSettlementBindingContext;isCurrent?:()=>boolean};
export type AtlasSettlementPlanMappingReview=Readonly<{presentation:AtlasSettlementPlanPresentation;originalBytes:Uint8Array;originalSha256:string}>;
const error=(message:string):never=>{throw new TypeError(`Atlas settlement plan: ${message}`);};
const assert=(condition:unknown,message:string):void=>{if(!condition)error(message);};
const equal=samePlanDeclaration;
function snapshot(bytes:Uint8Array,max:number):Uint8Array{assert(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original byte stream missing or exceeds limit');assert(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable buffers are unsupported');return new Uint8Array(bytes);}
function record(value:any,keys:string[]):void{assert(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)),'closed mapping fields differ');}
function sourcePin(value:any,maximum:number):void{record(value,['sha256','byteLength']);assert(typeof value.sha256==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(value.sha256)&&Number.isSafeInteger(value.byteLength)&&value.byteLength>0&&value.byteLength<=maximum,'invalid source byte pin');}
function sample(resident:any){const o=resident.observation;return {observationKey:resident.observationKey,labBody:o.body,year:o.year,sourceTick:o.sourceTick,arcId:o.arc.id,lineageId:o.arc.lineageId};}
function tuple(row:any){return {kind:row.kind,regionId:row.regionId,cellId:row.cellId,siteId:row.siteId,settlementId:row.settlementId};}
/** Reconstruct the supplied complete canonical source context using the existing
 * Atlas readers, and reopen exact binding/allocation bytes. No cached report is evidence. */
export async function reviewAtlasSettlementPlan(planInput:Uint8Array,context:AtlasSettlementPlanContext):Promise<AtlasSettlementPlanReview>{
  const planBytes=snapshot(planInput,ATLAS_SETTLEMENT_PLAN_LIMITS.bytes),bindingBytes=snapshot(context.bindingBytes,1048576),allocationBytes=snapshot(context.allocationBytes,33554432);
  const supplied=context.bindingContext,current=context.isCurrent??(()=>true);
  const authoringText=civilizationCanonicalJson(supplied.authoring.envelope),spatialText=civilizationCanonicalJson(supplied.spatial.artifact),allocationText=civilizationCanonicalJson(supplied.allocation.document),annualText=supplied.annualBodyJson;
  assert(new TextEncoder().encode(authoringText).length<=1048576&&new TextEncoder().encode(spatialText).length<=33554432&&new TextEncoder().encode(allocationText).length<=33554432&&typeof annualText==='string'&&new TextEncoder().encode(annualText).length<=16777216,'complete source context exceeds limits');
  const expected=copyAtlasSettlementJson({allocation:{sha256:supplied.allocation.sha256,byteLength:supplied.allocation.sourceBytes},spatial:supplied.spatial.canonicalPin,annual:supplied.spatial.annualBodyPin}) as any;
  const exactContext={universeSeed:supplied.universeSeed,bodyAddress:supplied.bodyAddress,dateNs:supplied.dateNs,versions:JSON.parse(atlasSettlementCanonicalJson(supplied.versions)) as WorldVersions};
  const surfaceEvidence=supplied.surfaceEvidence?JSON.parse(atlasSettlementCanonicalJson(supplied.surfaceEvidence)):null,placeVersions=supplied.placeVersions?JSON.parse(atlasSettlementCanonicalJson(supplied.placeVersions)):undefined;
  const plan=decodeAtlasSettlementPlanBytes(planBytes),authoring=parseCivilizationAuthoringEnvelopeJson(authoringText),observations=decodeCivilizationObservationExport(annualText,authoring.envelope.binding.labBody);
  assert(observations.canonicalBodyJson===annualText,'annual source must be the complete canonical body projection');
  const annualPin=await civilizationCanonicalPin(annualText,observations.artifact.schemaVersion);assert(current(),'request retired');
  const spatial=await reviewCivilizationSpatialAttachment(new TextEncoder().encode(spatialText),observations,annualPin);assert(current(),'request retired');
  assert(equal(spatial.canonicalPin,expected.spatial)&&equal(annualPin,expected.annual),'fresh spatial/annual declarations differ');
  const decoded=await decodeAtlasSettlementBinding(bindingBytes);assert(current(),'request retired');
  const allocation=await reviewCivilizationAllocationAttachment(allocationBytes,spatial,annualText,current);assert(current(),'request retired');
  assert(equal({sha256:allocation.sha256,byteLength:allocation.sourceBytes},expected.allocation)&&civilizationCanonicalJson(allocation.document)===allocationText,'allocation original bytes differ from current retained attachment');
  assert(allocation.document.version===CIVILIZATION_COHORT_REVIEW_VERSION,'complete current cohort review envelope required');
  const bindingReview=await reviewAtlasSettlementBinding(decoded.binding,{...exactContext,authoring,spatial,allocation,annualBodyJson:annualText,surfaceEvidence,placeVersions});assert(current(),'request retired');
  assert(bindingReview.status==='current-supplied-context-only','current exact-sample binding required');
  const binding=decoded.binding,resident=allocation.residents.find(row=>row.record.recordSha256===binding.parents.residentAllocationRecordSha256),cohort=allocation.cohorts.find(row=>row.record.recordSha256===binding.parents.cohortAllocationRecordSha256);
  assert(resident?.status==='current-supplied-sources-only'&&cohort?.status==='current-supplied-sources-only'&&equal(cohort.record.parents.residentAllocation,resident.record),'current exact resident/cohort parents required');
  const r=resident!.record,c=cohort!.record,s=sample(r),d=binding.destination;
  const cell=r.allocations.find((region:any)=>region.regionId===d.regionId)?.cells.find((cell:any)=>cell.cellId===d.cellId&&cell.siteId===d.siteId),settlement=cell?.settlements.find((row:any)=>row.id===d.settlementId);
  const destination=c.destinations.find((row:any)=>equal(tuple(row),d));assert(settlement&&destination,'exact settlement destination absent');
  const originalBinding={sha256:decoded.originalSha256,byteLength:bindingBytes.length};
  assert(equal(plan.sample,s)&&equal(plan.destination,d)&&equal(plan.atlasBinding.sample,binding.observation)&&equal(plan.atlasBinding.destination,d)&&plan.atlasBinding.decisionId===binding.decision.id&&equal(plan.atlasBinding.source,originalBinding)&&equal(plan.atlasBinding.parents,binding.parents)&&equal(plan.atlasBinding.body,{universeSeed:binding.atlas.universeSeed,bodyAddress:binding.atlas.bodyAddress,originNs:binding.atlas.originNs,sampleNs:binding.atlas.sampleNs}),'plan exact binding declaration mismatch');
  const expectedResident={version:r.version,recordSha256:r.recordSha256,sample:s,destination:d,residents:settlement.residents};
  const expectedCohort={version:c.version,recordSha256:c.recordSha256,residentAllocationRecordSha256:r.recordSha256,sample:s,destination:d,budget:destination.budget,speciesBundleSha256:c.parents.speciesComposition.proposal.speciesBundle.sha256,assignments:destination.assignments,speciesUnassigned:destination.speciesUnassigned};
  const expectedResiduals={arcUnassigned:c.parents.speciesComposition.proposal.population.unassigned,cellUnallocated:cell.unallocated,notLocated:c.notLocated};
  assert(equal(plan.civ.residentAllocation,expectedResident)&&equal(plan.civ.speciesCohort,expectedCohort)&&equal(plan.civ.upstreamResidualContext,expectedResiduals),'every plan demand/residual/context declaration must equal fresh supplied Civ source values');
  const originalSha256=await atlasSettlementSha256(planBytes);assert(current(),'request retired');
  return Object.freeze({status:'declarations-consistent-with-current-supplied-civ-context',admission:'not-integrated',plan:freezeAtlasSettlementData(plan) as AtlasSettlementPlan,originalBytes:planBytes,originalSha256,bindingOriginal:originalBinding,
    sourceStates:Object.freeze({civilization:'current-supplied-declarations-only',building:'not-reviewed',species:'not-reviewed'}),sourceAuthenticityVerified:false,buildingCapacityVerified:false,physiologicalCompatibilityAssessed:false,constructionEstablished:false,historicalResidenceEstablished:false,populationEstablished:false,physicalPlacementVerified:false,simulationStateChanged:false});
}
const mappingClaims=Object.freeze({physicalPlacementVerified:false,constructionEstablished:false,populationEstablished:false,suitabilityEstablished:false,sourceAuthenticityVerified:false});
/** Strict shared symbol basis check; no normalization or inferred orientation. */
export function reviewAtlasSettlementPlanSymbolBasis(mapping:{xAxisBodyFixed:readonly number[];yAxisBodyFixed:readonly number[];zAxisBodyFixed:readonly number[]}):void {
  const axes=[mapping.xAxisBodyFixed,mapping.yAxisBodyFixed,mapping.zAxisBodyFixed] as readonly (readonly number[])[],tolerance=ATLAS_SETTLEMENT_PLAN_PRESENTATION_LIMITS.basisTolerance;
  for(const axis of axes)assert(Array.isArray(axis)&&axis.length===3&&axis.every(Number.isFinite)&&Math.abs(Math.hypot(...axis)-1)<=tolerance,'every authored basis axis must already be unit length');
  const dot=(a:readonly number[],b:readonly number[])=>a[0]!*b[0]!+a[1]!*b[1]!+a[2]!*b[2]!;
  assert(Math.abs(dot(axes[0]!,axes[1]!))<=tolerance&&Math.abs(dot(axes[0]!,axes[2]!))<=tolerance&&Math.abs(dot(axes[1]!,axes[2]!))<=tolerance,'authored basis axes must already be orthogonal');
  const [x,y,z]=axes;assert(Math.hypot(x![1]!*y![2]!-x![2]!*y![1]!-z![0]!,x![2]!*y![0]!-x![0]!*y![2]!-z![1]!,x![0]!*y![1]!-x![1]!*y![0]!-z![2]!)<=tolerance,'right-handed authored basis required');
}
export function validateAtlasSettlementPlanPresentation(value:unknown):AtlasSettlementPlanPresentation{
  const sidecar=copyAtlasSettlementJson(value) as any;record(sidecar,['version','id','revision','integrationStatus','admission','sources','context','mapping','claims']);
  assert(sidecar.version===ATLAS_SETTLEMENT_PLAN_PRESENTATION_VERSION&&sidecar.integrationStatus==='proposal-only'&&sidecar.admission==='not-integrated'&&typeof sidecar.id==='string'&&sidecar.id.trim()&&[...sidecar.id].length<=256&&Number.isSafeInteger(sidecar.revision)&&sidecar.revision>0,'invalid sidecar identity/version');
  record(sidecar.sources,['plan','binding']);sourcePin(sidecar.sources.plan,16777216);sourcePin(sidecar.sources.binding,1048576);
  record(sidecar.context,['universeSeed','bodyAddress','sampleNs','versions']);assert(typeof sidecar.context.universeSeed==='string'&&sidecar.context.universeSeed.trim()&&sidecar.context.universeSeed.length<=4096,'universe seed required');reviewAtlasSettlementBodyAddress(sidecar.context.bodyAddress);reviewAtlasSettlementDate(sidecar.context.sampleNs);reviewAtlasSettlementWorldVersions(sidecar.context.versions);
  record(sidecar.mapping,['kind','xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed']);assert(sidecar.mapping.kind==='reference-sphere-local-metres-1','unsupported presentation mapping');
  reviewAtlasSettlementPlanSymbolBasis(sidecar.mapping);
  assert(equal(sidecar.claims,mappingClaims),'unsupported presentation claims');assert(new TextEncoder().encode(atlasSettlementCanonicalJson(sidecar)).length<=65536,'sidecar exceeds 64 KiB');return freezeAtlasSettlementData(sidecar) as AtlasSettlementPlanPresentation;
}
export function atlasSettlementPlanPresentationMatches(sidecar:AtlasSettlementPlanPresentation,review:AtlasSettlementPlanReview,binding:AtlasSettlementBinding,context:AtlasSettlementBindingContext):boolean{
  const y=sidecar.mapping.yAxisBodyFixed,d=binding.point.direction;
  return equal(sidecar.sources.plan,{sha256:review.originalSha256,byteLength:review.originalBytes.length})&&equal(sidecar.sources.binding,review.bindingOriginal)&&equal(sidecar.context,{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs,versions:context.versions})&&Math.hypot(y[0]-d[0],y[1]-d[1],y[2]-d[2])<=1e-12;
}
export async function decodeAtlasSettlementPlanPresentation(bytes:Uint8Array):Promise<AtlasSettlementPlanMappingReview>{
  const originalBytes=snapshot(bytes,65536),presentation=validateAtlasSettlementPlanPresentation(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)));
  return {presentation,originalBytes,originalSha256:await atlasSettlementSha256(originalBytes)};
}
/** Authoring receives every orientation component explicitly; no inferred basis. */
export function createAtlasSettlementPlanPresentation(id:string,revision:number,mapping:AtlasSettlementPlanPresentation['mapping'],review:AtlasSettlementPlanReview,context:AtlasSettlementBindingContext):AtlasSettlementPlanPresentation{
  return validateAtlasSettlementPlanPresentation({version:ATLAS_SETTLEMENT_PLAN_PRESENTATION_VERSION,id,revision,integrationStatus:'proposal-only',admission:'not-integrated',sources:{plan:{sha256:review.originalSha256,byteLength:review.originalBytes.length},binding:review.bindingOriginal},context:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs,versions:context.versions},mapping,claims:mappingClaims});
}
