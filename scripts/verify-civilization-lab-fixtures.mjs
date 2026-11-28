#!/usr/bin/env node
/** Offline, read-only fixture checks. The supplied Lab root is data only:
 * no code or schema is imported or executed from it. Requires Node's native
 * TypeScript support, like verify-civilization-evidence.mjs.
 *
 * node scripts/verify-civilization-lab-fixtures.mjs --lab-root <dir> --envelope <file.json>
 * Exit 1 means a declared fixture check failed. Official Lab validation,
 * provenance, complete coverage and evidence verification remain separate.
 */
import {createHash} from 'node:crypto';
import {open, realpath, stat} from 'node:fs/promises';
import {isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, TextDecoder} from 'node:util';
import {reviewCivilizationAuthoringEnvelope} from '../src/civilization-authoring-envelope.ts';

export const CIVILIZATION_LAB_FIXTURE_VERIFICATION_VERSION = 'atlas-civilization-lab-fixture-verification-3';
export const CIVILIZATION_INPUT_BUNDLE_VERSION = 'atlas-civilization-input-bundle-1';
export const CIVILIZATION_AUTHORED_TERMINAL_COVERAGE_VERSION = 'atlas-civilization-authored-terminal-coverage-1';
const MAX_JSON_BYTES = 64 * 1024 * 1024;
const CAPTURE_LIMITS = Object.freeze({jsonFixtures:34, fixtureBytes:MAX_JSON_BYTES,
  rawBytes:64 * 1024 * 1024, envelopeBytes:1024 * 1024, bundleBytes:96 * 1024 * 1024});
const TEMPERATE_FIXTURE = 'fixtures/planets/temperate.json';
const TRANSITION_TABLE = 'docs/transition-table-v1.md';
const FIELD_INVENTORY_LIMITS = Object.freeze({nodes:32768, terminalPaths:8192, pointerLength:4096, pointerCharacters:2 * 1024 * 1024});
const BODY_INVENTORY_LIMITS = Object.freeze({bodiesPerFixture:8, regionsPerBody:64, epochRowsPerBody:65536,
  epochTextCharacters:128, diagnosticTextCharacters:256});
const AGGREGATE_INVENTORY_LIMITS = Object.freeze({fieldNodes:65536, terminalPaths:16384,
  pointerCharacters:4 * 1024 * 1024, bodies:64, regions:2048, epochRows:65536});
const REQUIRED_UNTIL_EPOCH = 2000n;

function contained(root, path) {
  const suffix = relative(root, path);
  return suffix !== '' && suffix !== '..' && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
}
function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function closed(value, keys) {
  return object(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function labId(value, body = false) {
  return typeof value === 'string' && value.length > 0 && value.length <= 128 &&
    /^[A-Za-z0-9_./:-]+$/.test(value) && (body ? !value.includes(':lin:') : !/^(arc:|lin:)/.test(value));
}
function jsonBytes(bytes) {
  // Decode only after hashing the original bytes, including any UTF-8 BOM.
  return JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
}
async function readRegular(path, captureBudget = null) {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile()) throw new TypeError('JSON target must be a regular file');
    if (info.size > MAX_JSON_BYTES) throw new RangeError(`JSON target exceeds ${MAX_JSON_BYTES} bytes`);
    if (captureBudget && info.size > CAPTURE_LIMITS.rawBytes - captureBudget.used) throw new RangeError('Input bundle raw-byte budget exceeded');
    if (captureBudget) captureBudget.used += info.size;
    // Bound the read even if a file grows after stat. Trusted roots must not be
    // changed concurrently; this is not a hostile-filesystem snapshot reader.
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    if (length > info.size) throw new TypeError('JSON target grew during read');
    if (captureBudget) captureBudget.used -= info.size - length;
    return bytes.subarray(0, length);
  } finally {
    await handle.close();
  }
}
async function readFixture(root, fixture, captureBudget = null, parseJson = true) {
  const result = {actualSha256:null, jsonStatus:'not-read', value:null, errors:[]};
  let bytes;
  try {
    // Envelope review rejects absolute paths, drives, traversal and backslashes.
    const candidate = resolve(root, fixture);
    if (!contained(root, candidate)) throw new TypeError('fixture path escapes the Lab root');
    const target = await realpath(candidate);
    if (!contained(root, target)) throw new TypeError('resolved fixture path escapes the Lab root');
    bytes = await readRegular(target, captureBudget);
  } catch (error) {
    if (captureBudget) throw error;
    result.errors.push({stage:'read', message:error.message});
    return result;
  }
  result.actualSha256 = createHash('sha256').update(bytes).digest('hex');
  if (captureBudget) result.bytes = bytes;
  if (!parseJson) return result;
  try {
    result.value = jsonBytes(bytes);
    result.jsonStatus = 'parsed';
  } catch (error) {
    result.jsonStatus = 'rejected';
    result.errors.push({stage:'json', message:error.message});
  }
  return result;
}

/** RFC 6901 lookup against actual JSON values, never inherited properties.
 * Array tokens must be canonical indexes; '-' and 'length' are not elements. */
