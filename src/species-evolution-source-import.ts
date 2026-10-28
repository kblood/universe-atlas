/** Atlas owns direct byte/location review. This never admits science claims. */
import {parseUniqueJson} from './unique-json.ts';
import {associationSha256,sameAssociationJson as equal} from './species-association-bytes.ts';
import {closed,list,digest,reviewCompositionSpeciesBundle,type JsonObject} from './species-composition-sources.ts';
import {reviewAtlasEvolutionEvent,type EvolutionRow,type SpeciesEvolutionPacket} from './species-evolution-import.ts';
import {readAtlasEvolutionSourceArchive,EVOLUTION_SOURCE_LIMITS as limits,EVOLUTION_SOURCE_PATHS as paths,evolutionSourceFailure as fail} from './species-evolution-source-bytes.ts';

type Artifact={sha256:string;path:string;byteLength:number;format:'json'|'opaque'};
export type AtlasEvolutionSourceAttachment={originalZip:Uint8Array;originalEntries:ReadonlyMap<string,Uint8Array>;artifacts:Artifact[];receipt:JsonObject;eventPath:string};
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const bytesEqual=(a:Uint8Array,b:Uint8Array)=>a.length===b.length&&a.every((byte,index)=>byte===b[index]);
/** Pointer tokens use own properties only; array indexes must be canonical. */
function locationExists(value:any,pointer:string):boolean{
  if(pointer==='')return true;
  for(const encoded of pointer.slice(1).split('/')){
    const token=encoded.replace(/~1/g,'/').replace(/~0/g,'~');
    if(Array.isArray(value)&&(!/^(0|[1-9][0-9]*)(?![\s\S])/.test(token)||!Number.isSafeInteger(Number(token))||Number(token)>=value.length))return false;
    if(!value||typeof value!=='object'||!Object.hasOwn(value,token))return false;
    value=value[token];
  }return true;
}
function parse(bytes:Uint8Array,budget:{remaining:number}):any{
  const value=parseUniqueJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),limits.depth,budget);
  const visit=(item:unknown):void=>{
    if(typeof item==='number'&&!Number.isFinite(item))fail('nonfinite JSON number');
    if(item&&typeof item==='object')for(const child of Object.values(item))visit(child);
  };visit(value);return value;
}
/** Require the inspected retained event object, its canonical ZIP entry and the
 * original bundle bytes. Matching parsed JSON alone never establishes this join. */
