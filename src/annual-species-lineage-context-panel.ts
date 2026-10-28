/** Optional later authored lineage context, owned only by exact annual sources. */
import {reviewAnnualSpeciesPopulationOriginals,type AnnualSpeciesAttachment,type AnnualSpeciesOwner} from './annual-species-population-import.ts';
import {ANNUAL_SPECIES_LINEAGE_LIMITS,reviewAnnualSpeciesLineageContextReview,reviewAnnualSpeciesLineageSpecimen,type AnnualSpeciesLineageContext,type AnnualSpeciesLineageRepresentation,type AnnualSpeciesLineageSpecimen} from './annual-species-lineage-context.ts';
import {authorAnnualSpeciesLineagePlanetPresentation,reviewAnnualSpeciesLineagePlanetPresentation,validateAnnualSpeciesLineagePlanetPresentation,type AnnualSpeciesLineagePlanetPose,type AnnualSpeciesLineagePlanetPresentation} from './annual-species-lineage-planet-presentation.ts';
import {atlasSettlementCanonicalJson,parseAtlasSettlementJson} from './atlas-settlement-binding-json.ts';
import {claimPlanetPresentationIntent,ownsPlanetPresentationIntent,retirePlanetPresentationIntent} from './planet-presentation-intent.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualLineageContextOwner={identity:object;annual:AnnualSpeciesAttachment;context:AnnualSpeciesOwner;dateNs:bigint;view:'planet'|'universe'};
export type AnnualLineagePlanetSceneRequest=Readonly<{kind:'annual-species-lineage-planet';token:string;mapping:AnnualSpeciesLineagePlanetPresentation;
 annual:AnnualSpeciesAttachment;context:AnnualSpeciesOwner;baseZipBytes:Uint8Array;extensionZipBytes:Uint8Array;eventBytes:Uint8Array;dateNs:bigint;
 isCurrent:()=>boolean;focusRequest:Readonly<{token:string;isCurrent:()=>boolean}>|null}>;
