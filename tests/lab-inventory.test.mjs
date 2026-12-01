import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync,spawnSync} from 'node:child_process';
import {copyFileSync,mkdtempSync,mkdirSync,readFileSync,rmSync,symlinkSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

function git(cwd,...args){
  return execFileSync('git',['-C',cwd,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
}

// Live-checkout invariants: derived from the files and Git state present at test time, never hard-coded.
function liveCardCount(){
  return (readFileSync(path.join(root,'lab-center.html'),'utf8').match(/<a\b[^>]*\sclass="(?:[^"]*\s)?card(?:\s[^"]*)?"/gi)??[]).length;
}
function changedPathCount(cwd){
  const output=execFileSync('git',['-C',cwd,'status','--porcelain=v1','--untracked-files=all'],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
  return output?output.split(/\r?\n/).filter(Boolean).length:0;
}
function currentBranch(cwd){
  return git(cwd,'branch','--show-current')||null;
}

function runInventory(cwd,...args){
  const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs',...args],{cwd,encoding:'utf8'});
  assert.equal(run.error,undefined,run.error?.message);
  assert.equal(run.status,0,run.stdout||run.stderr);
  return JSON.parse(run.stdout);
}

test('Lab Center category navigation covers each section and local cards resolve to delivery inputs',()=>{
  const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:root,encoding:'utf8'});
  assert.equal(run.error,undefined,run.error?.message);
  assert.equal(run.status,0,run.stdout||run.stderr);
  const report=JSON.parse(run.stdout);
  assert.equal(report.ok,true,report.errors.join('\n'));
  assert.deepEqual(report.navigation.map(row=>row.href),['#worlds','#rendering','#research','#archive']);
  assert.ok(report.navigation.every(row=>row.label.length>0));
  assert.ok(report.rows.length>0);
  assert.ok(report.rows.filter(row=>row.deliveryKind!=='external').every(row=>row.wiringStatus==='wired'));
  const localRows=report.rows.filter(row=>row.deliveryKind!=='external');
  assert.ok(localRows.every(row=>row.localSourceGitRootStatus==='resolved'&&row.localSourceGitRoot===root),
    'the nearest local source Git root identifies the Atlas checkout containing each Lab Center delivery');
  assert.ok(localRows.every(row=>row.repositoryBoundary==='atlas-checkout'),
    'Atlas-owned deliveries are distinguished from nested Git roots and registered gitlinks');
  assert.ok(report.rows.filter(row=>row.deliveryKind==='external').every(row=>row.localSourceGitRoot===null
    &&row.localSourceGitRootStatus==='not-applicable'));
  assert.equal(report.repositoryTopology.localCheckoutCount,1,
    'the topology summary counts distinct resolved Git roots, not Lab Center rows');
  const counts=report.repositoryTopology.observedLabCenterEntryCounts;
  const sumValues=values=>Object.values(values).reduce((total,count)=>total+count,0);
  assert.equal(counts.total,liveCardCount(),'every Lab Center card in the checked-out lab-center.html is inventoried');
  assert.equal(sumValues(counts.byDeliveryKind),counts.total);
  assert.equal(sumValues(counts.byRepositoryBoundary),counts.total);
  assert.equal(sumValues(counts.byDeclaredCardOwner)+counts.withoutDeclaredCardOwner,counts.total,
    'the inventory summarizes observed card storage and wiring separately from canonical project ownership');
  assert.equal(counts.withoutDeclaredCardOwner,0);
  assert.equal(counts.byRepositoryBoundary['atlas-checkout']??0,localRows.length);
  assert.equal(counts.byDeliveryKind.external??0,report.rows.filter(row=>row.deliveryKind==='external').length);
  assert.equal(report.rows.find(row=>row.title==='Ship Lab').declaredCardOwner,'atlas',
    'detailed rows preserve the source label shown by the Lab Center card');
  assert.equal(report.repositoryTopology.localCheckouts[0].worktreeCount,1,
    'the topology summary reports registered worktrees separately from Lab Center rows');
  const rootHead=spawnSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).stdout.trim();
  assert.match(rootHead,/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
  const rootChanged=changedPathCount(root), rootBranch=currentBranch(root);
  const rootWorktree={path:root,head:rootHead,branch:rootBranch,detached:rootBranch===null,locked:false,prunable:false,
    workingTreeStatus:rootChanged>0?'dirty':'clean',changedPathCount:rootChanged};
  assert.deepEqual(report.repositoryTopology.localCheckouts[0].worktrees,[rootWorktree],
    'the registered worktree reports the Git status observed at test time, without exposing changed filenames');
  assert.deepEqual(report.repositoryTopology.localCheckouts,[{
    gitRoot:root,
    entryCount:localRows.length,
    entries:localRows.map(({title,declaredCardOwner,deliveryKind,localSourcePath})=>({
      title,declaredCardOwner,deliveryKind,localSourcePath,
    })),
    worktreeCount:1,
    worktrees:[rootWorktree],
  }]);
  assert.equal(report.repositoryTopology.gitlinkIndexStatus,'available');
  assert.deepEqual(report.repositoryTopology.gitlinks,[],'the Atlas index currently records no Git submodules');
  assert.deepEqual(report.repositoryTopology.creatureKitSource,{status:'not-configured',expectedVendoredCommit:'e79709e6b29e5dfd6b71c9b8789104ae6a27bd14'},
    'the inventory reports that no Creature Kit source checkout was explicitly inspected');
  assert.deepEqual(report.repositoryTopology.externalEntries,
    report.rows.filter(row=>row.deliveryKind==='external').map(({title,href})=>({title,href})));
  const standalone=report.repositoryTopology.standaloneWorkspaceSiblings.find(project=>project.title==='Ship Lab');
  assert.ok(standalone,'configured independent sibling projects remain visible when the local checkout is absent');
  assert.deepEqual(standalone.atlasDeliveryEntries,[
    {title:'Ship Lab',deliveryKind:'atlas-vite-input',localSourcePath:'ship-lab.html',repositoryBoundary:'atlas-checkout'},
    {title:'SpaceshipLab',deliveryKind:'atlas-vite-input',localSourcePath:'spaceship-lab.html',repositoryBoundary:'atlas-checkout'},
  ],'the standalone checkout is kept distinct from the two Atlas delivery paths');
  assert.ok(['resolved-independent-git-root','missing','not-independent-git-root','not-immediate-sibling','unavailable'].includes(standalone.status));
  assert.deepEqual(report.repositoryTopology.unavailableLocalEntries,[]);
  assert.match(report.repositoryTopology.scope,/not canonical lab ownership/);
  assert.match(report.scope,/not canonical lab ownership/,
    'a source checkout root must not be presented as the canonical owner of a bundled Lab');
});

test('Lab inventory summary distinguishes Atlas checkout entries, submodules and external labs',()=>{
  const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:root,encoding:'utf8'});
  assert.equal(run.error,undefined,run.error?.message);
  assert.equal(run.status,0,run.stdout||run.stderr);
  const summary=JSON.parse(run.stdout);
  assert.equal(summary.ok,true);
  assert.equal(summary.labCenterEntries,liveCardCount());
  assert.equal(Object.values(summary.declaredCardOwners.byLabel).reduce((total,count)=>total+count,0)+summary.declaredCardOwners.unlabelled,
    summary.labCenterEntries,'compact output reports card metadata separately from physical source locations');
  assert.equal(summary.declaredCardOwners.unlabelled,0);
  const locations=summary.sourceLocations;
  assert.equal(locations.atlasCheckout+locations.gitlinkSubmodules+locations.nestedRepositoriesNotGitlinked
    +locations.nestedGitRootsUnverified+locations.external,summary.labCenterEntries,
  'physical source locations partition the Lab Center cards');
  assert.equal(locations.localEntriesWithoutGitRoot,0);
  assert.deepEqual(summary.atlasGitlinks,{status:'available',count:0,paths:[]});
  assert.equal(summary.localCheckouts.length,1);
  assert.equal(summary.localCheckouts[0].labCenterEntryCount,summary.sourceLocations.atlasCheckout);
  assert.equal(summary.localCheckouts[0].entries.length,summary.sourceLocations.atlasCheckout,
    'summary names the Lab Center source paths observed inside each checkout');
  assert.ok(summary.localCheckouts[0].entries.some(entry => entry.title === 'SpaceshipLab'
    && entry.localSourcePath === 'spaceship-lab.html'));
  assert.ok(summary.localCheckouts[0].entries.some(entry => entry.title === 'Ship Lab'
    && entry.localSourcePath === 'ship-lab.html' && entry.declaredCardOwner === 'atlas'));
  assert.ok(summary.localCheckouts[0].entries.some(entry => entry.title === 'Animal Population Benchmark'
    && entry.localSourcePath === 'public/animal-lab/benchmark.html' && entry.declaredCardOwner === 'creature-kit'),
  'the per-entry summary joins the card owner label to the physical Atlas-delivered source path');
  assert.deepEqual(summary.externalEntries,[{title:'Civilization Lab',href:'https://github.com/kblood/civilization-lab'}],
    'external project links stay separate from local checkout source paths');
  assert.equal(summary.standaloneWorkspaceSiblings.length,1);
  const sibling=summary.standaloneWorkspaceSiblings[0];
  assert.equal(sibling.title,'Ship Lab');
  assert.equal(sibling.siblingPath,'../ship-lab');
  assert.ok(['resolved-independent-git-root','missing','not-independent-git-root','not-immediate-sibling','unavailable'].includes(sibling.status));
  assert.deepEqual(sibling.atlasDeliveryEntries,[
    {title:'Ship Lab',deliveryKind:'atlas-vite-input',localSourcePath:'ship-lab.html',repositoryBoundary:'atlas-checkout'},
    {title:'SpaceshipLab',deliveryKind:'atlas-vite-input',localSourcePath:'spaceship-lab.html',repositoryBoundary:'atlas-checkout'},
  ],'compact output keeps the independent checkout and Atlas card deliveries visible as distinct facts');
  assert.equal(sibling.worktrees.length,sibling.worktreeCount);
  if(sibling.status==='resolved-independent-git-root'){
    assert.equal(sibling.path,path.resolve(root,'..','ship-lab'));
    assert.equal(typeof sibling.originConfigured,'boolean');
    assert.equal(sibling.worktreeCount,1);
    assert.equal(sibling.worktrees[0].path,sibling.path);
    assert.match(sibling.worktrees[0].head,/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
    const verification=spawnSync(process.execPath,['scripts/verify-ship-lab-snapshot.mjs'],{cwd:root,encoding:'utf8'});
    const detailed=JSON.parse(verification.stdout),files=detailed.copiedFiles.files,byStatus={};
    for(const file of files)byStatus[file.status]=(byStatus[file.status]??0)+1;
    assert.deepEqual(sibling.sourceSnapshot,{
      status:detailed.ok?'matches-recorded-snapshot':'diverged-from-recorded-snapshot',
      copiedFiles:{total:files.length,identical:files.filter(file=>file.status==='identical').length,
        mismatched:files.filter(file=>file.status!=='identical').length},
      byStatus:Object.fromEntries(Object.entries(byStatus).sort(([a],[b])=>a.localeCompare(b))),
      differences:files.filter(file=>file.status!=='identical').map(({path,status})=>({path,status})),
      currentHandoff:{status:detailed.currentAtlasShipLabHandoff.status,
        comparedFileCount:detailed.currentAtlasShipLabHandoff.comparedFileCount,
        byStatus:detailed.currentAtlasShipLabHandoff.byStatus,
        candidates:detailed.currentAtlasShipLabHandoff.candidates,
        unmanifestedSourceFiles:detailed.currentAtlasShipLabHandoff.unmanifestedSourceFiles,
        unmanifestedSourceComparisons:detailed.currentAtlasShipLabHandoff.unmanifestedSourceComparisons},
    },'inventory summarizes the existing byte-level provenance verifier without deciding which checkout is canonical');
  }
  assert.equal(summary.localCheckouts[0].worktrees[0].changedPathCount,changedPathCount(root),
    'summary retains the Git status path count without returning filenames');
  assert.equal(summary.localCheckouts[0].worktrees[0].workingTreeStatus,changedPathCount(root)>0?'dirty':'clean');
  assert.match(summary.localCheckouts[0].worktrees[0].head,/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/,
    'summary exposes the pinned local commit for each source repository worktree');
  assert.equal(typeof summary.localCheckouts[0].worktrees[0].locked,'boolean',
    'summary exposes whether a registered worktree is locked');
  assert.equal(typeof summary.localCheckouts[0].worktrees[0].prunable,'boolean',
    'summary exposes whether Git considers a registered worktree prunable');
  assert.match(summary.scope,/does not establish canonical project ownership/);
  assert.match(summary.scope,/declared card owner labels.*do not prove canonical ownership/,
    'the compact inventory labels its owner counts as descriptive metadata');
  assert.match(summary.scope,/lists candidate paths with SHA-256 values.*No files are copied/,
    'the compact inventory identifies bounded handoff candidates without mutating either checkout');
  assert.match(summary.scope,/non-ignored Git status paths without listing arbitrary filenames or inspecting ignored content/);
  assert.equal('rows' in summary,false,'summary mode stays compact instead of returning the per-entry report');

  const invalid=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary','extra'],{cwd:root,encoding:'utf8'});
  assert.equal(invalid.status,1);
  assert.match(JSON.parse(invalid.stdout).errors[0],/Usage: node scripts\/lab-inventory\.mjs \[--summary\|--brief\]/);
});

test('Lab inventory brief reports repository health without file-level review detail',()=>{
  const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--brief'],{cwd:root,encoding:'utf8'});
  assert.equal(run.error,undefined,run.error?.message);
  assert.equal(run.status,0,run.stdout||run.stderr);
  const report=JSON.parse(run.stdout);
  assert.equal(report.ok,true);
  assert.equal(report.labCenterEntries,liveCardCount());
  assert.equal(report.sourceLocations.localEntriesWithoutGitRoot,0);
  assert.equal(report.sourceLocations.atlasCheckout+report.sourceLocations.gitlinkSubmodules
    +report.sourceLocations.nestedRepositoriesNotGitlinked+report.sourceLocations.nestedGitRootsUnverified
    +report.sourceLocations.external,report.labCenterEntries,'physical source locations partition the Lab Center cards');
  assert.equal(report.atlasCheckouts.length,1);
  assert.equal(report.atlasCheckouts[0].worktreeCount,1);
  assert.equal(report.atlasCheckouts[0].worktrees[0].changedPathCount,changedPathCount(root));
  assert.equal(report.atlasCheckouts[0].worktrees[0].workingTreeStatus,changedPathCount(root)>0?'dirty':'clean');
  assert.equal(report.standaloneSiblings[0].title,'Ship Lab');
  assert.equal('rows' in report,false);
  assert.ok(run.stdout.length<6000,`brief output should stay compact; got ${run.stdout.length} characters`);

  const invalid=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--brief','--summary'],{cwd:root,encoding:'utf8'});
  assert.equal(invalid.status,1);
  assert.match(JSON.parse(invalid.stdout).errors[0],/Usage: node scripts\/lab-inventory\.mjs \[--summary\|--brief\]/);
});

test('Lab inventory brief reports the external checkout matched to its Lab Center link when present',(t)=>{
  const report=runInventory(root,'--brief');
  if(report.externalCheckouts.length===0){
    t.skip('no ../civilization-lab checkout with a matching origin is present beside this repository');
    return;
  }
  assert.equal(report.externalCheckouts[0].title,'Civilization Lab');
});

test('Lab inventory brief reports the Ship Lab handoff when its sibling checkout is present',(t)=>{
  const report=runInventory(root,'--brief');
  const sibling=report.standaloneSiblings[0];
  if(!sibling.sourceSnapshot.currentHandoff){
    t.skip(`../ship-lab handoff comparison needs the sibling checkout (current status: ${sibling.status})`);
    return;
  }
  assert.ok(['review-required','no-transfer-candidates','incomplete'].includes(sibling.sourceSnapshot.currentHandoff.status));
  assert.equal('candidates' in sibling.sourceSnapshot.currentHandoff,false);
});

test('Lab inventory exact counts and dirty state come from a fixture with known values',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-counts-'));
  const fixture=path.join(container,'atlas');
  try{
    mkdirSync(path.join(fixture,'scripts'),{recursive:true});
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a><a href="#research">Research</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="atlas" href="alpha.html"><h3>Alpha</h3></a><a class="card" data-repo-owner="atlas" href="beta.html"><h3>Beta</h3></a></section>
<section id="research"><h2>Research</h2><a class="card" data-repo-owner="civilization-lab" href="https://github.com/kblood/civilization-lab"><h3>Gamma</h3></a></section>`);
    writeFileSync(path.join(fixture,'alpha.html'),'<!doctype html><title>Alpha</title>');
    writeFileSync(path.join(fixture,'beta.html'),'<!doctype html><title>Beta</title>');
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
        alpha: 'alpha.html',
        beta: 'beta.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:'0'.repeat(64)}],
    }));
    git(fixture,'init','--initial-branch=main');
    git(fixture,'config','user.name','Inventory Fixture');
    git(fixture,'config','user.email','inventory-fixture@example.invalid');
    git(fixture,'add','.');
    git(fixture,'commit','-m','counts fixture');

    const full=runInventory(fixture);
    assert.equal(full.ok,true,full.errors.join('\n'));
    assert.deepEqual(full.repositoryTopology.observedLabCenterEntryCounts,{
      total:3,
      byDeliveryKind:{'atlas-vite-input':2,external:1},
      byRepositoryBoundary:{'atlas-checkout':2,'not-applicable':1},
      byDeclaredCardOwner:{atlas:2,'civilization-lab':1},
      withoutDeclaredCardOwner:0,
    });
    const clean=runInventory(fixture,'--summary');
    assert.equal(clean.labCenterEntries,3);
    assert.deepEqual(clean.declaredCardOwners,{byLabel:{atlas:2,'civilization-lab':1},unlabelled:0});
    assert.deepEqual(clean.sourceLocations,{atlasCheckout:2,gitlinkSubmodules:0,nestedRepositoriesNotGitlinked:0,
      nestedGitRootsUnverified:0,external:1,localEntriesWithoutGitRoot:0});
    assert.equal(clean.localCheckouts[0].labCenterEntryCount,2);
    assert.deepEqual(clean.localCheckouts[0].worktrees.map(({workingTreeStatus,changedPathCount})=>({workingTreeStatus,changedPathCount})),
      [{workingTreeStatus:'clean',changedPathCount:0}]);
    assert.deepEqual(clean.externalEntries,[{title:'Gamma',href:'https://github.com/kblood/civilization-lab'}]);

    writeFileSync(path.join(fixture,'alpha.html'),'<!doctype html><title>Alpha edited</title>');
    writeFileSync(path.join(fixture,'scratch-notes.txt'),'untracked path');
    const dirty=runInventory(fixture,'--brief');
    assert.deepEqual(dirty.atlasCheckouts[0].worktrees.map(({workingTreeStatus,changedPathCount})=>({workingTreeStatus,changedPathCount})),
      [{workingTreeStatus:'dirty',changedPathCount:2}],'a modified tracked file and an untracked file are counted as two paths');
    assert.equal(dirty.labCenterEntries,3);
    assert.equal(dirty.sourceLocations.atlasCheckout,2);
    assert.equal(JSON.stringify(dirty).includes('scratch-notes.txt'),false,'brief output never returns changed filenames');
  }finally{rmSync(container,{recursive:true,force:true});}
});

test('an explicitly supplied Creature Kit checkout reports commit match and dirty source state without changing it',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-creature-kit-source-inventory-'));
  const fixture=path.join(container,'atlas'),source=path.join(container,'creature-kit');
  try{
    mkdirSync(path.join(fixture,'scripts'),{recursive:true});
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    mkdirSync(path.join(fixture,'public','animal-lab'),{recursive:true});
    mkdirSync(source);
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    const publicEntry='<!doctype html><title>Animal Lab fixture</title>\n';
    writeFileSync(path.join(fixture,'public','animal-lab','index.html'),publicEntry);
    const entryHash=createHash('sha256').update(publicEntry.replace(/\r\n/g,'\n')).digest('hex');
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:entryHash}],
    }));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="creature-kit" href="animal-lab/index.html"><h3>Animal Lab</h3></a></section>`);
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(source,'index.ts'),'export const creatureKit = true;\n');
    git(source,'init','--initial-branch=main');
    git(source,'config','user.name','Inventory Fixture');
    git(source,'config','user.email','inventory-fixture@example.invalid');
    git(source,'add','.');
    git(source,'commit','-m','creature kit fixture');
    const vendoredCommit=git(source,'rev-parse','HEAD');
    writeFileSync(path.join(fixture,'vendor','creature-kit','VENDOR.json'),JSON.stringify({
      schema:'creature-kit-vendor-1',kit:{name:'creature-kit',version:'test',commit:vendoredCommit},files:[],
    }));

    const matching=runInventory(fixture,'--summary','--creature-kit-source',source);
    assert.deepEqual(matching.creatureKitSource,{status:'matches-vendored-commit',path:source,head:vendoredCommit,
      expectedVendoredCommit:vendoredCommit,headMatchesVendoredCommit:true,workingTreeStatus:'clean',changedPathCount:0});
    assert.equal(matching.warnings.length,0);

    writeFileSync(path.join(source,'local-review.txt'),'uncommitted source change\n');
    const dirtyBefore=git(source,'status','--porcelain=v1','-uall');
    const dirty=runInventory(fixture,'--creature-kit-source',source);
    assert.equal(dirty.repositoryTopology.creatureKitSource.status,'matches-vendored-commit-dirty');
    assert.equal(dirty.repositoryTopology.creatureKitSource.workingTreeStatus,'dirty');
    assert.equal(dirty.repositoryTopology.creatureKitSource.changedPathCount,1);
    assert.equal(dirty.warnings.length,1,'dirty source state is a warning, not an inventory failure');
    assert.equal(git(source,'status','--porcelain=v1','-uall'),dirtyBefore,
      'the read-only inventory leaves the explicitly inspected source checkout untouched');

    git(source,'add','local-review.txt');
    git(source,'commit','-m','advance creature kit fixture');
    const advanced=runInventory(fixture,'--summary','--creature-kit-source',source);
    assert.equal(advanced.creatureKitSource.status,'commit-differs');
    assert.equal(advanced.creatureKitSource.headMatchesVendoredCommit,false);
    assert.equal(advanced.creatureKitSource.expectedVendoredCommit,vendoredCommit);
  }finally{rmSync(container,{recursive:true,force:true});}
});

