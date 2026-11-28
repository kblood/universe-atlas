/** Memory-only authoring for one explicit individual pose. The observation
 * registry owns originals; the scene controller owns loader/mount resources. */
import {ATLAS_INDIVIDUAL_PREVIEW_VERSION,ATLAS_INDIVIDUAL_PREVIEW_LIMITS,ATLAS_INDIVIDUAL_PREVIEW_CLAIMS,
 validateAtlasSettlementIndividualPreview,reviewAtlasSettlementIndividualPreview,
 type AtlasSettlementIndividualPreview,type AtlasSettlementIndividualPreviewInput,type AtlasSettlementIndividualPreviewReview} from './atlas-settlement-individual-preview.ts';
import {decodeAtlasSettlementIndividualArrangement,reviewAtlasSettlementIndividualArrangement,type AtlasIndividualArrangementReview} from './atlas-settlement-individual-arrangement.ts';
import {decodeAtlasSettlementIndividualMembership,reviewAtlasSettlementIndividualMembership} from './atlas-settlement-individual-membership.ts';
import {reviewAtlasSettlementPlan,decodeAtlasSettlementPlanPresentation} from './atlas-settlement-plan.ts';
import {decodeAtlasSettlementBinding,reviewAtlasSettlementBinding,type AtlasSettlementBindingReview} from './atlas-settlement-binding.ts';
import {atlasSettlementCanonicalJson,atlasSettlementSha256,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {readBiologicalPackage,type BiologicalPackage} from './species-biological-package.ts';
import type {RetainedAtlasSettlementPlan} from './atlas-settlement-plan-panel.ts';
import type {SettlementIndividualArrangementOwner,RetainedSettlementIndividualArrangement} from './atlas-settlement-individual-arrangement-panel.ts';
import type {RetainedSettlementIndividualMembership} from './atlas-settlement-individual-membership-panel.ts';
import type {JsonObject} from './species-composition-sources.ts';

type PreviewOriginal={originalBytes:Uint8Array;originalSha256:string;proposal:AtlasSettlementIndividualPreview};
export type RetainedSettlementIndividualPreview=PreviewOriginal&{review:AtlasSettlementIndividualPreviewReview|null;reviewOwner:SettlementIndividualPreviewOwner|null};
export type SettlementIndividualPreviewOwner={attachment:RetainedSettlementIndividualPreview|null;
 arrangementOwner:SettlementIndividualArrangementOwner;arrangement:RetainedSettlementIndividualArrangement;arrangementReview:AtlasIndividualArrangementReview;
 membership:RetainedSettlementIndividualMembership;plan:RetainedAtlasSettlementPlan;bindingReview:AtlasSettlementBindingReview;biological:BiologicalPackage};
export type AtlasSettlementIndividualPreviewPresentation=Readonly<{token:string;review:AtlasSettlementIndividualPreviewReview;
 biologicalPackageBytes:Uint8Array;isCurrent:()=>boolean;focusRequest:Readonly<{token:string;isCurrent:()=>boolean}>|null}>;
type Host={getOwner:()=>SettlementIndividualPreviewOwner|null;current:()=>boolean;refresh:()=>void;
 claimPreview?:()=>void;
 canReplace:(owner:SettlementIndividualPreviewOwner,bytes:number)=>boolean;
 replace:(owner:SettlementIndividualPreviewOwner,value:RetainedSettlementIndividualPreview|null)=>boolean};
export const retainedIndividualPreviewBytes=(value:RetainedSettlementIndividualPreview|null)=>value?.originalBytes.length??0;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const ref=(value:JsonObject):{id:string;revision:number}=>{const id=value.id,revision=value.revision;if(typeof id!=='string'||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1)throw new TypeError('Exact biological record reference required.');return{id,revision};};
const key=(value:JsonObject)=>{const exact=ref(value);return JSON.stringify([exact.id,exact.revision]);};
const emptyDraft=()=>({id:'',revision:'',individual:'',representation:'',x:'',y:'',z:'',yaw:''});
/** Include review identity, not just retained source identity: re-review retires
 * all previously issued intents even when the original bytes are unchanged. */
export function sameIndividualPreviewOwner(a:SettlementIndividualPreviewOwner|null,b:SettlementIndividualPreviewOwner|null):boolean {
 if(!a||!b)return false;const x=a.arrangementOwner,y=b.arrangementOwner;
 return a.arrangement===b.arrangement&&a.arrangementReview===b.arrangementReview&&a.membership===b.membership&&a.membership.review===b.membership.review&&
  a.plan===b.plan&&a.plan.review===b.plan.review&&a.plan.mapping===b.plan.mapping&&a.bindingReview===b.bindingReview&&a.biological===b.biological&&
  x.identity===y.identity&&x.linkIdentity===y.linkIdentity&&x.compositionIdentity===y.compositionIdentity&&x.bindingIdentity===y.bindingIdentity&&
  x.allocationIdentity===y.allocationIdentity&&x.planIdentity===y.planIdentity&&x.membershipIdentity===y.membershipIdentity&&x.selection===y.selection&&x.contextKey===y.contextKey;
}
// Preserve mutable parent review identities separately from their containers.
type OwnerSnapshot=SettlementIndividualPreviewOwner&{membershipReview:unknown;planReview:unknown;mappingReview:unknown};
const capture=(owner:SettlementIndividualPreviewOwner):OwnerSnapshot=>({...owner,membershipReview:owner.membership.review,planReview:owner.plan.review,mappingReview:owner.plan.mapping});
const matches=(saved:OwnerSnapshot|null,owner:SettlementIndividualPreviewOwner|null)=>!!saved&&!!owner&&sameIndividualPreviewOwner(saved,owner)&&saved.membershipReview===owner.membership.review&&saved.planReview===owner.plan.review&&saved.mappingReview===owner.plan.mapping;
async function decode(bytes:Uint8Array):Promise<PreviewOriginal>{
 if(!bytes.length||bytes.length>ATLAS_INDIVIDUAL_PREVIEW_LIMITS.bytes)throw new TypeError('Individual preview original must be 1 byte..64 KiB.');
 const originalBytes=bytes.slice(),proposal=validateAtlasSettlementIndividualPreview(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(originalBytes)));
 return {originalBytes,originalSha256:await atlasSettlementSha256(originalBytes),proposal};
}
export class AtlasSettlementIndividualPreviewWorkspace {
 private root:HTMLElement|null=null;private observer:MutationObserver|null=null;private lifecycle:AbortController|null=null;private pagehideBound=false;
 private retireBound:(()=>void)|null=null;private owner:OwnerSnapshot|null=null;private request=0;private serial=0;private busy=false;private error:string|null=null;
 private draft=emptyDraft();private personPage=0;private representationPage=0;
 private focusRequest:string|null=null;private focusAvailable=false;private focusActive=false;
 private focusMessage='Focus unavailable: explicitly Show a reviewed individual first.';
 private shown:{token:string;owner:OwnerSnapshot;attachment:RetainedSettlementIndividualPreview;review:AtlasSettlementIndividualPreviewReview;status:string;message:string|null}|null=null;
 retire(value?:RetainedSettlementIndividualPreview|null):void{++this.request;this.busy=false;this.error=null;this.hide();if(value){value.review=null;value.reviewOwner=null;}
  const status=this.root?.querySelector<HTMLElement>('[role="status"]:not([data-individual-preview-scene-status])');if(status)status.textContent='Explicit fresh review required after a source or draft change.';
  const show=this.root?.querySelector<HTMLButtonElement>('[data-individual-preview-action="show"]');if(show)show.disabled=true;}
 hide():void{if(!this.shown&&!this.focusRequest&&!this.focusActive)return;this.shown=null;this.focusRequest=null;this.focusAvailable=false;this.focusActive=false;this.focusMessage='Focus unavailable: explicitly Show a reviewed individual first.';this.updateFocusControls();const target=this.root?.querySelector<HTMLElement>('[data-individual-preview-scene-status]');if(target)target.textContent='Hidden · explicit Show required.';}
 private reviewed(owner:SettlementIndividualPreviewOwner|null):AtlasSettlementIndividualPreviewReview|null {
  const saved=owner?.attachment;return saved&&matches(saved.reviewOwner as OwnerSnapshot|null,owner)?saved.review:null;
 }
 presentation(owner:SettlementIndividualPreviewOwner|null,getOwner:()=>SettlementIndividualPreviewOwner|null):AtlasSettlementIndividualPreviewPresentation|null {
  const shown=this.shown;if(!shown)return null;
  const live=()=>this.shown===shown&&!!this.root?.isConnected&&!!getOwner()?.arrangementOwner.focused&&matches(shown.owner,getOwner())&&getOwner()?.attachment===shown.attachment&&this.reviewed(getOwner())===shown.review;
  if(!owner||!live()){this.hide();return null;}
  const focusToken=this.focusRequest;
  return {token:shown.token,review:shown.review,biologicalPackageBytes:owner.biological.originalBytes,isCurrent:live,
   focusRequest:focusToken?{token:focusToken,isCurrent:()=>live()&&this.focusRequest===focusToken}:null};
 }
 reportFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void {
  if((this.shown?.token??null)!==token||this.focusRequest!==request)return;
  this.focusAvailable=available;this.focusActive=active;this.focusMessage=message.slice(0,2048);this.updateFocusControls();
 }
 /** Retire the request as well as the camera lease; later context recovery must
  * never turn an old click into another camera movement. */
 retireFocus(token?:string,request?:string):void {if(token!==undefined&&(this.shown?.token!==token||this.focusRequest!==request)||!this.focusRequest&&!this.focusActive)return;this.focusRequest=null;this.focusActive=false;this.focusAvailable=false;this.focusMessage='Focus retired · explicitly focus again when available.';this.updateFocusControls();}
 private updateFocusControls():void {
  const focus=this.root?.querySelector<HTMLButtonElement>('[data-individual-preview-action="focus"]');if(focus)focus.disabled=!this.focusAvailable||this.focusActive||!!this.focusRequest;
  const release=this.root?.querySelector<HTMLButtonElement>('[data-individual-preview-action="release-focus"]');if(release)release.disabled=!this.focusRequest;
  const status=this.root?.querySelector<HTMLElement>('[data-individual-preview-focus-status]');if(status&&status.textContent!==this.focusMessage)status.textContent=this.focusMessage;
 }
 report(token:string,status:'loading'|'shown'|'rejected',message?:string):void {
  if(this.shown?.token!==token)return;this.shown.status=status;this.shown.message=message?.slice(0,2048)??null;
  const target=this.root?.querySelector<HTMLElement>('[data-individual-preview-scene-status]');if(target)target.textContent=`${status}${message?`: ${message.slice(0,2048)}`:''}`;
 }
 private choices(owner:SettlementIndividualPreviewOwner|null):JsonObject[]{
  const assigned=owner?.arrangementReview.assigned.find(row=>key(row.individual)===this.draft.individual);if(!owner||!assigned)return [];
  return owner.biological.bundle.representations.filter((row:JsonObject)=>row.kind!=='recipe-reference'&&row.subject.kind==='individual'&&key(row.subject.ref)===key(assigned.individual)&&row.artifacts?.glb);
 }
 html(owner:SettlementIndividualPreviewOwner|null):string {
  if(!matches(this.owner,owner)){this.retire(owner?.attachment);this.draft=emptyDraft();this.personPage=0;this.representationPage=0;this.owner=owner?capture(owner):null;}
  const saved=owner?.attachment,review=this.reviewed(owner),people=owner?.arrangementReview.assigned??[],representations=this.choices(owner),PAGE=20;
  this.personPage=Math.min(this.personPage,Math.max(0,Math.ceil(people.length/PAGE)-1));this.representationPage=Math.min(this.representationPage,Math.max(0,Math.ceil(representations.length/PAGE)-1));
  const person=people.find(row=>key(row.individual)===this.draft.individual),representation=representations.find(row=>key(row)===this.draft.representation);
  const field=(name:'id'|'revision'|'x'|'y'|'z'|'yaw',label:string)=>`<label>${label}<input data-individual-preview-draft="${name}" value="${escape(this.draft[name])}" maxlength="256" ${!owner||this.busy?'disabled':''}></label>`;
  const buttons=(kind:'people'|'representations',page:number,count:number)=>`<p>Page ${page+1}/${Math.max(1,Math.ceil(count/PAGE))} · ${count} choices</p><button type="button" data-individual-preview-action="${kind}-previous" ${!page?'disabled':''}>Previous</button><button type="button" data-individual-preview-action="${kind}-next" ${(page+1)*PAGE>=count?'disabled':''}>Next</button>`;
  return `<section id="civ-settlement-individual-preview" aria-label="Authored individual visual pose"><h4>One named individual · authored visual pose</h4>
   <p>Select one explicitly assigned person, their exact individual GLB and every local pose component. Prepare a proposal, freshly review it, then separately choose Show in planet scene. This illustration establishes no residence, containment, geometry, capacity, rights, population or simulation state.</p>
   ${!owner?'<p>Fresh current arrangement, exact selected membership, plan, authored mapping, binding and the matching biological package are required.</p>':''}
   ${buttons('people',this.personPage,people.length)}<label>Explicit assigned person<select data-individual-preview-person ${!owner||this.busy?'disabled':''}><option value="">Select exact person and assigned instance</option>
    ${person&&!people.slice(this.personPage*PAGE,(this.personPage+1)*PAGE).includes(person)?`<option selected value="${escape(this.draft.individual)}">${escape(person.name)} · ${escape(person.individual.id)}@${person.individual.revision} · ${escape(person.instance.id)}</option>`:''}
    ${people.slice(this.personPage*PAGE,(this.personPage+1)*PAGE).map(row=>`<option value="${escape(key(row.individual))}" ${key(row.individual)===this.draft.individual?'selected':''}>${escape(row.name)} · ${escape(row.individual.id)}@${row.individual.revision} · ${escape(row.instance.id)}</option>`).join('')}</select></label>
   ${buttons('representations',this.representationPage,representations.length)}<label>Exact individual-subject GLB<select data-individual-preview-representation ${!person||this.busy?'disabled':''}><option value="">Select representation revision</option>
    ${representation&&!representations.slice(this.representationPage*PAGE,(this.representationPage+1)*PAGE).includes(representation)?`<option selected value="${escape(this.draft.representation)}">${escape(representation.id)}@${representation.revision}</option>`:''}
    ${representations.slice(this.representationPage*PAGE,(this.representationPage+1)*PAGE).map(row=>`<option value="${escape(key(row))}" ${key(row)===this.draft.representation?'selected':''}>${escape(row.id)}@${row.revision}</option>`).join('')}</select></label>
   ${field('id','Proposal ID')}${field('revision','Explicit positive proposal revision')}${field('x','Local X in metres')}${field('y','Local Y in metres')}${field('z','Local Z in metres')}${field('yaw','Local yaw in degrees')}
   <p>Blank fields are unknown. Local +Y is up; positive yaw follows the right-hand rule. The existing instance transform and authored body mapping apply around this pose. Show preserves that pose; Focus is a separate camera action.</p>
   <button type="button" data-individual-preview-action="prepare" ${!owner||!person||!representation||this.busy?'disabled':''}>Prepare exact pinned proposal</button>
   <label>Original atlas-settlement-individual-preview-1 JSON · at most 64 KiB<input type="file" accept=".json,application/json" data-individual-preview-file ${!owner||this.busy?'disabled':''}></label>
   <p role="status">${this.busy?'Reopening original sources…':this.error?escape(this.error):review?'Fresh supplied-source review is current.':'Explicit fresh review required.'}</p>
   ${saved?`<p>${escape(saved.proposal.id)}@${saved.proposal.revision} · ${saved.originalBytes.length} original bytes · <span class="code">${saved.originalSha256}</span></p><details><summary>Complete proposal and every original source pin</summary><pre>${escape(JSON.stringify(saved.proposal,null,2))}</pre></details>
    <button type="button" data-individual-preview-action="review" ${!owner||this.busy?'disabled':''}>Freshly review exact proposal and all sources</button><button type="button" data-individual-preview-action="download">Download original preview sidecar</button><button type="button" data-individual-preview-action="clear">Detach preview sidecar</button>`:''}
   <button type="button" data-individual-preview-action="show" ${!review||!owner?.arrangementOwner.focused||this.busy?'disabled':''}>Show reviewed individual in planet scene</button><button type="button" data-individual-preview-action="hide">Hide individual preview</button>
   <p data-individual-preview-scene-status role="status">${this.shown?escape(`${this.shown.status}${this.shown.message?`: ${this.shown.message}`:''}`):'Hidden · explicit Show required.'}</p>
   <button type="button" data-individual-preview-action="focus" ${!this.focusAvailable||this.focusActive||this.focusRequest?'disabled':''}>Focus shown individual</button><button type="button" data-individual-preview-action="release-focus" ${!this.focusRequest?'disabled':''}>Release individual focus</button>
   <p data-individual-preview-focus-status role="status">${escape(this.focusMessage)}</p>
   <p>Focus pauses the date and scopes camera clipping and orbit limits to the current visual. Release restores the previous camera view. Visibility proves no residence, containment or terrain contact.</p>
   <p>One bounded static visual only. Source, selected membership, review, pose, sample, body or model changes retire Show immediately. Original files remain downloadable; returning to an earlier sample does not restore visibility.</p></section>`;
 }
 bind(root:HTMLElement,host:Host):void {
  this.observer?.disconnect();this.lifecycle?.abort();this.lifecycle=null;
  const panel=root.querySelector<HTMLElement>('#civ-settlement-individual-preview');this.root=panel;this.retireBound=()=>this.retire(host.getOwner()?.attachment);if(!panel){this.retireBound();this.owner=null;return;}
  if(!this.pagehideBound){this.pagehideBound=true;window.addEventListener('pagehide',()=>this.retireBound?.());}
  this.observer=new MutationObserver(()=>{if(this.root===panel&&!panel.isConnected){this.retireBound?.();this.owner=null;this.observer?.disconnect();this.lifecycle?.abort();this.root=null;}});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  this.lifecycle=new AbortController();document.addEventListener('toggle',event=>{const details=event.target;if(details instanceof HTMLDetailsElement&&!details.open&&details.contains(panel))this.hide();},{capture:true,signal:this.lifecycle.signal});
  const live=()=>host.current()&&this.root===panel&&panel.isConnected;
  const action=(name:string,callback:()=>void)=>{const button=panel.querySelector<HTMLButtonElement>(`[data-individual-preview-action="${name}"]`);if(button)button.onclick=()=>{if(live())callback();};};
  panel.querySelectorAll<HTMLInputElement>('[data-individual-preview-draft]').forEach(input=>{input.oninput=()=>{if(!live())return;this.retire(host.getOwner()?.attachment);this.draft[input.dataset.individualPreviewDraft as keyof typeof this.draft]=input.value;};});
  const person=panel.querySelector<HTMLSelectElement>('[data-individual-preview-person]');if(person)person.onchange=()=>{if(live()){this.retire(host.getOwner()?.attachment);this.draft.individual=person.value;this.draft.representation='';this.draft.x='';this.draft.y='';this.draft.z='';this.draft.yaw='';this.representationPage=0;host.refresh();}};
  const representation=panel.querySelector<HTMLSelectElement>('[data-individual-preview-representation]');if(representation)representation.onchange=()=>{if(live()){this.retire(host.getOwner()?.attachment);this.draft.representation=representation.value;host.refresh();}};
  const file=panel.querySelector<HTMLInputElement>('[data-individual-preview-file]');if(file)file.onchange=()=>{if(!live())return;const selected=file.files?.[0];file.value='';if(selected)void this.work('import',selected,host);};
  action('prepare',()=>{void this.work('prepare',null,host);});action('review',()=>{void this.work('review',null,host);});
  action('clear',()=>{const owner=host.getOwner();this.retire(owner?.attachment);if(owner)host.replace(owner,null);this.draft=emptyDraft();host.refresh();});
  action('hide',()=>{this.hide();host.refresh();});action('show',()=>{const owner=host.getOwner(),review=this.reviewed(owner);host.claimPreview?.();this.hide();if(owner?.arrangementOwner.focused&&owner.attachment&&review)this.shown={token:`individual-preview-${++this.serial}`,owner:capture(owner),attachment:owner.attachment,review,status:'requested',message:null};host.refresh();});
  action('focus',()=>{const owner=host.getOwner();if(!this.focusAvailable||this.focusRequest||this.shown?.status!=='shown'||!matches(this.shown.owner,owner)||this.reviewed(owner)!==this.shown.review)return;this.focusRequest=`individual-focus-${++this.serial}`;this.focusMessage='Focus requested · checking current mount and camera state.';this.updateFocusControls();});
  action('release-focus',()=>{this.retireFocus();});
  for(const [kind,field] of [['people','personPage'],['representations','representationPage']] as const)for(const [direction,delta] of [['previous',-1],['next',1]] as const)action(`${kind}-${direction}`,()=>{this[field]=Math.max(0,this[field]+delta);host.refresh();});
  action('download',()=>{const bytes=host.getOwner()?.attachment?.originalBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download='original-atlas-settlement-individual-preview.json';try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}});
 }
 /** Reopen every independent original, rather than trusting cached UI reports. */
 private async fresh(owner:SettlementIndividualPreviewOwner,current:()=>boolean):Promise<{input:AtlasSettlementIndividualPreviewInput;biological:BiologicalPackage}>{
  const a=owner.arrangementOwner,c=a.context,guard=()=>{if(!current())throw new TypeError('Individual preview request retired.');};guard();
  const arrangement=await reviewAtlasSettlementIndividualArrangement({arrangementBytes:owner.arrangement.originalBytes,planBytes:owner.plan.originalBytes,membershipBytes:owner.membership.transport.originalBytes,linkBytes:a.linkBytes,context:c,membershipRecordSha256:a.selection,isCurrent:current});guard();
  const arrangementOriginal=await decodeAtlasSettlementIndividualArrangement(owner.arrangement.originalBytes);guard();
  const membership=await reviewAtlasSettlementIndividualMembership(owner.membership.transport.originalBytes,a.linkBytes,c,{membershipRecordSha256:a.selection},current);guard();
  const membershipOriginal=await decodeAtlasSettlementIndividualMembership(owner.membership.transport.originalBytes);guard();
  const plan=await reviewAtlasSettlementPlan(owner.plan.originalBytes,{bindingBytes:c.bindingBytes,allocationBytes:c.allocationBytes,bindingContext:c.bindingContext,isCurrent:current});guard();
  const mapping=await decodeAtlasSettlementPlanPresentation(owner.plan.mapping!.originalBytes);guard();
  const originalBinding=await decodeAtlasSettlementBinding(c.bindingBytes);guard();const binding=await reviewAtlasSettlementBinding(originalBinding.binding,c.bindingContext);guard();
  const biological=await readBiologicalPackage(new Blob([owner.biological.originalBytes.slice().buffer]),new Set([membership.sourceBytePins.speciesBundle.sha256]));guard();
  return {input:{arrangement,arrangementOriginal,membership,membershipOriginal,plan,mapping,binding,context:c.bindingContext,biologicalPackageBytes:owner.biological.originalBytes},biological};
 }
 private async work(kind:'prepare'|'import'|'review',file:File|null,host:Host):Promise<void>{
  const owner=host.getOwner();this.retire(owner?.attachment);if(!owner)return;const snapshot=capture(owner),saved=owner.attachment,request=this.request,draft={...this.draft};
  const current=()=>request===this.request&&host.current()&&!!this.root?.isConnected&&matches(snapshot,host.getOwner())&&host.getOwner()?.attachment===saved;
  this.busy=true;host.refresh();try{
   let original:PreviewOriginal,review:AtlasSettlementIndividualPreviewReview|null=null;
   if(kind==='import'){
    if(!file||!file.size||file.size>ATLAS_INDIVIDUAL_PREVIEW_LIMITS.bytes||!host.canReplace(owner,file.size))throw new TypeError('Complete preview sidecar exceeds the reader or shared source limit.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new TypeError('Original sidecar size changed.');original=await decode(bytes);
   }else{
    const {input,biological}=await this.fresh(owner,current);if(!current())return;
    if(kind==='prepare'){
     if(!/^[1-9][0-9]*(?![\s\S])/.test(draft.revision)||!Number.isSafeInteger(Number(draft.revision)))throw new TypeError('Enter an explicit positive safe proposal revision.');
     const person=input.arrangement.assigned.find(row=>key(row.individual)===draft.individual),representation=biological.bundle.representations.find((row:JsonObject)=>key(row)===draft.representation);
     if(!person||!representation||representation.kind==='recipe-reference'||representation.subject.kind!=='individual'||key(representation.subject.ref)!==key(person.individual)||!representation.artifacts?.glb)throw new TypeError('Select the exact assigned individual and individual-subject GLB.');
     const number=(value:string,limit:number)=>{if(!value.trim())throw new TypeError('Every local pose field requires an explicit value.');if(!/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?(?![\s\S])/.test(value))throw new TypeError('Local pose requires decimal numeric fields.');const result=Number(value);if(!Number.isFinite(result)||Object.is(result,-0)||Math.abs(result)>limit)throw new TypeError('Local pose must contain finite bounded decimal values without negative zero.');return result;};
     const pin=(sha256:string,bytes:Uint8Array)=>({sha256,byteLength:bytes.length}),artifact=representation.artifacts.glb;
     const proposal=validateAtlasSettlementIndividualPreview({version:ATLAS_INDIVIDUAL_PREVIEW_VERSION,id:draft.id,revision:Number(draft.revision),integrationStatus:'proposal-only',admission:'not-integrated',
      sources:{arrangement:pin(input.arrangementOriginal.originalSha256,input.arrangementOriginal.originalBytes),plan:pin(input.plan.originalSha256,input.plan.originalBytes),planMapping:pin(input.mapping.originalSha256,input.mapping.originalBytes),binding:input.plan.bindingOriginal,membershipTransport:pin(input.membershipOriginal.sha256,input.membershipOriginal.originalBytes),biologicalPackage:pin(biological.archiveSha256,biological.originalBytes),speciesBundle:pin(biological.bundleSha256,biological.entries.get('bundle.json')!),glb:{sha256:artifact.sha256,byteLength:artifact.byteLength}},
      context:{...input.mapping.presentation.context,observationKey:input.plan.plan.sample.observationKey},selection:{individual:person.individual,species:input.arrangement.value.membership.species,instanceRef:person.instance.id,representation:ref(representation)},pose:{frame:'plan-instance-local-metres-y-up-1',translationM:[number(draft.x,1_000_000),number(draft.y,1_000_000),number(draft.z,1_000_000)],yawDegrees:number(draft.yaw,360)},claims:ATLAS_INDIVIDUAL_PREVIEW_CLAIMS});
     original=await decode(new TextEncoder().encode(atlasSettlementCanonicalJson(proposal)));
    }else{if(!saved)throw new TypeError('Prepare or import an original preview sidecar first.');original=await decode(saved.originalBytes);if(!current())return;review=await reviewAtlasSettlementIndividualPreview(original.proposal,input);}
   }
   if(!current())return;const next={...original,review,reviewOwner:review?{...snapshot,attachment:null}:null};
   if(!host.canReplace(owner,next.originalBytes.length)||!host.replace(owner,next))throw new TypeError('The shared source registry rejected the complete preview sidecar.');
  }catch(error){if(current())this.error=error instanceof Error?error.message:String(error);}
  finally{if(request===this.request){this.busy=false;host.refresh();}}
 }
}
