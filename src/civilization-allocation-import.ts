/** Read-only exact Civ resident/cohort ledger attachment. No authoring or provider. */
import {compositionJson} from './species-composition-bytes.ts';
import {readCivAdoptionLedger} from './civ-species-adoption-import.ts';
import {reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';
import {civilizationCanonicalJson as canonical,civilizationCanonicalPin} from './civilization-observation-canonical.ts';
import type {CivilizationSpatialAttachment} from './civilization-spatial-observation-import.ts';
import {reviewSettlementResidentAllocationLedger} from './civ-allocation/resident-review.mjs';
import {join,sourcePins,replay,currentness} from './civ-allocation/cohort-review.mjs';
import {freezeCanonical,wellFormed} from './civ-allocation/support.ts';

export const CIVILIZATION_ALLOCATION_MAX_BYTES=32*1024*1024;
export const CIVILIZATION_COHORT_REVIEW_VERSION='atlas-settlement-cohort-review-input-1';
export type AllocationReviewRow={record:JsonObject;status:string};
export type CivilizationAllocationAttachment={sourceBytes:number;sha256:string;document:JsonObject;
  residents:AllocationReviewRow[];cohorts:AllocationReviewRow[];selectedParents:JsonObject|null};
const fail=(message:string):never=>{throw new TypeError(`Civilization allocation import: ${message}`);};
const same=(a:unknown,b:unknown)=>canonical(a)===canonical(b);
function closed(value:any,keys:string[],label:string):JsonObject {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`missing/extra fields in ${label}`);
  return value;
}
function parse(bytes:Uint8Array):JsonObject {
  if(!bytes.length||bytes.length>CIVILIZATION_ALLOCATION_MAX_BYTES)fail('JSON must be 1 byte..32 MiB');
  const root=compositionJson(bytes,CIVILIZATION_ALLOCATION_MAX_BYTES,64,1_000_000) as JsonObject;
  let units=0;
  const text=(value:string)=>{units+=value.length;if(value.length>65536||units>32*1024*1024||!wellFormed(value))fail('text budget or Unicode violation');};
  const visit=(value:any):void=>{
    if(typeof value==='number'&&(!Number.isSafeInteger(value)||Object.is(value,-0)))fail('safe integer numbers required');
    if(typeof value==='string')text(value);
    else if(value&&typeof value==='object'){
      if(Array.isArray(value)&&value.length>250000)fail('array budget exceeded');
      for(const [key,child] of Object.entries(value)){text(key);visit(child);}
    }
  };visit(root);
  if(new TextEncoder().encode(canonical(root)).length>CIVILIZATION_ALLOCATION_MAX_BYTES)fail('canonical JSON exceeds 32 MiB');
  return root;
}
function sourceObservation(spatial:CivilizationSpatialAttachment,record:JsonObject):JsonObject|null {
  const source=spatial.artifact,o=record.observation;
  const row=source.observations.find((row:JsonObject)=>row.year===o.year);
  const arc=row?.arcs.find((arc:JsonObject)=>arc.id===o.arc.id&&arc.lineageId===o.arc.lineageId);
  if(!row||!arc||source.body!==o.body||!same(source.provenance,o.provenance)||row.sourceTick!==o.sourceTick)return null;
  const scopes=Object.fromEntries(Object.entries(source).filter(([key])=>key.endsWith('Scope')));
  return {body:source.body,provenance:source.provenance,interval:source.interval,policies:source.policies,scopes,
    year:row.year,sourceTick:row.sourceTick,annualOffset:row.annualOffset,annualOutcome:row.annualOutcome,status:row.status,
    population:row.population,era:row.era,civilisationEventIds:row.civilisationEventIds,eventIds:row.eventIds,arc};
}
function residentStatus(spatial:CivilizationSpatialAttachment,record:JsonObject):string {
  const observation=sourceObservation(spatial,record);
  if(!observation)return 'not-reviewed-other-observation';
  if(!same(record.sources,{spatial:spatial.canonicalPin,annualBody:spatial.annualBodyPin}))return 'stale-source-context';
  if(!same(observation,record.observation))fail('resident snapshot differs from exact complete source context');
  return 'current-supplied-sources-only';
}

/** Complete histories are mandatory. The optional review envelope supplies the
 * complete composition source and explicit historical parent selections. */