type Host={getOwner:()=>AnnualLineageContextOwner|null;refresh:()=>void;seek:(date:bigint)=>void;replaceCharge:(before:number,after:number)=>boolean;onShow?:()=>void};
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
 private request=0;private busy=false;private specimenBusy=false;private planetBusy=false;private error:string|null=null;private anchor:HTMLDetailsElement|null=null;private observer:MutationObserver|null=null;
 private charge:Host['replaceCharge']|null=null;private chargedBytes=0;private previewBytes=0;private urls=new Set<string>();private changePage=0;
 private representationKey='';private specimen:AnnualSpeciesLineageSpecimen|null=null;private specimenPreview=new SpeciesSpecimenPreview();
 private previewMount:{host:HTMLElement;specimen:AnnualSpeciesLineageSpecimen}|null=null;
 private planetMapping:AnnualSpeciesLineagePlanetPresentation|null=null;private planetMappingCandidate:AnnualSpeciesLineagePlanetPresentation|null=null;
 private planetToken:string|null=null;private planetFocusToken:string|null=null;private planetRequest=0;private planetRevision=0;private planetSceneState:'loading'|'shown'|'rejected'|null=null;
 private planetPose:AnnualSpeciesLineagePlanetPose={latitudeDegrees:0,longitudeDegrees:0,headingDegrees:0,offsetM:1};private planetStatus='No lineage planet mapping authored.';private refreshUI:()=>void=()=>{};
 get sourceBytes():number{return this.chargedBytes;}
 private releaseSpecimen():void{
  this.specimenPreview.dispose();this.previewMount=null;this.specimen=null;
  const bytes=this.previewBytes;this.previewBytes=0;
  if(bytes){const before=this.chargedBytes;this.chargedBytes=Math.max(0,before-bytes);this.charge?.(before,this.chargedBytes);}
 }
 private release():void{this.specimenPreview.dispose();this.previewMount=null;this.specimen=null;const before=this.chargedBytes;this.chargedBytes=0;this.previewBytes=0;if(before)this.charge?.(before,0);}
 private retirePlanet():void{retirePlanetPresentationIntent(this.planetToken);++this.planetRequest;this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetBusy=false;}
 /** A date change cancels a pending reservation; completed context survives. */
 retire():void{++this.request;this.releaseSpecimen();this.retirePlanet();if(this.busy){this.release();this.originals=null;this.result=null;}this.busy=false;this.specimenBusy=false;this.planetBusy=false;this.error=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();}
 private clear():void{++this.request;this.busy=false;this.specimenBusy=false;this.planetBusy=false;this.error=null;this.retirePlanet();this.planetMapping=null;this.planetMappingCandidate=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();this.release();this.originals=null;this.result=null;this.visualChoices=[];this.representationKey='';this.changePage=0;}
 reset():void{
  this.clear();this.anchor?.querySelector('[data-annual-lineage-result]')?.replaceChildren();
  for(const input of this.anchor?.querySelectorAll<HTMLInputElement>('input')??[])input.value='';
  const status=this.anchor?.querySelector('[data-annual-lineage-status]');if(status)status.textContent='Lineage context blev ryddet. Review originalerne igen.';
  this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;
 }
 private sync(owner:AnnualLineageContextOwner|null):void{
  if(!sameOwner(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
  else if(this.owner!.view!==owner!.view){this.releaseSpecimen();this.retirePlanet();this.planetBusy=false;this.owner=owner;}
 }
 html(owner:AnnualLineageContextOwner|null):string{
  this.sync(owner);if(!owner)return '';const result=this.result;
  const pin=(label:string,value:{sha256:string;byteLength:number})=>`<li>${escape(label)} · ${value.byteLength} bytes · <span class="code">${escape(value.sha256)}</span></li>`;
  const visualChoices=result?this.visualChoices:[],eventDate=result?.event.instantNs===owner.dateNs.toString(),selectedChoice=visualChoices.find(row=>`${row.id}@${row.revision}`===this.representationKey);
  const lineagePlanet=result&&owner.view==='planet'&&selectedChoice?`<fieldset><legend>Descendant exact event → planet illustration</legend>
   <p>Dette er en Atlas-ejet placering, adskilt fra den oprindelige Civ composition bundle. Hver author/review/show åbner igen annual-originalerne, base- og extension-ZIP, event og valgt GLB. Placeringen gælder kun dette descendant-event og ændrer ikke annual counts.</p>
   ${([['latitudeDegrees','Latitude °',-90,90],['longitudeDegrees','Longitude °',-180,180],['headingDegrees','Heading °',-360,360],['offsetM','Offset fra referencesfære · m',0,1_000_000]] as const).map(([field,label,min,max])=>`<label>${label}<input type="number" min="${min}" max="${max}" step="any" data-annual-lineage-planet-pose="${field}" value="${this.planetPose[field]}" ${this.busy||this.specimenBusy||!eventDate?'disabled':''}></label>`).join('')}
   <p>Body-fixed axes: longitude 0° is +X at the equator and longitude +90° is +Z. Heading 0° points east along the local tangent; positive heading turns toward north. Offset is outward from the reference sphere, not terrain.</p>
   <button type="button" data-annual-lineage-planet-author ${!eventDate||this.busy||this.specimenBusy||this.planetBusy?'disabled':''}>Opret mapping fra koordinatkladde</button>
   <label>Indlæs gemt Atlas descendant-mapping JSON<input type="file" accept="application/json,.json" data-annual-lineage-planet-file ${!eventDate||this.busy||this.planetBusy?'disabled':''}></label>
   <button type="button" data-annual-lineage-planet-review ${!eventDate||this.busy||this.planetBusy||!this.planetMappingCandidate?'disabled':''}>Review gemt mapping</button>
   ${this.planetMapping?`<p class="code">Mapping ${escape(this.planetMapping.id)}@${this.planetMapping.revision} · descendant ${reference(this.planetMapping.descendant)} · event ${escape(this.planetMapping.context.eventInstantNs)} ns · GLB ${escape(this.planetMapping.selection.glb.sha256)}</p><details><summary>Eksakt body-fixed anker</summary><pre class="code">${escape(JSON.stringify(this.planetMapping.anchor,null,2))}</pre></details><button type="button" data-annual-lineage-planet-download>Download mapping JSON</button>`:''}
   <p>${this.planetMapping?'Koordinaterne er en separat kladde; de ændrer ikke den gemte mapping.':'Koordinaterne kræver frisk review af originalerne, før de bliver en mapping.'}</p>
   <button type="button" data-annual-lineage-planet-show ${!eventDate||!this.planetMapping||!this.originals?'disabled':''}>Show descendant on planet</button><button type="button" data-annual-lineage-planet-hide ${!this.planetToken?'disabled':''}>Hide planet illustration</button>
   <button type="button" data-annual-lineage-planet-focus ${!this.planetToken||this.planetSceneState!=='shown'||this.planetFocusToken?'disabled':''}>Focus descendant</button><button type="button" data-annual-lineage-planet-release ${!this.planetFocusToken?'disabled':''}>Release focus</button>
   <p role="status" data-annual-lineage-planet-status>${escape(this.planetStatus)}</p></fieldset>`:'';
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
     <div data-annual-lineage-specimen-host></div>${lineagePlanet}`:'<p>Ingen egnet descendant-GLB ved eventets instant: en direkte species-GLB eller en eksakt identity.kind=representative med samme species-revision kræves. Navngivne individer og intervaller uden for event-tiden giver ingen kandidat.</p>'}
    <p>En repræsentant skal pege på den eksakte descendant-revision; både species- og repræsentantens halvt åbne intervaller skal indeholde eventets nanosekund. Sample-key, algoritme og seed er authored metadata. Navngivne identity.kind=individual tilbydes ikke. En repræsentant er en illustration og tælles ikke som individ eller beboer.</p>
    <div class="mini-buttons"><button type="button" data-annual-lineage-download="base">Download original base ZIP</button><button type="button" data-annual-lineage-download="extension">Download original extension ZIP</button><button type="button" data-annual-lineage-download="event">Download original event JSON</button></div>
    <details><summary>Eksakte originale pins og parent provenance</summary><ul>${Object.entries(result.sources).map(([label,value])=>pin(label,value)+('path' in value?`<li class="code">${escape(value.path)}</li>`:'')).join('')}</ul></details>
    <p>Bevarede records: ${result.records.preservedSpecies} species, ${result.records.preservedIndividuals} individer, ${result.records.preservedRepresentations} repræsentationer. ${result.records.relocatedArtifactPaths} artifact-stier flyttet med identiske bytes. Tilføjet: én species, ${result.records.newIndividuals} individer og ${result.records.newRepresentations} repræsentationer.</p>
    <details><summary>Deklarerede fact-forskelle · ${result.event.changes.length}</summary><ul>${result.event.changes.slice(this.changePage*16,(this.changePage+1)*16).map(change=>`<li>${escape(change.id)} · ${escape(change.vocabulary.id)}@${escape(change.vocabulary.version)} · ${escape(change.property)} · enhed ${escape(change.unit??'ingen')}<br>${change.source?`${reference(change.source.species)} / ${escape(change.source.factId)}: ${escape(JSON.stringify(change.source.value))}`:'Ingen kilde-fact (deklareret tilføjelse)'} → ${reference(change.descendant.species)} / ${escape(change.descendant.factId)}: ${escape(JSON.stringify(change.descendant.value))}</li>`).join('')}</ul>${result.event.changes.length>16?`<div class="mini-buttons"><button type="button" data-annual-lineage-page="-1" ${this.changePage===0?'disabled':''}>Forrige</button><span>Side ${this.changePage+1}/${Math.ceil(result.event.changes.length/16)}</span><button type="button" data-annual-lineage-page="1" ${(this.changePage+1)*16>=result.event.changes.length?'disabled':''}>Næste</button></div>`:''}</details>`:''}
   </div><p>Lineage context fordeler ingen counts og ændrer ingen annual-originaler, biology-pin eller eventvedhæftning. Isoleret specimen-preview og planetplacering er separate handlinger; kun en særskilt Atlas mapping kan placere den valgte descendant ved eventets eksakte instant. Den etablerer ikke artstilstedeværelse, population, arv, biologisk årsag, rettigheder eller runtime-admission. Direkte event-evidensbytes er ikke reviewet.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.refreshUI=host.refresh;this.observer?.disconnect();this.observer=null;
  this.anchor=root.querySelector<HTMLDetailsElement>('[data-annual-lineage-context-root]');if(!owner||!this.anchor){this.reset();return;}
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  panel.ontoggle=()=>{
   if(this.anchor!==panel)return;
   if(!panel.open){this.releaseSpecimen();this.retirePlanet();this.planetStatus='Lineage panel closed; pending planet work and Show were retired. Reopen and review or Show explicitly.';}
   const status=panel.querySelector<HTMLElement>('[data-annual-lineage-planet-status]');if(status)status.textContent=this.planetStatus;
   const now=host.getOwner(),exact=!!now&&now.view==='planet'&&this.result?.event.instantNs===now.dateNs.toString(),locked=this.busy||this.planetBusy;
   const author=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-author]');if(author)author.disabled=!exact||locked||this.specimenBusy;
   const file=panel.querySelector<HTMLInputElement>('[data-annual-lineage-planet-file]');if(file)file.disabled=!exact||locked;
   const review=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-review]');if(review)review.disabled=!exact||locked||!this.planetMappingCandidate;
   const show=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-show]');if(show)show.disabled=!exact||!this.planetMapping||!this.originals;
   const hide=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-hide]');if(hide)hide.disabled=!this.planetToken;
   const focus=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-focus]');if(focus)focus.disabled=!this.planetToken||this.planetSceneState!=='shown'||!!this.planetFocusToken;
   const release=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-release]');if(release)release.disabled=!this.planetFocusToken;
  };
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>panel.isConnected&&this.anchor===panel&&sameOwner(owner,host.getOwner())&&host.getOwner()?.dateNs===date;
  // Editing a replacement retires an earlier result immediately, including invalid input.
  for(const input of panel.querySelectorAll<HTMLInputElement>('input[data-annual-lineage-file], input[data-annual-lineage-id], input[data-annual-lineage-revision]'))input.onchange=()=>{if(current()){this.clear();panel.querySelector('[data-annual-lineage-result]')?.replaceChildren();const status=panel.querySelector('[data-annual-lineage-status]');if(status)status.textContent='Ingen senere authored lineage context reviewet. Review de valgte originaler eksplicit.';}};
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
   if(!current())return;++this.request;this.specimenBusy=false;this.releaseSpecimen();this.retirePlanet();this.planetMapping=null;this.planetMappingCandidate=null;this.representationKey=representation.value;this.error=null;this.planetStatus='Descendant representation changed; review its planet mapping again.';host.refresh();
  };
  for(const input of panel.querySelectorAll<HTMLInputElement>('[data-annual-lineage-planet-pose]'))input.onchange=()=>{
   const key=input.dataset.annualLineagePlanetPose as keyof AnnualSpeciesLineagePlanetPose;
   if(!current()||!['latitudeDegrees','longitudeDegrees','headingDegrees','offsetM'].includes(key))return;
   const value=input.valueAsNumber;if(!Number.isFinite(value))return;this.retirePlanet();this.planetMapping=null;this.planetMappingCandidate=null;this.planetPose={...this.planetPose,[key]:value};
   this.planetStatus='Location changed; review the exact descendant event mapping again.';host.refresh();
  };
  const author=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-author]');if(author)author.onclick=()=>{
   const ownerNow=host.getOwner(),selected=this.visualChoices.find(row=>`${row.id}@${row.revision}`===this.representationKey),resultNow=this.result,originalsNow=this.originals;
   if(!current()||!author.isConnected||!ownerNow||ownerNow.view!=='planet'||!resultNow||!originalsNow||!selected||ownerNow.dateNs.toString()!==resultNow.event.instantNs)return;
   this.retirePlanet();this.releaseSpecimen();this.planetMapping=null;this.planetMappingCandidate=null;const request=++this.planetRequest,pose={...this.planetPose},revision=++this.planetRevision;
   const active=()=>request===this.planetRequest&&this.result===resultNow&&this.originals===originalsNow&&this.representationKey===`${selected.id}@${selected.revision}`&&sameOwner(ownerNow,host.getOwner())&&
    ownerNow.view==='planet'&&host.getOwner()?.view==='planet'&&ownerNow.dateNs.toString()===resultNow.event.instantNs&&!!this.anchor?.isConnected&&this.anchor.open;
   this.planetBusy=true;this.planetStatus='Reopening annual and lineage originals for the exact descendant event mapping.';host.refresh();
   void(async()=>{try{
    const mapping=await authorAnnualSpeciesLineagePlanetPresentation({annual:ownerNow.annual,context:ownerNow.context,baseZipBytes:originalsNow.base,extensionZipBytes:originalsNow.extension,eventBytes:originalsNow.event,dateNs:ownerNow.dateNs,current:active,
     descendant:{id:resultNow.descendant.id,revision:resultNow.descendant.revision},representation:{id:selected.id,revision:selected.revision},pose,revision});
    if(!active())return;this.planetMapping=mapping;this.planetBusy=false;this.planetStatus='Exact annual, lineage, event, descendant, representation and GLB pins reviewed. Press Show explicitly.';host.refresh();
   }catch(error){if(!active())return;this.planetBusy=false;this.planetStatus=`Planet mapping rejected: ${error instanceof Error?error.message:String(error)}`;host.refresh();}})();
  };
  const mappingFile=panel.querySelector<HTMLInputElement>('[data-annual-lineage-planet-file]');if(mappingFile)mappingFile.onchange=()=>{
   if(!current()||this.planetBusy)return;const file=mappingFile.files?.[0];mappingFile.value='';if(!file)return;this.retirePlanet();this.planetMapping=null;this.planetMappingCandidate=null;
   const request=++this.planetRequest,ownerNow=host.getOwner();this.planetBusy=true;this.planetStatus='Reading a bounded saved lineage mapping; source review is still required.';host.refresh();
   const active=()=>request===this.planetRequest&&sameOwner(ownerNow,host.getOwner())&&host.getOwner()?.view==='planet'&&this.result===result&&this.originals===originals&&!!this.anchor?.isConnected&&this.anchor.open;
   const originals=this.originals,result=this.result;
   void(async()=>{try{if(!active()||!ownerNow||ownerNow.view!=='planet'||ownerNow.dateNs.toString()!==result?.event.instantNs)throw new TypeError('Load a mapping only at its exact event instant in Planet view.');
    if(file.size<2||file.size>65536)throw new TypeError('Saved mapping JSON must be between 2 bytes and 64 KiB.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!active())return;if(bytes.length!==file.size)throw new TypeError('Mapping file length changed while reading.');
    const candidate=validateAnnualSpeciesLineagePlanetPresentation(parseAtlasSettlementJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
    if(!active())return;this.planetMappingCandidate=candidate;this.planetBusy=false;this.planetStatus='Saved mapping structure is valid; reopen the original annual and lineage sources before Show.';host.refresh();
   }catch(error){if(active()){this.planetBusy=false;this.planetStatus=`Saved mapping rejected: ${error instanceof Error?error.message:String(error)}`;host.refresh();}}})();
  };
  const reviewMapping=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-review]');if(reviewMapping)reviewMapping.onclick=()=>{
   const candidate=this.planetMappingCandidate,ownerNow=host.getOwner(),originalsNow=this.originals,resultNow=this.result;
   if(!current()||!reviewMapping.isConnected||!candidate||!ownerNow||ownerNow.view!=='planet'||!originalsNow||!resultNow||ownerNow.dateNs.toString()!==resultNow.event.instantNs)return;
   this.retirePlanet();this.planetMapping=null;const request=++this.planetRequest;this.planetBusy=true;this.planetStatus='Reopening exact annual, base, extension, event and selected GLB originals.';host.refresh();
   const active=()=>request===this.planetRequest&&this.planetMappingCandidate===candidate&&this.originals===originalsNow&&this.result===resultNow&&sameOwner(ownerNow,host.getOwner())&&ownerNow.view==='planet'&&host.getOwner()?.view==='planet'&&
    ownerNow.dateNs.toString()===resultNow.event.instantNs&&!!this.anchor?.isConnected&&this.anchor.open;
   void(async()=>{try{
    const reviewed=await reviewAnnualSpeciesLineagePlanetPresentation(candidate,{annual:ownerNow.annual,context:ownerNow.context,baseZipBytes:originalsNow.base,
     extensionZipBytes:originalsNow.extension,eventBytes:originalsNow.event,dateNs:ownerNow.dateNs,current:active});
    if(!active())return;this.planetMapping=reviewed.mapping;this.planetBusy=false;this.planetStatus='Saved mapping matches the exact annual, lineage, event, descendant, representation and GLB originals. Press Show explicitly.';host.refresh();
   }catch(error){if(!active())return;this.planetBusy=false;this.planetStatus=`Saved mapping review rejected: ${error instanceof Error?error.message:String(error)}`;host.refresh();}})();
  };
  const show=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-show]');if(show)show.onclick=()=>{
   const ownerNow=host.getOwner(),resultNow=this.result;if(!current()||!show.isConnected||!ownerNow||ownerNow.view!=='planet'||!this.planetMapping||!this.originals||!resultNow||ownerNow.dateNs.toString()!==resultNow.event.instantNs)return;
   host.onShow?.();this.releaseSpecimen();this.planetToken=`annual-lineage-planet:${this.planetMapping.id}@${this.planetMapping.revision}:${++this.planetRevision}`;claimPlanetPresentationIntent(this.planetToken);this.planetFocusToken=null;this.planetSceneState='loading';this.planetStatus='Loading the exact descendant GLB at its authored body-fixed location.';host.refresh();
  };
  const hide=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-hide]');if(hide)hide.onclick=()=>{if(!current())return;this.retirePlanet();this.planetStatus='Planet illustration hidden; Show again explicitly.';host.refresh();};
  const focus=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-focus]');if(focus)focus.onclick=()=>{if(!current()||!this.planetToken||this.planetSceneState!=='shown'||this.planetFocusToken)return;this.planetFocusToken=`${this.planetToken}:focus:${++this.planetRevision}`;this.planetStatus='Planet camera focus requested.';host.refresh();};
  const releaseFocus=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-release]');if(releaseFocus)releaseFocus.onclick=()=>{if(!current())return;this.planetFocusToken=null;this.planetStatus='Planet camera focus released.';host.refresh();};
  const download=panel.querySelector<HTMLButtonElement>('[data-annual-lineage-planet-download]');if(download)download.onclick=()=>{if(!current()||!this.planetMapping)return;const url=URL.createObjectURL(new Blob([atlasSettlementCanonicalJson(this.planetMapping)],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download=`atlas-lineage-${this.planetMapping.descendant.id}-r${this.planetMapping.revision}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),30_000);};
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
 planetPresentation():AnnualLineagePlanetSceneRequest|null{
  const owner=this.owner,mapping=this.planetMapping,token=this.planetToken,originals=this.originals,anchor=this.anchor,result=this.result,selected=this.visualChoices.find(row=>`${row.id}@${row.revision}`===this.representationKey);
  if(token&&!ownsPlanetPresentationIntent(token)){this.planetToken=null;this.planetFocusToken=null;this.planetSceneState=null;this.planetStatus='Another explicit Atlas illustration owns the shared planet scene; Show this mapping again to replace it.';return null;}
  if(!owner||owner.view!=='planet'||!mapping||!token||!originals||!result||!selected||!anchor?.isConnected||!anchor.open||owner.dateNs.toString()!==result.event.instantNs){
   if(this.planetToken){this.retirePlanet();this.planetStatus='Event date, view or panel changed; Show again at the exact event instant.';}return null;
  }
  const isCurrent=()=>ownsPlanetPresentationIntent(token)&&sameOwner(this.owner,owner)&&this.owner?.view==='planet'&&this.result===result&&this.planetMapping===mapping&&this.planetToken===token&&this.originals===originals&&
   this.representationKey===`${selected.id}@${selected.revision}`&&!!this.anchor?.isConnected&&this.anchor.open&&owner.dateNs.toString()===result.event.instantNs;
  const focusToken=this.planetFocusToken,focusRequest=focusToken?Object.freeze({token:focusToken,isCurrent:()=>isCurrent()&&this.planetFocusToken===focusToken}):null;
  return Object.freeze({kind:'annual-species-lineage-planet' as const,token,mapping,annual:owner.annual,context:owner.context,baseZipBytes:originals.base,
   extensionZipBytes:originals.extension,eventBytes:originals.event,dateNs:owner.dateNs,isCurrent,focusRequest});
 }
 ownsPlanetPresentationToken(token:string):boolean{return this.planetToken===token;}
 reportPlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{
  if(this.planetToken!==token)return;const next=status==='shown'?'shown':message??status;if(this.planetSceneState===status&&this.planetStatus===next)return;
  this.planetSceneState=status;this.planetStatus=next;this.refreshUI();
 }
 reportPlanetFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void{
  if(this.planetToken!==token||this.planetFocusToken!==request)return;const next=`${available?'Focus available. ':''}${message}${active?' · camera focus active.':''}`;
  if(this.planetStatus===next)return;this.planetStatus=next;this.refreshUI();
 }
 retirePlanetFocus(token?:string,request?:string):void{
  if(token!==undefined&&(this.planetToken!==token||this.planetFocusToken!==request)||!this.planetFocusToken)return;
  this.planetFocusToken=null;this.planetStatus='Focus retired; explicitly focus again when available.';
 }
 hidePlanetPresentation():void{if(this.planetToken){this.retirePlanet();this.planetStatus='Planet illustration hidden; Show again explicitly.';}}
}
