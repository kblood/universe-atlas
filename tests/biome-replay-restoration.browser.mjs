import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biome-lab.html';
const browser=await chromium.launch({headless:true,args:browserArgs});
const errors=[];
try{
  const source=await browser.newPage({viewport:{width:1280,height:900}});
  source.on('pageerror',error=>errors.push(error.message));
  await source.goto(base,{waitUntil:'networkidle'});
  await source.waitForFunction(()=>window.__biomeLab?.ready===true,undefined,{timeout:180000});

  const seed='replay-restoration-contract-20261023';
  await source.locator('#biome-seed').fill(seed);
  await source.locator('#primary-biome').selectOption('woodland');
  await source.locator('#blend-biome').selectOption('dry-scrub');
  await source.locator('#regenerate').click();
  await source.waitForFunction(value=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===value,seed,{timeout:180000});
  const availableRecipes=await source.locator('#inspect-recipe option').evaluateAll(options=>options.map(option=>option.value).filter(Boolean));
  assert.ok(availableRecipes.length,'blended patch exposes at least one recipe for a replay selection');
  const recipe=availableRecipes[0];
  await source.locator('#inspect-recipe').selectOption(recipe);
  await source.locator('#show-vegetation').uncheck();
  await source.locator('#oblique-view').click();

  const expected=await source.evaluate(()=>({
    config:window.__biomeLab.config,
    digest:window.__biomeLab.digest,
    recipe:document.querySelector('#inspect-recipe').value,
    vegetation:document.querySelector('#show-vegetation').checked,
    view:document.querySelector('#oblique-view').getAttribute('aria-pressed'),
    url:location.href,
  }));
  await source.evaluate(()=>{
    const input=document.querySelector('#biome-seed');
    input.value=String.fromCharCode(0xd800);
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await source.locator('#regenerate').click();
  const failedDraft=await source.evaluate(()=>(
    {
      config:window.__biomeLab.config,
      digest:window.__biomeLab.digest,
      recipe:document.querySelector('#inspect-recipe').value,
      blend:document.querySelector('#blend-biome').value,
      seed:document.querySelector('#biome-seed').value,
      noticeHidden:document.querySelector('#draft-settings-notice').hidden,
      status:document.querySelector('#status').textContent,
    }
  ));
  assert.deepEqual(failedDraft.config,expected.config,'failed replay regeneration keeps the applied patch settings');
  assert.equal(failedDraft.digest,expected.digest,'failed replay regeneration keeps the applied patch identity');
  assert.equal(failedDraft.recipe,expected.recipe,'failed replay regeneration preserves recipe inspection');
  assert.equal(failedDraft.blend,'dry-scrub','failed replay regeneration preserves the applied ecotone');
  assert.equal(failedDraft.seed,String.fromCharCode(0xd800),'invalid seed remains visible as a draft for correction');
  assert.equal(failedDraft.noticeHidden,false,'failed replay regeneration continues to distinguish draft settings');
  assert.match(failedDraft.status,/Could not generate biome patch: Biome seeds must not contain unpaired UTF-16 surrogates/);
  await source.locator('#discard-draft-settings').click();
  assert.equal(await source.locator('#biome-seed').inputValue(),seed,'discard restores the last applied replay seed');
  const replay=new URL(expected.url);
  assert.equal(replay.searchParams.get('seed'),seed);
  assert.equal(replay.searchParams.get('primary'),'woodland');
  assert.equal(replay.searchParams.get('blend'),'dry-scrub');
  assert.equal(replay.searchParams.get('view'),'oblique');
  assert.equal(replay.searchParams.get('vegetation'),'0');
  assert.equal(replay.searchParams.get('recipe'),recipe);
  assert.ok(replay.searchParams.get('biomeVersion'));

  const restored=await browser.newPage({viewport:{width:1280,height:900}});
  restored.on('pageerror',error=>errors.push(error.message));
  await restored.goto(replay.href,{waitUntil:'networkidle'});
  await restored.waitForFunction(value=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===value,seed,{timeout:180000});
  const actual=await restored.evaluate(()=>({
    config:window.__biomeLab.config,
    digest:window.__biomeLab.digest,
    recipe:document.querySelector('#inspect-recipe').value,
    vegetation:document.querySelector('#show-vegetation').checked,
    view:document.querySelector('#oblique-view').getAttribute('aria-pressed'),
  }));
  assert.deepEqual(actual.config,expected.config,'replay restores the complete patch configuration');
  assert.equal(actual.digest,expected.digest,'replay restores deterministic patch identity');
  assert.equal(actual.recipe,expected.recipe,'replay restores selected recipe inspection');
  assert.equal(actual.vegetation,expected.vegetation,'replay restores vegetation visibility');
  assert.equal(actual.view,expected.view,'replay restores the named view');

  const noEcotone=new URL(replay.href);
  noEcotone.searchParams.set('seed','replay-without-ecotone-20261023');
  noEcotone.searchParams.set('primary','woodland');
  noEcotone.searchParams.delete('blend');
  noEcotone.searchParams.delete('recipe');
  noEcotone.searchParams.set('view','overhead');
  noEcotone.searchParams.set('vegetation','1');
  const single=await browser.newPage({viewport:{width:1280,height:900}});
  single.on('pageerror',error=>errors.push(error.message));
  await single.goto(noEcotone.href,{waitUntil:'networkidle'});
  await single.waitForFunction(()=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed==='replay-without-ecotone-20261023',undefined,{timeout:180000});
  const singleState=await single.evaluate(()=>({
    config:window.__biomeLab.config,
    digest:window.__biomeLab.digest,
    blend:document.querySelector('#blend-biome').value,
    view:document.querySelector('#overhead-view').getAttribute('aria-pressed'),
    vegetation:document.querySelector('#show-vegetation').checked,
    url:location.href,
  }));
  assert.deepEqual(singleState.config,{seed:'replay-without-ecotone-20261023',biome:'woodland',sizeM:128,originX:-64,originZ:-64});
  assert.equal(singleState.blend,'','omitted ecotone restores the single-biome choice');
  assert.equal(singleState.view,'true','replay restores overhead view without an ecotone');
  assert.equal(singleState.vegetation,true);
  assert.equal(new URL(singleState.url).searchParams.has('blend'),false,'canonical single-biome replay omits blend');

  const partialUrl=new URL(base);
  partialUrl.search='?seed=partial-replay-valid-seed&primary=unknown-biome&blend=unknown-blend&view=orbit&vegetation=maybe&recipe=missing-recipe';
  const partial=await browser.newPage({viewport:{width:1280,height:900}});
  partial.on('pageerror',error=>errors.push(error.message));
  await partial.goto(partialUrl.href,{waitUntil:'networkidle'});
  await partial.waitForFunction(()=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed==='partial-replay-valid-seed',undefined,{timeout:180000});
  const partialState=await partial.evaluate(()=>(
    {
      config:window.__biomeLab.config,
      seed:document.querySelector('#biome-seed').value,
      primary:document.querySelector('#primary-biome').value,
      blend:document.querySelector('#blend-biome').value,
      status:document.querySelector('#status').textContent,
      versionNotice:document.querySelector('#replay-version-notice').textContent,
      canonicalUrl:location.href,
    }
  ));
  assert.equal(partialState.config.seed,'partial-replay-valid-seed','valid replay fields still apply');
  assert.equal(partialState.seed,'partial-replay-valid-seed');
  assert.equal(partialState.config.biome,partialState.primary,'the visible primary selection matches the applied patch');
  assert.equal(partialState.blend,'','invalid blend falls back to the single-biome patch');
  assert.match(partialState.status,/Ignored invalid replay parameters: primary, blend, view, vegetation, recipe/);
  assert.match(partialState.versionNotice,/no biome generator version/,'the original missing version remains visible after URL canonicalization');
  const canonicalPartial=new URL(partialState.canonicalUrl);
  assert.equal(canonicalPartial.searchParams.get('seed'),'partial-replay-valid-seed');
  assert.equal(canonicalPartial.searchParams.get('primary'),partialState.primary);
  assert.equal(canonicalPartial.searchParams.has('blend'),false,'invalid replay input is omitted from the copied canonical state');

  const unavailableRecipeUrl=new URL(base);
  unavailableRecipeUrl.search='?seed=unavailable-recipe-replay-seed&primary=ice-margin&recipe=understory-palm&biomeVersion=previous-biome-catalog';
  await partial.goto(unavailableRecipeUrl.href,{waitUntil:'networkidle'});
  await partial.waitForFunction(()=>window.__biomeLab?.ready===true
    &&window.__biomeLab.config.seed==='unavailable-recipe-replay-seed',undefined,{timeout:180000});
  const unavailableRecipe=await partial.evaluate(()=>(
    {
      config:window.__biomeLab.config,
      selected:document.querySelector('#inspect-recipe').value,
      status:document.querySelector('#status').textContent,
      versionNotice:document.querySelector('#replay-version-notice').textContent,
      url:location.href,
    }
  ));
  assert.equal(unavailableRecipe.config.biome,'ice-margin');
  assert.equal(unavailableRecipe.selected,'','catalogued recipe absent from the applied biome is not selected');
  assert.match(unavailableRecipe.status,/Ignored invalid replay parameter: recipe/,
    'a catalogued recipe with no placements in this biome is reported as invalid replay input');
  assert.equal(new URL(unavailableRecipe.url).searchParams.has('recipe'),false,
    'an unavailable recipe is removed from the canonical replay link');
  assert.match(unavailableRecipe.versionNotice,/differs from the current version/,
    'a stale generator version remains visible when its recipe is absent from the current biome catalog');
  assert.notEqual(new URL(unavailableRecipe.url).searchParams.get('biomeVersion'),'previous-biome-catalog',
    'the canonical replay identifies the generator version that actually produced the displayed current patch');

  const ambiguousUrl=new URL(base);
  ambiguousUrl.search='?seed=ambiguous-replay-version-seed&primary=woodland&biomeVersion=older&biomeVersion=newer';
  await partial.goto(ambiguousUrl.href,{waitUntil:'networkidle'});
  await partial.waitForFunction(()=>window.__biomeLab?.ready===true
    &&window.__biomeLab.config.seed==='ambiguous-replay-version-seed',undefined,{timeout:180000});
  const ambiguousVersion=await partial.evaluate(()=>({
    config:window.__biomeLab.config,
    notice:document.querySelector('#replay-version-notice').textContent,
  }));
  assert.equal(ambiguousVersion.config.biome,'woodland','valid replay settings still apply with ambiguous version metadata');
  assert.match(ambiguousVersion.notice,/repeated biome generator versions, so its version is ambiguous/);
  assert.match(ambiguousVersion.notice,/This lab uses/);

  const duplicateControlsUrl=new URL(base);
  for(const [key,values] of [
    ['seed',['ambiguous-first-seed','ambiguous-second-seed']],
    ['primary',['wetland','rainforest']],
    ['blend',['dry-scrub','coast']],
    ['view',['overhead','oblique']],
    ['vegetation',['0','1']],
    ['recipe',[recipe,recipe]],
  ])for(const value of values)duplicateControlsUrl.searchParams.append(key,value);
  duplicateControlsUrl.searchParams.set('biomeVersion',replay.searchParams.get('biomeVersion'));
  await partial.goto(duplicateControlsUrl.href,{waitUntil:'networkidle'});
  await partial.waitForFunction(()=>window.__biomeLab?.ready===true
    &&window.__biomeLab.config.seed==='LETHRA-BIOME-01',undefined,{timeout:180000});
  const duplicateControls=await partial.evaluate(()=>(
    {
      config:window.__biomeLab.config,
      seed:document.querySelector('#biome-seed').value,
      primary:document.querySelector('#primary-biome').value,
      blend:document.querySelector('#blend-biome').value,
      groundView:document.querySelector('#ground-view').getAttribute('aria-pressed'),
      vegetation:document.querySelector('#show-vegetation').checked,
      recipe:document.querySelector('#inspect-recipe').value,
      status:document.querySelector('#status').textContent,
      url:location.href,
    }
  ));
  assert.equal(duplicateControls.seed,'LETHRA-BIOME-01','ambiguous replay seeds fall back to the lab default');
  assert.equal(duplicateControls.config.seed,duplicateControls.seed);
  assert.equal(duplicateControls.primary,'woodland','ambiguous primary values do not select either submitted biome');
  assert.equal(duplicateControls.blend,'','ambiguous ecotone values fall back to no blend');
  assert.equal(duplicateControls.groundView,'true','ambiguous view values fall back to ground inspection');
  assert.equal(duplicateControls.vegetation,true,'ambiguous vegetation values fall back to the default visible state');
  assert.equal(duplicateControls.recipe,'','ambiguous recipe values do not select either submitted recipe');
  assert.match(duplicateControls.status,/Ignored invalid replay parameters: seed, primary, blend, view, vegetation, recipe/);
  const canonicalDuplicate=new URL(duplicateControls.url);
  assert.deepEqual(canonicalDuplicate.searchParams.getAll('seed'),['LETHRA-BIOME-01']);
  assert.deepEqual(canonicalDuplicate.searchParams.getAll('primary'),['woodland']);
  for(const key of ['blend','recipe'])assert.deepEqual(canonicalDuplicate.searchParams.getAll(key),[],`${key} duplicates are removed from the canonical replay URL`);
  assert.deepEqual(canonicalDuplicate.searchParams.getAll('view'),['ground']);
  assert.deepEqual(canonicalDuplicate.searchParams.getAll('vegetation'),['1']);

  await Promise.all([source.close(),restored.close(),single.close(),partial.close()]);
  const retryUrl=new URL(replay.href);
  retryUrl.searchParams.set('keep','retry-contract');
  const retry=await browser.newPage({viewport:{width:1280,height:900}});
  retry.on('pageerror',error=>errors.push(error.message));
  await retry.addInitScript(()=>{
    const original=History.prototype.replaceState;
    window.__allowReplayReplace=false;window.__replayReplaceAttempts=0;
    History.prototype.replaceState=function(...args){
      window.__replayReplaceAttempts++;
      if(!window.__allowReplayReplace)throw new DOMException('controlled replay URL update failure','SecurityError');
      return original.apply(this,args);
    };
  });
  await retry.goto(retryUrl.href,{waitUntil:'networkidle'});
  await retry.waitForFunction(value=>window.__biomeLab?.ready===true
    &&window.__biomeLab.config.seed===value
    &&document.querySelector('#replay-sync-status').hidden===false,seed,{timeout:180000});
  const beforeRetry=await retry.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    status:document.querySelector('#replay-sync-status').textContent,hidden:document.querySelector('#replay-sync-status').hidden,
    url:location.href,attempts:window.__replayReplaceAttempts}));
  assert.deepEqual(beforeRetry.config,expected.config,'failed URL synchronization does not roll back the applied biome patch');
  assert.equal(beforeRetry.digest,expected.digest,'failed URL synchronization retains deterministic patch identity');
  assert.match(beforeRetry.status,/browser address could not be updated/i);
  assert.equal(beforeRetry.hidden,false);
  assert.ok(beforeRetry.attempts>0);
  assert.equal(beforeRetry.url,retryUrl.href,'failed URL synchronization leaves the caller URL available for retry');
  await retry.evaluate(()=>{window.__allowReplayReplace=true;});
  await retry.locator('#ground-view').click();
  await retry.waitForFunction(()=>document.querySelector('#replay-sync-status').hidden
    &&new URL(location.href).searchParams.get('view')==='ground'
    &&new URL(location.href).searchParams.get('keep')==='retry-contract');
  const afterRetry=await retry.evaluate(()=>({config:window.__biomeLab.config,digest:window.__biomeLab.digest,
    view:document.querySelector('#ground-view').getAttribute('aria-pressed'),url:location.href}));
  assert.deepEqual(afterRetry.config,expected.config,'retrying URL synchronization leaves the applied patch unchanged');
  assert.equal(afterRetry.digest,expected.digest);
  assert.equal(afterRetry.view,'true');
  assert.equal(new URL(afterRetry.url).searchParams.get('keep'),'retry-contract');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,base,seed,digest:actual.digest,recipe,ecotone:'dry-scrub',singleBiomeDigest:singleState.digest,partialReplay:partialState.config,
    duplicateReplayControlsRejected:true,replaySyncRetry:true}));
}finally{
  await browser.close();
}
