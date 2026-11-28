/** Atlas-owned standalone inspection only. No contextual packet, registry,
 * provider, occurrence, population or historical claim is produced. */
import {BIOLOGICAL_PACKAGE_LIMITS,readStandaloneBiologicalPackage,type BiologicalPackage} from './species-biological-package.ts';
import {SPECIMEN_GLB_LIMITS,SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION} from './species-glb-preflight.ts';
import {SpeciesSpecimenPreview} from './species-specimen-preview.ts';
import {refKey,type JsonObject} from './species-composition-sources.ts';
import './species-package-inspector.css';

type Collection='species'|'individuals'|'representations';
const PAGE_SIZE=16;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const exact=(value:JsonObject)=>`${escape(value.id)} @ revision ${escape(value.revision)}`;
const json=(value:unknown)=>`<pre>${escape(JSON.stringify(value,null,2))}</pre>`;
const size=(bytes:number)=>`${bytes.toLocaleString('en-US')} bytes (${(bytes/1024/1024).toFixed(2)} MiB)`;

class StandaloneSpeciesPackageInspector {
  private source:BiologicalPackage|null=null;
  private request=0;
  private busy=false;
  private error:string|null=null;
  private imported:{name:string;bytes:number}|null=null;
  private collection:Collection='species';
  private page=0;
  private selected:string|null=null;
  private assetPage=0;
  private preview=new SpeciesSpecimenPreview();
  private imports:Promise<void>=Promise.resolve();
  constructor(private host:HTMLElement){
    window.addEventListener('pagehide',()=>{this.clear();this.render();});
    window.addEventListener('pageshow',event=>{if(event.persisted)this.render();});
    const observer=new MutationObserver(()=>{if(!host.isConnected){this.clear();observer.disconnect();}});
    observer.observe(document.documentElement,{childList:true,subtree:true});
    this.render();
  }
  private clear():void {
    this.request++;this.source=null;this.busy=false;this.error=null;this.imported=null;
    this.collection='species';this.page=0;this.selected=null;this.assetPage=0;this.preview.dispose();
  }
  private rows():JsonObject[] {return this.source?.bundle[this.collection]??[];}
  private current():JsonObject|null {return this.rows().find(row=>refKey(row)===this.selected)??null;}
  private selectionHtml(row:JsonObject):string {
    const source=this.source!;
    if(this.collection!=='representations')return `<section><h2>Exact ${this.collection==='species'?'species':'individual'} identity</h2><p>${exact(row)} · ${escape(row.name)}</p>${this.collection==='individuals'?`<p>Exact owning species: ${exact(row.species)}. Identity kind: ${escape(row.identity.kind)}.</p>`:''}<p class="muted">Biological applicability and authored/inferred facts are supplied declarations. They establish no historical presence.</p><details><summary>Complete biological definition, evidence and provenance declarations</summary>${json(row)}</details></section>`;
    const individual=row.subject.kind==='individual'?source.bundle.individuals.find((item:JsonObject)=>refKey(item)===refKey(row.subject.ref)):null;
    const species=individual?.species??row.subject.ref;
    const recipe=row.kind==='recipe-reference';
    const assets:JsonObject[]=recipe?[]:row.assets;
    const inventory=assets.slice(this.assetPage*PAGE_SIZE,(this.assetPage+1)*PAGE_SIZE).map(asset=>`<article><h3>Declared asset ${escape(asset.id)}</h3><p>License status: <strong>${escape(asset.license.status)}</strong> · ${escape(asset.license.expression??'unresolved')}</p>${json(asset)}</article>`).join('');
    const glb=recipe?null:row.artifacts.glb;
    return `<section><h2>Explicitly selected representation</h2><p>${exact(row)} · ${escape(row.name)}<br>Kind: ${escape(row.kind)}<br>Exact ${escape(row.subject.kind)} subject: ${exact(row.subject.ref)}<br>Exact owning species: ${exact(species)}</p>
      ${individual?`<p>Individual identity kind: ${escape(individual.identity.kind)}. Declared applicability is context only.</p><details><summary>Exact individual biological definition</summary>${json(individual)}</details>`:''}
      <details><summary>Exact species biological definition</summary>${json(source.bundle.species.find((item:JsonObject)=>refKey(item)===refKey(species)))}</details>
      ${recipe?`<p>Recipe declaration only. No recipe execution or preview. This recipe format declares no asset/license inventory; rights remain unverified.</p>${json({coordinates:row.coordinates,backend:row.backend,recipe:row.recipe})}`:`<p class="code">GLB: ${escape(glb.path)}<br>${size(glb.byteLength)} / ${size(SPECIMEN_GLB_LIMITS.bytes)} preview maximum<br>SHA-256: ${escape(glb.sha256)}</p><p>${glb.byteLength>SPECIMEN_GLB_LIMITS.bytes?'Above Atlas preview size limit; package remains inspectable.':'Within Atlas preview byte limit; GLB profile compatibility is checked only when Preview is pressed.'}</p>
      <button type="button" id="preview-selected" ${glb.byteLength>SPECIMEN_GLB_LIMITS.bytes?'disabled':''}>Preview this exact GLB</button><button type="button" id="close-preview">Close preview</button><div id="specimen-preview"></div>
      <details><summary>Exporter, coordinates, artifacts and credit declarations</summary>${json({exporter:row.exporter,coordinates:row.coordinates,artifacts:row.artifacts,credits:row.credits,assetInventory:row.assetInventory})}</details>
      <h3>Declared provenance and licenses · unverified</h3><p>Source URIs are displayed as text. Source authenticity, rights and the claimed complete inventory remain unverified. Unresolved licenses remain unresolved.</p><p>${assets.length} declared assets; page ${this.assetPage+1} of ${Math.max(1,Math.ceil(assets.length/PAGE_SIZE))}.</p><button type="button" id="previous-assets" ${this.assetPage===0?'disabled':''}>Previous assets</button><button type="button" id="next-assets" ${(this.assetPage+1)*PAGE_SIZE>=assets.length?'disabled':''}>Next assets</button>${inventory}`}
      </section>`;
  }
  private render():void {
    this.preview.dispose();
    const source=this.source,rows=this.rows(),selected=this.current();
    this.host.innerHTML=`<section><h2>Open biological package</h2><p>One deterministic Species ZIP_STORED package, including bundle.json, review-receipt.json and every declared evidence, recipe, GLB, sidecar and supplementary artifact. No Civ source, planet binding or time selection is required.</p>
      <label>Species biological ZIP<input id="package-file" type="file" accept=".zip,application/zip"></label><button id="clear-package" type="button">Clear package and cancel pending import</button>
      <p role="status" aria-live="polite">${this.busy?'Reviewing original package bytes…':this.error?`Rejected: ${escape(this.error)}`:source?'Package structure and every declared artifact length/hash checked.':'No package loaded.'}</p>
      <p>Atlas package limit: ${size(BIOLOGICAL_PACKAGE_LIMITS.archive)}; ${BIOLOGICAL_PACKAGE_LIMITS.entries} entries maximum. GLB preview limit: ${size(SPECIMEN_GLB_LIMITS.bytes)} per selected GLB. Larger GLBs within an accepted package remain inspectable.</p>
      ${this.imported?`<p>Selected file: ${escape(this.imported.name)} · ${size(this.imported.bytes)} · ${this.imported.bytes>BIOLOGICAL_PACKAGE_LIMITS.archive?'above':'within'} package byte limit.</p>`:''}
      <p class="muted">All imports and previews stay in memory in this tab. Replacement and failure clear the previous package. Clear and page departure retire pending work; the underlying browser read may finish. Nothing is stored, uploaded, published or handed to Atlas.</p></section>
      ${source?`<section><h2>Checked package identity</h2><p class="code">Archive SHA-256: ${escape(source.archiveSha256)}<br>Original bundle SHA-256: ${escape(source.bundleSha256)}</p><p>${size(source.byteLength)} / ${size(BIOLOGICAL_PACKAGE_LIMITS.archive)} package maximum; ${source.entries.size} / ${BIOLOGICAL_PACKAGE_LIMITS.entries} entries; ${source.artifactCount} declared artifacts checked.<br>bundle.json: ${size(source.entries.get('bundle.json')!.length)} / ${size(BIOLOGICAL_PACKAGE_LIMITS.bundle)} maximum.<br>review-receipt.json: ${size(source.entries.get('review-receipt.json')!.length)} / ${size(BIOLOGICAL_PACKAGE_LIMITS.receipt)} maximum.</p><p>The supplied receipt is retained as an untrusted author note. Hash consistency does not authenticate authorship, provenance, biological truth or licenses.</p></section>
      <section><h2>Exact authored identities</h2><p>${source.bundle.species.length} species revisions · ${source.bundle.individuals.length} individual revisions · ${source.bundle.representations.length} representation revisions. Alternatives are never selected by name, order or newest revision.</p>
      <label>Identity collection<select id="identity-collection">${(['species','individuals','representations'] as const).map(kind=>`<option value="${kind}" ${this.collection===kind?'selected':''}>${kind}</option>`).join('')}</select></label>
      <p>Page ${this.page+1} of ${Math.max(1,Math.ceil(rows.length/PAGE_SIZE))}; at most ${PAGE_SIZE} identities per page.</p><button type="button" id="previous-identities" ${this.page===0?'disabled':''}>Previous identities</button><button type="button" id="next-identities" ${(this.page+1)*PAGE_SIZE>=rows.length?'disabled':''}>Next identities</button>
      <table><thead><tr><th>Exact identity</th><th>Subject / owner and preview size</th><th>Action</th></tr></thead><tbody>${rows.slice(this.page*PAGE_SIZE,(this.page+1)*PAGE_SIZE).map((row,index)=>`<tr><td>${exact(row)}<br>${escape(row.name)}</td><td>${this.collection==='representations'?`${escape(row.kind)}<br>${escape(row.subject.kind)}: ${exact(row.subject.ref)}<br>${row.kind==='recipe-reference'?'Recipe only':`${size(row.artifacts.glb.byteLength)} · ${row.artifacts.glb.byteLength>SPECIMEN_GLB_LIMITS.bytes?'above':'within'} 32 MiB preview byte limit`}`:this.collection==='individuals'?`Species: ${exact(row.species)}<br>${escape(row.identity.kind)}`:'Species definition'}</td><td><button type="button" data-inspect="${this.page*PAGE_SIZE+index}">Inspect exact revision</button></td></tr>`).join('')}</tbody></table>${rows.length?'':'<p>No identities in this collection.</p>'}</section>
      ${selected?this.selectionHtml(selected):'<p>Select an exact revision to inspect its declarations. No representation is selected automatically.</p>'}`:''}
      <section><h2>Illustrative GLB preview profile</h2><p class="code">${escape(SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION)}</p><p>Preview requires a separate explicit action on one selected GLB. The existing Atlas preflight and isolated canvas show a static authored pose with orbit controls. Supported embedded PNG/baseline JPEG textures and core materials are bounded; unsupported geometry, images, materials, morphs and all resource URLs are rejected. A failed texture rejects the complete preview. No animation is run. Package acceptance does not imply GLB preview compatibility.</p></section>`;
    this.bind();
  }
  private bind():void {
    const host=this.host;
    const button=(id:string,action:()=>void)=>{const control=host.querySelector<HTMLButtonElement>(`#${id}`);if(control)control.onclick=()=>{if(control.isConnected&&!control.disabled)action();};};
    const input=host.querySelector<HTMLInputElement>('#package-file')!;
    input.onchange=()=>{
      if(!input.isConnected)return;
      const file=input.files?.[0];this.clear();
      if(!file){this.render();return;}
      this.imported={name:file.name,bytes:file.size};this.busy=true;const request=this.request;this.render();
      // Serialize bounded package reads: replacement retires the active result,
      // and superseded queued selections never allocate/read their ZIP bytes.
      this.imports=this.imports.catch(()=>{}).then(async()=>{
        if(request!==this.request||!host.isConnected)return;
        try{
          const source=await readStandaloneBiologicalPackage(file);
          if(request!==this.request||!host.isConnected)return;
          this.source=source;this.busy=false;this.render();
        }catch(error){if(request!==this.request||!host.isConnected)return;this.busy=false;this.error=error instanceof Error?error.message:String(error);this.render();}
      });
    };
    button('clear-package',()=>{this.clear();this.render();});
    const collection=host.querySelector<HTMLSelectElement>('#identity-collection');
    if(collection)collection.onchange=()=>{if(!collection.isConnected||!['species','individuals','representations'].includes(collection.value))return;this.collection=collection.value as Collection;this.page=0;this.selected=null;this.assetPage=0;this.render();};
    button('previous-identities',()=>{this.page--;this.render();});
    button('next-identities',()=>{this.page++;this.render();});
    for(const control of host.querySelectorAll<HTMLButtonElement>('[data-inspect]'))control.onclick=()=>{
      if(!control.isConnected)return;const row=this.rows()[Number(control.dataset.inspect)];if(!row)return;
      this.selected=refKey(row);this.assetPage=0;this.render();
    };
    button('previous-assets',()=>{this.assetPage--;this.render();});
    button('next-assets',()=>{this.assetPage++;this.render();});
    button('close-preview',()=>{this.preview.dispose();host.querySelector('#specimen-preview')?.replaceChildren();});
    button('preview-selected',()=>{
      const row=this.current(),source=this.source,canvas=host.querySelector<HTMLElement>('#specimen-preview');
      if(!source||this.collection!=='representations'||!row||row.kind==='recipe-reference'||!canvas?.isConnected)return;
      const bytes=source.entries.get(row.artifacts.glb.path);
      if(bytes&&bytes.length<=SPECIMEN_GLB_LIMITS.bytes)this.preview.show(canvas,{representation:row,bytes});
    });
  }
}

const host=document.querySelector<HTMLElement>('#inspector');
if(host)new StandaloneSpeciesPackageInspector(host);
