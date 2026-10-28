/** Offline review of Civilization Lab observations, never a provider or known
 * snapshot. Structural consistency does not authenticate source digests, replay
 * the Lab, establish complete coverage or bind an Atlas address/origin. */
import type {CivilizationAnnualOutcome, CivilizationArcSnapshot, CivilizationEra} from './civilization-query.ts';
import {civilizationCanonicalJson} from './civilization-observation-canonical.ts';

export const CIVILIZATION_OBSERVATION_EXPORT_VERSION = 'civ-lab-annual-body-observations-2';
export const CIVILIZATION_OBSERVATION_EXPORT_VERSION_LEGACY = 'civ-lab-annual-body-observations-1';
export const CIVILIZATION_OBSERVATION_BUNDLE_VERSION = 'civ-lab-annual-body-observation-bundle-1';
const OBSERVATION_SCOPE = 'stepped-civilisation-arcs-in-supplied-inspections';
const EVENT_SCOPE = 'domain-wide-compiled-events-through-last-requested-year';
const ARC_EVENT_SCOPE = 'compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year';
const BODY_CIVILISATION_EVENT_SCOPE = 'compiled event IDs associated with observed civilisation arcs for this body in supplied inspections, filtered through the observation year; null when the source decade is not inspected';
const SOURCE_VALIDATION = 'source-consistency-and-result-roots; inspection-payloads-not-replayed';
const SOURCE_VALIDATION_WITH_EVENT_DIGEST = 'source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed';
const EVENT_CAUSE_EDGES = new Set(['TRIGGERED','RAISED_HAZARD','ENABLED','CHAIN','EXOGENOUS']);
/** Import budgets reject oversized artifacts rather than truncating observations. */
export const CIVILIZATION_OBSERVATION_IMPORT_LIMITS = Object.freeze({
  jsonBytes:16*1024*1024, nodes:500_000, depth:32, arrayEntries:50_000,
  textUnits:65_536, totalTextUnits:16*1024*1024, decimalDigits:4096,
  observations:10_000, arcsPerObservation:4096, events:20_000,
});
type Data = null|boolean|number|string|bigint|Data[]|{[key:string]:Data};
export type CivilizationObservationEvent = Readonly<Record<string,Data>> & {
  id:string; dateYear:number; phase:number; ownerId:string; kind:string; kindRank:number; intentKey:string;
};
type CivilizationObservationArc = CivilizationArcSnapshot & {eventIds?:readonly string[]};
export type CivilizationObservationRow = {
  year:number; sourceTick:string; annualOutcome:CivilizationAnnualOutcome;
  eventIds:readonly string[]; status:'observed'|'not-inspected'|'no-active-arc-observed';
  civilisationEventIds?:readonly string[]|null;
  population:bigint|null; era:CivilizationEra|null; arcs:readonly CivilizationObservationArc[];
};
export type CivilizationObservationArtifact = {
  schemaVersion:typeof CIVILIZATION_OBSERVATION_EXPORT_VERSION|typeof CIVILIZATION_OBSERVATION_EXPORT_VERSION_LEGACY; scope:'authored-scenario'; body:string;
  provenance:{domainId:string;seed:string;modelVersion:string;inputBundleDigest:string;manifestDigest:string;
    recipeDigest:string;resultDigest:string;eventsDigest?:string;
    validation:typeof SOURCE_VALIDATION|typeof SOURCE_VALIDATION_WITH_EVENT_DIGEST};
  interval:{fromYear:number;compiledUntilYear:number;configuredUntilYear:number};
  observationScope:typeof OBSERVATION_SCOPE; eventScope:typeof EVENT_SCOPE; arcEventScope?:typeof ARC_EVENT_SCOPE;
  civilisationEventScope?:typeof BODY_CIVILISATION_EVENT_SCOPE;
  events:readonly CivilizationObservationEvent[]; observations:readonly CivilizationObservationRow[];
};
export type CivilizationObservationImport = {
  /** Exact full source body document, or the explicitly selected bundle member.
   * Canonical parsed identity; never a digest of the transport file bytes. */
  canonicalBodyJson:string;
  status:'offline-review-observations'; providerReady:false; coverageVerified:false;
  /** Provenance identifiers are retained declarations, not authenticated bytes. */
  provenanceVerified:false; labValidation:'not-performed'; artifact:CivilizationObservationArtifact;
};
function fail(message:string):never {throw new TypeError(`Civilization observation import: ${message}`);}
/** JSON.parse silently keeps the last duplicate member; reject ambiguous identity fields first. */
function rejectDuplicateJsonObjectKeys(source:string):void {
  let index=0;
  const whitespace=()=>{while(source[index]===' '||source[index]==='\t'||source[index]==='\r'||source[index]==='\n')index++;};
  const string=():string=>{
    if(source[index]!=='"')fail('invalid serialized JSON');
    const start=index++;
    while(index<source.length){
      const character=source[index++]!;
      if(character==='\\'){index++;continue;}
      if(character==='"'){
        try{return JSON.parse(source.slice(start,index)) as string;}
        catch{fail('invalid serialized JSON');}
      }
    }
    return fail('invalid serialized JSON');
  };
  const value=(depth:number):void=>{
    if(depth>CIVILIZATION_OBSERVATION_IMPORT_LIMITS.depth)fail('node/depth budget exceeded');
    whitespace();
    if(source[index]==='{'){
      index++;whitespace();
      const names=new Set<string>();
      if(source[index]==='}'){index++;return;}
      while(true){
        const name=string();
        if(names.has(name))fail('duplicate JSON object key');
        names.add(name);whitespace();
        if(source[index]!==':')fail('invalid serialized JSON');
        index++;value(depth+1);whitespace();
        if(source[index]===','){index++;whitespace();continue;}
        if(source[index]==='}'){index++;return;}
        fail('invalid serialized JSON');
      }
    }
    if(source[index]==='['){
      index++;whitespace();
      if(source[index]===']'){index++;return;}
      while(true){
        value(depth+1);whitespace();
        if(source[index]===','){index++;whitespace();continue;}
        if(source[index]===']'){index++;return;}
        fail('invalid serialized JSON');
      }
    }
    if(source[index]==='"'){string();return;}
    const start=index;
    while(index<source.length&&!/[\s,}\]]/.test(source[index]!))index++;
    if(index===start)fail('invalid serialized JSON');
  };
  value(0);whitespace();
  if(index!==source.length)fail('invalid serialized JSON');
}
function wellFormed(value:string):boolean {
  for(let i=0;i<value.length;i++){
    const unit=value.charCodeAt(i);
    if(unit>=0xD800&&unit<=0xDBFF){
      const next=value.charCodeAt(i+1);
      if(!(next>=0xDC00&&next<=0xDFFF))return false;
      i++;
    }else if(unit>=0xDC00&&unit<=0xDFFF)return false;
  }
  return true;
}
/** Descriptor reads reject getters before they can supply changing field values.
 * The detached copy owns all records; caller data is neither frozen nor changed. */
