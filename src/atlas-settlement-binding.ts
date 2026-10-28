/** First Atlas settlement binding contract: an authored point at one exact
 * observation, never a population provider, construction or suitability claim.
 * Review consumes already reviewed, complete Civ/Atlas inputs; no runtime
 * generation, mutation, storage, filesystem or browser dependencies. */
import type {WorldVersions} from './address.ts';
import type {PlaceVersions} from './place-query.ts';
import type {CivilizationAuthoringReview} from './civilization-authoring-envelope.ts';
import type {CivilizationAllocationAttachment} from './civilization-allocation-import.ts';
import type {CivilizationSpatialAttachment,SpatialThreshold} from './civilization-spatial-observation-import.ts';
import {YEAR_NS} from './world-time.ts';
import {civilizationCanonicalJson,civilizationCanonicalPin,type CivilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {ATLAS_SETTLEMENT_JSON_ENCODING,ATLAS_SETTLEMENT_JSON_LIMITS,copyAtlasSettlementJson,parseAtlasSettlementJson,
  atlasSettlementCanonicalJson,atlasSettlementCanonicalPin,atlasSettlementSha256,type AtlasSettlementJsonPin} from './atlas-settlement-binding-json.ts';
import {ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION,reviewAtlasSettlementSurfaceEvidence,reviewAtlasSettlementDate,
  reviewAtlasSettlementDirection,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementWorldVersions,freezeAtlasSettlementData,
  type AtlasSettlementDirection,type AtlasSettlementSurfaceEvidence} from './atlas-settlement-surface-evidence.ts';

export const ATLAS_SETTLEMENT_BINDING_VERSION='atlas-settlement-binding-1';
export const ATLAS_SETTLEMENT_BINDING_MEANING='authored-point-for-one-exact-settlement-observation';
export const ATLAS_SETTLEMENT_BINDING_CLAIMS=Object.freeze({populationEstablished:false,settlementExistenceEstablished:false,
  constructionEstablished:false,suitabilityEstablished:false,simulationStateChanged:false,sourceBytesAuthenticated:false});

export type AtlasSettlementBinding=Readonly<{
  version:typeof ATLAS_SETTLEMENT_BINDING_VERSION;scope:'authored-scenario';meaning:typeof ATLAS_SETTLEMENT_BINDING_MEANING;
  decision:{id:string;author:string;rationale:string};
  /** Parsed-artifact pins and the exact original allocation attachment identity.
   * Byte and parsed hashes establish consistency only, never authentication. */
  sources:{authoringEnvelope:CivilizationCanonicalPin;annualBody:CivilizationCanonicalPin;spatial:CivilizationCanonicalPin;allocation:CivilizationCanonicalPin;
    allocationOriginal:{sha256:string;byteLength:number}};
  parents:{residentAllocationRecordSha256:string;cohortAllocationRecordSha256:string|null};
  observation:{observationKey:string;labBody:string;year:number;sourceTick:string;arcId:string;lineageId:string};
  destination:{kind:'settlement';regionId:string;cellId:string;siteId:string;settlementId:string};
  /** Copied boundary context only. Neither townId nor placementToken identifies
   * the authored settlement or contributes to the authored direction. */
  thresholdContext:SpatialThreshold;
  atlas:{universeSeed:string;bodyAddress:string;originNs:string;sampleNs:string;versions:WorldVersions};
  point:{frame:'atlas-body-fixed-y-up-spherical-1';direction:AtlasSettlementDirection;verticalReference:'ground-surface';heightOffsetM:0};
  surfaceEvidence:null|{pin:AtlasSettlementJsonPin;snapshot:AtlasSettlementSurfaceEvidence};
  claims:typeof ATLAS_SETTLEMENT_BINDING_CLAIMS;
}>;

export type AtlasSettlementBindingContext={
  /** Caller must first use the existing complete source/allocation reviewers. */
  authoring:CivilizationAuthoringReview;spatial:CivilizationSpatialAttachment;allocation:CivilizationAllocationAttachment;
  annualBodyJson:string;
  universeSeed:string;bodyAddress:string;dateNs:string;versions:WorldVersions;
  /** Independently generated query result; an embedded snapshot is insufficient
   * to authenticate its own physical claims. No query is run by this reviewer. */
  surfaceEvidence?:AtlasSettlementSurfaceEvidence|null;placeVersions?:PlaceVersions;
};
export type AtlasSettlementBindingAuthoring={
  decision:AtlasSettlementBinding['decision'];
  parents:AtlasSettlementBinding['parents'];
  destination:AtlasSettlementBinding['destination'];
  direction:AtlasSettlementDirection;
};
export type AtlasSettlementBindingChecks=Readonly<{
  sources:'current-supplied-sources-only'|'stale-source-context';
  parents:'current-supplied-parents-only'|'stale-parent'|'missing-parent';
  destination:'exact-settlement'|'destination-mismatch';threshold:'exact-boundary-context'|'threshold-context-mismatch';
  atlasContext:'exact-authored-context'|'atlas-context-mismatch';date:'exact-sample'|'other-date';
  versions:'current-supplied-versions-only'|'stale-model-versions'|'place-versions-not-supplied';
  evidence:'not-requested'|'not-supplied'|'evidence-mismatch'|'matches-supplied-query-only';
}>;
export type AtlasSettlementBindingReview=Readonly<{
  status:'current-supplied-context-only'|'not-current';binding:AtlasSettlementBinding;
  canonicalPin:AtlasSettlementJsonPin;evidencePin:AtlasSettlementJsonPin|null;checks:AtlasSettlementBindingChecks;
  providerReady:false;populationEstablished:false;constructionEstablished:false;suitabilityEstablished:false;
}>;

type Row=Record<string,any>;
const fail=(message:string):never=>{throw new TypeError(`Atlas settlement binding: ${message}`);};
const same=(a:unknown,b:unknown)=>atlasSettlementCanonicalJson(a)===atlasSettlementCanonicalJson(b);
// Full Civ artifacts can exceed the point/evidence codec's 1 MiB budget.
const civSame=(a:unknown,b:unknown)=>civilizationCanonicalJson(a)===civilizationCanonicalJson(b);
function closed(value:unknown,keys:readonly string[],label:string):Row {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`missing/extra fields in ${label}`);
  return value as Row;
}
function text(value:unknown,label:string,max=4096):string {
  if(typeof value!=='string'||!value.trim()||value.length>max)fail(`invalid ${label}`);return value as string;
}
function hash(value:unknown,label:string):void {if(typeof value!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(value))fail(`invalid ${label}`);}
function tick(value:unknown,label:string):void {if(typeof value!=='string'||!/^(0|-?[1-9][0-9]{0,15})(?![\s\S])/.test(value))fail(`invalid ${label}`);}
function count(value:unknown,label:string):void {if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,4095})(?![\s\S])/.test(value))fail(`invalid ${label}`);}
function pin(value:unknown,versions:readonly string[],encoding:string,max:number,label:string):void {
  const row=closed(value,['schemaVersion','encoding','sha256','byteLength'],label);
  if(!versions.includes(row.schemaVersion)||row.encoding!==encoding)fail(`unsupported ${label}`);
  hash(row.sha256,`${label} digest`);
  if(!Number.isSafeInteger(row.byteLength)||row.byteLength<1||row.byteLength>max)fail(`invalid ${label} byte length`);
}
function threshold(value:unknown):void {
  const row=closed(value,['boundaryTick','historyAvailableFromTick','boundaryPopulation','threshold','status','episode'],'threshold context');
  tick(row.boundaryTick,'boundary tick');tick(row.historyAvailableFromTick,'available history tick');count(row.boundaryPopulation,'boundary population');
  if(row.threshold!=='1000'||!['active','inactive'].includes(row.status))fail('unsupported threshold declaration');
  if(row.episode!==null){
    const episode=closed(row.episode,['leftCensored','firstObservedActiveTick','foundingTick','townId'],'threshold episode');
    if(typeof episode.leftCensored!=='boolean')fail('invalid left-censored declaration');tick(episode.firstObservedActiveTick,'first observed tick');
    if(episode.foundingTick!==null)tick(episode.foundingTick,'founding tick');if(episode.townId!==null)hash(episode.townId,'threshold town digest');
  }
}

