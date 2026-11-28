#!/usr/bin/env node
/** Execute independently pinned, trusted Lab schema/expansion code over captured bytes.
 * This capsule is not a security sandbox for arbitrary JavaScript. No Lab data
 * is read from disk, and there is no host import or fixture fallback.
 * Requires native TypeScript imports and --experimental-vm-modules in Node.
 */
import * as vm from 'node:vm';
import * as crypto from 'node:crypto';
import {open, realpath, stat} from 'node:fs/promises';
import {isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, TextDecoder} from 'node:util';
import {serializeCivilizationInputBundleWithCoverage} from './verify-civilization-lab-fixtures.mjs';

export const CIVILIZATION_INPUT_SCHEMA_REPORT_VERSION = 'atlas-civilization-input-schema-report-2';
export const CIVILIZATION_INPUT_EXPANSION_REPORT_VERSION = 'atlas-civilization-input-expansion-report-2';
export const CIVILIZATION_SCHEMA_SOURCE_PATHS = Object.freeze([
  'src/environment.mjs', 'src/canonical.mjs', 'src/digest.mjs', 'src/manifest.mjs', 'src/time.mjs',
]);
// This is the full static closure of domain.mjs, including pinned JSON source data.
export const CIVILIZATION_EXPANSION_SOURCE_PATHS = Object.freeze([
  'domain', 'canonical', 'environment', 'civ-input', 'planet', 'state-witness', 'delta-witness',
  'witness', 'digest', 'time', 'rng', 'hazard', 'events', 'polities', 'tech', 'm2b',
  'catalogue', 'manifest', 'fixed', 'chains', 'provenance',
].map(name => `src/${name}.mjs`).concat('src/catalogue-data.json'));
const EXPANSION_IMPORTS = Object.freeze({
  domain:['canonical', 'environment', 'civ-input', 'planet', 'state-witness', 'delta-witness', 'witness', 'digest', 'time', 'rng', 'hazard', 'events', 'polities', 'tech', 'm2b'],
  canonical:[], environment:['node:fs', 'canonical', 'digest', 'manifest', 'time'],
  'civ-input':['environment', 'digest', 'manifest', 'catalogue', 'rng', 'canonical', 'tech', 'time'],
  planet:['witness', 'canonical', 'digest', 'time', 'hazard', 'events', 'catalogue', 'civ-input', 'tech', 'polities', 'chains', 'provenance', 'state-witness', 'delta-witness', 'm2b'],
  'state-witness':['digest', 'witness'], 'delta-witness':['canonical', 'digest'], witness:['canonical'],
  digest:['node:crypto'], time:[], rng:['fixed', 'canonical'], hazard:['rng', 'digest', 'fixed'],
  events:['canonical', 'witness', 'rng', 'time', 'catalogue'], polities:['canonical', 'time', 'tech'],
  tech:['time', 'canonical', 'manifest'], m2b:['canonical', 'time', 'civ-input', 'rng', 'polities', 'tech'],
  catalogue:['./catalogue-data.json', 'manifest'], manifest:['canonical', 'digest'], fixed:['time'],
  chains:['canonical'], provenance:['canonical', 'time', 'events'],
});
const BASE = 'atlas-civilization-capsule:///';
const SOURCE_LIMIT = 1024 * 1024;
const BUNDLE_LIMIT = 96 * 1024 * 1024;
const TIMEOUT_MS = 10000;
const {createHash, hash} = crypto;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hashText = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const decode = bytes => new TextDecoder('utf-8', {fatal:true, ignoreBOM:true}).decode(bytes);
function contained(root, path) {
  const suffix = relative(root, path);
  return suffix !== '' && suffix !== '..' && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
}
function pinsSnapshot(value, keys, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== keys.length) {
    throw new TypeError(`${label} must contain exactly the required SHA-256 pins`);
  }
  const copy = {};
  for (const key of keys) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!descriptor || !('value' in descriptor) || !descriptor.enumerable || !hashText(descriptor.value)) {
      throw new TypeError(`${label} requires a lowercase SHA-256 data property for ${key}`);
    }
    Object.defineProperty(copy, key, {value:descriptor.value, enumerable:true});
  }
  return Object.freeze(copy);
}
async function readRegular(path, limit) {
  const handle = await open(path, 'r');
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > limit) throw new TypeError(`Expected a regular file of at most ${limit} bytes`);
    const bytes = Buffer.alloc(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const read = await handle.read(bytes, length, bytes.length - length, null);
      if (!read.bytesRead) break;
      length += read.bytesRead;
    }
    if (length !== info.size) throw new TypeError('File size changed during read');
    return bytes.subarray(0, length);
  } finally {
    await handle.close();
  }
}
const rejectImport = () => {throw new TypeError('Dynamic imports are not permitted in the Lab capsule');};

