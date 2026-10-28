/** Thin Atlas contract for Civilization Lab. The lab owns all origins,
 * technology, populations, events and outcomes. This adapter owns identity,
 * exact time conversion and transport. It does not simulate civilizations. */
import {formatAddress, parseAddress, type BodyAddress} from './address.ts';
import {YEAR_NS, UNIVERSE_END_NS, type Ns} from './world-time.ts';

export const CIVILIZATION_BRIDGE_VERSION = 'atlas-civilization-bridge-4';
/** Matches ../civilization-lab/src/views.mjs ERA_NAMES. Display labels only:
 * the provider must supply the lab's computed current era. */
export const CIVILIZATION_ERAS = [
  'Forager', 'Sedentary', 'Agrarian state', 'Industrial',
  'Atomic and information', 'Interplanetary', 'Interstellar', 'Stellar engineering',
] as const;
export type CivilizationEra = 0|1|2|3|4|5|6|7;
export const CIVILIZATION_MAX_YEAR = 2_000_000;
export type CivilizationBinding = {
  universeSeed:string; address:string|BodyAddress;
  /** Shared by every body in one compiled lab domain. Domains, rather than
   * individual bodies, own a history seed so voyages and colonies agree. */
  domainId:string;
  /** Explicit mapping; never silently bind an Atlas planet to a stub fixture. */
  labBody:string;
  /** Absolute Atlas instant corresponding to lab year 0, authored by the
   * environment integration, never inferred from the requested date. */
  originNs:Ns;
  fromYear:number; untilYear:number;
};
export type CivilizationRequest = {
  version:typeof CIVILIZATION_BRIDGE_VERSION;
  universeSeed:string; bodyAddress:string; domainId:string; labBody:string;
  /** Time is excluded from the seed: seeking never creates another history. */
  worldSeed:string;
  originNs:Ns; dateNs:Ns; year:number; tick:bigint; remainderNs:Ns;
};
/** Atlas projection of Lab events, not a complete CivEvent validation schema.
 * Retains the lab's event ordering and causal IDs. */
export type CivilizationLabEvent = {
  id:string; dateYear:number; kind:string; phase:number; kindRank:number;
  ownerId:string; intentKey:string; causes:readonly {eventId:string}[];
  precision:'year'|'decade'; resolution:'accepted'|'pre-empted'; reason:string|null;
  /** An accepted event can still record a rejected colony arrival. */
  data:{stage:string|null;outcome:string|null};
};
export type CivilizationEventScope = 'body-and-relevant-contacts'|
  'domain-wide-compiled-events-through-last-requested-year';
/** One Lab civilization arc's state at the snapshot's annual sample. A lineage
 * can have multiple arcs; sharing a lineage does not merge their populations
 * or imply that they have the same contemporary development level. */
export type CivilizationArcSnapshot = {
  id:string; lineageId:string; population:bigint; era:CivilizationEra|null;
  /** Optional source-decade event IDs supplied by annual observation export v2. */
  eventIds?:readonly string[];
};
/** Matches the annual body export. Observed population and era do not establish
 * an annual lineage outcome; a known outcome needs a future source contract. */
export type CivilizationAnnualOutcome = {status:'not-modelled'; reason:string};
export type CivilizationSnapshot = {
  status:'known'; worldSeed:string; body:string; year:number;
  /** Highest contemporaneous observed arc era, never a universal body level or
   * result.maxEra (which can include other epochs). Consult arcs for diversity. */
  era:CivilizationEra|null; population:bigint;
  annualOutcome:CivilizationAnnualOutcome;
  /** Preserve every supplied body arc, including zero-population observations.
   * Their populations sum to population; era is their maximum non-null era. */
  arcs:readonly CivilizationArcSnapshot[];
  modelVersion:string; manifestDigest:string; recipeDigest:string;
  resultDigest:string; inputBundleDigest:string;
  /** Domain-wide exports must retain their source scope until a provider
   * explicitly establishes the body's event subset. */
  eventScope:CivilizationEventScope;
  events:readonly CivilizationLabEvent[];
};
/** `uninhabited` is a positive provider conclusion over complete authored
 * body and time coverage; missing or sparse inspection data is `not-modelled`. */
export type CivilizationProviderReply = CivilizationSnapshot |
  {status:'not-modelled'|'uninhabited'|'outside-model-range'; reason:string};
/** Wraps an exported lab history or a worker/server query using the lab's
 * authoritative projection. A final run state cannot stand in for all years. */