/** Closed structural review. Source joins, active parents, physical evidence and
 * model freshness require reviewAtlasSettlementBinding with independent inputs. */
export function validateAtlasSettlementBinding(value:unknown):AtlasSettlementBinding {
  const root=closed(copyAtlasSettlementJson(value),['version','scope','meaning','decision','sources','parents','observation','destination',
    'thresholdContext','atlas','point','surfaceEvidence','claims'],'binding');
  if(root.version!==ATLAS_SETTLEMENT_BINDING_VERSION||root.scope!=='authored-scenario'||root.meaning!==ATLAS_SETTLEMENT_BINDING_MEANING)fail('unsupported version/scope/meaning');
  const decision=closed(root.decision,['id','author','rationale'],'decision');
  text(decision.id,'decision ID',256);text(decision.author,'author declaration',256);text(decision.rationale,'rationale');
  const sources=closed(root.sources,['authoringEnvelope','annualBody','spatial','allocation','allocationOriginal'],'source pins'),encoding='civ-canonical-json-utf8-no-newline';
  pin(sources.authoringEnvelope,['atlas-civilization-authoring-envelope-1'],encoding,1024*1024,'authoring envelope pin');
  pin(sources.annualBody,['civ-lab-annual-body-observations-2'],encoding,16*1024*1024,'annual body pin');
  pin(sources.spatial,['civ-lab-annual-spatial-observations-1'],encoding,32*1024*1024,'spatial pin');
  pin(sources.allocation,['civ-settlement-resident-allocation-ledger-1','atlas-settlement-cohort-review-input-1'],encoding,32*1024*1024,'complete allocation pin');
  const allocationOriginal=closed(sources.allocationOriginal,['sha256','byteLength'],'original allocation attachment pin');
  hash(allocationOriginal.sha256,'original allocation attachment digest');
  if(!Number.isSafeInteger(allocationOriginal.byteLength)||allocationOriginal.byteLength<1||allocationOriginal.byteLength>32*1024*1024)fail('invalid original allocation attachment byte length');
  const parents=closed(root.parents,['residentAllocationRecordSha256','cohortAllocationRecordSha256'],'parents');
  hash(parents.residentAllocationRecordSha256,'resident record digest');if(parents.cohortAllocationRecordSha256!==null)hash(parents.cohortAllocationRecordSha256,'cohort record digest');
  const observation=closed(root.observation,['observationKey','labBody','year','sourceTick','arcId','lineageId'],'observation');
  hash(observation.observationKey,'observation key');text(observation.labBody,'Lab body',128);tick(observation.sourceTick,'source tick');
  text(observation.arcId,'arc ID');text(observation.lineageId,'lineage ID');
  if(!Number.isSafeInteger(observation.year)||observation.year<0||observation.year>2_000_000)fail('sample year must be in 0..2000000');
  const destination=closed(root.destination,['kind','regionId','cellId','siteId','settlementId'],'destination');
  if(destination.kind!=='settlement')fail('only explicit settlements can be bound');
  for(const key of ['regionId','cellId','siteId','settlementId'])text(destination[key],key);
  if(!/^settlement:[A-Za-z0-9._:-]+(?![\s\S])/.test(destination.settlementId)||destination.settlementId.length>256)fail('explicit settlement: ID required');
  threshold(root.thresholdContext);
  const atlas=closed(root.atlas,['universeSeed','bodyAddress','originNs','sampleNs','versions'],'Atlas context');
  text(atlas.universeSeed,'universe seed');reviewAtlasSettlementBodyAddress(atlas.bodyAddress);reviewAtlasSettlementDate(atlas.originNs);reviewAtlasSettlementDate(atlas.sampleNs);
  reviewAtlasSettlementWorldVersions(atlas.versions);
  if(BigInt(atlas.originNs)+BigInt(observation.year)*YEAR_NS!==BigInt(atlas.sampleNs))fail('sampleNs must equal originNs + exact sample year');
  const point=closed(root.point,['frame','direction','verticalReference','heightOffsetM'],'point');
  if(point.frame!=='atlas-body-fixed-y-up-spherical-1'||point.verticalReference!=='ground-surface'||point.heightOffsetM!==0)fail('versioned body-fixed frame at zero offset from ground surface required');
  reviewAtlasSettlementDirection(point.direction);
  if(root.surfaceEvidence!==null){
    const evidence=closed(root.surfaceEvidence,['pin','snapshot'],'surface evidence');
    pin(evidence.pin,[ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION],ATLAS_SETTLEMENT_JSON_ENCODING,ATLAS_SETTLEMENT_JSON_LIMITS.bytes,'surface evidence pin');
    evidence.snapshot=reviewAtlasSettlementSurfaceEvidence(evidence.snapshot);
    if(evidence.snapshot.universeSeed!==atlas.universeSeed||evidence.snapshot.bodyAddress!==atlas.bodyAddress||evidence.snapshot.sampleNs!==atlas.sampleNs||
      !same(evidence.snapshot.direction,point.direction)||!same(evidence.snapshot.versions.world,atlas.versions))fail('embedded evidence differs from the exact authored point/context');
  }
  if(!same(root.claims,ATLAS_SETTLEMENT_BINDING_CLAIMS))fail('unsupported verification/effect claims');
  atlasSettlementCanonicalJson(root);return freezeAtlasSettlementData(root) as AtlasSettlementBinding;
}

