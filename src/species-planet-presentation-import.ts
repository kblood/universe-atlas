/** Atlas-owned original-byte boundary for one explicitly authored presentation.
 * Requires an already reviewed association; never executes recipe references. */
import {associationJson,associationJsonBudget,associationSha256,sameAssociationJson as equal,SPECIES_ASSOCIATION_LIMITS} from './species-association-bytes.ts';
import {closed,identifier,integer,compositionText as text,digest,decimal,refKey,reviewCompositionSpeciesBundle,reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';
import {reviewCivilizationAuthoringEnvelope} from './civilization-authoring-envelope.ts';
import {assertSpeciesAssociationContext,reviewSpeciesAssociationProjection,type SpeciesAssociationPacket,type SpeciesAssociationContext,type AssociationProjection} from './species-association-import.ts';
import {readBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage,type SpecimenCandidate} from './species-biological-package.ts';

export const PLANET_PRESENTATION_LIMITS=Object.freeze({proposal:SPECIES_ASSOCIATION_LIMITS.proposal,projection:32*1024*1024,biological:BIOLOGICAL_PACKAGE_LIMITS.archive,
  handoff:162*1024*1024,handoffManifest:16*1024});
export type PlanetPresentationPacket={proposal:JsonObject;representation:JsonObject;individual:JsonObject|null;
  biological:BiologicalPackage;originalProposal:Uint8Array;originalProjection:Uint8Array;proposalSha256:string;
  candidate:Pick<SpecimenCandidate,'representation'|'bytes'>|null};
function fail(message:string):never{throw new TypeError(`Species planet presentation: ${message}`);}
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
const reference=(value:unknown)=>{const row=closed(value,['id','revision'],'presentation exact revision');identifier(row.id);integer(row.revision,1);return row;};
async function original(file:Blob,maximum:number):Promise<Uint8Array>{
  if(!file.size||file.size>maximum)fail('JSON file is empty or exceeds its byte cap');
  const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size||bytes.length>maximum)fail('JSON file size changed');return bytes;
}
async function checkPin(value:unknown,bytes:Uint8Array):Promise<void>{
  const pin=closed(value,['sha256','byteLength'],'presentation original-byte pin');digest(pin.sha256);integer(pin.byteLength,1);
  if(pin.byteLength!==bytes.length||pin.sha256!==await associationSha256(bytes))fail('source SHA-256 or byte length differs from original bytes');
}
const handoffPaths=Object.freeze({biological:'biological-species-package.zip',manifest:'manifest.json',presentation:'presentation.json',projection:'projection.json'});
const handoffCaps=Object.freeze({[handoffPaths.biological]:PLANET_PRESENTATION_LIMITS.biological,[handoffPaths.manifest]:PLANET_PRESENTATION_LIMITS.handoffManifest,
  [handoffPaths.presentation]:PLANET_PRESENTATION_LIMITS.proposal,[handoffPaths.projection]:PLANET_PRESENTATION_LIMITS.projection});
