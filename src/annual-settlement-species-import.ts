/** Independent annual settlement cohort transport consumer. This never enters
 * the legacy cohort slot or supplies residents, placement or a provider. */
import {parseMembershipJson} from './civ-allocation/membership-json.mjs';
import {canonicalString as canonical,hash,wellFormed,freezeCanonical} from './civ-allocation/support.ts';
import {compositionSha256,sameCompositionJson as same} from './species-composition-bytes.ts';
import {closed,type JsonObject} from './species-composition-sources.ts';
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {reviewCivilizationSpatialAttachment,type CivilizationSpatialAttachment} from './civilization-spatial-observation-import.ts';
import type {CivilizationObservationImport} from './civilization-observation-import.ts';
import type {CivilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {reviewSettlementResidentAllocationLedger} from './civ-allocation/resident-review.mjs';
import {json,decision,canonicalPins,sampleJoin,observationKey,cohorts,replay,currentness} from './civ-allocation/annual-cohort-review.mjs';

export const ANNUAL_SETTLEMENT_SPECIES_MAX_BYTES=32*1024*1024;
const MAX=ANNUAL_SETTLEMENT_SPECIES_MAX_BYTES,MIB=1024*1024;
const LIMITS={refinement:MAX,speciesCompositionLedger:MAX,compositionSource:16*MIB,refinementAnnualBody:16*MIB,
  spatial:MAX,residentAnnualBody:16*MIB,residentAllocationLedger:MAX,ledger:MAX} as const;
type Role=keyof typeof LIMITS;
export type AnnualSettlementSpeciesOwner=AnnualSpeciesOwner&{spatialBytes:Uint8Array;observations:CivilizationObservationImport;annualBodyPin:CivilizationCanonicalPin};
export type AnnualSettlementSpeciesAttachment={originalBytes:Uint8Array;sha256:string;sourceBytes:number;document:JsonObject;
  selected:JsonObject;active:{record:JsonObject;status:string}[];inputPins:JsonObject;sampleNs:string};
const fail=(message:string):never=>{throw new TypeError(`Annual settlement species: ${message}`);};
const equalBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
function parse(bytes:Uint8Array,max=MAX):JsonObject{
  if(!bytes.length||bytes.length>max)fail('empty/oversized JSON source');
  if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)fail('UTF-8 BOM is unsupported');
  const value=json(parseMembershipJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),'annual settlement species','strict'));
  if(!value||typeof value!=='object'||Array.isArray(value))fail('JSON source must be an object');return value;
}
function originalPin(value:unknown,max:number):JsonObject{
  const pin=closed(value,['sha256','byteLength'],'original pin');
  if(typeof pin.sha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(pin.sha256)||!Number.isSafeInteger(pin.byteLength)||pin.byteLength<1||pin.byteLength>max)fail('invalid original pin');return pin;
}
async function original(value:unknown,pin:unknown,max:number):Promise<Uint8Array>{
  const encoded=closed(value,['encoding','sha256','byteLength','parts'],'lossless original'),expected=originalPin(pin,max);
  if(encoded.encoding!=='utf8-json-text-parts'||encoded.sha256!==expected.sha256||encoded.byteLength!==expected.byteLength||
    !Array.isArray(encoded.parts)||!encoded.parts.length||encoded.parts.length>32768)fail('invalid lossless original declaration');
  let length=0;const encoder=new TextEncoder();
  for(const part of encoded.parts){
    if(typeof part!=='string'||!part.length||part.length>32768||!wellFormed(part))fail('invalid scalar-boundary UTF-8 parts');
    length+=encoder.encode(part).length;if(length>expected.byteLength)fail('original parts exceed declared byte length');
  }
  if(length!==expected.byteLength)fail('original part byte length mismatch');
  const bytes=encoder.encode(encoded.parts.join(''));if(await compositionSha256(bytes)!==expected.sha256)fail('original source SHA-256 mismatch');return bytes;
}
function bodyProjection(source:JsonObject,body:string):JsonObject{
  if(source.schemaVersion!=='civ-lab-annual-body-observation-bundle-1')return source;
  const {bodyObservations,...header}=source,member=bodyObservations.find((member:JsonObject)=>member.body===body);
  if(!member)fail('bound full annual bundle member absent');return {...header,schemaVersion:'civ-lab-annual-body-observations-2',...member};
}
async function reconstructResident(record:JsonObject,ledger:JsonObject,spatial:CivilizationSpatialAttachment):Promise<JsonObject>{
  const root=spatial.artifact,o=record.observation,row=root.observations.find((row:JsonObject)=>row.year===o.year);
  const arc=row?.arcs.find((arc:JsonObject)=>arc.id===o.arc.id&&arc.lineageId===o.arc.lineageId);
  if(!row||!arc)fail('exact resident arc/year absent from freshly reviewed complete spatial source');
  const scopes=Object.fromEntries(Object.entries(root).filter(([key])=>key.endsWith('Scope')));
  const observation={body:root.body,provenance:root.provenance,interval:root.interval,policies:root.policies,scopes,
    year:row.year,sourceTick:row.sourceTick,annualOffset:row.annualOffset,annualOutcome:row.annualOutcome,status:row.status,
    population:row.population,era:row.era,civilisationEventIds:row.civilisationEventIds,eventIds:row.eventIds,arc};
  const {recordSha256,...prior}=record;
  const body={...prior,observation,sources:{spatial:spatial.canonicalPin,annualBody:spatial.annualBodyPin}};
  const rebuilt={...body,recordSha256:await hash(body)};
  if(!same(rebuilt,record))fail('resident snapshot does not reconstruct from complete current sources');
  const index=ledger.records.findIndex((row:JsonObject)=>row.recordSha256===record.recordSha256);
  if(index<0)fail('resident absent from complete current ledger');
  // Replaying the exact prior prefix plus this fresh source-derived record
  // rechecks original explicit choice/replacement and every resident cell sum.
  await reviewSettlementResidentAllocationLedger({version:ledger.version,records:[...ledger.records.slice(0,index),rebuilt]});
  return rebuilt;
}

