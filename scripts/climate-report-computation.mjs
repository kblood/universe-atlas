import {createHash} from 'node:crypto';

function canonicalJson(value){
  if(Array.isArray(value))return `[${value.map(item=>item===undefined?'null':canonicalJson(item)).join(',')}]`;
  if(value&&typeof value==='object'){
    const fields=Object.keys(value).filter(key=>value[key]!==undefined).sort()
      .map(key=>`${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${fields.join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Hash deterministic report results and source identity, excluding run-only metadata. */
export function climateReportComputationFingerprint(report){
  if(!report||typeof report!=='object'||Array.isArray(report))throw new TypeError('Climate computation fingerprint requires a report object.');
  if(typeof report.provenance?.sha256!=='string'||! /^[a-f0-9]{64}$/.test(report.provenance.sha256))
    throw new TypeError('Climate computation fingerprint requires a source-provenance SHA-256.');
  const payload=JSON.parse(JSON.stringify(report));
  delete payload.generated;
  delete payload.artifactManifest;
  delete payload.computationFingerprint;
  if(payload.maithea&&typeof payload.maithea==='object')delete payload.maithea.ms;
  if(payload.corpus&&typeof payload.corpus==='object')delete payload.corpus.ms;
  const sha256=createHash('sha256').update(canonicalJson(payload)).digest('hex');
  return {
    schema:'universe-atlas.climate-report-computation-fingerprint',
    version:1,
    scope:'report results and source provenance; excludes generation timestamp, measured section durations and artifact-manifest reference',
    sha256,
  };
}
