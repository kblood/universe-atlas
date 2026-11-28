/** One authored illustration at one current settlement-link sample. No resident,
 * population or planetary actor is created. Original sources are always reopened. */
import {decodeAtlasSettlementSpeciesLink,reviewAtlasSettlementSpeciesLink,type AtlasSettlementSpeciesLinkContext} from './atlas-settlement-species-link.ts';
import {readBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage,type SpecimenCandidate} from './species-biological-package.ts';
import {readSpeciesCompositionPacket} from './species-composition-import.ts';
import {closed,identifier,integer,text,digest,refKey,type JsonObject} from './species-composition-sources.ts';
import {copyAtlasSettlementJson,parseAtlasSettlementJson,atlasSettlementCanonicalJson,atlasSettlementSha256,ATLAS_SETTLEMENT_JSON_LIMITS} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementDate} from './atlas-settlement-surface-evidence.ts';

export const ATLAS_SETTLEMENT_SPECIES_PRESENTATION_VERSION='atlas-settlement-species-presentation-1';
export const ATLAS_SETTLEMENT_SPECIES_PRESENTATION_CLAIMS=Object.freeze({illustrationOnly:true,inhabitantsEstablished:false,
  residenceEstablished:false,speciesPresenceEstablished:false,continuityEstablished:false,constructionEstablished:false,
  suitabilityEstablished:false,rightsVerified:false,sourceAuthenticityVerified:false,simulationStateChanged:false,
  populationStateChanged:false,providerReady:false,atlasAdmissionVerified:false});
type Ref=Readonly<{id:string;revision:number}>;
type Pin=Readonly<{sha256:string;byteLength:number}>;
export type AtlasSettlementSpeciesPresentation=Readonly<{version:typeof ATLAS_SETTLEMENT_SPECIES_PRESENTATION_VERSION;
  id:string;revision:number;rationale:string;scope:'authored-scenario';admission:'not-integrated';
  meaning:'illustration-of-explicit-authored-cohort-subject-at-exact-link-sample';
  sources:{settlementSpeciesLink:Pin;compositionZip:Pin;speciesBundle:Pin;biologicalZip:Pin};
  selection:{sampleNs:string;representation:Ref;subject:{kind:'species'|'individual';ref:Ref}};
  claims:typeof ATLAS_SETTLEMENT_SPECIES_PRESENTATION_CLAIMS}>;
export type AtlasSettlementSpeciesPresentationChoice=Pick<AtlasSettlementSpeciesPresentation,'id'|'revision'|'rationale'|'selection'>;
export type AtlasSettlementSpeciesPresentationReview={status:'current-supplied-context-only';presentation:AtlasSettlementSpeciesPresentation;
  biological:BiologicalPackage;representation:JsonObject;individual:JsonObject|null;
  candidate:Pick<SpecimenCandidate,'representation'|'bytes'>|null};
const fail=(message:string):never=>{throw new TypeError(`Atlas settlement Species illustration: ${message}`);};
const same=(a:unknown,b:unknown)=>atlasSettlementCanonicalJson(a)===atlasSettlementCanonicalJson(b);
const exactBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
function reference(value:unknown):void {const row=closed(value,['id','revision'],'exact reference');identifier(row.id);integer(row.revision,1);}
function pin(value:unknown,maximum:number):void {const row=closed(value,['sha256','byteLength'],'original-byte pin');digest(row.sha256);integer(row.byteLength,1,maximum);}
export function validateAtlasSettlementSpeciesPresentation(value:unknown):AtlasSettlementSpeciesPresentation {
  const row=closed(copyAtlasSettlementJson(value),['version','id','revision','rationale','scope','admission','meaning','sources','selection','claims'],'settlement illustration');
  if(row.version!==ATLAS_SETTLEMENT_SPECIES_PRESENTATION_VERSION||row.scope!=='authored-scenario'||row.admission!=='not-integrated'||row.meaning!=='illustration-of-explicit-authored-cohort-subject-at-exact-link-sample')fail('unsupported contract');
  identifier(row.id);integer(row.revision,1);text(row.rationale);
  const sources=closed(row.sources,['settlementSpeciesLink','compositionZip','speciesBundle','biologicalZip'],'separate original source pins');
  pin(sources.settlementSpeciesLink,ATLAS_SETTLEMENT_JSON_LIMITS.bytes);pin(sources.compositionZip,55*1024*1024);
  pin(sources.speciesBundle,BIOLOGICAL_PACKAGE_LIMITS.bundle);pin(sources.biologicalZip,BIOLOGICAL_PACKAGE_LIMITS.archive);
  const selection=closed(row.selection,['sampleNs','representation','subject'],'explicit selection');reviewAtlasSettlementDate(selection.sampleNs);reference(selection.representation);
  const subject=closed(selection.subject,['kind','ref'],'complete subject');if(!['species','individual'].includes(subject.kind))fail('unsupported subject kind');reference(subject.ref);
  if(!same(row.claims,ATLAS_SETTLEMENT_SPECIES_PRESENTATION_CLAIMS))fail('fixed illustrative claims differ');
  atlasSettlementCanonicalJson(row);return freezeAtlasSettlementData(row) as AtlasSettlementSpeciesPresentation;
}
export async function decodeAtlasSettlementSpeciesPresentation(bytes:Uint8Array) {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)fail('sidecar must contain 1 byte..1 MiB');
  const originalBytes=bytes.slice(),presentation=validateAtlasSettlementSpeciesPresentation(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)));
  return {presentation,originalBytes,originalSha256:await atlasSettlementSha256(originalBytes)};
}
/** Resolve exact IDs, never first/latest. Individual intervals are declarations
 * retained for inspection; this illustration does not claim a life at sample. */