/** Decode a bounded UTF-8 transport and retain its exact original bytes in a
 * separate field. Original byte SHA and canonical parsed pin are distinct. */
export async function decodeAtlasSettlementBinding(bytes:Uint8Array):Promise<Readonly<{
  binding:AtlasSettlementBinding;originalBytes:Uint8Array;originalSha256:string;canonicalJson:string;canonicalPin:AtlasSettlementJsonPin;
}>> {
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)fail('source must be 1 byte..1 MiB');
  const originalBytes=bytes.slice();
  // Reject a UTF-8 BOM instead of silently dropping it from parsed identity.
  const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes);
  const binding=validateAtlasSettlementBinding(parseAtlasSettlementJson(source));
  const originalSha256=await atlasSettlementSha256(originalBytes);
  const canonicalPin=await atlasSettlementCanonicalPin(binding,ATLAS_SETTLEMENT_BINDING_VERSION);
  return Object.freeze({binding,originalBytes,originalSha256,canonicalJson:atlasSettlementCanonicalJson(binding),canonicalPin});
}

function sourceObservation(spatial:Row,resident:Row):Row|null {
  const source=spatial.artifact,o=resident.observation;
  const row=source.observations.find((row:Row)=>row.year===o.year);
  const arc=row?.arcs.find((arc:Row)=>arc.id===o.arc.id&&arc.lineageId===o.arc.lineageId);
  if(!row||!arc||source.body!==o.body||!civSame(source.provenance,o.provenance)||row.sourceTick!==o.sourceTick)return null;
  const scopes=Object.fromEntries(Object.entries(source).filter(([key])=>key.endsWith('Scope')));
  return {body:source.body,provenance:source.provenance,interval:source.interval,policies:source.policies,scopes,
    year:row.year,sourceTick:row.sourceTick,annualOffset:row.annualOffset,annualOutcome:row.annualOutcome,status:row.status,
    population:row.population,era:row.era,civilisationEventIds:row.civilisationEventIds,eventIds:row.eventIds,arc};
}

