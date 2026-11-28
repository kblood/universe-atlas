#!/usr/bin/env node
/** Read-only diagnostic over a validated detached input bundle and independently
 * verified Atlas evidence bytes. No Lab code is loaded, no provider is created.
 * Requires Node's native TypeScript support, like the evidence verifier. */
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, TextDecoder} from 'node:util';
import {serializeCivilizationInputBundle} from './verify-civilization-lab-fixtures.mjs';
import {captureVerifiedCivilizationEvidence} from './verify-civilization-evidence.mjs';

export const CIVILIZATION_PRIMITIVE_BINDINGS_VERSION = 'atlas-civilization-primitive-bindings-1';
export const CIVILIZATION_FIELD_BINDING_REVIEW_VERSION = 'atlas-civilization-field-binding-review-1';
export const CIVILIZATION_FIELD_BINDING_LIMITS = Object.freeze({sidecarBytes:1024 * 1024,
  bindings:4096, pointerLength:4096, aggregatePointerUnits:1024 * 1024, evidenceBytes:64 * 1024 * 1024});
const hash = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const jsonBytes = bytes => JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));

function record(value, keys, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) throw new TypeError(`${label} must be a plain closed record`);
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(descriptors, key)) ||
      Object.values(descriptors).some(field => !('value' in field) || !field.enumerable)) {
    throw new TypeError(`${label} has missing, extra or accessor fields`);
  }
  return value;
}

function reviewSidecar(value, bundle) {
  const input = record(value, ['version', 'transportSha256', 'bindings'], 'binding sidecar');
  if (input.version !== CIVILIZATION_PRIMITIVE_BINDINGS_VERSION || !hash(input.transportSha256) ||
      input.transportSha256 !== bundle.transportSha256) throw new TypeError('Binding sidecar version or transport digest disagrees with the validated bundle');
  const list = input.bindings;
  if (!Array.isArray(list) || Object.getPrototypeOf(list) !== Array.prototype ||
      list.length > CIVILIZATION_FIELD_BINDING_LIMITS.bindings || Reflect.ownKeys(list).length !== list.length + 1) {
    throw new TypeError('Sidecar bindings must be a bounded dense array');
  }
  const declarations = [{kind:'domain', id:bundle.envelope.binding.domainId, declaration:bundle.envelope.labInputs.domain},
    ...bundle.envelope.labInputs.systems.map(declaration => ({kind:'system', id:declaration.id, declaration}))];
  let pointerUnits = 0;
  const pointer = value => {
    if (typeof value !== 'string' || value.length > CIVILIZATION_FIELD_BINDING_LIMITS.pointerLength ||
        value !== '' && (!value.startsWith('/') || /~(?![01])/.test(value))) throw new TypeError('Binding pointer must be a bounded RFC 6901 pointer');
    pointerUnits += value.length;
    if (pointerUnits > CIVILIZATION_FIELD_BINDING_LIMITS.aggregatePointerUnits) throw new RangeError('Binding pointers exceed their aggregate UTF-16 budget');
    return value;
  };
  const text = value => {
    if (typeof value !== 'string' || !value.trim() || value.length > CIVILIZATION_FIELD_BINDING_LIMITS.sidecarBytes) {
      throw new TypeError('Binding identities must be bounded nonempty strings');
    }
    return value;
  };
  const targets = new Set(), bindings = [];
  for (let index = 0; index < list.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(list, String(index));
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) throw new TypeError('Bindings require plain array values');
    const binding = record(descriptor.value, ['target', 'source', 'relation'], 'binding');
    const target = record(binding.target, ['kind', 'id', 'pointer'], 'binding target');
    const source = record(binding.source, ['evidenceId', 'pointer'], 'binding source');
    if (!['domain', 'system'].includes(target.kind) || binding.relation !== 'same-json-primitive') throw new TypeError('Unsupported binding kind or relation');
    const targetId = text(target.id), targetPointer = pointer(target.pointer);
    const evidenceId = text(source.evidenceId), sourcePointer = pointer(source.pointer);
    const matches = declarations.filter(row => row.kind === target.kind && row.id === targetId);
    if (matches.length !== 1) throw new TypeError('Binding target must identify exactly one authored declaration');
    const fields = matches[0].declaration.fields.filter(field => field.pointer === targetPointer);
    if (fields.length !== 1 || fields[0].source !== 'atlas-evidence' || !fields[0].evidenceIds.includes(evidenceId)) {
      throw new TypeError('Binding target must exactly match an Atlas-evidence field declaring its source evidence ID');
    }
    const identity = JSON.stringify([target.kind, targetId, targetPointer]);
    if (targets.has(identity)) throw new TypeError('Duplicate binding target identity');
    targets.add(identity);
    bindings.push({target:{kind:target.kind, id:targetId, pointer:targetPointer},
      source:{evidenceId, pointer:sourcePointer}, relation:'same-json-primitive'});
  }
  const snapshot = {version:CIVILIZATION_PRIMITIVE_BINDINGS_VERSION, transportSha256:input.transportSha256, bindings};
  if (Buffer.byteLength(JSON.stringify(snapshot), 'utf8') > CIVILIZATION_FIELD_BINDING_LIMITS.sidecarBytes) {
    throw new RangeError('Binding sidecar exceeds its serialized byte limit');
  }
  return snapshot;
}

