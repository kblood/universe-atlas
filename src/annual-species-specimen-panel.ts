/** Shared annual base/appearance originals and one isolated static specimen canvas. */
import type {AnnualSpecimenChoice} from './annual-species-specimen.ts';
import {reviewAnnualSpecimenSources,annualSpecimenSourceCandidate,type AnnualSpecimenSourcesReview,type AnnualSpecimenSourceChoice,type AnnualSpecimenAppendSelection} from './annual-species-specimen-append.ts';
import {discoverSpeciesRepresentationAppendCandidates,type SpeciesRepresentationAppendCandidate} from './species-representation-append.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualSpecimenOwner={identity:object;annual:AnnualSpeciesAttachment;biology:object|null;events:object|null;starterBiologicalBytes:Uint8Array|null;row:JsonObject;dateNs:bigint;speciesFilter:{id:string;revision:number}|null;context:AnnualSpeciesOwner};
type Host={getOwner:()=>AnnualSpecimenOwner|null;refresh:()=>void;canReplace:(bytes:number)=>boolean;replaceCharge:(before:number,after:number)=>boolean;clearSpeciesFilter:()=>void};
const sameBase=(a:AnnualSpecimenOwner|null,b:AnnualSpecimenOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&a.biology===b.biology&&a.events===b.events&&a.starterBiologicalBytes===b.starterBiologicalBytes&&a.row===b.row&&
 a.context.envelopeBytes===b.context.envelopeBytes&&a.context.annualBytes===b.context.annualBytes&&a.context.universeSeed===b.context.universeSeed&&a.context.bodyAddress===b.context.bodyAddress&&a.context.labBody===b.context.labBody;
const same=(a:AnnualSpecimenOwner|null,b:AnnualSpecimenOwner|null)=>sameBase(a,b)&&
 (a!.speciesFilter?.id??null)===(b!.speciesFilter?.id??null)&&(a!.speciesFilter?.revision??null)===(b!.speciesFilter?.revision??null);
const matchesSpeciesFilter=(choice:AnnualSpecimenChoice,filter:AnnualSpecimenOwner['speciesFilter'])=>
 !filter||(choice.species.id===filter.id&&choice.species.revision===filter.revision);
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const subjectLabel=(choice:AnnualSpecimenChoice):string=>{
 const subject=choice.subject,ref=`${subject.ref.id}@${subject.ref.revision}`;
 if(subject.kind==='species')return `subject.kind=species · ${ref}`;
 const identity=subject.identity;
 return `subject.kind=individual · ${subject.name} · ${ref} · identity.kind=representative · sampleKey=${identity.sampleKey} · algorithm=${identity.derivation.algorithm.id}@${identity.derivation.algorithm.version} · seed=${identity.derivation.seed}`;
};
type Receipt={archiveSha256:string;bundleSha256:string;choices:readonly AnnualSpecimenSourceChoice[];append:{archiveSha256:string;bundleSha256:string;recordSha256:string;glb:{sha256:string;byteLength:number}}|null};
const receiptOf=(review:AnnualSpecimenSourcesReview):Receipt=>({archiveSha256:review.base.biological.archiveSha256,bundleSha256:review.base.biological.bundleSha256,choices:review.choices,
 append:review.append?{archiveSha256:review.append.appearance.archiveSha256,bundleSha256:review.append.appearance.bundleSha256,recordSha256:review.append.recordSha256,glb:{...review.append.sourcePins.glb}}:null});
export class AnnualSpeciesSpecimenPanel{
 private owner:AnnualSpecimenOwner|null=null;private original:Uint8Array|null=null;private appearance:Uint8Array|null=null;private receipt:Receipt|null=null;private selected:number|null=null;
 private originalShared=false;
 private appendCandidates:readonly SpeciesRepresentationAppendCandidate[]=[];private appendCandidateIndex:number|null=null;
 private request=0;private busy=false;private error:string|null=null;private anchor:HTMLElement|null=null;private charge:Host['replaceCharge']|null=null;
 private observer:MutationObserver|null=null;private preview=new SpeciesSpecimenPreview();
 // A starter ZIP remains owned and charged by the parent registry entry.
 private get baseSourceBytes():number{return this.originalShared?0:(this.original?.length??0);}
 get sourceBytes():number{return this.baseSourceBytes+(this.appearance?.length??0);}
 retire():void{++this.request;this.preview.dispose();this.busy=false;this.error=null;this.selected=null;}
 reset():void{this.retire();if(this.sourceBytes)this.charge?.(this.sourceBytes,0);this.original=null;this.originalShared=false;this.appearance=null;this.receipt=null;this.appendCandidates=[];this.appendCandidateIndex=null;this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;}
 private appendSelection():AnnualSpecimenAppendSelection{
  const candidate=this.appendCandidateIndex===null?null:this.appendCandidates[this.appendCandidateIndex];
  if(!candidate)throw new TypeError('Vælg én eksplicit repræsentation og dens append-record fra appearance-ZIP’en.');
  return {representation:{...candidate.representation},appendRecordPath:candidate.appendRecordPath};
 }
 private sync(owner:AnnualSpecimenOwner|null):void{
  if(!sameBase(this.owner,owner)){this.reset();this.owner=owner;}
  else if(!same(this.owner,owner)){
   ++this.request;this.preview.dispose();this.busy=false;this.error=null;
   const choice=this.selected===null?null:this.receipt?.choices[this.selected]??null;
   if(owner!.speciesFilter&&choice&&(choice.species.id!==owner!.speciesFilter.id||choice.species.revision!==owner!.speciesFilter.revision))this.selected=null;
   this.owner=owner;
  }else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
 }
 html(owner:AnnualSpecimenOwner|null):string{
  this.sync(owner);this.preview.dispose();if(!owner)return '';
  const exact=owner.dateNs===BigInt(owner.row.effectiveNs),choices=this.receipt?.choices??[],eligible=choices.map((choice,index)=>({choice,index})).filter(({choice})=>matchesSpeciesFilter(choice,owner.speciesFilter)),
   selectedChoice=this.selected===null?null:eligible.find(item=>item.index===this.selected)?.choice??null;
  return `<details data-annual-specimen-root ${this.original||this.busy||this.error?'open':''}><summary>Valgfri illustrativ specimen ved præcis annual-sample</summary>
   <p class="code">Inspiceret leveret sample: år ${owner.row.year} · ${escape(owner.row.effectiveNs)} ns<br>Aktuel Atlas-dato: ${owner.dateNs} ns</p>
   ${owner.speciesFilter?`<p>Aktivt filter fra valgt Civ-cohort: ${escape(owner.speciesFilter.id)}@${owner.speciesFilter.revision}. Kun repræsentationer for denne eksakte revision vises.</p><button type="button" data-annual-specimen-clear-cohort-filter>Ryd cohort species-valg og filter</button><p>Handlingen skjuler også den lokale cohort-markør og dens forslag; de reviewede Species-ZIP-originaler bevares.</p>`:''}
   <label>Komplet original Species biologisk base-ZIP<input type="file" accept=".zip,application/zip" data-annual-specimen-file="base"></label>
   ${owner.starterBiologicalBytes?`<button type="button" data-annual-specimen-use-starter ${this.busy?'disabled':''}>Brug starterens beholdte Species-ZIP</button><p>Starterens ${owner.starterBiologicalBytes.length} ZIP-bytes tilhører denne import og er allerede talt i kilderegisteret. Brug dem her, og review den inspicerede sample eksplicit. Ryd her fjerner kun specimen-valget.</p>`:''}
   <p>${this.original?`${this.original.length} base-ZIP-bytes${this.originalShared?' delt med starteren uden ekstra kildecharge':''}.`:'Ingen base-ZIP valgt.'} Den originale bundle.json skal matche refinementets eksakte Species-pin. Ingen association-pakke er nødvendig.</p>
   ${this.original?'<button type="button" data-annual-specimen-download="base">Download valgte originale base-ZIP-bytes</button>':''}
   ${this.original?`<fieldset><legend>Valgfrit: én direkte appearance-append fra samme base</legend>
    <label>Komplet appearance-ZIP<input type="file" accept=".zip,application/zip" data-annual-specimen-file="appearance"></label>
    <p>${this.appearance?`${this.appearance.length} beholdte appearance-ZIP-bytes.`:'Ingen appearance-ZIP valgt.'} Begge ZIP-originaler skal samlet passe ved siden af alle øvrige originaler i det fælles 32 MiB-kilderegister.</p>
    <label>Vælg én direkte append fra ZIP’en<select data-annual-specimen-append-choice ${!this.appearance||this.busy?'disabled':''}><option value="">Ingen append valgt</option>${this.appendCandidates.map((candidate,index)=>`<option value="${index}" ${this.appendCandidateIndex===index?'selected':''}>${escape(candidate.name)} · ${escape(candidate.representation.id)}@${candidate.representation.revision} · ${escape(candidate.appendRecordPath)}</option>`).join('')}</select></label>
    ${this.appearance&&!this.appendCandidates.length?'<p>ZIP’en er indlæst, men ingen deklareret direkte append-record blev fundet.</p>':''}
    <button type="button" data-annual-specimen-clear-append ${!this.appearance&&!this.busy?'disabled':''}>Ryd appearance-append</button>
    ${this.appearance?'<button type="button" data-annual-specimen-download="appearance">Download valgte originale appearance-ZIP-bytes</button>':''}
    <p>Én direkte append skal bevare basebiologi, individer, tidligere repræsentationer og deres artifact-bytes. Vælg kandidaten eksplicit; Atlas genåbner begge ZIP’er og efterprøver ID, revision, record-sti og alle source-pins. Kæder og nye biologiske definitioner accepteres ikke. Civ beholder sit oprindelige bundle-pin.</p></fieldset>`:''}
   <button type="button" data-annual-specimen-review ${!this.original||this.busy?'disabled':''}>Review valgte originaler og append</button>
   <p role="status">${this.busy?'Indlæser ZIP eller genåbner annual-originaler og den præcise sample…':this.error?`Afvist: ${escape(this.error)}`:this.receipt?`Eksakte originalpins og artifact-bytes reviewet · ${(this.original?.length??0)+(this.appearance?.length??0)} ZIP-bytes · ${this.sourceBytes} ekstra kildebytes i specimen-workspace.`:'Ingen aktuelle originaler reviewet.'}</p>
   ${this.receipt?`<p class="code">ZIP SHA-256 ${this.receipt.archiveSha256}<br>Original bundle.json SHA-256 ${this.receipt.bundleSha256}</p>
    ${this.receipt.append?`<p class="code">Appearance ZIP SHA-256 ${this.receipt.append.archiveSha256}<br>Appearance bundle.json SHA-256 ${this.receipt.append.bundleSha256}<br>Append-record SHA-256 ${this.receipt.append.recordSha256}<br>Append GLB SHA-256 ${this.receipt.append.glb.sha256} · ${this.receipt.append.glb.byteLength} bytes</p>`:''}
    ${eligible.length?`<label>Vælg præcis repræsentation og subject eksplicit<select data-annual-specimen-choice ${this.busy?'disabled':''}><option value="" ${this.selected===null||!selectedChoice?'selected':''}>Ingen repræsentation valgt</option>${eligible.map(({choice,index})=>`<option value="${index}" ${this.selected===index?'selected':''}>${choice.source==='append'?'Direkte append':'Original base'} · ${escape(choice.speciesName)} · ${escape(choice.species.id)}@${choice.species.revision} → ${escape(choice.name)} · ${escape(choice.id)}@${choice.revision} · ${escape(subjectLabel(choice))}</option>`).join('')}</select></label>`:owner.speciesFilter?`<p>Ingen repræsentation for den valgte cohort-species ${escape(owner.speciesFilter.id)}@${owner.speciesFilter.revision} opfylder samplets krav.</p>`:'<p>Ingen egnede repræsentationer: ukendte partitionssamples, manglende GLB, navngivne individer eller species-/repræsentantintervaller uden for samplet giver ingen kandidat.'}`:''}
   ${selectedChoice?`<details><summary>Valgt GLB og provenance-deklarationer · uverificeret</summary><p class="code">${escape(selectedChoice.provenance.kind)} · exporter ${escape(selectedChoice.provenance.exporter.id)}@${escape(selectedChoice.provenance.exporter.version)}<br>GLB ${escape(selectedChoice.provenance.glb.path)} · ${selectedChoice.provenance.glb.byteLength} bytes · SHA-256 ${escape(selectedChoice.provenance.glb.sha256)}<br>Credits-evidence: ${escape(JSON.stringify(selectedChoice.provenance.credits))}</p><p>Asset inventory coverage: ${escape(selectedChoice.provenance.assetInventory)} · ${selectedChoice.provenance.assetCount} asset records · ${selectedChoice.provenance.declaredLicenseCount} deklareret licens · ${selectedChoice.provenance.unresolvedLicenseCount} uafklaret licens. Disse er kildeclaims, ikke rettighedsreview. Download ZIP-originalerne ovenfor for at inspicere alle per-asset provenance- og licensfelter.</p></details>`:''}
   <button type="button" data-annual-specimen-preview ${!exact||this.selected===null||this.busy?'disabled':''}>Preview eksplicit valgt specimen</button>
   <button type="button" data-annual-specimen-clear ${!this.original&&!this.busy&&!this.error?'disabled':''}>Ryd specimen-ZIP / afventende læsning</button>
   <p>${exact?'Atlas står på den inspicerede samples præcise fulde ns-tid. Hvert Preview genreviewer alle originaler.':'Preview kræver den inspicerede samples præcise fulde ns-tid. Brug annual-samplets eksisterende datoknap.'}</p>
   <div data-annual-specimen-host></div>
   <p>Direkte species-subjects skal matche en eksakt tildelt revision og dens deklarerede interval ved den inspicerede sample. Et individual-subject tilbydes kun med identity.kind=representative: den eksakte individuelle revision skal pege på samme eksakte tildelte species-revision, og både species- og repræsentantens halvt åbne intervaller skal indeholde samplet. Repræsentanten er en illustration, tælles ikke individuelt og udledes ikke at være beboer. Navngivne identiteter med identity.kind=individual udelades, fordi annual arts-counts ikke identificerer individer. Opskrifter eksekveres ikke. En repræsentation er aldrig selv optalt. Statisk authored pose; ingen animation, planettilstedeværelse, biologisk sandhed, kontinuitet, rettigheder eller populationseffekt etableres. Counts, ukendte samples, huller og refinementets false/unknown-felter ændres ikke.</p></details>`;
 }
 bind(root:HTMLElement,host:Host):void{
  const owner=host.getOwner();this.sync(owner);this.observer?.disconnect();this.observer=null;this.anchor=root.querySelector<HTMLElement>('[data-annual-specimen-root]');if(!owner||!this.anchor)return;
  this.charge=host.replaceCharge;const panel=this.anchor,date=owner.dateNs;
  this.observer=new MutationObserver(()=>{if(this.anchor===panel&&!panel.isConnected)this.reset();});this.observer.observe(document.documentElement,{childList:true,subtree:true});
  const current=()=>{const next=host.getOwner();return panel.isConnected&&this.anchor===panel&&same(owner,next)&&same(this.owner,next)&&next?.dateNs===date;};
  const active=(request:number)=>request===this.request&&same(owner,host.getOwner())&&same(this.owner,host.getOwner())&&host.getOwner()?.dateNs===date&&!!this.anchor?.isConnected;
  const clearFilter=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-clear-cohort-filter]');if(clearFilter)clearFilter.onclick=()=>{if(current()&&owner.speciesFilter)host.clearSpeciesFilter();};
  const useStarter=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-use-starter]');if(useStarter)useStarter.onclick=()=>{
   if(!current()||this.busy||!owner.starterBiologicalBytes)return;
   const before=this.sourceBytes;if(!host.replaceCharge(before,0))return;
   this.retire();this.receipt=null;this.original=owner.starterBiologicalBytes;this.originalShared=true;this.appearance=null;
   this.appendCandidates=[];this.appendCandidateIndex=null;host.refresh();
  };
  for(const input of panel.querySelectorAll<HTMLInputElement>('[data-annual-specimen-file]'))input.onchange=()=>{
   if(!current())return;const file=input.files?.[0],role=input.dataset.annualSpecimenFile;input.value='';if(!file||role!=='base'&&role!=='appearance'||role==='appearance'&&!this.original)return;
   this.retire();this.receipt=null;
   const before=this.sourceBytes,after=role==='base'?0:this.baseSourceBytes;
   if(!host.replaceCharge(before,after))return;
   this.appearance=null;this.appendCandidates=[];this.appendCandidateIndex=null;if(role==='base'){this.original=null;this.originalShared=false;}
   const request=this.request;this.busy=true;host.refresh();
   void(async()=>{try{
    if(file.size<22||file.size>32*1024*1024)throw new TypeError('Vælg en ZIP på 22 bytes–32 MiB, begrænset af det fælles kilderegister.');
    if(this.sourceBytes+file.size>32*1024*1024||!host.canReplace(this.sourceBytes+file.size))throw new TypeError('ZIP-originalerne passer ikke i det fælles 32 MiB-kilderegister.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!active(request))return;if(bytes.length!==file.size)throw new TypeError('ZIP-originalens længde ændrede sig.');
    if(role==='base'){
     const review=await reviewAnnualSpecimenSources(bytes,null,owner.annual,owner.row,owner.context,()=>active(request));if(!active(request))return;
     if(!host.replaceCharge(0,review.base.biological.byteLength))throw new TypeError('Kilderegisteret har ikke længere plads.');
     this.original=review.base.biological.originalBytes;this.receipt=receiptOf(review);
    }else{
     const candidates=await discoverSpeciesRepresentationAppendCandidates(bytes,()=>active(request));if(!active(request))return;
     if(!candidates.length)throw new TypeError('Appearance-ZIP’en indeholder ingen genkendelig direkte Species representation append.');
     if(!host.replaceCharge(this.sourceBytes,this.sourceBytes+bytes.length))throw new TypeError('Kilderegisteret har ikke længere plads.');
     this.appearance=bytes;this.appendCandidates=candidates;this.appendCandidateIndex=null;
    }
    this.busy=false;host.refresh();
   }catch(error){if(active(request)){this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-annual-specimen-download]'))button.onclick=()=>{
   if(!button.isConnected||!current())return;const role=button.dataset.annualSpecimenDownload,bytes=role==='base'?this.original:role==='appearance'?this.appearance:null;if(!bytes)return;
   let url:string|null=null,anchor:HTMLAnchorElement|null=null;try{
    url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/zip'}));anchor=document.createElement('a');anchor.href=url;
    anchor.download=role==='base'?'biological-species-package.zip':'species-appearance-append.zip';document.body.append(anchor);anchor.click();const retained=url;
    setTimeout(()=>URL.revokeObjectURL(retained),30000);
   }catch(error){if(url)URL.revokeObjectURL(url);this.error=error instanceof Error?error.message:String(error);host.refresh();}finally{anchor?.remove();}
  };
  const appendChoice=panel.querySelector<HTMLSelectElement>('[data-annual-specimen-append-choice]');if(appendChoice)appendChoice.onchange=()=>{
   if(!current())return;const value=appendChoice.value,index=Number(value);this.retire();this.receipt=null;
   this.appendCandidateIndex=value!==''&&Number.isInteger(index)&&this.appendCandidates[index]?index:null;
   // Keep the chosen append option visible while retiring dependent preview UI.
   const select=panel.querySelector<HTMLSelectElement>('[data-annual-specimen-choice]');if(select){select.value='';select.disabled=true;}
   const preview=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-preview]');if(preview)preview.disabled=true;
   const status=panel.querySelector<HTMLElement>('[role="status"]');if(status)status.textContent='Append-valget er ændret. Review originalerne igen.';
   const review=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-review]');if(review)review.disabled=!this.original;
  };
  const clear=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-clear]');if(clear)clear.onclick=()=>{if(current()){this.reset();host.refresh();}};
  const clearAppend=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-clear-append]');if(clearAppend)clearAppend.onclick=()=>{
   if(!current())return;this.retire();this.receipt=null;const before=this.sourceBytes;if(!host.replaceCharge(before,this.baseSourceBytes))return;
   this.appearance=null;this.appendCandidates=[];this.appendCandidateIndex=null;host.refresh();
  };
  const select=panel.querySelector<HTMLSelectElement>('[data-annual-specimen-choice]');if(select)select.onchange=()=>{
   if(!current())return;const value=select.value,index=Number(value),choice=value!==''&&Number.isInteger(index)?this.receipt?.choices[index]??null:null;
   if(value!==''&&(!choice||!matchesSpeciesFilter(choice,owner.speciesFilter))){this.retire();this.error='Valgt repræsentation matcher ikke den eksakte Civ cohort-species revision.';host.refresh();return;}
   this.retire();if(choice)this.selected=index;host.refresh();
  };
  const run=(preview:boolean)=>{
   const choice=this.selected===null?null:this.receipt?.choices[this.selected],original=this.original,appearance=this.appearance;
   if(!current())return;
   if(choice&&!matchesSpeciesFilter(choice,owner.speciesFilter)){this.retire();this.error='Valgt repræsentation matcher ikke den eksakte Civ cohort-species revision.';host.refresh();return;}
   if(!original||preview&&(!choice||date!==BigInt(owner.row.effectiveNs)))return;
   let selection:AnnualSpecimenAppendSelection|null=null;
   try{if(appearance)selection=this.appendSelection();}catch(error){this.retire();this.receipt=null;this.error=error instanceof Error?error.message:String(error);host.refresh();return;}
   const selected=preview?this.selected:null;this.retire();this.selected=selected;if(!preview)this.receipt=null;const request=this.request;this.busy=true;host.refresh();
   const live=()=>active(request)&&this.original===original&&this.appearance===appearance&&this.selected===selected&&(!preview||host.getOwner()?.dateNs===BigInt(owner.row.effectiveNs));
   void(async()=>{try{
    const review=await reviewAnnualSpecimenSources(original,appearance?{bytes:appearance,selection:selection!}:null,owner.annual,owner.row,owner.context,live);if(!live())return;
    const candidate=preview?annualSpecimenSourceCandidate(review,choice!):null;this.receipt=receiptOf(review);this.busy=false;host.refresh();
    if(candidate&&live()){const target=this.anchor?.querySelector<HTMLElement>('[data-annual-specimen-host]');if(target)this.preview.show(target,candidate,live);}
   }catch(error){if(live()){this.preview.dispose();this.receipt=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  const review=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-review]');if(review)review.onclick=()=>run(false);
  const button=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-preview]');if(button)button.onclick=()=>run(true);
 }
}
