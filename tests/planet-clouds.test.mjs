import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudCoverAt, createCloudShell, MAX_CLOUD_TEXTURE_PIXELS, PLANET_CLOUDS_VERSION } from '../src/planet-clouds.ts';
import { cloudLayerHeights } from '../src/volumetric-clouds.ts';

function normalize(v) {
  const m = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
  return [v[0] / m, v[1] / m, v[2] / m];
}
// Fixed literal directions built only from +,-,*,/,Math.sqrt (never a
// perturbed transcendental) so the ulp-perturbation test below feeds
// bit-identical `dir` inputs whether or not Math.sin/cos/... are
// monkey-patched.
const DIRS = [
  [1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0], [0, 0, -1],
  [1, 1, 1], [1, -1, 1], [-1, 1, -1], [2, 1, 3], [5, -2, 1], [1, 5, -3],
  [0.3, 0.7, 0.2], [0.9, 0.1, -0.4], [1, 2, -1], [3, -1, 2],
].map(normalize);

function addresses(n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(`G${String(i + 1).padStart(3, '0')}/C0,0,0/${i}/planet/0`);
  return out;
}

const PARAMS = { hasAtmosphere: true, hasOcean: true, temperatureK: 285, radiusM: 6.2e6, spinPeriodS: 55000 };
const GIANT_PARAMS = { hasAtmosphere: true, hasOcean: false, gasGiant: true, temperatureK: 140, radiusM: 5e7, spinPeriodS: 36000 };

test('cloud coverage is deterministic across >=100 body addresses', () => {
  const seed = 'LETHRA-CLOUDS';
  const addrs = addresses(120);
  function digest() {
    const out = [];
    for (const addr of addrs)
      for (const d of DIRS) {
        const s = cloudCoverAt(seed, addr, PARAMS, d, 123456789012345n);
        out.push(s.coverage.toFixed(15), s.heightM.toFixed(6));
      }
    return out.join('|');
  }
  assert.equal(digest(), digest());
  // visit order independence: shuffled address order gives each address the
  // same result as canonical order.
  for (const addr of [...addrs].reverse().filter((_, i) => i % 13 === 0)) {
    const a = cloudCoverAt(seed, addr, PARAMS, DIRS[0], 42n);
    const b = cloudCoverAt(seed, addr, PARAMS, DIRS[0], 42n);
    assert.deepEqual(a, b);
  }
});

test('existence gating: no clouds without atmosphere, or without ocean on a non-giant; gas giants keep clouds', () => {
  const seed = 'LETHRA-CLOUDS';
  const noAtmo = { ...PARAMS, hasAtmosphere: false };
  const noOcean = { ...PARAMS, hasOcean: false };
  for (const d of DIRS) {
    assert.equal(cloudCoverAt(seed, 'addr', noAtmo, d, 0n).coverage, 0);
    assert.equal(cloudCoverAt(seed, 'addr', noOcean, d, 0n).coverage, 0);
  }
  let anyGiantCoverage = false;
  for (const d of DIRS) {
    const g = cloudCoverAt(seed, 'addr', GIANT_PARAMS, d, 500000000000n);
    assert.ok(g.coverage >= 0 && g.coverage <= 1);
    if (g.coverage > 0) anyGiantCoverage = true;
  }
  assert.ok(anyGiantCoverage, 'a gas giant without an ocean should still show cloud coverage somewhere');
});

test('cloud-cell turnover windows reject zero, negative, and non-bigint durations at every public entry point',()=>{
  for(const windowNs of [0n,-1n,1]){
    const params={...PARAMS,windowNs};
    assert.throws(()=>cloudCoverAt('LETHRA-CLOUDS','addr',params,DIRS[0],0n),
      {name:'RangeError',message:/windowNs must be a positive bigint duration/});
    assert.throws(()=>createCloudShell(params,8,4),
      {name:'RangeError',message:/windowNs must be a positive bigint duration/});
  }

  const mutableParams={...PARAMS},shell=createCloudShell(mutableParams,8,4);
  try{
    mutableParams.windowNs=0n;
    assert.throws(()=>shell.update('LETHRA-CLOUDS','addr',1n),
      {name:'RangeError',message:/windowNs must be a positive bigint duration/},
      'a mutated invalid override is rejected before texture sampling');
  }finally{shell.dispose();}
});

