/** Atlas-owned identity link to one positive authored Civ cohort row. All
 * consumers reopen supplied bytes; no sibling runtime, population provider,
 * representation selection, surface query, storage or mutation is involved. */
import {YEAR_NS} from './world-time.ts';
import {decodeAtlasSettlementBinding,reviewAtlasSettlementBinding,ATLAS_SETTLEMENT_BINDING_VERSION,
  type AtlasSettlementBinding,type AtlasSettlementBindingContext,type AtlasSettlementBindingChecks} from './atlas-settlement-binding.ts';
import {ATLAS_SETTLEMENT_JSON_ENCODING,ATLAS_SETTLEMENT_JSON_LIMITS,copyAtlasSettlementJson,parseAtlasSettlementJson,
  atlasSettlementCanonicalJson,atlasSettlementCanonicalPin,atlasSettlementSha256,type AtlasSettlementJsonPin} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,reviewAtlasSettlementWorldVersions,
  reviewAtlasSettlementSurfaceEvidence} from './atlas-settlement-surface-evidence.ts';
import {civilizationCanonicalJson,civilizationCanonicalPin,type CivilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {parseCivilizationAuthoringEnvelopeJson,CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES} from './civilization-authoring-envelope.ts';
import {decodeCivilizationObservationExport,CIVILIZATION_OBSERVATION_IMPORT_LIMITS} from './civilization-observation-import.ts';
import {reviewCivilizationSpatialAttachment,CIVILIZATION_SPATIAL_LIMITS} from './civilization-spatial-observation-import.ts';
import {reviewCivilizationAllocationAttachment,CIVILIZATION_ALLOCATION_MAX_BYTES,CIVILIZATION_COHORT_REVIEW_VERSION} from './civilization-allocation-import.ts';
import {readSpeciesCompositionPacket,type SpeciesCompositionPacket} from './species-composition-import.ts';
import {compositionJson,SPECIES_COMPOSITION_LIMITS,sameCompositionJson} from './species-composition-bytes.ts';
import {readCivAdoptionLedger,matchCivAdoptionPacket} from './civ-species-adoption-import.ts';
import {reviewCompositionSpeciesBundle,type JsonObject} from './species-composition-sources.ts';

export const ATLAS_SETTLEMENT_SPECIES_LINK_VERSION='atlas-settlement-species-link-1';
export const ATLAS_SETTLEMENT_SPECIES_LINK_MEANING='exact-species-reference-for-one-positive-authored-cohort-at-a-bound-sample';
export const ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS=Object.freeze({bytes:ATLAS_SETTLEMENT_JSON_LIMITS.bytes,
  binding:ATLAS_SETTLEMENT_JSON_LIMITS.bytes,allocation:CIVILIZATION_ALLOCATION_MAX_BYTES,compositionZip:SPECIES_COMPOSITION_LIMITS.archive});
export const ATLAS_SETTLEMENT_SPECIES_LINK_CLAIMS=Object.freeze({sourceBytesAuthenticated:false,speciesPresenceEstablished:false,
  biologicalTruthVerified:false,settlementExistenceEstablished:false,historicalMembershipEstablished:false,continuityEstablished:false,
  populationEstablished:false,populationStateChanged:false,simulationStateChanged:false,physicalPlacementEstablished:false,
  representationSelected:false,providerReady:false});

export type AtlasSettlementSpeciesLinkBytePin=Readonly<{sha256:string;byteLength:number}>;
export type AtlasSettlementSpeciesLink=Readonly<{
  version:typeof ATLAS_SETTLEMENT_SPECIES_LINK_VERSION;scope:'authored-scenario';admission:'not-integrated';
  meaning:typeof ATLAS_SETTLEMENT_SPECIES_LINK_MEANING;decision:AtlasSettlementBinding['decision'];
  sources:{binding:AtlasSettlementJsonPin;allocation:CivilizationCanonicalPin;allocationOriginal:AtlasSettlementSpeciesLinkBytePin;
    compositionZip:AtlasSettlementSpeciesLinkBytePin;compositionProposal:AtlasSettlementSpeciesLinkBytePin;speciesBundle:AtlasSettlementSpeciesLinkBytePin;
    authoringEnvelopeOriginal:AtlasSettlementSpeciesLinkBytePin;civilizationOriginal:AtlasSettlementSpeciesLinkBytePin};
  parents:{residentAllocationRecordSha256:string;cohortAllocationRecordSha256:string;speciesCompositionRecordSha256:string};
  species:{id:string;revision:number};observation:AtlasSettlementBinding['observation'];destination:AtlasSettlementBinding['destination'];
  atlas:Pick<AtlasSettlementBinding['atlas'],'universeSeed'|'bodyAddress'|'originNs'|'sampleNs'>;
  claims:typeof ATLAS_SETTLEMENT_SPECIES_LINK_CLAIMS;
}>;
export type AtlasSettlementSpeciesLinkAuthoring=Pick<AtlasSettlementSpeciesLink,'decision'|'species'>;
export type AtlasSettlementSpeciesLinkContext={
  bindingBytes:Uint8Array;allocationBytes:Uint8Array;compositionPacketZip:Uint8Array;
  /** The independently retained current context, not embedded in the link.
   * Complete annual/spatial declarations are revalidated. Original allocation
   * bytes are mandatory because its attachment retains only their hash/length. */
  bindingContext:AtlasSettlementBindingContext;
};
export type AtlasSettlementSpeciesLinkChecks=Readonly<{
  binding:'current-supplied-context-only'|'not-current';sources:'exact-supplied-source-pins'|'stale-source-pins';
  parents:'current-supplied-parents-only'|'missing-or-stale-parent';composition:'exact-adopted-packet'|'composition-mismatch';
  species:'exact-applicable-revision'|'missing-or-inapplicable-revision';destination:'exact-bound-settlement'|'destination-mismatch';
  atlasContext:'exact-bound-context'|'atlas-context-mismatch';date:'exact-sample'|'other-date';
  positiveAssignment:'positive-exact-authored-row'|'missing-positive-assignment';
}>;
export type AtlasSettlementSpeciesLinkReview=Readonly<{
  status:'current-supplied-context-only'|'not-current';link:AtlasSettlementSpeciesLink;canonicalPin:AtlasSettlementJsonPin;
  checks:AtlasSettlementSpeciesLinkChecks;bindingChecks:AtlasSettlementBindingChecks;
  /** Recomputed from the selected current cohort only; never serialized in the
   * link, accepted population state, an individual count or presence evidence. */
  selectedCohortCount:string|null;admission:'not-integrated';closure:'listed-json-documents-only';
  providerReady:false;populationEstablished:false;simulationStateChanged:false;representationSelected:false;
}>;

const fail=(message:string):never=>{throw new TypeError(`Atlas settlement species link: ${message}`);};
const same=(a:unknown,b:unknown)=>atlasSettlementCanonicalJson(a)===atlasSettlementCanonicalJson(b);
const civSame=(a:unknown,b:unknown)=>civilizationCanonicalJson(a)===civilizationCanonicalJson(b);
function closed(value:unknown,keys:readonly string[],label:string):JsonObject {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`missing/extra fields in ${label}`);
  return value as JsonObject;
}
function text(value:unknown,label:string,max=4096):void {if(typeof value!=='string'||!value.trim()||value.length>max)fail(`invalid ${label}`);}
function digest(value:unknown):void {if(typeof value!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(value))fail('invalid SHA-256');}
function bytePin(value:unknown,maximum:number):void {
  const p=closed(value,['sha256','byteLength'],'original-byte pin');digest(p.sha256);
  if(!Number.isSafeInteger(p.byteLength)||p.byteLength<1||p.byteLength>maximum)fail('invalid original-byte length');
}
function decision(value:unknown):void {
  const d=closed(value,['id','author','rationale'],'author decision');text(d.id,'decision ID',256);text(d.author,'author',256);text(d.rationale,'rationale');
}
function speciesRef(value:unknown):void {
  const s=closed(value,['id','revision'],'exact Species reference');
  if(typeof s.id!=='string'||!/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/.test(s.id)||!Number.isSafeInteger(s.revision)||s.revision<1||Object.is(s.revision,-0))fail('invalid exact Species reference');
}
function sourcePin(value:unknown,version:string,encoding:string,maximum:number):void {
  const p=closed(value,['schemaVersion','encoding','sha256','byteLength'],'canonical source pin');
  if(p.schemaVersion!==version||p.encoding!==encoding)fail('unsupported canonical source pin');
  bytePin({sha256:p.sha256,byteLength:p.byteLength},maximum);
}

