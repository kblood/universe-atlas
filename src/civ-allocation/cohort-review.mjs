/** Atlas browser adaptation of Civ cohort ledger v1 semantic review.
 * Source and parent context is supplied only by the Atlas reviewed boundary. */
/** Pure authored cohort decisions. No IO, model replay, automatic targeting,
 * species inference, geographic placement or simulation/population mutation. */
import {canonicalBytes, canonicalString, compare, wellFormed, hash} from './support.ts';

export const SETTLEMENT_SPECIES_ALLOCATION_VERSION = 'civ-settlement-species-allocation-1';
export const SETTLEMENT_SPECIES_LEDGER_VERSION = 'civ-settlement-species-allocation-ledger-1';
const MIB = 1024 * 1024, ENCODING = 'civ-canonical-json-utf8-no-newline';
const VERIFICATION = Object.freeze({sourceBytesVerified: false, simulationReplayed: false, eventSemanticsVerified: false,
  thresholdHistoryVerified: false, settlementExistenceVerified: false, speciesDefinitionsVerified: false,
  speciesApplicabilityVerified: false, speciesAssignmentVerified: false, biologicalTruthVerified: false, atlasBindingVerified: false});
const EFFECTS = Object.freeze({simulationStateChanged: false, populationStateChanged: false, settlementFoundingEstablished: false,
  continuityEstablished: false, historicalMembershipEstablished: false, migrationEstablished: false, physicalPlacementEstablished: false});
const MEANING = Object.freeze({assignments: 'partial-authored-scenario-cohorts',
  speciesUnassigned: 'destination-residents-not-attributed-to-a-species-by-this-decision',
  notLocated: 'adopted-known-species-not-attributed-to-a-destination-by-this-decision',
  cellResidual: 'residents-not-assigned-to-a-settlement-by-the-parent-decision',
  temporal: 'one-exact-observation-no-interpolation-inheritance-or-relocation'});
