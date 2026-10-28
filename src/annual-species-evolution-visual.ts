/** Annual context wrapper; no synthetic association or packet. */
import {readAnnualSpeciesEvolution,type AnnualSpeciesEvolutionAttachment,type AnnualEvolutionRow} from './annual-species-evolution-import.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import {reviewAtlasEvolutionVisualOriginals,type AtlasEvolutionVisualOriginals} from './species-evolution-visual-originals.ts';
const sameBytes=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((value,index)=>value===b[index]);
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual evolution visual: ${message}`);};
function snapshot(bytes:Uint8Array,max:number):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'original is missing or exceeds its byte limit');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return bytes.slice();}
/** Freshly replays the four annual originals, strict biology and selected original
 * event before the common complete sidecar/ZIP review. Only transient decoded
 * package state is returned; the caller retains originals and a small receipt. */
export async function reviewAnnualEvolutionVisual(sidecar:Uint8Array,biologicalZip:Uint8Array,annual:AnnualSpeciesAttachment,biology:AnnualSpeciesBiologyAttachment,events:AnnualSpeciesEvolutionAttachment,row:AnnualEvolutionRow,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AtlasEvolutionVisualOriginals>{
 need(events.events.includes(row),'event is not this retained annual attachment entry');
 const eventBytes=snapshot(row.originalBytes,1024*1024),bundleBytes=snapshot(biology.originalBytes,4*1024*1024),sidecarBytes=snapshot(sidecar,1024*1024),zipBytes=snapshot(biologicalZip,128*1024*1024);
 const pin={id:row.id,revision:row.revision,instantNs:row.instantNs,sha256:row.sha256,byteLength:row.byteLength},bundlePin=biology.sha256,refinementPin=events.refinementSha256,guard=()=>need(current(),'owner/date/request retired');guard();
 const fresh=await readAnnualSpeciesEvolution([{name:row.name,bytes:eventBytes}],annual,biology,owner,current);guard();const event=fresh.events[0];
 need(fresh.refinementSha256===refinementPin&&fresh.bundleSha256===bundlePin&&events.bundleSha256===bundlePin,'fresh annual/event/biology pins differ');
 need(event.id===pin.id&&event.revision===pin.revision&&event.instantNs===pin.instantNs&&event.sha256===pin.sha256&&event.byteLength===pin.byteLength,'fresh exact event original/identity differs');
 const result=await reviewAtlasEvolutionVisualOriginals({event:eventBytes,bundle:bundleBytes,sidecar:sidecarBytes,biologicalZip:zipBytes},current);guard();
 need(result.proposal.sources.event.sha256===pin.sha256&&result.proposal.sources.event.byteLength===pin.byteLength,'sidecar does not pin this exact retained event original');
 need(events.events.includes(row)&&row.id===pin.id&&row.revision===pin.revision&&row.instantNs===pin.instantNs&&row.sha256===pin.sha256&&row.byteLength===pin.byteLength&&sameBytes(row.originalBytes,eventBytes)&&sameBytes(biology.originalBytes,bundleBytes),'retained exact originals changed during review');
 return result;
}