/** Closed structural validation only. No count or effect field is extensible. */
export function validateAtlasSettlementSpeciesLink(value:unknown):AtlasSettlementSpeciesLink {
  const link=closed(copyAtlasSettlementJson(value),['version','scope','admission','meaning','decision','sources','parents','species','observation','destination','atlas','claims'],'link');
  if(link.version!==ATLAS_SETTLEMENT_SPECIES_LINK_VERSION||link.scope!=='authored-scenario'||link.admission!=='not-integrated'||link.meaning!==ATLAS_SETTLEMENT_SPECIES_LINK_MEANING)fail('unsupported version/scope/admission/meaning');
  decision(link.decision);speciesRef(link.species);
  const sources=closed(link.sources,['binding','allocation','allocationOriginal','compositionZip','compositionProposal','speciesBundle','authoringEnvelopeOriginal','civilizationOriginal'],'source pins');
  sourcePin(sources.binding,ATLAS_SETTLEMENT_BINDING_VERSION,ATLAS_SETTLEMENT_JSON_ENCODING,ATLAS_SETTLEMENT_JSON_LIMITS.bytes);
  sourcePin(sources.allocation,CIVILIZATION_COHORT_REVIEW_VERSION,'civ-canonical-json-utf8-no-newline',CIVILIZATION_ALLOCATION_MAX_BYTES);
  for(const [key,max] of [['allocationOriginal',CIVILIZATION_ALLOCATION_MAX_BYTES],['compositionZip',SPECIES_COMPOSITION_LIMITS.archive],
    ['compositionProposal',SPECIES_COMPOSITION_LIMITS.proposal],['speciesBundle',SPECIES_COMPOSITION_LIMITS.species],
    ['authoringEnvelopeOriginal',SPECIES_COMPOSITION_LIMITS.atlas],['civilizationOriginal',SPECIES_COMPOSITION_LIMITS.civilization]] as const)bytePin(sources[key],max);
  const parents=closed(link.parents,['residentAllocationRecordSha256','cohortAllocationRecordSha256','speciesCompositionRecordSha256'],'exact parent digests');Object.values(parents).forEach(digest);
  const o=closed(link.observation,['observationKey','labBody','year','sourceTick','arcId','lineageId'],'exact observation');digest(o.observationKey);
  text(o.labBody,'Lab body',128);text(o.arcId,'arc ID');text(o.lineageId,'lineage ID');
  if(!Number.isSafeInteger(o.year)||Object.is(o.year,-0)||o.year<0||o.year>2_000_000||typeof o.sourceTick!=='string'||!/^(0|-?[1-9][0-9]{0,15})(?![\s\S])/.test(o.sourceTick))fail('invalid exact observation year/tick');
  const d=closed(link.destination,['kind','regionId','cellId','siteId','settlementId'],'settlement destination');
  if(d.kind!=='settlement'||typeof d.settlementId!=='string'||!/^settlement:[A-Za-z0-9._:-]+(?![\s\S])/.test(d.settlementId)||d.settlementId.length>256)fail('explicit settlement required');
  for(const key of ['regionId','cellId','siteId'])text(d[key],key);
  const atlas=closed(link.atlas,['universeSeed','bodyAddress','originNs','sampleNs'],'exact Atlas sample');text(atlas.universeSeed,'universe seed');
  reviewAtlasSettlementBodyAddress(atlas.bodyAddress);reviewAtlasSettlementDate(atlas.originNs);reviewAtlasSettlementDate(atlas.sampleNs);
  if(BigInt(atlas.originNs)+BigInt(o.year)*YEAR_NS!==BigInt(atlas.sampleNs))fail('sample must equal originNs + exact year * YEAR_NS');
  if(!same(link.claims,ATLAS_SETTLEMENT_SPECIES_LINK_CLAIMS))fail('unsupported claims or effects');
  atlasSettlementCanonicalJson(link);return freezeAtlasSettlementData(link) as AtlasSettlementSpeciesLink;
}