/** expectedTransportSha256, dataPins and sourcePins must be supplied through an independently trusted
 * channel, never copied from the bundle's claims. Source pin authenticity is a
 * caller obligation. The explicit Lab root must remain stable during reads.
 * All caller-owned inputs are detached before the first await. */
export async function validateCivilizationInputBundle(bundle, options = {}) {
  return runCapsule(bundle, options, false);
}

/** Expands captured domain/system/planet bytes through official Lab code. This
 * does not compile history or establish provenance, coverage or a provider. */
export async function expandCivilizationInputBundle(bundle, options = {}) {
  return runCapsule(bundle, options, true);
}

async function runCapsule(bundle, {labRoot, dataPins, sourcePins, expectedTransportSha256} = {}, expand) {
  if (typeof vm.SourceTextModule !== 'function' || typeof vm.SyntheticModule !== 'function' || typeof hash !== 'function') {
    throw new Error('Unsupported capsule runtime: Node native TypeScript, crypto.hash and --experimental-vm-modules are required');
  }
  const fixedPins = pinsSnapshot(dataPins, ['temperateSha256', 'transitionTableSha256'], 'Data pins');
  const sourcePaths = expand ? CIVILIZATION_EXPANSION_SOURCE_PATHS : CIVILIZATION_SCHEMA_SOURCE_PATHS;
  const codePins = pinsSnapshot(sourcePins, sourcePaths, 'Source pins');
  if (!hashText(expectedTransportSha256)) throw new TypeError('An independently trusted lowercase expectedTransportSha256 is required');
  const transportPin = expectedTransportSha256;
  // Serializer reruns structure, transport, exact-byte and declaration checks.
  // Reparse its result to detach every caller-owned record before any await.
  const serialized = serializeCivilizationInputBundleWithCoverage(bundle, fixedPins);
  const input = JSON.parse(serialized.serializedBundle);
  if (input.transportSha256 !== transportPin) throw new TypeError('Input bundle transport SHA-256 disagrees with the independent pin');
  const authoredTerminalCoverage = serialized.authoredTerminalCoverage;
  if (typeof labRoot !== 'string' || !labRoot.trim()) throw new TypeError('An explicit trusted Lab source root is required');
  const root = await realpath(resolve(labRoot));
  if (!(await stat(root)).isDirectory()) throw new TypeError('Lab source root must be a directory');
  const sources = new Map(), sourceRecords = [];
  for (const path of sourcePaths) {
    const candidate = resolve(root, path);
    if (!contained(root, candidate)) throw new TypeError('Source path escapes the Lab root');
    const target = await realpath(candidate);
    if (!contained(root, target)) throw new TypeError('Resolved source path escapes the Lab root');
    const bytes = await readRegular(target, SOURCE_LIMIT);
    const actualSha256 = sha256(bytes);
    if (actualSha256 !== codePins[path]) throw new TypeError(`Source pin mismatch: ${path}`);
    sources.set(new URL(path, BASE).href, decode(bytes));
    sourceRecords.push({path, sha256:actualSha256, byteLength:bytes.length});
  }
  // These buffers are decoded from serializer-checked retained bundle records.
  // Neither source evaluation nor fixture lookup has access to the Lab tree.
  const retained = new Map(input.jsonFixtures.map(entry =>
    [new URL(entry.fixture, BASE).href, Buffer.from(entry.bytesBase64, 'base64')]));
  const table = input.dependencies.transitionTable;
  retained.set(new URL(table.path, BASE).href, Buffer.from(table.bytesBase64, 'base64'));
  const readFileSync = (url, encoding) => {
    if (!(url instanceof URL) || !retained.has(url.href) || encoding !== 'utf8') {
      throw new TypeError('Capsule fs accepts only exact retained data URLs and utf8 encoding');
    }
    return decode(retained.get(url.href));
  };
  // Buffer and URL support the trusted canonical/environment modules. Exposing
  // host functions is why this must not be described as a hostile-code sandbox.
  const context = vm.createContext({Buffer, URL, structuredClone}, {
    name:expand ? 'civilization-input-expansion-capsule' : 'civilization-input-schema-capsule', codeGeneration:{strings:false, wasm:false},
  });
  const modules = new Map();
  for (const [identifier, source] of sources) {
    if (identifier === new URL('src/catalogue-data.json', BASE).href) {
      // Parse in this context: canonical validation rejects host-prototype records.
      const value = vm.runInContext(`JSON.parse(${JSON.stringify(source)})`, context, {timeout:TIMEOUT_MS});
      modules.set(identifier, new vm.SyntheticModule(['default'], function() {
        this.setExport('default', value);
      }, {context, identifier}));
      continue;
    }
    modules.set(identifier, new vm.SourceTextModule(source, {context, identifier,
      initializeImportMeta:meta => {meta.url = identifier;}, importModuleDynamically:rejectImport}));
  }
  modules.set('node:fs', new vm.SyntheticModule(['readFileSync'], function() {
    this.setExport('readFileSync', readFileSync);
  }, {context, identifier:'node:fs'}));
  modules.set('node:crypto', new vm.SyntheticModule(['createHash', 'hash'], function() {
    this.setExport('createHash', createHash); this.setExport('hash', hash);
  }, {context, identifier:'node:crypto'}));
  const entryId = new URL('schema-entry.mjs', BASE).href;
  const imports = new Map([
    [entryId, new Set(['./src/environment.mjs', 'node:fs'])],
    [new URL('src/environment.mjs', BASE).href, new Set(['node:fs', './canonical.mjs', './digest.mjs', './manifest.mjs', './time.mjs'])],
    [new URL('src/canonical.mjs', BASE).href, new Set()],
    [new URL('src/digest.mjs', BASE).href, new Set(['node:crypto'])],
    [new URL('src/manifest.mjs', BASE).href, new Set(['./canonical.mjs', './digest.mjs'])],
    [new URL('src/time.mjs', BASE).href, new Set()],
  ]);
  if (expand) {
    imports.get(entryId).add('./src/domain.mjs');
    for (const [name, dependencies] of Object.entries(EXPANSION_IMPORTS)) {
      imports.set(new URL(`src/${name}.mjs`, BASE).href,
        new Set(dependencies.map(dep => dep.startsWith('node:') || dep.startsWith('./') ? dep : `./${dep}.mjs`)));
    }
  }
  const tasks = [{fixture:input.domain.fixture, role:'declared-domain', type:'DomainStub'},
    ...input.systems.map(system => ({fixture:system.fixture, role:'declared-system-or-planet', type:null})),
    {fixture:input.dependencies.temperate.fixture, role:'fixed-temperate-dependency', type:'PlanetStub'}];
  const harness = new vm.SourceTextModule(`
    import {validateStub, validatePlanet} from './src/environment.mjs';
    import {readFileSync} from 'node:fs';
    ${expand ? "import {expandDomain} from './src/domain.mjs';" : ''}
    const tasks = JSON.parse(${JSON.stringify(JSON.stringify(tasks))});
    const checks = [];
    const check = (task, validator, type, bodyIndex, fn) => {
      try { fn(); checks.push({...task, validator, type, bodyIndex, passed:true, message:null}); return true; }
      catch (error) { checks.push({...task, validator, type, bodyIndex, passed:false,
        message:String(error?.message ?? error).slice(0, 1024)}); return false; }
    };
    for (const task of tasks) {
      let value;
      if (!check(task, 'JSON.parse', null, null, () => {
        value = JSON.parse(readFileSync(new URL(task.fixture, ${JSON.stringify(BASE)}), 'utf8'));
      })) continue;
      const type = task.type ?? (value?.schemaVersion === 'civ-system-stub-1' ? 'SystemStub' : 'PlanetStub');
      if (!check(task, 'validateStub', type, null, () => validateStub(value, type))) continue;
      if (type === 'PlanetStub') check(task, 'validatePlanet', type, null, () => validatePlanet(value));
      if (type === 'SystemStub') value.bodies.forEach((body, index) =>
        check(task, 'validatePlanet', 'PlanetStub', index, () => validatePlanet(body)));
    }
    export const resultJson = JSON.stringify(checks);
    ${expand ? `
    let expansion;
    if (!checks.length || !checks.every(check => check.passed)) {
      expansion = {passed:false, summary:null, message:'Official schema checks rejected the captured inputs'};
    } else {
      try {
        // String input makes the Lab parse retained bytes inside its own realm.
        const value = expandDomain(${JSON.stringify(input.domain.fixture)});
        const identity = text => {
          if (typeof text !== 'string' || text.length > 1024) throw new TypeError('Expansion identity exceeds report limits');
          return text;
        };
        const rows = values => {
          if (!Array.isArray(values) || values.length > 4096) throw new TypeError('Expansion row count exceeds report limits');
          return values;
        };
        const summary = {
          domain:{id:identity(value.domain.id), fromYear:value.domain.fromYear, untilYear:value.domain.untilYear,
            origins:rows(value.domain.origins).map(identity)},
          counts:{systems:value.systems.length, planets:value.planets.length, routes:value.routes.length},
          systems:rows(value.systems).map(system => ({id:identity(system.id), bodies:rows(system.bodies).map(body => identity(body.body))})),
          planets:rows(value.planets).map(planet => ({body:identity(planet.body), system:identity(planet.system)})),
          routes:rows(value.routes).map(route => ({from:identity(route.from), to:identity(route.to), kind:identity(route.kind)})),
        };
        if (JSON.stringify(summary).length > 1048576) throw new TypeError('Expansion summary exceeds report limits');
        expansion = {passed:true, summary, message:null};
      } catch (error) {
        expansion = {passed:false, summary:null, message:String(error?.message ?? error).slice(0, 1024)};
      }
    }
    export const expansionJson = JSON.stringify(expansion);
    ` : ''}
  `, {context, identifier:entryId, importModuleDynamically:rejectImport});
  await harness.link((specifier, referencingModule, extra = {}) => {
    const attributes = extra.attributes ?? extra.assert ?? {};
    const jsonImport = expand && referencingModule.identifier === new URL('src/catalogue.mjs', BASE).href &&
      specifier === './catalogue-data.json';
    if (jsonImport ? Reflect.ownKeys(attributes).length !== 1 || attributes.type !== 'json' : Reflect.ownKeys(attributes).length !== 0) {
      throw new TypeError(`Invalid capsule import attributes: ${specifier}`);
    }
    if (!imports.get(referencingModule.identifier)?.has(specifier)) {
      throw new TypeError(`Undeclared capsule import: ${specifier}`);
    }
    const identifier = specifier.startsWith('node:') ? specifier : new URL(specifier, referencingModule.identifier).href;
    if (!modules.has(identifier)) throw new TypeError(`Missing pinned capsule module: ${identifier}`);
    return modules.get(identifier);
  });
  await harness.evaluate({timeout:TIMEOUT_MS});
  const checks = JSON.parse(harness.namespace.resultJson);
  const passed = checks.length > 0 && checks.every(check => check.passed);
  const expansion = expand ? JSON.parse(harness.namespace.expansionJson) : null;
  return {
    version:expand ? CIVILIZATION_INPUT_EXPANSION_REPORT_VERSION : CIVILIZATION_INPUT_SCHEMA_REPORT_VERSION,
    status:expand ? (expansion.passed ? 'official-domain-expansion-passed' : 'official-domain-expansion-rejected') :
      (passed ? 'official-fixture-schema-checks-passed' : 'official-fixture-schema-checks-rejected'),
    bundleVersion:input.version, bundleTransportSha256:input.transportSha256,
    bundleDigestScope:input.digestScope, labInputBundleDigest:null,
    runtime:{node:process.version, v8:process.versions.v8, openssl:process.versions.openssl,
      platform:process.platform, arch:process.arch, capsule:'vm.SourceTextModule', evaluationTimeoutMs:TIMEOUT_MS},
    sourceFiles:sourceRecords,
    dataFiles:[...input.jsonFixtures.map(({fixture, sha256, byteLength}) => ({path:fixture, sha256, byteLength})),
      {path:table.path, sha256:table.sha256, byteLength:table.byteLength}],
    authoredTerminalCoverage, checks, ...(expand ? {expansion} : {}),
    flags:{declaredFixtureChecksPassed:true, transportPinMatched:true, dependencyPinsMatched:true, schemaSourcePinsMatched:true,
      coverageVerified:false, ...(expand ? {expansionSourcePinsMatched:true} : {}),
      officialLabSchemaValidated:passed, domainExpanded:expansion?.passed === true, evidenceBytesVerified:false,
      artifactBytesVerified:false, fieldProvenanceVerified:false, completenessVerified:false,
      labValidation:'required', historyCompiled:false, providerReady:false, compilerCodeIdentityVerified:false},
  };
}