export type CivilizationProvider = (request:CivilizationRequest)=>CivilizationProviderReply;
export type CivilizationTimelineEvent = CivilizationLabEvent & {dateNs:Ns};
export type CivilizationQueryResult = {
  version:typeof CIVILIZATION_BRIDGE_VERSION; bodyAddress:string; dateNs:Ns;
  /** Binding-declared history coverage; this does not imply a provider exists. */
  declaredWindow:{fromNs:Ns;untilNs:Ns};
  request:CivilizationRequest|null;
} & ({status:'not-modelled'|'uninhabited'|'outside-model-range'; reason:string} |
  {status:'known'; snapshot:CivilizationSnapshot; eraName:typeof CIVILIZATION_ERAS[number]|null;
    /** Sub-year requests explicitly share the lab's annual sample. */
    sampleFromNs:Ns; sampleUntilNs:Ns; eventScope:CivilizationEventScope;
    events:readonly CivilizationTimelineEvent[]});

function requireDate(date:Ns):void {
  if(typeof date!=='bigint'||date<0n||date>UNIVERSE_END_NS) throw new RangeError('Civilization date must be within [0, UNIVERSE_END_NS]');
}
function requireText(value:string,label:string):void {
  if(typeof value!=='string'||!value.trim()) throw new TypeError(`Civilization ${label} must be non-empty`);
}
/** Matches the Lab event validator's nullable, nonempty, well-formed text.
 * Whitespace is preserved; Unicode mode matches only unpaired surrogates. */
function requireNullableEventText(value:string|null,label:string):void {
  if(value!==null&&(typeof value!=='string'||value.length===0||/[\uD800-\uDFFF]/u.test(value))) {
    throw new TypeError(`Civilization event ${label} must be null or non-empty well-formed text`);
  }
}
/** Lab transition-table-v1 input identities; Atlas addresses use their own
 * parser and must not be constrained by this Lab-only ASCII grammar. */
