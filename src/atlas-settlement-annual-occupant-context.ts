/** Annual plan-2 selected occupant sources and authored static comparisons.
 * No GLB, legacy plan decoder or fabricated binding participates. */
import {reviewAtlasAnnualSettlementPlan,type AtlasAnnualPlanContext} from './atlas-settlement-annual-plan.ts';
import {inspectAtlasSettlementOccupantSources,decodeAtlasOccupantOriginalJson as json,snapshotAtlasOccupantOriginal as snapshot} from './atlas-settlement-plan-occupant-context.ts';
import {reviewAtlasOccupantComparison,ATLAS_OCCUPANT_ASSESSMENT_LIMITS} from './atlas-settlement-occupant-comparison.ts';
import {samePlanDeclaration as equal} from './atlas-settlement-plan-declarations.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';
type Row=Record<string,any>;
export type AnnualOccupantContextInput={planBytes:Uint8Array;annualTransportBytes:Uint8Array;buildingBytes:Uint8Array;occupantSourceBytes:Uint8Array;context:AtlasAnnualPlanContext;instanceId:string;profilePinId:string};
export type AnnualOccupantAssessmentInput=AnnualOccupantContextInput&{spaceId:string;operatingCaseBytes:Uint8Array;assessmentBytes:Uint8Array};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas annual occupant context: ${message}`);};
export async function reviewAtlasAnnualOccupantContext(input:AnnualOccupantContextInput,current:()=>boolean=()=>true){
 const originals=[input.planBytes,input.annualTransportBytes,input.buildingBytes,input.occupantSourceBytes];
 need(originals.every(bytes=>bytes instanceof Uint8Array)&&originals.reduce((sum,bytes)=>sum+bytes.length,0)<=33554432,'complete selected originals exceed shared 32 MiB boundary');
 // Snapshot every selected original before awaiting fresh annual review.
 const planBytes=snapshot(input.planBytes,16777216),annual=snapshot(input.annualTransportBytes,33554432),buildingBytes=snapshot(input.buildingBytes,4194304),speciesBytes=snapshot(input.occupantSourceBytes,33554432),context={...input.context},instanceId=input.instanceId,profilePinId=input.profilePinId;
 const guard=()=>need(current(),'inspection retired');guard();
 need(typeof instanceId==='string'&&!!instanceId&&typeof profilePinId==='string'&&!!profilePinId,'explicit instance and actually allocated profile required');
 const fresh=await reviewAtlasAnnualSettlementPlan(planBytes,annual,context,current);guard();
 const sources=await inspectAtlasSettlementOccupantSources(fresh.plan,instanceId,profilePinId,buildingBytes,speciesBytes,current);guard();
 const {instance,declaration,selected,allocation,building,profile,receipt,zipHash}=sources;
 need(BigInt(allocation.count)>0n,'selected exact profile must have a positive authored instance allocation');
 const report={version:'atlas-settlement-annual-plan-occupant-context-1',status:'selected-original-source-context-recomputed',admission:'not-integrated',scope:'one-explicit-annual-instance-and-assigned-profile-only',
  plan:{sha256:fresh.originalSha256,byteLength:planBytes.length},annualTransport:{sha256:fresh.annual.sha256,byteLength:annual.length},annualSelection:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs,sample:fresh.plan.sample,destination:fresh.plan.destination},
  instanceId,selectedProfilePin:selected,building:declaration.definition,speciesSourcePackage:{sha256:zipHash,byteLength:speciesBytes.length},speciesSourcePackageReview:receipt,
  authoredSpecies:{designEnvelope:profile.designEnvelope,requirements:profile.requirements,provenance:profile.provenance},
  authoredBuilding:{name:building.name,frame:building.frame,levels:building.levels,spaces:building.spaces,portals:building.portals,verticalConnections:building.verticalConnections,circulationEdges:building.circulationEdges,collision:building.collision,environmentalZones:building.environmentalZones,selectedCapacityScenario:building.capacityScenarios.find((row:Row)=>row.id===instance.capacityScenarioRef),provenance:building.provenance,artifacts:building.artifacts},
  allocationDeclarations:{selectedAllocation:allocation,instanceAllocations:instance.allocations,residentAllocation:fresh.plan.civ.residentAllocation,speciesCohort:fresh.plan.civ.speciesCohort,buildingUnallocated:fresh.plan.buildingUnallocated,upstreamResidualContext:fresh.plan.civ.upstreamResidualContext},
  temporalMeaning:'authored-static-context-only-no-atlas-time-pin',conditionsAtAtlasSampleEstablished:false,atlasPlacement:'not-bound',sourceAuthenticityVerified:false,geometryValidated:false,collisionValidated:false,physiologicalCompatibilityAssessed:false,licenseRightsVerified:false,consentVerified:false,evidenceVerified:false,evidencePointersResolved:false,buildingArtifactClosureVerified:false,allBuildingProfilesVerified:false,speciesBundleArtifactClosureVerified:false,capacityValidated:false,suitabilityEstablished:false,safetyEstablished:false,constructionEstablished:false,historicalResidenceEstablished:false,populationEstablished:false,physicalPlacementVerified:false,simulationStateChanged:false};
 json(new TextEncoder().encode(JSON.stringify(report)),8388608);guard();return {report:freezeAtlasSettlementData(report) as Row,plan:fresh.plan};
}
export async function reviewAtlasAnnualOccupantAssessment(input:AnnualOccupantAssessmentInput,current:()=>boolean=()=>true){
 const caseBytes=snapshot(input.operatingCaseBytes,1048576),assessmentBytes=snapshot(input.assessmentBytes,4194304),spaceId=input.spaceId,profilePinId=input.profilePinId,instanceId=input.instanceId;
 need([input.planBytes,input.annualTransportBytes,input.buildingBytes,input.occupantSourceBytes].every(bytes=>bytes instanceof Uint8Array)&&input.planBytes.length+input.annualTransportBytes.length+input.buildingBytes.length+input.occupantSourceBytes.length+caseBytes.length+assessmentBytes.length<=33554432,'complete selected originals exceed shared 32 MiB boundary');
 const guard=()=>need(current(),'comparison retired');guard();
 // This call synchronously snapshots plan/transport/Building/Species originals.
 const fresh=await reviewAtlasAnnualOccupantContext({...input,instanceId,profilePinId},current);guard();
 const {assessment,assessmentPin}=await reviewAtlasOccupantComparison(fresh.report,{spaceId,profilePinId,operatingCaseBytes:caseBytes,assessmentBytes},current);guard();
 const references=fresh.plan.assessmentContext.filter((ref:Row)=>ref.instanceRef===instanceId&&ref.profilePinRef===profilePinId&&ref.version==='building-occupant-assessment-1'&&equal(ref.source,assessmentPin)&&equal(ref.buildingDefinition,assessment.building));
 const comparison={version:'atlas-settlement-annual-plan-occupant-assessment-context-1',status:'authored-static-comparison-recomputed',admission:'not-integrated',scope:'one-explicit-annual-instance-assigned-profile-space-and-supplied-originals',plan:fresh.report.plan,annualTransport:fresh.report.annualTransport,annualSelection:fresh.report.annualSelection,instanceId,profilePinId,spaceId,
  temporalMeaning:'authored-static-context-only-no-atlas-time-pin',conditionsAtAtlasSampleEstablished:false,assessmentSource:assessmentPin,operatingCaseSource:assessment.operatingCase,
  relation:references.length?'exact-existing-plan-context-reference':'separate-unattached-context',matchingPlanReferences:references,assessment,atlasPlacement:'not-bound',capacityValidated:false,populationEstablished:false,constructionEstablished:false,historicalResidenceEstablished:false,physicalPlacementVerified:false,simulationStateChanged:false};
 json(new TextEncoder().encode(JSON.stringify(comparison)),ATLAS_OCCUPANT_ASSESSMENT_LIMITS.report);guard();return {inspection:fresh.report,comparison:freezeAtlasSettlementData(comparison) as Row};
}
