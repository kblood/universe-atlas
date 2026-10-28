/** Atlas-owned consumer for Species Lab's authored individual visual timeline.
 * Reopens original bytes and never imports the sibling Species Lab runtime. */
import {ATLAS_SETTLEMENT_JSON_LIMITS,copyAtlasSettlementJson,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {compositionSha256} from './species-composition-bytes.ts';
import {readBiologicalPackage,type BiologicalPackage} from './species-biological-package.ts';
import {refKey,type JsonObject} from './species-composition-sources.ts';

export const SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION='species-individual-visual-timeline-1';
export const ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_BYTES=ATLAS_SETTLEMENT_JSON_LIMITS.bytes;
export const ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_ZIP_BYTES=32*1024*1024;
type Ref=Readonly<{id:string;revision:number}>;
type Segment=Readonly<{id:string;label:string;interval:{axis:'big-bang-nanoseconds';validFromNs:string;validUntilNs:string|null};representation:Ref;rationale:string}>;
type Timeline=Readonly<{version:typeof SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION;id:string;revision:number;rationale:string;
  meaning:'authored-individual-representation-schedule';integrationStatus:'proposal-only';species:Ref;individual:Ref;
  source:{speciesBundleSha256:string};segments:readonly Segment[];claims:Record<string,false>}>;
export type AtlasIndividualVisualTimelineResult=Readonly<{
  status:'exact-source-context-reviewed';outcome:'selected-glb'|'selected-recipe-reference'|'unassigned-gap'|'individual-inactive';
  timeline:Timeline;sampleNs:string;segment:Segment|null;representation:JsonObject|null;candidate:{representation:JsonObject;bytes:Uint8Array}|null;
  originalTimelineBytes:Uint8Array;originalTimelineSha256:string;biological:BiologicalPackage;
  pins:{timeline:{sha256:string;byteLength:number};biologicalZip:{sha256:string;byteLength:number};speciesBundle:{sha256:string;byteLength:number}};
  checks:{timelineDeclaration:'exact-supported-version';bundle:'exact-original-bundle-bytes';individual:'exact-named-individual';segment:'exact-sample-or-explicit-gap';artifactBytes:'complete-biological-package-closure';rightsVerified:false;biologicalStageVerified:false;growthSimulated:false;populationChanged:false;residenceEstablished:false};
}>;
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas Species individual timeline: ${message}`);};
const sameRef=(a:Ref,b:Ref)=>a.id===b.id&&a.revision===b.revision;
function closed(value:unknown,keys:readonly string[],label:string):JsonObject {
  need(!!value&&typeof value==='object'&&!Array.isArray(value),'plain JSON record required');
  const row=value as JsonObject;need(Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key)),`missing or extra fields in ${label}`);return row;
}
function text(value:unknown,label:string,max=4096):asserts value is string {
  need(typeof value==='string'&&!!value.trim()&&[...value].length<=max,`invalid ${label}`);
}
function identifier(value:unknown,label:string):asserts value is string {
  need(typeof value==='string'&&/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/.test(value),`invalid ${label}`);
}
function revision(value:unknown,label:string):asserts value is number {
  need(Number.isSafeInteger(value)&&!Object.is(value,-0)&&(value as number)>0,`invalid ${label}`);
}
function ref(value:unknown,label:string):Ref {
  const row=closed(copyAtlasSettlementJson(value),['id','revision'],label);identifier(row.id,`${label} ID`);revision(row.revision,`${label} revision`);return row as Ref;
}
function digest(value:unknown,label:string):asserts value is string {
  need(typeof value==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(value),`invalid ${label}`);
}
function instant(value:unknown,label:string):asserts value is string {
  need(typeof value==='string'&&/^(0|[1-9][0-9]{0,127})(?![\s\S])/.test(value),`invalid ${label}`);
}
function interval(value:unknown,label:string):Segment['interval'] {
  const row=closed(value,['axis','validFromNs','validUntilNs'],label);need(row.axis==='big-bang-nanoseconds',`unsupported ${label} axis`);
  instant(row.validFromNs,`${label} start`);if(row.validUntilNs!==null)instant(row.validUntilNs,`${label} end`);
  need(row.validUntilNs===null||BigInt(row.validFromNs as string)<BigInt(row.validUntilNs as string),`${label} start must precede end`);
  return row as Segment['interval'];
}
function validateTimeline(value:unknown):Timeline {
  const row=closed(copyAtlasSettlementJson(value),['version','id','revision','rationale','meaning','integrationStatus','species','individual','source','segments','claims'],'timeline');
  need(row.version===SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION&&row.meaning==='authored-individual-representation-schedule'&&row.integrationStatus==='proposal-only','unsupported timeline version or meaning');
  identifier(row.id,'timeline ID');revision(row.revision,'timeline revision');text(row.rationale,'timeline rationale');
  const species=ref(row.species,'species reference'),individual=ref(row.individual,'individual reference');
  const source=closed(row.source,['speciesBundleSha256'],'source pin');digest(source.speciesBundleSha256,'species bundle SHA-256');
  const claims=closed(row.claims,['sourceBytesVerified','rightsVerified','representationRuntimeVerified','growthSimulated','biologicalStageVerified','causalTransitionEstablished','populationChanged'],'fixed claims');
  need(Object.values(claims).every(value=>value===false),'timeline claims must remain false');
  need(Array.isArray(row.segments)&&row.segments.length>0&&row.segments.length<=1024,'timeline needs 1..1024 segments');
  const ids=new Set<string>(),segments:Segment[]=[];let previousEnd:bigint|null=null;
  for(let index=0;index<row.segments.length;index++){
    const item=closed(row.segments[index],['id','label','interval','representation','rationale'],'segment');
    identifier(item.id,'segment ID');need(!ids.has(item.id as string),'duplicate segment ID');ids.add(item.id as string);
    text(item.label,'segment label',256);text(item.rationale,'segment rationale');
    const time=interval(item.interval,'segment interval');
    need(index===0||previousEnd!==null,'open-ended segment must be last');
    need(index===0||BigInt(time.validFromNs)>=previousEnd!,'segments must be ordered and non-overlapping');
    previousEnd=time.validUntilNs===null?null:BigInt(time.validUntilNs);
    segments.push(Object.freeze({id:item.id as string,label:item.label as string,interval:time,representation:ref(item.representation,'representation reference'),rationale:item.rationale as string}));
  }
  return Object.freeze({version:SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION,id:row.id as string,revision:row.revision as number,
    rationale:row.rationale as string,meaning:'authored-individual-representation-schedule',integrationStatus:'proposal-only',species,individual,
    source:{speciesBundleSha256:source.speciesBundleSha256 as string},segments:Object.freeze(segments),claims:claims as Record<string,false>});
}
function contained(sample:bigint,definition:JsonObject):boolean {
  return sample>=BigInt((definition.temporal as JsonObject).validFromNs as string)&&
    ((definition.temporal as JsonObject).validUntilNs===null||sample<BigInt((definition.temporal as JsonObject).validUntilNs as string));
}
function snapshot(bytes:Uint8Array,max:number,label:string):Uint8Array {
  need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,`${label} absent or above the unchanged ${max} byte limit`);
  need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),`shared mutable ${label} unsupported`);return bytes.slice();
}

/** Independently reviews the timeline against the exact original biological ZIP
 * and the current named subject/date. Recipe references are returned inspect-only. */
export async function reviewAtlasIndividualVisualTimeline(input:{timelineBytes:Uint8Array;biologicalZipBytes:Uint8Array;
  expectedSpeciesBundleSha256:string;species:Ref;individual:Ref;sampleNs:string;current?:()=>boolean}):Promise<AtlasIndividualVisualTimelineResult>{
  const timelineBytes=snapshot(input.timelineBytes,ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_BYTES,'timeline');
  const biologicalZipBytes=snapshot(input.biologicalZipBytes,ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_ZIP_BYTES,'biological ZIP');
  digest(input.expectedSpeciesBundleSha256,'expected species bundle SHA-256');instant(input.sampleNs,'sample instant');
  const species=ref(input.species,'expected species reference'),individual=ref(input.individual,'expected individual reference');
  const current=input.current??(()=>true),guard=()=>need(current(),'source or context changed during review');guard();
  const timeline=validateTimeline(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(timelineBytes)));
  need(sameRef(timeline.species,species)&&sameRef(timeline.individual,individual),'timeline subject differs from the exact selected records');
  need(timeline.source.speciesBundleSha256===input.expectedSpeciesBundleSha256,'timeline bundle pin differs from the expected original bundle');
  const originalTimelineSha256=await compositionSha256(timelineBytes);guard();
  const biological=await readBiologicalPackage(new Blob([biologicalZipBytes.slice().buffer]),new Set([input.expectedSpeciesBundleSha256]));guard();
  const bundleBytes=biological.entries.get('bundle.json');need(bundleBytes&&biological.bundleSha256===input.expectedSpeciesBundleSha256,'biological ZIP bundle.json does not match the exact Species pin');
  const speciesDefinition=biological.bundle.species.find((row:JsonObject)=>refKey(row)===refKey(species));
  const individualDefinition=biological.bundle.individuals.find((row:JsonObject)=>refKey(row)===refKey(individual));
  need(speciesDefinition&&individualDefinition&&refKey(individualDefinition.species as JsonObject)===refKey(species),'exact species and individual must resolve in the reopened bundle');
  need((individualDefinition.identity as JsonObject).kind==='individual','representative identities cannot use the named-individual timeline consumer');
  need(timeline.segments.every(segment=>{
    const start=BigInt(segment.interval.validFromNs),end=segment.interval.validUntilNs===null?null:BigInt(segment.interval.validUntilNs);
    const definition=individualDefinition.temporal as JsonObject,individualStart=BigInt(definition.validFromNs as string),individualEnd=definition.validUntilNs===null?null:BigInt(definition.validUntilNs as string);
    if(start<individualStart||individualEnd!==null&&(end===null||end>individualEnd))return false;
    const representation=biological.bundle.representations.find((row:JsonObject)=>refKey(row)===refKey(segment.representation));
    return !!representation&&representation.subject.kind==='individual'&&refKey(representation.subject.ref as JsonObject)===refKey(individual);
  }),'each interval and representation must resolve to the exact named individual');
  const sample=BigInt(input.sampleNs),segment=timeline.segments.find(row=>sample>=BigInt(row.interval.validFromNs)&&
    (row.interval.validUntilNs===null||sample<BigInt(row.interval.validUntilNs)))??null;
  if(segment)need(contained(sample,speciesDefinition),'selected sample is outside the exact species interval');
  const representation=segment?biological.bundle.representations.find((row:JsonObject)=>refKey(row)===refKey(segment.representation))??null:null;
  const candidate=representation&&representation.kind!=='recipe-reference'?(()=>{
    const bytes=biological.entries.get((representation.artifacts as JsonObject).glb.path as string);
    if(!bytes)throw new TypeError('Atlas Species individual timeline: selected representation GLB is absent from the closed biological package');
    return {representation,bytes:bytes.slice()};
  })():null;
  guard();
  const bundleLength=bundleBytes!.length,zipSha256=biological.archiveSha256;
  return Object.freeze({status:'exact-source-context-reviewed',outcome:!contained(sample,individualDefinition)?'individual-inactive':!segment?'unassigned-gap':representation?.kind==='recipe-reference'?'selected-recipe-reference':'selected-glb',
    timeline,sampleNs:input.sampleNs,segment,representation,candidate,originalTimelineBytes:timelineBytes,originalTimelineSha256,biological,
    pins:{timeline:{sha256:originalTimelineSha256,byteLength:timelineBytes.length},biologicalZip:{sha256:zipSha256,byteLength:biologicalZipBytes.length},speciesBundle:{sha256:biological.bundleSha256,byteLength:bundleLength}},
    checks:{timelineDeclaration:'exact-supported-version',bundle:'exact-original-bundle-bytes',individual:'exact-named-individual',segment:'exact-sample-or-explicit-gap',artifactBytes:'complete-biological-package-closure',rightsVerified:false,biologicalStageVerified:false,growthSimulated:false,populationChanged:false,residenceEstablished:false} as const});
}