/** Resolve own JSON properties only, including the empty root pointer. Array
 * indices must be canonical decimals; '-' and 'length' cannot select elements. */
function lookup(value, pointer) {
  if (pointer === '') return {found:true, value};
  let current = value;
  for (const raw of pointer.slice(1).split('/')) {
    const token = raw.replace(/~[01]/g, escape => escape === '~0' ? '~' : '/');
    if (current === null || typeof current !== 'object' || !Object.hasOwn(current, token)) return {found:false};
    if (Array.isArray(current) && (!/^(0|[1-9]\d*)$/.test(token) || !Number.isSafeInteger(Number(token)) || Number(token) >= current.length)) return {found:false};
    current = current[token];
  }
  return {found:true, value:current};
}
const primitive = value => value === null || typeof value === 'string' || typeof value === 'boolean' ||
  typeof value === 'number' && Number.isFinite(value);

/** The serializer's returned transport is a detached snapshot of the fixture
 * bytes it already hashed, parsed and declaration-checked. Source payloads are
 * retained only after existing evidence checks succeed. Nothing is reopened.
 * Equality is type-sensitive parsed JSON equality, not decimal lexeme equality. */
export async function reviewCivilizationFieldBindings(bundle, sidecar, options) {
  const {pins, expectedTransportSha256, atlasRoot} = options ?? {};
  if (!hash(expectedTransportSha256)) throw new TypeError('An independent expected transport SHA-256 is required');
  const captured = JSON.parse(serializeCivilizationInputBundle(bundle, pins));
  if (captured.transportSha256 !== expectedTransportSha256) throw new TypeError('Bundle disagrees with the independently expected transport SHA-256');
  const reviewed = reviewSidecar(sidecar, captured);
  const fixtures = new Map(captured.jsonFixtures.map(entry => [entry.fixture, jsonBytes(Buffer.from(entry.bytesBase64, 'base64'))]));
  const evidence = await captureVerifiedCivilizationEvidence(captured.envelope, atlasRoot);
  const sources = new Map([...evidence.payloads].map(([id, bytes]) => [id, jsonBytes(bytes)]));
  const counts = {matched:0, mismatched:0, 'source-unavailable':0, 'source-pointer-missing':0, 'unsupported-value':0};
  const rows = reviewed.bindings.map(binding => {
    const declaration = binding.target.kind === 'domain' ? captured.envelope.labInputs.domain :
      captured.envelope.labInputs.systems.find(system => system.id === binding.target.id);
    const target = lookup(fixtures.get(declaration.fixture), binding.target.pointer);
    // The serializer checked this exact authored pointer against these bytes.
    if (!target.found) throw new TypeError('Validated authored target pointer is unavailable');
    let status;
    if (!sources.has(binding.source.evidenceId)) status = 'source-unavailable';
    else {
      const source = lookup(sources.get(binding.source.evidenceId), binding.source.pointer);
      status = !source.found ? 'source-pointer-missing' : !primitive(source.value) || !primitive(target.value) ?
        'unsupported-value' : typeof source.value === typeof target.value && source.value === target.value ? 'matched' : 'mismatched';
    }
    counts[status]++;
    return {...binding, status};
  });
  return {version:CIVILIZATION_FIELD_BINDING_REVIEW_VERSION, status:'diagnostic-only',
    transportSha256:captured.transportSha256, relation:'same-json-primitive',
    equality:'type-sensitive-parsed-json-primitive-equality', limits:CIVILIZATION_FIELD_BINDING_LIMITS,
    bindingCount:rows.length, counts, bindings:rows,
    evidence:evidence.report.evidence.map(row => ({id:row.id, verified:row.verified,
      hashStatus:row.hashStatus, payloadStatus:row.payloadStatus, sampleStructureVerified:row.sampleStructureVerified,
      failureStages:[...new Set(row.errors.map(error => error.stage))]})),
    evidenceBytesVerified:evidence.report.evidenceBytesVerified,
    artifactBytesVerified:false, fieldProvenanceVerified:false, completenessVerified:false,
    coverageVerified:false, officialLabSchemaValidated:false, labValidation:'required',
    historyCompiled:false, compilerCodeIdentityVerified:false, providerReady:false};
}