/** Preserve exact transport identity separately from canonical parsed identity. */
export async function decodeAtlasSettlementSpeciesLink(bytes:Uint8Array):Promise<Readonly<{
  link:AtlasSettlementSpeciesLink;originalBytes:Uint8Array;originalSha256:string;canonicalJson:string;canonicalPin:AtlasSettlementJsonPin;
}>> {
  const originalBytes=byteSnapshot(bytes,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.bytes,'link');
  const link=validateAtlasSettlementSpeciesLink(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)));
  const [originalSha256,canonicalPin]=await Promise.all([atlasSettlementSha256(originalBytes),atlasSettlementCanonicalPin(link,ATLAS_SETTLEMENT_SPECIES_LINK_VERSION)]);
  return Object.freeze({link,originalBytes,originalSha256,canonicalJson:atlasSettlementCanonicalJson(link),canonicalPin});
}

function byteSnapshot(value:Uint8Array,maximum:number,label:string):Uint8Array {
  if(!(value instanceof Uint8Array)||!value.length||value.length>maximum)fail(`${label} bytes absent or exceed their budget`);return value.slice();
}
function canonicalBytes(value:unknown,maximum:number,label:string):Uint8Array {
  const bytes=new TextEncoder().encode(civilizationCanonicalJson(value));
  if(!bytes.length||bytes.length>maximum)fail(`${label} canonical bytes exceed budget`);return bytes;
}
async function originalPin(bytes:Uint8Array):Promise<AtlasSettlementSpeciesLinkBytePin> {return {sha256:await atlasSettlementSha256(bytes),byteLength:bytes.length};}
function packetSource(packet:SpeciesCompositionPacket,path:string):Uint8Array {
  const bytes=packet.sourceBytes.get(path);if(!bytes)fail(`composition source missing: ${path}`);return bytes!;
}
const bindingAtlas=(binding:AtlasSettlementBinding)=>({universeSeed:binding.atlas.universeSeed,bodyAddress:binding.atlas.bodyAddress,
  originNs:binding.atlas.originNs,sampleNs:binding.atlas.sampleNs});

