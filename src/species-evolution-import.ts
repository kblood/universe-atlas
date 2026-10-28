/** Atlas-owned read boundary for authored partial evolution context. */
import {associationJson,associationJsonBudget,associationSha256,sameAssociationJson as equal,associationFailure as fail} from './species-association-bytes.ts';
import {closed,list,compositionText as text,identifier,integer,digest,decimal,refKey,reviewCompositionSpeciesBundle,reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';
import {reviewCivilizationAuthoringEnvelope} from './civilization-authoring-envelope.ts';
import {assertSpeciesAssociationContext,reviewSpeciesAssociationProjection,type SpeciesAssociationPacket,type SpeciesAssociationContext,type AssociationProjection} from './species-association-import.ts';
import {readSpeciesEvolutionArchive,EVOLUTION_LIMITS as LIMITS} from './species-evolution-bytes.ts';
import type {Ns} from './world-time.ts';

export type EvolutionRow={source:{sha256:string;byteLength:number};proposal:JsonObject;relevance:string;timeClass:string};
export type SpeciesEvolutionPacket={overlay:JsonObject;events:EvolutionRow[];bundle:JsonObject;receipt:JsonObject;
  originalZip:Uint8Array;originalEntries:ReadonlyMap<string,Uint8Array>;byteLength:number};
const ref=(value:unknown)=>{const row=closed(value,['id','revision'],'exact species revision');identifier(row.id);integer(row.revision,1);return row;};
const version=(value:unknown)=>{const row=closed(value,['id','version'],'version reference');identifier(row.id);text(row.version,128);return row;};
const unique=(value:string,used:Set<string>)=>{if(used.has(value))fail('duplicate evolution declaration identity');used.add(value);};
function pointer(value:unknown){if(typeof value!=='string'||[...value].length>1024||value!==''&&(!value.startsWith('/')||/~(?![01])/.test(value)))fail('invalid evolution RFC 6901 pointer');}
function evidenceRefs(value:unknown,available:Set<string>){const used=new Set<string>();for(const id of list(value,256,1)){identifier(id);if(!available.has(id))fail('evolution evidence reference missing');unique(id,used);}}
function sameTrait(fact:JsonObject,change:JsonObject){return equal(fact.vocabulary,change.vocabulary)&&fact.property===change.property&&fact.unit===change.unit;}
/** Complete declaration and exact-bundle checks, including the source facts. */
export function reviewAtlasEvolutionEvent(value:unknown,bundle:JsonObject,bundleSha256:string):JsonObject{
  const event=closed(value,['version','id','revision','integrationStatus','speciesBundleSha256','sources','descendant','temporal','derivation','environment','changeCoverage','changes','provenance'],'evolution proposal');
  if(event.version!=='species-evolution-event-proposal-1'||event.integrationStatus!=='proposal-only'||event.changeCoverage!=='partial')fail('unsupported evolution version/integration/coverage');
  identifier(event.id);integer(event.revision,1);digest(event.speciesBundleSha256);
  if(event.speciesBundleSha256!==bundleSha256)fail('evolution event bundle pin differs from original source bytes');
  ref(event.descendant);const sourceRefs=new Set<string>();
  for(const source of list(event.sources,32,1)){ref(source);if(source.id===event.descendant.id)fail('evolution source and descendant IDs must differ');unique(refKey(source),sourceRefs);}
  const temporal=closed(event.temporal,['axis','instantNs'],'event instant');
  if(temporal.axis!=='big-bang-nanoseconds')fail('unsupported evolution clock');decimal(temporal.instantNs,128);
  const provenance=closed(event.provenance,['sourceArtifacts','evidence'],'event provenance'),artifacts=new Set<string>();
  for(const value of list(provenance.sourceArtifacts,256,1)){const row=closed(value,['sha256','description'],'event artifact');digest(row.sha256);text(row.description);unique(row.sha256,artifacts);}
  if(!artifacts.has(event.speciesBundleSha256))fail('event artifacts omit exact bundle digest');
  const evidence=new Set<string>();
  for(const value of list(provenance.evidence,256,1)){
    const row=closed(value,['id','sourceArtifactSha256','sourcePath','claimKind','description'],'event evidence');
    identifier(row.id);unique(row.id,evidence);digest(row.sourceArtifactSha256);pointer(row.sourcePath);text(row.description);
    if(!artifacts.has(row.sourceArtifactSha256)||!['authored','measurement','derivation'].includes(row.claimKind))fail('event evidence has missing artifact or unsupported claim');
  }
  const derivation=closed(event.derivation,['algorithm','seed','rationale','evidenceRefs'],'evolution derivation');version(derivation.algorithm);text(derivation.seed,256);text(derivation.rationale);evidenceRefs(derivation.evidenceRefs,evidence);
  if(['species-lab-discrete-uniform','species-lab-dependent-discrete'].includes(derivation.algorithm.id))fail('individual variation sampler is not an evolution algorithm');
  if(event.environment?.status==='unknown'){const row=closed(event.environment,['status','reason'],'unknown environment');text(row.reason);}
  else{
    const row=closed(event.environment,['status','description','inputs','evidenceRefs'],'declared environment');
    if(row.status!=='declared')fail('environment status must be declared or unknown');text(row.description);evidenceRefs(row.evidenceRefs,evidence);
    const used=new Set<string>();for(const value of list(row.inputs,256,1)){const input=closed(value,['sourceArtifactSha256','sourcePath'],'environment input');digest(input.sourceArtifactSha256);pointer(input.sourcePath);
      if(!artifacts.has(input.sourceArtifactSha256))fail('environment artifact missing');unique(JSON.stringify([input.sourceArtifactSha256,input.sourcePath]),used);}
  }
  const changes=new Set<string>(),descendantFacts=new Set<string>();
  for(const value of list(event.changes,256,1)){
    const change=closed(value,['id','vocabulary','property','unit','source','descendantFactId','evidenceRefs'],'partial biological change');
    identifier(change.id);unique(change.id,changes);version(change.vocabulary);identifier(change.property);if(change.unit!==null)text(change.unit,128);
    if(change.source!==null){const source=closed(change.source,['species','factId'],'change source');ref(source.species);identifier(source.factId);if(!sourceRefs.has(refKey(source.species)))fail('change source absent from event sources');}
    identifier(change.descendantFactId);unique(change.descendantFactId,descendantFacts);evidenceRefs(change.evidenceRefs,evidence);
  }
  const graph=new Map<string,JsonObject>(bundle.species.map((row:JsonObject)=>[refKey(row),row]));
  const descendant=graph.get(refKey(event.descendant));
  if(!descendant||temporal.instantNs!==descendant.temporal.validFromNs)fail('event descendant missing or exact origin differs');
  const parents=new Set<string>(descendant.lineage.parents.map(refKey));
  if(parents.size!==event.sources.length||event.sources.some((row:JsonObject)=>!parents.has(refKey(row))))fail('event sources must exactly equal descendant lineage parents');
  const sources=new Map<string,JsonObject>(),instant=BigInt(temporal.instantNs);
  for(const ref of event.sources){const source=graph.get(refKey(ref));
    if(!source||instant<BigInt(source.temporal.validFromNs)||source.temporal.validUntilNs!==null&&instant>=BigInt(source.temporal.validUntilNs))fail('source revision missing or not applicable at event instant');sources.set(refKey(ref),source);}
  for(const change of event.changes){
    const target=descendant.biology.facts.find((fact:JsonObject)=>fact.id===change.descendantFactId);
    if(!target||!sameTrait(target,change))fail('descendant fact missing or trait/unit differs');
    if(change.source===null){if([...sources.values()].some(source=>source.biology.facts.some((fact:JsonObject)=>sameTrait(fact,change))))fail('addition has matching trait in a declared source');}
    else{
      const fact=sources.get(refKey(change.source.species))!.biology.facts.find((fact:JsonObject)=>fact.id===change.source.factId);
      if(!fact||!sameTrait(fact,change)||fact.value===target.value)fail('replacement source fact missing, trait differs, or scalar unchanged');
    }
  }
  return event;
}
function ancestors(start:JsonObject,graph:Map<string,JsonObject>){
  const seen=new Set<string>(),pending=[refKey(start)];while(pending.length){
    for(const parent of graph.get(pending.pop()!)!.lineage.parents){const key=refKey(parent);if(!seen.has(key)){seen.add(key);pending.push(key);}}
  }return seen;
}
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
const eventCompare=(a:EvolutionRow,b:EvolutionRow)=>{
  const left=BigInt(a.proposal.temporal.instantNs),right=BigInt(b.proposal.temporal.instantNs);
  return left<right?-1:left>right?1:a.proposal.id<b.proposal.id?-1:a.proposal.id>b.proposal.id?1:a.proposal.revision-b.proposal.revision;
};
function deriveOverlay(projection:AssociationProjection,bundle:JsonObject,pins:JsonObject,inputs:{source:EvolutionRow['source'];proposal:JsonObject}[]):JsonObject{
  const target={id:projection.association.species.id,revision:projection.association.species.revision},graph=new Map<string,JsonObject>(bundle.species.map((row:JsonObject)=>[refKey(row),row]));
  const targetAncestors=ancestors(target,graph),used=new Set<string>();
  const events:EvolutionRow[]=inputs.map(input=>{
    const event=reviewAtlasEvolutionEvent(input.proposal,bundle,pins.speciesBundle.sha256);unique(refKey(event),used);
    const descendant=refKey(event.descendant),relevance=descendant===refKey(target)?'target-revision':targetAncestors.has(descendant)?'ancestor-revision':ancestors(event.descendant,graph).has(refKey(target))?'descendant-revision':null;
    if(!relevance)fail('evolution descendant is unrelated or on an excluded sibling branch');
    const instant=BigInt(event.temporal.instantNs),temporal=projection.association.temporal;
    return{source:input.source,proposal:event,relevance,timeClass:instant<BigInt(temporal.fromNs)?'before-association':instant>=BigInt(temporal.untilNs)?'at-or-after-association':'inside-association'};
  }).sort(eventCompare);
  return{version:'species-planet-evolution-overlay-1',sources:pins,target,associationTemporal:projection.association.temporal,
    interpretation:{events:'authored-evolution-proposal-context-only',planetOccurrence:'not-claimed',populationEffect:'not-claimed',continuity:'not-claimed',inheritance:'not-claimed',changeCoverage:'partial-changes-removals-not-represented',outsideInterval:'retained-related-lineage-context',sourceDigests:'declarations-only',integration:'not-integrated',provider:'unavailable'},
    verification:{sourceBytesVerified:false,sourceDocumentsIncluded:false,biologicalCausationVerified:false,inheritanceVerified:false,planetOccurrenceVerified:false,populationEffectVerified:false,continuityEstablished:false,providerVerified:false},events};
}
export function selectAtlasEvolutionInstant(packet:SpeciesEvolutionPacket,date:Ns){return packet.events.filter(row=>BigInt(row.proposal.temporal.instantNs)===date);}
export async function readSpeciesEvolutionPacket(file:Blob|Uint8Array,association:SpeciesAssociationPacket,context:SpeciesAssociationContext):Promise<SpeciesEvolutionPacket>{
  assertSpeciesAssociationContext(association.proposal,context);
  const archive=await readSpeciesEvolutionArchive(file),entries=archive.entries;
  // An attached overlay must use the very same original source bytes as the
  // already reviewed association, even when parsed JSON would be equivalent.
  for(const [path,bytes] of association.sourceBytes)if(!bytesEqual(entries.get(path)!,bytes))fail('evolution source bytes differ from the attached association');
  const bundle=reviewCompositionSpeciesBundle(associationJson(entries.get('sources/species-bundle.json')!,4*1024*1024,64,200000));
  const envelope=reviewCivilizationAuthoringEnvelope(associationJson(entries.get('sources/atlas-envelope.json')!,1024*1024,64,200000)).envelope;
  const civ=reviewCompositionCivSource(associationJson(entries.get('sources/civilization-observations.json')!,16*1024*1024,32,500000),envelope.binding.labBody);
  const projectionBytes=entries.get('planet-timeline-projection.json')!,projection=associationJson(projectionBytes,LIMITS.projection,64,500000) as AssociationProjection;
  if(!equal(projection,association.projection))fail('evolution projection differs from the attached association');
  reviewSpeciesAssociationProjection(projection,bundle,envelope,civ);
  const pins={projection:{sha256:await associationSha256(projectionBytes),byteLength:projectionBytes.length},
    speciesBundle:{sha256:await associationSha256(entries.get('sources/species-bundle.json')!),byteLength:entries.get('sources/species-bundle.json')!.length}};
  if(pins.speciesBundle.sha256!==association.sourceDigests.species)fail('attached bundle original-byte digest differs');
  const inputs:{source:EvolutionRow['source'];proposal:JsonObject}[]=[];
  const receiptSources:JsonObject[]=[];
  for(const [path,bytes] of entries){
    if(path==='evolution-review.json')continue;
    const sha256=await associationSha256(bytes),role=path.startsWith('events/')?'event':path==='planet-evolution-overlay.json'?'overlay':path==='planet-timeline-projection.json'?'projection':path==='sources/species-bundle.json'?'species':path==='sources/atlas-envelope.json'?'atlas':'civilization';
    receiptSources.push({role,path,sha256,byteLength:bytes.length});
    if(role==='event')inputs.push({source:{sha256,byteLength:bytes.length},proposal:reviewAtlasEvolutionEvent(associationJson(bytes,LIMITS.event,64,200000),bundle,pins.speciesBundle.sha256)});
    else if(role==='atlas'&&sha256!==association.sourceDigests.atlas||role==='civilization'&&sha256!==association.sourceDigests.civilization)fail('evolution original source digest differs');
  }
  const overlay=deriveOverlay(projection,bundle,pins,inputs);associationJsonBudget(overlay,500000);
  // Event filenames also encode canonical overlay order, rather than merely
  // representing an unordered collection of valid event documents.
  if(!equal(inputs.map(input=>input.source),overlay.events.map((row:EvolutionRow)=>row.source)))fail('evolution event paths do not follow canonical overlay order');
  if(!equal(associationJson(entries.get('planet-evolution-overlay.json')!,LIMITS.overlay,64,500000),overlay))fail('entire evolution overlay differs from independent contextual derivation');
  const receipt={version:'species-planet-evolution-packet-review-1',closure:'listed-json-documents-only',byteVerificationPolicy:'sha256-original-listed-json-bytes-1',listedJsonBytesVerified:true,
    associationEvidence:'reviewed-association-declarations-in-projection',originalAssociationProposalIncluded:false,originalAssociationReceiptIncluded:false,sources:receiptSources,
    review:{associationSourceContextChecked:true,projectionRecomputed:true,overlayRecomputed:true,biologicalCausationVerified:false,inheritanceVerified:false,planetOccurrenceVerified:false,populationEffectVerified:false,continuityEstablished:false,externalArtifactsVerified:false,rightsVerified:false,providerVerified:false,integration:'not-integrated'}};
  if(!equal(associationJson(entries.get('evolution-review.json')!,LIMITS.receipt,64,200000),receipt))fail('entire evolution receipt differs from original-byte and contextual recomputation');
  assertSpeciesAssociationContext(association.proposal,context);
  return{overlay,events:overlay.events,bundle,receipt,originalZip:archive.bytes,originalEntries:entries,byteLength:archive.bytes.length};
}
