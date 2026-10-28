/** Atlas-owned independent review of Civ's opt-in annual species refinement.
 * No runtime dependency on Civ, provider admission or biological verification. */
import {parseUniqueJson} from './unique-json.ts';
import {civilizationCanonicalJson as canonical} from './civilization-observation-canonical.ts';
import {compositionSha256, sameCompositionJson as same} from './species-composition-bytes.ts';
import {reviewCompositionCivSource, type JsonObject} from './species-composition-sources.ts';
import {readCivAdoptionLedger} from './civ-species-adoption-import.ts';
import {parseCivilizationAuthoringEnvelopeJson} from './civilization-authoring-envelope.ts';

const MIB=1024*1024, MAX=32*MIB, YEAR_NS=31557600000000000n;
const VERSION='civ-annual-species-population-refinement-1';
const POLICY='fixed-anchor-largest-remainder-contiguous-forward-1';
const encoder=new TextEncoder();
const fail=(message:string):never=>{throw new TypeError(`Annual species allocation: ${message}`);};
const wellFormed=(value:string)=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
export type AnnualSpeciesFileRole='refinement'|'speciesCompositionLedger'|'compositionSource'|'annualBody';
export type AnnualSpeciesFiles=Record<AnnualSpeciesFileRole,Blob>;
export type AnnualSpeciesOwner={envelopeBytes:Uint8Array;annualBytes:Uint8Array;universeSeed:string;bodyAddress:string;labBody:string};
export type AnnualSpeciesAttachment={refinement:JsonObject;originals:Record<AnnualSpeciesFileRole,Uint8Array>;
  pins:Record<AnnualSpeciesFileRole,{sha256:string;byteLength:number}>;sourceBytes:number};

function strictJson(bytes:Uint8Array,max:number):JsonObject {
  if(!bytes.length||bytes.length>max)fail('empty/oversized JSON input');
  if(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf)fail('UTF-8 BOM is unsupported');
  const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),64,{remaining:1000000});
  let units=0;
  const visit=(item:any):void=>{
    if(typeof item==='number'&&(!Number.isSafeInteger(item)||Object.is(item,-0)))fail('safe integers without negative zero required');
    if(typeof item==='string'){
      units+=item.length;if(!wellFormed(item)||item.length>65536||units>32*MIB)fail('text budget/Unicode violation');
    }else if(item&&typeof item==='object'){
      if(Array.isArray(item)&&item.length>50000)fail('array budget exceeded');
      for(const [key,child] of Object.entries(item)){
        units+=key.length;if(!wellFormed(key)||key.length>65536||units>32*MIB)fail('key budget/Unicode violation');visit(child);
      }
    }
  };
  visit(value);if(!value||typeof value!=='object'||Array.isArray(value))fail('JSON root must be an object');
  return value as JsonObject;
}
const hash=(value:unknown)=>compositionSha256(encoder.encode(canonical(value)));
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
const pin=async(bytes:Uint8Array)=>({sha256:await compositionSha256(bytes),byteLength:bytes.length});

function producerInputBudget(value:unknown):void{
  let nodes=0,units=0;
  const text=(value:string)=>{units+=value.length;if(value.length>65536||units>32*MIB)fail('producer aggregate text budget exceeded');};
  const visit=(item:any,depth:number):void=>{
    if(++nodes>1000000||depth>64)fail('producer aggregate node/depth budget exceeded');
    if(typeof item==='string')text(item);
    else if(item&&typeof item==='object')for(const [key,child] of Object.entries(item)){text(key);visit(child,depth+1);}
  };visit(value,0);
}

