/** Atlas-owned browser adaptation of the annual child ledger contract.
 * Semantic review only; original source reconstruction is supplied by Atlas.
 * No sibling runtime dependency or authoring action. */
import {canonicalString,compare,wellFormed,hash} from './support.ts';
const ANNUAL_SPECIES_POPULATION_POLICY='fixed-anchor-largest-remainder-contiguous-forward-1';
const ANNUAL_SPECIES_POPULATION_REFINEMENT_VERSION='civ-annual-species-population-refinement-1';
const utf8Length=value=>new TextEncoder().encode(value).length;
/** Separate authored cohorts for one later, derived annual species sample.
 * No IO, automatic placement, demographic process or v1 contract mutation. */

export const ANNUAL_SETTLEMENT_SPECIES_ALLOCATION_VERSION = 'civ-annual-settlement-species-allocation-1';
export const ANNUAL_SETTLEMENT_SPECIES_LEDGER_VERSION = 'civ-annual-settlement-species-allocation-ledger-1';
const MIB=1024*1024, YEAR_NS=31557600000000000n;
const SOURCE_LIMITS={refinement:32*MIB,speciesCompositionLedger:32*MIB,compositionSource:16*MIB,
  refinementAnnualBody:16*MIB,spatial:32*MIB,residentAnnualBody:16*MIB,residentAllocationLedger:32*MIB};
const VERIFICATION={sourceBytesVerified:false,simulationReplayed:false,eventSemanticsVerified:false,thresholdHistoryVerified:false,
  settlementExistenceVerified:false,speciesDefinitionsVerified:false,speciesApplicabilityVerified:false,speciesAssignmentVerified:false,
  biologicalTruthVerified:false,atlasBindingVerified:false};
const EFFECTS={simulationStateChanged:false,populationStateChanged:false,settlementFoundingEstablished:false,continuityEstablished:false,
  historicalMembershipEstablished:false,migrationEstablished:false,physicalPlacementEstablished:false,demographicProcessesInferred:false};
const MEANING={assignments:'partial-authored-scenario-cohorts',speciesUnassigned:'destination-residents-not-attributed-to-a-species-by-this-decision',
  notLocated:'fixed-policy-known-species-not-attributed-to-a-destination-by-this-decision',
  cellResidual:'residents-not-assigned-to-a-settlement-by-the-parent-decision',annualPolicy:'fixed-anchor-arc-totals-only-no-settlement-targeting',
  temporal:'one-exact-derived-observation-no-interpolation-inheritance-or-relocation'};
const REFINEMENT_VERIFICATION={sourceBytesVerified:false,speciesDefinitionsVerified:false,speciesApplicabilityVerified:false,
  atlasBindingVerified:false,simulationReplayed:false,biologicalTruthVerified:false};
const REFINEMENT_EFFECTS={simulationStateChanged:false,populationStateChanged:false,continuityEstablished:false,birthsDeathsMigrationInferred:false,
  inheritanceInferred:false,scientificCausationEstablished:false,settlementResidentsCreated:false};
const POLICY={id:ANNUAL_SPECIES_POPULATION_POLICY,weights:'exact-adopted-anchor-counts-including-unassigned',
  tieBreak:'ascending-canonical-species-identity-before-unassigned',temporal:'contiguous-supplied-years-forward-from-anchor'};