function pointerTarget(value, pointer) {
  let current = value;
  for (const raw of pointer.slice(1).split('/')) {
    const token = raw.replace(/~[01]/g, escape => escape === '~0' ? '~' : '/');
    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(token)) return {resolved:false};
      const index = Number(token);
      if (!Number.isSafeInteger(index) || index >= current.length || !Object.hasOwn(current, token)) return {resolved:false};
    } else if (!object(current) || !Object.hasOwn(current, token)) return {resolved:false};
    current = current[token];
  }
  return {resolved:true, value:current};
}
const resolvePointer = (value, pointer) => pointerTarget(value, pointer).resolved;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const pointerToken = token => String(token).replace(/~/g, '~0').replace(/\//g, '~1');
function* ownJsonKeys(value) {
  for (const key in value) if (Object.hasOwn(value, key)) yield key;
}

/** Inventory terminals, including empty containers. A declaration for a parent
 * container never covers a child. Frames visit one child at a time so deeply
 * nested JSON and wide arrays do not create a recursive/unbounded work stack. */
function authoredFieldInventory(declaration, read, budget) {
  const report = {status:'unavailable', limits:FIELD_INVENTORY_LIMITS, visitedNodes:0,
    pointerCharacters:0, truncationReason:null, coveredTerminalCount:0, uncoveredTerminalCount:0, terminalPaths:[]};
  if (read.jsonStatus !== 'parsed') return report;
  report.status = 'inventoried';
  const declared = new Set(declaration.fields.map(field => field.pointer));
  const frames = [{value:read.value, pointer:'', entered:false}];
  while (frames.length) {
    const frame = frames.at(-1);
    if (!frame.entered) {
      const reason = report.visitedNodes >= FIELD_INVENTORY_LIMITS.nodes ? 'node-limit' :
        report.terminalPaths.length >= FIELD_INVENTORY_LIMITS.terminalPaths ? 'terminal-path-limit' :
        budget.used.fieldNodes >= budget.limits.fieldNodes ? 'aggregate-field-node-limit' :
        budget.used.terminalPaths >= budget.limits.terminalPaths ? 'aggregate-terminal-path-limit' :
        frame.pointer.length > FIELD_INVENTORY_LIMITS.pointerLength ? 'pointer-length-limit' :
        report.pointerCharacters + frame.pointer.length > FIELD_INVENTORY_LIMITS.pointerCharacters ? 'pointer-character-limit' :
        budget.used.pointerCharacters + frame.pointer.length > budget.limits.pointerCharacters ? 'aggregate-pointer-character-limit' : null;
      if (reason) {report.status = 'truncated'; report.truncationReason = reason; break;}
      report.visitedNodes++;
      report.pointerCharacters += frame.pointer.length;
      budget.used.fieldNodes++;
      budget.used.pointerCharacters += frame.pointer.length;
      frame.entered = true;
      frame.array = Array.isArray(frame.value);
      frame.keys = !frame.array && object(frame.value) ? ownJsonKeys(frame.value) : null;
      frame.key = frame.keys ? frame.keys.next() : {done:true};
      frame.next = 0;
      if (frame.array ? frame.value.length === 0 : frame.key.done) {
        const covered = declared.has(frame.pointer);
        report.terminalPaths.push({pointer:frame.pointer, kind:Array.isArray(frame.value) ? 'empty-array' :
          object(frame.value) ? 'empty-object' : frame.value === null ? 'null' : typeof frame.value, covered});
        budget.used.terminalPaths++;
        if (covered) report.coveredTerminalCount++; else report.uncoveredTerminalCount++;
        frames.pop();
      }
    } else {
      const child = frame.array ? {done:frame.next >= frame.value.length, value:frame.next++} : frame.key;
      if (child.done) {frames.pop(); continue;}
      const key = String(child.value);
      // Count the escaped token before allocating it or the complete pointer.
      // A raw key can occupy most of a 64 MiB fixture on its own.
      let length = frame.pointer.length + 1 + key.length;
      const pathLimit = FIELD_INVENTORY_LIMITS.pointerLength;
      const localOutputLimit = FIELD_INVENTORY_LIMITS.pointerCharacters - report.pointerCharacters;
      const aggregateOutputLimit = budget.limits.pointerCharacters - budget.used.pointerCharacters;
      const outputLimit = Math.min(localOutputLimit, aggregateOutputLimit);
      if (length <= pathLimit && length <= outputLimit) {
        for (const character of key) {
          if (character === '~' || character === '/') length++;
          if (length > pathLimit || length > outputLimit) break;
        }
      }
      if (length > pathLimit || length > outputLimit) {
        report.status = 'truncated';
        report.truncationReason = length > pathLimit ? 'pointer-length-limit' :
          length > localOutputLimit ? 'pointer-character-limit' : 'aggregate-pointer-character-limit';
        break;
      }
      if (frame.keys) frame.key = frame.keys.next();
      frames.push({value:frame.value[key], pointer:`${frame.pointer}/${pointerToken(key)}`, entered:false});
    }
  }
  report.terminalPaths.sort((a, b) => compare(a.pointer, b.pointer));
  return report;
}

/** Omit oversized text rather than exposing a clipped identifier as real. */
function diagnosticText(value, pointer, issues) {
  if (typeof value !== 'string') return null;
  if (value.length > BODY_INVENTORY_LIMITS.diagnosticTextCharacters) {
    issues.push({pointer, reason:'diagnostic-text-limit', characters:value.length,
      limit:BODY_INVENTORY_LIMITS.diagnosticTextCharacters, projection:'omitted'});
    return null;
  }
  return value;
}
function availabilityInventory(body, key, sourcePointer, issues) {
  const value = object(body) ? body[key] : undefined;
  if (value === undefined) return {status:'missing', digestVerified:false};
  if (!object(value) || !['known', 'absent', 'unsupported'].includes(value.status)) return {status:'invalid', digestVerified:false};
  const report = {status:value.status, digestVerified:false};
  if (value.status === 'known') report.valueStatus = object(value.value) ? 'object' : 'invalid';
  if (value.status === 'absent') report.reason = diagnosticText(value.reason, `${sourcePointer}/${key}/reason`, issues);
  if (value.status === 'unsupported') report.capability = diagnosticText(value.capability, `${sourcePointer}/${key}/capability`, issues);
  return report;
}
function epochInteger(value) {
  return typeof value === 'string' && value.length <= BODY_INVENTORY_LIMITS.epochTextCharacters &&
    /^(0|-?[1-9]\d*)$/.test(value) ? BigInt(value) : null;
}
function observedCoverage(intervals) {
  const changes = new Map([[0n, 0], [REQUIRED_UNTIL_EPOCH, 0]]);
  for (const row of intervals) {
    const from = row.from < 0n ? 0n : row.from, until = row.until > REQUIRED_UNTIL_EPOCH ? REQUIRED_UNTIL_EPOCH : row.until;
    if (from >= until) continue;
    changes.set(from, (changes.get(from) ?? 0) + 1);
    changes.set(until, (changes.get(until) ?? 0) - 1);
  }
  const boundaries = [...changes.keys()].sort(compare), covered = [], gaps = [], overlaps = [];
  const append = (list, from, until, count) => {
    const last = list.at(-1);
    if (last && last.untilEpoch === String(from) && (count === undefined || last.rowCount === count)) last.untilEpoch = String(until);
    else list.push({fromEpoch:String(from), untilEpoch:String(until), ...(count === undefined ? {} : {rowCount:count})});
  };
  let count = 0;
  for (let index = 0; index + 1 < boundaries.length; index++) {
    const from = boundaries[index], until = boundaries[index + 1];
    count += changes.get(from);
    if (count === 0) append(gaps, from, until);
    else {
      append(covered, from, until);
      if (count > 1) append(overlaps, from, until, count);
    }
  }
  return {covered, gaps, overlaps};
}

/** Diagnostic projection only: no availability digests or Lab schema/semantic
 * validators are executed. Coverage is observed against [0,2000), even when the
 * envelope binds a shorter history. Invalid source rows remain visible. */
function bodyInventory(declaration, body, sourcePointer, budget) {
  budget.used.bodies++;
  const diagnosticTextIssues = [];
  const sourceBody = diagnosticText(object(body) ? body.body : null, `${sourcePointer}/body`, diagnosticTextIssues);
  const report = {fixture:declaration.fixture, sourcePointer, sourceBody,
    sourceSystem:diagnosticText(object(body) ? body.system : null, `${sourcePointer}/system`, diagnosticTextIssues),
    system:declaration.id, bodyPrefix:declaration.bodyPrefix,
    effectiveBody:sourceBody === null ? null : `${declaration.bodyPrefix}${sourceBody.slice(sourceBody.lastIndexOf(':'))}`,
    availability:Object.fromEntries(['lifecycle', 'partition', 'epochs'].map(key => [key, availabilityInventory(body, key, sourcePointer, diagnosticTextIssues)])),
    diagnosticTextIssues,
    limits:BODY_INVENTORY_LIMITS, truncations:[], regionIds:[], invalidRegionPointers:[], duplicateRegionIds:[],
    invalidEpochRows:[], incompleteEpochRows:[], unknownRegionRows:[], sourceEpochOrderViolations:[],
    sourceEpochOrderStatus:'unavailable', observedCoverageStatus:'unavailable', regions:[]};
  const partition = object(body) && object(body.partition) && body.partition.status === 'known' ? body.partition.value : null;
  const regions = object(partition) && Array.isArray(partition.regions) ? partition.regions : null;
  if (regions) {
    if (regions.length > BODY_INVENTORY_LIMITS.regionsPerBody) report.truncations.push({kind:'region-limit', omitted:regions.length - BODY_INVENTORY_LIMITS.regionsPerBody});
    const localCount = Math.min(regions.length, BODY_INVENTORY_LIMITS.regionsPerBody);
    const count = Math.min(localCount, budget.limits.regions - budget.used.regions);
    if (count < localCount) report.truncations.push({kind:'aggregate-region-limit', omitted:localCount - count});
    const seen = new Set();
    regions.slice(0, count).forEach((region, index) => {
      budget.used.regions++;
      const regionId = diagnosticText(object(region) ? region.id : null,
        `${sourcePointer}/partition/value/regions/${index}/id`, diagnosticTextIssues);
      if (regionId === null || !/^r(0\d|[12]\d|3[01])$/.test(regionId)) {
        report.invalidRegionPointers.push(`${sourcePointer}/partition/value/regions/${index}`);
      } else if (seen.has(regionId)) report.duplicateRegionIds.push(regionId);
      else {seen.add(regionId); report.regionIds.push(regionId);}
    });
    report.regionIds.sort(compare);
    report.duplicateRegionIds = [...new Set(report.duplicateRegionIds)].sort(compare);
  }
  const epochs = object(body) && object(body.epochs) && body.epochs.status === 'known' ? body.epochs.value : null;
  const rows = object(epochs) && Array.isArray(epochs.rows) ? epochs.rows : null;
  const intervals = new Map(report.regionIds.map(id => [id, []]));
  let previous = null, sourceOrdered = true;
  if (rows) {
    if (rows.length > BODY_INVENTORY_LIMITS.epochRowsPerBody) report.truncations.push({kind:'epoch-row-limit', omitted:rows.length - BODY_INVENTORY_LIMITS.epochRowsPerBody});
    const localCount = Math.min(rows.length, BODY_INVENTORY_LIMITS.epochRowsPerBody);
    const count = Math.min(localCount, budget.limits.epochRows - budget.used.epochRows);
    if (count < localCount) report.truncations.push({kind:'aggregate-epoch-row-limit', omitted:localCount - count});
    rows.slice(0, count).forEach((row, index) => {
      budget.used.epochRows++;
      const pointer = `${sourcePointer}/epochs/value/rows/${index}`;
      const regionTextLimited = object(row) && typeof row.regionId === 'string' &&
        row.regionId.length > BODY_INVENTORY_LIMITS.diagnosticTextCharacters;
      const regionId = diagnosticText(object(row) ? row.regionId : null, `${pointer}/regionId`, diagnosticTextIssues);
      const textLimited = object(row) && [row.fromEpoch, row.untilEpoch].some(value =>
        typeof value === 'string' && value.length > BODY_INVENTORY_LIMITS.epochTextCharacters);
      const from = object(row) && !textLimited ? epochInteger(row.fromEpoch) : null;
      const until = object(row) && !textLimited ? epochInteger(row.untilEpoch) : null;
      const reasons = [];
      if (regionTextLimited) report.incompleteEpochRows.push({pointer, regionId:null, reason:'diagnostic-text-limit'});
      if (textLimited) report.incompleteEpochRows.push({pointer, regionId, reason:'epoch-text-limit'});
      else if (from === null || until === null) reasons.push('noncanonical-epoch-bounds');
      else if (from >= until) reasons.push('nonpositive-interval');
      if (!regionTextLimited && (regionId === null || !/^r(0\d|[12]\d|3[01])$/.test(regionId))) reasons.push('invalid-region-id');
      if (reasons.length) report.invalidEpochRows.push({pointer, regionId, reasons});
      if (from !== null && regionId !== null) {
        if (previous && (previous.from > from || previous.from === from && previous.regionId >= regionId)) {
          sourceOrdered = false;
          report.sourceEpochOrderViolations.push({previousPointer:previous.pointer, pointer});
        }
        previous = {from, regionId, pointer};
      }
      if (!regionTextLimited) {
        if (!intervals.has(regionId)) report.unknownRegionRows.push({pointer, regionId});
        else if (!textLimited && !reasons.length) intervals.get(regionId).push({from, until, pointer});
      }
    });
    const epochTextLimitedRows = report.incompleteEpochRows.reduce((count, row) => count + (row.reason === 'epoch-text-limit' ? 1 : 0), 0);
    if (epochTextLimitedRows) report.truncations.push({kind:'epoch-text-limit', omittedRows:epochTextLimitedRows});
  }
  if (diagnosticTextIssues.length) report.truncations.push({kind:'diagnostic-text-limit', omittedValues:diagnosticTextIssues.length});
  if (rows) report.sourceEpochOrderStatus = report.truncations.length ? 'truncated' : !sourceOrdered ? 'out-of-order' :
    report.invalidEpochRows.length ? 'unassessable-invalid-rows' : 'ordered';
  for (const regionId of report.regionIds) {
    const own = intervals.get(regionId).sort((a, b) => compare(a.from, b.from) || compare(a.until, b.until) || compare(a.pointer, b.pointer));
    const coverage = rows ? observedCoverage(own) : null;
    report.regions.push({regionId, status:!coverage ? 'unavailable' : report.truncations.length ? 'partial-observations' : coverage.gaps.length ? 'gaps-observed' :
      coverage.overlaps.length ? 'overlaps-observed' : 'single-coverage-observed',
      intervals:own.map(row => ({pointer:row.pointer, fromEpoch:String(row.from), untilEpoch:String(row.until)})), observedCoverage:coverage});
  }
  if (regions && rows) report.observedCoverageStatus = report.truncations.length ? 'truncated' : report.regionIds.length === 0 ? 'no-inspectable-regions' :
    report.invalidRegionPointers.length || report.duplicateRegionIds.length || report.invalidEpochRows.length ||
    report.unknownRegionRows.length || !sourceOrdered || report.regions.some(region => region.status !== 'single-coverage-observed') ?
      'diagnostics-present' : 'single-coverage-observed';
  return report;
}
function artifactReport(declaration, read, budget) {
  const report = {
    fixture:declaration.fixture, expectedSha256:declaration.sha256, actualSha256:read.actualSha256,
    hashStatus:read.actualSha256 === null ? 'not-read' : read.actualSha256 === declaration.sha256 ? 'matched' : 'mismatched',
    jsonStatus:read.jsonStatus, schemaMarkerStatus:'not-checked', structureStatus:'not-checked',
    identityStatus:'not-checked', pointerStatus:'not-checked', pointers:[], errors:[...read.errors],
    authoredFieldInventory:authoredFieldInventory(declaration, read, budget),
  };
  if (report.hashStatus === 'mismatched') report.errors.push({stage:'hash', message:'exact file bytes disagree with the declared SHA-256'});
  if (read.jsonStatus === 'parsed') {
    report.pointers = declaration.fields.map(field => ({pointer:field.pointer,
      status:resolvePointer(read.value, field.pointer) ? 'resolved' : 'missing'}));
    report.pointerStatus = report.pointers.every(field => field.status === 'resolved') ? 'resolved' : 'rejected';
    for (const field of report.pointers) {
      if (field.status !== 'resolved') report.errors.push({stage:'pointer', message:`field pointer does not resolve: ${field.pointer}`});
    }
  }
  return report;
}
function check(report, stage, checks) {
  const passed = Object.values(checks).every(Boolean);
  for (const [field, valid] of Object.entries(checks)) {
    if (!valid) report.errors.push({stage, message:`${field} failed`});
  }
  return passed ? 'matched' : 'rejected';
}
function planetStructure(value) {
  return closed(value, ['schemaVersion', 'body', 'system', 'profile', 'hosting', 'lifecycle', 'partition', 'epochs']) &&
    ['temperate', 'arid', 'cold', 'anoxic', 'habitat', 'barren'].includes(value.profile) &&
    ['habitable', 'habitat-buildable', 'barren'].includes(value.hosting) &&
    ['lifecycle', 'partition', 'epochs'].every(key => object(value[key]));
}

/** Review the envelope before any root/fixture read. These are bounded marker,
 * structure, identity and pointer checks, not validateStub/validatePlanet or
 * expandDomain: routes, availability digests, epochs and provenance are not
 * validated. At most 33 declarations, 4096 pointers per artifact and 64 MiB per
 * JSON file are read. Reused fixture paths are read once and reported per ref.
 * Additive, capped preflight inventories describe those same parsed bytes;
 * their diagnostics never change fixtureChecksPassed or readiness flags.
 */
export async function verifyCivilizationLabFixtures(value, labRoot) {
  const {envelope} = reviewCivilizationAuthoringEnvelope(value);
  if (typeof labRoot !== 'string' || !labRoot.trim()) throw new TypeError('An explicit Lab repository root is required');
  const root = await realpath(resolve(labRoot));
  if (!(await stat(root)).isDirectory()) throw new TypeError('Lab repository root must be a directory');
  const reads = new Map();
  for (const declaration of [envelope.labInputs.domain, ...envelope.labInputs.systems]) {
    if (!reads.has(declaration.fixture)) reads.set(declaration.fixture, await readFixture(root, declaration.fixture));
  }
  return reportFixtureReads(envelope, root, reads);
}

// Every entry point checks the exact parsed buffers in its own read Map.
// A previous caller-supplied report is never accepted as fixture evidence.
function reportFixtureReads(envelope, root, reads) {
  const domainRead = reads.get(envelope.labInputs.domain.fixture);
  const inventoryBudget = {limits:AGGREGATE_INVENTORY_LIMITS,
    used:{fieldNodes:0, terminalPaths:0, pointerCharacters:0, bodies:0, regions:0, epochRows:0}};
  const domain = artifactReport(envelope.labInputs.domain, domainRead, inventoryBudget);
  let refsMatch = false;
  if (domainRead.jsonStatus === 'parsed') {
    const payload = domainRead.value;
    domain.schemaMarkerStatus = check(domain, 'schema-marker', {
      DomainStub:object(payload) && payload.schemaVersion === 'civ-domain-stub-1',
    });
    const refs = object(payload) && Array.isArray(payload.systems) ? payload.systems : [];
    const refsShape = refs.length >= 1 && refs.length <= 32 && refs.every(ref =>
      closed(ref, ['id', 'fixture', 'bodyPrefix']) && labId(ref.id) && labId(ref.bodyPrefix, true) && typeof ref.fixture === 'string');
    domain.structureStatus = check(domain, 'structure', {
      DomainStubTopLevel:closed(payload, ['schemaVersion', 'id', 'systems', 'routes', 'origins', 'fromYear', 'untilYear']),
      SystemRefs:refsShape,
      routesArray:object(payload) && Array.isArray(payload.routes),
      originsArray:object(payload) && Array.isArray(payload.origins) && payload.origins.length <= 4 && payload.origins.every(id => labId(id, true)),
      originsSortedUnique:object(payload) && Array.isArray(payload.origins) && payload.origins.every((id, index) =>
        typeof id === 'string' && (index === 0 || payload.origins[index - 1] < id)),
    });
    // Match references by ID, not fixture path: Lab intentionally reuses templates.
    refsMatch = refsShape && refs.length === envelope.labInputs.systems.length &&
      new Set(refs.map(ref => ref.id)).size === refs.length && envelope.labInputs.systems.every(declaration =>
        refs.some(ref => ref.id === declaration.id && ref.fixture === declaration.fixture && ref.bodyPrefix === declaration.bodyPrefix));
    domain.identityStatus = check(domain, 'identity', {
      domainId:object(payload) && payload.id === envelope.binding.domainId,
      fromYear:object(payload) && payload.fromYear === envelope.binding.fromYear,
      untilYear:object(payload) && payload.untilYear === envelope.binding.untilYear,
      exactSystemReferences:refsMatch,
    });
  }
  const systems = [];
  const effectiveBodies = [], unavailableSystemFixtures = [];
  const effectiveBodyOwners = new Map();
  let effectiveBodyIdentitiesUnique = true;
  let boundBodyMatches = false;
  for (const declaration of envelope.labInputs.systems) {
    const read = reads.get(declaration.fixture), report = artifactReport(declaration, read, inventoryBudget);
    report.id = declaration.id;
    report.bodyPrefix = declaration.bodyPrefix;
    if (read.jsonStatus === 'parsed') {
      const payload = read.value;
      const isPlanet = object(payload) && payload.schemaVersion === 'civ-planet-stub-1';
      const isSystem = object(payload) && payload.schemaVersion === 'civ-system-stub-1';
      const bodies = isPlanet ? [payload] : isSystem && Array.isArray(payload.bodies) ? payload.bodies : [];
      const localBodyCount = Math.min(bodies.length, BODY_INVENTORY_LIMITS.bodiesPerFixture);
      const bodyCount = Math.min(localBodyCount, inventoryBudget.limits.bodies - inventoryBudget.used.bodies);
      bodies.slice(0, bodyCount).forEach((body, index) => effectiveBodies.push({...bodyInventory(declaration, body, isPlanet ? '' : `/bodies/${index}`, inventoryBudget),
        actualSha256:read.actualSha256, hashStatus:report.hashStatus}));
      if (bodyCount < localBodyCount) unavailableSystemFixtures.push({system:declaration.id, fixture:declaration.fixture,
        reason:'aggregate-body-inventory-limit', omitted:localBodyCount - bodyCount});
      if (bodies.length > BODY_INVENTORY_LIMITS.bodiesPerFixture) unavailableSystemFixtures.push({system:declaration.id,
        fixture:declaration.fixture, reason:'body-inventory-limit', omitted:bodies.length - BODY_INVENTORY_LIMITS.bodiesPerFixture});
      if (!bodies.length) unavailableSystemFixtures.push({system:declaration.id, fixture:declaration.fixture, reason:'no-inspectable-bodies'});
      report.schemaMarkerStatus = check(report, 'schema-marker', {
        planetOrSystemStub:isPlanet || isSystem,
        nestedPlanetStubs:bodies.length > 0 && bodies.every(body => object(body) && body.schemaVersion === 'civ-planet-stub-1'),
      });
      report.structureStatus = check(report, 'structure', {
        fixtureTopLevel:isPlanet ? planetStructure(payload) : isSystem &&
          closed(payload, ['schemaVersion', 'id', 'bodies', 'routes']) && Array.isArray(payload.routes),
        planetBodies:bodies.length >= 1 && bodies.length <= 8 && bodies.every(planetStructure),
      });
      const expanded = bodies.map(body => object(body) && typeof body.body === 'string' ?
        `${declaration.bodyPrefix}${body.body.slice(body.body.lastIndexOf(':'))}` : null);
      const checks = {
        sourceIdentities:(isPlanet || isSystem && labId(payload.id)) && bodies.length > 0 &&
          bodies.every(body => object(body) && labId(body.body, true) && labId(body.system)),
        expandedBodyIdentities:expanded.length > 0 && expanded.every(body => labId(body, true)) && new Set(expanded).size === expanded.length,
      };
      if (declaration.id === envelope.binding.labSystem && declaration.fixture === envelope.binding.sourceFixture) {
        const matches = bodies.filter(body => object(body) && body.body === envelope.binding.sourceBody);
        boundBodyMatches = matches.length === 1 &&
          `${declaration.bodyPrefix}${matches[0].body.slice(matches[0].body.lastIndexOf(':'))}` === envelope.binding.labBody;
        checks.boundSourceBodyAndExpansion = boundBodyMatches;
      }
      report.identityStatus = check(report, 'identity', checks);
      // Reusing a template is valid, but its effective body IDs must remain
      // distinct across all SystemRefs, not merely within one fixture.
      for (const body of new Set(expanded.filter(body => labId(body, true)))) {
        const owner = effectiveBodyOwners.get(body);
        if (owner) {
          effectiveBodyIdentitiesUnique = false;
          owner.identityStatus = report.identityStatus = 'rejected';
          owner.errors.push({stage:'identity', message:`effective body ID collides with system ${declaration.id}: ${body}`});
          report.errors.push({stage:'identity', message:`effective body ID collides with system ${owner.id}: ${body}`});
        } else effectiveBodyOwners.set(body, report);
      }
    } else unavailableSystemFixtures.push({system:declaration.id, fixture:declaration.fixture, reason:read.jsonStatus});
    systems.push(report);
  }
  // Origins name effective bodies across the whole domain, after every
  // SystemRef prefix has been applied. The Atlas-bound body need not be one.
  let originBodyReferencesMatch = false;
  if (domainRead.jsonStatus === 'parsed') {
    const origins = object(domainRead.value) && Array.isArray(domainRead.value.origins) ? domainRead.value.origins : null;
    originBodyReferencesMatch = origins !== null;
    for (const origin of origins ?? []) {
      if (!labId(origin, true) || !effectiveBodyOwners.has(origin)) {
        originBodyReferencesMatch = false;
        domain.errors.push({stage:'identity', message:`DomainStub origin does not match an effective planet body ID after SystemRef bodyPrefix expansion: ${JSON.stringify(origin)}`});
      }
    }
    if (check(domain, 'identity', {originBodyReferences:originBodyReferencesMatch}) === 'rejected') domain.identityStatus = 'rejected';
  }
  const artifacts = [domain, ...systems];
  const labFixtureBytesVerified = artifacts.every(artifact => artifact.hashStatus === 'matched');
  const fixtureChecksPassed = labFixtureBytesVerified && refsMatch && boundBodyMatches && effectiveBodyIdentitiesUnique && originBodyReferencesMatch && artifacts.every(artifact =>
    artifact.jsonStatus === 'parsed' && artifact.schemaMarkerStatus === 'matched' &&
    artifact.structureStatus === 'matched' && artifact.identityStatus === 'matched' && artifact.pointerStatus === 'resolved');
  return {
    version:CIVILIZATION_LAB_FIXTURE_VERIFICATION_VERSION,
    status:fixtureChecksPassed ? 'lab-fixture-checks-passed' : 'lab-fixture-checks-rejected',
    labRoot:root, fixtureChecksPassed, labFixtureBytesVerified,
    schemaCheckScope:'static-markers-and-top-level-structure-only', officialLabSchemaValidated:false,
    declaredFieldPointersResolved:artifacts.every(artifact => artifact.pointerStatus === 'resolved'),
    systemReferencesMatch:refsMatch, boundSourceBodyMatches:boundBodyMatches,
    effectiveBodyIdentitiesUnique, originBodyReferencesMatch,
    // Evidence was not rechecked. Pointer presence proves neither provenance
    // truth nor that every required/authored field has been declared.
    evidenceBytesVerified:false, artifactBytesVerified:false,
    fieldProvenanceVerified:false, completenessVerified:false,
    labValidation:'required', historyCompiled:false, providerReady:false,
    offlinePreflight:{status:'diagnostic-inventory-only', requiredEpochInterval:{fromEpoch:'0', untilEpoch:'2000'},
      fieldCoverageRule:'exact-declared-terminal-pointer-only', bodyInventoryLimits:BODY_INVENTORY_LIMITS,
      aggregateBudget:inventoryBudget,
      truncated:artifacts.some(artifact => artifact.authoredFieldInventory.status === 'truncated') ||
        effectiveBodies.some(body => body.truncations.length > 0) || unavailableSystemFixtures.some(fixture =>
          ['body-inventory-limit', 'aggregate-body-inventory-limit'].includes(fixture.reason)),
      effectiveBodies:effectiveBodies.sort((a, b) => compare(a.system, b.system) || compare(a.effectiveBody ?? '', b.effectiveBody ?? '') || compare(a.sourcePointer, b.sourcePointer)),
      unavailableSystemFixtures},
    domain, systems,
  };
}

/** Count escaped UTF-8 JSON before allocating its serialized representation.
 * Capture accepts only plain JSON data, with no accessors or toJSON hooks. */
function measureJson(value, limit) {
  let bytes = 0;
  const active = new Set();
  const add = count => {bytes += count; if (bytes > limit) throw new RangeError(`Serialized JSON exceeds ${limit} bytes`);};
  const string = text => {
    add(2);
    if (text.length > limit - bytes) throw new RangeError(`Serialized JSON exceeds ${limit} bytes`);
    for (let index = 0; index < text.length; index++) {
      const code = text.charCodeAt(index);
      if (code === 34 || code === 92 || [8, 9, 10, 12, 13].includes(code)) add(2);
      else if (code < 32) add(6);
      else if (code < 128) add(1);
      else if (code < 2048) add(2);
      else if (code >= 0xd800 && code <= 0xdbff && index + 1 < text.length &&
          text.charCodeAt(index + 1) >= 0xdc00 && text.charCodeAt(index + 1) <= 0xdfff) {add(4); index++;}
      else if (code >= 0xd800 && code <= 0xdfff) add(6);
      else add(3);
    }
  };
  const visit = (entry, depth) => {
    if (depth > 64) throw new RangeError('Captured JSON nesting exceeds 64 levels');
    if (entry === null) {add(4); return;}
    if (typeof entry === 'string') {string(entry); return;}
    if (typeof entry === 'boolean') {add(entry ? 4 : 5); return;}
    if (typeof entry === 'number' && Number.isFinite(entry)) {add(JSON.stringify(entry).length); return;}
    if (!object(entry) && !Array.isArray(entry)) throw new TypeError('Capture requires plain JSON data');
    if (active.has(entry)) throw new TypeError('Capture cannot contain cyclic JSON');
    const array = Array.isArray(entry);
    if (Object.getPrototypeOf(entry) !== (array ? Array.prototype : Object.prototype) &&
        !(Object.getPrototypeOf(entry) === null && !array)) throw new TypeError('Capture requires plain JSON containers');
    active.add(entry); add(2);
    if (array) for (const key of Reflect.ownKeys(entry)) {
      if (key !== 'length' && (typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= entry.length)) {
        throw new TypeError('Capture arrays cannot contain named properties');
      }
    }
    let count = 0;
    const field = key => {
      const descriptor = Object.getOwnPropertyDescriptor(entry, key);
      if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) throw new TypeError('Capture requires plain enumerable JSON values');
      if (count++) add(1);
      if (!array) {string(key); add(1);}
      visit(descriptor.value, depth + 1);
    };
    if (array) {
      if (entry.length > limit - bytes) throw new RangeError('Captured JSON array exceeds serialization budget');
      for (let index = 0; index < entry.length; index++) field(String(index));
    } else for (const key of ownJsonKeys(entry)) field(key);
    active.delete(entry);
  };
  visit(value, 0);
  return bytes;
}
function stableJson(value, limit) {
  measureJson(value, limit);
  const ordered = entry => Array.isArray(entry) ? entry.map(ordered) : object(entry) ?
    Object.fromEntries(Object.keys(entry).sort(compare).map(key => [key, ordered(entry[key])])) : entry;
  return JSON.stringify(ordered(value));
}
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hashText = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
function captureChecks() {
  return {declaredFixtureChecksPassed:true, dependencyPinsMatched:true, evidenceBytesVerified:false,
    fieldProvenanceVerified:false, completenessVerified:false, officialLabSchemaValidated:false,
    labValidation:'required', historyCompiled:false, providerReady:false, compilerCodeIdentityVerified:false};
}
function sortedEnvelope(envelope) {
  const artifact = value => ({...value, fields:[...value.fields].sort((a, b) => compare(a.pointer, b.pointer))
    .map(field => ({...field, evidenceIds:[...field.evidenceIds].sort(compare)}))});
  return {...envelope, evidence:[...envelope.evidence].sort((a, b) => compare(a.id, b.id)),
    labInputs:{...envelope.labInputs, domain:artifact(envelope.labInputs.domain),
      systems:[...envelope.labInputs.systems].sort((a, b) => compare(a.id, b.id)).map(artifact)}};
}
function bundlePayload(bundle) {
  const {transportSha256, ...payload} = bundle;
  return payload;
}

