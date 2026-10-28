/** Memory-only proposals and per-ledger authored decisions beside a selected
 * planet timeline. No simulation/population authority, site pin or renderer. */
import {readSpeciesCompositionPacket,assertSpeciesCompositionContext,type SpeciesCompositionContext,type SpeciesCompositionPacket,type CompositionAssignment} from './species-composition-import.ts';
import {readCivAdoptionLedger,matchCivAdoptionPacket,type CivAdoptionLedger} from './civ-species-adoption-import.ts';
import {readBiologicalPackage,specimenCandidates,type BiologicalPackage,type SpecimenCandidate} from './species-biological-package.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import {refKey} from './species-composition-sources.ts';
import type {Ns} from './world-time.ts';
import './species-composition-panel.css';

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const identity=(context:Pick<SpeciesCompositionContext,'universeSeed'|'bodyAddress'>)=>JSON.stringify([context.universeSeed,context.bodyAddress]);
const MAX_PACKETS=4,MAX_BYTES=96*1024*1024;
export class SpeciesCompositionPanel {
  private key:string|null=null;
  private packets:SpeciesCompositionPacket[]=[];
  private request=0;
  private ledger:CivAdoptionLedger|null=null;
  private ledgerPage=0;
  private ledgerMatches=new Map<string,number[]>();
  private busy=false;
  private error:string|null=null;
  private biological:BiologicalPackage|null=null;
  private selectedSpecimen:string|null=null;
  private preview=new SpeciesSpecimenPreview();
  private refreshAfterRestore:(()=>void)|null=null;
  private requestedAnchorId:string|null=null;
  private requestedAnchorContextKey:string|null=null;
  private lastFocusedAnchor:string|null=null;
  constructor(){
    window.addEventListener('pagehide',()=>{this.clear();this.key=null;});
    window.addEventListener('pageshow',event=>{if(event.persisted)this.refreshAfterRestore?.();});
    window.addEventListener('atlas-species-composition-anchor',event=>{
      const detail=(event as CustomEvent<{anchorId?:unknown;universeSeed?:unknown;bodyAddress?:unknown}>).detail;
      if(typeof detail?.anchorId!=='string'||!/^[a-f0-9]{64}$/.test(detail.anchorId)||typeof detail.universeSeed!=='string'||typeof detail.bodyAddress!=='string')return;
      const contextKey=identity({universeSeed:detail.universeSeed,bodyAddress:detail.bodyAddress});if(contextKey!==this.key)return;
      this.requestedAnchorId=detail.anchorId;this.requestedAnchorContextKey=contextKey;this.lastFocusedAnchor=null;this.refreshAfterRestore?.();
    });
  }
  syncContext(context:SpeciesCompositionContext|null):void {
    const next=context?identity(context):null;
    if(next!==this.key){this.clear();this.requestedAnchorId=null;this.requestedAnchorContextKey=null;this.lastFocusedAnchor=null;this.key=next;}
    if(context)for(const packet of this.packets){try{assertSpeciesCompositionContext(packet.proposal,context);}catch{this.clear();this.key=next;break;}}
  }
  private clear():void {this.request++;this.busy=false;this.error=null;this.packets=[];this.ledger=null;this.ledgerMatches.clear();this.ledgerPage=0;this.biological=null;this.selectedSpecimen=null;this.lastFocusedAnchor=null;this.preview.dispose();}
  private candidates():{key:string;packet:SpeciesCompositionPacket;candidate:SpecimenCandidate}[] {
    const source=this.biological;if(!source)return [];
    return this.packets.flatMap((packet,index)=>specimenCandidates(source,packet).map(candidate=>({key:JSON.stringify([index,candidate.assignment.species,refKey(candidate.representation)]),packet,candidate})));
  }
  private specimenHtml():string {
    const source=this.biological,candidates=this.candidates(),selected=candidates.find(row=>row.key===this.selectedSpecimen);
    const options=candidates.map(({key,packet,candidate})=>`<option value="${escape(key)}" ${selected?.key===key?'selected':''}>${escape(packet.proposal.id)} · ${escape(candidate.assignment.species.id)}@${candidate.assignment.species.revision} · ${escape(candidate.representation.name)} (${escape(candidate.representation.id)}@${candidate.representation.revision}; exact ${candidate.individual?'individual':'species'} subject)</option>`).join('');
    const candidate=selected?.candidate,representation=candidate?.representation;
    return `<details id="species-specimen-inspector"><summary>Illustrative specimen inspector · optional biological package</summary>
      <p class="subtle">Attach one Species biological ZIP (128 MiB maximum) after reviewing composition packets. Original bundle.json must match an exact composition Species bundle SHA-256. Every declared artifact must pass full package closure, byte length and SHA-256 checks. The supplied review receipt is an untrusted author note.</p>
      <label>Species biological ZIP<input id="species-biological-file" type="file" accept="application/zip,.zip" ${this.busy||!this.packets.length?'disabled':''}></label><button id="species-biological-clear" type="button">Clear biological package and preview</button>
      ${source?`<p>${source.artifactCount} declared artifacts independently byte-checked. ${candidates.length} matching GLB alternative(s). Recipe references and individuals outside the exact proposal instant are unavailable.</p><p class="code">Original bundle SHA-256: ${escape(source.bundleSha256)}<br>Package SHA-256: ${escape(source.archiveSha256)} · ${source.byteLength} bytes</p>
      <label>Explicit representation alternative<select id="species-specimen-choice"><option value="">Choose an exact assignment and representation…</option>${options}</select></label><button id="species-specimen-show" type="button" ${this.busy?'disabled':''}>Preview selected representation</button><button id="species-specimen-stop" type="button">Close specimen preview</button>`:'<p>No biological package attached.</p>'}
      <p class="subtle">Preview uses one isolated canvas in a static authored pose. It accepts bounded embedded geometry and static PNG/baseline JPEG textures with core materials and one UV set. Resource URLs, morphs and unsupported image/material features are rejected; a failed texture rejects the complete preview. No resident, population allocation, settlement or planet placement is implied.</p>
      ${selected&&candidate&&representation?`<section id="species-specimen-selection"><p><strong>Illustrative specimen · ${escape(representation.name)}@${representation.revision}</strong><br>Exact assigned species: ${escape(candidate.assignment.species.id)}@${candidate.assignment.species.revision}<br>Exact ${candidate.individual?'individual':'species'} representation subject: ${escape(representation.subject.ref.id)}@${representation.subject.ref.revision}<br>Proposal observation: ${escape(selected.packet.proposal.temporal.effectiveNs)} ns. ${candidate.individual?`Individual applicability checked against this exact instant: [${escape(candidate.individual.temporal.validFromNs)}, ${escape(candidate.individual.temporal.validUntilNs??'unbounded')}) ns.`:''}</p>
      <p class="code">GLB ${escape(representation.artifacts.glb.path)}<br>SHA-256 ${escape(representation.artifacts.glb.sha256)} · ${representation.artifacts.glb.byteLength} bytes</p><details><summary>Declared provenance and license claims · unverified</summary><p>Exporter ${escape(representation.exporter.id)}@${escape(representation.exporter.version)}. Inventory completeness, source identity, credits and license claims are supplied declarations. Byte consistency does not verify rights or provenance authenticity.</p><pre class="species-specimen-claims">${escape(JSON.stringify({coordinates:representation.coordinates,credits:representation.credits,assetInventory:representation.assetInventory,assets:representation.assets},null,2))}</pre></details><div id="species-specimen-canvas"></div></section>`:''}
      </details>`;
  }
  html(context:SpeciesCompositionContext):string {
    this.syncContext(context);
    const cards=this.packets.map((packet,index)=>{
      const proposal=packet.proposal,current=context.dateNs===packet.effectiveNs;
      const decisions=this.ledger?.active.filter(entry=>this.ledgerMatches.get(entry.recordSha256)?.includes(index))??[];
      const requested=this.requestedAnchorContextKey===identity(context)?this.requestedAnchorId:null;
      const focusAttr=requested&&decisions.some(entry=>entry.recordSha256===requested)?` data-series-anchor-match="${escape(requested)}" aria-current="true"`:'';
      const annotation=decisions.length?decisions.map(entry=>`<p><strong>Active authored scenario choice in the supplied Civ ledger</strong><br>${escape(entry.decision.id)} · record SHA-256 <span class="code">${escape(entry.recordSha256)}</span><br>Declared author ${escape(entry.decision.author)}<br>${escape(entry.decision.rationale)}</p><p class="subtle">Only this ledger and this exact supplied observation. Declared author, policy, provenance authenticity, biological truth, historical membership and simulation remain unverified. No population is applied.</p>`).join(''):'';
      return `<article class="species-composition-card"${focusAttr}><h4>${escape(proposal.id)} · revision ${proposal.revision}</h4>
        ${annotation}<p class="code">Universe seed ${escape(proposal.atlas.binding.universeSeed)}<br>Canonical selected body ${escape(proposal.atlas.binding.bodyAddress)}</p>
        <p><strong>${current?'At this exact selected instant · authored proposal':'Historical proposal context · not current at this selected date'}</strong><br>Declared sample year ${proposal.temporal.sampleYear} · source tick ${escape(proposal.temporal.sourceTick)}<br>Exact absolute date ${escape(proposal.temporal.effectiveNs)} ns</p>
        ${current?'':`<button type="button" data-species-composition-seek="${index}">Seek this exact proposal instant</button>`}
        <p class="subtle">Self-contained packet for this seed/body only. It is not joined to the separate Civ imports above, and a matched Civ ledger can annotate its own authored choice. That choice has no population or simulation authority. No state is held at another date.</p>
        <p>Declared Civ arc total: <strong>${escape(proposal.population.budget)}</strong><br>Exact arc ${escape(proposal.civilization.arcId)}<br>Lineage ${escape(proposal.civilization.lineageId)}</p>
        <div class="species-composition-assignments"><table><thead><tr><th>Exact species revision</th><th>Authored count</th><th>Authored rationale</th></tr></thead><tbody>${proposal.population.assignments.map((assignment:CompositionAssignment)=>`<tr><td>${escape(packet.names.get(JSON.stringify([assignment.species.id,assignment.species.revision]))??assignment.species.id)}<br>${escape(assignment.species.id)}@${assignment.species.revision}</td><td>${escape(assignment.count)}</td><td>${escape(assignment.rationale)}</td></tr>`).join('')}</tbody></table></div>
        <p>Unassigned by this proposal: <strong>${escape(proposal.population.unassigned)}</strong>. This residual proves neither unknown species nor biological absence. ${proposal.population.assignments.length?'':'No species assignments were authored.'}</p>
        <p class="subtle">Annual outcome remains ${escape(packet.review.observedBudget.annualOutcome.status)}: ${escape(packet.review.observedBudget.annualOutcome.reason)}</p>
        <details><summary>Authored policy and exact listed-byte identities</summary><p>${escape(proposal.policy.id)}@${escape(proposal.policy.version)} · ${escape(proposal.policy.rationale)}</p><div class="code">Species bundle SHA-256: ${escape(packet.sourceDigests.species)}<br>Atlas envelope SHA-256: ${escape(packet.sourceDigests.atlas)}<br>Entire Civ observations SHA-256: ${escape(packet.sourceDigests.civilization)}<br>Proposal SHA-256: ${escape(packet.receipt.proposalSha256)}</div></details>
        <p class="subtle">Listed byte hashes, closed declarations, exact binding and conserved arithmetic were independently reviewed. Authorship, actual composition, population authority, provider, Civ replay, external artifact closure and continuity remain unverified. Definitions never retarget counts. No settlement location or surface anchor is supplied.</p></article>`;
    }).join('');
    const requested=this.requestedAnchorContextKey===identity(context)?this.requestedAnchorId:null,
      requestedMatches=requested&&this.ledger?.active.some(entry=>entry.recordSha256===requested)?this.ledgerMatches.get(requested)??[]:[];
    const focusHtml=requested?`<p role="status">${requestedMatches.length?`This exact annual species anchor matches active Civ record SHA-256 ${escape(requested)} in composition packet${requestedMatches.length===1?'':'s'} ${requestedMatches.map(index=>index+1).join(', ')}. Choose a representation explicitly below; none is selected for you.`:`No active Civ record and loaded composition packet match anchor ${escape(requested)} yet. Load the exact adopted composition ZIP and the complete Civ ledger for this body.`} <button id="species-composition-anchor-clear" type="button">Clear anchor focus</button></p>`:'';
    const ledger=this.ledger;
    const history=ledger?ledger.records.slice(this.ledgerPage*20,(this.ledgerPage+1)*20).map(entry=>`<details><summary>${escape(entry.decision.id)} · ${ledger.active.includes(entry)?'active in supplied ledger':'replaced in supplied ledger'} · ${this.ledgerMatches.has(entry.recordSha256)?'matched reviewed packet':'unmatched'}</summary><p>Declared author: ${escape(entry.decision.author)}<br>Policy: ${escape(entry.decision.policy.id)}@${escape(entry.decision.policy.version)}<br>${escape(entry.decision.policy.rationale)}<br>Decision: ${escape(entry.decision.rationale)}</p><p class="code">Observation key: ${escape(entry.observationKey)}<br>Body ${escape(entry.observation.body)} · year ${entry.observation.sampleYear} · source tick ${escape(entry.observation.sourceTick)}<br>Arc ${escape(entry.observation.arc.id)}<br>Record SHA-256: ${escape(entry.recordSha256)}<br>Proposal bytes: ${escape(entry.proposalPin.sha256)} · ${entry.proposalPin.byteLength} bytes<br>${entry.decision.replaces?`Explicitly replaces ${escape(entry.decision.replaces.id)} · ${escape(entry.decision.replaces.recordSha256)}`:'Initial explicit choice'}</p></details>`).join(''):'';
    const ledgerHtml=`<details><summary>Civ authored scenario decision ledger</summary><p class="subtle">Choose one complete ledger JSON (32 MiB maximum). Its choose/replace sequence applies only within that supplied ledger. Hashes check consistency, not authenticity or omitted decisions. Matching requires original proposal bytes, parsed proposal and the exact Civ source observation from a reviewed packet. No population, history or simulation state changes.</p><label>Civ adoption ledger JSON<input id="species-adoption-file" type="file" accept="application/json,.json" ${this.busy?'disabled':''}></label><button id="species-adoption-clear" type="button">Clear scenario ledger</button>${ledger?`<p>${ledger.records.length} authored decisions; ${ledger.active.length} active in this ledger; ${ledger.active.filter(entry=>!this.ledgerMatches.has(entry.recordSha256)).length} active unmatched. Unmatched declarations stay unmatched, including other bodies or unavailable packets.</p><p class="code">Imported ledger SHA-256: ${escape(ledger.sha256)} · ${ledger.byteLength} bytes</p><p class="subtle">All stored verification and simulation effect flags remain false. Local joins only establish consistency with supplied reviewed bytes.</p><p>Decision sequence page ${this.ledgerPage+1} of ${Math.max(1,Math.ceil(ledger.records.length/20))}. This order is authored decision history, not universe chronology.</p><button data-adoption-page="-1" ${this.ledgerPage===0?'disabled':''}>Previous decisions</button><button data-adoption-page="1" ${(this.ledgerPage+1)*20>=ledger.records.length?'disabled':''}>Next decisions</button>${history}`:'<p>No scenario ledger loaded.</p>'}</details>`;
    return `<details id="species-composition-panel"><summary>Imported species composition · authored proposals</summary><p class="subtle">Review independent Species Lab composition ZIPs for this selected planet or moon. Choose 1–${MAX_PACKETS} competing packets together (55 MiB each, 96 MiB total). A new selection replaces all displayed packets before reading; any failure leaves no old accepted snapshot. Nothing is sent to a provider or placed on the surface.</p>
      <label>Species composition review ZIPs<input id="species-composition-file" type="file" accept="application/zip,.zip" multiple></label><button id="species-composition-clear" type="button">Clear composition proposals</button>
      <p role="status" aria-live="polite">${this.busy?'Reading and independently reviewing the selected original bytes…':this.error?`Rejected: ${escape(this.error)}`:this.packets.length?`${this.packets.length} separate authored proposal(s); no authority winner.`:'No composition packet loaded for this selected body.'}</p>${focusHtml}${cards}${this.specimenHtml()}${ledgerHtml}</details>`;
  }
  bind(root:HTMLElement,getContext:()=>SpeciesCompositionContext|null,refresh:()=>void,seek:(date:Ns)=>void):void {
    this.refreshAfterRestore=refresh;
    this.preview.dispose();
    const initial=getContext();this.syncContext(initial);if(!initial)return;
    const boundKey=identity(initial);
    const current=()=>{const context=getContext();if(!context||identity(context)!==boundKey||this.key!==boundKey)return null;return context;};
    const activeRequest=(request:number):SpeciesCompositionContext|null=>{
      if(request!==this.request)return null;
      const context=current();
      if(!context){this.clear();this.key=null;return null;}
      return context;
    };
    const requested=this.requestedAnchorContextKey===boundKey?this.requestedAnchorId:null;
    if(requested){
      const match=[...root.querySelectorAll<HTMLElement>('[data-series-anchor-match]')].find(element=>element.dataset.seriesAnchorMatch===requested);
      if(match&&this.lastFocusedAnchor!==`${boundKey}/${requested}`){
        for(let parent:HTMLElement|null=match;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true;
        this.lastFocusedAnchor=`${boundKey}/${requested}`;match.scrollIntoView({block:'center',behavior:'smooth'});
      }
    }
    const clearAnchorFocus=root.querySelector<HTMLButtonElement>('#species-composition-anchor-clear');
    if(clearAnchorFocus)clearAnchorFocus.onclick=()=>{
      if(!clearAnchorFocus.isConnected||!current())return;this.requestedAnchorId=null;this.requestedAnchorContextKey=null;this.lastFocusedAnchor=null;refresh();
    };
    const biologicalInput=root.querySelector<HTMLInputElement>('#species-biological-file');
    if(biologicalInput)biologicalInput.onchange=()=>{
      if(!biologicalInput.isConnected||!current()||this.busy||!this.packets.length)return;
      const file=biologicalInput.files?.[0];biologicalInput.value='';if(!file)return;
      this.request++;const request=this.request;this.biological=null;this.selectedSpecimen=null;this.preview.dispose();this.error=null;this.busy=true;refresh();
      const pins=new Set(this.packets.map(packet=>packet.proposal.speciesBundle.sha256));
      void (async()=>{try{
        const source=await readBiologicalPackage(file,pins);if(!activeRequest(request))return;
        if(!this.packets.some(packet=>packet.proposal.speciesBundle.sha256===source.bundleSha256))throw new TypeError('No retained composition matches the original biological bundle bytes');
        this.biological=source;this.busy=false;refresh();
      }catch(error){if(!activeRequest(request))return;this.biological=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const biologicalClear=root.querySelector<HTMLButtonElement>('#species-biological-clear');
    if(biologicalClear)biologicalClear.onclick=()=>{if(!biologicalClear.isConnected||!current())return;this.request++;this.busy=false;this.error=null;this.biological=null;this.selectedSpecimen=null;this.preview.dispose();refresh();};
    const specimenChoice=root.querySelector<HTMLSelectElement>('#species-specimen-choice'),specimenShow=root.querySelector<HTMLButtonElement>('#species-specimen-show'),specimenStop=root.querySelector<HTMLButtonElement>('#species-specimen-stop');
    if(specimenChoice)specimenChoice.onchange=()=>{if(!specimenChoice.isConnected||!current())return;this.selectedSpecimen=null;this.preview.dispose();root.querySelector('#species-specimen-selection')?.remove();};
    if(specimenShow)specimenShow.onclick=()=>{
      if(!specimenShow.isConnected||!specimenChoice?.isConnected||!current()||this.busy)return;
      const selected=this.candidates().find(row=>row.key===specimenChoice.value);if(!selected)return;
      this.selectedSpecimen=selected.key;this.preview.dispose();refresh();
    };
    if(specimenStop)specimenStop.onclick=()=>{if(!specimenStop.isConnected||!current())return;this.selectedSpecimen=null;this.preview.dispose();refresh();};
    const selectedSpecimen=this.candidates().find(row=>row.key===this.selectedSpecimen),host=root.querySelector<HTMLElement>('#species-specimen-canvas');
    if(selectedSpecimen&&host){
      const details=[...function*(element:HTMLElement):Generator<HTMLDetailsElement>{for(let at:HTMLElement|null=element;at;at=at.parentElement)if(at instanceof HTMLDetailsElement)yield at;}(host)];
      const mount=()=>{this.preview.dispose();if(host.isConnected&&current()&&details.every(detail=>detail.open)&&this.selectedSpecimen===selectedSpecimen.key)this.preview.show(host,selectedSpecimen.candidate);};
      details.forEach(detail=>detail.addEventListener('toggle',mount));mount();
    }
    const input=root.querySelector<HTMLInputElement>('#species-composition-file');
    if(input)input.onchange=()=>{
      if(!input.isConnected||!current())return;
      const files=[...(input.files??[])];input.value='';if(!files.length)return;
      this.clear();this.key=boundKey;const request=this.request;this.busy=true;refresh();
      void (async()=>{
        try{
          if(files.length>MAX_PACKETS||files.reduce((sum,file)=>sum+file.size,0)>MAX_BYTES)throw new TypeError('Choose 1–4 packets within 96 MiB total; no packet is truncated or automatically discarded.');
          const packets:SpeciesCompositionPacket[]=[];
          for(const file of files){const context=activeRequest(request);if(!context)return;packets.push(await readSpeciesCompositionPacket(file,{...context}));if(!activeRequest(request))return;}
          const context=activeRequest(request);if(!context)return;for(const packet of packets)assertSpeciesCompositionContext(packet.proposal,context);
          this.packets=packets;this.busy=false;this.error=null;refresh();
        }catch(error){if(!activeRequest(request))return;this.packets=[];this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}
      })();
    };
    const adoptionInput=root.querySelector<HTMLInputElement>('#species-adoption-file');
    if(adoptionInput)adoptionInput.onchange=()=>{
      if(!adoptionInput.isConnected||!current()||this.busy)return;
      const file=adoptionInput.files?.[0];adoptionInput.value='';if(!file)return;
      this.request++;const request=this.request;this.ledger=null;this.ledgerMatches.clear();this.ledgerPage=0;this.lastFocusedAnchor=null;this.error=null;this.busy=true;refresh();
      void (async()=>{
        try{
          const ledger=await readCivAdoptionLedger(file);if(!activeRequest(request))return;
          const matches=new Map<string,number[]>();
          for(const entry of ledger.records){const indices=this.packets.flatMap((packet,index)=>matchCivAdoptionPacket(entry,packet)?[index]:[]);if(indices.length)matches.set(entry.recordSha256,indices);}
          if(!activeRequest(request))return;
          this.ledger=ledger;this.ledgerMatches=matches;this.busy=false;refresh();
        }catch(error){if(!activeRequest(request))return;this.ledger=null;this.ledgerMatches.clear();this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}
      })();
    };
    const ledgerClear=root.querySelector<HTMLButtonElement>('#species-adoption-clear');if(ledgerClear)ledgerClear.onclick=()=>{if(!ledgerClear.isConnected||!current())return;this.request++;this.busy=false;this.error=null;this.ledger=null;this.ledgerMatches.clear();this.ledgerPage=0;refresh();};
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-adoption-page]'))button.onclick=()=>{
      if(!button.isConnected||!current()||!this.ledger)return;
      this.ledgerPage=Math.max(0,Math.min(Math.max(0,Math.ceil(this.ledger.records.length/20)-1),this.ledgerPage+Number(button.dataset.adoptionPage)));refresh();
    };
    const clear=root.querySelector<HTMLButtonElement>('#species-composition-clear');if(clear)clear.onclick=()=>{if(!clear.isConnected||!current())return;this.clear();this.key=boundKey;refresh();};
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-species-composition-seek]')){
      const index=Number(button.dataset.speciesCompositionSeek),packet=this.packets[index];if(!packet)continue;
      button.onclick=()=>{
        const context=current();if(!button.isConnected||!context||this.packets[index]!==packet)return;
        try{assertSpeciesCompositionContext(packet.proposal,context);seek(packet.effectiveNs);}catch(error){this.clear();this.key=boundKey;this.error=error instanceof Error?error.message:String(error);refresh();}
      };
    }
  }
}
