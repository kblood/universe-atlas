/** Memory-only sidecar workspace. The observation host owns every retained byte. */
import {ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES,decodeAtlasSettlementIndividualArrangement,reviewAtlasSettlementIndividualArrangement,
 type AtlasIndividualArrangementOriginal,type AtlasIndividualArrangementReview} from './atlas-settlement-individual-arrangement.ts';
import type {SettlementIndividualMembershipOwner} from './atlas-settlement-individual-membership-panel.ts';
import type {AtlasSettlementInstanceSymbols} from './atlas-settlement-plan-panel.ts';

export type RetainedSettlementIndividualArrangement=AtlasIndividualArrangementOriginal&{review:AtlasIndividualArrangementReview|null;reviewOwner:SettlementIndividualArrangementOwner|null};
export type SettlementIndividualArrangementOwner=Omit<SettlementIndividualMembershipOwner,'attachment'>&{
 attachment:RetainedSettlementIndividualArrangement|null;planIdentity:object;planBytes:Uint8Array;
 membershipIdentity:object;membershipBytes:Uint8Array;selection:string;symbols:AtlasSettlementInstanceSymbols|null};
type Host={getOwner:()=>SettlementIndividualArrangementOwner|null;current:()=>boolean;refresh:()=>void;
 canReplace:(owner:SettlementIndividualArrangementOwner,bytes:number)=>boolean;
 replace:(owner:SettlementIndividualArrangementOwner,value:RetainedSettlementIndividualArrangement|null)=>boolean};
export const retainedIndividualArrangementBytes=(value:RetainedSettlementIndividualArrangement|null)=>value?.originalBytes.length??0;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const sameOwner=(a:SettlementIndividualArrangementOwner|null,b:SettlementIndividualArrangementOwner|null)=>!!a&&!!b&&
 a.identity===b.identity&&a.linkIdentity===b.linkIdentity&&a.compositionIdentity===b.compositionIdentity&&a.bindingIdentity===b.bindingIdentity&&
 a.allocationIdentity===b.allocationIdentity&&a.planIdentity===b.planIdentity&&a.membershipIdentity===b.membershipIdentity&&a.selection===b.selection&&a.contextKey===b.contextKey;
