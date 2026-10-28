/** Atlas-owned exact-event descendant illustration; Civ counts and pins stay fixed. */
import {atlasSettlementCanonicalJson,copyAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {freezeAtlasSettlementData,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,ATLAS_SETTLEMENT_UNIT_TOLERANCE} from './atlas-settlement-surface-evidence.ts';
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesOwner,type AnnualSpeciesFileRole} from './annual-species-population-import.ts';
import {reviewAnnualSpeciesLineageSpecimen,ANNUAL_SPECIES_LINEAGE_LIMITS,type AnnualSpeciesLineageSpecimen} from './annual-species-lineage-context.ts';
import {compositionSha256,sameCompositionJson} from './species-composition-bytes.ts';
import type {JsonObject} from './species-composition-sources.ts';

export const ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_VERSION='atlas-annual-species-lineage-planet-presentation-1';
export const ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_CLAIMS=Object.freeze({countsAllocated:false,civPinsRetargeted:false,
 occurrenceEstablished:false,populationEstablished:false,residencyEstablished:false,terrainContactEstablished:false,
 inheritanceVerified:false,causationVerified:false,biologicalChangeVerified:false,sourceAuthenticityVerified:false,
 rightsVerified:false,simulationChanged:false,atlasAdmission:false,packageArtifactBytesReviewed:true});
type Ref=Readonly<{id:string;revision:number}>;
type Pin=Readonly<{sha256:string;byteLength:number}>;
type Axis=readonly [number,number,number];
export type AnnualSpeciesLineagePlanetPose=Readonly<{latitudeDegrees:number;longitudeDegrees:number;headingDegrees:number;offsetM:number}>;
export type AnnualSpeciesLineagePlanetPresentation=Readonly<{
 version:typeof ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_VERSION;id:string;revision:number;
 context:Readonly<{universeSeed:string;bodyAddress:string;eventInstantNs:string}>;
 annualSources:Readonly<Record<'envelope'|AnnualSpeciesFileRole,Pin>>;
 lineageSources:Readonly<Record<'basePackage'|'baseBundle'|'extensionPackage'|'extensionBundle'|'event',Pin>>;
 descendant:Ref;
 selection:Readonly<{representation:Ref;subject:Readonly<{kind:'species'|'individual';ref:Ref}>;glb:Readonly<{path:string;sha256:string;byteLength:number}>}>;
 anchor:Readonly<{frame:'body-fixed-reference-sphere-metres-y-up-1';direction:Axis;basis:Readonly<{xAxisBodyFixed:Axis;yAxisBodyFixed:Axis;zAxisBodyFixed:Axis}>;offsetM:number}>;
 claims:typeof ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_CLAIMS;
}>;
export type AnnualSpeciesLineagePlanetOriginals=Readonly<{annual:AnnualSpeciesAttachment;context:AnnualSpeciesOwner;
 baseZipBytes:Uint8Array;extensionZipBytes:Uint8Array;eventBytes:Uint8Array;dateNs:bigint;current:()=>boolean}>;
