/** Atlas-owned consumer of the Settlement v1 declaration contract. Reopens the
 * plan and Civ membership originals; a saved Settlement report grants nothing. */
import {parseMembershipJson,membershipCanonicalString,freezeMembershipJson} from './civ-allocation/membership-json.mjs';
import {atlasSettlementSha256} from './atlas-settlement-binding-json.ts';
import {samePlanDeclaration,type AtlasSettlementPlanInstance} from './atlas-settlement-plan-declarations.ts';
import {reviewAtlasSettlementPlan} from './atlas-settlement-plan.ts';
import {reviewAtlasSettlementIndividualMembership,ATLAS_MEMBERSHIP_TRANSPORT_VERSION} from './atlas-settlement-individual-membership.ts';
import {ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS,type AtlasSettlementSpeciesLinkContext} from './atlas-settlement-species-link.ts';

export const ATLAS_INDIVIDUAL_ARRANGEMENT_VERSION='settlement-individual-arrangement-1';
export const ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES=4*1024*1024;
type Row=Record<string,any>;
export type ArrangementIndividualRef=Readonly<{id:string;revision:number}>;
export type AtlasIndividualArrangement=Row&{version:typeof ATLAS_INDIVIDUAL_ARRANGEMENT_VERSION;id:string;revision:number;
  assignments:{individual:ArrangementIndividualRef;instanceRef:string}[];unassignedIndividuals:ArrangementIndividualRef[]};