const handoffOrder=['biological-species-package.zip','manifest.json','presentation.json','projection.json'];
const crcTable=Uint32Array.from({length:256},(_,index)=>{let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
function crcPart(crc:number,bytes:Uint8Array):number{for(const byte of bytes)crc=crcTable[(crc^byte)&255]!^(crc>>>8);return crc>>>0;}
async function blobRange(file:Blob,offset:number,length:number,label:string):Promise<Uint8Array>{
  if(!Number.isSafeInteger(offset)||!Number.isSafeInteger(length)||offset<0||length<0||offset+length>file.size)fail(`${label} is outside the handoff ZIP`);
  return new Uint8Array(await file.slice(offset,offset+length).arrayBuffer());
}
async function checkBlobCrc(file:Blob,expected:number,path:string):Promise<void>{
  let crc=0xffffffff;
  for(let offset=0;offset<file.size;offset+=1024*1024)crc=crcPart(crc,new Uint8Array(await file.slice(offset,Math.min(file.size,offset+1024*1024)).arrayBuffer()));
  if(((crc^0xffffffff)>>>0)!==expected)fail(`handoff ZIP CRC32 mismatch: ${path}`);
}
/** Read only the bounded ZIP directory and fixed-size CRC chunks; retain Blob
 * slices so a large biological package is not copied into a second container. */
async function readHandoffArchive(file:Blob):Promise<ReadonlyMap<string,Blob>>{
  if(file.size<22||file.size>PLANET_PRESENTATION_LIMITS.handoff)fail('handoff ZIP must be 22 bytes–162 MiB');
  const endAt=file.size-22,end=await blobRange(file,endAt,22,'end record'),endView=new DataView(end.buffer,end.byteOffset,end.byteLength);
  const u16=(view:DataView,at:number)=>view.getUint16(at,true),u32=(view:DataView,at:number)=>view.getUint32(at,true);
  if(u32(endView,0)!==0x06054b50||u16(endView,4)!==0||u16(endView,6)!==0||u16(endView,8)!==4||u16(endView,10)!==4||u16(endView,20)!==0)fail('handoff ZIP must be a four-entry single-disk archive without comments');
  const count=u16(endView,10),centralSize=u32(endView,12),centralAt=u32(endView,16);
  if(centralAt===0xffffffff||centralSize===0xffffffff||centralSize>8192||centralAt+centralSize!==endAt)fail('handoff ZIP central directory bounds are invalid');
  const central=await blobRange(file,centralAt,centralSize,'central directory'),view=new DataView(central.buffer,central.byteOffset,central.byteLength);
  const names:string[]=[],files=new Map<string,Blob>();let at=0,localCursor=0;
  for(let index=0;index<count;index++){
    if(at+46>central.length||u32(view,at)!==0x02014b50||u16(view,at+4)!==20||u16(view,at+6)!==20||u16(view,at+8)!==0||u16(view,at+10)!==0||u16(view,at+12)!==0||u16(view,at+14)!==0||u16(view,at+30)!==0||u16(view,at+32)!==0||u16(view,at+34)!==0||u16(view,at+36)!==0||u32(view,at+38)!==0)fail('handoff ZIP contains unsupported metadata, compression or entry type');
    const crc=u32(view,at+16),length=u32(view,at+24),nameLength=u16(view,at+28),compressed=u32(view,at+20),extraLength=u16(view,at+30),commentLength=u16(view,at+32),localAt=u32(view,at+42);
    if(!nameLength||nameLength>240||extraLength!==0||commentLength!==0||u16(view,at+34)!==0||u16(view,at+36)!==0||compressed!==length||length===0xffffffff||localAt!==localCursor||at+46+nameLength>central.length)fail('handoff ZIP entry sizes, path or ordering are invalid');
    const nameBytes=central.subarray(at+46,at+46+nameLength),path=String.fromCharCode(...nameBytes),maximum=Object.prototype.hasOwnProperty.call(handoffCaps,path)?handoffCaps[path as keyof typeof handoffCaps]:null;
    if(nameBytes.some(byte=>byte>0x7f)||maximum===null||length>maximum||length===0)fail('handoff ZIP has an unknown or oversized entry');
    if(index&&path<=names[index-1]!)fail('handoff ZIP paths must be lexical and unique');names.push(path);
    const local=await blobRange(file,localAt,30+nameLength,`local header ${path}`),localView=new DataView(local.buffer,local.byteOffset,local.byteLength),dataAt=localAt+30+nameLength;
    if(u32(localView,0)!==0x04034b50||u16(localView,4)!==20||u16(localView,6)!==0||u16(localView,8)!==0||u16(localView,10)!==0||u16(localView,12)!==0||u32(localView,14)!==crc||u32(localView,18)!==length||u32(localView,22)!==length||u16(localView,26)!==nameLength||u16(localView,28)!==0)fail(`handoff ZIP local/central headers differ: ${path}`);
    for(let byte=0;byte<nameLength;byte++)if(local[30+byte]!==nameBytes[byte])fail(`handoff ZIP local path differs: ${path}`);
    const content=file.slice(dataAt,dataAt+length);await checkBlobCrc(content,crc,path);files.set(path,content);localCursor=dataAt+length;at+=46+nameLength;
  }
  if(at!==central.length||localCursor!==centralAt||names.length!==4||names.some((name,index)=>name!==handoffOrder[index]))fail('handoff ZIP has gaps, trailing bytes or an unexpected entry set');
  return files;
}
function handoffPin(value:unknown,path:string,file:Blob,maximum:number):{sha256:string;byteLength:number}{
  const row=closed(value,['path','sha256','byteLength'],'handoff source pin');if(row.path!==path)fail(`handoff manifest path must be ${path}`);
  digest(row.sha256);integer(row.byteLength,1,maximum);if(row.byteLength!==file.size||file.size>maximum)fail(`handoff manifest length differs from ${path}`);
  return{sha256:row.sha256,byteLength:row.byteLength};
}
/** Hash actual supplied bytes, reproduce source context and resolve the exact
 * existing subject. No sibling runtime, URL resolution or receipt authority. */
export async function readPlanetPresentation(proposalFile:Blob,projectionFile:Blob,biologicalFile:Blob,association:SpeciesAssociationPacket,context:SpeciesAssociationContext):Promise<PlanetPresentationPacket>{
  assertSpeciesAssociationContext(association.proposal,context);
  // Check every file's cap before the first read, including the package reader's
  // existing closure cap. The association archive's five-entry contract is unchanged.
  if(!proposalFile.size||proposalFile.size>PLANET_PRESENTATION_LIMITS.proposal||!projectionFile.size||projectionFile.size>PLANET_PRESENTATION_LIMITS.projection||biologicalFile.size<22||biologicalFile.size>PLANET_PRESENTATION_LIMITS.biological)fail('choose proposal ≤1 MiB, original projection ≤32 MiB and biological ZIP ≤128 MiB');
  const originalProposal=await original(proposalFile,PLANET_PRESENTATION_LIMITS.proposal);
  const proposal=closed(associationJson(originalProposal,PLANET_PRESENTATION_LIMITS.proposal,64,200000),['version','id','revision','rationale','association','sources','selection','interpretation','verification'],'presentation proposal');
  if(proposal.version!=='species-planet-presentation-proposal-1')fail('unsupported proposal version');
  identifier(proposal.id);integer(proposal.revision,1);text(proposal.rationale);
  if(!equal(proposal.association,association.proposal)||!equal(proposal.association,associationJson(association.originalProposal,SPECIES_ASSOCIATION_LIMITS.proposal,64,200000)))fail('complete embedded association differs from retained original proposal');
  const sources=closed(proposal.sources,['projection','speciesBundle','envelope','observations'],'presentation source pins');
  const originalProjection=await original(projectionFile,PLANET_PRESENTATION_LIMITS.projection);
  const projection=associationJson(originalProjection,PLANET_PRESENTATION_LIMITS.projection,64,500000) as AssociationProjection;
  await checkPin(sources.projection,originalProjection);
  const speciesBytes=association.sourceBytes.get('sources/species-bundle.json')!,envelopeBytes=association.sourceBytes.get('sources/atlas-envelope.json')!,observationBytes=association.sourceBytes.get('sources/civilization-observations.json')!;
  await checkPin(sources.speciesBundle,speciesBytes);await checkPin(sources.envelope,envelopeBytes);await checkPin(sources.observations,observationBytes);
  if(sources.speciesBundle.sha256!==association.proposal.species.bundleSha256||sources.envelope.sha256!==association.proposal.atlas.envelopeSha256||sources.observations.sha256!==association.proposal.civilization.observationsSha256)fail('source pins differ from exact retained association');
  const speciesSource=associationJson(speciesBytes,SPECIES_ASSOCIATION_LIMITS.species,64,200000),envelopeSource=associationJson(envelopeBytes,SPECIES_ASSOCIATION_LIMITS.atlas,64,200000),observationSource=associationJson(observationBytes,SPECIES_ASSOCIATION_LIMITS.civilization,32,500000);
  associationJsonBudget({speciesBundle:speciesSource,envelope:envelopeSource,observations:observationSource},500000);
  const bundle=reviewCompositionSpeciesBundle(speciesSource),envelope=reviewCivilizationAuthoringEnvelope(envelopeSource).envelope;
  const civ=reviewCompositionCivSource(observationSource,envelope.binding.labBody);
  if(!equal(projection,association.projection))fail('complete original projection differs from retained association projection');
  reviewSpeciesAssociationProjection(projection,bundle,envelope,civ);
  const selection=closed(proposal.selection,['sampleNs','representation','subject'],'presentation selection');decimal(selection.sampleNs,128);reference(selection.representation);
  if(!association.projection.points.some(point=>point.sampleNs===selection.sampleNs))fail('selection does not identify an exact supplied association sample');
  const subject=closed(selection.subject,['kind','ref'],'presentation subject');reference(subject.ref);
  if(!['species','individual'].includes(subject.kind))fail('unsupported subject kind');
  const representation=bundle.representations.find((row:JsonObject)=>refKey(row)===refKey(selection.representation));
  if(!representation||!equal(representation.subject,subject))fail('exact representation revision or complete subject differs from pinned bundle');
  const target={id:association.proposal.species.id,revision:association.proposal.species.revision};
  const individual=subject.kind==='individual'?bundle.individuals.find((row:JsonObject)=>refKey(row)===refKey(subject.ref))??null:null;
  if(subject.kind==='species'?!equal(subject.ref,target):!individual||!equal(individual.species,target))fail('exact representation subject must belong to the exact association species revision');
  if(!equal(proposal.interpretation,{presentation:'explicit-existing-representation-proposal-only',selection:'exact-supplied-sample-only',appearance:'not-inferred',planetOccurrence:'not-claimed',population:'unknown',continuity:'not-claimed',sourceDigests:'declarations-only',integration:'not-integrated',provider:'unavailable'})||
    !equal(proposal.verification,{sourceBytesVerified:false,artifactBytesVerified:false,rightsVerified:false,runtimeGeometryVerified:false,planetOccurrenceVerified:false,populationVerified:false,continuityEstablished:false,integrationVerified:false,atlasAdmissionVerified:false}))fail('fixed interpretation or false verification flags differ');
  const biological=await readBiologicalPackage(biologicalFile,new Set([sources.speciesBundle.sha256]));
  if(!bytesEqual(biological.entries.get('bundle.json')!,speciesBytes))fail('biological bundle.json must equal the exact original association Species bundle bytes');
  const candidate=representation.kind==='recipe-reference'?null:{representation,bytes:biological.entries.get(representation.artifacts.glb.path)!};
  assertSpeciesAssociationContext(association.proposal,context);
  return{proposal,representation,individual,biological,originalProposal,originalProjection,proposalSha256:await associationSha256(originalProposal),candidate};
}
/** Unpack one Species-owned transport ZIP, then use the same Atlas semantic
 * reader as the legacy three-original route. The manifest is never authority. */
export async function readPlanetPresentationHandoff(file:Blob,association:SpeciesAssociationPacket,context:SpeciesAssociationContext):Promise<PlanetPresentationPacket>{
  assertSpeciesAssociationContext(association.proposal,context);
  const entries=await readHandoffArchive(file),manifestFile=entries.get(handoffPaths.manifest),presentationFile=entries.get(handoffPaths.presentation),projectionFile=entries.get(handoffPaths.projection),biologicalFile=entries.get(handoffPaths.biological);
  if(!manifestFile||!presentationFile||!projectionFile||!biologicalFile)fail('handoff ZIP is incomplete');
  const manifestBytes=new Uint8Array(await manifestFile.arrayBuffer()),manifest=closed(associationJson(manifestBytes,PLANET_PRESENTATION_LIMITS.handoffManifest,16,256),['version','files'],'handoff manifest');
  if(manifest.version!=='species-planet-presentation-handoff-1')fail('unsupported handoff manifest version');
  const declarations=closed(manifest.files,['presentation','projection','biological'],'handoff manifest files');
  const pins={presentation:handoffPin(declarations.presentation,handoffPaths.presentation,presentationFile,PLANET_PRESENTATION_LIMITS.proposal),
    projection:handoffPin(declarations.projection,handoffPaths.projection,projectionFile,PLANET_PRESENTATION_LIMITS.projection),
    biological:handoffPin(declarations.biological,handoffPaths.biological,biologicalFile,PLANET_PRESENTATION_LIMITS.biological)};
  const packet=await readPlanetPresentation(presentationFile,projectionFile,biologicalFile,association,context);
  await checkPin(pins.presentation,packet.originalProposal);await checkPin(pins.projection,packet.originalProjection);
  if(pins.biological.byteLength!==packet.biological.byteLength||pins.biological.sha256!==packet.biological.archiveSha256)fail('biological package differs from its handoff manifest pin');
  assertSpeciesAssociationContext(association.proposal,context);return packet;
}