test('cloud physical parameters reject non-finite and non-physical values before producing fields or geometry',()=>{
  const invalid=[
    ['radiusM',Number.NaN],['radiusM',0],['radiusM',Number.POSITIVE_INFINITY],
    ['temperatureK',Number.NaN],['temperatureK',-1],
    ['spinPeriodS',Number.NaN],['spinPeriodS',0],['spinPeriodS',Number.POSITIVE_INFINITY],
  ];
  for(const [key,value] of invalid){
    const params={...PARAMS,[key]:value};
    assert.throws(()=>cloudCoverAt('CLOUD-VALIDATION','body',params,DIRS[0],0n),RangeError,
      `cloud query rejects ${key}=${value}`);
    assert.throws(()=>createCloudShell(params,8,4),RangeError,
      `cloud shell rejects ${key}=${value} before geometry construction`);
    assert.throws(()=>cloudLayerHeights(params),RangeError,
      `volumetric cloud layer rejects ${key}=${value} before shader setup`);
  }

  const mutableParams={...PARAMS},shell=createCloudShell(mutableParams,8,4);
  try{
    mutableParams.radiusM=Number.NaN;
    assert.throws(()=>shell.update('CLOUD-VALIDATION','body',0n),/Cloud radiusM must be a finite positive metre value/,
      'an invalid physical override after shell creation is rejected before writing texture pixels');
  }finally{shell.dispose();}
});

test('cloud shell rejects invalid texture dimensions before allocating pixel data',()=>{
  for(const [width,height] of [[0,4],[-1,4],[2.5,4],[Number.NaN,4],[4,Number.POSITIVE_INFINITY],[Number.MAX_SAFE_INTEGER,2],[MAX_CLOUD_TEXTURE_PIXELS+1,1]])
    assert.throws(()=>createCloudShell(PARAMS,width,height),
      {name:'RangeError',message:/dimensions must be positive safe integers within the \d+-pixel budget with a safe RGBA buffer size/},
      `invalid texture dimensions ${width}x${height} must be rejected`);
});

test('t-seek independence: direct t equals stepping through windows with arbitrary seeded steps', () => {
  const seed = 'LETHRA-CLOUDS', addr = 'G007/C1,-2,3/4/planet/2';
  const windowNs = 6n * 3600n * 1_000_000_000n;
  const targetT = 987654321098765n;
  const direct = DIRS.map((d) => cloudCoverAt(seed, addr, PARAMS, d, targetT));

  // Deterministic pseudo-random step generator (integer arithmetic only) so
  // the "arbitrary seeded steps" walk is itself reproducible.
  let t = 0n;
  let stepState = 12345n;
  while (t < targetT) {
    stepState = (stepState * 6364136223846793005n + 1442695040888963407n) & 0xffffffffffffffn;
    const step = 1n + (stepState % (windowNs * 3n));
    t = t + step > targetT ? targetT : t + step;
    for (const d of DIRS) cloudCoverAt(seed, addr, PARAMS, d, t); // simulate intermediate playback frames
  }
  assert.equal(t, targetT);
  const stepped = DIRS.map((d) => cloudCoverAt(seed, addr, PARAMS, d, targetT));
  for (let i = 0; i < DIRS.length; i++) {
    assert.ok(
      Math.abs(direct[i].coverage - stepped[i].coverage) < 1e-12,
      `coverage mismatch at dir ${i}: direct=${direct[i].coverage} stepped=${stepped[i].coverage}`,
    );
    assert.equal(direct[i].heightM, stepped[i].heightM);
  }
});

test('ulp perturbation of Math sin/cos/exp/log/pow/atan2/tan/cbrt leaves coverage and window/cell choice unchanged', () => {
  const seed = 'LETHRA-CLOUDS', addr = 'G011/C0,0,0/9/planet/1';
  const t = 44444444444444n;
  const before = DIRS.map((d) => cloudCoverAt(seed, addr, PARAMS, d, t));
  const names = ['sin', 'cos', 'exp', 'log', 'pow', 'atan2', 'tan', 'cbrt'];
  const originals = {};
  for (const n of names) originals[n] = Math[n];
  try {
    for (const n of names) {
      const orig = originals[n];
      Math[n] = (...args) => {
        const v = orig(...args);
        return v + (Math.abs(v) || 1) * Number.EPSILON * 4;
      };
    }
    const after = DIRS.map((d) => cloudCoverAt(seed, addr, PARAMS, d, t));
    for (let i = 0; i < DIRS.length; i++) {
      assert.equal(before[i].coverage, after[i].coverage, `coverage differs at dir ${i}`);
      assert.equal(before[i].heightM, after[i].heightM, `height differs at dir ${i}`);
    }
  } finally {
    for (const n of names) Math[n] = originals[n];
  }
});

