#!/usr/bin/env node
/** Read-only offline observation review. Requires Node's native TypeScript
 * support, as do the Civilization evidence verifiers. No Lab code is imported,
 * no history is compiled, and this command cannot install an Atlas provider.
 *
 * node scripts/review-civilization-observations.mjs --input <annual-body.json>
 */
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs, TextDecoder} from 'node:util';
import {decodeCivilizationObservationExport, CIVILIZATION_OBSERVATION_IMPORT_LIMITS} from '../src/civilization-observation-import.ts';

export const CIVILIZATION_OBSERVATION_REVIEW_VERSION = 'atlas-civilization-observation-review-1';

async function readObservationFile(path) {
  const handle = await open(path, 'r');
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile()) throw new TypeError('Observation input must be a regular file');
    if (!Number.isSafeInteger(metadata.size) || metadata.size < 0) throw new RangeError('Observation input has an unsupported file size');
    const maxBytes = CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes;
    if (metadata.size > maxBytes) throw new RangeError(`Observation input exceeds the ${maxBytes}-byte read limit`);
    // Retain at most initial size + 1; the extra byte detects file growth.
    const bytes = Buffer.alloc(metadata.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const {bytesRead} = await handle.read(bytes, length, bytes.length - length, null);
      if (bytesRead === 0) break;
      length += bytesRead;
      if (length > metadata.size) throw new Error('Observation input grew while being read');
    }
    // Fatal decoding rejects invalid UTF-8; the decoder removes a leading BOM
    // for parsing, just like verify-civilization-evidence.mjs.
    return new TextDecoder('utf-8', {fatal:true}).decode(bytes.subarray(0, length));
  } finally {
    await handle.close();
  }
}

async function main() {
  const {values} = parseArgs({options:{input:{type:'string'}, help:{type:'boolean'}}, strict:true, allowPositionals:false});
  if (values.help) {
    process.stdout.write('Usage: node scripts/review-civilization-observations.mjs --input <annual-body.json>\n');
    return;
  }
  if (!values.input || !values.input.trim()) throw new TypeError('--input <annual-body.json> is required');
  const review = decodeCivilizationObservationExport(await readObservationFile(resolve(values.input)));
  const observationCounts = {observed:0, 'not-inspected':0, 'no-active-arc-observed':0};
  for (const row of review.artifact.observations) observationCounts[row.status]++;
  const report = {version:CIVILIZATION_OBSERVATION_REVIEW_VERSION, ...review, observationCounts};
  // Only transport changes: BigInts remain exact decimal strings.
  process.stdout.write(JSON.stringify(report, (_key, value) => typeof value === 'bigint' ? value.toString() : value, 2) + '\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    process.stderr.write(JSON.stringify({version:CIVILIZATION_OBSERVATION_REVIEW_VERSION,
      status:'observation-review-error', message:error instanceof Error ? error.message : String(error)}) + '\n');
    process.exitCode = 1;
  });
}
