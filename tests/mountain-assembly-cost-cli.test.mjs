import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {parseMountainAssemblyCostArgs} from '../scripts/mountain-assembly-cost-cli.mjs';

const defaults={worldName:'Maithea',out:'test-results/mountains/assembly-2/cost.json',mainRoot:'C:/LLM/IWSDK/universe-atlas',l0:false,sameVersion:false};

test('Mountain Assembly Cost CLI preserves default and explicit paths',()=>{
  assert.deepEqual(parseMountainAssemblyCostArgs(['Maithea']),defaults);
  assert.deepEqual(parseMountainAssemblyCostArgs(['Maithea','results/cost.json']),{...defaults,out:'results/cost.json'});
  assert.deepEqual(parseMountainAssemblyCostArgs(['Maithea','results/cost.json','C:/atlas main']),
    {...defaults,out:'results/cost.json',mainRoot:'C:/atlas main'});
});

test('Mountain Assembly Cost CLI accepts each boolean flag in every argument position',()=>{
  const positionals=['Maithea','results/cost.json','C:/atlas main'];
  for(const [flag,field] of [['--l0','l0'],['--same-version','sameVersion']]){
    for(let position=0;position<=positionals.length;position++){
      const args=[...positionals];args.splice(position,0,flag);
      assert.deepEqual(parseMountainAssemblyCostArgs(args),
        {...defaults,out:'results/cost.json',mainRoot:'C:/atlas main',[field]:true},JSON.stringify(args));
    }
    assert.deepEqual(parseMountainAssemblyCostArgs([flag,'Maithea']),{...defaults,[field]:true});
  }
});

test('Mountain Assembly Cost CLI accepts both flags in either order at every argument position',()=>{
  const positionals=['Maithea','results/cost.json','C:/atlas main'];
  for(const flags of [['--l0','--same-version'],['--same-version','--l0']]){
    for(let first=0;first<=positionals.length;first++){
      for(let second=first+1;second<=positionals.length+1;second++){
        const args=[...positionals];args.splice(first,0,flags[0]);args.splice(second,0,flags[1]);
        const original=[...args];
        assert.deepEqual(parseMountainAssemblyCostArgs(args),
          {...defaults,out:'results/cost.json',mainRoot:'C:/atlas main',l0:true,sameVersion:true},JSON.stringify(args));
        assert.deepEqual(args,original,'parsing does not mutate argv');
      }
    }
  }
  assert.deepEqual(parseMountainAssemblyCostArgs(['--same-version','Maithea','--l0']),{...defaults,l0:true,sameVersion:true});
});

test('Mountain Assembly Cost CLI rejects unknown flags and assigned boolean values',()=>{
  for(const flag of ['--lO','--unknown','--l0=true','--same-version=true']){
    for(const args of [[flag,'Maithea'],['Maithea',flag],['Maithea','out.json','C:/main',flag]]){
      assert.throws(()=>parseMountainAssemblyCostArgs(args),error=>error.message.startsWith(`Unknown flag: ${flag}\n`));
    }
  }
});

test('Mountain Assembly Cost CLI rejects duplicate flags',()=>{
  for(const flag of ['--l0','--same-version']){
    for(const args of [[flag,flag,'Maithea'],[flag,'Maithea','out.json',flag]]){
      assert.throws(()=>parseMountainAssemblyCostArgs(args),error=>error.message.startsWith(`Duplicate flag: ${flag}\n`));
    }
  }
});

test('Mountain Assembly Cost CLI rejects missing worlds and extra positionals',()=>{
  for(const args of [[],['--l0'],['--same-version'],['--l0','--same-version'],[''],['  ','--l0']]){
    assert.throws(()=>parseMountainAssemblyCostArgs(args),/Missing required world/);
  }
  for(const args of [['Maithea','out.json','C:/main','extra'],['--l0','Maithea','out.json','--same-version','C:/main','extra']]){
    assert.throws(()=>parseMountainAssemblyCostArgs(args),/at most two optional paths/);
  }
});

test('Mountain Assembly Cost validates CLI before baseline import, report staging and timing',()=>{
  const source=readFileSync(new URL('../scripts/mountain-assembly-cost.mjs',import.meta.url),'utf8');
  const parseAt=source.indexOf('parseMountainAssemblyCostArgs(process.argv.slice(2))');
  assert.ok(parseAt>=0);
  for(const operation of ['await import(', 'all=stageMountainAssemblyCostRow(', 'performance.now()']){
    assert.ok(source.indexOf(operation)>parseAt,`${operation} follows CLI validation`);
  }
  assert.match(source,/M\.TERRAIN_VERSION===TERRAIN_VERSION&&!sameVersion/);
});