function detach(value:unknown):unknown {
  const limits=CIVILIZATION_OBSERVATION_IMPORT_LIMITS, ancestors=new Set<object>();
  let nodes=0,textUnits=0;
  const string=(s:string)=>{
    textUnits+=s.length;
    if(s.length>limits.textUnits||textUnits>limits.totalTextUnits||!wellFormed(s))fail('text budget exceeded or malformed Unicode');
    return s;
  };
  const visit=(v:unknown,depth:number):Data=>{
    if(++nodes>limits.nodes||depth>limits.depth)fail('node/depth budget exceeded');
    if(v===null||typeof v==='boolean')return v;
    if(typeof v==='string')return string(v);
    if(typeof v==='number'){if(!Number.isSafeInteger(v))fail('only safe integer numbers are supported');return v;}
    if(typeof v==='bigint'){if(v.toString().replace('-','').length>limits.decimalDigits)fail('integer digit budget exceeded');return v;}
    if(!v||typeof v!=='object'||ancestors.has(v))fail('unsupported or cyclic value');
    const array=Array.isArray(v),prototype=Object.getPrototypeOf(v);
    if(array?prototype!==Array.prototype:prototype!==Object.prototype&&prototype!==null)fail('plain records and arrays required');
    const keys=Reflect.ownKeys(v);
    if(array&&(v.length>limits.arrayEntries||keys.length!==v.length+1))fail('dense bounded arrays required');
    const out:Data[]|{[key:string]:Data}=array?[]:Object.create(null);
    ancestors.add(v);
    for(const key of keys){
      if(array&&key==='length')continue;
      if(typeof key!=='string')fail('symbol keys unsupported');
      const descriptor=Object.getOwnPropertyDescriptor(v,key);
      if(!descriptor||!('value' in descriptor)||!descriptor.enumerable)fail('enumerable data properties required');
      if(array&&(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=v.length))fail('dense arrays without extra properties required');
      string(key);
      (out as {[key:string]:Data})[key]=visit(descriptor.value,depth+1);
    }
    ancestors.delete(v);
    return out;
  };
  return visit(value,0);
}
function record(value:unknown,label:string,keys?:readonly string[]):Record<string,unknown> {
  if(!value||typeof value!=='object'||Array.isArray(value))fail(`${label} must be a record`);
  const row=value as Record<string,unknown>;
  if(keys&&(Object.keys(row).length!==keys.length||keys.some(key=>!Object.hasOwn(row,key))))fail(`${label} has missing or extra fields`);
  return row;
}
function list(value:unknown,label:string,min:number=0,max:number=CIVILIZATION_OBSERVATION_IMPORT_LIMITS.arrayEntries):unknown[] {
  if(!Array.isArray(value)||value.length<min||value.length>max)fail(`${label} has invalid array length`);
  // The detached arrays already passed descriptor and density checks.
  return value;
}
function text(value:unknown,label:string):string {
  if(typeof value!=='string'||!value.trim())fail(`${label} must be nonempty text`);
  return value;
}
function labId(value:unknown,label:string,body=false):string {
  const id=text(value,label);
  if(id.length>128||/[^A-Za-z0-9_./:-]/.test(id)||(body?id.includes(':lin:'):/^(arc:|lin:)/.test(id)))fail(`${label} violates Lab identity grammar`);
  return id;
}
function year(value:unknown,label:string):number {
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>2_000_000)fail(`${label} must be an integer in 0..2000000`);
  return value;
}
function population(value:unknown,label:string):bigint {
  if(typeof value==='bigint'){if(value<0n)fail(`${label} must be nonnegative`);return value;}
  if(typeof value!=='string'||value.length>CIVILIZATION_OBSERVATION_IMPORT_LIMITS.decimalDigits||!/^(0|[1-9][0-9]*)$/.test(value))fail(`${label} must be a canonical unsigned decimal population`);
  return BigInt(value);
}
function era(value:unknown,label:string):CivilizationEra|null {
  if(value===null)return null;
  if(typeof value!=='number'||!Number.isInteger(value)||value<0||value>7)fail(`${label} must be E0..E7 or null`);
  return value as CivilizationEra;
}
function compareText(a:string,b:string):number {return a<b?-1:a>b?1:0;}
function compareEvents(a:CivilizationObservationEvent,b:CivilizationObservationEvent):number {
  return a.dateYear-b.dateYear||a.phase-b.phase||compareText(a.ownerId,b.ownerId)||a.kindRank-b.kindRank||compareText(a.intentKey,b.intentKey)||compareText(a.id,b.id);
}
function nullableText(value:unknown,label:string):void {
  if(value!==null&&(typeof value!=='string'||value.length===0||!wellFormed(value)))fail(`${label} must be null or nonempty well-formed text`);
}
function freeze<T>(value:T):T {
  if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}
  return value;
}
function projectBundleMember(value:unknown,body:string|undefined):unknown {
  const bundle=record(value,'bundle',['schemaVersion','scope','provenance','interval','observationScope','eventScope',
    'arcEventScope','civilisationEventScope','events','bodyObservations']);
  if(bundle.schemaVersion!==CIVILIZATION_OBSERVATION_BUNDLE_VERSION||bundle.scope!=='authored-scenario'||
    bundle.observationScope!==OBSERVATION_SCOPE||bundle.eventScope!==EVENT_SCOPE||bundle.arcEventScope!==ARC_EVENT_SCOPE||
    bundle.civilisationEventScope!==BODY_CIVILISATION_EVENT_SCOPE)fail('unsupported bundle version or observation/event scope');
  if(body===undefined)fail('multi-body bundle requires a matching authored Lab-body binding');
  const selectedBody=labId(body,'bound bundle body',true);
  const entries=list(bundle.bodyObservations,'bundle body observations',2,CIVILIZATION_OBSERVATION_IMPORT_LIMITS.arrayEntries);
  let previousBody:string|undefined,sharedYears:number[]|undefined,selected:Record<string,unknown>|undefined;
  for(const [entryIndex,value] of entries.entries()){
    const entry=record(value,`bundle body ${entryIndex}`,['body','observations']);
    const bodyId=labId(entry.body,`bundle body ${entryIndex} ID`,true);
    if(previousBody!==undefined&&compareText(previousBody,bodyId)>=0)fail('bundle body IDs must be unique and sorted');
    previousBody=bodyId;
    const rows=list(entry.observations,`bundle body ${bodyId} observations`,1,CIVILIZATION_OBSERVATION_IMPORT_LIMITS.observations);
    const years:number[]=[];
    for(const [rowIndex,rowValue] of rows.entries()){
      const row=record(rowValue,`bundle body ${bodyId} observation ${rowIndex}`);
      const sampleYear=year(row.year,`bundle body ${bodyId} observation ${rowIndex} year`);
      if(rowIndex>0&&sampleYear<=years[rowIndex-1]!)fail(`bundle body ${bodyId} years must be strictly increasing`);
      years.push(sampleYear);
    }
    if(sharedYears&&(years.length!==sharedYears.length||years.some((sampleYear,index)=>sampleYear!==sharedYears![index])))
      fail('bundle bodies must share the same annual sample years');
    sharedYears??=years;
    if(bodyId===selectedBody)selected=entry;
  }
  if(!selected)fail(`bound Lab-body ${selectedBody} is not in the bundle`);
  return {schemaVersion:CIVILIZATION_OBSERVATION_EXPORT_VERSION,scope:bundle.scope,body:selected.body,
    provenance:bundle.provenance,interval:bundle.interval,observationScope:bundle.observationScope,
    eventScope:bundle.eventScope,arcEventScope:bundle.arcEventScope,
    civilisationEventScope:bundle.civilisationEventScope,events:bundle.events,observations:selected.observations};
}
/** Decode only this scenario artifact. No Atlas origin/address, complete-history
 * claim or CivilizationProvider is inferred, even for an observed zero row.
 * Full CivEvent/Lab schema validation and cryptographic authentication remain
 * separate work; complete source events are retained without projection loss. */
