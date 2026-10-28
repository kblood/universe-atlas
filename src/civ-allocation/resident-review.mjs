/** Atlas browser adaptation of Civ resident ledger v1. Review only; no allocator.
 * See docs/settlement-allocation-import.md for source pins and differences. */
/** Pure Civ-owned scenario allocations. No IO, simulation, geography or source
 * byte authentication. Canonical parsed-artifact pins are computed here. */
import {canonicalBytes, canonicalString, compare, freezeCanonical, wellFormed, hash} from './support.ts';
const floorDiv=(a,b)=>{const q=a/b;return a<0n&&a%b!==0n?q-1n:q;};

export const SETTLEMENT_RESIDENT_ALLOCATION_VERSION = 'civ-settlement-resident-allocation-1';
export const SETTLEMENT_RESIDENT_LEDGER_VERSION = 'civ-settlement-resident-allocation-ledger-1';
const SPATIAL = 'civ-lab-annual-spatial-observations-1', ANNUAL = 'civ-lab-annual-body-observations-2';
const ENCODING = 'civ-canonical-json-utf8-no-newline', MIB = 1024 * 1024;
const fail = message => { throw new TypeError(`Settlement resident allocation: ${message}`); };
const same = (a, b) => canonicalString(a) === canonicalString(b);
function pattern(value, expression, label) {
  if (typeof value !== 'string' || !expression.test(value)) fail(`invalid ${label}`);
  return value;
}
const digest = (value, label) => pattern(value, /^[a-f0-9]{64}(?![\s\S])/, label);
const count = (value, label) => BigInt(pattern(value, /^(0|[1-9][0-9]{0,4095})(?![\s\S])/, label));
const tick = (value, label) => BigInt(pattern(value, /^(0|-?[1-9][0-9]{0,15})(?![\s\S])/, label));
const id = (value, label) => pattern(value, /^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/, label);
const localId = (value, label) => pattern(value, /^[A-Za-z0-9_.:-]{1,128}(?![\s\S])/, label);
function text(value, label, max = 4096) {
  if (typeof value !== 'string' || !value.trim() || !wellFormed(value) || value.length > max) fail(`invalid ${label}`);
  return value;
}
function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || Object.is(value, -0) || value < min || value > max) fail(`invalid ${label}`);
  return value;
}
const year = (value, label) => integer(value, -Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, label);
const era = value => integer(value, 0, 7, 'era');
function record(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length ||
      keys.some(key => !Object.hasOwn(value, key))) fail(`missing/extra fields in ${label}`);
  return value;
}
function list(value, max, label, min = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`invalid ${label} array`);
  return value;
}
function sorted(items, key, label) {
  for (let index = 1; index < items.length; index++) if (key(items[index - 1]) >= key(items[index])) fail(`${label} must be unique and sorted`);
}
function eventIds(value, label) {
  list(value, 20000, label).forEach(entry => text(entry, label, 65536)); sorted(value, entry => entry, label);
}
// Copy before inspecting caller data. Bounds apply to each public input value;
// source artifacts and ledgers additionally have exact canonical UTF-8 caps.
function json(value) {
  let nodes = 0, units = 0; const ancestors = new Set();
  function visit(current, depth) {
    if (++nodes > 1000000 || depth > 64) fail('JSON exceeds one-million-node/depth-64 budget');
    if (typeof current === 'string') {
      units += current.length;
      if (!wellFormed(current) || current.length > 65536 || units > 64 * MIB) fail('invalid/oversized JSON text');
      return current;
    }
    if (current === null || typeof current === 'boolean') return current;
    if (typeof current === 'number' && Number.isSafeInteger(current) && !Object.is(current, -0)) return current;
    if (!current || typeof current !== 'object' || ancestors.has(current)) fail('plain acyclic JSON data required');
    const array = Array.isArray(current), keys = Reflect.ownKeys(current);
    if (array ? Object.getPrototypeOf(current) !== Array.prototype || current.length > 250000 || keys.length !== current.length + 1
      : ![Object.prototype, null].includes(Object.getPrototypeOf(current))) fail('plain records and dense arrays required');
    const result = array ? [] : Object.create(null);
    ancestors.add(current);
    for (const key of keys) {
      if (array && key === 'length') continue;
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (typeof key !== 'string' || !wellFormed(key) || !descriptor || !('value' in descriptor) || !descriptor.enumerable ||
          array && !/^(0|[1-9][0-9]*)(?![\s\S])/.test(key)) fail('own enumerable JSON data required');
      // defineProperty preserves an inert own __proto__ key in plain records.
      Object.defineProperty(result, key, {value: visit(descriptor.value, depth + 1), enumerable: true, configurable: true, writable: true});
    }
    ancestors.delete(current);
    return result;
  }
  return visit(value, 0);
}
function bytes(value, limit, label) {
  const encoded = canonicalBytes(value);
  if (encoded.length > limit) fail(`${label} exceeds canonical UTF-8 byte budget`);
  return encoded;
}
function pin(value, version, max, label) {
  record(value, ['schemaVersion', 'encoding', 'sha256', 'byteLength'], label);
  if (value.schemaVersion !== version || value.encoding !== ENCODING) fail(`unsupported ${label}`);
  digest(value.sha256, `${label} digest`); integer(value.byteLength, 1, max, `${label} byte length`);
}
function provenance(value) {
  record(value, ['domainId', 'seed', 'modelVersion', 'inputBundleDigest', 'manifestDigest', 'recipeDigest', 'resultDigest', 'eventsDigest', 'validation'], 'provenance');
  text(value.domainId, 'domain ID', 128); text(value.seed, 'scenario seed', 1024); text(value.modelVersion, 'model version', 256);
  for (const key of ['inputBundleDigest', 'manifestDigest', 'recipeDigest', 'resultDigest', 'eventsDigest']) digest(value[key], key);
  if (value.validation !== 'source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed') fail('unsupported provenance validation declaration');
}
function interval(value) {
  record(value, ['fromYear', 'compiledUntilYear', 'configuredUntilYear'], 'interval');
  for (const key of Object.keys(value)) { year(value[key], key); if (value[key] % 10) fail('interval requires decade boundaries'); }
  if (value.fromYear > value.compiledUntilYear || value.compiledUntilYear > value.configuredUntilYear || value.fromYear >= value.configuredUntilYear) fail('invalid interval');
}
const SCOPES = Object.freeze({
  populationScope: 'annual-interpolated-arc-region-cell-populations; not-settlement-residents',
  sampledStateScope: 'exact annual hierarchy categorical state; staircase, not annual lineage simulation',
  thresholdScope: 'boundary allocated cell population >= threshold; start boundary at offsets 0..9, endpoint at offset 10; not annual interpolated activity',
  siteScope: 'logical site IDs and opaque placement tokens; not physical coordinates or settlements',
  observationScope: 'stepped-civilisation-arcs-in-supplied-inspections',
  eventScope: 'domain-wide-compiled-events-through-last-requested-year',
  arcEventScope: 'compiled event IDs associated with each arc by supplied inspections in that observation source decade, filtered through the observation year',
  civilisationEventScope: 'compiled event IDs associated with observed civilisation arcs for this body in supplied inspections, filtered through the observation year; null when the source decade is not inspected'
});
const BODY_SCOPES = ['observationScope', 'eventScope', 'arcEventScope', 'civilisationEventScope'];
function policies(value) {
  record(value, ['regionPartitionVersion', 'cellPartitionVersion', 'annualPopulation', 'thresholdEpisodes'], 'spatial policies');
  text(value.regionPartitionVersion, 'region partition version', 128);
  if (value.cellPartitionVersion !== 'civ-cell-binary-1' || value.annualPopulation !== 'annualHierarchy-child-samples-with-hierarchical-rounding-1' ||
      value.thresholdEpisodes !== 'contiguous-boundaries-left-censored-1') fail('unsupported spatial policies');
}
function annualOutcome(value) {
  record(value, ['status', 'reason'], 'annual outcome');
  if (value.status !== 'not-modelled' || value.reason !== 'Annual lineage outcome is not derived by the annual population refinement.') fail('retain exact not-modelled annual outcome');
}
function clock(row, range) {
  year(row.year, 'sample year'); tick(row.sourceTick, 'source tick'); integer(row.annualOffset, 0, 10, 'annual offset');
  if (row.year < range.fromYear || row.year > range.compiledUntilYear) fail('observation outside compiled interval');
  const expectedTick = row.year === range.compiledUntilYear ? floorDiv(BigInt(row.year), 10n) - 1n : floorDiv(BigInt(row.year), 10n);
  if (row.sourceTick !== String(expectedTick) || BigInt(row.annualOffset) !== BigInt(row.year) - expectedTick * 10n) fail('terminal/source-tick/annual-offset mismatch');
  annualOutcome(row.annualOutcome);
}
function state(value) {
  record(value, ['era', 'tiers', 'polityId', 'outcome'], 'regional/cell sampled state'); era(value.era);
  list(value.tiers, 7, 'tiers', 7).forEach(entry => integer(entry, 0, Number.MAX_SAFE_INTEGER, 'tier'));
  if (value.polityId !== null) text(value.polityId, 'polity ID', 1024);
  const outcome = record(value.outcome, ['biological', 'industrialEra', 'regressing', 'political', 'terminal'], 'categorical outcome');
  if (!['extant', 'extinct'].includes(outcome.biological) || !['none', 'continuous', 'fragmented'].includes(outcome.political) ||
      typeof outcome.regressing !== 'boolean' || typeof outcome.terminal !== 'boolean') fail('invalid categorical outcome');
  era(outcome.industrialEra);
}
async function threshold(value, row, siteId, range) {
  record(value, ['boundaryTick', 'historyAvailableFromTick', 'boundaryPopulation', 'threshold', 'status', 'episode'], 'threshold evidence');
  const boundary = tick(value.boundaryTick, 'threshold boundary tick'), first = tick(value.historyAvailableFromTick, 'history start tick');
  if (value.boundaryTick !== String(BigInt(row.sourceTick) + (row.annualOffset === 10 ? 1n : 0n)) || first > boundary ||
      first < floorDiv(BigInt(range.fromYear), 10n) || value.threshold !== '1000') fail('threshold boundary/history/threshold mismatch');
  const active = count(value.boundaryPopulation, 'boundary population') >= count(value.threshold, 'threshold');
  if (value.status !== (active ? 'active' : 'inactive')) fail('threshold status disagrees with boundary population');
  if (!active) { if (value.episode !== null) fail('inactive threshold must retain null episode'); return; }
  const episode = record(value.episode, ['leftCensored', 'firstObservedActiveTick', 'foundingTick', 'townId'], 'threshold episode');
  const onset = tick(episode.firstObservedActiveTick, 'first active tick');
  if (onset < first || onset > boundary || typeof episode.leftCensored !== 'boolean') fail('threshold episode outside available boundary history');
  if (episode.leftCensored) {
    if (onset !== first || episode.foundingTick !== null || episode.townId !== null) fail('left-censored episode must retain null founding tick/town ID');
  } else if (onset <= first || episode.foundingTick !== episode.firstObservedActiveTick || episode.townId !== await hash([siteId, episode.foundingTick])) fail('witnessed threshold crossing identity mismatch');
}
async function arc(value, body, row, cellBudget, range) {
  record(value, ['id', 'lineageId', 'population', 'era', 'eventIds', 'sampledState', 'regions'], 'spatial arc');
  text(value.id, 'arc ID', 1024); text(value.lineageId, 'lineage ID', 256);
  const prefix = `arc:${body}:${value.lineageId}:`;
  if (!value.lineageId.startsWith('lin:') || !value.id.startsWith(prefix) || !/^(0|[1-9][0-9]*)(?![\s\S])/.test(value.id.slice(prefix.length))) fail('arc body/lineage identity mismatch');
  const population = count(value.population, 'arc population');
  if (value.era !== null) era(value.era);
  if ((population === 0n) !== (value.era === null)) fail('arc population/era mismatch');
  eventIds(value.eventIds, 'arc event IDs'); record(value.sampledState, ['era'], 'arc sampled state'); era(value.sampledState.era);
  if (population > 0n && value.era !== value.sampledState.era) fail('arc sampled/summary era mismatch');
  const regions = list(value.regions, 4096, 'source regions'); sorted(regions, entry => entry.id, 'regions');
  let regionTotal = 0n;
  for (const region of regions) {
    record(region, ['id', 'localId', 'population', 'sampledState', 'cells'], 'region');
    localId(region.localId, 'region local ID');
    if (region.id !== value.id + '#' + region.localId) fail('region ID must qualify its exact arc/local ID');
    state(region.sampledState);
    const cells = list(region.cells, 16, 'cells', 16); sorted(cells, cell => cell.id, 'cells');
    cellBudget.count += cells.length;
    if (cellBudget.count > 250000) fail('spatial artifact exceeds 250,000 cell rows');
    let cellTotal = 0n;
    for (const cell of cells) {
      record(cell, ['id', 'population', 'sampledState', 'site', 'thresholdState'], 'cell');
      if (typeof cell.id !== 'string' || !cell.id.startsWith(region.id + '/')) fail('cell must qualify its exact region');
      localId(cell.id.slice(region.id.length + 1), 'cell local ID'); state(cell.sampledState);
      if (!same(cell.sampledState, region.sampledState)) fail('cell state must retain inherited region categorical state');
      record(cell.site, ['id', 'placementToken'], 'logical site');
      if (cell.site.id !== cell.id + '/site') fail('site ID must qualify its exact cell');
      integer(cell.site.placementToken, 0, 1023, 'opaque placement token'); await threshold(cell.thresholdState, row, cell.site.id, range);
      cellTotal += count(cell.population, 'cell population');
    }
    if (cellTotal !== count(region.population, 'region population')) fail('cells do not conserve region population');
    regionTotal += cellTotal;
  }
  if (regionTotal !== population) fail('regions do not conserve arc population');
  return population;
}
function decision(value) {
  record(value, ['id', 'author', 'policy', 'rationale', 'choice', 'replaces'], 'human-authored decision');
  id(value.id, 'decision ID'); text(value.author, 'human author declaration', 256); text(value.rationale, 'decision rationale');
  record(value.policy, ['id', 'version', 'rationale'], 'decision policy'); id(value.policy.id, 'policy ID'); text(value.policy.version, 'policy version', 128); text(value.policy.rationale, 'policy rationale');
  if (value.choice === 'choose') { if (value.replaces !== null) fail('initial choice cannot replace a decision'); }
  else if (value.choice === 'replace') { record(value.replaces, ['id', 'recordSha256'], 'replacement'); id(value.replaces.id, 'replaced decision ID'); digest(value.replaces.recordSha256, 'replaced digest'); }
  else fail('explicit choose/replace action required');
}
const VERIFICATION = Object.freeze({sourceBytesVerified: false, simulationReplayed: false, eventSemanticsVerified: false,
  thresholdHistoryVerified: false, settlementExistenceVerified: false, speciesAssignmentVerified: false, atlasBindingVerified: false});
