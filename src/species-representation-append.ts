/** Verify one direct Species Lab representation append against its exact source
 * package. Producer receipts remain untrusted declarations. */
import {readBiologicalPackage,readStandaloneBiologicalPackage,BIOLOGICAL_PACKAGE_LIMITS,type BiologicalPackage} from './species-biological-package.ts';
import {closed,digest,identifier,integer,refKey,text,type JsonObject} from './species-composition-sources.ts';
import {sameCompositionJson} from './species-composition-bytes.ts';
import {atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';

export const SPECIES_REPRESENTATION_APPEND_LIMITS=Object.freeze({
  retainedPackages:32*1024*1024,
  appendRecord:1024*1024,
});
type Ref={id:string;revision:number};
type Artifact={id:string;path:string;sha256:string;byteLength:number;mediaType:string};
export type SpeciesRepresentationAppendInput={
  compositionBytes:Uint8Array;
  appearanceBytes:Uint8Array;
  expectedCompositionBundleSha256:string;
  appendedRepresentation:Ref;
  appendRecordPath:string;
};
export type SpeciesRepresentationAppendReview={
  composition:BiologicalPackage;
  appearance:BiologicalPackage;
  appended:JsonObject;
  record:JsonObject;
  recordArtifact:Artifact;
  recordSha256:string;
  sourcePins:{compositionPackage:{sha256:string;byteLength:number};compositionBundle:{sha256:string;byteLength:number};appearancePackage:{sha256:string;byteLength:number};appearanceBundle:{sha256:string;byteLength:number};representation:{id:string;revision:number};glb:{sha256:string;byteLength:number}};
};
export type SpeciesRepresentationAppendCandidate=Readonly<{
  representation:Readonly<{id:string;revision:number}>;
  appendRecordPath:string;
  name:string;
}>;
const fail=(message:string):never=>{throw new TypeError(`Species representation append: ${message}`);};
function need(condition:unknown,message:string):asserts condition{if(!condition)fail(message);}
const same=(a:unknown,b:unknown):boolean=>sameCompositionJson(a,b);
function snapshot(value:Uint8Array):Uint8Array{
  need(value instanceof Uint8Array&&value.length>=22&&value.length<=BIOLOGICAL_PACKAGE_LIMITS.archive,'package ZIP missing or outside the 128 MiB archive bound');
  need(!(typeof SharedArrayBuffer!=='undefined'&&value.buffer instanceof SharedArrayBuffer),'shared mutable ZIP unsupported');
  return value.slice();
}
function exactRef(value:unknown,label:string):Ref{
  const row=closed(value,['id','revision'],label);identifier(row.id);integer(row.revision,1);return {id:row.id,revision:row.revision};
}
function artifact(value:unknown,label:string):Artifact{
  const row=closed(value,['id','path','sha256','byteLength','mediaType'],label);
  identifier(row.id);digest(row.sha256);integer(row.byteLength,1);text(row.mediaType,128);
  need(typeof row.path==='string'&&row.path.length>0&&row.path.length<=240,'invalid artifact path');
  return row as Artifact;
}
function artifactBytes(pkg:BiologicalPackage,value:Artifact,label:string):Uint8Array{
  const bytes=pkg.entries.get(value.path);
  need(bytes&&bytes.length===value.byteLength,'declared artifact bytes missing or wrong length');
  return bytes;
}
function assertDescriptorBytes(pkg:BiologicalPackage,value:Artifact,expected:Uint8Array,label:string):void{
  const bytes=artifactBytes(pkg,value,label);
  need(bytes.length===expected.length&&sameBytes(bytes,expected),`${label} does not reproduce the exact composition artifact bytes`);
}
function sameBytes(a:Uint8Array,b:Uint8Array):boolean{
  if(a.length!==b.length)return false;
  let difference=0;for(let i=0;i<a.length;i++)difference|=a[i]!^b[i]!;return difference===0;
}
function parseRecord(bytes:Uint8Array):JsonObject{
  need(bytes.length>0&&bytes.length<=SPECIES_REPRESENTATION_APPEND_LIMITS.appendRecord,'append record exceeds 1 MiB');
  const textValue=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  const parsed=parseAtlasSettlementJson(textValue);
  return closed(parsed,['version','operation','sourcePackage','sourceBundle','sourceReceipt','appended','subject','rationale','appearance','inputByteLengths','importedFiles','interpretation'],'append record');
}

/** Reopens both exact ZIPs, proves a one-record direct append, and checks the
 * producer's append record against actual package bytes. No receipt is trusted. */
export async function reviewSpeciesRepresentationAppendSources(input:SpeciesRepresentationAppendInput,current:()=>boolean=()=>true):Promise<SpeciesRepresentationAppendReview>{
  need(input&&typeof input==='object','source input required');
  need(input.compositionBytes instanceof Uint8Array&&input.appearanceBytes instanceof Uint8Array,'two exact package ZIPs required');
  need(input.compositionBytes!==input.appearanceBytes&&input.compositionBytes.buffer!==input.appearanceBytes.buffer,'composition and appearance ZIPs must not share mutable storage');
  const total=input.compositionBytes.length+input.appearanceBytes.length;
  need(total<=SPECIES_REPRESENTATION_APPEND_LIMITS.retainedPackages,'two retained packages exceed shared 32 MiB limit');
  const compositionBytes=snapshot(input.compositionBytes),appearanceBytes=snapshot(input.appearanceBytes);
  digest(input.expectedCompositionBundleSha256);
  const appendedRef=exactRef(input.appendedRepresentation,'selected appended representation');
  text(input.appendRecordPath,240);
  need(/^[A-Za-z0-9._/-]+$/.test(input.appendRecordPath)&&!input.appendRecordPath.startsWith('/')&&!input.appendRecordPath.split('/').some(part=>!part||part==='.'||part==='..'),'append-record path is not a safe package path');
  const guard=()=>need(current(),'review request retired');guard();
  const composition=await readBiologicalPackage(new Blob([compositionBytes.buffer as ArrayBuffer]),new Set([input.expectedCompositionBundleSha256]));guard();
  const appearance=await readStandaloneBiologicalPackage(new Blob([appearanceBytes.buffer as ArrayBuffer]));guard();
  need(compositionBytes.length+appearanceBytes.length<=SPECIES_REPRESENTATION_APPEND_LIMITS.retainedPackages,'source packages exceed shared 32 MiB limit');

  need(same(appearance.bundle.species,composition.bundle.species),'species definitions or ordering changed');
  need(same(appearance.bundle.individuals,composition.bundle.individuals),'individual definitions or ordering changed');
  const originalRepresentations=composition.bundle.representations as JsonObject[],extendedRepresentations=appearance.bundle.representations as JsonObject[];
  need(extendedRepresentations.length===originalRepresentations.length+1,'appearance package must contain exactly one appended representation');
  need(same(extendedRepresentations.slice(0,-1),originalRepresentations),'original representations changed, disappeared or were reordered');
  const appended=extendedRepresentations.at(-1)!;
  need(refKey(appended)===refKey(appendedRef),'selected representation is not the single appended record');
  need(appended.kind==='charactercreator-glb'||appended.kind==='imported-glb','appended record must contain an imported GLB');
  const subject=closed(appended.subject,['kind','ref'],'appended representative subject');
  need(subject.kind==='species'||subject.kind==='individual','unsupported appended subject kind');
  const subjectRef=exactRef(subject.ref,'appended subject reference');
  const subjectRecord=subject.kind==='species'
    ?composition.bundle.species.find((row:JsonObject)=>refKey(row)===refKey(subjectRef))
    :composition.bundle.individuals.find((row:JsonObject)=>refKey(row)===refKey(subjectRef));
  need(subjectRecord,'appended representation subject is not in the unchanged composition package');
  const ownerSpecies=subject.kind==='species'?subjectRef:subjectRecord.species;
  need(composition.bundle.species.some((row:JsonObject)=>refKey(row)===refKey(ownerSpecies)),'appended subject does not resolve to an unchanged species');

  // Every pre-existing non-root artifact remains byte-for-byte identical.
  for(const [path,bytes] of composition.entries){
    if(path==='bundle.json'||path==='review-receipt.json')continue;
    const extended=appearance.entries.get(path);
    need(extended&&sameBytes(bytes,extended),`original artifact bytes changed: ${path}`);
  }
  const supplementary=appended.artifacts?.supplementary;
  need(Array.isArray(supplementary)&&supplementary.length>=3&&supplementary.length<=20,'appended representation must retain its source bundle, source receipt and append record');
  const descriptors=supplementary.map((value:unknown)=>artifact(value,'supplementary artifact'));
  need(new Set(descriptors.map(row=>row.id)).size===descriptors.length&&new Set(descriptors.map(row=>row.path)).size===descriptors.length,'supplementary artifact identities and paths must be unique');
  const recordArtifact=descriptors.find(row=>row.path===input.appendRecordPath);
  need(recordArtifact,'explicit append-record artifact path is not supplementary to the selected representation');
  const recordBytes=artifactBytes(appearance,recordArtifact,'append record'),record=parseRecord(recordBytes);
  need(record.version==='species-representation-append-record-1'&&record.operation==='append-imported-glb-representation','unsupported append record version or operation');
  const sourcePackage=closed(record.sourcePackage,['sha256','byteLength','availability'],'source package pin');
  need(sourcePackage.sha256===composition.archiveSha256&&sourcePackage.byteLength===composition.byteLength&&sourcePackage.availability==='separate-exact-original-zip-download','append record does not pin this exact composition ZIP');
  const sourceBundle=artifact(record.sourceBundle,'source bundle artifact');
  need(descriptors.some(value=>same(value,sourceBundle)),'source bundle is not declared supplementary to the appended representation');
  need(sourceBundle.sha256===composition.bundleSha256&&sourceBundle.byteLength===composition.entries.get('bundle.json')!.length,'append record source bundle pin differs from composition source');
  assertDescriptorBytes(appearance,sourceBundle,composition.entries.get('bundle.json')!,'source bundle');
  const sourceReceiptRow=closed(record.sourceReceipt,['id','path','sha256','byteLength','mediaType','interpretation'],'source receipt artifact');
  const sourceReceipt=artifact({id:sourceReceiptRow.id,path:sourceReceiptRow.path,sha256:sourceReceiptRow.sha256,byteLength:sourceReceiptRow.byteLength,mediaType:sourceReceiptRow.mediaType},'source receipt artifact');
  need(descriptors.some(value=>same(value,sourceReceipt)),'source receipt is not declared supplementary to the appended representation');
  need(sourceReceiptRow.interpretation==='untrusted-original-author-note','source receipt interpretation must remain untrusted');
  assertDescriptorBytes(appearance,sourceReceipt,composition.entries.get('review-receipt.json')!,'source receipt');
  need(refKey(exactRef(record.appended,'record appended reference'))===refKey(appendedRef),'append record names a different representation');
  need(same(record.subject,appended.subject),'append record subject differs from appended representation');
  text(record.rationale,4096);

  const inputLengths=closed(record.inputByteLengths,['sourceZip','glb','licenseSidecar','appearance'],'input byte lengths');
  need(inputLengths.sourceZip===composition.byteLength,'record source ZIP byte length differs');
  const glb=artifact(appended.artifacts.glb,'appended GLB');
  const glbBytes=artifactBytes(appearance,glb,'appended GLB');
  need(inputLengths.glb===glb.byteLength,'record GLB byte length differs');
  const imported=closed(record.importedFiles,['glb','sidecar'],'imported files');
  const importedGlb=closed(imported.glb,['originalName','artifact'],'imported GLB record');
  text(importedGlb.originalName,1024);need(same(artifact(importedGlb.artifact,'imported GLB artifact'),glb),'record GLB descriptor differs from representation');
  if(appended.artifacts.sidecar===null){need(imported.sidecar===null&&inputLengths.licenseSidecar===0,'unexpected license sidecar declaration');}
  else{
    const sidecar=artifact(appended.artifacts.sidecar,'appended license sidecar'),sidecarBytes=artifactBytes(appearance,sidecar,'appended license sidecar');
    const importedSidecar=closed(imported.sidecar,['originalName','artifact'],'imported sidecar record');text(importedSidecar.originalName,1024);
    need(same(artifact(importedSidecar.artifact,'imported sidecar artifact'),sidecar)&&inputLengths.licenseSidecar===sidecarBytes.length,'record sidecar descriptor or byte length differs');
  }
  const interpretation=closed(record.interpretation,['biology','priorRepresentations','defaultRepresentation','downstreamPins','rights','runtime'],'append interpretation');
  need(same(interpretation,{biology:'unchanged',priorRepresentations:'preserved-not-replaced',defaultRepresentation:'not-selected',downstreamPins:'not-refreshed',rights:'author-declarations-only',runtime:'unverified'}),'append interpretation claims differ from the supported producer contract');

  const mappings=record.appearance===null?[]:(()=>{
    const appearanceRecord=closed(record.appearance,['artifactMapping','review'],'appearance mapping');
    need(Array.isArray(appearanceRecord.artifactMapping),'appearance artifact mapping must be an array');return appearanceRecord.artifactMapping;
  })();
  need([0,6,8,15].includes(mappings.length),'unsupported appearance artifact mapping set');
  need(descriptors.length===3+mappings.length,'supplementary artifacts differ from the supported append record and appearance set');
  need(descriptors.some(value=>same(value,recordArtifact)),'selected append record is not declared supplementary to the appended representation');
  const mapped=new Map<string,Artifact>();
  for(const entry of mappings){
    const row=closed(entry,['role','sourceArtifact','packagedArtifact'],'appearance artifact mapping');text(row.role,128);
    need(!mapped.has(row.role),'duplicate appearance artifact role');
    const packaged=artifact(row.packagedArtifact,'packaged appearance artifact');mapped.set(row.role,packaged);
    need(descriptors.some(value=>same(value,packaged)),`mapped appearance artifact is not in the appended representation: ${row.role}`);
    need(row.role==='comparison'?row.sourceArtifact===null:row.sourceArtifact!==null,'only generated comparison may omit its input artifact');
    if(row.sourceArtifact!==null)artifact(row.sourceArtifact,'appearance input artifact');
  }
  if(mappings.length){
    need(mapped.has('comparison'),'appearance mapping must include its generated comparison artifact');
    need(mapped.size===descriptors.length-3,'supplementary artifacts differ from the declared appearance mapping');
    const basic=['recipe','profile','settings','export-intent','individual-snapshot'];
    const edited=[...basic,'original-settings','settings-edit'];
    const visual=[...basic,'original-settings','visual-mapping','visual-mapping-application','visual-mapping-baseline-settings','visual-variation-source-1','visual-variation-source-2','visual-variation-source-3','visual-packaged-projection','visual-adapter-individual'];
    const supported=[basic,edited,visual].some(roles=>roles.every(role=>mapped.has(role))&&roles.length===mappings.length-1&&roles.every(role=>role!=='comparison'));
    need(supported,'appearance input roles differ from a supported Species producer set');
    const appearanceInputs=inputLengths.appearance;
    need(Array.isArray(appearanceInputs)&&appearanceInputs.length===mappings.length-1,'appearance input length roles differ from mappings');
    const seen=new Set<string>();for(const entry of appearanceInputs){const row=closed(entry,['role','byteLength'],'appearance input length');text(row.role,128);integer(row.byteLength,1);need(row.role!=='comparison'&&mapped.has(row.role)&&!seen.has(row.role),'invalid or duplicate appearance input role');const mapping=mappings.find((candidate:unknown)=>{const parsed=closed(candidate,['role','sourceArtifact','packagedArtifact'],'appearance artifact mapping');return parsed.role===row.role;});const source=mapping&&closed(mapping,['role','sourceArtifact','packagedArtifact'],'appearance artifact mapping').sourceArtifact;need(source&&artifact(source,'appearance input artifact').byteLength===row.byteLength,'appearance input byte length differs from its pinned artifact');seen.add(row.role);}
    need(seen.size===mappings.length-1,'appearance input lengths omit a mapped source role');
  }else need(Array.isArray(inputLengths.appearance)&&inputLengths.appearance.length===0,'unexpected appearance input lengths');

  const recordSha256=await atlasSettlementSha256(recordBytes);guard();
  return {
    composition,appearance,appended,record,recordArtifact,recordSha256,
    sourcePins:{compositionPackage:{sha256:composition.archiveSha256,byteLength:composition.byteLength},compositionBundle:{sha256:composition.bundleSha256,byteLength:composition.entries.get('bundle.json')!.length},appearancePackage:{sha256:appearance.archiveSha256,byteLength:appearance.byteLength},appearanceBundle:{sha256:appearance.bundleSha256,byteLength:appearance.entries.get('bundle.json')!.length},representation:{id:appended.id,revision:appended.revision},glb:{sha256:glb.sha256,byteLength:glb.byteLength}},
  };
}

/** Index append-record declarations already in a package opened by the strict
 * biological-package reader. This does not establish append validity. */
export function indexSpeciesRepresentationAppendCandidates(appearance:BiologicalPackage):readonly SpeciesRepresentationAppendCandidate[]{
  const candidates:SpeciesRepresentationAppendCandidate[]=[],seen=new Set<string>();
  for(const value of appearance.bundle.representations as JsonObject[]){
    if(value.kind!=='charactercreator-glb'&&value.kind!=='imported-glb')continue;
    const reference={id:value.id as string,revision:value.revision as number};
    const files=value.artifacts&&typeof value.artifacts==='object'&&!Array.isArray(value.artifacts)?value.artifacts as JsonObject:null;
    const supplementary=files&&Array.isArray(files.supplementary)?files.supplementary as JsonObject[]:[];
    for(const raw of supplementary){
      const descriptor=artifact(raw,'supplementary artifact'),recordBytes=appearance.entries.get(descriptor.path);
      if(!recordBytes||!descriptor.path.toLowerCase().endsWith('.json'))continue;
      let record:JsonObject;try{record=parseRecord(recordBytes);}catch{continue;}
      if(record.version!=='species-representation-append-record-1'||record.operation!=='append-imported-glb-representation'||
        !same(record.appended,reference)||!same(record.subject,value.subject))continue;
      const key=`${reference.id}\u0000${reference.revision}\u0000${descriptor.path}`;if(seen.has(key))continue;seen.add(key);
      candidates.push(Object.freeze({representation:Object.freeze(reference),appendRecordPath:descriptor.path,name:typeof value.name==='string'?value.name:reference.id}));
    }
  }
  candidates.sort((left,right)=>left.representation.id<right.representation.id?-1:left.representation.id>right.representation.id?1:
    left.representation.revision-right.representation.revision|| (left.appendRecordPath<right.appendRecordPath?-1:left.appendRecordPath>right.appendRecordPath?1:0));
  return Object.freeze(candidates);
}

/** Discover explicit user-selectable direct-append candidates from one complete
 * appearance ZIP. This is an index only; the selected record is fully reopened
 * and checked against the exact base ZIP by reviewSpeciesRepresentationAppendSources. */
export async function discoverSpeciesRepresentationAppendCandidates(input:Uint8Array,current:()=>boolean=()=>true):Promise<readonly SpeciesRepresentationAppendCandidate[]>{
  const bytes=snapshot(input),guard=()=>need(current(),'candidate discovery request retired');guard();
  const appearance=await readStandaloneBiologicalPackage(new Blob([bytes.buffer as ArrayBuffer]));guard();
  return indexSpeciesRepresentationAppendCandidates(appearance);
}
