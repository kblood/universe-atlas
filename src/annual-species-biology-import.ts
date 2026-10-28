/** Optional Atlas-owned JSON companion. Does not amend annual refinement claims. */
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {reviewCompositionSpeciesBundle,refKey,type JsonObject} from './species-composition-sources.ts';
import {compositionSha256} from './species-composition-bytes.ts';
import {parseUniqueJson} from './unique-json.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';

export const ANNUAL_SPECIES_BIOLOGY_MAX_BYTES=4*1024*1024;
type Ref={id:string;revision:number};
export type AnnualSpeciesBiologyDefinition=Readonly<{id:string;revision:number;name:string;validFromNs:string;validUntilNs:string|null;lineageId:string;parents:readonly Ref[]}>;
export type AnnualSpeciesBiologyAttachment=Readonly<{status:'exact-bundle-declarations-reviewed';originalBytes:Uint8Array;sha256:string;sourceBytes:number;refinementSha256:string;definitions:readonly AnnualSpeciesBiologyDefinition[];
  review:Readonly<{originalBundlePinMatched:true;exactAnchorRevisionsResolved:true;biologicalTruthVerified:false;artifactBytesVerified:false;rightsVerified:false;currentPlanetOccupancyEstablished:false;refinementChanged:false}>}>;
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual Species biology: ${message}`);};
const wellFormed=(value:string):boolean=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
function snapshot(bytes:Uint8Array,max:number):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original missing or exceeds its byte limit');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable source buffers unsupported');return bytes.slice();}
function strictBundle(bytes:Uint8Array):JsonObject{
 need(!(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf),'UTF-8 BOM unsupported');
 const parsed=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),64,{remaining:1000000});let units=0;
 const text=(value:string):void=>{units+=value.length;need(wellFormed(value)&&value.length<=65536&&units<=16*1024*1024,'malformed Unicode or text budget exceeded');};
 const visit=(value:unknown):void=>{
  if(typeof value==='string')text(value);
  else if(typeof value==='number')need(Number.isFinite(value)&&!Object.is(value,-0)&&(!Number.isInteger(value)||Number.isSafeInteger(value)),'unsafe/nonfinite numeric value');
  else if(value&&typeof value==='object'){if(Array.isArray(value))need(value.length<=50000,'array bound exceeded');for(const [key,child]of Object.entries(value)){text(key);visit(child);}}
 };visit(parsed);return reviewCompositionSpeciesBundle(parsed);
}
/** Detach all originals before the first await. Freshly reruns the existing
 * four-original annual reviewer; no prior attachment flag grants authority. */
export async function readAnnualSpeciesBiology(input:Uint8Array,annual:AnnualSpeciesAttachment,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AnnualSpeciesBiologyAttachment>{
 const originalBytes=snapshot(input,ANNUAL_SPECIES_BIOLOGY_MAX_BYTES);
 const originals={refinement:snapshot(annual.originals.refinement,33554432),speciesCompositionLedger:snapshot(annual.originals.speciesCompositionLedger,33554432),compositionSource:snapshot(annual.originals.compositionSource,16777216),annualBody:snapshot(annual.originals.annualBody,16777216)};
 const context={...owner,envelopeBytes:snapshot(owner.envelopeBytes,1048576),annualBytes:snapshot(owner.annualBytes,16777216)},guard=()=>need(current(),'request retired');guard();
 const fresh=await reviewAnnualSpeciesPopulationOriginals(originals,context);guard();
 const bundle=strictBundle(originalBytes),sha256=await compositionSha256(originalBytes);guard();
 need(sha256===fresh.refinement.speciesSource.bundleSha256,'original Species bundle bytes do not match the exact refinement bundle pin');
 const definitions=new Map<string,JsonObject>(bundle.species.map((row:JsonObject)=>[refKey(row),row]));
 const selected:AnnualSpeciesBiologyDefinition[]=fresh.refinement.anchor.population.assignments.map((assignment:JsonObject)=>{
  const definition=definitions.get(refKey(assignment.species));need(definition,'exact anchor species ID/revision absent from the supplied bundle');
  return {id:definition!.id,revision:definition!.revision,name:definition!.name,validFromNs:definition!.temporal.validFromNs,validUntilNs:definition!.temporal.validUntilNs,
   lineageId:definition!.lineage.id,parents:definition!.lineage.parents.map((parent:Ref)=>({id:parent.id,revision:parent.revision}))};
 });guard();
 return {status:'exact-bundle-declarations-reviewed',originalBytes,sha256,sourceBytes:originalBytes.length,refinementSha256:fresh.refinement.refinementSha256,definitions:freezeAtlasSettlementData(selected),
  review:Object.freeze({originalBundlePinMatched:true,exactAnchorRevisionsResolved:true,biologicalTruthVerified:false,artifactBytesVerified:false,rightsVerified:false,currentPlanetOccupancyEstablished:false,refinementChanged:false})};
}
/** Full exact inspected sample time, independent of the Atlas current date. */
export function annualSpeciesBiologicalInterval(definition:AnnualSpeciesBiologyDefinition,inspectedSampleNs:bigint):'within-authored-interval'|'outside-authored-interval'{
 return inspectedSampleNs>=BigInt(definition.validFromNs)&&(definition.validUntilNs===null||inspectedSampleNs<BigInt(definition.validUntilNs))?'within-authored-interval':'outside-authored-interval';
}
