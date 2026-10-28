/** Optional authored event context; never a population or occurrence provider. */
import {readAnnualSpeciesBiology,type AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {reviewCompositionSpeciesBundle,refKey,type JsonObject} from './species-composition-sources.ts';
import {reviewAtlasEvolutionEvent} from './species-evolution-import.ts';
import {associationJsonBudget,associationSha256} from './species-association-bytes.ts';
import {parseUniqueJson} from './unique-json.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';

export const ANNUAL_SPECIES_EVOLUTION_LIMITS=Object.freeze({files:32,file:1024*1024,total:8*1024*1024});
type Ref=Readonly<{id:string;revision:number}>;
type Fact=Readonly<{species:Ref;factId:string;value:unknown;unit:string|null}>;
export type AnnualEvolutionChange=Readonly<{id:string;vocabulary:Readonly<{id:string;version:string}>;property:string;source:Fact|null;descendant:Fact}>;
export type AnnualEvolutionRow=Readonly<{name:string;originalBytes:Uint8Array;sha256:string;byteLength:number;id:string;revision:number;instantNs:string;sources:readonly Ref[];descendant:Ref;
 relationships:readonly Readonly<{assigned:Ref;relation:'assigned-exact-revision'|'ancestor-of-assigned'|'descendant-of-assigned'}>[];changes:readonly AnnualEvolutionChange[]}>;
export type AnnualSpeciesEvolutionAttachment=Readonly<{status:'authored-related-event-declarations-reviewed';refinementSha256:string;bundleSha256:string;sourceBytes:number;events:readonly AnnualEvolutionRow[];
 review:Readonly<{directEvidenceBytesVerified:false;biologicalCausationVerified:false;planetOccurrenceEstablished:false;populationEffectEstablished:false;refinementChanged:false}>}>;
const need=(value:unknown,message:string):void=>{if(!value)throw new TypeError(`Annual Species evolution: ${message}`);};
const ref=(row:JsonObject):Ref=>({id:row.id,revision:row.revision});
function snapshot(bytes:Uint8Array,max:number):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'missing/oversize original');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable original unsupported');return bytes.slice();}
function json(bytes:Uint8Array):JsonObject{
 need(!(bytes[0]===0xef&&bytes[1]===0xbb&&bytes[2]===0xbf),'UTF-8 BOM unsupported');
 const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),64,{remaining:200000});associationJsonBudget(value,200000);
 const visit=(item:unknown):void=>{if(typeof item==='string')need(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(item),'malformed Unicode');
  else if(typeof item==='number')need(!Number.isInteger(item)||Number.isSafeInteger(item),'unsafe integer');
  else if(item&&typeof item==='object')for(const [key,child]of Object.entries(item)){visit(key);visit(child);}};visit(value);return value as JsonObject;
}
function ancestors(start:Ref,graph:Map<string,JsonObject>):Set<string>{
 const seen=new Set<string>(),pending=[refKey(start)];while(pending.length){for(const parent of graph.get(pending.pop()!)!.lineage.parents){const key=refKey(parent);if(!seen.has(key)){seen.add(key);pending.push(key);}}}return seen;
}
/** Snapshot all event originals before awaiting. A prior attachment review never
 * substitutes for fresh four-original and exact-bundle review. Whole batch only. */