export type AtlasIndividualArrangementOriginal={originalBytes:Uint8Array;originalSha256:string;value:AtlasIndividualArrangement};
const fail=(message:string):never=>{throw new TypeError(`Atlas individual arrangement: ${message}`);};
const need=(condition:unknown,message:string):void=>{if(!condition)fail(message);};
const same=samePlanDeclaration;
function closed(value:any,keys:string[],label:string):void {
  need(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key)),`${label} fields differ`);
}
function local(value:any):void{need(typeof value==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(value),'invalid local ID');}
function text(value:any,max=4096):void{need(typeof value==='string'&&value.trim()&&[...value].length<=max,'invalid bounded text');}
function revision(value:any):void{need(Number.isSafeInteger(value)&&value>0,'invalid revision');}
function digest(value:any):void{need(typeof value==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(value),'invalid digest');}
function pin(value:any,max:number):void{closed(value,['sha256','byteLength'],'original pin');digest(value.sha256);need(Number.isSafeInteger(value.byteLength)&&value.byteLength>0&&value.byteLength<=max,'invalid original length');}
function ref(value:any):void{closed(value,['id','revision'],'individual/species reference');need(typeof value.id==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/.test(value.id),'invalid Species identity');revision(value.revision);}
function count(value:any):bigint{need(typeof value==='string'&&/^(0|[1-9][0-9]{0,4095})(?![\s\S])/.test(value),'invalid canonical count');return BigInt(value);}
function list(value:any):any[]{need(Array.isArray(value)&&value.length<=4096,'individual list exceeds 4096');return value;}
const refKey=(value:ArrangementIndividualRef)=>JSON.stringify([value.id,value.revision]);
function bytes(input:Uint8Array,max:number):Uint8Array {
  need(input instanceof Uint8Array&&input.length>0&&input.length<=max,'original byte stream exceeds bound');
  need(!(typeof SharedArrayBuffer!=='undefined'&&input.buffer instanceof SharedArrayBuffer),'shared mutable buffer unsupported');return input.slice();
}
/** Original bytes are preserved separately from the bounded, closed parsed value. */
export async function decodeAtlasSettlementIndividualArrangement(input:Uint8Array):Promise<AtlasIndividualArrangementOriginal>{
  const originalBytes=bytes(input,ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES);
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes);
  // Bound value nodes before allocating the parsed graph. The shared parser
  // below still owns JSON grammar, duplicate-key, Unicode and numeric checks.
  let at=0,preflightNodes=0;
  while(at<source.length){const char=source[at]!;
    if(/[\s,:}\]]/.test(char)){at++;continue;}
    if(char==='"'){at++;while(at<source.length){const next=source[at++]!;if(next==='\\'){at++;continue;}if(next==='"')break;}let next=at;while(next<source.length&&/[ \r\n\t]/.test(source[next]!))next++;if(source[next]!==':')preflightNodes++;}
    else if(char==='{'||char==='['){preflightNodes++;at++;}
    else{const start=at;while(at<source.length&&!/[\s,:}\]{}\[]/.test(source[at]!))at++;need(at>start,'invalid source token');preflightNodes++;}
    need(preflightNodes<=100000,'source node budget exceeded');
  }
  const value=parseMembershipJson(source,'Settlement individual arrangement','strict') as AtlasIndividualArrangement;
  let nodes=0,units=0;
  const visit=(item:any):void=>{need(++nodes<=100000,'node budget exceeded');if(typeof item==='string'){units+=item.length;need(units<=ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES,'aggregate text budget exceeded');}
    else if(item&&typeof item==='object')for(const [key,child] of Object.entries(item)){units+=key.length;need(units<=ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES,'aggregate text budget exceeded');visit(child);}};
  visit(value);need(new TextEncoder().encode(JSON.stringify(value)).length<=ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES,'compact source exceeds 4 MiB');
  closed(value,['version','id','revision','name','integrationStatus','policy','plan','membership','assignments','unassignedIndividuals'],'arrangement');
  need(value.version===ATLAS_INDIVIDUAL_ARRANGEMENT_VERSION&&value.integrationStatus==='proposal-only','unsupported version/integration');local(value.id);revision(value.revision);text(value.name,256);
  closed(value.policy,['id','version','rationale'],'policy');local(value.policy.id);text(value.policy.version,128);text(value.policy.rationale);
  closed(value.plan,['version','id','revision','source'],'plan');need(value.plan.version==='settlement-plan-1','unsupported plan version');local(value.plan.id);revision(value.plan.revision);pin(value.plan.source,16*1024*1024);
  const m=value.membership;
  closed(m,['version','meaning','transport','recordSha256','cohortRecordSha256','speciesBundleSha256','sample','destination','atlas','species','cohortCount','namedCount','unnamedRemainder','upstreamResiduals','individuals'],'membership');
  need(m.version==='civ-settlement-individual-membership-1'&&m.meaning==='selected-record-declarations-only','unsupported membership meaning');
  closed(m.transport,['version','source'],'membership transport');need(m.transport.version===ATLAS_MEMBERSHIP_TRANSPORT_VERSION,'unsupported membership transport');pin(m.transport.source,32*1024*1024);
  [m.recordSha256,m.cohortRecordSha256,m.speciesBundleSha256].forEach(digest);ref(m.species);need(count(m.cohortCount)>0n,'positive cohort required');count(m.namedCount);count(m.unnamedRemainder);
  closed(m.upstreamResiduals,['destinationSpeciesUnassigned','knownSpeciesNotLocated','proposalUnassigned','cellResidentUnallocated'],'upstream residuals');Object.values(m.upstreamResiduals).forEach(count);
  list(m.individuals).forEach(ref);for(const row of list(value.assignments)){closed(row,['individual','instanceRef'],'assignment');ref(row.individual);local(row.instanceRef);}list(value.unassignedIndividuals).forEach(ref);
  // Nested sample/destination/body shapes are checked by exact equality against
  // the freshly reviewed plan before any arrangement becomes current.
  return {originalBytes,originalSha256:await atlasSettlementSha256(originalBytes),value:freezeMembershipJson(value)};
}
export type AtlasIndividualArrangementInput={arrangementBytes:Uint8Array;planBytes:Uint8Array;membershipBytes:Uint8Array;linkBytes:Uint8Array;
  context:AtlasSettlementSpeciesLinkContext;membershipRecordSha256:string;isCurrent?:()=>boolean};
export type AtlasIndividualArrangementReview=Readonly<{status:'current-supplied-context-only';value:AtlasIndividualArrangement;
  originalSha256:string;planSha256:string;membershipTransportSha256:string;membershipRecordSha256:string;linkSha256:string;sampleNs:string;
  assigned:readonly {individual:ArrangementIndividualRef;name:string;instance:AtlasSettlementPlanInstance}[];
  unassigned:readonly {individual:ArrangementIndividualRef;name:string}[];
  summary:{assignedNamedCount:string;unassignedNamedCount:string;membershipUnnamedRemainder:string;planBuildingUnallocated:string;
    instances:readonly {instanceRef:string;speciesAllocation:string;assignedNamedCount:string;notAttributedToNamedIndividuals:string}[]};
  sourceAuthenticityVerified:false;sourceClosureVerified:false;civAuthorityVerified:false;biologicalIdentityVerified:false;
  buildingCapacityVerified:false;physicalResidenceEstablished:false;historicalResidenceEstablished:false;actorPlacementEstablished:false;
  geometryValidated:false;rightsVerified:false;populationStateChanged:false;simulationStateChanged:false;downstreamAdmission:false}>;
