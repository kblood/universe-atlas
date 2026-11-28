/** One independently reviewed association, memory only. Exact samples never
 * supply held population state, including when navigating through unknown gaps. */
import {readSpeciesAssociationPacket,assertSpeciesAssociationContext,selectSpeciesAssociationInstant,
  type SpeciesAssociationContext,type SpeciesAssociationPacket,type AssociationPoint} from './species-association-import.ts';
import {UNIVERSE_END_NS,type Ns} from './world-time.ts';
import {SpeciesEvolutionPanel} from './species-evolution-panel.ts';
import {SpeciesPlanetPresentationPanel} from './species-planet-presentation-panel.ts';
import type {SpeciesPlanetPresentationSceneRequest} from './species-planet-presentation-panel.ts';
import './species-association-panel.css';

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const identity=(c:SpeciesAssociationContext)=>JSON.stringify([c.universeSeed,c.bodyAddress]);
const PAGE_SIZE=50;
function describePoint(point:AssociationPoint):string {
  switch(point.selectionStatus){
    case 'not-inspected':return 'Not inspected · population and era unknown';
    case 'no-active-arc-observed':return 'No active stepped Civ arc observed · biological absence unknown';
    case 'selected-arc-not-observed':return 'Other Civ arcs observed · selected exact arc not observed · species absence unknown';
    default:return 'Selected exact Civ arc observed · species membership unverified';
  }
}
function arcs(point:AssociationPoint):string {
  return point.selectedArcs.length?point.selectedArcs.map(arc=>`<p><span class="code">${escape(arc.id)}</span><br>Civ arc total; species allocation unknown: <strong>${escape(arc.population)}</strong><br>Supplied Civ era: ${arc.era===null?'unknown':escape(arc.era)} · not a species development level<br>Arc event IDs: ${arc.eventIds.length?arc.eventIds.map(escape).join(', '):'none supplied'}</p>`).join(''):'<p>No selected arc total or era supplied at this point; species allocation remains unknown.</p>';
}
export class SpeciesAssociationPanel {
  private evolution=new SpeciesEvolutionPanel();
  private presentation=new SpeciesPlanetPresentationPanel();
  private key:string|null=null;
  private packet:SpeciesAssociationPacket|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private page=0;
  private lastDate:Ns|null=null;
  private anchor:HTMLElement|null=null;
  private observer:MutationObserver|null=null;
  planetPresentation(context:SpeciesAssociationContext|null):SpeciesPlanetPresentationSceneRequest|null{return this.presentation.planetPresentation(context);}
  ownsPlanetPresentationToken(token:string):boolean{return this.presentation.ownsPlanetPresentationToken(token);}
  hidePlanetPresentation():void{this.presentation.hidePlanetPresentation();}
  reportPlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{this.presentation.reportPlanetPresentation(token,status,message);}
  reportPlanetFocus(token:string,request:string|null,available:boolean,message:string,active=false):void{this.presentation.reportPlanetFocus(token,request,available,message,active);}
  retirePlanetFocus(token?:string,request?:string):void{this.presentation.retirePlanetFocus(token,request);}
  constructor(){
    window.addEventListener('pagehide',()=>{
      const anchor=this.anchor;this.syncContext(null);
      // A bfcache return must not display a retired accepted snapshot.
      if(anchor?.isConnected){anchor.innerHTML='<summary>Imported species association timeline · retired</summary><p>Page navigation cleared the memory-only packet. Reselect this body to import again.</p>';}
    });
  }
  private clear():void {this.request++;this.packet=null;this.busy=false;this.error=null;this.page=0;this.lastDate=null;this.evolution.reset();this.presentation.reset();}
  syncContext(context:SpeciesAssociationContext|null):void {
    const next=context?identity(context):null;
    if(next!==this.key){this.clear();this.key=next;}
    if(context&&this.packet)try{assertSpeciesAssociationContext(this.packet.proposal,context);}catch{this.clear();this.key=next;}
  }
  html(context:SpeciesAssociationContext,seekCeiling:Ns=UNIVERSE_END_NS):string {
    this.syncContext(context);
    const packet=this.packet;
    let card='';
    if(packet){
      const p=packet.proposal,projection=packet.projection,selection=selectSpeciesAssociationInstant(projection,context.dateNs),b=projection.species.biologicalApplicability;
      const current=selection.point;
      const currentIndex=current?projection.points.indexOf(current):-1;
      if(this.lastDate!==context.dateNs){if(currentIndex>=0)this.page=Math.floor(currentIndex/PAGE_SIZE);this.lastDate=context.dateNs;}
      const pages=Math.ceil(projection.points.length/PAGE_SIZE);
      this.page=Math.max(0,Math.min(this.page,pages-1));
      const start=this.page*PAGE_SIZE,end=Math.min(start+PAGE_SIZE,projection.points.length),visible=projection.points.slice(start,end);
      card=`<article class="species-association-card"><h4>${escape(projection.species.name)} · ${escape(p.species.id)}@${p.species.revision}</h4>
        <p>Authored association ${escape(p.id)} · revision ${p.revision}<br><span class="code">Universe seed ${escape(p.atlas.binding.universeSeed)}<br>Canonical body ${escape(p.atlas.binding.bodyAddress)}<br>Lab body ${escape(p.civilization.body)} · domain ${escape(p.atlas.binding.domainId)}<br>Exact lineage ${escape(p.civilization.lineageId)}<br>Selected arc IDs: ${p.civilization.arcIds.map(escape).join(', ')}</span></p>
        <p>Biological definition applicability: [${escape(b.validFromNs)}, ${b.validUntilNs===null?'open end':escape(b.validUntilNs)}) ns. Applicability does not establish planetary presence.<br>Authored planetary association: [${escape(p.temporal.fromNs)}, ${escape(p.temporal.untilNs)}) ns · end excluded.<br>${escape(p.relationship.rationale)}</p>
        <div class="species-association-current" role="status" aria-live="polite"><strong>Current exact selection: ${escape(String(context.dateNs))} ns</strong><br>${escape(selection.state)}<br>Biology: ${escape(selection.biologicalApplicability)} · association: ${escape(selection.planetaryAssociation)}
          ${current?`<p>${escape(describePoint(current))}</p>${arcs(current)}<p>Annual outcome: ${escape(current.annualOutcome.status)} · ${escape(current.annualOutcome.reason)}</p>`:'<p>No supplied point at this exact instant. Population, era and annual outcome are unknown here; no neighboring state is held, interpolated or extrapolated.</p>'}</div>
        <div class="mini-buttons">${selection.previous?`<button type="button" id="species-association-previous" data-species-association-seek="${projection.points.findIndex(point=>point.sampleNs===selection.previous!.sampleNs)}">Previous exact sample · year ${selection.previous.year}</button>`:''}${selection.next?`<button type="button" id="species-association-next" data-species-association-seek="${projection.points.findIndex(point=>point.sampleNs===selection.next!.sampleNs)}">Next exact sample · year ${selection.next.year}</button>`:''}</div>
        <p aria-live="polite">Sample page ${this.page+1} of ${pages} · showing ${start+1}–${end} of ${projection.points.length} retained exact samples. Page controls change presentation only; previous/next exact sample controls span the entire series.</p>
        <div class="mini-buttons"><button type="button" id="species-association-page-previous" data-species-association-page="${this.page-1}" ${this.page===0?'disabled':''}>Previous sample page</button><button type="button" id="species-association-page-next" data-species-association-page="${this.page+1}" ${this.page===pages-1?'disabled':''}>Next sample page</button>${currentIndex>=0&&(currentIndex<start||currentIndex>=end)?`<button type="button" id="species-association-show-current" data-species-association-page="${Math.floor(currentIndex/PAGE_SIZE)}">Show current exact sample page</button>`:''}</div>
        <div class="species-association-rows" tabindex="0" role="region" aria-label="Exact supplied species association samples"><table><caption>Exact supplied samples · Civ arc totals; species allocation unknown</caption><thead><tr><th scope="col">Exact sample</th><th scope="col">Supplied status and selected arcs</th><th scope="col">Annual outcome</th></tr></thead><tbody>${visible.map((point,offset)=>{const index=start+offset;return `<tr${point===current?' aria-current="true"':''}><td>Year ${point.year}<br><span class="code">${escape(point.sampleNs)} ns</span><br><button type="button" id="species-association-sample-${index}" data-species-association-seek="${index}">${point===current?'At this exact sample':'Seek exact sample'}</button></td><td>${escape(describePoint(point))}${arcs(point)}</td><td>${escape(point.annualOutcome.status)}<br>${escape(point.annualOutcome.reason)}</td></tr>`;}).join('')}</tbody></table></div>
        <details><summary>Unknown open gaps · ${projection.gaps.length} retained</summary><p>Showing up to ${PAGE_SIZE} gaps following this page's samples. Change sample page to inspect the full series. Both endpoints are excluded. Matching endpoint arcs establish no continuity. Dates inside the association before the first or after the last supplied sample are also unknown.</p>${projection.gaps.length?`<ul>${projection.gaps.slice(start,end).map(gap=>`<li>(${escape(gap.afterSampleNs)}, ${escape(gap.beforeSampleNs)}) ns · unknown between supplied samples</li>`).join('')}</ul>`:'<p>One supplied sample; all other in-interval instants remain unknown.</p>'}</details>
        <details><summary>Listed original-byte identities and review limits</summary><p class="code">Species bundle SHA-256: ${escape(packet.sourceDigests.species)}<br>Atlas envelope SHA-256: ${escape(packet.sourceDigests.atlas)}<br>Entire Civ document SHA-256: ${escape(packet.sourceDigests.civilization)}<br>Original proposal SHA-256: ${escape(packet.receipt.proposalSha256)}</p><p>Original listed bytes, complete declaration review, canonical seed/body binding and every derived timeline field were checked independently. Serialized Species review/projection verification flags remain false; integration stays not-integrated, provider unavailable, allocation unknown and continuity not-claimed. Authorship, species membership, provider validity, simulation replay, external artifacts and rights remain unverified.</p></details>
        <p class="subtle">Self-contained association packet. No join to separate Civ imports or composition cards, population provider, surface location, settlement or renderer change.</p>${this.evolution.html(packet,context,seekCeiling)}${this.presentation.html(packet,context,seekCeiling)}</article>`;
    }
    return `<details id="species-association-panel"><summary>Imported species association timeline · authored relationship</summary>
      <p class="subtle">Choose one Species Lab association review ZIP (55 MiB maximum). A replacement clears the previous accepted packet before reading. Exact samples describe supplied Civ arcs; they do not allocate species populations. Memory only; nothing is uploaded or persisted.</p>
      <label>Species association review ZIP<input id="species-association-file" type="file" accept="application/zip,.zip"></label><button id="species-association-clear" type="button">Clear association timeline</button>
      <p role="status" aria-live="polite">${this.busy?'Reading and independently reviewing original association bytes…':this.error?`Rejected: ${escape(this.error)}`:packet?'One authored association packet reviewed for this exact seed/body.':'No association packet loaded for this selected body.'}</p>${card}</details>`;
  }
  bind(root:HTMLElement,getContext:()=>SpeciesAssociationContext|null,refresh:()=>void,seek:(date:Ns)=>void,getSeekCeiling:()=>Ns=()=>UNIVERSE_END_NS):void {
    const initial=getContext();this.syncContext(initial);
    const panel=root.querySelector<HTMLElement>('#species-association-panel');
    this.observer?.disconnect();this.observer=null;this.anchor=panel;
    if(!initial||!panel)return;
    const boundKey=identity(initial);
    const current=()=>{
      if(this.anchor!==panel||!panel.isConnected)return null;
      const context=getContext();return context&&identity(context)===boundKey&&this.key===boundKey?context:null;
    };
    // Own synchronous refreshes bind the replacement before this observer runs.
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached){this.clear();this.key=null;this.anchor=null;this.observer?.disconnect();this.observer=null;}
    });
    this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const activeRequest=(request:number)=>{
      if(request!==this.request)return null;
      const context=getContext();
      if(!this.anchor?.isConnected||!context||identity(context)!==boundKey||this.key!==boundKey){this.clear();this.key=null;return null;}
      return context;
    };
    if(this.packet)this.evolution.bind(panel,this.packet,()=>this.packet,getContext,refresh,seek,getSeekCeiling);
    if(this.packet)this.presentation.bind(panel,this.packet,()=>this.packet,getContext,refresh,seek,getSeekCeiling);
    const input=panel.querySelector<HTMLInputElement>('#species-association-file');
    if(input)input.onchange=()=>{
      if(!input.isConnected||!current())return;
      const files=[...(input.files??[])];input.value='';if(!files.length)return;
      this.clear();this.key=boundKey;const request=this.request;this.busy=true;refresh();
      void(async()=>{
        try{
          if(files.length!==1)throw new TypeError('Choose exactly one association ZIP.');
          const before=activeRequest(request);if(!before)return;
          const packet=await readSpeciesAssociationPacket(files[0],{...before});
          const context=activeRequest(request);if(!context)return;assertSpeciesAssociationContext(packet.proposal,context);
          this.packet=packet;this.busy=false;refresh();
        }catch(error){if(!activeRequest(request))return;this.packet=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}
      })();
    };
    const clear=panel.querySelector<HTMLButtonElement>('#species-association-clear');
    if(clear)clear.onclick=()=>{if(!clear.isConnected||!current())return;this.clear();this.key=boundKey;refresh();};
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-association-page]')){
      const packet=this.packet,page=Number(button.dataset.speciesAssociationPage);
      button.onclick=()=>{
        if(!button.isConnected||!current()||this.packet!==packet||!packet||!Number.isSafeInteger(page)||page<0||page*PAGE_SIZE>=packet.projection.points.length)return;
        this.page=page;refresh();
      };
    }
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-association-seek]')){
      const packet=this.packet,index=Number(button.dataset.speciesAssociationSeek),point=packet?.projection.points[index];if(!packet||!point)continue;
      button.onclick=()=>{
        const context=current();if(!button.isConnected||!context||this.packet!==packet)return;
        try{assertSpeciesAssociationContext(packet.proposal,context);seek(BigInt(point.sampleNs));}
        catch(error){this.clear();this.key=boundKey;this.error=error instanceof Error?error.message:String(error);refresh();}
      };
    }
  }
}
