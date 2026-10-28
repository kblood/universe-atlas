/** Independent Atlas reader for the documented Settlement v1 declaration boundary.
 * No Settlement runtime import or source implementation is used. This checks
 * declarations; Building/Species source artifacts remain not-reviewed. */
import {parseUniqueJson} from './unique-json.ts';
export const ATLAS_SETTLEMENT_PLAN_LIMITS=Object.freeze({bytes:16*1024*1024,depth:64,nodes:200000,buildings:256,instances:4096,species:1024,allocationRows:65536});
export type SettlementPlanRow=Record<string,any>;
export type AtlasSettlementPlanInstance=Readonly<{id:string;buildingRef:string;capacityScenarioRef:string;
  transform:{translationM:readonly [number,number,number];yawDegrees:number};
  allocations:readonly {species:{id:string;revision:number};profilePinRef:string;count:string}[]}>;
export type AtlasSettlementPlan=SettlementPlanRow&{version:'settlement-plan-1';id:string;revision:number;integrationStatus:'proposal-only';
  instances:AtlasSettlementPlanInstance[]};
const reject=(message:string):never=>{throw new TypeError(`Atlas settlement plan declarations: ${message}`);};
const need=(condition:unknown,message:string):void=>{if(!condition)reject(message);};
export const samePlanDeclaration=(a:unknown,b:unknown):boolean=>{
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a).sort(),other=Object.keys(b).sort();
  return keys.length===other.length&&keys.every((key,index)=>key===other[index]&&samePlanDeclaration((a as SettlementPlanRow)[key],(b as SettlementPlanRow)[key]));
};
function fields(value:any,names:string[]):void{need(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===names.length&&names.every(name=>Object.hasOwn(value,name)),'closed record fields differ');}
const matches=(pattern:RegExp)=>(value:any)=>need(typeof value==='string'&&pattern.test(value),'invalid identifier or decimal declaration');
const local=matches(/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/),speciesId=matches(/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/),hash=matches(/^[a-f0-9]{64}(?![\s\S])/);
function prose(value:any,max=4096):void{need(typeof value==='string'&&value.trim()&&[...value].length<=max,'invalid bounded text');}
function positive(value:any):void{need(Number.isSafeInteger(value)&&value>0,'positive safe integer required');}
function array(value:any,max:number):any[]{need(Array.isArray(value)&&value.length<=max,'array bound exceeded');return value;}
function distinct(value:readonly any[],key:(row:any)=>string):void{need(new Set(value.map(key)).size===value.length,'duplicate identity');}
function decimal(value:any,digits=4096,nonzero=false):bigint{need(typeof value==='string'&&value.length<=digits&&/^(?:0|[1-9][0-9]*)(?![\s\S])/.test(value),'invalid count');const result=BigInt(value);need(!nonzero||result>0n,'positive sparse count required');return result;}
const exactKey=(value:any)=>JSON.stringify([value.id,value.revision]);
function exact(value:any):void{fields(value,['id','revision']);speciesId(value.id);positive(value.revision);}
function bytePin(value:any,max=Number.MAX_SAFE_INTEGER):void{fields(value,['sha256','byteLength']);hash(value.sha256);positive(value.byteLength);need(value.byteLength<=max,'byte pin bound exceeded');}
function sourcePin(value:any):void{fields(value,['version','id','revision','sha256','byteLength']);need(value.version==='building-definition-1','unsupported Building version');local(value.id);positive(value.revision);bytePin({sha256:value.sha256,byteLength:value.byteLength},4194304);}
function unknown(value:any):void{fields(value,['status','reason']);need(value.status==='unknown','unknown state required');prose(value.reason);}
function references(value:any,known:Set<string>|null,max=1024,min=0):void{array(value,max);need(value.length>=min,'reference missing');value.forEach(local);distinct(value,(row:string)=>row);if(known)need(value.every((id:string)=>known.has(id)),'unresolved reference');}
function sample(value:any):void{fields(value,['observationKey','labBody','year','sourceTick','arcId','lineageId']);hash(value.observationKey);prose(value.labBody,128);prose(value.arcId);prose(value.lineageId);need(Number.isSafeInteger(value.year)&&value.year>=0&&value.year<=2000000,'sample year out of bounds');matches(/^(?:0|-?[1-9][0-9]{0,15})(?![\s\S])/)(value.sourceTick);}
function destination(value:any):void{fields(value,['kind','regionId','cellId','siteId','settlementId']);need(value.kind==='settlement','explicit settlement required');for(const field of ['regionId','cellId','siteId'])prose(value[field]);need(typeof value.settlementId==='string'&&value.settlementId.length<=256&&/^settlement:[A-Za-z0-9._:-]+(?![\s\S])/.test(value.settlementId),'invalid settlement namespace');}
function counts(value:any,nonzero=false):void{array(value,1024);for(const row of value){fields(row,['species','count']);exact(row.species);decimal(row.count,4096,nonzero);}distinct(value,row=>row.species.id);}
/** Preflight original tokens before the existing duplicate-key parser allocates
 * its object graph. Strings used as keys do not consume a value node. */
