import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {ForestAssetSource,validateForestBundle} from '../src/forest-asset-source.ts';
import {parseUniqueJson} from '../src/unique-json.ts';
import {prepareTreeLODPair} from '../src/tree-asset.ts';
import {decodeTreeFoliageSidecar} from '../src/tree-foliage-sidecar.ts';
const root=new URL('../public/assets/forest/desktop-v1/',import.meta.url);
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
test('packaged forest retains every declared byte and the upstream notice',async()=>{
  const bytes=await readFile(new URL('forest-bundle-manifest.json',root)),manifest=validateForestBundle(parseUniqueJson(bytes.toString('utf8')));
  assert.equal(hash(bytes),'21925ae3e5d5a38aefdde2df0901c1325ed80aae18640254eb62ba39e23545da');
  const resources=new Map();
  function visit(value){if(!value||typeof value!=='object')return;
    if(typeof value.path==='string'&&Number.isInteger(value.bytes)&&typeof value.sha256==='string'){
      const old=resources.get(value.path);if(old){assert.equal(old.bytes,value.bytes);assert.equal(old.sha256,value.sha256);}
      resources.set(value.path,value);
    }
    else for(const child of Object.values(value))visit(child);
  }
  visit(manifest);assert.equal(resources.size,17);let total=0;
  for(const resource of resources.values()){
    const path=new URL(resource.path,root);assert.ok(path.href.startsWith(root.href));
    const data=await readFile(path);assert.equal(data.length,resource.bytes,resource.path);assert.equal(hash(data),resource.sha256,resource.path);total+=data.length;
  }
  assert.equal(total,manifest.delivery.filesBytes);
  assert.equal(manifest.provenance.thirdPartyLicenses[0].expression,'MIT');
  assert.ok(manifest.families.every(family=>family.license.expression==='NOASSERTION'));
});
test('forest package receipts bind family briefs across the bundle and sidecars',async()=>{
  const manifest=parseUniqueJson(await readFile(new URL('forest-bundle-manifest.json',root),'utf8'));
  for(const family of manifest.families){
    const briefBytes=await readFile(new URL(family.brief.path,root)),briefHash=hash(briefBytes);
    const brief=parseUniqueJson(briefBytes.toString('utf8'));
    assert.equal(family.briefSha256,briefHash,`${family.kind} bundle brief hash`);
    assert.equal(family.brief.sha256,briefHash,`${family.kind} brief resource hash`);
    assert.equal(family.familyManifest.sha256,hash(await readFile(new URL(family.familyManifest.path,root))),`${family.kind} family manifest hash`);
    const familyManifest=parseUniqueJson(await readFile(new URL(family.familyManifest.path,root),'utf8'));
    assert.equal(familyManifest.briefSha256,briefHash,`${family.kind} family manifest brief binding`);
    assert.equal(brief.provenance.sourceConsent,family.sourceConsent,`${family.kind} source consent`);
    assert.deepEqual(brief.provenance.generator,family.generator,`${family.kind} generator provenance`);
    assert.equal(manifest.provenance.briefs.find(item=>item.kind===family.kind)?.sha256,briefHash,`${family.kind} bundle provenance brief binding`);
    for(const resource of family.assetctlPackageManifests){
      const sidecar=parseUniqueJson(await readFile(new URL(resource.path,root),'utf8'));
      assert.equal(sidecar.provenance.brief.sha256,briefHash,`${family.kind} assetctl brief binding`);
      assert.deepEqual(sidecar.asset.license,family.license,`${family.kind} asset license`);
      assert.deepEqual(sidecar.asset.parentAssets,family.parentAssets,`${family.kind} parent assets`);
      assert.equal(sidecar.asset.version,manifest.version,`${family.kind} package version`);
    }
  }
});
test('normal bundle loader parses both actual GLB pairs with matching offline foliage data',async()=>{
  const remote=new URL('https://atlas.invalid/assets/forest/desktop-v1/');
  const source=new ForestAssetSource(new URL('forest-bundle-manifest.json',remote),async(url,options)=>{
    assert.equal(options.redirect,'error');assert.ok(String(url).startsWith(remote.href));
    return new Response(await readFile(new URL(String(url).slice(remote.href.length),root)));
  });
  const bundle=await source.load();assert.equal(bundle.bytes,25858788);
  for(const input of bundle.inputs){
    const pair=prepareTreeLODPair(input.lod0,input.lod1);
    const decoded=await decodeTreeFoliageSidecar(input.foliageMipSidecar,pair.foliagePng,.5);
    assert.equal(decoded.maxLevel,7);assert.equal(decoded.payloadBytes,5592064);
  }
  source.clear();assert.equal(source.diagnostics().retainedBytes,0);
});
