import test from 'node:test';
import assert from 'node:assert/strict';
import {createBiomePatchComparison} from '../src/biome-patch-comparison.ts';

function metrics({seed,version,digest,counts,recipeCounts,areaHa,canopy,ground,rejected}) {
  return {version,config:{seed,biome:'woodland'},digest,areaHa,counts,recipeCounts,rejected:{competition:rejected},
    canopyCoverEstimate:canopy,groundCoverEstimate:ground};
}

test('comparison uses detached complete-patch metrics and sorted zero-filled recipe union',()=>{
  const reference=metrics({seed:'reference',version:'v1',digest:'0123456789abcdef',counts:{tree:10,shrub:2,grass:4,rock:3},
    recipeCounts:{'z-moss':2,'a-fern':4},areaHa:2,canopy:.2,ground:.5,rejected:3});
  const current=metrics({seed:'current',version:'v2',digest:'fedcba9876543210',counts:{tree:12,shrub:1,grass:4,rock:5},
    recipeCounts:{'a-fern':1,'moss-rock':5},areaHa:3,canopy:.35,ground:.25,rejected:5});

  const output=createBiomePatchComparison(reference,current);
  assert.equal(output.schemaVersion,1);
  assert.equal(output.artifact,'biome-patch-comparison');
  assert.equal(output.differenceDirection,'current-minus-reference');
  assert.deepEqual(output.differences.counts,{tree:2,shrub:-1,grass:0,rock:2});
  assert.equal(output.differences.areaHa,1,'area delta remains an unnormalized hectare difference');
  assert.deepEqual(output.differences.recipeCounts,{'a-fern':-3,'moss-rock':5,'z-moss':-2});
  assert.deepEqual(output.differences.rejected,{competition:2});
  assert.ok(Math.abs(output.differences.canopyFootprintPercentagePoints-15)<1e-10);
  assert.equal(output.differences.groundFootprintPercentagePoints,-25);
  assert.equal(output.reference.areaHa,2);
  assert.equal(output.current.areaHa,3);
  assert.deepEqual(output.reference.config,
    {seed:'reference',biome:'woodland',sizeM:128,originX:0,originZ:0},
    'the comparison carries the canonical config whose defaults are part of patch identity');
  assert.deepEqual(output.current.config,
    {seed:'current',biome:'woodland',sizeM:128,originX:0,originZ:0},
    'both sides of a comparison use the complete canonical config');
  assert.equal(output.reference.version,'v1');
  assert.equal(output.current.version,'v2');
  assert.equal('placements' in output.reference,false);
  assert.equal('placements' in output.current,false);
  assert.match(output.scope.independentOf.join(','),/draft settings/);
  assert.match(output.scope.conditions,/not normalized/);

  reference.counts.tree=99;
  reference.recipeCounts['a-fern']=99;
  reference.config.seed='mutated';
  reference.rejected.competition=99;
  assert.equal(output.reference.counts.tree,10);
  assert.equal(output.reference.recipeCounts['a-fern'],4);
  assert.equal(output.reference.config.seed,'reference');
  assert.equal(output.reference.rejected.competition,3);
});

test('comparison rejects non-finite and out-of-domain metrics before JSON can turn them into null',()=>{
  const base=metrics({seed:'bounded',version:'v1',digest:'0123456789abcdef',counts:{tree:1,shrub:2,grass:3,rock:4},
    recipeCounts:{oak:1},areaHa:2,canopy:.2,ground:.3,rejected:0});
  for(const canopy of [Number.NaN,Number.POSITIVE_INFINITY,Number.NEGATIVE_INFINITY])
    assert.throws(()=>createBiomePatchComparison({...base,canopyCoverEstimate:canopy},base),/canopyCoverEstimate must be finite/);
  assert.throws(()=>createBiomePatchComparison(base,{...base,areaHa:Number.NaN}),/areaHa must be finite/);
  assert.throws(()=>createBiomePatchComparison(base,{...base,counts:{...base.counts,tree:Number.POSITIVE_INFINITY}}),/counts\.tree must be a non-negative safe integer/);
  assert.throws(()=>createBiomePatchComparison(base,{...base,recipeCounts:{oak:Number.NaN}}),/recipeCounts\.oak must be a non-negative safe integer/);
  assert.throws(()=>createBiomePatchComparison(base,{...base,rejected:{competition:-1}}),/rejected\.competition must be a non-negative safe integer/);
  assert.throws(()=>createBiomePatchComparison(base,{...base,groundCoverEstimate:1.01}),/groundCoverEstimate must be between 0 and 1/);
});

test('comparison rejects missing provenance and malformed applied config before export',()=>{
  const base=metrics({seed:'bounded',version:'v1',digest:'0123456789abcdef',counts:{tree:1,shrub:2,grass:3,rock:4},
    recipeCounts:{oak:1},areaHa:2,canopy:.2,ground:.3,rejected:0});
  for(const input of [
    {...base,version:''},
    {...base,digest:'  '},
    {...base,digest:'0123456789abcde'},
    {...base,digest:'0123456789abcdeg'},
    {...base,digest:'0123456789ABCDEf'},
    {...base,config:{...base.config,seed:''}},
    {...base,config:{...base.config,biome:undefined}},
    {...base,config:{...base.config,biome:'unknown-biome'}},
    {...base,config:{...base.config,blendBiome:''}},
    {...base,config:{...base.config,blendBiome:'unknown-blend-biome'}},
    {...base,config:{...base.config,sizeM:Number.NaN}},
    {...base,config:{...base.config,sizeM:0}},
    {...base,config:{...base.config,originX:1_000_001}},
    {...base,config:{...base.config,originZ:-1_000_001}},
    {...base,config:{...base.config,seed:'s'.repeat(257)}},
  ])assert.throws(()=>createBiomePatchComparison(input,base),/non-empty string|digest must be a 16-character lowercase hexadecimal generator digest|known biome ID|config\.sizeM must be finite|sizeM must be between|origins must be within/,
    'a comparison must not publish incomplete version, digest or applied configuration provenance');
  const output=createBiomePatchComparison(base,base);
  assert.equal(output.current.config.seed,'bounded');
  assert.equal(output.current.digest,'0123456789abcdef');
});