async function readJson(path, limit, label) {
  const handle = await open(resolve(path), 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || !Number.isSafeInteger(info.size) || info.size < 0 || info.size > limit) throw new TypeError(`${label} must be a regular file within its byte limit`);
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const {bytesRead} = await handle.read(bytes, length, bytes.length - length, null);
      if (!bytesRead) break;
      length += bytesRead;
    }
    if (length > info.size) throw new TypeError(`${label} grew while being read`);
    return jsonBytes(bytes.subarray(0, length));
  } finally {await handle.close();}
}

async function main() {
  const {values} = parseArgs({options:{bundle:{type:'string'}, sidecar:{type:'string'}, 'atlas-root':{type:'string'},
    'temperate-sha256':{type:'string'}, 'transition-table-sha256':{type:'string'}, 'expected-transport-sha256':{type:'string'},
    help:{type:'boolean'}}, strict:true, allowPositionals:false});
  if (values.help) {
    process.stdout.write('Usage: node scripts/review-civilization-field-bindings.mjs --bundle <bundle.json> --sidecar <bindings.json> --atlas-root <dir> --temperate-sha256 <hash> --transition-table-sha256 <hash> --expected-transport-sha256 <hash>\n');
    return;
  }
  for (const key of ['bundle', 'sidecar', 'atlas-root', 'temperate-sha256', 'transition-table-sha256', 'expected-transport-sha256']) {
    if (!values[key]?.trim()) throw new TypeError(`--${key} is required`);
  }
  const bundle = await readJson(values.bundle, 96 * 1024 * 1024, 'Input bundle');
  const sidecar = await readJson(values.sidecar, CIVILIZATION_FIELD_BINDING_LIMITS.sidecarBytes, 'Binding sidecar');
  const report = await reviewCivilizationFieldBindings(bundle, sidecar, {atlasRoot:values['atlas-root'],
    expectedTransportSha256:values['expected-transport-sha256'], pins:{temperateSha256:values['temperate-sha256'],
      transitionTableSha256:values['transition-table-sha256']}});
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    // Parser errors can contain payload excerpts, which this report omits.
    const message = error instanceof SyntaxError ? 'Input is not valid JSON' : error.message;
    process.stderr.write(`${JSON.stringify({version:CIVILIZATION_FIELD_BINDING_REVIEW_VERSION, status:'binding-review-error', message})}\n`);
    process.exitCode = 1;
  });
}
