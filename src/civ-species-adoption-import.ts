/** Atlas-owned reader of Civ's authored scenario ledger v1. Contract validation
 * adapted from the Civ-owned v1 contract; no sibling runtime dependency. */
import {compositionJson,compositionSha256,sameCompositionJson} from './species-composition-bytes.ts';
import {reviewCompositionCivSource,type JsonObject} from './species-composition-sources.ts';
import type {SpeciesCompositionPacket} from './species-composition-import.ts';
const wellFormed=(value:string)=>!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
// Civ canonical parsed JSON sorts object keys by UTF-16 lexical ordering,
// retains array order, and serializes safe integers as String(number).
function canonicalString(value:any):string {
  if(value===null)return 'null';
  if(typeof value==='string')return JSON.stringify(value);
  if(typeof value==='number'||typeof value==='boolean')return String(value);
  if(Array.isArray(value))return '['+value.map(canonicalString).join(',')+']';
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonicalString(value[key])).join(',')+'}';
}
export const CIV_ADOPTION_LIMITS=Object.freeze({bytes:32*1024*1024,depth:64,nodes:1000000,records:10000});
export type CivAdoptionLedger={records:JsonObject[];active:JsonObject[];sha256:string;byteLength:number};
export const SPECIES_COMPOSITION_ADOPTION_VERSION = 'civ-species-composition-adoption-1';
export const SPECIES_COMPOSITION_LEDGER_VERSION = 'civ-species-composition-adoption-ledger-1';
const PROPOSAL_VERSION = 'species-civilization-composition-proposal-1';
const SINGLE = 'civ-lab-annual-body-observations-2';
const BUNDLE = 'civ-lab-annual-body-observation-bundle-1';
const YEAR_NS = 31557600000000000n;
const fail = (message:string):never => { throw new TypeError(`Species composition adoption: ${message}`); };
const same = (a:any, b:any) => canonicalString(a) === canonicalString(b);
const hash = (value:any) => compositionSha256(new TextEncoder().encode(canonicalString(value)));
const pattern = (value:any, expression:RegExp, label:string) => {
  if (typeof value !== 'string' || !expression.test(value)) fail(`invalid ${label}`);
  return value;
};
const digest = (value:any, label:string) => pattern(value, /^[a-f0-9]{64}(?![\s\S])/, label);
const id = (value:any, label:string) => pattern(value, /^[A-Za-z][A-Za-z0-9._:-]{0,255}(?![\s\S])/, label);
const labId = (value:any, label:string) => pattern(value, /^[A-Za-z0-9_./:-]{1,128}(?![\s\S])/, label);
const ns = (value:any, label:string) => pattern(value, /^(0|[1-9][0-9]{0,127})(?![\s\S])/, label);
const count = (value:any, label:string) => BigInt(pattern(value, /^(0|[1-9][0-9]{0,4095})(?![\s\S])/, label));
function text(value:any, label:any, max:any = 4096) {
  if (typeof value !== 'string' || !value.trim() || !wellFormed(value) || value.length > max) fail(`invalid ${label}`);
  return value;
}
function integer(value:any, min:any, max:any, label:any) {
  if (!Number.isSafeInteger(value) || Object.is(value, -0) || value < min || value > max) fail(`invalid ${label}`);
  return value;
}
const year = (value:any, label:string) => integer(value, 0, 2000000, label);
function record(value:any, keys:any, label:any) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || keys.some((key:string) => !Object.hasOwn(value, key))) fail(`missing/extra fields in ${label}`);
  return value;
}
function list(value:any, max:any, label:any, min:any = 0) {
  if (!Array.isArray(value) || value.length < min || value.length > max) fail(`invalid ${label} array`);
  return value;
}
function provenance(value:any) {
  record(value, ['domainId', 'seed', 'modelVersion', 'inputBundleDigest', 'manifestDigest', 'recipeDigest', 'resultDigest', 'eventsDigest', 'validation'], 'Civ provenance');
  labId(value.domainId, 'domain ID'); text(value.seed, 'scenario seed', 1024); text(value.modelVersion, 'model version', 256);
  for (const key of ['inputBundleDigest', 'manifestDigest', 'recipeDigest', 'resultDigest', 'eventsDigest']) digest(value[key], key);
  if (value.validation !== 'source-consistency-result-roots-and-event-digest; inspection-payloads-not-replayed') fail('unsupported Civ provenance validation declaration');
}
function binding(value:any) {
  record(value, ['universeSeed', 'bodyAddress', 'domainId', 'labBody', 'originNs', 'fromYear', 'untilYear', 'labSystem', 'sourceFixture', 'sourceBody'], 'declared Atlas binding');
  text(value.universeSeed, 'universe seed', 1024); text(value.bodyAddress, 'declared Atlas body address', 1024);
  for (const key of ['domainId', 'labBody', 'labSystem', 'sourceBody']) labId(value[key], key);
  ns(value.originNs, 'origin ns'); year(value.fromYear, 'binding start'); year(value.untilYear, 'binding end');
  if (value.fromYear >= value.untilYear || value.fromYear % 10 || value.untilYear % 10) fail('binding interval must be finite and decade aligned');
  pattern(value.sourceFixture, /^[A-Za-z0-9_-][A-Za-z0-9_./-]*\.json(?![\s\S])/, 'declared fixture path');
  if (value.sourceFixture.split('/').some((part:string) => !part || part === '.' || part === '..')) fail('unsafe declared fixture path');
}
function policy(value:any) {
  record(value, ['id', 'version', 'rationale'], 'decision policy');
  id(value.id, 'decision policy ID'); text(value.version, 'decision policy version', 128); text(value.rationale, 'decision policy rationale');
}
function proposal(value:any) {
  record(value, ['version', 'id', 'revision', 'simulationAdmission', 'closure', 'speciesBundle', 'atlas', 'civilization', 'temporal', 'population', 'policy'], 'Species proposal');
  if (value.version !== PROPOSAL_VERSION || value.simulationAdmission !== 'not-integrated' || value.closure !== 'listed-json-documents-only') fail('unsupported Species composition version/admission/closure');
  id(value.id, 'proposal ID'); integer(value.revision, 1, Number.MAX_SAFE_INTEGER, 'proposal revision');
  record(value.speciesBundle, ['sha256'], 'Species bundle pin'); digest(value.speciesBundle.sha256, 'Species bundle digest');
  record(value.atlas, ['envelopeSha256', 'binding'], 'Atlas pin'); digest(value.atlas.envelopeSha256, 'Atlas envelope digest'); binding(value.atlas.binding);
  const civ = record(value.civilization, ['observationsSha256', 'sourceFormat', 'body', 'provenance', 'lineageId', 'arcId'], 'Civ proposal pin');
  digest(civ.observationsSha256, 'Civ source digest');
  if (![SINGLE, BUNDLE].includes(civ.sourceFormat)) fail('unsupported Civ document format');
  for (const key of ['body', 'lineageId', 'arcId']) labId(civ[key], key);
  provenance(civ.provenance);
  if (!civ.lineageId.startsWith('lin:') || civ.body !== value.atlas.binding.labBody || civ.provenance.domainId !== value.atlas.binding.domainId) fail('proposal body/lineage/domain declarations disagree');
  const instant = record(value.temporal, ['axis', 'effectiveNs', 'sampleYear', 'sourceTick', 'clockPolicy', 'coverage'], 'proposal instant');
  if (instant.axis !== 'big-bang-nanoseconds' || instant.clockPolicy !== 'civ-year-31557600000000000-ns-1' || instant.coverage !== 'single-supplied-observation') fail('only one exact supplied observation is supported');
  ns(instant.effectiveNs, 'effective ns'); year(instant.sampleYear, 'sample year');
  pattern(instant.sourceTick, /^(?:-1|0|[1-9][0-9]{0,5})(?![\s\S])/, 'source tick');
  if (BigInt(instant.sourceTick) > 200000n || instant.sampleYear < value.atlas.binding.fromYear || instant.sampleYear > value.atlas.binding.untilYear ||
      BigInt(instant.effectiveNs) !== BigInt(value.atlas.binding.originNs) + BigInt(instant.sampleYear) * YEAR_NS) fail('proposal instant disagrees with its declared clock/binding');
  const population = record(value.population, ['budget', 'budgetBasis', 'assignments', 'unassigned'], 'proposal partition');
  if (population.budgetBasis !== 'supplied-civilization-arc-total') fail('unsupported population budget basis');
  let total = count(population.unassigned, 'explicit residual'), previous = null;
  for (const assignment of list(population.assignments, 1024, 'assignments')) {
    record(assignment, ['species', 'count', 'rationale'], 'assignment'); record(assignment.species, ['id', 'revision'], 'exact species revision');
    id(assignment.species.id, 'species ID'); integer(assignment.species.revision, 1, Number.MAX_SAFE_INTEGER, 'species revision'); text(assignment.rationale, 'assignment rationale');
    if (previous !== null && previous >= assignment.species.id) fail('assignment species IDs must be unique and sorted'); previous = assignment.species.id;
    total += count(assignment.count, 'assignment count');
  }
  if (total !== count(population.budget, 'budget')) fail('assignments plus explicit residual must equal the exact budget');
  const authored = record(value.policy, ['id', 'version', 'rationale', 'assignmentBasis', 'revisionBehavior', 'continuity', 'individualCounts'], 'proposal policy');
  id(authored.id, 'proposal policy ID'); text(authored.version, 'proposal policy version', 128); text(authored.rationale, 'proposal policy rationale');
  if (authored.assignmentBasis !== 'authored' || authored.revisionBehavior !== 'exact-references-no-automatic-retargeting' || authored.continuity !== 'not-claimed' || authored.individualCounts !== 'not-used') fail('proposal must retain exact authored assignments and no continuity/individual-count inference');
  return value;
}
function sortedIds(value:any, label:any) {
  list(value, 20000, label);
  value.forEach((entry:any, index:number) => { text(entry, label, 1024); if (index && value[index - 1] >= entry) fail(`${label} must be unique and sorted`); });
}
function arc(value:any, body:any) {
  record(value, ['id', 'lineageId', 'population', 'era', 'eventIds'], 'observed arc');
  labId(value.id, 'observed arc ID'); labId(value.lineageId, 'observed lineage ID');
  if (!value.lineageId.startsWith('lin:')) fail('observed lineage must have lin: identity');
  labId(value.lineageId.slice(4), 'lineage origin body');
  const prefix = `arc:${body}:${value.lineageId}:`;
  if (!value.id.startsWith(prefix) || !/^(0|[1-9][0-9]*)(?![\s\S])/.test(value.id.slice(prefix.length))) fail('arc ID is not for the exact observed body/lineage');
  const population = count(value.population, 'observed arc population');
  if (value.era !== null) integer(value.era, 0, 7, 'arc era');
  if ((population === 0n) !== (value.era === null)) fail('observed arc population/era disagree');
  sortedIds(value.eventIds, 'arc event IDs');
  return population;
}
function interval(value:any) {
  record(value, ['fromYear', 'compiledUntilYear', 'configuredUntilYear'], 'Civ interval');
  for (const key of Object.keys(value)) { year(value[key], key); if (value[key] % 10) fail('Civ interval requires decade boundaries'); }
  if (value.fromYear > value.compiledUntilYear || value.compiledUntilYear > value.configuredUntilYear || value.fromYear >= value.configuredUntilYear) fail('invalid Civ interval');
}
function annualOutcome(value:any) {
  record(value, ['status', 'reason'], 'annual outcome');
  if (value.status !== 'not-modelled') fail('retain not-modelled annual outcome'); text(value.reason, 'annual outcome reason');
}
function observationKey(value:any) {
  // File digest deliberately excluded: re-exporting the same scenario run's
  // observation into another JSON document cannot create a second choice.
  return hash({provenance: value.provenance, body: value.body, sampleYear: value.sampleYear,
    sourceTick: value.sourceTick, lineageId: value.arc.lineageId, arcId: value.arc.id});
}
const VERIFICATION = Object.freeze({sourceBytesVerified: false, speciesDefinitionsVerified: false,
  speciesApplicabilityVerified: false, atlasBindingVerified: false, simulationReplayed: false,
  eventSemanticsVerified: false, biologicalTruthVerified: false});
