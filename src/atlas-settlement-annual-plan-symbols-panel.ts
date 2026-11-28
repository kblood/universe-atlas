/** Native annual symbol controls; source originals stay in the host registry. */
import {decodeAtlasAnnualSettlementPlan,reviewAtlasAnnualSettlementPlan,type AtlasAnnualPlanContext} from './atlas-settlement-annual-plan.ts';
import {createAtlasAnnualPlanSymbols,decodeAtlasAnnualPlanSymbols,reviewAtlasAnnualPlanSymbols,type RetainedAnnualPlanSymbols,type AtlasAnnualPlanSymbolsReview} from './atlas-settlement-annual-plan-symbols.ts';
import {atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import type {WorldVersions} from './address.ts';
import type {AtlasSettlementPlanSymbolPresentation} from './atlas-settlement-marker.ts';
import type {AtlasSettlementDevelopmentLevelSelectionReview} from './atlas-settlement-development-level-selection.ts';
export type AnnualSymbolsOwner={identity:object;annualIdentity:object;contextKey:string;context:AtlasAnnualPlanContext;versions:WorldVersions;focused:boolean;planBytes:Uint8Array|null;annualTransportBytes:Uint8Array;sidecar:RetainedAnnualPlanSymbols|null;developmentLevelSelection:AtlasSettlementDevelopmentLevelSelectionReview|null;hasLevelSelectionSource:boolean;levelBuildingBytes:readonly Uint8Array[]};
export type AnnualSymbolsHost={getOwner:()=>AnnualSymbolsOwner|null;current:()=>boolean;refresh:()=>void;canReplace:(owner:AnnualSymbolsOwner,bytes:number)=>boolean;replace:(owner:AnnualSymbolsOwner,sidecar:RetainedAnnualPlanSymbols|null)=>boolean;claimSymbols:()=>void};
const sameSources=(a:AnnualSymbolsOwner|null,b:AnnualSymbolsOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annualIdentity===b.annualIdentity&&a.planBytes===b.planBytes&&a.annualTransportBytes===b.annualTransportBytes&&a.contextKey===b.contextKey&&a.focused===b.focused&&a.developmentLevelSelection===b.developmentLevelSelection&&a.hasLevelSelectionSource===b.hasLevelSelectionSource&&a.levelBuildingBytes===b.levelBuildingBytes;
const sameOwner=(a:AnnualSymbolsOwner|null,b:AnnualSymbolsOwner|null)=>sameSources(a,b)&&a!.sidecar===b!.sidecar;
const esc=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const blank=()=>({id:'',revision:'',direction:'',x:'',y:'',z:''});
export class AtlasAnnualPlanSymbolsPanel{
 private owner:AnnualSymbolsOwner|null=null;private reviewedOwner:AnnualSymbolsOwner|null=null;private review:AtlasAnnualPlanSymbolsReview|null=null;
 private root:HTMLElement|null=null;private observer:MutationObserver|null=null;private request=0;private serial=0;private busy=false;private error:string|null=null;private draft=blank();private page=0;private allocationPage=0;private selected='';
 private shown:{token:string;owner:AnnualSymbolsOwner;review:AtlasAnnualPlanSymbolsReview}|null=null;
 retire():void{++this.request;this.busy=false;this.error=null;this.review=null;this.reviewedOwner=null;this.hide();}
 release():void{this.retire();this.owner=null;}
 hide():void{this.shown=null;this.updateStatus();}
 private updateStatus():void{const status=this.root?.querySelector<HTMLElement>('[data-annual-symbol-status]');if(status)status.textContent=this.busy?'Freshly reopening exact plan-2 and annual transport originals…':this.error??(this.review?'Fresh exact symbol review available; explicit Show required.':'Fresh exact symbol review required.');const show=this.root?.querySelector<HTMLButtonElement>('[data-annual-symbol-action="show"]');if(show)show.disabled=this.busy||!this.review||!this.owner?.focused;const state=this.root?.querySelector<HTMLElement>('[data-annual-symbol-intent]');if(state)state.textContent=this.shown?'Explicit annual instance symbol intent active.':'Symbols hidden; nothing is restored automatically.';}
 private sync(owner:AnnualSymbolsOwner|null):void{if(!sameOwner(this.owner,owner)){if(!sameSources(this.owner,owner)){this.draft=blank();this.page=0;this.selected='';this.allocationPage=0;}this.retire();this.owner=owner;}}
 presentation(owner:AnnualSymbolsOwner|null):AtlasSettlementPlanSymbolPresentation|null{
  const shown=this.shown;if(!shown)return null;
  if(!owner?.focused||!this.root?.isConnected||!sameOwner(shown.owner,owner)||!sameOwner(this.reviewedOwner,owner)||shown.review!==this.review||!owner.sidecar){this.retire();return null;}
  const p=shown.review.proposal;
  const level=owner.developmentLevelSelection;if(level&&(level.plan.sha256!==p.sources.plan.sha256||level.plan.byteLength!==p.sources.plan.byteLength||
   level.annualTransport.sha256!==p.sources.annualTransport.sha256||level.sampleNs!==p.context.sampleNs)){this.retire();return null;}
  const selectedIds=level?new Set(level.proposal.selection.instanceRefs):null;
  return{token:shown.token,planSha256:p.sources.plan.sha256,mappingSha256:owner.sidecar.originalSha256,annualTransportSha256:p.sources.annualTransport.sha256,
   universeSeed:p.context.universeSeed,bodyAddress:p.context.bodyAddress,sampleNs:p.context.sampleNs,direction:p.mapping.direction,basis:p.mapping,
   instances:level?shown.review.instances.filter(row=>selectedIds!.has(row.id)):shown.review.instances,buildingEnvelopes:shown.review.buildingEnvelopes,selectedInstanceId:this.selected||null};
 }
 html(owner:AnnualSymbolsOwner|null):string{
  this.sync(owner);const plan=owner?.planBytes?decodeAtlasAnnualSettlementPlan(owner.planBytes):null,allInstances=plan?.instances??[],levelRefs=owner?.developmentLevelSelection?.proposal.selection.instanceRefs,instances=levelRefs?allInstances.filter(row=>levelRefs.includes(row.id)):allInstances,pages=Math.max(1,Math.ceil(instances.length/20));this.page=Math.max(0,Math.min(this.page,pages-1));
  const selected=instances.find(row=>row.id===this.selected),allocationPages=Math.max(1,Math.ceil((selected?.allocations.length??0)/20));this.allocationPage=Math.max(0,Math.min(this.allocationPage,allocationPages-1));
  const field=(key:keyof ReturnType<typeof blank>,label:string)=>`<label>${label}<input data-annual-symbol-draft="${key}" value="${esc(this.draft[key])}" ${!owner||this.busy?'disabled':''} maxlength="4096"></label>`;
  return`<section data-annual-symbol-root><h4>Annual plan-2 · authored instance symbols</h4><p>Separate symbols-only sidecar. Select an exact plan-2 and current annual transport; Building/occupant and representative GLB sidecars are independent. No legacy binding is created; annual atlasPlacement remains not-bound.</p>
   <p>Every direction and basis component is explicit. Enter three comma-separated finite numbers for each vector. Unit, orthogonal, right-handed axes are required within 10⁻¹²; direction must exactly equal +Y. No normalization, inferred north or terrain snap.</p>
   ${field('id','Symbol sidecar ID')}${field('revision','Explicit positive revision')}${field('direction','Body direction: x,y,z')}${field('x','xAxisBodyFixed: x,y,z')}${field('y','yAxisBodyFixed: x,y,z')}${field('z','zAxisBodyFixed: x,y,z')}
   <button type="button" data-annual-symbol-action="prepare" ${!plan||this.busy?'disabled':''}>Prepare exact pinned symbol sidecar</button>
   <label>Original annual symbols sidecar · at most 64 KiB<input type="file" accept=".json,application/json" data-annual-symbol-file ${!plan||this.busy?'disabled':''}></label>
   ${owner?.sidecar?`<p class="code">${esc(owner.sidecar.proposal.id)}@${owner.sidecar.proposal.revision} · ${owner.sidecar.originalBytes.length} original bytes · ${owner.sidecar.originalSha256}</p><button type="button" data-annual-symbol-action="download">Export / download exact original symbol sidecar</button><button type="button" data-annual-symbol-action="clear">Clear symbol sidecar</button>`:''}
   <button type="button" data-annual-symbol-action="review" ${!plan||!owner?.sidecar||this.busy?'disabled':''}>Freshly review symbols against exact annual originals</button>
   <p data-annual-symbol-status role="status">${this.busy?'Reopening original sources…':esc(this.error??(this.review?.status??'Fresh exact symbol review required.'))}</p>
   <button type="button" data-annual-symbol-action="show" ${!this.review||!owner?.focused||this.busy?'disabled':''}>Show authored annual instance symbols</button><button type="button" data-annual-symbol-action="hide">Hide annual symbols</button><p data-annual-symbol-intent>${this.shown?'Explicit annual symbol intent active.':'Symbols hidden; explicit Show required.'}</p>
   <p>Fixed-size points and 2 m orientation ticks mark each explicit instance. With a freshly reviewed level selection, Show includes only its exact selected plan instances. To add a wireframe authored-space envelope, attach every exact Building original referenced by those instances, then freshly review symbols. The preview uses declared level elevations, room bounds and authored transforms only; it is not Building geometry, measurement, construction, terrain contact, physical placement, occupancy or capacity evidence.</p>
   <p>Instance page ${this.page+1}/${pages}</p><button type="button" data-annual-symbol-action="previous" ${!this.page?'disabled':''}>Previous instances</button><button type="button" data-annual-symbol-action="next" ${this.page+1>=pages?'disabled':''}>Next instances</button>
   <label>Explicit instance highlight<select data-annual-symbol-selection><option value="">No selected instance</option>${instances.slice(this.page*20,(this.page+1)*20).map(row=>`<option value="${esc(row.id)}" ${row.id===this.selected?'selected':''}>${esc(row.id)}</option>`).join('')}</select></label>
   ${selected?`<details open><summary>Existing selected instance allocations · declarations only</summary><pre class="code">${esc(JSON.stringify({...selected,allocations:selected.allocations.slice(this.allocationPage*20,(this.allocationPage+1)*20)},null,2))}</pre><p>Allocation page ${this.allocationPage+1}/${allocationPages}</p><button type="button" data-annual-symbol-action="allocations-previous" ${!this.allocationPage?'disabled':''}>Previous allocations</button><button type="button" data-annual-symbol-action="allocations-next" ${this.allocationPage+1>=allocationPages?'disabled':''}>Next allocations</button></details>`:''}</section>`;
 }
 bind(root:HTMLElement,host:AnnualSymbolsHost):void{
  this.root=root.querySelector<HTMLElement>('[data-annual-symbol-root]');this.observer?.disconnect();if(!this.root)return;const bound=this.root;
  this.observer=new MutationObserver(()=>{if(this.root===bound&&!bound.isConnected){this.retire();this.observer?.disconnect();}});this.observer.observe(document,{childList:true,subtree:true});
  for(const input of bound.querySelectorAll<HTMLInputElement>('[data-annual-symbol-draft]'))input.oninput=()=>{if(!host.current()||!bound.isConnected)return;this.retire();this.draft[input.dataset.annualSymbolDraft as keyof typeof this.draft]=input.value;};
  const file=bound.querySelector<HTMLInputElement>('[data-annual-symbol-file]');if(file)file.onchange=()=>{if(!host.current()||!bound.isConnected)return;const original=file.files?.[0];file.value='';if(original)void this.load(original,host);};
  const selection=bound.querySelector<HTMLSelectElement>('[data-annual-symbol-selection]');if(selection)selection.onchange=()=>{const owner=host.getOwner();if(!host.current()||!owner?.planBytes||!bound.isConnected)return;const id=selection.value,levelRefs=owner.developmentLevelSelection?.proposal.selection.instanceRefs,known=decodeAtlasAnnualSettlementPlan(owner.planBytes).instances.filter(row=>!levelRefs||levelRefs.includes(row.id));if(id&&!known.some(row=>row.id===id))return;this.selected=id;this.allocationPage=0;host.refresh();};
  for(const button of bound.querySelectorAll<HTMLButtonElement>('[data-annual-symbol-action]'))button.onclick=()=>{
   if(!host.current()||!bound.isConnected)return;const action=button.dataset.annualSymbolAction,owner=host.getOwner();
   if(action==='hide'){this.hide();host.refresh();return;}
   if(action==='show'){if(owner?.focused&&this.review&&sameOwner(owner,this.reviewedOwner)){host.claimSymbols();this.hide();this.shown={token:`annual-plan-symbols-${++this.serial}`,owner,review:this.review};host.refresh();}return;}
   if(action==='clear'){this.retire();if(owner)host.replace(owner,null);this.owner=host.getOwner();host.refresh();return;}
   if(action==='download'){const bytes=owner?.sidecar?.originalBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer])),a=document.createElement('a');a.href=url;a.download='original-atlas-settlement-annual-plan-symbols.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);return;}
   if(action==='previous'||action==='next'){this.page=Math.max(0,this.page+(action==='next'?1:-1));this.selected='';this.allocationPage=0;host.refresh();return;}
   if(action==='allocations-previous'||action==='allocations-next'){this.allocationPage=Math.max(0,this.allocationPage+(action==='allocations-next'?1:-1));host.refresh();return;}
   if(action==='prepare'||action==='review')void this.work(action,host);
  };this.updateStatus();
 }
 private async load(file:File,host:AnnualSymbolsHost):Promise<void>{
  const owner=host.getOwner();this.retire();if(!owner||!host.replace(owner,null))return;const saved=host.getOwner();this.owner=saved;const request=this.request,current=()=>request===this.request&&host.current()&&!!this.root?.isConnected&&sameOwner(saved,host.getOwner());this.busy=true;host.refresh();
  try{if(!saved||!file.size||file.size>65536||!host.canReplace(saved,file.size))throw new TypeError('Symbol original exceeds 64 KiB or the shared source registry.');const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new TypeError('Original length changed.');const decoded=await decodeAtlasAnnualPlanSymbols(bytes);if(!current())return;if(!host.replace(saved,decoded))throw new TypeError('Symbol source/context or registry changed.');this.owner=host.getOwner();}
  catch(error){if(current())this.error=error instanceof Error?error.message:String(error);}finally{if(request===this.request){this.busy=false;host.refresh();}}
 }
 private async work(action:'prepare'|'review',host:AnnualSymbolsHost):Promise<void>{
  const owner=host.getOwner();this.retire();if(!owner?.planBytes)return;const request=this.request,current=()=>request===this.request&&host.current()&&!!this.root?.isConnected&&sameOwner(owner,host.getOwner());this.busy=true;host.refresh();
  try{
   if(action==='review'&&owner.hasLevelSelectionSource&&!owner.developmentLevelSelection)throw new TypeError('Freshly review the retained development-level selection before reviewing symbols or Building envelopes.');
   if(action==='prepare'){
    const axis=(value:string):[number,number,number]=>{const parts=value.split(',');if(parts.length!==3||parts.some(part=>!part.trim()))throw new TypeError('Enter every direction/basis component explicitly.');const numbers=parts.map(Number);if(numbers.some(n=>!Number.isFinite(n)||Object.is(n,-0)))throw new TypeError('Finite values without negative zero required.');return numbers as [number,number,number];};
    if(!/^[1-9][0-9]*(?![\s\S])/.test(this.draft.revision)||!Number.isSafeInteger(Number(this.draft.revision)))throw new TypeError('Explicit positive safe revision required.');
    const fresh=await reviewAtlasAnnualSettlementPlan(owner.planBytes,owner.annualTransportBytes,owner.context,current);if(!current())return;
    const proposal=createAtlasAnnualPlanSymbols(this.draft.id,Number(this.draft.revision),{kind:'reference-sphere-local-metres-1',direction:axis(this.draft.direction),xAxisBodyFixed:axis(this.draft.x),yAxisBodyFixed:axis(this.draft.y),zAxisBodyFixed:axis(this.draft.z)},fresh,owner.context,owner.versions),bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(proposal)+'\n');
    const decoded=await decodeAtlasAnnualPlanSymbols(bytes);if(!current())return;if(!host.canReplace(owner,bytes.length)||!host.replace(owner,decoded))throw new TypeError('Prepared symbols exceed shared source budget or source context changed.');this.owner=host.getOwner();this.error='Symbol sidecar prepared. Freshly review it before explicit Show.';
   }else{
    if(!owner.sidecar)throw new TypeError('Select or prepare the exact original symbol sidecar.');const original=await decodeAtlasAnnualPlanSymbols(owner.sidecar.originalBytes);if(!current())return;if(original.originalSha256!==owner.sidecar.originalSha256)throw new TypeError('Retained symbol original changed.');
    const reviewed=await reviewAtlasAnnualPlanSymbols(original.proposal,{planBytes:owner.planBytes,annualTransportBytes:owner.annualTransportBytes,context:owner.context,versions:owner.versions,developmentLevelSelection:owner.developmentLevelSelection,buildingBytes:owner.levelBuildingBytes},current);if(!current())return;this.review=reviewed;this.reviewedOwner=owner;
   }
  }catch(error){if(current()){this.review=null;this.reviewedOwner=null;this.hide();this.error=error instanceof Error?error.message:String(error);}}finally{if(request===this.request){this.busy=false;host.refresh();}}
 }
}
