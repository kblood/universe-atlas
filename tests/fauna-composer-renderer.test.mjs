import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {composerPreset} from '../src/fauna-composer-recipe.ts';
import {createComposerCreature} from '../src/fauna-composer.ts';
import {poseComposer} from '../src/fauna-composer-rig.ts';
import {FaunaComposerPaletteWriter} from '../src/fauna-composer-palette.ts';
import {FaunaComposerRenderer} from '../src/fauna-composer-renderer.ts';
import {buildFaunaComposerLevels, composerRenderSkin, composerTypedBytes, faunaComposerSourceKey, validateComposerRenderLod} from '../src/fauna-composer-render-source.ts';
import {patchFaunaComposerInstancing} from '../src/fauna-composer-instance-batch.ts';

const creatures = new Map();
function source(name) {if (!creatures.has(name)) creatures.set(name, createComposerCreature(composerPreset(name), {presentation: 'realism-1'})); const c = creatures.get(name); return {graph: c.graph, skin: c.skin};}
test.after(() => {for (const c of creatures.values()) c.dispose();});
const candidate = (id, name = 'worm', distanceM = 10) => ({id, definition: {name}, sourceKey: name, matrix: new THREE.Matrix4().makeTranslation(100, 20, 30), distanceM, cameraVisible: true, rigSeconds: .47, poseKey: 't=.47-ground0'});
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
async function settled(r) {for(let i=0;i<100&&r.diagnostics().running;i++)await tick();assert.equal(r.diagnostics().running,null,'async preparation completed');}
const levelCache = new Map();
function provider() {const calls = []; return {calls, build(job, signal) {calls.push({job, signal}); const s = source(job.definition.name); if (!levelCache.has(job.definition.name)) levelCache.set(job.definition.name, buildFaunaComposerLevels(s)); const levels = levelCache.get(job.definition.name); return Promise.resolve({key: job.key, source: s, levels: Object.fromEntries(job.tiers.map(t => [t, levels[t]])), buildMs: 1});}};}