/** Stable JSON transport serialization. pins is exactly
 * {temperateSha256,transitionTableSha256}, supplied independently of the bundle.
 * Its SHA-256 is deliberately separate from Civilization Lab's canonical
 * inputBundleDigest and compiler identity. */
export function serializeCivilizationInputBundle(bundle, pins) {
  return serializeCivilizationInputBundleWithCoverage(bundle, pins).serializedBundle;
}

/** Same transport serialization and acceptance rules, with an additive bounded
 * diagnostic over the exact parsed retained bytes used by declaration checks.
 * This does not prove required-field completeness or provenance. */
export function serializeCivilizationInputBundleWithCoverage(bundle, pins) {
  measureJson(pins, 4096);
  if (!closed(pins, ['temperateSha256', 'transitionTableSha256']) || Reflect.ownKeys(pins).length !== 2) {
    throw new TypeError('Both fixed dependency SHA-256 pins are required');
  }
  const {temperateSha256, transitionTableSha256} = pins;
  if (!hashText(temperateSha256) || !hashText(transitionTableSha256)) {
    throw new TypeError('Both fixed dependency SHA-256 pins are required');
  }
  measureJson(bundle, CAPTURE_LIMITS.bundleBytes);
  const keys = ['version', 'encoding', 'envelope', 'domain', 'systems', 'jsonFixtures', 'dependencies',
    'checks', 'digestScope', 'labInputBundleDigest', 'transportSha256'];
  if (!closed(bundle, keys) || bundle.version !== CIVILIZATION_INPUT_BUNDLE_VERSION || bundle.encoding !== 'base64' ||
      bundle.digestScope !== 'stable-json-payload-excluding-transportSha256' || bundle.labInputBundleDigest !== null ||
      !hashText(bundle.transportSha256)) throw new TypeError('Invalid closed Civilization input bundle');
  measureJson(bundle.envelope, CAPTURE_LIMITS.envelopeBytes);
  const envelope = sortedEnvelope(reviewCivilizationAuthoringEnvelope(bundle.envelope).envelope);
  const expectedDomain = {fixture:envelope.labInputs.domain.fixture, sha256:envelope.labInputs.domain.sha256};
  const expectedSystems = envelope.labInputs.systems.map(({id, bodyPrefix, fixture, sha256}) => ({id, bodyPrefix, fixture, sha256}));
  if (stableJson(bundle.domain, CAPTURE_LIMITS.envelopeBytes) !== stableJson(expectedDomain, CAPTURE_LIMITS.envelopeBytes) ||
      stableJson(bundle.systems, CAPTURE_LIMITS.envelopeBytes) !== stableJson(expectedSystems, CAPTURE_LIMITS.envelopeBytes) ||
      stableJson(bundle.checks, 4096) !== stableJson(captureChecks(), 4096) ||
      stableJson(bundle.envelope, CAPTURE_LIMITS.envelopeBytes) !== stableJson(envelope, CAPTURE_LIMITS.envelopeBytes)) {
    throw new TypeError('Bundle declarations or pending checks disagree with the reviewed envelope');
  }
  if (!closed(bundle.dependencies, ['temperate', 'transitionTable']) ||
      !closed(bundle.dependencies.temperate, ['fixture', 'sha256']) ||
      bundle.dependencies.temperate.fixture !== TEMPERATE_FIXTURE || !hashText(bundle.dependencies.temperate.sha256)) {
    throw new TypeError('Bundle requires the fixed pinned dependencies');
  }
  const paths = [...new Set([expectedDomain.fixture, ...expectedSystems.map(system => system.fixture), TEMPERATE_FIXTURE])].sort(compare);
  if (!Array.isArray(bundle.jsonFixtures) || bundle.jsonFixtures.length !== paths.length || paths.length > CAPTURE_LIMITS.jsonFixtures) {
    throw new TypeError('Bundle JSON fixture set disagrees with the declarations');
  }
  let rawBytes = 0;
  const record = (entry, pathKey, path) => {
    if (!closed(entry, [pathKey, 'sha256', 'byteLength', 'bytesBase64']) || entry[pathKey] !== path || !hashText(entry.sha256) ||
        !Number.isSafeInteger(entry.byteLength) || entry.byteLength < 0 || entry.byteLength > CAPTURE_LIMITS.fixtureBytes ||
        typeof entry.bytesBase64 !== 'string' || entry.bytesBase64.length !== 4 * Math.ceil(entry.byteLength / 3)) {
      throw new TypeError('Invalid captured-byte record');
    }
    rawBytes += entry.byteLength;
    if (rawBytes > CAPTURE_LIMITS.rawBytes) throw new RangeError('Input bundle raw-byte budget exceeded');
  };
  bundle.jsonFixtures.forEach((entry, index) => record(entry, 'fixture', paths[index]));
  record(bundle.dependencies.transitionTable, 'path', TRANSITION_TABLE);
  if (bundle.dependencies.temperate.sha256 !== temperateSha256 ||
      bundle.dependencies.transitionTable.sha256 !== transitionTableSha256) {
    throw new TypeError('Bundle dependencies disagree with the supplied pins');
  }
  // All size checks precede Base64 decoding. Validate exact transport bytes;
  // this does not execute Lab validators or establish provenance truth.
  const verifyBytes = entry => {
    const bytes = Buffer.from(entry.bytesBase64, 'base64');
    if (bytes.length !== entry.byteLength || bytes.toString('base64') !== entry.bytesBase64 || sha256(bytes) !== entry.sha256) {
      throw new TypeError('Captured Base64 bytes disagree with their hash or length');
    }
    return bytes;
  };
  const reads = new Map();
  for (const entry of bundle.jsonFixtures) {
    const declarations = [expectedDomain, ...expectedSystems].filter(value => value.fixture === entry.fixture);
    if (declarations.some(value => value.sha256 !== entry.sha256) ||
        entry.fixture === TEMPERATE_FIXTURE && entry.sha256 !== bundle.dependencies.temperate.sha256) {
      throw new TypeError('Captured fixture hash disagrees with a declaration or pin');
    }
    const bytes = verifyBytes(entry);
    let value;
    try {
      value = jsonBytes(bytes);
    } catch {
      throw new TypeError(`Captured fixture is not parsed JSON: ${entry.fixture}`);
    }
    reads.set(entry.fixture, {actualSha256:entry.sha256, jsonStatus:'parsed', value, errors:[]});
  }
  verifyBytes(bundle.dependencies.transitionTable);
  const payload = stableJson(bundlePayload(bundle), CAPTURE_LIMITS.bundleBytes);
  if (sha256(payload) !== bundle.transportSha256) throw new TypeError('Bundle transport digest mismatch');
  // A self-consistent digest and claimed checks cannot authorize a bundle.
  // Recheck the reviewed declarations against these same decoded fixture bytes;
  // null records that this private report has no filesystem root.
  const fixtureReport = reportFixtureReads(envelope, null, reads);
  if (!fixtureReport.fixtureChecksPassed) {
    throw new TypeError('Declared fixture checks rejected input bundle serialization');
  }
  return {serializedBundle:stableJson(bundle, CAPTURE_LIMITS.bundleBytes),
    authoredTerminalCoverage:terminalCoverageReport(envelope, fixtureReport, reads)};
}

