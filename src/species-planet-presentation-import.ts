/** Atlas-owned original-byte boundary for one explicitly authored presentation.
 * Requires an already reviewed association; never executes recipe references. */
import {associationJson,associationJsonBudget,associationSha256,sameAssociationJson as equal,SPECIES_ASSOCIATION_LIMITS} from './species-association-bytes.ts';
import {closed,identifier,integer,compositionText as text,digest,decimal,refKey,reviewCompositionSpeciesBundle,reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';
import {reviewCivilizationAuthoringEnvelope} from './civilization-authoring-envelope.ts';
import {assertSpeciesAssociationContext,reviewSpeciesAssociationProjection,type SpeciesAssociationPacket,type SpeciesAssociationContext,type AssociationProjection} from './species-association-import.ts';
import {readBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage,type SpecimenCandidate} from './species-biological-package.ts';

export const PLANET_PRESENTATION_LIMITS=Object.freeze({proposal:SPECIES_ASSOCIATION_LIMITS.proposal,projection:32*1024*1024,biological:BIOLOGICAL_PACKAGE_LIMITS.archive});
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
