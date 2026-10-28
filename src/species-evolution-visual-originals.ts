/** Shared original-byte review; callers supply their own contextual joins. */
import {parseUniqueJson} from './unique-json.ts';
import {associationJsonBudget,associationSha256,sameAssociationJson as equal} from './species-association-bytes.ts';
import {closed,identifier,integer,digest,decimal,text,reviewCompositionSpeciesBundle,type JsonObject} from './species-composition-sources.ts';
import {reviewAtlasEvolutionEvent} from './species-evolution-import.ts';
import {readBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage} from './species-biological-package.ts';

export const EVOLUTION_VISUAL_SIDECAR_LIMIT=1024*1024;
export type AtlasEvolutionVisualOriginals={proposal:JsonObject;originalSidecar:Uint8Array;sidecarSha256:string;biological:BiologicalPackage;event:JsonObject};
const fail=(message:string):never=>{throw new TypeError(`Evolution visual comparison: ${message}`);};
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
const interpretation={comparison:'explicit-existing-representations-proposal-only',selection:'exact-event-instant-only',appearance:'illustrative-only',appearanceCausation:'not-claimed',inheritance:'not-claimed',planetOccurrence:'not-claimed',population:'unknown',continuity:'not-claimed',sourceDigests:'declarations-only',sourceClosure:'not-verified',integration:'not-integrated',provider:'unavailable'};
const verification={sourceBytesVerified:false,artifactBytesVerified:false,biologicalPackageClosureVerified:false,rightsVerified:false,runtimeGeometryVerified:false,appearanceCausationVerified:false,inheritanceVerified:false,planetOccurrenceVerified:false,populationVerified:false,continuityEstablished:false,integrationVerified:false,atlasAdmissionVerified:false};
function parse(bytes:Uint8Array,max:number):unknown{
  if(!bytes.length||bytes.length>max)fail('original JSON exceeds its bounded byte limit');
  const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),64,{remaining:200000});
  associationJsonBudget(value,200000);return value;
}
function ref(value:unknown):JsonObject{const row=closed(value,['id','revision'],'comparison exact reference');identifier(row.id);integer(row.revision,1);return row;}
function pin(value:unknown,max:number):JsonObject{const row=closed(value,['sha256','byteLength'],'comparison original-byte pin');digest(row.sha256);integer(row.byteLength,1,max);return row;}
function side(value:unknown):JsonObject{
  const row=closed(value,['species','representation','subject'],'comparison side');ref(row.species);ref(row.representation);
  const subject=closed(row.subject,['kind','ref'],'complete comparison subject');ref(subject.ref);
  if(!['species','individual'].includes(subject.kind)||subject.kind==='species'&&!equal(subject.ref,row.species))fail('invalid exact representation subject');
  return row;
}
/** Closed producer contract; all contextual and byte evidence is computed below. */
function declaration(value:unknown):JsonObject{
  const row=closed(value,['version','id','revision','rationale','event','sources','comparison','interpretation','verification'],'comparison proposal');
  if(row.version!=='species-evolution-visual-comparison-proposal-1')fail('unsupported sidecar version');
  identifier(row.id);integer(row.revision,1);text(row.rationale);
  const event=closed(row.event,['id','revision','temporal'],'exact comparison event');identifier(event.id);integer(event.revision,1);
  const temporal=closed(event.temporal,['axis','instantNs'],'exact comparison instant');
  if(temporal.axis!=='big-bang-nanoseconds')fail('unsupported time axis');decimal(temporal.instantNs,128);
  const pins=closed(row.sources,['event','speciesBundle','biologicalPackage'],'comparison pins');pin(pins.event,1024*1024);pin(pins.speciesBundle,4*1024*1024);pin(pins.biologicalPackage,256*1024*1024);
  const comparison=closed(row.comparison,['source','descendant'],'explicit comparison');side(comparison.source);side(comparison.descendant);
  if(comparison.source.species.id===comparison.descendant.species.id)fail('source and descendant species IDs must differ');
  if(!equal(row.interpretation,interpretation)||!equal(row.verification,verification))fail('fixed interpretation and false verification declarations differ');
  return row;
}
function resolveSide(bundle:JsonObject,selection:JsonObject):JsonObject{
  const representation=bundle.representations.find((row:JsonObject)=>equal({id:row.id,revision:row.revision},selection.representation));
  if(!representation)fail('selected exact representation is absent from this event-pinned bundle');
  if(!equal(representation.subject,selection.subject))fail('complete representation subject differs');
  if(representation.subject.kind==='species'){
    if(!equal(representation.subject.ref,selection.species))fail('selected representation species revision differs');
  }else{
    const individual=bundle.individuals.find((row:JsonObject)=>equal({id:row.id,revision:row.revision},representation.subject.ref));
    if(!individual||!equal(individual.species,selection.species))fail('selected individual does not resolve to the exact selected species revision');
  }
  return {species:selection.species,representation:{id:representation.id,revision:representation.revision},subject:representation.subject};
}

