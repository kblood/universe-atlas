/** One explicit illustrative individual pose, joined to supplied reviews and a
 * freshly reopened biological ZIP. This neither authenticates sources nor creates an actor. */
import {copyAtlasSettlementJson,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,reviewAtlasSettlementWorldVersions} from './atlas-settlement-surface-evidence.ts';
import {samePlanDeclaration,type AtlasSettlementPlanInstance} from './atlas-settlement-plan-declarations.ts';
import {validateAtlasSettlementPlanPresentation,atlasSettlementPlanPresentationMatches,type PlanBytePin,type AtlasSettlementPlanReview,type AtlasSettlementPlanMappingReview} from './atlas-settlement-plan.ts';
import type {AtlasSettlementBindingReview,AtlasSettlementBindingContext} from './atlas-settlement-binding.ts';
import type {AtlasIndividualArrangementOriginal,AtlasIndividualArrangementReview,ArrangementIndividualRef} from './atlas-settlement-individual-arrangement.ts';
import type {AtlasMembershipTransport,AtlasSettlementIndividualMembershipReview} from './atlas-settlement-individual-membership.ts';
import {readBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage} from './species-biological-package.ts';
import type {JsonObject} from './species-composition-sources.ts';

export const ATLAS_INDIVIDUAL_PREVIEW_VERSION='atlas-settlement-individual-preview-1';
export const ATLAS_INDIVIDUAL_PREVIEW_LIMITS=Object.freeze({bytes:65536,translationM:1_000_000,yawDegrees:360});
export const ATLAS_INDIVIDUAL_PREVIEW_CLAIMS=Object.freeze({sourceAuthenticityVerified:false,sourceArtifactBytesVerified:false,
  biologicalIdentityVerified:false,buildingCapacityVerified:false,physicalResidenceEstablished:false,historicalResidenceEstablished:false,
  actorPlacementEstablished:false,geometryValidated:false,rightsVerified:false,populationStateChanged:false,simulationStateChanged:false,downstreamAdmission:false});