test('Lab inventory reports a standalone workspace sibling separately from Atlas delivery paths',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-standalone-sibling-'));
  const fixture=path.join(container,'atlas'),sibling=path.join(container,'ship-lab');
  try{
    mkdirSync(path.join(fixture,'scripts'),{recursive:true});
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    mkdirSync(path.join(fixture,'public','animal-lab'),{recursive:true});
    mkdirSync(sibling);
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    copyFileSync(path.join(root,'scripts','verify-ship-lab-snapshot.mjs'),path.join(fixture,'scripts','verify-ship-lab-snapshot.mjs'));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="atlas" href="ship-lab.html"><h3>Ship Lab</h3></a><a class="card" data-repo-owner="atlas" href="spaceship-lab.html"><h3>SpaceshipLab</h3></a></section>`);
    writeFileSync(path.join(fixture,'ship-lab.html'),'<!doctype html><title>Ship Lab</title>');
    writeFileSync(path.join(fixture,'spaceship-lab.html'),'<!doctype html><title>SpaceshipLab</title>');
    const snapshotFiles=['ship-lab.html','spaceship-lab.html'].map(name=>{
      const payload=Buffer.from(readFileSync(path.join(fixture,name)));
      writeFileSync(path.join(sibling,name),payload);
      return {sourcePath:name,path:name,sha256:createHash('sha256').update(payload).digest('hex'),bytes:payload.byteLength};
    });
    writeFileSync(path.join(sibling,'source-snapshot.json'),JSON.stringify({
      format:'ship-lab-source-snapshot',schemaVersion:1,
      source:{localPath:fixture,head:'1'.repeat(40),dirty:false,dirtyEntryCount:0},
      copiedFileCount:snapshotFiles.length,files:snapshotFiles,
    }));
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
        shipLab: 'ship-lab.html',
        spaceshipLab: 'spaceship-lab.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(fixture,'public','animal-lab','index.html'),'<!doctype html>');
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:'0'.repeat(64)}],
    }));
    writeFileSync(path.join(sibling,'README.md'),'Independent Ship Lab checkout.');
    const git=(cwd,args)=>{
      const run=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return run.stdout.trim();
    };
    const init=(cwd,name)=>{
      git(cwd,['init','--initial-branch=main']);
      git(cwd,['config','user.name','Inventory Fixture']);
      git(cwd,['config','user.email','inventory-fixture@example.invalid']);
      git(cwd,['add','.']);
      git(cwd,['commit','-m',`${name} inventory fixture`]);
    };
    init(fixture,'Atlas');init(sibling,'Ship Lab');
    git(sibling,['remote','add','origin','https://example.invalid/ship-lab.git']);

    const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
    assert.equal(run.error,undefined,run.error?.message);
    assert.equal(run.status,0,run.stdout||run.stderr);
    const report=JSON.parse(run.stdout),topology=report.repositoryTopology;
    assert.equal(topology.localCheckoutCount,1,'Lab Center source paths remain in the Atlas checkout');
    assert.deepEqual(topology.gitlinks,[],'the standalone sibling does not become an Atlas submodule');
    assert.deepEqual(topology.standaloneWorkspaceSiblings,[{
      title:'Ship Lab',siblingPath:'../ship-lab',status:'resolved-independent-git-root',gitRoot:sibling,
      sourceSnapshot:{status:'matches-recorded-snapshot',copiedFiles:{total:2,identical:2,mismatched:0},byStatus:{identical:2},differences:[],
        currentHandoff:{status:'no-transfer-candidates',comparedFileCount:2,byStatus:{'already-matching':2},candidates:[],unmanifestedSourceFiles:[],unmanifestedSourceComparisons:[]}},
      originConfigured:true,worktreeCount:1,
      atlasDeliveryEntries:[
        {title:'Ship Lab',deliveryKind:'atlas-vite-input',localSourcePath:'ship-lab.html',repositoryBoundary:'atlas-checkout'},
        {title:'SpaceshipLab',deliveryKind:'atlas-vite-input',localSourcePath:'spaceship-lab.html',repositoryBoundary:'atlas-checkout'},
      ],
      worktrees:[{path:sibling,head:git(sibling,['rev-parse','HEAD']),branch:'main',detached:false,locked:false,prunable:false,
        workingTreeStatus:'clean',changedPathCount:0}],
    }]);
    const compact=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(compact.status,0,compact.stdout||compact.stderr);
    const summary=JSON.parse(compact.stdout);
    assert.equal(summary.standaloneWorkspaceSiblings[0].path,sibling);
    assert.equal(summary.standaloneWorkspaceSiblings[0].originConfigured,true);
    assert.equal(summary.standaloneWorkspaceSiblings[0].worktrees[0].changedPathCount,0);
    assert.deepEqual(summary.standaloneWorkspaceSiblings[0].sourceSnapshot,
      {status:'matches-recorded-snapshot',copiedFiles:{total:2,identical:2,mismatched:0},byStatus:{identical:2},differences:[],
        currentHandoff:{status:'no-transfer-candidates',comparedFileCount:2,byStatus:{'already-matching':2},candidates:[],unmanifestedSourceFiles:[],unmanifestedSourceComparisons:[]}});

    mkdirSync(path.join(sibling,'src','ship-lab'),{recursive:true});
    const clearanceSource='export const clearance = true;';
    writeFileSync(path.join(sibling,'src','ship-lab','approach-clearance.ts'),clearanceSource);
    const unmanifestedSource=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(unmanifestedSource.status,0,unmanifestedSource.stdout||unmanifestedSource.stderr);
    const unmanifestedHandoff=JSON.parse(unmanifestedSource.stdout).standaloneWorkspaceSiblings[0].sourceSnapshot;
    assert.equal(unmanifestedHandoff.status,'diverged-from-recorded-snapshot',
      'a project source outside the extraction manifest means that manifest no longer describes the complete source');
    assert.deepEqual(unmanifestedHandoff.currentHandoff.unmanifestedSourceFiles,['src/ship-lab/approach-clearance.ts'],
      'the handoff surfaces source dependencies outside the manifest without copying them');
    const clearancePath='src/ship-lab/approach-clearance.ts';
    const shipLabClearanceHash=createHash('sha256').update(clearanceSource).digest('hex');
    assert.deepEqual(unmanifestedHandoff.currentHandoff.unmanifestedSourceComparisons,[{
      path:clearancePath,status:'ship-lab-only-unmanifested',atlasSha256:null,shipLabSha256:shipLabClearanceHash,
    }],'the handoff identifies an unmanifested file that exists only in the Ship Lab checkout');
    assert.equal(unmanifestedHandoff.currentHandoff.status,'review-required');

    mkdirSync(path.join(fixture,'src','ship-lab'),{recursive:true});
    writeFileSync(path.join(fixture,'src','ship-lab','approach-clearance.ts'),clearanceSource);
    const matchingUnmanifested=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(matchingUnmanifested.status,0,matchingUnmanifested.stdout||matchingUnmanifested.stderr);
    assert.deepEqual(JSON.parse(matchingUnmanifested.stdout).standaloneWorkspaceSiblings[0].sourceSnapshot
      .currentHandoff.unmanifestedSourceComparisons,[{
        path:clearancePath,status:'both-identical-unmanifested',atlasSha256:shipLabClearanceHash,shipLabSha256:shipLabClearanceHash,
      }],'matching unmanifested files are reported as current-byte equality without inventing a baseline');

    const changedAtlasClearance='export const clearance = false;';
    writeFileSync(path.join(fixture,'src','ship-lab','approach-clearance.ts'),changedAtlasClearance);
    const divergentUnmanifested=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(divergentUnmanifested.status,0,divergentUnmanifested.stdout||divergentUnmanifested.stderr);
    assert.deepEqual(JSON.parse(divergentUnmanifested.stdout).standaloneWorkspaceSiblings[0].sourceSnapshot
      .currentHandoff.unmanifestedSourceComparisons,[{
        path:clearancePath,status:'both-different-unmanifested',
        atlasSha256:createHash('sha256').update(changedAtlasClearance).digest('hex'),shipLabSha256:shipLabClearanceHash,
      }],'divergent unmanifested files require review and are not labeled as transfer candidates');

    writeFileSync(path.join(sibling,'ship-lab.html'),'<!doctype html><title>Ship Lab changed in sibling</title>');
    const siblingDrift=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(siblingDrift.status,0,siblingDrift.stdout||siblingDrift.stderr);
    assert.deepEqual(JSON.parse(siblingDrift.stdout).standaloneWorkspaceSiblings[0].sourceSnapshot,{
      status:'diverged-from-recorded-snapshot',copiedFiles:{total:2,identical:1,mismatched:1},
      byStatus:{identical:1,'ship-lab-copy-changed':1},
      differences:[{path:'ship-lab.html',status:'ship-lab-copy-changed'}],
      currentHandoff:{status:'review-required',comparedFileCount:2,
        byStatus:{'already-matching':1,'ship-lab-only-needs-review':1},
        unmanifestedSourceFiles:[clearancePath],unmanifestedSourceComparisons:[{
          path:clearancePath,status:'both-different-unmanifested',
          atlasSha256:createHash('sha256').update(changedAtlasClearance).digest('hex'),shipLabSha256:shipLabClearanceHash}],
        candidates:[{atlasPath:'ship-lab.html',shipLabPath:'ship-lab.html',status:'ship-lab-only-needs-review',
          atlasBaselineSha256:createHash('sha256').update('<!doctype html><title>Ship Lab</title>').digest('hex'),
          atlasSha256:createHash('sha256').update('<!doctype html><title>Ship Lab</title>').digest('hex'),
          shipLabSha256:createHash('sha256').update('<!doctype html><title>Ship Lab changed in sibling</title>').digest('hex')}]},
    },'inventory distinguishes a changed Ship Lab sibling copy from the captured Atlas source');

    writeFileSync(path.join(fixture,'spaceship-lab.html'),'<!doctype html><title>SpaceshipLab changed in Atlas</title>');
    const atlasDrift=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(atlasDrift.status,0,atlasDrift.stdout||atlasDrift.stderr);
    assert.deepEqual(JSON.parse(atlasDrift.stdout).standaloneWorkspaceSiblings[0].sourceSnapshot,{
      status:'diverged-from-recorded-snapshot',copiedFiles:{total:2,identical:0,mismatched:2},
      byStatus:{'atlas-source-changed':1,'ship-lab-copy-changed':1},
      differences:[{path:'ship-lab.html',status:'ship-lab-copy-changed'},
        {path:'spaceship-lab.html',status:'atlas-source-changed'}],
      currentHandoff:{status:'review-required',comparedFileCount:2,
        byStatus:{'atlas-only':1,'ship-lab-only-needs-review':1},
        unmanifestedSourceFiles:[clearancePath],unmanifestedSourceComparisons:[{
          path:clearancePath,status:'both-different-unmanifested',
          atlasSha256:createHash('sha256').update(changedAtlasClearance).digest('hex'),shipLabSha256:shipLabClearanceHash}],
        candidates:[{atlasPath:'ship-lab.html',shipLabPath:'ship-lab.html',status:'ship-lab-only-needs-review',
          atlasBaselineSha256:createHash('sha256').update('<!doctype html><title>Ship Lab</title>').digest('hex'),
          atlasSha256:createHash('sha256').update('<!doctype html><title>Ship Lab</title>').digest('hex'),
          shipLabSha256:createHash('sha256').update('<!doctype html><title>Ship Lab changed in sibling</title>').digest('hex')}]},
    },'inventory separately identifies Atlas edits and sibling edits against the same recorded snapshot');
  }finally{rmSync(container,{recursive:true,force:true});}
});

test('Lab inventory summary preserves linked-worktree lock and prune state',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-worktrees-'));
  const fixture=path.join(container,'repo'),linked=path.join(container,'linked checkout with spaces');
  try{
    mkdirSync(fixture);
    mkdirSync(path.join(fixture,'scripts'));
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="atlas" href="fixture-lab.html"><h3>Fixture Lab</h3></a></section>`);
    writeFileSync(path.join(fixture,'fixture-lab.html'),'<!doctype html><title>Fixture Lab</title>');
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
        fixture: 'fixture-lab.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:'0'.repeat(64)}],
    }));
    const git=(args)=>{
      const run=spawnSync('git',['-C',fixture,...args],{encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return run.stdout.trim();
    };
    git(['init','--initial-branch=main']);
    git(['config','user.name','Inventory Fixture']);
    git(['config','user.email','inventory-fixture@example.invalid']);
    git(['add','.']);
    git(['commit','-m','inventory worktree fixture']);
    git(['worktree','add','--detach',linked,'HEAD']);
    const fixtureHead=git(['rev-parse','HEAD']);
    git(['worktree','lock','--reason','Keep this review checkout',linked]);

    const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
    assert.equal(run.error,undefined,run.error?.message);
    assert.equal(run.status,0,run.stdout||run.stderr);
    const report=JSON.parse(run.stdout),checkout=report.repositoryTopology.localCheckouts[0];
    assert.equal(report.ok,true,report.errors.join('\n'));
    assert.equal(checkout.gitRoot,fixture);
    assert.equal(checkout.worktreeCount,2,'a linked checkout is counted once alongside the primary worktree');
    assert.deepEqual(checkout.worktrees,[
      {path:fixture,head:fixtureHead,branch:'main',detached:false,locked:false,prunable:false,workingTreeStatus:'clean',changedPathCount:0},
      {path:linked,head:fixtureHead,branch:null,detached:true,locked:true,prunable:false,workingTreeStatus:'clean',changedPathCount:0},
    ]);
    const lockedSummaryRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(lockedSummaryRun.error,undefined,lockedSummaryRun.error?.message);
    assert.equal(lockedSummaryRun.status,0,lockedSummaryRun.stdout||lockedSummaryRun.stderr);
    const lockedSummary=JSON.parse(lockedSummaryRun.stdout);
    assert.deepEqual(lockedSummary.declaredCardOwners,{byLabel:{atlas:1},unlabelled:0},
      'fixture source labels are reported as declared metadata, separate from Git roots');
    assert.deepEqual(lockedSummary.localCheckouts[0].worktrees.map(({path,locked,prunable})=>({path,locked,prunable})),[
      {path:fixture,locked:false,prunable:false},
      {path:linked,locked:true,prunable:false},
    ],'compact status reports a locked linked checkout instead of implying it can be cleaned up');

    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="atlas" href="fixture-lab.html"><h3>Updated fixture lab</h3></a></section>`);
    writeFileSync(path.join(linked,'local-only-notes.txt'),'preserve this untracked worktree content');
    const dirtyRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
    assert.equal(dirtyRun.error,undefined,dirtyRun.error?.message);
    assert.equal(dirtyRun.status,0,dirtyRun.stdout||dirtyRun.stderr);
    const dirtyCheckout=JSON.parse(dirtyRun.stdout).repositoryTopology.localCheckouts[0];
    assert.deepEqual(dirtyCheckout.worktrees.map(({workingTreeStatus,changedPathCount})=>({workingTreeStatus,changedPathCount})),[
      {workingTreeStatus:'dirty',changedPathCount:1},
      {workingTreeStatus:'dirty',changedPathCount:1},
    ],'tracked edits and untracked files are counted independently for each registered worktree');

    git(['worktree','unlock',linked]);
    rmSync(linked,{recursive:true,force:true});
    const missingRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
    assert.equal(missingRun.error,undefined,missingRun.error?.message);
    assert.equal(missingRun.status,0,missingRun.stdout||missingRun.stderr);
    const missingCheckout=JSON.parse(missingRun.stdout).repositoryTopology.localCheckouts[0];
    assert.equal(missingCheckout.worktreeCount,2,'the registered missing checkout remains visible until Git prunes it');
    assert.deepEqual(missingCheckout.worktrees.map(({prunable,workingTreeStatus,changedPathCount})=>({prunable,workingTreeStatus,changedPathCount})),[
      {prunable:false,workingTreeStatus:'dirty',changedPathCount:1},
      {prunable:true,workingTreeStatus:'unavailable',changedPathCount:null},
    ],'a missing registered worktree is reported as prunable and unavailable, never as clean');
    const missingSummaryRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(missingSummaryRun.error,undefined,missingSummaryRun.error?.message);
    assert.equal(missingSummaryRun.status,0,missingSummaryRun.stdout||missingSummaryRun.stderr);
    const missingSummary=JSON.parse(missingSummaryRun.stdout);
    assert.deepEqual(missingSummary.localCheckouts[0].worktrees.map(({path,prunable,workingTreeStatus})=>({path,prunable,workingTreeStatus})),[
      {path:fixture,prunable:false,workingTreeStatus:'dirty'},
      {path:linked,prunable:true,workingTreeStatus:'unavailable'},
    ],'compact status retains pruning signals for a missing linked checkout');
  }finally{
    rmSync(container,{recursive:true,force:true});
  }
});

test('Lab inventory distinguishes a Git-linked submodule from an independent nested repository',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-gitlink-'));
  const fixture=path.join(container,'atlas'),nested=path.join(fixture,'nested-lab');
  try{
    mkdirSync(path.join(fixture,'scripts'),{recursive:true});
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    mkdirSync(nested,{recursive:true});
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card" data-repo-owner="atlas" href="nested-lab/index.html"><h3>Nested Lab</h3></a></section>`);
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
        nested: 'nested-lab/index.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:'0'.repeat(64)}],
    }));
    writeFileSync(path.join(nested,'index.html'),'<!doctype html><title>Nested Lab</title>');
    const git=(cwd,args)=>{
      const run=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return run.stdout.trim();
    };
    git(fixture,['init','--initial-branch=main']);
    git(fixture,['config','user.name','Inventory Fixture']);
    git(fixture,['config','user.email','inventory-fixture@example.invalid']);
    git(fixture,['add','.']);
    git(fixture,['commit','-m','inventory parent fixture']);
    git(nested,['init','--initial-branch=main']);
    git(nested,['config','user.name','Nested Inventory Fixture']);
    git(nested,['config','user.email','nested-inventory-fixture@example.invalid']);
    git(nested,['add','.']);
    git(nested,['commit','-m','nested lab fixture']);
    const nestedCommit=git(nested,['rev-parse','HEAD']);
    git(fixture,['update-index','--force-remove','nested-lab/index.html']);
    git(fixture,['update-index','--add','--cacheinfo',`160000,${nestedCommit},nested-lab`]);

    const inspect=()=>{
      const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return JSON.parse(run.stdout);
    };
    const inspectSummary=()=>{
      const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return JSON.parse(run.stdout);
    };
    let report=inspect();
    assert.equal(report.ok,true,report.errors.join('\n'));
    assert.equal(report.rows[0].localSourceGitRoot,nested);
    assert.equal(report.rows[0].repositoryBoundary,'gitlink-submodule');
    assert.deepEqual(report.repositoryTopology.gitlinks,['nested-lab']);
    assert.deepEqual(report.repositoryTopology.observedLabCenterEntryCounts.byRepositoryBoundary,{'gitlink-submodule':1});
    let compact=inspectSummary();
    assert.equal(compact.sourceLocations.gitlinkSubmodules,1);
    assert.deepEqual(compact.localCheckouts[0].entries,[
      {title:'Nested Lab',declaredCardOwner:'atlas',deliveryKind:'atlas-vite-input',localSourcePath:'nested-lab/index.html'},
    ],'summary ties the observed lab source path to its containing checkout');
    assert.deepEqual(compact.externalEntries,[]);

    git(fixture,['update-index','--force-remove','nested-lab']);
    report=inspect();
    assert.equal(report.ok,true,report.errors.join('\n'));
    assert.equal(report.rows[0].repositoryBoundary,'nested-repository-not-gitlinked',
      'an independent nested Git root is not represented as an Atlas submodule without a gitlink');
    assert.deepEqual(report.repositoryTopology.gitlinks,[]);
    assert.deepEqual(report.repositoryTopology.observedLabCenterEntryCounts.byRepositoryBoundary,{'nested-repository-not-gitlinked':1});
    compact=inspectSummary();
    assert.equal(compact.sourceLocations.nestedRepositoriesNotGitlinked,1);
    assert.deepEqual(compact.localCheckouts[0].entries,[
      {title:'Nested Lab',declaredCardOwner:'atlas',deliveryKind:'atlas-vite-input',localSourcePath:'nested-lab/index.html'},
    ],'summary retains the source mapping while classifying a non-gitlinked nested checkout');
  }finally{
    rmSync(container,{recursive:true,force:true});
  }
});

