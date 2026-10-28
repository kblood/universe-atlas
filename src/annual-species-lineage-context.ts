/** Isolated direct-parent lineage review. No annual/UI state is read or changed. */
import {readBiologicalPackage,readStandaloneBiologicalPackage,type BiologicalPackage} from './species-biological-package.ts';
import {closed,digest,identifier,integer,refKey,type JsonObject} from './species-composition-sources.ts';
import {compositionSha256,sameCompositionJson} from './species-composition-bytes.ts';
import {reviewAtlasEvolutionEvent} from './species-evolution-import.ts';
import {parseUniqueJson} from './unique-json.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';
import {speciesSpecimenChoicesAtInstant,type AnnualSpecimenChoice} from './annual-species-specimen.ts';

export const ANNUAL_SPECIES_LINEAGE_LIMITS=Object.freeze({sourceBytes:32*1024*1024,event:1024*1024,provenance:1024*1024,bundle:4*1024*1024,mappings:510,nodes:200000,depth:64});
type Ref=Readonly<{id:string;revision:number}>;
type Pin=Readonly<{sha256:string;byteLength:number}>;
type Scalar=string|number|boolean|null;
type Fact=Readonly<{species:Ref;factId:string;value:Scalar;unit:string|null}>;
type Change=Readonly<{id:string;vocabulary:Readonly<{id:string;version:string}>;property:string;unit:string|null;source:Fact|null;descendant:Fact}>;
export type AnnualSpeciesLineageRepresentation=AnnualSpecimenChoice;
export type AnnualSpeciesLineageSpecimen=Readonly<{context:AnnualSpeciesLineageContext;choice:AnnualSpeciesLineageRepresentation;representation:JsonObject;bytes:Uint8Array}>;
export type AnnualSpeciesLineageContextReview=Readonly<{context:AnnualSpeciesLineageContext;visualRepresentations:readonly AnnualSpeciesLineageRepresentation[];specimen:AnnualSpeciesLineageSpecimen|null}>;
type Artifact={id:string;path:string;sha256:string;byteLength:number;mediaType:string};
type Mapping={oldPath:string;sha256:string;byteLength:number;newPath:string};
export type AnnualSpeciesLineageInput=Readonly<{
  /** Caller must obtain this pin from its freshly reviewed annual/Civ context. */
  expectedCompositionBundleSha256:string;
  baseZipBytes:Uint8Array;
  extensionZipBytes:Uint8Array;
  /** Exact positive annual assignments supplied by the freshly reviewed caller. */
  assignedSpecies:readonly Ref[];
  descendant:Ref;
  eventBytes:Uint8Array;
}>;
export type AnnualSpeciesLineageContext=Readonly<{
  version:'atlas-annual-species-lineage-context-1';
  compositionSpeciesBundleSha256:string;
  assignedParentSpecies:readonly Ref[];
  sources:Readonly<{basePackage:Pin;baseBundle:Pin;extensionPackage:Pin;extensionBundle:Pin;event:Pin;embeddedBaseBundle:Pin&{path:string};parentProvenance:Pin&{path:string}}>;
  descendant:Readonly<{id:string;revision:number;name:string;validFromNs:string;validUntilNs:string|null;parents:readonly Ref[]}>;
  records:Readonly<{preservedSpecies:number;preservedIndividuals:number;preservedRepresentations:number;newSpecies:1;newIndividuals:number;newRepresentations:number;relocatedArtifactPaths:number}>;
  event:Readonly<{id:string;revision:number;instantNs:string;sources:readonly Ref[];descendant:Ref;changes:readonly Change[]}>;
  claims:Readonly<{lineageContextOnly:true;countsAllocated:false;civPinsRetargeted:false;annualOriginalsReviewed:false;packageArtifactBytesReviewed:true;originalRecordsPreservedExceptArtifactPaths:true;exactParentIntersectionAgainstSuppliedRefs:true;eventDeclarationsReviewed:true;inheritanceVerified:false;biologicalCausationVerified:false;rightsVerified:false;planetOccurrenceEstablished:false;populationEffectEstablished:false;directEventEvidenceBytesReviewed:false;runtimeAdmissionEstablished:false}>;
}>;
const L=ANNUAL_SPECIES_LINEAGE_LIMITS;
function need(value:unknown,message:string):asserts value{if(!value)throw new TypeError(`Annual Species lineage context: ${message}`);}
const ref=(value:unknown):Ref=>{const row=closed(value,['id','revision'],'explicit descendant');return{id:identifier(row.id),revision:integer(row.revision,1)};};
const sameBytes=(a:Uint8Array,b:Uint8Array):boolean=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
const compare=(a:string,b:string):number=>a<b?-1:a>b?1:0;
const copy=<T>(value:T):T=>JSON.parse(JSON.stringify(value)) as T;
function snapshot(value:Uint8Array,max:number,label:string):Uint8Array{
  need(value instanceof Uint8Array&&value.length>0&&value.length<=max,`${label} missing or exceeds its byte cap`);
  need(!(typeof SharedArrayBuffer!=='undefined'&&value.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return value.slice();
}
function strictJson(bytes:Uint8Array,max:number):unknown{
  need(bytes.length>0&&bytes.length<=max,'JSON original missing or exceeds its byte cap');
  need(!(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf),'UTF-8 BOM unsupported');
  const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),L.depth,{remaining:L.nodes});let textUnits=0;
  const text=(item:string):void=>{
    textUnits+=item.length;
    need(item.length<=65536&&textUnits<=16*1024*1024&&!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(item),'malformed Unicode or JSON text budget exceeded');
  };
  const visit=(item:unknown):void=>{
    if(typeof item==='string')text(item);
    else if(typeof item==='number')need(Number.isFinite(item)&&!Object.is(item,-0)&&(!Number.isInteger(item)||Number.isSafeInteger(item)),'nonfinite, negative-zero or unsafe integer');
    else if(item&&typeof item==='object'){
      if(Array.isArray(item))need(item.length<=50000,'JSON array budget exceeded');
      for(const [key,child] of Object.entries(item)){text(key);visit(child);}
    }
  };visit(value);return value;
}
/** Visit only artifact descriptors prescribed by the Species record contract. */
function descriptors(record:JsonObject,kind:'species'|'individuals'|'representations'):Artifact[]{
  if(kind!=='representations')return record.evidence.filter((row:JsonObject)=>row.artifact!==undefined).map((row:JsonObject)=>row.artifact);
  if(record.kind==='recipe-reference')return[record.recipe.artifact];
  return[record.artifacts.glb,...(record.artifacts.sidecar===null?[]:[record.artifacts.sidecar]),...record.artifacts.supplementary];
}
function artifacts(bundle:JsonObject):Map<string,Artifact>{
  const result=new Map<string,Artifact>();
  for(const kind of ['species','individuals','representations'] as const)for(const record of bundle[kind])for(const artifact of descriptors(record,kind)){
    const prior=result.get(artifact.path);
    need(!prior||prior.sha256===artifact.sha256&&prior.byteLength===artifact.byteLength,'conflicting source artifact declarations');result.set(artifact.path,artifact);
  }return result;
}
const extension=(path:string):string=>{const suffix=path.split('/').at(-1)!.match(/\.([A-Za-z0-9]{1,16})$/)?.[1];return suffix?`.${suffix.toLowerCase()}`:'.bin';};
function requireProducerEvidence(child:JsonObject,pkg:BiologicalPackage,path:string,id:string):Artifact{
  const matches=child.evidence.filter((row:JsonObject)=>row.id===`evidence:parent-${id}`);
  need(matches.length===1,'required direct-parent evidence identity missing or ambiguous');
  const artifact=matches[0].artifact as Artifact|undefined;
  need(artifact&&artifact.id===`artifact:parent-${id}`&&artifact.path===path&&artifact.mediaType==='application/json','direct-parent evidence artifact differs from producer contract');
  need(child.lineage.provenance.evidenceIds.includes(matches[0].id),'direct-parent evidence not referenced by descendant lineage');
  need(pkg.entries.has(path),'direct-parent evidence bytes missing');return artifact;
}

