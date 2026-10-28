/** View-local inspection of a host-owned collection of authored count policies. */
import {annualSpeciesSeriesAt,ANNUAL_SPECIES_SERIES_LIMITS,type AnnualSpeciesSeries,type AnnualSpeciesSeriesEntry} from './annual-species-population-series.ts';
import type {AnnualSpeciesFileRole} from './annual-species-population-import.ts';
import {annualSpeciesBiologicalInterval,type AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import type {JsonObject} from './species-composition-sources.ts';

export type AnnualSpeciesSeriesView='planet'|'universe';
export type AnnualSpeciesSeriesPanelOwner={identity:object;series:AnnualSpeciesSeries|null;activeAnchorId:string|null;biologyByAnchor:ReadonlyMap<string,AnnualSpeciesBiologyAttachment>;biologyBusy:boolean;biologyError:string|null};
export type AnnualSpeciesSeriesPanelHost={
  getOwner:()=>AnnualSpeciesSeriesPanelOwner|null;getDate:()=>bigint;refresh:()=>void;
  seek:(exactNs:bigint)=>void;openComposition:(anchorId:string)=>void;add:(files:File[])=>void;addBiology:(anchorId:string,file:File)=>void;removeBiology:(anchorId:string)=>void;activate:(anchorId:string,exactNs:bigint)=>void;review:()=>void;remove:(anchorId:string)=>void;clear:()=>void;
};
type State={anchorId:string|null;sample:number;samplePage:number;assignmentPage:number;currentAssignmentPage:number;gapPage:number;date:string|null};
const state=():State=>({anchorId:null,sample:0,samplePage:0,assignmentPage:0,currentAssignmentPage:0,gapPage:0,date:null});
const PAGE=20;
const ROLES:readonly AnnualSpeciesFileRole[]=['refinement','speciesCompositionLedger','compositionSource','annualBody'];
const FILENAMES:Record<AnnualSpeciesFileRole,string>={refinement:'refinement.json',speciesCompositionLedger:'species-composition-ledger.json',compositionSource:'composition-source.json',annualBody:'annual-body.json'};
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const sameOwner=(a:AnnualSpeciesSeriesPanelOwner|null,b:AnnualSpeciesSeriesPanelOwner|null)=>!!a&&!!b&&a.identity===b.identity&&a.series===b.series&&a.activeAnchorId===b.activeAnchorId;
const clampPage=(page:number,total:number)=>Math.max(0,Math.min(page,Math.max(0,Math.ceil(total/PAGE)-1)));

export class AnnualSpeciesSeriesPanel{
  private identity:object|null=null;private epoch=0;
  private states:Record<AnnualSpeciesSeriesView,State>={planet:state(),universe:state()};
  private panels:Partial<Record<AnnualSpeciesSeriesView,HTMLElement>>={};private urls=new Set<string>();
  private downloadError:string|null=null;

  /** Releases transient download state while retaining controls for BFCache restore. */
  pagehide():void{
    this.downloadError=null;for(const url of this.urls)URL.revokeObjectURL(url);this.urls.clear();
  }

  /** Invalidates bound controls and retires view state and temporary download URLs.
   * Attachments, pending reads and source-byte charges belong to the host. */
  retire():void{
    ++this.epoch;this.identity=null;this.states={planet:state(),universe:state()};this.panels={};this.downloadError=null;
    this.pagehide();
  }
  private sync(owner:AnnualSpeciesSeriesPanelOwner|null):void{
    const identity=owner?.identity??null;if(identity!==this.identity){this.retire();this.identity=identity;}
  }
  private selected(series:AnnualSpeciesSeries|null,s:State):AnnualSpeciesSeriesEntry|null{
    const entry=series?.entries.find(item=>item.anchorId===s.anchorId)??series?.entries[0]??null;
    if(s.anchorId!==(entry?.anchorId??null)){Object.assign(s,state(),{anchorId:entry?.anchorId??null});}
    if(entry){const rows=entry.attachment.refinement.rows as JsonObject[];s.sample=Math.max(0,Math.min(s.sample,rows.length-1));}
    return entry;
  }
  html(owner:AnnualSpeciesSeriesPanelOwner|null,dateNs:bigint,view:AnnualSpeciesSeriesView,busy:boolean,error:string|null):string{
    this.sync(owner);const series=owner?.series??null,s=this.states[view],entry=this.selected(series,s);
    const prefix=`civ-annual-species-series-${view}`,disabled=!owner||busy,visibleError=error??owner?.biologyError??this.downloadError;
    if(s.date!==dateNs.toString()){s.date=dateNs.toString();s.currentAssignmentPage=0;}
    const nav=(kind:string,page:number,total:number)=>total>PAGE?`<div class="mini-buttons"><button type="button" data-series-page="${kind}" data-delta="-1" ${page===0?'disabled':''}>Forrige</button><span>Side ${page+1}/${Math.ceil(total/PAGE)}</span><button type="button" data-series-page="${kind}" data-delta="1" ${(page+1)*PAGE>=total?'disabled':''}>Næste</button></div>`:'';
    const counts=(row:JsonObject,pageKey:'assignmentPage'|'currentAssignmentPage',biology:AnnualSpeciesBiologyAttachment|null):string=>{
      if(row.status!=='derived'||!row.population)return `<p>Ukendt species-fordeling: ${escape(row.reason)}. Observeret arc-total: ${row.observedArcPopulation===null?'ukendt':escape(row.observedArcPopulation)}.</p>`;
      const assignments=row.population.assignments as JsonObject[];s[pageKey]=clampPage(s[pageKey],assignments.length);
      return `<p>Arc-budget ${escape(row.population.budget)} · eksplicit ikke tilskrevet ${escape(row.population.unassigned)}.</p>${assignments.length?`<table><thead><tr><th>Eksakt species-ID</th><th>Revision</th><th>Policy-count</th><th>Separat Species-deklaration</th></tr></thead><tbody>${assignments.slice(s[pageKey]*PAGE,(s[pageKey]+1)*PAGE).map(item=>{
        const definition=biology?.definitions.find(candidate=>candidate.id===item.species.id&&candidate.revision===item.species.revision),sampleNs=BigInt(row.effectiveNs),within=definition?annualSpeciesBiologicalInterval(definition,sampleNs)==='within-authored-interval':null;
        return `<tr><td>${escape(item.species.id)}</td><td>${escape(item.species.revision)}</td><td>${escape(item.count)}</td><td>${definition?`${escape(definition.name)} · ${escape(definition.id)}@${escape(definition.revision)}<br>Deklareret [${escape(definition.validFromNs)}, ${definition.validUntilNs===null?'ubundet':escape(definition.validUntilNs)}) ns · ${within?'inden for':'uden for'} interval ved præcist sample<br>Lineage ${escape(definition.lineageId)} · forældre: ${definition.parents.length?definition.parents.map(parent=>`${escape(parent.id)}@${escape(parent.revision)}`).join(', '):'ingen deklarerede'}`:'Ukendt · ingen separat, reviewet eksakt Species-definition'}</td></tr>`;
      }).join('')}</tbody></table>${nav(pageKey,s[pageKey],assignments.length)}`:'<p>Ingen species-tildelinger; hele budgettet er eksplicit ikke tilskrevet.</p>'}`;
    };
    let body='';
    if(series&&entry){
      const at=annualSpeciesSeriesAt(series,dateNs),r=entry.attachment.refinement,rows=r.rows as JsonObject[],gaps=r.gaps as JsonObject[];
      const current=at.entries.find(item=>item.anchorId===entry.anchorId)!,sample=rows[s.sample]!,candidateBiology=owner?.biologyByAnchor.get(entry.anchorId)??null,
        biology=candidateBiology?.refinementSha256===r.refinementSha256?candidateBiology:null;
      s.samplePage=clampPage(s.samplePage,rows.length);s.gapPage=clampPage(s.gapPage,gaps.length);
      const biologyBytes=[...(owner?.biologyByAnchor.values()??[])].reduce((sum,item)=>sum+item.sourceBytes,0);
      body=`<p>${series.entries.length}/${ANNUAL_SPECIES_SERIES_LIMITS.entries} reviewede ankre · ${series.sourceBytes} bytes i series-originaler + ${biologyBytes} bytes i Species-bundle-originaler i det fælles register.</p>
        <p>Single-anchor input til årlige arbejdsgange: ${owner?.activeAnchorId?`<span class="code">${escape(owner.activeAnchorId)}</span>`:'intet anker aktiveret'}. Valg af dato aktiverer ikke en policy.</p>
        <h5>Separat forfattede ankre · aktuel eksakt Atlas-dato ${escape(at.effectiveNs)} ns</h5>
        <table><thead><tr><th>Anker</th><th>Eksakt aktuel status</th><th>Handlinger</th></tr></thead><tbody>${at.entries.map(item=>{
          const anchor=item.attachment.refinement.anchor;
          return `<tr><td>År ${escape(anchor.year)}<br>${escape(anchor.effectiveNs)} ns<br><span class="code">${escape(item.anchorId)}</span></td><td>${item.status==='derived'?`Policy-fordeling · sampleår ${escape(item.row!.year)}<br>Budget ${escape(item.row!.population.budget)} · ikke tilskrevet ${escape(item.row!.population.unassigned)}`:`Ukendt · ${escape(item.reason)}`}${item.gaps.map(gap=>`<br>Hul år ${escape(gap.fromYear)}–${escape(gap.untilYear)} inklusive · ${escape(gap.reason)}`).join('')}</td><td><button type="button" data-series-anchor="${escape(item.anchorId)}" ${item.anchorId===entry.anchorId?'aria-current="true"':''}>Inspicér anker</button><button type="button" data-series-activate="${escape(item.anchorId)}" ${disabled||item.status!=='derived'||item.anchorId===owner?.activeAnchorId?'disabled':''}>${item.anchorId===owner?.activeAnchorId?'Koblet til årlige arbejdsgange':'Brug i årlige arbejdsgange'}</button><button type="button" data-series-remove="${escape(item.anchorId)}" ${disabled?'disabled':''}>Fjern anker</button></td></tr>`;
        }).join('')}</tbody></table>
        <h5>Inspiceret anker · år ${escape(r.anchor.year)}</h5><p class="code">${escape(entry.anchorId)}<br>Anker ${escape(r.anchor.effectiveNs)} ns · policy ${escape(r.policy.id)}<br>Arc ${escape(r.target.arcId)} · lineage ${escape(r.target.lineageId)}<br>Refinement SHA-256 ${escape(r.refinementSha256)}</p>
        <h5>Dette ankers kontekst ved aktuel eksakt dato</h5>
        ${current.row?`<p>Leveret sampleår ${escape(current.row.year)} · ${escape(current.row.effectiveNs)} ns · source tick ${escape(current.row.sourceTick)}.</p>${counts(current.row,'currentAssignmentPage',biology)}`:`<p>Ukendt · ${escape(current.reason)}. Ingen eksakt leveret sample ved ${escape(at.effectiveNs)} ns.</p>`}
        ${current.gaps.length?`<ul>${current.gaps.map(gap=>`<li>Aktuelt ukendt hul: år ${escape(gap.fromYear)}–${escape(gap.untilYear)}, inklusive · ${escape(gap.reason)}</li>`).join('')}</ul>`:''}
        <h5>Valgt samplekontekst ${sample.effectiveNs===at.effectiveNs?'· aktuel eksakt Atlas-dato':'· separat fra aktuel Atlas-dato'}</h5>
        <p>År ${escape(sample.year)} · ${escape(sample.effectiveNs)} ns · source tick ${escape(sample.sourceTick)}.</p>${counts(sample,'assignmentPage',biology)}
        ${sample.status==='derived'?`<button type="button" data-series-seek="${s.sample}">Gå til denne præcise sampledato</button>`:''}
        <h5>Leverede samples fra dette anker</h5><div class="mini-buttons">${rows.slice(s.samplePage*PAGE,(s.samplePage+1)*PAGE).map((row,offset)=>`<button type="button" data-series-sample="${s.samplePage*PAGE+offset}" ${s.samplePage*PAGE+offset===s.sample?'aria-current="true"':''}>År ${escape(row.year)} · ${row.status==='derived'?'policy-fordeling':'ukendt'}<small>${escape(row.effectiveNs)} ns</small></button>`).join('')}</div>${nav('samplePage',s.samplePage,rows.length)}
        <h5>Dette ankers eksplicitte ukendte huller</h5>${gaps.length?`<ul>${gaps.slice(s.gapPage*PAGE,(s.gapPage+1)*PAGE).map(gap=>`<li>År ${escape(gap.fromYear)}–${escape(gap.untilYear)}, inklusive · ${escape(gap.reason)}</li>`).join('')}</ul>${nav('gapPage',s.gapPage,gaps.length)}`:'<p>Ingen erklærede huller mellem de leverede samples.</p>'}
        <p>Dækning: år ${escape(r.coverage.fromYear)}–${escape(r.coverage.untilYear)}. Uden for dækningen og mellem eksakte samples er tilstanden ukendt.</p>
        <details><summary>Inspiceret ankers fire præcise originaler</summary><ul>${ROLES.map(role=>`<li>${escape(FILENAMES[role])} · ${entry.attachment.pins[role].byteLength} bytes<br><span class="code">${escape(entry.attachment.pins[role].sha256)}</span><br><button type="button" data-series-download="${role}">Download denne original</button></li>`).join('')}</ul></details>
        <h5>Valgfri eksakt Species-definition for dette anker</h5>
        <label>Original Species Lab bundle.json · højst 4 MiB · skal matche dette refinements præcise bundle-pin
          <input type="file" accept=".json,application/json" data-series-biology-file ${disabled?'disabled':''}></label>
        <p role="status">${owner?.biologyBusy?'Genreviewer dette ankers Species bundle mod dets eksakte refinement…':biology?`Eksakt bundle SHA-256 ${escape(biology.sha256)} · ${biology.sourceBytes} originalbytes. Viste definitioner, intervaller og lineage er separate author-deklarationer; biological truth, asset-bytes, rights og occupancy er ikke verificeret.`:'Ingen separat Species bundle reviewet for dette anker. Definitioner, navne, intervaller og lineage forbliver ukendte.'}</p>
        ${biology?`<button type="button" data-series-biology-download>Download dette ankers originale Species bundle</button>`:''}
        <button type="button" data-series-biology-clear="${escape(entry.anchorId)}" ${!biology||disabled?'disabled':''}>Ryd dette ankers Species bundle</button>
        <p>En GLB-repræsentation vælges og previewes særskilt i Species composition-inspektøren med det eksakte vedtagne proposal og den tilhørende biologiske ZIP. Denne anker-serie vælger eller loader ingen repræsentation.</p>
        ${view==='planet'?`<button type="button" data-series-open-composition ${disabled?'disabled':''}>Åbn Species composition-inspektøren</button>`:'<p>Åbn den valgte planets Formation & life-panel for at inspicere eksakte Species composition-pakker og previewe en eksplicit repræsentation.</p>'}`;
    }
    return `<section id="${prefix}" data-annual-species-series-root="${view}"><h4>Flere årlige species-ankre · separate faste policies</h4>
      <p>Hvert anker er en separat forfattet fast policy med egne eksakte counts og originaler. Ankerskift dokumenterer forfatterens policyvalg og beviser ikke evolution, migration eller populationsændring. Der vælges ingen nyeste policy, og counts summeres eller interpoleres ikke.</p>
      <label for="${prefix}-files">Tilføj ét sæt med de fire præcise CLI-originaler samlet: refinement.json, species-composition-ledger.json, composition-source.json og annual-body.json. Hvert nyt sæt må bruge de samme filnavne. Højst otte ankre; fælles kilderegister højst 32 MiB.</label>
      <input id="${prefix}-files" type="file" accept=".json,application/json" multiple data-series-files ${disabled?'disabled':''}>
      <button type="button" data-series-add disabled>Tilføj og review anker</button>
      <p role="status" aria-live="polite">${busy?'Genreviewer alle samlingens præcise originaler…':visibleError?`Afvist: ${escape(visibleError)}`:!owner?'Vælg først en gyldig Civ annual-kontekst.':series?'Samlingen er reviewet som separate policykontekster.':'Ingen samling indlæst.'}</p>
      <div class="mini-buttons"><button type="button" data-series-review ${disabled||!series?'disabled':''}>Genreview samling</button><button type="button" data-series-clear ${!owner||!series&&!busy&&!error?'disabled':''}>Ryd samling / afventende læsning</button></div>
      <div data-series-result>${body}</div></section>`;
  }
  bind(root:HTMLElement,host:AnnualSpeciesSeriesPanelHost,view:AnnualSpeciesSeriesView):void{
    const owner=host.getOwner();this.sync(owner);
    const panel=root.querySelector<HTMLElement>(`[data-annual-species-series-root="${view}"]`);if(!panel)return;
    this.panels[view]=panel;const epoch=this.epoch,date=host.getDate().toString();
    const identityCurrent=()=>{
      const latest=host.getOwner();
      return panel.isConnected&&this.panels[view]===panel&&epoch===this.epoch&&!!owner&&!!latest&&owner.identity===latest.identity&&host.getDate().toString()===date;
    };
    const current=()=>identityCurrent()&&sameOwner(owner,host.getOwner());
    const s=this.states[view],entry=this.selected(owner?.series??null,s);
    const input=panel.querySelector<HTMLInputElement>('[data-series-files]'),add=panel.querySelector<HTMLButtonElement>('[data-series-add]');
    if(input&&add){
      input.onchange=()=>{if(identityCurrent())add.disabled=input.disabled||!input.files?.length;};
      add.onclick=()=>{if(!identityCurrent()||input.disabled)return;const files=Array.from(input.files??[]);input.value='';add.disabled=true;if(files.length)host.add(files);};
    }
    const biologyInput=panel.querySelector<HTMLInputElement>('[data-series-biology-file]');
    if(biologyInput)biologyInput.onchange=()=>{
      if(!identityCurrent()||biologyInput.disabled||!entry)return;const file=biologyInput.files?.[0];biologyInput.value='';if(file)host.addBiology(entry.anchorId,file);
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-biology-clear]'))button.onclick=()=>{
      if(!current())return;const id=button.dataset.seriesBiologyClear;if(id&&owner?.series?.entries.some(item=>item.anchorId===id))host.removeBiology(id);
    };
    const biologyDownload=panel.querySelector<HTMLButtonElement>('[data-series-biology-download]');
    if(biologyDownload)biologyDownload.onclick=()=>{
      if(!current()||!entry)return;const biology=owner?.biologyByAnchor.get(entry.anchorId);if(!biology||biology.refinementSha256!==entry.attachment.refinement.refinementSha256)return;
      let anchor:HTMLAnchorElement|null=null,url:string|null=null;
      try{
        this.downloadError=null;for(const previous of this.urls)URL.revokeObjectURL(previous);this.urls.clear();
        url=URL.createObjectURL(new Blob([biology.originalBytes.slice().buffer],{type:'application/json'}));this.urls.add(url);
        anchor=document.createElement('a');anchor.href=url;anchor.download='annual-species-biology-bundle.json';document.body.append(anchor);anchor.click();
        const retained=url;setTimeout(()=>{URL.revokeObjectURL(retained);this.urls.delete(retained);},1000);
      }catch(error){if(url){URL.revokeObjectURL(url);this.urls.delete(url);}this.downloadError=error instanceof Error?error.message:String(error);host.refresh();}
      finally{anchor?.remove();}
    };
    const openComposition=panel.querySelector<HTMLButtonElement>('[data-series-open-composition]');
    if(openComposition)openComposition.onclick=()=>{
      if(!current())return;const target=document.getElementById('species-composition-panel');if(!target)return;
      for(let parent:HTMLElement|null=target;parent;parent=parent.parentElement)if(parent instanceof HTMLDetailsElement)parent.open=true;
      host.openComposition(entry!.anchorId);target.scrollIntoView({block:'nearest',behavior:'smooth'});
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-activate]'))button.onclick=()=>{
      if(!current())return;const id=button.dataset.seriesActivate;if(!id||!owner?.series?.entries.some(item=>item.anchorId===id))return;
      const currentEntry=annualSpeciesSeriesAt(owner.series,host.getDate()).entries.find(item=>item.anchorId===id);
      if(currentEntry?.status==='derived')host.activate(id,host.getDate());
    };
    const review=panel.querySelector<HTMLButtonElement>('[data-series-review]');if(review)review.onclick=()=>{if(current())host.review();};
    const clear=panel.querySelector<HTMLButtonElement>('[data-series-clear]');if(clear)clear.onclick=()=>{if(identityCurrent())host.clear();};
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-remove]'))button.onclick=()=>{
      if(!current())return;const id=button.dataset.seriesRemove;if(id&&owner?.series?.entries.some(item=>item.anchorId===id))host.remove(id);
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-anchor]'))button.onclick=()=>{
      if(!current())return;const id=button.dataset.seriesAnchor;if(!id||!owner?.series?.entries.some(item=>item.anchorId===id))return;
      Object.assign(s,state(),{anchorId:id});host.refresh();
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-sample]'))button.onclick=()=>{
      if(!current()||!entry)return;const index=Number(button.dataset.seriesSample),rows=entry.attachment.refinement.rows as JsonObject[];
      if(!Number.isSafeInteger(index)||index<0||index>=rows.length)return;s.sample=index;s.assignmentPage=0;host.refresh();
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-seek]'))button.onclick=()=>{
      if(!current()||!entry)return;const index=Number(button.dataset.seriesSeek),row=(entry.attachment.refinement.rows as JsonObject[])[index];
      if(Number.isSafeInteger(index)&&index>=0&&row?.status==='derived')host.seek(BigInt(row.effectiveNs));
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-page]'))button.onclick=()=>{
      if(!current()||!entry)return;const kind=button.dataset.seriesPage,delta=Number(button.dataset.delta);if(delta!==1&&delta!==-1)return;
      const r=entry.attachment.refinement;
      if(kind==='samplePage')s.samplePage=clampPage(s.samplePage+delta,r.rows.length);
      else if(kind==='gapPage')s.gapPage=clampPage(s.gapPage+delta,r.gaps.length);
      else if(kind==='assignmentPage')s.assignmentPage=clampPage(s.assignmentPage+delta,r.rows[s.sample]?.population?.assignments.length??0);
      else if(kind==='currentAssignmentPage'){
        const series=owner?.series;if(!series)return;
        const row=annualSpeciesSeriesAt(series,host.getDate()).entries.find(item=>item.anchorId===entry.anchorId)?.row;
        s.currentAssignmentPage=clampPage(s.currentAssignmentPage+delta,row?.population?.assignments.length??0);
      }else return;host.refresh();
    };
    for(const button of panel.querySelectorAll<HTMLButtonElement>('[data-series-download]'))button.onclick=()=>{
      if(!current()||!entry)return;const role=button.dataset.seriesDownload as AnnualSpeciesFileRole;if(!ROLES.includes(role))return;
      let anchor:HTMLAnchorElement|null=null,url:string|null=null;
      try{
        this.downloadError=null;
        for(const previous of this.urls)URL.revokeObjectURL(previous);this.urls.clear();
        url=URL.createObjectURL(new Blob([entry.attachment.originals[role].slice().buffer],{type:'application/json'}));this.urls.add(url);
        anchor=document.createElement('a');anchor.href=url;anchor.download=FILENAMES[role];document.body.append(anchor);anchor.click();
        const retained=url;setTimeout(()=>{URL.revokeObjectURL(retained);this.urls.delete(retained);},1000);
      }catch(error){
        if(url){URL.revokeObjectURL(url);this.urls.delete(url);}this.downloadError=error instanceof Error?error.message:String(error);host.refresh();
      }finally{anchor?.remove();}
    };
  }
}