function requireLabIdentity(value:string,label:string):void {
  if(typeof value!=='string'||value.length<1||value.length>128||/[^A-Za-z0-9_./:-]/.test(value)) {
    throw new TypeError(`Civilization ${label} must contain 1..128 ASCII characters from [A-Za-z0-9_./:-]`);
  }
}
function canonicalBody(value:string|BodyAddress):string {
  const address=parseAddress(typeof value==='string'?value:formatAddress(value));
  if(!address||!('slot' in address)||!/^planet\/(0|[1-9]\d*)(?:\/moon\/(0|[1-9]\d*))?$/.test(address.slot)) throw new TypeError('Civilization query requires a planet or moon address');
  if(typeof value!=='string') {
    // The canonical string omits sectorCell, so format/parse alone cannot
    // detect a missing or contradictory sector supplied by an object caller.
    if(!Object.hasOwn(value,'sectorCell')) throw new TypeError('Civilization object address must own its sectorCell vector');
    const sector=value.sectorCell;
    if(!Array.isArray(sector)||sector.length!==3) throw new TypeError('Civilization object address sectorCell must be a dense three-BigInt vector matching genCell');
    for(let axis=0;axis<3;axis++) {
      const coordinate=sector[axis];
      if(!Object.hasOwn(sector,axis)||typeof coordinate!=='bigint'||coordinate!==address.sectorCell[axis]) throw new TypeError('Civilization object address sectorCell must be a dense three-BigInt vector matching genCell');
    }
  }
  return formatAddress(address);
}
function validateBinding(binding:CivilizationBinding):string {
  requireText(binding.universeSeed,'universe seed');
  requireLabIdentity(binding.labBody,'lab body');
  requireLabIdentity(binding.domainId,'domain identity');
  // Preserve the Lab's unambiguous arc/body/lineage identity construction.
  if(binding.labBody.includes(':lin:')) throw new TypeError('Civilization lab body must not contain :lin:');
  if(/^(arc:|lin:)/.test(binding.domainId)) throw new TypeError('Civilization domain identity must not begin arc: or lin:');
  requireDate(binding.originNs);
  if(!Number.isSafeInteger(binding.fromYear)||!Number.isSafeInteger(binding.untilYear)||
    binding.fromYear<0||binding.untilYear>CIVILIZATION_MAX_YEAR||binding.fromYear>=binding.untilYear||
    binding.fromYear%10!==0||binding.untilYear%10!==0) throw new RangeError('Civilization binding requires decade-aligned bounds within [0, 2000000] years');
  if(binding.originNs+BigInt(binding.untilYear)*YEAR_NS>UNIVERSE_END_NS) throw new RangeError('Civilization binding exceeds the universe time ceiling');
  return canonicalBody(binding.address);
}
function compareText(a:string,b:string):number {return a<b?-1:a>b?1:0;}
function compareEvents(a:CivilizationLabEvent,b:CivilizationLabEvent):number {
  // src/events.mjs:compareEvents is authoritative (owner precedes kind rank).
  return a.dateYear-b.dateYear||a.phase-b.phase||compareText(a.ownerId,b.ownerId)||
    a.kindRank-b.kindRank||compareText(a.intentKey,b.intentKey)||compareText(a.id,b.id);
}
function validateArcs(snapshot:CivilizationSnapshot):void {
  if(!Array.isArray(snapshot.arcs)) throw new Error('Civilization Lab arcs must be an array');
  const ids=new Set<string>(); let population=0n,era:CivilizationEra|null=null;
  for(const arc of snapshot.arcs) {
    if(!arc||typeof arc!=='object'||Array.isArray(arc)||typeof arc.lineageId!=='string'||!arc.lineageId.startsWith('lin:')) throw new Error('Invalid Civilization Lab arc or lineage identity');
    // Lab-generated identities compose bounded body IDs; the complete arc or
    // lineage ID can legitimately exceed the input IDs' 128-character limit.
    const originBody=arc.lineageId.slice(4);
    requireLabIdentity(originBody,'arc lineage origin body');
    if(originBody.includes(':lin:')) throw new Error('Civilization arc lineage origin body must not contain :lin:');
    const prefix=`arc:${snapshot.body}:${arc.lineageId}:`;
    if(typeof arc.id!=='string'||/[^A-Za-z0-9_./:-]/.test(arc.id)||!arc.id.startsWith(prefix)||!/^(0|[1-9]\d*)$/.test(arc.id.slice(prefix.length))||ids.has(arc.id)) throw new Error('Invalid or duplicate Civilization Lab arc identity');
    if(typeof arc.population!=='bigint'||arc.population<0n||
      (arc.era!==null&&(!Number.isInteger(arc.era)||arc.era<0||arc.era>7))||
      (arc.population===0n)!==(arc.era===null)) throw new Error('Invalid Civilization Lab arc population or era');
    ids.add(arc.id); population+=arc.population;
    if(arc.era!==null&&(era===null||arc.era>era)) era=arc.era;
  }
  if(population!==snapshot.population||era!==snapshot.era) throw new Error('Civilization Lab arc populations or eras do not match the body aggregate');
}
function validateSnapshot(snapshot:CivilizationSnapshot,request:CivilizationRequest,binding:CivilizationBinding):void {
  if(snapshot.worldSeed!==request.worldSeed||snapshot.body!==request.labBody||snapshot.year!==request.year) throw new Error('Civilization provider identity or sample year mismatch');
  if(typeof snapshot.population!=='bigint'||snapshot.population<0n||
    (snapshot.era!==null&&(!Number.isInteger(snapshot.era)||snapshot.era<0||snapshot.era>7))||
    (snapshot.population===0n)!==(snapshot.era===null)) throw new Error('Invalid Civilization Lab population or era');
  validateArcs(snapshot);
  requireText(snapshot.modelVersion,'model version');
  const annualOutcome=snapshot.annualOutcome;
  if(!annualOutcome||typeof annualOutcome!=='object'||Array.isArray(annualOutcome)||
    Object.keys(annualOutcome).length!==2||!Object.hasOwn(annualOutcome,'status')||
    !Object.hasOwn(annualOutcome,'reason')||annualOutcome.status!=='not-modelled') {
    throw new Error('Civilization annual outcome must explicitly be not-modelled with a reason');
  }
  requireText(annualOutcome.reason,'annual outcome reason');
  if(/[\uD800-\uDFFF]/u.test(annualOutcome.reason)) throw new Error('Civilization annual outcome reason must be well-formed text');
  for(const digest of [snapshot.manifestDigest,snapshot.recipeDigest,snapshot.resultDigest,snapshot.inputBundleDigest]) {
    if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Civilization provider requires complete SHA-256 provenance');
  }
  if(snapshot.eventScope!=='body-and-relevant-contacts'&&snapshot.eventScope!=='domain-wide-compiled-events-through-last-requested-year') throw new Error('Civilization provider requires an explicit event scope');
  if(!Array.isArray(snapshot.events)) throw new Error('Civilization Lab events must be an array');
  const ids=new Set<string>();
  for(const event of snapshot.events) {
    if(!Number.isSafeInteger(event.dateYear)||event.dateYear<binding.fromYear||event.dateYear>=binding.untilYear||
      !Number.isSafeInteger(event.phase)||event.phase<0||event.phase>5||!Number.isSafeInteger(event.kindRank)||event.kindRank<0||ids.has(event.id)) throw new Error('Invalid Civilization Lab event date, ordering or duplicate identity');
    requireText(event.id,'event id'); requireText(event.kind,'event kind');
    requireText(event.ownerId,'event owner'); requireText(event.intentKey,'event intent');
    if((event.precision!=='year'&&event.precision!=='decade')||
      (event.resolution!=='accepted'&&event.resolution!=='pre-empted')) throw new Error('Invalid Civilization Lab event precision or resolution');
    requireNullableEventText(event.reason,'reason');
    if(!event.data||typeof event.data!=='object'||Array.isArray(event.data)) throw new Error('Civilization Lab event data must be an object');
    requireNullableEventText(event.data.stage,'stage'); requireNullableEventText(event.data.outcome,'outcome');
    if(event.ownerId.includes('|')||event.kind.includes('|')) throw new Error('Civilization event owner and kind must not contain the identity delimiter');
    const tick=BigInt(event.dateYear)/10n;
    if(event.id!==`${event.ownerId}|${event.kind}|${tick}|${event.intentKey}`) throw new Error('Civilization provider event identity does not match its owner, kind, date tick and intent');
    if(!Array.isArray(event.causes)) throw new Error('Civilization Lab event causes must be an array');
    for(const cause of event.causes) requireText(cause.eventId,'event cause');
    ids.add(event.id);
  }
}

