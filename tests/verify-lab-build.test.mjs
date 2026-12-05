import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp, mkdir, readFile, rm, symlink, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {creatureKitReceiptIdentity} from '../scripts/creature-kit-receipt-identity.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const shipLabRoot=path.resolve(root,'..','ship-lab');
const spaceshipFiles=[
  {source:'Assets/spaceship/v1/spacecraft-kit.glb',built:'assets/spaceship/spacecraft-kit.glb'},
  {source:'public/assets/spaceship/spacecraft-kit.glb.asset.json',built:'assets/spaceship/spacecraft-kit.glb.asset.json'},
  {source:'Assets/spaceship/v1/spacecraft-kit.modules.json',built:'assets/spaceship/spacecraft-kit.modules.json'},
];
const animalLabReceipt=JSON.parse(await readFile(path.join(root,'vendor/creature-kit/LAB.json'),'utf8'));
const animalLabVendorReceipt=JSON.parse(await readFile(path.join(root,'vendor/creature-kit/VENDOR.json'),'utf8'));
const animalLabPackageReceipt=JSON.parse(await readFile(path.join(root,'vendor/creature-kit/PACKAGE.json'),'utf8'));
const runInventory=()=>{
  const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(run.status,0,run.stdout||run.stderr);
  return JSON.parse(run.stdout);
};
const verify=(directory,profile)=>spawnSync(process.execPath,[
  'scripts/verify-lab-build.mjs',...(profile?['--profile',profile]:[]),'--directory',directory,
],{cwd:root,encoding:'utf8'});
const builtPath=row=>row.deliveryKind==='receipt-listed-public'?row.localSourcePath.replace(/^public\//,''):row.localSourcePath;
const dependencyFiles=['lab-entry.js','lab-preload.js','lab-style.css'];
const shipSourceInputs=['ship-lab.html','spaceship-lab.html','vite.ship-lab.config.ts','src/ship-lab.ts','src/spaceship-lab.ts'];
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
const pageHtml=page=>{
  const prefix=path.posix.dirname(page)==='.'?'/assets/':`${path.posix.relative(path.posix.dirname(page),'assets')}/`;
  return `<!doctype html><html><head>
    <!-- <script type="module" src="/assets/comment-only.js"></script> -->
    <script type="module" crossorigin src="${prefix}lab-entry.js?rev=1&amp;mode=fixture#entry"></script>
    <link rel="modulepreload" crossorigin href="${prefix}lab-preload.js">
    <link rel="stylesheet" href="${prefix}lab-style.css">
    <link rel="stylesheet" href="https://example.invalid/external.css">
  </head><body></body></html>`;
};

test('Animal Lab receipt binds to the vendored source pin and built Creature Kit package',()=>{
  const receipts={labReceipt:animalLabReceipt,vendorReceipt:animalLabVendorReceipt,packageReceipt:animalLabPackageReceipt};
  const identity=creatureKitReceiptIdentity(receipts);
  assert.deepEqual(identity,animalLabReceipt.kit);
  assert.deepEqual(identity,animalLabVendorReceipt.kit);
  assert.deepEqual(identity,animalLabPackageReceipt.kit);
  for(const [receiptKey,field,value] of [
    ['labReceipt','version','0.0.0'],
    ['vendorReceipt','commit','0'.repeat(40)],
    ['packageReceipt','license','UNLICENSED'],
  ]){
    const changed=structuredClone(receipts);
    changed[receiptKey].kit[field]=value;
    assert.throws(()=>creatureKitReceiptIdentity(changed),/kit identity differs/,
      `${receiptKey} ${field} drift must fail the delivery identity check`);
  }
});

test('standalone Ship Lab build verifies its two pages and spacecraft assets independently',async t=>{
  const directory=await mkdtemp(path.join(os.tmpdir(),'atlas-standalone-ship-lab-'));
  t.after(async()=>{
    const resolved=path.resolve(directory),temp=path.resolve(os.tmpdir());
    assert.ok(resolved.startsWith(`${temp}${path.sep}`),'standalone fixture remains under the OS temp directory');
    await rm(resolved,{recursive:true,force:true});
  });
  const pages=['ship-lab.html','spaceship-lab.html'];
  for(const page of pages)await writeFile(path.join(directory,page),pageHtml(page));
  const sourceManifest={format:'universe-atlas-ship-lab-build-source',schemaVersion:1,files:await Promise.all(shipSourceInputs.map(async sourcePath=>({
    path:sourcePath,sha256:sha256(await readFile(path.join(shipLabRoot,...sourcePath.split('/')))),
  })))};
  const sourceManifestPath=path.join(directory,'ship-lab-build-source.json');
  await writeFile(sourceManifestPath,`${JSON.stringify(sourceManifest,null,2)}\n`);
  for(const filename of dependencyFiles){
    const target=path.join(directory,'assets',filename);
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,filename.endsWith('.css')?'/* standalone fixture */':'export const standaloneFixture = true;');
  }
  for(const asset of spaceshipFiles){
    const target=path.join(directory,...asset.built.split('/'));
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,await readFile(path.join(root,...asset.source.split('/'))));
  }

  const complete=verify(directory,'ship-lab-standalone');
  assert.equal(complete.status,0,complete.stdout||complete.stderr);
  const report=JSON.parse(complete.stdout);
  assert.equal(report.profile,'ship-lab-standalone');
  assert.equal(report.ok,true);
  assert.deepEqual(report.rows.map(row=>row.builtPath),pages);
  assert.ok(report.rows.every(row=>row.status==='present'&&row.dependencies.filter(item=>item.status==='present').length===dependencyFiles.length));
  assert.equal(report.assets.length,spaceshipFiles.length);
  assert.ok(report.assets.every(asset=>asset.status==='identical'));
  assert.deepEqual(report.sourceFreshness,{status:'current',files:shipSourceInputs.length,sha256:sha256(await readFile(sourceManifestPath))});
  assert.deepEqual(report.animalLab,[],'standalone verification does not require Atlas Lab Center or Animal Lab outputs');

  const duplicateSourceManifest=JSON.stringify(sourceManifest).replace('"path":"ship-lab.html"','"pa\\u0074h":"spaceship-lab.html","path":"ship-lab.html"');
  assert.notEqual(duplicateSourceManifest,JSON.stringify(sourceManifest));
  await writeFile(sourceManifestPath,duplicateSourceManifest);
  const ambiguousSourceManifest=verify(directory,'ship-lab-standalone');
  assert.equal(ambiguousSourceManifest.status,1,ambiguousSourceManifest.stdout||ambiguousSourceManifest.stderr,
    'a duplicate path member must not be silently resolved by JSON.parse');
  assert.ok(JSON.parse(ambiguousSourceManifest.stdout).errors.some(error=>error.includes('duplicate JSON object key')));
  await writeFile(sourceManifestPath,`${JSON.stringify(sourceManifest,null,2)}\n`);

  const staleManifest=structuredClone(sourceManifest);
  staleManifest.files.find(file=>file.path==='src/ship-lab.ts').sha256='0'.repeat(64);
  await writeFile(sourceManifestPath,`${JSON.stringify(staleManifest,null,2)}\n`);
  const staleBuild=verify(directory,'ship-lab-standalone');
  assert.equal(staleBuild.status,1,staleBuild.stdout||staleBuild.stderr);
  assert.ok(JSON.parse(staleBuild.stdout).errors.some(error=>error.includes('Standalone build is stale for source: src/ship-lab.ts')));
  await writeFile(sourceManifestPath,`${JSON.stringify(sourceManifest,null,2)}\n`);

  await rm(sourceManifestPath);
  const missingSourceManifest=verify(directory,'ship-lab-standalone');
  assert.equal(missingSourceManifest.status,1,missingSourceManifest.stdout||missingSourceManifest.stderr);
  assert.ok(JSON.parse(missingSourceManifest.stdout).errors.some(error=>error.includes('Ship Lab source freshness')));
  await writeFile(sourceManifestPath,`${JSON.stringify(sourceManifest,null,2)}\n`);

  const nestedModule=path.join(directory,'assets','lab-preload.js'),original=await readFile(nestedModule);
  await rm(nestedModule);
  const missingDependency=verify(directory,'ship-lab-standalone');
  assert.equal(missingDependency.status,1,missingDependency.stdout||missingDependency.stderr);
  assert.ok(JSON.parse(missingDependency.stdout).errors.some(error=>error.includes('ship-lab.html')&&error.includes('lab-preload.js')));
  await writeFile(nestedModule,original);

  const missingAsset=path.join(directory,'assets','spaceship','spacecraft-kit.modules.json');
  await rm(missingAsset);
  const incomplete=verify(directory,'ship-lab-standalone');
  assert.equal(incomplete.status,1,incomplete.stdout||incomplete.stderr);
  assert.ok(JSON.parse(incomplete.stdout).errors.some(error=>error.includes('Spacecraft module sidecar')));
});

