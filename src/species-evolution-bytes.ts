/** Exact deterministic Species evolution packet ZIP. No extraction or general paths. */
import {associationFailure as fail} from './species-association-bytes.ts';

export const EVOLUTION_LIMITS=Object.freeze({archive:96*1024*1024,projection:32*1024*1024,
  overlay:32*1024*1024,receipt:1024*1024,event:1024*1024,aggregate:8*1024*1024});
const fixedPaths=['evolution-review.json','planet-evolution-overlay.json','planet-timeline-projection.json',
  'sources/atlas-envelope.json','sources/civilization-observations.json','sources/species-bundle.json'];
const crcTable=Uint32Array.from({length:256},(_,index)=>{let n=index;for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc32(bytes:Uint8Array){let n=0xffffffff;for(const byte of bytes)n=crcTable[(n^byte)&255]!^(n>>>8);return(n^0xffffffff)>>>0;}
function entryLimit(path:string):number{
  if(path.startsWith('events/'))return EVOLUTION_LIMITS.event;
  switch(path){case 'evolution-review.json':return EVOLUTION_LIMITS.receipt;
    case 'planet-evolution-overlay.json':return EVOLUTION_LIMITS.overlay;
    case 'planet-timeline-projection.json':return EVOLUTION_LIMITS.projection;
    case 'sources/species-bundle.json':return 4*1024*1024;
    case 'sources/atlas-envelope.json':return 1024*1024;
    case 'sources/civilization-observations.json':return 16*1024*1024;
    default:return fail('unexpected evolution path');}
}
export async function readSpeciesEvolutionArchive(file:Blob|Uint8Array){
  const size=file instanceof Uint8Array?file.byteLength:file.size;
  if(size<22||size>EVOLUTION_LIMITS.archive)fail('evolution ZIP must contain 22 bytes–96 MiB');
  const bytes=file instanceof Uint8Array?file.slice():new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==size||bytes.length>EVOLUTION_LIMITS.archive)fail('evolution ZIP size changed');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
  const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
  const bounds=(at:number,length:number,limit:number)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(length)||at<0||length<0||at+length>limit)fail('evolution ZIP bounds invalid');};
  if(u32(end)!==0x06054b50||u16(end+4)!==0||u16(end+6)!==0||u16(end+20)!==0)fail('require single-disk evolution ZIP without comments');
  const count=u16(end+8);
  if(count<7||count>38||u16(end+10)!==count)fail('require six fixed entries plus 1–32 events');
  const paths=[...fixedPaths,...Array.from({length:count-6},(_,i)=>`events/event-${String(i+1).padStart(3,'0')}.json`)].sort();
  const centralAt=u32(end+16),centralSize=u32(end+12);bounds(centralAt,centralSize,end);
  if(centralAt+centralSize!==end)fail('evolution central directory span differs');
  const entries=new Map<string,Uint8Array>();let central=centralAt,local=0,totalEvents=0;
  for(const expected of paths){
    bounds(central,46,end);
    if(u32(central)!==0x02014b50||u16(central+4)!==20||u16(central+6)!==20||u16(central+8)!==0||u16(central+10)!==0||u16(central+12)!==0||u16(central+14)!==0||u16(central+30)!==0||u16(central+32)!==0||u16(central+34)!==0||u16(central+36)!==0||u32(central+38)!==0)fail('unsupported evolution ZIP metadata/compression/encryption/type');
    const length=u32(central+24),nameLength=u16(central+28),checksum=u32(central+16);bounds(central+46,nameLength,end);
    if(!length||length>entryLimit(expected)||u32(central+20)!==length||u32(central+42)!==local||nameLength!==expected.length)fail('evolution ZIP conflicting size/order/path or entry cap');
    if(expected.startsWith('events/')){totalEvents+=length;if(totalEvents>EVOLUTION_LIMITS.aggregate)fail('events exceed 8 MiB aggregate');}
    for(let i=0;i<nameLength;i++)if(bytes[central+46+i]!==expected.charCodeAt(i))fail('evolution ZIP has unexpected/unsafe/nonlexical path');
    bounds(local,30+nameLength+length,centralAt);
    if(u32(local)!==0x04034b50||u16(local+4)!==20||u16(local+6)!==0||u16(local+8)!==0||u16(local+10)!==0||u16(local+12)!==0||u32(local+14)!==checksum||u32(local+18)!==length||u32(local+22)!==length||u16(local+26)!==nameLength||u16(local+28)!==0)fail('evolution ZIP headers disagree');
    for(let i=0;i<nameLength;i++)if(bytes[local+30+i]!==expected.charCodeAt(i))fail('evolution local path disagrees');
    const contents=bytes.slice(local+30+nameLength,local+30+nameLength+length);
    if(crc32(contents)!==checksum)fail('evolution ZIP CRC32 mismatch');entries.set(expected,contents);
    local+=30+nameLength+length;central+=46+nameLength;
  }
  if(local!==centralAt||central!==end)fail('evolution ZIP has overlap, undeclared or trailing data');
  return{bytes,entries};
}