function reviewAnnual(source:JsonObject,body:string):JsonObject{
  const reviewed=reviewCompositionCivSource(source,body);
  // The shared composition reviewer bounds declaration text by code points;
  // Civ's annual-refinement input contract uses UTF-16 units for these fields.
  if(source.provenance.seed.length>1024||source.provenance.modelVersion.length>256)fail('Civ provenance text exceeds producer bounds');
  for(const event of source.events)if(event.id.length>1024)fail('Civ event ID exceeds producer bound');
  const members=source.schemaVersion==='civ-lab-annual-body-observation-bundle-1'?source.bodyObservations:[source];
  for(const member of members)for(const row of member.observations){
    if(row.annualOutcome.reason.length>4096)fail('annual outcome reason exceeds producer bound');
    for(const arc of row.arcs)for(const id of arc.eventIds)if(id.length>1024)fail('arc event ID exceeds producer bound');
  }return reviewed;
}

function anchor(parent:JsonObject,source:JsonObject,sourcePin:{sha256:string},original:boolean):JsonObject {
  const p=parent.proposal,civ=reviewAnnual(source,p.civilization.body);
  if(!same(civ.provenance,p.civilization.provenance)||civ.interval.fromYear!==p.atlas.binding.fromYear||
    civ.interval.configuredUntilYear!==p.atlas.binding.untilYear)fail('source provenance/configured interval differs from adoption');
  const row=civ.observations.find((row:JsonObject)=>row.year===p.temporal.sampleYear);
  const arc=row?.arcs.find((arc:JsonObject)=>arc.id===p.civilization.arcId&&arc.lineageId===p.civilization.lineageId);
  if(!row||row.status!=='observed'||!arc||arc.population!==p.population.budget||row.sourceTick!==p.temporal.sourceTick)
    fail('source does not reconstruct the exact adopted anchor');
  const observation={sourceFormat:civ.sourceFormat,observationsSha256:sourcePin.sha256,body:civ.body,
    provenance:civ.provenance,interval:civ.interval,sampleYear:row.year,sourceTick:row.sourceTick,
    status:row.status,annualOutcome:row.annualOutcome,arc};
  if(original&&(!same(observation,parent.observation)||civ.sourceFormat!==p.civilization.sourceFormat||
    sourcePin.sha256!==p.civilization.observationsSha256))fail('original composition source does not reconstruct its parent');
  if(!same(arc,parent.observation.arc)||!same(civ.interval,parent.observation.interval))fail('annual source anchor/compiled interval differs');
  return civ;
}
type Planned={source:JsonObject;arc:JsonObject|undefined;reason:string|null;effectiveNs:string;gap:{fromYear:number;untilYear:number}|null};
function planSamples(rows:JsonObject[],parent:JsonObject,active:JsonObject[]):Planned[]{
  const years=active.filter(other=>other.recordSha256!==parent.recordSha256&&other.observation.body===parent.observation.body&&
    other.observation.arc.id===parent.observation.arc.id&&same(other.observation.provenance,parent.observation.provenance)&&
    same(other.proposal.atlas.binding,parent.proposal.atlas.binding)&&other.observation.sampleYear>parent.observation.sampleYear)
    .map(other=>other.observation.sampleYear as number).sort((a,b)=>a-b);
  const plan:Planned[]=[];let previous=parent.observation.sampleYear-1,interrupted=false,next=0;
  for(const source of rows){
    const gap=source.year>previous+1?{fromYear:previous+1,untilYear:source.year-1}:null;if(gap)interrupted=true;
    const arc=source.arcs.find((arc:JsonObject)=>arc.id===parent.observation.arc.id&&arc.lineageId===parent.observation.arc.lineageId);
    let conflict=false;while(next<years.length&&years[next]!<=source.year){if(years[next]!>previous)conflict=true;next++;}
    const reason=interrupted?'anchor-segment-already-interrupted':conflict?'another-active-composition-anchor':
      source.status==='not-inspected'?'source-row-not-inspected':!arc?'exact-arc-not-supplied':null;
    if(reason!==null)interrupted=true;
    plan.push({source,arc,reason,gap,effectiveNs:(BigInt(parent.proposal.atlas.binding.originNs)+BigInt(source.year)*YEAR_NS).toString()});
    previous=source.year;
  }return plan;
}
type Weight={species:JsonObject|null;count:bigint;key:string};
function apportion(total:bigint,weights:Weight[],denominator:bigint):string[]{
  const ranked=weights.map((weight,index)=>{const product=total*weight.count;
    return {index,count:product/denominator,remainder:product%denominator,key:weight.key};});
  let remainder=total-ranked.reduce((sum,row)=>sum+row.count,0n);
  ranked.sort((a,b)=>a.remainder===b.remainder?(a.key<b.key?-1:a.key>b.key?1:0):a.remainder>b.remainder?-1:1);
  for(const row of ranked)if(remainder>0n){row.count++;remainder--;}
  if(remainder!==0n)fail('nonconserving apportionment');
  ranked.sort((a,b)=>a.index-b.index);return ranked.map(row=>row.count.toString());
}
function encodedSize(value:any):number{
  let bytes=0;const add=(amount:number)=>{bytes+=amount;if(bytes>MAX)fail('output preflight exceeds 32 MiB');};
  const visit=(item:any):void=>{
    if(item===null||typeof item!=='object'){add(encoder.encode(JSON.stringify(item)).length);return;}
    const array=Array.isArray(item),keys=Object.keys(item);add(2+Math.max(0,keys.length-1));
    for(const key of keys){if(!array)add(encoder.encode(JSON.stringify(key)).length+1);visit(item[key]);}
  };visit(value);return bytes;
}
function preflight(body:JsonObject,plan:Planned[],weights:Weight[]):void{
  let upper=encodedSize({...body,refinementSha256:'0'.repeat(64)});
  const add=(amount:number)=>{upper+=amount;if(upper>MAX)fail('output preflight exceeds 32 MiB');};
  const species=weights.slice(0,-1),templates=species.reduce((sum,weight)=>sum+encodedSize({species:weight.species,count:''}),0);
  add(Math.max(0,plan.length-1));let gaps=0;
  for(const item of plan){
    const {source,arc,reason,effectiveNs,gap}=item,common={year:source.year,effectiveNs,sourceTick:source.sourceTick};
    if(reason!==null)add(encodedSize({...common,status:'unknown',reason,observedArcPopulation:arc?.population??null,population:null}));
    else add(encodedSize({...common,status:'derived',reason:null,observedArcPopulation:arc!.population,
      population:{budget:arc!.population,assignments:[],unassigned:arc!.population}})+templates+species.length*arc!.population.length+Math.max(0,species.length-1));
    if(gap){add(encodedSize({...gap,status:'unknown',reason:'years-not-supplied'}));gaps++;}
  }add(Math.max(0,gaps-1));
}
async function recompute(refinement:JsonObject,parsed:Record<AnnualSpeciesFileRole,JsonObject>,pins:AnnualSpeciesAttachment['pins'],active:JsonObject[],parent:JsonObject):Promise<JsonObject>{
  if(refinement.version!==VERSION||refinement.policy?.id!==POLICY)fail('unsupported refinement version/policy');
  const original=anchor(parent,parsed.compositionSource,pins.compositionSource,true);
  const annual=anchor(parent,parsed.annualBody,pins.annualBody,false);
  const originalRows=new Map<number,JsonObject>(original.observations.map((row:JsonObject)=>[row.year,row]));
  for(const row of annual.observations){const before=originalRows.get(row.year);
    if(before&&before.status!=='not-inspected'&&row.status!=='not-inspected'&&!same(before,row))fail('overlapping known observations contradict');}
  const denominator=BigInt(parent.proposal.population.budget);if(denominator===0n)fail('positive anchor required');
  const weights:Weight[]=parent.proposal.population.assignments.map((row:JsonObject)=>({species:row.species,count:BigInt(row.count),key:`species:${canonical(row.species)}`}));
  weights.push({species:null,count:BigInt(parent.proposal.population.unassigned),key:'unassigned'});
  const supplied=annual.observations.filter((row:JsonObject)=>row.year>=parent.observation.sampleYear);
  const plan=planSamples(supplied,parent,active);if(plan.filter(row=>row.reason===null).length*weights.length>100000)fail('derived category budget exceeded');
  const canonicalSources:JsonObject={};
  for(const role of ['speciesCompositionLedger','compositionSource','annualBody'] as const)canonicalSources[role]={sha256:await hash(parsed[role])};
  const body:JsonObject={version:VERSION,scope:'authored-scenario-refinement',
    policy:{id:POLICY,weights:'exact-adopted-anchor-counts-including-unassigned',tieBreak:'ascending-canonical-species-identity-before-unassigned',temporal:'contiguous-supplied-years-forward-from-anchor'},
    parents:{compositionRecordSha256:parent.recordSha256,compositionDecisionId:parent.decision.id,observationKey:parent.observationKey},
    originalSources:{speciesCompositionLedger:pins.speciesCompositionLedger,compositionSource:pins.compositionSource,annualBody:pins.annualBody},
    canonicalSources,speciesSource:{bundleSha256:parent.proposal.speciesBundle.sha256,definitions:'not-loaded',applicability:'unknown'},
    target:{body:parent.observation.body,arcId:parent.observation.arc.id,lineageId:parent.observation.arc.lineageId,atlasBinding:parent.proposal.atlas.binding,provenance:parent.observation.provenance},
    anchor:{year:parent.observation.sampleYear,effectiveNs:parent.proposal.temporal.effectiveNs,population:parent.proposal.population},
    coverage:{fromYear:parent.observation.sampleYear,untilYear:supplied[supplied.length-1].year,meaning:'listed-samples-and-explicit-gaps-only',outside:'unknown'},rows:[],gaps:[],
    verification:{sourceBytesVerified:false,speciesDefinitionsVerified:false,speciesApplicabilityVerified:false,atlasBindingVerified:false,simulationReplayed:false,biologicalTruthVerified:false},
    effects:{simulationStateChanged:false,populationStateChanged:false,continuityEstablished:false,birthsDeathsMigrationInferred:false,inheritanceInferred:false,scientificCausationEstablished:false,settlementResidentsCreated:false}};
  preflight(body,plan,weights);
  for(const item of plan){const {source,arc,reason,effectiveNs,gap}=item;
    if(gap)body.gaps.push({...gap,status:'unknown',reason:'years-not-supplied'});
    let population:JsonObject|null=null;
    if(reason===null){const counts=apportion(BigInt(arc!.population),weights,denominator);
      population={budget:arc!.population,assignments:weights.slice(0,-1).map((weight,index)=>({species:weight.species,count:counts[index]})),unassigned:counts[counts.length-1]};}
    body.rows.push({year:source.year,effectiveNs,sourceTick:source.sourceTick,status:reason===null?'derived':'unknown',reason,
      observedArcPopulation:arc?.population??null,population});
  }
  return {...body,refinementSha256:await hash(body)};
}