/** All mutable arrays/declarations are detached before the first asynchronous
 * digest. Invalid current source context throws; valid but differing saved
 * links receive a noncurrent review with separate checks. */
async function prepare(context:AtlasSettlementSpeciesLinkContext) {
  const bindingBytes=byteSnapshot(context.bindingBytes,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.binding,'binding');
  const allocationBytes=byteSnapshot(context.allocationBytes,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.allocation,'allocation');
  const compositionZip=byteSnapshot(context.compositionPacketZip,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.compositionZip,'composition packet');
  const supplied=context.bindingContext;
  const authoringBytes=canonicalBytes(supplied.authoring.envelope,CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES,'authoring envelope');
  const spatialBytes=canonicalBytes(supplied.spatial.artifact,CIVILIZATION_SPATIAL_LIMITS.bytes,'complete spatial source');
  const expectedAllocation=canonicalBytes(supplied.allocation.document,CIVILIZATION_ALLOCATION_MAX_BYTES,'complete allocation');
  const expectedOriginal=copyAtlasSettlementJson({sha256:supplied.allocation.sha256,byteLength:supplied.allocation.sourceBytes});
  const expectedSpatial=copyAtlasSettlementJson(supplied.spatial.canonicalPin),expectedAnnual=copyAtlasSettlementJson(supplied.spatial.annualBodyPin);
  const annualBodyJson=supplied.annualBodyJson;
  if(typeof annualBodyJson!=='string'||new TextEncoder().encode(annualBodyJson).length>CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes)fail('annual body exceeds budget');
  const versions=copyAtlasSettlementJson(supplied.versions);reviewAtlasSettlementWorldVersions(versions);
  const current={universeSeed:supplied.universeSeed,bodyAddress:supplied.bodyAddress,dateNs:supplied.dateNs,versions};
  text(current.universeSeed,'current universe seed');reviewAtlasSettlementBodyAddress(current.bodyAddress);reviewAtlasSettlementDate(current.dateNs);
  const evidence=supplied.surfaceEvidence?reviewAtlasSettlementSurfaceEvidence(supplied.surfaceEvidence):null;
  const placeVersions=supplied.placeVersions?JSON.parse(atlasSettlementCanonicalJson(supplied.placeVersions)):undefined;
  const authoring=parseCivilizationAuthoringEnvelopeJson(new TextDecoder('utf-8',{fatal:true}).decode(authoringBytes));
  const observations=decodeCivilizationObservationExport(annualBodyJson,authoring.envelope.binding.labBody);
  if(observations.canonicalBodyJson!==annualBodyJson)fail('current annual body must be complete canonical body-v2 JSON');
  const annualPin=await civilizationCanonicalPin(annualBodyJson,observations.artifact.schemaVersion);
  const spatial=await reviewCivilizationSpatialAttachment(spatialBytes,observations,annualPin);
  if(!same(spatial.canonicalPin,expectedSpatial)||!same(annualPin,expectedAnnual))fail('current spatial/annual canonical pins differ from fresh review');
  const [decoded,allocation,packet]=await Promise.all([
    decodeAtlasSettlementBinding(bindingBytes),reviewCivilizationAllocationAttachment(allocationBytes,spatial,annualBodyJson),
    readSpeciesCompositionPacket(compositionZip,{universeSeed:current.universeSeed,bodyAddress:current.bodyAddress,dateNs:BigInt(current.dateNs)}),
  ]);
  if(!same({sha256:allocation.sha256,byteLength:allocation.sourceBytes},expectedOriginal)||
    civilizationCanonicalJson(allocation.document)!==new TextDecoder().decode(expectedAllocation))fail('allocation bytes differ from the independently retained current attachment');
  if(allocation.document.version!==CIVILIZATION_COHORT_REVIEW_VERSION)fail('complete cohort review envelope is required');
  const bindingReview=await reviewAtlasSettlementBinding(decoded.binding,{...current,authoring,spatial,allocation,annualBodyJson,surfaceEvidence:evidence,placeVersions});
  const doc=allocation.document,binding=decoded.binding;
  const cohort=allocation.cohorts.find(row=>row.record.recordSha256===binding.parents.cohortAllocationRecordSha256);
  const resident=allocation.residents.find(row=>row.record.recordSha256===binding.parents.residentAllocationRecordSha256);
  const adoptionHistory=await readCivAdoptionLedger(canonicalBytes(doc.speciesCompositionLedger,CIVILIZATION_ALLOCATION_MAX_BYTES,'complete adoption history'));
  const adoption=cohort?adoptionHistory.active.find(row=>row.recordSha256===cohort.record.parents.speciesComposition.recordSha256):undefined;
  const parentsCurrent=!!resident&&resident.status==='current-supplied-sources-only'&&!!cohort&&cohort.status==='current-supplied-sources-only'&&!!adoption&&
    civSame(cohort.record.parents.residentAllocation,resident.record)&&civSame(cohort.record.parents.speciesComposition,adoption)&&
    cohort.record.observationKey===binding.observation.observationKey;
  const speciesBytes=packetSource(packet,'sources/species-bundle.json'),envelopeBytes=packetSource(packet,'sources/atlas-envelope.json'),civBytes=packetSource(packet,'sources/civilization-observations.json');
  const bundle=reviewCompositionSpeciesBundle(compositionJson(speciesBytes,SPECIES_COMPOSITION_LIMITS.species,64,200000));
  const packetEnvelope=compositionJson(envelopeBytes,SPECIES_COMPOSITION_LIMITS.atlas,64,200000);
  const packetCiv=compositionJson(civBytes,SPECIES_COMPOSITION_LIMITS.civilization,32,500000);
  const compositionMatches=!!adoption&&matchCivAdoptionPacket(adoption,packet)&&sameCompositionJson(packetEnvelope,authoring.envelope)&&
    sameCompositionJson(packetCiv,doc.compositionSource);
  const [allocationPin,compositionZipPin,compositionProposal,speciesBundle,authoringEnvelopeOriginal,civilizationOriginal]=await Promise.all([
    civilizationCanonicalPin(civilizationCanonicalJson(doc),doc.version),originalPin(compositionZip),originalPin(packet.originalProposal),
    originalPin(speciesBytes),originalPin(envelopeBytes),originalPin(civBytes),
  ]);
  const sources:AtlasSettlementSpeciesLink['sources']={binding:decoded.canonicalPin,allocation:allocationPin,
    allocationOriginal:{sha256:allocation.sha256,byteLength:allocation.sourceBytes},compositionZip:compositionZipPin,
    compositionProposal,speciesBundle,authoringEnvelopeOriginal,civilizationOriginal};
  return {binding,bindingReview,packet,bundle,cohort,resident,adoption,parentsCurrent,compositionMatches,sources,current};
}
type Prepared=Awaited<ReturnType<typeof prepare>>;

