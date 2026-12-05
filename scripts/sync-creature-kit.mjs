#!/usr/bin/env node
// Creature-kit consumption (docs/creature-kit-consumption.md): Atlas holds a sha-pinned VENDORED copy of the creature
// kit's files at their original paths (src/fauna-composer*.ts, src/fauna-coat-*.ts, the export CLI, the composer tests
// and fixtures). vendor/creature-kit/VENDOR.json records the kit commit and the sha256 of every file;
// tests/creature-kit-vendor.test.mjs fails when a vendored file no longer matches it.
//
//   node scripts/sync-creature-kit.mjs [--kit <dir>]            check: Atlas files vs VENDOR.json vs the kit (exit 1 on drift)
//   node scripts/sync-creature-kit.mjs --write [--kit <dir>]    copy the kit's files in and rewrite VENDOR.json
//
// <dir> defaults to $CREATURE_KIT_DIR, else <repo>/../creature-kit. --write refuses a kit whose vendored paths have
// uncommitted changes, so VENDOR.json always names a commit that holds exactly these bytes. Nothing is downloaded and
// node_modules is never touched. sha256 is taken over LF-normalised text, so CRLF and LF checkouts hash the same; a
// written file keeps the line-ending style of the Atlas file it replaces.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {prepareKitPackage,applyKitUpdate,kitPackageDrift} from './creature-kit-package.mjs';
import {prepareKitLab,kitLabDrift} from './creature-kit-lab.mjs';
import {parseUniqueJson} from './unique-json.mjs';

export const VENDOR_SCHEMA = 'creature-kit-vendor-1';
const REPO = resolve(fileURLToPath(new URL('..', import.meta.url)));
export const VENDOR_JSON = 'vendor/creature-kit/VENDOR.json';

/** Repo-relative paths owned by creature-kit. Same path in both repos. Atlas-only composer files (the Creature Lab,
 * fauna-review-*, tests/fauna-composer.test.mjs, tests/fauna-coat-fields.test.mjs with its lineage-B check,
 * tests/creature-core-boundary.test.mjs) are NOT vendored. */
