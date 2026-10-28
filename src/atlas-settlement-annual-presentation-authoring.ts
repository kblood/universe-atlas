/** Detached representative-authoring catalog; no preparation or Show authority. */
import {reviewAtlasAnnualSettlementPlan,type AtlasAnnualPlanContext} from './atlas-settlement-annual-plan.ts';
import type {AtlasAnnualPresentation} from './atlas-settlement-annual-presentation.ts';
import type {AtlasAnnualAppendPresentation} from './atlas-settlement-annual-append-presentation.ts';
import {readBiologicalPackage,readStandaloneBiologicalPackage} from './species-biological-package.ts';
import {indexSpeciesRepresentationAppendCandidates} from './species-representation-append.ts';
import {identifier,integer,refKey,type JsonObject} from './species-composition-sources.ts';
import {parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {samePlanDeclaration as same} from './atlas-settlement-plan-declarations.ts';
import {freezeAtlasSettlementData} from './atlas-settlement-surface-evidence.ts';

type Ref={id:string;revision:number};
type Subject=AtlasAnnualPresentation['selection']['subject'];
export type AnnualRepresentativeAllocationChoice={instanceRef:string;species:Ref;count:string;profilePinRef:string;profileLabel:string;label:string;speciesApplicable:boolean};
export type AnnualRepresentativeRepresentationChoice={species:Ref;ref:Ref;subject:Subject;label:string};
export type AnnualRepresentativeAuthoringCatalog={allocations:AnnualRepresentativeAllocationChoice[];representations:AnnualRepresentativeRepresentationChoice[];sampleNs:string;plan:{id:string;revision:number;sha256:string};biological:{archiveSha256:string;bundleSha256:string}};
export type AnnualRepresentativeAuthoringSources={planBytes:Uint8Array;annualTransportBytes:Uint8Array;biologicalBytes:Uint8Array;context:AtlasAnnualPlanContext};
export type AnnualAppendRepresentativeAuthoringSources={planBytes:Uint8Array;annualTransportBytes:Uint8Array;compositionBytes:Uint8Array;appearanceBytes:Uint8Array;context:AtlasAnnualPlanContext};
export type AnnualAppendRepresentativeAuthoringCatalog=AnnualRepresentativeAuthoringCatalog&{appendRecordArtifacts:{id:string;path:string;byteLength:number;mediaType:string}[];appearance:{archiveSha256:string;bundleSha256:string}};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual representative authoring: ${message}`);};
const exact=(value:Ref):Ref=>({id:value.id,revision:value.revision});
const label=(value:Ref):string=>`${value.id}@${value.revision}`;
const active=(row:JsonObject,at:bigint):boolean=>row.temporal.axis==='big-bang-nanoseconds'&&at>=BigInt(row.temporal.validFromNs)&&(row.temporal.validUntilNs===null||at<BigInt(row.temporal.validUntilNs));
function snapshot(value:Uint8Array,max:number):Uint8Array{need(value instanceof Uint8Array&&value.length>0&&value.length<=max,'original missing or exceeds source cap');need(!(typeof SharedArrayBuffer!=='undefined'&&value.buffer instanceof SharedArrayBuffer),'shared mutable originals unsupported');return value.slice();}

/** Fresh annual replay and complete pinned biological ZIP review. The returned
 * catalog retains detached refs/labels only, never replays or artifact buffers.
 * Building/profile originals remain the separate Inspect/Prepare responsibility. */
export async function reviewAnnualRepresentativeAuthoringChoices(input:AnnualRepresentativeAuthoringSources,current:()=>boolean):Promise<AnnualRepresentativeAuthoringCatalog>{
 const planBytes=snapshot(input.planBytes,16777216),annual=snapshot(input.annualTransportBytes,33554432),biologicalBytes=snapshot(input.biologicalBytes,33554432);
 need(planBytes.length+annual.length+biologicalBytes.length<=33554432,'combined annual authoring originals exceed 32 MiB');
 const context={...input.context,envelopeBytes:snapshot(input.context.envelopeBytes,1048576),annualBytes:snapshot(input.context.annualBytes,16777216),spatialBytes:snapshot(input.context.spatialBytes,33554432)},guard=()=>need(current(),'request retired');guard();
 const fresh=await reviewAtlasAnnualSettlementPlan(planBytes,annual,context,current);guard();
 const biological=await readBiologicalPackage(new Blob([biologicalBytes.buffer as ArrayBuffer]),new Set([fresh.plan.civ.speciesCohort.speciesBundleSha256]));guard();
 const at=BigInt(context.dateNs),species=new Map<string,JsonObject>(biological.bundle.species.map((row:JsonObject)=>[refKey(row),row])),individuals=new Map<string,JsonObject>(biological.bundle.individuals.map((row:JsonObject)=>[refKey(row),row]));
 const allocations:AnnualRepresentativeAllocationChoice[]=[],allocatedSpecies=new Set<string>();
 for(const instance of fresh.plan.instances){
  const building=fresh.plan.buildings.find((row:JsonObject)=>row.id===instance.buildingRef);
  for(const allocation of instance.allocations){
   if(BigInt(allocation.count)<=0n)continue;
   const definition=species.get(refKey(allocation.species));need(definition,'exact positive allocated species absent from pinned biological package');
   const profile=building.occupantProfiles.find((row:JsonObject)=>row.id===allocation.profilePinRef),applicable=active(definition!,at);allocatedSpecies.add(refKey(allocation.species));
   allocations.push({instanceRef:instance.id,species:exact(allocation.species),count:allocation.count,profilePinRef:allocation.profilePinRef,
    profileLabel:`${allocation.profilePinRef} / ${label(profile.profile)} / artifact ${profile.profile.artifactRef} / Building ${instance.buildingRef}`,
    label:`${instance.id} / ${label(allocation.species)} / count ${allocation.count} / ${applicable?'applicable at exact sample':'biological interval conflict; visual blocked'}`,speciesApplicable:applicable});
  }
 }
 const representations:AnnualRepresentativeRepresentationChoice[]=[];
 for(const representation of biological.bundle.representations as JsonObject[]){
  if(representation.kind==='recipe-reference')continue;
  const individual=representation.subject.kind==='individual'?individuals.get(refKey(representation.subject.ref)):null;
  const owner=individual?individual.species:representation.subject.ref,definition=species.get(refKey(owner));
  if(!allocatedSpecies.has(refKey(owner))||!definition||!active(definition,at)||individual&&!active(individual,at))continue;
  const artifact=representation.artifacts.glb;need(biological.entries.has(artifact.path),'declared GLB artifact absent');
  representations.push({species:exact(owner),ref:exact(representation as Ref),subject:{kind:representation.subject.kind,ref:exact(representation.subject.ref)},label:`${label(representation as Ref)} / subject ${representation.subject.kind} ${label(representation.subject.ref)} / ${artifact.path} / SHA-256 ${artifact.sha256}`});
 }
 guard();return freezeAtlasSettlementData({allocations,representations,sampleNs:context.dateNs,plan:{id:fresh.plan.id,revision:fresh.plan.revision,sha256:fresh.originalSha256},biological:{archiveSha256:biological.archiveSha256,bundleSha256:biological.bundleSha256}});
}

/** Reviews a direct append's structure for a detached choice catalog. It lists
 * every supplementary artifact so the author explicitly chooses the append
 * record; it never uses the producer root receipt or filename to select one. */
export async function reviewAnnualAppendRepresentativeAuthoringChoices(input:AnnualAppendRepresentativeAuthoringSources,current:()=>boolean):Promise<AnnualAppendRepresentativeAuthoringCatalog>{
 const planBytes=snapshot(input.planBytes,16777216),annual=snapshot(input.annualTransportBytes,33554432),compositionBytes=snapshot(input.compositionBytes,33554432),appearanceBytes=snapshot(input.appearanceBytes,33554432);
 need(planBytes.length+annual.length+compositionBytes.length+appearanceBytes.length<=33554432,'annual append authoring sources exceed 32 MiB');
 const context={...input.context,envelopeBytes:snapshot(input.context.envelopeBytes,1048576),annualBytes:snapshot(input.context.annualBytes,16777216),spatialBytes:snapshot(input.context.spatialBytes,33554432)},guard=()=>need(current(),'request retired');guard();
 const fresh=await reviewAtlasAnnualSettlementPlan(planBytes,annual,context,current);guard();
 const composition=await readBiologicalPackage(new Blob([compositionBytes.buffer as ArrayBuffer]),new Set([fresh.plan.civ.speciesCohort.speciesBundleSha256]));guard();
 const appearance=await readStandaloneBiologicalPackage(new Blob([appearanceBytes.buffer as ArrayBuffer]));guard();
 need(same(appearance.bundle.species,composition.bundle.species)&&same(appearance.bundle.individuals,composition.bundle.individuals),'appearance package changes species or individual records');
 const original=composition.bundle.representations as JsonObject[],extended=appearance.bundle.representations as JsonObject[];
 need(extended.length===original.length+1&&same(extended.slice(0,-1),original),'appearance package is not one direct representation append');
 const appended=extended.at(-1)!;need(appended.kind!=='recipe-reference','appended record must be a GLB representation');
 const at=BigInt(context.dateNs),species=new Map<string,JsonObject>(composition.bundle.species.map((row:JsonObject)=>[refKey(row),row])),individuals=new Map<string,JsonObject>(composition.bundle.individuals.map((row:JsonObject)=>[refKey(row),row]));
 const allocations:AnnualRepresentativeAllocationChoice[]=[],allocatedSpecies=new Set<string>();
 for(const instance of fresh.plan.instances){const building=fresh.plan.buildings.find((row:JsonObject)=>row.id===instance.buildingRef);for(const allocation of instance.allocations){if(BigInt(allocation.count)<=0n)continue;const definition=species.get(refKey(allocation.species));need(definition,'exact positive allocated species absent from composition package');const profile=building.occupantProfiles.find((row:JsonObject)=>row.id===allocation.profilePinRef),applicable=active(definition!,at);allocatedSpecies.add(refKey(allocation.species));allocations.push({instanceRef:instance.id,species:exact(allocation.species),count:allocation.count,profilePinRef:allocation.profilePinRef,profileLabel:`${allocation.profilePinRef} / ${label(profile.profile)} / artifact ${profile.profile.artifactRef} / Building ${instance.buildingRef}`,label:`${instance.id} / ${label(allocation.species)} / count ${allocation.count} / ${applicable?'applicable at exact sample':'biological interval conflict; visual blocked'}`,speciesApplicable:applicable});}}
 const subject=appended.subject,individual=subject.kind==='individual'?individuals.get(refKey(subject.ref)):null,owner=individual?individual.species:subject.ref,definition=species.get(refKey(owner)),representations:AnnualRepresentativeRepresentationChoice[]=[];
 if(allocatedSpecies.has(refKey(owner))&&definition&&active(definition,at)&&(!individual||active(individual,at))){const glb=appended.artifacts.glb;need(appearance.entries.has(glb.path),'appended GLB artifact missing');representations.push({species:exact(owner),ref:exact(appended as Ref),subject:{kind:subject.kind,ref:exact(subject.ref)},label:`${label(appended as Ref)} / appended subject ${subject.kind} ${label(subject.ref)} / ${glb.path} / SHA-256 ${glb.sha256}`});}
 const appendRecordPaths=new Set(indexSpeciesRepresentationAppendCandidates(appearance).filter(row=>row.representation.id===appended.id&&row.representation.revision===appended.revision).map(row=>row.appendRecordPath));
 need(appendRecordPaths.size>0,'appended representation has no declaration-shaped supplementary append record');
 const appendRecordArtifacts=(appended.artifacts.supplementary as JsonObject[]).filter(row=>appendRecordPaths.has(row.path)).map(row=>({id:row.id,path:row.path,byteLength:row.byteLength,mediaType:row.mediaType}));
 guard();return freezeAtlasSettlementData({allocations,representations,appendRecordArtifacts,sampleNs:context.dateNs,plan:{id:fresh.plan.id,revision:fresh.plan.revision,sha256:fresh.originalSha256},biological:{archiveSha256:composition.archiveSha256,bundleSha256:composition.bundleSha256},appearance:{archiveSha256:appearance.archiveSha256,bundleSha256:appearance.bundleSha256}}) as AnnualAppendRepresentativeAuthoringCatalog;
}

const esc=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const vectors=['direction','xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed','translationM'] as const;
/** All new choices/fields are blank; Apply only supplies a detached JSON draft. */
export class AnnualRepresentativeAuthoringForm{
 private catalog:AnnualRepresentativeAuthoringCatalog|null=null;private appendRecordArtifacts:AnnualAppendRepresentativeAuthoringCatalog['appendRecordArtifacts']|null=null;private appendRecordPath='';private allocation='';private profile='';private representation='';private allocationPage=0;private representationPage=0;private fields:Record<string,string>={};
 reset():void{this.catalog=null;this.appendRecordArtifacts=null;this.appendRecordPath='';this.allocation='';this.profile='';this.representation='';this.allocationPage=0;this.representationPage=0;this.fields={};}
 open(catalog:AnnualRepresentativeAuthoringCatalog):void{this.reset();this.catalog=catalog;}
 openAppend(catalog:AnnualAppendRepresentativeAuthoringCatalog):void{this.reset();this.catalog=catalog;this.appendRecordArtifacts=catalog.appendRecordArtifacts;}
 private selected():AnnualRepresentativeAllocationChoice|null{return this.allocation===''?null:this.catalog?.allocations[Number(this.allocation)]??null;}
 private representations():AnnualRepresentativeRepresentationChoice[]{const selected=this.selected();return selected?.speciesApplicable?this.catalog?.representations.filter(row=>same(row.species,selected.species))??[]:[];}
 html(disabled:boolean):string{
  const catalog=this.catalog;if(!catalog)return '<p>Freshly review representative authoring choices to open blank detached controls.</p>';
  const selected=this.selected(),representations=this.representations(),allocationPages=Math.max(1,Math.ceil(catalog.allocations.length/20)),representationPages=Math.max(1,Math.ceil(representations.length/20));
  const options=(rows:{label:string}[],page:number,value:string)=>rows.slice(page*20,(page+1)*20).map((row,index)=>`<option value="${page*20+index}" ${value===String(page*20+index)?'selected':''}>${esc(row.label)}</option>`).join('');
  const paging=(kind:string,page:number,pages:number)=>`<p>${kind} choices page ${page+1}/${pages}</p><button data-annual-representative-native-page="${kind}:-1" ${disabled||!page?'disabled':''}>Previous ${kind}</button><button data-annual-representative-native-page="${kind}:1" ${disabled||page+1>=pages?'disabled':''}>Next ${kind}</button>`;
  const input=(key:string,title:string,max=1024)=>`<label>${title}<input type="text" autocomplete="off" maxlength="${max}" data-annual-representative-native-input="${key}" value="${esc(this.fields[key]??'')}" ${disabled?'disabled':''}></label>`;
  return `<fieldset ${disabled?'disabled':''}><legend>Detached representative illustration draft</legend><p>Plan ${esc(catalog.plan.id)}@${catalog.plan.revision}; exact sample ${esc(catalog.sampleNs)} ns. ${catalog.allocations.length} positive allocation choices; ${catalog.representations.length} applicable species-matching GLB alternatives. Building/occupant originals still require independent Inspect/Prepare review.</p>
   ${paging('allocation',this.allocationPage,allocationPages)}<label>Positive instance / exact species allocation<select data-annual-representative-native-select="allocation"><option value="">Choose explicitly</option>${options(catalog.allocations,this.allocationPage,this.allocation)}</select></label>
   ${selected?`<p>Selected ${esc(selected.label)}. No named resident is selected.</p>`:''}<label>Exact allocated profile pin<select data-annual-representative-native-select="profile" ${disabled||!selected?'disabled':''}><option value="">Choose explicitly</option>${selected?`<option value="${esc(selected.profilePinRef)}" ${this.profile===selected.profilePinRef?'selected':''}>${esc(selected.profileLabel)}</option>`:''}</select></label>
   ${paging('representation',this.representationPage,representationPages)}<label>${this.appendRecordArtifacts?'Newly appended exact GLB and subject':'Existing exact GLB and complete subject'}<select data-annual-representative-native-select="representation" ${disabled||!selected||!this.profile?'disabled':''}><option value="">Choose explicitly</option>${options(representations,this.representationPage,this.representation)}</select></label>
   ${selected&&!representations.length?'<p>No applicable GLB alternatives for this exact species/sample. Counts remain unchanged; no substitute is chosen.</p>':''}
   ${this.appendRecordArtifacts?`<label>Supplementary artifact selected as append record<select data-annual-representative-native-select="append-record" ${disabled?'disabled':''}><option value="">Choose the record explicitly</option>${this.appendRecordArtifacts.map(row=>`<option value="${esc(row.path)}" ${this.appendRecordPath===row.path?'selected':''}>${esc(row.path)} · ${esc(row.mediaType)} · ${row.byteLength} bytes</option>`).join('')}</select></label><p>Only supplementary JSON entries whose declared record identifies the selected appended representation and subject are listed. Inspect and Prepare still reopen both exact ZIPs and verify the complete record, base pins and artifact bytes.</p>`:''}
   ${input('id','Presentation ID',256)}${input('revision','Presentation revision')}
   <p>Enter every unit direction and body-frame XYZ axis component explicitly. Basis must already be orthonormal/right-handed and direction must equal Y; no normalization or terrain inference. Enter the separate instance-local offset (each component within ±1,000,000,000 metres) and yaw within ±360 degrees.</p>
   ${vectors.map(key=>`<fieldset><legend>${key==='translationM'?'Representative local translation (m)':key}</legend>${['x','y','z'].map((axis,index)=>input(`${key}.${index}`,axis)).join('')}</fieldset>`).join('')}${input('yawDegrees','Representative local yaw (degrees)')}
   <button data-annual-plan-action="${this.appendRecordArtifacts?'apply-append-native':'apply-native'}">Apply detached controls into JSON draft</button><p>Apply edits the raw draft only. Continue with Inspect, Prepare, fresh presentation review, explicit Show and Focus. It creates no visual or source acceptance.</p></fieldset>`;
 }
 bind(root:HTMLElement,current:()=>boolean,changed:()=>void,refresh:()=>void):void{
  for(const input of root.querySelectorAll<HTMLInputElement>('[data-annual-representative-native-input]'))input.oninput=()=>{if(!current())return;this.fields[input.dataset.annualRepresentativeNativeInput!]=input.value;changed();};
  for(const select of root.querySelectorAll<HTMLSelectElement>('[data-annual-representative-native-select]'))select.onchange=()=>{if(!current())return;const kind=select.dataset.annualRepresentativeNativeSelect!;if(kind==='allocation'){this.allocation=select.value;this.profile='';this.representation='';this.representationPage=0;}else if(kind==='profile'){this.profile=select.value;this.representation='';this.representationPage=0;}else if(kind==='append-record')this.appendRecordPath=select.value;else this.representation=select.value;changed();refresh();};
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-annual-representative-native-page]'))button.onclick=()=>{if(!current()||!this.catalog)return;const [kind,step]=button.dataset.annualRepresentativeNativePage!.split(':'),isAllocation=kind==='allocation',count=isAllocation?this.catalog.allocations.length:this.representations().length,old=isAllocation?this.allocationPage:this.representationPage,next=Math.max(0,Math.min(Math.max(0,Math.ceil(count/20)-1),old+Number(step)));if(next===old)return;if(isAllocation){this.allocationPage=next;this.allocation='';this.profile='';this.representationPage=0;}else this.representationPage=next;this.representation='';changed();refresh();};
 }
 draft():Pick<AtlasAnnualPresentation,'id'|'revision'|'selection'|'mapping'|'pose'>{
  const selected=this.selected(),representation=this.representation===''?null:this.representations()[Number(this.representation)];need(selected&&this.profile===selected.profilePinRef&&representation,'explicit positive allocation, exact profile pin and applicable GLB required');
  const id=this.fields.id??'';identifier(id);
  const number=(key:string,limit:number)=>{const raw=this.fields[key]??'';need(raw.trim()!==''&&raw.length<=1024,`explicit ${key} required`);const value=parseAtlasSettlementJson(raw);need(typeof value==='number'&&Number.isFinite(value)&&!Object.is(value,-0)&&Math.abs(value)<=limit,`finite bounded ${key} required`);return value as number;};
  const revision=number('revision',Number.MAX_SAFE_INTEGER);integer(revision,1);
  const vector=(key:string,limit:number)=>[0,1,2].map(index=>number(`${key}.${index}`,limit)) as [number,number,number],direction=vector('direction',1),x=vector('xAxisBodyFixed',1),y=vector('yAxisBodyFixed',1),z=vector('zAxisBodyFixed',1),dot=(a:number[],b:number[])=>a.reduce((sum,value,index)=>sum+value*b[index]!,0);
  need([direction,x,y,z].every(value=>Math.abs(Math.hypot(...value)-1)<=1e-12)&&Math.abs(dot(x,y))<=1e-12&&Math.abs(dot(x,z))<=1e-12&&Math.abs(dot(y,z))<=1e-12&&Math.hypot(x[1]*y[2]-x[2]*y[1]-z[0],x[2]*y[0]-x[0]*y[2]-z[1],x[0]*y[1]-x[1]*y[0]-z[2])<=1e-12&&same(direction,y),'already orthonormal right-handed basis with direction equal to Y required');
  return {id,revision,selection:{instanceRef:selected!.instanceRef,species:exact(selected!.species),profilePinRef:this.profile,representation:exact(representation!.ref),subject:{kind:representation!.subject.kind,ref:exact(representation!.subject.ref)}},mapping:{kind:'reference-sphere-local-metres-1',direction,xAxisBodyFixed:x,yAxisBodyFixed:y,zAxisBodyFixed:z},pose:{translationM:vector('translationM',1e9),yawDegrees:number('yawDegrees',360)}};
 }
 draftAppend():Pick<AtlasAnnualAppendPresentation,'id'|'revision'|'selection'|'mapping'|'pose'>{need(this.appendRecordArtifacts&&this.appendRecordPath&&this.appendRecordArtifacts.some(row=>row.path===this.appendRecordPath),'explicit append-record artifact choice required');const value=this.draft();return {...value,selection:{...value.selection,appendRecordPath:this.appendRecordPath}};}
}
