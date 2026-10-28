/** Optional later authored lineage context, owned only by exact annual sources. */
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {ANNUAL_SPECIES_LINEAGE_LIMITS,reviewAnnualSpeciesLineageContextReview,reviewAnnualSpeciesLineageSpecimen,type AnnualSpeciesLineageContext,type AnnualSpeciesLineageRepresentation,type AnnualSpeciesLineageSpecimen} from './annual-species-lineage-context.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualLineageContextOwner={identity:object;annual:AnnualSpeciesAttachment;context:AnnualSpeciesOwner;dateNs:bigint};
type Host={getOwner:()=>AnnualLineageContextOwner|null;refresh:()=>void;seek:(date:bigint)=>void;replaceCharge:(before:number,after:number)=>boolean};
type Originals={base:Uint8Array;extension:Uint8Array;event:Uint8Array};
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const sameOwner=(a:AnnualLineageContextOwner|null,b:AnnualLineageContextOwner|null):boolean=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&
 a.context.envelopeBytes===b.context.envelopeBytes&&a.context.annualBytes===b.context.annualBytes&&a.context.universeSeed===b.context.universeSeed&&a.context.bodyAddress===b.context.bodyAddress&&a.context.labBody===b.context.labBody;
const reference=(value:{id:string;revision:number})=>`${escape(value.id)}@${value.revision}`;
const subjectLabel=(choice:AnnualSpeciesLineageRepresentation):string=>{
 const subject=choice.subject,ref=`${subject.ref.id}@${subject.ref.revision}`;
 if(subject.kind==='species')return `subject.kind=species · ${ref}`;
 const identity=subject.identity;
 return `subject.kind=individual · ${subject.name} · ${ref} · identity.kind=representative · sampleKey=${identity.sampleKey} · algorithm=${identity.derivation.algorithm.id}@${identity.derivation.algorithm.version} · seed=${identity.derivation.seed}`;
};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(message);};
export class AnnualSpeciesLineageContextPanel{
 private owner:AnnualLineageContextOwner|null=null;private result:AnnualSpeciesLineageContext|null=null;private originals:Originals|null=null;
 private visualChoices:readonly AnnualSpeciesLineageRepresentation[]=[];
 private request=0;private busy=false;private specimenBusy=false;private error:string|null=null;private anchor:HTMLElement|null=null;private observer:MutationObserver|null=null;
 private charge:Host['replaceCharge']|null=null;private chargedBytes=0;private previewBytes=0;private urls=new Set<string>();private changePage=0;
 private representationKey='';private specimen:AnnualSpeciesLineageSpecimen|null=null;private specimenPreview=new SpeciesSpecimenPreview();
 private previewMount:{host:HTMLElement;specimen:AnnualSpeciesLineageSpecimen}|null=null;
 get sourceBytes():number{return this.chargedBytes;}
 private releaseSpecimen():void{
  this.specimenPreview.dispose();this.previewMount=null;this.specimen=null;
  const bytes=this.previewBytes;this.previewBytes=0;
  if(bytes){const before=this.chargedBytes;this.chargedBytes=Math.max(0,before-bytes);this.charge?.(before,this.chargedBytes);}
 }
 private release():void{this.specimenPreview.dispose();this.previewMount=null;this.specimen=null;const before=this.chargedBytes;this.chargedBytes=0;this.previewBytes=0;if(before)this.charge?.(before,0);}
 /** A date change cancels a pending reservation; completed context survives. */
 retire():void{++this.request;this.releaseSpecimen();if(this.busy){this.release();this.originals=null;this.result=null;}this.busy=false;this.specimenBusy=false;this.error=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();}
 private clear():void{++this.request;this.busy=false;this.specimenBusy=false;this.error=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();this.release();this.originals=null;this.result=null;this.visualChoices=[];this.representationKey='';this.changePage=0;}
 reset():void{
  this.clear();this.anchor?.querySelector('[data-annual-lineage-result]')?.replaceChildren();
  for(const input of this.anchor?.querySelectorAll<HTMLInputElement>('input')??[])input.value='';
  const status=this.anchor?.querySelector('[data-annual-lineage-status]');if(status)status.textContent='Lineage context blev ryddet. Review originalerne igen.';
  this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;
 }
 private sync(owner:AnnualLineageContextOwner|null):void{
  if(!sameOwner(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
 }
 html(owner:AnnualLineageContextOwner|null):string{
  this.sync(owner);if(!owner)return '';const result=this.result;
  const pin=(label:string,value:{sha256:string;byteLength:number})=>`<li>${escape(label)} · ${value.byteLength} bytes · <span class="code">${escape(value.sha256)}</span></li>`;
  const visualChoices=result?this.visualChoices:[],eventDate=result?.event.instantNs===owner.dateNs.toString(),selectedChoice=visualChoices.find(row=>`${row.id}@${row.revision}`===this.representationKey);
  return `<details data-annual-lineage-context-root><summary>Later authored lineage context · separat fra original count source</summary>
   <h5>Original count source</h5><p class="code">Uændret composition bundle SHA-256: ${escape(owner.annual.refinement.speciesSource.bundleSha256)}<br>Annual refinement SHA-256: ${escape(owner.annual.refinement.refinementSha256)}</p>
   <h5>Later authored lineage context</h5><p>Vælg eksplicit en komplet original base Species ZIP, én direct-parent extension ZIP og én authored event JSON. Indtast efterkommerens præcise ID/revision. Positivt tildelte anker-species udledes kun fra frisk review af de fire annual-originaler. Valgfrie biologi- og eventvedhæftninger kræves ikke. Originalerne beholdes kun i hukommelsen og skal passe i det fælles 32 MiB-register.</p>
   <label>Original base Species ZIP<input type="file" accept=".zip,application/zip" data-annual-lineage-file="base"></label>
   <label>Direct-parent extension ZIP<input type="file" accept=".zip,application/zip" data-annual-lineage-file="extension"></label>
   <label>Én original authored event JSON · højst 1 MiB<input type="file" accept=".json,application/json" data-annual-lineage-file="event"></label>
   <label>Efterkommerens eksakte species-ID<input type="text" data-annual-lineage-id></label><label>Efterkommerens revision<input type="number" min="1" step="1" data-annual-lineage-revision></label>
   <button type="button" data-annual-lineage-review>Review disse originaler</button><button type="button" data-annual-lineage-clear>Ryd lineage context / afventende læsning</button>
   <p role="status" aria-live="polite" data-annual-lineage-status>${this.busy?'Genreviewer annual-originaler, komplette ZIPs og det præcise authored event…':this.specimenBusy?'Genreviewer annual lineage og den valgte descendant-GLB…':this.error?`Afvist: ${escape(this.error)}`:result?`Frisk annual-review og separat lineage-byte-review bestået · ${this.sourceBytes} beholdte original-/preview-bytes i fælles register.`:'Ingen senere authored lineage context reviewet.'}</p>
   <div data-annual-lineage-result>${result?`<p class="code">Aktuel eksakt Atlas-dato: ${owner.dateNs} ns<br>Authored event-dato: ${escape(result.event.instantNs)} ns · ${owner.dateNs.toString()===result.event.instantNs?'samme præcise instant':'separat eventkontekst; gælder ikke automatisk den aktuelle dato'}</p>
    <p>Efterkommer: ${escape(result.descendant.name)} · ${reference(result.descendant)}<br>Authored interval [${escape(result.descendant.validFromNs)}, ${result.descendant.validUntilNs===null?'ubundet':escape(result.descendant.validUntilNs)}) ns<br>Event: ${reference(result.event)}</p>
    <p>Eksakte direct parents: ${result.descendant.parents.map(reference).join(', ')}<br>Snit med positivt tildelte anker-species: ${result.assignedParentSpecies.map(reference).join(', ')}</p>
    <button type="button" data-annual-lineage-seek>Gå eksplicit til eventets præcise instant</button>
    <h5>Illustrativ descendant-specimen ved eventets instant</h5>
    ${visualChoices.length?`<label>Vælg en exact descendant-species / repræsentant-GLB<select data-annual-lineage-representation ${this.busy||this.specimenBusy?'disabled':''}><option value="">Ingen repræsentation valgt</option>${visualChoices.map(row=>{const key=`${row.id}@${row.revision}`;return `<option value="${escape(key)}" ${this.representationKey===key?'selected':''}>${escape(row.name)} · ${escape(key)} · ${escape(subjectLabel(row))}</option>`;}).join('')}</select></label>
     ${selectedChoice?`<p class="code">Eksakt descendant species: ${reference(selectedChoice.species)}<br>${escape(subjectLabel(selectedChoice))}</p>`:''}
     ${selectedChoice?`<details><summary>Valgt descendant-GLB provenance · uverificeret</summary><p class="code">${escape(selectedChoice.provenance.kind)} · exporter ${escape(selectedChoice.provenance.exporter.id)}@${escape(selectedChoice.provenance.exporter.version)}<br>GLB ${escape(selectedChoice.provenance.glb.path)} · ${selectedChoice.provenance.glb.byteLength} bytes · SHA-256 ${escape(selectedChoice.provenance.glb.sha256)}<br>Credits-evidence: ${escape(JSON.stringify(selectedChoice.provenance.credits))}</p><p>Asset inventory coverage: ${escape(selectedChoice.provenance.assetInventory)} · ${selectedChoice.provenance.assetCount} asset records · ${selectedChoice.provenance.declaredLicenseCount} deklareret licens · ${selectedChoice.provenance.unresolvedLicenseCount} uafklaret licens. Claims er ikke et rettighedsreview. Hent den eksakte extension ZIP nedenfor for fuld per-asset provenance.</p></details>`:''}
     <button type="button" data-annual-lineage-preview ${!this.representationKey||!eventDate||this.busy||this.specimenBusy?'disabled':''}>Preview exact descendant ved event-tid</button>
     <p>${eventDate?'Atlas står på eventets præcise nanosekund.':'Preview kræver eksplicit navigation til eventets præcise instant.'} Hvert Preview genreviewer annual-originaler, lineage-pakker og event. Ingen count eller planettilstedeværelse følger af visningen.</p>
     <div data-annual-lineage-specimen-host></div>`:'<p>Ingen egnet descendant-GLB ved eventets instant: en direkte species-GLB eller en eksakt identity.kind=representative med samme species-revision kræves. Navngivne individer og intervaller uden for event-tiden giver ingen kandidat.</p>'}
    <p>En repræsentant skal pege på den eksakte descendant-revision; både species- og repræsentantens halvt åbne intervaller skal indeholde eventets nanosekund. Sample-key, algoritme og seed er authored metadata. Navngivne identity.kind=individual tilbydes ikke. En repræsentant er en illustration og tælles ikke som individ eller beboer.</p>
    <div class="mini-buttons"><button type="button" data-annual-lineage-download="base">Download original base ZIP</button><button type="button" data-annual-lineage-download="extension">Download original extension ZIP</button><button type="button" data-annual-lineage-download="event">Download original event JSON</button></div>
    <details><summary>Eksakte originale pins og parent provenance</summary><ul>${Object.entries(result.sources).map(([label,value])=>pin(label,value)+('path' in value?`<li class="code">${escape(value.path)}</li>`:'')).join('')}</ul></details>
    <p>Bevarede records: ${result.records.preservedSpecies} species, ${result.records.preservedIndividuals} individer, ${result.records.preservedRepresentations} repræsentationer. ${result.records.relocatedArtifactPaths} artifact-stier flyttet med identiske bytes. Tilføjet: én species, ${result.records.newIndividuals} individer og ${result.records.newRepresentations} repræsentationer.</p>
    <details><summary>Deklarerede fact-forskelle · ${result.event.changes.length}</summary><ul>${result.event.changes.slice(this.changePage*16,(this.changePage+1)*16).map(change=>`<li>${escape(change.id)} · ${escape(change.vocabulary.id)}@${escape(change.vocabulary.version)} · ${escape(change.property)} · enhed ${escape(change.unit??'ingen')}<br>${change.source?`${reference(change.source.species)} / ${escape(change.source.factId)}: ${escape(JSON.stringify(change.source.value))}`:'Ingen kilde-fact (deklareret tilføjelse)'} → ${reference(change.descendant.species)} / ${escape(change.descendant.factId)}: ${escape(JSON.stringify(change.descendant.value))}</li>`).join('')}</ul>${result.event.changes.length>16?`<div class="mini-buttons"><button type="button" data-annual-lineage-page="-1" ${this.changePage===0?'disabled':''}>Forrige</button><span>Side ${this.changePage+1}/${Math.ceil(result.event.changes.length/16)}</span><button type="button" data-annual-lineage-page="1" ${(this.changePage+1)*16>=result.event.changes.length?'disabled':''}>Næste</button></div>`:''}</details>`:''}
   </div><p>Lineage context fordeler ingen counts og ændrer ingen annual-originaler, biology-pin, eventvedhæftning eller planet-map-visualer. En valgt descendant-GLB åbnes kun i en isoleret statisk specimen-visning ved det præcise event-instant; den er ikke placeret på planeten og etablerer ingen artstilstedeværelse eller population. Review verificerer package-artifact-bytes og deklarerede facts/forældrerelationer. Det etablerer ingen arv, biologisk årsag, rettigheder, planettilstedeværelse, populationseffekt eller runtime-admission. Direkte event-evidensbytes er ikke reviewet.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.observer?.disconnect();this.observer=null;
  this.anchor=root.querySelector<HTMLElement>('[data-annual-lineage-context-root]');if(!owner||!this.anchor){this.reset();return;}
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>panel.isConnected&&this.anchor===panel&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date;
  // Editing a replacement retires an earlier result immediately, including invalid input.
  for(const input of panel.querySelectorAll<HTMLInputElement>('input'))input.onchange=()=>{if(current()){this.clear();panel.querySelector('[data-annual-lineage-result]')?.replaceChildren();const status=panel.querySelector('[data-annual-lineage-status]');if(status)status.textContent='Ingen senere authored lineage context reviewet. Review de valgte originaler eksplicit.';}};
  const review=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-review]');if(review)review.onclick=()=>{
   if(!current())return;
   const files={base:Array.from(panel.querySelector<HTMLInputElement>('[data-annual-lineage-file="base"]')?.files??[]),extension:Array.from(panel.querySelector<HTMLInputElement>('[data-annual-lineage-file="extension"]')?.files??[]),event:Array.from(panel.querySelector<HTMLInputElement>('[data-annual-lineage-file="event"]')?.files??[])},
    id=panel.querySelector<HTMLInputElement>('[data-annual-lineage-id]')?.value??'',revision=Number(panel.querySelector<HTMLInputElement>('[data-annual-lineage-revision]')?.value);
   for(const input of panel.querySelectorAll<HTMLInputElement>('input[type=file]'))input.value='';
   this.clear();const request=this.request;this.busy=true;host.refresh();
   const active=()=>request===this.request&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date&&!!this.anchor?.isConnected;
   const guard=()=>need(active(),'Lineage review request retired.');
   void(async()=>{try{
    need(Object.values(files).every(items=>items.length===1),'Vælg præcis én base ZIP, én extension ZIP og én event JSON.');
    need(id.length>0&&Number.isSafeInteger(revision)&&revision>=1,'Et eksplicit efterkommer-ID og en positiv heltalsrevision kræves.');
    const selected={base:files.base[0]!,extension:files.extension[0]!,event:files.event[0]!};
    need(selected.base.size>=22&&selected.extension.size>=22&&selected.event.size>0&&selected.event.size<=ANNUAL_SPECIES_LINEAGE_LIMITS.event,'Ugyldig ZIP/event-størrelse.');
    const total=selected.base.size+selected.extension.size+selected.event.size;
    need(total<=ANNUAL_SPECIES_LINEAGE_LIMITS.sourceBytes,'De tre originaler overskrider tilsammen 32 MiB.');
    guard();need(host.replaceCharge(0,total),'Originalerne passer ikke i det fælles 32 MiB-kilderegister.');this.chargedBytes=total;
    // Reserve before the first file read; every boundary rechecks both owner and charge.
    const budget=()=>{guard();need(host.replaceCharge(this.chargedBytes,this.chargedBytes),'Kilderegisteret har ikke længere plads.');};
    const originals={} as Originals;
    for(const role of ['base','extension','event'] as const){budget();const bytes=new Uint8Array(await selected[role].arrayBuffer());guard();need(bytes.length===selected[role].size,'Originalens byte-længde ændrede sig.');originals[role]=bytes;budget();}
    const fresh=await reviewAnnualSpeciesPopulationOriginals(owner.annual.originals,owner.context);budget();
    // Never accept caller-supplied assignment IDs or selected sample rows.
    const assignedSpecies=fresh.refinement.anchor.population.assignments.filter((row:JsonObject)=>BigInt(row.count)>0n).map((row:JsonObject)=>({id:row.species.id,revision:row.species.revision}));
    const reviewed=await reviewAnnualSpeciesLineageContextReview({expectedCompositionBundleSha256:fresh.refinement.speciesSource.bundleSha256,assignedSpecies,descendant:{id,revision},baseZipBytes:originals.base,extensionZipBytes:originals.extension,eventBytes:originals.event},active);budget();
    this.originals=originals;this.result=reviewed.context;this.visualChoices=reviewed.visualRepresentations;this.busy=false;host.refresh();
   }catch(error){if(active()){this.release();this.originals=null;this.result=null;this.visualChoices=[];this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}
   finally{if(request===this.request&&this.busy)this.retire();}})();
  };
  const clear=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-clear]');if(clear)clear.onclick=()=>{if(current()){this.clear();host.refresh();}};
  const result=this.result,originals=this.originals;
  const seek=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-seek]');if(seek)seek.onclick=()=>{if(current()&&result&&this.result===result)host.seek(BigInt(result.event.instantNs));};
  const representation=panel.querySelector<HTMLSelectElement>('[data-annual-lineage-representation]');if(representation)representation.onchange=()=>{
   if(!current())return;++this.request;this.specimenBusy=false;this.releaseSpecimen();this.representationKey=representation.value;this.error=null;host.refresh();
  };
  const preview=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-preview]');if(preview)preview.onclick=()=>{
   const selected=this.visualChoices.find(row=>`${row.id}@${row.revision}`===this.representationKey);
   if(!current()||!result||this.result!==result||!originals||!selected||owner.dateNs.toString()!==result.event.instantNs)return;
   this.releaseSpecimen();const request=++this.request;this.specimenBusy=true;this.error=null;host.refresh();
   const active=()=>request===this.request&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===owner.dateNs&&this.originals===originals&&this.result===result;
   void(async()=>{try{
    const annual=await reviewAnnualSpeciesPopulationOriginals(owner.annual.originals,owner.context);need(active(),'Annual owner changed during descendant preview review.');
    const assignedSpecies=annual.refinement.anchor.population.assignments.filter((row:JsonObject)=>BigInt(row.count)>0n).map((row:JsonObject)=>({id:row.species.id,revision:row.species.revision}));
    const candidate=await reviewAnnualSpeciesLineageSpecimen({expectedCompositionBundleSha256:annual.refinement.speciesSource.bundleSha256,assignedSpecies,
     descendant:{id:result.descendant.id,revision:result.descendant.revision},baseZipBytes:originals.base,extensionZipBytes:originals.extension,eventBytes:originals.event},{id:selected.id,revision:selected.revision},active);
    need(active()&&candidate.context.event.instantNs===owner.dateNs.toString(),'Descendant preview is available only at the exact reviewed event instant.');
    const before=this.chargedBytes,after=before+candidate.bytes.length;
    need(after<=ANNUAL_SPECIES_LINEAGE_LIMITS.sourceBytes&&host.replaceCharge(before,after),'Preview GLB does not fit in the shared 32 MiB registry.');
    this.chargedBytes=after;this.previewBytes=candidate.bytes.length;this.specimen=candidate;this.specimenBusy=false;host.refresh();
   }catch(error){if(active()){this.releaseSpecimen();this.specimenBusy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}
   finally{if(request===this.request&&this.specimenBusy){this.specimenBusy=false;host.refresh();}}})();
  };
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-lineage-page]'))button.onclick=()=>{if(!current()||!result||this.result!==result)return;const delta=Number(button.dataset.annualLineagePage);if(delta!==1&&delta!==-1)return;this.changePage=Math.max(0,Math.min(Math.ceil(result.event.changes.length/16)-1,this.changePage+delta));host.refresh();};
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-lineage-download]'))button.onclick=()=>{
   if(!current()||!originals||this.originals!==originals)return;const role=button.dataset.annualLineageDownload;if(role!=='base'&&role!=='extension'&&role!=='event')return;
   let url:string|null=null,anchor:HTMLAnchorElement|null=null;try{
    for(const previous of this.urls)URL.revokeObjectURL(previous);this.urls.clear();url=URL.createObjectURL(new Blob([originals[role].slice().buffer],{type:role==='event'?'application/json':'application/zip'}));this.urls.add(url);
    anchor=document.createElement('a');anchor.href=url;anchor.download=`original-lineage-${role}.${role==='event'?'json':'zip'}`;document.body.append(anchor);anchor.click();const retained=url;setTimeout(()=>{URL.revokeObjectURL(retained);this.urls.delete(retained);},30000);
   }catch(error){if(url){URL.revokeObjectURL(url);this.urls.delete(url);}this.error=error instanceof Error?error.message:String(error);host.refresh();}finally{anchor?.remove();}
  };
  const specimen=this.specimen,specimenHost=panel.querySelector<HTMLElement>('[data-annual-lineage-specimen-host]');
  if(specimen&&specimenHost&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===BigInt(specimen.context.event.instantNs)){
   if(this.previewMount?.host!==specimenHost||this.previewMount.specimen!==specimen){this.previewMount={host:specimenHost,specimen};
    this.specimenPreview.show(specimenHost,{representation:specimen.representation,bytes:specimen.bytes},()=>current()&&this.specimen===specimen&&owner.dateNs.toString()===specimen.context.event.instantNs);}
  }else if(this.previewMount){this.specimenPreview.dispose();this.previewMount=null;}
 }
}
