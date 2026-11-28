import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {prepareSmallCraftV2Authoring} from '../small-craft-v2-authoring.mjs';
import {runBlenderOperation} from '../blender.mjs';
import {validateAsset} from '../gltf.mjs';
import {workspaceRoot} from '../path-policy.mjs';
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';

const brief=resolve(workspaceRoot,'Assets/_assetctl/ship-lab-small-craft-v2-brief.json');
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');

// Intersect a vertical ray with the exported triangles, so visual regressions
// catch covered glass or a filled panel seam rather than trusting node labels.
function highestSurface(document,x,z){
  let highest={y:-Infinity,material:null};
  for(const node of document.getRoot().listNodes()){
    if(!node.getMesh())continue;
    const translation=node.getWorldTranslation();
    for(const primitive of node.getMesh().listPrimitives()){
      const positions=primitive.getAttribute('POSITION');
      const indices=primitive.getIndices().getArray();
      for(let i=0;i<indices.length;i+=3){
        const p=[0,1,2].map(j=>positions.getElement(indices[i+j],[]).map((v,k)=>v+translation[k]));
        const [a,b,c]=p;
        const denominator=(b[2]-c[2])*(a[0]-c[0])+(c[0]-b[0])*(a[2]-c[2]);
        if(Math.abs(denominator)<1e-10)continue;
        const u=((b[2]-c[2])*(x-c[0])+(c[0]-b[0])*(z-c[2]))/denominator;
        const v=((c[2]-a[2])*(x-c[0])+(a[0]-c[0])*(z-c[2]))/denominator;
        if(u < -1e-6 || v < -1e-6 || u+v>1+1e-6)continue;
        const y=u*a[1]+v*b[1]+(1-u-v)*c[1];
        if(y>highest.y)highest={y,material:primitive.getMaterial().getName()};
      }
    }
  }
  return highest;
}
test('small craft author rejects caller code, missing args and output escapes before launch',async()=>{
  await assert.rejects(prepareSmallCraftV2Authoring(['--input',brief,'--script','caller.py']),/accepts exactly/);
  await assert.rejects(prepareSmallCraftV2Authoring(['--input',brief]),/requires input and output/);
  await assert.rejects(prepareSmallCraftV2Authoring(['--input',brief,'--output',resolve(workspaceRoot,'Assets/outside-review')]),/under Assets/);
  await assert.rejects(prepareSmallCraftV2Authoring(['--input',brief,'--output',resolve(workspaceRoot,'Assets/_assetctl/../../outside-review')]),/under Assets/);
  await assert.rejects(prepareSmallCraftV2Authoring(['--input',brief.replace('v2-brief','v1-brief'),'--output',resolve(workspaceRoot,'Assets/_assetctl/invalid-v2-from-v1')]),/fixed version-2 brief/);
});
test('fixed craft operation exports valid attached modules, bounded geometry and preserves inputs',{skip:process.env.ASSETCTL_SMALL_CRAFT_V2_SMOKE!=='1'},async()=>{
  const output=resolve(workspaceRoot,`Assets/_assetctl/small-craft-v2-smoke-${Date.now()}-${process.pid}`);
  const before=await readFile(brief);
  const result=await runBlenderOperation('small-craft-kit-v2',['--input',brief,'--output',output]);
  assert.equal(result.ok,true);assert.equal(result.modules,10);
  const manifest=JSON.parse(await readFile(result.manifest,'utf8'));
  const bytes=await readFile(result.runtime);
  const gltf=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)).toString('utf8'));
  assert.equal(manifest.front,'-Z');assert.equal(manifest.materials,5);
  assert.ok(manifest.triangles<=12000);
  manifest.dimensionsM.forEach((value,i)=>assert.ok(value<=[5.9,3,8.3][i]+1e-5));
  assert.ok(Math.abs(manifest.boundsRuntime.min[1])<1e-5);
  assert.equal(new Set(manifest.modules.map(m=>m.name)).size,10);
  for(const module of manifest.modules){
    const root=gltf.nodes.find(n=>n.name===module.name);
    assert.ok(root,`missing root ${module.name}`);
    (root.translation??[0,0,0]).forEach((v,i)=>assert.ok(Math.abs(v-module.attachmentRuntime[i])<1e-5));
    assert.deepEqual(root.scale??[1,1,1],[1,1,1]);
    assert.deepEqual(root.rotation??[0,0,0,1],[0,0,0,1]);
    assert.equal(root.children.length,1);
    const surface=gltf.nodes[root.children[0]];
    assert.deepEqual(surface.translation??[0,0,0],[0,0,0]);
    assert.deepEqual(surface.scale??[1,1,1],[1,1,1]);
    assert.deepEqual(surface.rotation??[0,0,0,1],[0,0,0,1]);
    for(const primitive of gltf.meshes[surface.mesh].primitives)assert.ok(primitive.attributes.TEXCOORD_0!==undefined);
    module.collision.size.forEach(v=>assert.ok(v>0));
  }
  const document=await new NodeIO().registerExtensions(ALL_EXTENSIONS).readBinary(new Uint8Array(bytes));
  assert.equal(highestSurface(document,.3,-1).material,'MAT_craft_glazing','roof glass must be exposed');
  assert.equal(highestSurface(document,.2,-2.1).material,'MAT_craft_glazing','windshield must be exposed');
  assert.equal(highestSurface(document,1.15,.48).material,'MAT_craft_structure','panel gap must expose recessed structure');
  assert.equal(highestSurface(document,1.15,.54).material,'MAT_craft_ceramic','adjacent ceramic panel must remain visible');
  const report=await validateAsset(result.runtime);
  assert.equal(report.validation.valid,true);
  assert.equal(report.geometry.degenerateIndexedTriangles,0);
  assert.equal(report.geometry.triangles,manifest.triangles);
  assert.equal(hash(bytes),manifest.runtimeSha256);
  assert.deepEqual(await readFile(brief),before);
  assert.deepEqual(await readFile(resolve(output,'asset-brief.json')),before);
  const original=hash(await readFile(result.source));
  await assert.rejects(runBlenderOperation('small-craft-kit-v2',['--input',brief,'--output',output]),/fresh directory/);
  assert.equal(hash(await readFile(result.source)),original);
});

test('every recorded v1 source and artifact remains byte-for-byte unchanged',async()=>{
  const baseline=JSON.parse(await readFile(resolve(workspaceRoot,'Assets/_assetctl/ship-lab-small-craft-v2-v1-baseline.json'),'utf8'));
  for(const entry of baseline)assert.equal(hash(await readFile(entry.Path)),entry.Hash.toLowerCase(),entry.Path);
});
