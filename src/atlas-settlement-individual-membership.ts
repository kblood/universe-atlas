/** Independent Atlas reader of Civ's authored membership transport. All source
 * and parent joins are reopened; a saved status never grants currentness. */
import {parseMembershipJson,membershipCanonicalString as canonical,freezeMembershipJson as freezeCanonical,type MembershipNumericMode} from './civ-allocation/membership-json.mjs';
import {decodeAtlasSettlementSpeciesLink,reviewAtlasSettlementSpeciesLink,type AtlasSettlementSpeciesLinkContext} from './atlas-settlement-species-link.ts';
import {atlasSettlementSha256} from './atlas-settlement-binding-json.ts';
import {civilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {readSpeciesCompositionPacket} from './species-composition-import.ts';
import {reviewCompositionSpeciesBundle,closed,type JsonObject} from './species-composition-sources.ts';
import {reviewSettlementIndividualMembershipLedger} from './civ-allocation/membership-review.mjs';
import {wellFormed} from './civ-allocation/support.ts';

export const ATLAS_MEMBERSHIP_TRANSPORT_VERSION='civ-settlement-individual-membership-review-input-1';
export const ATLAS_MEMBERSHIP_MAX_BYTES=32*1024*1024;
const roles=['spatial','annualBody','compositionSource','speciesBundle'] as const;
const fail=(message:string):never=>{throw new TypeError(`Atlas named cohort members: ${message}`);};
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
function pin(value:unknown,max=ATLAS_MEMBERSHIP_MAX_BYTES):JsonObject {
  const p=closed(value,['sha256','byteLength'],'original byte pin');
  if(typeof p.sha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(p.sha256)||!Number.isSafeInteger(p.byteLength)||p.byteLength<1||p.byteLength>max)fail('invalid original-byte pin');
  return p;
}
/** Separate 32 Mi-unit transport budget; composition JSON has a smaller cap.
 * Reject BOM, duplicate decoded keys, malformed Unicode and unsafe numbers. */
function parse(bytes:Uint8Array,max=ATLAS_MEMBERSHIP_MAX_BYTES,mode:MembershipNumericMode='strict'):JsonObject {
  if(!bytes.length||bytes.length>max)fail('source exceeds byte budget');
  if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)fail('BOM is unsupported');
  const source=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const value=parseMembershipJson(source,'Atlas membership source',mode);
  if(new TextEncoder().encode(canonical(value)).length>max)fail('canonical source exceeds byte budget');
  if(!value||typeof value!=='object'||Array.isArray(value))fail('source must be an object');
  return value as JsonObject;
}
export type AtlasMembershipTransport={originalBytes:Uint8Array;sha256:string;document:JsonObject};
export async function decodeAtlasSettlementIndividualMembership(bytes:Uint8Array):Promise<AtlasMembershipTransport> {
  if(!(bytes instanceof Uint8Array)||bytes.length>ATLAS_MEMBERSHIP_MAX_BYTES)fail('transport exceeds 32 MiB');
  const originalBytes=bytes.slice(),document=closed(parse(originalBytes,ATLAS_MEMBERSHIP_MAX_BYTES,'transport'),['version','parents','parentHistories','originalSources','inputOriginalBytes','ledger'],'membership transport');
  if(document.version!==ATLAS_MEMBERSHIP_TRANSPORT_VERSION)fail('unsupported transport version');
  const parents=closed(document.parents,['cohortRecordSha256'],'explicit cohort parent');
  if(typeof parents.cohortRecordSha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(parents.cohortRecordSha256))fail('invalid cohort parent digest');
  closed(document.parentHistories,['speciesCompositionLedger','residentAllocationLedger','cohortLedger'],'complete parent histories');
  closed(document.originalSources,roles,'original sources');
  closed(document.inputOriginalBytes,['request',...roles,'speciesCompositionLedger','residentAllocationLedger','cohortLedger','ledger'],'input pins');
  for(const p of Object.values(document.inputOriginalBytes))pin(p);
  if(document.ledger?.version!=='civ-settlement-individual-membership-ledger-1'||!Array.isArray(document.ledger.records)||document.ledger.records.length>1024)fail('invalid membership ledger');
  return {originalBytes,sha256:await atlasSettlementSha256(originalBytes),document:freezeCanonical(document)};
}
export type AtlasSettlementIndividualMembershipReview={status:'current-supplied-context-only';record:JsonObject;
  sampleNs:string;transportSha256:string;linkSha256:string;sourceBytePins:JsonObject;
  sourceBytesAuthenticated:false;physicalResidenceEstablished:false;completeMembershipEstablished:false;
  populationStateChanged:false;simulationStateChanged:false;representationSelected:false;providerReady:false};