export async function readAnnualSpeciesEvolution(inputs:readonly {name:string;bytes:Uint8Array}[],annual:AnnualSpeciesAttachment,biology:AnnualSpeciesBiologyAttachment,owner:AnnualSpeciesOwner,current:()=>boolean):Promise<AnnualSpeciesEvolutionAttachment>{
 need(inputs.length>=1&&inputs.length<=ANNUAL_SPECIES_EVOLUTION_LIMITS.files,'select 1–32 event originals');
 let total=0;const originals=inputs.map(input=>{total+=input.bytes.length;need(total<=ANNUAL_SPECIES_EVOLUTION_LIMITS.total,'event originals exceed 8 MiB');return{name:input.name,bytes:snapshot(input.bytes,ANNUAL_SPECIES_EVOLUTION_LIMITS.file)};});
 const bundleBytes=snapshot(biology.originalBytes,4*1024*1024),bundlePin=biology.sha256,refinementPin=biology.refinementSha256,guard=()=>need(current(),'request retired');guard();
 const fresh=await readAnnualSpeciesBiology(bundleBytes,annual,owner,current);guard();
 need(fresh.sha256===bundlePin&&fresh.refinementSha256===refinementPin,'retained biological source identity differs from fresh annual review');
 // These detached bytes already passed the strict complete biology reader.
 const bundle=reviewCompositionSpeciesBundle(parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(bundleBytes),64,{remaining:1000000}));
 const graph=new Map<string,JsonObject>(bundle.species.map((row:JsonObject)=>[refKey(row),row])),assigned=fresh.definitions.map(ref),assignedAncestors=new Map<string,Set<string>>(assigned.map(row=>[refKey(row),ancestors(row,graph)])),used=new Set<string>();
 const events:AnnualEvolutionRow[]=[];
 for(const original of originals){
  guard();const event=reviewAtlasEvolutionEvent(json(original.bytes),bundle,fresh.sha256),key=refKey(event);need(!used.has(key),'duplicate event ID/revision');used.add(key);
  const descendantAncestors=ancestors(event.descendant,graph),descendantKey=refKey(event.descendant);
  const relationships:AnnualEvolutionRow['relationships'][number][]=[];
  for(const target of assigned){
   // A different revision of the same species ID is never a substitute.
   if(target.id===event.descendant.id&&target.revision!==event.descendant.revision)continue;
   const targetKey=refKey(target),relation=targetKey===descendantKey?'assigned-exact-revision':assignedAncestors.get(targetKey)!.has(descendantKey)?'ancestor-of-assigned':descendantAncestors.has(targetKey)?'descendant-of-assigned':null;
   if(relation)relationships.push({assigned:target,relation});
  }need(relationships.length,'descendant is not an exact assigned revision or its exact lineage ancestor/descendant; sibling branches and revision substitutions are excluded');
  const descendant=graph.get(descendantKey)!;
  const fact=(species:JsonObject,factId:string):Fact=>{const value=species.biology.facts.find((row:JsonObject)=>row.id===factId)!;return{species:ref(species),factId,value:value.value,unit:value.unit};};
  const changes:AnnualEvolutionChange[]=event.changes.map((change:JsonObject)=>({id:change.id,vocabulary:{id:change.vocabulary.id,version:change.vocabulary.version},property:change.property,
   source:change.source===null?null:fact(graph.get(refKey(change.source.species))!,change.source.factId),descendant:fact(descendant,change.descendantFactId)}));
  const sha256=await associationSha256(original.bytes);guard();
  events.push({name:original.name,originalBytes:original.bytes,sha256,byteLength:original.bytes.length,id:event.id,revision:event.revision,instantNs:event.temporal.instantNs,
   sources:freezeAtlasSettlementData(event.sources.map(ref)),descendant:freezeAtlasSettlementData(ref(event.descendant)),relationships:freezeAtlasSettlementData(relationships),changes:freezeAtlasSettlementData(changes)});
 }
 events.sort((left,right)=>{const a=BigInt(left.instantNs),b=BigInt(right.instantNs);return a<b?-1:a>b?1:left.id<right.id?-1:left.id>right.id?1:left.revision-right.revision;});guard();
 return{status:'authored-related-event-declarations-reviewed',refinementSha256:fresh.refinementSha256,bundleSha256:fresh.sha256,sourceBytes:total,events,
  review:Object.freeze({directEvidenceBytesVerified:false,biologicalCausationVerified:false,planetOccurrenceEstablished:false,populationEffectEstablished:false,refinementChanged:false})};
}