async function reviewPrepared(link:AtlasSettlementSpeciesLink,p:Prepared):Promise<AtlasSettlementSpeciesLinkReview> {
  const {binding,packet,cohort}=p,d=link.destination;
  const parentMatches=p.parentsCurrent&&link.parents.residentAllocationRecordSha256===p.resident!.record.recordSha256&&
    link.parents.cohortAllocationRecordSha256===cohort!.record.recordSha256&&link.parents.speciesCompositionRecordSha256===p.adoption!.recordSha256;
  const destination=cohort?.record.destinations.find((entry:JsonObject)=>entry.kind==='settlement'&&entry.regionId===d.regionId&&
    entry.cellId===d.cellId&&entry.siteId===d.siteId&&entry.settlementId===d.settlementId);
  const assignment=destination?.assignments.find((entry:JsonObject)=>same(entry.species,link.species));
  const positive=!!assignment&&BigInt(assignment.count)>0n;
  const definition=p.bundle.species.find((entry:JsonObject)=>entry.id===link.species.id&&entry.revision===link.species.revision);
  const ns=BigInt(binding.atlas.sampleNs);
  const applicable=!!definition&&ns>=BigInt(definition.temporal.validFromNs)&&
    (definition.temporal.validUntilNs===null||ns<BigInt(definition.temporal.validUntilNs));
  const packetTarget=packet.proposal.civilization,instant=packet.proposal.temporal,o=binding.observation;
  const exactPacketSample=packetTarget.body===o.labBody&&packetTarget.arcId===o.arcId&&packetTarget.lineageId===o.lineageId&&
    instant.sampleYear===o.year&&instant.sourceTick===o.sourceTick&&instant.effectiveNs===binding.atlas.sampleNs&&packet.effectiveNs===ns;
  const exactDate=link.atlas.sampleNs===p.current.dateNs&&link.atlas.sampleNs===binding.atlas.sampleNs&&exactPacketSample;
  const checks:AtlasSettlementSpeciesLinkChecks={binding:p.bindingReview.status,
    sources:same(link.sources,p.sources)?'exact-supplied-source-pins':'stale-source-pins',
    parents:parentMatches?'current-supplied-parents-only':'missing-or-stale-parent',
    composition:p.compositionMatches&&exactPacketSample?'exact-adopted-packet':'composition-mismatch',
    species:applicable?'exact-applicable-revision':'missing-or-inapplicable-revision',
    destination:!!destination&&same(link.destination,binding.destination)&&same(link.observation,binding.observation)?'exact-bound-settlement':'destination-mismatch',
    atlasContext:same(link.atlas,bindingAtlas(binding))&&link.atlas.universeSeed===p.current.universeSeed&&link.atlas.bodyAddress===p.current.bodyAddress?'exact-bound-context':'atlas-context-mismatch',
    date:exactDate?'exact-sample':'other-date',positiveAssignment:positive?'positive-exact-authored-row':'missing-positive-assignment'};
  const current=checks.binding==='current-supplied-context-only'&&checks.sources==='exact-supplied-source-pins'&&
    checks.parents==='current-supplied-parents-only'&&checks.composition==='exact-adopted-packet'&&checks.species==='exact-applicable-revision'&&
    checks.destination==='exact-bound-settlement'&&checks.atlasContext==='exact-bound-context'&&checks.date==='exact-sample'&&positive;
  return freezeAtlasSettlementData({status:current?'current-supplied-context-only':'not-current',link,
    canonicalPin:await atlasSettlementCanonicalPin(link,ATLAS_SETTLEMENT_SPECIES_LINK_VERSION),checks,bindingChecks:p.bindingReview.checks,
    selectedCohortCount:current?assignment.count:null,admission:'not-integrated',closure:'listed-json-documents-only',
    providerReady:false,populationEstablished:false,simulationStateChanged:false,representationSelected:false} as AtlasSettlementSpeciesLinkReview);
}

