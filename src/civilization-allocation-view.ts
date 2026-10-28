import type {CivilizationAllocationAttachment,AllocationReviewRow} from './civilization-allocation-import.ts';
import type {Ns} from './world-time.ts';
import {YEAR_NS} from './world-time.ts';
import {civilizationCanonicalJson as canonical} from './civilization-observation-canonical.ts';
export type AllocationViewSelection={resident:number;cell:number;cohort:number;destination:number;species:number};
export const allocationViewSelection=():AllocationViewSelection=>({resident:0,cell:0,cohort:0,destination:0,species:0});
const escape=(v:unknown)=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function allocationReviewHtml(attachment:CivilizationAllocationAttachment,dateNs:Ns,originNs:Ns,
  view:string,state:AllocationViewSelection,source:Readonly<Record<string,any>>):string {
  const matches=(o:any)=>o.body===source.body&&canonical(o.provenance)===canonical(source.provenance)&&canonical(o.interval)===canonical(source.interval);
  const residents=attachment.document.residentAllocationLedger??attachment.document;
  const residentRows:AllocationReviewRow[]=residents.records.map((record:any)=>attachment.residents.find(row=>row.record.recordSha256===record.recordSha256)??{record,status:'replaced-in-supplied-ledger'});
  const cohortRows:AllocationReviewRow[]=(attachment.document.ledger?.records??[]).map((record:any)=>attachment.cohorts.find(row=>row.record.recordSha256===record.recordSha256)??{record,status:'replaced-in-supplied-ledger'});
  const choose=(key:keyof AllocationViewSelection,max:number,label:string)=>{
    state[key]=Math.max(0,Math.min(state[key],Math.max(0,max-1)));
    return max?`<label for="civ-allocation-${view}-${key}">${escape(label)} (1–${max})</label><input id="civ-allocation-${view}-${key}" data-allocation-max="${max}" type="number" min="1" max="${max}" step="1" value="${state[key]+1}">`:'';
  };
  const header=(entry:AllocationReviewRow,cohort:boolean)=>{
    const record=entry.record,o=cohort?record.parents.residentAllocation.observation:record.observation;
    const exact=originNs+BigInt(o.year)*YEAR_NS;
    return `<p class="code">Status: ${escape(entry.status)}<br>Decision: ${escape(record.decision.id)} · ${escape(record.decision.choice)}<br>Record SHA-256: ${escape(record.recordSha256)}<br>Observation key: ${escape(record.observationKey)}<br>Body ${escape(o.body)} · arc ${escape(o.arc.id)}<br>Eksakt år ${o.year} · sourceTick ${escape(o.sourceTick)} · ${matches(o)?`Atlas sample ${exact} ns`:`No Atlas date binding for this retained context`}</p>
      <p>Forfatterdeklaration: ${escape(record.decision.author)} · ${escape(record.decision.rationale)}</p>
      <details><summary>Eksakte kildepins og beslutningsdeklaration</summary><pre class="code">${escape(JSON.stringify({sources:record.sources,decision:record.decision},null,2))}</pre></details>`+
      (!matches(o)?'<p>Dette historiske snapshot har en anden body/provenance/interval-kontekst; ingen Atlas-dato eller aktuel allocation tildeles.</p>':dateNs!==exact?`<p>Ingen allocation ved den aktuelle dato. Denne beslutning gælder kun den præcise sampledato; ingen årsinterval, carry-forward eller interpolation.</p>${source.observations.some((row:any)=>row.year===o.year)?`<button type="button" data-civ-allocation-${view}-seek="${o.year}">Gå til præcis leveret allocation-sample</button>`:''}`:'');
  };
  let html=`<p class="code">Original attachment SHA-256: ${attachment.sha256} · ${attachment.sourceBytes} kildebytes</p>
    <p>Komplet leveret historik beholdes. Hashes kontrollerer konsistens; forfatter, originale kildebytes, simulation, biologi og fysisk placering er ikke verificeret.</p>`;
  html+=choose('resident',residentRows.length,'Resident-beslutning i komplet historik');
  const resident=residentRows[state.resident];
  if(resident){
    html+=header(resident,false);
    const r=resident.record,o=r.observation;
    if(matches(o)&&dateNs===originNs+BigInt(o.year)*YEAR_NS){
      const cells=r.allocations.flatMap((region:any)=>region.cells.map((cell:any)=>({...cell,regionId:region.regionId})));
      html+=choose('cell',cells.length,'Resident-celle');const cell=cells[state.cell];
      if(cell)html+=`<p class="code">Region ${escape(cell.regionId)}<br>Celle ${escape(cell.cellId)}<br>Logisk site ${escape(cell.siteId)}<br>unallocated: ${escape(cell.unallocated)} · ikke tildelt en bosættelse af denne beslutning</p>
        <p>Forfattede bosættelser (nul beboere beholdes):</p><ul>${cell.settlements.map((s:any)=>`<li>${escape(s.id)} · residents ${escape(s.residents)} · ${escape(s.rationale)}</li>`).join('')}</ul>`;
    }
  }else html+='<p>Ingen aktive resident-beslutninger i den leverede historik.</p>';
  html+=choose('cohort',cohortRows.length,'Cohort-beslutning i komplet historik');
  const cohort=cohortRows[state.cohort];
  if(cohort){
    html+=header(cohort,true);
    const c=cohort.record,o=c.parents.residentAllocation.observation;
    html+=`<p class="code">Præcis resident-parent: ${escape(c.parents.residentAllocation.recordSha256)}<br>Præcis composition-parent: ${escape(c.parents.speciesComposition.recordSha256)}</p>`;
    if(matches(o)&&dateNs===originNs+BigInt(o.year)*YEAR_NS){
      html+=choose('destination',c.destinations.length,'Cohort-destination');const d=c.destinations[state.destination];
      if(d)html+=`<p class="code">${escape(d.kind)} · ${escape(d.settlementId??'cell-residual (ingen settlementId)')}<br>Region ${escape(d.regionId)}<br>Celle ${escape(d.cellId)}<br>Logisk site ${escape(d.siteId)}<br>Resident-budget ${escape(d.budget)}<br>speciesUnassigned ${escape(d.speciesUnassigned)} · destinationens beboere uden artstildeling</p>`;
      html+=choose('species',c.notLocated.length,'Eksakt adopteret art/revision');const n=c.notLocated[state.species];
      if(n){
        const adopted=c.parents.speciesComposition.proposal.population.assignments[state.species];
        const located=d?.assignments.find((a:any)=>a.species.id===n.species.id);
        html+=`<p class="code">Art ${escape(n.species.id)} · revision ${n.species.revision}<br>Adopteret arc-total ${escape(adopted.count)}<br>Denne destination: ${escape(located?.count??'0')}<br>notLocated ${escape(n.count)} · denne arts adopterede antal uden destination</p>`;
      }
      html+=`<p class="code">Arc-proposal unassigned: ${escape(c.parents.speciesComposition.proposal.population.unassigned)}</p><p>unallocated, speciesUnassigned og notLocated er forskellige residualer. De udleder ingen fravær, ekstra art, migration eller individer.</p>`;
    }
  }
  return html;
}