/** [fromYear, untilYear) is a compiled window. Outside it, return unknown
 * coverage: never infer extinction or extrapolate. No provider is connected
 * by default, because fixture output is not an Atlas planet's history. */
export function civilizationAt(binding:CivilizationBinding,t:Ns,provider?:CivilizationProvider):CivilizationQueryResult {
  binding={universeSeed:binding.universeSeed,address:binding.address,domainId:binding.domainId,labBody:binding.labBody,
    originNs:binding.originNs,fromYear:binding.fromYear,untilYear:binding.untilYear};
  const bodyAddress=validateBinding(binding); requireDate(t);
  const fromNs=binding.originNs+BigInt(binding.fromYear)*YEAR_NS;
  const untilNs=binding.originNs+BigInt(binding.untilYear)*YEAR_NS;
  const base={version:CIVILIZATION_BRIDGE_VERSION,bodyAddress,dateNs:t,
    declaredWindow:{fromNs,untilNs}} as const;
  if(t<fromNs||t>=untilNs) return {...base,request:null,status:'outside-model-range',reason:'Date is outside the declared Civilization Lab history window'};
  const elapsed=t-binding.originNs;
  const year=Number(elapsed/YEAR_NS); // bounded by the explicit 2 Myr window
  const request:CivilizationRequest={version:CIVILIZATION_BRIDGE_VERSION,
    universeSeed:binding.universeSeed,bodyAddress,domainId:binding.domainId,labBody:binding.labBody,
    worldSeed:JSON.stringify([CIVILIZATION_BRIDGE_VERSION,binding.universeSeed,binding.domainId]),
    originNs:binding.originNs,dateNs:t,year,tick:BigInt(year)/10n,remainderNs:elapsed%YEAR_NS};
  if(!provider) return {...base,request,status:'not-modelled',reason:'No Civilization Lab history provider is connected'};
  const reply=provider({...request});
  if(!reply||typeof reply!=='object') throw new Error('Civilization provider returned an invalid reply');
  const status=reply.status;
  if(status!=='known') {
    if(status!=='not-modelled'&&status!=='uninhabited'&&status!=='outside-model-range') throw new Error('Civilization provider returned an invalid status reply');
    const reason=reply.reason;
    if(typeof reason!=='string') throw new Error('Civilization provider returned an invalid status reply');
    return {...base,request,status,reason};
  }
  // Validate the detached values, including annualOutcome, that callers receive,
  // protecting cached provider history too.
  const snapshot=structuredClone(reply);
  if(snapshot.status!=='known') throw new Error('Civilization provider returned an invalid known snapshot status');
  validateSnapshot(snapshot,request,binding);
  const events=snapshot.events.filter(e=>e.dateYear<=year)
    .sort(compareEvents).map(e=>({...e,dateNs:binding.originNs+BigInt(e.dateYear)*YEAR_NS}));
  return {...base,request,status:'known',snapshot,eraName:snapshot.era===null?null:CIVILIZATION_ERAS[snapshot.era],
    sampleFromNs:binding.originNs+BigInt(year)*YEAR_NS,sampleUntilNs:binding.originNs+BigInt(year+1)*YEAR_NS,
    eventScope:snapshot.eventScope,events};
}

/** Decimal strings for all BigInts, including source population and dates.
 * The explicit annualOutcome status and source reason remain intact. */
export function serializeCivilizationQuery(result:CivilizationQueryResult):string {
  return JSON.stringify(result,(_key,value)=>typeof value==='bigint'?value.toString():value);
}
