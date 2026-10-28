/** Atlas browser adaptation of Civ membership v1 read-only replay. No authoring.
 * Exact original source/context validation belongs to the outer Atlas reader. */
/** Civ owns authored membership; Species continues to own biological identity.
 * Pure parsed-data boundary: original-byte pins are supplied declarations, never
 * proof of bytes, authorship or biology. No IO, simulation or automatic targets. */
import {compare,wellFormed} from './support.ts';
import {membershipCanonicalBytes as canonicalBytes,membershipCanonicalString as canonicalString,freezeMembershipJson as freezeCanonical,validMembershipNumber,allowsMembershipNumber} from './membership-json.mjs';
import {atlasSettlementSha256} from '../atlas-settlement-binding-json.ts';
const hash=value=>atlasSettlementSha256(canonicalBytes(value));
import {reviewSettlementSpeciesAllocationHistory} from './membership-parents.ts';

export const SETTLEMENT_INDIVIDUAL_MEMBERSHIP_VERSION = 'civ-settlement-individual-membership-1';
export const SETTLEMENT_INDIVIDUAL_MEMBERSHIP_LEDGER_VERSION = 'civ-settlement-individual-membership-ledger-1';
const MIB = 1024 * 1024;
const BASE = ['spatial', 'annualBody', 'compositionSource', 'speciesBundle', 'originalSourcePins',
  'speciesCompositionLedger', 'residentAllocationLedger', 'cohortLedger', 'parents', 'ledger'];
const VERIFICATION = Object.freeze({sourceBytesVerified: false, sourceAuthorshipVerified: false, simulationReplayed: false,
  settlementExistenceVerified: false, speciesDefinitionsVerified: false, speciesApplicabilityVerified: false,
  individualIdentityVerified: false, individualApplicabilityVerified: false, biologicalTruthVerified: false, atlasBindingVerified: false});
const EFFECTS = Object.freeze({simulationStateChanged: false, populationStateChanged: false, speciesBiologyChanged: false,
  completeMembershipEstablished: false, physicalResidenceEstablished: false, historicalMembershipEstablished: false,
  continuityEstablished: false, migrationEstablished: false, physicalPlacementEstablished: false});
const MEANING = Object.freeze({named: 'explicit-authored-individuals-one-unit-each', unnamedRemainder: 'cohort-members-not-enumerated-by-this-decision',
  upstreamResiduals: 'retained-separately-never-converted-to-individuals', enumeration: 'authored-empty-is-zero-named-absent-attachment-is-unknown',
  temporal: 'one-exact-observation-no-interpolation-inheritance-or-relocation', revisions: 'exact-references-no-automatic-retargeting'});
