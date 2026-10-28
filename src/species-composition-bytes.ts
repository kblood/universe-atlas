/** Atlas-owned bounded byte boundary for the Species composition ZIP contract.
 * Does not extract files, execute providers, or import another repo's editor. */
import {parseUniqueJson} from './unique-json.ts';

export const SPECIES_COMPOSITION_LIMITS = Object.freeze({archive:55*1024*1024,
  species:4*1024*1024,atlas:1024*1024,civilization:16*1024*1024,
  proposal:1024*1024,receipt:32*1024*1024});
export const COMPOSITION_PATHS = ['composition-proposal.json','composition-review.json',
  'sources/atlas-envelope.json','sources/civilization-observations.json','sources/species-bundle.json'] as const;
export function compositionFailure(message:string):never {throw new TypeError(`Species composition: ${message}`);}
export async function compositionSha256(bytes:Uint8Array):Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes.slice().buffer))].map(value=>value.toString(16).padStart(2,'0')).join('');
}
export function sameCompositionJson(left:unknown,right:unknown):boolean {
  if(Object.is(left,right))return true;
  if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
  const a=left as Record<string,unknown>,b=right as Record<string,unknown>,keys=Object.keys(a).sort(),other=Object.keys(b).sort();
  return keys.length===other.length&&keys.every((key,index)=>key===other[index]&&sameCompositionJson(a[key],b[key]));
}
export function compositionJson(bytes:Uint8Array,maxBytes:number,depth:number,nodes:number):unknown {
  if(!bytes.length||bytes.length>maxBytes)compositionFailure('JSON entry is empty or exceeds its byte cap');
  const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes),depth);
  let count=0,text=0;
  const visit=(item:unknown):void=>{
    if(++count>nodes)compositionFailure('JSON value budget exceeded');
    if(typeof item==='string'){text+=item.length;if(item.length>65536||text>16*1024*1024)compositionFailure('JSON text budget exceeded');}
    else if(typeof item==='number'&&!Number.isFinite(item))compositionFailure('nonfinite JSON number');
    else if(item&&typeof item==='object')for(const child of Object.values(item))visit(child);
  };
  visit(value);return value;
}
const crcTable=Uint32Array.from({length:256},(_,index)=>{let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
function crc32(bytes:Uint8Array):number {let crc=0xffffffff;for(const byte of bytes)crc=crcTable[(crc^byte)&255]!^(crc>>>8);return (crc^0xffffffff)>>>0;}
/** The five exact ASCII paths remove general path/extraction ambiguity entirely. */
export async function readSpeciesCompositionArchive(file:Blob|Uint8Array):Promise<{bytes:Uint8Array;entries:Map<string,Uint8Array>}> {
  const size=file instanceof Uint8Array?file.byteLength:file.size;
  if(size<22||size>SPECIES_COMPOSITION_LIMITS.archive)compositionFailure('ZIP must be between 22 bytes and 55 MiB');
  const bytes=file instanceof Uint8Array?file.slice():new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==size||bytes.length>SPECIES_COMPOSITION_LIMITS.archive)compositionFailure('ZIP size changed or exceeds cap');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
  const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
  const bounds=(at:number,length:number,limit:number)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(length)||at<0||length<0||at+length>limit)compositionFailure('ZIP section bounds invalid');};
  if(u32(end)!==0x06054b50||u16(end+4)!==0||u16(end+6)!==0||u16(end+8)!==5||u16(end+10)!==5||u16(end+20)!==0)compositionFailure('require an exact five-entry single-disk ZIP without comments');
  const centralAt=u32(end+16),centralSize=u32(end+12);bounds(centralAt,centralSize,end);
  if(centralAt+centralSize!==end)compositionFailure('ZIP central directory span differs');
  const entries=new Map<string,Uint8Array>();let central=centralAt,local=0;
  for(const expected of COMPOSITION_PATHS){
    bounds(central,46,end);
    if(u32(central)!==0x02014b50||u16(central+4)!==20||u16(central+6)!==20||u16(central+8)!==0||u16(central+10)!==0||u16(central+12)!==0||u16(central+14)!==0||u16(central+30)!==0||u16(central+32)!==0||u16(central+34)!==0||u16(central+36)!==0||u32(central+38)!==0)compositionFailure('unsupported ZIP metadata/compression/encryption/type');
    const length=u32(central+24),nameLength=u16(central+28),checksum=u32(central+16);bounds(central+46,nameLength,end);
    if(length===0xffffffff||u32(central+20)!==length||u32(central+42)!==local||nameLength!==expected.length)compositionFailure('ZIP64, conflicting sizes/order or wrong path');
    for(let index=0;index<nameLength;index++)if(bytes[central+46+index]!==expected.charCodeAt(index))compositionFailure('ZIP has an unexpected/unsafe/nonlexical path');
    bounds(local,30+nameLength+length,centralAt);
    if(u32(local)!==0x04034b50||u16(local+4)!==20||u16(local+6)!==0||u16(local+8)!==0||u16(local+10)!==0||u16(local+12)!==0||u32(local+14)!==checksum||u32(local+18)!==length||u32(local+22)!==length||u16(local+26)!==nameLength||u16(local+28)!==0)compositionFailure('ZIP local/central headers disagree');
    for(let index=0;index<nameLength;index++)if(bytes[local+30+index]!==expected.charCodeAt(index))compositionFailure('ZIP local path disagrees');
    const contents=bytes.slice(local+30+nameLength,local+30+nameLength+length);
    if(crc32(contents)!==checksum)compositionFailure('ZIP CRC32 mismatch');entries.set(expected,contents);
    local+=30+nameLength+length;central+=46+nameLength;
  }
  if(local!==centralAt||central!==end)compositionFailure('ZIP has overlap, undeclared/trailing data or inconsistent sizes');
  return {bytes,entries};
}
