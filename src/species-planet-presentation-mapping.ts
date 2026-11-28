/** Atlas-authored, exact-sample display placement for one Species GLB.
 * This mapping is presentation-only: it creates no occurrence or population. */
import {copyAtlasSettlementJson,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,reviewAtlasSettlementDirection,ATLAS_SETTLEMENT_UNIT_TOLERANCE,
  type AtlasSettlementDirection} from './atlas-settlement-surface-evidence.ts';
import {associationSha256} from './species-association-bytes.ts';
import type {SpeciesAssociationContext} from './species-association-import.ts';
import type {PlanetPresentationPacket} from './species-planet-presentation-import.ts';

export const SPECIES_PLANET_PRESENTATION_MAPPING_VERSION='atlas-species-planet-presentation-mapping-1';
export const SPECIES_PLANET_PRESENTATION_MAPPING_LIMITS=Object.freeze({bytes:65536,offsetM:1_000_000});
export const SPECIES_PLANET_PRESENTATION_MAPPING_CLAIMS=Object.freeze({
  occurrenceEstablished:false,populationEstablished:false,residencyEstablished:false,terrainContactEstablished:false,
  biologyVerified:false,sourceAuthenticityVerified:false,rightsVerified:false,simulationChanged:false,atlasAdmission:false,
});
type Axis=readonly [number,number,number];
type Pin=Readonly<{sha256:string;byteLength:number}>;
export type SpeciesPlanetPresentationMapping=Readonly<{
  version:typeof SPECIES_PLANET_PRESENTATION_MAPPING_VERSION;id:string;revision:number;
  presentation:Pin;context:{universeSeed:string;bodyAddress:string;sampleNs:string};
  selection:{representation:{id:string;revision:number};glb:{path:string;sha256:string;byteLength:number}};
  anchor:{frame:'body-fixed-reference-sphere-metres-y-up-1';direction:AtlasSettlementDirection;
    basis:{xAxisBodyFixed:Axis;yAxisBodyFixed:Axis;zAxisBodyFixed:Axis};offsetM:number};
  claims:typeof SPECIES_PLANET_PRESENTATION_MAPPING_CLAIMS;
}>;
export type SpeciesPlanetPresentationPoseDraft=Readonly<{latitudeDegrees:number;longitudeDegrees:number;headingDegrees:number;offsetM:number}>;
const fail=(message:string):never=>{throw new TypeError(`Species planet presentation mapping: ${message}`);};
type Row=Record<string,any>;
function closed(value:unknown,keys:readonly string[],label:string):Row {
  if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail(`${label} fields differ`);
  return value as Row;
}
function text(value:unknown,label:string,max=4096):string {
  if(typeof value!=='string'||!value.trim()||value.length>max)fail(`invalid ${label}`);return value as string;
}
function number(value:unknown,label:string,min=-Infinity,max=Infinity):number {
  if(typeof value!=='number'||!Number.isFinite(value)||Object.is(value,-0)||value<min||value>max)fail(`invalid ${label}`);return value as number;
}
function identity(value:unknown,label:string):string {
  const result=text(value,label,128);if(!/^[A-Za-z][A-Za-z0-9._:-]{0,127}(?![\s\S])/.test(result))fail(`invalid ${label}`);return result;
}
function ref(value:unknown,label:string):void {
  const row=closed(value,['id','revision'],label);identity(row.id,`${label} id`);
  if(!Number.isSafeInteger(row.revision)||row.revision<1)fail(`invalid ${label} revision`);
}
function axis(value:unknown,label:string):asserts value is Axis {
  if(!Array.isArray(value)||value.length!==3)fail(`${label} requires three coordinates`);
  const coordinates=value as unknown[];
  coordinates.forEach((coordinate:unknown)=>number(coordinate,label,-1,1));
  if(Math.abs(Math.hypot(...coordinates as number[])-1)>ATLAS_SETTLEMENT_UNIT_TOLERANCE)fail(`${label} must already be a unit vector`);
}
function dot(a:Axis,b:Axis):number{return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
function crossDot(a:Axis,b:Axis,c:Axis):number{return (a[1]*b[2]-a[2]*b[1])*c[0]+(a[2]*b[0]-a[0]*b[2])*c[1]+(a[0]*b[1]-a[1]*b[0])*c[2];}
/** Structural validation only. Exact correspondence is checked by the async reviewer below. */
export function validateSpeciesPlanetPresentationMapping(input:unknown):SpeciesPlanetPresentationMapping {
  const value=copyAtlasSettlementJson(input) as Row;
  closed(value,['version','id','revision','presentation','context','selection','anchor','claims'],'mapping');
  if(value.version!==SPECIES_PLANET_PRESENTATION_MAPPING_VERSION)fail('unsupported mapping version');
  identity(value.id,'mapping id');if(!Number.isSafeInteger(value.revision)||value.revision<1)fail('invalid mapping revision');
  const presentation=closed(value.presentation,['sha256','byteLength'],'presentation pin');
  if(typeof presentation.sha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(presentation.sha256)||!Number.isSafeInteger(presentation.byteLength)||presentation.byteLength<1||presentation.byteLength>1_048_576)fail('invalid original presentation pin');
  const context=closed(value.context,['universeSeed','bodyAddress','sampleNs'],'mapping context');
  text(context.universeSeed,'universe seed');reviewAtlasSettlementBodyAddress(context.bodyAddress);reviewAtlasSettlementDate(context.sampleNs);
  const selection=closed(value.selection,['representation','glb'],'selection');ref(selection.representation,'representation');
  const glb=closed(selection.glb,['path','sha256','byteLength'],'GLB pin');text(glb.path,'GLB path',1024);
  if(glb.path.startsWith('/')||glb.path.includes('\\')||glb.path.split('/').some((part:string)=>!part||part==='.'||part==='..')||
    typeof glb.sha256!=='string'||!/^[a-f0-9]{64}(?![\s\S])/.test(glb.sha256)||!Number.isSafeInteger(glb.byteLength)||glb.byteLength<1||glb.byteLength>134_217_728)fail('invalid relative GLB pin');
  const anchor=closed(value.anchor,['frame','direction','basis','offsetM'],'anchor');
  if(anchor.frame!=='body-fixed-reference-sphere-metres-y-up-1')fail('unsupported anchor frame');
  reviewAtlasSettlementDirection(anchor.direction);
  const basis=closed(anchor.basis,['xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed'],'body-fixed basis');
  axis(basis.xAxisBodyFixed,'x axis');axis(basis.yAxisBodyFixed,'y axis');axis(basis.zAxisBodyFixed,'z axis');
  if(Math.abs(dot(basis.xAxisBodyFixed,basis.yAxisBodyFixed))>ATLAS_SETTLEMENT_UNIT_TOLERANCE||
    Math.abs(dot(basis.xAxisBodyFixed,basis.zAxisBodyFixed))>ATLAS_SETTLEMENT_UNIT_TOLERANCE||
    Math.abs(dot(basis.yAxisBodyFixed,basis.zAxisBodyFixed))>ATLAS_SETTLEMENT_UNIT_TOLERANCE||
    Math.abs(crossDot(basis.xAxisBodyFixed,basis.yAxisBodyFixed,basis.zAxisBodyFixed)-1)>ATLAS_SETTLEMENT_UNIT_TOLERANCE||
    Math.hypot(basis.yAxisBodyFixed[0]-anchor.direction[0],basis.yAxisBodyFixed[1]-anchor.direction[1],basis.yAxisBodyFixed[2]-anchor.direction[2])>ATLAS_SETTLEMENT_UNIT_TOLERANCE)
    fail('basis must be orthonormal, right-handed, with +Y aligned to the authored outward direction');
  number(anchor.offsetM,'offset metres',0,SPECIES_PLANET_PRESENTATION_MAPPING_LIMITS.offsetM);
  if(atlasSettlementCanonicalJson(value.claims)!==atlasSettlementCanonicalJson(SPECIES_PLANET_PRESENTATION_MAPPING_CLAIMS))fail('fixed non-admission claims differ');
  if(new TextEncoder().encode(atlasSettlementCanonicalJson(value)).length>SPECIES_PLANET_PRESENTATION_MAPPING_LIMITS.bytes)fail('mapping exceeds 64 KiB');
  return freezeAtlasSettlementData(value) as SpeciesPlanetPresentationMapping;
}

/** Build an Atlas-owned map from explicit UI coordinates; no terrain or Civ
 * marker lookup participates. Longitude selects the meridian at either pole. */
export function authorSpeciesPlanetPresentationMapping(packet:PlanetPresentationPacket,context:SpeciesAssociationContext,
  draft:SpeciesPlanetPresentationPoseDraft,revision:number):SpeciesPlanetPresentationMapping {
  const {latitudeDegrees:latitude,longitudeDegrees:longitude,headingDegrees:heading,offsetM}=draft;
  for(const [value,label,min,max] of [[latitude,'latitude',-90,90],[longitude,'longitude',-180,180],[heading,'heading',-360,360],[offsetM,'offset',0,SPECIES_PLANET_PRESENTATION_MAPPING_LIMITS.offsetM]] as const)
    if(typeof value!=='number'||!Number.isFinite(value)||Object.is(value,-0)||value<min||value>max)fail(`invalid authored ${label}`);
  if(!Number.isSafeInteger(revision)||revision<1)fail('invalid mapping revision');
  if(context.dateNs!==BigInt(packet.proposal.selection.sampleNs))fail('Atlas time must be at the exact Species presentation sample');
  const representation=packet.representation,artifact=representation.kind==='recipe-reference'?null:representation.artifacts?.glb;
  if(!artifact||!packet.candidate)fail('an exact reviewed GLB representation is required');
  const lat=latitude*Math.PI/180,lon=longitude*Math.PI/180,yaw=heading*Math.PI/180;
  const tuple=(values:number[])=>values.map(value=>Object.is(value,-0)?0:value) as unknown as Axis;
  const direction=tuple([Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)]);
  const north=tuple([-Math.sin(lat)*Math.cos(lon),Math.cos(lat),-Math.sin(lat)*Math.sin(lon)]);
  const east=tuple([-Math.sin(lon),0,Math.cos(lon)]);
  // -north × outward = east; rotate both tangent axes around outward by yaw.
  const c=Math.cos(yaw),s=Math.sin(yaw),xAxisBodyFixed=tuple(north.map((v,index)=>-v*c+east[index]!*s)),
    zAxisBodyFixed=tuple(east.map((v,index)=>v*c+north[index]!*s));
  return validateSpeciesPlanetPresentationMapping({version:SPECIES_PLANET_PRESENTATION_MAPPING_VERSION,
    id:'atlas-species-display',revision,
    presentation:{sha256:packet.proposalSha256,byteLength:packet.originalProposal.length},
    context:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs.toString()},
    selection:{representation:{id:representation.id,revision:representation.revision},glb:{path:artifact.path,sha256:artifact.sha256,byteLength:artifact.byteLength}},
    anchor:{frame:'body-fixed-reference-sphere-metres-y-up-1',direction,
      basis:{xAxisBodyFixed,yAxisBodyFixed:direction,zAxisBodyFixed},offsetM},claims:SPECIES_PLANET_PRESENTATION_MAPPING_CLAIMS});
}