/** Never trust cached status, counts, receipts or adopted snapshots. Original
 * JSON/ZIP bytes and complete supplied parent histories are reviewed afresh. */
export async function reviewAtlasSettlementSpeciesLink(value:unknown,context:AtlasSettlementSpeciesLinkContext):Promise<AtlasSettlementSpeciesLinkReview> {
  const link=validateAtlasSettlementSpeciesLink(value);return reviewPrepared(link,await prepare(context));
}

/** Derive every source/parent/target field; the caller authors only an exact
 * Species reference and decision. The same contextual reviewer gates return. */
export async function createAtlasSettlementSpeciesLink(input:AtlasSettlementSpeciesLinkAuthoring,context:AtlasSettlementSpeciesLinkContext):Promise<AtlasSettlementSpeciesLink> {
  const choice=closed(copyAtlasSettlementJson(input),['decision','species'],'authoring input');decision(choice.decision);speciesRef(choice.species);
  const p=await prepare(context);
  if(!p.parentsCurrent)fail('a current bound cohort and exact active parents are required');
  const resident=p.resident,cohort=p.cohort,adoption=p.adoption;
  if(!resident||!cohort||!adoption)throw new TypeError('Atlas settlement Species link: a current bound cohort and exact active parents are required');
  const link=validateAtlasSettlementSpeciesLink({version:ATLAS_SETTLEMENT_SPECIES_LINK_VERSION,scope:'authored-scenario',admission:'not-integrated',
    meaning:ATLAS_SETTLEMENT_SPECIES_LINK_MEANING,decision:choice.decision,species:choice.species,sources:p.sources,
    parents:{residentAllocationRecordSha256:resident.record.recordSha256,cohortAllocationRecordSha256:cohort.record.recordSha256,
      speciesCompositionRecordSha256:adoption.recordSha256},observation:p.binding.observation,destination:p.binding.destination,
    atlas:bindingAtlas(p.binding),claims:ATLAS_SETTLEMENT_SPECIES_LINK_CLAIMS});
  const review=await reviewPrepared(link,p);
  if(review.status!=='current-supplied-context-only')fail(`not current: ${atlasSettlementCanonicalJson(review.checks)}`);
  return review.link;
}
