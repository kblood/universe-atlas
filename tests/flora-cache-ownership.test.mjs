import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { lifeCacheSignature } from '../src/life-cache-signature.ts';

const renderer = await readFile(new URL('../src/planet-renderer.ts', import.meta.url), 'utf8');

test('flora resident cache invalidates on water and habitat gate changes', () => {
  assert.match(renderer, /lifeCacheSignature\(this\.waterBucket,life\)/,
    'renderer signature includes the complete life cache input');

  assert.match(renderer,
    /if\(signature!==this\.lifeSignature\)\{this\.lifeSignature=signature;this\.lifeScatterValid=false;this\.lifeResidents\.clear\(\);this\.faunaGenomes\.clear\(\);[\s\S]*?this\.faunaGroundQueue=\[\];this\.faunaFrameKeyValid=false;/,
    'a changed signature evicts residents and invalidates their recipes');
  assert.match(renderer,
    /type LifeResident=\{[^}]*floraRecipe\?:FloraRecipe[;}]/,
    'recipe cache is owned by the resident whose habitat inputs produced it');
});

test('fauna genome content participates in the canonical life cache signature', () => {
  const base = {
    floraStage: 'mature',
    faunaStage: 'present',
    floraAvailableKinds: ['tree', 'grass'],
    faunaAvailableArchetypes: ['grazer'],
    faunaSpecies: [{id: 'species-a', creature: {body: {length: 2}, coat: {color: 'ochre'}}}],
  };
  const reorderedClone = {
    ...base,
    floraAvailableKinds: [...base.floraAvailableKinds],
    faunaAvailableArchetypes: [...base.faunaAvailableArchetypes],
    faunaSpecies: [{id: 'species-a', creature: {coat: {color: 'ochre'}, body: {length: 2}}}],
  };
  const revisedGenome = {
    ...base,
    faunaSpecies: [{id: 'species-a', creature: {body: {length: 2.4}, coat: {color: 'ochre'}}}],
  };

  assert.equal(lifeCacheSignature(3, base), lifeCacheSignature(3, reorderedClone),
    'equivalent species content has a stable signature');
  assert.notEqual(lifeCacheSignature(3, base), lifeCacheSignature(3, revisedGenome),
    'same-ID genome revisions invalidate cached residents');
  assert.notEqual(lifeCacheSignature(3, base), lifeCacheSignature(4, base),
    'water changes continue to invalidate cached residents');
});

test('canonical resident recipes survive packed slot reorder and are released on eviction', () => {
  assert.match(renderer,
    /private readonly lifeResidents=new Map<string,LifeResident>\(\)/,
    'residents are keyed by canonical cell identity');
  assert.match(renderer,
    /this\.lifeQueue=cells\.filter\(c=>!this\.lifeResidents\.has\(c\.id\)\)/,
    'reordered demand reuses residents by cell id');
  assert.match(renderer,
    /for\(const \[id,record\] of this\.lifeResidents\)[\s\S]*?this\.lifeResidents\.delete\(id\)/,
    'out-of-range resident eviction also releases its cached recipe');
  assert.match(renderer,
    /this\.floraSlotResidents\[flora\]=record[\s\S]*?this\.floraSlotResidents\.length=flora/,
    'transient packed slots carry resident references through reordering');
  assert.match(renderer,
    /\bresident=this\.floraSlotResidents\[i\][\s\S]*?if\(!resident\.floraRecipe\)\{[\s\S]*?resident\.floraRecipe=prepareFlora/,
    'date evaluation reads and fills the recipe on that resident, not on its slot');
  assert.doesNotMatch(renderer, /floraRecipes?\s*=\s*new Map<number,/,
    'recipe ownership is not attached to a transient numeric slot');
});