async function main() {
  const {values} = parseArgs({options:{bundle:{type:'string'}, 'lab-root':{type:'string'},
    'expected-transport-sha256':{type:'string'},
    'source-pins':{type:'string'}, 'temperate-sha256':{type:'string'}, 'transition-table-sha256':{type:'string'},
    'expand-domain':{type:'boolean'}, help:{type:'boolean'}}, strict:true, allowPositionals:false});
  if (values.help) {
    process.stdout.write('Usage: node --experimental-vm-modules scripts/validate-civilization-input-bundle.mjs --bundle <file.json> --expected-transport-sha256 <trusted-hash> --lab-root <trusted-dir> --source-pins <file.json> --temperate-sha256 <hash> --transition-table-sha256 <hash> [--expand-domain]\n');
    return;
  }
  for (const name of ['bundle', 'expected-transport-sha256', 'lab-root', 'source-pins', 'temperate-sha256', 'transition-table-sha256']) {
    if (!values[name]) throw new TypeError(`--${name} is required`);
  }
  const bundle = JSON.parse(decode(await readRegular(resolve(values.bundle), BUNDLE_LIMIT)).replace(/^\uFEFF/, ''));
  const sourcePins = JSON.parse(decode(await readRegular(resolve(values['source-pins']), 16384)).replace(/^\uFEFF/, ''));
  const execute = values['expand-domain'] ? expandCivilizationInputBundle : validateCivilizationInputBundle;
  const report = await execute(bundle, {labRoot:values['lab-root'], sourcePins,
    expectedTransportSha256:values['expected-transport-sha256'],
    dataPins:{temperateSha256:values['temperate-sha256'], transitionTableSha256:values['transition-table-sha256']}});
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.flags.officialLabSchemaValidated || values['expand-domain'] && !report.flags.domainExpanded) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${JSON.stringify({status:'schema-validation-error', message:error.message})}\n`);
    process.exitCode = 1;
  });
}