/** Reopen two complete packages and one event. The supplied annual pin is an
 * explicit boundary input, not evidence that annual originals were reviewed.
 * All inputs are detached before the first await; no caller-owned state escapes. */
export async function reviewAnnualSpeciesLineageContextReview(input:AnnualSpeciesLineageInput,current:()=>boolean=()=>true,selectedRepresentation?:Readonly<{id:string;revision:number}>):Promise<AnnualSpeciesLineageContextReview>{
  need(input&&typeof input==='object','original inputs required');
  const compositionPin=digest(input.expectedCompositionBundleSha256),selected=ref(input.descendant),visualSelection=selectedRepresentation===undefined?null:ref(selectedRepresentation);
  const suppliedAssignments=input.assignedSpecies;
  need(Array.isArray(suppliedAssignments)&&suppliedAssignments.length>=1&&suppliedAssignments.length<=1024,'select 1–1024 exact positive assigned species references');
  const assignedSpecies=suppliedAssignments.map(ref),assignedKeys=new Set<string>();
  for(const assigned of assignedSpecies){const key=refKey(assigned);need(!assignedKeys.has(key),'duplicate exact assigned species reference');assignedKeys.add(key);}
  const suppliedBase=input.baseZipBytes,suppliedExtension=input.extensionZipBytes,suppliedEvent=input.eventBytes;
  need(suppliedBase instanceof Uint8Array&&suppliedExtension instanceof Uint8Array&&suppliedEvent instanceof Uint8Array,'exact original byte arrays required');
  need(suppliedBase.buffer!==suppliedExtension.buffer,'base and extension ZIPs must not share mutable storage');
  const sourceBytes=suppliedBase.length+suppliedExtension.length+suppliedEvent.length;
  need(sourceBytes<=L.sourceBytes,'complete source originals exceed combined 32 MiB cap');
  const baseBytes=snapshot(suppliedBase,L.sourceBytes,'base ZIP'),extendedBytes=snapshot(suppliedExtension,L.sourceBytes,'extension ZIP'),eventBytes=snapshot(suppliedEvent,L.event,'event');
  const guard=()=>need(current(),'review request retired');guard();
  const base=await readBiologicalPackage(new Blob([baseBytes.buffer as ArrayBuffer]),new Set([compositionPin]));guard();
  const extended=await readStandaloneBiologicalPackage(new Blob([extendedBytes.buffer as ArrayBuffer]));guard();
  // Apply this slice's stricter Unicode/number/pre-materialization JSON bounds
  // to both bundles in addition to the existing archive/declaration review.
  need(sameCompositionJson(strictJson(base.entries.get('bundle.json')!,L.bundle),base.bundle),'base bundle differs from independently parsed original');
  need(sameCompositionJson(strictJson(extended.entries.get('bundle.json')!,L.bundle),extended.bundle),'extension bundle differs from independently parsed original');
  const baseSpecies=new Map<string,JsonObject>(base.bundle.species.map((row:JsonObject)=>[refKey(row),row]));
  need(assignedSpecies.every(assigned=>baseSpecies.has(refKey(assigned))),'exact assigned species revision absent from original base bundle');
  const newSpecies:JsonObject[]=extended.bundle.species.filter((row:JsonObject)=>!baseSpecies.has(refKey(row)));
  need(newSpecies.length===1&&extended.bundle.species.length===base.bundle.species.length+1,'extension must add exactly one species and remove none');
  const child=newSpecies[0]!;
  need(refKey(child)===refKey(selected),'explicit descendant is not the single new species');
  need(!base.bundle.species.some((row:JsonObject)=>row.id===child.id),'new biological species must have a distinct species ID');
  need(child.lineage.parents.length>=1&&child.lineage.parents.every((parent:JsonObject)=>baseSpecies.has(refKey(parent))),'every direct parent must be an exact original base species revision');
  const assignedParentSpecies:Ref[]=child.lineage.parents.filter((parent:JsonObject)=>assignedKeys.has(refKey(parent))).map(ref);
  need(assignedParentSpecies.length>=1,'descendant has no direct parent among the exact supplied positive annual assignments');
  const prefix=`parent-packages/${base.archiveSha256}`,sourcePath=`${prefix}/source-bundle.json`,provenancePath=`${prefix}/provenance.json`;
  const embedded=requireProducerEvidence(child,extended,sourcePath,`source-bundle:${base.archiveSha256}`);
  const provenanceArtifact=requireProducerEvidence(child,extended,provenancePath,`package-provenance:${base.archiveSha256}`);
  const originalBundle=base.entries.get('bundle.json')!,embeddedBytes=extended.entries.get(sourcePath)!;
  need(sameBytes(originalBundle,embeddedBytes),'embedded base bundle must reproduce the exact original bytes');
  need(embedded.sha256===base.bundleSha256&&embedded.byteLength===originalBundle.length,'embedded base bundle pin differs');
  const provenance=closed(strictJson(extended.entries.get(provenancePath)!,L.provenance),['version','packageSha256','bundleSha256','artifactMappings'],'direct-parent provenance');
  need(provenance.version==='species-parent-package-provenance-1'&&provenance.packageSha256===base.archiveSha256&&provenance.bundleSha256===base.bundleSha256,'parent provenance must pin this exact base ZIP and bundle');
  need(Array.isArray(provenance.artifactMappings)&&provenance.artifactMappings.length<=L.mappings,'parent mapping array exceeds 510 entries');
  const originals=artifacts(base.bundle),mappings=new Map<string,Mapping>();let previous='';
  for(const value of provenance.artifactMappings){
    const row=closed(value,['oldPath','sha256','byteLength','newPath'],'artifact relocation');
    need(typeof row.oldPath==='string'&&typeof row.newPath==='string'&&compare(previous,row.oldPath)<0,'relocations must have unique old paths in producer lexical order');previous=row.oldPath;
    digest(row.sha256);integer(row.byteLength,1);
    const original=originals.get(row.oldPath);need(original,'relocation names an undeclared original artifact');
    need(row.sha256===original.sha256&&row.byteLength===original.byteLength,'relocation changes original artifact hash or length');
    need(row.newPath===`${prefix}/artifacts/${original.sha256}${extension(row.oldPath)}`,'relocation differs from producer digest/extension path');
    const oldBytes=base.entries.get(row.oldPath),newBytes=extended.entries.get(row.newPath);
    need(oldBytes&&newBytes&&sameBytes(oldBytes,newBytes),'relocated artifact does not preserve complete original bytes');
    mappings.set(row.oldPath,row as Mapping);
  }
  need(mappings.size===originals.size,'relocation map must cover every original declared artifact with no extras');
  // Several old paths may deliberately map to one identical digest/extension
  // path. Compare each descriptor occurrence, including IDs and media types.
  for(const kind of ['species','individuals','representations'] as const){
    const byRef=new Map<string,JsonObject>(extended.bundle[kind].map((row:JsonObject)=>[refKey(row),row]));
    for(const original of base.bundle[kind]){
      const expected=copy(original);
      for(const artifact of descriptors(expected,kind)){const mapping=mappings.get(artifact.path);need(mapping,'original descriptor has no relocation');artifact.path=mapping.newPath;}
      const actual=byRef.get(refKey(original));need(actual&&sameCompositionJson(actual,expected),`original ${kind} record changed beyond prescribed artifact path relocation`);
    }
  }
  const baseIndividuals=new Set<string>(base.bundle.individuals.map(refKey)),baseRepresentations=new Set<string>(base.bundle.representations.map(refKey));
  const newIndividuals:JsonObject[]=extended.bundle.individuals.filter((row:JsonObject)=>!baseIndividuals.has(refKey(row)));
  need(newIndividuals.every(row=>refKey(row.species)===refKey(selected)),'new individuals must belong to the single new species');
  const newIndividualRefs=new Set<string>(newIndividuals.map(refKey));
  const newRepresentations:JsonObject[]=extended.bundle.representations.filter((row:JsonObject)=>!baseRepresentations.has(refKey(row)));
  need(newRepresentations.every(row=>row.subject.kind==='species'?refKey(row.subject.ref)===refKey(selected):newIndividualRefs.has(refKey(row.subject.ref))),'new representations must resolve only to the new species or its new individuals');
  const event=reviewAtlasEvolutionEvent(strictJson(eventBytes,L.event),extended.bundle,extended.bundleSha256);
  need(refKey(event.descendant)===refKey(selected),'event names a different exact descendant');
  // Share annual specimen rules without manufacturing an annual row. Only new
  // descendant representations active at this exact authored instant qualify;
  // named individuals are excluded and representative identity remains explicit.
  const newRepresentationRefs=new Set<string>(newRepresentations.map(refKey));
  const visualRepresentations=speciesSpecimenChoicesAtInstant(extended,BigInt(event.temporal.instantNs),[selected]).filter(row=>newRepresentationRefs.has(refKey(row)));
  const graph=new Map<string,JsonObject>(extended.bundle.species.map((row:JsonObject)=>[refKey(row),row]));
  const fact=(species:Ref,factId:string):Fact=>{const value=graph.get(refKey(species))!.biology.facts.find((row:JsonObject)=>row.id===factId)!;return{species:{...species},factId,value:value.value,unit:value.unit};};
  const changes:Change[]=event.changes.map((row:JsonObject)=>({id:row.id,vocabulary:{id:row.vocabulary.id,version:row.vocabulary.version},property:row.property,unit:row.unit,source:row.source===null?null:fact(ref(row.source.species),row.source.factId),descendant:fact(selected,row.descendantFactId)}));
  const eventSha256=await compositionSha256(eventBytes);guard();
  const pin=(sha256:string,byteLength:number):Pin=>({sha256,byteLength});
  const result:AnnualSpeciesLineageContext={version:'atlas-annual-species-lineage-context-1',compositionSpeciesBundleSha256:compositionPin,assignedParentSpecies,
    sources:{basePackage:pin(base.archiveSha256,base.byteLength),baseBundle:pin(base.bundleSha256,originalBundle.length),extensionPackage:pin(extended.archiveSha256,extended.byteLength),extensionBundle:pin(extended.bundleSha256,extended.entries.get('bundle.json')!.length),event:pin(eventSha256,eventBytes.length),embeddedBaseBundle:{...pin(embedded.sha256,embedded.byteLength),path:sourcePath},parentProvenance:{...pin(provenanceArtifact.sha256,provenanceArtifact.byteLength),path:provenancePath}},
    descendant:{id:child.id,revision:child.revision,name:child.name,validFromNs:child.temporal.validFromNs,validUntilNs:child.temporal.validUntilNs,parents:child.lineage.parents.map(ref)},
    records:{preservedSpecies:base.bundle.species.length,preservedIndividuals:base.bundle.individuals.length,preservedRepresentations:base.bundle.representations.length,newSpecies:1,newIndividuals:newIndividuals.length,newRepresentations:newRepresentations.length,relocatedArtifactPaths:mappings.size},
    event:{id:event.id,revision:event.revision,instantNs:event.temporal.instantNs,sources:event.sources.map(ref),descendant:{...selected},changes},
    claims:{lineageContextOnly:true,countsAllocated:false,civPinsRetargeted:false,annualOriginalsReviewed:false,packageArtifactBytesReviewed:true,originalRecordsPreservedExceptArtifactPaths:true,exactParentIntersectionAgainstSuppliedRefs:true,eventDeclarationsReviewed:true,inheritanceVerified:false,biologicalCausationVerified:false,rightsVerified:false,planetOccurrenceEstablished:false,populationEffectEstablished:false,directEventEvidenceBytesReviewed:false,runtimeAdmissionEstablished:false}};
  const context=freezeAtlasSettlementData(copy(result));let specimen:AnnualSpeciesLineageSpecimen|null=null;
  if(visualSelection){
    const visual=visualSelection,choice=visualRepresentations.find(row=>row.id===visual.id&&row.revision===visual.revision);
    need(choice,'select one explicit descendant species or representative GLB eligible at the reviewed event instant');
    const representation=extended.bundle.representations.find((row:JsonObject)=>row.id===visual.id&&row.revision===visual.revision);
    need(representation&&(representation.kind==='charactercreator-glb'||representation.kind==='imported-glb')&&refKey(choice.species)===refKey(selected)&&representation.subject.kind===choice.subject.kind&&refKey(representation.subject.ref)===refKey(choice.subject.ref),'selected representation does not depict the exact eligible descendant subject');
    const source=extended.entries.get(representation.artifacts.glb.path);need(source,'selected descendant GLB artifact missing');
    const bytes=source.slice();guard();specimen={context,choice:freezeAtlasSettlementData(copy(choice)),representation:copy(representation),bytes};
  }
  return {context,visualRepresentations:freezeAtlasSettlementData(copy(visualRepresentations)),specimen};
}

