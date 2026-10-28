import type {AnnualSpeciesAttachment} from './annual-species-population-import.ts';
import type {JsonObject} from './species-composition-sources.ts';
import {annualSpeciesBiologicalInterval,type AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import {annualSpeciesEvolutionHtml,annualEvolutionViewState,type AnnualEvolutionViewState} from './annual-species-evolution-view.ts';
import type {AnnualSpeciesEvolutionAttachment,AnnualEvolutionRow} from './annual-species-evolution-import.ts';
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
export const ANNUAL_SPECIES_PAGE_SIZE=25;
const PAGE=ANNUAL_SPECIES_PAGE_SIZE;
export type AnnualSpeciesViewState={selected:number;samplePage:number;assignmentPage:number;gapPage:number;date:string|null;evolution:AnnualEvolutionViewState};
export const annualSpeciesViewState=():AnnualSpeciesViewState=>({selected:0,samplePage:0,assignmentPage:0,gapPage:0,date:null,evolution:annualEvolutionViewState()});
export function annualSpeciesHtml(attachment:AnnualSpeciesAttachment|null,dateNs:bigint,view:'planet'|'universe',state:AnnualSpeciesViewState,busy:boolean,error:string|null,biology:AnnualSpeciesBiologyAttachment|null=null,biologyBusy=false,biologyError:string|null=null,evolution:AnnualSpeciesEvolutionAttachment|null=null,evolutionBusy=false,evolutionError:string|null=null,visualHtml:(row:AnnualEvolutionRow)=>string=()=> '',specimenHtml:(row:JsonObject)=>string=()=> '',lineageContextHtml:()=>string=()=> ''):string{
  const prefix=`civ-annual-species-${view}`;
  let body='';
  if(attachment){
    const r=attachment.refinement,rows=r.rows as JsonObject[],gaps=r.gaps as JsonObject[];
    const current=rows.findIndex(row=>row.effectiveNs===dateNs.toString());
    if(state.date!==dateNs.toString()){
      state.date=dateNs.toString();state.selected=current<0?0:current;state.samplePage=Math.floor(state.selected/PAGE);state.assignmentPage=0;
    }
    state.selected=Math.max(0,Math.min(state.selected,rows.length-1));
    const selected=rows[state.selected]!,atCurrent=selected.effectiveNs===dateNs.toString();
    const biologySource=biology?.refinementSha256===r.refinementSha256?biology:null;
    const biologicalCell=(row:JsonObject):string=>{
      const definition=biologySource?.definitions.find(item=>item.id===row.species.id&&item.revision===row.species.revision);
      if(!definition)return '<td>Ukendt · ingen separat reviewet eksakt definition.</td>';
      const within=annualSpeciesBiologicalInterval(definition,BigInt(selected.effectiveNs))==='within-authored-interval';
      return `<td>${escape(definition.name)} · ${escape(definition.id)}@${definition.revision}<br>Deklareret [${escape(definition.validFromNs)}, ${definition.validUntilNs===null?'ubundet':escape(definition.validUntilNs)}) ns<br>${within?'Inden for':'Uden for'} deklareret interval ved inspiceret sample ${escape(selected.effectiveNs)} ns<br>Lineage ${escape(definition.lineageId)} · forældre: ${definition.parents.length?definition.parents.map(parent=>`${escape(parent.id)}@${parent.revision}`).join(', '):'ingen deklarerede'}</td>`;
    };
    const assignments=selected.population?.assignments as JsonObject[]|undefined;
    const assignmentPages=Math.max(1,Math.ceil((assignments?.length??0)/PAGE));
    state.assignmentPage=Math.max(0,Math.min(state.assignmentPage,assignmentPages-1));
    const samplePages=Math.max(1,Math.ceil(rows.length/PAGE)),gapPages=Math.max(1,Math.ceil(gaps.length/PAGE));
    state.samplePage=Math.max(0,Math.min(state.samplePage,samplePages-1));state.gapPage=Math.max(0,Math.min(state.gapPage,gapPages-1));
    const nav=(kind:string,page:number,pages:number)=>pages>1?`<div class="mini-buttons"><button type="button" data-annual-${view}-page="${kind}" data-delta="-1" ${page===0?'disabled':''}>Forrige</button><span>Side ${page+1}/${pages}</span><button type="button" data-annual-${view}-page="${kind}" data-delta="1" ${page===pages-1?'disabled':''}>Næste</button></div>`:'';
    body=`<p class="code">Arc ${escape(r.target.arcId)} · lineage ${escape(r.target.lineageId)}<br>Præcist anker: år ${r.anchor.year} · ${escape(r.anchor.effectiveNs)} ns · budget ${escape(r.anchor.population.budget)}<br>Policy ${escape(r.policy.id)}<br>Aktiv parent i leveret ledger: ${escape(r.parents.compositionDecisionId)} · ${escape(r.parents.compositionRecordSha256)}<br>Refinement SHA-256: ${escape(r.refinementSha256)} · ekstra beholdte kildebytes ${attachment.sourceBytes}</p>
      <p>Aktuel eksakt Atlas-dato ${dateNs} ns: ${current<0?'ukendt · ingen leveret refinement-sample på dette tidspunkt':rows[current]!.status==='derived'?`leveret policy-fordeling ved år ${rows[current]!.year}`:`ukendt · ${escape(rows[current]!.reason)}`}.</p>
      ${current>=0&&current!==state.selected?`<button type="button" data-annual-${view}-inspect="${current}">Vis sample ved den aktuelle eksakte dato</button>`:''}
      <h5>${atCurrent?'Aktuel eksakt sample':'Valgt samplekontekst · gælder ikke den aktuelle Atlas-dato'}</h5>
      <p class="code">År ${selected.year} · ${escape(selected.effectiveNs)} ns · source tick ${escape(selected.sourceTick)}<br>Observeret arc-total: ${selected.observedArcPopulation===null?'ukendt':escape(selected.observedArcPopulation)}</p>
      ${selected.population?`<p>Fordeling efter fast anker-policy. Eksplicit ikke tilskrevet af policy: ${escape(selected.population.unassigned)} · arc-budget ${escape(selected.population.budget)}.</p>
        ${assignments!.length?`<table><thead><tr><th>Eksakt species-ID</th><th>Revision</th><th>Policy-count</th><th>Separat biologisk kildedeklaration</th></tr></thead><tbody>${assignments!.slice(state.assignmentPage*PAGE,(state.assignmentPage+1)*PAGE).map(row=>`<tr><td>${escape(row.species.id)}</td><td>${row.species.revision}</td><td>${escape(row.count)}</td>${biologicalCell(row)}</tr>`).join('')}</tbody></table>${nav('assignment',state.assignmentPage,assignmentPages)}`:'<p>Ingen species-tildelinger i policy; hele budgettet er eksplicit ikke tilskrevet.</p>'}`:`<p>Species-fordeling ukendt: ${escape(selected.reason)}. Observeret arc-total giver ingen automatisk species-fordeling.</p>`}
      ${lineageContextHtml()}
      ${specimenHtml(selected)}
      <h5>Valgfri eksakt Species bundle · separat biologisk kilde</h5>
      <label for="${prefix}-biology-file">Original komplet Species bundle.json · højst 4 MiB · skal matche refinementets præcise bundle-pin</label><input id="${prefix}-biology-file" type="file" accept=".json,application/json" ${busy||biologyBusy?'disabled':''}>
      <p role="status">${biologyBusy?'Genreviewer de fire annual-originaler og den præcise Species bundle…':biologyError?`Biologisk kilde afvist: ${escape(biologyError)}`:biologySource?`Original bundle SHA-256 ${biologySource.sha256} · ${biologySource.sourceBytes} bytes · alle eksakte anker-revisioner fundet.`:'Ingen separat biologisk kilde. Refinementets egne definitions/applicability-felter er fortsat not-loaded / unknown.'}</p>
      ${biologySource?`<button type="button" id="${prefix}-biology-original">Download eksakt original Species bundle</button>`:''}<button type="button" id="${prefix}-biology-clear" ${!biologySource&&!biologyBusy&&!biologyError?'disabled':''}>Ryd biologisk kilde / afventende læsning</button>
      <p>Intervaletiketter sammenligner kun de deklarerede intervaller med den inspicerede samples fulde ns-tid, ikke automatisk den aktuelle Atlas-dato. Counts flyttes aldrig til en nyere revision eller efterkommer. Refinement og dets not-loaded/unknown-felter ændres ikke. Ingen aktuel planettilstedeværelse, biologisk sandhed, artifact-byte-closure eller rettigheder verificeres.</p>
      ${annualSpeciesEvolutionHtml(attachment,biologySource,evolution,dateNs,view,state.evolution,evolutionBusy,evolutionError,visualHtml)}
      <button type="button" data-annual-${view}-seek="${state.selected}">Gå til denne præcise sampledato · år ${selected.year}</button>
      <h5>Leverede samples · øvrige tidspunkter er ukendte</h5><div class="mini-buttons">${rows.slice(state.samplePage*PAGE,(state.samplePage+1)*PAGE).map((row,offset)=>`<button type="button" data-annual-${view}-inspect="${state.samplePage*PAGE+offset}" ${state.samplePage*PAGE+offset===state.selected?'aria-current="true"':''}>År ${row.year} · ${row.status==='derived'?'policy-fordeling':'ukendt'}<small>${escape(row.effectiveNs)} ns</small></button>`).join('')}</div>${nav('sample',state.samplePage,samplePages)}
      <h5>Eksplicitte ukendte huller</h5>${gaps.length?`<ul>${gaps.slice(state.gapPage*PAGE,(state.gapPage+1)*PAGE).map(gap=>`<li>År ${gap.fromYear}–${gap.untilYear}, inklusive · ${escape(gap.reason)}</li>`).join('')}</ul>${nav('gap',state.gapPage,gapPages)}`:'<p>Ingen huller mellem leverede samples; dette etablerer ingen historisk dækning.</p>'}<p>Uden for år ${r.coverage.fromYear}–${r.coverage.untilYear} er refinement ukendt. Mellem præcise sampledatoer er tilstanden ukendt.</p>
      <details><summary>Originale vedhæftningspins</summary><ul>${Object.entries(attachment.pins).map(([role,pin])=>`<li>${escape(role)}: ${pin.byteLength} bytes · ${pin.sha256}</li>`).join('')}</ul></details>
      <button type="button" id="${prefix}-clear">Ryd annual species-vedhæftning</button>`;
  }
  return `<section id="${prefix}"><h4>Årlige species-counts · eksplicit fast scenario-policy</h4>
    <p>Counts fordeler leverede Civ arc-totaler efter et valgt anker. Refinementets biologi/applicability forbliver ukendt; en valgfri separat Species-kilde kan sammenligne deklarerede intervaller ved den inspicerede sample. Der etableres ingen beboere, demografi, migration, kontinuitet, evolutionær årsag, verificeret historik eller provider.</p>
    <label for="${prefix}-files">Vælg de fire CLI-originaler samlet: refinement.json, species-composition-ledger.json, composition-source.json og annual-body.json. Fælles register: højst 32 MiB beholdte kildebytes.</label>
    <input id="${prefix}-files" type="file" multiple accept=".json,application/json" ${busy?'disabled':''}>
    <p id="${prefix}-status" role="status">${busy?'Læser præcise originaler og genberegner policy…':error?`Annual species-vedhæftning afvist: ${escape(error)}`:attachment?'Hele refinement matcher uafhængig byte/context-review og policy-genberegning.':'Ingen annual species-vedhæftning indlæst.'}</p><div id="${prefix}-result">${body}</div></section>`;
}