test('Lab inventory reports an external project only when a workspace sibling origin matches its link',()=>{
  const container=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-external-'));
  const fixture=path.join(container,'universe-atlas'),sibling=path.join(container,'civilization-lab');
  try{
    mkdirSync(path.join(fixture,'scripts'),{recursive:true});
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    mkdirSync(sibling);
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#research">Research</a></nav>
<section id="research"><h2>Research</h2><a class="card" data-repo-owner="civilization-lab" href="https://github.com/kblood/civilization-lab"><h3>Civilization Lab</h3></a></section>`);
    writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',
      },
      output: {}
    }
  }
};`);
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[{path:'index.html',sha256:'0'.repeat(64)}],
    }));
    const git=(cwd,args)=>{
      const run=spawnSync('git',['-C',cwd,...args],{encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,0,run.stdout||run.stderr);
      return run.stdout.trim();
    };
    git(sibling,['init','--initial-branch=main']);
    git(sibling,['config','user.name','Inventory Fixture']);
    git(sibling,['config','user.email','inventory-fixture@example.invalid']);
    writeFileSync(path.join(sibling,'README.md'),'local Civilization Lab fixture\n');
    git(sibling,['add','.']);git(sibling,['commit','-m','fixture checkout']);
    git(sibling,['remote','add','origin','git@github.com:kblood/civilization-lab.git']);
    writeFileSync(path.join(sibling,'local-review.txt'),'untracked local work remains visible as a count');

    const matchedRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(matchedRun.error,undefined,matchedRun.error?.message);
    assert.equal(matchedRun.status,0,matchedRun.stdout||matchedRun.stderr);
    const matched=JSON.parse(matchedRun.stdout);
    assert.deepEqual(matched.externalEntries,[{title:'Civilization Lab',href:'https://github.com/kblood/civilization-lab'}]);
    assert.deepEqual(matched.externalLocalCheckouts,[{
      title:'Civilization Lab',href:'https://github.com/kblood/civilization-lab',path:sibling,matchedOrigin:true,worktreeCount:1,
      worktrees:[{path:sibling,head:git(sibling,['rev-parse','HEAD']),branch:'main',detached:false,locked:false,prunable:false,
        workingTreeStatus:'dirty',changedPathCount:1}],
    }],'the external source link and exact-origin local worktree are reported as separate facts');

    git(sibling,['remote','set-url','origin','https://example.invalid/kblood/civilization-lab.git']);
    const mismatchRun=spawnSync(process.execPath,['scripts/lab-inventory.mjs','--summary'],{cwd:fixture,encoding:'utf8'});
    assert.equal(mismatchRun.error,undefined,mismatchRun.error?.message);
    assert.equal(mismatchRun.status,0,mismatchRun.stdout||mismatchRun.stderr);
    assert.deepEqual(JSON.parse(mismatchRun.stdout).externalLocalCheckouts,[],
      'a same-named but differently sourced sibling is never presented as the external project checkout');
  }finally{rmSync(container,{recursive:true,force:true});}
});