export async function reviewAnnualSpeciesLineageContext(input:AnnualSpeciesLineageInput,current:()=>boolean=()=>true):Promise<AnnualSpeciesLineageContext>{
  return (await reviewAnnualSpeciesLineageContextReview(input,current)).context;
}

/** Freshly reopens the complete lineage inputs and extracts one explicitly
 * selected descendant species/representative GLB eligible at the event instant.
 * The returned bytes are a small detached copy,
 * never a retained ZIP entry view. */
export async function reviewAnnualSpeciesLineageSpecimen(input:AnnualSpeciesLineageInput,selectedRepresentation:Readonly<{id:string;revision:number}>,current:()=>boolean=()=>true):Promise<AnnualSpeciesLineageSpecimen>{
  need(input&&typeof input==='object'&&selectedRepresentation&&typeof selectedRepresentation==='object','explicit lineage and representation inputs required');
  const captured:AnnualSpeciesLineageInput={expectedCompositionBundleSha256:input.expectedCompositionBundleSha256,
    baseZipBytes:snapshot(input.baseZipBytes,L.sourceBytes,'base ZIP'),extensionZipBytes:snapshot(input.extensionZipBytes,L.sourceBytes,'extension ZIP'),
    assignedSpecies:input.assignedSpecies.map(ref),descendant:ref(input.descendant),eventBytes:snapshot(input.eventBytes,L.event,'event')};
  need(captured.baseZipBytes.length+captured.extensionZipBytes.length+captured.eventBytes.length<=L.sourceBytes,'complete source originals exceed combined 32 MiB cap');
  const selected=ref(selectedRepresentation),guard=current;
  need(guard(),'review request retired');
  const reviewed=await reviewAnnualSpeciesLineageContextReview(captured,guard,selected);
  need(guard(),'review request retired');
  need(reviewed.specimen,'selected descendant GLB was not produced');return reviewed.specimen;
}