export type AnnualSpeciesLineagePlanetReview=Readonly<{mapping:AnnualSpeciesLineagePlanetPresentation;review:AnnualSpeciesLineageSpecimen;candidate:{representation:JsonObject;bytes:Uint8Array}}>;
const MIB=1024*1024,LIMITS={refinement:32*MIB,speciesCompositionLedger:32*MIB,compositionSource:16*MIB,annualBody:16*MIB} as const;
const fail=(message:string):never=>{throw new TypeError(`Annual Species lineage planet presentation: ${message}`);};
function need(value:unknown,message:string):asserts value{if(!value)fail(message);}
const same=(a:unknown,b:unknown)=>atlasSettlementCanonicalJson(a)===atlasSettlementCanonicalJson(b);
function closed(value:unknown,keys:readonly string[],label:string):JsonObject{
 need(value&&typeof value==='object'&&!Array.isArray(value),'closed '+label+' required');
 const row=value as JsonObject;need(Object.keys(row).length===keys.length&&keys.every(key=>Object.hasOwn(row,key)),label+' fields differ');return row;
}
function integer(value:unknown,label:string,max=Number.MAX_SAFE_INTEGER):number{need(typeof value==='number'&&Number.isSafeInteger(value)&&!Object.is(value,-0)&&value>=1&&value<=max,'invalid '+label);return value;}
function text(value:unknown,label:string,max=4096):string{need(typeof value==='string'&&!!value.trim()&&value.length<=max,'invalid '+label);return value;}
function ref(value:unknown,label:string):Ref{const row=closed(value,['id','revision'],label),id=text(row.id,label+' id',256);need(/^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/.test(id),'invalid '+label+' id');return{id,revision:integer(row.revision,label+' revision')};}
function pin(value:unknown,label:string,max:number):Pin{const row=closed(value,['sha256','byteLength'],label);need(typeof row.sha256==='string'&&/^[a-f0-9]{64}(?![\s\S])/.test(row.sha256),'invalid '+label+' hash');return{sha256:row.sha256,byteLength:integer(row.byteLength,label+' length',max)};}
function axis(value:unknown,label:string):Axis{need(Array.isArray(value)&&value.length===3,label+' must have three components');for(const n of value)need(typeof n==='number'&&Number.isFinite(n)&&!Object.is(n,-0)&&n>=-1&&n<=1,'invalid '+label+' component');need(Math.abs(Math.hypot(...value)-1)<=ATLAS_SETTLEMENT_UNIT_TOLERANCE,label+' must be unit length');return value as unknown as Axis;}
function anchor(value:unknown):AnnualSpeciesLineagePlanetPresentation['anchor']{
 const row=closed(value,['frame','direction','basis','offsetM'],'anchor');need(row.frame==='body-fixed-reference-sphere-metres-y-up-1','unsupported anchor frame');
 const direction=axis(row.direction,'direction'),basis=closed(row.basis,['xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed'],'basis'),x=axis(basis.xAxisBodyFixed,'x axis'),y=axis(basis.yAxisBodyFixed,'y axis'),z=axis(basis.zAxisBodyFixed,'z axis');
 const dot=(a:Axis,b:Axis)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],det=(x[1]*y[2]-x[2]*y[1])*z[0]+(x[2]*y[0]-x[0]*y[2])*z[1]+(x[0]*y[1]-x[1]*y[0])*z[2];
 need(Math.abs(dot(x,y))<=1e-12&&Math.abs(dot(x,z))<=1e-12&&Math.abs(dot(y,z))<=1e-12&&Math.abs(det-1)<=1e-12&&same(y,direction),'basis must be orthonormal, right-handed and +Y aligned with direction');
 need(typeof row.offsetM==='number'&&Number.isFinite(row.offsetM)&&!Object.is(row.offsetM,-0)&&row.offsetM>=0&&row.offsetM<=1_000_000,'invalid offset');
 return{frame:row.frame,direction,basis:{xAxisBodyFixed:x,yAxisBodyFixed:y,zAxisBodyFixed:z},offsetM:row.offsetM};
}
function makeAnchor(input:AnnualSpeciesLineagePlanetPose):AnnualSpeciesLineagePlanetPresentation['anchor']{
 const pose=closed(copyAtlasSettlementJson(input),['latitudeDegrees','longitudeDegrees','headingDegrees','offsetM'],'pose');
 for(const [key,min,max]of [['latitudeDegrees',-90,90],['longitudeDegrees',-180,180],['headingDegrees',-360,360],['offsetM',0,1_000_000]] as const)need(typeof pose[key]==='number'&&Number.isFinite(pose[key])&&pose[key]>=min&&pose[key]<=max,'invalid authored '+key);
 const tuple=(values:number[])=>values.map(n=>Object.is(n,-0)?0:n) as unknown as Axis,lat=pose.latitudeDegrees*Math.PI/180,lon=pose.longitudeDegrees*Math.PI/180,yaw=pose.headingDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw);
 const direction=tuple([Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon)]),north=tuple([-Math.sin(lat)*Math.cos(lon),Math.cos(lat),-Math.sin(lat)*Math.sin(lon)]),east=tuple([-Math.sin(lon),0,Math.cos(lon)]);
 return anchor({frame:'body-fixed-reference-sphere-metres-y-up-1',direction,basis:{xAxisBodyFixed:tuple(north.map((n,i)=>-n*c+east[i]!*s)),yAxisBodyFixed:direction,zAxisBodyFixed:tuple(east.map((n,i)=>n*c+north[i]!*s))},offsetM:pose.offsetM});
}
export function validateAnnualSpeciesLineagePlanetPresentation(input:unknown):AnnualSpeciesLineagePlanetPresentation{
 const value=closed(copyAtlasSettlementJson(input),['version','id','revision','context','annualSources','lineageSources','descendant','selection','anchor','claims'],'mapping');
 need(value.version===ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_VERSION,'unsupported version');ref({id:value.id,revision:value.revision},'mapping');
 const context=closed(value.context,['universeSeed','bodyAddress','eventInstantNs'],'context');text(context.universeSeed,'universe seed');reviewAtlasSettlementBodyAddress(context.bodyAddress);reviewAtlasSettlementDate(context.eventInstantNs);
 const annual=closed(value.annualSources,['envelope',...Object.keys(LIMITS)],'annual sources'),annualSources={envelope:pin(annual.envelope,'envelope',MIB)} as Record<'envelope'|AnnualSpeciesFileRole,Pin>;
 for(const role of Object.keys(LIMITS) as AnnualSpeciesFileRole[])annualSources[role]=pin(annual[role],role,LIMITS[role]);
 const lineage=closed(value.lineageSources,['basePackage','baseBundle','extensionPackage','extensionBundle','event'],'lineage sources');
 const sources=Object.fromEntries(Object.keys(lineage).map(role=>[role,pin(lineage[role],role,role==='event'?MIB:role.endsWith('Bundle')?4*MIB:32*MIB)])) as AnnualSpeciesLineagePlanetPresentation['lineageSources'];
 const descendant=ref(value.descendant,'descendant'),selection=closed(value.selection,['representation','subject','glb'],'selection'),representation=ref(selection.representation,'representation'),subject=closed(selection.subject,['kind','ref'],'subject');
 need(subject.kind==='species'||subject.kind==='individual','unsupported subject kind');const subjectRef=ref(subject.ref,'subject');if(subject.kind==='species')need(same(subjectRef,descendant),'species subject differs from exact descendant');
 const glb=closed(selection.glb,['path','sha256','byteLength'],'GLB'),path=text(glb.path,'GLB path',1024);need(!path.startsWith('/')&&!path.includes('\\')&&!path.split('/').some(part=>!part||part==='.'||part==='..'),'normalized relative GLB path required');
 const glbPin=pin({sha256:glb.sha256,byteLength:glb.byteLength},'GLB',32*MIB);
 need(same(value.claims,ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_CLAIMS),'fixed claims differ');
 const result={version:ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_VERSION,id:value.id,revision:value.revision,context,annualSources,lineageSources:sources,descendant,selection:{representation,subject:{kind:subject.kind,ref:subjectRef},glb:{path,...glbPin}},anchor:anchor(value.anchor),claims:ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_CLAIMS};
 need(new TextEncoder().encode(atlasSettlementCanonicalJson(result)).length<=65536,'mapping exceeds 64 KiB');return freezeAtlasSettlementData(result) as AnnualSpeciesLineagePlanetPresentation;
}
function snapshot(bytes:Uint8Array,max:number,label:string):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'missing or oversized '+label);need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return bytes.slice();}
function capture(input:AnnualSpeciesLineagePlanetOriginals){
 need(input&&typeof input==='object'&&typeof input.current==='function','current original inputs required');need(typeof input.dateNs==='bigint','exact bigint date required');reviewAtlasSettlementDate(input.dateNs.toString());
 const current=input.current,originals={} as Record<AnnualSpeciesFileRole,Uint8Array>;
 for(const role of Object.keys(LIMITS) as AnnualSpeciesFileRole[])originals[role]=snapshot(input.annual.originals[role],LIMITS[role],role);
 const context={...input.context,envelopeBytes:snapshot(input.context.envelopeBytes,MIB,'envelope'),annualBytes:snapshot(input.context.annualBytes,16*MIB,'current annual')};
 text(context.universeSeed,'universe seed');text(context.labBody,'lab body');reviewAtlasSettlementBodyAddress(context.bodyAddress);
 need(input.baseZipBytes.buffer!==input.extensionZipBytes.buffer,'base and extension ZIPs must not share backing storage');
 const baseZipBytes=snapshot(input.baseZipBytes,32*MIB,'base ZIP'),extensionZipBytes=snapshot(input.extensionZipBytes,32*MIB,'extension ZIP'),eventBytes=snapshot(input.eventBytes,MIB,'event');
 need(baseZipBytes.length+extensionZipBytes.length+eventBytes.length<=ANNUAL_SPECIES_LINEAGE_LIMITS.sourceBytes,'lineage originals exceed combined 32 MiB cap');
 return{originals,context,baseZipBytes,extensionZipBytes,eventBytes,dateNs:input.dateNs,current,guard:()=>need(current(),'request retired')};
}
async function fresh(captured:ReturnType<typeof capture>,descendant:Ref,representation:Ref){
 const c=captured;c.guard();const annual=await reviewAnnualSpeciesPopulationOriginals(c.originals,c.context);c.guard();
 const assignedSpecies=annual.refinement.anchor.population.assignments.filter((row:JsonObject)=>BigInt(row.count)>0n).map((row:JsonObject)=>({id:row.species.id,revision:row.species.revision}));
 const review=await reviewAnnualSpeciesLineageSpecimen({expectedCompositionBundleSha256:annual.refinement.speciesSource.bundleSha256,assignedSpecies,descendant,baseZipBytes:c.baseZipBytes,extensionZipBytes:c.extensionZipBytes,eventBytes:c.eventBytes},representation,c.current);c.guard();
 need(review.context.event.instantNs===c.dateNs.toString(),'Atlas date must equal the exact event instant');
 const envelope={sha256:await compositionSha256(c.context.envelopeBytes),byteLength:c.context.envelopeBytes.length};c.guard();
 const annualSources={envelope,...annual.pins},s=review.context.sources,lineageSources={basePackage:s.basePackage,baseBundle:s.baseBundle,extensionPackage:s.extensionPackage,extensionBundle:s.extensionBundle,event:s.event};
 need(s.baseBundle.sha256===annual.refinement.speciesSource.bundleSha256,'base bundle differs from exact Civ pin');
 const choice=review.choice,selection={representation:{id:choice.id,revision:choice.revision},subject:{kind:choice.subject.kind,ref:{...choice.subject.ref}},glb:{path:choice.provenance.glb.path,sha256:choice.provenance.glb.sha256,byteLength:choice.provenance.glb.byteLength}};
 need(review.bytes.length===selection.glb.byteLength&&await compositionSha256(review.bytes)===selection.glb.sha256,'selected GLB bytes differ from exact artifact pin');c.guard();
 return{review,annualSources,lineageSources,selection};
}
export async function authorAnnualSpeciesLineagePlanetPresentation(input:AnnualSpeciesLineagePlanetOriginals&{descendant:Ref;representation:Ref;pose:AnnualSpeciesLineagePlanetPose;revision:number}):Promise<AnnualSpeciesLineagePlanetPresentation>{
 const c=capture(input),descendant=ref(copyAtlasSettlementJson(input.descendant),'descendant'),representation=ref(copyAtlasSettlementJson(input.representation),'representation'),pose=makeAnchor(input.pose),revision=integer(input.revision,'mapping revision');
 const result=await fresh(c,descendant,representation);c.guard();
 return validateAnnualSpeciesLineagePlanetPresentation({version:ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_VERSION,id:'atlas-annual-lineage-display',revision,context:{universeSeed:c.context.universeSeed,bodyAddress:c.context.bodyAddress,eventInstantNs:c.dateNs.toString()},annualSources:result.annualSources,lineageSources:result.lineageSources,descendant,selection:result.selection,anchor:pose,claims:ANNUAL_SPECIES_LINEAGE_PLANET_PRESENTATION_CLAIMS});
}
export async function reviewAnnualSpeciesLineagePlanetPresentation(input:unknown,originals:AnnualSpeciesLineagePlanetOriginals):Promise<AnnualSpeciesLineagePlanetReview>{
 const mapping=validateAnnualSpeciesLineagePlanetPresentation(input),c=capture(originals);c.guard();need(mapping.context.universeSeed===c.context.universeSeed&&mapping.context.bodyAddress===c.context.bodyAddress&&mapping.context.eventInstantNs===c.dateNs.toString(),'exact universe, body and event instant required');
 const result=await fresh(c,mapping.descendant,mapping.selection.representation);c.guard();
 need(sameCompositionJson(mapping.annualSources,result.annualSources)&&sameCompositionJson(mapping.lineageSources,result.lineageSources)&&sameCompositionJson(mapping.selection,result.selection),'annual/lineage original pins or complete selected representation, subject and GLB differ');
 need(mapping.descendant.id===result.review.context.descendant.id&&mapping.descendant.revision===result.review.context.descendant.revision,'exact descendant differs');
 return{mapping,review:result.review,candidate:{representation:result.review.representation,bytes:result.review.bytes}};
}
