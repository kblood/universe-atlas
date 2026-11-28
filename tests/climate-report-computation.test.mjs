import test from 'node:test';
import assert from 'node:assert/strict';
import {climateReportComputationFingerprint} from '../scripts/climate-report-computation.mjs';

const report=()=>({generated:'2026-10-25T12:00:00.000Z',climateVersion:'climate-v3',
  provenance:{sha256:'a'.repeat(64),files:[{path:'src/terrain.ts',sha256:'b'.repeat(64)}]},
  artifactManifest:'artifact-manifest.json',
  maithea:{ms:100,land:{samples:60000,land:24000},snowlines:{gravity:{'0deg':{onsetM:900}}}},
  corpus:{ms:500,systems:2000,eligibleBodies:18},
  pngs:[{tag:'maithea',files:['maithea-snowFraction.png']}],
});

test('climate computation fingerprint ignores generation time, elapsed durations and key insertion order',()=>{
  const first=report(),second={
    pngs:first.pngs,
    corpus:{eligibleBodies:18,systems:2000,ms:999999},
    maithea:{snowlines:first.maithea.snowlines,land:{land:24000,samples:60000},ms:1},
    artifactManifest:'a-different-run-manifest.json',
    provenance:{files:first.provenance.files,sha256:first.provenance.sha256},
    climateVersion:first.climateVersion,generated:'2030-01-01T00:00:00.000Z',
  };
  const a=climateReportComputationFingerprint(first),b=climateReportComputationFingerprint(second);
  assert.deepEqual(a,b);
  assert.equal(a.schema,'universe-atlas.climate-report-computation-fingerprint');
  assert.equal(a.version,1);
  assert.match(a.sha256,/^[a-f0-9]{64}$/);
});

test('climate computation fingerprint changes with scientific results or source provenance',()=>{
  const baseline=climateReportComputationFingerprint(report()).sha256;
  const changedResult=report();changedResult.maithea.land.land++;
  assert.notEqual(climateReportComputationFingerprint(changedResult).sha256,baseline);
  const changedSource=report();changedSource.provenance.sha256='c'.repeat(64);
  assert.notEqual(climateReportComputationFingerprint(changedSource).sha256,baseline);
});

test('climate computation fingerprint is idempotent and validates provenance identity',()=>{
  const input=report(),first=climateReportComputationFingerprint(input);
  input.computationFingerprint=first;
  assert.deepEqual(climateReportComputationFingerprint(input),first);
  assert.throws(()=>climateReportComputationFingerprint({...report(),provenance:{sha256:'invalid'}}),/source-provenance SHA-256/);
  assert.throws(()=>climateReportComputationFingerprint(null),/requires a report object/);
});