/** Rebind the authored placement to the currently reviewed package and exact Atlas instant. */
export async function reviewSpeciesPlanetPresentationMapping(input:unknown,packet:PlanetPresentationPacket,context:SpeciesAssociationContext):Promise<SpeciesPlanetPresentationMapping> {
  const mapping=validateSpeciesPlanetPresentationMapping(input),{presentation,selection}=mapping;
  const binding=(packet.proposal.association as any)?.atlas?.binding;
  if(context.dateNs!==BigInt(mapping.context.sampleNs)||context.universeSeed!==mapping.context.universeSeed||context.bodyAddress!==mapping.context.bodyAddress||
    binding?.universeSeed!==context.universeSeed||binding?.bodyAddress!==context.bodyAddress||
    mapping.context.sampleNs!==packet.proposal.selection.sampleNs)fail('mapping must match the current exact seed/body/sample and reviewed presentation sample');
  if(presentation.byteLength!==packet.originalProposal.length||presentation.sha256!==packet.proposalSha256)fail('mapping presentation pin differs from retained original sidecar bytes');
  const representation=packet.representation,glb=representation.kind==='recipe-reference'?null:representation.artifacts?.glb;
  if(!glb||selection.representation.id!==representation.id||selection.representation.revision!==representation.revision||
    selection.glb.path!==glb.path||selection.glb.sha256!==glb.sha256||selection.glb.byteLength!==glb.byteLength||!packet.candidate||
    packet.candidate.bytes.length!==glb.byteLength||await associationSha256(packet.candidate.bytes)!==glb.sha256)
    fail('mapping representation or GLB original-byte pin differs from the freshly reviewed artifact');
  return mapping;
}
