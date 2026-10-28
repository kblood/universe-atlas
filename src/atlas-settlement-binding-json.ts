/** Finite parsed-JSON identity for authored Atlas points and physical evidence.
 * This is a different encoding from Civ's integer-only canonical JSON. It uses
 * JSON.stringify's spelling of each finite number, sorted object keys and the
 * original array order. It does not preserve transport whitespace or lexemes. */
import {parseUniqueJson} from './unique-json.ts';

export const ATLAS_SETTLEMENT_JSON_ENCODING = 'atlas-finite-json-utf8-no-newline-1';
export const ATLAS_SETTLEMENT_JSON_LIMITS = Object.freeze({bytes:1024*1024, depth:32,
  nodes:100_000, arrayEntries:10_000, stringUnits:65_536, textUnits:1024*1024});
export type AtlasFiniteJson = null|boolean|number|string|AtlasFiniteJson[]|{[key:string]:AtlasFiniteJson};
export type AtlasSettlementJsonPin = Readonly<{schemaVersion:string;
  encoding:typeof ATLAS_SETTLEMENT_JSON_ENCODING; sha256:string; byteLength:number}>;

const fail = (message:string):never => {throw new TypeError(`Atlas settlement JSON: ${message}`);};
function wellFormed(value:string):boolean {
  for(let i=0;i<value.length;i++){
    const unit=value.charCodeAt(i);
    if(unit>=0xD800&&unit<=0xDBFF){const next=value.charCodeAt(++i);if(!(next>=0xDC00&&next<=0xDFFF))return false;}
    else if(unit>=0xDC00&&unit<=0xDFFF)return false;
  }
  return true;
}

/** Detach before validation: getters, exotic prototypes, sparse arrays, symbol
 * keys, hidden fields and cycles are rejected without invoking accessors. */
export function copyAtlasSettlementJson(value:unknown):AtlasFiniteJson {
  const limits=ATLAS_SETTLEMENT_JSON_LIMITS, ancestors=new Set<object>();let nodes=0,units=0;
  const text=(value:string):string=>{
    units+=value.length;
    if(value.length>limits.stringUnits||units>limits.textUnits||!wellFormed(value))fail('text budget or Unicode violation');
    return value;
  };
  const visit=(value:unknown,depth:number):AtlasFiniteJson=>{
    if(++nodes>limits.nodes||depth>limits.depth)fail('node/depth budget exceeded');
    if(value===null||typeof value==='boolean')return value;
    if(typeof value==='string')return text(value);
    if(typeof value==='number'){
      if(!Number.isFinite(value)||Object.is(value,-0))fail('finite numbers without negative zero required');
      return value;
    }
    if(!value||typeof value!=='object'||ancestors.has(value))return fail('plain acyclic JSON required');
    const array=Array.isArray(value), prototype=Object.getPrototypeOf(value), keys=Reflect.ownKeys(value);
    if(array?prototype!==Array.prototype:prototype!==Object.prototype&&prototype!==null)fail('plain records and arrays required');
    if(array&&(value.length>limits.arrayEntries||keys.length!==value.length+1))fail('dense bounded arrays required');
    const out:AtlasFiniteJson[]|{[key:string]:AtlasFiniteJson}=array?[]:Object.create(null);
    ancestors.add(value);
    for(const key of keys){
      if(array&&key==='length')continue;
      if(typeof key!=='string')return fail('own enumerable data properties required');
      const descriptor=Object.getOwnPropertyDescriptor(value,key);
      if(!descriptor)return fail('own enumerable data properties required');
      if(!('value' in descriptor)||!descriptor.enumerable)return fail('own enumerable data properties required');
      if(array&&(!/^(0|[1-9][0-9]*)$/.test(key)||Number(key)>=value.length))fail('dense arrays without extra fields required');
      text(key);
      Object.defineProperty(out,key,{value:visit(descriptor.value,depth+1),enumerable:true,writable:true,configurable:true});
    }
    ancestors.delete(value);return out;
  };
  return visit(value,0);
}

function encode(value:AtlasFiniteJson):string {
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(encode).join(',')+']';
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+encode(value[key]!)).join(',')+'}';
}

export function atlasSettlementCanonicalJson(value:unknown):string {
  const json=encode(copyAtlasSettlementJson(value));
  if(new TextEncoder().encode(json).length>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)fail('canonical byte budget exceeded');
  return json;
}

export function parseAtlasSettlementJson(source:string):AtlasFiniteJson {
  if(typeof source!=='string'||!source.length||new TextEncoder().encode(source).length>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)fail('source must be 1 byte..1 MiB');
  const value=copyAtlasSettlementJson(parseUniqueJson(source,ATLAS_SETTLEMENT_JSON_LIMITS.depth));
  // Escaped source text and normalized parsed identity have separate budgets.
  atlasSettlementCanonicalJson(value);return value;
}

export async function atlasSettlementSha256(bytes:Uint8Array):Promise<string> {
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.slice().buffer));
  return [...hash].map(value=>value.toString(16).padStart(2,'0')).join('');
}

export async function atlasSettlementCanonicalPin(value:unknown,schemaVersion:string):Promise<AtlasSettlementJsonPin> {
  if(typeof schemaVersion!=='string'||!schemaVersion.trim()||schemaVersion.length>256)fail('invalid schema version');
  const bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(value));
  return Object.freeze({schemaVersion,encoding:ATLAS_SETTLEMENT_JSON_ENCODING,sha256:await atlasSettlementSha256(bytes),byteLength:bytes.length});
}
