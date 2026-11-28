import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startMountainSummitsReport} from '../scripts/mountain-assembly-report-output.mjs';

function withDirectory(run){
  const directory=mkdtempSync(join(tmpdir(),'mountain-summits-report-'));
  try{return run(directory);}
  finally{rmSync(directory,{recursive:true,force:true});}
}

test('first M4 report run writes an incomplete checkpoint without an archive',()=>withDirectory(directory=>{
  const reportPath=join(directory,'report.json'),initial={complete:false,synthetic:[],assembled:[]};
  startMountainSummitsReport(reportPath,initial,new Date('2026-10-24T12:34:56.789Z'));
  assert.deepEqual(JSON.parse(readFileSync(reportPath,'utf8')),initial);
  assert.deepEqual(readdirSync(directory),['report.json']);
}));

test('rerun archives exact prior report before starting the new incomplete report',()=>withDirectory(directory=>{
  const reportPath=join(directory,'report.json'),prior='previous complete measurement\n';
  writeFileSync(reportPath,prior);
  startMountainSummitsReport(reportPath,{complete:false,synthetic:[],assembled:[]},new Date('2026-10-24T12:34:56.789Z'));
  const archivePath=join(directory,'report.previous-20261024T123456789Z.json');
  assert.equal(readFileSync(archivePath,'utf8'),prior,'the prior result is preserved byte-for-byte');
  assert.deepEqual(JSON.parse(readFileSync(reportPath,'utf8')),{complete:false,synthetic:[],assembled:[]});
}));

test('archive naming avoids replacing an earlier report from the same timestamp',()=>withDirectory(directory=>{
  const reportPath=join(directory,'report.json'),first=join(directory,'report.previous-20261024T123456789Z.json');
  writeFileSync(first,'older archive');writeFileSync(reportPath,'current report');
  startMountainSummitsReport(reportPath,{complete:false},new Date('2026-10-24T12:34:56.789Z'));
  assert.equal(readFileSync(first,'utf8'),'older archive');
  assert.equal(readFileSync(join(directory,'report.previous-20261024T123456789Z-1.json'),'utf8'),'current report');
}));

test('invalid initial report is rejected before an existing report is moved',()=>withDirectory(directory=>{
  const reportPath=join(directory,'report.json'),prior='keep this report';
  const cyclic={};cyclic.self=cyclic;writeFileSync(reportPath,prior);
  assert.throws(()=>startMountainSummitsReport(reportPath,cyclic,new Date('2026-10-24T12:34:56.789Z')));
  assert.equal(readFileSync(reportPath,'utf8'),prior);
  assert.deepEqual(readdirSync(directory),['report.json']);
}));

test('a non-file report path is left intact and rejected',()=>withDirectory(directory=>{
  const reportPath=join(directory,'report.json');mkdirSync(reportPath);
  assert.throws(()=>startMountainSummitsReport(reportPath,{complete:false},new Date('2026-10-24T12:34:56.789Z')),/not a regular file/);
  assert.deepEqual(readdirSync(reportPath),[]);
}));
