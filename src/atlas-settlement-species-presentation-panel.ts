/** Isolated exact-link illustration workspace. All retained sources are charged
 * to the owning observation registry; this controller owns no source store. */
import {createAtlasSettlementSpeciesPresentation,decodeAtlasSettlementSpeciesPresentation,reviewAtlasSettlementSpeciesPresentation,
  readSettlementSpeciesIllustrationSource,resolveSettlementSpeciesIllustration,type AtlasSettlementSpeciesPresentationReview,
  type AtlasSettlementSpeciesPresentation} from './atlas-settlement-species-presentation.ts';
import type {AtlasSettlementSpeciesLink,AtlasSettlementSpeciesLinkContext} from './atlas-settlement-species-link.ts';
import type {BiologicalPackage} from './species-biological-package.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import {atlasSettlementCanonicalJson,ATLAS_SETTLEMENT_JSON_LIMITS} from './atlas-settlement-binding-json.ts';
import type {JsonObject} from './species-composition-sources.ts';

type Sidecar=Awaited<ReturnType<typeof decodeAtlasSettlementSpeciesPresentation>>;
export type RetainedSettlementSpeciesIllustration={biological:BiologicalPackage|null;sidecar:Sidecar|null;
  review:AtlasSettlementSpeciesPresentationReview|null;reviewContext:string|null;reviewedLink:object|null;reviewedComposition:object|null;reviewedBinding:object|null;reviewedAllocation:object|null};
export type SettlementSpeciesIllustrationOwner={identity:object;attachment:RetainedSettlementSpeciesIllustration|null;
  linkIdentity:object;compositionIdentity:object;bindingIdentity:object;allocationIdentity:object;
  link:AtlasSettlementSpeciesLink;linkBytes:Uint8Array;context:AtlasSettlementSpeciesLinkContext;contextKey:string;focused:boolean};
type Host={getOwner:()=>SettlementSpeciesIllustrationOwner|null;current:()=>boolean;refresh:()=>void;
  canReplace:(owner:SettlementSpeciesIllustrationOwner,bytes:number)=>boolean;
  replace:(owner:SettlementSpeciesIllustrationOwner,attachment:RetainedSettlementSpeciesIllustration|null)=>boolean};
