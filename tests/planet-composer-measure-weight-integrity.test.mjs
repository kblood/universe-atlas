import test from 'node:test';
import assert from 'node:assert/strict';
import {buildComposerSource} from '../src/fauna-composer-source.ts';
import {composerPreset} from '../src/fauna-composer-recipe.ts';
import {COMPOSER_MOTIONS,poseComposer} from '../src/fauna-composer-rig.ts';
import {measurePlanetComposerSource} from '../src/planet-composer-measure.ts';

test('Planet Composer measurements require normalized nonnegative skin weights per generated vertex',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  for(const motion of COMPOSER_MOTIONS){
    const valid=measurePlanetComposerSource(source,poseComposer(source.graph,motion,1.25));
    assert.ok([...valid.bounds.min,...valid.bounds.max].every(Number.isFinite),`${motion} pose has finite measured bounds`);
  }
  const pose=poseComposer(source.graph,'walk',1.25);

  const zeroRow=source.skin.skinWeight.slice();
  zeroRow.fill(0,0,4);
  assert.throws(()=>measurePlanetComposerSource({...source,skin:{...source.skin,skinWeight:zeroRow}},pose),/weights must sum to 1 per vertex/);

  const negativeInfluence=source.skin.skinWeight.slice();
  negativeInfluence[0]=-.25;
  negativeInfluence[1]+=.25;
  assert.throws(()=>measurePlanetComposerSource({...source,skin:{...source.skin,skinWeight:negativeInfluence}},pose),/weights must be between 0 and 1/);
  assert.ok(source.skin.skinWeight[0]>=0,'measurement validation leaves the borrowed source arrays unchanged');
});

test('Planet Composer measurements reject invalid skin bone indices and truncated vertex arrays',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  for(const invalidIndex of [-1,0.5,source.graph.bones.length]){
    const skinIndex=Array.from(source.skin.skinIndex);
    skinIndex[0]=invalidIndex;
    assert.throws(()=>measurePlanetComposerSource({...source,skin:{...source.skin,skinIndex}},pose),/skin bone index is outside the source graph/,
      `rejects invalid bone index ${invalidIndex}`);
  }
  for(const key of ['positions','skinIndex','skinWeight']){
    const values=source.skin[key].slice(0,-1);
    assert.throws(()=>measurePlanetComposerSource({...source,skin:{...source.skin,[key]:values}},pose),/skin arrays do not match vertex count/,
      `rejects truncated ${key}`);
  }
});

test('Planet Composer measurements reject finite pose values that overflow transformed vertex bounds',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  pose.radialScale[0]=2;
  pose.chordScale[0]=Number.MAX_VALUE;
  assert.ok(Number.isFinite(pose.radialScale[0])&&Number.isFinite(pose.chordScale[0]),'the invalid output comes from finite pose inputs');
  assert.throws(()=>measurePlanetComposerSource(source,pose),/non-finite bounds/);
});

test('Planet Composer measurements reject finite pose quaternions that cannot represent rotations',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  for(const quaternion of [[0,0,0,0],[0,0,0,2]]){
    const pose=poseComposer(source.graph,'walk',1.25);
    pose.quaternions.set(quaternion,0);
    assert.ok(quaternion.every(Number.isFinite),'invalid rotations remain finite input values');
    assert.throws(()=>measurePlanetComposerSource(source,pose),/Pose quaternions must be normalized/);
  }
});

test('Planet Composer measurements reject zero or negative pose scales',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  for(const [key,value] of [['radialScale',0],['radialScale',-0.1],['chordScale',0],['chordScale',-0.1]]){
    const pose=poseComposer(source.graph,'walk',1.25);
    pose[key][0]=value;
    assert.ok(Number.isFinite(value),'invalid scale remains finite');
    assert.throws(()=>measurePlanetComposerSource(source,pose),/Pose scales must be positive/,
      `rejects ${key} ${value} instead of measuring a collapsed or reflected rig`);
  }
  const valid=measurePlanetComposerSource(source,poseComposer(source.graph,'walk',1.25));
  assert.ok([...valid.bounds.min,...valid.bounds.max].every(Number.isFinite),'valid positive scales keep finite bounds');
});

test('Planet Composer measurements reject non-finite pose timestamps before emitting metadata',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  for(const time of [Number.NaN,Number.POSITIVE_INFINITY,Number.NEGATIVE_INFINITY]){
    const pose=poseComposer(source.graph,'walk',1.25);
    pose.time=time;
    assert.throws(()=>measurePlanetComposerSource(source,pose),/Pose time must be finite/,
      `rejects pose timestamp ${String(time)}`);
  }
  const valid=measurePlanetComposerSource(source,poseComposer(source.graph,'walk',1.25));
  assert.equal(valid.time,1.25,'a finite applied pose time remains in the measurement record');
});

test('Planet Composer measurements reject invalid locomotion metadata before deriving gait lengths',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  for(const changes of [{duty:0},{duty:1.01},{duty:Number.NaN},{period:0},{period:Number.POSITIVE_INFINITY},
    {stride:-1},{speed:-1},{lift:Number.POSITIVE_INFINITY},{bob:Number.NaN},{sway:Number.NEGATIVE_INFINITY},{stride:Number.MAX_VALUE,duty:.5}]){
    const graph={...source.graph,locomotion:{...source.graph.locomotion,...changes}};
    assert.throws(()=>measurePlanetComposerSource({...source,graph},pose),/locomotion metadata must be finite and within measurement bounds/,
      `rejects invalid locomotion ${JSON.stringify(changes)} before producing derived metadata`);
  }
});
