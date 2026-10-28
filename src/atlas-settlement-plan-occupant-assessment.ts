/** Atlas-owned consumer of Building's versioned authored comparison exchange.
 * Always derives from current originals; no sibling runtime dependency. */
import {reviewAtlasSettlementPlanOccupantContext,decodeAtlasOccupantOriginalJson as json,snapshotAtlasOccupantOriginal as snapshot} from './atlas-settlement-plan-occupant-context.ts';
import {decodeAtlasSettlementPlanBytes,samePlanDeclaration as equal} from './atlas-settlement-plan-declarations.ts';
import {reviewAtlasOccupantComparison,ATLAS_OCCUPANT_ASSESSMENT_LIMITS} from './atlas-settlement-occupant-comparison.ts';
export {ATLAS_OCCUPANT_ASSESSMENT_LIMITS} from './atlas-settlement-occupant-comparison.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';

type Row=Record<string,any>;
type Sources=Parameters<typeof reviewAtlasSettlementPlanOccupantContext>[0];
export type AtlasOccupantAssessmentInput=Sources&{spaceId:string;operatingCaseBytes:Uint8Array;assessmentBytes:Uint8Array};
export type AtlasOccupantAssessmentResult={inspection:Row;comparison:Row};
const need=(condition:unknown,message:string):void=>{if(!condition)throw new TypeError('Atlas authored occupant comparison: '+message);};
/** Both supplementary originals are snapshotted before the first await. Fresh
 * Atlas source inspection synchronously snapshots the plan/Building/ZIP too. */
export async function reviewAtlasSettlementPlanOccupantAssessment(input:AtlasOccupantAssessmentInput):Promise<AtlasOccupantAssessmentResult>{
 const caseBytes=snapshot(input.operatingCaseBytes,ATLAS_OCCUPANT_ASSESSMENT_LIMITS.operatingCase),assessmentBytes=snapshot(input.assessmentBytes,ATLAS_OCCUPANT_ASSESSMENT_LIMITS.assessment);
 const planBytes=snapshot(input.planBytes,16777216),spaceId=input.spaceId,profilePinId=input.profilePinId,instanceId=input.instanceId;
 need(typeof spaceId==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(spaceId),'invalid local identifier');
 const current=()=> (input.isCurrent?.()??true)&&(input.planContext.isCurrent?.()??true),guard=()=>need(current(),'comparison retired');guard();
 const fresh=await reviewAtlasSettlementPlanOccupantContext({...input,planBytes,instanceId,profilePinId,isCurrent:current});guard();const source=fresh.report;
 const {assessment:expected,assessmentPin}=await reviewAtlasOccupantComparison(source,{spaceId,profilePinId,operatingCaseBytes:caseBytes,assessmentBytes},current);guard();
 const building=expected.building;
 const references=decodeAtlasSettlementPlanBytes(planBytes).assessmentContext.filter((ref:Row)=>ref.instanceRef===instanceId&&ref.profilePinRef===profilePinId&&ref.version==='building-occupant-assessment-1'&&equal(ref.source,assessmentPin)&&equal(ref.buildingDefinition,building));
 const comparison={version:'atlas-settlement-plan-occupant-assessment-context-1',status:'authored-static-comparison-recomputed',admission:'not-integrated',scope:'one-explicit-instance-assigned-profile-space-and-supplied-originals',plan:source.plan,binding:source.binding,instanceId,profilePinId,spaceId,
  temporalMeaning:'authored-static-context-only-no-atlas-time-pin',conditionsAtAtlasSampleEstablished:false,assessmentSource:assessmentPin,operatingCaseSource:expected.operatingCase,
  relation:references.length?'exact-existing-plan-context-reference':'separate-unattached-context',matchingPlanReferences:references,assessment:expected,
  constructionEstablished:false,historicalResidenceEstablished:false,physicalPlacementVerified:false,simulationStateChanged:false};
 json(new TextEncoder().encode(JSON.stringify(comparison)),ATLAS_OCCUPANT_ASSESSMENT_LIMITS.report);guard();return {inspection:source,comparison:freezeAtlasSettlementData(comparison) as Row};
}
