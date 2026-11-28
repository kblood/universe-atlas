/** Atlas-owned reader for an author's exact-sample settlement-level choice. */
import {reviewAtlasSettlementDevelopmentContext} from './atlas-settlement-development-context.ts';
import {atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {closed,identifier,integer,digest,compositionText as text,type JsonObject} from './species-composition-sources.ts';
import {samePlanDeclaration as same} from './atlas-settlement-plan-declarations.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';
import type {AtlasAnnualPlanContext} from './atlas-settlement-annual-plan.ts';

export const SETTLEMENT_DEVELOPMENT_LEVEL_SELECTION_VERSION='settlement-development-level-selection-1';
const MAX=65536;
type Pin={sha256:string;byteLength:number};
export type AtlasSettlementDevelopmentLevelSelection=JsonObject&{version:'settlement-development-level-selection-1';integrationStatus:'proposal-only';meaning:'explicit-level-selection-for-exact-civ-sample';
 plan:{version:'settlement-plan-2';id:string;revision:number;source:Pin};developmentContext:{version:'settlement-development-context-1';source:Pin};
 civ:{sample:JsonObject;destination:JsonObject;arcPopulation:string;era:number|null};selection:{level:{id:string;revision:number;label:string};instanceRefs:string[]};
 currentnessReviewed:false;levelCompatibilityVerified:false;buildingSuitabilityVerified:false;simulationApplied:false;populationEstablished:false;physicalPlacementVerified:false};
export type AtlasSettlementDevelopmentLevelSelectionReview={kind:'settlement-development-level-selection';status:'consistent-with-fresh-supplied-reviews-only';proposal:AtlasSettlementDevelopmentLevelSelection;
 plan:{sha256:string;byteLength:number};annualTransport:{sha256:string;byteLength:number};sampleNs:string;originalBytes:Uint8Array;originalSha256:string;
 levelCompatibilityVerified:false;buildingSuitabilityVerified:false;simulationApplied:false;populationEstablished:false;physicalPlacementVerified:false};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas settlement development-level selection: ${message}`);};
function snapshot(bytes:Uint8Array):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=MAX,'original is empty or exceeds 64 KiB');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable buffers unsupported');return bytes.slice();}
function pin(value:any,max:number):void{closed(value,['sha256','byteLength'],'exact original pin');digest(value.sha256);integer(value.byteLength,1,max);}
function sample(value:any):void{closed(value,['labBody','year','sourceTick','arcId','lineageId','effectiveNs'],'exact Civ sample');text(value.labBody,128);integer(value.year,0,2000000);text(value.arcId);text(value.lineageId);need(typeof value.sourceTick==='string'&&/^(?:0|-?[1-9][0-9]{0,15})(?![\s\S])/.test(value.sourceTick),'exact source tick required');need(typeof value.effectiveNs==='string'&&/^(?:0|[1-9][0-9]{0,199})(?![\s\S])/.test(value.effectiveNs),'exact nanosecond sample required');}
function destination(value:any):void{closed(value,['kind','regionId','cellId','siteId','settlementId'],'exact settlement destination');need(value.kind==='settlement','explicit settlement required');for(const key of ['regionId','cellId','siteId'])text(value[key]);need(typeof value.settlementId==='string'&&/^settlement:[A-Za-z0-9._:-]+(?![\s\S])/.test(value.settlementId)&&value.settlementId.length<=256,'exact settlement ID required');}
export function decodeAtlasSettlementDevelopmentLevelSelection(input:Uint8Array):{proposal:AtlasSettlementDevelopmentLevelSelection;originalBytes:Uint8Array}{
 const originalBytes=snapshot(input),proposal=closed(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)),
  ['version','integrationStatus','meaning','plan','developmentContext','civ','selection','currentnessReviewed','levelCompatibilityVerified','buildingSuitabilityVerified','simulationApplied','populationEstablished','physicalPlacementVerified'],'closed level selection');
 need(proposal.version===SETTLEMENT_DEVELOPMENT_LEVEL_SELECTION_VERSION&&proposal.integrationStatus==='proposal-only'&&proposal.meaning==='explicit-level-selection-for-exact-civ-sample','unsupported level selection');
 for(const key of ['currentnessReviewed','levelCompatibilityVerified','buildingSuitabilityVerified','simulationApplied','populationEstablished','physicalPlacementVerified'])need(proposal[key]===false,`${key} must remain false`);
 const plan=closed(proposal.plan,['version','id','revision','source'],'exact settlement plan');need(plan.version==='settlement-plan-2','settlement-plan-2 required');identifier(plan.id);integer(plan.revision,1);pin(plan.source,16777216);
 const context=closed(proposal.developmentContext,['version','source'],'exact development context');need(context.version==='settlement-development-context-1','unsupported development context');pin(context.source,65536);
 const civ=closed(proposal.civ,['sample','destination','arcPopulation','era'],'exact Civ observation');sample(civ.sample);destination(civ.destination);need(typeof civ.arcPopulation==='string'&&/^(?:0|[1-9][0-9]{0,4095})(?![\s\S])/.test(civ.arcPopulation),'canonical Civ population required');
 if(civ.era===null)need(civ.arcPopulation==='0','only a zero-population arc may have unknown era');else need(Number.isSafeInteger(civ.era)&&civ.era>=0&&civ.era<=7&&BigInt(civ.arcPopulation)>0n,'populated arc requires era E0–E7');
 const selection=closed(proposal.selection,['level','instanceRefs'],'authored level choice'),level=closed(selection.level,['id','revision','label'],'selected settlement level');identifier(level.id);integer(level.revision,1);text(level.label,256);
 need(Array.isArray(selection.instanceRefs)&&selection.instanceRefs.length<=400,'at most 400 exact instance references are allowed');const seen=new Set<string>();for(const ref of selection.instanceRefs){identifier(ref);need(!seen.has(ref),'duplicate plan instance reference');seen.add(ref);}
 return {proposal:freezeAtlasSettlementData(proposal) as AtlasSettlementDevelopmentLevelSelection,originalBytes};
}
/** Reopens the plan, Civ transport and era sidecar before accepting the level selection. */
export async function reviewAtlasSettlementDevelopmentLevelSelection(selectionInput:Uint8Array,planInput:Uint8Array,contextInput:Uint8Array,annualInput:Uint8Array,
 context:AtlasAnnualPlanContext,current:()=>boolean=()=>true):Promise<AtlasSettlementDevelopmentLevelSelectionReview>{
 const {proposal,originalBytes}=decodeAtlasSettlementDevelopmentLevelSelection(selectionInput),guard=()=>need(current(),'review request retired');guard();
 const contextReview=await reviewAtlasSettlementDevelopmentContext(contextInput,planInput,annualInput,context,current);guard();
 const plan=contextReview.planReview.plan,developmentContext=contextReview.proposal;
 need(proposal.plan.version===plan.version&&proposal.plan.id===plan.id&&proposal.plan.revision===plan.revision,'plan identity differs');
 pin(proposal.plan.source,16777216);need(same(proposal.plan.source,{sha256:contextReview.planReview.originalSha256,byteLength:contextReview.planReview.originalBytes.length}),'plan byte pin differs');
 pin(proposal.developmentContext.source,65536);need(proposal.developmentContext.version===developmentContext.version&&same(proposal.developmentContext.source,{sha256:contextReview.originalSha256,byteLength:contextReview.originalBytes.length}),'development-context byte pin differs');
 need(same(proposal.civ.sample,developmentContext.civ.sample)&&same(proposal.civ.destination,developmentContext.civ.destination)&&proposal.civ.arcPopulation===developmentContext.development.arcPopulation&&proposal.civ.era===developmentContext.development.era,'Civ sample, population or era differs from fresh Atlas review');
 const instanceIds=new Set(plan.instances.map(row=>row.id));need(proposal.selection.instanceRefs.every(id=>instanceIds.has(id)),'selected instance is missing from exact plan');
 guard();const originalSha256=await atlasSettlementSha256(originalBytes);guard();
 return {kind:'settlement-development-level-selection',status:'consistent-with-fresh-supplied-reviews-only',proposal,
  plan:{sha256:contextReview.planReview.originalSha256,byteLength:contextReview.planReview.originalBytes.length},
  annualTransport:{sha256:contextReview.planReview.annual.sha256,byteLength:contextReview.planReview.annual.sourceBytes},sampleNs:proposal.civ.sample.effectiveNs,originalBytes,originalSha256,
  levelCompatibilityVerified:false,buildingSuitabilityVerified:false,simulationApplied:false,populationEstablished:false,physicalPlacementVerified:false};
}
