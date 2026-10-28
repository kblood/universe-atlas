/** Detached authoring aids. Choices are never a prepared/reviewed presentation. */
import {reviewAtlasAnnualArrangement,snapshotAnnualOriginal,type AtlasAnnualArrangementReview} from './atlas-settlement-annual-individual-arrangement.ts';
import type {AtlasAnnualIndividualPreview,AtlasAnnualIndividualPreviewSources} from './atlas-settlement-annual-individual-preview.ts';
import {readBiologicalPackage} from './species-biological-package.ts';
import {samePlanDeclaration as same} from './atlas-settlement-plan-declarations.ts';
import {identifier,integer,refKey,type JsonObject} from './species-composition-sources.ts';

type Ref={id:string;revision:number};
export type AnnualNamedAuthoringChoice={individual:Ref;species:Ref;instanceRef:string;profiles:string[];representations:{ref:Ref;path:string;sha256:string}[]};
export type AnnualNamedAuthoringReview={arrangementReview:AtlasAnnualArrangementReview;choices:AnnualNamedAuthoringChoice[]};
const exact=(row:Ref):Ref=>({id:row.id,revision:row.revision});
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Annual named authoring: ${message}`);};
const active=(row:JsonObject,at:bigint)=>row.temporal.axis==='big-bang-nanoseconds'&&at>=BigInt(row.temporal.validFromNs)&&(row.temporal.validUntilNs===null||at<BigInt(row.temporal.validUntilNs));
/** Reopen original membership/arrangement and the exact individual-source ZIP.
 * Building/profile originals are independently reopened by existing Inspect.
 * This catalog retains references, not decoded artifact buffers or authority. */
export async function reviewAnnualNamedAuthoringChoices(input:AtlasAnnualIndividualPreviewSources,current:()=>boolean):Promise<AnnualNamedAuthoringReview>{
 const roles={planBytes:16777216,annualTransportBytes:33554432,membershipTransportBytes:33554432,arrangementBytes:4194304,biologicalBytes:33554432,buildingBytes:4194304,occupantSourceBytes:33554432} as const;
 const bytes={} as Record<keyof typeof roles,Uint8Array>;let total=0;for(const [role,max]of Object.entries(roles)){const copy=snapshotAnnualOriginal(input[role as keyof typeof roles],max);bytes[role as keyof typeof roles]=copy;total+=copy.length;}need(total<=33554432,'combined originals exceed 32 MiB');
 const context={...input.context,envelopeBytes:snapshotAnnualOriginal(input.context.envelopeBytes,1048576),annualBytes:snapshotAnnualOriginal(input.context.annualBytes,16777216),spatialBytes:snapshotAnnualOriginal(input.context.spatialBytes,33554432)},guard=()=>need(current(),'request retired');guard();
 const arrangementReview=await reviewAtlasAnnualArrangement({...bytes,context},current);guard();const member=arrangementReview.membership.selected,pin=member.sources.originalBytes.individualSourceBundle;
 const biological=await readBiologicalPackage(new Blob([bytes.biologicalBytes.buffer as ArrayBuffer]),new Set([pin.sha256]));guard();const bundleBytes=biological.entries.get('bundle.json'),encoded=arrangementReview.membership.document.originalSources.individualSourceBundle,original=new TextEncoder().encode(encoded.parts.join(''));
 need(bundleBytes&&same({sha256:biological.bundleSha256,byteLength:bundleBytes.length},pin)&&original.length===bundleBytes.length&&original.every((b,i)=>b===bundleBytes![i]),'individual ZIP must match membership original bundle bytes');
 const species=biological.bundle.species.find((row:JsonObject)=>refKey(row)===refKey(member.target.species)),at=BigInt(context.dateNs);need(species&&same(species,member.sourceEvidence.species)&&active(species,at),'exact species evidence/annual biological interval differs');
 const individuals=new Map<string,JsonObject>(biological.bundle.individuals.map((row:JsonObject)=>[refKey(row),row])),evidence=new Map<string,JsonObject>(member.sourceEvidence.individuals.map((row:JsonObject)=>[refKey(row),row]));
 const choices:AnnualNamedAuthoringChoice[]=[];
 for(const assignment of arrangementReview.value.assignments){const individual=individuals.get(refKey(assignment.individual));need(individual&&same(individual,evidence.get(refKey(assignment.individual)))&&same(individual.species,member.target.species),'assigned individual differs from replayed membership');if(!active(individual!,at))continue;
  const instance=arrangementReview.planReview.plan.instances.find(row=>row.id===assignment.instanceRef)!,profiles=instance.allocations.filter(row=>same(row.species,member.target.species)&&BigInt(row.count)>0n).map(row=>row.profilePinRef);
  const representations=biological.bundle.representations.filter((row:JsonObject)=>row.kind!=='recipe-reference'&&row.subject.kind==='individual'&&same(row.subject.ref,assignment.individual)&&biological.entries.has(row.artifacts.glb.path)).map((row:JsonObject)=>({ref:exact(row as Ref),path:row.artifacts.glb.path,sha256:row.artifacts.glb.sha256}));
  choices.push({individual:exact(assignment.individual),species:exact(member.target.species),instanceRef:assignment.instanceRef,profiles,representations});
 }guard();return {arrangementReview,choices};
}
const esc=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const label=(ref:Ref)=>`${ref.id}@${ref.revision}`;
const vectorNames=['direction','xAxisBodyFixed','yAxisBodyFixed','zAxisBodyFixed','translationM'] as const;
/** Every field starts blank; selection indices belong only to a fresh catalog. */
export class AnnualNamedAuthoringForm{
 private choices:AnnualNamedAuthoringChoice[]|null=null;private page=0;private person='';private profile='';private representation='';private fields:Record<string,string>={};
 reset():void{this.choices=null;this.page=0;this.person='';this.profile='';this.representation='';this.fields={};}
 open(review:AnnualNamedAuthoringReview):void{this.reset();this.choices=review.choices;}
 html(disabled:boolean):string{
  const choices=this.choices;if(!choices)return '<p>Freshly review authoring choices to open detached controls. Every choice and coordinate starts blank.</p>';
  const pages=Math.max(1,Math.ceil(choices.length/20)),selected=this.person===''?null:choices[Number(this.person)],options=choices.slice(this.page*20,(this.page+1)*20).map((row,i)=>{const index=this.page*20+i;return `<option value="${index}" ${this.person===String(index)?'selected':''}>${esc(label(row.individual))} / ${esc(label(row.species))} / ${esc(row.instanceRef)}</option>`;}).join('');
  const choose=(kind:string,title:string,rows:string[],value:string)=>`<label>${title}<select data-annual-named-native-select="${kind}" ${disabled||!selected?'disabled':''}><option value="">Choose explicitly</option>${rows.map((text,i)=>`<option value="${i}" ${value===String(i)?'selected':''}>${esc(text)}</option>`).join('')}</select></label>`;
  const input=(key:string,title:string)=>`<label>${title}<input type="text" autocomplete="off" data-annual-named-native-input="${key}" value="${esc(this.fields[key]??'')}" ${disabled?'disabled':''}></label>`;
  return `<fieldset ${disabled?'disabled':''}><legend>Detached named illustration draft</legend><p>${choices.length} assigned individuals have matching source definitions and biological intervals. Profile references below come from positive exact-species plan allocations; Inspect must freshly review the selected Building/profile originals.</p><p>Assignment choices page ${this.page+1}/${pages}</p><button data-annual-named-native-page="-1" ${disabled||!this.page?'disabled':''}>Previous choices</button><button data-annual-named-native-page="1" ${disabled||this.page+1>=pages?'disabled':''}>Next choices</button><label>Exact assigned person / species / instance<select data-annual-named-native-select="person"><option value="">Choose explicitly</option>${options}</select></label>${selected?`<p>Selected ${esc(label(selected.individual))}, species ${esc(label(selected.species))}, instance ${esc(selected.instanceRef)}.</p>`:''}
   ${choose('profile','Exact allocation profile pin',selected?.profiles??[],this.profile)}${choose('representation','Exact individual-subject GLB',selected?.representations.map(row=>`${label(row.ref)} / ${row.path} / SHA-256 ${row.sha256}`)??[],this.representation)}
   ${input('id','Presentation ID')}${input('revision','Presentation revision')}
   <p>Enter a unit direction and orthonormal right-handed body-frame XYZ basis. Direction must equal Y. Enter the instance-local translation in metres and yaw in degrees. Coordinates are never filled from terrain or another preview.</p>
   ${vectorNames.map(key=>`<fieldset><legend>${key==='translationM'?'Instance-local translation (m)':key}</legend>${['x','y','z'].map((axis,index)=>input(`${key}.${index}`,axis)).join('')}</fieldset>`).join('')}${input('yawDegrees','Instance-local yaw (degrees)')}
   <button data-annual-named-action="apply-native">Apply detached controls into JSON draft</button><p>Apply replaces the JSON draft only. Continue with Inspect, Prepare, fresh presentation review, Show and Focus.</p></fieldset>`;
 }
 bind(root:HTMLElement,current:()=>boolean,changed:()=>void,refresh:()=>void):void{
  for(const input of root.querySelectorAll<HTMLInputElement>('[data-annual-named-native-input]'))input.oninput=()=>{if(!current())return;this.fields[input.dataset.annualNamedNativeInput!]=input.value;changed();};
  for(const select of root.querySelectorAll<HTMLSelectElement>('[data-annual-named-native-select]'))select.onchange=()=>{if(!current())return;const kind=select.dataset.annualNamedNativeSelect!;if(kind==='person'){this.person=select.value;this.profile='';this.representation='';}else if(kind==='profile')this.profile=select.value;else this.representation=select.value;changed();refresh();};
  for(const button of root.querySelectorAll<HTMLButtonElement>('[data-annual-named-native-page]'))button.onclick=()=>{if(!current()||!this.choices)return;const page=Math.max(0,Math.min(Math.max(0,Math.ceil(this.choices.length/20)-1),this.page+Number(button.dataset.annualNamedNativePage)));if(page===this.page)return;this.page=page;this.person='';this.profile='';this.representation='';changed();refresh();};
 }
 draft():{id:string;revision:number;selection:AtlasAnnualIndividualPreview['selection'];mapping:AtlasAnnualIndividualPreview['mapping'];pose:AtlasAnnualIndividualPreview['pose']}{
  const selected=this.person===''?null:this.choices?.[Number(this.person)],profile=this.profile===''?null:selected?.profiles[Number(this.profile)],representation=this.representation===''?null:selected?.representations[Number(this.representation)];need(selected&&profile&&representation,'explicit assigned person, profile pin and exact GLB choices required');
  const number=(key:string,limit:number)=>{const raw=this.fields[key]??'';need(raw.trim()!==''&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw.trim()),`explicit decimal ${key} required`);const n=Number(raw);need(Number.isFinite(n)&&!Object.is(n,-0)&&Math.abs(n)<=limit,`${key} outside finite bounds`);return n;};
  const id=this.fields.id??'';identifier(id);need(id.length<=128,'presentation ID too long');const revision=number('revision',Number.MAX_SAFE_INTEGER);integer(revision,1);
  const vector=(key:string,limit:number)=>[0,1,2].map(i=>number(`${key}.${i}`,limit)) as [number,number,number],direction=vector('direction',1),x=vector('xAxisBodyFixed',1),y=vector('yAxisBodyFixed',1),z=vector('zAxisBodyFixed',1),dot=(a:number[],b:number[])=>a.reduce((sum,n,i)=>sum+n*b[i]!,0);
  need([direction,x,y,z].every(v=>Math.abs(Math.hypot(...v)-1)<=1e-12)&&Math.abs(dot(x,y))<=1e-12&&Math.abs(dot(x,z))<=1e-12&&Math.abs(dot(y,z))<=1e-12&&Math.hypot(x[1]*y[2]-x[2]*y[1]-z[0],x[2]*y[0]-x[0]*y[2]-z[1],x[0]*y[1]-x[1]*y[0]-z[2])<=1e-12&&same(direction,y),'already orthonormal right-handed basis with direction equal to Y required');
  return {id,revision,selection:{individual:exact(selected!.individual),species:exact(selected!.species),instanceRef:selected!.instanceRef,profilePinRef:profile!,representation:exact(representation!.ref)},mapping:{kind:'reference-sphere-local-metres-1',direction,xAxisBodyFixed:x,yAxisBodyFixed:y,zAxisBodyFixed:z},pose:{translationM:vector('translationM',1000000),yawDegrees:number('yawDegrees',360)}};
 }
}