export async function reviewAtlasSettlementIndividualMembership(transportBytes:Uint8Array,originalSpeciesLinkBytes:Uint8Array,
  context:AtlasSettlementSpeciesLinkContext,selection:{membershipRecordSha256:string},isCurrent:()=>boolean=()=>true):Promise<AtlasSettlementIndividualMembershipReview> {
  const selected=closed(selection,['membershipRecordSha256'],'explicit membership record selection').membershipRecordSha256;
  if(typeof selected!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(selected))fail('select an exact membership record SHA-256');
  const linkBytes=originalSpeciesLinkBytes.slice(),allocationBytes=context.allocationBytes.slice(),zip=context.compositionPacketZip.slice();
  const expectedSpatial=canonical(context.bindingContext.spatial.artifact),expectedAnnual=context.bindingContext.annualBodyJson;
  const current=()=>{if(!isCurrent())fail('review request retired');};
  const transport=await decodeAtlasSettlementIndividualMembership(transportBytes);current();
  const decoded=await decodeAtlasSettlementSpeciesLink(linkBytes);current();
  const link=decoded.link,review=await reviewAtlasSettlementSpeciesLink(link,{...context,allocationBytes,compositionPacketZip:zip});current();
  if(review.status!=='current-supplied-context-only'||review.selectedCohortCount===null)fail('Species link is not current in the supplied context');
  const packet=await readSpeciesCompositionPacket(zip,{universeSeed:link.atlas.universeSeed,bodyAddress:link.atlas.bodyAddress,dateNs:BigInt(link.atlas.sampleNs)});current();
  const doc=transport.document,allocation=parse(allocationBytes),histories=doc.parentHistories;
  if(!same(histories.speciesCompositionLedger,allocation.speciesCompositionLedger)||!same(histories.residentAllocationLedger,allocation.residentAllocationLedger)||
    !same(histories.cohortLedger,allocation.ledger)||doc.parents.cohortRecordSha256!==link.parents.cohortAllocationRecordSha256)fail('current complete parent histories or exact cohort differ from the Species link');
  const originals:Record<string,Uint8Array>={},sources:JsonObject={},originalPins:JsonObject={};
  for(const role of roles){
    const encoded=closed(doc.originalSources[role],['encoding','sha256','byteLength','parts'],'lossless original source');
    const max=role==='spatial'?32*1024*1024:role==='speciesBundle'?4*1024*1024:16*1024*1024;
    const p=pin({sha256:encoded.sha256,byteLength:encoded.byteLength},max);
    if(encoded.encoding!=='utf8-json-text-parts'||!Array.isArray(encoded.parts)||!encoded.parts.length||encoded.parts.length>1024||
      encoded.parts.some((part:unknown)=>typeof part!=='string'||!part.length||part.length>32768||!wellFormed(part)))fail('invalid original UTF-8 parts');
    const bytes=new TextEncoder().encode(encoded.parts.join(''));
    if(bytes.length!==p.byteLength||await atlasSettlementSha256(bytes)!==p.sha256||!same(p,doc.inputOriginalBytes[role]))fail('original source bytes/length/pins differ');
    current();originals[role]=bytes;originalPins[role]=p;sources[role]=parse(bytes,max,role==='speciesBundle'?'bundle':'strict');
  }
  if(canonical(sources.spatial)!==expectedSpatial||canonical(sources.annualBody)!==expectedAnnual)fail('original spatial/annual sources differ from the current link context');
  for(const [role,path] of [['compositionSource','sources/civilization-observations.json'],['speciesBundle','sources/species-bundle.json']]){
    const exact=packet.sourceBytes.get(path!);
    if(!exact||exact.length!==originals[role!]!.length||exact.some((byte,index)=>byte!==originals[role!]![index]))fail('original composition/Species source differs from the separately retained composition ZIP');
  }
  // The complete bundle is reviewed independently, including individuals and
  // representations; membership never selects a representation or loads one.
  reviewCompositionSpeciesBundle(sources.speciesBundle);
  const result=await reviewSettlementIndividualMembershipLedger({...sources,originalSourcePins:originalPins,...histories,parents:doc.parents,ledger:doc.ledger});current();
  const row=result.active.find(entry=>entry.record.recordSha256===selected);
  if(!row)throw new TypeError('Atlas named cohort members: selected membership record is absent, replaced or stale');
  if(row.status!=='current-supplied-sources-only')fail('selected membership record is absent, replaced or stale');
  const record=row.record,{species,...destination}=record.target;
  if(!same(destination,link.destination)||!same(species,link.species)||record.observationKey!==link.observation.observationKey||
    record.parents.cohortRecordSha256!==link.parents.cohortAllocationRecordSha256||record.cohortCount!==review.selectedCohortCount)fail('selected record does not name this exact linked cohort');
  // Recompute every current canonical source pin, independently of record flags.
  for(const role of ['spatial','annualBody','compositionSource'] as const){
    const expected=await civilizationCanonicalPin(canonical(sources[role]),sources[role].schemaVersion);current();
    if(!same(expected,record.sources.canonicalParsed[role]))fail('canonical source differs from the selected record');
  }
  return freezeCanonical({status:'current-supplied-context-only',record,sampleNs:link.atlas.sampleNs,
    transportSha256:transport.sha256,linkSha256:decoded.originalSha256,sourceBytePins:originalPins,
    sourceBytesAuthenticated:false,physicalResidenceEstablished:false,completeMembershipEstablished:false,
    populationStateChanged:false,simulationStateChanged:false,representationSelected:false,providerReady:false});
}
