import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';
import {safePath} from '../scripts/creature-kit-lab.mjs';

test('Kit Lab paths reject symlink escapes while allowing paths inside the root',()=>{
  const temporary=resolve(mkdtempSync(join(tmpdir(),'kit-lab-path-'))),root=join(temporary,'root');
  const inside=join(root,'inside'),outside=join(temporary,'outside');
  mkdirSync(inside,{recursive:true});mkdirSync(outside,{recursive:true});
  try{
    symlinkSync(outside,join(root,'outside-link'),'junction');
    symlinkSync(inside,join(root,'inside-link'),'junction');
    assert.throws(()=>safePath(root,'outside-link/secret.txt'),/Kit Lab path resolves outside root/);
    assert.equal(safePath(root,'inside-link/new.html'),join(root,'inside-link','new.html'),
      'a symlink that resolves inside the selected root remains usable');
    assert.equal(safePath(root,'fresh/nested/output.js'),join(root,'fresh','nested','output.js'),
      'missing output leaves remain valid when their existing ancestors are inside the root');
    assert.throws(()=>safePath(root,'../outside/secret.txt'),/invalid Kit Lab path/);
  }finally{
    if(dirname(temporary)!==resolve(tmpdir())||!basename(temporary).startsWith('kit-lab-path-'))throw new Error('unsafe Kit Lab path fixture cleanup');
    rmSync(temporary,{recursive:true,force:true});
  }
});