export const VENDORED_PATHS = Object.freeze([
  'assets/briefs/creature-export-quest-3.json',
  'scripts/export-creature.mjs',
  'src/fauna-coat-fields.ts',
  'src/fauna-coat-juvenile.ts',
  'src/fauna-coat-crisp-glsl.ts',
  'src/fauna-coat-vocab.ts',
  'src/fauna-composer-export.ts',
  'src/fauna-composer-eye-catalogue.ts',
  'src/fauna-composer-eye.ts',
  'src/fauna-composer-face-geometry.ts',
  'src/fauna-composer-face.ts',
  'src/fauna-composer-individual.ts',
  'src/fauna-composer-lod.ts',
  'src/fauna-composer-lod-volume.ts',
  'src/fauna-composer-mesh.ts',
  'src/fauna-composer-phenotype.ts',
  'src/fauna-composer-source.ts',
  'src/planet-composer.ts',
  'src/planet-composer-pose.ts',
  'src/planet-composer-measure.ts',
  'src/planet-composer-identity.ts',
  'src/planet-v1/creature-model.ts',
  'src/planet-v1/fauna-appearance.ts',
  'src/planet-v1/caller-contract.ts',
  'src/fauna-composer-recipe.ts',
  'src/fauna-composer-rig.ts',
  'src/fauna-composer-species.ts',
  'src/fauna-composer.ts',
  'src/fauna-composer-preview-lod.ts',
  'src/fauna-composer-instance-batch.ts',
  'src/fauna-composer-palette.ts',
  'src/fauna-composer-palette-uploads.ts',
  'src/fauna-composer-animation.ts',
  'src/fauna-composer-shadows.ts',
  'src/fauna-composer-renderer.ts',
  'src/fauna-composer-merged-batch.ts',
  'src/fauna-composer-storage.ts',
  'src/fauna-composer-gpu-buffers.ts',
  'src/fauna-composer-build-receipt.ts',
  'src/fauna-composer-render-source.ts',
  'src/fauna-planet-composer-policy.ts',
  'tests/fauna-composer-coat.test.mjs',
  'tests/fauna-coat-allocation.bench.mjs',
  'tests/fauna-composer-coat-crisp.test.mjs',
  'tests/fauna-composer-export.test.mjs',
  'tests/fauna-composer-eye-catalogue-geometry.test.mjs',
  'tests/fauna-composer-eye-catalogue.test.mjs',
  'tests/fauna-composer-eyes.test.mjs',
  'tests/fauna-composer-face.test.mjs',
  'tests/fauna-composer-gait.test.mjs',
  'tests/fauna-composer-gloss.test.mjs',
  'tests/fauna-composer-head-geometry.test.mjs',
  'tests/fauna-composer-head-occlusion.test.mjs',
  'tests/fauna-composer-individual.test.mjs',
  'tests/fauna-composer-lod.test.mjs',
  'tests/fauna-composer-lod-constraints.test.mjs',
  'tests/fauna-composer-lod-anatomy.test.mjs',
  'tests/fauna-composer-lod-volume.test.mjs',
  'tests/fauna-composer-lod-attachments.test.mjs',
  'tests/planet-composer-terrain-frame.test.mjs',
  'tests/planet-composer-terrain-reach.test.mjs',
  'tests/fauna-composer-mesh-stability.test.mjs',
  'tests/fauna-composer-recipe-independent.test.mjs',
  'tests/fauna-composer-realism.test.mjs',
  'tests/fauna-composer-trunk-motion.test.mjs',
  'tests/fauna-composer-rig-independent.test.mjs',
  'tests/fauna-composer-skin-anatomy.test.mjs',
  'tests/fauna-composer-skin4-links.test.mjs',
  'tests/fauna-composer-structure-independent.test.mjs',
  'tests/fauna-face-specimens.json',
  'tests/fixtures/composer-baseline-v2.json',
  'tests/fixtures/composer-baseline-v3.json',
  'tests/fixtures/composer-eye-catalogue-links.json',
  'tests/fixtures/composer-skin2-links.json',
  'tests/fixtures/composer-skin3-links.json',
  'tests/fixtures/composer-skin4-links.json',
  'tests/fixtures/composer-skin5-links.json',
  'tests/fixtures/composer-v1-links.json',
  'tests/fixtures/creature-core-exports.json',
  'tests/helpers/composer-head-occlusion.mjs',
  'tests/helpers/composer-lod-anatomy.mjs',
  'tests/helpers/composer-lod-volume.mjs',
  'tests/helpers/composer-lod-attachments.mjs',
  'tests/helpers/planet-composer-terrain-regression.mjs',
  'tests/fixtures/planet-composer-terrain-32e5fe9d.json',
  'tests/fixtures/planet-composer-terrain-reach-eight.json',
  'tests/helpers/planet-core-corpus.mjs',
  'tests/tools/measure-composer-trunk-motion.mjs',
  'tests/fixtures/planet-core-f96a8c1.json',
  // Hardening ported upstream from Atlas (creature-kit docs/ATLAS_UPSTREAM_2026-12.md).
  'src/unique-json.ts',
  'tests/unique-json.test.mjs',
  'tests/fauna-composer-merged.test.mjs',
  'tests/fauna-composer-packed.test.mjs',
  'tests/fauna-composer-renderer.test.mjs',
  'tests/fauna-composer-shared-tier.test.mjs',
  'tests/fauna-composer-temporal.test.mjs',
  'tests/planet-composer-measure-motion.test.mjs',
  'tests/planet-composer-measure-weight-integrity.test.mjs',
  'tests/planet-composer-definition-json.test.mjs',
  'tests/planet-composer-measure.test.mjs',
]);

export const lfText = path => readFileSync(path, 'utf8').replace(/\r+\n/g, '\n');
export const lfSha256 = path => createHash('sha256').update(lfText(path)).digest('hex');
export function readVendor(repo = REPO) {
  const vendor = parseUniqueJson(readFileSync(join(repo, VENDOR_JSON), 'utf8'));
  if (!vendor || typeof vendor !== 'object' || Array.isArray(vendor) || vendor.schema !== VENDOR_SCHEMA) {
    throw new Error(`${VENDOR_JSON}: unsupported or malformed vendor receipt`);
  }
  if (!Array.isArray(vendor.files)) throw new Error(`${VENDOR_JSON}: files must be an array`);
  const paths = new Set();
  for (const row of vendor.files) {
    if (!row || typeof row !== 'object' || Array.isArray(row)
      || typeof row.path !== 'string' || !VENDORED_PATHS.includes(row.path)
      || typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(row.sha256)) {
      throw new Error(`${VENDOR_JSON}: invalid file receipt row`);
    }
    if (paths.has(row.path)) throw new Error(`${VENDOR_JSON}: duplicate file receipt path ${row.path}`);
    paths.add(row.path);
  }
  return vendor;
}