const fail = message => { throw new TypeError(`Settlement individual membership: ${message}`); };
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
// Copy each public field before accessing its data. No getters, symbols,
// instances, sparse arrays, cycles, negative zero or non-JSON scalar values.
function json(value, mode = 'strict') {
  let nodes = 0, units = 0; const ancestors = new Set();
  function visit(current, depth, path = []) {
    if (++nodes > 1000000 || depth > 64) fail('JSON exceeds one-million-node/depth-64 budget');
    if (typeof current === 'string') {
      units += current.length;
      if (!wellFormed(current) || current.length > 65536 || units > 32 * MIB) fail('invalid/oversized JSON text');
      return current;
    }
    if (current === null || typeof current === 'boolean') return current;
    if (typeof current === 'number' && (allowsMembershipNumber(path,mode) ? validMembershipNumber(current) : Number.isSafeInteger(current) && !Object.is(current,-0))) return current;
    if (!current || typeof current !== 'object' || ancestors.has(current)) fail('plain acyclic JSON required');
    const array = Array.isArray(current), keys = Reflect.ownKeys(current);
    if (array ? Object.getPrototypeOf(current) !== Array.prototype || current.length > 250000 || keys.length !== current.length + 1
      : ![Object.prototype, null].includes(Object.getPrototypeOf(current))) fail('plain records and dense arrays required');
    const result = array ? [] : Object.create(null); ancestors.add(current);
    for (const key of keys) {
      if (array && key === 'length') continue;
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (typeof key !== 'string' || !wellFormed(key) || !descriptor || !('value' in descriptor) || !descriptor.enumerable ||
          array && !/^(0|[1-9][0-9]*)(?![\s\S])/.test(key)) fail('own enumerable JSON data required');
      units += key.length;
      if (key.length > 65536 || units > 32 * MIB) fail('oversized JSON keys/text');
      Object.defineProperty(result, key, {value: visit(descriptor.value, depth + 1, [...path, array ? Number(key) : key]), enumerable: true, configurable: true, writable: true});
    }
    ancestors.delete(current); return result;
  }
  const result = visit(value, 0); bytes(result, 'public JSON value'); return result;
}
function input(value, keys) {
  record(value, keys, 'input');
  if (![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== keys.length) fail('plain closed input required');
  const result = Object.create(null);
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) fail('own data input fields required');
    result[key] = json(descriptor.value, key === 'speciesBundle' ? 'bundle' : key === 'ledger' ? 'ledger' : 'strict');
  }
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
function ref(value, label) {
  record(value, ['id', 'revision'], label); id(value.id, `${label} ID`);
  integer(value.revision, 1, Number.MAX_SAFE_INTEGER, `${label} revision`); return value;
}
function temporal(value, instant) {
  record(value, ['axis', 'validFromNs', 'validUntilNs'], 'Species interval');
  if (value.axis !== 'big-bang-nanoseconds') fail('unsupported Species time axis');
  const ns = v => BigInt(pattern(v, /^(0|[1-9][0-9]{0,127})(?![\s\S])/, 'Species nanoseconds'));
  const start = ns(value.validFromNs), end = value.validUntilNs === null ? null : ns(value.validUntilNs);
  if (end !== null && end <= start || instant < start || end !== null && instant >= end) fail('Species/individual interval must contain the exact observation instant [from, until)');
}
function evidence(value) {
  const ids = new Set();
  for (const row of list(value, 1024, 'evidence')) {
    record(row, ['id', 'description', 'artifact'], 'evidence'); id(row.id, 'evidence ID'); text(row.description, 'evidence description');
    if (ids.has(row.id)) fail('duplicate evidence ID'); ids.add(row.id);
    if (row.artifact !== null) {
      record(row.artifact, ['id', 'path', 'sha256', 'byteLength', 'mediaType'], 'evidence artifact');
      id(row.artifact.id, 'artifact ID'); pattern(row.artifact.path, /^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,239}(?![\s\S])/, 'artifact path');
      digest(row.artifact.sha256, 'artifact digest'); integer(row.artifact.byteLength, 1, Number.MAX_SAFE_INTEGER, 'artifact bytes'); text(row.artifact.mediaType, 'artifact media type', 128);
    }
  }
  return ids;
}
function provenance(value, evidenceIds) {
  record(value, ['basis', 'rationale', 'evidenceIds'], 'biological provenance');
  if (!['authored', 'inferred'].includes(value.basis)) fail('unsupported provenance basis');
  text(value.rationale, 'biological rationale'); const ids = new Set();
  for (const item of list(value.evidenceIds, 128, 'evidence references')) {
    id(item, 'evidence reference'); if (ids.has(item) || !evidenceIds.has(item)) fail('duplicate/missing evidence reference'); ids.add(item);
  }
  if (value.basis === 'inferred' && !ids.size) fail('inferred facts require evidence');
}
function biologicalDefinition(value, individual, instant) {
  record(value, ['version', 'id', 'revision', 'name', 'temporal', individual ? 'species' : 'lineage', ...(individual ? ['identity'] : []), 'biology', 'evidence'], 'exact biological snapshot');
  if (value.version !== (individual ? 'individual-definition-1' : 'species-definition-1')) fail('unsupported biological definition');
  ref({id: value.id, revision: value.revision}, 'biological reference'); text(value.name, 'biological name', 256); temporal(value.temporal, instant);
  const evidenceIds = evidence(value.evidence);
  if (individual) {
    ref(value.species, 'individual species'); record(value.identity, ['kind'], 'individual identity');
    if (value.identity.kind !== 'individual') fail('representatives are never named members');
  } else {
    record(value.lineage, ['id', 'parents', 'provenance'], 'biological lineage'); id(value.lineage.id, 'biological lineage ID');
    const parents = new Set();
    for (const parent of list(value.lineage.parents, 32, 'biological parents')) {
      ref(parent, 'biological parent'); const key = canonicalString(parent);
      if (parents.has(key)) fail('duplicate biological parent'); parents.add(key);
    }
    provenance(value.lineage.provenance, evidenceIds);
  }
  record(value.biology, ['facts'], 'biology'); const facts = new Set();
  for (const fact of list(value.biology.facts, 1024, 'biological facts')) {
    record(fact, ['id', 'vocabulary', 'property', 'value', 'unit', 'provenance'], 'biological fact'); id(fact.id, 'fact ID'); id(fact.property, 'fact property');
    if (facts.has(fact.id)) fail('duplicate fact ID'); facts.add(fact.id);
    record(fact.vocabulary, ['id', 'version'], 'fact vocabulary'); id(fact.vocabulary.id, 'vocabulary ID'); text(fact.vocabulary.version, 'vocabulary version', 128);
    if (fact.value !== null && !['string', 'number', 'boolean'].includes(typeof fact.value)) fail('fact value must be scalar');
    if (fact.unit !== null) text(fact.unit, 'fact unit', 128); provenance(fact.provenance, evidenceIds);
  }
}
function originalPins(value) {
  record(value, ['spatial', 'annualBody', 'compositionSource', 'speciesBundle'], 'original source byte pins');
  for (const [role, pin] of Object.entries(value)) {
    record(pin, ['sha256', 'byteLength'], 'original source byte pin'); digest(pin.sha256, 'original source digest');
    integer(pin.byteLength, 1, ['compositionSource', 'annualBody', 'speciesBundle'].includes(role) ? 16 * MIB : 32 * MIB, 'original source byte length');
  }
}
async function histories(value) {
  record(value, ['speciesCompositionLedger', 'residentAllocationLedger', 'cohortLedger'], 'complete parent histories');
  const reviewed = await reviewSettlementSpeciesAllocationHistory({speciesCompositionLedger: value.speciesCompositionLedger,
    residentAllocationLedger: value.residentAllocationLedger, ledger: value.cohortLedger});
  return {histories: value, reviewed, history: new Map(reviewed.ledger.records.map(entry => [entry.recordSha256, entry])),
    active: new Map(reviewed.active.map(entry => [entry.record.observationKey, entry]))};
}
function selected(reviewed, parents, activeRequired) {
  record(parents, ['cohortRecordSha256'], 'explicit cohort selection'); digest(parents.cohortRecordSha256, 'cohort parent digest');
  const cohort = reviewed.history.get(parents.cohortRecordSha256);
  if (!cohort) fail('exact cohort parent absent from complete supplied history');
  if (activeRequired && (reviewed.active.get(cohort.observationKey)?.record.recordSha256 !== cohort.recordSha256 ||
      reviewed.active.get(cohort.observationKey)?.status === 'stale-parent')) fail('creation requires the exact active cohort and active upstream parents');
  return cohort;
}
function selection(cohort, target) {
  record(target, ['regionId', 'cellId', 'siteId', 'kind', 'settlementId', 'species'], 'exact destination/species target');
  if (target.kind !== 'settlement') fail('named membership requires an existing settlement destination');
  ref(target.species, 'target species');
  const {species, ...destination} = target;
  const matches = cohort.destinations.filter(row => same(destination, {regionId: row.regionId, cellId: row.cellId, siteId: row.siteId,
    kind: row.kind, settlementId: row.settlementId}));
  if (matches.length !== 1) fail('exact selected settlement destination absent');
  const assigned = matches[0].assignments.find(row => same(row.species, species));
  if (!assigned || count(assigned.count, 'cohort species count') <= 0n) fail('target must pin a positive exact species assignment');
  const residentRegion = cohort.parents.residentAllocation.allocations.find(row => row.regionId === target.regionId);
  const cell = residentRegion.cells.find(row => row.cellId === target.cellId);
  const unlocated = cohort.notLocated.find(row => same(row.species, species));
  return {cohortCount: assigned.count, upstreamResiduals: {destinationSpeciesUnassigned: matches[0].speciesUnassigned,
    knownSpeciesNotLocated: unlocated.count, proposalUnassigned: cohort.parents.speciesComposition.proposal.population.unassigned,
    cellResidentUnallocated: cell.unallocated}};
}
function sourceEvidence(value, target, cohort) {
  record(value, ['species', 'individuals'], 'exact selected source evidence');
  const instant = BigInt(cohort.parents.speciesComposition.proposal.temporal.effectiveNs);
  biologicalDefinition(value.species, false, instant);
  if (!same({id: value.species.id, revision: value.species.revision}, target.species)) fail('selected species snapshot differs from exact assignment');
  let previous = null;
  for (const person of list(value.individuals, 4096, 'named individual snapshots')) {
    biologicalDefinition(person, true, instant);
    if (!same(person.species, target.species) || previous !== null && previous >= person.id) fail('members must match the exact species revision and have sorted unique individual IDs');
    previous = person.id;
  }
}
async function pinFor(value) { const encoded = bytes(value, 'parsed Species bundle'); return {sha256: await hash(value), byteLength: encoded.length}; }
async function context(value, reviewed) {
  const cohort = selected(reviewed, value.parents, false);
  const proposal = cohort.parents.speciesComposition.proposal;
  originalPins(value.originalSourcePins);
  if (value.originalSourcePins.speciesBundle.sha256 !== proposal.speciesBundle.sha256 ||
      value.originalSourcePins.compositionSource.sha256 !== proposal.civilization.observationsSha256) fail('original source pins differ from exact composition proposal');
  // The outer reader independently reopens the exact current allocation and sources.
  record(value.speciesBundle, ['version', 'species', 'individuals', 'representations'], 'Species bundle');
  if (value.speciesBundle.version !== 'species-authoring-bundle-1') fail('unsupported Species bundle');
  if (!list(value.speciesBundle.species, 1024, 'source species').length) fail('source species required');
  list(value.speciesBundle.individuals, 4096, 'source individuals'); list(value.speciesBundle.representations, 4096, 'source representations');
  const index = rows => {
    const result = new Map();
    for (const row of rows) {
      ref({id: row?.id, revision: row?.revision}, 'source identity'); const key = canonicalString([row.id, row.revision]);
      if (result.has(key)) fail('ambiguous duplicate source revision'); result.set(key, row);
    }
    return result;
  };
  return {cohort, species: index(value.speciesBundle.species), individuals: index(value.speciesBundle.individuals),
    sources: {originalBytes: value.originalSourcePins, canonicalParsed: {...cohort.sources, speciesBundle: await pinFor(value.speciesBundle)}}};
}
const keyFor = (observationKey, target) => hash({observationKey, target});
function prefix(stored, current) {
  for (const role of ['speciesCompositionLedger', 'residentAllocationLedger', 'cohortLedger']) {
    if (stored[role].version !== current[role].version || stored[role].records.length > current[role].records.length ||
        stored[role].records.some((entry, index) => !same(entry, current[role].records[index]))) fail('retained parent history is not an exact prefix of the supplied complete history');
  }
}
async function validateEntry(entry, currentHistories) {
  record(entry, ['version', 'scope', 'admission', 'observationKey', 'membershipKey', 'parents', 'parentHistories', 'sources', 'target',
    'sourceEvidence', 'cohortCount', 'namedCount', 'unnamedRemainder', 'upstreamResiduals', 'decision', 'atlasPlacement', 'populationMeaning', 'verification', 'effects', 'recordSha256'], 'membership record');
  if (entry.version !== SETTLEMENT_INDIVIDUAL_MEMBERSHIP_VERSION || entry.scope !== 'authored-scenario' || entry.admission !== 'accepted-partial-authored-membership-only' ||
      entry.atlasPlacement !== 'not-bound' || !same(entry.populationMeaning, MEANING) || !same(entry.verification, VERIFICATION) || !same(entry.effects, EFFECTS)) fail('unsupported membership declaration or asserted effects/verification');
  const reviewed = await histories(entry.parentHistories), cohort = selected(reviewed, entry.parents, true);
  prefix(entry.parentHistories, currentHistories);
  if (entry.observationKey !== cohort.observationKey || entry.membershipKey !== await keyFor(entry.observationKey, entry.target)) fail('membership conflict key differs from exact parent/target');
  const expected = selection(cohort, entry.target);
  if (entry.cohortCount !== expected.cohortCount || !same(entry.upstreamResiduals, expected.upstreamResiduals)) fail('cohort budget/upstream residuals changed');
  sourceEvidence(entry.sourceEvidence, entry.target, cohort);
  if (count(entry.namedCount, 'named count') !== BigInt(entry.sourceEvidence.individuals.length) ||
      BigInt(entry.sourceEvidence.individuals.length) + count(entry.unnamedRemainder, 'explicit unnamed remainder') !== count(entry.cohortCount, 'cohort count')) fail('named individuals plus explicit unnamed remainder must equal the exact cohort count');
  record(entry.sources, ['originalBytes', 'canonicalParsed'], 'source pins'); originalPins(entry.sources.originalBytes);
  record(entry.sources.canonicalParsed, ['spatial', 'annualBody', 'compositionSource', 'speciesBundle'], 'canonical parsed source pins');
  const {speciesBundle, ...canonicalParents} = entry.sources.canonicalParsed;
  record(speciesBundle, ['sha256', 'byteLength'], 'canonical bundle pin'); digest(speciesBundle.sha256, 'canonical bundle digest'); integer(speciesBundle.byteLength, 1, 16 * MIB, 'canonical bundle bytes');
  const proposal = cohort.parents.speciesComposition.proposal;
  if (!same(canonicalParents, cohort.sources) || entry.sources.originalBytes.speciesBundle.sha256 !== proposal.speciesBundle.sha256 ||
      entry.sources.originalBytes.compositionSource.sha256 !== proposal.civilization.observationsSha256) fail('source pins differ from exact parent declarations');
  decision(entry.decision); digest(entry.recordSha256, 'membership record digest');
  const {recordSha256, ...body} = entry;
  if (await hash(body) !== recordSha256) fail('membership record digest mismatch');
  return {cohort, reviewed};
}
async function replay(ledger, parentHistories) {
  record(ledger, ['version', 'records'], 'membership ledger');
  if (ledger.version !== SETTLEMENT_INDIVIDUAL_MEMBERSHIP_LEDGER_VERSION) fail('unsupported membership ledger');
  list(ledger.records, 1024, 'membership records'); bytes(ledger, 'membership ledger');
  const active = new Map(), ids = new Set(), cohorts = new Map(); let previousHistories = null;
  for (const entry of ledger.records) {
    const {cohort, reviewed} = await validateEntry(entry, parentHistories), current = active.get(entry.membershipKey), choice = entry.decision;
    if (previousHistories !== null) prefix(previousHistories, entry.parentHistories);
    previousHistories = entry.parentHistories;
    if (ids.has(choice.id)) fail('membership decision ID reused'); ids.add(choice.id);
    if (choice.choice === 'choose') { if (current) fail('exact membership already chosen; explicit replacement required'); }
    else if (!current || choice.replaces.id !== current.decision.id || choice.replaces.recordSha256 !== current.recordSha256) fail('replacement must pin the active decision for this exact destination/species observation');
    active.set(entry.membershipKey, entry); cohorts.set(entry.membershipKey, cohort);
    // Check after every append in its retained, monotone parent-history context.
    // Explicit upstream replacements invalidate old claims; they must not strand
    // an ID. Under unchanged parents, identity ID alone consumes one unit.
    const occupied = new Set();
    for (const [key, row] of active) {
      const parent = reviewed.active.get(row.observationKey);
      if (parent?.record.recordSha256 !== row.parents.cohortRecordSha256 || parent?.status === 'stale-parent') continue;
      const p = cohorts.get(key).parents.speciesComposition.proposal;
      for (const person of row.sourceEvidence.individuals) {
        const identity = canonicalString([p.atlas.binding.universeSeed, p.temporal.effectiveNs, person.id]);
        if (occupied.has(identity)) fail('individual ID already counted at this instant through another active destination/revision');
        occupied.add(identity);
      }
    }
  }
  return [...active.values()].sort((a, b) => compare(a.membershipKey, b.membershipKey));
}
function statuses(active, reviewed, ctx) {
  return active.map(entry => {
    const parent = reviewed.active.get(entry.observationKey);
    return {record: entry, status: parent?.record.recordSha256 !== entry.parents.cohortRecordSha256 || parent?.status === 'stale-parent'
      ? 'stale-parent' : entry.observationKey !== ctx.cohort.observationKey ? 'not-reviewed-other-observation'
      : !same(entry.sources, ctx.sources) ? 'not-reviewed-other-source-context' : 'current-supplied-sources-only'};
  });
}
function suppliedHistories(v) {
  return {speciesCompositionLedger: v.speciesCompositionLedger, residentAllocationLedger: v.residentAllocationLedger, cohortLedger: v.cohortLedger};
}
function compareSuppliedEvidence(records, ctx) {
  for (const entry of records) if (entry.sources.originalBytes.speciesBundle.sha256 === ctx.sources.originalBytes.speciesBundle.sha256) {
    if (!same(entry.sources.canonicalParsed.speciesBundle, ctx.sources.canonicalParsed.speciesBundle)) fail('same original bundle pin has altered parsed content');
    if (!same(ctx.species.get(canonicalString([entry.target.species.id, entry.target.species.revision])) ?? null, entry.sourceEvidence.species) ||
      entry.sourceEvidence.individuals.some(person => !same(ctx.individuals.get(canonicalString([person.id, person.revision])) ?? null, person))) fail('named source snapshots missing/altered in supplied exact bundle');
  }
}
/** Review complete append-only histories; an absent membership attachment means
 * unknown. Historical pins are retained declarations until originals are read. */
export async function reviewSettlementIndividualMembershipLedger(value) {
  const v = input(value, BASE), parentHistories = suppliedHistories(v), reviewed = await histories(parentHistories), ctx = await context(v, reviewed);
  const active = await replay(v.ledger, parentHistories);
  // Recheck source evidence against the supplied exact bundle when its original
  // pin matches, so altered parsed bundles cannot produce a current annotation.
  compareSuppliedEvidence(v.ledger.records, ctx);
  return freezeCanonical({status: 'parsed-authored-membership-reviewed', ledger: v.ledger, active: statuses(active, reviewed, ctx),
    reviewedObservationKey: ctx.cohort.observationKey, sourceBytesVerified: false, populationStateChanged: false, completeMembershipEstablished: false});
}
/** Source-independent tools; annual records never enter the legacy reviewer. */
export const membershipDeclarationInternals=Object.freeze({json,record,list,digest,id,count,integer,text,decision,ref,biologicalDefinition});