const fail=message=>{throw new TypeError(`Annual settlement species allocation: ${message}`);};
const same=(a,b)=>canonicalString(a)===canonicalString(b);
function record(value,keys,label){
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`missing/extra fields in ${label}`);
  return value;
}
function list(value,max,label,min=0){if(!Array.isArray(value)||value.length<min||value.length>max)fail(`invalid ${label}`);return value;}
function pattern(value,re,label){if(typeof value!=='string'||!re.test(value))fail(`invalid ${label}`);return value;}
const digest=(value,label='digest')=>pattern(value,/^[a-f0-9]{64}(?![\s\S])/,label);
const count=(value,label='count')=>BigInt(pattern(value,/^(0|[1-9][0-9]{0,4095})(?![\s\S])/,label));
const id=(value,label)=>pattern(value,/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/,label);
const ns=value=>pattern(value,/^(0|[1-9][0-9]{0,127})(?![\s\S])/,'instant');
function integer(value,min,max,label){if(!Number.isSafeInteger(value)||Object.is(value,-0)||value<min||value>max)fail(`invalid ${label}`);return value;}
function text(value,max,label){if(typeof value!=='string'||!value.trim()||!wellFormed(value)||value.length>max)fail(`invalid ${label}`);}
// Bound encoded size while copying, before allocating combined canonical text.
function json(value){
  let nodes=0,units=0,encoded=0;const ancestors=new Set();
  const add=n=>{encoded+=n;if(encoded>32*MIB)fail('public field exceeds 32 MiB canonical UTF-8');};
  const string=s=>{units+=s.length;if(!wellFormed(s)||s.length>65536||units>32*MIB)fail('JSON text budget/Unicode violation');};
  function visit(current,depth){
    if(++nodes>1000000||depth>64)fail('JSON node/depth budget exceeded');
    if(typeof current==='string'){string(current);add(utf8Length(JSON.stringify(current)));return current;}
    if(current===null||typeof current==='boolean'){add(String(current).length);return current;}
    if(typeof current==='number'&&Number.isSafeInteger(current)&&!Object.is(current,-0)){add(String(current).length);return current;}
    if(!current||typeof current!=='object'||ancestors.has(current))fail('plain acyclic JSON required');
    const array=Array.isArray(current),keys=Reflect.ownKeys(current);
    if(array?Object.getPrototypeOf(current)!==Array.prototype||current.length>250000||keys.length!==current.length+1:
      ![Object.prototype,null].includes(Object.getPrototypeOf(current)))fail('plain records/dense bounded arrays required');
    const result=array?[]:Object.create(null);ancestors.add(current);
    add(2+Math.max(0,(array?current.length:keys.length)-1));
    for(const key of keys){
      if(array&&key==='length')continue;
      const d=Object.getOwnPropertyDescriptor(current,key);
      if(typeof key!=='string'||!d||!('value' in d)||!d.enumerable||array&&(!/^(0|[1-9][0-9]*)(?![\s\S])/.test(key)||Number(key)>=current.length))fail('own enumerable JSON data required');
      string(key);if(!array)add(utf8Length(JSON.stringify(key))+1);
      Object.defineProperty(result,key,{value:visit(d.value,depth+1),enumerable:true,configurable:true,writable:true});
    }ancestors.delete(current);return result;
  }return visit(value,0);
}
function decision(value){
  record(value,['id','author','policy','rationale','choice','replaces'],'decision');id(value.id,'decision ID');text(value.author,256,'author');text(value.rationale,4096,'rationale');
  record(value.policy,['id','version','rationale'],'decision policy');id(value.policy.id,'policy ID');text(value.policy.version,128,'policy version');text(value.policy.rationale,4096,'policy rationale');
  if(value.choice==='choose'){if(value.replaces!==null)fail('choose requires null replacement');}
  else if(value.choice==='replace'){record(value.replaces,['id','recordSha256'],'replacement');id(value.replaces.id,'replacement ID');digest(value.replaces.recordSha256);}
  else fail('explicit choose/replace required');
}
function originalPins(value){
  record(value,Object.keys(SOURCE_LIMITS),'original source pins');
  for(const [role,max] of Object.entries(SOURCE_LIMITS)){
    const p=record(value[role],['sha256','byteLength'],'original pin');digest(p.sha256);integer(p.byteLength,1,max,'original byte length');
  }
}
async function canonicalPins(value){const result={};for(const role of Object.keys(SOURCE_LIMITS))result[role]={sha256:await hash(value[role])};return result;}
function sample(value){
  record(value,['sampleYear','sourceTick','effectiveNs'],'exact sample');integer(value.sampleYear,0,2000000,'sample year');
  pattern(value.sourceTick,/^(?:-1|0|[1-9][0-9]{0,5})(?![\s\S])/,'source tick');ns(value.effectiveNs);
}
function sampleJoin(refinement,selected,residents,selectedSample,anchorInterval){
  sample(selectedSample);const r=residents.observation,t=refinement.target;
  const {sampledState,regions,...arc}=r.arc;
  const instant=(BigInt(t.atlasBinding.originNs)+BigInt(selectedSample.sampleYear)*YEAR_NS).toString();
  const projected={body:r.body,provenance:r.provenance,interval:r.interval,year:r.year,sourceTick:r.sourceTick,effectiveNs:instant,annualOutcome:r.annualOutcome,arc};
  if(selectedSample.sampleYear<=refinement.anchor.year||r.year!==selectedSample.sampleYear||r.sourceTick!==selectedSample.sourceTick||selectedSample.effectiveNs!==instant||
    selected.year!==r.year||selected.sourceTick!==r.sourceTick||selected.effectiveNs!==instant||r.body!==t.body||r.arc.id!==t.arcId||r.arc.lineageId!==t.lineageId||
    !same(r.provenance,t.provenance)||!same(r.interval,anchorInterval)||selected.observedArcPopulation!==r.arc.population)fail('exact later annual/resident sample declarations disagree');
  return projected;
}
function observationKey(observation,binding){
  return hash({kind:'civ-annual-settlement-species-observation-1',provenance:observation.provenance,body:observation.body,
    sampleYear:observation.year,sourceTick:observation.sourceTick,effectiveNs:observation.effectiveNs,
    lineageId:observation.arc.lineageId,arcId:observation.arc.id,atlasBinding:binding});
}
const destinationKey=value=>canonicalString([value.regionId,value.cellId,value.kind,value.settlementId]);
function destinationsFrom(residents){
  const result=[];let cells=0,settlements=0;
  for(const region of residents.allocations)for(const cell of region.cells){
    if(++cells>4096)fail('more than 4096 cells');const base={regionId:region.regionId,cellId:cell.cellId,siteId:cell.siteId};
    result.push({...base,kind:'cell-residual',settlementId:null,budget:cell.unallocated});
    for(const s of cell.settlements){if(++settlements>4096)fail('more than 4096 settlements');result.push({...base,kind:'settlement',settlementId:s.id,budget:s.residents});}
  }return result.sort((a,b)=>compare(destinationKey(a),destinationKey(b)));
}
function cohorts(destinations,notLocated,population,residents){
  const known=new Map(population.assignments.map(row=>[row.species.id,{species:row.species,total:count(row.count),located:0n}])),expected=destinationsFrom(residents);
  list(destinations,8192,'complete destinations');if(destinations.length!==expected.length)fail('every settlement and cell residual must be explicit, including zero budgets');
  let budget=0n,unassigned=0n,nonzero=0;
  for(let i=0;i<expected.length;i++){
    const d=record(destinations[i],['regionId','cellId','siteId','kind','settlementId','budget','assignments','speciesUnassigned'],'destination');
    const {assignments,speciesUnassigned,...identity}=d;if(!same(identity,expected[i]))fail('destination identity/order/budget differs from resident parent');
    let total=count(speciesUnassigned);unassigned+=total;let previous=null;
    for(const row of list(assignments,1024,'sparse cohorts')){
      record(row,['species','count'],'cohort');const species=known.get(row.species?.id);
      if(!species||!same(row.species,species.species)||previous!==null&&previous>=row.species.id)fail('cohorts require exact fixed-policy revisions, unique and sorted');previous=row.species.id;
      const n=count(row.count);if(n===0n||++nonzero>65536)fail('only positive sparse assignments, at most 65536, are supported');species.located+=n;total+=n;
    }
    const n=count(d.budget);if(total!==n)fail('assigned counts plus destination speciesUnassigned must equal resident budget');budget+=n;
  }
  if(budget!==count(population.budget)||budget!==count(residents.observation.arc.population))fail('destination budgets must conserve the exact selected annual arc total');
  list(notLocated,1024,'complete notLocated');if(notLocated.length!==population.assignments.length)fail('notLocated requires every known species, including zero');
  let remaining=0n,knownTotal=0n;
  for(let i=0;i<notLocated.length;i++){
    const row=record(notLocated[i],['species','count'],'notLocated');if(!same(row.species,population.assignments[i].species))fail('notLocated identity/order differs from fixed policy');
    const species=known.get(row.species.id),n=count(row.count);if(species.located+n!==species.total)fail('located plus notLocated must equal selected annual species total');remaining+=n;knownTotal+=species.total;
  }
  if(knownTotal+count(population.unassigned)!==budget||unassigned!==remaining+count(population.unassigned))fail('aggregate annual policy/residual closure mismatch');
}
function apportioned(total,assignments,unassigned,budget){
  const weights=assignments.map(row=>({species:row.species,key:`species:${canonicalString(row.species)}`,count:count(row.count)}));weights.push({species:null,key:'unassigned',count:count(unassigned)});
  const ranked=weights.map((w,index)=>{const product=count(total)*w.count;return {index,key:w.key,count:product/budget,remainder:product%budget};});
  let left=count(total)-ranked.reduce((n,row)=>n+row.count,0n);ranked.sort((a,b)=>a.remainder===b.remainder?compare(a.key,b.key):a.remainder>b.remainder?-1:1);
  for(const row of ranked)if(left>0n){row.count++;left--;}if(left!==0n)fail('nonconserving stored refinement arithmetic');ranked.sort((a,b)=>a.index-b.index);
  return {budget:total,assignments:assignments.map((row,i)=>({species:row.species,count:ranked[i].count.toString()})),unassigned:ranked[ranked.length-1].count.toString()};
}
async function refinementSnapshot(r,parent){
  record(r,['version','scope','policy','parents','originalSources','canonicalSources','speciesSource','target','anchor','coverage','rows','gaps','verification','effects','refinementSha256'],'retained refinement');
  if(r.version!==ANNUAL_SPECIES_POPULATION_REFINEMENT_VERSION||r.scope!=='authored-scenario-refinement'||!same(r.policy,POLICY)||!same(r.verification,REFINEMENT_VERIFICATION)||!same(r.effects,REFINEMENT_EFFECTS))fail('unsupported retained refinement policy/claims');
  const p=parent.proposal;
  if(!same(r.parents,{compositionRecordSha256:parent.recordSha256,compositionDecisionId:parent.decision.id,observationKey:parent.observationKey})||
    !same(r.target,{body:parent.observation.body,arcId:parent.observation.arc.id,lineageId:parent.observation.arc.lineageId,atlasBinding:p.atlas.binding,provenance:parent.observation.provenance})||
    !same(r.anchor,{year:parent.observation.sampleYear,effectiveNs:p.temporal.effectiveNs,population:p.population})||
    !same(r.speciesSource,{bundleSha256:p.speciesBundle.sha256,definitions:'not-loaded',applicability:'unknown'}))fail('retained refinement differs from exact composition parent');
  record(r.originalSources,['speciesCompositionLedger','compositionSource','annualBody'],'refinement original sources');
  for(const role of ['speciesCompositionLedger','compositionSource','annualBody']){const pin=record(r.originalSources[role],['sha256','byteLength'],'refinement original pin');digest(pin.sha256);integer(pin.byteLength,1,(role==='speciesCompositionLedger'?32:16)*MIB,'original length');}
  if(r.originalSources.compositionSource.sha256!==p.civilization.observationsSha256)fail('retained composition original pin differs from adoption');
  record(r.canonicalSources,['speciesCompositionLedger','compositionSource','annualBody'],'refinement canonical sources');
  for(const pin of Object.values(r.canonicalSources)){record(pin,['sha256'],'refinement canonical pin');digest(pin.sha256);}
  record(r.coverage,['fromYear','untilYear','meaning','outside'],'refinement coverage');integer(r.coverage.untilYear,r.anchor.year,2000000,'coverage end');
  if(r.coverage.fromYear!==r.anchor.year||r.coverage.meaning!=='listed-samples-and-explicit-gaps-only'||r.coverage.outside!=='unknown')fail('unsupported retained coverage');
  const denominator=count(p.population.budget);if(denominator===0n)fail('positive retained anchor required');
  let previous=r.anchor.year-1,interrupted=false,derived=0;const gaps=[];
  for(const row of list(r.rows,10000,'retained rows',1)){
    record(row,['year','effectiveNs','sourceTick','status','reason','observedArcPopulation','population'],'retained row');integer(row.year,r.anchor.year,r.coverage.untilYear,'retained year');
    if(row.year<=previous||row.year>parent.observation.interval.compiledUntilYear)fail('retained years out of order/range');
    if(row.year>previous+1){gaps.push({fromYear:previous+1,untilYear:row.year-1,status:'unknown',reason:'years-not-supplied'});interrupted=true;}
    const tick=row.year===parent.observation.interval.compiledUntilYear?BigInt(row.year)/10n-1n:BigInt(row.year)/10n;
    if(row.sourceTick!==String(tick)||row.effectiveNs!==(BigInt(p.atlas.binding.originNs)+BigInt(row.year)*YEAR_NS).toString())fail('retained row clock differs');
    if(row.status==='derived'){
      if(interrupted||row.reason!==null||row.observedArcPopulation===null||(derived+=p.population.assignments.length+1)>100000)fail('invalid retained derived segment/budget');
      count(row.observedArcPopulation);
      if(!same(row.population,apportioned(row.observedArcPopulation,p.population.assignments,p.population.unassigned,denominator)))fail('retained row is not the exact fixed-policy partition');
    }else{
      if(row.status!=='unknown'||row.population!==null||!['anchor-segment-already-interrupted','another-active-composition-anchor','source-row-not-inspected','exact-arc-not-supplied'].includes(row.reason)||
        row.reason==='anchor-segment-already-interrupted'&&!interrupted)fail('invalid retained unknown row');
      if(row.observedArcPopulation!==null)count(row.observedArcPopulation);interrupted=true;
    }previous=row.year;
  }
  if(r.rows[0].year!==r.anchor.year||r.rows[0].status!=='derived'||r.rows[0].observedArcPopulation!==p.population.budget||previous!==r.coverage.untilYear||!same(r.gaps,gaps))fail('retained anchor/coverage/gaps differ');
  digest(r.refinementSha256);const {refinementSha256,...body}=r;if(await hash(body)!==refinementSha256)fail('retained refinement digest mismatch');
}
async function replay(ledger,reviewed){
  record(ledger,['version','records'],'annual cohort ledger');if(ledger.version!==ANNUAL_SETTLEMENT_SPECIES_LEDGER_VERSION)fail('unsupported annual cohort ledger');
  const active=new Map(),ids=new Set();
  for(const entry of list(ledger.records,1024,'annual cohort records')){
    record(entry,['version','scope','admission','observationKey','anchorObservationKey','residentObservationKey','observation','parents','refinement','sample','originalSourcePins','canonicalSources','destinations','notLocated','decision','atlasPlacement','populationMeaning','verification','effects','recordSha256'],'annual cohort record');
    if(entry.version!==ANNUAL_SETTLEMENT_SPECIES_ALLOCATION_VERSION||entry.scope!=='authored-scenario'||entry.admission!=='accepted-annual-partial-scenario-cohorts-only'||entry.atlasPlacement!=='not-bound'||!same(entry.populationMeaning,MEANING)||!same(entry.verification,VERIFICATION)||!same(entry.effects,EFFECTS))fail('unsupported annual cohort declaration/claims');
    record(entry.parents,['speciesComposition','residentAllocation'],'retained parents');const s=entry.parents.speciesComposition,r=entry.parents.residentAllocation;
    if(!same(reviewed.speciesHistory.get(s.recordSha256)??null,s)||!same(reviewed.residentHistory.get(r.recordSha256)??null,r))fail('exact parent snapshots absent/altered in complete histories');
    await refinementSnapshot(entry.refinement,s);sample(entry.sample);
    const selected=entry.refinement.rows.find(row=>row.year===entry.sample.sampleYear);if(!selected||selected.status!=='derived')fail('retained allocation must select a derived sample');
    const observation=sampleJoin(entry.refinement,selected,r,entry.sample,s.observation.interval);
    if(!same(entry.observation,observation)||entry.observationKey!==await observationKey(observation,entry.refinement.target.atlasBinding)||entry.anchorObservationKey!==s.observationKey||entry.residentObservationKey!==r.observationKey)fail('derived sample/anchor/resident key or snapshot mismatch');
    originalPins(entry.originalSourcePins);record(entry.canonicalSources,Object.keys(SOURCE_LIMITS),'canonical source pins');
    for(const pin of Object.values(entry.canonicalSources)){record(pin,['sha256'],'canonical source pin');digest(pin.sha256);}
    for(const [role,refRole] of [['speciesCompositionLedger','speciesCompositionLedger'],['compositionSource','compositionSource'],['refinementAnnualBody','annualBody']]){
      if(!same(entry.originalSourcePins[role],entry.refinement.originalSources[refRole])||!same(entry.canonicalSources[role],entry.refinement.canonicalSources[refRole]))fail('retained refinement input pins differ');
    }
    if(entry.canonicalSources.refinement.sha256!==await hash(entry.refinement)||entry.canonicalSources.spatial.sha256!==r.sources.spatial.sha256||entry.canonicalSources.residentAnnualBody.sha256!==r.sources.annualBody.sha256)fail('retained canonical source pins differ from exact parents');
    cohorts(entry.destinations,entry.notLocated,selected.population,r);decision(entry.decision);digest(entry.recordSha256);
    const {recordSha256,...body}=entry;if(await hash(body)!==recordSha256)fail('annual cohort record digest mismatch');
    const current=active.get(entry.observationKey),choice=entry.decision;if(ids.has(choice.id))fail('annual cohort decision ID reused');ids.add(choice.id);
    if(choice.choice==='choose'){if(current)fail('explicit replacement required for this derived observation');}
    else if(!current||choice.replaces.id!==current.decision.id||choice.replaces.recordSha256!==current.recordSha256)fail('replacement must pin exact active annual cohort');
    active.set(entry.observationKey,entry);
  }return [...active.values()].sort((a,b)=>compare(a.observationKey,b.observationKey));
}
function currentness(active,reviewed,ctx){
  return active.map(entry=>{
    const s=entry.parents.speciesComposition,r=entry.parents.residentAllocation;
    let status;
    if(reviewed.speciesActive.get(s.observationKey)?.recordSha256!==s.recordSha256||reviewed.residentActive.get(r.observationKey)?.recordSha256!==r.recordSha256)status='stale-parent';
    else if(reviewed.species.active.some(other=>other.recordSha256!==s.recordSha256&&other.observation.body===s.observation.body&&other.observation.arc.id===s.observation.arc.id&&
      same(other.observation.provenance,s.observation.provenance)&&same(other.proposal.atlas.binding,s.proposal.atlas.binding)&&other.observation.sampleYear>s.observation.sampleYear&&other.observation.sampleYear<=entry.sample.sampleYear))status='stale-competing-composition-anchor';
    else if(!same(entry.refinement.target,ctx.refinement.target))status='not-reviewed-other-target';
    else if(entry.refinement.refinementSha256!==ctx.refinement.refinementSha256)status='stale-refinement';
    else if(entry.observationKey!==ctx.key)status='not-reviewed-other-observation';
    else if(!same(entry.originalSourcePins,ctx.originalSourcePins)||!same(entry.canonicalSources,ctx.canonicalSources))status='stale-source-context';
    else status=ctx.row.status==='derived'?'current-supplied-sources-only':'stale-refinement';
    return {record:entry,status};
  });
}

export {json,decision,originalPins,canonicalPins,sampleJoin,observationKey,cohorts,refinementSnapshot,replay,currentness};
/** History-only knowledge never treats unreviewed source freshness as current. */
export function historyOnlyCurrentness(active,reviewed){return active.map(entry=>{
 const s=entry.parents.speciesComposition,r=entry.parents.residentAllocation;
 const status=reviewed.speciesActive.get(s.observationKey)?.recordSha256!==s.recordSha256||reviewed.residentActive.get(r.observationKey)?.recordSha256!==r.recordSha256?'stale-parent':
  reviewed.species.active.some(other=>other.recordSha256!==s.recordSha256&&other.observation.body===s.observation.body&&other.observation.arc.id===s.observation.arc.id&&same(other.observation.provenance,s.observation.provenance)&&same(other.proposal.atlas.binding,s.proposal.atlas.binding)&&other.observation.sampleYear>s.observation.sampleYear&&other.observation.sampleYear<=entry.sample.sampleYear)?'stale-competing-composition-anchor':'not-reviewed-source-context';
 return {record:entry,status};
});}