function terminalCoverageReport(envelope, fixtureReport, reads) {
  const declarations = [envelope.labInputs.domain, ...envelope.labInputs.systems];
  const artifacts = [fixtureReport.domain, ...fixtureReport.systems];
  const rows = declarations.map((declaration, index) => {
    const artifact = artifacts[index], inventory = artifact.authoredFieldInventory;
    const read = reads.get(declaration.fixture);
    let resolvedDeclarationPointerCount = 0, unresolvedDeclarationPointerCount = 0;
    let nonterminalContainerDeclarationCount = 0;
    for (const field of declaration.fields) {
      const target = read.jsonStatus === 'parsed' ? pointerTarget(read.value, field.pointer) : {resolved:false};
      if (!target.resolved) {unresolvedDeclarationPointerCount++; continue;}
      resolvedDeclarationPointerCount++;
      if (Array.isArray(target.value) ? target.value.length > 0 :
          object(target.value) && !ownJsonKeys(target.value).next().done) nonterminalContainerDeclarationCount++;
    }
    return {kind:index === 0 ? 'domain' : 'system',
      id:index === 0 ? envelope.binding.domainId : declaration.id,
      fixture:declaration.fixture, sha256:artifact.actualSha256,
      status:inventory.status !== 'inventoried' ? 'indeterminate' :
        inventory.uncoveredTerminalCount || unresolvedDeclarationPointerCount ? 'incomplete' : 'complete',
      inventoryStatus:inventory.status, truncationReason:inventory.truncationReason,
      visitedNodes:inventory.visitedNodes,
      observedCoveredTerminalCount:inventory.coveredTerminalCount,
      observedUncoveredTerminalCount:inventory.uncoveredTerminalCount,
      declarationPointerCount:declaration.fields.length,
      resolvedDeclarationPointerCount, unresolvedDeclarationPointerCount, nonterminalContainerDeclarationCount};
  });
  const sum = key => rows.reduce((total, row) => total + row[key], 0);
  return {version:CIVILIZATION_AUTHORED_TERMINAL_COVERAGE_VERSION,
    scope:'declared-domain-and-system-fixture-terminals-only', rule:'exact-declared-terminal-pointer-only',
    status:rows.some(row => row.status === 'indeterminate') ? 'indeterminate' :
      rows.some(row => row.status === 'incomplete') ? 'incomplete' : 'complete',
    limits:{declarations:33, pointersPerDeclaration:4096, perDeclarationInventory:FIELD_INVENTORY_LIMITS,
      aggregateInventory:AGGREGATE_INVENTORY_LIMITS},
    declarationCount:rows.length, observedCoveredTerminalCount:sum('observedCoveredTerminalCount'),
    observedUncoveredTerminalCount:sum('observedUncoveredTerminalCount'),
    declarationPointerCount:sum('declarationPointerCount'),
    resolvedDeclarationPointerCount:sum('resolvedDeclarationPointerCount'),
    unresolvedDeclarationPointerCount:sum('unresolvedDeclarationPointerCount'),
    nonterminalContainerDeclarationCount:sum('nonterminalContainerDeclarationCount'), declarations:rows};
}

