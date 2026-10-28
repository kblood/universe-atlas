/** Atlas-owned reader for Species' deterministic biological ZIP. No editor imports,
 * extraction, receipt authority, or resource loading. Retains one bounded package. */
import {compositionJson,compositionSha256} from './species-composition-bytes.ts';
import {reviewCompositionSpeciesBundle,refKey,type JsonObject} from './species-composition-sources.ts';
import type {CompositionAssignment,SpeciesCompositionPacket} from './species-composition-import.ts';

export const BIOLOGICAL_PACKAGE_LIMITS=Object.freeze({archive:128*1024*1024,entries:512,bundle:4*1024*1024,receipt:1024*1024});
export type BiologicalPackage={bundle:JsonObject;bundleSha256:string;archiveSha256:string;byteLength:number;originalBytes:Uint8Array;
  entries:ReadonlyMap<string,Uint8Array>;artifactCount:number};
export type SpecimenCandidate={representation:JsonObject;assignment:CompositionAssignment;individual:JsonObject|null;bytes:Uint8Array};
function fail(message:string):never {throw new TypeError(`Species biological package: ${message}`);}
const table=Uint32Array.from({length:256},(_,index)=>{let value=index;for(let bit=0;bit<8;bit++)value=value&1?0xedb88320^(value>>>1):value>>>1;return value>>>0;});
function crc32(bytes:Uint8Array):number {let crc=0xffffffff;for(const byte of bytes)crc=table[(crc^byte)&255]!^(crc>>>8);return (crc^0xffffffff)>>>0;}
function pathFrom(bytes:Uint8Array):string {
  if(!bytes.length||bytes.length>240||bytes.some(byte=>byte>127))fail('paths must be bounded ASCII');
  const name=new TextDecoder().decode(bytes);
  if(!/^[A-Za-z0-9._/-]+$/.test(name)||name.startsWith('/')||name.split('/').some(part=>!part||part==='.'||part==='..'||part.endsWith('.')||/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(part.split('.')[0]!)))fail('unsafe package path');
  return name;
}
function readArchive(bytes:Uint8Array):Map<string,Uint8Array> {
  if(bytes.length<22)fail('ZIP is shorter than its end record');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),end=bytes.length-22;
  const u16=(at:number)=>view.getUint16(at,true),u32=(at:number)=>view.getUint32(at,true);
  const bounds=(at:number,length:number,limit:number)=>{if(!Number.isSafeInteger(at)||!Number.isSafeInteger(length)||at<0||length<0||at+length>limit)fail('ZIP section bounds invalid');};
  if(u32(end)!==0x06054b50||u16(end+4)!==0||u16(end+6)!==0||u16(end+8)!==u16(end+10)||u16(end+20)!==0)fail('require a single-disk ZIP without comments');
  const count=u16(end+10),centralAt=u32(end+16),centralSize=u32(end+12);
  if(!count||count>BIOLOGICAL_PACKAGE_LIMITS.entries||centralAt===0xffffffff||centralSize===0xffffffff)fail('entry limit or ZIP64 unsupported');
  bounds(centralAt,centralSize,end);if(centralAt+centralSize!==end)fail('central directory span differs');
  const entries=new Map<string,Uint8Array>(),folded=new Set<string>(),directories=new Map<string,string>();let central=centralAt,local=0,previous='';
  for(let index=0;index<count;index++){
    bounds(central,46,end);
    if(u32(central)!==0x02014b50||u16(central+4)!==20||u16(central+6)!==20||u16(central+8)!==0||u16(central+10)!==0||u16(central+12)!==0||u16(central+14)!==0||u16(central+30)!==0||u16(central+32)!==0||u16(central+34)!==0||u16(central+36)!==0||u32(central+38)!==0)fail('unsupported ZIP metadata, compression, descriptor, encryption or file type');
    const length=u32(central+24),nameLength=u16(central+28),checksum=u32(central+16);
    bounds(central+46,nameLength,end);const name=pathFrom(bytes.subarray(central+46,central+46+nameLength));
    if(name<=previous||folded.has(name.toLowerCase()))fail('paths must be lexical and unique without case collisions');previous=name;folded.add(name.toLowerCase());
    const parts=name.split('/');for(let depth=1;depth<parts.length;depth++){
      const spelling=parts.slice(0,depth).join('/'),lower=spelling.toLowerCase(),prior=directories.get(lower);
      if(prior&&prior!==spelling)fail('case-colliding directories');directories.set(lower,spelling);
    }
    if(length===0xffffffff||u32(central+20)!==length||u32(central+42)!==local)fail('ZIP64, conflicting sizes, overlap or reordered data');
    bounds(local,30+nameLength+length,centralAt);
    if(u32(local)!==0x04034b50||u16(local+4)!==20||u16(local+6)!==0||u16(local+8)!==0||u16(local+10)!==0||u16(local+12)!==0||u32(local+14)!==checksum||u32(local+18)!==length||u32(local+22)!==length||u16(local+26)!==nameLength||u16(local+28)!==0)fail('local/central ZIP headers disagree');
    for(let offset=0;offset<nameLength;offset++)if(bytes[local+30+offset]!==bytes[central+46+offset])fail('local/central paths disagree');
    const contents=bytes.subarray(local+30+nameLength,local+30+nameLength+length);
    if(crc32(contents)!==checksum)fail(`CRC32 mismatch: ${name}`);entries.set(name,contents);
    local+=30+nameLength+length;central+=46+nameLength;
  }
  if(central!==end||local!==centralAt)fail('undeclared or trailing ZIP data');
  for(const name of entries.keys()){const parts=name.toLowerCase().split('/');for(let depth=1;depth<parts.length;depth++)if(folded.has(parts.slice(0,depth).join('/')))fail('file/directory path collision');}
  return entries;
}
type PackageReviewPolicy={kind:'standalone'}|{kind:'context-pinned';expectedBundlePins:ReadonlySet<string>};
/** Shared structural review. Standalone inspection supplies no contextual join;
 * contextual callers must retain their required exact original-byte pins. */
