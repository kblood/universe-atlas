/** One shared annual event comparison workspace and isolated preview canvas. */
import {reviewAnnualEvolutionVisual} from './annual-species-evolution-visual.ts';
import {evolutionVisualCandidate,EVOLUTION_VISUAL_SIDECAR_LIMIT} from './species-evolution-visual-originals.ts';
import {BIOLOGICAL_PACKAGE_LIMITS} from './species-biological-package.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import {authorAnnualSpeciesEvolutionPlanetPresentation,reviewAnnualSpeciesEvolutionPlanetPresentation,validateAnnualSpeciesEvolutionPlanetPresentation,type AnnualSpeciesEvolutionPlanetPose,type AnnualSpeciesEvolutionPlanetPresentation} from './annual-species-evolution-planet-presentation.ts';
import {atlasSettlementCanonicalJson,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {claimPlanetPresentationIntent,ownsPlanetPresentationIntent,retirePlanetPresentationIntent} from './planet-presentation-intent.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import type {AnnualSpeciesEvolutionAttachment,AnnualEvolutionRow} from './annual-species-evolution-import.ts';
import type {JsonObject} from './species-composition-sources.ts';
export type AnnualEvolutionVisualOwner={identity:object;annual:AnnualSpeciesAttachment;biology:AnnualSpeciesBiologyAttachment;events:AnnualSpeciesEvolutionAttachment;row:AnnualEvolutionRow;dateNs:bigint;view:'planet'|'universe';context:AnnualSpeciesOwner};
export type AnnualEvolutionPlanetSceneRequest=Readonly<{kind:'annual-species-evolution-planet';token:string;mapping:AnnualSpeciesEvolutionPlanetPresentation;
 sidecar:Uint8Array;biologicalZip:Uint8Array;owner:AnnualEvolutionVisualOwner;isCurrent:()=>boolean;focusRequest:Readonly<{token:string;isCurrent:()=>boolean}>|null}>;
type Host={getOwner:()=>AnnualEvolutionVisualOwner|null;refresh:()=>void;canReplace:(bytes:number)=>boolean;replaceCharge:(before:number,after:number)=>boolean;onShow?:()=>void};
const sameOwner=(a:AnnualEvolutionVisualOwner|null,b:AnnualEvolutionVisualOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&a.biology===b.biology&&a.events===b.events&&a.row===b.row;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const label=(ref:{id:string;revision:number})=>`${ref.id}@${ref.revision}`;
type Receipt={proposal:JsonObject;sidecarSha256:string;zipSha256:string;kinds:{source:string;descendant:string}};
export class AnnualSpeciesEvolutionVisualPanel{
 private owner:AnnualEvolutionVisualOwner|null=null;private sidecar:Uint8Array|null=null;private biological:Uint8Array|null=null;
 private receipt:Receipt|null=null;private request=0;private busy=false;private error:string|null=null;private anchor:HTMLDetailsElement|null=null;
 private planetMapping:AnnualSpeciesEvolutionPlanetPresentation|null=null;private planetMappingCandidate:AnnualSpeciesEvolutionPlanetPresentation|null=null;private planetSide:'source'|'descendant'|null=null;private planetToken:string|null=null;private planetFocusToken:string|null=null;private planetRevision=0;
 private planetSceneState:'loading'|'shown'|'rejected'|null=null;private planetPose:AnnualSpeciesEvolutionPlanetPose={latitudeDegrees:0,longitudeDegrees:0,headingDegrees:0,offsetM:1};private planetStatus='No planet presentation authored.';
 private refreshUI:()=>void=()=>{};
 private preview=new SpeciesSpecimenPreview();private observer:MutationObserver|null=null;private charge:Host['replaceCharge']|null=null;
 private bytes():number{return(this.sidecar?.length??0)+(this.biological?.length??0);}
 get sourceBytes():number{return this.bytes();}
 /** Date/rerender retirement never holds or restores preview intent. */
 retire():void{++this.request;this.preview.dispose();this.busy=false;this.error=null;retirePlanetPresentationIntent(this.planetToken);this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetStatus='Planet display retired; Show again at the exact event instant.';}
 reset():void{this.retire();const before=this.bytes();if(before)this.charge?.(before,0);this.sidecar=null;this.biological=null;this.receipt=null;this.planetMapping=null;this.planetMappingCandidate=null;this.planetSide=null;this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;}
 private sync(owner:AnnualEvolutionVisualOwner|null):void{
  if(!sameOwner(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
  else this.owner=owner;
 }
 html(owner:AnnualEvolutionVisualOwner|null):string{
  this.sync(owner);this.preview.dispose();if(!owner)return '';
  const receipt=this.receipt,exact=owner.dateNs===BigInt(owner.row.instantNs);
  const side=(which:'source'|'descendant')=>{if(!receipt)return '';const selection=receipt.proposal.comparison[which],recipe=receipt.kinds[which]==='recipe-reference';return`<p>${which==='source'?'Valgt kildelinje':'Efterkommer'}: ${escape(label(selection.species))}<br>Eksakt repræsentation: ${escape(label(selection.representation))}<br>Komplet subject: ${escape(selection.subject.kind)} · ${escape(label(selection.subject.ref))}${recipe?'<br>Kun opskriftsdeklaration; kan ikke eksekveres eller previewes.':''}</p>${exact?`<button type="button" data-annual-evolution-visual-preview="${which}" ${recipe||this.busy?'disabled':''}>Preview ${which==='source'?'valgt kilde':'efterkommer'}</button>`:''}`;};
  const planet=receipt&&owner.view==='planet'?`<fieldset><legend>Eksakt event → planetillustration</legend><p>En eksplicit valgt kilde eller efterkommer kan vises ved dette events præcise tidspunkt. Atlas gemmer kun en separat placeringssidecar; den ændrer ikke event, population, arv eller occurrence.</p>
   <label>Side<select data-evolution-planet-side ${this.busy||!exact?'disabled':''}><option value="">Vælg kilde eller efterkommer</option><option value="source" ${this.planetSide==='source'?'selected':''}>Kilde</option><option value="descendant" ${this.planetSide==='descendant'?'selected':''}>Efterkommer</option></select></label>
   ${([['latitudeDegrees','Latitude °',-90,90],['longitudeDegrees','Longitude °',-180,180],['headingDegrees','Heading °',-360,360],['offsetM','Offset fra referencesfære · m',0,1_000_000]] as const).map(([field,label,min,max])=>`<label>${label}<input type="number" min="${min}" max="${max}" step="any" data-evolution-planet-pose="${field}" value="${this.planetPose[field]}" ${this.busy||!exact?'disabled':''}></label>`).join('')}
   <p>Body-fixed axes: longitude 0° is +X at the equator and longitude +90° is +Z. Heading 0° points east along the local tangent; positive heading turns toward north. Offset is outward from the reference sphere, not terrain.</p>
   <button type="button" data-evolution-planet-author ${!exact||this.busy||!this.planetSide||!this.sidecar||!this.biological||receipt.kinds[this.planetSide??'descendant']==='recipe-reference'?'disabled':''}>Opret mapping fra koordinatkladde</button>
   <label>Load saved Atlas mapping JSON<input type="file" accept="application/json,.json" data-evolution-planet-mapping-file ${!exact||this.busy?'disabled':''}></label>
   <button type="button" data-evolution-planet-mapping-review ${!exact||this.busy||!this.planetMappingCandidate?'disabled':''}>Review saved mapping</button>
   ${this.planetMapping?`<p class="code">Mapping ${escape(this.planetMapping.id)}@${this.planetMapping.revision} · ${escape(this.planetMapping.selection.side)} · event ${escape(label(this.planetMapping.event))} · GLB ${escape(this.planetMapping.selection.glb.sha256)}</p><details><summary>Exact mapping anchor · body-fixed reference sphere</summary><pre class="code">${escape(JSON.stringify(this.planetMapping.anchor,null,2))}</pre></details><button type="button" data-evolution-planet-download>Download mapping JSON</button>`:''}
   <p>${this.planetMapping?'Koordinatfelterne ovenfor er kun en ny mappingkladde. De ændrer ikke den gennemgåede mapping; dens eksakte retning, basis og offset vises ovenfor.':'Koordinatfelterne ovenfor er en ny mappingkladde; de bruges først efter frisk review af originalerne.'}</p>
   <button type="button" data-evolution-planet-show ${!exact||!this.planetMapping||!this.sidecar||!this.biological?'disabled':''}>Show mapped Species on planet</button><button type="button" data-evolution-planet-hide ${!this.planetToken?'disabled':''}>Hide planet illustration</button>
   <button type="button" data-evolution-planet-focus ${!this.planetToken||this.planetSceneState!=='shown'||this.planetFocusToken?'disabled':''}>Focus planet illustration</button><button type="button" data-evolution-planet-release ${!this.planetFocusToken?'disabled':''}>Release focus</button>
   <p role="status">${escape(this.planetStatus)}</p></fieldset>`:'';
  return`<details data-annual-evolution-visual-root><summary>Illustrativ kilde / efterkommer · eksplicit sammenligning</summary><p>Kun dette eksakte inspicerede event ${escape(label(owner.row))}. Vælg original sidecar-JSON (højst 1 MiB) og komplet biologisk ZIP (reader højst 128 MiB), og review eksplicit. Begge originaler skal passe i det fælles 32 MiB-kilderegister; ingen udvidelse af grænsen.</p>
   <label>Original sammenligningssidecar<input type="file" accept=".json,application/json" data-annual-evolution-visual-file="sidecar"></label><p>${this.sidecar?`${this.sidecar.length} beholdte bytes <button type="button" data-annual-evolution-visual-original="sidecar">Download original sidecar</button>`:'Ingen sidecar valgt.'}</p>
   <label>Komplet original biologisk ZIP<input type="file" accept=".zip,application/zip" data-annual-evolution-visual-file="biological"></label><p>${this.biological?`${this.biological.length} beholdte bytes <button type="button" data-annual-evolution-visual-original="biological">Download original ZIP</button>`:'Ingen ZIP valgt.'}</p>
   <button type="button" data-annual-evolution-visual-review ${!this.sidecar||!this.biological||this.busy?'disabled':''}>Review eksakt sammenligning</button><button type="button" data-annual-evolution-visual-clear>Ryd sammenligning og kilder</button>
   <p role="status">${this.busy?'Genåbner aktuelle annual-, biologi-, event- og sammenligningsoriginaler…':this.error?`Afvist: ${escape(this.error)}`:receipt?'Præcise originalpins, fuld biologisk artifact-closure og komplet sidecar er genreviewet. Vælg en side eksplicit.':'Ingen sammenligning reviewet.'}</p>
   ${receipt?`<p>${escape(receipt.proposal.rationale)}</p>${side('source')}${side('descendant')}<p class="code">Sidecar SHA-256 ${receipt.sidecarSha256}<br>Biologisk ZIP SHA-256 ${receipt.zipSha256}<br>Event-original SHA-256 ${receipt.proposal.sources.event.sha256}</p>`:''}
   <p>${exact?'Atlas står på eventets præcise fulde ns-tid. Hvert Preview genreviewer alle originaler før den isolerede GLB-loader.':'Uden for eventets præcise tidspunkt vises kun deklarationer. Brug eventets seek-knap; ingen anden dato eller repræsentation vælges.'}</p><div data-annual-evolution-visual-host></div>${planet}
   <p>Én eksplicit valgt kilde sammenlignes; øvrige forældre sammenlægges ikke. Repræsentationer og individuelle subjects er illustrationer, ikke beboelse eller levetid ved eventet. Udseende etablerer ingen årsag, arv, kontinuitet, populationsoverførsel eller planettilstedeværelse. Annual-counts og huller ændres ikke; alle sidecar-verifikationsflag forbliver false.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.refreshUI=host.refresh;this.observer?.disconnect();this.observer=null;this.anchor=root.querySelector<HTMLDetailsElement>('[data-annual-evolution-visual-root]');if(!owner||!this.anchor)return;
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>{const next=host.getOwner();return panel.isConnected&&this.anchor===panel&&sameOwner(owner,next)&&sameOwner(this.owner,next)&&next?.dateNs===date;};
  for(const input of panel.querySelectorAll<HTMLInputElement>('[data-annual-evolution-visual-file]'))input.onchange=()=>{
   if(!current())return;const file=input.files?.[0],role=input.dataset.annualEvolutionVisualFile;input.value='';if(!file||role!=='sidecar'&&role!=='biological')return;
   this.retire();this.receipt=null;this.planetMapping=null;this.planetMappingCandidate=null;this.planetSide=null;const before=this.bytes(),old=this[role];if(!host.replaceCharge(before,before-(old?.length??0)))return;this[role]=null;const request=this.request;this.busy=true;host.refresh();
   const active=()=>request===this.request&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date&&!!this.anchor?.isConnected;
   void(async()=>{try{
    const cap=role==='sidecar'?EVOLUTION_VISUAL_SIDECAR_LIMIT:BIOLOGICAL_PACKAGE_LIMITS.archive;if(!file.size||file.size>cap||role==='biological'&&file.size<22)throw new TypeError('Originalen er tom eller overskrider readerens filgrænse.');
    if(!host.canReplace(this.bytes()+file.size))throw new TypeError('Originalerne passer ikke i det fælles 32 MiB-kilderegister.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!active())return;if(bytes.length!==file.size)throw new TypeError('Originalens længde ændrede sig.');
    if(!host.replaceCharge(this.bytes(),this.bytes()+bytes.length))throw new TypeError('Kilderegisteret har ikke længere plads.');this[role]=bytes;this.busy=false;host.refresh();
   }catch(error){if(active()){this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  const clear=panel.querySelector<HTMLButtonElement>('[data-annual-evolution-visual-clear]');if(clear)clear.onclick=()=>{if(current()){this.reset();host.refresh();}};
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-evolution-visual-original]'))button.onclick=()=>{if(!current())return;const role=button.dataset.annualEvolutionVisualOriginal,bytes=role==='sidecar'?this.sidecar:role==='biological'?this.biological:null;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer])),anchor=document.createElement('a');anchor.href=url;anchor.download=role==='sidecar'?'original-annual-evolution-visual.json':'original-annual-evolution-biological.zip';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  const run=(which:'source'|'descendant'|null)=>{
   if(!current()||!this.sidecar||!this.biological||which&&(!this.receipt||date!==BigInt(owner.row.instantNs)))return;
   this.retire();if(!which)this.receipt=null;const sidecar=this.sidecar,biological=this.biological,request=this.request;this.busy=true;host.refresh();
   const active=()=>request===this.request&&this.sidecar===sidecar&&this.biological===biological&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date&&!!this.anchor?.isConnected;
   void(async()=>{try{
    const review=await reviewAnnualEvolutionVisual(sidecar,biological,owner.annual,owner.biology,owner.events,owner.row,owner.context,active);if(!active())return;
    const kind=(side:'source'|'descendant')=>{const selected=review.proposal.comparison[side].representation;return review.biological.bundle.representations.find((row:JsonObject)=>row.id===selected.id&&row.revision===selected.revision)!.kind;};
    // The decoded bundle, ZIP entries and package live only in this invocation.
    this.receipt={proposal:review.proposal,sidecarSha256:review.sidecarSha256,zipSha256:review.biological.archiveSha256,kinds:{source:kind('source'),descendant:kind('descendant')}};this.busy=false;host.refresh();
    if(which&&active()&&host.getOwner()?.dateNs===BigInt(owner.row.instantNs)){const target=this.anchor?.querySelector<HTMLElement>('[data-annual-evolution-visual-host]');if(target){const candidate=evolutionVisualCandidate(review,which);this.preview.show(target,{representation:candidate.representation,bytes:candidate.bytes.slice()},()=>active()&&host.getOwner()?.dateNs===BigInt(owner.row.instantNs));}}
   }catch(error){if(active()){this.preview.dispose();this.receipt=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  const review=panel.querySelector<HTMLButtonElement>('[data-annual-evolution-visual-review]');if(review)review.onclick=()=>run(null);
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-evolution-visual-preview]')){const which=button.dataset.annualEvolutionVisualPreview;if(which==='source'||which==='descendant')button.onclick=()=>run(which);}
  const side=panel.querySelector<HTMLSelectElement>('[data-evolution-planet-side]');if(side)side.onchange=()=>{if(!current())return;this.retire();this.planetSide=side.value==='source'||side.value==='descendant'?side.value:null;this.planetMapping=null;this.planetMappingCandidate=null;this.planetStatus='Side choice changed; review the exact event mapping again.';host.refresh();};
  for(const input of panel.querySelectorAll<HTMLInputElement>('[data-evolution-planet-pose]'))input.onchange=()=>{
    if(!current())return;const key=input.dataset.evolutionPlanetPose as keyof AnnualSpeciesEvolutionPlanetPose,value=Number(input.value);
    if(!['latitudeDegrees','longitudeDegrees','headingDegrees','offsetM'].includes(key)||!Number.isFinite(value))return;
    this.retire();this.planetPose={...this.planetPose,[key]:value};this.planetMapping=null;this.planetMappingCandidate=null;this.planetStatus='Location changed; review the exact event mapping again.';host.refresh();
  };
  const author=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-author]');if(author)author.onclick=()=>{
    const selectedSide=this.planetSide,sidecar=this.sidecar,biological=this.biological,ownerNow=host.getOwner(),receiptNow=this.receipt;
    if(!current()||!author.isConnected||!receiptNow||!selectedSide||!sidecar||!biological||!ownerNow||ownerNow.view!=='planet'||ownerNow.dateNs!==BigInt(ownerNow.row.instantNs)||receiptNow.kinds[selectedSide]==='recipe-reference')return;
    this.retire();this.planetMapping=null;this.planetMappingCandidate=null;const request=this.request,pose={...this.planetPose},revision=++this.planetRevision;
    const active=()=>request===this.request&&sameOwner(ownerNow,host.getOwner())&&sameOwner(this.owner,host.getOwner())&&this.sidecar===sidecar&&this.biological===biological&&this.planetSide===selectedSide&&
      !!this.anchor?.isConnected&&ownerNow.view==='planet'&&ownerNow.dateNs===BigInt(ownerNow.row.instantNs);
    this.busy=true;this.planetStatus='Reopening annual, event, sidecar and biological originals before authoring the planet mapping.';host.refresh();
    void(async()=>{try{
      const mapping=await authorAnnualSpeciesEvolutionPlanetPresentation({sidecar,biologicalZip:biological,owner:ownerNow,side:selectedSide,pose,revision,current:active});
      if(!active())return;this.planetMapping=mapping;this.busy=false;this.planetStatus='Exact event, comparison and biological pins reviewed. Explicit Show is required to display it on the planet.';host.refresh();
    }catch(error){if(active()){this.busy=false;this.error=error instanceof Error?error.message:String(error);this.planetStatus=`Mapping rejected: ${this.error}`;host.refresh();}}
    })();
  };
  const mappingInput=panel.querySelector<HTMLInputElement>('[data-evolution-planet-mapping-file]');if(mappingInput)mappingInput.onchange=()=>{
    if(!current())return;const files=[...(mappingInput.files??[])],ownerNow=host.getOwner(),sidecar=this.sidecar,biological=this.biological,receiptNow=this.receipt;
    this.retire();this.planetMapping=null;this.planetMappingCandidate=null;mappingInput.value='';
    const request=this.request,active=()=>request===this.request&&sameOwner(ownerNow,host.getOwner())&&sameOwner(this.owner,host.getOwner())&&this.sidecar===sidecar&&this.biological===biological&&
      this.receipt===receiptNow&&!!this.anchor?.isConnected&&ownerNow?.view==='planet'&&ownerNow.dateNs===BigInt(ownerNow.row.instantNs);
    if(files.length!==1||!sidecar||!biological||!receiptNow||!ownerNow||ownerNow.dateNs!==BigInt(ownerNow.row.instantNs)){
      this.planetStatus=files.length?'Choose one mapping at the exact event instant after reviewing the comparison and loading both originals.':'Saved mapping selection cleared.';host.refresh();return;
    }
    const file=files[0]!;this.busy=true;this.error=null;this.planetStatus='Reading saved mapping JSON; exact-original review is still required.';host.refresh();
    void(async()=>{try{
      if(file.size<1||file.size>65536)throw new RangeError('Annual Species event mapping JSON must be 1 byte–64 KiB.');
      const bytes=new Uint8Array(await file.arrayBuffer());if(bytes.length!==file.size||bytes.length>65536)throw new TypeError('Saved mapping size changed while reading.');
      if(!active())return;const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
      this.planetMappingCandidate=validateAnnualSpeciesEvolutionPlanetPresentation(parseAtlasSettlementJson(text));this.busy=false;
      this.planetStatus='Saved mapping structure accepted. Press Review saved mapping to reopen and match the exact originals before Show.';host.refresh();
    }catch(error){if(!active())return;this.busy=false;this.error=error instanceof Error?error.message:String(error);this.planetStatus=`Saved mapping rejected: ${this.error}`;host.refresh();}})();
  };
  const reviewMapping=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-mapping-review]');if(reviewMapping)reviewMapping.onclick=()=>{
    const candidate=this.planetMappingCandidate,ownerNow=host.getOwner(),sidecar=this.sidecar,biological=this.biological,receiptNow=this.receipt;
    if(!current()||!reviewMapping.isConnected||!candidate||!ownerNow||!sidecar||!biological||!receiptNow||ownerNow.view!=='planet'||ownerNow.dateNs!==BigInt(ownerNow.row.instantNs))return;
    this.retire();this.planetMapping=null;const request=this.request,active=()=>request===this.request&&this.planetMappingCandidate===candidate&&sameOwner(ownerNow,host.getOwner())&&sameOwner(this.owner,host.getOwner())&&
      this.sidecar===sidecar&&this.biological===biological&&this.receipt===receiptNow&&!!this.anchor?.isConnected&&ownerNow.view==='planet'&&ownerNow.dateNs===BigInt(ownerNow.row.instantNs);
    this.busy=true;this.error=null;this.planetStatus='Reopening annual, event, comparison and biological originals against the saved mapping.';host.refresh();
    void(async()=>{try{
      const reviewed=await reviewAnnualSpeciesEvolutionPlanetPresentation(candidate,{sidecar,biologicalZip:biological,owner:ownerNow,current:active});
      if(!active())return;this.planetMapping=reviewed.mapping;this.planetSide=reviewed.mapping.selection.side;this.busy=false;
      this.planetStatus='Saved mapping matches the exact event, source bytes, selected side, representation and GLB. Press Show explicitly.';host.refresh();
    }catch(error){if(!active())return;this.busy=false;this.error=error instanceof Error?error.message:String(error);this.planetStatus=`Saved mapping review rejected: ${this.error}`;host.refresh();}})();
  };
  const show=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-show]');if(show)show.onclick=()=>{
    const ownerNow=host.getOwner();if(!current()||!show.isConnected||!ownerNow||ownerNow.view!=='planet'||ownerNow.dateNs!==BigInt(ownerNow.row.instantNs)||!this.planetMapping||!this.sidecar||!this.biological)return;
    host.onShow?.();this.planetToken=`annual-evolution-planet:${this.planetMapping.id}@${this.planetMapping.revision}:${++this.planetRevision}`;claimPlanetPresentationIntent(this.planetToken);this.planetFocusToken=null;this.planetSceneState='loading';this.planetStatus='Loading the exact event representation onto the authored body-fixed mapping.';host.refresh();
  };
  const hide=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-hide]');if(hide)hide.onclick=()=>{if(!current())return;retirePlanetPresentationIntent(this.planetToken);this.planetToken=null;this.planetFocusToken=null;this.planetStatus='Planet illustration hidden; Show again explicitly.';host.refresh();};
  const focus=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-focus]');if(focus)focus.onclick=()=>{if(!current()||!this.planetToken||this.planetStatus!=='shown'||this.planetFocusToken)return;this.planetFocusToken=`${this.planetToken}:focus:${++this.planetRevision}`;this.planetStatus='Planet camera focus requested.';host.refresh();};
  const release=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-release]');if(release)release.onclick=()=>{if(!current())return;this.planetFocusToken=null;this.planetStatus='Planet camera focus released.';host.refresh();};
  const download=panel.querySelector<HTMLButtonElement>('[data-evolution-planet-download]');if(download)download.onclick=()=>{if(!current()||!this.planetMapping)return;const url=URL.createObjectURL(new Blob([atlasSettlementCanonicalJson(this.planetMapping)],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download=`atlas-evolution-${this.planetMapping.event.id}-${this.planetMapping.selection.side}-r${this.planetMapping.revision}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);};
 }
 planetPresentation():AnnualEvolutionPlanetSceneRequest|null{
  const owner=this.owner,mapping=this.planetMapping,token=this.planetToken,sidecar=this.sidecar,biologicalZip=this.biological,anchor=this.anchor;
  if(token&&!ownsPlanetPresentationIntent(token)){this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetStatus='Another explicit Atlas illustration owns the shared planet scene; Show this mapping again to replace it.';return null;}
  if(!owner||owner.view!=='planet'||!mapping||!token||!sidecar||!biologicalZip||!anchor?.isConnected||!anchor.open||owner.dateNs!==BigInt(owner.row.instantNs)){
    if(this.planetToken){retirePlanetPresentationIntent(this.planetToken);this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetStatus='Event date or panel context changed; Show again at the exact event instant.';}
    return null;
  }
  const isCurrent=()=>ownsPlanetPresentationIntent(token)&&sameOwner(this.owner,owner)&&this.owner?.view==='planet'&&this.planetMapping===mapping&&this.planetToken===token&&this.sidecar===sidecar&&this.biological===biologicalZip&&
    !!this.anchor?.isConnected&&this.anchor.open&&owner.dateNs===BigInt(owner.row.instantNs);
  const focusToken=this.planetFocusToken,focusRequest=focusToken?Object.freeze({token:focusToken,isCurrent:()=>isCurrent()&&this.planetFocusToken===focusToken}):null;
  return Object.freeze({kind:'annual-species-evolution-planet' as const,token,mapping,sidecar,biologicalZip,owner,isCurrent,focusRequest});
 }
 ownsPlanetPresentationToken(token:string):boolean{return this.planetToken===token;}
 hidePlanetPresentation():void{if(this.planetToken){retirePlanetPresentationIntent(this.planetToken);this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetStatus='Planet illustration hidden; Show again explicitly.';}}
 reportPlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{
  if(this.planetToken!==token)return;const next=status==='shown'?'shown':message??status;if(this.planetSceneState===status&&this.planetStatus===next)return;this.planetSceneState=status;this.planetStatus=next;this.refreshUI();
 }
 reportPlanetFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void{
  if(this.planetToken!==token||this.planetFocusToken!==request)return;const next=`${available?'Focus available. ':''}${message}${active?' · camera focus active.':''}`;if(this.planetStatus===next)return;this.planetStatus=next;this.refreshUI();
 }
 retirePlanetFocus(token?:string,request?:string):void{
  if(token!==undefined&&(this.planetToken!==token||this.planetFocusToken!==request)||!this.planetFocusToken)return;
  this.planetFocusToken=null;this.planetStatus='Focus retired; explicitly focus again when available.';
 }
}
