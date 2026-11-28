#!/usr/bin/env node
/** Read-only verification of the Atlas evidence referenced by an authoring
 * envelope. Requires Node's native TypeScript support, like the Atlas report
 * scripts. The supplied Atlas root is a data root, never a code import root.
 *
 * node scripts/verify-civilization-evidence.mjs --atlas-root <dir> --envelope <file.json>
 * Prints an ordered JSON report; exit 1 means an artifact failed verification.
 * This checks bounded sample structure, not physical truth, interval coverage,
 * Lab fixtures, field provenance or completeness, and does not validate,
 * compile or supply a history provider.
 */
import {createHash} from 'node:crypto';
import {open, realpath, stat} from 'node:fs/promises';
import {isAbsolute, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, TextDecoder} from 'node:util';
import {reviewCivilizationAuthoringEnvelope} from '../src/civilization-authoring-envelope.ts';
import {parseUniqueJson} from '../src/unique-json.ts';
import {formatAddress, parseAddress} from '../src/address.ts';
import {UNIVERSE_END_NS} from '../src/world-time.ts';

export const CIVILIZATION_EVIDENCE_VERIFICATION_VERSION = 'atlas-civilization-evidence-verification-3';

const MAX_ENVELOPE_BYTES = 1024 * 1024;
const MAX_ARTIFACT_BYTES = 64 * 1024 * 1024;

async function readBoundedRegularFile(path, maxBytes, label, captureBudget = null) {
  const handle = await open(path, 'r');
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) throw new Error(`${label} must be a regular file`);
    if (!Number.isSafeInteger(metadata.size) || metadata.size < 0) throw new Error(`${label} has an unsupported file size`);
    if (metadata.size > maxBytes) throw new Error(`${label} exceeds the ${maxBytes}-byte read limit`);
    if (captureBudget && metadata.size > MAX_ARTIFACT_BYTES - captureBudget.used) {
      throw new RangeError('Evidence capture exceeds its aggregate 67108864-byte read limit');
    }
    if (captureBudget) captureBudget.used += metadata.size;
    // One extra byte detects growth without an unbounded read after the stat.
    const bytes = Buffer.alloc(metadata.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const {bytesRead} = await handle.read(bytes, length, bytes.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
      if (length > metadata.size) throw new Error(`${label} grew while being read`);
    }
    return bytes.subarray(0, length);
  } finally {
    await handle.close();
  }
}

function contained(root, path) {
  const suffix = relative(root, path);
  return suffix !== '' && suffix !== '..' && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
}

function jsonBytes(bytes) {
  // Hashing happens before decoding. TextDecoder removes a leading UTF-8 BOM
  // for parsing only and rejects invalid UTF-8 instead of replacing bytes.
  return parseUniqueJson(new TextDecoder('utf-8', {fatal:true}).decode(bytes), 64);
}

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function canonicalBody(value) {
  if (typeof value !== 'string') return false;
  const address = parseAddress(value);
  return address !== null && 'slot' in address && formatAddress(address) === value &&
    /^planet\/(0|[1-9]\d*)(?:\/moon\/(0|[1-9]\d*))?$/.test(address.slot);
}

/** These are exporter structure checks only. A site record's presence says
 * nothing about its physical values or coverage between sampled instants. */