export async function readAtlasEvolutionSourceAttachment(file:Blob|Uint8Array,packet:SpeciesEvolutionPacket,row:EvolutionRow):Promise<AtlasEvolutionSourceAttachment>{
  const index=packet.events.indexOf(row);if(index<0)fail('inspected event is not retained in this packet');
  const eventPath=`events/event-${String(index+1).padStart(3,'0')}.json`;
  const retainedBundle=packet.originalEntries.get(paths.bundle),retainedEvent=packet.originalEntries.get(eventPath);
  if(!retainedBundle||!retainedEvent)fail('retained original event/bundle is unavailable');
  // Snapshot expected originals before asynchronous reads as well.
  const expectedBundle=new Uint8Array(retainedBundle),expectedEvent=new Uint8Array(retainedEvent);
  const sourcePin={...row.source},bundlePin={...packet.overlay.sources.speciesBundle};
  const archive=await readAtlasEvolutionSourceArchive(file),entries=archive.entries;
  const bundleBytes=entries.get(paths.bundle)!,eventBytes=entries.get(paths.event)!,receiptBytes=entries.get(paths.receipt)!;
  if(!bytesEqual(bundleBytes,expectedBundle)||!bytesEqual(eventBytes,expectedEvent))fail('source bundle/event bytes differ from this inspected evolution entry');
  const [bundleSha256,eventSha256]=await Promise.all([associationSha256(bundleBytes),associationSha256(eventBytes)]);
  if(bundleSha256!==bundlePin.sha256||bundleBytes.length!==bundlePin.byteLength||eventSha256!==sourcePin.sha256||eventBytes.length!==sourcePin.byteLength)fail('retained source hash/length pin differs');
  const imported=parse(receiptBytes,{remaining:limits.nodes});
  const interpretations=list(imported?.artifacts,255),artifacts:Artifact[]=[],seen=new Set<string>();
  let jsonBytes=bundleBytes.length+eventBytes.length;
  for(const value of interpretations){
    const item=closed(value,['sha256','path','byteLength','format'],'direct source interpretation'),sha256=digest(item.sha256),path=`artifacts/${sha256}.bin`;
    if(seen.has(sha256)||item.path!==path||!['json','opaque'].includes(item.format))fail('duplicate digest or unsupported direct source path/format');
    const bytes=entries.get(path);if(!bytes||item.byteLength!==bytes.length)fail('direct source bytes/length missing or different');
    if(item.format==='json')jsonBytes+=bytes.length;
    seen.add(sha256);artifacts.push({sha256,path,byteLength:bytes.length,format:item.format});
  }
  if(jsonBytes>limits.json)fail('JSON exceeds aggregate 16 MiB');
  if(entries.size!==3+artifacts.length)fail('unlisted direct source entries');
  artifacts.sort((a,b)=>compare(a.sha256,b.sha256));
  const budget={remaining:limits.nodes},bundle=reviewCompositionSpeciesBundle(parse(bundleBytes,budget));
  const event=reviewAtlasEvolutionEvent(parse(eventBytes,budget),bundle,bundleSha256);
  if(!equal(event,row.proposal))fail('inspected event declaration differs');
  const declared=new Set<string>(event.provenance.sourceArtifacts.map((item:JsonObject)=>item.sha256));declared.delete(bundleSha256);
  if(declared.size!==artifacts.length||artifacts.some(item=>!declared.has(item.sha256)))fail('direct artifacts must exactly cover all declared non-bundle sources');
  const sources=new Map<string,{format:string;value:any}>([[bundleSha256,{format:'json',value:bundle}]]);
  for(const item of artifacts){
    const bytes=entries.get(item.path)!;if(await associationSha256(bytes)!==item.sha256)fail('direct source SHA-256 mismatch');
    sources.set(item.sha256,{format:item.format,value:item.format==='json'?parse(bytes,budget):undefined});
  }
  const pointers=new Map<string,{sha256:string;sourcePath:string}>();
  const add=(item:JsonObject)=>pointers.set(JSON.stringify([item.sourceArtifactSha256,item.sourcePath]),{sha256:item.sourceArtifactSha256,sourcePath:item.sourcePath});
  for(const item of event.provenance.evidence)add(item);
  if(event.environment.status==='declared')for(const item of event.environment.inputs)add(item);
  const locations=[...pointers.values()].sort((a,b)=>compare(a.sha256,b.sha256)||compare(a.sourcePath,b.sourcePath)).map(item=>{
    const source=sources.get(item.sha256);
    if(!source||item.sourcePath!==''&&(source.format!=='json'||!locationExists(source.value,item.sourcePath)))fail('referenced JSON pointer is not addressable in the explicit source interpretation');
    return{...item,kind:item.sourcePath===''?'whole-stream':'json-location',status:'addressed'};
  });
  // These flags describe the declaration reviewer, whose checks were rerun above.
  // Successful byte review does not rewrite its serialized false science flags.
  const review={status:'declarations-valid',integrationStatus:'proposal-only',contextReview:'declarations-valid',sourceBytesVerified:false,inputBytesVerified:false,
    artifactHashesVerified:false,evidenceVerified:false,algorithmReplayVerified:false,biologicalCausationVerified:false,inheritanceVerified:false,scientificValidation:'verification-needed'};
  const receipt={version:'species-evolution-event-source-package-review-1',closure:'listed-json-and-direct-event-source-artifacts-only',
    byteVerificationPolicy:'sha256-original-listed-json-and-direct-event-source-artifact-bytes-1',listedJsonBytesVerified:true,directSourceArtifactBytesVerified:true,referencedLocationsAddressed:true,
    speciesBundleArtifactClosureVerified:false,evidenceVerified:false,rightsVerified:false,sourceAuthenticityVerified:false,scientificValidation:'verification-needed',integration:'not-integrated',
    sources:[{role:'species-bundle',path:paths.bundle,sha256:bundleSha256,byteLength:bundleBytes.length},{role:'evolution-event',path:paths.event,sha256:eventSha256,byteLength:eventBytes.length}],artifacts,locations,review};
  if(!equal(imported,receipt))fail('complete receipt differs from independent original-byte/context/location review');
  return{originalZip:archive.bytes,originalEntries:entries,artifacts,receipt,eventPath};
}