export function decodeCivilizationObservationExport(value:unknown,bundleBody?:string):CivilizationObservationImport {
  if(typeof value==='string'){
    const limit=CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes;
    if(value.length>limit||new TextEncoder().encode(value).byteLength>limit)fail('serialized JSON byte budget exceeded');
    rejectDuplicateJsonObjectKeys(value);
    try{value=JSON.parse(value);}catch{fail('invalid serialized JSON');}
  }
  let detached=record(detach(value),'artifact');
  if(detached.schemaVersion===CIVILIZATION_OBSERVATION_BUNDLE_VERSION)detached=record(projectBundleMember(detached,bundleBody),'projected bundle member');
  const hasArcEventIds=detached.schemaVersion===CIVILIZATION_OBSERVATION_EXPORT_VERSION;
  const exportVersion=hasArcEventIds?CIVILIZATION_OBSERVATION_EXPORT_VERSION:CIVILIZATION_OBSERVATION_EXPORT_VERSION_LEGACY;
  const hasBodyCivilisationEvents=hasArcEventIds&&Object.hasOwn(detached,'civilisationEventScope');
  const root=record(detached,'artifact',['schemaVersion','scope','body','provenance','interval','observationScope','eventScope',...(hasArcEventIds?['arcEventScope']:[]),...(hasBodyCivilisationEvents?['civilisationEventScope']:[]),'events','observations']);
  if(root.schemaVersion!==exportVersion||root.scope!=='authored-scenario'||root.observationScope!==OBSERVATION_SCOPE||root.eventScope!==EVENT_SCOPE||
    hasArcEventIds&&root.arcEventScope!==ARC_EVENT_SCOPE||hasBodyCivilisationEvents&&root.civilisationEventScope!==BODY_CIVILISATION_EVENT_SCOPE)fail('unsupported version or observation/event scope');
  const body=labId(root.body,'body',true);
  const provenanceKeys=['domainId','seed','modelVersion','inputBundleDigest','manifestDigest','recipeDigest','resultDigest','validation'];
  const rawProvenance=record(root.provenance,'provenance');
  const hasEventsDigest=Object.hasOwn(rawProvenance,'eventsDigest');
  const p=record(rawProvenance,'provenance',[...provenanceKeys,...(hasEventsDigest?['eventsDigest']:[])]);
  const domainId=labId(p.domainId,'domainId'),seed=text(p.seed,'seed'),modelVersion=text(p.modelVersion,'modelVersion');
  for(const field of ['inputBundleDigest','manifestDigest','recipeDigest','resultDigest'])if(typeof p[field]!=='string'||!/^[a-f0-9]{64}$/.test(p[field] as string))fail(`invalid provenance ${field}`);
  if(p.validation!==SOURCE_VALIDATION&&p.validation!==SOURCE_VALIDATION_WITH_EVENT_DIGEST||
    (p.validation===SOURCE_VALIDATION_WITH_EVENT_DIGEST)!==hasEventsDigest)fail('unsupported source validation declaration');
  if(hasEventsDigest&&(typeof p.eventsDigest!=='string'||!/^[a-f0-9]{64}$/.test(p.eventsDigest)))fail('invalid provenance eventsDigest');
  const interval=record(root.interval,'interval',['fromYear','compiledUntilYear','configuredUntilYear']);
  const fromYear=year(interval.fromYear,'fromYear'),compiledUntilYear=year(interval.compiledUntilYear,'compiledUntilYear'),configuredUntilYear=year(interval.configuredUntilYear,'configuredUntilYear');
  if(fromYear%10||compiledUntilYear%10||configuredUntilYear%10||fromYear>compiledUntilYear||compiledUntilYear>configuredUntilYear||fromYear>=configuredUntilYear)fail('invalid compiled/configured interval');
  const rows=list(root.observations,'observations',1,CIVILIZATION_OBSERVATION_IMPORT_LIMITS.observations);
  // Dates are checked before events so the final event cutoff is trustworthy.
  let previousYear=-1;
  for(const [index,value] of rows.entries()){
    const row=record(value,`observation ${index}`),sampleYear=year(row.year,`observation ${index} year`);
    if(sampleYear<fromYear||sampleYear>compiledUntilYear||sampleYear<=previousYear)fail('duplicate, nonmonotonic or out-of-interval observation year');
    previousYear=sampleYear;
  }
  const events=list(root.events,'events',0,CIVILIZATION_OBSERVATION_IMPORT_LIMITS.events).map((value,index)=>{
    const event=record(value,`event ${index}`);
    for(const key of ['id','kind','ownerId','intentKey'])text(event[key],`event ${index} ${key}`);
    const dateYear=year(event.dateYear,`event ${index} dateYear`);
    if(dateYear<fromYear||dateYear>=compiledUntilYear||dateYear>previousYear||event.modelVersion!==modelVersion)fail('event outside compiled/requested interval or model');
    if(typeof event.phase!=='number'||!Number.isSafeInteger(event.phase)||event.phase<0||event.phase>5||typeof event.kindRank!=='number'||!Number.isSafeInteger(event.kindRank)||event.kindRank<0)fail('invalid event ordering fields');
    if(event.precision!=='year'&&event.precision!=='decade'||event.resolution!=='accepted'&&event.resolution!=='pre-empted')fail('invalid event precision or resolution');
    nullableText(event.reason,'event reason');
    const data=record(event.data,'event data');nullableText(data.stage,'event stage');nullableText(data.outcome,'event outcome');
    if((event.ownerId as string).includes('|')||(event.kind as string).includes('|')||event.tick!==String(BigInt(dateYear)/10n)||event.id!==`${event.ownerId}|${event.kind}|${event.tick}|${event.intentKey}`)fail('invalid event identity');
    let previousCause:{eventId:string;edge:string}|undefined;
    for(const [causeIndex,value] of list(event.causes,`event ${index} causes`).entries()){
      const cause=record(value,`event ${index} cause ${causeIndex}`,['eventId','edge','weightPermille']);
      const eventId=text(cause.eventId,`event ${index} cause eventId`),edge=text(cause.edge,`event ${index} cause edge`);
      if(!EVENT_CAUSE_EDGES.has(edge)||typeof cause.weightPermille!=='number'||!Number.isSafeInteger(cause.weightPermille)||cause.weightPermille<0||cause.weightPermille>1000||
        previousCause&&(compareText(previousCause.eventId,eventId)>0||previousCause.eventId===eventId&&compareText(previousCause.edge,edge)>=0)){
        fail('invalid, duplicate or unordered event cause');
      }
      previousCause={eventId,edge};
    }
    return event as CivilizationObservationEvent;
  });
  const eventIds=new Set<string>();
  for(let i=0;i<events.length;i++){
    const event=events[i]!;
    if(eventIds.has(event.id)||i>0&&compareEvents(events[i-1]!,event)>=0)fail('duplicate or unordered domain events');
    eventIds.add(event.id);
  }
  const eventsById=new Map(events.map(event=>[event.id,event]));
  let eventPrefixLength=0;
  const observations=rows.map((value,index):CivilizationObservationRow=>{
    const label=`observation ${index}`,row=record(value,label,['year','sourceTick','annualOutcome','eventIds','status','population','era','arcs',...(hasBodyCivilisationEvents?['civilisationEventIds']:[])]);
    const sampleYear=row.year as number,expectedTick=sampleYear===compiledUntilYear?BigInt(compiledUntilYear)/10n-1n:BigInt(sampleYear)/10n;
    if(row.sourceTick!==String(expectedTick))fail(`${label} sourceTick does not match its annual sample`);
    const outcome=record(row.annualOutcome,`${label} annualOutcome`,['status','reason']);
    if(outcome.status!=='not-modelled')fail(`${label} annual outcome must remain not-modelled`);
    const annualOutcome:CivilizationAnnualOutcome={status:'not-modelled',reason:text(outcome.reason,`${label} annual outcome reason`)};
    const ids=list(row.eventIds,`${label} eventIds`).map(id=>text(id,`${label} eventId`));
    while(eventPrefixLength<events.length&&events[eventPrefixLength]!.dateYear<=sampleYear)eventPrefixLength++;
    if(ids.length!==eventPrefixLength||ids.some((id,i)=>id!==events[i]!.id))fail(`${label} eventIds must retain the domain-wide events through that year`);
    const rowEventIds=new Set(ids),arcIds=new Set<string>();let total=0n,highest:CivilizationEra|null=null;
    const arcs=list(row.arcs,`${label} arcs`,0,CIVILIZATION_OBSERVATION_IMPORT_LIMITS.arcsPerObservation).map((value,arcIndex):CivilizationArcSnapshot=>{
      const arc=record(value,`${label} arc ${arcIndex}`,['id','lineageId','population','era',...(hasArcEventIds?['eventIds']:[])]);
      const id=text(arc.id,'arc id'),lineageId=text(arc.lineageId,'arc lineageId');
      if(!lineageId.startsWith('lin:'))fail('invalid arc lineage identity');
      labId(lineageId.slice(4),'arc origin body',true);
      const prefix=`arc:${body}:${lineageId}:`,episode=id.slice(prefix.length);
      if(!id.startsWith(prefix)||!/^(0|[1-9][0-9]*)$/.test(episode)||arcIds.has(id))fail('invalid or duplicate body arc identity');
      if(arcIndex>0&&compareText((row.arcs as Record<string,unknown>[])[arcIndex-1]!.id as string,id)>=0)fail('arc identities must be sorted');
      arcIds.add(id);
      const pop=population(arc.population,'arc population'),level=era(arc.era,'arc era');
      if((pop===0n)!==(level===null))fail('arc population and era disagree');
      let arcEventIds:readonly string[]|undefined;
      if(hasArcEventIds){
        const rawIds=list(arc.eventIds,`${label} arc ${arcIndex} eventIds`),parsedIds=rawIds.map((id,eventIndex)=>text(id,`${label} arc ${arcIndex} eventId ${eventIndex}`));
        for(let i=0;i<parsedIds.length;i++){
          const id=parsedIds[i]!,event=eventsById.get(id);
          if(i>0&&compareText(parsedIds[i-1]!,id)>=0)fail(`${label} arc event IDs must be unique and sorted`);
          if(!event||!rowEventIds.has(id))fail(`${label} arc event ID is not in the observation's domain events`);
          if(String(BigInt(event.dateYear)/10n)!==row.sourceTick||event.dateYear>sampleYear)fail(`${label} arc event is outside its source decade or observation year`);
        }
        arcEventIds=parsedIds;
      }
      total+=pop;if(level!==null&&(highest===null||level>highest))highest=level;
      return {id,lineageId,population:pop,era:level,...(arcEventIds?{eventIds:arcEventIds}:{})};
    });
    let civilisationEventIds:readonly string[]|null|undefined;
    if(hasBodyCivilisationEvents){
      const raw=row.civilisationEventIds;
      if(raw===null){
        if(row.status!=='not-inspected')fail(`${label} civilisationEventIds may be null only when not inspected`);
        civilisationEventIds=null;
      }else{
        if(row.status==='not-inspected')fail(`${label} uninspected civilisationEventIds must be null`);
        const parsed=list(raw,`${label} civilisationEventIds`).map((id,eventIndex)=>text(id,`${label} civilisationEventId ${eventIndex}`));
        const expected=[...new Set(arcs.flatMap(arc=>arc.eventIds??[]))].sort(compareText);
        if(parsed.length!==expected.length||parsed.some((id,eventIndex)=>id!==expected[eventIndex]))fail(`${label} civilisationEventIds must equal the sorted union of observed arc event IDs`);
        civilisationEventIds=parsed;
      }
    }
    const status=row.status;
    if(status!=='observed'&&status!=='not-inspected'&&status!=='no-active-arc-observed')fail(`${label} has unsupported observation status`);
    const level=era(row.era,`${label} era`);
    if(status==='not-inspected'){
      if(row.population!==null||level!==null||arcs.length)fail('not-inspected population/era/arcs must remain unknown/empty');
      return {year:sampleYear,sourceTick:row.sourceTick as string,annualOutcome,eventIds:ids,status,population:null,era:null,arcs,...(civilisationEventIds!==undefined?{civilisationEventIds}:{})};
    }
    const pop=population(row.population,`${label} population`);
    if(pop!==total||level!==highest||status==='observed'&&!arcs.length||status==='no-active-arc-observed'&&arcs.length)fail('observation population/era/status does not match its arcs');
    return {year:sampleYear,sourceTick:row.sourceTick as string,annualOutcome,eventIds:ids,status,population:pop,era:level,arcs,...(civilisationEventIds!==undefined?{civilisationEventIds}:{})};
  });
  const tickObservations=new Map<string,{status:CivilizationObservationRow['status'];arcIds:string[]}>();
  for(const row of observations){
    const arcIds=row.arcs.map(arc=>arc.id).sort(compareText),prior=tickObservations.get(row.sourceTick);
    if(prior&&(prior.status!==row.status||prior.arcIds.length!==arcIds.length||arcIds.some((id,index)=>id!==prior.arcIds[index]))){
      fail(`observations sharing sourceTick ${row.sourceTick} must retain matching status and arc IDs`);
    }
    if(!prior)tickObservations.set(row.sourceTick,{status:row.status,arcIds});
  }
  const artifact:CivilizationObservationArtifact={schemaVersion:exportVersion,scope:'authored-scenario',body,
    provenance:{domainId,seed,modelVersion,inputBundleDigest:p.inputBundleDigest as string,manifestDigest:p.manifestDigest as string,
      recipeDigest:p.recipeDigest as string,resultDigest:p.resultDigest as string,
      ...(hasEventsDigest?{eventsDigest:p.eventsDigest as string}:{}),validation:p.validation as CivilizationObservationArtifact['provenance']['validation']},
    interval:{fromYear,compiledUntilYear,configuredUntilYear},observationScope:OBSERVATION_SCOPE,eventScope:EVENT_SCOPE,
    ...(hasArcEventIds?{arcEventScope:ARC_EVENT_SCOPE}:{}),...(hasBodyCivilisationEvents?{civilisationEventScope:BODY_CIVILISATION_EVENT_SCOPE}:{}),events,observations};
  const imported:CivilizationObservationImport={canonicalBodyJson:civilizationCanonicalJson(detached),status:'offline-review-observations',providerReady:false,coverageVerified:false,provenanceVerified:false,labValidation:'not-performed',artifact};
  return freeze(imported);
}
