/** One selected annual event's direct-source ZIP, shared by both Atlas views. */
import {reviewAnnualEvolutionSource} from './annual-species-evolution-source.ts';
import {EVOLUTION_SOURCE_LIMITS,EVOLUTION_SOURCE_PATHS} from './species-evolution-source-bytes.ts';
import type {AtlasEvolutionSourceOriginals} from './species-evolution-source-originals.ts';
import type {AnnualEvolutionVisualOwner as AnnualEvolutionSourceOwner} from './annual-species-evolution-visual-panel.ts';
type Host={getOwner:()=>AnnualEvolutionSourceOwner|null;refresh:()=>void;canReplace:(bytes:number)=>boolean;replaceCharge:(before:number,after:number)=>boolean};
const sameOwner=(a:AnnualEvolutionSourceOwner|null,b:AnnualEvolutionSourceOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&a.biology===b.biology&&a.events===b.events&&a.row===b.row;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
export class AnnualSpeciesEvolutionSourcePanel{
 private owner:AnnualEvolutionSourceOwner|null=null;private attachment:AtlasEvolutionSourceOriginals|null=null;
 private request=0;private busy=false;private error:string|null=null;private anchor:HTMLElement|null=null;
 private observer:MutationObserver|null=null;private charge:Host['replaceCharge']|null=null;private urls=new Set<string>();
 private artifactPage=0;private locationPage=0;
 get sourceBytes():number{return this.attachment?.originalZip.length??0;}
 /** Date changes cancel pending work, while completed byte review stays inspectable. */
 retire():void{++this.request;this.busy=false;this.error=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();}
 private clearAttachment():void{this.retire();const before=this.sourceBytes;if(before)this.charge?.(before,0);this.attachment=null;this.artifactPage=0;this.locationPage=0;}
 reset():void{this.clearAttachment();this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;}
 private sync(owner:AnnualEvolutionSourceOwner|null):void{
  if(!sameOwner(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
 }
 html(owner:AnnualEvolutionSourceOwner|null):string{
  this.sync(owner);if(!owner)return '';const attachment=this.attachment;
  const pins=attachment?(attachment.receipt.sources as {role:string;path:string;sha256:string;byteLength:number}[]):[];
  const nav=(kind:'artifact'|'location',page:number,total:number)=>total>16?`<div class="mini-buttons"><button type="button" data-annual-evolution-source-page="${kind}" data-delta="-1" ${page===0?'disabled':''}>Forrige</button><span>Side ${page+1}/${Math.ceil(total/16)}</span><button type="button" data-annual-evolution-source-page="${kind}" data-delta="1" ${(page+1)*16>=total?'disabled':''}>Næste</button></div>`:'';
  return `<details data-annual-evolution-source-root><summary>Valgfrie direkte evidens- og inputbytes</summary>
   <p>Kun inspiceret event ${escape(owner.row.id)}@${owner.row.revision}, ${escape(owner.row.instantNs)} ns. Vælg én original Species Lab direct event source ZIP. ZIP-readerens grænse er 72 MiB; hele ZIP skal desuden passe i det fælles 32 MiB-kilderegister før indlæsning. Præcise bundle- og event-originaler kræves. Memory only.</p>
   <label>Original direct event source ZIP<input type="file" accept=".zip,application/zip" data-annual-evolution-source-file></label><button type="button" data-annual-evolution-source-clear>Ryd direkte kildebytes / afventende læsning</button>
   <p role="status" aria-live="polite">${this.busy?'Genreviewer annual-originaler, biologikilde, eksakt event og direkte kildebytes…':this.error?`Afvist: ${escape(this.error)}`:attachment?`Direkte byte- og lokationsreview bestået. ${attachment.originalZip.length} ZIP-bytes i fælles register; ${attachment.artifacts.length} direkte artifacts og ${attachment.receipt.locations.length} adresserede lokationer.`:'Ingen direkte kildebytes reviewet. Eventet er fortsat en separat forfattet deklaration.'}</p>
   ${attachment?`<p class="code">Eksakte inputpins efter uafhængigt re-review:<br>${pins.map(source=>`${escape(source.role)} · ${escape(source.path)} · ${source.byteLength} bytes · SHA-256 ${escape(source.sha256)}`).join('<br>')}</p>`:''}
   ${attachment?`<button type="button" data-annual-evolution-source-download="zip">Download eksakt original ZIP</button><button type="button" data-annual-evolution-source-download="${EVOLUTION_SOURCE_PATHS.receipt}">Download original review-JSON</button>
    <details><summary>Direkte artifacts · ${attachment.artifacts.length}</summary><ul>${attachment.artifacts.slice(this.artifactPage*16,(this.artifactPage+1)*16).map(item=>`<li><span class="code">${escape(item.sha256)}</span> · ${escape(item.format)} · ${item.byteLength} bytes · SHA-256 verificeret<br><button type="button" data-annual-evolution-source-download="${escape(item.path)}">Download originale artifact-bytes</button></li>`).join('')}</ul>${nav('artifact',this.artifactPage,attachment.artifacts.length)}</details>
    <details><summary>Deklarerede evidens- og inputlokationer · ${attachment.receipt.locations.length}</summary><ul>${attachment.receipt.locations.slice(this.locationPage*16,(this.locationPage+1)*16).map((item:{sha256:string;sourcePath:string})=>`<li><span class="code">${escape(item.sha256)}<br>${escape(item.sourcePath===''?'"" (whole byte stream)':JSON.stringify(item.sourcePath))}</span> · ${item.sourcePath===''?'Eksakt byte stream':'RFC 6901-lokation adresseret'}</li>`).join('')}</ul>${nav('location',this.locationPage,attachment.receipt.locations.length)}</details>`:''}
   <p>Review kontrollerer præcise originale bytes, SHA-256, eksplicit JSON/opaque-fortolkning og adresserbare lokationer. Importerede data eksekveres, hentes og previewes aldrig her. Bundle-artifact-closure, evidensens sandhed, autenticitet, rettigheder, årsag, arv, algoritme-replay, planettilstedeværelse og populationseffekt er ikke verificeret. Eventresultatets directEvidenceBytesVerified forbliver false. Annual-counts, huller og refinement ændres ikke.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.observer?.disconnect();this.observer=null;this.anchor=root.querySelector<HTMLElement>('[data-annual-evolution-source-root]');if(!owner||!this.anchor)return;
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>panel.isConnected&&this.anchor===panel&&sameOwner(owner,host.getOwner())&&sameOwner(this.owner,host.getOwner())&&host.getOwner()?.dateNs===date;
  const input=panel.querySelector<HTMLInputElement>('[data-annual-evolution-source-file]');if(input)input.onchange=()=>{
   if(!current())return;const files=Array.from(input.files??[]);input.value='';if(!files.length)return;
   // Failed replacement attempts also retire the previous original and charge.
   this.clearAttachment();const request=this.request;this.busy=true;host.refresh();
   const active=()=>request===this.request&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date&&!!this.anchor?.isConnected;
   void(async()=>{try{
    if(files.length!==1)throw new TypeError('Vælg præcis én direkte kilde-ZIP.');const file=files[0];
    if(file.size<22||file.size>EVOLUTION_SOURCE_LIMITS.archive)throw new TypeError('ZIP skal være 22 bytes–72 MiB.');
    if(!host.canReplace(file.size))throw new TypeError('ZIP passer ikke i det fælles 32 MiB-kilderegister.');
    // The reviewer calls this guard immediately before its only arrayBuffer().
    const reviewCurrent=()=>active()&&host.canReplace(file.size);
    const attachment=await reviewAnnualEvolutionSource(file,owner.annual,owner.biology,owner.events,owner.row,owner.context,reviewCurrent);if(!active())return;
    if(!host.replaceCharge(0,attachment.originalZip.length))throw new TypeError('Kilderegisteret har ikke længere plads.');
    this.attachment=attachment;this.busy=false;host.refresh();
   }catch(error){if(active()){this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  const clear=panel.querySelector<HTMLButtonElement>('[data-annual-evolution-source-clear]');if(clear)clear.onclick=()=>{if(current()){this.reset();host.refresh();}};
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-evolution-source-page]'))button.onclick=()=>{
   if(!current()||!this.attachment)return;const kind=button.dataset.annualEvolutionSourcePage,delta=Number(button.dataset.delta);if(delta!==1&&delta!==-1)return;
   if(kind==='artifact')this.artifactPage=Math.max(0,Math.min(Math.ceil(this.attachment.artifacts.length/16)-1,this.artifactPage+delta));
   if(kind==='location')this.locationPage=Math.max(0,Math.min(Math.ceil(this.attachment.receipt.locations.length/16)-1,this.locationPage+delta));host.refresh();
  };
  const attachment=this.attachment;
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-evolution-source-download]'))button.onclick=()=>{
   if(!current()||!attachment||this.attachment!==attachment)return;const path=button.dataset.annualEvolutionSourceDownload;
   const artifact=attachment.artifacts.find(item=>item.path===path),bytes=path==='zip'?attachment.originalZip:path===EVOLUTION_SOURCE_PATHS.receipt||artifact?attachment.originalEntries.get(path!):null;if(!bytes)return;
   let url:string|null=null,anchor:HTMLAnchorElement|null=null;try{
    for(const previous of this.urls)URL.revokeObjectURL(previous);this.urls.clear();
    url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/octet-stream'}));this.urls.add(url);anchor=document.createElement('a');anchor.href=url;anchor.download=path==='zip'?'original-annual-evolution-event-sources.zip':artifact?`${artifact.sha256}.bin`:'original-evolution-source-review.json';document.body.append(anchor);anchor.click();const retained=url;setTimeout(()=>{URL.revokeObjectURL(retained);this.urls.delete(retained);},1000);
   }catch(error){if(url){URL.revokeObjectURL(url);this.urls.delete(url);}this.error=error instanceof Error?error.message:String(error);host.refresh();}finally{anchor?.remove();}
  };
 }
}
