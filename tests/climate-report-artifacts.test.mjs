import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {climateReportArtifactManifest,verifyClimateReportArtifactManifest} from '../scripts/climate-report-artifacts.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

test('climate artifact manifest is sorted and binds exact payload bytes to source provenance',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-artifacts-'));
  try{
    const report=Buffer.from('{"date":1}\n'),png=Buffer.from([137,80,78,71,13,10]);
    writeFileSync(path.join(root,'report.json'),report);
    writeFileSync(path.join(root,'surface.png'),png);
    const provenance='a'.repeat(64),first=climateReportArtifactManifest(root,['surface.png','report.json'],provenance);
    assert.deepEqual(first,climateReportArtifactManifest(root,['surface.png','report.json'],provenance));
    assert.equal(first.schema,'universe-atlas.climate-report-artifacts');
    assert.equal(first.provenanceSha256,provenance);
    assert.deepEqual(first.files,[
      {name:'report.json',bytes:report.byteLength,sha256:hash(report)},
      {name:'surface.png',bytes:png.byteLength,sha256:hash(png)},
    ]);
    const changed=Buffer.from('{"date":2}\n');writeFileSync(path.join(root,'report.json'),changed);
    const next=climateReportArtifactManifest(root,['report.json','surface.png'],provenance);
    assert.notEqual(next.files[0].sha256,first.files[0].sha256);
    assert.equal(next.files[1].sha256,first.files[1].sha256);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('climate artifact manifest rejects unsafe, duplicate, missing and non-file inputs',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-artifacts-invalid-'));
  try{
    writeFileSync(path.join(root,'report.json'),'{}');
    assert.throws(()=>climateReportArtifactManifest(root,['../outside'], 'a'.repeat(64)),/Invalid climate report artifact name/);
    assert.throws(()=>climateReportArtifactManifest(root,['report.json','report.json'], 'a'.repeat(64)),/must be unique/);
    assert.throws(()=>climateReportArtifactManifest(root,['report.json','REPORT.JSON'], 'a'.repeat(64)),/unique without regard to case/,
      'portable artifact identity rejects case-only filename aliases on Windows');
    assert.throws(()=>climateReportArtifactManifest(root,['missing.png'], 'a'.repeat(64)),/ENOENT/);
    assert.throws(()=>climateReportArtifactManifest(root,['report.json'], 'invalid'),/requires a SHA-256/);
    mkdirSync(path.join(root,'folder'));
    assert.throws(()=>climateReportArtifactManifest(root,['folder'], 'a'.repeat(64)),/regular file/);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('climate report verifier accepts a complete generation and rejects partial or mismatched output',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-artifact-verify-'));
  try{
    const provenance='b'.repeat(64),files={
      'report.txt':Buffer.from('complete report\n'),
      'contact-sheet.png':Buffer.from([137,80,78,71]),
      'maithea-snow.png':Buffer.from([1,2,3]),
      'report.json':Buffer.from(JSON.stringify({provenance:{sha256:provenance},artifactManifest:'artifact-manifest.json',
        contactSheet:{file:'contact-sheet.png'},pngs:[{files:['maithea-snow.png']}]})),
    };
    for(const [name,bytes] of Object.entries(files))writeFileSync(path.join(root,name),bytes);
    writeFileSync(path.join(root,'artifact-manifest.json'),JSON.stringify(climateReportArtifactManifest(root,Object.keys(files),provenance)));
    const verified=verifyClimateReportArtifactManifest(root);
    assert.equal(verified.provenanceSha256,provenance);
    assert.equal(verified.files.length,4);

    const caseAliasManifest=JSON.parse(readFileSync(path.join(root,'artifact-manifest.json'),'utf8'));
    caseAliasManifest.files.push({...caseAliasManifest.files.find(row=>row.name==='report.json'),name:'REPORT.JSON'});
    caseAliasManifest.files.sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
    writeFileSync(path.join(root,'artifact-manifest.json'),JSON.stringify(caseAliasManifest));
    assert.throws(()=>verifyClimateReportArtifactManifest(root),/unique without regard to case/,
      'a tampered manifest cannot list two names that resolve to the same Windows path');

    for(const pngs of [[],[{}]]){
      const report=Buffer.from(JSON.stringify({provenance:{sha256:provenance},artifactManifest:'artifact-manifest.json',
        contactSheet:{file:'contact-sheet.png'},pngs}));
      const minimalFiles={
        'report.txt':files['report.txt'],
        'contact-sheet.png':files['contact-sheet.png'],
        'report.json':report,
      };
      for(const [name,bytes] of Object.entries(minimalFiles))writeFileSync(path.join(root,name),bytes);
      writeFileSync(path.join(root,'artifact-manifest.json'),JSON.stringify(
        climateReportArtifactManifest(root,Object.keys(minimalFiles),provenance)));
      assert.throws(()=>verifyClimateReportArtifactManifest(root),/invalid PNG inventory/,
        `a report with pngs=${JSON.stringify(pngs)} cannot verify without map artifacts`);
    }

    for(const [name,bytes] of Object.entries(files))writeFileSync(path.join(root,name),bytes);
    writeFileSync(path.join(root,'artifact-manifest.json'),JSON.stringify(climateReportArtifactManifest(root,Object.keys(files),provenance)));
    writeFileSync(path.join(root,'maithea-snow.png'),Buffer.from([4,5,6]));
    assert.throws(()=>verifyClimateReportArtifactManifest(root),/identity mismatch: maithea-snow\.png/);
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('climate report verifier rejects duplicate JSON keys in both provenance files',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-artifact-duplicate-keys-'));
  try{
    const provenance='c'.repeat(64),baseReport={provenance:{sha256:provenance},artifactManifest:'artifact-manifest.json',
      contactSheet:{file:'contact-sheet.png'},pngs:[{files:['surface.png']} ]};
    writeFileSync(path.join(root,'report.txt'),'complete report\n');
    writeFileSync(path.join(root,'contact-sheet.png'),Buffer.from([137,80,78,71]));
    writeFileSync(path.join(root,'surface.png'),Buffer.from([1,2,3]));
    let reportText=JSON.stringify(baseReport);
    writeFileSync(path.join(root,'report.json'),reportText);
    const writeManifest=()=>writeFileSync(path.join(root,'artifact-manifest.json'),JSON.stringify(
      climateReportArtifactManifest(root,['contact-sheet.png','report.json','report.txt','surface.png'],provenance)));
    writeManifest();

    const manifestText=readFileSync(path.join(root,'artifact-manifest.json'),'utf8');
    writeFileSync(path.join(root,'artifact-manifest.json'),manifestText.replace('"version":1,','"version":1,"version":1,'));
    assert.throws(()=>verifyClimateReportArtifactManifest(root),/duplicate JSON object key/,
      'duplicate manifest versions cannot be silently collapsed by JSON.parse');

    reportText=reportText.replace(`"sha256":"${provenance}"`,`"sha256":"${provenance}","sh\\u0061256":"${provenance}"`);
    writeFileSync(path.join(root,'report.json'),reportText);
    writeManifest();
    assert.throws(()=>verifyClimateReportArtifactManifest(root),/duplicate JSON object key/,
      'duplicate nested report provenance cannot be silently collapsed by JSON.parse');
  }finally{rmSync(root,{recursive:true,force:true});}
});