async function reviewBiologicalPackage(file:Blob,policy:PackageReviewPolicy):Promise<BiologicalPackage> {
  if(file.size<22||file.size>BIOLOGICAL_PACKAGE_LIMITS.archive)fail('choose one ZIP of at most 128 MiB');
  const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size||bytes.length>BIOLOGICAL_PACKAGE_LIMITS.archive)fail('archive size changed');
  const entries=readArchive(bytes),bundleBytes=entries.get('bundle.json'),receipt=entries.get('review-receipt.json');
  if(!bundleBytes||!receipt||receipt.length>BIOLOGICAL_PACKAGE_LIMITS.receipt)fail('bundle.json and bounded review-receipt.json are required');
  const bundleSha256=await compositionSha256(bundleBytes);
  if(policy.kind==='context-pinned'&&!policy.expectedBundlePins.has(bundleSha256))fail('original bundle.json SHA-256 matches no retained composition Species bundle pin');
  const bundle=reviewCompositionSpeciesBundle(compositionJson(bundleBytes,BIOLOGICAL_PACKAGE_LIMITS.bundle,64,200000));
  // Receipt is retained verbatim as an untrusted author note, never verification.
  const declared=new Map<string,JsonObject>();
  const add=(artifact:JsonObject)=>{
    if(['bundle.json','review-receipt.json'].includes(artifact.path))fail('artifact uses a reserved path');
    const prior=declared.get(artifact.path);if(prior&&(prior.sha256!==artifact.sha256||prior.byteLength!==artifact.byteLength))fail('conflicting artifact declarations');declared.set(artifact.path,artifact);
  };
  for(const record of [...bundle.species,...bundle.individuals])for(const evidence of record.evidence)if(evidence.artifact)add(evidence.artifact);
  for(const representation of bundle.representations){if(representation.kind==='recipe-reference')add(representation.recipe.artifact);else{add(representation.artifacts.glb);if(representation.artifacts.sidecar)add(representation.artifacts.sidecar);representation.artifacts.supplementary.forEach(add);}}
  const expected=new Set(['bundle.json','review-receipt.json',...declared.keys()]);
  if(entries.size!==expected.size||[...entries.keys()].some(path=>!expected.has(path)))fail('archive differs from full declared artifact closure');
  for(const [path,artifact] of declared){const contents=entries.get(path);if(!contents||contents.length!==artifact.byteLength||await compositionSha256(contents)!==artifact.sha256)fail(`artifact length or SHA-256 mismatch: ${path}`);}
  return {bundle,bundleSha256,archiveSha256:await compositionSha256(bytes),byteLength:bytes.length,originalBytes:bytes,entries,artifactCount:declared.size};
}
/** The exact original bundle pin is the contextual join. A parsed/reformatted
 * equivalent bundle does not qualify. Empty pin sets reject every package. */
export async function readBiologicalPackage(file:Blob,expectedBundlePins:ReadonlySet<string>):Promise<BiologicalPackage> {
  return reviewBiologicalPackage(file,{kind:'context-pinned',expectedBundlePins});
}
/** Inspect a self-contained authored package without establishing any Atlas,
 * Civ, planet, time, occurrence or population association. */
export async function readStandaloneBiologicalPackage(file:Blob):Promise<BiologicalPackage> {
  return reviewBiologicalPackage(file,{kind:'standalone'});
}
/** Representations are alternatives, never chosen by order or by newer revision.
 * Individual applicability uses this packet's exact supplied observation instant. */
export function specimenCandidates(source:BiologicalPackage,packet:SpeciesCompositionPacket):SpecimenCandidate[] {
  if(source.bundleSha256!==packet.proposal.speciesBundle.sha256)return [];
  const individuals=new Map<string,JsonObject>(source.bundle.individuals.map((row:JsonObject)=>[refKey(row),row]));
  const candidates:SpecimenCandidate[]=[],assignments=new Map(packet.proposal.population.assignments.map(assignment=>[refKey(assignment.species),assignment]));
  for(const representation of source.bundle.representations){
    if(representation.kind==='recipe-reference')continue;
    const individual=representation.subject.kind==='individual'?individuals.get(refKey(representation.subject.ref))??null:null;
    if(representation.subject.kind==='individual'&&!individual)continue;
    const assignment=assignments.get(refKey(individual?individual.species:representation.subject.ref));if(!assignment)continue;
    if(individual&&(packet.effectiveNs<BigInt(individual.temporal.validFromNs)||individual.temporal.validUntilNs!==null&&packet.effectiveNs>=BigInt(individual.temporal.validUntilNs)))continue;
    const bytes=source.entries.get(representation.artifacts.glb.path);if(bytes)candidates.push({representation,assignment,individual,bytes});
  }
  return candidates;
}