/** Drift rows between VENDOR.json, the Atlas files and (optional) a kit checkout. Empty = in sync. */
export function vendorDrift(repo = REPO, kitDir = null) {
  const vendor = readVendor(repo), rows = [];
  const pinned = new Map(vendor.files.map(f => [f.path, f.sha256]));
  for (const p of VENDORED_PATHS) if (!pinned.has(p)) rows.push(`${p}: in VENDORED_PATHS but not in ${VENDOR_JSON}`);
  for (const p of pinned.keys()) if (!VENDORED_PATHS.includes(p)) rows.push(`${p}: in ${VENDOR_JSON} but not in VENDORED_PATHS`);
  for (const [p, sha] of pinned) {
    const atlas = join(repo, p);
    if (!existsSync(atlas)) rows.push(`${p}: missing in Atlas`);
    else if (lfSha256(atlas) !== sha) rows.push(`${p}: Atlas file differs from VENDOR.json (edited in Atlas? change it in creature-kit and re-sync)`);
    if (kitDir) {
      const kit = join(kitDir, p);
      if (!existsSync(kit)) rows.push(`${p}: missing in the kit at ${kitDir}`);
      else if (lfSha256(kit) !== sha) rows.push(`${p}: the kit file differs from VENDOR.json (kit moved on: run --write)`);
    }
  }
  rows.push(...kitPackageDrift(repo,kitDir));
  rows.push(...kitLabDrift(repo,kitDir));
  return rows;
}

/** Compare the committed Atlas baseline with the current VENDOR receipt, independent of dirty working files. */
export function vendorHeadStatus(repo = REPO) {
  let head;
  try { head=execFileSync('git',['-C',repo,'rev-parse','--verify','HEAD'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim(); }
  catch { return null; }
  const vendor=readVendor(repo),mismatches=[],unavailable=[];
  for(const row of vendor.files){
    try{
      const committed=execFileSync('git',['-C',repo,'show',`HEAD:${row.path}`],{
        encoding:'utf8',maxBuffer:64*1024*1024,
      }).replace(/\r+\n/g,'\n');
      if(createHash('sha256').update(committed).digest('hex')!==row.sha256)mismatches.push(row.path);
    }catch{unavailable.push(row.path);}
  }
  return {head,checked:vendor.files.length,mismatches,unavailable};
}

const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], {encoding: 'utf8'}).trim();