/** Author one explicit point from already reviewed complete inputs. Callers
 * choose record identities and a direction; all source/context fields are
 * derived here, then checked by the same reviewer used when reopening. */
export async function createAtlasSettlementBinding(input:AtlasSettlementBindingAuthoring,
  context:AtlasSettlementBindingContext):Promise<AtlasSettlementBinding> {
  const choice=copyAtlasSettlementJson(input) as AtlasSettlementBindingAuthoring;
  // Snapshot before the first hash so a caller cannot change the supplied
  // generation while an asynchronous digest is pending.
  const snapshot={...context,authoring:JSON.parse(civilizationCanonicalJson(context.authoring)),
    spatial:JSON.parse(civilizationCanonicalJson(context.spatial)),
    allocation:JSON.parse(civilizationCanonicalJson(context.allocation)),versions:copyAtlasSettlementJson(context.versions),
    surfaceEvidence:null};
  const {authoring,spatial,allocation}=snapshot;
  reviewAtlasSettlementWorldVersions(snapshot.versions);
  const resident=allocation.residents.find((row:Row)=>row.record.recordSha256===choice.parents.residentAllocationRecordSha256);
  if(resident?.status!=='current-supplied-sources-only')fail('a current resident parent is required');
  const r=resident.record,o=r.observation,d=choice.destination;
  const cohortHash=choice.parents.cohortAllocationRecordSha256;
  if(cohortHash!==null){
    const cohort=allocation.cohorts.find((row:Row)=>row.record.recordSha256===cohortHash);
    if(cohort?.status!=='current-supplied-sources-only'||!civSame(cohort.record.parents.residentAllocation,r))fail('a current cohort with this exact resident parent is required');
  }
  if(d.kind!=='settlement')fail('only explicit settlement destinations can be authored');
  const cell=r.allocations.find((region:Row)=>region.regionId===d.regionId)?.cells.find((cell:Row)=>cell.cellId===d.cellId&&cell.siteId===d.siteId);
  if(!cell?.settlements.some((settlement:Row)=>settlement.id===d.settlementId))fail('destination absent from current resident parent');
  const sourceCell=o.arc.regions.find((region:Row)=>region.id===d.regionId)?.cells.find((cell:Row)=>cell.id===d.cellId&&cell.site.id===d.siteId);
  if(!sourceCell)fail('destination absent from resident source observation');
  const bindingContext=authoring.envelope.binding;
  reviewAtlasSettlementDate(snapshot.dateNs);
  const sampleNs=(BigInt(bindingContext.originNs)+BigInt(o.year)*YEAR_NS).toString();
  if(snapshot.dateNs!==sampleNs)fail('authoring requires the exact sample date');
  const [authoringEnvelope,annualBody,spatialPin,allocationPin]=await Promise.all([
    civilizationCanonicalPin(civilizationCanonicalJson(authoring.envelope),authoring.envelope.version),
    civilizationCanonicalPin(snapshot.annualBodyJson,JSON.parse(snapshot.annualBodyJson).schemaVersion),
    civilizationCanonicalPin(civilizationCanonicalJson(spatial.artifact),spatial.artifact.schemaVersion),
    civilizationCanonicalPin(civilizationCanonicalJson(allocation.document),allocation.document.version),
  ]);
  const binding=validateAtlasSettlementBinding({version:ATLAS_SETTLEMENT_BINDING_VERSION,scope:'authored-scenario',meaning:ATLAS_SETTLEMENT_BINDING_MEANING,
    decision:choice.decision,sources:{authoringEnvelope,annualBody,spatial:spatialPin,allocation:allocationPin,
      allocationOriginal:{sha256:allocation.sha256,byteLength:allocation.sourceBytes}},parents:choice.parents,
    observation:{observationKey:r.observationKey,labBody:o.body,year:o.year,sourceTick:o.sourceTick,arcId:o.arc.id,lineageId:o.arc.lineageId},
    destination:d,thresholdContext:sourceCell.thresholdState,
    atlas:{universeSeed:snapshot.universeSeed,bodyAddress:snapshot.bodyAddress,originNs:bindingContext.originNs,sampleNs,versions:snapshot.versions},
    point:{frame:'atlas-body-fixed-y-up-spherical-1',direction:choice.direction,verticalReference:'ground-surface',heightOffsetM:0},
    surfaceEvidence:null,claims:ATLAS_SETTLEMENT_BINDING_CLAIMS});
  const review=await reviewAtlasSettlementBinding(binding,snapshot);
  if(review.status!=='current-supplied-context-only')fail(`authoring review is not current: ${atlasSettlementCanonicalJson(review.checks)}`);
  return review.binding;
}

