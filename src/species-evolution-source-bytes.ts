/** Exact stored ZIP subset for optional direct event sources. Nothing is extracted. */
export const EVOLUTION_SOURCE_LIMITS=Object.freeze({archive:72*1024*1024,entries:258,
  bundle:4*1024*1024,event:1024*1024,receipt:512*1024,artifact:16*1024*1024,
  artifacts:64*1024*1024,json:16*1024*1024,nodes:200000,depth:64});
export const EVOLUTION_SOURCE_PATHS=Object.freeze({bundle:'sources/species-bundle.json',event:'evolution-event.json',receipt:'evolution-source-review.json'});
export function evolutionSourceFailure(message:string):never{throw new TypeError(`Evolution direct sources: ${message}`);}
const fail=evolutionSourceFailure,limits=EVOLUTION_SOURCE_LIMITS;
const artifactPattern=/^artifacts\/[a-f0-9]{64}\.bin(?![\s\S])/;
const crcTable=Uint32Array.from({length:256},(_,index)=>{let n=index;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let n=0xffffffff;for(const byte of bytes)n=crcTable[(n^byte)&255]!^(n>>>8);return(n^0xffffffff)>>>0;}
export async function readAtlasEvolutionSourceArchive(file:Blob|Uint8Array){
  const size=file instanceof Uint8Array?file.byteLength:file.size;
  if(size<22||size>limits.archive)fail('ZIP must contain 22 bytes–72 MiB');
  const bytes=file instanceof Uint8Array?new Uint8Array(file):new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==size)fail('ZIP size changed');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
  const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
  const bounds=(at:number,length:number,limit:number)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(length)||at<0||length<0||at+length>limit)fail('ZIP section bounds invalid');};
  const count=u16(end+8);
  if(u32(end)!==0x06054b50||u16(end+4)!==0||u16(end+6)!==0||u16(end+20)!==0||count<3||count>limits.entries||u16(end+10)!==count)fail('require 3–258 entries in a single-disk ZIP without comments');
  const centralAt=u32(end+16),centralSize=u32(end+12);bounds(centralAt,centralSize,end);
  if(centralAt+centralSize!==end)fail('central directory span differs');
  const entries=new Map<string,Uint8Array>();let central=centralAt,local=0,previous='',artifactBytes=0;
  for(let i=0;i<count;i++){
    bounds(central,46,end);
    if(u32(central)!==0x02014b50||u16(central+4)!==20||u16(central+6)!==20||u16(central+8)!==0||u16(central+10)!==0||u16(central+12)!==0||u16(central+14)!==0||u16(central+30)!==0||u16(central+32)!==0||u16(central+34)!==0||u16(central+36)!==0||u32(central+38)!==0)fail('unsupported ZIP metadata/compression/encryption/type');
    const length=u32(central+24),nameLength=u16(central+28),checksum=u32(central+16);bounds(central+46,nameLength,end);
    if(!nameLength||nameLength>80)fail('unexpected path length');
    let name='';for(let j=0;j<nameLength;j++){const byte=bytes[central+46+j]!;if(byte>127)fail('non-ASCII path');name+=String.fromCharCode(byte);}
    const artifact=artifactPattern.test(name);
    const cap=name===EVOLUTION_SOURCE_PATHS.bundle?limits.bundle:name===EVOLUTION_SOURCE_PATHS.event?limits.event:name===EVOLUTION_SOURCE_PATHS.receipt?limits.receipt:artifact?limits.artifact:fail('unexpected/unsafe path');
    if(name<=previous||length>cap||!artifact&&!length||u32(central+20)!==length||u32(central+42)!==local)fail('conflicting ZIP sizes/order/path or entry cap');
    previous=name;if(artifact){artifactBytes+=length;if(artifactBytes>limits.artifacts)fail('direct artifacts exceed 64 MiB');}
    bounds(local,30+nameLength+length,centralAt);
    if(u32(local)!==0x04034b50||u16(local+4)!==20||u16(local+6)!==0||u16(local+8)!==0||u16(local+10)!==0||u16(local+12)!==0||u32(local+14)!==checksum||u32(local+18)!==length||u32(local+22)!==length||u16(local+26)!==nameLength||u16(local+28)!==0)fail('local/central ZIP headers disagree');
    for(let j=0;j<nameLength;j++)if(bytes[local+30+j]!==name.charCodeAt(j))fail('local path differs');
    // Views retain the one private archive snapshot, avoiding another 64 MiB copy.
    const contents=bytes.subarray(local+30+nameLength,local+30+nameLength+length);
    if(crc32(contents)!==checksum)fail('ZIP CRC32 mismatch');entries.set(name,contents);
    central+=46+nameLength;local+=30+nameLength+length;
  }
  if(central!==end||local!==centralAt||Object.values(EVOLUTION_SOURCE_PATHS).some(path=>!entries.has(path)))fail('missing fixed paths, overlap or undeclared/trailing data');
  return{bytes,entries};
}
