import test from 'node:test';
import assert from 'node:assert/strict';
import { buildComposerSource } from '../src/fauna-composer-source.ts';
import { composerPreset } from '../src/fauna-composer-recipe.ts';
import { poseComposer } from '../src/fauna-composer-rig.ts';
import { measurePlanetComposerSource } from '../src/planet-composer-measure.ts';
import { generateCreatureGenome } from '../src/planet-v1/creature-model.ts';
import { planetComposerDefinition, parsePlanetComposerDefinition, assertPlanetComposerSourceIdentity, planetComposerSourceIdentity } from '../src/planet-composer.ts';

test('Planet Composer measurements reject non-finite and structurally invalid source data', () => {
  const source = buildComposerSource(composerPreset('worm'), { presentation: 'realism-1' });
  const validPose = poseComposer(source.graph, 'walk', 1.25);
  const bounds = measurePlanetComposerSource(source, validPose).bounds;
  assert.ok([...bounds.min, ...bounds.max].every(Number.isFinite));

  const invalidPose = { ...validPose, positions: validPose.positions.slice() };
  invalidPose.positions[0] = Number.NaN;
  assert.throws(() => measurePlanetComposerSource(source, invalidPose), /Pose values must be finite/);

  const invalidSkin = { ...source.skin, positions: source.skin.positions.slice() };
  invalidSkin.positions[0] = Number.POSITIVE_INFINITY;
  assert.throws(() => measurePlanetComposerSource({ ...source, skin: invalidSkin }), /skin positions must be finite/i);

  const invalidIndex = { ...source.skin, skinIndex: source.skin.skinIndex.slice() };
  invalidIndex.skinIndex[0] = source.graph.bones.length;
  assert.throws(() => measurePlanetComposerSource({ ...source, skin: invalidIndex }), /bone index is outside/);
});

test('Planet Composer measurements reject malformed bind transforms before skinning',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  for(const restQuaternion of [[0,0,0,0],[0,0,0,2]]){
    const bones=source.graph.bones.map((bone,index)=>index===0?{...bone,restQuaternion}:bone);
    assert.throws(()=>measurePlanetComposerSource({...source,graph:{...source.graph,bones}},pose),
      /Composer bind quaternions must be normalized/,
      `bind rotation ${restQuaternion.join(',')} must not produce plausible finite bounds`);
  }
  const bones=source.graph.bones.map((bone,index)=>index===0?{...bone,restPosition:[NaN,bone.restPosition[1],bone.restPosition[2]]}:bone);
  assert.throws(()=>measurePlanetComposerSource({...source,graph:{...source.graph,bones}},pose),
    /Composer bind positions must contain three finite values/);
  assert.ok(Math.abs(Math.hypot(...source.graph.bones[0].restQuaternion)-1)<1e-5,
    'measurement validation leaves the borrowed source bind transform unchanged');
});

test('Planet Composer measurements reject non-finite resolved metadata even when skinned bounds are finite',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const expectedBounds=measurePlanetComposerSource(source).bounds;
  assert.ok([...expectedBounds.min,...expectedBounds.max].every(Number.isFinite));
  const invalidDimensions={...source,graph:{...source.graph,dims:{...source.graph.dims,bodyLength:Number.NaN}}};
  assert.throws(()=>measurePlanetComposerSource(invalidDimensions),/metadata must be finite at measurement\.resolved\.bodyLength/);
  const invalidWidth={...source,graph:{...source.graph,dims:{...source.graph.dims,torsoWidth:Number.POSITIVE_INFINITY}}};
  assert.throws(()=>measurePlanetComposerSource(invalidWidth),/metadata must be finite at measurement\.resolved\.torsoWidth/);
});