export const retainedSettlementSpeciesIllustrationBytes=(value:RetainedSettlementSpeciesIllustration|null)=>
  (value?.biological?.originalBytes.length??0)+(value?.sidecar?.originalBytes.length??0);
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const empty=():RetainedSettlementSpeciesIllustration=>({biological:null,sidecar:null,review:null,reviewContext:null,reviewedLink:null,reviewedComposition:null,reviewedBinding:null,reviewedAllocation:null});
const blob=(bytes:Uint8Array)=>new Blob([bytes.slice().buffer]);
export class AtlasSettlementSpeciesIllustrationWorkspace {
  private request=0;private busy=false;private error:string|null=null;private root:HTMLElement|null=null;
  private preview=new SpeciesSpecimenPreview();private draft={id:'',revision:'',rationale:'',selection:''};
  private observer:MutationObserver|null=null;private page=0;private retireBound:(()=>void)|null=null;private pagehideBound=false;
  private lifecycle:AbortController|null=null;
  retire(attachment?:RetainedSettlementSpeciesIllustration|null):void {
    ++this.request;this.busy=false;this.error=null;this.preview.dispose();
    if(attachment){attachment.review=null;attachment.reviewContext=null;attachment.reviewedLink=null;attachment.reviewedComposition=null;attachment.reviewedBinding=null;attachment.reviewedAllocation=null;}
  }
  private reviewed(owner:SettlementSpeciesIllustrationOwner|null):AtlasSettlementSpeciesPresentationReview|null {
    const saved=owner?.attachment;
    return owner&&saved&&saved.reviewContext===owner.contextKey&&saved.reviewedLink===owner.linkIdentity&&saved.reviewedComposition===owner.compositionIdentity&&
      saved.reviewedBinding===owner.bindingIdentity&&saved.reviewedAllocation===owner.allocationIdentity?saved.review:null;
  }
  private choices(owner:SettlementSpeciesIllustrationOwner|null):JsonObject[] {
    const source=owner?.attachment?.biological;if(!source||!owner||source.bundleSha256!==owner.link.sources.speciesBundle.sha256)return [];
    return source.bundle.representations.filter((representation:JsonObject)=>{
      try{resolveSettlementSpeciesIllustration(source,owner.link.species,{sampleNs:owner.link.atlas.sampleNs,representation:{id:representation.id,revision:representation.revision},subject:representation.subject});return true;}catch{return false;}
    });
  }
  html(owner:SettlementSpeciesIllustrationOwner|null):string {
    const saved=owner?.attachment,review=this.reviewed(owner),choices=this.choices(owner),pageSize=16;
    this.page=Math.min(this.page,Math.max(0,Math.ceil(choices.length/pageSize)-1));
    const selection=(row:JsonObject)=>atlasSettlementCanonicalJson({representation:{id:row.id,revision:row.revision},subject:row.subject});
    const active=choices.find(row=>selection(row)===this.draft.selection);
    const input=(key:'id'|'revision'|'rationale',label:string)=>`<label>${label}<input data-settlement-illustration-draft="${key}" maxlength="4096" value="${escape(this.draft[key])}"></label>`;
    return `<section id="civ-settlement-species-illustration" aria-label="Exact settlement cohort Species illustration"><h4>Exact-sample cohort Species illustration · authored proposal only</h4>
      <p>Import the exact biological ZIP, explicitly select one representation and its complete subject, author/review the sidecar, then separately click Preview. This illustrative subject establishes no inhabitant, resident, presence, continuity, construction, suitability, rights or simulation claim. The separate settlement Species link retains representationSelected: false.</p>
      ${owner?`<p class="code">Linked species ${escape(owner.link.species.id)}@${owner.link.species.revision} · settlement ${escape(owner.link.destination.settlementId)}<br>Exact link sample ${escape(owner.link.atlas.sampleNs)} ns</p>`:'<p>A current settlement Species link, complete original sources, exact date and current model context are required.</p>'}
      <label>Original biological ZIP · entire file must fit the shared 32 MiB source registry<input type="file" accept=".zip,application/zip" data-settlement-illustration-file="biological" ${!owner||this.busy?'disabled':''}></label>
      <p role="status">${this.busy?'Reopening original link and complete sources…':this.error?escape(this.error):saved?.biological?'Exact biological source retained locally.':'No biological source attached.'}</p>
      ${saved?.biological?`<p class="code">Biological ZIP ${saved.biological.archiveSha256} · ${saved.biological.byteLength} bytes<br>Separate bundle.json ${saved.biological.bundleSha256} · ${saved.biological.entries.get('bundle.json')!.length} bytes</p><button type="button" data-settlement-illustration-action="download-biological">Download original biological ZIP</button>`:''}
      <p>Representation alternatives · ${choices.length} exact linked subjects · page ${this.page+1}/${Math.max(1,Math.ceil(choices.length/pageSize))}. No default or latest selection.</p>
      <button type="button" data-settlement-illustration-action="previous">Previous alternatives</button><button type="button" data-settlement-illustration-action="next">Next alternatives</button>
      <label>Explicit representation and complete subject<select data-settlement-illustration-selection ${!saved?.biological||this.busy?'disabled':''}><option value="">Select exact representation and subject</option>
      ${active&&!choices.slice(this.page*pageSize,(this.page+1)*pageSize).includes(active)?`<option selected value="${escape(this.draft.selection)}">${escape(this.draft.selection)}</option>`:''}
      ${choices.slice(this.page*pageSize,(this.page+1)*pageSize).map(row=>`<option value="${escape(selection(row))}" ${selection(row)===this.draft.selection?'selected':''}>${escape(row.id)}@${row.revision} · ${escape(row.subject.kind)} ${escape(row.subject.ref.id)}@${row.subject.ref.revision} · ${escape(row.kind)}</option>`).join('')}</select></label>
      ${active?`<details><summary>Complete selected representation declaration · recipes inspect only</summary><pre class="code">${escape(JSON.stringify(active,null,2))}</pre></details>`:''}
      ${input('id','Authored sidecar ID')}${input('revision','Explicit positive sidecar revision')}${input('rationale','Authored rationale')}
      <button type="button" data-settlement-illustration-action="author" ${!owner||!active||this.busy?'disabled':''}>Author and review exact sidecar</button>
      <label>Reopen original atlas-settlement-species-presentation-1 JSON · at most 1 MiB<input type="file" accept=".json,application/json" data-settlement-illustration-file="sidecar" ${!owner||!saved?.biological||this.busy?'disabled':''}></label>
      ${saved?.sidecar?`<p class="code">Sidecar ${escape(saved.sidecar.presentation.id)}@${saved.sidecar.presentation.revision} · ${saved.sidecar.originalBytes.length} bytes<br>Original SHA-256 ${saved.sidecar.originalSha256}</p>
      <button type="button" data-settlement-illustration-action="review" ${!owner||!saved.biological||this.busy?'disabled':''}>Re-review all original sources</button><button type="button" data-settlement-illustration-action="download-sidecar">Export retained original sidecar</button>
      <details><summary>Complete sidecar · no population count</summary><pre class="code">${escape(JSON.stringify(saved.sidecar.presentation,null,2))}</pre></details>`:''}
      <p>Review: ${escape(review?.status??'explicit fresh review required')} · admission not-integrated. Biological receipt is an untrusted author note.</p>
      ${review?.individual?`<p>Individual ${escape(review.individual.id)}@${review.individual.revision} is illustrative only. Declared interval ${escape(review.individual.temporal.validFromNs)} ≤ ns &lt; ${escape(review.individual.temporal.validUntilNs??'open end')}. This does not assert a life at the sample.</p>`:''}
      ${review?.representation.kind==='recipe-reference'?'<p>Recipe reference: inspect-only. No execution or preview.</p>':''}
      <button type="button" data-settlement-illustration-action="preview" ${!review?.candidate||!owner?.focused||this.busy?'disabled':''}>Preview reviewed illustration in isolated canvas</button><button type="button" data-settlement-illustration-action="hide">Close preview</button>
      <button type="button" data-settlement-illustration-action="download-link" ${!owner?'disabled':''}>Download original Species link</button><button type="button" data-settlement-illustration-action="download-composition" ${!owner?'disabled':''}>Download original composition ZIP</button><button type="button" data-settlement-illustration-action="clear">Clear illustration sources and sidecar</button>
      <div data-settlement-illustration-preview></div><p>Static bounded inspector only; no planet actor or animation. Source, link, parent, sample, body, model or selection changes require fresh review and a new Preview click. No holding or interpolation.</p></section>`;
  }
  bind(root:HTMLElement,host:Host):void {
    if(!this.pagehideBound){this.pagehideBound=true;window.addEventListener('pagehide',()=>{if(this.retireBound)this.retireBound();else this.retire();});}
    this.observer?.disconnect();this.observer=null;
    this.lifecycle?.abort();this.lifecycle=null;
    const panel=root.querySelector<HTMLElement>('#civ-settlement-species-illustration');
    if(this.root!==panel)this.preview.dispose();this.root=panel;this.retireBound=null;if(!panel)return;
    this.retireBound=()=>this.retire(host.getOwner()?.attachment);
    this.observer=new MutationObserver(()=>{if(this.root===panel&&!panel.isConnected){this.retire(host.getOwner()?.attachment);this.observer?.disconnect();this.observer=null;this.lifecycle?.abort();this.lifecycle=null;this.root=null;this.retireBound=null;}});
    this.observer.observe(document.documentElement,{childList:true,subtree:true});
    this.lifecycle=new AbortController();
    document.addEventListener('toggle',event=>{const details=event.target;if(details instanceof HTMLDetailsElement&&!details.open&&details.contains(panel))this.preview.dispose();},{capture:true,signal:this.lifecycle.signal});
    const live=()=>host.current()&&this.root===panel&&panel.isConnected;
    const action=(name:string,callback:()=>void)=>{const button=panel.querySelector<HTMLButtonElement>(`[data-settlement-illustration-action="${name}"]`);if(button)button.onclick=()=>{if(live())callback();};};
    panel.querySelectorAll<HTMLInputElement>('[data-settlement-illustration-draft]').forEach(input=>{input.oninput=()=>{if(!live())return;this.retire(host.getOwner()?.attachment);this.draft[input.dataset.settlementIllustrationDraft as 'id'|'revision'|'rationale']=input.value;};});
    const select=panel.querySelector<HTMLSelectElement>('[data-settlement-illustration-selection]');if(select)select.onchange=()=>{if(live()){this.retire(host.getOwner()?.attachment);this.draft.selection=select.value;host.refresh();}};
    panel.querySelectorAll<HTMLInputElement>('[data-settlement-illustration-file]').forEach(input=>{input.onchange=()=>{if(!live())return;const file=input.files?.[0]??null;input.value='';if(file)void this.work(input.dataset.settlementIllustrationFile==='biological'?'biological':'sidecar',file,host);};});
    action('author',()=>{void this.work('author',null,host);});action('review',()=>{void this.work('review',null,host);});
    action('clear',()=>{const owner=host.getOwner();this.retire(owner?.attachment);this.draft={id:'',revision:'',rationale:'',selection:''};this.page=0;if(owner)host.replace(owner,null);host.refresh();});
    action('previous',()=>{this.page=Math.max(0,this.page-1);host.refresh();});action('next',()=>{this.page++;host.refresh();});
    action('hide',()=>this.preview.dispose());
    action('preview',()=>{const owner=host.getOwner(),review=this.reviewed(owner),target=panel.querySelector<HTMLElement>('[data-settlement-illustration-preview]');if(owner?.focused&&review?.candidate&&target)this.preview.show(target,review.candidate);});
    for(const name of ['biological','sidecar','link','composition'] as const)action(`download-${name}`,()=>{
      const owner=host.getOwner(),bytes=name==='biological'?owner?.attachment?.biological?.originalBytes:name==='sidecar'?owner?.attachment?.sidecar?.originalBytes:name==='link'?owner?.linkBytes:owner?.context.compositionPacketZip;
      if(!bytes)return;const url=URL.createObjectURL(blob(bytes)),anchor=document.createElement('a');anchor.href=url;anchor.download={biological:'original-species-biological.zip',sidecar:'original-atlas-settlement-species-presentation.json',link:'original-atlas-settlement-species-link.json',composition:'original-species-composition.zip'}[name];try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}
    });
  }
  private async work(kind:'biological'|'sidecar'|'author'|'review',file:File|null,host:Host):Promise<void> {
    let owner=host.getOwner();this.retire(owner?.attachment);if(!owner)return;
    // Selecting a new source retires the old source immediately, including when
    // the new file fails. The saved sidecar never silently refreshes its pins.
    if(kind==='biological'){
      this.draft.selection='';this.page=0;
      if(!host.replace(owner,{...(owner.attachment??empty()),biological:null,review:null}))return;
      owner=host.getOwner();if(!owner)return;
    }
    const selectedOwner=owner,retained=owner.attachment,request=this.request,draft={...this.draft};
    const current=()=>{const now=host.getOwner();return request===this.request&&host.current()&&!!this.root?.isConnected&&now?.identity===selectedOwner.identity&&now.attachment===retained&&
      now.linkIdentity===selectedOwner.linkIdentity&&now.compositionIdentity===selectedOwner.compositionIdentity&&now.bindingIdentity===selectedOwner.bindingIdentity&&now.allocationIdentity===selectedOwner.allocationIdentity&&now.contextKey===selectedOwner.contextKey;};
    const budget=(bytes:number)=>{if(!host.canReplace(selectedOwner,bytes))throw new Error('Whole file exceeds the unchanged shared 32 MiB observation source registry. Nothing is truncated.');};
    this.busy=true;host.refresh();
    try {
      let next:RetainedSettlementSpeciesIllustration;
      if(kind==='biological'){
        if(!file||file.size<22||file.size>128*1024*1024)throw new Error('Choose the complete biological ZIP within its existing reader limit.');
        budget((retained?.sidecar?.originalBytes.length??0)+file.size);
        const biological=await readSettlementSpeciesIllustrationSource(selectedOwner.linkBytes,file,selectedOwner.context);if(!current())return;
        next={...(retained??empty()),biological,review:null};
      }else{
        if(!retained?.biological)throw new Error('Import the exact biological package first.');
        budget(retainedSettlementSpeciesIllustrationBytes(retained));
        let sidecar=retained.sidecar,review:AtlasSettlementSpeciesPresentationReview;
        if(kind==='sidecar'){
          if(!file||!file.size||file.size>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)throw new Error('Sidecar must contain 1 byte..1 MiB.');
          budget(retained.biological.byteLength+file.size);
          const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new Error('Sidecar size changed.');
          sidecar=await decodeAtlasSettlementSpeciesPresentation(bytes);if(!current())return;
        }
        if(kind==='author'){
          if(!/^[1-9][0-9]*(?![\s\S])/.test(draft.revision)||!Number.isSafeInteger(Number(draft.revision)))throw new Error('Explicit positive safe revision required.');
          if(!draft.selection)throw new Error('Explicit exact representation and complete subject required.');
          const choice=JSON.parse(draft.selection) as Pick<AtlasSettlementSpeciesPresentation['selection'],'representation'|'subject'>;
          review=await createAtlasSettlementSpeciesPresentation({id:draft.id,revision:Number(draft.revision),rationale:draft.rationale,
            selection:{sampleNs:selectedOwner.link.atlas.sampleNs,...choice}},selectedOwner.linkBytes,blob(retained.biological.originalBytes),selectedOwner.context);if(!current())return;
          const bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(review.presentation)+'\n');budget(retained.biological.byteLength+bytes.length);
          sidecar=await decodeAtlasSettlementSpeciesPresentation(bytes);if(!current())return;
        }else{
          if(!sidecar)throw new Error('Reopen or author a sidecar first.');
          // Reopen the retained original JSON, never a stored parsed receipt.
          sidecar=await decodeAtlasSettlementSpeciesPresentation(sidecar.originalBytes);if(!current())return;
          review=await reviewAtlasSettlementSpeciesPresentation(sidecar.presentation,selectedOwner.linkBytes,blob(retained.biological.originalBytes),selectedOwner.context);if(!current())return;
        }
        next={biological:review.biological,sidecar,review,reviewContext:selectedOwner.contextKey,reviewedLink:selectedOwner.linkIdentity,
          reviewedComposition:selectedOwner.compositionIdentity,reviewedBinding:selectedOwner.bindingIdentity,reviewedAllocation:selectedOwner.allocationIdentity};
      }
      if(!current())return;budget(retainedSettlementSpeciesIllustrationBytes(next));
      if(!host.replace(selectedOwner,next))throw new Error('Shared registry rejected the complete attachment at atomic publication.');
    }catch(problem){if(current())this.error=problem instanceof Error?problem.message:String(problem);}
    finally{if(request===this.request){this.busy=false;host.refresh();}}
  }
}
