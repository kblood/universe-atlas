import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LAB_STATE, parseCreatureLabState, creatureLabUrl, creatureLabReplayInputError, creatureLabTemplateMismatch, canonicalizeCreatureLabSeed } from '../src/creature-lab-state.ts';
import {faunaTemplateRevisionLocation} from '../src/fauna-template-revisions.ts';
import {creatureLabComposerInputError, creatureLabInputNotices, creatureLabLightInputError, COMPOSER_HERD_SIZES} from '../src/creature-lab-state.ts';
import {decodeComposerRecipe, encodeComposerRecipe, composerPreset, composerSpeciesEqual, COMPOSER_RECIPE_MAX_TEXT} from '../src/fauna-composer-recipe.ts';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';

test('primary Lab opens the canonical planet inspector while explicit legacy URLs remain intact',()=>{
  assert.equal(parseCreatureLabState('').mode,'skin');
  for(const mode of ['gallery','anatomy','arena','ancestry','skin','composer']){
    assert.equal(parseCreatureLabState(`?mode=${mode}`).mode,mode);
    assert.equal(parseCreatureLabState(new URL(creatureLabUrl('https://example.test/lab',{...DEFAULT_LAB_STATE,mode})).search).mode,mode);
  }
});

test('specimen URLs preserve identity, growth, frame, comparison and dated pose', () => {
  const state = { ...DEFAULT_LAB_STATE, seed: 'A & B/æ', profile: 'cold', species: 'world/animal:2', mode: 'skin', variant: 3,
    growth: 'juvenile', frame: 'head', family: 'winged', view: 'side', pose: 'walk', time: 47.25, date: -91, compare: true, compareVariant: 2, compareGrowth: 'adult', neutral: true, skeleton: true };
  const url = new URL(creatureLabUrl('https://example.test/nested/creature-lab.html?old=1#old', state));
  assert.equal(url.pathname, '/nested/creature-lab.html'); assert.equal(url.hash, ''); assert.equal(url.searchParams.has('old'), false);
  assert.deepEqual(parseCreatureLabState(url.search), state);
});
test('malformed shared state is bounded before generation or posing', () => {
  const state = parseCreatureLabState('?profile=bogus&mode=typo&variant=99&compareVariant=-4&time=Infinity&date=-999999&growth=bad&pose=bad&frame=bad&compare=true&seed=%00%0A');
  assert.equal(state.variant, 3); assert.equal(state.compareVariant, 0); assert.equal(state.date, -20000);
  assert.equal(state.time, 0); assert.equal(state.compare, false); assert.equal(state.seed, DEFAULT_LAB_STATE.seed);
  assert.equal(state.profile, 'temperate'); assert.equal(state.mode, 'skin'); assert.equal(state.pose, 'dated');
  assert.equal(parseCreatureLabState('?variant=1.9&time=999').variant, 1);
  assert.equal(parseCreatureLabState('?variant=1.9&time=999').time, 120);
  assert.equal(parseCreatureLabState(`?seed=${'x'.repeat(200)}`).seed.length, 160);
  assert.deepEqual(parseCreatureLabState(''), DEFAULT_LAB_STATE);
});

test('Creature Lab seed identity preserves complete Unicode scalars at its UTF-16 limit',()=>{
  const astral='🪐';
  assert.equal(canonicalizeCreatureLabSeed('a'.repeat(158)+astral,'fallback'),'a'.repeat(158)+astral,
    'a valid surrogate pair ending at the 160-code-unit limit stays intact');
  assert.equal(canonicalizeCreatureLabSeed('a'.repeat(159)+astral,'fallback'),'a'.repeat(159),
    'truncation drops the whole pair instead of producing half an astral character');
  assert.equal(canonicalizeCreatureLabSeed(` A\uD800B\uDC00C\u0000\t `,'fallback'),'ABC',
    'unpaired surrogates and control characters cannot enter a generated seed');
  const seed='fauna-'.repeat(25)+'🪐',state={...DEFAULT_LAB_STATE,seed};
  assert.equal(new URL(creatureLabUrl('https://example.test/lab',state)).searchParams.get('seed'),seed);
  assert.equal(parseCreatureLabState(new URL(creatureLabUrl('https://example.test/lab',state)).search).seed,seed,
    'valid Unicode seed identity survives link export and replay');
});

test('Creature Lab reports duplicate seed identity while preserving its established first-value resolution',()=>{
  const query='?mode=skin&seed=PRIMARY-SPECIMEN&seed=SECONDARY-SPECIMEN';
  assert.equal(parseCreatureLabState(query).seed,'PRIMARY-SPECIMEN');
  assert.ok(creatureLabInputNotices(query).includes(
    'Seed identity: repeated seed parameter; using the first supplied value.'));
  const unique='?mode=skin&seed=PRIMARY-SPECIMEN';
  assert.equal(creatureLabInputNotices(unique).some(notice=>notice.startsWith('Seed identity:')),false,
    'a normal single-seed link does not show a duplicate-seed warning');
});

test('Creature Lab discloses duplicate mode values and keeps the documented first choice',()=>{
  const query='?mode=gallery&mode=composer';
  assert.equal(parseCreatureLabState(query).mode,'gallery');
  assert.ok(creatureLabInputNotices(query).includes(
    'Lab mode: repeated mode parameter; using the first supplied value.'));
  assert.equal(creatureLabInputNotices('?mode=gallery').some(notice=>notice.startsWith('Lab mode:')),false,
    'a unique mode does not show an ambiguity warning');
});

