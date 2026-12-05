import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {kitLabDrift} from '../scripts/creature-kit-lab.mjs';

const digest=text=>createHash('sha256').update(text).digest('hex');
const write=(root,path,text)=>{const target=join(root,path);mkdirSync(dirname(target),{recursive:true});writeFileSync(target,text);};
const git=(root,...args)=>execFileSync('git',['-C',root,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();

test('Kit Lab drift detects new checkout sources and ignores build output',()=>{
  const temporary=resolve(mkdtempSync(join(tmpdir(),'kit-lab-drift-'))),repo=join(temporary,'atlas'),kit=join(temporary,'kit');
  try{
    mkdirSync(kit);
    const source='export const panel=1;\n',sourcePath='apps/creature-lab/src/planet-main.ts';
    // The Lab receipt must carry every required build input for this release (vite config and entry pages), not one module.
    const required={'apps/creature-lab/vite.config.mjs':'export default {};\n','apps/creature-lab/planet-skin.html':'<html>planet</html>\n','apps/creature-lab/creature-lab.html':'<html>lab</html>\n'};
    write(kit,sourcePath,source);
    for(const [path,text] of Object.entries(required))write(kit,path,text);
    write(kit,'.gitignore','apps/creature-lab/dist/\n');
    git(kit,'init');git(kit,'add','.');
    git(kit,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','fixture');
    // The checker must still see untracked sources if a local preference hides them.
    git(kit,'config','status.showUntrackedFiles','no');
    const release={name:'creature-kit',version:'0.3.0',commit:git(kit,'rev-parse','HEAD'),license:'MIT'};
    const artifactText={
      'planet-skin.html':'<script src="./assets/panel.js"></script>\n',
      'creature-lab.html':'<html></html>\n',
      'assets/panel.js':'export const panel=1;\n',
    };
    const artifacts=Object.entries(artifactText).map(([path,text])=>({path,sha256:digest(text)}));
    for(const {path} of artifacts)write(repo,`public/animal-lab/${path}`,artifactText[path]);
    write(repo,'vendor/creature-kit/PACKAGE.json',JSON.stringify({kit:release}));
    const receipt={schema:'creature-kit-lab-1',kit:{...release},entry:'planet-skin.html',sources:[{path:sourcePath,sha256:digest(source)},...Object.entries(required).map(([path,text])=>({path,sha256:digest(text)}))],files:artifacts};
    const receiptPath=join(repo,'vendor/creature-kit/LAB.json');
    const saveReceipt=()=>writeFileSync(receiptPath,JSON.stringify(receipt));
    saveReceipt();
    assert.deepEqual(kitLabDrift(repo,kit),[],'clean pinned Lab checkout');

    const panelAsset=receipt.files.find(row=>row.path==='assets/panel.js');
    assert.ok(panelAsset);
    receipt.files=receipt.files.filter(row=>row!==panelAsset);
    saveReceipt();
    rmSync(join(repo,'public/animal-lab/assets/panel.js'));
    assert.deepEqual(kitLabDrift(repo),[
      'animal-lab/planet-skin.html: Kit Lab entry references missing artifact ./assets/panel.js',
    ],'artifact-only drift detects a referenced runtime resource omitted from both the receipt and disk without a Kit checkout');
    receipt.files.push(panelAsset);saveReceipt();
    write(repo,'public/animal-lab/assets/panel.js',artifactText['assets/panel.js']);
    assert.deepEqual(kitLabDrift(repo),[],'restoring the referenced artifact and receipt restores a clean check');

    receipt.kit.license='UNLICENSED';saveReceipt();
    assert.deepEqual(kitLabDrift(repo),['Kit Lab identity differs from runtime package'],'Lab license provenance must match the runtime package identity');
    receipt.kit.license=release.license;saveReceipt();

    const committed='apps/creature-lab/src/new-panel.ts';
    write(kit,committed,'export const newPanel=1;\n');
    git(kit,'add',committed);git(kit,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','add committed Lab source');
    assert.deepEqual(kitLabDrift(repo,kit),['kit/apps/creature-lab: committed Lab source set differs from receipt; run update'],
      'committed Kit Lab sources absent from the receipt must be reported');
    git(kit,'rm',committed);git(kit,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','remove committed Lab source');
    assert.deepEqual(kitLabDrift(repo,kit),[],'removing the unreceipted source restores the pinned source set');

    write(kit,'apps/creature-lab/dist/ignored.js','export const build=1;\n');
    write(kit,'unrelated.txt','outside the Lab\n');
    assert.deepEqual(kitLabDrift(repo,kit),[],'ignored output and changes outside the Lab');
    const added='apps/creature-lab/src/new-panel.ts';
    write(kit,added,'export const newPanel=1;\n');
    assert.deepEqual(kitLabDrift(repo,kit),['kit/apps/creature-lab: uncommitted Lab source changes; commit before update']);
    assert.deepEqual(kitLabDrift(repo),[],'artifact-only check needs no source checkout');
    rmSync(join(kit,added));
    assert.deepEqual(kitLabDrift(repo,kit),[],'removing the extra source restores the clean check');

    git(kit,'update-index','--assume-unchanged',sourcePath);
    write(kit,sourcePath,'export const panel=2;\n');
    assert.deepEqual(kitLabDrift(repo,kit),[`kit/${sourcePath}: Lab source changed; run update`],'source hashes catch changes hidden from Git status');
  }finally{
    if(dirname(temporary)!==resolve(tmpdir())||!basename(temporary).startsWith('kit-lab-drift-'))throw new Error('unsafe fixture cleanup');
    rmSync(temporary,{recursive:true,force:true});
  }
});