const EFFECTS = Object.freeze({simulationStateChanged: false, populationStateChanged: false,
  continuityEstablished: false, historicalMembershipEstablished: false});
const POPULATION_MEANING = Object.freeze({budget: 'supplied-arc-total',
  assignments: 'authored-scenario-partition', unassigned: 'not-attributed-by-this-proposal'});
function decision(value:any) {
  record(value, ['id', 'author', 'policy', 'rationale', 'choice', 'replaces'], 'human-authored decision');
  id(value.id, 'decision ID'); text(value.author, 'human author declaration', 256); policy(value.policy); text(value.rationale, 'decision rationale');
  if (!['choose', 'replace'].includes(value.choice)) fail('explicit choose/replace action required');
  if (value.choice === 'choose') { if (value.replaces !== null) fail('initial choice cannot replace another decision'); }
  else { record(value.replaces, ['id', 'recordSha256'], 'replacement target'); id(value.replaces.id, 'replaced decision ID'); digest(value.replaces.recordSha256, 'replaced record digest'); }
}
function pin(value:any) {
  record(value, ['sha256', 'byteLength'], 'original proposal byte pin declaration'); digest(value.sha256, 'original proposal digest');
  integer(value.byteLength, 1, 16 * 1024 * 1024, 'original proposal byte length');
}
async function stored(value:any) {
  record(value, ['version', 'scope', 'admission', 'observationKey', 'proposalPin', 'proposal', 'observation', 'decision', 'populationMeaning', 'verification', 'effects', 'recordSha256'], 'adoption record');
  if (value.version !== SPECIES_COMPOSITION_ADOPTION_VERSION || value.scope !== 'authored-scenario' || value.admission !== 'accepted-scenario-annotation-only') fail('unsupported adoption record');
  pin(value.proposalPin); proposal(value.proposal); decision(value.decision);
  if (!same(value.verification, VERIFICATION) || !same(value.effects, EFFECTS) || !same(value.populationMeaning, POPULATION_MEANING)) fail('adoption must retain population meaning and cannot assert verification or simulation effects');
  const observed = record(value.observation, ['sourceFormat', 'observationsSha256', 'body', 'provenance', 'interval', 'sampleYear', 'sourceTick', 'status', 'annualOutcome', 'arc'], 'stored exact observation');
  provenance(observed.provenance); interval(observed.interval); annualOutcome(observed.annualOutcome); arc(observed.arc, observed.body);
  const p = value.proposal, civ = p.civilization;
  if (observed.sourceFormat !== civ.sourceFormat || observed.observationsSha256 !== civ.observationsSha256 || observed.body !== civ.body || !same(observed.provenance, civ.provenance) ||
      observed.sampleYear !== p.temporal.sampleYear || observed.sourceTick !== p.temporal.sourceTick || observed.status !== 'observed' || observed.arc.id !== civ.arcId ||
      observed.arc.lineageId !== civ.lineageId || observed.arc.population !== p.population.budget || observed.interval.fromYear !== p.atlas.binding.fromYear || observed.interval.configuredUntilYear !== p.atlas.binding.untilYear ||
      observed.sampleYear > observed.interval.compiledUntilYear) fail('stored observation disagrees with exact proposal target');
  const tick = observed.sampleYear === observed.interval.compiledUntilYear ? BigInt(observed.sampleYear) / 10n - 1n : BigInt(observed.sampleYear) / 10n;
  if (observed.sourceTick !== String(tick)) fail('stored observation source tick mismatch');
  if (value.observationKey !== await observationKey(observed)) fail('observation conflict key mismatch');
  digest(value.recordSha256, 'adoption record digest');
  const {recordSha256, ...body} = value;
  if (recordSha256 !== await hash(body)) fail('adoption record parsed-data digest mismatch');
}
async function replay(ledger:any) {
  record(ledger, ['version', 'records'], 'adoption ledger');
  if (ledger.version !== SPECIES_COMPOSITION_LEDGER_VERSION) fail('unsupported adoption ledger version');
  const active = new Map<string,JsonObject>(), ids = new Set<string>();
  for (const entry of list(ledger.records, 10000, 'adoption records')) {
    await stored(entry);
    if (ids.has(entry.decision.id)) fail('decision ID already exists in supplied ledger'); ids.add(entry.decision.id);
    const current = active.get(entry.observationKey), choice = entry.decision;
    if (choice.choice === 'choose') { if (current) fail('observation already has a choice; explicit replacement is required'); }
    else if (!current || choice.replaces.id !== current.decision.id || choice.replaces.recordSha256 !== current.recordSha256) fail('replacement must pin the active decision for this exact observation');
    active.set(entry.observationKey, entry);
  }
  return [...active.values()].sort((a, b) => a.observationKey<b.observationKey?-1:a.observationKey>b.observationKey?1:0);
}