test('planetary specimen links disclose repeated Biosphere generation and date inputs',()=>{
  const query='?mode=skin&seed=APPLIED&profile=arid&profile=cold&species=species-a&species=species-b&date=-5&date=10';
  const notices=creatureLabInputNotices(query);
  assert.equal(parseCreatureLabState(query).profile,'arid');
  assert.equal(parseCreatureLabState(query).species,'species-a');
  assert.equal(parseCreatureLabState(query).date,-5);
  assert.match(notices.join(' '),/Biosphere input: repeated profile, species, date parameters; using the first supplied value for each\./);
  assert.ok(notices.some(notice=>notice.startsWith('Biosphere version:')),
    'the same specimen link identifies that its generator version is implicit');
  assert.equal(creatureLabInputNotices('?mode=skin&seed=APPLIED&profile=arid&species=species-a&date=-5')
    .some(notice=>notice.startsWith('Biosphere input:')),false,'unique Biosphere inputs do not warn');
  assert.equal(creatureLabInputNotices('?mode=composer&profile=arid&profile=cold&species=species-a&species=species-b&date=-5&date=10')
    .some(notice=>notice.startsWith('Biosphere input:')),false,'Composer mode does not consume these Biosphere fields');
});

test('authored reference URLs retain six bounded morph controls and source selection', () => {
  const state = { ...DEFAULT_LAB_STATE, mode: 'skin', source: 'blender-reference', assetHash: 'a1'.repeat(32), pose: 'neutral', compare: true,
    bodyCondition: -.8, neckLength: .5, legLength: -1, muzzleLength: 1, earSize: .23, juvenile: .6 };
  assert.deepEqual(parseCreatureLabState(new URL(creatureLabUrl('https://example.test/lab', state)).search), state);
  const invalid = parseCreatureLabState('?source=https://untrusted.test/a.glb&bodyCondition=7&neckLength=-8&legLength=NaN&muzzleLength=Infinity&earSize=.4&juvenile=-1');
  assert.equal(invalid.source, 'procedural');
  assert.equal(invalid.bodyCondition, 1); assert.equal(invalid.neckLength, -1);
  assert.equal(invalid.legLength, 0); assert.equal(invalid.muzzleLength, 0);
  assert.equal(invalid.earSize, .4); assert.equal(invalid.juvenile, 0);
  assert.equal(parseCreatureLabState('?assetHash=invalid').assetHash, '');
  assert.equal(parseCreatureLabState(`?assetHash=${'AB'.repeat(32)}`).assetHash, 'ab'.repeat(32));
});

test('recipe and trait locks round-trip alongside authoritative manual values and pinned asset revision', () => {
  const state = {...DEFAULT_LAB_STATE, source: 'blender-reference', templateRecipe: 'deer-individual-1',
    morphLocks: 'bodyCondition,juvenile', bodyCondition: -.873, neckLength: .777, juvenile: .37, assetHash: 'ef'.repeat(32)};
  const replay = parseCreatureLabState(new URL(creatureLabUrl('https://example.test/lab', state)).search);
  assert.deepEqual(replay, state, 'parsing never regenerates stored morphology');
  const malformed = parseCreatureLabState('?templateRecipe=unknown-v99&morphLocks=earSize,bogus,juvenile,earSize,__proto__,bodyCondition');
  assert.equal(malformed.templateRecipe, 'manual');
  assert.equal(malformed.morphLocks, 'bodyCondition,earSize,juvenile');
  const legacy = parseCreatureLabState('?source=blender-reference&bodyCondition=.44&juvenile=.3');
  assert.equal(legacy.templateRecipe, 'manual'); assert.equal(legacy.morphLocks, '');
  assert.equal(legacy.bodyCondition, .44); assert.equal(legacy.juvenile, .3);
});

test('Creature Lab navigation links meet the 44px touch target through tablet widths', async () => {
  const html=readFileSync(new URL('../creature-lab.html',import.meta.url),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const css=readFileSync(new URL('../src/creature-lab.css',import.meta.url),'utf8');
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844}});
    await page.setContent(html);
    await page.addStyleTag({content:css});
    for(const width of [320,390,520,521,560,561,680,768,850]){
      await page.setViewportSize({width,height:844});
      const result=await page.evaluate(()=>({documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,
        links:[...document.querySelectorAll('.topbar>a,.topbar nav a,#archive-notice a')]
          .filter(link=>link.getClientRects().length)
          .map(link=>({href:link.getAttribute('href'),height:link.getBoundingClientRect().height}))}));
      assert.ok(result.documentWidth<=result.viewportWidth,`document overflows horizontally at ${width}px`);
      for(const link of result.links)assert.ok(link.height>=44,`${link.href} is ${link.height}px at ${width}px`);
    }
  }finally{await browser.close();}
});

test('version 2 replay pins GLB and sidecar bytes; legacy GLB-only pins remain explicit',()=>{
  const state={...DEFAULT_LAB_STATE,source:'blender-reference',replayVersion:2,assetHash:'ab'.repeat(32),sidecarHash:'cd'.repeat(32),bodyCondition:.4};
  const query=new URL(creatureLabUrl('https://example.test/lab',state)).search;
  assert.deepEqual(parseCreatureLabState(query),state);assert.equal(creatureLabReplayInputError(query),null);
  assert.equal(creatureLabTemplateMismatch(state,{sourceHash:state.assetHash,sidecarHash:state.sidecarHash}),null);
  assert.match(creatureLabTemplateMismatch(state,{sourceHash:state.assetHash,sidecarHash:'ef'.repeat(32)}),/sidecar revision/);
  assert.match(creatureLabTemplateMismatch(state,{sourceHash:'ef'.repeat(32),sidecarHash:state.sidecarHash}),/GLB revision/);
  const legacyQuery=`?source=blender-reference&assetHash=${state.assetHash}`,legacy=parseCreatureLabState(legacyQuery);
  assert.equal(legacy.replayVersion,1);assert.equal(legacy.sidecarHash,'');assert.equal(creatureLabReplayInputError(legacyQuery),null);
  assert.equal(creatureLabTemplateMismatch(legacy,{sourceHash:state.assetHash,sidecarHash:'ef'.repeat(32)}),null,'Legacy GLB pin makes no sidecar pin claim');
  assert.equal(parseCreatureLabState('?sidecarHash='+state.sidecarHash.toUpperCase()).sidecarHash,state.sidecarHash);
  for(const suffix of ['&sidecarHash=bad','&replayVersion=3','&replayVersion=2','&sidecarHash='+state.sidecarHash+'&sidecarHash='+state.sidecarHash])assert.ok(creatureLabReplayInputError(legacyQuery+suffix),'Malformed/incomplete pins must not silently become legacy');
  assert.equal(parseCreatureLabState('?sidecarHash=bad').sidecarHash,'');
});