export class AtlasSettlementIndividualArrangementWorkspace {
 private request=0;private busy=false;private error:string|null=null;private root:HTMLElement|null=null;private page=0;private instancePage=0;
 private observer:MutationObserver|null=null;private pagehideBound=false;private retireBound:(()=>void)|null=null;
 retire(value?:RetainedSettlementIndividualArrangement|null):void{++this.request;this.busy=false;this.error=null;if(value){value.review=null;value.reviewOwner=null;}}
 html(owner:SettlementIndividualArrangementOwner|null):string {
  const saved=owner?.attachment;
  if(saved?.review&&!sameOwner(owner,saved.reviewOwner))this.retire(saved);
  const review=saved?.review,rows=review?[...review.assigned.map(row=>({...row,kind:'assigned' as const})),...review.unassigned.map(row=>({...row,kind:'unassigned' as const}))]:[];
  this.page=Math.max(0,Math.min(this.page,Math.max(0,Math.ceil(rows.length/20)-1)));
  this.instancePage=Math.max(0,Math.min(this.instancePage,Math.max(0,Math.ceil((review?.summary.instances.length??0)/20)-1)));
  const symbols=owner?.symbols&&owner.symbols.planSha256===review?.planSha256?owner.symbols:null;
  return `<section id="civ-settlement-individual-arrangement" aria-label="Named member arrangement declarations"><h4>Named members and plan instances · authored arrangement</h4>
   <p>Attach the original settlement-individual-arrangement-1 after importing a plan and explicitly selecting a Civ membership record. Review reopens both originals and checks every named reference against existing exact-species instance allocations.</p>
   <label>Original arrangement JSON · at most 4 MiB within the shared source registry<input type="file" accept=".json,application/json" data-arrangement-file ${!owner?.selection||this.busy?'disabled':''}></label>
   <p role="status">${this.busy?'Reopening exact plan and membership sources…':this.error?escape(this.error):review?'Current supplied-source arrangement declarations reviewed.':'Arrangement unknown; explicit fresh review required.'}</p>
   ${saved?`<p>${escape(saved.value.id)}@${saved.value.revision} · ${saved.originalBytes.length} original bytes · <span class="code">${saved.originalSha256}</span></p>
    <button type="button" data-arrangement-action="review" ${!owner?.selection||this.busy?'disabled':''}>Review against original plan and selected membership</button><button type="button" data-arrangement-action="download">Download original arrangement</button><button type="button" data-arrangement-action="clear">Detach arrangement</button>`:''}
   ${review?`<p>Exact sample ${escape(review.sampleNs)} ns · ${escape(review.assigned.length)} named assigned · ${escape(review.unassigned.length)} named explicitly unassigned · ${escape(review.summary.membershipUnnamedRemainder)} Civ unnamed remainder · ${escape(review.summary.planBuildingUnallocated)} plan building-unallocated.</p>
    <p>Page ${this.page+1}/${Math.max(1,Math.ceil(rows.length/20))}. Instance transforms are authored plan declarations. Symbol status refers only to the independently shown reference-sphere ticks.</p>
    <button type="button" data-arrangement-action="previous" ${!this.page?'disabled':''}>Previous members</button><button type="button" data-arrangement-action="next" ${(this.page+1)*20>=rows.length?'disabled':''}>Next members</button>
    <ul>${rows.slice(this.page*20,(this.page+1)*20).map(row=>`<li>${escape(row.name)} · ${escape(row.individual.id)}@${row.individual.revision} · ${row.kind==='unassigned'?'explicitly unassigned':`instance ${escape(row.instance.id)} · ${escape(row.instance.buildingRef)} · local metres ${escape(row.instance.transform.translationM.join(', '))} · yaw ${escape(row.instance.transform.yawDegrees)}° · ${symbols?.instances.some(instance=>instance.id===row.instance.id)?`symbol shown${symbols.selectedInstanceId===row.instance.id?' and selected':''}`:'symbol not shown'}`}</li>`).join('')}</ul>
    ${!rows.length?'<p>The reviewed membership explicitly enumerates zero named individuals.</p>':''}
    <details><summary>Exact reviewed pins and authored policy</summary><pre>${escape(JSON.stringify({plan:review.value.plan,membership:review.value.membership.transport,recordSha256:review.membershipRecordSha256,species:review.value.membership.species,policy:review.value.policy},null,2))}</pre></details>
    <details><summary>Separate upstream residual declarations</summary><pre>${escape(JSON.stringify(review.value.membership.upstreamResiduals,null,2))}</pre></details>
    <p>Instance allocation page ${this.instancePage+1}/${Math.max(1,Math.ceil(review.summary.instances.length/20))}</p><button type="button" data-arrangement-action="instance-previous" ${!this.instancePage?'disabled':''}>Previous allocations</button><button type="button" data-arrangement-action="instance-next" ${(this.instancePage+1)*20>=review.summary.instances.length?'disabled':''}>Next allocations</button>
    <details><summary>Current page instance allocation remainders · not an unnamed count</summary><pre>${escape(JSON.stringify(review.summary.instances.slice(this.instancePage*20,(this.instancePage+1)*20),null,2))}</pre></details>`:''}
   <p>This is an authored assignment annotation at one exact sample. It creates no people or residence, changes no counts, shows no new symbols and grants no Building capacity, geometry, identity, rights or simulation validity.</p></section>`;
 }
 bind(root:HTMLElement,host:Host):void {
  this.observer?.disconnect();this.observer=null;const panel=root.querySelector<HTMLElement>('#civ-settlement-individual-arrangement');this.root=panel;this.retireBound=null;if(!panel)return;
  this.retireBound=()=>this.retire(host.getOwner()?.attachment);
  if(!this.pagehideBound){this.pagehideBound=true;window.addEventListener('pagehide',()=>this.retireBound?.());}
  this.observer=new MutationObserver(()=>{if(this.root===panel&&!panel.isConnected){this.retireBound?.();this.observer?.disconnect();this.observer=null;this.root=null;this.retireBound=null;}});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const live=()=>host.current()&&this.root===panel&&panel.isConnected;
  const action=(name:string,callback:()=>void)=>{const button=panel.querySelector<HTMLButtonElement>(`[data-arrangement-action="${name}"]`);if(button)button.onclick=()=>{if(live())callback();};};
  const file=panel.querySelector<HTMLInputElement>('[data-arrangement-file]');if(file)file.onchange=()=>{if(!live())return;const selected=file.files?.[0];file.value='';if(selected)void this.work(selected,host);};
  action('review',()=>{void this.work(null,host);});action('clear',()=>{const owner=host.getOwner();this.retire(owner?.attachment);if(owner)host.replace(owner,null);this.page=0;host.refresh();});
  action('previous',()=>{this.page=Math.max(0,this.page-1);host.refresh();});action('next',()=>{this.page++;host.refresh();});
  action('instance-previous',()=>{this.instancePage=Math.max(0,this.instancePage-1);host.refresh();});action('instance-next',()=>{this.instancePage++;host.refresh();});
  action('download',()=>{const bytes=host.getOwner()?.attachment?.originalBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download='original-settlement-individual-arrangement.json';try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}});
 }
 private async work(file:File|null,host:Host):Promise<void>{
  const owner=host.getOwner();this.retire(owner?.attachment);if(!owner)return;const saved=owner.attachment,request=this.request;
  const current=()=>request===this.request&&host.current()&&!!this.root?.isConnected&&sameOwner(owner,host.getOwner())&&host.getOwner()?.attachment===saved;
  this.busy=true;host.refresh();try{
   let next:RetainedSettlementIndividualArrangement;
   if(file){if(!file.size||file.size>ATLAS_INDIVIDUAL_ARRANGEMENT_MAX_BYTES||!host.canReplace(owner,file.size))throw new Error('The complete original arrangement exceeds its reader or shared source limit.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new Error('Original arrangement file size changed.');const original=await decodeAtlasSettlementIndividualArrangement(bytes);if(!current())return;next={...original,review:null,reviewOwner:null};this.page=0;
   }else{if(!saved)throw new Error('Import an original arrangement first.');const review=await reviewAtlasSettlementIndividualArrangement({arrangementBytes:saved.originalBytes,planBytes:owner.planBytes,membershipBytes:owner.membershipBytes,linkBytes:owner.linkBytes,context:owner.context,membershipRecordSha256:owner.selection,isCurrent:current});if(!current())return;next={...saved,review,reviewOwner:{...owner,attachment:null,symbols:null}};}
   if(!current())return;if(!host.canReplace(owner,retainedIndividualArrangementBytes(next))||!host.replace(owner,next))throw new Error('The shared source registry rejected the entire arrangement.');
  }catch(problem){if(current())this.error=problem instanceof Error?problem.message:String(problem);}
  finally{if(request===this.request){this.busy=false;host.refresh();}}
 }
}