/** The annual source is bound to the whole retained original, including all
 * bundled bodies. Exact equal buffers are shared, never double-charged. */
export async function readAnnualSpeciesAttachment(files:AnnualSpeciesFiles,owner:AnnualSpeciesOwner,maxAdditionalBytes:number):Promise<AnnualSpeciesAttachment>{
  const limits={refinement:MAX,speciesCompositionLedger:MAX,compositionSource:16*MIB,annualBody:16*MIB};
  const originals={} as AnnualSpeciesAttachment['originals'],pins={} as AnnualSpeciesAttachment['pins'];
  if(!Number.isSafeInteger(maxAdditionalBytes)||maxAdditionalBytes<0||maxAdditionalBytes>MAX)fail('invalid retained byte allowance');
  let sourceBytes=0;
  for(const role of ['annualBody','compositionSource','speciesCompositionLedger','refinement'] as const){
    const file=files[role];if(!file||!file.size||file.size>limits[role])fail(`invalid ${role} file size`);
    // Only the two source roles can share the current annual original. Other
    // files must fit before their buffers are allocated.
    const mayShare=(role==='annualBody'||role==='compositionSource')&&file.size===owner.annualBytes.length;
    if(!mayShare&&file.size>maxAdditionalBytes-sourceBytes)fail('shared 32 MiB source registry capacity exceeded');
    let bytes:Uint8Array<ArrayBufferLike>=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size)fail('file size changed');
    if(role==='annualBody'&&!bytesEqual(bytes,owner.annualBytes))fail('annual source is not the exact currently imported original');
    if(mayShare&&bytesEqual(bytes,owner.annualBytes))bytes=owner.annualBytes;else sourceBytes+=bytes.length;
    if(sourceBytes>maxAdditionalBytes)fail('shared 32 MiB source registry capacity exceeded');
    originals[role]=bytes;pins[role]=await pin(bytes);
  }
  const reviewed=await reviewAnnualSpeciesPopulationOriginals(originals,owner);
  return {refinement:reviewed.refinement,originals,pins,sourceBytes};
}

