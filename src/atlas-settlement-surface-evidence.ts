/** Closed one-point physical evidence. This module only reviews supplied data;
 * it does not resolve a body, call placeAt or establish settlement suitability. */
import {parseAddress,formatAddress,type WorldVersions} from './address.ts';
import type {PlaceAbsent,PlaceSample,PlaceClimate,PlaceVersions} from './place-query.ts';
import {UNIVERSE_END_NS} from './world-time.ts';
import {copyAtlasSettlementJson,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';

export const ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION='atlas-settlement-surface-evidence-1';
export const ATLAS_SETTLEMENT_UNIT_TOLERANCE=1e-12;
export const ATLAS_SETTLEMENT_WORLD_VERSION_KEYS=Object.freeze(['time','space','cosmology','catalog','history','surface','terrain','biosphere','galaxyHistory'] as const);
export const ATLAS_SETTLEMENT_PLACE_VERSION_KEYS=Object.freeze(['placeQuery','surface','terrain','oceanVolume','geophysics','biome','climate','lodLadder'] as const);
export type AtlasSettlementDirection=readonly [number,number,number];
export type AtlasSettlementSurfacePlace=(Omit<PlaceAbsent,'level'> & {level:'S4'})|
  (Omit<PlaceSample,'climate'|'rung'|'level'> & {level:'S4';catalogueClimate:PlaceClimate});
export type AtlasSettlementSurfaceEvidence=Readonly<{
  version:typeof ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION;
  fidelity:'procedural-scenario';coverage:'one-point-one-instant';
  universeSeed:string;bodyAddress:string;sampleNs:string;direction:AtlasSettlementDirection;
  query:{level:'S4';measureSlope:false;rung:false};
  resolvedSource:{systemAddress:string;systemSeed:string;systemVersion:string;bodyId:string;bodySeed:string;hostBodyId:string;parentBodyId:string|null};
  versions:{world:WorldVersions;place:PlaceVersions};radiusM:number;place:AtlasSettlementSurfacePlace;
}>;

type Row=Record<string,any>;
const fail=(message:string):never=>{throw new TypeError(`Atlas settlement surface evidence: ${message}`);};
function closed(value:unknown,keys:readonly string[],label:string):Row {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`missing/extra fields in ${label}`);
  return value as Row;
}
function text(value:unknown,label:string):string {
  if(typeof value!=='string'||!value.trim()||value.length>4096)fail(`invalid ${label}`);return value as string;
}
function number(value:unknown,label:string,min=-Infinity,max=Infinity):number {
  if(typeof value!=='number'||!Number.isFinite(value)||Object.is(value,-0)||value<min||value>max)fail(`invalid ${label}`);return value as number;
}
function literal(value:unknown,expected:unknown,label:string):void {if(value!==expected)fail(`unsupported ${label}`);}
export function freezeAtlasSettlementData<T>(value:T):T {
  if(value&&typeof value==='object'){Object.values(value).forEach(freezeAtlasSettlementData);Object.freeze(value);}return value;
}
/** An authored direction is checked as supplied; no normalization is performed. */
export function reviewAtlasSettlementDirection(value:unknown):asserts value is AtlasSettlementDirection {
  if(!Array.isArray(value)||value.length!==3)throw new TypeError('Atlas settlement surface evidence: direction requires exactly three coordinates');
  const coordinates=value as unknown[];
  coordinates.forEach((coordinate:unknown)=>number(coordinate,'direction coordinate',-1,1));
  if(Math.abs(Math.hypot(...coordinates as number[])-1)>ATLAS_SETTLEMENT_UNIT_TOLERANCE)fail('direction must already be a unit vector');
}
export function reviewAtlasSettlementDate(value:unknown):asserts value is string {
  if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,199})(?![\s\S])/.test(value)||BigInt(value)>UNIVERSE_END_NS)fail('date must be a canonical nanosecond value inside the Atlas universe');
}
/** Use Atlas's address parser and round trip rather than accepting a body-like
 * suffix. This boundary permits canonical planets and moons only. */