test('Lab inventory reports broken local delivery wiring and recovers when restored',()=>{
  const fixture=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-'));
  const outside=mkdtempSync(path.join(os.tmpdir(),'atlas-lab-inventory-outside-'));
  const directoryLinkType=process.platform==='win32'?'junction':'dir';
  try{
    mkdirSync(path.join(fixture,'scripts'));
    mkdirSync(path.join(fixture,'vendor','creature-kit'),{recursive:true});
    mkdirSync(path.join(fixture,'public','animal-lab'),{recursive:true});
    copyFileSync(path.join(root,'scripts','lab-inventory.mjs'),path.join(fixture,'scripts','lab-inventory.mjs'));
    const writeCard=(href,owner=null)=>writeFileSync(path.join(fixture,'lab-center.html'),`<nav class="on-this-page"><a href="#worlds">Worlds</a></nav>
<section id="worlds"><h2>Worlds</h2><a class="card"${owner===null?'':` data-repo-owner="${owner}"`} href="${href}"><h3>Fixture Lab</h3></a></section>`);
    writeFileSync(path.join(fixture,'vendor','creature-kit','LAB.json'),JSON.stringify({
      schema:'creature-kit-lab-1',entry:'index.html',files:[
        {path:'index.html',sha256:'0'.repeat(64)},{path:'creature-lab.html',sha256:'1'.repeat(64)},
        {path:'external/creature-lab.html',sha256:'2'.repeat(64)},
      ],
    }));
    const writeInputs=(registered,input='fixture-lab.html')=>writeFileSync(path.join(fixture,'vite.config.ts'),`export default {
  build: {
    rollupOptions: {
      input: {
        center: 'lab-center.html',${registered?`\n        fixture: '${input}',`:''}
      },
      output: {}
    }
  }
};`);
    const writeLab=()=>writeFileSync(path.join(fixture,'fixture-lab.html'),'<!doctype html><title>Fixture Lab</title>');
    const writeAnimalLab=()=>writeFileSync(path.join(fixture,'public','animal-lab','creature-lab.html'),'<!doctype html><title>Animal Lab</title>');
    const inspect=expectedStatus=>{
      const run=spawnSync(process.execPath,['scripts/lab-inventory.mjs'],{cwd:fixture,encoding:'utf8'});
      assert.equal(run.error,undefined,run.error?.message);
      assert.equal(run.status,expectedStatus,run.stdout||run.stderr);
      return JSON.parse(run.stdout);
    };
    const assertSuccess=()=>{
      const report=inspect(0);
      assert.equal(report.ok,true,report.errors.join('\n'));
      assert.deepEqual(report.errors,[]);
      assert.equal(report.rows.length,1);
      assert.equal(report.rows[0].title,'Fixture Lab');
      assert.equal(report.rows[0].wiringStatus,'wired');
      assert.equal(report.repositoryTopology.localCheckoutCount,0,
        'a valid local source outside a Git checkout does not invent a repository root');
      assert.deepEqual(report.repositoryTopology.unavailableLocalEntries,['Fixture Lab']);
    };
    writeInputs(true);
    writeCard('fixture-lab.html','atlas');
    writeLab();
    assertSuccess();

    writeCard('fixture-lab.html','unknown owner');
    const invalidOwner=inspect(1);
    assert.deepEqual(invalidOwner.errors,['Invalid declared card owner label: unknown owner']);
    assert.deepEqual(invalidOwner.rows,[],'an invalid card-owner slug is rejected before the inventory report is produced');
    writeCard('fixture-lab.html');
    const missingOwner=inspect(1);
    assert.deepEqual(missingOwner.errors,['Missing declared card owner label: Fixture Lab']);
    assert.deepEqual(missingOwner.rows,[],'a card without source metadata cannot pass the Lab Center inventory');
    writeCard('fixture-lab.html','atlas');
    assertSuccess();

    writeInputs(false);
    const missingInput=inspect(1);
    assert.equal(missingInput.ok,false);
    assert.deepEqual(missingInput.errors,['Fixture Lab: Not an exact configured Vite input: fixture-lab.html']);
    assert.equal(missingInput.rows[0].title,'Fixture Lab');
    assert.equal(missingInput.rows[0].wiringStatus,'error');
    assert.equal(missingInput.rows[0].reason,'Not an exact configured Vite input: fixture-lab.html');

    writeInputs(true);
    rmSync(path.join(fixture,'fixture-lab.html'));
    const missingFile=inspect(1);
    assert.equal(missingFile.ok,false);
    assert.equal(missingFile.errors.length,1);
    assert.match(missingFile.errors[0],/^Fixture Lab: .*ENOENT/);
    assert.equal(missingFile.rows[0].title,'Fixture Lab');
    assert.equal(missingFile.rows[0].wiringStatus,'error');
    assert.match(missingFile.rows[0].reason,/ENOENT/);
    assert.match(missingFile.rows[0].reason,/fixture-lab\.html/);

    writeLab();
    assertSuccess();

    writeFileSync(path.join(outside,'fixture-lab.html'),'<!doctype html><title>Outside Fixture Lab</title>');
    symlinkSync(outside,path.join(fixture,'outside'),directoryLinkType);
    writeInputs(true,'outside/fixture-lab.html');
    writeCard('outside/fixture-lab.html','atlas');
    const escapedInput=inspect(1);
    assert.equal(escapedInput.ok,false);
    assert.deepEqual(escapedInput.errors,['Fixture Lab: Path escapes required repository directory: outside/fixture-lab.html']);
    assert.equal(escapedInput.rows[0].wiringStatus,'error');
    assert.match(escapedInput.rows[0].reason,/Path escapes required repository directory/);
    writeInputs(true);
    writeCard('fixture-lab.html','atlas');
    assertSuccess();

    writeCard('animal-lab/creature-lab.html?mode=composer','creature-kit');
    writeAnimalLab();
    const composerEntry=inspect(0);
    assert.equal(composerEntry.ok,true,composerEntry.errors.join('\n'));
    assert.equal(composerEntry.rows[0].deliveryKind,'receipt-listed-public');
    assert.equal(composerEntry.rows[0].localSourcePath,'public/animal-lab/creature-lab.html');
    assert.equal(composerEntry.rows[0].wiringStatus,'wired');

    writeFileSync(path.join(outside,'creature-lab.html'),'<!doctype html><title>Outside Animal Lab</title>');
    symlinkSync(outside,path.join(fixture,'public','animal-lab','external'),directoryLinkType);
    writeCard('animal-lab/external/creature-lab.html','creature-kit');
    const escapedDelivery=inspect(1);
    assert.equal(escapedDelivery.ok,false);
    assert.deepEqual(escapedDelivery.errors,['Fixture Lab: Path escapes required repository directory: public/animal-lab/external/creature-lab.html']);
    assert.equal(escapedDelivery.rows[0].wiringStatus,'error');
    assert.match(escapedDelivery.rows[0].reason,/Path escapes required repository directory/);
    writeCard('animal-lab/creature-lab.html?mode=composer','creature-kit');
    const restoredDelivery=inspect(0);
    assert.equal(restoredDelivery.ok,true,restoredDelivery.errors.join('\n'));
    assert.equal(restoredDelivery.rows[0].wiringStatus,'wired');

    writeCard('animal-lab/creature-lab.html?mode=unknown','creature-kit');
    const unknownMode=inspect(1);
    assert.equal(unknownMode.rows[0].reason,'Unsupported Animal Lab query: ?mode=unknown');

    writeCard('animal-lab/creature-lab.html?mode=composer&mode=composer','creature-kit');
    const repeatedMode=inspect(1);
    assert.equal(repeatedMode.rows[0].reason,'Unsupported Animal Lab query: ?mode=composer&mode=composer');
  }finally{
    rmSync(fixture,{recursive:true,force:true});
    rmSync(outside,{recursive:true,force:true});
  }
});