function sampleStructureChecks(payload, declaration) {
  const system = object(payload) && typeof payload.systemAddress === 'string' ? parseAddress(payload.systemAddress) : null;
  const body = parseAddress(declaration.bodyAddress);
  const sites = object(payload) && Array.isArray(payload.sites) ? payload.sites : [];
  const samples = object(payload) && Array.isArray(payload.samples) ? payload.samples : [];
  const siteIds = new Set();
  const namedSites = sites.length >= 1 && sites.length <= 32 && sites.every(site => {
    if (!object(site) || typeof site.id !== 'string' || !site.id.trim() || siteIds.has(site.id)) return false;
    siteIds.add(site.id);
    return Array.isArray(site.direction) && site.direction.length === 3 &&
      site.direction.every(coordinate => typeof coordinate === 'number' && Number.isFinite(coordinate)) &&
      site.direction.some(coordinate => coordinate !== 0);
  });
  let previousDate = -1n;
  const datedSamples = samples.length >= 1 && samples.length <= 32 && samples.every(sample => {
    if (!object(sample) || typeof sample.dateNs !== 'string' ||
      sample.dateNs.length > UNIVERSE_END_NS.toString().length || !/^(0|[1-9]\d*)$/.test(sample.dateNs)) return false;
    const date = BigInt(sample.dateNs);
    if (date > UNIVERSE_END_NS || date <= previousDate) return false;
    previousDate = date;
    return true;
  });
  return {
    fidelity:object(payload) && payload.fidelity === 'procedural scenario',
    systemAddress:system !== null && 'systemOrdinal' in system && !('slot' in system) &&
      formatAddress(system) === payload.systemAddress && body !== null && 'slot' in body &&
      declaration.bodyAddress === `${payload.systemAddress}/${body.slot}`,
    namedSites,
    datedSamples,
    queryBound:namedSites && datedSamples && sites.length * samples.length <= 256,
    sampleSites:namedSites && datedSamples && samples.every(sample => {
      if (!Array.isArray(sample.sites) || sample.sites.length !== siteIds.size) return false;
      const seen = new Set();
      return sample.sites.every(site => {
        if (!object(site) || !siteIds.has(site.siteId) || seen.has(site.siteId)) return false;
        seen.add(site.siteId);
        return true;
      });
    }),
  };
}

async function verifyArtifact(root, declaration, capture = null) {
  const result = {
    id:declaration.id, artifactPath:declaration.artifactPath,
    expectedSha256:declaration.sha256, actualSha256:null,
    hashStatus:'not-read', payloadStatus:'not-read', sampleStructureVerified:false, verified:false, errors:[],
  };
  let bytes;
  try {
    // Declaration review already rejects traversal, absolute/drive paths and
    // backslashes. Check both lexical and resolved paths for containment.
    const candidate = resolve(root, declaration.artifactPath);
    if (!contained(root, candidate)) throw new Error('artifact path escapes the Atlas root');
    const target = await realpath(candidate);
    if (!contained(root, target)) throw new Error('resolved artifact path escapes the Atlas root');
    bytes = await readBoundedRegularFile(target, MAX_ARTIFACT_BYTES, 'artifact target', capture?.budget);
  } catch (error) {
    result.errors.push({stage:'read', message:error.message});
    return result;
  }
  result.actualSha256 = createHash('sha256').update(bytes).digest('hex');
  result.hashStatus = result.actualSha256 === declaration.sha256 ? 'matched' : 'mismatched';
  if (result.hashStatus === 'mismatched') result.errors.push({stage:'hash', message:'exact file bytes disagree with the declared SHA-256'});
  let payload;
  try {
    payload = jsonBytes(bytes);
  } catch (error) {
    result.payloadStatus = 'rejected';
    result.errors.push({stage:'json', message:error.message});
    return result;
  }
  const checks = {
    exporterVersion:object(payload) && payload.version === declaration.exporterVersion &&
      object(payload.versions) && payload.versions.exporter === declaration.exporterVersion,
    coverage:object(payload) && payload.coverage === declaration.coverage,
    universeSeed:object(payload) && payload.universeSeed === declaration.universeSeed,
    bodyAddress:object(payload) && canonicalBody(payload.bodyAddress) && payload.bodyAddress === declaration.bodyAddress,
  };
  for (const [field, passed] of Object.entries(checks)) {
    if (!passed) result.errors.push({stage:'payload', message:`${field} disagrees with the reviewed evidence declaration`});
  }
  result.payloadStatus = Object.values(checks).every(Boolean) ? 'verified' : 'rejected';
  const structureChecks = sampleStructureChecks(payload, declaration);
  for (const [field, passed] of Object.entries(structureChecks)) {
    if (!passed) result.errors.push({stage:'structure', message:`${field} fails the bounded exporter structure contract`});
  }
  result.sampleStructureVerified = Object.values(structureChecks).every(Boolean);
  result.verified = result.hashStatus === 'matched' && result.payloadStatus === 'verified' && result.sampleStructureVerified;
  if (result.verified && capture) capture.payloads.set(declaration.id, bytes);
  return result;
}