/** Pure consistency review of already reviewed complete inputs. It snapshots
 * them before hashing, selects only explicit record digests and compares full
 * source context. Hash equality is not source authentication or Civ replay. */
export async function reviewAtlasSettlementBinding(value:unknown,context:AtlasSettlementBindingContext):Promise<AtlasSettlementBindingReview> {
  const binding=validateAtlasSettlementBinding(value);
  const authoring=JSON.parse(civilizationCanonicalJson(context.authoring.envelope)) as Row;
  const spatial=JSON.parse(civilizationCanonicalJson({artifact:context.spatial.artifact,canonicalPin:context.spatial.canonicalPin,annualBodyPin:context.spatial.annualBodyPin})) as Row;
  const allocation=JSON.parse(civilizationCanonicalJson(context.allocation)) as Row;
  const current={universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,dateNs:context.dateNs,
    versions:copyAtlasSettlementJson(context.versions),placeVersions:context.placeVersions?copyAtlasSettlementJson(context.placeVersions):null};
  const suppliedEvidence=context.surfaceEvidence?reviewAtlasSettlementSurfaceEvidence(context.surfaceEvidence):null;
  reviewAtlasSettlementDate(current.dateNs);reviewAtlasSettlementWorldVersions(current.versions);
  const annualBodyJson=context.annualBodyJson,annual=JSON.parse(annualBodyJson) as Row;
  if(civilizationCanonicalJson(annual)!==annualBodyJson)fail('review context annualBodyJson must be canonical reviewed body-v2 JSON');
  const [authoringPin,annualPin,spatialPin,allocationPin,canonicalPin,evidencePin]=await Promise.all([
    civilizationCanonicalPin(civilizationCanonicalJson(authoring),authoring.version),
    civilizationCanonicalPin(annualBodyJson,annual.schemaVersion),
    civilizationCanonicalPin(civilizationCanonicalJson(spatial.artifact),spatial.artifact.schemaVersion),
    civilizationCanonicalPin(civilizationCanonicalJson(allocation.document),allocation.document.version),
    atlasSettlementCanonicalPin(binding,ATLAS_SETTLEMENT_BINDING_VERSION),
    binding.surfaceEvidence?atlasSettlementCanonicalPin(binding.surfaceEvidence.snapshot,ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION):Promise.resolve(null),
  ]);
  const completePins={authoringEnvelope:authoringPin,annualBody:annualPin,spatial:spatialPin,allocation:allocationPin,
    allocationOriginal:{sha256:allocation.sha256,byteLength:allocation.sourceBytes}};
  const document=allocation.document,residentHistory=document.residentAllocationLedger??document;
  const resident:Row|undefined=residentHistory.records.find((row:Row)=>row.recordSha256===binding.parents.residentAllocationRecordSha256);
  const residentActive=allocation.residents.find((row:Row)=>row.record.recordSha256===binding.parents.residentAllocationRecordSha256);
  const cohortHash=binding.parents.cohortAllocationRecordSha256;
  const cohort:Row|undefined=cohortHash===null?undefined:document.ledger?.records.find((row:Row)=>row.recordSha256===cohortHash);
  const cohortActive=cohortHash===null?undefined:allocation.cohorts.find((row:Row)=>row.record.recordSha256===cohortHash);
  const parents:AtlasSettlementBindingChecks['parents']=!resident||cohortHash!==null&&!cohort?'missing-parent':
    !residentActive||cohortHash!==null&&(!cohortActive||cohortActive.status==='stale-parent'||
      cohort!.parents.residentAllocation.recordSha256!==resident.recordSha256||!civSame(cohort!.parents.residentAllocation,resident))?'stale-parent':'current-supplied-parents-only';
  const destination=binding.destination,o=resident?.observation;
  const region=resident?.allocations.find((row:Row)=>row.regionId===destination.regionId);
  const cell=region?.cells.find((row:Row)=>row.cellId===destination.cellId&&row.siteId===destination.siteId);
  const settlement=cell?.settlements.find((row:Row)=>row.id===destination.settlementId);
  const sourceRegion=o?.arc.regions.find((row:Row)=>row.id===destination.regionId);
  const sourceCell=sourceRegion?.cells.find((row:Row)=>row.id===destination.cellId&&row.site.id===destination.siteId);
  const observationMatches=!!resident&&same(binding.observation,{observationKey:resident.observationKey,labBody:o.body,year:o.year,sourceTick:o.sourceTick,arcId:o.arc.id,lineageId:o.arc.lineageId});
  const cohortDestination=cohort?.destinations.find((row:Row)=>row.kind==='settlement'&&row.regionId===destination.regionId&&row.cellId===destination.cellId&&row.siteId===destination.siteId&&row.settlementId===destination.settlementId);
  const exactDestination=observationMatches&&!!settlement&&!!sourceCell&&(cohortHash===null||!!cohortDestination);
  const authored=authoring.binding,source=spatial.artifact;
  const atlasContext=binding.atlas.universeSeed===current.universeSeed&&binding.atlas.bodyAddress===current.bodyAddress&&
    authored.universeSeed===binding.atlas.universeSeed&&authored.bodyAddress===binding.atlas.bodyAddress&&authored.originNs===binding.atlas.originNs&&
    authored.labBody===binding.observation.labBody&&authored.domainId===source.provenance.domainId&&source.body===authored.labBody&&
    authored.fromYear===source.interval.fromYear&&authored.untilYear===source.interval.configuredUntilYear&&
    source.interval.compiledUntilYear>=authored.fromYear&&source.interval.compiledUntilYear<=authored.untilYear;
  const expectedObservation=resident?sourceObservation(spatial,resident):null;
  // Construct the complete reviewed body-v2 projection, retaining every event
  // and row; all spatial-only scope declarations are excluded explicitly.
  const projection={schemaVersion:'civ-lab-annual-body-observations-2',scope:source.scope,body:source.body,provenance:source.provenance,interval:source.interval,
    observationScope:source.observationScope,eventScope:source.eventScope,arcEventScope:source.arcEventScope,civilisationEventScope:source.civilisationEventScope,events:source.events,
    observations:source.observations.map((row:Row)=>{const {annualOffset,arcs,...summary}=row;return {...summary,arcs:arcs.map((arc:Row)=>{const {sampledState,regions,...summary}=arc;return summary;})};})};
  const sourcesMatch=civSame(binding.sources,completePins)&&civSame(spatialPin,spatial.canonicalPin)&&civSame(annualPin,spatial.annualBodyPin)&&
    civSame(annualPin,source.annualBodyPin)&&civilizationCanonicalJson(projection)===annualBodyJson&&!!expectedObservation&&civSame(expectedObservation,o)&&
    civSame(resident!.sources,{spatial:spatialPin,annualBody:annualPin})&&
    (cohortHash===null||!!cohort&&cohortActive?.status==='current-supplied-sources-only'&&civSame(cohort.sources.spatial,spatialPin)&&civSame(cohort.sources.annualBody,annualPin));
  let versions:AtlasSettlementBindingChecks['versions']=same(binding.atlas.versions,current.versions)?'current-supplied-versions-only':'stale-model-versions';
  let evidence:AtlasSettlementBindingChecks['evidence']='not-requested';
  if(binding.surfaceEvidence){
    if(versions==='current-supplied-versions-only')versions=current.placeVersions===null?'place-versions-not-supplied':
      same(binding.surfaceEvidence.snapshot.versions.place,current.placeVersions)?versions:'stale-model-versions';
    evidence=!suppliedEvidence?'not-supplied':same(binding.surfaceEvidence.pin,evidencePin)&&same(binding.surfaceEvidence.snapshot,suppliedEvidence)?'matches-supplied-query-only':'evidence-mismatch';
    if(!same(binding.surfaceEvidence.pin,evidencePin))evidence='evidence-mismatch';
  }
  const checks:AtlasSettlementBindingChecks={sources:sourcesMatch?'current-supplied-sources-only':'stale-source-context',parents,
    destination:exactDestination?'exact-settlement':'destination-mismatch',threshold:!!sourceCell&&civSame(binding.thresholdContext,sourceCell.thresholdState)?'exact-boundary-context':'threshold-context-mismatch',
    atlasContext:atlasContext?'exact-authored-context':'atlas-context-mismatch',date:binding.atlas.sampleNs===current.dateNs?'exact-sample':'other-date',versions,evidence};
  const currentContext=checks.sources==='current-supplied-sources-only'&&parents==='current-supplied-parents-only'&&checks.destination==='exact-settlement'&&
    checks.threshold==='exact-boundary-context'&&checks.atlasContext==='exact-authored-context'&&checks.date==='exact-sample'&&versions==='current-supplied-versions-only'&&
    (evidence==='not-requested'||evidence==='matches-supplied-query-only');
  const review:AtlasSettlementBindingReview={status:currentContext?'current-supplied-context-only':'not-current',binding,canonicalPin,evidencePin,checks,
    providerReady:false,populationEstablished:false,constructionEstablished:false,suitabilityEstablished:false};
  return freezeAtlasSettlementData(review);
}
