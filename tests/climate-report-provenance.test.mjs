import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {CLIMATE_REPORT_INPUTS,climateReportProvenance} from '../scripts/climate-report-provenance.mjs';

test('climate report provenance is stable and changes when a transitive model input changes',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-provenance-'));
  try{
    for(const file of CLIMATE_REPORT_INPUTS){
      const target=path.join(root,file);
      mkdirSync(path.dirname(target),{recursive:true});
      writeFileSync(target,`fixture:${file}\n`);
    }

    const first=climateReportProvenance(root);
    assert.deepEqual(first,climateReportProvenance(root));
    assert.equal(first.schema,'universe-atlas.climate-report-provenance');
    assert.equal(first.version,2);
    assert.equal(first.scope,'direct-and-static-import-closure');
    assert.deepEqual(first.files.map(file=>file.path),[...CLIMATE_REPORT_INPUTS]);

    const changedPath='src/mountain-envelope.ts';
    const before=new Map(first.files.map(file=>[file.path,file.sha256]));
    writeFileSync(path.join(root,changedPath),'changed fixture\n');
    const changed=climateReportProvenance(root);
    assert.notEqual(changed.sha256,first.sha256);
    for(const file of changed.files){
      assert.equal(file.sha256!==before.get(file.path),file.path===changedPath,
        `${file.path} changes only when its bytes change`);
    }
  }finally{rmSync(root,{recursive:true,force:true});}
});

test('climate report provenance inputs cover every relative static import from its direct roots',()=>{
  const root=fileURLToPath(new URL('../',import.meta.url));
  const inputs=new Set(CLIMATE_REPORT_INPUTS);
  const extensions=['','.ts','.tsx','.js','.mjs','.json'];
  const generator=readFileSync(path.join(root,'scripts/climate-calibration-report.mjs'),'utf8');
  const dynamicRoots=[
    ...[...generator.matchAll(/await import\(SRC\+'([^']+)'\)/g)].map(match=>`src/${match[1]}`),
    ...[...generator.matchAll(/await import\(new URL\('([^']+)',ROOT\)\)/g)].map(match=>match[1]),
  ];
  for(const file of dynamicRoots)assert.ok(inputs.has(file),`dynamic report input ${file} is missing from climate report provenance`);
  for(const file of CLIMATE_REPORT_INPUTS){
    const source=readFileSync(path.join(root,file),'utf8');
    for(const match of source.matchAll(/(?:\bfrom\s*|\bimport\s*(?:\(\s*)?)['"]([^'"]+)['"]/g)){
      const specifier=match[1];
      if(!specifier.startsWith('.'))continue;
      const base=path.posix.normalize(path.posix.join(path.posix.dirname(file),specifier));
      const target=extensions.map(extension=>base+extension).find(candidate=>existsSync(path.join(root,candidate)));
      assert.ok(target,`${file} has an unresolved relative import ${specifier}`);
      assert.ok(inputs.has(target),`${file} imports ${target}, which is missing from climate report provenance`);
    }
  }
});

test('climate report provenance fails closed when a direct input is missing',()=>{
  const root=mkdtempSync(path.join(os.tmpdir(),'atlas-climate-provenance-missing-'));
  try{
    for(const file of CLIMATE_REPORT_INPUTS.slice(1)){
      const target=path.join(root,file);
      mkdirSync(path.dirname(target),{recursive:true});
      writeFileSync(target,`fixture:${file}\n`);
    }
    assert.throws(()=>climateReportProvenance(root),/ENOENT/);
  }finally{rmSync(root,{recursive:true,force:true});}
});