export async function reviewCivilizationAllocationAttachment(bytes:Uint8Array,spatial:CivilizationSpatialAttachment,
  annualBodyJson:string,isCurrent:()=>boolean=()=>true):Promise<CivilizationAllocationAttachment> {
  const document=parse(bytes),cohort=document.version===CIVILIZATION_COHORT_REVIEW_VERSION;
  if(cohort)closed(document,['version','residentAllocationLedger','speciesCompositionLedger','compositionSource','parents','ledger'],'cohort review context');
  const residents=await reviewSettlementResidentAllocationLedger(cohort?document.residentAllocationLedger:document);
  if(!isCurrent())fail('attachment request retired');
  const residentRows=residents.active.map(record=>({record,status:residentStatus(spatial,record)}));
  let cohorts:AllocationReviewRow[]=[],selectedParents:JsonObject|null=null;
  if(cohort){
    if(!Array.isArray(document.speciesCompositionLedger?.records)||document.speciesCompositionLedger.records.length>1024)fail('composition parent history exceeds 1,024 records');
    const species=await readCivAdoptionLedger(new TextEncoder().encode(canonical(document.speciesCompositionLedger)));
    if(!isCurrent())fail('attachment request retired');
    closed(document.parents,['speciesCompositionRecordSha256','residentAllocationRecordSha256'],'explicit selected parents');
    const speciesHistory=new Map(species.records.map(record=>[record.recordSha256,record]));
    const residentHistory=new Map(residents.ledger.records.map((record:JsonObject)=>[record.recordSha256,record]));
    const s=speciesHistory.get(document.parents.speciesCompositionRecordSha256),r=residentHistory.get(document.parents.residentAllocationRecordSha256) as JsonObject|undefined;
    if(!s||!r)throw new TypeError('Explicit selected parent absent from complete supplied histories');
    join(s,r);
    if(residentStatus(spatial,r)!=='current-supplied-sources-only')fail('selected resident parent requires its exact retained complete sources');
    const sourceJson=canonical(document.compositionSource);
    if(new TextEncoder().encode(sourceJson).length>16*1024*1024)fail('complete composition source exceeds 16 MiB');
    const source=reviewCompositionCivSource(document.compositionSource,r.observation.body);
    // A bundle must remain complete for its own validation and canonical pin.
    let body=document.compositionSource;
    if(body.schemaVersion==='civ-lab-annual-body-observation-bundle-1'){
      const {bodyObservations,...header}=body;
      body={...header,schemaVersion:'civ-lab-annual-body-observations-2',...bodyObservations.find((member:JsonObject)=>member.body===r.observation.body)};
    }
    if(canonical(body)!==annualBodyJson)fail('complete composition body projection differs from retained annual body');
    const compositionMatches=(parent:JsonObject)=>{
      const row=source.observations.find((row:JsonObject)=>row.year===parent.observation.sampleYear);
      const arc=row?.arcs.find((arc:JsonObject)=>arc.id===parent.observation.arc.id&&arc.lineageId===parent.observation.arc.lineageId);
      const observation={sourceFormat:source.sourceFormat,observationsSha256:parent.proposal.civilization.observationsSha256,
        body:source.body,provenance:source.provenance,interval:source.interval,sampleYear:row?.year,sourceTick:row?.sourceTick,
        status:row?.status,annualOutcome:row?.annualOutcome,arc};
      return !!row&&!!arc&&same(observation,parent.observation);
    };
    if(!compositionMatches(s))fail('composition parent snapshot differs from complete source');
    const sources={spatial:spatial.canonicalPin,annualBody:spatial.annualBodyPin,
      compositionSource:await civilizationCanonicalPin(sourceJson,document.compositionSource.schemaVersion)};
    sourcePins(sources);
    const reviewed={speciesHistory,residentHistory,speciesActive:new Map(species.active.map(record=>[record.observationKey,record])),
      residentActive:new Map(residents.active.map(record=>[record.observationKey,record]))};
    const active=await replay(document.ledger,reviewed);
    if(!isCurrent())fail('attachment request retired');
    // Each retained active record is reviewed at its own explicit parent pair.
    // The transport's selected parents remain unchanged declarations. This is
    // a derived view, never an automatic replacement/adoption decision.
    cohorts=active.map((record:JsonObject)=>{
      const parent=record.parents.residentAllocation,composition=record.parents.speciesComposition;
      const [row]=currentness([record],reviewed,{key:join(composition,parent),sources});
      if(row.status==='current-supplied-sources-only'){
        const status=residentStatus(spatial,parent);
        if(status!=='current-supplied-sources-only')return {record,status};
        if(!compositionMatches(composition))return {record,status:'stale-source-context'};
      }
      return row;
    });selectedParents=document.parents;
  }
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.slice().buffer));
  if(!isCurrent())fail('attachment request retired');
  return freezeCanonical({sourceBytes:bytes.length,sha256:[...hash].map(n=>n.toString(16).padStart(2,'0')).join(''),document,
    residents:residentRows,cohorts,selectedParents});
}