export function reviewAtlasSettlementBodyAddress(value:unknown):asserts value is string {
  const id=text(value,'body address'),parsed=parseAddress(id);
  if(!parsed||!('slot' in parsed)||formatAddress(parsed)!==id||
    !/^planet\/(0|[1-9][0-9]*)(?:\/moon\/(0|[1-9][0-9]*))?(?![\s\S])/.test(parsed.slot))fail('canonical Atlas planet or moon address required');
}
export function reviewAtlasSettlementWorldVersions(value:unknown):asserts value is WorldVersions {
  const row=closed(value,ATLAS_SETTLEMENT_WORLD_VERSION_KEYS,'world versions');
  ATLAS_SETTLEMENT_WORLD_VERSION_KEYS.forEach(key=>text(row[key],`${key} version`));
}
function placeVersions(value:unknown):Row {
  const row=closed(value,ATLAS_SETTLEMENT_PLACE_VERSION_KEYS,'place versions');
  ATLAS_SETTLEMENT_PLACE_VERSION_KEYS.forEach(key=>text(row[key],`${key} version`));return row;
}
function physicalPlace(value:unknown,versions:Row):void {
  if(!value||typeof value!=='object'||Array.isArray(value))fail('place must be a record');
  const row=value as Row;
  const base=['version','exists','stage','level','versions'];
  if(row.exists===false){
    closed(row,base,'absent place');
    if(!['unformed','accreting','engulfed','star'].includes(row.stage))fail('unsupported absent stage');
  }else if(row.exists===true){
    closed(row,[...base,'resolution','groundHeightM','floorM','windowM','seaLevelM','oceanLossFraction','ocean','waterDepthM',
      'seabedHeightM','pressureAtSeabedPa','surfacePressurePa','gravityMS2','solid','hasAir','airClass','biome','catalogueClimate',
      'tectonicRelief','airPressurePa','airScaleHeightM'],'physical place');
    if(!['molten','solid'].includes(row.stage))fail('unsupported existing stage');
    literal(row.resolution,'full','place resolution');
    for(const key of ['groundHeightM','floorM','windowM','tectonicRelief'])number(row[key],key);
    for(const key of ['waterDepthM','surfacePressurePa','gravityMS2','airPressurePa'])number(row[key],key,0);
    number(row.oceanLossFraction,'ocean loss fraction',0,1);
    for(const key of ['seaLevelM','seabedHeightM'])if(row[key]!==null)number(row[key],key);
    for(const key of ['pressureAtSeabedPa','airScaleHeightM'])if(row[key]!==null)number(row[key],key,0);
    for(const key of ['ocean','solid','hasAir'])if(typeof row[key]!=='boolean')fail(`invalid ${key}`);
    if(!['none','thin','earthlike','thick'].includes(row.airClass))fail('unsupported air class');
    const biome=closed(row.biome,['name','weights','forestPotential','slopeDeg'],'biome');text(biome.name,'biome name');
    if(!Array.isArray(biome.weights)||biome.weights.length>64)fail('invalid biome weights');
    biome.weights.forEach((weight:unknown)=>number(weight,'biome weight',0,1));
    if(typeof biome.forestPotential!=='boolean')fail('invalid forest potential');number(biome.slopeDeg,'slope degrees',0,90);
    const climate=closed(row.catalogueClimate,['annualMeanTempK','warmestMonthK','snowFraction','treeline01','effectiveMoisture'],'catalogue climate');
    number(climate.annualMeanTempK,'annual mean temperature',0);number(climate.warmestMonthK,'warmest month temperature',0);
    number(climate.snowFraction,'snow fraction',0,1);number(climate.treeline01,'treeline',0,1);number(climate.effectiveMoisture,'effective moisture',0);
  }else fail('place requires explicit exists boolean');
  literal(row.level,'S4','place level');literal(row.version,versions.placeQuery,'place version');placeVersions(row.versions);
  if(atlasSettlementCanonicalJson(row.versions)!==atlasSettlementCanonicalJson(versions))fail('place versions differ from evidence context');
}

/** Structural parsed-data review only. Source truth and freshness are checked
 * by the binding reviewer against independently supplied query evidence. */
export function reviewAtlasSettlementSurfaceEvidence(value:unknown):AtlasSettlementSurfaceEvidence {
  const row=closed(copyAtlasSettlementJson(value),['version','fidelity','coverage','universeSeed','bodyAddress','sampleNs','direction','query',
    'resolvedSource','versions','radiusM','place'],'surface evidence');
  literal(row.version,ATLAS_SETTLEMENT_SURFACE_EVIDENCE_VERSION,'version');literal(row.fidelity,'procedural-scenario','fidelity');literal(row.coverage,'one-point-one-instant','coverage');
  text(row.universeSeed,'universe seed');reviewAtlasSettlementBodyAddress(row.bodyAddress);reviewAtlasSettlementDate(row.sampleNs);reviewAtlasSettlementDirection(row.direction);
  const query=closed(row.query,['level','measureSlope','rung'],'query');literal(query.level,'S4','query level');literal(query.measureSlope,false,'slope query');literal(query.rung,false,'rung query');
  const source=closed(row.resolvedSource,['systemAddress','systemSeed','systemVersion','bodyId','bodySeed','hostBodyId','parentBodyId'],'resolved source');
  for(const key of ['systemAddress','systemSeed','systemVersion','bodyId','bodySeed','hostBodyId'])text(source[key],key);
  const suffix=/\/planet\/(0|[1-9][0-9]*)(?:\/moon\/(0|[1-9][0-9]*))?(?![\s\S])/.exec(row.bodyAddress);
  if(!suffix)throw new TypeError('Atlas settlement surface evidence: resolved body/system/primary host identity mismatch');
  if(source.bodyId!==row.bodyAddress||source.systemAddress!==row.bodyAddress.slice(0,suffix.index)||
    source.hostBodyId!==source.systemAddress+'/star/0')fail('resolved body/system/primary host identity mismatch');
  const parent=suffix[2]===undefined?null:source.systemAddress+'/planet/'+suffix[1];
  if(source.parentBodyId!==parent)fail('resolved parent identity mismatch');
  const versions=closed(row.versions,['world','place'],'versions');reviewAtlasSettlementWorldVersions(versions.world);placeVersions(versions.place);
  if(versions.world.surface!==versions.place.surface||versions.world.terrain!==versions.place.terrain)fail('world/place model versions disagree');
  number(row.radiusM,'body radius',Number.MIN_VALUE);physicalPlace(row.place,versions.place);
  atlasSettlementCanonicalJson(row);
  return freezeAtlasSettlementData(row) as AtlasSettlementSurfaceEvidence;
}
