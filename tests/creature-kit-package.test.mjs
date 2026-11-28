import test from 'node:test';
import assert from 'node:assert/strict';
import {copyFileSync,existsSync,mkdtempSync,mkdirSync,readFileSync,readdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve,dirname,basename} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {writeVendor,VENDORED_PATHS,vendorDrift} from '../scripts/sync-creature-kit.mjs';
import {applyKitUpdate,kitPackageDrift} from '../scripts/creature-kit-package.mjs';
import {kitLabDrift} from '../scripts/creature-kit-lab.mjs';
const ROOT=fileURLToPath(new URL('..',import.meta.url));
const realTs=join(ROOT,'node_modules/typescript/lib/typescript.js');
const write=(root,path,text)=>{const target=join(root,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text);};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const commit=root=>{git(root,'add','.');git(root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture');};
function fixture(){
  const temporary=resolve(mkdtempSync(join(tmpdir(),'kit-package-test-'))),repo=join(temporary,'atlas'),kit=join(temporary,'kit');
  mkdirSync(repo);mkdirSync(kit);
  const peer=JSON.parse(readFileSync(join(ROOT,'node_modules/three/package.json'),'utf8'));
  const alias=`npm:${peer.name}@${peer.version}`;
  write(repo,'package.json',JSON.stringify({name:'atlas-fixture',type:'module',dependencies:{three:alias},imports:{'#creature-kit/planet':{types:'./vendor/creature-kit/package/dist/planet-v1/index.d.ts',default:'./vendor/creature-kit/package/dist/planet-v1/index.js'}}}));
  write(repo,'src/creature-model.ts',"export {generateCreatureGenome} from '#creature-kit/planet';\n");
  for(const p of VENDORED_PATHS)write(kit,p,p.endsWith('.ts')?'export const placeholder=1;\n':p.endsWith('.json')?'{}\n':'// fixture\n');
  write(kit,'src/planet-v1/index.ts',"export function generateCreatureGenome(){return {version:'original-fixture'};}\n");
  write(kit,'package.json',JSON.stringify({name:'creature-kit',version:'0.2.0',type:'module',license:'UNLICENSED',peerDependencies:{three:alias},devDependencies:{typescript:'5.9.3'},exports:{'./planet':{types:'./dist/planet-v1/index.d.ts',default:'./dist/planet-v1/index.js'}}}));
  for(const p of ['tsconfig.json','tsconfig.build.json'])write(kit,p,'{}\n');
  for(const p of ['README.md','PROVENANCE.md'])write(kit,p,'fixture provenance\n');
  write(kit,'.gitignore','node_modules/\ndist/\n');
  write(kit,'node_modules/three/package.json',JSON.stringify(peer));
  write(kit,'node_modules/typescript/package.json','{"version":"5.9.3"}');
  write(kit,'node_modules/typescript/lib/typescript.js','module.exports=require('+JSON.stringify(realTs)+');');
  // Controlled compiler double exercises emit failure/staleness/malformed
  // output. It never runs or replaces a real kit checkout/compiler.
  write(kit,'node_modules/typescript/bin/tsc',`const fs=require('fs'),path=require('path');
    if(process.env.KIT_BUILD_FIXTURE==='failed')process.exit(7);
    if(process.env.KIT_BUILD_FIXTURE==='stale')process.exit(0);
    const out=process.argv[process.argv.indexOf('--outDir')+1];
    for(const f of fs.readdirSync('src',{recursive:true}).filter(f=>f.endsWith('.ts'))){const target=path.join(out,f.slice(0,-3));fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target+'.js',process.env.KIT_BUILD_FIXTURE==='malformed'?'const = ;':fs.readFileSync(path.join('src',f)));fs.writeFileSync(target+'.d.ts','export declare const placeholder: number;');}
  `);
  git(kit,'init');commit(kit);
  const clean=()=>{if(dirname(temporary)!==resolve(tmpdir())||!basename(temporary).startsWith('kit-package-test-'))throw new Error('unsafe fixture cleanup');rmSync(temporary,{recursive:true,force:true});};
  return {repo,kit,clean};
}
function snapshot(root){const h=createHash('sha256');for(const d of readdirSync(root,{recursive:true,withFileTypes:true}).filter(d=>d.isFile()).sort((a,b)=>join(a.parentPath,a.name).localeCompare(join(b.parentPath,b.name)))){const p=join(d.parentPath,d.name);h.update(p.slice(root.length));h.update(readFileSync(p));}return h.digest('hex');}
function enableLab(f){
  const pkg=JSON.parse(readFileSync(join(f.kit,'package.json'),'utf8'));pkg.version='0.3.0';pkg.devDependencies.vite='7.3.6';write(f.kit,'package.json',JSON.stringify(pkg));
  for(const p of ['planet-skin.html','creature-lab.html','vite.config.mjs','src/planet-main.ts'])write(f.kit,`apps/creature-lab/${p}`,'export const fixtureVersion=1;\n');
  write(f.kit,'node_modules/vite/package.json','{"version":"7.3.6"}');
  write(f.kit,'node_modules/vite/bin/vite.js',`const fs=require('fs'),path=require('path'),mode=process.env.KIT_LAB_FIXTURE;
    if(mode==='failed')process.exit(7);if(mode==='stale')process.exit(0);
    if(mode==='untracked-during')fs.writeFileSync('apps/creature-lab/src/new-during-build.ts','export const late=1;\\n');
    const out=process.argv[process.argv.indexOf('--outDir')+1];fs.mkdirSync(path.join(out,'assets'),{recursive:true});
    for(const p of ['planet-skin.html','creature-lab.html'])fs.writeFileSync(path.join(out,p),'<html>'+String.fromCharCode(13,13,10)+'<script type="module" src="./assets/lab.js"></script></html>');
    if(mode!=='missingasset')fs.writeFileSync(path.join(out,'assets/lab.js'),mode==='malformed'?'const = ;':fs.readFileSync('apps/creature-lab/src/planet-main.ts'));
  `);
  commit(f.kit);
}

test('Kit 0.7 primary Composer entry is required and recorded without losing archived entries',()=>{
  const f=fixture();try{
    enableLab(f);
    const pkg=JSON.parse(readFileSync(join(f.kit,'package.json'),'utf8'));pkg.version='0.7.0';write(f.kit,'package.json',JSON.stringify(pkg));commit(f.kit);
    const before=snapshot(f.repo);
    assert.throws(()=>writeVendor(f.repo,f.kit),/missing committed Kit Lab source apps\/creature-lab\/index\.html/);assert.equal(snapshot(f.repo),before);
    write(f.kit,'apps/creature-lab/index.html','export const fixturePrimary=1;\n');commit(f.kit);
    assert.throws(()=>writeVendor(f.repo,f.kit),/missing fresh Kit Lab entry index\.html/);assert.equal(snapshot(f.repo),before);
    const builder=join(f.kit,'node_modules/vite/bin/vite.js');
    writeFileSync(builder,readFileSync(builder,'utf8').replace("['planet-skin.html','creature-lab.html']","['index.html','planet-skin.html','creature-lab.html']").replace("'<html>'+","'<html><a href=\"./\">Animal Lab</a>'+"));
    writeVendor(f.repo,f.kit);
    const receipt=JSON.parse(readFileSync(join(f.repo,'vendor/creature-kit/LAB.json'),'utf8'));
    assert.equal(receipt.entry,'index.html');
    for(const p of ['index.html','planet-skin.html','creature-lab.html'])assert.ok(receipt.files.some(row=>row.path===p));
    assert.deepEqual(vendorDrift(f.repo,f.kit),[]);
  }finally{f.clean();}
});

test('Kit 0.3 standalone Lab updates with the runtime release and fails closed on missing/dirty/failed/stale/malformed app input',()=>{
  for(const failure of ['missing','dirty','failed','stale','missingasset','malformed','outdated']){
    const f=fixture();try{
      enableLab(f);writeVendor(f.repo,f.kit);assert.deepEqual(vendorDrift(f.repo,f.kit),[]);const before=snapshot(f.repo);
      assert.equal(JSON.parse(readFileSync(join(f.repo,'vendor/creature-kit/LAB.json'))).kit.commit,git(f.kit,'rev-parse','HEAD'));
      if(failure==='missing'){git(f.kit,'rm','apps/creature-lab/planet-skin.html');commit(f.kit);}
      if(failure==='dirty')write(f.kit,'apps/creature-lab/src/planet-main.ts','export const dirty=1;\n');
      if(failure==='outdated'){const pkg=JSON.parse(readFileSync(join(f.kit,'package.json')));pkg.version='0.2.9';write(f.kit,'package.json',JSON.stringify(pkg));commit(f.kit);}
      process.env.KIT_LAB_FIXTURE=failure;
      assert.throws(()=>writeVendor(f.repo,f.kit),undefined,failure);assert.equal(snapshot(f.repo),before,`${failure}: package/Lab update changed Atlas`);
    }finally{delete process.env.KIT_LAB_FIXTURE;f.clean();}
  }
  const f=fixture();try{
    enableLab(f);writeVendor(f.repo,f.kit);const before=readFileSync(join(f.repo,'public/animal-lab/assets/lab.js'),'utf8');
    write(f.kit,'apps/creature-lab/src/planet-main.ts','export const fixtureVersion=2;\n');commit(f.kit);writeVendor(f.repo,f.kit);
    assert.notEqual(readFileSync(join(f.repo,'public/animal-lab/assets/lab.js'),'utf8'),before);assert.deepEqual(vendorDrift(f.repo,f.kit),[]);
    write(f.repo,'public/animal-lab/assets/lab.js','export const drift=1;');assert.ok(vendorDrift(f.repo).some(row=>row.includes('animal-lab/assets/lab.js: artifact hash drift')));
  }finally{f.clean();}
});
test('Kit Lab update rejects hidden untracked app sources before and during the build',()=>{
  for(const stage of ['before','during']){
    const f=fixture();try{
      enableLab(f);writeVendor(f.repo,f.kit);const before=snapshot(f.repo);
      git(f.kit,'config','status.showUntrackedFiles','no');
      if(stage==='before')write(f.kit,'apps/creature-lab/src/new-before-build.ts','export const early=1;\\n');
      else process.env.KIT_LAB_FIXTURE='untracked-during';
      assert.throws(()=>writeVendor(f.repo,f.kit),stage==='before'
        ?/Kit Lab sources must be committed before updating/
        :/Kit Lab sources changed during build; retry from committed source/,
      `${stage}: Git's hidden-untracked preference cannot bypass the provenance guard`);
      assert.equal(snapshot(f.repo),before,`${stage}: rejected update preserves every Atlas byte`);
    }finally{delete process.env.KIT_LAB_FIXTURE;f.clean();}
  }
});
test('one committed kit update changes the actual factory consumed through the built package seam',()=>{
  const f=fixture();try{
    writeVendor(f.repo,f.kit);assert.deepEqual(vendorDrift(f.repo,f.kit),[]);
    const consumed=()=>execFileSync(process.execPath,['--input-type=module','-e',"import {generateCreatureGenome} from './src/creature-model.ts';console.log(generateCreatureGenome().version);"],{cwd:f.repo,encoding:'utf8'}).trim();
    assert.equal(consumed(),'original-fixture');
    const pkg=JSON.parse(readFileSync(join(f.kit,'package.json'),'utf8'));pkg.version='0.2.1';write(f.kit,'package.json',JSON.stringify(pkg));
    write(f.kit,'src/planet-v1/index.ts',"export function generateCreatureGenome(){return {version:'upgraded-fixture'};}\n");commit(f.kit);
    assert.ok(vendorDrift(f.repo,f.kit).length>0,'latest checkout change must be visible before update');
    writeVendor(f.repo,f.kit);assert.equal(consumed(),'upgraded-fixture');assert.deepEqual(vendorDrift(f.repo,f.kit),[]);
  }finally{f.clean();}
});
test('missing, dirty, failed, stale and malformed inputs preserve every current Atlas byte',()=>{
  for(const failure of ['missing','dirty','failed','stale','malformed']){
    const f=fixture();try{
      writeVendor(f.repo,f.kit);const before=snapshot(f.repo);
      if(failure==='missing'){git(f.kit,'rm',VENDORED_PATHS.at(-1));commit(f.kit);}
      if(failure==='dirty')write(f.kit,'src/planet-v1/index.ts','export const uncommitted=1;\n');
      if(failure==='stale')write(f.kit,'dist/planet-v1/index.js',"export const stale='must-not-be-used';\n");
      process.env.KIT_BUILD_FIXTURE=failure;
      assert.throws(()=>writeVendor(f.repo,f.kit),undefined,failure);
      assert.equal(snapshot(f.repo),before,`${failure}: update partially changed Atlas`);
    }finally{delete process.env.KIT_BUILD_FIXTURE;f.clean();}
  }
});
test('a filesystem failure during commit restores prior files and removes new staged outputs',()=>{
  const f=fixture();try{
    write(f.repo,'owned.txt','original bytes\n');
    write(f.repo,'blocked','preserved blocker\n');
    assert.throws(()=>applyKitUpdate(f.repo,[
      {path:'owned.txt',text:'partial update\n'},
      {path:'new-owned.txt',text:'new output\n'},
      {path:'blocked/child.txt',text:'cannot commit\n'},
    ]),'a mid-commit filesystem failure is surfaced');
    assert.equal(readFileSync(join(f.repo,'owned.txt'),'utf8'),'original bytes\n',
      'every prior owned file is restored after a later write fails');
    assert.equal(existsSync(join(f.repo,'new-owned.txt')),false,
      'new owned outputs are removed during rollback');
    assert.equal(readFileSync(join(f.repo,'blocked'),'utf8'),'preserved blocker\n',
      'rollback does not overwrite unrelated filesystem entries');
  }finally{f.clean();}
});
test('artifact edits and peer-version mismatch are detected rather than hidden by a new pin',()=>{
  const f=fixture();try{
    writeVendor(f.repo,f.kit);write(f.repo,'vendor/creature-kit/package/dist/planet-v1/index.js','export const drift=1;\n');
    assert.ok(vendorDrift(f.repo).some(row=>row.includes('artifact hash drift')));
    writeVendor(f.repo,f.kit);const before=snapshot(f.repo);
    const pkg=JSON.parse(readFileSync(join(f.kit,'package.json'),'utf8'));pkg.peerDependencies.three='npm:super-three@0.999.0';write(f.kit,'package.json',JSON.stringify(pkg));commit(f.kit);
    assert.throws(()=>writeVendor(f.repo,f.kit),/peer Three/);assert.equal(snapshot(f.repo),before);
  }finally{f.clean();}
});

test('offline package drift requires the core committed source identity rows',()=>{
  const f=fixture();try{
    writeVendor(f.repo,f.kit);
    const manifestPath=join(f.repo,'vendor/creature-kit/PACKAGE.json');
    const manifest=JSON.parse(readFileSync(manifestPath,'utf8'));
    assert.ok(manifest.sources.some(row=>row.path==='src/planet-v1/index.ts'));
    manifest.sources=manifest.sources.filter(row=>row.path!=='src/planet-v1/index.ts');
    writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
    const rows=vendorDrift(f.repo);
    assert.ok(rows.some(row=>row.includes('src/planet-v1/index.ts')&&row.includes('source provenance')),
      'offline drift must reject a package receipt that omits the entry source identity');
  }finally{f.clean();}
});

test('package source receipts reject malformed, unsafe and case-colliding rows without throwing',()=>{
  const f=fixture();try{
    writeVendor(f.repo,f.kit);
    const manifestPath=join(f.repo,'vendor/creature-kit/PACKAGE.json');
    const original=JSON.parse(readFileSync(manifestPath,'utf8'));
    const first=original.sources.find(row=>row.path==='package.json');
    const cases=[
      ['missing source list',undefined,/source provenance missing/],
      ['non-array source list',{},/source provenance missing/],
      ['empty source list',[],/source provenance missing/],
      ['null source row',[null],/source provenance row malformed/],
      ['non-record source row',[...original.sources,'source'],/source provenance row malformed/],
      ['malformed hash',[...original.sources,{...first,sha256:'g'.repeat(64)}],/source provenance row malformed/],
      ['unsafe path',[...original.sources,{...first,path:'../outside.ts'}],/source provenance row malformed/],
      ['duplicate path',[...original.sources,{...first}],/source provenance duplicate or case-colliding path/],
      ['case-colliding path',[...original.sources,{...first,path:'PACKAGE.JSON'}],/source provenance duplicate or case-colliding path/],
    ];
    for(const [name,sources,expected] of cases){
      const manifest={...original};
      if(sources===undefined)delete manifest.sources;else manifest.sources=sources;
      writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
      let rows;
      assert.doesNotThrow(()=>{rows=kitPackageDrift(f.repo,f.kit);},name);
      assert.ok(rows.some(row=>expected.test(row)),`${name}: ${rows.join('; ')}`);
    }
  }finally{f.clean();}
});

test('offline package drift rejects malformed, unsafe and case-colliding artifact rows without throwing',()=>{
  const f=fixture();try{
    writeVendor(f.repo,f.kit);
    const manifestPath=join(f.repo,'vendor/creature-kit/PACKAGE.json');
    const original=JSON.parse(readFileSync(manifestPath,'utf8'));
    const first=original.files[0];
    const caseVariant=first.path===first.path.toLowerCase()?first.path.toUpperCase():first.path.toLowerCase();
    const cases=[
      ['missing artifact list',undefined,/artifact provenance missing or malformed/],
      ['non-array artifact list',{},/artifact provenance missing or malformed/],
      ['empty artifact list',[],/artifact provenance missing or malformed/],
      ['null artifact row',[null],/artifact receipt row malformed/],
      ['malformed hash',[{...first,sha256:'g'.repeat(64)}],/artifact receipt row malformed/],
      ['unsafe path',[{...first,path:'../outside.txt'}],/artifact receipt row malformed/],
      ['duplicate path',[first,{...first}],/artifact receipt duplicate or case-colliding path/],
      ['case-colliding path',[first,{...first,path:caseVariant}],/artifact receipt duplicate or case-colliding path/],
    ];
    for(const [name,files,expected] of cases){
      const value={...original};
      if(files===undefined)delete value.files;else value.files=files;
      writeFileSync(manifestPath,JSON.stringify(value,null,2)+'\n');
      let rows;
      assert.doesNotThrow(()=>{rows=kitPackageDrift(f.repo);},name);
      assert.ok(rows.some(row=>expected.test(row)),`${name}: ${rows.join('; ')}`);
    }
  }finally{f.clean();}
});

function offlineLabFixture(version,entries){
  const repo=resolve(mkdtempSync(join(tmpdir(),'kit-lab-ledger-test-')));
  const kit={name:'creature-kit',version,commit:'1'.repeat(40),license:'UNLICENSED'};
  const sourcePaths=['apps/creature-lab/vite.config.mjs','apps/creature-lab/src/planet-main.ts',...entries.map(entry=>`apps/creature-lab/${entry}`)];
  const receipt={schema:'creature-kit-lab-1',kit,entry:entries.includes('index.html')?'index.html':entries[0],
    sources:sourcePaths.map(path=>({path,sha256:'a'.repeat(64)})),files:[]};
  for(const path of [...entries,'assets/lab.js']){
    const text=path.endsWith('.html')?'<html><script type="module" src="./assets/lab.js"></script></html>\n':'export const fixture=1;\n';
    write(repo,`public/animal-lab/${path}`,text);
    receipt.files.push({path,sha256:createHash('sha256').update(text).digest('hex')});
  }
  write(repo,'vendor/creature-kit/PACKAGE.json',JSON.stringify({kit}));
  write(repo,'vendor/creature-kit/package/package.json',JSON.stringify(kit));
  const save=value=>write(repo,'vendor/creature-kit/LAB.json',JSON.stringify(value));save(receipt);
  const clean=()=>{if(dirname(repo)!==resolve(tmpdir())||!basename(repo).startsWith('kit-lab-ledger-test-'))throw new Error('unsafe ledger fixture cleanup');rmSync(repo,{recursive:true,force:true});};
  return {repo,receipt,save,clean};
}

test('offline Lab source provenance validates version-required entries without a source checkout',()=>{
  const versions=[
    ['0.2.9',[]],
    ['0.3.0',['planet-skin.html','creature-lab.html']],
    ['0.7.0',['planet-skin.html','creature-lab.html','index.html']],
    ['0.9.0',['planet-skin.html','creature-lab.html','index.html','benchmark.html']],
    ['1.0.0',['planet-skin.html','creature-lab.html','index.html','benchmark.html']],
  ];
  for(const [version,entries] of versions){
    const f=offlineLabFixture(version,entries);try{
      assert.equal(existsSync(join(f.repo,'apps/creature-lab')),false);
      assert.deepEqual(kitLabDrift(f.repo),[],`${version}: valid ledger needs no source checkout`);
      for(const source of f.receipt.sources){
        f.save({...f.receipt,sources:f.receipt.sources.filter(row=>row!==source)});
        assert.deepEqual(kitLabDrift(f.repo),[`Kit Lab source provenance missing required path ${source.path}`],`${version}: ${source.path}`);
      }
    }finally{f.clean();}
  }
});

test('offline Lab source provenance rejects missing, empty, malformed, unsafe and duplicate rows',()=>{
  const f=offlineLabFixture('0.9.0',['planet-skin.html','creature-lab.html','index.html','benchmark.html']);try{
    const first=f.receipt.sources[0],valid=f.receipt.sources;
    const cases=[
      ['missing',undefined,'source provenance missing'],
      ['null',null,'source provenance missing'],
      ['non-array',{},'source provenance missing'],
      ['empty',[],'source provenance missing'],
      ['null row',[...valid,null],'source provenance row malformed'],
      ['non-record row',[...valid,'source'],'source provenance row malformed'],
      ['missing hash',[...valid,{path:'apps/creature-lab/src/extra.ts'}],'source provenance row malformed'],
      ['short hash',[...valid,{...first,path:'apps/creature-lab/src/extra.ts',sha256:'a'.repeat(63)}],'source provenance row malformed'],
      ['newline hash',[...valid,{...first,path:'apps/creature-lab/src/extra.ts',sha256:'a'.repeat(64)+'\n'}],'source provenance row malformed'],
      ['uppercase hash',[...valid,{...first,path:'apps/creature-lab/src/extra.ts',sha256:'A'.repeat(64)}],'source provenance row malformed'],
      ['non-hex hash',[...valid,{...first,path:'apps/creature-lab/src/extra.ts',sha256:'g'.repeat(64)}],'source provenance row malformed'],
      ['non-string hash',[...valid,{...first,path:'apps/creature-lab/src/extra.ts',sha256:['a'.repeat(64)]}],'source provenance row malformed'],
      ['non-string path',[...valid,{...first,path:42}],'source provenance row malformed'],
      ...['src/extra.ts','apps/creature-lab-other/extra.ts','/apps/creature-lab/extra.ts','apps/creature-lab/../extra.ts','apps/creature-lab/./extra.ts','apps/creature-lab//extra.ts','apps/creature-lab/extra.ts/','apps/creature-lab/extra:stream','apps/creature-lab/extra\\file.ts','apps/creature-lab/extra\0.ts'].map(path=>[path,[...valid,{...first,path}],'source provenance row malformed']),
      ['duplicate',[...valid,{...first}],`source provenance duplicate path ${first.path}`],
    ];
    for(const [name,sources,message] of cases){
      f.save({...f.receipt,sources});
      assert.ok(kitLabDrift(f.repo).some(row=>row.includes(message)),name);
    }
  }finally{f.clean();}
});

test('Creature Kit CLI identifies a missing source checkout when local delivery drift fails',()=>{
  const f=fixture();try{
    enableLab(f);writeVendor(f.repo,f.kit);
    write(f.repo,'public/animal-lab/assets/lab.js','export const localDrift=1;\n');
    mkdirSync(join(f.repo,'scripts'),{recursive:true});
    for(const name of ['sync-creature-kit.mjs','creature-kit-package.mjs','creature-kit-lab.mjs','unique-json.mjs'])
      copyFileSync(join(ROOT,'scripts',name),join(f.repo,'scripts',name));
    const checkout=join(dirname(f.repo),'creature-kit');
    assert.equal(existsSync(checkout),false,'the fixture has no default sibling Kit checkout');
    const result=spawnSync(process.execPath,[join(f.repo,'scripts/sync-creature-kit.mjs')],{
      cwd:f.repo,env:{...process.env,CREATURE_KIT_DIR:''},encoding:'utf8',
    });
    assert.ifError(result.error);
    assert.equal(result.status,1,'the changed public delivery still fails its receipt check');
    assert.match(result.stderr,/creature-kit vendor drift \(/,'offline artifact drift remains visible');
    assert.ok(result.stderr.includes(`Kit source checkout unavailable at ${checkout}; source comparison was skipped`),
      'failure feedback distinguishes absent authoring checkout from local receipt drift');
  }finally{f.clean();}
});

test('legacy pre-0.3 packages keep the offline no-Lab-receipt exemption',()=>{
  const f=offlineLabFixture('0.2.9',[]);try{
    rmSync(join(f.repo,'vendor/creature-kit/LAB.json'));
    assert.deepEqual(kitLabDrift(f.repo),[]);
    write(f.repo,'vendor/creature-kit/package/package.json',JSON.stringify({...f.receipt.kit,version:'0.3.0'}));
    assert.deepEqual(kitLabDrift(f.repo),['standalone Kit Lab receipt missing']);
  }finally{f.clean();}
});