test('Planet Composer measurements preserve borrowed graph, skin buffers and pose on success and validation failure',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  const snapshotInputs=()=>({
    graph:structuredClone(source.graph),
    skin:{
      vertexCount:source.skin.vertexCount,
      positions:source.skin.positions.slice(),
      skinIndex:source.skin.skinIndex.slice(),
      skinWeight:source.skin.skinWeight.slice()
    }
  });
  const before=snapshotInputs(),poseBefore=structuredClone(pose);

  const report=measurePlanetComposerSource(source,pose);
  assert.ok([...report.bounds.min,...report.bounds.max].every(Number.isFinite));
  assert.deepEqual(snapshotInputs(),before,'successful measurement leaves every borrowed graph and skin input unchanged');
  assert.deepEqual(pose,poseBefore,'successful measurement leaves the borrowed pose unchanged');

  const invalidPose={...pose,quaternions:pose.quaternions.slice()};
  invalidPose.quaternions[0]=Number.NaN;
  const invalidPoseBefore=structuredClone(invalidPose),beforeFailure=snapshotInputs();
  assert.throws(()=>measurePlanetComposerSource(source,invalidPose),/Pose values must be finite/);
  assert.deepEqual(snapshotInputs(),beforeFailure,'failed validation leaves the borrowed graph and skin inputs unchanged');
  assert.deepEqual(pose,poseBefore,'failed validation leaves the original borrowed pose unchanged');
  assert.deepEqual(invalidPose,invalidPoseBefore,'failed validation does not rewrite the rejected pose');
});

test('Planet Composer source identity invalidates mutable definitions and pins presentation/build versions',()=>{
  const definition=planetComposerDefinition(generateCreatureGenome('PLANET-COMPOSER-IDENTITY','browser'));
  const cached=planetComposerSourceIdentity(definition);
  assert.equal(planetComposerSourceIdentity(definition),cached,
    'a deeply frozen source definition reuses its immutable identity token');
  assert.notEqual(planetComposerSourceIdentity(definition,{codePin:'release-build-2'}).key,cached.key,
    'a changed code pin cannot reuse a source identity from an earlier build');
  assert.notEqual(planetComposerSourceIdentity(definition,{presentation:'skin-5'}).key,cached.key,
    'a changed skin presentation cannot reuse the previous measurement source identity');

  const mutable=structuredClone(definition),before=planetComposerSourceIdentity(mutable);
  mutable.phenotype.dimensions.bodyLength+=0.05;
  const after=planetComposerSourceIdentity(mutable);
  assert.notEqual(after.key,before.key,'a mutable source definition is re-canonicalized after an edit');
  assert.notEqual(after.canonical,before.canonical);
  assert.throws(()=>assertPlanetComposerSourceIdentity(before,after),/source version.*definition differs/,
    'worker/cache admission rejects the previous identity after definition content changes');
  assert.throws(()=>assertPlanetComposerSourceIdentity(cached,{...cached,canonical:'forged canonical payload'}),/key collision/,
    'equal compact keys still require exact canonical-text equality');
});

test('Planet Composer definition parser rejects contradictory or malformed source provenance',()=>{
  const definition=planetComposerDefinition(generateCreatureGenome('PLANET-COMPOSER-LEDGER','browser'));
  const corruptions=[
    ['units',ledger=>{ledger.units='unknown units';}],
    ['source genome version',ledger=>{ledger.sourceGenomeVersion='foreign-genome-version';}],
    ['source appearance version',ledger=>{ledger.sourceAppearanceVersion='foreign-appearance-version';}],
    ['source morphology version',ledger=>{ledger.sourceMorphologyVersion='foreign-morphology-version';}],
    ['family',ledger=>{ledger.family='unrelated-family';}],
    ['coat mapping',ledger=>{ledger.coat='resolved-coat-exact';}],
    ['mapping rows',ledger=>{ledger.mappings[0]='';}],
    ['recipe adjustment rows',ledger=>{ledger.recipeControlAdjustments=[42];}],
  ];
  for(const [name,corrupt] of corruptions){
    const candidate=structuredClone(definition);
    corrupt(candidate.ledger);
    assert.throws(()=>parsePlanetComposerDefinition(candidate),/mapping ledger/,
      `reject contradictory ${name} provenance`);
  }
});
