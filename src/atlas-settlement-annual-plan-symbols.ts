/** Separate annual plan-2 symbols. No legacy binding or Building asset review. */
import {reviewAtlasAnnualSettlementPlan,type AtlasAnnualPlanContext,type AtlasAnnualPlanReview} from './atlas-settlement-annual-plan.ts';
import {reviewAtlasSettlementPlanSymbolBasis} from './atlas-settlement-plan.ts';
import {atlasSettlementSha256,atlasSettlementCanonicalJson,parseAtlasSettlementJson,copyAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {reviewAtlasSettlementWorldVersions,reviewAtlasSettlementBodyAddress,reviewAtlasSettlementDate,freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';
import {closed,identifier,integer,digest,compositionText as text} from './species-composition-sources.ts';
import {samePlanDeclaration as same} from './atlas-settlement-plan-declarations.ts';
import type {WorldVersions} from './address.ts';
export const ATLAS_ANNUAL_PLAN_SYMBOLS_VERSION='atlas-settlement-annual-plan-symbols-1';
export const ATLAS_ANNUAL_PLAN_SYMBOLS_CLAIMS=Object.freeze({symbolsOnly:true,physicalPlacementVerified:false,terrainContactVerified:false,constructionEstablished:false,populationEstablished:false,occupancyEstablished:false,capacityValidated:false,sourceAuthenticityVerified:false,simulationStateChanged:false});
type Axis=readonly [number,number,number];type Pin={sha256:string;byteLength:number};
export type AtlasAnnualPlanSymbols={version:typeof ATLAS_ANNUAL_PLAN_SYMBOLS_VERSION;id:string;revision:number;integrationStatus:'proposal-only';admission:'not-integrated';meaning:'authored-instance-symbols-only-not-building-geometry';
 sources:{plan:Pin;annualTransport:Pin};context:{universeSeed:string;bodyAddress:string;sampleNs:string;versions:WorldVersions};
 mapping:{kind:'reference-sphere-local-metres-1';direction:Axis;xAxisBodyFixed:Axis;yAxisBodyFixed:Axis;zAxisBodyFixed:Axis};claims:typeof ATLAS_ANNUAL_PLAN_SYMBOLS_CLAIMS};
export type RetainedAnnualPlanSymbols={proposal:AtlasAnnualPlanSymbols;originalBytes:Uint8Array;originalSha256:string};
export type AtlasAnnualPlanSymbolsReview={status:'current-supplied-annual-symbol-declarations-only';proposal:AtlasAnnualPlanSymbols;instances:readonly {id:string;translationM:Axis;yawDegrees:number}[];atlasPlacement:'not-bound';buildingArtifacts:'not-reviewed';occupantSources:'not-reviewed'};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas annual symbols: ${message}`);};
function snapshot(bytes:Uint8Array,max:number):Uint8Array{need(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=max,'missing/oversize original');need(!(typeof SharedArrayBuffer!=='undefined'&&bytes.buffer instanceof SharedArrayBuffer),'shared mutable original unsupported');return bytes.slice();}
export function validateAtlasAnnualPlanSymbols(value:unknown):AtlasAnnualPlanSymbols{
 const p=closed(copyAtlasSettlementJson(value),['version','id','revision','integrationStatus','admission','meaning','sources','context','mapping','claims'],'annual symbols');
 need(p.version===ATLAS_ANNUAL_PLAN_SYMBOLS_VERSION&&p.integrationStatus==='proposal-only'&&p.admission==='not-integrated'&&p.meaning==='authored-instance-symbols-only-not-building-geometry','unsupported symbols proposal');identifier(p.id);integer(p.revision,1);
 closed(p.sources,['plan','annualTransport'],'exact original source pins');for(const [role,max]of Object.entries({plan:16777216,annualTransport:33554432})){const pin=closed(p.sources[role],['sha256','byteLength'],'original pin');digest(pin.sha256);integer(pin.byteLength,1,max);}
 closed(p.context,['universeSeed','bodyAddress','sampleNs','versions'],'exact symbol context');text(p.context.universeSeed);reviewAtlasSettlementBodyAddress(p.context.bodyAddress);reviewAtlasSettlementDate(p.context.sampleNs);reviewAtlasSettlementWorldVersions(p.context.versions);
 const m=closed(p.mapping,['kind','direction','xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed'],'explicit direction/basis');need(m.kind==='reference-sphere-local-metres-1','unsupported reference mapping');
 for(const key of ['direction','xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed'])need(Array.isArray(m[key])&&m[key].length===3&&m[key].every((n:unknown)=>typeof n==='number'&&Number.isFinite(n)&&!Object.is(n,-0)&&Math.abs(n)<=1),'explicit finite bounded vectors required');
 reviewAtlasSettlementPlanSymbolBasis({xAxisBodyFixed:m.xAxisBodyFixed,yAxisBodyFixed:m.yAxisBodyFixed,zAxisBodyFixed:m.zAxisBodyFixed});need(Math.abs(Math.hypot(...m.direction)-1)<=1e-12&&same(m.direction,m.yAxisBodyFixed),'unit direction must exactly equal the authored local +Y axis');
 need(same(p.claims,ATLAS_ANNUAL_PLAN_SYMBOLS_CLAIMS),'fixed symbols-only/false authority claims required');need(new TextEncoder().encode(atlasSettlementCanonicalJson(p)).length<=65536,'symbols sidecar exceeds 64 KiB');return freezeAtlasSettlementData(p) as AtlasAnnualPlanSymbols;
}
export async function decodeAtlasAnnualPlanSymbols(bytes:Uint8Array):Promise<RetainedAnnualPlanSymbols>{const originalBytes=snapshot(bytes,65536),proposal=validateAtlasAnnualPlanSymbols(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)));return{proposal,originalBytes,originalSha256:await atlasSettlementSha256(originalBytes)};}
/** All location/orientation values are authored; pins/context come only from a
 * real fresh annual review, never a synthetic legacy binding. */
export function createAtlasAnnualPlanSymbols(id:string,revision:number,mapping:AtlasAnnualPlanSymbols['mapping'],review:AtlasAnnualPlanReview,context:AtlasAnnualPlanContext,versions:WorldVersions):AtlasAnnualPlanSymbols{
 return validateAtlasAnnualPlanSymbols({version:ATLAS_ANNUAL_PLAN_SYMBOLS_VERSION,id,revision,integrationStatus:'proposal-only',admission:'not-integrated',meaning:'authored-instance-symbols-only-not-building-geometry',
  sources:{plan:{sha256:review.originalSha256,byteLength:review.originalBytes.length},annualTransport:{sha256:review.annual.sha256,byteLength:review.annual.sourceBytes}},
  context:{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs,versions},mapping,claims:ATLAS_ANNUAL_PLAN_SYMBOLS_CLAIMS});
}
export async function reviewAtlasAnnualPlanSymbols(value:unknown,input:{planBytes:Uint8Array;annualTransportBytes:Uint8Array;context:AtlasAnnualPlanContext;versions:WorldVersions},current:()=>boolean=()=>true):Promise<AtlasAnnualPlanSymbolsReview>{
 const proposal=validateAtlasAnnualPlanSymbols(value),plan=snapshot(input.planBytes,16777216),annual=snapshot(input.annualTransportBytes,33554432),context={...input.context},versions=copyAtlasSettlementJson(input.versions) as WorldVersions;reviewAtlasSettlementWorldVersions(versions);
 const guard=()=>need(current(),'request retired');guard();const fresh=await reviewAtlasAnnualSettlementPlan(plan,annual,context,current);guard();
 need(same(proposal.sources,{plan:{sha256:fresh.originalSha256,byteLength:plan.length},annualTransport:{sha256:fresh.annual.sha256,byteLength:annual.length}})&&same(proposal.context,{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,sampleNs:context.dateNs,versions}),'exact plan/whole annual transport originals and current full context must match');
 const instances=fresh.plan.instances.map(row=>({id:row.id,translationM:[...row.transform.translationM] as unknown as Axis,yawDegrees:row.transform.yawDegrees}));
 return{status:'current-supplied-annual-symbol-declarations-only',proposal,instances:freezeAtlasSettlementData(instances),atlasPlacement:'not-bound',buildingArtifacts:'not-reviewed',occupantSources:'not-reviewed'};
}
