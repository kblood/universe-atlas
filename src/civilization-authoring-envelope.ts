/** Reviewable authoring inputs for an offline Civilization Lab importer.
 * Artifact hashes, completeness and field coverage are author declarations.
 * The importer must read/hash the bytes, check evidence payload identity and
 * coverage, resolve JSON pointers and run the
 * Lab's validateStub, expandDomain and validatePlanet before compilation.
 * This module neither reads fixtures nor supplies a history provider. */
import {formatAddress, parseAddress} from './address.ts';
import {UNIVERSE_END_NS, YEAR_NS} from './world-time.ts';
import {CIVILIZATION_MAX_YEAR} from './civilization-query.ts';
import {parseUniqueJson} from './unique-json.ts';

export const CIVILIZATION_AUTHORING_ENVELOPE_VERSION = 'atlas-civilization-authoring-envelope-1';
export const CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES = 1024 * 1024;
const EVIDENCE_VERSION = 'atlas-civilization-environment-evidence-1';

export type CivilizationFieldProvenance = {
  /** RFC 6901 pointer to one authored field in the referenced JSON artifact.
   * The importer verifies existence and coverage against the Lab contract. */
  pointer:string;
  source:'atlas-evidence'|'authored-policy';
  rationale:string;
  evidenceIds:readonly string[];
};
export type CivilizationAuthoredArtifact = {
  /** Relative to the Civilization Lab repository, matching readFixture. */
  fixture:string;
  /** SHA-256 of exact UTF-8 file bytes, not Lab canonicalBytes/digest. */
  sha256:string;
  /** Assertions pending inspection of the referenced file. */
  allRequiredFieldsAuthored:true;
  allAuthoredFieldsHaveProvenance:true;
  fields:readonly CivilizationFieldProvenance[];
};
export type CivilizationAuthoringEnvelope = {
  version:typeof CIVILIZATION_AUTHORING_ENVELOPE_VERSION;
  fidelity:'authored-scenario';
  policy:{id:string; version:string; rationale:string};
  binding:{
    universeSeed:string; bodyAddress:string; domainId:string; labBody:string;
    /** Canonical unsigned decimal ns; Lab year zero is an explicit choice. */
    originNs:string; fromYear:number; untilYear:number;
    labSystem:string; sourceFixture:string; sourceBody:string;
  };
  evidence:readonly {
    id:string; exporterVersion:typeof EVIDENCE_VERSION;
    bodyAddress:string; universeSeed:string;
    /** JSON artifact path relative to the Universe Atlas repository root.
     * Importers must enforce resolved containment, including symlinks. */
    artifactPath:string;
    /** SHA-256 of exact UTF-8 artifact file bytes, including whitespace/BOM
     * if present; no JSON reserialization or Lab canonicalBytes conversion. */
    sha256:string;
    /** Samples do not establish complete regions, epochs or absence of life. */
    coverage:'sampled-points-and-instants';
  }[];
  labInputs:{
    contract:'civ-transition-table-1';
    domain:CivilizationAuthoredArtifact;
    /** Must exactly match the DomainStub's SystemRefs after bytes are read.
     * Both planet and system fixtures are accepted by Lab expandDomain. */
    systems:readonly (CivilizationAuthoredArtifact & {id:string; bodyPrefix:string})[];
  };
};
export type CivilizationAuthoringReview = {
  status:'authored-inputs-present';
  artifactBytesVerified:false;
  labValidation:'required';
  envelope:CivilizationAuthoringEnvelope;
};

