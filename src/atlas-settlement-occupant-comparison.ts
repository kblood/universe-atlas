/** Shared exact Building assessment derivation; callers independently review
 * their own original plan boundary. This module never decodes a plan. */
import {decodeAtlasOccupantOriginalJson as json,snapshotAtlasOccupantOriginal as snapshot} from './atlas-settlement-plan-occupant-context.ts';
import {samePlanDeclaration as equal} from './atlas-settlement-plan-declarations.ts';
import {atlasSettlementSha256} from './atlas-settlement-binding-json.ts';
export const ATLAS_OCCUPANT_ASSESSMENT_LIMITS=Object.freeze({operatingCase:1048576,assessment:4194304,report:8388608});
type Row=Record<string,any>;
const need=(condition:unknown,message:string):void=>{if(!condition)throw new TypeError(`Atlas authored occupant comparison: ${message}`);};
const fields=(row:any,keys:string[])=>need(row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key)),'closed declaration fields differ');
const id=(v:any)=>need(typeof v==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(v),'invalid local identifier');
const text=(v:any)=>need(typeof v==='string'&&v.trim()&&[...v].length<=4096,'bounded authored text required');
const positive=(v:any)=>need(Number.isSafeInteger(v)&&v>0,'positive revision or byte length required');
function pin(row:any,max:number):void{fields(row,['sha256','byteLength']);need(typeof row.sha256==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(row.sha256),'invalid SHA-256');positive(row.byteLength);need(row.byteLength<=max,'pin exceeds reader limit');}
function operatingCase(value:any,evidence:Set<string>):Row{
 fields(value,['version','id','revision','integrationStatus','scope','building','sourcePackage','selectedProfilePinId','spaceRef','conditions','conditionsAlignment','availableClearance','environment']);
 need(value.version==='building-occupant-operating-case-1'&&value.integrationStatus==='proposal-only'&&value.scope==='stationary-space-only','unsupported operating case');
 [value.id,value.selectedProfilePinId,value.spaceRef].forEach(id);positive(value.revision);text(value.conditions);
 fields(value.building,['id','revision','sha256','byteLength']);id(value.building.id);positive(value.building.revision);pin({sha256:value.building.sha256,byteLength:value.building.byteLength},4194304);pin(value.sourcePackage,75497472);
 const leaf=(row:any,keys:string[],declared:()=>void)=>{if(row?.status==='unknown'){fields(row,['status','reason']);text(row.reason);return;}fields(row,['status',...keys,'evidenceRefs']);need(row.status==='declared','declared or explicit unknown required');need(Array.isArray(row.evidenceRefs)&&row.evidenceRefs.length>=1&&row.evidenceRefs.length<=1024&&new Set(row.evidenceRefs).size===row.evidenceRefs.length,'bounded unique evidence references required');for(const ref of row.evidenceRefs){id(ref);need(evidence.has(ref),'case evidence absent from Building root provenance');}declared();};
 const magnitude=(v:any)=>need(typeof v==='number'&&Number.isFinite(v)&&!Object.is(v,-0)&&v>=0&&v<=1e12,'operating magnitude outside 0..10^12');
 const interval=(row:any,unit:string)=>leaf(row,['minInclusive','maxInclusive','unit'],()=>{magnitude(row.minInclusive);magnitude(row.maxInclusive);need(row.minInclusive<=row.maxInclusive&&row.unit===unit,'operating interval order or unit differs');});
 leaf(value.conditionsAlignment,['statement'],()=>text(value.conditionsAlignment.statement));
 const clearance=value.availableClearance;fields(clearance,['orientation','minimumWidth','minimumHeight','minimumDepth']);
 const orientation=clearance.orientation;leaf(orientation,['widthAxis','heightAxis','depthAxis','statement'],()=>{const axes=[orientation.widthAxis,orientation.heightAxis,orientation.depthAxis];need(axes.every(axis=>['+X','-X','+Y','-Y','+Z','-Z'].includes(axis))&&new Set(axes.map(axis=>axis[1])).size===3,'three distinct signed local axes required');text(orientation.statement);});
 for(const key of ['minimumWidth','minimumHeight','minimumDepth']){const row=clearance[key];leaf(row,['value','unit'],()=>{magnitude(row.value);need(row.unit==='m','clearance unit must be m');});}
 const environment=value.environment;fields(environment,['totalPressure','gasPartialPressures','temperature','supportedGravity']);interval(environment.totalPressure,'Pa');interval(environment.temperature,'K');interval(environment.supportedGravity,'m/s2');
 const gases=environment.gasPartialPressures;if(gases?.status==='unknown'){fields(gases,['status','reason']);text(gases.reason);}else{fields(gases,['status','values','unlistedGases']);need(gases.status==='declared'&&gases.unlistedGases==='unknown'&&Array.isArray(gases.values)&&gases.values.length>=1&&gases.values.length<=11,'invalid gas declarations');const seen=new Set<string>();for(const row of gases.values){fields(row,['gas','operating']);need(['O2','N2','CO2','Ar','H2','He','CH4','NH3','H2O','SO2','H2S'].includes(row.gas)&&!seen.has(row.gas),'unsupported or duplicate gas');seen.add(row.gas);interval(row.operating,'Pa');}}
 return value;
}
// Exact public Building v1 reason vocabulary is part of saved-assessment equality.
const explanations:Record<string,string>={
 'alignment-unknown':'Authored correspondence with the selected profile applicability and conditions is unknown.',
 'orientation-unknown':'Authored clearance correspondence with the selected profile orientation is unknown.',
 'requirement-unknown':'The selected profile requirement is explicitly unknown.',
 'operating-unknown':'The authored operating declaration is missing or explicitly unknown.',
 'declared-clearance-satisfied':'Declared minimum available clearance is at least the declared requirement; no geometry or usability was verified.',
 'declared-clearance-violated':'Declared minimum available clearance is below the declared requirement.',
 'declared-interval-satisfied':'The complete declared operating interval is contained in the declared acceptable interval.',
 'declared-interval-violated':'Some of the declared operating interval lies outside the declared acceptable interval.',
 'unlisted-modes-unknown':'Unlisted locomotion modes remain unknown in the selected Species vocabulary; mode and route assessment is outside scope.',
 'unlisted-gases-unknown':'Unlisted gases remain unknown in both vocabularies; absence establishes no safety or lack of need.',
 'outside-stationary-scope':'This boundary compares only stationary-space clearance and operating environment declarations.'
};
function comparisons(requirements:Row,operating:Row):Row[]{
 const rows:Row[]=[];
 const append=(metric:string,requirement:any,supplied:any,clearance=false)=>{let reason:string,status='unknown';
  if(operating.conditionsAlignment.status==='unknown')reason='alignment-unknown';
  else if(clearance&&operating.availableClearance.orientation.status==='unknown')reason='orientation-unknown';
  else if(requirement.status==='unknown')reason='requirement-unknown';
  else if(!supplied||supplied.status==='unknown')reason='operating-unknown';
  else{status=(clearance?supplied.value>=requirement.value:supplied.minInclusive>=requirement.minInclusive&&supplied.maxInclusive<=requirement.maxInclusive)?'satisfied':'violated';reason=`declared-${clearance?'clearance':'interval'}-${status}`;}
  rows.push({metric,status,reason,explanation:explanations[reason],requirement,operating:supplied});};
 const scope=(metric:string,status:string,reason:string)=>rows.push({metric,status,reason,explanation:explanations[reason],requirement:null,operating:null});
 for(const key of ['minimumWidth','minimumHeight','minimumDepth'])append(`physicalClearance.${key}`,requirements.physicalClearance[key],operating.availableClearance[key],true);
 append('atmosphere.totalPressure',requirements.atmosphere.totalPressure,operating.environment.totalPressure);
 const gases=requirements.atmosphere.gasPartialPressures,supplied=operating.environment.gasPartialPressures;
 if(gases.status==='unknown')append('atmosphere.gasPartialPressures',gases,supplied);
 else for(const gas of gases.values)append(`atmosphere.gasPartialPressures.${gas.gas}`,gas.requirement,supplied.status==='declared'?supplied.values.find((row:Row)=>row.gas===gas.gas)?.operating??null:supplied);
 scope('atmosphere.unlistedGases','unknown','unlisted-gases-unknown');append('temperature',requirements.temperature,operating.environment.temperature);append('supportedGravity',requirements.supportedGravity,operating.environment.supportedGravity);
 scope('locomotion.unlistedModes','unknown','unlisted-modes-unknown');for(const metric of ['locomotion','routes','capacity','whole-building-suitability','population'])scope(metric,'not-assessed','outside-stationary-scope');return rows;
}
/** Independently recompute every Building assessment field from freshly reviewed
 * selected-source declarations and exact supplementary originals. */