export function decodeAtlasSettlementPlanJsonData(bytes:Uint8Array):SettlementPlanRow{
  need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=ATLAS_SETTLEMENT_PLAN_LIMITS.bytes,'source must be 1 byte..16 MiB');
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);let at=0,nodes=0;
  while(at<source.length){
    const char=source[at]!;
    if(/[\s,:}\]]/.test(char)){at++;continue;}
    if(char==='"'){
      const start=at++;while(at<source.length){const next=source[at++]!;if(next==='\\'){at++;continue;}if(next==='"')break;}
      // JSON.parse below verifies escapes; its decoded value is checked for Unicode.
      let look=at;while(look<source.length&&/[ \r\n\t]/.test(source[look]!))look++;
      if(source[look]!==':')nodes++;need(at>start,'invalid quoted token');
    }else if(char==='{'||char==='['){nodes++;at++;}
    else {
      const start=at;while(at<source.length&&!/[\s,:}\]{}\[]/.test(source[at]!))at++;
      need(at>start,'invalid token');const token=source.slice(start,at);nodes++;
      if(token!=='null'&&token!=='true'&&token!=='false'){
        need(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[Ee][+-]?[0-9]+)?(?![\s\S])/.test(token),'invalid numeric token');
        const value=Number(token);need(Number.isFinite(value)&&!Object.is(value,-0)&&(!Number.isInteger(value)||Number.isSafeInteger(value))&&!(value===0&&/[1-9]/.test(token.split(/[Ee]/)[0]!)),'unsafe numeric token');
      }
    }
    need(nodes<=ATLAS_SETTLEMENT_PLAN_LIMITS.nodes,'JSON value node limit exceeded');
  }
  const value=parseUniqueJson(source,64) as AtlasSettlementPlan;
  const unicode=(text:string)=>{for(let index=0;index<text.length;index++){const unit=text.charCodeAt(index);if(unit>=0xd800&&unit<=0xdbff){const low=text.charCodeAt(++index);need(low>=0xdc00&&low<=0xdfff,'malformed Unicode');}else need(unit<0xdc00||unit>0xdfff,'malformed Unicode');}};
  let visited=0;const visit=(item:any):void=>{need(++visited<=200000,'JSON node budget exceeded');if(typeof item==='string')unicode(item);else if(item&&typeof item==='object')for(const [key,child] of Object.entries(item)){unicode(key);visit(child);}};visit(value);
  need(new TextEncoder().encode(JSON.stringify(value)).length<=16777216,'compact parsed plan exceeds 16 MiB');
  return value;
}
export function decodeAtlasSettlementPlanBytes(bytes:Uint8Array):AtlasSettlementPlan{
  const value=decodeAtlasSettlementPlanJsonData(bytes) as AtlasSettlementPlan;validateAtlasSettlementPlanDeclarations(value);return value;
}
function validateAtlasSettlementPlanDeclarations(plan:AtlasSettlementPlan):void{
  fields(plan,['version','id','revision','name','integrationStatus','policy','frame','sample','destination','atlasBinding','civ','buildings','instances','buildingUnallocated','assessmentContext']);
  need(plan.version==='settlement-plan-1'&&plan.integrationStatus==='proposal-only','unsupported plan version/integration');local(plan.id);positive(plan.revision);prose(plan.name,256);
  fields(plan.policy,['id','version']);local(plan.policy.id);prose(plan.policy.version,128);fields(plan.frame,['metersPerUnit','axes','origin']);need(plan.frame.metersPerUnit===1&&plan.frame.axes==='right-handed-y-up'&&plan.frame.origin==='settlement-local','unsupported local frame');sample(plan.sample);destination(plan.destination);
  const b=plan.atlasBinding;fields(b,['version','decisionId','source','sample','destination','parents','body']);need(b.version==='atlas-settlement-binding-1','unsupported binding version');prose(b.decisionId,256);bytePin(b.source,1048576);sample(b.sample);destination(b.destination);fields(b.parents,['residentAllocationRecordSha256','cohortAllocationRecordSha256']);Object.values(b.parents).forEach(hash);fields(b.body,['universeSeed','bodyAddress','originNs','sampleNs']);prose(b.body.universeSeed);prose(b.body.bodyAddress);for(const date of [b.body.originNs,b.body.sampleNs])matches(/^(?:0|[1-9][0-9]{0,199})(?![\s\S])/)(date);
  need(BigInt(b.body.originNs)+BigInt(plan.sample.year)*31557600000000000n===BigInt(b.body.sampleNs)&&samePlanDeclaration(plan.sample,b.sample)&&samePlanDeclaration(plan.destination,b.destination),'binding sample/destination/clock mismatch');
  fields(plan.civ,['residentAllocation','speciesCohort','upstreamResidualContext']);const resident=plan.civ.residentAllocation,cohort=plan.civ.speciesCohort;
  fields(resident,['version','recordSha256','sample','destination','residents']);need(resident.version==='civ-settlement-resident-allocation-1','unsupported resident declaration');hash(resident.recordSha256);sample(resident.sample);destination(resident.destination);
  fields(cohort,['version','recordSha256','residentAllocationRecordSha256','sample','destination','budget','speciesBundleSha256','assignments','speciesUnassigned']);need(cohort.version==='civ-settlement-species-allocation-1','unsupported cohort declaration');[cohort.recordSha256,cohort.residentAllocationRecordSha256,cohort.speciesBundleSha256].forEach(hash);sample(cohort.sample);destination(cohort.destination);counts(cohort.assignments,true);
  need([resident.sample,cohort.sample].every(row=>samePlanDeclaration(row,plan.sample))&&[resident.destination,cohort.destination].every(row=>samePlanDeclaration(row,plan.destination))&&cohort.residentAllocationRecordSha256===resident.recordSha256&&b.parents.residentAllocationRecordSha256===resident.recordSha256&&b.parents.cohortAllocationRecordSha256===cohort.recordSha256,'declared Civ parent/context mismatch');
  const demand=new Map<string,{total:bigint;allocated:bigint}>(cohort.assignments.map((row:any)=>[exactKey(row.species),{total:decimal(row.count),allocated:0n}]));
  need([...demand.values()].reduce((sum,row)=>sum+row.total,0n)+decimal(cohort.speciesUnassigned)===decimal(cohort.budget)&&decimal(cohort.budget)===decimal(resident.residents),'destination budget not conserved');
  const upstream=plan.civ.upstreamResidualContext;fields(upstream,['arcUnassigned','cellUnallocated','notLocated']);decimal(upstream.arcUnassigned);decimal(upstream.cellUnallocated);counts(upstream.notLocated);
  reviewAtlasSettlementPlanBuildingDeclarations(plan,cohort);
}
/** Source-independent Building/instance declaration arithmetic, shared by v1 and v2. */
export function reviewAtlasSettlementPlanBuildingDeclarations(plan:SettlementPlanRow,cohort:SettlementPlanRow):void{
  const demand=new Map<string,{total:bigint;allocated:bigint}>(cohort.assignments.map((row:any)=>[exactKey(row.species),{total:decimal(row.count),allocated:0n}]));
  const sources=new Map<string,any>();array(plan.buildings,256);distinct(plan.buildings,(row:any)=>row.id);distinct(plan.buildings,(row:any)=>exactKey(row.definition));
  for(const source of plan.buildings){
    fields(source,['id','definition','artifacts','occupantProfiles','capacityScenarios']);local(source.id);sourcePin(source.definition);array(source.artifacts,1024);distinct(source.artifacts,(row:any)=>row.id);
    for(const artifact of source.artifacts){fields(artifact,['id','role','sha256','byteLength']);local(artifact.id);need(artifact.role==='occupant-profile','unsupported artifact role');bytePin({sha256:artifact.sha256,byteLength:artifact.byteLength});}
    const artifacts=new Set<string>(source.artifacts.map((row:any)=>row.id));array(source.occupantProfiles,256);distinct(source.occupantProfiles,(row:any)=>row.id);distinct(source.occupantProfiles,(row:any)=>exactKey(row.profile));
    for(const profile of source.occupantProfiles){fields(profile,['id','profile','species','vocabulary']);local(profile.id);fields(profile.profile,['id','revision','artifactRef']);local(profile.profile.id);positive(profile.profile.revision);local(profile.profile.artifactRef);need(artifacts.has(profile.profile.artifactRef),'profile artifact missing');fields(profile.species,['id','revision','bundleSha256']);local(profile.species.id);positive(profile.species.revision);hash(profile.species.bundleSha256);fields(profile.vocabulary,['id','version']);need(profile.vocabulary.id==='species-lab-occupant-requirements'&&profile.vocabulary.version==='1','unsupported occupant vocabulary');}
    const profiles=new Map<string,any>(source.occupantProfiles.map((row:any)=>[row.id,row]));array(source.capacityScenarios,256);distinct(source.capacityScenarios,(row:any)=>row.id);
    for(const scenario of source.capacityScenarios){fields(scenario,['id','profileRefs','conditions','capacity','evidenceRefs']);local(scenario.id);references(scenario.profileRefs,new Set(profiles.keys()),256,1);prose(scenario.conditions);references(scenario.evidenceRefs,null);if(scenario.capacity?.status==='unknown')unknown(scenario.capacity);else{fields(scenario.capacity,['status','maximumOccupants','basis']);need(scenario.capacity.status==='declared'&&scenario.evidenceRefs.length>0,'declared capacity evidence missing');decimal(scenario.capacity.maximumOccupants,128);prose(scenario.capacity.basis);}}
    sources.set(source.id,{source,profiles,scenarios:new Map<string,any>(source.capacityScenarios.map((row:any)=>[row.id,row]))});
  }
  array(plan.instances,4096);distinct(plan.instances,row=>row.id);let rows=0;
  for(const instance of plan.instances){
    fields(instance,['id','buildingRef','capacityScenarioRef','transform','allocations']);[instance.id,instance.buildingRef,instance.capacityScenarioRef].forEach(local);const source=sources.get(instance.buildingRef),scenario=source?.scenarios.get(instance.capacityScenarioRef);need(source&&scenario,'instance Building/scenario missing');fields(instance.transform,['translationM','yawDegrees']);need(Array.isArray(instance.transform.translationM)&&instance.transform.translationM.length===3&&instance.transform.translationM.every((n:number)=>typeof n==='number'&&Math.abs(n)<=1e9)&&typeof instance.transform.yawDegrees==='number'&&instance.transform.yawDegrees>=-360&&instance.transform.yawDegrees<=360,'invalid authored transform');array(instance.allocations,1024);rows+=instance.allocations.length;need(rows<=65536,'allocation row cap exceeded');distinct(instance.allocations,(row:any)=>row.species.id);let total=0n;
    for(const allocation of instance.allocations){fields(allocation,['species','profilePinRef','count']);exact(allocation.species);local(allocation.profilePinRef);const amount=decimal(allocation.count,4096,true),profile=source.profiles.get(allocation.profilePinRef),d=demand.get(exactKey(allocation.species));need(d&&profile&&scenario.profileRefs.includes(profile.id)&&profile.species.id===allocation.species.id&&profile.species.revision===allocation.species.revision&&profile.species.bundleSha256===cohort.speciesBundleSha256,'exact scenario/profile/species demand mismatch');d!.allocated+=amount;total+=amount;}
    need(scenario.capacity.status==='unknown'?total===0n:total<=decimal(scenario.capacity.maximumOccupants,128),'selected scenario capacity exceeded/unknown');
  }
  counts(plan.buildingUnallocated);need(plan.buildingUnallocated.length===demand.size,'every demand species needs explicit building residual');for(const row of plan.buildingUnallocated){const d=demand.get(exactKey(row.species));need(d&&d.allocated+decimal(row.count)===d.total,'building allocation/residual not conserved');}
  array(plan.assessmentContext,1024);distinct(plan.assessmentContext,(row:any)=>JSON.stringify([row.instanceRef,row.profilePinRef,row.source.sha256]));
  for(const context of plan.assessmentContext){fields(context,['instanceRef','version','source','buildingDefinition','profilePinRef','meaning']);local(context.instanceRef);local(context.profilePinRef);need(context.version==='building-occupant-assessment-1'&&context.meaning==='context-only-no-capacity-or-suitability-authority','assessment context may not grant authority');bytePin(context.source,4194304);fields(context.buildingDefinition,['id','revision','sha256','byteLength']);local(context.buildingDefinition.id);positive(context.buildingDefinition.revision);bytePin({sha256:context.buildingDefinition.sha256,byteLength:context.buildingDefinition.byteLength},4194304);const instance=plan.instances.find((row:any)=>row.id===context.instanceRef),source=instance?sources.get(instance.buildingRef):null;need(source,'assessment instance missing');const {version,...pin}=source.source.definition;need(samePlanDeclaration(pin,context.buildingDefinition)&&source.profiles.has(context.profilePinRef)&&source.scenarios.get(instance!.capacityScenarioRef).profileRefs.includes(context.profilePinRef),'assessment exact Building/profile/scenario mismatch');}
  const lengths=new Map<string,number>();const pins=(value:any):void=>{if(!value||typeof value!=='object')return;if(Object.hasOwn(value,'sha256')&&Object.hasOwn(value,'byteLength')){need(!lengths.has(value.sha256)||lengths.get(value.sha256)===value.byteLength,'same digest has conflicting lengths');lengths.set(value.sha256,value.byteLength);}Object.values(value).forEach(pins);};pins(plan);
}

