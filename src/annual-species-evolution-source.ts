/** Exact annual context for optional direct event bytes. No association is fabricated. */
import {readAnnualSpeciesEvolution,type AnnualSpeciesEvolutionAttachment,type AnnualEvolutionRow} from './annual-species-evolution-import.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import {reviewAtlasEvolutionSourceOriginals,type AtlasEvolutionSourceOriginals} from './species-evolution-source-originals.ts';
import {EVOLUTION_SOURCE_LIMITS} from './species-evolution-source-bytes.ts';
const sameBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual evolution direct sources: ${message}`);};
function snapshot(bytes:Uint8Array,max:number):Uint8Array{
 need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original missing or exceeds byte limit');
 need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return bytes.slice();
}
/** Fresh annual, strict bundle and selected event review precedes the common
 * ZIP review. The result retains one private ZIP; entry views share its storage. */
export async function reviewAnnualEvolutionSource(file:Blob|Uint8Array,annual:AnnualSpeciesAttachment,biology:AnnualSpeciesBiologyAttachment,events:AnnualSpeciesEvolutionAttachment,row:AnnualEvolutionRow,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AtlasEvolutionSourceOriginals>{
 need(events.events.includes(row),'event is not this retained annual attachment entry');
 const size=file instanceof Uint8Array?file.byteLength:file.size;need(size>=22&&size<=EVOLUTION_SOURCE_LIMITS.archive,'ZIP must contain 22 bytes–72 MiB');
 const source=file instanceof Uint8Array?snapshot(file,EVOLUTION_SOURCE_LIMITS.archive):file;
 const eventBytes=snapshot(row.originalBytes,EVOLUTION_SOURCE_LIMITS.event),bundleBytes=snapshot(biology.originalBytes,EVOLUTION_SOURCE_LIMITS.bundle);
 const pin={id:row.id,revision:row.revision,instantNs:row.instantNs,sha256:row.sha256,byteLength:row.byteLength},bundlePin=biology.sha256,refinementPin=events.refinementSha256;
 const guard=()=>need(current(),'owner/date/request retired');guard();
 const fresh=await readAnnualSpeciesEvolution([{name:row.name,bytes:eventBytes}],annual,{...biology,originalBytes:bundleBytes},owner,current);guard();
 const event=fresh.events[0];
 need(fresh.refinementSha256===refinementPin&&fresh.bundleSha256===bundlePin&&events.bundleSha256===bundlePin,'fresh annual/event/biology pins differ');
 need(event.id===pin.id&&event.revision===pin.revision&&event.instantNs===pin.instantNs&&event.sha256===pin.sha256&&event.byteLength===pin.byteLength,'fresh exact event original/identity differs');
 const result=await reviewAtlasEvolutionSourceOriginals(source,{bundle:bundleBytes,event:eventBytes,bundlePin:{sha256:bundlePin,byteLength:bundleBytes.length},eventPin:pin},current);guard();
 need(events.events.includes(row)&&events.refinementSha256===refinementPin&&events.bundleSha256===bundlePin&&biology.sha256===bundlePin&&biology.refinementSha256===refinementPin&&row.id===pin.id&&row.revision===pin.revision&&row.instantNs===pin.instantNs&&row.sha256===pin.sha256&&row.byteLength===pin.byteLength&&sameBytes(row.originalBytes,eventBytes)&&sameBytes(biology.originalBytes,bundleBytes),'retained exact originals/pins changed during review');
 return result;
}