const fail = message => { throw new TypeError(`Settlement species allocation: ${message}`); };
const same = (a, b) => canonicalString(a) === canonicalString(b);
function pattern(value, expression, label) {
  if (typeof value !== 'string' || !expression.test(value)) fail(`invalid ${label}`);
  return value;
}
const digest = (value, label) => pattern(value, /^[a-f0-9]{64}(?![\s\S])/, label);
const id = (value, label) => pattern(value, /^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/, label);
const count = (value, label) => BigInt(pattern(value, /^(0|[1-9][0-9]{0,4095})(?![\s\S])/, label));
function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || Object.is(value, -0) || value < min || value > max) fail(`invalid ${label}`);
}
function text(value, label, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || !wellFormed(value) || value.length > max) fail(`invalid ${label}`);
}
function record(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length ||
      keys.some(key => !Object.hasOwn(value, key))) fail(`missing/extra fields in ${label}`);
  return value;
}
function list(value, max, label) {
  if (!Array.isArray(value) || value.length > max) fail(`invalid ${label} array`);
  return value;
}
function bytes(value, label) {
  const result = canonicalBytes(value);
  if (result.length > 32 * MIB) fail(`${label} exceeds 32 MiB canonical UTF-8`);
  return result;
}
function decision(value) {
  record(value, ['id', 'author', 'policy', 'rationale', 'choice', 'replaces'], 'editor decision');
  id(value.id, 'decision ID'); text(value.author, 'author declaration', 256); text(value.rationale, 'rationale');
  record(value.policy, ['id', 'version', 'rationale'], 'policy');
  id(value.policy.id, 'policy ID'); text(value.policy.version, 'policy version', 128); text(value.policy.rationale, 'policy rationale');
  if (value.choice === 'choose') { if (value.replaces !== null) fail('choose requires null replacement'); }
  else if (value.choice === 'replace') {
    record(value.replaces, ['id', 'recordSha256'], 'replacement'); id(value.replaces.id, 'replacement ID'); digest(value.replaces.recordSha256, 'replacement digest');
  } else fail('explicit choose/replace required');
}
function sourcePins(value) {
  record(value, ['spatial', 'annualBody', 'compositionSource'], 'source pins');
  for (const [key, versions] of [['spatial', ['civ-lab-annual-spatial-observations-1']],
    ['annualBody', ['civ-lab-annual-body-observations-2']],
    ['compositionSource', ['civ-lab-annual-body-observations-2', 'civ-lab-annual-body-observation-bundle-1']]]) {
    const p = record(value[key], ['schemaVersion', 'encoding', 'sha256', 'byteLength'], 'canonical source pin');
    if (!versions.includes(p.schemaVersion) || p.encoding !== ENCODING) fail('unsupported source pin');
    digest(p.sha256, 'source digest'); integer(p.byteLength, 1, key === 'spatial' ? 32 * MIB : 16 * MIB, 'source byte length');
  }
}
function join(composition, residents) {
  if (composition.observationKey !== residents.observationKey) fail('parent observations differ');
  const c = composition.observation, r = residents.observation;
  const {sampledState, regions, ...arc} = r.arc;
  if (!same(c.provenance, r.provenance) || c.body !== r.body || c.sampleYear !== r.year || c.sourceTick !== r.sourceTick ||
      !same(c.interval, r.interval) || !same(c.annualOutcome, r.annualOutcome) || !same(c.arc, arc)) fail('parent observation snapshots disagree');
  integer(r.year, 0, 2000000, 'exact sample year');
  for (const year of Object.values(r.interval)) integer(year, 0, 2000000, 'interval year');
  // Both parents already checked their own conflict keys and exact clock rules.
  return composition.observationKey;
}
const destinationKey = value => canonicalString([value.regionId, value.cellId, value.kind, value.settlementId]);
function destinationBudgets(residents) {
  let cells = 0, settlements = 0;
  const result = [];
  for (const region of list(residents.allocations, 256, 'regions')) {
    for (const cell of region.cells) {
      if (++cells > 4096) fail('more than 4096 cells');
      const base = {regionId: region.regionId, cellId: cell.cellId, siteId: cell.siteId};
      result.push({...base, kind: 'cell-residual', settlementId: null, budget: cell.unallocated});
      for (const settlement of cell.settlements) {
        if (++settlements > 4096) fail('more than 4096 settlements');
        result.push({...base, kind: 'settlement', settlementId: settlement.id, budget: settlement.residents});
      }
    }
  }
  return result.sort((a, b) => compare(destinationKey(a), destinationKey(b)));
}
function cohorts(destinations, notLocated, species, residents) {
  const assignments = list(species.proposal.population.assignments, 1024, 'known species');
  const known = new Map(assignments.map(entry => [entry.species.id, {species: entry.species, total: count(entry.count, 'adopted species total'), located: 0n}]));
  const expected = destinationBudgets(residents);
  list(destinations, 8192, 'complete destinations');
  if (destinations.length !== expected.length) fail('every settlement and explicit cell residual requires a destination');
  let budget = 0n, unassigned = 0n, nonzero = 0;
  for (let index = 0; index < expected.length; index++) {
    const d = record(destinations[index], ['regionId', 'cellId', 'siteId', 'kind', 'settlementId', 'budget', 'assignments', 'speciesUnassigned'], 'destination');
    const {assignments: rows, speciesUnassigned, ...identity} = d;
    if (!same(identity, expected[index])) fail('destination identity/order/budget differs from resident parent');
    let total = count(speciesUnassigned, 'local speciesUnassigned'); unassigned += total;
    let previous = null;
    for (const row of list(rows, 1024, 'sparse known-species rows')) {
      record(row, ['species', 'count'], 'known-species cohort');
      const adopted = known.get(row.species?.id);
      if (!adopted || !same(row.species, adopted.species) || previous !== null && previous >= row.species.id) fail('species must be exact adopted revisions, sorted and unique');
      previous = row.species.id;
      const n = count(row.count, 'located species count');
      if (!n || ++nonzero > 65536) fail('only positive sparse rows, at most 65,536, are supported');
      adopted.located += n; total += n;
    }
    const n = count(d.budget, 'destination budget');
    if (total !== n) fail('assigned species plus speciesUnassigned must equal each destination budget');
    budget += n;
  }
  const arcBudget = count(species.proposal.population.budget, 'arc budget');
  if (budget !== arcBudget || budget !== count(residents.observation.arc.population, 'resident arc budget')) fail('destinations must conserve the complete exact arc population');
  list(notLocated, 1024, 'explicit notLocated rows');
  if (notLocated.length !== assignments.length) fail('notLocated requires exactly one row for every known species, including zero');
  let remainder = 0n, adoptedTotal = 0n;
  for (let index = 0; index < assignments.length; index++) {
    const row = record(notLocated[index], ['species', 'count'], 'notLocated row'), actual = assignments[index];
    if (!same(row.species, actual.species)) fail('notLocated species/order/revision differs from adoption');
    const n = count(row.count, 'notLocated count'), adopted = known.get(row.species.id);
    if (adopted.located + n !== adopted.total) fail('destination counts plus notLocated must equal each adopted species total');
    remainder += n; adoptedTotal += adopted.total;
  }
  const proposalUnassigned = count(species.proposal.population.unassigned, 'arc proposal unassigned');
  if (adoptedTotal + proposalUnassigned !== arcBudget || unassigned !== remainder + proposalUnassigned) fail('arc composition or aggregate residual closure mismatch');
}
async function replay(ledger, reviewed) {
  record(ledger, ['version', 'records'], 'cohort ledger');
  if (ledger.version !== SETTLEMENT_SPECIES_LEDGER_VERSION) fail('unsupported cohort ledger');
  list(ledger.records, 1024, 'cohort ledger records'); bytes(ledger, 'cohort ledger');
  const active = new Map(), ids = new Set();
  for (const entry of ledger.records) {
    record(entry, ['version', 'scope', 'admission', 'observationKey', 'parents', 'sources', 'destinations', 'notLocated', 'decision',
      'atlasPlacement', 'populationMeaning', 'verification', 'effects', 'recordSha256'], 'cohort record');
    if (entry.version !== SETTLEMENT_SPECIES_ALLOCATION_VERSION || entry.scope !== 'authored-scenario' || entry.admission !== 'accepted-partial-scenario-cohorts-only' ||
        entry.atlasPlacement !== 'not-bound' || !same(entry.populationMeaning, MEANING) || !same(entry.verification, VERIFICATION) || !same(entry.effects, EFFECTS)) fail('unsupported cohort declaration/meaning or asserted verification/effects');
    record(entry.parents, ['speciesComposition', 'residentAllocation'], 'exact parent snapshots');
    const s = entry.parents.speciesComposition, r = entry.parents.residentAllocation;
    if (!same(reviewed.speciesHistory.get(s.recordSha256) ?? null, s) || !same(reviewed.residentHistory.get(r.recordSha256) ?? null, r)) fail('parent snapshot absent/altered in complete supplied parent history');
    if (entry.observationKey !== join(s, r)) fail('cohort observation key differs from exact parents');
    sourcePins(entry.sources);
    if (!same(entry.sources.spatial, r.sources.spatial) || !same(entry.sources.annualBody, r.sources.annualBody)) fail('cohort source pins differ from resident parent');
    if (entry.sources.compositionSource.schemaVersion !== s.observation.sourceFormat) fail('composition source format differs from adopted source');
    cohorts(entry.destinations, entry.notLocated, s, r); decision(entry.decision);
    digest(entry.recordSha256, 'cohort record digest');
    const {recordSha256, ...body} = entry;
    if (await hash(body) !== recordSha256) fail('cohort record digest mismatch');
    const choice = entry.decision, current = active.get(entry.observationKey);
    if (ids.has(choice.id)) fail('cohort decision ID reused');
    ids.add(choice.id);
    if (choice.choice === 'choose') { if (current) fail('explicit replacement required for this exact observation'); }
    else if (!current || choice.replaces.id !== current.decision.id || choice.replaces.recordSha256 !== current.recordSha256) fail('replacement must pin the active cohort decision for this exact observation');
    active.set(entry.observationKey, entry);
  }
  return [...active.values()].sort((a, b) => compare(a.observationKey, b.observationKey));
}
function currentness(active, reviewed, ctx) {
  return active.map(entry => {
    const s = reviewed.speciesActive.get(entry.observationKey), r = reviewed.residentActive.get(entry.observationKey);
    const stale = s?.recordSha256 !== entry.parents.speciesComposition.recordSha256 || r?.recordSha256 !== entry.parents.residentAllocation.recordSha256;
    return {record: entry, status: stale ? 'stale-parent' : entry.observationKey !== ctx.key ? 'not-reviewed-other-observation' :
      same(entry.sources, ctx.sources) ? 'current-supplied-sources-only' : 'stale-source-context'};
  });
}

export {join, sourcePins, replay, currentness};
