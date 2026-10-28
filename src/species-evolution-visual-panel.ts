/** One memory-only A/B inspector, owned by the currently inspected exact event. */
import {readAtlasEvolutionVisualComparison,evolutionVisualCandidate,type AtlasEvolutionVisualComparison} from './species-evolution-visual-comparison.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {SpeciesEvolutionPacket,EvolutionRow} from './species-evolution-import.ts';
import type {SpeciesAssociationPacket,SpeciesAssociationContext} from './species-association-import.ts';
import type {Ns} from './world-time.ts';
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const label=(ref:{id:string;revision:number})=>`${ref.id}@${ref.revision}`;
export class SpeciesEvolutionVisualPanel{
  private preview=new SpeciesSpecimenPreview();
  private packet:SpeciesEvolutionPacket|null=null;
  private row:EvolutionRow|null=null;
  private review:AtlasEvolutionVisualComparison|null=null;
  private sidecar:Blob|null=null;
  private biological:Blob|null=null;
  private date:Ns|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private anchor:HTMLElement|null=null;
  private observer:MutationObserver|null=null;
  reset(){this.request++;this.preview.dispose();this.packet=null;this.row=null;this.review=null;this.sidecar=null;this.biological=null;this.date=null;this.busy=false;this.error=null;this.anchor=null;this.observer?.disconnect();this.observer=null;}
  private sync(packet:SpeciesEvolutionPacket,row:EvolutionRow,date:Ns){
    if(this.packet!==packet||this.row!==row){this.reset();this.packet=packet;this.row=row;}
    if(this.date!==date){this.request++;this.preview.dispose();this.busy=false;this.error=null;this.date=date;}
  }
  html(packet:SpeciesEvolutionPacket,row:EvolutionRow,date:Ns):string{
    this.sync(packet,row,date);this.preview.dispose();const review=this.review,exact=date===BigInt(row.proposal.temporal.instantNs);
    const side=(which:'source'|'descendant')=>{
      if(!review)return '';
      const selected=review.proposal.comparison[which],representation=review.biological.bundle.representations.find((value:{id:string;revision:number})=>label(value)===label(selected.representation)),recipe=representation?.kind==='recipe-reference';
      return `<p><strong>${which==='source'?'Selected source lineage':'Descendant'}</strong>: ${escape(label(selected.species))}<br>Explicit representation: ${escape(label(selected.representation))}<br>Complete subject: ${escape(selected.subject.kind)} · ${escape(label(selected.subject.ref))}${recipe?'<br>Recipe declaration only; preview is unavailable.':''}</p>${exact?`<button type="button" data-species-evolution-visual-preview="${which}" ${recipe?'disabled':''}>${which==='source'?'Preview selected source':'Preview descendant'}</button>`:''}`;
    };
    return `<details id="species-evolution-visual-comparison"><summary>Explicit illustrative source / descendant comparison</summary>
      <p>Attach the Species visual comparison sidecar (1 MiB maximum) and its complete biological ZIP (128 MiB maximum) for this exact inspected event. Review uses the current association and original evolution event/bundle bytes. Memory only.</p>
      <label>Evolution visual comparison sidecar JSON<input id="species-evolution-visual-sidecar" type="file" accept="application/json,.json"></label>
      <p>${this.sidecar?`Sidecar selected · ${this.sidecar.size} original bytes`:'No sidecar selected.'}</p>
      <label>Complete biological package ZIP<input id="species-evolution-visual-biological" type="file" accept="application/zip,.zip"></label>
      <p>${this.biological?`Biological ZIP selected · ${this.biological.size} original bytes`:'No biological ZIP selected.'}</p>
      <button type="button" id="species-evolution-visual-review" ${this.sidecar&&this.biological?'':'disabled'}>Review exact comparison</button><button type="button" id="species-evolution-visual-clear">Clear visual comparison</button>
      <p id="species-evolution-visual-status" role="status" aria-live="polite">${this.busy?'Independently reopening exact bytes and reviewing the complete comparison…':this.error?`Rejected: ${escape(this.error)}`:review?'Atlas separately checked original sidecar/event/bundle/ZIP hashes, full biological artifact closure and the complete contextual comparison. Select a side explicitly to preview.':'No visual comparison reviewed.'}</p>
      ${review?`<p>${escape(review.proposal.rationale)}</p>${side('source')}${side('descendant')}<p class="code">Original sidecar SHA-256: ${escape(review.sidecarSha256)}<br>Original event: ${escape(review.eventPath)} · ${escape(review.proposal.sources.event.sha256)}<br>Complete biological ZIP SHA-256: ${escape(review.biological.archiveSha256)}</p>`:''}
      <p>${exact?'At the exact event instant. Each Preview freshly reopens and recomputes the comparison before using the existing static GLB inspector.':'Outside this event instant: declarations remain inspectable; use the event’s exact seek control above. No preview is held, interpolated or selected at another date.'}</p>
      <div id="species-evolution-visual-host"></div>
      <p>Only the one explicitly chosen source lineage is compared. An event may have other parents; this choice does not aggregate them or establish an exclusive ancestor. Representations and individual subjects are illustrative; individual selection does not establish life at this instant. Biological changes do not establish appearance causation, inheritance, occurrence, population, continuity, rights or scientific truth. Serialized verification flags remain false; integration is not-integrated, provider unavailable and Atlas admission unverified. No planet placement or resident is created.</p>
    </details>`;
  }
  bind(root:HTMLElement,packet:SpeciesEvolutionPacket,row:EvolutionRow,association:SpeciesAssociationPacket,getContext:()=>SpeciesAssociationContext|null,isCurrent:()=>boolean,refresh:()=>void){
    const initial=getContext();if(!initial)return;this.sync(packet,row,initial.dateNs);
    this.preview.dispose();this.observer?.disconnect();this.observer=null;
    const panel=root.querySelector<HTMLElement>('#species-evolution-visual-comparison');this.anchor=panel;if(!panel)return;
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached)this.reset();
    });this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const ownerDate=initial.dateNs;
    const current=()=>{
      const context=getContext();
      if(this.packet!==packet||this.row!==row||!this.anchor?.isConnected||!isCurrent()||!context)return null;
      if(context.dateNs!==ownerDate){this.request++;this.preview.dispose();this.busy=false;return null;}
      return context;
    };
    const select=(selector:string,which:'sidecar'|'biological')=>{
      const input=panel.querySelector<HTMLInputElement>(selector);if(!input)return;
      input.onchange=()=>{
        if(!input.isConnected||!current())return;const files=[...(input.files??[])];input.value='';if(!files.length)return;
        this.request++;this.preview.dispose();this.review=null;this.busy=false;this.error=null;
        this[which]=files.length===1?files[0]:null;
        if(files.length!==1)this.error='Choose exactly one file for each comparison input.';refresh();
      };
    };
    select('#species-evolution-visual-sidecar','sidecar');select('#species-evolution-visual-biological','biological');
    const clear=panel.querySelector<HTMLButtonElement>('#species-evolution-visual-clear');
    if(clear)clear.onclick=()=>{if(!clear.isConnected||!current())return;this.reset();this.packet=packet;this.row=row;this.date=ownerDate;refresh();};
    const run=(button:HTMLButtonElement,which:'source'|'descendant'|null)=>{
      const context=current(),sidecar=this.sidecar,biological=this.biological;
      if(!button.isConnected||!context||!sidecar||!biological||which&&context.dateNs!==BigInt(row.proposal.temporal.instantNs))return;
      this.request++;this.preview.dispose();this.busy=true;this.error=null;const request=this.request;
      // Every invocation retires the previous canvas before any asynchronous IO.
      if(which===null)this.review=null;refresh();
      const active=()=>request===this.request&&this.sidecar===sidecar&&this.biological===biological&&!!current();
      void(async()=>{try{
        if(!active())return;
        const reviewed=await readAtlasEvolutionVisualComparison(sidecar,biological,packet,row,association,{...context});
        if(!active())return;
        this.review=reviewed;this.busy=false;refresh();
        if(which){
          const now=current();if(!active()||!now||now.dateNs!==BigInt(row.proposal.temporal.instantNs))return;
          const host=this.anchor?.querySelector<HTMLElement>('#species-evolution-visual-host');
          if(host)this.preview.show(host,evolutionVisualCandidate(reviewed,which),()=>active()&&getContext()?.dateNs===BigInt(row.proposal.temporal.instantNs));
        }
      }catch(error){
        if(!active())return;this.preview.dispose();this.review=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();
      }})();
    };
    const reviewButton=panel.querySelector<HTMLButtonElement>('#species-evolution-visual-review');if(reviewButton)reviewButton.onclick=()=>run(reviewButton,null);
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-evolution-visual-preview]')){
      const which=button.dataset.speciesEvolutionVisualPreview;if(which==='source'||which==='descendant')button.onclick=()=>run(button,which);
    }
  }
}