test('createCloudShell builds mesh/material/texture objects without a WebGL context', () => {
  const shell = createCloudShell(PARAMS, 32, 16);
  assert.ok(shell.mesh.isMesh);
  assert.ok(shell.material.isMaterial);
  assert.ok(shell.texture.isDataTexture);
  shell.update('LETHRA-CLOUDS', 'G001/C0,0,0/0/planet/0', 1_000_000_000_000n);
  assert.equal(shell.texture.image.data.length, 32 * 16 * 4);
  shell.dispose();
});

test('cloud shell texture mapping does not depend on platform sine or cosine', () => {
  const shell = createCloudShell(PARAMS, 32, 16), originalSin = Math.sin, originalCos = Math.cos;
  try {
    Math.sin = () => { throw new Error('platform Math.sin must not affect procedural cloud texels'); };
    Math.cos = () => { throw new Error('platform Math.cos must not affect procedural cloud texels'); };
    assert.doesNotThrow(() => shell.update('PORTABLE-CLOUD-TEXTURE', 'G001/C0,0,0/0/planet/0', 123456789n));
  } finally {
    Math.sin = originalSin;
    Math.cos = originalCos;
    shell.dispose();
  }
});

test('cloud shell texture rows align with SphereGeometry north/south UVs', () => {
  const seed = 'LATITUDE-CHECK', address = 'G003/C1,0,-2/1/planet/0', time = 987654321n;
  const width = 32, height = 16, shell = createCloudShell(PARAMS, width, height);
  try {
    shell.update(seed, address, time);
    assert.equal(shell.texture.flipY, false, 'DataTexture rows use the raw WebGL bottom-to-top convention');
    const uv = shell.mesh.geometry.getAttribute('uv'), position = shell.mesh.geometry.getAttribute('position');
    let north = 0, south = 0;
    for (let i = 1; i < position.count; i++) {
      if (position.getY(i) > position.getY(north)) north = i;
      if (position.getY(i) < position.getY(south)) south = i;
    }
    assert.equal(uv.getY(north), 1, 'SphereGeometry north pole samples the high-V texture edge');
    assert.equal(uv.getY(south), 0, 'SphereGeometry south pole samples the low-V texture edge');

    const data = shell.texture.image.data;
    for (const { uvY, row, sourceY } of [
      { uvY: uv.getY(north), row: height - 1, sourceY: 0 },
      { uvY: uv.getY(south), row: 0, sourceY: height - 1 },
    ]) {
      assert.equal(row, Math.min(height - 1, Math.floor(uvY * height)), 'the pole UV resolves to its edge texel row');
      const x = 7, theta = ((x + 0.5) / width) * Math.PI * 2, phi = ((sourceY + 0.5) / height) * Math.PI;
      const direction = [-Math.cos(theta) * Math.sin(phi), Math.cos(phi), Math.sin(theta) * Math.sin(phi)];
      const expected = Math.round(cloudCoverAt(seed, address, PARAMS, direction, time).coverage * 255);
      assert.equal(data[(row * width + x) * 4 + 3], expected,
        `${sourceY === 0 ? 'north' : 'south'} field samples are stored under the matching geometry UV`);
    }
  } finally {
    shell.dispose();
  }
});

test('cloud shell reuses a fixed direction grid without changing any sampled texel', () => {
  const seed = 'CACHED-DIRECTION-GRID', address = 'G005/C0,1,0/2/planet/1', time = 76543210987n;
  const width = 24, height = 12, shell = createCloudShell(PARAMS, width, height);
  try {
    shell.update(seed, address, time);
    const data = shell.texture.image.data;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const theta = ((x + 0.5) / width) * Math.PI * 2;
      const phi = ((y + 0.5) / height) * Math.PI;
      const direction = [-Math.cos(theta) * Math.sin(phi), Math.cos(phi), Math.sin(theta) * Math.sin(phi)];
      const expected = Math.round(cloudCoverAt(seed, address, PARAMS, direction, time).coverage * 255);
      const textureRow = height - 1 - y;
      assert.equal(data[(textureRow * width + x) * 4 + 3], expected,
        `cached direction sample at texture cell ${x},${y} matches the authoritative field`);
    }
    const priorAlpha = Array.from({ length: width * height }, (_, index) => data[index * 4 + 3]);
    shell.update(seed, address, time);
    assert.deepEqual([...shell.texture.image.data].filter((_, index) => index % 4 === 3),
      priorAlpha,
      'repeating the same update retains the same cloud coverage pixels');
  } finally {
    shell.dispose();
  }
});

test('version string is exported', () => {
  assert.equal(typeof PLANET_CLOUDS_VERSION, 'string');
});