export function resolveSettlementSpeciesIllustration(biological:BiologicalPackage,species:Ref,selection:AtlasSettlementSpeciesPresentation['selection']) {
  const representation=biological.bundle.representations.find((row:JsonObject)=>refKey(row)===refKey(selection.representation));
  if(!representation||!same(representation.subject,selection.subject))fail('exact representation and complete subject must match the pinned bundle');
  const individual=selection.subject.kind==='individual'?biological.bundle.individuals.find((row:JsonObject)=>refKey(row)===refKey(selection.subject.ref))??null:null;
  if(selection.subject.kind==='species'?!same(selection.subject.ref,species):!individual||!same(individual.species,species))fail('subject must resolve the linked exact Species revision');
  const bytes=representation.kind==='recipe-reference'?null:biological.entries.get(representation.artifacts.glb.path);
  if(representation.kind!=='recipe-reference'&&!bytes)fail('selected GLB absent from reviewed package');
  return {representation,individual,candidate:bytes?{representation,bytes}:null};
}
async function prepare(linkBytes:Uint8Array,biologicalFile:Blob,context:AtlasSettlementSpeciesLinkContext) {
  // Decoder and reviewer are deliberately invoked from original link bytes.
  const decoded=await decodeAtlasSettlementSpeciesLink(linkBytes),link=decoded.link;
  const review=await reviewAtlasSettlementSpeciesLink(link,context);
  if(review.status!=='current-supplied-context-only')fail('a freshly reviewed current exact settlement Species link is required');
  const supplied=context.bindingContext;
  const packet=await readSpeciesCompositionPacket(context.compositionPacketZip,{universeSeed:supplied.universeSeed,bodyAddress:supplied.bodyAddress,dateNs:BigInt(supplied.dateNs)});
  const biological=await readBiologicalPackage(biologicalFile,new Set([link.sources.speciesBundle.sha256]));
  const bundle=packet.sourceBytes.get('sources/species-bundle.json'),originalBundle=biological.entries.get('bundle.json');
  if(!bundle||!originalBundle||!exactBytes(originalBundle,bundle))throw new TypeError('Atlas settlement Species presentation: biological bundle.json differs from exact composition sources/species-bundle.json bytes');
  const sources={settlementSpeciesLink:{sha256:decoded.originalSha256,byteLength:decoded.originalBytes.length},
    compositionZip:{sha256:await atlasSettlementSha256(packet.originalZip),byteLength:packet.originalZip.length},
    speciesBundle:{sha256:biological.bundleSha256,byteLength:originalBundle.length},
    biologicalZip:{sha256:biological.archiveSha256,byteLength:biological.byteLength}};
  if(!same(sources.compositionZip,link.sources.compositionZip)||!same(sources.speciesBundle,link.sources.speciesBundle))fail('separate composition ZIP or bundle pin differs from the current link');
  return {link,biological,sources};
}
export async function readSettlementSpeciesIllustrationSource(linkBytes:Uint8Array,biologicalFile:Blob,context:AtlasSettlementSpeciesLinkContext):Promise<BiologicalPackage> {
  return (await prepare(linkBytes,biologicalFile,context)).biological;
}
/** Every reopen requires all current original sources. No stored receipt/status
 * substitutes for contextual link and complete biological artifact recomputation. */
export async function reviewAtlasSettlementSpeciesPresentation(value:unknown,linkBytes:Uint8Array,biologicalFile:Blob,context:AtlasSettlementSpeciesLinkContext):Promise<AtlasSettlementSpeciesPresentationReview> {
  const presentation=validateAtlasSettlementSpeciesPresentation(value),p=await prepare(linkBytes,biologicalFile,context);
  if(!same(presentation.sources,p.sources))fail('sidecar original source pins differ; pins are never refreshed');
  if(presentation.selection.sampleNs!==p.link.atlas.sampleNs)fail('selection must equal the exact link sample');
  return {status:'current-supplied-context-only',presentation,biological:p.biological,...resolveSettlementSpeciesIllustration(p.biological,p.link.species,presentation.selection)};
}
export async function createAtlasSettlementSpeciesPresentation(choice:AtlasSettlementSpeciesPresentationChoice,linkBytes:Uint8Array,biologicalFile:Blob,context:AtlasSettlementSpeciesLinkContext):Promise<AtlasSettlementSpeciesPresentationReview> {
  const selected=closed(copyAtlasSettlementJson(choice),['id','revision','rationale','selection'],'authored illustration choice'),p=await prepare(linkBytes,biologicalFile,context);
  const presentation=validateAtlasSettlementSpeciesPresentation({...selected,version:ATLAS_SETTLEMENT_SPECIES_PRESENTATION_VERSION,scope:'authored-scenario',admission:'not-integrated',
    meaning:'illustration-of-explicit-authored-cohort-subject-at-exact-link-sample',sources:p.sources,claims:ATLAS_SETTLEMENT_SPECIES_PRESENTATION_CLAIMS});
  if(presentation.selection.sampleNs!==p.link.atlas.sampleNs)fail('selection must equal the exact link sample');
  return {status:'current-supplied-context-only',presentation,biological:p.biological,...resolveSettlementSpeciesIllustration(p.biological,p.link.species,presentation.selection)};
}