test('retained fauna resolver uses only registered local paths and complete revision pairs',()=>{
  const pins={assetHash:'AB'.repeat(32),sidecarHash:'CD'.repeat(32)},route=faunaTemplateRevisionLocation('deer-doe-v1',pins);
  assert.equal(route.retained,true);assert.equal(route.runtimePath,`assets/fauna/deer-doe-v1/revisions/${pins.assetHash.toLowerCase()}/${pins.sidecarHash.toLowerCase()}/deer-doe.glb`);
  assert.equal(route.sidecarPath,route.relativeRoot+'fauna-template.json');
  for(const assetHash of['','ab'.repeat(32)])assert.equal(faunaTemplateRevisionLocation('deer-doe-v1',{assetHash,sidecarHash:''}).runtimePath,'assets/fauna/deer-doe-v1/deer-doe.glb','Legacy GLB-only links retain default resolution and later GLB guard');
  for(const value of['../else','https://example.test/evil','0'.repeat(63),'a/'.repeat(32)])assert.throws(()=>faunaTemplateRevisionLocation('deer-doe-v1',{...pins,sidecarHash:value}),/hash/);
  for(const key of ['unknown','__proto__','toString'])assert.throws(()=>faunaTemplateRevisionLocation(key,pins),/Unknown/);
  assert.throws(()=>faunaTemplateRevisionLocation('deer-doe-v1',{assetHash:'',sidecarHash:pins.sidecarHash}),/requires/);
});

// ---- Composer herd and review lighting (fauna variation round, WP5)

const composerState = extra => ({...DEFAULT_LAB_STATE, mode: 'composer', recipe: encodeComposerRecipe(composerPreset('giraffe')), ...extra});
const share = state => new URL(creatureLabUrl('https://example.test/creature-lab.html', state));

test('Gallery, Anatomy and Ancestry links round-trip normalized scale on and off; toggling changes the URL', () => {
  for (const mode of ['gallery', 'anatomy', 'ancestry']) {
    const urls = [false, true].map(normalize => {
      const state = {...DEFAULT_LAB_STATE, mode, normalize}, url = share(state);
      assert.equal(url.searchParams.get('normalize'), normalize ? '1' : '0', mode);
      assert.deepEqual(parseCreatureLabState(url.search), state);
      return url.href;
    });
    assert.notEqual(urls[0], urls[1], `${mode}: scale toggle changes the URL`);
  }
});

test('Skin, Arena and Composer ignore and omit normalized scale to preserve actual metres', () => {
  for (const mode of ['skin', 'arena', 'composer']) {
    for (const normalize of [false, true]) {
      const url = share({...DEFAULT_LAB_STATE, mode, normalize});
      assert.equal(url.searchParams.has('normalize'), false, mode);
      assert.equal(parseCreatureLabState(url.search).normalize, false, mode);
    }
    assert.equal(parseCreatureLabState(`?mode=${mode}&normalize=1`).normalize, false, mode);
  }
});

test('legacy links and malformed normalized scale values default to unchecked', () => {
  assert.equal(DEFAULT_LAB_STATE.normalize, false);
  assert.equal(parseCreatureLabState('').normalize, false);
  assert.equal(parseCreatureLabState('?normalize=1').normalize, false);
  assert.equal(parseCreatureLabState('?mode=typo&normalize=1').normalize, false);
  for (const mode of ['gallery', 'anatomy', 'ancestry']) {
    const legacy = parseCreatureLabState(`?mode=${mode}`);
    assert.equal(legacy.normalize, false, mode);
    for (const normalize of ['', 'true', 'false', 'yes', 'on', '-1', '2', '01', '1.0', ' 1', '1 ', 'NaN', 'Infinity']) {
      const q = new URLSearchParams({mode, normalize});
      assert.deepEqual(parseCreatureLabState(q), legacy, `${mode}: normalize=${JSON.stringify(normalize)}`);
    }
  }
});

test('Arena links round-trip gait, terrain and actor count; each option changes the URL', () => {
  const state = {...DEFAULT_LAB_STATE, mode: 'arena', gait: 'run', terrain: 'steps', actorCount: 16};
  const url = share(state);
  assert.equal(url.searchParams.get('gait'), 'run');
  assert.equal(url.searchParams.get('terrain'), 'steps');
  assert.equal(url.searchParams.get('actorCount'), '16');
  assert.deepEqual(parseCreatureLabState(url.search), state);
  for (const [key, values] of Object.entries({gait: ['idle', 'walk', 'run'], terrain: ['flat', 'slope', 'steps'], actorCount: [1, 8, 16]})) {
    const urls = values.map(value => {
      const changed = {...state, [key]: value}, link = share(changed);
      assert.deepEqual(parseCreatureLabState(link.search), changed);
      return link.href;
    });
    assert.equal(new Set(urls).size, values.length, `${key}: every option has a distinct URL`);
  }
});

