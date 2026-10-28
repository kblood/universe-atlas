/** Independently read Settlement Lab's exact Civ arc-era companion; no sibling runtime import. */
import {reviewAtlasAnnualSettlementPlan,ATLAS_ANNUAL_PLAN_LIMITS,type AtlasAnnualPlanContext,type AtlasAnnualPlanReview} from './atlas-settlement-annual-plan.ts';
import {atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {closed,identifier,integer,compositionText as text,digest,type JsonObject} from './species-composition-sources.ts';
import {samePlanDeclaration as same} from './atlas-settlement-plan-declarations.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';

export const SETTLEMENT_DEVELOPMENT_CONTEXT_VERSION='settlement-development-context-1';
const MAX=65536;
type BytePin={sha256:string;byteLength:number};
type AnnualSample={labBody:string;year:number;sourceTick:string;arcId:string;lineageId:string;effectiveNs:string};
type SettlementDestination={kind:'settlement';regionId:string;cellId:string;siteId:string;settlementId:string};
export type AtlasSettlementDevelopmentContext=JsonObject&{version:'settlement-development-context-1';integrationStatus:'proposal-only';meaning:'Civ replay/currentness not reviewed';
  plan:{version:'settlement-plan-2';id:string;revision:number;source:BytePin};
  civ:{source:BytePin&{version:'civ-annual-settlement-species-review-input-1'};residentAllocationRecordSha256:string;residentObservationKey:string;sample:AnnualSample;destination:SettlementDestination};
  development:{meaning:'exact-civ-annual-arc-era-context-only';arcPopulation:string;era:number|null};currentnessReviewed:false;ledgerReplayPerformed:false;
  sourceAuthorityVerified:false;sourceAuthenticityVerified:false;developmentLevelSelected:false;architectureInferred:false;physicalPlacementVerified:false;populationEstablished:false};
export type AtlasSettlementDevelopmentContextReview={kind:'settlement-development-context';status:'consistent-with-fresh-supplied-reviews-only';
  proposal:AtlasSettlementDevelopmentContext;planReview:AtlasAnnualPlanReview;originalBytes:Uint8Array;originalSha256:string;
  development:{arcPopulation:string;era:number|null};sourceAuthorityVerified:false;sourceAuthenticityVerified:false;developmentLevelSelected:false;
  architectureInferred:false;populationEstablished:false;physicalPlacementVerified:false};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas settlement development context: ${message}`);};
function snapshot(bytes:Uint8Array,max:number):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original is empty or exceeds its role limit');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable buffers unsupported');return bytes.slice();}
function pin(value:any,max:number):void{closed(value,['sha256','byteLength'],'exact original pin');digest(value.sha256);integer(value.byteLength,1,max);}
function count(value:any):bigint{need(typeof value==='string'&&/^(?:0|[1-9][0-9]{0,4095})(?![\s\S])/.test(value),'canonical bounded population count required');return BigInt(value);}
function sample(value:any):void{closed(value,['labBody','year','sourceTick','arcId','lineageId','effectiveNs'],'exact annual sample');text(value.labBody,128);integer(value.year,0,2000000);text(value.arcId);text(value.lineageId);need(typeof value.sourceTick==='string'&&/^(?:0|-?[1-9][0-9]{0,15})(?![\s\S])/.test(value.sourceTick),'exact source tick required');need(typeof value.effectiveNs==='string'&&/^(?:0|[1-9][0-9]{0,199})(?![\s\S])/.test(value.effectiveNs),'exact nanosecond sample required');}
function destination(value:any):void{closed(value,['kind','regionId','cellId','siteId','settlementId'],'exact settlement destination');need(value.kind==='settlement','explicit settlement required');for(const key of ['regionId','cellId','siteId'])text(value[key]);need(typeof value.settlementId==='string'&&/^settlement:[A-Za-z0-9._:-]+(?![\s\S])/.test(value.settlementId)&&value.settlementId.length<=256,'exact settlement namespace required');}
export function decodeAtlasSettlementDevelopmentContext(input:Uint8Array):{proposal:AtlasSettlementDevelopmentContext;originalBytes:Uint8Array}{
 const originalBytes=snapshot(input,MAX),proposal=closed(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)),
  ['version','integrationStatus','meaning','plan','civ','development','currentnessReviewed','ledgerReplayPerformed','sourceAuthorityVerified','sourceAuthenticityVerified','developmentLevelSelected','architectureInferred','physicalPlacementVerified','populationEstablished'],'closed Settlement development context');
 need(proposal.version===SETTLEMENT_DEVELOPMENT_CONTEXT_VERSION&&proposal.integrationStatus==='proposal-only'&&proposal.meaning==='Civ replay/currentness not reviewed','unsupported Settlement development context');
 for(const key of ['currentnessReviewed','ledgerReplayPerformed','sourceAuthorityVerified','sourceAuthenticityVerified','developmentLevelSelected','architectureInferred','physicalPlacementVerified','populationEstablished'])need(proposal[key]===false,`${key} must remain false`);
 const plan=closed(proposal.plan,['version','id','revision','source'],'exact plan-2 reference');need(plan.version==='settlement-plan-2','settlement-plan-2 reference required');identifier(plan.id);integer(plan.revision,1);pin(plan.source,ATLAS_ANNUAL_PLAN_LIMITS.plan);
 const civ=closed(proposal.civ,['source','residentAllocationRecordSha256','residentObservationKey','sample','destination'],'exact Civ annual observation');
 const civSource=closed(civ.source,['version','sha256','byteLength'],'Civ annual transport pin');need(civSource.version==='civ-annual-settlement-species-review-input-1','unsupported Civ source version');digest(civSource.sha256);integer(civSource.byteLength,1,33554432);
 digest(civ.residentAllocationRecordSha256);digest(civ.residentObservationKey);sample(civ.sample);destination(civ.destination);
 const development=closed(proposal.development,['meaning','arcPopulation','era'],'annual Civ development data');need(development.meaning==='exact-civ-annual-arc-era-context-only','unsupported Civ development measure');
 const arcPopulation=count(development.arcPopulation);if(development.era===null)need(arcPopulation===0n,'zero-population Civ arcs alone may have an unknown era');else need(Number.isSafeInteger(development.era)&&development.era>=0&&development.era<=7&&arcPopulation>0n,'populated Civ arc requires era E0–E7');
 return {proposal:freezeAtlasSettlementData(proposal) as AtlasSettlementDevelopmentContext,originalBytes};
}
/** Reopens the exact annual plan/Civ originals, then compares every sidecar join. */
export async function reviewAtlasSettlementDevelopmentContext(contextInput:Uint8Array,planInput:Uint8Array,annualInput:Uint8Array,
 context:AtlasAnnualPlanContext,current:()=>boolean=()=>true):Promise<AtlasSettlementDevelopmentContextReview>{
 const {proposal,originalBytes}=decodeAtlasSettlementDevelopmentContext(contextInput),planBytes=snapshot(planInput,ATLAS_ANNUAL_PLAN_LIMITS.plan),annualBytes=snapshot(annualInput,33554432);
 const guard=()=>need(current(),'review request retired');guard();
 const planReview=await reviewAtlasAnnualSettlementPlan(planBytes,annualBytes,context,current);guard();
 const plan=planReview.plan,resident=planReview.annual.selected.parents.residentAllocation as JsonObject,observation=resident.observation as JsonObject,arc=observation.arc as JsonObject;
 const sourceContext={source:{version:planReview.annual.document.version,sha256:planReview.annual.sha256,byteLength:planReview.annual.sourceBytes},
  residentAllocationRecordSha256:resident.recordSha256,residentObservationKey:resident.observationKey,
  sample:{labBody:observation.body,year:observation.year,sourceTick:observation.sourceTick,arcId:arc.id,lineageId:arc.lineageId,effectiveNs:planReview.annual.sampleNs},destination:plan.destination,
  development:{meaning:'exact-civ-annual-arc-era-context-only',arcPopulation:arc.population,era:arc.era}};
 const planSource={sha256:planReview.originalSha256,byteLength:planReview.originalBytes.length};
 need(proposal.plan.version===plan.version&&proposal.plan.id===plan.id&&proposal.plan.revision===plan.revision,'Settlement plan identity differs');
 pin(proposal.plan.source,ATLAS_ANNUAL_PLAN_LIMITS.plan);need(same(proposal.plan.source,planSource),'Settlement plan exact-byte pin differs');
 need(same(proposal.civ.source,sourceContext.source)&&proposal.civ.residentAllocationRecordSha256===sourceContext.residentAllocationRecordSha256&&
  proposal.civ.residentObservationKey===sourceContext.residentObservationKey&&same(proposal.civ.sample,sourceContext.sample)&&same(proposal.civ.destination,sourceContext.destination),
  'Civ transport, resident, sample or destination differs from fresh Atlas review');
 need(same(proposal.development,sourceContext.development),'Civ arc population/era differs from fresh annual observation');guard();
 const originalSha256=await atlasSettlementSha256(originalBytes);guard();
 return {kind:'settlement-development-context',status:'consistent-with-fresh-supplied-reviews-only',proposal,planReview,originalBytes,originalSha256,
  development:{arcPopulation:sourceContext.development.arcPopulation as string,era:sourceContext.development.era as number|null},
  sourceAuthorityVerified:false,sourceAuthenticityVerified:false,developmentLevelSelected:false,architectureInferred:false,populationEstablished:false,physicalPlacementVerified:false};
}