export type AtlasSettlementIndividualPreview=Readonly<{
  version:typeof ATLAS_INDIVIDUAL_PREVIEW_VERSION;id:string;revision:number;integrationStatus:'proposal-only';admission:'not-integrated';
  sources:{arrangement:PlanBytePin;plan:PlanBytePin;planMapping:PlanBytePin;binding:PlanBytePin;membershipTransport:PlanBytePin;biologicalPackage:PlanBytePin;speciesBundle:PlanBytePin;glb:PlanBytePin};
  context:AtlasSettlementPlanMappingReview['presentation']['context']&{observationKey:string};
  selection:{individual:ArrangementIndividualRef;species:ArrangementIndividualRef;instanceRef:string;representation:ArrangementIndividualRef};
  pose:{frame:'plan-instance-local-metres-y-up-1';translationM:readonly [number,number,number];yawDegrees:number};
  claims:typeof ATLAS_INDIVIDUAL_PREVIEW_CLAIMS;
}>;
export type AtlasSettlementIndividualPreviewInput=Readonly<{
  arrangement:AtlasIndividualArrangementReview;arrangementOriginal:AtlasIndividualArrangementOriginal;
  membership:AtlasSettlementIndividualMembershipReview;membershipOriginal:AtlasMembershipTransport;
  plan:AtlasSettlementPlanReview;mapping:AtlasSettlementPlanMappingReview;
  binding:AtlasSettlementBindingReview;context:AtlasSettlementBindingContext;biologicalPackageBytes:Uint8Array;
}>;
export type AtlasSettlementIndividualPreviewReview=Readonly<{
  status:'consistent-with-supplied-reviews-only';proposal:AtlasSettlementIndividualPreview;
  bodyFixedBasis:AtlasSettlementPlanMappingReview['presentation']['mapping'];planMappingSha256:string;
  instance:AtlasSettlementPlanInstance;individual:JsonObject;species:JsonObject;representation:JsonObject;
  glbPath:string;claims:typeof ATLAS_INDIVIDUAL_PREVIEW_CLAIMS;
}>;
const same=samePlanDeclaration;
const fail=(message:string):never=>{throw new TypeError(`Atlas individual preview: ${message}`);};
function need(condition:unknown,message:string):void{if(!condition)fail(message);}
function closed(value:any,keys:string[],label:string):void{need(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)),`${label} fields differ`);}
function positive(value:any):void{need(Number.isSafeInteger(value)&&value>0,'positive safe revision required');}
function identity(value:any,max=255):void{need(typeof value==='string'&&new RegExp(`^[A-Za-z][A-Za-z0-9._:-]{0,${max}}(?![\\s\\S])`).test(value),'invalid identity');}
function ref(value:any):void{closed(value,['id','revision'],'reference');identity(value.id);positive(value.revision);}
function pin(value:any,max:number):void{closed(value,['sha256','byteLength'],'original byte pin');need(typeof value.sha256==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(value.sha256)&&Number.isSafeInteger(value.byteLength)&&value.byteLength>0&&value.byteLength<=max,'invalid original byte pin');}
function exactPin(actual:PlanBytePin,digest:string,bytes:Uint8Array,label:string):void{
  need(bytes instanceof Uint8Array&&!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer)&&same(actual,{sha256:digest,byteLength:bytes.length}),`${label} original pin differs`);
}
function exactRef(row:any,reference:ArrangementIndividualRef):boolean{return row.id===reference.id&&row.revision===reference.revision;}
function active(row:any,sample:bigint):boolean{return row.temporal.axis==='big-bang-nanoseconds'&&sample>=BigInt(row.temporal.validFromNs)&&(row.temporal.validUntilNs===null||sample<BigInt(row.temporal.validUntilNs));}
/** Closed authored proposal only. Validation grants no currentness or admission. */
export function validateAtlasSettlementIndividualPreview(input:unknown):AtlasSettlementIndividualPreview{
  const value=copyAtlasSettlementJson(input) as any;
  closed(value,['version','id','revision','integrationStatus','admission','sources','context','selection','pose','claims'],'preview');
  need(value.version===ATLAS_INDIVIDUAL_PREVIEW_VERSION&&value.integrationStatus==='proposal-only'&&value.admission==='not-integrated','unsupported version/integration');identity(value.id,127);positive(value.revision);
  closed(value.sources,['arrangement','plan','planMapping','binding','membershipTransport','biologicalPackage','speciesBundle','glb'],'sources');
  for(const [key,max] of Object.entries({arrangement:4194304,plan:16777216,planMapping:65536,binding:1048576,membershipTransport:33554432,biologicalPackage:134217728,speciesBundle:4194304,glb:33554432}))pin(value.sources[key],max);
  closed(value.context,['universeSeed','bodyAddress','sampleNs','versions','observationKey'],'context');
  need(typeof value.context.universeSeed==='string'&&value.context.universeSeed.trim()&&value.context.universeSeed.length<=4096,'bounded universe seed required');reviewAtlasSettlementBodyAddress(value.context.bodyAddress);reviewAtlasSettlementDate(value.context.sampleNs);reviewAtlasSettlementWorldVersions(value.context.versions);
  need(typeof value.context.observationKey==='string'&&value.context.observationKey.trim()&&value.context.observationKey.length<=4096,'bounded observation key required');
  closed(value.selection,['individual','species','instanceRef','representation'],'selection');ref(value.selection.individual);ref(value.selection.species);ref(value.selection.representation);identity(value.selection.instanceRef,127);
  closed(value.pose,['frame','translationM','yawDegrees'],'pose');need(value.pose.frame==='plan-instance-local-metres-y-up-1','unsupported pose frame');
  need(Array.isArray(value.pose.translationM)&&value.pose.translationM.length===3&&value.pose.translationM.every((n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&!Object.is(n,-0)&&Math.abs(n)<=ATLAS_INDIVIDUAL_PREVIEW_LIMITS.translationM),'finite bounded local translation required');
  need(typeof value.pose.yawDegrees==='number'&&Number.isFinite(value.pose.yawDegrees)&&!Object.is(value.pose.yawDegrees,-0)&&Math.abs(value.pose.yawDegrees)<=360,'finite bounded yaw required');
  need(same(value.claims,ATLAS_INDIVIDUAL_PREVIEW_CLAIMS),'unsupported claims');need(new TextEncoder().encode(atlasSettlementCanonicalJson(value)).length<=65536,'preview exceeds 64 KiB');
  return freezeAtlasSettlementData(value) as AtlasSettlementIndividualPreview;
}
/** Snapshot all inputs before awaiting fresh ZIP closure/artifact SHA-256 review.
 * Caller-supplied cached BiologicalPackage maps are deliberately not accepted.
 * Other supplied reviews must originate in their independent readers; saved or
 * fabricated reports are not evidence. Retire results when context changes. */
export async function reviewAtlasSettlementIndividualPreview(proposalInput:unknown,input:AtlasSettlementIndividualPreviewInput):Promise<AtlasSettlementIndividualPreviewReview>{
  const proposal=validateAtlasSettlementIndividualPreview(proposalInput);
  const {biologicalPackageBytes,...supplied}=input;
  need(biologicalPackageBytes instanceof Uint8Array&&biologicalPackageBytes.length>=22&&biologicalPackageBytes.length<=BIOLOGICAL_PACKAGE_LIMITS.archive&&!(typeof SharedArrayBuffer!=='undefined'&&biologicalPackageBytes.buffer instanceof SharedArrayBuffer),'bounded original biological ZIP bytes required');
  const originalBytes=biologicalPackageBytes.slice(),snapshot=structuredClone(supplied);
  const bundlePin=snapshot.membership.sourceBytePins.speciesBundle;
  pin(bundlePin,BIOLOGICAL_PACKAGE_LIMITS.bundle);
  need(same(proposal.sources.speciesBundle,bundlePin)&&snapshot.arrangement.value.membership.speciesBundleSha256===bundlePin.sha256,'current membership Species bundle pin differs');
  // A new package is decoded from an owned snapshot and retained only within
  // this call. Every declared artifact is rehashed before any entry is used.
  const biologicalPackage=await readBiologicalPackage(new Blob([originalBytes.buffer]),new Set([bundlePin.sha256]));
  exactPin(proposal.sources.biologicalPackage,biologicalPackage.archiveSha256,biologicalPackage.originalBytes,'fresh complete biological package');
  return reviewSuppliedIndividualPreview(proposal,{...snapshot,biologicalPackage});
}
type SuppliedPreviewReviewInput=Omit<AtlasSettlementIndividualPreviewInput,'biologicalPackageBytes'>&{biologicalPackage:BiologicalPackage};
function reviewSuppliedIndividualPreview(proposal:AtlasSettlementIndividualPreview,input:SuppliedPreviewReviewInput):AtlasSettlementIndividualPreviewReview{
  const {arrangement:a,arrangementOriginal:ao,membership:m,membershipOriginal:mo,plan:p,mapping,binding,context,biologicalPackage:bio}=input;
  need(a.status==='current-supplied-context-only'&&m.status==='current-supplied-context-only'&&p.status==='declarations-consistent-with-current-supplied-civ-context'&&binding.status==='current-supplied-context-only','independent current supplied-context reviews required');
  const presentation=validateAtlasSettlementPlanPresentation(mapping.presentation);
  need(atlasSettlementPlanPresentationMatches(presentation,p,binding.binding,context),'exact current plan mapping/binding/context required');
  const b=binding.binding,plan=p.plan,member=a.value.membership,selection=proposal.selection;
  need(same(proposal.context,{...presentation.context,observationKey:plan.sample.observationKey})&&proposal.context.sampleNs===a.sampleNs&&a.sampleNs===m.sampleNs,'exact observation sample differs');
  need(same(plan.atlasBinding.body,{universeSeed:b.atlas.universeSeed,bodyAddress:b.atlas.bodyAddress,originNs:b.atlas.originNs,sampleNs:b.atlas.sampleNs})&&same(plan.atlasBinding.sample,b.observation)&&same(plan.atlasBinding.destination,b.destination)&&same(plan.atlasBinding.parents,b.parents)&&plan.atlasBinding.decisionId===b.decision.id&&same(plan.atlasBinding.source,p.bindingOriginal),'exact reviewed plan/binding differs');
  need(a.originalSha256===ao.originalSha256&&same(a.value,ao.value)&&a.planSha256===p.originalSha256&&same(a.value.plan,{version:plan.version,id:plan.id,revision:plan.revision,source:proposal.sources.plan}),'exact arrangement/plan differs');
  exactPin(proposal.sources.arrangement,ao.originalSha256,ao.originalBytes,'arrangement');exactPin(proposal.sources.plan,p.originalSha256,p.originalBytes,'plan');exactPin(proposal.sources.planMapping,mapping.originalSha256,mapping.originalBytes,'plan mapping');
  need(same(proposal.sources.binding,p.bindingOriginal)&&same(presentation.sources.binding,p.bindingOriginal),'exact binding original differs');
  exactPin(proposal.sources.membershipTransport,mo.sha256,mo.originalBytes,'membership transport');
  need(a.membershipTransportSha256===m.transportSha256&&m.transportSha256===mo.sha256&&a.membershipRecordSha256===m.record.recordSha256&&member.recordSha256===m.record.recordSha256&&a.linkSha256===m.linkSha256&&same(member.transport.source,proposal.sources.membershipTransport),'exact membership record/transport differs');
  need(same(member.sample,plan.sample)&&same(member.destination,plan.destination)&&same(member.atlas,plan.atlasBinding.body)&&same(member.species,selection.species)&&same(m.record.target,{...plan.destination,species:selection.species})&&member.cohortRecordSha256===plan.civ.speciesCohort.recordSha256&&m.record.parents.cohortRecordSha256===member.cohortRecordSha256,'exact sample/cohort/species/destination differs');
  const assignment=a.assigned.find(row=>exactRef(row.individual,selection.individual)),instance=plan.instances.find(row=>row.id===selection.instanceRef);
  need(assignment&&instance&&assignment.instance.id===selection.instanceRef&&same(assignment.instance,instance)&&a.value.assignments.some(row=>exactRef(row.individual,selection.individual)&&row.instanceRef===selection.instanceRef)&&!a.unassigned.some(row=>exactRef(row.individual,selection.individual)),'individual must be explicitly assigned to the exact existing instance');
  need(instance!.allocations.some(row=>same(row.species,selection.species)&&BigInt(row.count)>0n),'existing exact-species allocation required');
  exactPin(proposal.sources.biologicalPackage,bio.archiveSha256,bio.originalBytes,'complete biological package');need(bio.byteLength===bio.originalBytes.length,'biological package length differs');
  const bundleBytes=bio.entries.get('bundle.json'),bundlePin=m.sourceBytePins.speciesBundle;
  need(bundleBytes&&same(proposal.sources.speciesBundle,bundlePin)&&same(bundlePin,m.record.sources.originalBytes.speciesBundle)&&bio.bundleSha256===bundlePin.sha256&&member.speciesBundleSha256===bio.bundleSha256&&plan.civ.speciesCohort.speciesBundleSha256===bio.bundleSha256,'exact original Species bundle pin differs');
  exactPin(proposal.sources.speciesBundle,bio.bundleSha256,bundleBytes!,'Species bundle');
  // Compare the actual retained original bundle bytes as well as the hashes.
  // mo must be the decoded transport used by m; no standalone supplied string
  // can establish this correspondence by itself.
  const encoded=mo.document.originalSources.speciesBundle;
  need(encoded.encoding==='utf8-json-text-parts'&&same({sha256:encoded.sha256,byteLength:encoded.byteLength},bundlePin)&&Array.isArray(encoded.parts)&&encoded.parts.length<=1024&&encoded.parts.every((part:unknown)=>typeof part==='string'&&part.length<=32768),'reviewed membership bundle byte source differs');
  const membershipBundle=new TextEncoder().encode(encoded.parts.join(''));
  need(membershipBundle.length===bundleBytes!.length&&membershipBundle.every((byte,index)=>byte===bundleBytes![index]),'membership and biological package original bundle bytes differ');
  const individual=bio.bundle.individuals.find((row:JsonObject)=>exactRef(row,selection.individual)),species=bio.bundle.species.find((row:JsonObject)=>exactRef(row,selection.species));
  need(individual&&species&&individual.identity.kind==='individual'&&same(individual.species,selection.species)&&m.record.sourceEvidence.individuals.some((row:JsonObject)=>exactRef(row,selection.individual)),'exact named individual/species revisions absent');
  const sample=BigInt(proposal.context.sampleNs);need(active(individual,sample)&&active(species,sample),'individual/species not applicable at this exact sample');
  const representation=bio.bundle.representations.find((row:JsonObject)=>exactRef(row,selection.representation));
  need(representation&&representation.kind!=='recipe-reference'&&representation.subject.kind==='individual'&&same(representation.subject.ref,selection.individual),'exact individual-subject GLB representation required');
  const artifact=representation.artifacts.glb,glbBytes=bio.entries.get(artifact.path);
  need(same(proposal.sources.glb,{sha256:artifact.sha256,byteLength:artifact.byteLength})&&glbBytes&&glbBytes.length===artifact.byteLength,'exact declared package GLB artifact required');
  // Detach declarations so later mutations of the caller's review objects do
  // not rewrite this result. Byte evidence remains owned by the caller.
  return freezeAtlasSettlementData({status:'consistent-with-supplied-reviews-only',proposal,bodyFixedBasis:copyAtlasSettlementJson(presentation.mapping),
    planMappingSha256:mapping.originalSha256,instance:copyAtlasSettlementJson(instance),individual:copyAtlasSettlementJson(individual),
    species:copyAtlasSettlementJson(species),representation:copyAtlasSettlementJson(representation),glbPath:artifact.path,
    claims:ATLAS_INDIVIDUAL_PREVIEW_CLAIMS}) as AtlasSettlementIndividualPreviewReview;
}
