import test from 'node:test';
import assert from 'node:assert/strict';
import {buildComposerSource} from '../src/fauna-composer-source.ts';
import {composerPreset} from '../src/fauna-composer-recipe.ts';
import {poseComposer} from '../src/fauna-composer-rig.ts';
import {measurePlanetComposerSource} from '../src/planet-composer-measure.ts';

test('Planet Composer measurements reject unsupported pose motion labels',()=>{
  const source=buildComposerSource(composerPreset('worm'),{presentation:'realism-1'});
  const pose=poseComposer(source.graph,'walk',1.25);
  pose.motion='teleport';
  assert.throws(()=>measurePlanetComposerSource(source,pose),/Pose motion must be supported/);
});
