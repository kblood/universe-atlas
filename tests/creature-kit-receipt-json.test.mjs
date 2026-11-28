import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve,dirname,basename} from 'node:path';
import {parseUniqueJson} from '../scripts/unique-json.mjs';
import {readVendor} from '../scripts/sync-creature-kit.mjs';
import {kitPackageDrift} from '../scripts/creature-kit-package.mjs';
import {kitLabDrift} from '../scripts/creature-kit-lab.mjs';

test('unique JSON parser preserves strings and rejects decoded duplicate keys at every nesting level',()=>{
  assert.deepEqual(parseUniqueJson('{"text":"brace } and quote \\\"","outer":{"key":1,"other":2},"array":[true,null,3]}'),
    {text:'brace } and quote "',outer:{key:1,other:2},array:[true,null,3]});
  assert.throws(()=>parseUniqueJson('{"path":"first","pa\\u0074h":"second"}'),/duplicate JSON object key/);
  assert.throws(()=>parseUniqueJson('{"nested":[{"id":1,"id":2}]}'),/duplicate JSON object key/);
  assert.throws(()=>parseUniqueJson('{"id":1,}'),/invalid JSON/);
  assert.throws(()=>parseUniqueJson(`[${'['.repeat(32)}0${']'.repeat(32)}]`),/nesting exceeds 32 levels/);
});

test('Creature Kit receipt readers reject duplicate keys instead of accepting JSON.parse last-value wins',()=>{
  const root=resolve(mkdtempSync(join(tmpdir(),'creature-kit-receipt-json-'))),receipts=join(root,'vendor/creature-kit');
  mkdirSync(receipts,{recursive:true});
  const save=(name,text)=>writeFileSync(join(receipts,name),text);
  try{
    save('VENDOR.json','{"schema":"creature-kit-vendor-1","schema":"other","files":[]}');
    assert.throws(()=>readVendor(root),/duplicate JSON object key/);

    save('PACKAGE.json','{"schema":"first","schema":"second"}');
    assert.throws(()=>kitPackageDrift(root),/duplicate JSON object key/);

    save('LAB.json','{"schema":"first","schema":"second"}');
    assert.deepEqual(kitLabDrift(root),['Kit Lab receipt contains duplicate JSON object keys']);
  }finally{
    if(dirname(root)!==resolve(tmpdir())||!basename(root).startsWith('creature-kit-receipt-json-'))throw new Error('unsafe Creature Kit receipt fixture cleanup');
    rmSync(root,{recursive:true,force:true});
  }
});