export async function reviewAtlasOccupantComparison(source:Row,input:{spaceId:string;profilePinId:string;operatingCaseBytes:Uint8Array;assessmentBytes:Uint8Array},current:()=>boolean=()=>true){
 const caseBytes=snapshot(input.operatingCaseBytes,ATLAS_OCCUPANT_ASSESSMENT_LIMITS.operatingCase),assessmentBytes=snapshot(input.assessmentBytes,ATLAS_OCCUPANT_ASSESSMENT_LIMITS.assessment),spaceId=input.spaceId,profilePinId=input.profilePinId;
 const guard=()=>need(current(),'comparison retired');id(spaceId);guard();
 const operating=operatingCase(json(caseBytes,1048576),new Set<string>(source.authoredBuilding.provenance.evidence.map((row:Row)=>row.id)));
 const building={id:source.building.id,revision:source.building.revision,sha256:source.building.sha256,byteLength:source.building.byteLength},selectedPin=source.selectedProfilePin;
 need(equal(operating.building,building)&&equal(operating.sourcePackage,source.speciesSourcePackage)&&operating.selectedProfilePinId===profilePinId,'case pins differ from exact selected originals');
 const space=source.authoredBuilding.spaces.find((row:Row)=>row.id===spaceId);need(space&&operating.spaceRef===spaceId,'case must equal explicitly selected existing Building space');
 const artifact=source.authoredBuilding.artifacts.find((row:Row)=>row.id===selectedPin.profile.artifactRef);
 const caseSha256=await atlasSettlementSha256(caseBytes);guard();
 const expected={version:'building-occupant-assessment-1',status:'declarations-compared',integrationStatus:'proposal-only',policy:'stationary-space-authored-envelope-containment-no-tolerance-1',scope:'one-selected-profile-one-space-one-authored-operating-case',
  building,sourcePackage:source.speciesSourcePackage,selectedPin,profileArtifact:{id:artifact.id,sha256:artifact.sha256,byteLength:artifact.byteLength},operatingCase:{id:operating.id,revision:operating.revision,sha256:caseSha256,byteLength:caseBytes.length},space:{id:space.id,label:space.label,purpose:space.purpose},
  authoredAlignment:{conditions:operating.conditions,conditionsAlignment:operating.conditionsAlignment,clearanceOrientation:operating.availableClearance.orientation,profileDesignEnvelope:source.authoredSpecies.designEnvelope},comparisons:comparisons(source.authoredSpecies.requirements,operating),unresolvedCoverage:{unlistedGases:'unknown',unlistedModes:'unknown'},
  sourceBytesVerified:false,artifactHashesVerified:false,occupantProfilesVerified:false,speciesRevisionsVerified:false,evidenceVerified:false,evidencePointersResolved:false,operatingCaseVerified:false,buildingArtifactClosureVerified:false,speciesBundleArtifactClosureVerified:false,geometryValidated:false,collisionValidated:false,safetyAssessed:false,physiologicalCompatibilityAssessed:false,capacityValidated:false,populationEstablished:false,licenseRightsVerified:false,placementVerified:false,downstreamAdmission:'not-integrated'};
 // Derived output also has to fit Building's complete saved-result decoder limits.
 json(new TextEncoder().encode(JSON.stringify(expected,null,2)+'\n'),4194304);
 need(equal(json(assessmentBytes,4194304),expected),'saved Building assessment differs from complete fresh original-input computation');
 const assessmentSha256=await atlasSettlementSha256(assessmentBytes);guard();const assessmentPin={sha256:assessmentSha256,byteLength:assessmentBytes.length};

 guard();return {assessment:expected,assessmentPin,operatingCasePin:expected.operatingCase};
}