/** Complete supplied ledger only. Hashes are consistency checks, not signatures. */
export async function readCivAdoptionLedger(file:Blob|Uint8Array):Promise<CivAdoptionLedger> {
  const size=file instanceof Uint8Array?file.byteLength:file.size;
  if(!size||size>CIV_ADOPTION_LIMITS.bytes)fail('ledger must be 1 byte–32 MiB');
  const bytes=file instanceof Uint8Array?file.slice():new Uint8Array(await file.arrayBuffer());
  if(bytes.length!==size)fail('ledger byte length changed');
  const ledger=compositionJson(bytes,CIV_ADOPTION_LIMITS.bytes,CIV_ADOPTION_LIMITS.depth,CIV_ADOPTION_LIMITS.nodes) as JsonObject;
  let nodes=0,units=0;
  const visit=(value:any):void=>{
    if(++nodes>CIV_ADOPTION_LIMITS.nodes)fail('ledger node budget exceeded');
    if(typeof value==='number'&&(!Number.isSafeInteger(value)||Object.is(value,-0)))fail('safe integer JSON numbers required');
    if(typeof value==='string'){units+=value.length;if(!wellFormed(value)||value.length>65536||units>32*1024*1024)fail('invalid bounded JSON text');}
    else if(value&&typeof value==='object'){
      if(Array.isArray(value)&&value.length>50000)fail('array budget exceeded');
      for(const [key,child] of Object.entries(value)){if(!wellFormed(key))fail('malformed Unicode key');visit(child);}
    }
  };
  visit(ledger);
  const active=await replay(ledger);
  return {records:ledger.records,active,sha256:await compositionSha256(bytes),byteLength:bytes.length};
}
const packetObservations=new WeakMap<SpeciesCompositionPacket,JsonObject>();
/** Exact reviewed packet join; an unmatched declaration never acquires authority. */
export function matchCivAdoptionPacket(entry:JsonObject,packet:SpeciesCompositionPacket):boolean {
  if(entry.proposalPin.sha256!==packet.receipt.proposalSha256||entry.proposalPin.byteLength!==packet.originalProposal.length||
    !sameCompositionJson(entry.proposal,packet.proposal))return false;
  const cached=packetObservations.get(packet);if(cached)return sameCompositionJson(entry.observation,cached);
  const bytes=packet.sourceBytes.get('sources/civilization-observations.json');if(!bytes)return false;
  const source=compositionJson(bytes,16*1024*1024,32,500000);
  const civ=reviewCompositionCivSource(source,packet.proposal.civilization.body);
  const p=packet.proposal,row=civ.observations.find((row:JsonObject)=>row.year===p.temporal.sampleYear);
  const arc=row?.arcs.find((arc:JsonObject)=>arc.id===p.civilization.arcId&&arc.lineageId===p.civilization.lineageId);
  if(!row||!arc)return false;
  const observed={sourceFormat:civ.sourceFormat,observationsSha256:packet.sourceDigests.civilization,
    body:civ.body,provenance:civ.provenance,interval:civ.interval,sampleYear:row.year,sourceTick:row.sourceTick,
    status:row.status,annualOutcome:row.annualOutcome,arc};
  packetObservations.set(packet,observed);return sameCompositionJson(entry.observation,observed);
}
