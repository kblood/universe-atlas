/** One optional presentation attachment owned by a retained association packet. */
import {readPlanetPresentationHandoff,type PlanetPresentationPacket} from './species-planet-presentation-import.ts';
import {assertSpeciesAssociationContext,type SpeciesAssociationPacket,type SpeciesAssociationContext} from './species-association-import.ts';
import {authorSpeciesPlanetPresentationMapping,reviewSpeciesPlanetPresentationMapping,validateSpeciesPlanetPresentationMapping,type SpeciesPlanetPresentationMapping} from './species-planet-presentation-mapping.ts';
import {parseAtlasSettlementJson,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import {claimPlanetPresentationIntent,ownsPlanetPresentationIntent,retirePlanetPresentationIntent} from './planet-presentation-intent.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {Ns} from './world-time.ts';

const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const identity=(context:SpeciesAssociationContext)=>JSON.stringify([context.universeSeed,context.bodyAddress]);
const ASSET_PAGE_SIZE=16;
export type SpeciesPlanetPresentationSceneRequest=Readonly<{kind:'species-planet-presentation';token:string;mapping:SpeciesPlanetPresentationMapping;
  packet:PlanetPresentationPacket;context:SpeciesAssociationContext;isCurrent:()=>boolean;focusRequest:Readonly<{token:string;isCurrent:()=>boolean}>|null}>;
export class SpeciesPlanetPresentationPanel{
  private association:SpeciesAssociationPacket|null=null;
  private packet:PlanetPresentationPacket|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private anchor:HTMLDetailsElement|null=null;
  private observer:MutationObserver|null=null;
  private preview=new SpeciesSpecimenPreview();
  private previewRequested=false;
  private assetPage=0;
  private showRequest=0;
  private mapping:SpeciesPlanetPresentationMapping|null=null;
  private reviewedMapping:SpeciesPlanetPresentationMapping|null=null;
  private showToken:string|null=null;
  private mappingBusy=false;
  private mappingError:string|null=null;
  private sceneStatus:string|null=null;
  private sceneState:'loading'|'shown'|'rejected'|null=null;
  private mappingMessage:string|null=null;
  private focusToken:string|null=null;
  private focusStatus='Focus unavailable until the mapped GLB is shown.';
  private refreshUI:()=>void=()=>{};
  private mapRevision=0;
  private pendingIntentToken:string|null=null;
  private latitudeDegrees=0;
  private longitudeDegrees=0;
  private headingDegrees=0;
  private offsetM=1;
  private liveContext:(()=>SpeciesAssociationContext|null)=()=>null;
  private presentationAnchor:HTMLDetailsElement|null=null;
  private retirePlanetPresentation():void{retirePlanetPresentationIntent(this.showToken);retirePlanetPresentationIntent(this.pendingIntentToken);this.pendingIntentToken=null;this.showRequest++;this.mapping=null;this.reviewedMapping=null;this.showToken=null;this.mappingBusy=false;this.mappingError=null;this.sceneStatus=null;this.sceneState=null;this.mappingMessage=null;this.focusToken=null;this.focusStatus='Focus unavailable until the mapped GLB is shown.';}
  private hideActivePlanetPresentation():void{retirePlanetPresentationIntent(this.showToken);retirePlanetPresentationIntent(this.pendingIntentToken);this.pendingIntentToken=null;this.showRequest++;this.mapping=null;this.showToken=null;this.mappingBusy=false;this.mappingError=null;this.sceneStatus=null;this.sceneState=null;this.focusToken=null;this.focusStatus='Focus retired; press Show to display this reviewed mapping again.';}
  private retire():void{this.request++;this.packet=null;this.busy=false;this.error=null;this.previewRequested=false;this.assetPage=0;this.preview.dispose();this.retirePlanetPresentation();}
  reset():void{this.retire();this.association=null;this.anchor=null;this.presentationAnchor=null;this.liveContext=()=>null;this.observer?.disconnect();this.observer=null;}
  private sync(association:SpeciesAssociationPacket):void{if(this.association!==association){this.reset();this.association=association;}}
  html(association:SpeciesAssociationPacket,context:SpeciesAssociationContext,ceiling:Ns):string{
    this.sync(association);this.preview.dispose();const packet=this.packet;
    const exact=packet&&BigInt(packet.proposal.selection.sampleNs)===context.dateNs;
    if(!exact)this.retirePlanetPresentation();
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
          <fieldset class="species-presentation-mapping"><legend>Atlas display placement · current exact sample only</legend>
            <p>Latitude, longitude, heading and offset create a new mapping. Longitude 0° is on +X at the equator; +90° is on +Z. Heading 0° points east along the local tangent; positive heading turns toward north. Offset is measured outward from the reference sphere, not terrain. A saved mapping keeps its exact vectors; use Show reviewed mapping to place those values.</p>
            <label>Latitude (degrees)<input type="number" min="-90" max="90" step="0.1" data-species-map="latitude" value="${this.latitudeDegrees}" ${exact?'':'disabled'}></label>
            <label>Longitude (degrees)<input type="number" min="-180" max="180" step="0.1" data-species-map="longitude" value="${this.longitudeDegrees}" ${exact?'':'disabled'}></label>
            <label>Heading from east toward north (degrees)<input type="number" min="-360" max="360" step="1" value="${this.headingDegrees}" data-species-map="heading" ${exact?'':'disabled'}></label>
            <label>Offset above reference sphere (metres)<input type="number" min="0" max="1000000" step="0.1" value="${this.offsetM}" data-species-map="offset" ${exact?'':'disabled'}></label>
            <button type="button" id="species-presentation-show-planet" ${exact&&this.packet?.candidate?'':'disabled'}>${this.showToken?'Update planet display':'Show on planet'}</button>
            <label>Load saved Atlas mapping JSON<input id="species-presentation-mapping-file" type="file" accept="application/json,.json" ${exact?'':'disabled'}></label>
            <button type="button" id="species-presentation-review-mapping" ${exact&&this.packet?.candidate?'':'disabled'}>Review saved mapping</button>
            <button type="button" id="species-presentation-show-mapping" ${exact&&this.reviewedMapping?'':'disabled'}>Show reviewed mapping</button>
            <button type="button" id="species-presentation-export-mapping" ${this.mapping||this.reviewedMapping?'':'disabled'}>Download mapping JSON</button>
            <button type="button" id="species-presentation-hide-planet" ${this.showToken?'':'disabled'}>Hide from planet</button>
            <button type="button" id="species-presentation-focus-planet" ${this.sceneState==='shown'&&!this.focusToken?'':'disabled'}>Focus planet display</button>
            <button type="button" id="species-presentation-release-focus" ${this.focusToken?'':'disabled'}>Release focus</button>
            <p>${escape(this.focusStatus)}</p>
            ${this.reviewedMapping?`<p class="code">Reviewed mapping direction: ${escape(JSON.stringify(this.reviewedMapping.anchor.direction))}<br>Basis: ${escape(JSON.stringify(this.reviewedMapping.anchor.basis))}<br>Reference-sphere offset: ${this.reviewedMapping.anchor.offsetM} m</p>`:''}
            <p id="species-presentation-mapping-status" role="status" aria-live="polite">${this.mappingBusy?'Reviewing the explicit Atlas display mapping…':this.mappingError?`Mapping rejected: ${escape(this.mappingError)}`:this.showToken?escape(this.sceneStatus??'Placement reviewed; waiting for the Atlas planet preview.'):escape(this.mappingMessage??(this.reviewedMapping?'Saved mapping reviewed; press Show reviewed mapping to place it.':'No planet display active.'))}</p>
          </fieldset>
          <p>Preview uses an isolated static specimen canvas with bounded embedded PNG/baseline JPEG textures, core materials and one UV set. Resource URLs and unsupported image/material features are rejected; a failed texture rejects the complete preview. It does not place an object on the planet or run animation.</p>
          <details><summary>Declared exporter, provenance and license inventory · unverified</summary><p>Source identities, inventory completeness, credit and license statements remain supplied claims, including unresolved licenses. Byte checks establish no authenticity or rights.</p><pre class="species-presentation-claims">${escape(JSON.stringify({coordinates:representation.coordinates,exporter:representation.exporter,credits:representation.credits,assetInventory:representation.assetInventory},null,2))}</pre>
          <p>Asset declaration page ${this.assetPage+1} of ${pages} · ${assets.length} retained declarations.</p><button type="button" data-species-presentation-assets="${this.assetPage-1}" ${this.assetPage===0?'disabled':''}>Previous asset declarations</button><button type="button" data-species-presentation-assets="${this.assetPage+1}" ${this.assetPage===pages-1?'disabled':''}>Next asset declarations</button><pre class="species-presentation-claims">${escape(JSON.stringify(assets.slice(this.assetPage*ASSET_PAGE_SIZE,(this.assetPage+1)*ASSET_PAGE_SIZE),null,2))}</pre></details>
          ${exact&&this.previewRequested?'<div id="species-presentation-canvas"></div>':''}`}
        <details><summary>Original-byte review and retained false claims</summary><p class="code">presentation.json SHA-256: ${escape(packet.proposalSha256)} · ${packet.originalProposal.length} bytes (compare with Species handoff status/manifest)<br>Biological ZIP SHA-256: ${escape(biological.archiveSha256)} · ${biological.byteLength} bytes<br>${biological.artifactCount} declared artifacts byte-checked.</p><pre class="species-presentation-claims">${escape(JSON.stringify({sources:proposal.sources,interpretation:proposal.interpretation,verification:proposal.verification},null,2))}</pre><p>Full embedded association and projection match this reviewed association and fresh source review. All four original source hashes and lengths were recomputed. Biological bundle.json equals the original association Species bytes; full declared artifact closure was checked. Serialized source, artifact, rights, runtime geometry, occurrence, population, continuity, integration and Atlas admission verification claims remain false. Integration remains not-integrated; provider unavailable.</p></details></section>`;
    }
    return `<details id="species-planet-presentation-panel"><summary>Authored exact-sample presentation · optional attachment</summary>
      <p>Attach one Species-owned handoff ZIP (162 MiB maximum). It contains the exact reviewed presentation, source projection and complete biological package. Atlas reopens each original and performs the existing independent source and artifact review. A replacement clears the previous attachment. Memory only.</p>
      <label>Species planet presentation handoff ZIP<input id="species-presentation-handoff" type="file" accept="application/zip,.zip"></label>
      <button type="button" id="species-presentation-review">Review presentation attachment</button><button type="button" id="species-presentation-clear">Clear presentation attachment</button>
      <p id="species-presentation-status" role="status" aria-live="polite">${this.busy?'Reading and independently reviewing original presentation sources…':this.error?`Rejected: ${escape(this.error)}`:packet?'One explicit presentation reviewed against this exact association.':'No presentation attachment loaded.'}</p>${card}</details>`;
  }
  bind(root:HTMLElement,association:SpeciesAssociationPacket,getAssociation:()=>SpeciesAssociationPacket|null,getContext:()=>SpeciesAssociationContext|null,refresh:()=>void,seek:(date:Ns)=>void,getCeiling:()=>Ns):void{
    this.refreshUI=refresh;
    this.sync(association);this.preview.dispose();const panel=root.querySelector<HTMLDetailsElement>('#species-planet-presentation-panel'),initial=getContext();
    this.observer?.disconnect();this.observer=null;this.anchor=panel;if(!panel||!initial)return;
    const key=identity(initial);
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached)this.reset();
    });this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const associationPanel=panel.closest<HTMLDetailsElement>('#species-association-panel');
    const current=()=>{const context=getContext();return this.anchor===panel&&panel.isConnected&&this.association===association&&getAssociation()===association&&context&&identity(context)===key?context:null;};
    this.liveContext=current;this.presentationAnchor=associationPanel;
    const activeShow=(request:number)=>{
      if(request!==this.showRequest)return null;const context=getContext();
      if(!this.anchor?.isConnected||this.association!==association||getAssociation()!==association||!context||identity(context)!==key){this.retirePlanetPresentation();return null;}
      return context;
    };
    const active=(request:number)=>{
      if(request!==this.request)return null;const context=getContext();
      if(!this.anchor?.isConnected||this.association!==association||getAssociation()!==association||!context||identity(context)!==key){this.reset();return null;}return context;
    };
    const input=panel.querySelector<HTMLInputElement>('#species-presentation-handoff')!;
    input.onchange=()=>{
      if(!input.isConnected||!current())return;
      // Retire accepted state before reading the replacement handoff.
      this.retire();panel.querySelector('#species-presentation-selection')?.remove();
      const status=panel.querySelector('#species-presentation-status');if(status)status.textContent='Previous attachment cleared. Review the selected handoff ZIP against this association.';
    };
    const review=panel.querySelector<HTMLButtonElement>('#species-presentation-review');
    if(review)review.onclick=()=>{
      if(!review.isConnected||!input.isConnected||!current())return;
      const files=[...(input.files??[])];this.retire();const request=this.request;this.busy=true;refresh();
      void(async()=>{try{
        if(files.length!==1)throw new TypeError('Choose exactly one Species planet presentation handoff ZIP.');
        const before=active(request);if(!before)return;
        const packet=await readPlanetPresentationHandoff(files[0],association,{...before});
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
    const mapFields={latitude:panel.querySelector<HTMLInputElement>('[data-species-map="latitude"]'),longitude:panel.querySelector<HTMLInputElement>('[data-species-map="longitude"]'),
      heading:panel.querySelector<HTMLInputElement>('[data-species-map="heading"]'),offset:panel.querySelector<HTMLInputElement>('[data-species-map="offset"]')};
    const mapButton=panel.querySelector<HTMLButtonElement>('#species-presentation-show-planet');
    if(mapButton&&packet)mapButton.onclick=()=>{
      const context=current();if(!mapButton.isConnected||!context||this.packet!==packet||!packet.candidate||context.dateNs!==BigInt(packet.proposal.selection.sampleNs))return;
      const draft={latitudeDegrees:mapFields.latitude?.valueAsNumber,longitudeDegrees:mapFields.longitude?.valueAsNumber,
        headingDegrees:mapFields.heading?.valueAsNumber,offsetM:mapFields.offset?.valueAsNumber};
      this.latitudeDegrees=draft.latitudeDegrees!;this.longitudeDegrees=draft.longitudeDegrees!;this.headingDegrees=draft.headingDegrees!;this.offsetM=draft.offsetM!;
      this.retirePlanetPresentation();const request=this.showRequest;this.mappingBusy=true;this.mappingError=null;refresh();let intent:string|null=null;
      void(async()=>{try{
        const before=activeShow(request);if(!before||this.packet!==packet){if(request===this.showRequest){this.mappingBusy=false;refresh();}return;}
        const proposal=authorSpeciesPlanetPresentationMapping(packet,before,{latitudeDegrees:draft.latitudeDegrees!,longitudeDegrees:draft.longitudeDegrees!,headingDegrees:draft.headingDegrees!,offsetM:draft.offsetM!},++this.mapRevision);
        intent=`species-display:${proposal.id}@${proposal.revision}:${request}`;this.pendingIntentToken=intent;claimPlanetPresentationIntent(intent);
        const reviewed=await reviewSpeciesPlanetPresentationMapping(proposal,packet,{...before});
        const after=activeShow(request);if(!after||this.packet!==packet||after.dateNs!==BigInt(reviewed.context.sampleNs)){
          retirePlanetPresentationIntent(intent);if(request===this.showRequest){if(this.pendingIntentToken===intent)this.pendingIntentToken=null;this.mappingBusy=false;refresh();}return;
        }
        if(!ownsPlanetPresentationIntent(intent)){if(this.pendingIntentToken===intent)this.pendingIntentToken=null;this.mappingBusy=false;this.mappingMessage='A newer explicit Atlas illustration request owns the shared planet scene.';refresh();return;}
        this.mapping=reviewed;this.reviewedMapping=reviewed;this.showToken=intent;this.pendingIntentToken=null;this.mappingBusy=false;this.sceneStatus=null;this.mappingMessage=null;refresh();
      }catch(error){retirePlanetPresentationIntent(intent);if(request!==this.showRequest)return;if(this.pendingIntentToken===intent)this.pendingIntentToken=null;this.mapping=null;this.showToken=null;this.mappingBusy=false;this.mappingError=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const mappingInput=panel.querySelector<HTMLInputElement>('#species-presentation-mapping-file');
    if(mappingInput)mappingInput.onchange=()=>{
      if(!mappingInput.isConnected||!current())return;const files=[...(mappingInput.files??[])];
      this.retirePlanetPresentation();this.mappingMessage=files.length?'Saved mapping selected; review it against this exact Species packet.':'Saved mapping selection cleared.';
      const status=panel.querySelector<HTMLElement>('#species-presentation-mapping-status');if(status)status.textContent=this.mappingMessage;
    };
    const reviewMap=panel.querySelector<HTMLButtonElement>('#species-presentation-review-mapping');
    if(reviewMap&&packet&&mappingInput)reviewMap.onclick=()=>{
      const context=current(),files=[...(mappingInput.files??[])];if(!reviewMap.isConnected||!context||this.packet!==packet||!packet.candidate)return;
      this.retirePlanetPresentation();const request=this.showRequest;this.mappingBusy=true;refresh();
      void(async()=>{try{
        if(files.length!==1)throw new TypeError('Choose exactly one saved Atlas mapping JSON file.');
        if(files[0]!.size<1||files[0]!.size>65536)throw new RangeError('Atlas mapping JSON must be 1 byte–64 KiB.');
        const bytes=new Uint8Array(await files[0]!.arrayBuffer());if(bytes.length!==files[0]!.size||bytes.length>65536)throw new TypeError('Atlas mapping file size changed while reading.');
        if(!activeShow(request)||this.packet!==packet)return;
        const inputText=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),parsed=validateSpeciesPlanetPresentationMapping(parseAtlasSettlementJson(inputText));
        const reviewed=await reviewSpeciesPlanetPresentationMapping(parsed,packet,{...context});
        if(!activeShow(request)||this.packet!==packet)return;
        this.reviewedMapping=reviewed;this.mappingBusy=false;this.mappingMessage='Saved mapping reviewed against this exact presentation, GLB, seed, body and sample. Press Show reviewed mapping to display it.';refresh();
      }catch(error){if(request!==this.showRequest)return;this.mappingBusy=false;this.mappingError=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const showMap=panel.querySelector<HTMLButtonElement>('#species-presentation-show-mapping');
    if(showMap&&packet)showMap.onclick=()=>{
      const context=current(),reviewed=this.reviewedMapping;if(!showMap.isConnected||!context||!reviewed||this.packet!==packet||!packet.candidate)return;
      this.hideActivePlanetPresentation();const request=this.showRequest;this.mappingBusy=true;this.mappingError=null;refresh();let intent=`species-display:${reviewed.id}@${reviewed.revision}:${request}`;this.pendingIntentToken=intent;claimPlanetPresentationIntent(intent);
      void(async()=>{try{
        const before=activeShow(request);if(!before||this.packet!==packet){retirePlanetPresentationIntent(intent);if(request===this.showRequest){this.pendingIntentToken=null;this.mappingBusy=false;refresh();}return;}
        const currentMapping=await reviewSpeciesPlanetPresentationMapping(reviewed,packet,{...before});
        const after=activeShow(request);if(!after||this.packet!==packet){retirePlanetPresentationIntent(intent);if(request===this.showRequest){this.pendingIntentToken=null;this.mappingBusy=false;refresh();}return;}
        if(!ownsPlanetPresentationIntent(intent)){this.pendingIntentToken=null;this.mappingBusy=false;this.mappingMessage='A newer explicit Atlas illustration request owns the shared planet scene.';refresh();return;}
        this.mapping=currentMapping;this.reviewedMapping=currentMapping;this.showToken=intent;this.pendingIntentToken=null;
        this.mappingBusy=false;this.mappingError=null;this.mappingMessage=null;refresh();
      }catch(error){retirePlanetPresentationIntent(intent);if(request!==this.showRequest)return;if(this.pendingIntentToken===intent)this.pendingIntentToken=null;this.mappingBusy=false;this.mappingError=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const exportMap=panel.querySelector<HTMLButtonElement>('#species-presentation-export-mapping');
    if(exportMap)exportMap.onclick=()=>{
      const mapping=this.mapping??this.reviewedMapping;if(!exportMap.isConnected||!current()||!mapping)return;
      const blob=new Blob([atlasSettlementCanonicalJson(mapping)],{type:'application/json'}),url=URL.createObjectURL(blob),link=document.createElement('a');
      const representation=mapping.selection.representation.id.replace(/[^A-Za-z0-9._-]/g,'_').slice(0,72);
      link.href=url;link.download=`species-display-${representation}-${mapping.presentation.sha256.slice(0,12)}-r${mapping.revision}.json`;
      link.hidden=true;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30_000);
    };
    const hideMap=panel.querySelector<HTMLButtonElement>('#species-presentation-hide-planet');if(hideMap)hideMap.onclick=()=>{if(!hideMap.isConnected||!current())return;this.hideActivePlanetPresentation();refresh();};
    const focusMap=panel.querySelector<HTMLButtonElement>('#species-presentation-focus-planet');if(focusMap)focusMap.onclick=()=>{
      if(!focusMap.isConnected||!current()||!this.showToken||this.sceneStatus!=='shown'||this.focusToken)return;
      this.focusToken=`species-focus:${this.showToken}:${++this.mapRevision}`;this.focusStatus='Focus requested; Atlas is checking the mounted model and camera state.';refresh();
    };
    const releaseFocus=panel.querySelector<HTMLButtonElement>('#species-presentation-release-focus');if(releaseFocus)releaseFocus.onclick=()=>{
      if(!releaseFocus.isConnected||!current())return;this.focusToken=null;this.focusStatus='Focus released; the previous camera view will be restored.';refresh();
    };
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
  planetPresentation(context:SpeciesAssociationContext|null):SpeciesPlanetPresentationSceneRequest|null{
    const packet=this.packet,mapping=this.mapping,token=this.showToken,anchor=this.presentationAnchor;
    if(token&&!ownsPlanetPresentationIntent(token)){this.showToken=null;this.focusToken=null;this.sceneState=null;this.sceneStatus='Another explicit Atlas illustration owns the shared planet scene; Show this mapping again to replace it.';return null;}
    const live=this.liveContext();
    if(!context||!packet||!mapping||!token||!anchor?.isConnected||!anchor.open||!this.anchor?.isConnected||!this.anchor.open||
      !live||live.universeSeed!==context.universeSeed||live.bodyAddress!==context.bodyAddress||live.dateNs!==context.dateNs||
      context.dateNs!==BigInt(mapping.context.sampleNs)||!this.association){if(this.showToken)this.retirePlanetPresentation();return null;}
    const isCurrent=()=>{
      const live=this.liveContext();return ownsPlanetPresentationIntent(token)&&this.packet===packet&&this.mapping===mapping&&this.showToken===token&&!!live&&
        live.universeSeed===context.universeSeed&&live.bodyAddress===context.bodyAddress&&live.dateNs===context.dateNs&&
        context.dateNs===BigInt(mapping.context.sampleNs)&&!!this.presentationAnchor?.isConnected&&this.presentationAnchor.open&&!!this.anchor?.isConnected&&this.anchor.open;
    };
    const focusToken=this.focusToken,focusRequest=focusToken?Object.freeze({token:focusToken,isCurrent:()=>isCurrent()&&this.focusToken===focusToken}):null;
    return Object.freeze({kind:'species-planet-presentation',token,mapping,packet,context,isCurrent,focusRequest});
  }
  ownsPlanetPresentationToken(token:string):boolean{return this.showToken===token;}
  hidePlanetPresentation():void{if(this.showToken||this.mapping)this.retirePlanetPresentation();}
  reportPlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{
    if(this.showToken!==token)return;this.sceneState=status;this.sceneStatus=message??status;this.mappingError=status==='rejected'?message??'Planet preview rejected.':null;this.refreshUI();
  }
  reportPlanetFocus(token:string,request:string|null,available:boolean,message:string,active=false):void{
    if(this.showToken!==token||this.focusToken!==request)return;
    const next=`${available?'Focus available. ':''}${message}${active?' · camera focus active.':''}`;if(this.focusStatus===next)return;this.focusStatus=next;this.refreshUI();
  }
  retirePlanetFocus(token?:string,request?:string):void{
    if(token!==undefined&&(this.showToken!==token||this.focusToken!==request)||!this.focusToken)return;
    this.focusToken=null;this.focusStatus='Focus retired; explicitly focus again when available.';this.refreshUI();
  }
}
