/** Isolated authored membership attachment. The observation registry owns bytes;
 * reviews belong to exact source identities and never control illustration. */
import {decodeAtlasSettlementIndividualMembership,reviewAtlasSettlementIndividualMembership,ATLAS_MEMBERSHIP_MAX_BYTES,
  type AtlasMembershipTransport,type AtlasSettlementIndividualMembershipReview} from './atlas-settlement-individual-membership.ts';
import type {SettlementSpeciesIllustrationOwner} from './atlas-settlement-species-presentation-panel.ts';

export type RetainedSettlementIndividualMembership={transport:AtlasMembershipTransport;selection:string;
  review:AtlasSettlementIndividualMembershipReview|null;reviewOwner:SettlementIndividualMembershipOwner|null};
export type SettlementIndividualMembershipOwner=Omit<SettlementSpeciesIllustrationOwner,'attachment'>&{attachment:RetainedSettlementIndividualMembership|null};
type Host={getOwner:()=>SettlementIndividualMembershipOwner|null;current:()=>boolean;refresh:()=>void;
  canReplace:(owner:SettlementIndividualMembershipOwner,bytes:number)=>boolean;
  replace:(owner:SettlementIndividualMembershipOwner,attachment:RetainedSettlementIndividualMembership|null)=>boolean};
export const retainedIndividualMembershipBytes=(value:RetainedSettlementIndividualMembership|null)=>value?.transport.originalBytes.length??0;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const sameOwner=(a:SettlementIndividualMembershipOwner|null,b:SettlementIndividualMembershipOwner|null)=>!!a&&!!b&&
  a.identity===b.identity&&a.linkIdentity===b.linkIdentity&&a.compositionIdentity===b.compositionIdentity&&
  a.bindingIdentity===b.bindingIdentity&&a.allocationIdentity===b.allocationIdentity&&a.contextKey===b.contextKey;
