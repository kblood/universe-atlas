/** One shared annual sample ZIP and one isolated static specimen canvas. */
import {reviewAnnualSpeciesSpecimen,annualSpecimenCandidate,type AnnualSpecimenChoice} from './annual-species-specimen.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import type {AnnualSpeciesAttachment,AnnualSpeciesOwner} from './annual-species-population-import.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualSpecimenOwner={identity:object;annual:AnnualSpeciesAttachment;biology:object|null;events:object|null;row:JsonObject;dateNs:bigint;context:AnnualSpeciesOwner};
type Host={getOwner:()=>AnnualSpecimenOwner|null;refresh:()=>void;canReplace:(bytes:number)=>boolean;replaceCharge:(before:number,after:number)=>boolean};
const same=(a:AnnualSpecimenOwner|null,b:AnnualSpecimenOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.annual===b.annual&&a.biology===b.biology&&a.events===b.events&&a.row===b.row&&
 a.context.envelopeBytes===b.context.envelopeBytes&&a.context.annualBytes===b.context.annualBytes&&a.context.universeSeed===b.context.universeSeed&&a.context.bodyAddress===b.context.bodyAddress&&a.context.labBody===b.context.labBody;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const subjectLabel=(choice:AnnualSpecimenChoice):string=>{
 const subject=choice.subject,ref=`${subject.ref.id}@${subject.ref.revision}`;
 if(subject.kind==='species')return `subject.kind=species · ${ref}`;
 const identity=subject.identity;
 return `subject.kind=individual · ${subject.name} · ${ref} · identity.kind=representative · sampleKey=${identity.sampleKey} · algorithm=${identity.derivation.algorithm.id}@${identity.derivation.algorithm.version} · seed=${identity.derivation.seed}`;
};
type Receipt={archiveSha256:string;bundleSha256:string;choices:readonly AnnualSpecimenChoice[]};
export class AnnualSpeciesSpecimenPanel{
 private owner:AnnualSpecimenOwner|null=null;private original:Uint8Array|null=null;private receipt:Receipt|null=null;private selected:number|null=null;
 private request=0;private busy=false;private error:string|null=null;private anchor:HTMLElement|null=null;private charge:Host['replaceCharge']|null=null;
 private observer:MutationObserver|null=null;private preview=new SpeciesSpecimenPreview();
 get sourceBytes():number{return this.original?.length??0;}
 retire():void{++this.request;this.preview.dispose();this.busy=false;this.error=null;this.selected=null;}
 reset():void{this.retire();if(this.sourceBytes)this.charge?.(this.sourceBytes,0);this.original=null;this.receipt=null;this.owner=null;this.anchor=null;this.charge=null;this.observer?.disconnect();this.observer=null;}
 private sync(owner:AnnualSpecimenOwner|null):void{
  if(!same(this.owner,owner)){this.reset();this.owner=owner;}
  else if(this.owner!.dateNs!==owner!.dateNs){this.retire();this.owner=owner;}
 }
 html(owner:AnnualSpecimenOwner|null):string{
  this.sync(owner);this.preview.dispose();if(!owner)return '';
  const exact=owner.dateNs===BigInt(owner.row.effectiveNs),choices=this.receipt?.choices??[];
  return `<details data-annual-specimen-root ${this.original||this.busy||this.error?'open':''}><summary>Valgfri illustrativ specimen ved præcis annual-sample</summary>
   <p class="code">Inspiceret leveret sample: år ${owner.row.year} · ${escape(owner.row.effectiveNs)} ns<br>Aktuel Atlas-dato: ${owner.dateNs} ns</p>
   <label>Komplet original Species biologisk ZIP<input type="file" accept=".zip,application/zip" data-annual-specimen-file></label>
   <p>ZIP-originalen skal passe ved siden af alle øvrige originaler i det fælles 32 MiB-kilderegister. Dens originale bundle.json skal matche refinementets eksakte Species-pin. Ingen association-pakke er nødvendig.</p>
   <p role="status">${this.busy?'Genåbner de fire annual-originaler, den præcise sample og fuld ZIP artifact-closure…':this.error?`Afvist: ${escape(this.error)}`:this.receipt?`Eksakte originalpins og artifact-bytes reviewet · ${this.sourceBytes} beholdte ZIP-bytes.`:'Ingen biologisk ZIP reviewet.'}</p>
   ${this.receipt?`<p class="code">ZIP SHA-256 ${this.receipt.archiveSha256}<br>Original bundle.json SHA-256 ${this.receipt.bundleSha256}</p>
    ${choices.length?`<label>Vælg præcis repræsentation og subject eksplicit<select data-annual-specimen-choice ${this.busy?'disabled':''}><option value="" ${this.selected===null?'selected':''}>Ingen repræsentation valgt</option>${choices.map((choice,index)=>`<option value="${index}" ${this.selected===index?'selected':''}>${escape(choice.speciesName)} · ${escape(choice.species.id)}@${choice.species.revision} → ${escape(choice.name)} · ${escape(choice.id)}@${choice.revision} · ${escape(subjectLabel(choice))}</option>`).join('')}</select></label>`:'<p>Ingen egnede repræsentationer: ukendte partitionssamples, manglende GLB, navngivne individer eller species-/repræsentantintervaller uden for samplet giver ingen kandidat.</p>'}`:''}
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
  const input=panel.querySelector<HTMLInputElement>('[data-annual-specimen-file]');if(input)input.onchange=()=>{
   if(!current())return;const file=input.files?.[0];input.value='';if(!file)return;
   this.retire();if(this.sourceBytes)host.replaceCharge(this.sourceBytes,0);this.original=null;this.receipt=null;const request=this.request;this.busy=true;host.refresh();
   void(async()=>{try{
    if(file.size<22||file.size>32*1024*1024)throw new TypeError('Vælg en ZIP på 22 bytes–32 MiB, begrænset af det fælles kilderegister.');
    if(!host.canReplace(file.size))throw new TypeError('ZIP-originalen passer ikke i det fælles 32 MiB-kilderegister.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!active(request))return;if(bytes.length!==file.size)throw new TypeError('ZIP-originalens længde ændrede sig.');
    const review=await reviewAnnualSpeciesSpecimen(bytes,owner.annual,owner.row,owner.context,()=>active(request));if(!active(request))return;
    if(!host.replaceCharge(0,review.biological.byteLength))throw new TypeError('Kilderegisteret har ikke længere plads.');
    this.original=review.biological.originalBytes;this.receipt={archiveSha256:review.biological.archiveSha256,bundleSha256:review.biological.bundleSha256,choices:review.choices};this.busy=false;host.refresh();
   }catch(error){if(active(request)){this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
  const clear=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-clear]');if(clear)clear.onclick=()=>{if(current()){this.reset();host.refresh();}};
  const select=panel.querySelector<HTMLSelectElement>('[data-annual-specimen-choice]');if(select)select.onchange=()=>{
   if(!current())return;const value=select.value,index=Number(value);this.retire();if(value!==''&&Number.isInteger(index)&&this.receipt?.choices[index])this.selected=index;host.refresh();
  };
  const button=panel.querySelector<HTMLButtonElement>('[data-annual-specimen-preview]');if(button)button.onclick=()=>{
   const choice=this.selected===null?null:this.receipt?.choices[this.selected],original=this.original;
   if(!current()||!choice||!original||date!==BigInt(owner.row.effectiveNs))return;
   const selected=this.selected;this.retire();this.selected=selected;const request=this.request;this.busy=true;host.refresh();
   const live=()=>active(request)&&this.original===original&&this.selected===selected&&host.getOwner()?.dateNs===BigInt(owner.row.effectiveNs);
   void(async()=>{try{
    const review=await reviewAnnualSpeciesSpecimen(original,owner.annual,owner.row,owner.context,live);if(!live())return;
    const candidate=annualSpecimenCandidate(review,choice);this.busy=false;host.refresh();
    if(live()){const target=this.anchor?.querySelector<HTMLElement>('[data-annual-specimen-host]');if(target)this.preview.show(target,candidate,live);}
   }catch(error){if(live()){this.preview.dispose();this.busy=false;this.error=error instanceof Error?error.message:String(error);host.refresh();}}})();
  };
 }
}