/** Review declarations before reading any evidence, then verify every declared
 * artifact in declaration order. The root must exist and be a directory. Use
 * trusted local roots without concurrent path/symlink changes during the read.
 * Bounded structure verification does not certify every nested exporter field,
 * interval coverage, physical truth or author assertions.
 */
export async function verifyCivilizationEvidenceArtifacts(value, atlasRoot) {
  return verifyEvidence(value, atlasRoot, null);
}

/** Internal data-consumer boundary: buffers are the exact bytes that passed the
 * same artifact checks as the ordinary verifier. Failed artifacts are absent.
 * Unlike the ordinary verifier, all attempted reads share a 64 MiB budget.
 * The buffers are never added to the public verifier report or CLI output. */
export async function captureVerifiedCivilizationEvidence(value, atlasRoot) {
  const capture = {budget:{used:0}, payloads:new Map()};
  const report = await verifyEvidence(value, atlasRoot, capture);
  return {report, payloads:capture.payloads};
}

async function verifyEvidence(value, atlasRoot, capture) {
  const {envelope} = reviewCivilizationAuthoringEnvelope(value);
  if (typeof atlasRoot !== 'string' || !atlasRoot.trim()) throw new TypeError('An explicit Atlas repository root is required');
  const root = await realpath(resolve(atlasRoot));
  if (!(await stat(root)).isDirectory()) throw new TypeError('Atlas repository root must be a directory');
  const evidence = [];
  for (const declaration of envelope.evidence) evidence.push(await verifyArtifact(root, declaration, capture));
  const evidenceBytesVerified = evidence.every(artifact => artifact.verified);
  const sampleStructureVerified = evidence.every(artifact => artifact.sampleStructureVerified);
  return {
    version:CIVILIZATION_EVIDENCE_VERIFICATION_VERSION,
    status:evidenceBytesVerified ? 'evidence-artifacts-verified' : 'evidence-artifacts-rejected',
    atlasRoot:root, evidenceBytesVerified, sampleStructureVerified,
    // Lab fixture bytes have not been inspected; never upgrade the envelope's
    // broad declaration status using only this partial verification.
    artifactBytesVerified:false, labFixtureBytesVerified:false,
    fieldProvenanceVerified:false, completenessVerified:false,
    labValidation:'required', historyCompiled:false, providerReady:false,
    evidence,
  };
}

async function main() {
  const {values} = parseArgs({options:{
    'atlas-root':{type:'string'}, envelope:{type:'string'}, help:{type:'boolean'},
  }, strict:true, allowPositionals:false});
  if (values.help) {
    process.stdout.write('Usage: node scripts/verify-civilization-evidence.mjs --atlas-root <dir> --envelope <file.json>\n');
    return;
  }
  if (!values['atlas-root'] || !values.envelope) throw new TypeError('--atlas-root and --envelope are required');
  const envelope = jsonBytes(await readBoundedRegularFile(resolve(values.envelope), MAX_ENVELOPE_BYTES, 'envelope target'));
  const report = await verifyCivilizationEvidenceArtifacts(envelope, values['atlas-root']);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  if (!report.evidenceBytesVerified) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(`${JSON.stringify({status:'verification-error', message:error.message})}\n`);
    process.exitCode = 1;
  });
}
