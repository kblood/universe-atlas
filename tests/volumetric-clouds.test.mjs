import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import * as THREE from 'three';

// Node's built-in TS stripping intentionally rejects TS parameter properties.
// Load through Vite's TypeScript transform, the same compiler used by the app.
const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true }, appType: 'custom' });
const {
  CLOUD_QUALITY,
  cloudLayerHeights,
  cloudTransmittance,
  createCloudNoise,
  VolumetricClouds,
  supportedCloudSceneSamples, cloudTargetBytesPerPixel,cloudSceneSampleChoice,CLOUD_TARGET_BUDGET_BYTES,
} = await vite.ssrLoadModule('/src/volumetric-clouds.ts');
after(async () => { await vite.close(); });

test('scene AA requires matching colour/depth support and budgets sample storage',()=>{
  assert.deepEqual(supportedCloudSceneSamples([8,4,2,4],[4,2],4),[4,2]);
  assert.deepEqual(supportedCloudSceneSamples([4],[2],4),[]);
  assert.deepEqual(supportedCloudSceneSamples([8,4],[8,4],2),[]);
  assert.equal(cloudTargetBytesPerPixel(0,1),20);
  assert.equal(cloudTargetBytesPerPixel(4,1),68);
  assert.equal(cloudTargetBytesPerPixel(0,.5),14);
});

test('AA reduces sample count before sacrificing native scene detail',()=>{
  for(const [w,h] of [[1440,1000],[1920,1080],[2560,1440],[3840,2160]]){
    const baseline=cloudSceneSampleChoice(0,[4,2],w*h,1,CLOUD_TARGET_BUDGET_BYTES);
    for(const requested of [2,4]){
      const choice=cloudSceneSampleChoice(requested,[4,2],w*h,1,CLOUD_TARGET_BUDGET_BYTES);
      assert.equal(choice.scale,baseline.scale);
      assert.ok(w*h*choice.scale**2*cloudTargetBytesPerPixel(choice.samples,1)<=CLOUD_TARGET_BUDGET_BYTES);
    }
  }
  assert.equal(cloudSceneSampleChoice(4,[4,2],2560*1440,1,CLOUD_TARGET_BUDGET_BYTES).samples,2);
  assert.equal(cloudSceneSampleChoice(4,[4],2560*1440,1,CLOUD_TARGET_BUDGET_BYTES).limit,'budget');
  assert.equal(cloudSceneSampleChoice(4,[],1440*1000,1,CLOUD_TARGET_BUDGET_BYTES).limit,'format');
  assert.equal(cloudSceneSampleChoice(4,[4],1440*1000,.5,CLOUD_TARGET_BUDGET_BYTES,true).limit,'xr');
});

const terrestrial = { hasAtmosphere: true, hasOcean: true, temperatureK: 285, radiusM: 6_200_000, spinPeriodS: 86_400 };
test('desktop resolve exports opaque alpha after scene MSAA coverage is resolved',()=>{
  const clouds=new VolumetricClouds(terrestrial,new THREE.Group());
  try{
    assert.equal(clouds.resolveMaterial.uniforms.opaqueOutput.value,true);
    assert.match(clouds.resolveMaterial.fragmentShader,/opaqueOutput\?1\.0:background\.a/);
  }finally{clouds.dispose();}
});

function cloudRenderer(target,{captureScene,captureError}={}){
  let cubeFace=3,mipmapLevel=2,scissorTest=true;
  const viewport=new THREE.Vector4(3,4,5,6),scissor=new THREE.Vector4(7,8,9,10),renders=[];
  return {
    autoClear:false,xr:{enabled:true,isPresenting:false},info:{autoReset:true,reset(){}},
    capabilities:{logarithmicDepthBuffer:false},renders,
    getRenderTarget:()=>target,getActiveCubeFace:()=>cubeFace,getActiveMipmapLevel:()=>mipmapLevel,
    setRenderTarget:(value,face=0,mip=0)=>{target=value;cubeFace=face;mipmapLevel=mip;},
    getDrawingBufferSize:value=>value.set(64,64),
    getViewport:value=>value.copy(viewport),setViewport:value=>viewport.copy(value),
    getScissor:value=>value.copy(scissor),setScissor:value=>scissor.copy(value),
    getScissorTest:()=>scissorTest,setScissorTest:value=>{scissorTest=value;},
    render(scene){
      renders.push({scene,target,cubeFace,mipmapLevel});
      if(scene===captureScene&&captureError)throw captureError;
    },
  };
}

test('cloud resolve preserves the caller render target, cube face and mipmap level',()=>{
  const clouds=new VolumetricClouds(terrestrial,new THREE.Group()),target=new THREE.WebGLCubeRenderTarget(64);
  const renderer=cloudRenderer(target),scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
  try{
    assert.equal(clouds.render(renderer,scene,camera),true);
    assert.equal(renderer.renders.length,3);
    assert.equal(renderer.renders[0].scene,scene);
    assert.notEqual(renderer.renders[0].target,target,'scene capture uses its own target');
    assert.notEqual(renderer.renders[1].target,target,'cloud integration uses its own target');
    const resolve=renderer.renders[2];
    assert.equal(resolve.scene,clouds.resolveScene);
    assert.deepEqual([resolve.target,resolve.cubeFace,resolve.mipmapLevel],[target,3,2],'resolve writes into the caller attachment');
    assert.deepEqual([renderer.getRenderTarget(),renderer.getActiveCubeFace(),renderer.getActiveMipmapLevel()],[target,3,2]);
  }finally{clouds.dispose();target.dispose();}
});

