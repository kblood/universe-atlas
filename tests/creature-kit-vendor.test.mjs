// Creature-kit vendoring (docs/creature-kit-consumption.md): the composer files Atlas runs are a sha-pinned copy of
// creature-kit (https://github.com/kblood/creature-kit). This test needs no kit checkout: it fails when a vendored file in Atlas no
// longer matches vendor/creature-kit/VENDOR.json (someone edited kit-owned code inside Atlas), or when the vendored set
// stops covering the composer core. With CREATURE_KIT_DIR set it also checks that kit checkout against the pins.
// Fix a failure by changing the file in creature-kit, committing there, and running:
//   node scripts/sync-creature-kit.mjs --write --kit <creature-kit dir>
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {copyFileSync,existsSync,mkdtempSync,mkdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {VENDOR_SCHEMA, VENDORED_PATHS, readVendor, vendorDrift} from '../scripts/sync-creature-kit.mjs';

// the 12 creature-core modules of tests/creature-core-boundary.test.mjs, plus the exporter, the LOD reducer and the CLI
const MUST_VENDOR = [
  'fauna-coat-fields', 'fauna-coat-vocab', 'fauna-composer-eye-catalogue', 'fauna-composer-eye', 'fauna-composer-face-geometry',
  'fauna-composer-face', 'fauna-composer-individual', 'fauna-composer-mesh', 'fauna-composer-recipe', 'fauna-composer-rig',
  'fauna-composer-species', 'fauna-composer', 'fauna-composer-export', 'fauna-composer-lod',
].map(m => `src/${m}.ts`).concat(['scripts/export-creature.mjs']);

test('creature-kit vendor: VENDOR.json names a kit commit, the MIT licence and covers the composer core', () => {
  const v = readVendor();
  assert.equal(v.schema, VENDOR_SCHEMA);
  assert.equal(v.kit.name, 'creature-kit');
  assert.match(v.kit.commit, /^[0-9a-f]{40}$/);
  assert.equal(v.kit.license, 'MIT', 'creature-kit is public and MIT-licensed (relicensed 2026-12; supersedes owner decision A13)');
  for (const p of MUST_VENDOR) assert.ok(VENDORED_PATHS.includes(p), `${p} must be vendored from the kit`);
  assert.deepEqual(v.files.map(f => f.path), [...VENDORED_PATHS], 'VENDOR.json lists exactly VENDORED_PATHS, in order');
});

test('creature-kit vendor: every vendored Atlas file matches its VENDOR.json sha256', () => {
  const rows = vendorDrift();
  assert.deepEqual(rows, [], `vendored creature-kit files drifted:\n${rows.join('\n')}\n`
    + 'Edit kit-owned files in https://github.com/kblood/creature-kit, commit there, then: node scripts/sync-creature-kit.mjs --write --kit <dir>');
});

test('creature-kit vendor receipt rejects paths outside its declared source set and duplicate rows', () => {
  const root = resolve(mkdtempSync(join(tmpdir(), 'kit-vendor-receipt-')));
  const receiptPath = join(root, 'vendor/creature-kit/VENDOR.json');
  mkdirSync(dirname(receiptPath), {recursive: true});
  const valid = {schema: VENDOR_SCHEMA, files: []};
  try {
    writeFileSync(receiptPath, JSON.stringify({...valid, files: [
      {path: '../../outside.txt', sha256: '0'.repeat(64)},
    ]}));
    assert.throws(() => readVendor(root), /invalid file receipt row/,
      'a malformed receipt must not cause drift checks to read outside the repository');

    const row = {path: VENDORED_PATHS[0], sha256: '0'.repeat(64)};
    writeFileSync(receiptPath, JSON.stringify({...valid, files: [row, row]}));
    assert.throws(() => readVendor(root), /duplicate file receipt path/,
      'a repeated source path must not silently replace an earlier hash');
  } finally {
    if (dirname(root) !== resolve(tmpdir()) || !root.split(/[\\/]/).at(-1)?.startsWith('kit-vendor-receipt-')) {
      throw new Error('unsafe fixture cleanup');
    }
    rmSync(root, {recursive: true, force: true});
  }
});

test('creature-kit vendor: the kit checkout at CREATURE_KIT_DIR matches the pins', {skip: process.env.CREATURE_KIT_DIR ? false : 'CREATURE_KIT_DIR is not set'}, () => {
  const rows = vendorDrift(undefined, process.env.CREATURE_KIT_DIR);
  assert.deepEqual(rows, [], rows.join('\n'));
});


// Copy only the CLI modules so the optional sibling path is predictably absent
// and a failed selection cannot read or mutate the real Atlas checkout.
function withCliFixture(run){
  const temporary=resolve(mkdtempSync(join(tmpdir(),'kit-vendor-cli-'))),repo=join(temporary,'atlas');
  try{
    mkdirSync(join(repo,'scripts'),{recursive:true});
    for(const name of ['sync-creature-kit.mjs','creature-kit-package.mjs','creature-kit-lab.mjs','unique-json.mjs']){
      copyFileSync(fileURLToPath(new URL(`../scripts/${name}`,import.meta.url)),join(repo,'scripts',name));
    }
    run(repo,temporary);
  }finally{
    if(dirname(temporary)!==resolve(tmpdir())||!basename(temporary).startsWith('kit-vendor-cli-'))throw new Error('unsafe fixture cleanup');
    rmSync(temporary,{recursive:true,force:true});
  }
}
function runSync(repo,args=[],envKit=''){
  return spawnSync(process.execPath,[join(repo,'scripts/sync-creature-kit.mjs'),...args],{
    cwd:repo,env:{...process.env,CREATURE_KIT_DIR:envKit},encoding:'utf8',
  });
}

for(const selection of ['--kit','CREATURE_KIT_DIR']){
  for(const kind of ['missing','file']){
    for(const write of [false,true]){
      test(`creature-kit CLI: rejects ${kind} ${selection} before ${write?'writing':'checking'}`,()=>withCliFixture((repo,temporary)=>{
        const path=join(temporary,kind);
        if(kind==='file')writeFileSync(path,'not a directory\n');
        const args=write?['--write']:[];
        if(selection==='--kit')args.push('--kit',path);
        const result=runSync(repo,args,selection==='CREATURE_KIT_DIR'?path:'');
        assert.ifError(result.error);
        assert.equal(result.status,1);
        assert.equal(result.stdout,'');
        const reason=kind==='missing'?'directory does not exist':'path is not a directory';
        assert.equal(result.stderr,`sync-creature-kit: ${selection} ${reason}: ${path}\n`);
        assert.equal(existsSync(join(repo,'vendor')),false,'failed selection must not start the vendor transaction');
      }));
    }
  }
}

test('creature-kit CLI: absent default sibling keeps the offline pin check',()=>withCliFixture((repo,temporary)=>{
  assert.equal(existsSync(join(temporary,'creature-kit')),false);
  const path=VENDORED_PATHS[0],text='offline pinned fixture\n';
  const write=(path,text)=>{const target=join(repo,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text);};
  write(path,text);
  write('vendor/creature-kit/VENDOR.json',JSON.stringify({schema:VENDOR_SCHEMA,kit:{version:'0.2.0',commit:'0'.repeat(40)},files:[{path,sha256:createHash('sha256').update(text).digest('hex')}]}));
  write('vendor/creature-kit/package/package.json',JSON.stringify({version:'0.2.0'}));
  // Intentional incomplete receipts prove the default still runs the offline
  // drift check, including the existing pinned file, without a kit checkout.
  const rows=vendorDrift(repo);
  assert.ok(rows.length>0);
  const result=runSync(repo);
  assert.ifError(result.error);
  assert.equal(result.status,1);
  assert.equal(result.stdout,'');
  assert.equal(result.stderr,`creature-kit vendor drift (${rows.length}):\n  ${rows.join('\n  ')}\n`
    + `Kit source checkout unavailable at ${join(temporary,'creature-kit')}; source comparison was skipped\n`);
}));
