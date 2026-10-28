/** Explicit body-fixed illustration for one reviewed annual evolution event. */
import {atlasSettlementCanonicalJson,copyAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,ATLAS_SETTLEMENT_UNIT_TOLERANCE,type AtlasSettlementDirection} from './atlas-settlement-surface-evidence.ts';
import {reviewAnnualEvolutionVisual} from './annual-species-evolution-visual.ts';
import {evolutionVisualCandidate,type AtlasEvolutionVisualOriginals} from './species-evolution-visual-originals.ts';
import type {AnnualSpeciesAttachment} from './annual-species-population-import.ts';
import type {AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import type {AnnualSpeciesEvolutionAttachment,AnnualEvolutionRow} from './annual-species-evolution-import.ts';
import type {AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {JsonObject} from './species-composition-sources.ts';

export const ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_VERSION='atlas-annual-species-evolution-planet-presentation-1';
export const ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_CLAIMS=Object.freeze({
  occurrenceEstablished:false,populationEstablished:false,residencyEstablished:false,terrainContactEstablished:false,
  biologicalChangeVerified:false,causationVerified:false,inheritanceVerified:false,sourceAuthenticityVerified:false,
  rightsVerified:false,simulationChanged:false,atlasAdmission:false,
});
export type AnnualSpeciesEvolutionPlanetPose=Readonly<{latitudeDegrees:number;longitudeDegrees:number;headingDegrees:number;offsetM:number}>;
type Axis=readonly [number,number,number];
type Pin=Readonly<{sha256:string;byteLength:number}>;
export type AnnualSpeciesEvolutionPlanetPresentation=Readonly<{
  version:typeof ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_VERSION;id:string;revision:number;
  context:{universeSeed:string;bodyAddress:string;sampleNs:string};
  event:{id:string;revision:number;instantNs:string;original:Pin};
  sources:{comparison:Pin;biologicalPackage:Pin;speciesBundle:Pin};
  selection:{side:'source'|'descendant';species:{id:string;revision:number};representation:{id:string;revision:number};
    subject:{kind:'species'|'individual';ref:{id:string;revision:number}};glb:{path:string;sha256:string;byteLength:number}};
  anchor:{frame:'body-fixed-reference-sphere-metres-y-up-1';direction:AtlasSettlementDirection;
    basis:{xAxisBodyFixed:Axis;yAxisBodyFixed:Axis;zAxisBodyFixed:Axis};offsetM:number};
  claims:typeof ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_CLAIMS;
}>;
type Owner={annual:AnnualSpeciesAttachment;biology:AnnualSpeciesBiologyAttachment;events:AnnualSpeciesEvolutionAttachment;
  row:AnnualEvolutionRow;dateNs:bigint;context:AnnualSpeciesOwner};
type Row=Record<string,any>;
const fail=(message:string):never=>{throw new TypeError(`Annual Species evolution planet presentation: ${message}`);};
const same=(a:unknown,b:unknown)=>atlasSettlementCanonicalJson(a)===atlasSettlementCanonicalJson(b);
function closed(value:unknown,keys:readonly string[],label:string):Row{
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`${label} fields differ`);
  return value as Row;
}
function text(value:unknown,label:string,max=4096):string{if(typeof value!=='string'||!value.trim()||value.length>max)fail(`invalid ${label}`);return value as string;}
function integer(value:unknown,label:string,min=1,max=Number.MAX_SAFE_INTEGER):number{if(!Number.isSafeInteger(value)||Number(value)<min||Number(value)>max)fail(`invalid ${label}`);return Number(value);}
function pin(value:unknown,label:string,max:number):Pin{const row=closed(value,['sha256','byteLength'],label);if(typeof row.sha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(row.sha256))fail(`invalid ${label} digest`);return Object.freeze({sha256:row.sha256,byteLength:integer(row.byteLength,`${label} byte length`,1,max)});}
function ref(value:unknown,label:string):{id:string;revision:number}{const row=closed(value,['id','revision'],label);const id=text(row.id,`${label} id`,128);if(!/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(id))fail(`invalid ${label} id`);return{id,revision:integer(row.revision,`${label} revision`)};}
function vector(value:unknown,label:string):asserts value is Axis{
  if(!Array.isArray(value)||value.length!==3)fail(`${label} must have three coordinates`);
  const coords=value as unknown[];for(const component of coords)if(typeof component!=='number'||!Number.isFinite(component)||Object.is(component,-0)||component< -1||component>1)fail(`invalid ${label} coordinate`);
  if(Math.abs(Math.hypot(...coords as number[])-1)>ATLAS_SETTLEMENT_UNIT_TOLERANCE)fail(`${label} must be a unit vector`);
}
function makeAnchor(pose:AnnualSpeciesEvolutionPlanetPose){
  const {latitudeDegrees:latitude,longitudeDegrees:longitude,headingDegrees:heading,offsetM}=pose;
  for(const [value,label,min,max]of [[latitude,'latitude',-90,90],[longitude,'longitude',-180,180],[heading,'heading',-360,360],[offsetM,'offset',0,1_000_000]] as const)
    if(typeof value!=='number'||!Number.isFinite(value)||Object.is(value,-0)||value<min||value>max)fail(`invalid authored ${label}`);
  const tuple=(values:number[])=>values.map(value=>Object.is(value,-0)?0:value) as unknown as Axis;
  const lat=latitude*Math.PI/180,lon=longitude*Math.PI/180,yaw=heading*Math.PI/180;
  const direction=tuple([Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)]);
  const north=tuple([-Math.sin(lat)*Math.cos(lon),Math.cos(lat),-Math.sin(lat)*Math.sin(lon)]),east=tuple([-Math.sin(lon),0,Math.cos(lon)]),c=Math.cos(yaw),s=Math.sin(yaw);
  const xAxisBodyFixed=tuple(north.map((value,index)=>-value*c+east[index]!*s)),zAxisBodyFixed=tuple(east.map((value,index)=>value*c+north[index]!*s));
  return{frame:'body-fixed-reference-sphere-metres-y-up-1' as const,direction,basis:{xAxisBodyFixed,yAxisBodyFixed:direction,zAxisBodyFixed},offsetM};
}
export function validateAnnualSpeciesEvolutionPlanetPresentation(input:unknown):AnnualSpeciesEvolutionPlanetPresentation{
  const value=copyAtlasSettlementJson(input) as Row;
  closed(value,['version','id','revision','context','event','sources','selection','anchor','claims'],'presentation');
  if(value.version!==ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_VERSION)fail('unsupported version');
  const id=text(value.id,'presentation id',128);if(!/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(id))fail('invalid presentation id');integer(value.revision,'presentation revision');
  const context=closed(value.context,['universeSeed','bodyAddress','sampleNs'],'context');text(context.universeSeed,'universe seed');reviewAtlasSettlementBodyAddress(context.bodyAddress);reviewAtlasSettlementDate(context.sampleNs);
  const event=closed(value.event,['id','revision','instantNs','original'],'event');ref({id:event.id,revision:event.revision},'event');reviewAtlasSettlementDate(event.instantNs);
  const eventPin=pin(event.original,'event original',1_048_576);if(event.instantNs!==context.sampleNs)fail('event instant must equal the exact Atlas sample');
  const sources=closed(value.sources,['comparison','biologicalPackage','speciesBundle'],'sources');
  const comparison=pin(sources.comparison,'comparison sidecar',1_048_576),biologicalPackage=pin(sources.biologicalPackage,'biological ZIP',134_217_728),speciesBundle=pin(sources.speciesBundle,'Species bundle',4_194_304);
  const selection=closed(value.selection,['side','species','representation','subject','glb'],'selection');if(selection.side!=='source'&&selection.side!=='descendant')fail('explicit source/descendant side required');
  const species=ref(selection.species,'selected species'),representation=ref(selection.representation,'representation');
  const subject=closed(selection.subject,['kind','ref'],'subject');if(subject.kind!=='species'&&subject.kind!=='individual')fail('unsupported subject kind');const subjectRef=ref(subject.ref,'subject');
  if(subject.kind==='species'&&!same(species,subjectRef))fail('species subject must equal the selected species');
  const glb=closed(selection.glb,['path','sha256','byteLength'],'GLB');const path=text(glb.path,'GLB path',1024);
  if(path.startsWith('/')||path.includes('\\')||path.split('/').some((part:string)=>!part||part==='.'||part==='..'))fail('GLB path must be a normalized relative package path');
  const glbPin=pin({sha256:glb.sha256,byteLength:glb.byteLength},'GLB',134_217_728);
  const anchor=closed(value.anchor,['frame','direction','basis','offsetM'],'anchor');if(anchor.frame!=='body-fixed-reference-sphere-metres-y-up-1')fail('unsupported anchor frame');
  vector(anchor.direction,'direction');const basis=closed(anchor.basis,['xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed'],'basis');
  vector(basis.xAxisBodyFixed,'x axis');vector(basis.yAxisBodyFixed,'y axis');vector(basis.zAxisBodyFixed,'z axis');
  const x=basis.xAxisBodyFixed as Axis,y=basis.yAxisBodyFixed as Axis,z=basis.zAxisBodyFixed as Axis,direction=anchor.direction as Axis,dot=(a:Axis,b:Axis)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],cross=(a:Axis,b:Axis,c:Axis)=>(a[1]*b[2]-a[2]*b[1])*c[0]+(a[2]*b[0]-a[0]*b[2])*c[1]+(a[0]*b[1]-a[1]*b[0])*c[2];
  if(Math.abs(dot(x,y))>1e-12||Math.abs(dot(x,z))>1e-12||Math.abs(dot(y,z))>1e-12||Math.abs(cross(x,y,z)-1)>1e-12||!same(y,direction))fail('basis must be orthonormal, right-handed, and +Y aligned with direction');
  const offsetM=anchor.offsetM;if(typeof offsetM!=='number'||!Number.isFinite(offsetM)||Object.is(offsetM,-0)||offsetM<0||offsetM>1_000_000)fail('invalid offset');
  if(!same(value.claims,ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_CLAIMS))fail('fixed false claims differ');
  const result={version:ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_VERSION,id,revision:integer(value.revision,'presentation revision'),context:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.sampleNs},
    event:{id:text(event.id,'event id',128),revision:integer(event.revision,'event revision'),instantNs:event.instantNs,original:eventPin},sources:{comparison,biologicalPackage,speciesBundle},
    selection:{side:selection.side,species,representation,subject:{kind:subject.kind,ref:subjectRef},glb:{path,...glbPin}},anchor:{frame:anchor.frame,direction,basis:{xAxisBodyFixed:x,yAxisBodyFixed:y,zAxisBodyFixed:z},offsetM},claims:ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_CLAIMS};
  if(new TextEncoder().encode(atlasSettlementCanonicalJson(result)).length>65536)fail('presentation exceeds 64 KiB');
  return freezeAtlasSettlementData(result) as AnnualSpeciesEvolutionPlanetPresentation;
}
function reviewedChoice(review:AtlasEvolutionVisualOriginals,side:'source'|'descendant'):{species:JsonObject;representation:JsonObject;subject:JsonObject;glb:{path:string;sha256:string;byteLength:number}}{
  const selected=review.proposal.comparison[side],candidate=evolutionVisualCandidate(review,side),representation=candidate.representation,artifact=representation.artifacts.glb;
  return{species:selected.species,representation:selected.representation,subject:selected.subject,glb:{path:artifact.path,sha256:artifact.sha256,byteLength:artifact.byteLength}};
}
export async function authorAnnualSpeciesEvolutionPlanetPresentation(input:{sidecar:Uint8Array;biologicalZip:Uint8Array;owner:Owner;side:'source'|'descendant';pose:AnnualSpeciesEvolutionPlanetPose;revision:number;current:()=>boolean}):Promise<AnnualSpeciesEvolutionPlanetPresentation>{
  const {owner}=input;if(owner.dateNs!==BigInt(owner.row.instantNs))fail('Atlas date must equal the selected event instant');
  if(!Number.isSafeInteger(input.revision)||input.revision<1)fail('invalid presentation revision');
  const review=await reviewAnnualEvolutionVisual(input.sidecar,input.biologicalZip,owner.annual,owner.biology,owner.events,owner.row,owner.context,input.current);
  if(!input.current())fail('request retired');const selected=reviewedChoice(review,input.side),event=review.event;
  return validateAnnualSpeciesEvolutionPlanetPresentation({version:ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_VERSION,id:'atlas-annual-evolution-display',revision:input.revision,
    context:{universeSeed:owner.context.universeSeed,bodyAddress:owner.context.bodyAddress,sampleNs:owner.row.instantNs},
    event:{id:event.id,revision:event.revision,instantNs:event.temporal.instantNs,original:{sha256:owner.row.sha256,byteLength:owner.row.byteLength}},
    sources:{comparison:{sha256:review.sidecarSha256,byteLength:review.originalSidecar.length},biologicalPackage:{sha256:review.biological.archiveSha256,byteLength:review.biological.byteLength},speciesBundle:{sha256:review.biological.bundleSha256,byteLength:review.biological.entries.get('bundle.json')!.length}},
    selection:{side:input.side,...selected},anchor:makeAnchor(input.pose),claims:ANNUAL_SPECIES_EVOLUTION_PLANET_PRESENTATION_CLAIMS});
}
export async function reviewAnnualSpeciesEvolutionPlanetPresentation(input:AnnualSpeciesEvolutionPlanetPresentation,originals:{sidecar:Uint8Array;biologicalZip:Uint8Array;owner:Owner;current:()=>boolean}):Promise<{mapping:AnnualSpeciesEvolutionPlanetPresentation;review:AtlasEvolutionVisualOriginals;candidate:{representation:JsonObject;bytes:Uint8Array}}>{
  const mapping=validateAnnualSpeciesEvolutionPlanetPresentation(input),{owner}=originals;
  if(owner.dateNs!==BigInt(owner.row.instantNs)||owner.row.instantNs!==mapping.event.instantNs||owner.context.universeSeed!==mapping.context.universeSeed||owner.context.bodyAddress!==mapping.context.bodyAddress||
    owner.row.id!==mapping.event.id||owner.row.revision!==mapping.event.revision||owner.row.sha256!==mapping.event.original.sha256||owner.row.byteLength!==mapping.event.original.byteLength)fail('exact event, original pin, seed, body and sample context required');
  const review=await reviewAnnualEvolutionVisual(originals.sidecar,originals.biologicalZip,owner.annual,owner.biology,owner.events,owner.row,owner.context,originals.current);
  if(!originals.current())fail('request retired');
  const sidecarPin={sha256:review.sidecarSha256,byteLength:review.originalSidecar.length},packagePin={sha256:review.biological.archiveSha256,byteLength:review.biological.byteLength},bundlePin={sha256:review.biological.bundleSha256,byteLength:review.biological.entries.get('bundle.json')!.length};
  if(!same(sidecarPin,mapping.sources.comparison)||!same(packagePin,mapping.sources.biologicalPackage)||!same(bundlePin,mapping.sources.speciesBundle)||review.event.temporal.instantNs!==mapping.context.sampleNs)fail('comparison, biological package or bundle original pin differs');
  const selected=reviewedChoice(review,mapping.selection.side);
  if(!same({species:selected.species,representation:selected.representation,subject:selected.subject,glb:selected.glb},
    {species:mapping.selection.species,representation:mapping.selection.representation,subject:mapping.selection.subject,glb:mapping.selection.glb}))fail('selected side, representation, complete subject or GLB differs from event originals');
  return{mapping,review,candidate:evolutionVisualCandidate(review,mapping.selection.side)};
}