/** One shared current context is used for both fresh readers. No report input,
 * source-runtime import, automatic selection, layout mutation or actor creation. */
export async function reviewAtlasSettlementIndividualArrangement(input:AtlasIndividualArrangementInput):Promise<AtlasIndividualArrangementReview>{
  const arrangementBytes=bytes(input.arrangementBytes,ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES),planBytes=bytes(input.planBytes,16*1024*1024),membershipBytes=bytes(input.membershipBytes,32*1024*1024),linkBytes=bytes(input.linkBytes,1024*1024);
  const selected=input.membershipRecordSha256;digest(selected);
  const originalContext=input.context,supplied=originalContext.bindingContext;
  // Detach every declaration consumed by the two readers before awaiting a hash.
  const clone=<T>(value:T):T=>JSON.parse(membershipCanonicalString(value));
  const context:AtlasSettlementSpeciesLinkContext={bindingBytes:bytes(originalContext.bindingBytes,1024*1024),allocationBytes:bytes(originalContext.allocationBytes,32*1024*1024),compositionPacketZip:bytes(originalContext.compositionPacketZip,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.compositionZip),
    bindingContext:{...supplied,authoring:{...supplied.authoring,envelope:clone(supplied.authoring.envelope)},spatial:{...supplied.spatial,artifact:clone(supplied.spatial.artifact),canonicalPin:clone(supplied.spatial.canonicalPin),annualBodyPin:clone(supplied.spatial.annualBodyPin)},allocation:{...supplied.allocation,document:clone(supplied.allocation.document)},versions:clone(supplied.versions),surfaceEvidence:supplied.surfaceEvidence?clone(supplied.surfaceEvidence):null,placeVersions:supplied.placeVersions?clone(supplied.placeVersions):undefined}};
  const current=()=>{if(input.isCurrent&&!input.isCurrent())fail('review request retired');};current();
  const original=await decodeAtlasSettlementIndividualArrangement(arrangementBytes);current();
  const planReview=await reviewAtlasSettlementPlan(planBytes,{bindingBytes:context.bindingBytes,allocationBytes:context.allocationBytes,bindingContext:context.bindingContext,isCurrent:()=>{current();return true;}});current();
  const membership=await reviewAtlasSettlementIndividualMembership(membershipBytes,linkBytes,context,{membershipRecordSha256:selected},()=>{current();return true;});current();
  const value=original.value,plan=planReview.plan,m=value.membership,r=membership.record;
  need(value.plan.id===plan.id&&value.plan.revision===plan.revision&&same(value.plan.source,{sha256:planReview.originalSha256,byteLength:planBytes.length}),'exact original plan pin/identity differs');
  need(same(m.transport.source,{sha256:membership.transportSha256,byteLength:membershipBytes.length})&&m.recordSha256===selected,'exact original membership transport/selection differs');
  const {species,...destination}=r.target;
  need(same(m.sample,plan.sample)&&same(m.destination,plan.destination)&&same(m.atlas,plan.atlasBinding.body)&&same(destination,plan.destination)&&r.observationKey===plan.sample.observationKey,'exact sample/destination/body differs');
  need(m.cohortRecordSha256===r.parents.cohortRecordSha256&&m.cohortRecordSha256===plan.civ.speciesCohort.recordSha256&&m.speciesBundleSha256===r.sources.originalBytes.speciesBundle.sha256&&m.speciesBundleSha256===plan.civ.speciesCohort.speciesBundleSha256&&same(m.species,species),'exact cohort/species/bundle differs');
  need(m.cohortCount===r.cohortCount&&m.namedCount===r.namedCount&&m.unnamedRemainder===r.unnamedRemainder&&same(m.upstreamResiduals,r.upstreamResiduals),'current membership counts/residuals differ');
  const demand=plan.civ.speciesCohort.assignments.find((row:Row)=>same(row.species,m.species)),notLocated=plan.civ.upstreamResidualContext.notLocated.find((row:Row)=>same(row.species,m.species));
  need(demand?.count===m.cohortCount&&notLocated?.count===m.upstreamResiduals.knownSpeciesNotLocated&&m.upstreamResiduals.destinationSpeciesUnassigned===plan.civ.speciesCohort.speciesUnassigned&&m.upstreamResiduals.proposalUnassigned===plan.civ.upstreamResidualContext.arcUnassigned&&m.upstreamResiduals.cellResidentUnallocated===plan.civ.upstreamResidualContext.cellUnallocated,'plan demand/residuals differ');
  const roster=new Map<string,Row>(),ids=new Set<string>();
  for(const person of r.sourceEvidence.individuals)roster.set(refKey(person),person);
  const declared=new Set<string>();for(const person of m.individuals){const key=refKey(person);need(roster.has(key)&&!ids.has(person.id),'declared roster missing, repeated or changed');ids.add(person.id);declared.add(key);}
  need(declared.size===roster.size&&count(m.namedCount)===BigInt(roster.size)&&count(m.namedCount)+count(m.unnamedRemainder)===count(m.cohortCount),'exact named roster/count conservation differs');
  const instances=new Map(plan.instances.map(row=>[row.id,row])),used=new Set<string>(),counts=new Map<string,bigint>();
  const consume=(individual:ArrangementIndividualRef):Row=>{const key=refKey(individual);need(declared.has(key)&&!used.has(key),'partition has absent/duplicate individual');used.add(key);return roster.get(key)!;};
  const assigned=value.assignments.map(row=>{const person=consume(row.individual),instance=instances.get(row.instanceRef),allocation=instance?.allocations.find(row=>same(row.species,m.species));need(instance&&allocation,'assignment needs existing exact-species instance allocation');const amount=(counts.get(row.instanceRef)??0n)+1n;need(amount<=count(allocation!.count),'named assignment exceeds existing allocation');counts.set(row.instanceRef,amount);return {individual:row.individual,name:person.name,instance:instance!};});
  const unassigned=value.unassignedIndividuals.map(individual=>({individual,name:consume(individual).name}));need(used.size===roster.size,'every named individual requires exactly one assigned or explicit unassigned ref');
  // Conflicting repeated source-length declarations reject across the joined docs.
  const lengths=new Map<string,number>();const pins=(item:any):void=>{if(!item||typeof item!=='object')return;if(Object.hasOwn(item,'sha256')&&Object.hasOwn(item,'byteLength')){need(!lengths.has(item.sha256)||lengths.get(item.sha256)===item.byteLength,'one digest has conflicting byte lengths');lengths.set(item.sha256,item.byteLength);}Object.values(item).forEach(pins);};pins(value);pins(plan);
  const instanceSummary=plan.instances.map(instance=>{const allocation=instance.allocations.find(row=>same(row.species,m.species)),budget=allocation?count(allocation.count):0n,amount=counts.get(instance.id)??0n;return {instanceRef:instance.id,speciesAllocation:budget.toString(),assignedNamedCount:amount.toString(),notAttributedToNamedIndividuals:(budget-amount).toString()};});
  current();return freezeMembershipJson({status:'current-supplied-context-only',value,originalSha256:original.originalSha256,planSha256:planReview.originalSha256,membershipTransportSha256:membership.transportSha256,membershipRecordSha256:selected,linkSha256:membership.linkSha256,sampleNs:membership.sampleNs,assigned,unassigned,
    summary:{assignedNamedCount:String(assigned.length),unassignedNamedCount:String(unassigned.length),membershipUnnamedRemainder:m.unnamedRemainder,planBuildingUnallocated:plan.buildingUnallocated.find((row:Row)=>same(row.species,m.species)).count,instances:instanceSummary},
    sourceAuthenticityVerified:false,sourceClosureVerified:false,civAuthorityVerified:false,biologicalIdentityVerified:false,buildingCapacityVerified:false,physicalResidenceEstablished:false,historicalResidenceEstablished:false,actorPlacementEstablished:false,geometryValidated:false,rightsVerified:false,populationStateChanged:false,simulationStateChanged:false,downstreamAdmission:false});
}