test('cloud capture failure restores the caller render target attachment and propagates the error',()=>{
  const clouds=new VolumetricClouds(terrestrial,new THREE.Group()),target=new THREE.WebGLCubeRenderTarget(64);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(),captureError=new Error('capture failure');
  const renderer=cloudRenderer(target,{captureScene:scene,captureError});
  try{
    assert.throws(()=>clouds.render(renderer,scene,camera),error=>error===captureError);
    assert.equal(renderer.renders.length,1,'capture failure prevents integration and resolve');
    assert.equal(renderer.renders[0].scene,scene);
    assert.notEqual(renderer.renders[0].target,target,'failure occurs after switching to the capture target');
    assert.deepEqual([renderer.getRenderTarget(),renderer.getActiveCubeFace(),renderer.getActiveMipmapLevel()],[target,3,2]);
  }finally{clouds.dispose();target.dispose();}
});

test('Beer-Lambert cloud extinction is bounded, monotonic and composable', () => {
  const sigma = 0.00018;
  assert.equal(cloudTransmittance(sigma, 0), 1);
  assert.equal(cloudTransmittance(-sigma, 1000), 1, 'negative extinction clamps to zero');
  assert.equal(cloudTransmittance(sigma, -1000), 1, 'negative path length clamps to zero');
  const near = cloudTransmittance(sigma, 100);
  const far = cloudTransmittance(sigma, 1000);
  assert.ok(near < 1 && near > far && far > 0);
  assert.ok(Math.abs(cloudTransmittance(sigma, 300) * cloudTransmittance(sigma, 700) - far) < 1e-15);
});

test('cloud layer heights remain ordered and scale sensibly across body classes', () => {
  const earthLike = cloudLayerHeights(terrestrial);
  assert.deepEqual(earthLike, { baseM: 800, lowTopM: 4200, highBaseM: 6500, topM: 8500 });
  for (const h of [earthLike, cloudLayerHeights({ ...terrestrial, radiusM: 500_000 }), cloudLayerHeights({ ...terrestrial, gasGiant: true })]) {
    assert.ok(0 < h.baseM && h.baseM < h.lowTopM && h.lowTopM < h.highBaseM && h.highBaseM < h.topM);
  }
  const small = cloudLayerHeights({ ...terrestrial, radiusM: 500_000 });
  assert.ok(small.topM < earthLike.topM, 'small worlds use a proportionally thinner deck');
  const giant = cloudLayerHeights({ ...terrestrial, gasGiant: true });
  assert.ok(giant.topM > earthLike.topM);
});

test('seeded 3D cloud shape texture is deterministic and has resolved spatial variation', () => {
  const a = createCloudNoise(12);
  const b = createCloudNoise(12);
  try {
    assert.equal(a.isData3DTexture, true);
    assert.equal(a.image.width, 12);
    assert.deepEqual(a.image.data, b.image.data);
    const red = [];
    for (let i = 0; i < a.image.data.length; i += 4) red.push(a.image.data[i]);
    assert.ok(Math.min(...red) < Math.max(...red), 'shape channel is not a constant field');
    assert.ok(a.wrapS > 0 && a.wrapT > 0 && a.wrapR > 0, 'all volume axes wrap for periodic sampling');
  } finally {
    a.dispose();
    b.dispose();
  }
});

test('desktop and immersive cloud budgets expose a cheaper headset path', () => {
  assert.ok(CLOUD_QUALITY.desktop.steps > CLOUD_QUALITY.immersive.steps);
  assert.ok(CLOUD_QUALITY.desktop.lightSteps > CLOUD_QUALITY.immersive.lightSteps);
  assert.equal(CLOUD_QUALITY.immersive.steps, 32);
});

test('weather texture is seed/address-specific, exact-date replayable, and finite at signed far-future dates', () => {
  const params={...terrestrial};
  const make=()=>new VolumetricClouds(params,new THREE.Group());
  const sun=new THREE.Vector3(1,.2,.3).normalize();
  const a=make(),b=make(),different=make();
  try {
    a.update('seed-a','planet/a',3700n*1_000_000_000n,sun);
    b.update('seed-a','planet/a',3700n*1_000_000_000n,sun);
    different.update('seed-b','planet/b',3700n*1_000_000_000n,sun);
    const expected=Uint8Array.from(a.weather.image.data);
    assert.deepEqual(b.weather.image.data,expected,'identical body and exact date reproduce weather bytes');
    assert.notDeepEqual(different.weather.image.data,expected,'seed/address changes the weather field');
    for(const t of [-(10n**100n),10n**100n]){
      a.update('seed-a','planet/a',t,sun);
      const first=Uint8Array.from(a.weather.image.data);
      b.update('seed-a','planet/a',t,sun);
      assert.deepEqual(b.weather.image.data,first,`weather replay is stable at ${t.toString()} ns`);
      assert.ok(first.every(Number.isFinite));
    }
  } finally { a.dispose();b.dispose();different.dispose(); }
});