test('built Lab Center direct HTML dependencies and provenance stay present and identical',async t=>{
  const inventory=runInventory(),directory=await mkdtemp(path.join(os.tmpdir(),'atlas-lab-build-'));
  let outside;
  t.after(async()=>{
    const resolved=path.resolve(directory),temp=path.resolve(os.tmpdir());
    assert.ok(resolved.startsWith(`${temp}${path.sep}`),'temporary fixture remains under the OS temp directory');
    await rm(resolved,{recursive:true,force:true});
    if(outside){
      const outsideResolved=path.resolve(outside);
      assert.ok(outsideResolved.startsWith(`${temp}${path.sep}`),'symlink target fixture remains under the OS temp directory');
      await rm(outsideResolved,{recursive:true,force:true});
    }
  });
  for(const row of inventory.rows){
    if(row.deliveryKind==='external')continue;
    const filename=path.join(directory,...builtPath(row).split('/'));
    await mkdir(path.dirname(filename),{recursive:true});
    await writeFile(filename,pageHtml(builtPath(row)));
  }
  await mkdir(path.join(directory,'assets'),{recursive:true});
  for(const filename of dependencyFiles){
    await writeFile(path.join(directory,'assets',filename),filename.endsWith('.css')?'body { color: white; }':'export const fixture = true;');
  }
  for(const asset of spaceshipFiles){
    const filename=path.join(directory,...asset.built.split('/'));
    await mkdir(path.dirname(filename),{recursive:true});
    await writeFile(filename,await readFile(path.join(root,...asset.source.split('/'))));
  }
  for(const artifact of animalLabReceipt.files){
    const filename=path.join(directory,'animal-lab',...artifact.path.split('/'));
    await mkdir(path.dirname(filename),{recursive:true});
    await writeFile(filename,await readFile(path.join(root,'public/animal-lab',...artifact.path.split('/'))));
  }

  const complete=verify(directory);
  assert.equal(complete.status,0,complete.stdout||complete.stderr);
  const report=JSON.parse(complete.stdout);
  assert.equal(report.ok,true);
  assert.equal(report.rows.length,inventory.rows.filter(row=>row.deliveryKind!=='external').length);
  assert.ok(report.rows.every(row=>row.status==='present'));
  assert.equal(report.assets.length,spaceshipFiles.length);
  assert.ok(report.assets.every(row=>row.status==='identical'&&row.sha256.length===64));
  assert.equal(report.animalLab.length,animalLabReceipt.files.length);
  assert.ok(report.animalLab.every(row=>row.status==='identical'&&row.sha256.length===64));
  assert.deepEqual(report.animalLabKit,animalLabReceipt.kit,'the build report identifies the same kit as the receipt');
  assert.match(report.scope,/recursively checked literal static\/dynamic JavaScript imports/);

  const head=spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'});
  assert.equal(head.status,0,head.stderr);
  const buildInfo={commit:head.stdout.trim(),branch:'fixture',subject:'fixture build',dirty:true,builtAt:new Date(0).toISOString()};
  const duplicateBuildInfo=JSON.stringify(buildInfo).replace(`"commit":"${buildInfo.commit}"`,`"commit":"${'0'.repeat(buildInfo.commit.length)}","commit":"${buildInfo.commit}"`);
  const buildInfoPath=path.join(directory,'build-info.json');
  await writeFile(buildInfoPath,duplicateBuildInfo);
  const ambiguousBuildInfo=verify(directory);
  assert.equal(ambiguousBuildInfo.status,1,ambiguousBuildInfo.stdout||ambiguousBuildInfo.stderr,
    'build commit metadata must have one unambiguous identity field');
  assert.ok(JSON.parse(ambiguousBuildInfo.stdout).errors.some(error=>error.includes('duplicate JSON object key')));
  await rm(buildInfoPath);
  const nested=report.rows.find(row=>row.builtPath==='tests/cloud-comparison.html');
  assert.ok(nested,'fixture includes a nested Vite page');
  assert.deepEqual(nested.dependencies.filter(row=>row.status==='present').map(row=>row.builtPath),dependencyFiles.map(filename=>`assets/${filename}`));
  assert.ok(nested.dependencies.some(row=>row.url.startsWith('../assets/')),'nested references resolve relative to their HTML page');
  assert.ok(nested.dependencies.some(row=>row.status==='external-not-checked'),'external references are explicitly outside verification scope');

  const target=report.rows.find(row=>row.builtPath==='spaceship-lab.html');
  assert.ok(target,'fixture includes an Atlas Vite page');
  const targetFile=path.join(directory,target.builtPath);
  await writeFile(targetFile,'<!doctype html><!-- <script type="module" src="/assets/lab-entry.js"></script> --><script type="module">const example = \'<link rel="stylesheet" href="/assets/not-a-reference.css">\';</script>');
  const noEntry=verify(directory),noEntryReport=JSON.parse(noEntry.stdout);
  assert.equal(noEntry.status,1,noEntry.stdout||noEntry.stderr);
  assert.ok(noEntryReport.errors.some(error=>error.includes(`${target.builtPath}: Missing emitted local module entry`)));
  assert.equal(noEntryReport.rows.find(row=>row.builtPath===target.builtPath).dependencies.length,0,'comment and inline script contents do not create dependencies');
  await writeFile(targetFile,'<!doctype html><script type="module" src="https://example.invalid/external.js"></script>');
  const externalOnly=verify(directory),externalOnlyReport=JSON.parse(externalOnly.stdout);
  assert.equal(externalOnly.status,1,externalOnly.stdout||externalOnly.stderr);
  assert.ok(externalOnlyReport.errors.some(error=>error.includes(`${target.builtPath}: Missing emitted local module entry`)),'an external module does not stand in for an emitted local Vite entry');
  await writeFile(targetFile,pageHtml(target.builtPath));

  const nestedModule=path.join(directory,'assets','nested','chunk.js');
  const deepModule=path.join(directory,'assets','nested','deep','value.js');
  const lazyModule=path.join(directory,'assets','nested','deep','lazy.js');
  await mkdir(path.dirname(deepModule),{recursive:true});
  await writeFile(path.join(directory,'assets','lab-entry.js'),'import "./nested/chunk.js"; export const fixture = true;');
  await writeFile(nestedModule,'export { value } from "./deep/value.js";');
  await writeFile(deepModule,'export const value = 1; export const load = () => import("./lazy.js");');
  await writeFile(lazyModule,'export const lazy = true;');
  const moduleClosure=verify(directory),moduleClosureReport=JSON.parse(moduleClosure.stdout);
  assert.equal(moduleClosure.status,0,moduleClosure.stdout||moduleClosure.stderr);
  const moduleDependencies=moduleClosureReport.rows.find(row=>row.builtPath===target.builtPath).dependencies;
  assert.ok(moduleDependencies.some(row=>row.builtPath==='assets/nested/chunk.js'&&row.kind==='module-import'),
    'the emitted HTML entry static import is included in the build receipt check');
  assert.ok(moduleDependencies.some(row=>row.builtPath==='assets/nested/deep/value.js'&&row.kind==='module-import'),
    're-export dependencies are followed transitively');
  assert.ok(moduleDependencies.some(row=>row.builtPath==='assets/nested/deep/lazy.js'&&row.kind==='module-import'),
    'literal dynamic imports are followed transitively');
  await rm(lazyModule);
  const missingTransitive=verify(directory),missingTransitiveReport=JSON.parse(missingTransitive.stdout);
  assert.equal(missingTransitive.status,1,missingTransitive.stdout||missingTransitive.stderr);
  assert.ok(missingTransitiveReport.errors.some(error=>error.includes('assets/nested/deep/value.js')&&error.includes('./lazy.js')),
    'a missing transitive chunk identifies the importing module and specifier');
  await writeFile(lazyModule,'export const lazy = true;');

  for(const filename of dependencyFiles){
    const assetPath=path.join(directory,'assets',filename),bytes=await readFile(assetPath);
    await rm(assetPath);
    const missingDependency=verify(directory),dependencyReport=JSON.parse(missingDependency.stdout);
    assert.equal(missingDependency.status,1,missingDependency.stdout||missingDependency.stderr);
    const failedPage=dependencyReport.rows.find(row=>row.builtPath===target.builtPath);
    assert.equal(failedPage.status,'invalid-dependencies');
    const reference=failedPage.dependencies.find(row=>row.url.includes(filename));
    assert.equal(reference.status,'missing-or-invalid');
    assert.ok(dependencyReport.errors.some(error=>error.includes(target.builtPath)&&error.includes(JSON.stringify(reference.url))),`missing ${filename} reports both its referring page and URL`);
    await writeFile(assetPath,bytes);
  }

  outside=await mkdtemp(path.join(os.tmpdir(),'atlas-lab-output-outside-'));
  await writeFile(path.join(outside,'outside.js'),'export const outside = true;');
  const escapedAssets=path.join(directory,'assets','escaped');
  await symlink(outside,escapedAssets,process.platform==='win32'?'junction':'dir');
  const escapedUrl='/assets/escaped/outside.js';
  await writeFile(targetFile,`${pageHtml(target.builtPath)}<link rel="modulepreload" href="${escapedUrl}">`);
  const escapedDependency=verify(directory),escapedDependencyReport=JSON.parse(escapedDependency.stdout);
  assert.equal(escapedDependency.status,1,escapedDependency.stdout||escapedDependency.stderr);
  assert.ok(escapedDependencyReport.errors.some(error=>error.includes(target.builtPath)&&error.includes(JSON.stringify(escapedUrl))&&error.includes('Built path escapes output directory')),'a direct dependency reached through a directory symlink cannot escape the output root');
  await writeFile(targetFile,pageHtml(target.builtPath));

  const missingSidecar='assets/spaceship/spacecraft-kit.modules.json';
  await rm(path.join(directory,...missingSidecar.split('/')));
  const missingAsset=verify(directory);
  assert.equal(missingAsset.status,1,missingAsset.stdout||missingAsset.stderr);
  const missingAssetReport=JSON.parse(missingAsset.stdout);
  assert.equal(missingAssetReport.assets.find(row=>row.builtPath===missingSidecar).status,'missing-or-mismatched');
  assert.match(missingAssetReport.errors.join('\n'),/Spacecraft module sidecar/);
  await writeFile(path.join(directory,...missingSidecar.split('/')),await readFile(path.join(root,...spaceshipFiles[2].source.split('/'))));

  const missingAnimalAsset=animalLabReceipt.files[0].path;
  await rm(path.join(directory,'animal-lab',...missingAnimalAsset.split('/')));
  const incompleteAnimalBuild=verify(directory);
  assert.equal(incompleteAnimalBuild.status,1,incompleteAnimalBuild.stdout||incompleteAnimalBuild.stderr);
  const incompleteAnimalReport=JSON.parse(incompleteAnimalBuild.stdout);
  assert.equal(incompleteAnimalReport.animalLab.find(row=>row.path===missingAnimalAsset).status,'missing-or-mismatched');
  assert.ok(incompleteAnimalReport.errors.join('\n').includes(missingAnimalAsset));
  await writeFile(path.join(directory,'animal-lab',...missingAnimalAsset.split('/')),await readFile(path.join(root,'public/animal-lab',...missingAnimalAsset.split('/'))));

  const changedAnimalAsset=animalLabReceipt.files.find(row=>row.path.endsWith('.css')).path;
  await writeFile(path.join(directory,'animal-lab',...changedAnimalAsset.split('/')),'/* different build bytes */');
  const changedAnimalBuild=verify(directory);
  assert.equal(changedAnimalBuild.status,1,changedAnimalBuild.stdout||changedAnimalBuild.stderr);
  assert.ok(JSON.parse(changedAnimalBuild.stdout).errors.join('\n').includes(`Animal Lab build artifact differs from public copy: ${changedAnimalAsset}`));
  await writeFile(path.join(directory,'animal-lab',...changedAnimalAsset.split('/')),await readFile(path.join(root,'public/animal-lab',...changedAnimalAsset.split('/'))));

  const missing=report.rows.find(row=>row.builtPath==='civilization-observation-lab.html');
  assert.ok(missing,'fixture includes the standalone observation review page');
  await rm(path.join(directory,...missing.builtPath.split('/')));
  const incomplete=verify(directory);
  assert.equal(incomplete.status,1,incomplete.stdout||incomplete.stderr);
  const failed=JSON.parse(incomplete.stdout);
  assert.equal(failed.ok,false);
  assert.equal(failed.rows.find(row=>row.builtPath===missing.builtPath).status,'missing');
  assert.match(failed.errors.join('\n'),/Civilization Observation Review/);

  await writeFile(path.join(outside,'index.html'),'must stay outside the build boundary');
  const animalOutput=path.join(directory,'animal-lab');
  await rm(animalOutput,{recursive:true,force:true});
  await symlink(outside,animalOutput,process.platform==='win32'?'junction':'dir');
  const escaped=verify(directory);
  assert.equal(escaped.status,1,escaped.stdout||escaped.stderr);
  const escapedReport=JSON.parse(escaped.stdout);
  assert.ok(escapedReport.errors.some(error=>error.includes('Built path escapes output directory: animal-lab/')),
    'receipt-listed output reached through a directory symlink is rejected without following it outside the build root');
});
