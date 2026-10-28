/** One optional presentation attachment owned by a retained association packet. */
import {readPlanetPresentation,type PlanetPresentationPacket} from './species-planet-presentation-import.ts';
import {assertSpeciesAssociationContext,type SpeciesAssociationPacket,type SpeciesAssociationContext} from './species-association-import.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {Ns} from './world-time.ts';

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const identity=(context:SpeciesAssociationContext)=>JSON.stringify([context.universeSeed,context.bodyAddress]);
const ASSET_PAGE_SIZE=16;
export class SpeciesPlanetPresentationPanel{
  private association:SpeciesAssociationPacket|null=null;
  private packet:PlanetPresentationPacket|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private anchor:HTMLElement|null=null;
  private observer:MutationObserver|null=null;
  private preview=new SpeciesSpecimenPreview();
  private previewRequested=false;
  private assetPage=0;
  private retire():void{this.request++;this.packet=null;this.busy=false;this.error=null;this.previewRequested=false;this.assetPage=0;this.preview.dispose();}
  reset():void{this.retire();this.association=null;this.anchor=null;this.observer?.disconnect();this.observer=null;}
  private sync(association:SpeciesAssociationPacket):void{if(this.association!==association){this.reset();this.association=association;}}
  html(association:SpeciesAssociationPacket,context:SpeciesAssociationContext,ceiling:Ns):string{
    this.sync(association);this.preview.dispose();const packet=this.packet;
    const exact=packet&&BigInt(packet.proposal.selection.sampleNs)===context.dateNs;
    if(!exact)this.previewRequested=false;
    let card='';
    if(packet){
      const {proposal,representation,individual,biological}=packet,sample=BigInt(proposal.selection.sampleNs),available=sample<=ceiling;
      const assets=representation.kind==='recipe-reference'?[]:representation.assets;
      const pages=Math.max(1,Math.ceil(assets.length/ASSET_PAGE_SIZE));this.assetPage=Math.max(0,Math.min(this.assetPage,pages-1));
      card=`<section id="species-presentation-selection"><h5>${escape(proposal.id)}@${proposal.revision} · authored presentation proposal</h5>
        <p>${escape(proposal.rationale)}</p><p><strong>${exact?'At the exact authored sample':'No active presentation at the selected instant'}</strong><br>Selected Atlas instant: <span class="code">${escape(context.dateNs)} ns</span><br>Authored exact sample: <span class="code">${escape(proposal.selection.sampleNs)} ns</span>. No preview or appearance state is held, interpolated or extrapolated to another instant.</p>
        <p>Exact representation: ${escape(representation.name)} · ${escape(representation.id)}@${representation.revision}<br>Exact ${escape(representation.subject.kind)} subject: ${escape(representation.subject.ref.id)}@${representation.subject.ref.revision}<br>Exact association species: ${escape(association.proposal.species.id)}@${association.proposal.species.revision}${individual?`<br>Declared individual applicability: [${escape(individual.temporal.validFromNs)}, ${escape(individual.temporal.validUntilNs??'open end')}) ns; exact species ownership checked. This illustrative choice does not assert the individual lived at the sample or occurred here.`:''}</p>
        <p><strong>Planetary occurrence and species population remain unknown.</strong> This illustrative representation establishes no resident, species membership, Civ population allocation, surface location or continuity.</p>
        ${exact?'':`<button type="button" id="species-presentation-seek" ${available?'':'disabled'}>Seek the authored exact sample</button>${available?'':'<p>Beyond the active Atlas time ceiling; no substitute date is selected.</p>'}`}
        ${representation.kind==='recipe-reference'?`<p>Recipe reference · inspectable declaration only. No recipe or backend is executed and no preview is available.</p><details><summary>Declared recipe and coordinates · unverified</summary><pre class="species-presentation-claims">${escape(JSON.stringify({coordinates:representation.coordinates,backend:representation.backend,recipe:representation.recipe},null,2))}</pre></details>`:
          `<p class="code">Selected GLB: ${escape(representation.artifacts.glb.path)}<br>SHA-256 ${escape(representation.artifacts.glb.sha256)} · ${representation.artifacts.glb.byteLength} bytes</p>
          <button type="button" id="species-presentation-preview" ${exact?'':'disabled'}>Preview the authored representation</button><button type="button" id="species-presentation-stop">Close presentation preview</button>
          <p>Preview uses an isolated static specimen canvas with bounded embedded PNG/baseline JPEG textures, core materials and one UV set. Resource URLs and unsupported image/material features are rejected; a failed texture rejects the complete preview. It does not place an object on the planet or run animation.</p>
          <details><summary>Declared exporter, provenance and license inventory · unverified</summary><p>Source identities, inventory completeness, credit and license statements remain supplied claims, including unresolved licenses. Byte checks establish no authenticity or rights.</p><pre class="species-presentation-claims">${escape(JSON.stringify({coordinates:representation.coordinates,exporter:representation.exporter,credits:representation.credits,assetInventory:representation.assetInventory},null,2))}</pre>
          <p>Asset declaration page ${this.assetPage+1} of ${pages} · ${assets.length} retained declarations.</p><button type="button" data-species-presentation-assets="${this.assetPage-1}" ${this.assetPage===0?'disabled':''}>Previous asset declarations</button><button type="button" data-species-presentation-assets="${this.assetPage+1}" ${this.assetPage===pages-1?'disabled':''}>Next asset declarations</button><pre class="species-presentation-claims">${escape(JSON.stringify(assets.slice(this.assetPage*ASSET_PAGE_SIZE,(this.assetPage+1)*ASSET_PAGE_SIZE),null,2))}</pre></details>
          ${exact&&this.previewRequested?'<div id="species-presentation-canvas"></div>':''}`}
        <details><summary>Original-byte review and retained false claims</summary><p class="code">Original sidecar SHA-256: ${escape(packet.proposalSha256)} · ${packet.originalProposal.length} bytes<br>Biological ZIP SHA-256: ${escape(biological.archiveSha256)} · ${biological.byteLength} bytes<br>${biological.artifactCount} declared artifacts byte-checked.</p><pre class="species-presentation-claims">${escape(JSON.stringify({sources:proposal.sources,interpretation:proposal.interpretation,verification:proposal.verification},null,2))}</pre><p>Full embedded association and projection match this reviewed association and fresh source review. All four original source hashes and lengths were recomputed. Biological bundle.json equals the original association Species bytes; full declared artifact closure was checked. Serialized source, artifact, rights, runtime geometry, occurrence, population, continuity, integration and Atlas admission verification claims remain false. Integration remains not-integrated; provider unavailable.</p></details></section>`;
    }
    return `<details id="species-planet-presentation-panel"><summary>Authored exact-sample presentation · optional attachment</summary>
      <p>Attach the original Species presentation sidecar JSON (1 MiB maximum), its original projection JSON (32 MiB maximum), and one complete biological ZIP (128 MiB maximum). All three are required under this reviewed association. A replacement clears the previous attachment. Memory only.</p>
      <label>Original presentation sidecar JSON<input id="species-presentation-proposal" type="file" accept="application/json,.json"></label>
      <label>Original planet timeline projection JSON<input id="species-presentation-projection" type="file" accept="application/json,.json"></label>
      <label>Species biological ZIP<input id="species-presentation-biological" type="file" accept="application/zip,.zip"></label>
      <button type="button" id="species-presentation-review">Review presentation attachment</button><button type="button" id="species-presentation-clear">Clear presentation attachment</button>
      <p id="species-presentation-status" role="status" aria-live="polite">${this.busy?'Reading and independently reviewing original presentation sources…':this.error?`Rejected: ${escape(this.error)}`:packet?'One explicit presentation reviewed against this exact association.':'No presentation attachment loaded.'}</p>${card}</details>`;
  }
  bind(root:HTMLElement,association:SpeciesAssociationPacket,getAssociation:()=>SpeciesAssociationPacket|null,getContext:()=>SpeciesAssociationContext|null,refresh:()=>void,seek:(date:Ns)=>void,getCeiling:()=>Ns):void{
    this.sync(association);this.preview.dispose();const panel=root.querySelector<HTMLElement>('#species-planet-presentation-panel'),initial=getContext();
    this.observer?.disconnect();this.observer=null;this.anchor=panel;if(!panel||!initial)return;
    const key=identity(initial);
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached)this.reset();
    });this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const current=()=>{const context=getContext();return this.anchor===panel&&panel.isConnected&&this.association===association&&getAssociation()===association&&context&&identity(context)===key?context:null;};
    const active=(request:number)=>{
      if(request!==this.request)return null;const context=getContext();
      if(!this.anchor?.isConnected||this.association!==association||getAssociation()!==association||!context||identity(context)!==key){this.reset();return null;}return context;
    };
    const inputs=['proposal','projection','biological'].map(kind=>panel.querySelector<HTMLInputElement>(`#species-presentation-${kind}`)!);
    for(const input of inputs)input.onchange=()=>{
      if(!input.isConnected||!current())return;
      // Retire accepted state immediately, while preserving the other two file
      // controls for the explicit atomic three-file review action.
      this.retire();panel.querySelector('#species-presentation-selection')?.remove();
      const status=panel.querySelector('#species-presentation-status');if(status)status.textContent='Previous attachment cleared. Choose all three original files, then review.';
    };
    const review=panel.querySelector<HTMLButtonElement>('#species-presentation-review');
    if(review)review.onclick=()=>{
      if(!review.isConnected||!current()||inputs.some(input=>!input.isConnected))return;
      const files=inputs.map(input=>[...(input.files??[])]);this.retire();const request=this.request;this.busy=true;refresh();
      void(async()=>{try{
        if(files.some(row=>row.length!==1))throw new TypeError('Choose exactly one original sidecar JSON, one original projection JSON and one biological ZIP.');
        const before=active(request);if(!before)return;
        const packet=await readPlanetPresentation(files[0][0],files[1][0],files[2][0],association,{...before});
        const context=active(request);if(!context)return;assertSpeciesAssociationContext(association.proposal,context);
        this.packet=packet;this.busy=false;refresh();
      }catch(error){if(!active(request))return;this.packet=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);this.preview.dispose();refresh();}})();
    };
    const clear=panel.querySelector<HTMLButtonElement>('#species-presentation-clear');if(clear)clear.onclick=()=>{if(!clear.isConnected||!current())return;this.retire();refresh();};
    const packet=this.packet;
    const seekButton=panel.querySelector<HTMLButtonElement>('#species-presentation-seek');if(seekButton&&packet)seekButton.onclick=()=>{
      const context=current();if(!seekButton.isConnected||!context||this.packet!==packet)return;
      try{assertSpeciesAssociationContext(association.proposal,context);const sample=BigInt(packet.proposal.selection.sampleNs);
        if(sample>getCeiling()){this.error='Authored sample is beyond the active Atlas time ceiling; no other date was selected.';refresh();return;}seek(sample);
      }catch(error){this.retire();this.error=error instanceof Error?error.message:String(error);refresh();}
    };
    const previewButton=panel.querySelector<HTMLButtonElement>('#species-presentation-preview');if(previewButton&&packet)previewButton.onclick=()=>{
      const context=current();if(!previewButton.isConnected||!context||this.packet!==packet||!packet.candidate||context.dateNs!==BigInt(packet.proposal.selection.sampleNs))return;
      this.previewRequested=true;refresh();
    };
    const stop=panel.querySelector<HTMLButtonElement>('#species-presentation-stop');if(stop)stop.onclick=()=>{if(!stop.isConnected||!current())return;this.previewRequested=false;this.preview.dispose();refresh();};
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-presentation-assets]')){
      const page=Number(button.dataset.speciesPresentationAssets);
      button.onclick=()=>{if(!button.isConnected||!current()||this.packet!==packet||!packet||!Number.isSafeInteger(page)||page<0||page*ASSET_PAGE_SIZE>=(packet.representation.assets?.length??0))return;this.assetPage=page;refresh();};
    }
    const host=panel.querySelector<HTMLElement>('#species-presentation-canvas');
    if(host&&packet?.candidate){
      const candidate=packet.candidate,details:HTMLDetailsElement[]=[];for(let at:HTMLElement|null=host;at;at=at.parentElement)if(at instanceof HTMLDetailsElement)details.push(at);
      const mount=()=>{if(this.anchor!==panel||this.packet!==packet)return;this.preview.dispose();const context=current();if(host.isConnected&&context&&this.previewRequested&&context.dateNs===BigInt(packet.proposal.selection.sampleNs)&&details.every(detail=>detail.open))this.preview.show(host,candidate);};
      details.forEach(detail=>detail.addEventListener('toggle',mount));mount();
    }
  }
}