/** Capture data only. pins is exactly {temperateSha256,transitionTableSha256}.
 * Pin values are validated and snapshotted at entry, before any asynchronous read.
 * Each declared JSON path and implicit dependency is read once; hashes, parsed
 * fixture checks and bundled Base64 all derive from those same retained bytes.
 * No report supplied by a caller can authorize capture, and nothing is written. */
export async function captureCivilizationInputBundle(value, labRoot, pins) {
  measureJson(pins, 4096);
  if (!closed(pins, ['temperateSha256', 'transitionTableSha256']) || Reflect.ownKeys(pins).length !== 2) {
    throw new TypeError('Both fixed dependency SHA-256 pins are required');
  }
  const {temperateSha256, transitionTableSha256} = pins;
  if (!hashText(temperateSha256) || !hashText(transitionTableSha256)) {
    throw new TypeError('Both fixed dependency SHA-256 pins are required');
  }
  measureJson(value, CAPTURE_LIMITS.envelopeBytes);
  const envelope = sortedEnvelope(reviewCivilizationAuthoringEnvelope(value).envelope);
  measureJson(envelope, CAPTURE_LIMITS.envelopeBytes);
  if (typeof labRoot !== 'string' || !labRoot.trim()) throw new TypeError('An explicit Lab repository root is required');
  const root = await realpath(resolve(labRoot));
  if (!(await stat(root)).isDirectory()) throw new TypeError('Lab repository root must be a directory');
  const paths = [...new Set([envelope.labInputs.domain.fixture, ...envelope.labInputs.systems.map(system => system.fixture), TEMPERATE_FIXTURE])].sort(compare);
  if (paths.length > CAPTURE_LIMITS.jsonFixtures) throw new RangeError('Input bundle JSON fixture count exceeded');
  const budget = {used:0}, reads = new Map();
  for (const path of paths) reads.set(path, await readFixture(root, path, budget));
  const transition = await readFixture(root, TRANSITION_TABLE, budget, false);
  if (reads.get(TEMPERATE_FIXTURE).actualSha256 !== temperateSha256 ||
      transition.actualSha256 !== transitionTableSha256) throw new TypeError('Implicit dependency bytes disagree with their pins');
  if (reads.get(TEMPERATE_FIXTURE).jsonStatus !== 'parsed') throw new TypeError('Pinned temperate dependency is not parsed JSON');
  if (!reportFixtureReads(envelope, root, reads).fixtureChecksPassed) throw new TypeError('Declared fixture checks rejected input bundle capture');
  const byteRecord = (key, path, read) => ({[key]:path, sha256:read.actualSha256, byteLength:read.bytes.length, bytesBase64:''});
  const payload = {version:CIVILIZATION_INPUT_BUNDLE_VERSION, encoding:'base64', envelope,
    domain:{fixture:envelope.labInputs.domain.fixture, sha256:envelope.labInputs.domain.sha256},
    systems:envelope.labInputs.systems.map(({id, bodyPrefix, fixture, sha256}) => ({id, bodyPrefix, fixture, sha256})),
    jsonFixtures:paths.map(path => byteRecord('fixture', path, reads.get(path))),
    dependencies:{temperate:{fixture:TEMPERATE_FIXTURE, sha256:temperateSha256},
      transitionTable:byteRecord('path', TRANSITION_TABLE, transition)}, checks:captureChecks(),
    digestScope:'stable-json-payload-excluding-transportSha256', labInputBundleDigest:null};
  const encodedBytes = [...reads.values(), transition].reduce((sum, read) => sum + 4 * Math.ceil(read.bytes.length / 3), 0);
  // Empty Base64 strings already contribute their quote delimiters. Include the
  // final digest member now, before any large Base64 strings are allocated.
  if (measureJson({...payload, transportSha256:'0'.repeat(64)}, CAPTURE_LIMITS.bundleBytes) + encodedBytes > CAPTURE_LIMITS.bundleBytes) {
    throw new RangeError('Serialized input bundle exceeds its byte budget');
  }
  payload.jsonFixtures.forEach(entry => {entry.bytesBase64 = reads.get(entry.fixture).bytes.toString('base64');});
  payload.dependencies.transitionTable.bytesBase64 = transition.bytes.toString('base64');
  return {...payload, transportSha256:sha256(stableJson(payload, CAPTURE_LIMITS.bundleBytes))};
}

async function main() {
  const {values} = parseArgs({options:{
    'lab-root':{type:'string'}, envelope:{type:'string'}, help:{type:'boolean'},
  }, strict:true, allowPositionals:false});
  if (values.help) {
    process.stdout.write('Usage: node scripts/verify-civilization-lab-fixtures.mjs --lab-root <dir> --envelope <file.json>\n');
    return;
  }
  if (!values['lab-root'] || !values.envelope) throw new TypeError('--lab-root and --envelope are required');
  const envelope = jsonBytes(await readRegular(resolve(values.envelope)));
  const report = await verifyCivilizationLabFixtures(envelope, values['lab-root']);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.fixtureChecksPassed) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${JSON.stringify({status:'verification-error', message:error.message})}\n`);
    process.exitCode = 1;
  });
}