export class AtlasSettlementIndividualMembershipWorkspace {
  private request=0;private busy=false;private error:string|null=null;private root:HTMLElement|null=null;
  private observer:MutationObserver|null=null;private page=0;private pagehideBound=false;private retireBound:(()=>void)|null=null;
  retire(attachment?:RetainedSettlementIndividualMembership|null):void {++this.request;this.busy=false;this.error=null;if(attachment){attachment.review=null;attachment.reviewOwner=null;}}
  html(owner:SettlementIndividualMembershipOwner|null):string {
    const saved=owner?.attachment,review=saved&&sameOwner(owner,saved.reviewOwner)&&saved.review?.record.recordSha256===saved.selection?saved.review:null;
    const people=review?.record.sourceEvidence.individuals??[];
    this.page=Math.min(this.page,Math.max(0,Math.ceil(people.length/25)-1));
    return `<section id="civ-settlement-individual-membership" aria-label="Authored named cohort members"><h4>Navngivne kohortemedlemmer · forfattet ved præcis sample</h4>
      <p>${review?`${escape(review.record.cohortCount)} i artskohorten · ${escape(review.record.namedCount)} navngivne · ${escape(review.record.unnamedRemainder)} eksplicit unavngivne`:'Medlemskab ukendt · vælg en original transport, en eksakt beslutning og gennemgå den mod aktuelle kilder.'}</p>
      <label>Original individual-membership-review.json · højst 32 MiB og inden for det fælles kilderegister<input type="file" accept=".json,application/json" data-membership-file ${!owner||this.busy?'disabled':''}></label>
      ${this.error?`<p role="alert">${escape(this.error)}</p>`:''}
      ${saved?`<p class="code">Original SHA-256 ${saved.transport.sha256} · ${saved.transport.originalBytes.length} bytes</p>
      <label>Eksakt medlemsbeslutning · deklarerede record SHA-256<select data-membership-selection ${!owner||this.busy?'disabled':''}><option value="">Vælg eksplicit beslutning</option>
      ${saved.transport.document.ledger.records.map((row:Record<string,any>|null)=>row&&typeof row.recordSha256==='string'&&/^[a-f0-9]{64}$/.test(row.recordSha256)?`<option value="${row.recordSha256}" ${saved.selection===row.recordSha256?'selected':''}>${escape(row.decision?.id??'Ukendt ID')} · ${row.recordSha256}</option>`:'').join('')}</select></label>
      <button type="button" data-membership-action="review" ${!owner||!saved.selection||this.busy?'disabled':''}>Gennemgå originale kilder og præcis beslutning</button>
      <button type="button" data-membership-action="download">Download original medlemskabsfil</button>
      <button type="button" data-membership-action="clear">Ryd medlemskabsfil</button>`:''}
      ${review?`<p>Præcis sample ${escape(review.sampleNs)} ns · settlement ${escape(review.record.target.settlementId)} · art ${escape(review.record.target.species.id)}@${review.record.target.species.revision}</p>
      <p>Beslutning ${escape(review.record.decision.id)} · ${escape(review.record.decision.author)} · ${escape(review.record.decision.rationale)}</p>
      <ul>${people.slice(this.page*25,this.page*25+25).map((person:Record<string,any>)=>`<li>${escape(person.name)} · ${escape(person.id)}@${person.revision}</li>`).join('')}</ul>
      <p>${people.length?`Navne ${this.page*25+1}–${Math.min(people.length,this.page*25+25)} af ${people.length}`:'Beslutningen angiver eksplicit nul navngivne individer.'}</p>
      <button type="button" data-membership-action="previous">Forrige navne</button><button type="button" data-membership-action="next">Næste navne</button>
      <details><summary>Separate rester fra forældrebeslutninger · ikke unavngivne kohortemedlemmer</summary><pre>${escape(JSON.stringify(review.record.upstreamResiduals,null,2))}</pre></details>
      <details><summary>Eksakte kildepins og forældre</summary><pre>${escape(JSON.stringify({sources:review.record.sources,parents:review.record.parents,recordSha256:review.record.recordSha256},null,2))}</pre></details>`:''}
      <p>Dette viser Civ-forfattet medlemskab i en artskohorte ved én præcis sample. Fysisk bopæl, fuldstændig folketælling, biologisk sandhed og historisk kontinuitet er ikke etableret. Ingen personer placeres i verden, og ingen repræsentation vælges.</p></section>`;
  }
  bind(root:HTMLElement,host:Host):void {
    this.observer?.disconnect();this.observer=null;
    const panel=root.querySelector<HTMLElement>('#civ-settlement-individual-membership');this.root=panel;this.retireBound=null;if(!panel)return;
    this.retireBound=()=>this.retire(host.getOwner()?.attachment);
    if(!this.pagehideBound){this.pagehideBound=true;window.addEventListener('pagehide',()=>this.retireBound?.());}
    this.observer=new MutationObserver(()=>{if(this.root===panel&&!panel.isConnected){this.retireBound?.();this.observer?.disconnect();this.observer=null;this.root=null;this.retireBound=null;}});
    this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const live=()=>host.current()&&this.root===panel&&panel.isConnected;
    const action=(name:string,callback:()=>void)=>{const button=panel.querySelector<HTMLButtonElement>(`[data-membership-action="${name}"]`);if(button)button.onclick=()=>{if(live())callback();};};
    const file=panel.querySelector<HTMLInputElement>('[data-membership-file]');if(file)file.onchange=()=>{if(!live())return;const selected=file.files?.[0];file.value='';if(selected)void this.work(selected,host);};
    const select=panel.querySelector<HTMLSelectElement>('[data-membership-selection]');if(select)select.onchange=()=>{if(!live())return;const owner=host.getOwner();this.retire(owner?.attachment);if(owner?.attachment){owner.attachment.selection=select.value;this.page=0;}host.refresh();};
    action('review',()=>{void this.work(null,host);});
    action('clear',()=>{const owner=host.getOwner();this.retire(owner?.attachment);if(owner)host.replace(owner,null);this.page=0;host.refresh();});
    action('previous',()=>{this.page=Math.max(0,this.page-1);host.refresh();});action('next',()=>{this.page++;host.refresh();});
    action('download',()=>{const bytes=host.getOwner()?.attachment?.transport.originalBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer])),anchor=document.createElement('a');anchor.href=url;anchor.download='individual-membership-review.json';try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}});
  }
  private async work(file:File|null,host:Host):Promise<void> {
    let owner=host.getOwner();this.retire(owner?.attachment);if(!owner)return;
    if(file){if(!host.replace(owner,null))return;owner=host.getOwner();if(!owner)return;this.page=0;}
    const selectedOwner=owner,saved=owner.attachment,selection=saved?.selection??'',request=this.request;
    const current=()=>request===this.request&&host.current()&&!!this.root?.isConnected&&sameOwner(host.getOwner(),selectedOwner)&&host.getOwner()?.attachment===saved&&(!saved||saved.selection===selection);
    this.busy=true;host.refresh();
    try {
      let next:RetainedSettlementIndividualMembership;
      if(file){
        if(!file.size||file.size>ATLAS_MEMBERSHIP_MAX_BYTES||!host.canReplace(selectedOwner,file.size))throw new Error('Hele filen skal være inden for det fælles 32 MiB-kilderegister.');
        const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new Error('Filstørrelsen ændredes.');
        const transport=await decodeAtlasSettlementIndividualMembership(bytes);if(!current())return;
        next={transport,selection:'',review:null,reviewOwner:null};
      }else{
        if(!saved||!selection)throw new Error('Vælg en eksakt medlemsbeslutning først.');
        const review=await reviewAtlasSettlementIndividualMembership(saved.transport.originalBytes,selectedOwner.linkBytes,selectedOwner.context,{membershipRecordSha256:selection},current);if(!current())return;
        next={...saved,review,reviewOwner:{...selectedOwner,attachment:null}};
      }
      if(!current())return;
      if(!host.canReplace(selectedOwner,retainedIndividualMembershipBytes(next))||!host.replace(selectedOwner,next))throw new Error('Registeret afviste hele medlemskabsfilen.');
    }catch(problem){if(current())this.error=problem instanceof Error?problem.message:String(problem);}
    finally{if(request===this.request){this.busy=false;host.refresh();}}
  }
}