const EFFECTS = Object.freeze({simulationStateChanged: false, populationStateChanged: false, settlementFoundingEstablished: false,
  continuityEstablished: false, physicalPlacementEstablished: false});
const MEANING = Object.freeze({budget: 'exact-supplied-annual-cell-population', residents: 'authored-scenario-partition',
  unallocated: 'not-assigned-to-a-settlement-by-this-decision', threshold: 'boundary-context-only-not-settlement-existence',
  temporal: 'one-exact-observation-no-interpolation-inheritance-or-relocation'});
async function observationKey(value) {
  // Artifact digests/selected year sets are deliberately absent: another export
  // of this declared run cannot create a competing active choice.
  return hash({provenance: value.provenance, body: value.body, sampleYear: value.year, sourceTick: value.sourceTick,
    lineageId: value.arc.lineageId, arcId: value.arc.id});
}
function allocation(value, observed) {
  list(observed.arc.regions, 256, 'allocated regions');
  const regions = list(value, 256, 'complete authored region allocations'); sorted(regions, region => region.regionId, 'allocation regions');
  if (regions.length !== observed.arc.regions.length) fail('allocation requires every observed region');
  const ids = new Set(), locations = new Map(); let cellCount = 0;
  for (let index = 0; index < regions.length; index++) {
    const region = record(regions[index], ['regionId', 'cells'], 'region allocation'), source = observed.arc.regions[index];
    if (region.regionId !== source.id) fail('allocation region differs from exact observed coverage');
    const cells = list(region.cells, 16, 'complete authored cell allocations', 16); sorted(cells, cell => cell.cellId, 'allocation cells');
    cellCount += cells.length; if (cellCount > 4096) fail('allocation exceeds 4096 cells');
    for (let cellIndex = 0; cellIndex < cells.length; cellIndex++) {
      const cell = record(cells[cellIndex], ['cellId', 'siteId', 'unallocated', 'settlements'], 'cell allocation'), actual = source.cells[cellIndex];
      if (cell.cellId !== actual.id || cell.siteId !== actual.site.id) fail('allocation cell/site differs from exact observed coverage');
      let residents = count(cell.unallocated, 'explicit unallocated cell residual');
      const settlements = list(cell.settlements, 256, 'cell settlements'); sorted(settlements, entry => entry.id, 'settlement IDs');
      for (const settlement of settlements) {
        record(settlement, ['id', 'residents', 'rationale'], 'authored settlement'); id(settlement.id, 'settlement ID'); text(settlement.rationale, 'settlement rationale');
        // Authored settlement namespace cannot masquerade as a logical site or
        // a deterministic threshold town hash. Zero residents are permitted.
        if (!settlement.id.startsWith('settlement:') || settlement.id === actual.site.id || settlement.id === actual.thresholdState.episode?.townId || ids.has(settlement.id)) fail('settlement requires a unique explicit settlement: identity');
        ids.add(settlement.id); if (ids.size > 4096) fail('allocation exceeds 4096 settlements');
        residents += count(settlement.residents, 'settlement residents');
        locations.set(settlement.id, canonicalString({provenance: observed.provenance, body: observed.body, lineageId: observed.arc.lineageId,
          arcId: observed.arc.id, regionId: region.regionId, cellId: cell.cellId, siteId: cell.siteId}));
      }
      if (residents !== count(actual.population, 'annual cell population')) fail('residents plus unallocated residual must equal exact annual cell population');
    }
  }
  return locations;
}
async function observed(value) {
  record(value, ['body', 'provenance', 'interval', 'policies', 'scopes', 'year', 'sourceTick', 'annualOffset', 'annualOutcome', 'status', 'population', 'era', 'civilisationEventIds', 'eventIds', 'arc'], 'copied exact observation');
  text(value.body, 'observed body', 128); provenance(value.provenance); interval(value.interval); policies(value.policies); clock(value, value.interval);
  if (!same(value.scopes, SCOPES) || value.status !== 'observed') fail('allocation requires exact observed status and source scopes');
  const population = await arc(value.arc, value.body, value, {count: 0}, value.interval);
  if (count(value.population, 'body population') < population) fail('arc exceeds copied body budget');
  if (value.era !== null) era(value.era);
  if ((count(value.population, 'body population') === 0n) !== (value.era === null) || value.arc.era !== null && value.era < value.arc.era) fail('copied body era/population mismatch');
  eventIds(value.civilisationEventIds, 'copied civilisation event IDs');
  list(value.eventIds, 20000, 'copied chronological domain event IDs'); const domainIds = new Set();
  for (const entry of value.eventIds) { text(entry, 'domain event ID', 65536); if (domainIds.has(entry)) fail('duplicate domain event ID'); domainIds.add(entry); }
  if (value.civilisationEventIds.some(entry => !domainIds.has(entry)) || value.arc.eventIds.some(entry => !value.civilisationEventIds.includes(entry))) fail('copied event associations disagree');
}
async function stored(value) {
  record(value, ['version', 'scope', 'admission', 'observationKey', 'sources', 'observation', 'allocations', 'decision', 'speciesAllocation', 'atlasPlacement', 'populationMeaning', 'verification', 'effects', 'recordSha256'], 'allocation record');
  if (value.version !== SETTLEMENT_RESIDENT_ALLOCATION_VERSION || value.scope !== 'authored-scenario' || value.admission !== 'accepted-scenario-allocation-only' ||
      value.speciesAllocation !== 'not-assigned' || value.atlasPlacement !== 'not-bound' || !same(value.populationMeaning, MEANING) ||
      !same(value.verification, VERIFICATION) || !same(value.effects, EFFECTS)) fail('unsupported allocation record/meaning or asserted verification/effects');
  record(value.sources, ['spatial', 'annualBody'], 'canonical parsed-artifact pins');
  pin(value.sources.spatial, SPATIAL, 32 * MIB, 'spatial source pin'); pin(value.sources.annualBody, ANNUAL, 16 * MIB, 'annual source pin');
  await observed(value.observation); decision(value.decision);
  if (value.observationKey !== await observationKey(value.observation)) fail('allocation conflict key mismatch');
  const locations = allocation(value.allocations, value.observation);
  digest(value.recordSha256, 'allocation record digest'); const {recordSha256, ...body} = value;
  if (recordSha256 !== await hash(body)) fail('allocation record digest mismatch');
  return locations;
}
async function replay(ledger) {
  record(ledger, ['version', 'records'], 'complete allocation ledger');
  if (ledger.version !== SETTLEMENT_RESIDENT_LEDGER_VERSION) fail('unsupported allocation ledger');
  list(ledger.records, 1024, 'allocation decisions'); bytes(ledger, 32 * MIB, 'complete allocation ledger');
  const active = new Map(), decisions = new Set(), historicalLocations = new Map();
  for (const entry of ledger.records) {
    const locations = await stored(entry), choice = entry.decision;
    if (decisions.has(choice.id)) fail('decision ID already appears in supplied ledger'); decisions.add(choice.id);
    const current = active.get(entry.observationKey);
    if (choice.choice === 'choose') { if (current) fail('exact observation already allocated; explicit replacement required'); }
    else if (!current || choice.replaces.id !== current.decision.id || choice.replaces.recordSha256 !== current.recordSha256) fail('replacement must pin active decision ID and record digest for this exact observation');
    for (const [settlementId, location] of locations) {
      if (historicalLocations.has(settlementId) && historicalLocations.get(settlementId) !== location) fail('settlement ID moved across supplied ledger; use a new authored ID (relocation unsupported)');
      historicalLocations.set(settlementId, location);
    }
    active.set(entry.observationKey, entry);
  }
  return [...active.values()].sort((a, b) => compare(a.observationKey, b.observationKey));
}
/** The caller owns durable append-only storage and must supply the complete
 * ledger. Omitted decisions or missing original files cannot be discovered. */
export async function reviewSettlementResidentAllocationLedger(value) {
  const ledger = json(value), active = await replay(ledger);
  return freezeCanonical({status: 'parsed-scenario-allocations-valid', ledger, active,
    sourceBytesVerified: false, simulationStateChanged: false, continuityEstablished: false});
}