function snapshot(bytes:Uint8Array,max:number):Uint8Array {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>max)fail('original exceeds its bounded byte limit');
  if(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer)fail('shared mutable originals unsupported');
  return bytes.slice();
}
/** Detaches all four original streams before awaiting. Hashes untouched bytes,
 * reopens full biological closure and recomputes every sidecar field. */
export async function reviewAtlasEvolutionVisualOriginals(input:{event:Uint8Array;bundle:Uint8Array;sidecar:Uint8Array;biologicalZip:Uint8Array},current:()=>boolean=()=>true):Promise<AtlasEvolutionVisualOriginals>{
  const eventBytes=snapshot(input.event,1024*1024),bundleBytes=snapshot(input.bundle,4*1024*1024),originalSidecar=snapshot(input.sidecar,EVOLUTION_VISUAL_SIDECAR_LIMIT),zipBytes=snapshot(input.biologicalZip,BIOLOGICAL_PACKAGE_LIMITS.archive);
  const guard=()=>{if(!current())fail('original-byte review retired');};guard();
  const proposal=declaration(parse(originalSidecar,EVOLUTION_VISUAL_SIDECAR_LIMIT));
  const [eventSha256,bundleSha256,sidecarSha256]=await Promise.all([associationSha256(eventBytes),associationSha256(bundleBytes),associationSha256(originalSidecar)]);
  guard();const computedEvent={sha256:eventSha256,byteLength:eventBytes.length},computedBundle={sha256:bundleSha256,byteLength:bundleBytes.length};
  const bundle=reviewCompositionSpeciesBundle(parse(bundleBytes,4*1024*1024));
  const event=reviewAtlasEvolutionEvent(parse(eventBytes,1024*1024),bundle,bundleSha256);
  const biological=await readBiologicalPackage(new Blob([zipBytes.slice().buffer]),new Set([bundleSha256]));guard();
  const packagedBundle=biological.entries.get('bundle.json');
  if(!packagedBundle||!bytesEqual(packagedBundle,bundleBytes))fail('biological ZIP bundle.json differs from the exact retained original bundle bytes');
  if(!event.sources.some((source:JsonObject)=>equal(source,proposal.comparison.source.species))||!equal(event.descendant,proposal.comparison.descendant.species))fail('explicit source/descendant differs from this inspected event');
  const expected={version:'species-evolution-visual-comparison-proposal-1',id:proposal.id,revision:proposal.revision,rationale:proposal.rationale,
    event:{id:event.id,revision:event.revision,temporal:event.temporal},sources:{event:computedEvent,speciesBundle:computedBundle,biologicalPackage:{sha256:biological.archiveSha256,byteLength:biological.byteLength}},
    comparison:{source:resolveSide(bundle,proposal.comparison.source),descendant:resolveSide(bundle,proposal.comparison.descendant)},interpretation,verification};
  if(!equal(proposal,expected))fail('complete sidecar differs from fresh original-byte and source recomputation');
  guard();return{proposal,originalSidecar,sidecarSha256,biological,event};
}
/** Recipes remain declarations. GLB safety/profile review belongs to the
 * existing static specimen loader, immediately before resource allocation. */
export function evolutionVisualCandidate(review:Pick<AtlasEvolutionVisualOriginals,'proposal'|'biological'>,which:'source'|'descendant'):{representation:JsonObject;bytes:Uint8Array}{
  const selected=review.proposal.comparison[which],representation=review.biological.bundle.representations.find((row:JsonObject)=>equal({id:row.id,revision:row.revision},selected.representation));
  if(!representation||representation.kind==='recipe-reference')fail('recipe references cannot be previewed or executed');
  const bytes=review.biological.entries.get(representation.artifacts.glb.path);if(!bytes)fail('selected exact GLB bytes are unavailable');
  return{representation,bytes};
}