export function writeVendor(repo, kitDir) {
  const dirty = git(kitDir, 'status', '--porcelain', '--', ...VENDORED_PATHS);
  if (dirty) throw new Error(`creature-kit has uncommitted changes in vendored paths; commit them first:\n${dirty}`);
  const commit = git(kitDir, 'rev-parse', 'HEAD');
  const pkg = JSON.parse(readFileSync(join(kitDir, 'package.json'), 'utf8'));
  // Preflight every legacy source as well as the complete built package before
  // changing Atlas. Missing inputs or dirty/failed builds preserve the old pin.
  const prepared=[];
  for(const p of VENDORED_PATHS){
    const src=join(kitDir,p);
    if(!existsSync(src))throw new Error(`${p}: missing in the kit at ${kitDir}`);
    const text=lfText(src);
    let committed;
    try{
      // Do not use git(): its trim() would discard significant file bytes.
      committed=execFileSync('git',['-C',kitDir,'show',`${commit}:${p}`],{
        encoding:'utf8',maxBuffer:Math.max(1024*1024,Buffer.byteLength(text,'utf8')*2+1024),
      }).replace(/\r+\n/g,'\n');
    }catch(cause){throw new Error(`${p}: cannot read committed blob at ${commit}`,{cause});}
    if(text!==committed)throw new Error(`${p}: working bytes differ from captured creature-kit commit ${commit}`);
    prepared.push({path:p,text});
  }
  const packageUpdate=prepareKitPackage(repo,kitDir),builtPackage=packageUpdate.manifest;
  const labUpdate=prepareKitLab(repo,kitDir,builtPackage);
  if(commit!==builtPackage.kit.commit)throw new Error('kit commit changed during update');
  const files = [],writes=[...packageUpdate.writes,...labUpdate.writes];
  for (const p of VENDORED_PATHS) {
    const src = join(kitDir, p), dst = join(repo, p);
    if (!existsSync(src)) throw new Error(`${p}: missing in the kit at ${kitDir}`);
    let text = prepared.find(row=>row.path===p).text;
    if (existsSync(dst) && readFileSync(dst, 'utf8').includes('\r\n')) text = text.replace(/\n/g, '\r\n');
    writes.push({path:p,text});
    files.push({path: p, sha256: createHash('sha256').update(text.replace(/\r\n/g,'\n')).digest('hex')});
  }
  const vendor = {
    schema: VENDOR_SCHEMA,
    kit: {name: pkg.name, version: pkg.version, commit, license: pkg.license},
    note: 'Files owned by creature-kit (https://github.com/kblood/creature-kit), vendored at their original paths. Edit them in the kit, then run node scripts/sync-creature-kit.mjs --write --kit <dir>. sha256 is over LF-normalised text.',
    files,
    builtPackage:{schema:builtPackage.schema,manifest:'vendor/creature-kit/PACKAGE.json',planetEntry:builtPackage.entrypoints.planet.default},
  };
  writes.push({path:VENDOR_JSON,text:`${JSON.stringify(vendor, null, 2)}\n`});
  applyKitUpdate(repo,writes,[...packageUpdate.removes,...labUpdate.removes]);
  return vendor;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const argv=process.argv.slice(2);let kitPath,hasKit=false,write=false;
    for(let i=0;i<argv.length;i++){
      const arg=argv[i];
      if(arg==='--write'){
        if(write)throw Object.assign(new Error('duplicate --write'),{exitCode:64});
        write=true;
      }else if(arg==='--kit'){
        if(hasKit)throw Object.assign(new Error('duplicate --kit'),{exitCode:64});
        const value=argv[++i];
        if(!value||value.startsWith('-'))throw Object.assign(new Error('--kit needs a directory path'),{exitCode:64});
        kitPath=value;hasKit=true;
      }else throw Object.assign(new Error(`unknown or positional argument ${arg}`),{exitCode:64});
    }
    const envKit=process.env.CREATURE_KIT_DIR;
    const selection=hasKit?'--kit':envKit?'CREATURE_KIT_DIR':null;
    const kitDir = resolve(kitPath ?? (envKit || join(REPO, '..', 'creature-kit')));
    // An explicitly selected checkout is required; only the absent default
    // sibling may fall back to checking Atlas' pinned files offline.
    if(selection){
      const info=statSync(kitDir,{throwIfNoEntry:false});
      if(!info)throw new Error(`${selection} directory does not exist: ${kitDir}`);
      if(!info.isDirectory())throw new Error(`${selection} path is not a directory: ${kitDir}`);
    }
    if (write) {
      const v = writeVendor(REPO, kitDir);
      console.log(`synced ${v.files.length} files from creature-kit ${v.kit.version} @ ${v.kit.commit.slice(0, 12)}`);
    }
    const kit = existsSync(kitDir) ? kitDir : null;
    const rows = vendorDrift(REPO, kit);
    const v = readVendor(REPO);
    if (rows.length) {
      console.error(`creature-kit vendor drift (${rows.length}):\n  ${rows.join('\n  ')}`);
      if(!kit)console.error(`Kit source checkout unavailable at ${kitDir}; source comparison was skipped`);
      const baseline=vendorHeadStatus(REPO);
      if(baseline){
        const matched=baseline.checked-baseline.mismatches.length-baseline.unavailable.length;
        console.error(`committed HEAD ${baseline.head.slice(0,12)}: ${matched}/${baseline.checked} VENDOR files match; ${baseline.mismatches.length} pinned mismatches, ${baseline.unavailable.length} unavailable`);
      }
      process.exitCode = 1;
    }
    else console.log(`creature-kit vendor: ${v.files.length} files match VENDOR.json (kit ${v.kit.version} @ ${v.kit.commit.slice(0, 12)})${kit ? `; kit checkout ${kit} matches too` : '; no kit checkout to compare'}`);
  } catch (error) { console.error(`sync-creature-kit: ${error.message}`); process.exitCode = error.exitCode ?? 1; }
}
