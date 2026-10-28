/** Atlas-owned discrete review view over retained Civ artifacts. No new ledger. */
import type {CivilizationAllocationAttachment} from './civilization-allocation-import.ts';
import {civilizationCanonicalJson as canonical} from './civilization-observation-canonical.ts';
import type {AtlasSettlementBinding} from './atlas-settlement-binding.ts';
import {YEAR_NS,type Ns} from './world-time.ts';
type Row=Record<string,any>;
export type SettlementSampleSelection={identity:string;page:number};
export type SettlementSampleBinding={binding:AtlasSettlementBinding;sha256:string;current:boolean};
export const settlementSampleSelection=():SettlementSampleSelection=>({identity:'',page:0});
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const PAGE=25;
export function settlementSampleIdentity(record:Row,destination:Row):string {
  const o=record.observation;
  return canonical({sources:record.sources,body:o.body,provenance:o.provenance,interval:o.interval,
    arcId:o.arc.id,lineageId:o.arc.lineageId,regionId:destination.regionId,cellId:destination.cellId,
    siteId:destination.siteId,settlementId:destination.settlementId});
}
export function settlementSampleIdentities(attachment:CivilizationAllocationAttachment) {
  const result=new Map<string,{key:string;destination:Row;record:Row}>();
  // Replaced-only identities stay in the separate complete-history inspector;
  // they cannot masquerade as a current series containing unknown/absent rows.
  for(const {record} of attachment.residents){
    for(const region of record.allocations)for(const cell of region.cells)for(const settlement of cell.settlements){
      const destination={kind:'settlement',regionId:region.regionId,cellId:cell.cellId,siteId:cell.siteId,settlementId:settlement.id};
      const key=settlementSampleIdentity(record,destination);
      if(!result.has(key))result.set(key,{key,destination,record});
    }
  }
  return [...result.values()];
}
export function settlementSampleTimelineHtml(attachment:CivilizationAllocationAttachment,source:Row,origin:Ns,date:Ns,
  view:string,state:SettlementSampleSelection,bindings:readonly SettlementSampleBinding[],atlas:{universeSeed:string;bodyAddress:string}):string {
  const identities=settlementSampleIdentities(attachment),selected=identities.find(item=>item.key===state.identity);
  const count=source.observations.length,pages=Math.max(1,Math.ceil(count/PAGE));
  state.page=Math.max(0,Math.min(state.page,pages-1));
  // A numeric identity chooser keeps markup bounded even for large histories.
  const index=selected?identities.indexOf(selected):-1;
  let html=`<section aria-label="Discrete settlement sample review"><h4>Settlement · separate eksakte samples</h4>
    <p>Vælg én fuld Civ-identitet. Hver række er et særskilt review ved en leveret sampledato. Manglende beslutning, art eller binding er ukendt; mellemrum udleder ingen nulværdi, interpolation, migration, historisk bopæl eller kontinuerlig beboelse.</p>
    <p>Identitetsvalget bruger aktive resident-beslutninger i den leverede historik. Erstattede beslutninger kan inspiceres separat i historikkontrollerne nedenfor.</p>
    <label for="civ-settlement-sample-${view}-identity">Settlement-identitet fra aktive beslutninger (1–${identities.length}; tomt = intet valg)</label>
    <input id="civ-settlement-sample-${view}-identity" type="number" min="1" max="${Math.max(1,identities.length)}" step="1" value="${index<0?'':index+1}" ${identities.length?'':'disabled'}>
    <details ${selected?'':'open'}><summary>Identitetsvalg · op til ${PAGE} navngivne valg omkring indekset</summary>
    ${identities.slice(Math.max(0,index<0?0:Math.floor(index/PAGE)*PAGE),Math.max(0,index<0?0:Math.floor(index/PAGE)*PAGE)+PAGE).map(item=>{
      const ordinal=identities.indexOf(item);
      return `<button type="button" data-civ-settlement-sample-${view}-identity="${ordinal}">${ordinal+1} · ${escape(item.destination.settlementId)}<small>${escape(item.destination.regionId)} / ${escape(item.destination.cellId)} / ${escape(item.destination.siteId)} · ${escape(item.record.observation.arc.id)} · ${escape(item.record.observation.arc.lineageId)}</small></button>`;
    }).join('')}</details>`;
  if(!selected)return html+'<p>Ingen settlement valgt. Cell-residuals er ikke settlements.</p></section>';
  html+=`<p class="code">${escape(selected.destination.settlementId)} · ${escape(selected.destination.regionId)} / ${escape(selected.destination.cellId)} / ${escape(selected.destination.siteId)}<br>Body ${escape(selected.record.observation.body)} · arc ${escape(selected.record.observation.arc.id)} · lineage ${escape(selected.record.observation.arc.lineageId)}<br>Identitetens kilde-review: ${escape(attachment.residents.find(row=>row.record===selected.record)?.status??'ukendt')}</p>
    <details><summary>Fuld valgt identitet og præcise kildepins</summary><pre class="code">${escape(state.identity)}</pre></details>
    <label for="civ-settlement-sample-${view}-page">Sampleside (1–${pages}) · op til ${PAGE} leverede datoer</label><input id="civ-settlement-sample-${view}-page" type="number" min="1" max="${pages}" value="${state.page+1}" step="1">
    <p>Aktuel Atlas-dato ${date} ns. Rækkernes tællinger tilhører kun deres egne eksakte datoer; et datovalg flytter kun Atlas-tiden. En binding og et Show/preview kræver eget frisk review og eksplicit valg.</p>`;
  for(const sample of source.observations.slice(state.page*PAGE,(state.page+1)*PAGE)){
    const ns=origin+BigInt(sample.year)*YEAR_NS;
    const resident=attachment.residents.find(row=>row.record.observation.year===sample.year&&
      settlementSampleIdentity(row.record,selected.destination)===state.identity);
    const cell=resident?.record.allocations.find((r:Row)=>r.regionId===selected.destination.regionId)?.cells.find((c:Row)=>
      c.cellId===selected.destination.cellId&&c.siteId===selected.destination.siteId);
    const settlement=cell?.settlements.find((s:Row)=>s.id===selected.destination.settlementId);
    const current=resident?.status==='current-supplied-sources-only'&&!!settlement;
    const cohort=attachment.cohorts.find(row=>row.record.parents.residentAllocation.recordSha256===resident?.record.recordSha256);
    const destination=cohort?.record.destinations.find((d:Row)=>d.kind==='settlement'&&d.regionId===selected.destination.regionId&&
      d.cellId===selected.destination.cellId&&d.siteId===selected.destination.siteId&&d.settlementId===selected.destination.settlementId);
    const speciesCurrent=current&&cohort?.status==='current-supplied-sources-only'&&!!destination;
    const exactBindings=bindings.filter(({binding:b})=>b.atlas.sampleNs===ns.toString()&&
      b.atlas.originNs===origin.toString()&&b.atlas.universeSeed===atlas.universeSeed&&b.atlas.bodyAddress===atlas.bodyAddress&&
      b.sources.allocationOriginal.sha256===attachment.sha256&&b.sources.allocationOriginal.byteLength===attachment.sourceBytes&&
      b.observation.year===sample.year&&b.observation.labBody===selected.record.observation.body&&
      b.observation.arcId===selected.record.observation.arc.id&&b.observation.lineageId===selected.record.observation.arc.lineageId&&
      b.parents.residentAllocationRecordSha256===resident?.record.recordSha256&&canonical(b.destination)===canonical(selected.destination));
    html+=`<article><h5>År ${sample.year} · ${ns} ns ${date===ns?'· aktuel præcis dato':''}</h5>
      <button type="button" data-civ-settlement-sample-${view}-seek="${sample.year}">Vælg præcis sampledato</button>
      <p>Resident-review: ${escape(resident?.status??'ukendt · ingen aktiv beslutning ved denne sample')}${resident&&!settlement?' · settlement ikke eksplicit leveret; antal ukendt':''}<br>Residents: ${escape(current?settlement.residents:'ukendt')}<br>Cell unallocated: ${escape(current?cell.unallocated:'ukendt')} · ikke tildelt settlement</p>
      <p>Cohort-review: ${escape(cohort?.status??'ukendt · ingen aktiv cohort med denne præcise resident-parent')}<br>Destination speciesUnassigned: ${escape(speciesCurrent?destination.speciesUnassigned:'ukendt')}<br>Arc proposal unassigned: ${escape(speciesCurrent?cohort!.record.parents.speciesComposition.proposal.population.unassigned:'ukendt')}</p>`;
    if(speciesCurrent)html+=`<p>Positive artsassignments ved denne destination: ${destination.assignments.length?`viser ${Math.min(PAGE,destination.assignments.length)} af ${destination.assignments.length}`:'ingen positive rækker leveret; artsforekomst udledes ikke'}</p><ul>${destination.assignments.slice(0,PAGE).map((a:Row)=>`<li>${escape(a.species.id)}@${a.species.revision}: ${escape(a.count)}</li>`).join('')}</ul>
      <p>Eksplicitte arc-species notLocated (ingen destination): viser ${Math.min(PAGE,cohort!.record.notLocated.length)} af ${cohort!.record.notLocated.length}</p><ul>${cohort!.record.notLocated.slice(0,PAGE).map((a:Row)=>`<li>${escape(a.species.id)}@${a.species.revision}: ${escape(a.count)}</li>`).join('')}</ul>
      <p>Hele artslisten er beholdt og reviewed. Brug cohort-historik, destination og artsindeks nedenfor til alle rækker, herunder dem uden for dette udsnit.</p>`;
    if(resident)html+=`<details><summary>Præcise beslutninger for denne sample</summary><p class="code">Resident ${escape(resident.record.decision.id)} · SHA-256 ${escape(resident.record.recordSha256)}<br>Cohort ${escape(cohort?.record.decision.id??'ukendt')} · SHA-256 ${escape(cohort?.record.recordSha256??'ukendt')}</p></details>`;
    html+=`<p>Binding for præcis sample: ${exactBindings.length?exactBindings.map(b=>`${escape(b.binding.decision.id)} · ${b.current?'frisk reviewed ved aktuel præcis dato':'beholdt original; frisk review ved denne dato kræves'} · SHA-256 ${escape(b.sha256)}`).join('<br>'):'ukendt · ingen separat original knyttet til denne parent/destination/dato'}. Kun et forfattet punkt/illustration.</p></article>`;
  }
  return html+'</section>';
}
