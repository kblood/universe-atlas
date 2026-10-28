/** One optional direct-source attachment for the single inspected proposal. */
import {readAtlasEvolutionSourceAttachment,type AtlasEvolutionSourceAttachment} from './species-evolution-source-import.ts';
import type {SpeciesEvolutionPacket,EvolutionRow} from './species-evolution-import.ts';
import type {JsonObject} from './species-composition-sources.ts';
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const pointer=(value:string)=>value===''?'"" (whole byte stream)':JSON.stringify(value);
export class SpeciesEvolutionSourcePanel{
  private packet:SpeciesEvolutionPacket|null=null;
  private row:EvolutionRow|null=null;
  private attachment:AtlasEvolutionSourceAttachment|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private anchor:HTMLElement|null=null;
  private observer:MutationObserver|null=null;
  private urls=new Set<string>();
  reset(){this.request++;this.packet=null;this.row=null;this.attachment=null;this.busy=false;this.error=null;this.anchor=null;this.observer?.disconnect();this.observer=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();}
  private sync(packet:SpeciesEvolutionPacket,row:EvolutionRow){if(this.packet!==packet||this.row!==row){this.reset();this.packet=packet;this.row=row;}}
  html(packet:SpeciesEvolutionPacket,row:EvolutionRow):string{
    this.sync(packet,row);const event=row.proposal,attachment=this.attachment;
    const checkedSources=new Set<string>(attachment?[...attachment.receipt.sources,...attachment.receipt.artifacts].map((item:JsonObject)=>item.sha256):[]);
    const addressedLocations=new Set<string>(attachment?attachment.receipt.locations.filter((item:JsonObject)=>item.status==='addressed').map((item:JsonObject)=>JSON.stringify([item.sha256,item.sourcePath])):[]);
    const sourceStatus=(sha256:string)=>checkedSources.has(sha256)?'Direct-source package bytes checked':'Direct-source package bytes not checked';
    const address=(item:JsonObject)=>{
      const locationStatus=addressedLocations.has(JSON.stringify([item.sourceArtifactSha256,item.sourcePath]))?'RFC 6901 location addressed':'RFC 6901 location not checked';
      return `<span class="code">${escape(item.sourceArtifactSha256)}<br>RFC 6901 location: ${escape(pointer(item.sourcePath))}</span><br>${escape(sourceStatus(item.sourceArtifactSha256))} · ${escape(locationStatus)}.`;
    };
    return `<details id="species-evolution-direct-sources"><summary>Declared inputs, evidence and optional direct bytes</summary>
      <p>These are the event's declared source locations. Declarations alone do not supply the bytes or verify a claim.</p>
      <details><summary>Declared source artifacts · ${event.provenance.sourceArtifacts.length}</summary><ul>${event.provenance.sourceArtifacts.map((item:JsonObject)=>`<li><span class="code">${escape(item.sha256)}</span> · ${escape(item.description)}<br>${escape(sourceStatus(item.sha256))}.</li>`).join('')}</ul></details>
      <details><summary>Declared evidence locations · ${event.provenance.evidence.length}</summary><ul>${event.provenance.evidence.map((item:JsonObject)=>`<li><strong>${escape(item.id)}</strong> · ${escape(item.claimKind)} · ${escape(item.description)}<br>${address(item)}</li>`).join('')}</ul></details>
      ${event.environment.status==='declared'?`<details><summary>Declared environment input locations · ${event.environment.inputs.length}</summary><ul>${event.environment.inputs.map((item:JsonObject)=>`<li>${address(item)}</li>`).join('')}</ul></details>`:'<p>Environment inputs are unknown in this declaration.</p>'}
      <p>Optionally attach one Species Lab direct event source ZIP (72 MiB maximum). It must contain the exact original bundle and this inspected event's original bytes. Choosing another package immediately retires the prior attachment. Memory only.</p>
      <label>Direct event source ZIP<input id="species-evolution-direct-file" type="file" accept="application/zip,.zip"></label>
      <button type="button" id="species-evolution-direct-clear">Clear direct source attachment</button>
      <p role="status" aria-live="polite">${this.busy?'Reviewing direct bytes, hashes, declared formats and locations independently…':this.error?`Rejected: ${escape(this.error)}`:attachment?`Direct byte and location review passed for original ${escape(attachment.eventPath)}. ${attachment.artifacts.length} direct artifacts; ${attachment.receipt.locations.length} distinct locations addressed.`:'No direct source package attached. Declared evidence and input locations remain visible above.'}</p>
      ${attachment?`<button type="button" id="species-evolution-direct-download">Download exact original source ZIP</button><button type="button" data-species-evolution-direct-path="evolution-source-review.json">Download original source receipt JSON</button>
        <details><summary>Original direct artifact downloads · ${attachment.artifacts.length}</summary><ul>${attachment.artifacts.map(item=>`<li><span class="code">${escape(item.sha256)}</span> · ${escape(item.format)} · ${item.byteLength} bytes<br><button type="button" data-species-evolution-direct-path="${escape(item.path)}">Download exact artifact ${escape(item.sha256)}</button></li>`).join('')}</ul></details>`:''}
      <p>Byte and location review establishes only exact listed bytes, their SHA-256 hashes and addressable RFC 6901 locations under an explicit JSON or opaque interpretation. Imported data is never executed, fetched or rendered. Evidence truth, authenticity, rights, biological causation, inheritance, algorithm replay, planetary occurrence, population effects, continuity and providers remain unverified. The complete Species bundle artifact closure is not supplied by this direct-source package. Scientific validation still needs verification; integration remains not-integrated.</p>
    </details>`;
  }
  bind(root:HTMLElement,packet:SpeciesEvolutionPacket,row:EvolutionRow,isCurrent:()=>boolean,refresh:()=>void){
    this.sync(packet,row);const panel=root.querySelector<HTMLElement>('#species-evolution-direct-sources');this.observer?.disconnect();this.observer=null;this.anchor=panel;if(!panel)return;
    this.observer=new MutationObserver(records=>{
      const detached=!panel.isConnected||records.some(record=>[...record.removedNodes].some(node=>node===panel||node.contains(panel)));
      if(this.anchor===panel&&detached)this.reset();
    });
    this.observer.observe(document.documentElement,{childList:true,subtree:true});
    const active=()=>this.packet===packet&&this.row===row&&!!this.anchor?.isConnected&&isCurrent();
    const input=panel.querySelector<HTMLInputElement>('#species-evolution-direct-file');
    if(input)input.onchange=()=>{
      if(!input.isConnected||!active())return;
      const files=[...(input.files??[])];input.value='';if(!files.length)return;
      this.reset();this.packet=packet;this.row=row;this.busy=true;const request=this.request;refresh();
      void(async()=>{try{
        if(files.length!==1)throw new TypeError('Choose exactly one direct event source ZIP.');
        if(!active()||request!==this.request)return;
        const attachment=await readAtlasEvolutionSourceAttachment(files[0],packet,row);
        if(!active()||request!==this.request)return;
        this.attachment=attachment;this.busy=false;refresh();
      }catch(error){if(!active()||request!==this.request)return;this.attachment=null;this.busy=false;this.error=error instanceof Error?error.message:String(error);refresh();}})();
    };
    const clear=panel.querySelector<HTMLButtonElement>('#species-evolution-direct-clear');
    if(clear)clear.onclick=()=>{if(!clear.isConnected||!active())return;this.reset();this.packet=packet;this.row=row;refresh();};
    const attachment=this.attachment;
    const download=(button:HTMLButtonElement,bytes:Uint8Array,name:string,type:string)=>{
      if(!button.isConnected||!active()||!attachment||this.attachment!==attachment)return;
      let url:string|null=null,link:HTMLAnchorElement|null=null;
      try{
        url=URL.createObjectURL(new Blob([new Uint8Array(bytes).buffer],{type}));this.urls.add(url);
        link=document.createElement('a');link.href=url;link.download=name;document.body.append(link);link.click();
        const retained=url;setTimeout(()=>{URL.revokeObjectURL(retained);this.urls.delete(retained);},1000);
      }catch(error){if(url){URL.revokeObjectURL(url);this.urls.delete(url);}this.error=error instanceof Error?error.message:String(error);refresh();}
      finally{link?.remove();}
    };
    const zip=panel.querySelector<HTMLButtonElement>('#species-evolution-direct-download');
    if(zip&&attachment)zip.onclick=()=>download(zip,attachment.originalZip,'species-evolution-event-sources.zip','application/zip');
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-species-evolution-direct-path]')){
      const path=button.dataset.speciesEvolutionDirectPath!,bytes=attachment?.originalEntries.get(path);if(!bytes)continue;
      // Fixed receipt name or verified digest paths only; no imported filename or media type.
      button.onclick=()=>download(button,bytes,path.startsWith('artifacts/')?path.slice('artifacts/'.length):'evolution-source-review.json','application/octet-stream');
    }
  }
}