test('non-Arena links omit all Arena settings, including nondefault values', () => {
  for (const mode of ['gallery', 'anatomy', 'ancestry', 'skin', 'composer']) {
    const url = share({...DEFAULT_LAB_STATE, mode, gait: 'run', terrain: 'steps', actorCount: 16});
    for (const key of ['gait', 'terrain', 'actorCount']) assert.equal(url.searchParams.has(key), false, `${mode}: ${key}`);
  }
});

test('legacy Arena links default to walk on flat terrain with one actor; malformed options use the same defaults', () => {
  const legacy = parseCreatureLabState('?mode=arena');
  assert.equal(legacy.gait, 'walk'); assert.equal(legacy.terrain, 'flat'); assert.equal(legacy.actorCount, 1);
  const invalid = {
    gait: ['', 'RUN', ' walk', 'walk ', 'fly', '1'],
    terrain: ['', 'SLOPE', 'flat ', ' steps', 'rough', '1'],
    actorCount: ['', '0', '-8', '2', '7.9', '8.1', '17', '999', '8.0', '16.0', '08', '1e0', '0x8', '+8', ' 8', '8 ', 'NaN', 'Infinity'],
  };
  for (const [key, values] of Object.entries(invalid)) for (const value of values) {
    const q = new URLSearchParams({mode: 'arena', [key]: value});
    assert.deepEqual(parseCreatureLabState(q), legacy, `${key}=${JSON.stringify(value)}`);
  }
});

test('herd and light round-trip through composer links; light also through planet-skin links', () => {
  for (const herd of COMPOSER_HERD_SIZES) for (const light of ['studio', 'planet-noon', 'planet-evening']) {
    const state = composerState({herd, light, time: 3.5, view: 'side'}), url = share(state);
    assert.equal(url.searchParams.get('herd'), String(herd)); assert.equal(url.searchParams.get('light'), light);
    assert.deepEqual(parseCreatureLabState(url.search), state);
    assert.equal(creatureLabComposerInputError(url.search), null); assert.deepEqual(creatureLabInputNotices(url.search), []);
  }
  const skin = {...DEFAULT_LAB_STATE, mode: 'skin', species: 'w/a:1', light: 'planet-noon'}, skinUrl = share(skin);
  assert.equal(skinUrl.searchParams.get('light'), 'planet-noon'); assert.equal(skinUrl.searchParams.has('herd'), false, 'herd is composer-only');
  assert.deepEqual(parseCreatureLabState(skinUrl.search), skin);
  const gallery = share({...DEFAULT_LAB_STATE, mode: 'gallery'});
  assert.equal(gallery.searchParams.has('light'), false, 'modes without the lighting control do not write it');
  assert.equal(parseCreatureLabState('').herd, 1); assert.equal(parseCreatureLabState('').light, 'studio');
});

test('a repeated herd or light parameter rejects the link', () => {
  const url = share(composerState({herd: 6, light: 'planet-noon'}));
  for (const key of ['herd', 'light']) {
    const q = new URLSearchParams(url.search); q.append(key, q.get(key));
    assert.match(creatureLabComposerInputError(q), new RegExp(`repeated ${key}`));
  }
  const skin = share({...DEFAULT_LAB_STATE, mode: 'skin', light: 'studio'}).searchParams; skin.append('light', 'planet-noon');
  assert.match(creatureLabLightInputError(skin), /repeated light/);
  assert.equal(creatureLabLightInputError(share({...DEFAULT_LAB_STATE, mode: 'skin'}).search), null);
});

test('an unsupported herd size or lighting falls back with a visible notice', () => {
  const q = '?mode=composer&herd=7&light=disco';
  const state = parseCreatureLabState(q);
  assert.equal(state.herd, 1); assert.equal(state.light, 'studio');
  assert.equal(creatureLabComposerInputError(q), null, 'falls back, does not reject');
  const notices = creatureLabInputNotices(q);
  assert.equal(notices.length, 2); assert.match(notices[0], /Herd size "7".*1, 6, 9 or 12/); assert.match(notices[1], /Lighting "disco"/);
  for (const bad of ['0', '6.0', '-6', '120', 'x', '']) assert.equal(parseCreatureLabState(`?mode=composer&herd=${bad}`).herd, 1, bad);
  assert.deepEqual(creatureLabInputNotices('?mode=gallery&herd=7&light=x'), [], 'legacy modes ignore composer-only keys');
});

test('a v1 recipe link opens and re-shares as v4 with the same species', () => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/composer-v1-links.json', import.meta.url), 'utf8'));
  const giraffe = fixture.presets.find(p => p.id === 'giraffe');
  const opened = parseCreatureLabState(`?mode=composer&recipe=${encodeURIComponent(giraffe.text)}&time=1.25`);
  assert.ok(opened.recipe.startsWith('v1*')); assert.equal(opened.herd, 1); assert.equal(opened.light, 'studio');
  const decoded = decodeComposerRecipe(opened.recipe);
  assert.equal(decoded.error, null); assert.deepEqual(decoded.issues, []);
  assert.ok(composerSpeciesEqual(decoded.recipe, composerPreset('giraffe')), 'old preset link still names the preset');
  // The Lab re-shares what it decoded: always version 4.
  const reshared = share({...opened, recipe: encodeComposerRecipe(decoded.recipe)});
  assert.match(reshared.searchParams.get('recipe'), /^v4\*/);
  assert.equal(reshared.searchParams.get('light'), 'studio');
  assert.deepEqual(decodeComposerRecipe(reshared.searchParams.get('recipe')).recipe, decoded.recipe);
});

test('a legacy planetary link gains no composer keys when re-shared', () => {
  const legacy = '?seed=LETHRA-BIOSPHERE-01&profile=arid&species=w%2Fa%3A3&mode=anatomy&variant=2&growth=juvenile&time=4&date=-12';
  const state = parseCreatureLabState(legacy);
  for (const mode of ['anatomy', 'gallery', 'arena', 'ancestry', 'skin']) {
    const url = share({...state, mode});
    for (const key of ['recipe', 'compareRecipe', 'composerSeed', 'motion', 'herd']) assert.equal(url.searchParams.has(key), false, `${mode} ${key}`);
    assert.deepEqual(parseCreatureLabState(url.search), {...state, mode});
  }
});

