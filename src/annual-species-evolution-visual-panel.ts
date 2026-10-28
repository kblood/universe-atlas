/** One shared annual event comparison workspace and isolated preview canvas. */
import {reviewAnnualEvolutionVisual} from './annual-species-evolution-visual.ts';
import {evolutionVisualCandidate,EVOLUTION_VISUAL_SIDECAR_LIMIT} from './species-evolution-visual-originals.ts';
import {BIOLOGICAL_PACKAGE_LIMITS} from './species-biological-package.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import type {AnnualSpeciesEvolutionAttachment,AnnualEvolutionRow} from './annual-species-evolution-import.ts';
import type {JsonObject} from './species-composition-sources.ts';
export type AnnualEvolutionVisualOwner={identity:object;annual:AnnualSpeciesAttachment;biology:AnnualSpeciesBiologyAttachment;events:AnnualSpeciesEvolutionAttachment;row:AnnualEvolutionRow;dateNs:bigint;context:AnnualSpeciesOwner};
type Host={getOwner:()=>AnnualEvolutionVisualOwner|null;refresh:()=>void;canReplace:(bytes:number)=>boolean;replaceCharge:(before:number,after:number)=>boolean};
const sameOwner=(a:AnnualEvolutionVisualOwner|null,b:AnnualEvolutionVisualOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&a.biology===b.biology&&a.events===b.events&&a.row===b.row;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const label=(ref:{id:string;revision:number})=>`${ref.id}@${ref.revision}`;
type Receipt={proposal:JsonObject;sidecarSha256:string;zipSha256:string;kinds:{source:string;descendant:string}};
export class AnnualSpeciesEvolutionVisualPanel{
 private owner:AnnualEvolutionVisualOwner|null=null;private sidecar:Uint8Array|null=null;private biological:Uint8Array|null=null;
 private receipt:Receipt|null=null;private request=0;private busy=false;private error:string|null=null;private anchor:HTMLElement|null=null;
 private preview=new SpeciesSpecimenPreview();private observer:MutationObserver|null=null;private charge:Host['replaceCharge']|null=null;
 private bytes():number{return(this.sidecar?.length??0)+(this.biological?.length??0);}
 get sourceBytes():number{return this.bytes();}
 /** Date/rerender retirement never holds or restores preview intent. */
 retire():void{++this.request;this.preview.dispose();this.busy=false;this.error=null;}
 reset():void{this.retire();const before=this.bytes();if(before)this.charge?.(before,0);this.sidecar=null;this.biological=null;this.receipt=null;this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;}
 private sync(owner:AnnualEvolutionVisualOwner|null):void{
  if(!sameOwner(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
 }
 html(owner:AnnualEvolutionVisualOwner|null):string{
  this.sync(owner);this.preview.dispose();if(!owner)return '';
  const receipt=this.receipt,exact=owner.dateNs===BigInt(owner.row.instantNs);
  const side=(which:'source'|'descendant')=>{if(!receipt)return '';const selection=receipt.proposal.comparison[which],recipe=receipt.kinds[which]==='recipe-reference';return`<p>${which==='source'?'Valgt kildelinje':'Efterkommer'}: ${escape(label(selection.species))}<br>Eksakt repræsentation: ${escape(label(selection.representation))}<br>Komplet subject: ${escape(selection.subject.kind)} · ${escape(label(selection.subject.ref))}${recipe?'<br>Kun opskriftsdeklaration; kan ikke eksekveres eller previewes.':''}</p>${exact?`<button type="button" data-annual-evolution-visual-preview="${which}" ${recipe||this.busy?'disabled':''}>Preview ${which==='source'?'valgt kilde':'efterkommer'}</button>`:''}`;};
  return`<details data-annual-evolution-visual-root><summary>Illustrativ kilde / efterkommer · eksplicit sammenligning</summary><p>Kun dette eksakte inspicerede event ${escape(label(owner.row))}. Vælg original sidecar-JSON (højst 1 MiB) og komplet biologisk ZIP (reader højst 128 MiB), og review eksplicit. Begge originaler skal passe i det fælles 32 MiB-kilderegister; ingen udvidelse af grænsen.</p>
   <label>Original sammenligningssidecar<input type="file" accept=".json,application/json" data-annual-evolution-visual-file="sidecar"></label><p>${this.sidecar?`${this.sidecar.length} beholdte bytes <button type="button" data-annual-evolution-visual-original="sidecar">Download original sidecar</button>`:'Ingen sidecar valgt.'}</p>
   <label>Komplet original biologisk ZIP<input type="file" accept=".zip,application/zip" data-annual-evolution-visual-file="biological"></label><p>${this.biological?`${this.biological.length} beholdte bytes <button type="button" data-annual-evolution-visual-original="biological">Download original ZIP</button>`:'Ingen ZIP valgt.'}</p>
   <button type="button" data-annual-evolution-visual-review ${!this.sidecar||!this.biological||this.busy?'disabled':''}>Review eksakt sammenligning</button><button type="button" data-annual-evolution-visual-clear>Ryd sammenligning og kilder</button>
   <p role="status">${this.busy?'Genåbner aktuelle annual-, biologi-, event- og sammenligningsoriginaler…':this.error?`Afvist: ${escape(this.error)}`:receipt?'Præcise originalpins, fuld biologisk artifact-closure og komplet sidecar er genreviewet. Vælg en side eksplicit.':'Ingen sammenligning reviewet.'}</p>
   ${receipt?`<p>${escape(receipt.proposal.rationale)}</p>${side('source')}${side('descendant')}<p class="code">Sidecar SHA-256 ${receipt.sidecarSha256}<br>Biologisk ZIP SHA-256 ${receipt.zipSha256}<br>Event-original SHA-256 ${receipt.proposal.sources.event.sha256}</p>`:''}
   <p>${exact?'Atlas står på eventets præcise fulde ns-tid. Hvert Preview genreviewer alle originaler før den isolerede GLB-loader.':'Uden for eventets præcise tidspunkt vises kun deklarationer. Brug eventets seek-knap; ingen anden dato eller repræsentation vælges.'}</p><div data-annual-evolution-visual-host></div>
   <p>Én eksplicit valgt kilde sammenlignes; øvrige forældre sammenlægges ikke. Repræsentationer og individuelle subjects er illustrationer, ikke beboelse eller levetid ved eventet. Udseende etablerer ingen årsag, arv, kontinuitet, populationsoverførsel eller planettilstedeværelse. Annual-counts og huller ændres ikke; alle sidecar-verifikationsflag forbliver false.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.observer?.disconnect();this.observer=null;this.anchor=root.querySelector<HTMLElement>('[data-annual-evolution-visual-root]');if(!owner||!this.anchor)return;
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>{const next=host.getOwner();return panel.isConnected&&this.anchor===panel&&sameOwner(owner,next)&&sameOwner(this.owner,next)&&next?.dateNs===date;};
  for(const input of panel.querySelectorAll<HTMLInputElement>('[data-annual-evolution-visual-file]'))input.onchange=()=>{
   if(!current())return;const file=input.files?.[0],role=input.dataset.annualEvolutionVisualFile;input.value='';if(!file||role!=='sidecar'&&role!=='biological')return;
   this.retire();this.receipt=null;const before=this.bytes(),old=this[role];if(!host.replaceCharge(before,before-(old?.length??0)))return;this[role]=null;const request=this.request;this.busy=true;host.refresh();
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
 }
}
