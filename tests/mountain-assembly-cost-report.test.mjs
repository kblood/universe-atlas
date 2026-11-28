import test from 'node:test';
import assert from 'node:assert/strict';
import {completeMountainAssemblyCostRow,stageMountainAssemblyCostRow,writeMountainAssemblyCostReport} from '../scripts/mountain-assembly-cost-report.mjs';
import {mkdtempSync,mkdirSync,readdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('Mountain Assembly Cost stages an incomplete row without losing other results, then completes its exact identity',()=>{
  const prior={'M1+M2/Maithea':{complete:true,world:'Maithea',weightedResidentOverhead:.12},
    'M1+M2/Selawyn':{complete:true,world:'Selawyn',weightedResidentOverhead:.08}};
  const key='M1+M2/Maithea',identity={wired:'M1+M2',world:'Maithea',terrainVersion:'branch-v3',mainTerrainVersion:'main-v2',mainRoot:'C:/atlas-main',l0Requested:false};
  const staged=stageMountainAssemblyCostRow(prior,key,identity);
  assert.equal(staged[key].complete,false,'a rerun invalidates the previous row before expensive measurement starts');
  assert.deepEqual(staged[key],{...identity,complete:false});
  assert.deepEqual(staged['M1+M2/Selawyn'],prior['M1+M2/Selawyn'],'other world rows remain available');
  assert.throws(()=>completeMountainAssemblyCostRow(staged,key,{...identity,world:'Stale world',weightedResidentOverhead:.15}),
    /result identity mismatch: world/,'measurement output cannot relabel the staged world');
  assert.equal(staged[key].complete,false,'an identity conflict leaves the rerun visibly incomplete');
  const complete=completeMountainAssemblyCostRow(staged,key,{weightedResidentOverhead:.15,mainRegionNs:500,branchWarmRegionNs:575});
  assert.deepEqual(complete[key],{...identity,weightedResidentOverhead:.15,mainRegionNs:500,branchWarmRegionNs:575,complete:true});
  for(const [field,value] of Object.entries(identity))assert.equal(complete[key][field],value,`completion preserves ${field}`);
  assert.throws(()=>completeMountainAssemblyCostRow(prior,key,{complete:true}),/not staged/);
});

test('Mountain Assembly Cost replaces report files atomically and preserves prior results on promotion failure',()=>{
  const directory=mkdtempSync(path.join(os.tmpdir(),'atlas-mountain-cost-report-'));
  const filename=path.join(directory,'cost.json'),prior={complete:{world:'Maithea',weightedResidentOverhead:.12}};
  try{
    mkdirSync(directory,{recursive:true});
    writeFileSync(filename,JSON.stringify(prior));
    const staged={incomplete:{world:'Maithea',complete:false},complete:prior.complete};
    assert.equal(writeMountainAssemblyCostReport(filename,staged),filename);
    assert.deepEqual(JSON.parse(readFileSync(filename,'utf8')),staged,
      'the initial incomplete measurement row is persisted as a complete replacement file');
    assert.deepEqual(readdirSync(directory),['cost.json'],'successful replacement leaves no temporary file');

    const replacement={finished:{world:'Maithea',complete:true,weightedResidentOverhead:.14}};
    assert.throws(()=>writeMountainAssemblyCostReport(filename,replacement,{rename:()=>{throw new Error('controlled report promotion failure');}}),
      /controlled report promotion failure/);
    assert.deepEqual(JSON.parse(readFileSync(filename,'utf8')),staged,
      'a failed promotion does not truncate or replace the preceding measurements');
    assert.deepEqual(readdirSync(directory),['cost.json'],'failed replacement removes only its temporary file');
  }finally{rmSync(directory,{recursive:true,force:true});}
});