test('an oversize recipe (1201 characters) still fails visibly instead of truncating', () => {
  const text = `v2*layout_biped*${'x'.repeat(COMPOSER_RECIPE_MAX_TEXT)}`.slice(0, COMPOSER_RECIPE_MAX_TEXT + 1);
  assert.equal(text.length, 1201);
  const state = parseCreatureLabState(`?mode=composer&recipe=${text}`);
  assert.equal(state.recipe.length, 1201, 'one character over the limit is kept');
  assert.match(decodeComposerRecipe(state.recipe).error, /longer than 1200/);
  assert.equal(parseCreatureLabState(`?mode=composer&recipe=${text}yyyy`).recipe.length, 1201);
});

test('preset identity is species-only; herd recipes are consecutive individuals with young every fourth', async () => {
  const {composerPresetOf, composerHerdRecipes, herdSeed} = await import('../src/creature-lab-composer.ts');
  const giraffe = composerPreset('giraffe');
  for (const change of [{individualSeed: 17}, {sex: 'female'}, {sex: 'male'}, {maturity: .4}, {condition: .5}, {individualSeed: 9999, maturity: .2}])
    assert.equal(composerPresetOf({...giraffe, ...change}), 'giraffe', JSON.stringify(change));
  assert.equal(composerPresetOf({...giraffe, neckLength: 1.2}), null, 'anatomy edit is a custom combination');
  assert.equal(composerPresetOf({...giraffe, pattern: 'spots'}), null, 'coat is part of the species');
  const herd = composerHerdRecipes({...giraffe, individualSeed: 0}, 12);
  assert.deepEqual(herd.map(r => r.individualSeed), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(herd.map(r => r.maturity), [1, 1, 1, .3, 1, 1, 1, .4, 1, 1, 1, .5]);
  assert.ok(herd.every(r => r.sex === 'auto' && composerSpeciesEqual(r, giraffe)));
  assert.deepEqual(composerHerdRecipes({...giraffe, individualSeed: 9998}, 6).map(r => r.individualSeed), [9998, 9999, 1, 2, 3, 4], 'wraps 9999 -> 1');
  assert.equal(herdSeed(40, 2), 42);
  assert.deepEqual(composerHerdRecipes({...giraffe, individualSeed: 5, sex: 'male'}, 1), [{...giraffe, individualSeed: 5, sex: 'male'}], 'one animal is the recipe itself');
  assert.equal(new Set(composerHerdRecipes(giraffe, 9).map(r => encodeComposerRecipe(r))).size, 9);
});

// ---- Face round (recipe v3, fauna-composer-face-1), WP6: Lab link handling and option hints

const baselineV2 = JSON.parse(readFileSync(new URL('./fixtures/composer-baseline-v2.json', import.meta.url), 'utf8'));
const v1Fixture = JSON.parse(readFileSync(new URL('./fixtures/composer-v1-links.json', import.meta.url), 'utf8'));
/** Opens `text` as the Lab does (URL -> state -> decode), re-shares it, and opens the re-shared link again. */
function labRoundTrip(text, extra = {}) {
  const opened = parseCreatureLabState(share(composerState({recipe: text, ...extra})).search);
  assert.equal(opened.recipe, text, 'the link carries the text unchanged');
  assert.equal(creatureLabComposerInputError(share(opened).search), null);
  const decoded = decodeComposerRecipe(opened.recipe);
  assert.equal(decoded.error, null, text.slice(0, 60));
  const reshared = share({...opened, recipe: encodeComposerRecipe(decoded.recipe)});
  const again = decodeComposerRecipe(parseCreatureLabState(reshared.search).recipe);
  return {opened, decoded, reshared, again};
}

test('v1, v2, v3 and v4 composer links round-trip through the Lab; re-shared links are v4 and stable', () => {
  const v1 = v1Fixture.presets.map(p => p.text), v2 = [...baselineV2.wild.slice(0, 64), ...baselineV2.coherent.slice(0, 64).map(c => c.encoded)];
  assert.ok(v1.length >= 9 && v1.every(t => t.startsWith('v1*'))); assert.ok(v2.length === 128 && v2.every(t => t.startsWith('v2*')));
  const v3 = ['dinosaur', 'turtle', 'giraffe', 'bird', 'ostrich', 'rhinoceros', 'ape', 'worm', 'centipede', 'shelled-giraffe-bird', 'trunked-centipede', 'winged-ape-rhino']
    .map(id => encodeComposerRecipe({...composerPreset(id), eyes: 'horizontal', iris: 'amber'}));
  v3.push(encodeComposerRecipe({...composerPreset('ape'), horns: 'nasal', eyes: 'compound', iris: 'red'}));
  // v3 text as the face round wrote it: the v4 text without the appended eyeRules key
  const asV3 = text => text.replace(/^v4\*/, 'v3*').replace(/\*eyeRules_\d+$/, '');
  const v3Texts = v3.map(asV3), v4 = [...v3, encodeComposerRecipe({...composerPreset('worm'), eyes: 'horizontal', eyeRules: 1}), encodeComposerRecipe({...composerPreset('giraffe'), eyes: 'cephalopod', iris: 'copper'})];
  assert.ok(v3Texts.every(t => t.startsWith('v3*') && !t.includes('eyeRules')) && v4.every(t => t.startsWith('v4*')));
  for (const text of [...v1, ...v2, ...v3Texts, ...v4]) {
    const {decoded, reshared, again} = labRoundTrip(text, {herd: 6, light: 'planet-noon'});
    const recipe = reshared.searchParams.get('recipe');
    assert.match(recipe, /^v4\*/);
    assert.deepEqual(again.recipe, decoded.recipe, 'the re-shared link builds the same animal');
    assert.deepEqual(again.issues, [], 'a re-shared v4 link carries no adjustments');
    assert.equal(encodeComposerRecipe(again.recipe), recipe, 'v4 text is a fixed point');
    assert.equal(reshared.searchParams.get('herd'), '6'); assert.equal(reshared.searchParams.get('light'), 'planet-noon');
    if (text.startsWith('v4*')) { assert.equal(recipe, text, 'a v4 link re-shares byte-identically'); assert.deepEqual(decoded.issues, []); }
    if (text.startsWith('v3*')) {
      // a v3 link upgrades to the current eye rules: same fields, eyeRules 2 appended
      assert.equal(recipe, `${text.replace(/^v3\*/, 'v4*')}*eyeRules_2`);
      assert.ok(decoded.issues.every(i => /^Eyes: upgraded to the current eye rules: /.test(i)), decoded.issues.join(' | '));
    }
  }
  // the worm with horizontal eyes: rules 1 built eyespots (disclosed), rules 2 builds them as chosen and says so on upgrade
  const wormV3 = v3Texts[v3.findIndex(t => t.includes('layout_limbless'))];
  assert.deepEqual(decodeComposerRecipe(wormV3).issues, ['Eyes: upgraded to the current eye rules: horizontal (amber) eyes, where the earlier rules built eyespot. Eye rules -> Earlier restores them.']);
  // v3 keeps the explicit face choices, including a disclosed (unbuilt) horn
  const ape = decodeComposerRecipe(v3Texts.at(-1)).recipe;
  assert.equal(ape.horns, 'nasal'); assert.equal(ape.eyes, 'compound'); assert.equal(ape.iris, 'red'); assert.equal(ape.eyeRules, 2);
});

test('legacy trunk links migrate visibly: muzzle+trunk becomes Proboscis, beak+trunk drops the trunk', () => {
  const giraffe = v1Fixture.presets.find(p => p.id === 'giraffe').text, turtle = v1Fixture.presets.find(p => p.id === 'turtle').text;
  const muzzle = labRoundTrip(giraffe.replace('trunk_none', 'trunk_trunk'));
  assert.equal(muzzle.decoded.recipe.head, 'proboscis'); assert.equal(muzzle.decoded.recipe.trunk, 'trunk');
  assert.ok(muzzle.decoded.issues.some(i => /^Trunk: now a face type/.test(i)), muzzle.decoded.issues.join(' | '));
  const beak = labRoundTrip(turtle.replace('trunk_none', 'trunk_trunk'));
  assert.equal(beak.decoded.recipe.head, 'beak'); assert.equal(beak.decoded.recipe.trunk, 'none');
  assert.ok(beak.decoded.issues.some(i => /^Trunk: removed/.test(i)), beak.decoded.issues.join(' | '));
  for (const r of [muzzle, beak]) assert.deepEqual(r.again.issues, [], 'the migration is reported once, then the v3 link is clean');
});

test('a malformed v4 recipe text is rejected, not reinterpreted', () => {
  const good = encodeComposerRecipe(composerPreset('giraffe')), body = good.slice(good.indexOf('*'));
  for (const bad of [`V4${body}`, `v4.0${body}`, `v04${body}`, `v4 ${body}`, ` v4${body}`, `v4x${body}`, `v5${body}`, `v4${body.replace('*', '')}`, `4${body}`, `v${body}`]) {
    const q = `?mode=composer&recipe=${encodeURIComponent(bad)}`, state = parseCreatureLabState(q);
    const decoded = decodeComposerRecipe(state.recipe);
    assert.equal(decoded.recipe, null, `rejected: ${bad.slice(0, 16)}`); assert.match(decoded.error, /Unsupported composer recipe version/);
  }
  // v3 fields cannot be smuggled into older text: a v2 link with eyes/iris ignores them and says so
  const v2 = baselineV2.wild[0], smuggled = decodeComposerRecipe(`${v2}*eyes_compound*iris_red`);
  assert.equal(smuggled.recipe.eyes, 'auto'); assert.equal(smuggled.recipe.iris, 'auto');
  assert.ok(smuggled.issues.includes('Ignored unknown recipe field "eyes".') && smuggled.issues.includes('Ignored unknown recipe field "iris".'));
  // unknown v3/v4 values are bounded and listed, never silently kept
  const odd = decodeComposerRecipe(good.replace('eyes_auto', 'eyes_banana').replace('iris_auto', 'iris_violet').replace('eyeRules_2', 'eyeRules_7'));
  assert.equal(odd.recipe.eyes, 'auto'); assert.equal(odd.recipe.iris, 'auto'); assert.equal(odd.recipe.eyeRules, 2);
  assert.ok(odd.issues.some(i => /Unknown eyes "banana"/.test(i)) && odd.issues.some(i => /Unknown iris "violet"/.test(i)) && odd.issues.some(i => /eyeRules 7 limited to 2/.test(i)));
  // repeated recipe parameters reject the whole link
  const q = new URLSearchParams({mode: 'composer', recipe: good}); q.append('recipe', good);
  assert.match(creatureLabComposerInputError(q), /repeated recipe/);
});

test('Lab controls: every recipe key except the derived trunk has a control; Head and neck order', async () => {
  const {COMPOSER_CONTROL_KEYS} = await import('../src/creature-lab-composer.ts');
  const {COMPOSER_RECIPE_KEYS} = await import('../src/fauna-composer-recipe.ts');
  assert.deepEqual([...COMPOSER_CONTROL_KEYS].sort(), COMPOSER_RECIPE_KEYS.filter(k => k !== 'trunk').sort());
  const i = COMPOSER_CONTROL_KEYS.indexOf('neckLength');
  // eye round EC3: the Eye rules select sits right under Eyes (the upgrade notice points at it)
  assert.deepEqual(COMPOSER_CONTROL_KEYS.slice(i, i + 9), ['neckLength', 'head', 'headSize', 'snoutLength', 'trunkLength', 'eyes', 'eyeRules', 'iris', 'horns']);
});

test('option hints match FACE_HEADGEAR, the eye rules and the eye catalogue exhaustively (7 faces x 5 horns, 7 faces x 19 eye choices x 2 eye rules, iris bands)', async () => {
  const {composerOptionText, composerOptionHint, composerIrisChoices, COMPOSER_OPTION_HINTS: H, COMPOSER_EYE_SHORT} = await import('../src/creature-lab-composer.ts');
  const {COMPOSER_FACES, COMPOSER_HORNS, COMPOSER_EYE_TYPES, COMPOSER_IRIS, FACE_HEADGEAR, FACE_EYES, resolveComposerEyes, composerIrisBands, composerIrisKind} = await import('../src/fauna-composer-face.ts');
  const {composerEyeNative} = await import('../src/fauna-composer-eye-catalogue.ts');
  assert.equal(COMPOSER_FACES.length, 7); assert.equal(COMPOSER_HORNS.length, 5); assert.equal(COMPOSER_EYE_TYPES.length, 19);
  const base = composerPreset('giraffe'), eyeName = {round: 'round', horizontal: 'horizontal bar', 'vertical-slit': 'vertical slit', compound: 'compound', eyespot: 'eyespots'};
  assert.deepEqual(Object.keys(COMPOSER_EYE_SHORT), COMPOSER_EYE_TYPES.slice(1));
  for (const [k, v] of Object.entries(eyeName)) assert.equal(COMPOSER_EYE_SHORT[k], v, 'the face round names are kept');
  let hornCells = 0, disclosed = 0, unbuilt = 0, eyeCells = 0, unusual = 0, earlierBuilt = 0, irisUnusual = 0;
  for (const head of COMPOSER_FACES) {
    for (const horns of COMPOSER_HORNS) {
      hornCells++;
      const r = {...base, head}, cell = FACE_HEADGEAR[head][horns], text = composerOptionText(r, 'horns', horns), hint = composerOptionHint(r, 'horns', horns);
      const expected = cell.built === horns ? '' : cell.built === 'none' ? H.notBuilt : cell.built === 'paired' ? H.brow : cell.built === 'crest' ? H.casque : null;
      assert.notEqual(expected, null, `${head}/${horns}: no hint for built ${cell.built}`);
      assert.equal(hint, expected, `${head}/${horns}`); assert.ok(text.endsWith(expected) && text.length > expected.length);
      assert.equal(composerOptionText(r, 'horns', horns, false) + hint, text, 'the hint is a pure suffix');
      // hints depend only on the face, never on the currently chosen horn
      assert.equal(composerOptionText({...r, horns: 'paired'}, 'horns', horns), text);
      if (expected) disclosed++;
      if (expected === H.notBuilt) unbuilt++;
    }
    for (const eyeRules of [2, 1]) for (const eyes of COMPOSER_EYE_TYPES) {
      eyeCells++;
      const r = {...base, head, eyeRules}, text = composerOptionText(r, 'eyes', eyes);
      if (eyes === 'auto') {
        const e = resolveComposerEyes({...r, eyes: 'auto'});
        assert.equal(text, `Automatic (${COMPOSER_EYE_SHORT[e.kind]}, ${e.irisBuilt ? e.irisBuilt.replace('-', ' ') : 'no iris'}${eyeRules === 1 ? '; earlier eye rules' : ''})`);
        continue;
      }
      const hint = composerOptionHint(r, 'eyes', eyes);
      // the current rules build every kind on every face (a rarity hint only); the earlier rules build a face-round kind
      // the face could not have as that face's automatic kind
      const allowed = eyeRules === 2 || !(eyes in eyeName) || FACE_EYES[head].includes(eyes);
      if (allowed) {
        assert.equal(resolveComposerEyes({...r, eyes}).kind, eyes);
        assert.equal(hint, composerEyeNative(eyes, head) ? '' : H.unusualFace, `${head}/${eyes}/${eyeRules}`);
        if (hint) unusual++;
      } else {
        const built = head === 'mandibles' ? 'compound' : head === 'blunt' ? 'eyespot' : resolveComposerEyes({...r, eyes: 'auto'}).kind;
        assert.equal(hint, ` — built as ${eyeName[built]}`, `${head}/${eyes}`); assert.equal(resolveComposerEyes({...r, eyes}).built, built);
        earlierBuilt++;
      }
      assert.equal(composerOptionText(r, 'eyes', eyes, false) + hint, text, 'the hint is a pure suffix');
      // the hint depends on the face and the rules, never on the currently chosen eye kind
      assert.equal(composerOptionText({...r, eyes: 'owl'}, 'eyes', eyes), text);
    }
    // iris: no effect exactly on eyes without an iris; otherwise a colour outside the automatic colours is 'uncommon'
    for (const eyes of COMPOSER_EYE_TYPES) {
      const r = {...base, head, eyes}, e = resolveComposerEyes(r), bands = composerIrisBands(r, composerIrisKind(r, e.kind));
      assert.deepEqual(composerIrisChoices(r), bands);
      assert.equal(e.irisBuilt === null, bands.length === 0, `${head}/${eyes}: no iris <=> no bands`);
      for (const iris of COMPOSER_IRIS) {
        const hint = composerOptionHint({...r, iris}, 'iris', iris);
        assert.equal(hint, iris === 'auto' ? '' : !bands.length ? H.noEffect : bands.includes(iris) ? '' : H.unusualIris, `${head}/${eyes}/${iris}`);
        if (hint === H.unusualIris) irisUnusual++;
      }
      if (e.irisBuilt) assert.ok(bands.includes(resolveComposerEyes({...r, iris: 'auto'}).irisBuilt), `${head}/${eyes}: the automatic iris is one of the bands`);
    }
    const noIris = resolveComposerEyes({...base, head}).irisBuilt === null;
    assert.equal(noIris, head === 'mandibles' || head === 'blunt');
  }
  assert.equal(hornCells, 35); assert.equal(eyeCells, 7 * 19 * 2);
  assert.equal(disclosed, 20, 'round doc: 20 of 35 cells are disclosed'); assert.equal(unbuilt, 18, 'and 18 of those build nothing');
  assert.ok(unusual > 7 * 6 && unusual < 7 * 18 * 2, `rarity hints mark some, not all, kinds (${unusual})`);
  assert.ok(earlierBuilt > 0 && irisUnusual > 0, `${earlierBuilt} ${irisUnusual}`);
  // plan acceptance spot checks
  const beak = {...base, head: 'beak'};
  assert.ok(composerOptionText(beak, 'horns', 'paired').endsWith(' — not built on this face'));
  assert.ok(composerOptionText(beak, 'horns', 'ossicones').endsWith(' — not built on this face'));
  assert.ok(composerOptionText(beak, 'horns', 'nasal').endsWith(' — built as a casque'));
  assert.equal(composerOptionText(beak, 'horns', 'crest'), 'Crest or casque');
  assert.ok(composerOptionText({...base, head: 'jaws'}, 'horns', 'ossicones').endsWith(' — built as brow horns'));
  assert.ok(composerOptionText({...base, head: 'muzzle', feet: 'hoof'}, 'eyes', 'auto').startsWith('Automatic (horizontal bar, '));
  assert.equal(composerOptionText(composerPreset('centipede'), 'eyes', 'auto'), 'Automatic (compound, no iris)');
  assert.ok(composerOptionText({...base, head: 'muzzle', feet: 'paw', legs: 'digitigrade', bodyLength: 0.6}, 'eyes', 'auto').startsWith('Automatic (cat slit, '));
  assert.match(composerOptionText({...base, head: 'muzzle', feet: 'paw', legs: 'digitigrade', bodyLength: 0.6, eyeRules: 1}, 'eyes', 'auto'), /^Automatic \(vertical slit, .*; earlier eye rules\)$/);
  assert.equal(composerOptionText({...base, head: 'mandibles'}, 'iris', 'auto'), 'Automatic (no iris)');
  assert.equal(composerOptionText({...base, head: 'mandibles'}, 'iris', 'red'), 'Red — no effect (no iris)');
  // EC3 rarity labels: a cuttlefish pupil on a horse is unusual but built; Compound on a beak is built as compound under
  // the current rules (unusual) and as round under the earlier rules
  assert.equal(composerOptionText({...base, head: 'muzzle'}, 'eyes', 'cephalopod'), 'W pupil (cuttlefish) — unusual here');
  assert.equal(composerOptionText(beak, 'eyes', 'compound'), 'Compound (insect, centipede) — unusual here');
  assert.equal(composerOptionText({...beak, eyeRules: 1}, 'eyes', 'compound'), 'Compound (insect, centipede) — built as round');
});

test('option hint rendering never changes the encoded link', async () => {
  const {composerOptionText, composerHintedValues, COMPOSER_HINTED_KEYS} = await import('../src/creature-lab-composer.ts');
  for (const id of ['giraffe', 'bird', 'ape', 'worm', 'centipede', 'trunked-centipede', 'shelled-giraffe-bird']) {
    const r = composerPreset(id), before = encodeComposerRecipe(r), frozen = JSON.stringify(r);
    for (const hints of [true, false, true]) for (const key of COMPOSER_HINTED_KEYS) for (const v of composerHintedValues(key)) composerOptionText(r, key, v, hints);
    assert.equal(JSON.stringify(r), frozen, `${id}: the recipe is not mutated`); assert.equal(encodeComposerRecipe(r), before, `${id}: link byte-identical`);
  }
});

test('Creature Lab status and failure messages wrap at phone, tablet and desktop widths', async () => {
  const html=readFileSync(new URL('../creature-lab.html',import.meta.url),'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
  const css=readFileSync(new URL('../src/creature-lab.css',import.meta.url),'utf8');
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:320,height:844}});
    await page.setContent(html);
    await page.addStyleTag({content:css});
    const diagnostic='WebGL renderer failure: https://local.invalid/RendererContextInitializationFailure/'.repeat(8);
    for(const width of [320,390,520,768,850,851,1024]){
      await page.setViewportSize({width,height:844});
      const result=await page.evaluate(message=>{
        const elements=[...document.querySelectorAll('.side-panel .notice,.side-panel [role="status"],.side-panel .subtle')];
        for(const element of elements){element.hidden=false;element.textContent=message;}
        return {documentWidth:document.documentElement.scrollWidth,viewportWidth:innerWidth,
          feedback:elements.filter(element=>element.getClientRects().length).map(element=>({id:element.id||element.className,
            clientWidth:element.clientWidth,scrollWidth:element.scrollWidth,wrap:getComputedStyle(element).overflowWrap}))};
      },diagnostic);
      assert.ok(result.documentWidth<=result.viewportWidth,`document overflows at ${width}px`);
      for(const item of result.feedback){
        assert.equal(item.wrap,'anywhere',`${item.id} should wrap long renderer diagnostics at ${width}px`);
        assert.ok(item.scrollWidth<=item.clientWidth+1,`${item.id} horizontally overflows at ${width}px`);
      }
    }
  }finally{await browser.close();}
});