function fail(message:string):never {throw new TypeError(`Civilization authoring: ${message}`);}
function record(value:unknown, keys:readonly string[], label:string):Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail(`${label} must be a plain closed record`);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(descriptors, key)) ||
    Object.values(descriptors).some(field => !('value' in field) || !field.enumerable)) fail(`${label} has missing, extra or accessor fields`);
  return value as Record<string,unknown>;
}
function list(value:unknown, min:number, max:number, label:string):unknown[] {
  if (!Array.isArray(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length < min || value.length > max ||
    Reflect.ownKeys(value).length !== value.length + 1) fail(`${label} must be a dense array of ${min}..${max} entries`);
  for (let index = 0; index < value.length; index++) {
    const field = Object.getOwnPropertyDescriptor(value, String(index));
    if (!field || !('value' in field) || !field.enumerable) fail(`${label} must contain plain array values`);
  }
  return value;
}
function text(value:unknown, label:string):string {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} must be nonempty text`);
  return value;
}
function literal(value:unknown, expected:unknown, label:string):void {
  if (value !== expected) fail(`${label} must be ${String(expected)}`);
}
function labId(value:unknown, label:string, body = false):string {
  const id = text(value, label);
  if (id.length > 128 || /[^A-Za-z0-9_./:-]/.test(id) ||
    (body ? id.includes(':lin:') : /^(arc:|lin:)/.test(id))) fail(`${label} violates Lab identity grammar`);
  return id;
}
function bodyAddress(value:unknown):string {
  const address = text(value, 'body address');
  const parsed = parseAddress(address);
  if (!parsed || !('slot' in parsed) || formatAddress(parsed) !== address ||
    !/^planet\/(0|[1-9]\d*)(?:\/moon\/(0|[1-9]\d*))?$/.test(parsed.slot)) fail('body address must be a canonical Atlas planet or moon');
  return address;
}
function hash(value:unknown):void {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) fail('hash must be a lowercase SHA-256 declaration');
}
function fixturePath(value:unknown, label = 'fixture path'):string {
  const path = text(value, label);
  // A conservative subset of readFixture paths: no URL/drive, traversal,
  // escape characters or empty components, on Windows as well as POSIX.
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_./-]*\.json$/.test(path) ||
    path.split('/').some(part => !part || part === '.' || part === '..')) fail(`${label} must be a safe relative JSON path`);
  return path;
}
function unique(value:string, seen:Set<string>, label:string):void {
  if (seen.has(value)) fail(`duplicate ${label}`);
  seen.add(value);
}
function artifact(value:unknown, evidenceIds:Set<string>, system:boolean):Record<string,unknown> {
  const keys = ['fixture', 'sha256', 'allRequiredFieldsAuthored', 'allAuthoredFieldsHaveProvenance', 'fields'];
  const input = record(value, system ? [...keys, 'id', 'bodyPrefix'] : keys, 'artifact');
  fixturePath(input.fixture); hash(input.sha256);
  literal(input.allRequiredFieldsAuthored, true, 'complete-input declaration');
  literal(input.allAuthoredFieldsHaveProvenance, true, 'field-coverage declaration');
  const pointers = new Set<string>();
  for (const entry of list(input.fields, 1, 4096, 'field provenance')) {
    const field = record(entry, ['pointer', 'source', 'rationale', 'evidenceIds'], 'field provenance');
    const pointer = text(field.pointer, 'field pointer');
    if (!pointer.startsWith('/') || /~(?![01])/.test(pointer)) fail('field pointer must use RFC 6901 syntax and identify a field');
    unique(pointer, pointers, 'field pointer');
    text(field.rationale, 'field rationale');
    if (field.source !== 'atlas-evidence' && field.source !== 'authored-policy') fail('field source must be atlas-evidence or authored-policy');
    const used = new Set<string>();
    for (const id of list(field.evidenceIds, field.source === 'atlas-evidence' ? 1 : 0, 32, 'field evidence IDs')) {
      const evidenceId = text(id, 'evidence ID');
      if (!evidenceIds.has(evidenceId)) fail('field references unknown evidence');
      unique(evidenceId, used, 'field evidence ID');
    }
  }
  return input;
}

/** Validate the envelope's declarations and return a detached JSON-safe copy.
 * authored-inputs-present means references and author assertions are present;
 * it does not certify their bytes, complete field coverage or Lab validity.
 * Never pass this status to civilizationAt as a simulation/provider result. */
export function reviewCivilizationAuthoringEnvelope(value:unknown):CivilizationAuthoringReview {
  const envelope = record(value, ['version', 'fidelity', 'policy', 'binding', 'evidence', 'labInputs'], 'envelope');
  literal(envelope.version, CIVILIZATION_AUTHORING_ENVELOPE_VERSION, 'version');
  literal(envelope.fidelity, 'authored-scenario', 'fidelity');
  const policy = record(envelope.policy, ['id', 'version', 'rationale'], 'policy');
  for (const key of ['id', 'version', 'rationale']) text(policy[key], `policy ${key}`);
  const binding = record(envelope.binding, ['universeSeed', 'bodyAddress', 'domainId', 'labBody', 'originNs',
    'fromYear', 'untilYear', 'labSystem', 'sourceFixture', 'sourceBody'], 'binding');
  const seed = text(binding.universeSeed, 'universe seed');
  const address = bodyAddress(binding.bodyAddress);
  labId(binding.domainId, 'domain ID');
  const labBody = labId(binding.labBody, 'effective Lab body ID', true);
  const labSystem = labId(binding.labSystem, 'Lab system ID');
  const sourceBody = labId(binding.sourceBody, 'source body ID', true);
  const sourceFixture = fixturePath(binding.sourceFixture);
  const originText = text(binding.originNs, 'originNs');
  if (!/^(0|[1-9]\d*)$/.test(originText) || originText.length > UNIVERSE_END_NS.toString().length) fail('originNs must be a canonical bounded decimal');
  const originNs = BigInt(originText);
  const from = binding.fromYear, until = binding.untilYear;
  if (typeof from !== 'number' || typeof until !== 'number' || !Number.isSafeInteger(from) || !Number.isSafeInteger(until) ||
    from < 0 || until > CIVILIZATION_MAX_YEAR || from >= until || from % 10 !== 0 || until % 10 !== 0 ||
    originNs + BigInt(until) * YEAR_NS > UNIVERSE_END_NS) fail('binding needs decade-aligned years within the Lab and universe time limits');
  const evidenceIds = new Set<string>(), evidenceHashesByPath = new Map<string,unknown>();
  for (const entry of list(envelope.evidence, 1, 32, 'evidence')) {
    const evidence = record(entry, ['id', 'exporterVersion', 'bodyAddress', 'universeSeed', 'artifactPath', 'sha256', 'coverage'], 'evidence');
    unique(text(evidence.id, 'evidence ID'), evidenceIds, 'evidence ID');
    literal(evidence.exporterVersion, EVIDENCE_VERSION, 'evidence exporter version');
    literal(evidence.coverage, 'sampled-points-and-instants', 'evidence coverage');
    if (bodyAddress(evidence.bodyAddress) !== address || evidence.universeSeed !== seed) fail('evidence identity must match binding');
    const path = fixturePath(evidence.artifactPath, 'evidence artifact path');
    hash(evidence.sha256);
    if (evidenceHashesByPath.has(path) && evidenceHashesByPath.get(path) !== evidence.sha256) fail('evidence artifact path has conflicting hash declarations');
    evidenceHashesByPath.set(path, evidence.sha256);
  }
  const inputs = record(envelope.labInputs, ['contract', 'domain', 'systems'], 'Lab inputs');
  literal(inputs.contract, 'civ-transition-table-1', 'Lab contract');
  const domain = artifact(inputs.domain, evidenceIds, false);
  const hashesByPath = new Map<string,unknown>(), systemIds = new Set<string>();
  let boundSystem:Record<string,unknown>|undefined;
  for (const entry of list(inputs.systems, 1, 32, 'system inputs')) {
    const system = artifact(entry, evidenceIds, true);
    const id = labId(system.id, 'system ID');
    labId(system.bodyPrefix, 'body prefix', true);
    unique(id, systemIds, 'system ID');
    const path = system.fixture as string;
    if (path === domain.fixture || hashesByPath.has(path) && hashesByPath.get(path) !== system.sha256) fail('artifact path has conflicting declarations');
    // Lab domains may reuse one template fixture under different prefixes.
    hashesByPath.set(path, system.sha256);
    if (id === labSystem && system.fixture === sourceFixture) boundSystem = system;
  }
  if (!boundSystem) fail('binding must identify a declared system fixture');
  // Match Lab domain.mjs:expandDomain exactly, including its last-colon
  // suffix rule. Raw fixture body IDs are not necessarily compiled IDs.
  if (`${boundSystem.bodyPrefix as string}${sourceBody.slice(sourceBody.lastIndexOf(':'))}` !== labBody) fail('effective Lab body ID disagrees with SystemRef prefix expansion');
  return {status:'authored-inputs-present', artifactBytesVerified:false, labValidation:'required',
    envelope:JSON.parse(JSON.stringify(value)) as CivilizationAuthoringEnvelope};
}

/** Decode the bounded text-file boundary before reviewing any declared binding data. */
export function parseCivilizationAuthoringEnvelopeJson(source:string):CivilizationAuthoringReview {
  if (typeof source !== 'string' || new TextEncoder().encode(source).byteLength > CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES) {
    throw new Error(`Civilization authoring envelope must be no larger than ${CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES} bytes`);
  }
  return reviewCivilizationAuthoringEnvelope(parseUniqueJson(source, 32));
}