/** Shared source-review core for independent consumers of embedded originals.
 * This has no four-file UI state or registry side effects. */
export async function reviewAnnualSpeciesPopulationOriginals(input:Record<AnnualSpeciesFileRole,Uint8Array>,context:AnnualSpeciesOwner):Promise<{
  refinement:JsonObject;parsed:Record<AnnualSpeciesFileRole,JsonObject>;pins:AnnualSpeciesAttachment['pins'];
  adoption:Awaited<ReturnType<typeof readCivAdoptionLedger>>;parent:JsonObject}>{
  const limits={refinement:MAX,speciesCompositionLedger:MAX,compositionSource:16*MIB,annualBody:16*MIB};
  const owner={...context,envelopeBytes:context.envelopeBytes.slice(),annualBytes:context.annualBytes.slice()};
  const originals={} as Record<AnnualSpeciesFileRole,Uint8Array>,parsed={} as Record<AnnualSpeciesFileRole,JsonObject>,pins={} as AnnualSpeciesAttachment['pins'];
  for(const role of Object.keys(limits) as AnnualSpeciesFileRole[]){
    if(!(input[role] instanceof Uint8Array)||!input[role].length||input[role].length>limits[role])fail(`invalid ${role} source bytes`);
    originals[role]=input[role].slice();parsed[role]=strictJson(originals[role],limits[role]);pins[role]=await pin(originals[role]);
  }
  if(!bytesEqual(originals.annualBody,owner.annualBytes))fail('annual source is not the exact currently imported original');
  producerInputBudget({speciesCompositionLedger:parsed.speciesCompositionLedger,
    compositionRecordSha256:parsed.refinement.parents?.compositionRecordSha256,
    compositionSource:parsed.compositionSource,annualBody:parsed.annualBody,
    sourcePins:{speciesCompositionLedger:pins.speciesCompositionLedger,compositionSource:pins.compositionSource,annualBody:pins.annualBody},policy:POLICY});
  const reviewed=await readCivAdoptionLedger(originals.speciesCompositionLedger);
  const parent=reviewed.active.find(row=>row.recordSha256===parsed.refinement.parents?.compositionRecordSha256)??
    fail('selected parent is not active in the complete supplied ledger');
  const envelope=parseCivilizationAuthoringEnvelopeJson(new TextDecoder('utf-8',{fatal:true}).decode(owner.envelopeBytes)).envelope;
  if(parent.proposal.atlas.envelopeSha256!==await compositionSha256(owner.envelopeBytes)||!same(parent.proposal.atlas.binding,envelope.binding)||
    envelope.binding.universeSeed!==owner.universeSeed||envelope.binding.bodyAddress!==owner.bodyAddress||envelope.binding.labBody!==owner.labBody)
    fail('adopted parent does not pin the current original envelope and body');
  const expected=await recompute(parsed.refinement,parsed,pins,reviewed.active,parent);
  if(!same(parsed.refinement,expected))fail('complete refinement differs from independent recomputation');
  return {refinement:expected,parsed,pins,adoption:reviewed,parent};
}