export async function readAnnualSettlementSpeciesAttachment(input:Uint8Array,context:AnnualSettlementSpeciesOwner,isCurrent:()=>boolean=()=>true):Promise<AnnualSettlementSpeciesAttachment>{
  if(!(input instanceof Uint8Array)||!input.length||input.length>MAX)fail('review transport must be 1 byte–32 MiB');
  const originalBytes=input.slice(),owner={...context,envelopeBytes:context.envelopeBytes.slice(),annualBytes:context.annualBytes.slice(),spatialBytes:context.spatialBytes.slice()};
  const current=()=>{if(!isCurrent())fail('attachment request retired');};current();
  const document=closed(parse(originalBytes),['version','parents','sample','inputOriginalBytes','originalRequest','originalSources','ledger'],'annual cohort transport');
  if(document.version!=='civ-annual-settlement-species-review-input-1')fail('unsupported review transport version');
  closed(document.originalSources,Object.keys(LIMITS),'all original source roles');
  closed(document.inputOriginalBytes,['request',...Object.keys(LIMITS)],'all original input pins');
  const requestBytes=await original(document.originalRequest,document.inputOriginalBytes.request,MAX);current();
  const request=closed(parse(requestBytes),['version','sources','parents','sample','destinations','notLocated','decision'],'original request');
  if(request.version!=='civ-annual-settlement-species-request-1'||!same(request.parents,document.parents)||!same(request.sample,document.sample))fail('transport selection differs from original request');
  closed(request.sources,Object.keys(LIMITS),'request source paths');
  for(const path of Object.values(request.sources))if(typeof path!=='string'||!path.trim()||path.length>4096||!wellFormed(path))fail('invalid source path declaration');
  const sources={} as Record<Role,JsonObject>,originals={} as Record<Role,Uint8Array>,pins:JsonObject={};let total=requestBytes.length;
  for(const role of Object.keys(LIMITS) as Role[]){
    const bytes=await original(document.originalSources[role],document.inputOriginalBytes[role],LIMITS[role]);current();
    total+=bytes.length;if(total>192*MIB)fail('aggregate original input limit exceeded');
    originals[role]=bytes;sources[role]=parse(bytes,LIMITS[role]);pins[role]=originalPin(document.inputOriginalBytes[role],LIMITS[role]);
  }
  if(!equalBytes(originals.refinementAnnualBody,owner.annualBytes))fail('embedded whole refinement annual original differs from current whole annual import');
  if(!equalBytes(originals.spatial,owner.spatialBytes))fail('embedded spatial original differs from current spatial original');
  const annual=await reviewAnnualSpeciesPopulationOriginals({refinement:originals.refinement,speciesCompositionLedger:originals.speciesCompositionLedger,
    compositionSource:originals.compositionSource,annualBody:originals.refinementAnnualBody},owner);current();
  const r=annual.refinement,parent=annual.parent;
  closed(document.parents,['refinementSha256','speciesCompositionRecordSha256','residentAllocationRecordSha256'],'explicit parents');
  if(document.parents.refinementSha256!==r.refinementSha256||document.parents.speciesCompositionRecordSha256!==parent.recordSha256)fail('explicit refinement/anchor differs from freshly reviewed source');
  if(annual.adoption.records.length>1024)fail('composition history exceeds 1024 records');
  const residents=await reviewSettlementResidentAllocationLedger(sources.residentAllocationLedger);current();
  const resident=residents.active.find((row:JsonObject)=>row.recordSha256===document.parents.residentAllocationRecordSha256);
  if(!resident)throw new TypeError('Annual settlement Species: explicit resident parent is not active in the complete supplied history');
  const projection=bodyProjection(sources.refinementAnnualBody,r.target.body);
  if(!same(projection,sources.residentAnnualBody)||canonical(projection)!==owner.observations.canonicalBodyJson)fail('complete resident annual source differs from full selected-body projection/current import');
  const spatial=await reviewCivilizationSpatialAttachment(originals.spatial,owner.observations,owner.annualBodyPin,isCurrent);current();
  const rebuiltResident=await reconstructResident(resident,residents.ledger,spatial);current();
  const row=r.rows.find((row:JsonObject)=>row.year===document.sample?.sampleYear);
  if(!row||row.status!=='derived')fail('selected annual row must be derived; unknown/gapped samples cannot allocate');
  const observation=sampleJoin(r,row,rebuiltResident,document.sample,parent.observation.interval);
  const sourceRow=projection.observations.find((row:JsonObject)=>row.year===document.sample.sampleYear);
  const arc=sourceRow?.arcs.find((arc:JsonObject)=>arc.id===r.target.arcId&&arc.lineageId===r.target.lineageId);
  if(!arc||!same(observation.arc,arc)||!same(observation.interval,projection.interval)||!same(observation.annualOutcome,sourceRow.annualOutcome))fail('full later annual arc/outcome differs from resident source');
  const reviewed={species:{active:annual.adoption.active},speciesHistory:new Map(annual.adoption.records.map(row=>[row.recordSha256,row])),
    residentHistory:new Map(residents.ledger.records.map((row:JsonObject)=>[row.recordSha256,row])),speciesActive:new Map(annual.adoption.active.map(row=>[row.observationKey,row])),
    residentActive:new Map(residents.active.map((row:JsonObject)=>[row.observationKey,row]))};
  const prior=sources.ledger;
  await replay(prior,reviewed);current();
  const ledger=json(document.ledger);
  if(ledger.version!==prior.version||!Array.isArray(ledger.records)||ledger.records.length!==prior.records.length+1||!same(ledger.records.slice(0,-1),prior.records))fail('new child ledger must be the exact prior ledger plus one record');
  const originalSourcePins=Object.fromEntries(Object.keys(LIMITS).filter(role=>role!=='ledger').map(role=>[role,pins[role]]));
  const ctx={species:parent,residents:rebuiltResident,refinement:r,row,observation,key:await observationKey(observation,r.target.atlasBinding),
    originalSourcePins,canonicalSources:await canonicalPins(sources)};current();
  decision(request.decision);cohorts(request.destinations,request.notLocated,row.population,rebuiltResident);
  const active=await replay(ledger,reviewed);current();
  const selected=ledger.records[ledger.records.length-1],{recordSha256,...declared}=selected;
  const body={...declared,observationKey:ctx.key,anchorObservationKey:parent.observationKey,residentObservationKey:rebuiltResident.observationKey,
    observation,parents:{speciesComposition:parent,residentAllocation:rebuiltResident},refinement:r,sample:request.sample,
    originalSourcePins,canonicalSources:ctx.canonicalSources,destinations:request.destinations,notLocated:request.notLocated,decision:request.decision};
  if(!same(selected,{...body,recordSha256:await hash(body)}))fail('complete new record differs from independent allocation reconstruction');current();
  const rows=currentness(active,reviewed,ctx);
  if(!rows.some(row=>row.record.recordSha256===selected.recordSha256&&row.status==='current-supplied-sources-only'))fail('new child record is not the exact current active allocation');
  return {originalBytes,sha256:await compositionSha256(originalBytes),sourceBytes:originalBytes.length,document:freezeCanonical(document),
    selected:freezeCanonical(selected),active:freezeCanonical(rows),inputPins:freezeCanonical(document.inputOriginalBytes),sampleNs:request.sample.effectiveNs};
}