test('variable Composer palette exactly matches native flat skeleton, including bind rotation and radial/chord scale', () => {
  const counts = new Set();
  for (const name of ['worm', 'turtle', 'bird', 'trunked-centipede']) {
    const s = source(name), creature = creatures.get(name), pose = creature.update('display', .73);
    creature.group.updateMatrixWorld(true); creature.mesh.skeleton.update(); counts.add(s.graph.bones.length);
    const out = new Float32Array(s.graph.bones.length * 16); new FaunaComposerPaletteWriter(s.graph).write(pose, out);
    assert.deepEqual(out, creature.mesh.skeleton.boneMatrices, name);
  }
  assert.ok(counts.size >= 3);
});
test('anatomic LOD retains exact original joints, gloss and all crisp coat layers', () => {
  const s = source('turtle'), levels = buildFaunaComposerLevels(s, [4500, 1500]);
  for (const level of Object.values(levels)) validateComposerRenderLod(s.skin, level);
  assert.ok(levels.far.index.length < s.skin.index.length);
  const broken = {...levels.far, colors: levels.far.colors.slice()}; broken.colors[0] += .01;
  assert.throws(() => validateComposerRenderLod(s.skin, broken), /original Composer/);
  assert.ok(composerTypedBytes(s) > composerTypedBytes(levels.far));
});
test('same-source instancing uses one draw and independent dated palettes; source/phenotype keys differ', async () => {
  const p = provider(), r = new FaunaComposerRenderer({provider: p, pose: (graph, c) => poseComposer(graph, 'walk', c.rigSeconds), capacity: 3});
  try {
    const a = candidate('a'), b = {...candidate('b'), rigSeconds: 1.23, poseKey: 't=1.23'};
    assert.equal(r.update([a, b]).size, 0); await settled(r); assert.equal(r.update([a, b]).size, 2);
    assert.equal(r.diagnostics().draws, 1); assert.equal(r.group.children[0].count, 2);
    assert.notDeepEqual(r.poseOf('a').positions, r.poseOf('b').positions);
    assert.equal(r.diagnostics().poseBuilds, 2); r.update([a, b]); assert.equal(r.diagnostics().poseBuilds, 2);
    assert.equal(r.diagnostics().uploadBytes, 0); assert.equal(p.calls.length, 2); assert.deepEqual(p.calls[0].job.tiers, ['far']);
    assert.notEqual(faunaComposerSourceKey({recipe: 'same', phenotype: {height: 1}}, 'v1'), faunaComposerSourceKey({recipe: 'same', phenotype: {height: 2}}, 'v1'));
    r.assertCapabilities({capabilities: {maxAttributes: 16, maxVertexTextures: 16, maxTextureSize: 2048}});
    assert.throws(() => r.assertCapabilities({capabilities: {maxAttributes: 14, maxVertexTextures: 16, maxTextureSize: 2048}}), /15 vertex/);
  } finally {r.dispose(); assert.equal(r.ownedBytes, 0); assert.equal(r.group.children.length, 0);}
});
test('pending upgrade keeps same coarser animal, then source upgrades without changing its graph or pose', async () => {
  const s = source('worm'), levels = buildFaunaComposerLevels(s, [4500, 1500]); let resolveUpgrade;
  const p = {calls: 0, build(job) {this.calls++; return this.calls === 1 ? Promise.resolve({key: job.key, source: s, levels: {far: levels.far}, buildMs: 1}) : new Promise(resolve => {resolveUpgrade = () => resolve({key: job.key, source: s, levels: {near: levels.near}, buildMs: 1});});}};
  const r = new FaunaComposerRenderer({provider: p, pose: (g, c) => poseComposer(g, 'walk', c.rigSeconds), capacity: 1});
  try {
    const a = candidate('a', 'worm', 300); r.update([a]); await settled(r); assert.equal(r.update([a]).size, 1); assert.equal(r.sourceOf('a'), null, 'full source not retained for far animal');
    a.distanceM = 5; assert.equal(r.update([a]).size, 1); assert.equal(r.diagnostics().actors[0].tier, 'far');
    const oldPose = r.poseOf('a'); r.update([a]); assert.equal(r.poseOf('a'), oldPose);
    resolveUpgrade(); await settled(r); assert.equal(r.update([a]).size, 1); assert.equal(r.diagnostics().actors[0].tier, 'near'); assert.equal(r.poseOf('a'), oldPose);
  } finally {r.dispose();}
});
test('tight resident budget rejects admission visibly and preserves an already drawn source', async () => {
  const p = provider(), r = new FaunaComposerRenderer({provider: p, pose: g => poseComposer(g, 'idle', 0), capacity: 2, maxSources: 1, maxBytes: 8 * 1024 * 1024});
  try {
    const a = candidate('a'), b = candidate('b', 'turtle'); r.update([a]); await tick(); r.update([a]);
    for (let i = 0; i < 8; i++) {r.update([a, b]); await tick();} const drawn = r.update([a, b]);
    assert.ok(drawn.has('a')); assert.ok(!drawn.has('b')); assert.match(r.diagnostics().lastError, /budget full/); assert.equal(r.diagnostics().sources, 1);
    assert.ok(r.ownedBytes <= 8 * 1024 * 1024);
    r.update([b]); for (let i = 0; i < 125; i++) r.update([b]); await tick(); r.update([b]); assert.equal(r.diagnostics().sources, 1);
  } finally {r.dispose();}
});
test('context/disposal aborts the single outstanding job and rejects stale results', async () => {
  let resolve, signal; const p = {build(job, s) {signal = s; return new Promise(r => {resolve = () => r({key: job.key, source: source('worm'), levels: {near: composerRenderSkin(source('worm').skin)}, buildMs: 1});});}};
  const r = new FaunaComposerRenderer({provider: p, pose: g => poseComposer(g, 'idle', 0), capacity: 1});
  r.update([candidate('a')]); r.setContext('other-planet'); assert.ok(signal.aborted); resolve(); await tick();
  assert.equal(r.diagnostics().sources, 0); assert.equal(r.diagnostics().stale, 1); r.dispose(); assert.equal(r.reservedBytes, 0);
});
test('a throwing ready observer stays diagnostic and does not reject a completed source build', async () => {
  const r = new FaunaComposerRenderer({provider: provider(), pose: g => poseComposer(g, 'idle', 0), capacity: 1,
    onReady() {throw new Error('frame invalidation failed');}});
  try {
    const c = candidate('a'); r.update([c]); await settled(r); r.update([c]);
    assert.equal(r.diagnostics().sources, 1, 'the successfully built source remains resident');
    assert.equal(r.diagnostics().builds, 1);
    assert.equal(r.diagnostics().failures, 0, 'observer errors do not reclassify source construction');
    assert.equal(r.diagnostics().readyCallbackFailures, 1);
    assert.equal(r.diagnostics().readyCallbackError, 'frame invalidation failed');
    assert.equal(r.update([c]).has('a'), true, 'the resident result remains drawable');
  } finally {r.dispose();}
});
test('suspension rejects a late old configuration and retries the current candidate', async () => {
  let releaseStale; const calls = [];
  const p = {build(job, signal) {
    calls.push({job, signal});
    if (calls.length === 1) return new Promise(resolve => {releaseStale = () => resolve({key: job.key, source: source('worm'), levels: {far: composerRenderSkin(source('worm').skin)}, buildMs: 1});});
    const current = source(job.definition.name);
    return Promise.resolve({key: job.key, source: current, levels: {far: composerRenderSkin(current.skin)}, buildMs: 1});
  }};
  const r = new FaunaComposerRenderer({provider: p, pose: g => poseComposer(g, 'idle', 0), capacity: 1});
  try {
    const oldCandidate = candidate('a', 'worm', 300), currentCandidate = candidate('a', 'turtle', 300);
    r.update([oldCandidate]);
    assert.equal(calls.length, 1, 'the old configuration has one pending source build');
    r.setSuspended(true);
    assert.equal(calls[0].signal.aborted, true, 'suspension cancels its active worker request');
    r.update([currentCandidate]);
    releaseStale(); await tick();
    assert.equal(r.diagnostics().sources, 0, 'the late old result cannot enter resident source storage');
    assert.equal(r.diagnostics().stale, 1, 'the discarded late result is observable');

    r.setSuspended(false); r.update([currentCandidate]); await settled(r);
    assert.equal(calls.length, 2, 'resume schedules a fresh build for the current configuration');
    assert.equal(calls[1].job.definition.name, 'turtle');
    assert.equal(r.update([currentCandidate]).has('a'), true, 'the current configuration becomes drawable');
    assert.equal(r.diagnostics().sources, 1);
  } finally {r.dispose();}
});
test('colour and both shadow shaders use the same variable palette deformation', () => {
  for (const name of ['standard', 'depth', 'distanceRGBA']) {const shader = {vertexShader: THREE.ShaderLib[name].vertexShader}; patchFaunaComposerInstancing(shader); assert.match(shader.vertexShader, /composerSkin\*vec4\(transformed/); assert.match(shader.vertexShader, /texelFetch/);}
});
test('controller merges unique reduced sources and keeps the far tier when middle arena is full', async () => {
  const sources = ['worm', 'turtle'].map(name => source(name)), levels = sources.map(s => buildFaunaComposerLevels(s, [4500, 1500]));
  const vertices = levels.reduce((n, l) => n + l.far.positions.length / 3, 0), indices = levels.reduce((n, l) => n + l.far.index.length, 0);
  const p = {build(job) {const i = job.definition.name === 'worm' ? 0 : 1; return Promise.resolve({key: job.key, source: sources[i], levels: levels[i], buildMs: 1});}};
  let adopted = 0;
  const r = new FaunaComposerRenderer({provider: p, pose: (g, c) => poseComposer(g, 'walk', c.rigSeconds), capacity: 2,
    onMeshAdopted: () => adopted++, mergedTiers: {far: {maxVertices: vertices, maxIndices: indices, maxBytes: 4 * 1024 * 1024}, middle: {maxVertices: 1, maxIndices: 3, maxBytes: 10000}}});
  try {
    const a = candidate('a', 'worm', 300), b = candidate('b', 'turtle', 310);
    const deadline=performance.now()+5000;
    while(r.diagnostics().active!==2||r.diagnostics().running){assert.ok(performance.now()<deadline,'both verified far sources must finish admission');r.update([a,b]);await tick();}
    assert.equal(r.update([a, b]).size, 2); assert.equal(r.diagnostics().draws, 1); assert.equal(r.diagnostics().mergedTiers.far.records, 2);
    a.distanceM = 75; b.distanceM = 80;
    assert.equal(r.update([a, b]).size, 2); assert.ok(r.diagnostics().actors.every(a => a.tier === 'far')); assert.equal(r.diagnostics().draws, 1);
    assert.equal(adopted, 2, 'only the two arena meshes need lighting attachment');
    r.update([b]); assert.equal(r.diagnostics().mergedTiers.far.records, 2);
    r.setContext('new-planet'); assert.equal(r.diagnostics().mergedTiers.far.records, 0);
  } finally {r.dispose(); assert.equal(r.ownedBytes, 0);}
});
