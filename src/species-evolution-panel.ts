/** Optional memory-only evolution context owned by one reviewed association. */
import {readSpeciesEvolutionPacket,selectAtlasEvolutionInstant,type SpeciesEvolutionPacket,type EvolutionRow} from './species-evolution-import.ts';
import {assertSpeciesAssociationContext,type SpeciesAssociationPacket,type SpeciesAssociationContext} from './species-association-import.ts';
import {refKey,type JsonObject} from './species-composition-sources.ts';
import type {Ns} from './world-time.ts';
import {SpeciesEvolutionSourcePanel} from './species-evolution-source-panel.ts';
import {SpeciesEvolutionVisualPanel} from './species-evolution-visual-panel.ts';

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const identity=(context:SpeciesAssociationContext)=>JSON.stringify([context.universeSeed,context.bodyAddress]);
const label=(ref:JsonObject)=>`${ref.id}@${ref.revision}`;
const CHANGE_PAGE_SIZE=16;
function describeFact(species:JsonObject,fact:JsonObject){
  return `${label(species)} / ${fact.id}: ${JSON.stringify(fact.value)}${fact.unit===null?'':` ${fact.unit}`}`;
}
function describeChanges(packet:SpeciesEvolutionPacket,row:EvolutionRow,page:number){
  const event=row.proposal,definitions=new Map<string,JsonObject>(packet.bundle.species.map((species:JsonObject)=>[refKey(species),species]));
  const descendant=definitions.get(refKey(event.descendant))!;
  const start=page*CHANGE_PAGE_SIZE,end=Math.min(start+CHANGE_PAGE_SIZE,event.changes.length),pages=Math.ceil(event.changes.length/CHANGE_PAGE_SIZE);
  return `<p aria-live="polite">Change page ${page+1} of ${pages} · showing ${start+1}–${end} of ${event.changes.length} retained partial changes.</p>
  <div class="mini-buttons"><button type="button" id="species-evolution-changes-previous" data-species-evolution-change-page="${page-1}" ${page===0?'disabled':''}>Previous change page</button><button type="button" id="species-evolution-changes-next" data-species-evolution-change-page="${page+1}" ${page===pages-1?'disabled':''}>Next change page</button></div>
  <ul>${event.changes.slice(start,end).map((change:JsonObject)=>{
    const target=descendant.biology.facts.find((fact:JsonObject)=>fact.id===change.descendantFactId)!;
    const source=change.source===null?null:definitions.get(refKey(change.source.species))!;
    const fact=source?.biology.facts.find((fact:JsonObject)=>fact.id===change.source.factId);
    return `<li><strong>${escape(change.id)}</strong> · ${escape(change.vocabulary.id)}@${escape(change.vocabulary.version)} / ${escape(change.property)}<br>${source?escape(describeFact(source,fact)):'Added declaration; no matching declared source trait'} → ${escape(describeFact(descendant,target))}</li>`;
  }).join('')}</ul>`;
}
export class SpeciesEvolutionPanel{
  private directSources=new SpeciesEvolutionSourcePanel();
  private visualComparison=new SpeciesEvolutionVisualPanel();
  private association:SpeciesAssociationPacket|null=null;
  private packet:SpeciesEvolutionPacket|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private anchor:HTMLElement|null=null;
  private observer:MutationObserver|null=null;
  private inspectedEvent=0;
  private changePage=0;
  private lastDate:Ns|null=null;
  reset(){this.directSources.reset();this.visualComparison.reset();this.request++;this.packet=null;this.busy=false;this.error=null;this.anchor=null;this.association=null;this.observer?.disconnect();this.observer=null;this.inspectedEvent=0;this.changePage=0;this.lastDate=null;}
  private sync(association:SpeciesAssociationPacket){if(this.association!==association){this.reset();this.association=association;}}
  html(association:SpeciesAssociationPacket,context:SpeciesAssociationContext,ceiling:Ns):string{
    this.sync(association);const packet=this.packet,exact=packet?selectAtlasEvolutionInstant(packet,context.dateNs):[];
    if(packet){
      if(this.lastDate!==context.dateNs&&exact.length){this.inspectedEvent=packet.events.indexOf(exact[0]);this.changePage=0;}
      this.lastDate=context.dateNs;
      this.inspectedEvent=Math.max(0,Math.min(this.inspectedEvent,packet.events.length-1));
      this.changePage=Math.max(0,Math.min(this.changePage,Math.ceil(packet.events[this.inspectedEvent].proposal.changes.length/CHANGE_PAGE_SIZE)-1));
    }
    return `<details id="species-evolution-panel"><summary>Evolution proposal context${packet?` · ${packet.events.length} related proposals`:''}</summary>
      <p>Attach a Species Lab evolution review ZIP (96 MiB maximum) to this exact reviewed association. Authored partial biological changes provide lineage context. Removals, inheritance, planetary occurrence, population effects and continuity remain unverified. Memory only.</p>
      <label>Species evolution review ZIP<input id="species-evolution-file" type="file" accept="application/zip,.zip"></label><button type="button" id="species-evolution-clear">Clear evolution context</button>
      <p role="status" aria-live="polite">${this.busy?'Reading and independently reviewing original evolution sources…':this.error?`Rejected: ${escape(this.error)}`:packet?'Original listed JSON bytes and full source context reviewed against this association.':'No evolution packet attached.'}</p>
      ${packet?`<p role="status" aria-live="polite">Atlas exact selection: <span class="code">${escape(context.dateNs)} ns</span> · ${exact.length?`${exact.length} authored proposal(s) at this exact instant`:'no authored event proposal at this instant'}. Event state is not held between instants.<br>Active exact seek ceiling: <span class="code">${escape(ceiling)} ns</span>.</p>
      <p>All ${packet.events.length} reviewed proposal summaries remain available. Inspect one proposal at a time; partial changes are shown in pages of ${CHANGE_PAGE_SIZE}. Inspection and change pages do not change the Atlas date.</p>
      ${packet.events.map((row,index)=>{const event=row.proposal,instant=BigInt(event.temporal.instantNs),available=instant<=ceiling,inspected=index===this.inspectedEvent;return `<details${exact.includes(row)||inspected?' open':''}><summary>${escape(event.id)}@${event.revision} · ${escape(event.temporal.instantNs)} ns · ${escape(row.relevance)} · ${escape(row.timeClass)}${exact.includes(row)?' · exact Atlas selection':''}</summary>
        <p>Authored evolution proposal · ${event.changes.length} retained partial changes · descendant ${escape(label(event.descendant))}.</p>
        <button type="button" id="species-evolution-inspect-${index}" data-species-evolution-inspect="${index}" ${inspected?'disabled':''}>${inspected?'Inspecting proposal details':'Inspect proposal details'}</button>
        ${row.timeClass!=='inside-association'?'<p>Outside the authored association interval; retained related lineage context only.</p>':''}
        <button type="button" id="species-evolution-event-${index}" data-species-evolution-seek="${index}" ${available?'':'disabled'}>${instant===context.dateNs?'At exact proposal instant':'Seek exact proposal instant'}</button>
        ${available?'':'<p>Beyond the active Atlas time ceiling. Exact seek is unavailable; this proposal remains inspectable here.</p>'}
        ${inspected?`<p>Exact source revisions: ${event.sources.map((ref:JsonObject)=>escape(label(ref))).join(', ')}<br>Algorithm declaration: ${escape(event.derivation.algorithm.id)}@${escape(event.derivation.algorithm.version)} · seed ${escape(event.derivation.seed)}<br>${escape(event.derivation.rationale)}<br>Environment: ${event.environment.status==='unknown'?`unknown · ${escape(event.environment.reason)}`:`declared · ${escape(event.environment.description)}`}</p>${describeChanges(packet,row,this.changePage)}${this.directSources.html(packet,row)}${this.visualComparison.html(packet,row,context.dateNs)}`:''}<p class="code">Original event SHA-256: ${escape(row.source.sha256)} · ${row.source.byteLength} bytes</p></details>`;}).join('')}
      <details><summary>Byte review and interpretation limits</summary><p class="code">Original projection SHA-256: ${escape(packet.overlay.sources.projection.sha256)}<br>Original Species bundle SHA-256: ${escape(packet.overlay.sources.speciesBundle.sha256)}</p><p>The evolution packet repeats this association's exact three source documents and source-derived projection. Atlas independently reviews every event, exact lineage parent set, active source revision, source/descendant fact, event order, overlay and receipt. The packet omits the original association proposal and receipt; those were reviewed by the association import. Biological causation, evidence artifacts, algorithms, rights and providers were not verified. Serialized false verification flags and not-integrated status are retained.</p></details>`:''}</details>`;
  }
  bind(root:HTMLElement,association:SpeciesAssociationPacket,getAssociation:()=>SpeciesAssociationPacket|null,getContext:()=>SpeciesAssociationContext|null,refresh:()=>void,seek:(date:Ns)=>void,getCeiling:()=>Ns){
    this.sync(association);const panel=root.querySelector<HTMLElement>('#species-evolution-panel'),initial=getContext();this.observer?.disconnect();this.observer=null;this.anchor=panel;
    if(!panel||!initial)return;const key=identity(initial);
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached)this.reset();
    });
    this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const current=()=>{const context=getContext();
      return this.anchor===panel&&panel.isConnected&&this.association===association&&getAssociation()===association&&context&&identity(context)===key?context:null;};
    const active=(request:number)=>{
      if(request!==this.request)return null;
      const context=getContext();
      if(!this.anchor?.isConnected||getAssociation()!==association||this.association!==association||!context||identity(context)!==key){this.reset();return null;}
      return context;
    };
    const inspectedPacket=this.packet,inspectedRow=inspectedPacket?.events[this.inspectedEvent],ownerRequest=this.request;
    if(inspectedPacket&&inspectedRow){
      const inspectedCurrent=()=>!!active(ownerRequest)&&this.packet===inspectedPacket&&inspectedPacket.events[this.inspectedEvent]===inspectedRow;
      this.directSources.bind(panel,inspectedPacket,inspectedRow,inspectedCurrent,refresh);
      this.visualComparison.bind(panel,inspectedPacket,inspectedRow,association,getContext,inspectedCurrent,refresh);
    }
    const input=panel.querySelector<HTMLInputElement>('#species-evolution-file');
    if(input)input.onchange=()=>{
      if(!input.isConnected||!current())return;const files=[...(input.files??[])];input.value='';if(!files.length)return;
      this.directSources.reset();this.visualComparison.reset();this.request++;this.packet=null;this.error=null;this.busy=true;this.inspectedEvent=0;this.changePage=0;this.lastDate=null;const request=this.request;refresh();
      void(async()=>{try{
        if(files.length!==1)throw new TypeError('Choose exactly one evolution ZIP.');
        const before=active(request);if(!before)return;
        const packet=await readSpeciesEvolutionPacket(files[0],association,{...before});
        const context=active(request);if(!context)return;assertSpeciesAssociationContext(association.proposal,context);
        this.packet=packet;this.busy=false;refresh();
      }catch(error){if(!active(request))return;this.packet=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const clear=panel.querySelector<HTMLButtonElement>('#species-evolution-clear');
    if(clear)clear.onclick=()=>{if(!clear.isConnected||!current())return;this.reset();this.association=association;refresh();};
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-evolution-inspect]')){
      const packet=this.packet,index=Number(button.dataset.speciesEvolutionInspect);
      button.onclick=()=>{
        if(!button.isConnected||!current()||this.packet!==packet||!packet||!Number.isSafeInteger(index)||!packet.events[index])return;
        this.directSources.reset();this.visualComparison.reset();this.inspectedEvent=index;this.changePage=0;refresh();
      };
    }
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-evolution-change-page]')){
      const packet=this.packet,index=this.inspectedEvent,page=Number(button.dataset.speciesEvolutionChangePage);
      button.onclick=()=>{
        if(!button.isConnected||!current()||this.packet!==packet||!packet||this.inspectedEvent!==index||!Number.isSafeInteger(page)||page<0||page*CHANGE_PAGE_SIZE>=packet.events[index].proposal.changes.length)return;
        this.changePage=page;refresh();
      };
    }
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-evolution-seek]')){
      const packet=this.packet,index=Number(button.dataset.speciesEvolutionSeek),row=packet?.events[index];if(!packet||!row)continue;
      button.onclick=()=>{
        const context=current();if(!button.isConnected||!context||this.packet!==packet)return;
        try{
          assertSpeciesAssociationContext(association.proposal,context);const date=BigInt(row.proposal.temporal.instantNs);
          if(date>getCeiling()){this.error='Exact proposal instant is beyond the active Atlas time ceiling; no other date was selected.';refresh();return;}
          seek(date);
        }catch(error){this.directSources.reset();this.visualComparison.reset();this.request++;this.packet=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}
      };
    }
  }
}
