import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {CATALOGUE_EPOCH_NS,dateYears} from '../src/world-time.ts';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const labUrl=new URL('time-machine-lab.html',base);
const safeSeed='SAFE-RETURN-VALIDATION';
const credentialedOrigin=new URL('index.html',labUrl);
credentialedOrigin.username='transit-user';credentialedOrigin.password='transit-secret';
const returnKeys=['tmReturn','tmSeed','tmYears','tmOrigin','tmAtlasReferrer','tmTrip'];
const cases=[
  {name:'external return origin',origin:'https://attacker.invalid/landing'},
  {name:'unapproved same-origin return path',origin:new URL('other.html',labUrl).href},
  {name:'credentialed same-origin return origin',origin:credentialedOrigin.href},
  {name:'duplicate return seed',origin:new URL('index.html',labUrl).href,duplicateKey:'tmSeed',duplicateValue:'ATTACK-SEED-SECOND'},
  {name:'duplicate return origin',origin:new URL('index.html',labUrl).href,duplicateKey:'tmOrigin',duplicateValue:'https://attacker.invalid/landing'},
  {name:'duplicate return destination date',origin:new URL('index.html',labUrl).href,duplicateKey:'tmYears',duplicateValue:'100000001'},
  {name:'duplicate return marker',origin:new URL('index.html',labUrl).href,duplicateKey:'tmReturn',duplicateValue:'0'},
  {name:'duplicate Atlas-referrer flag',origin:new URL('index.html',labUrl).href,duplicateKey:'tmAtlasReferrer',duplicateValue:'0'},
  {name:'duplicate trip counter',origin:new URL('index.html',labUrl).href,duplicateKey:'tmTrip',duplicateValue:'2'},
  {name:'invalid trip counter',origin:new URL('index.html',labUrl).href,trip:'0'},
  {name:'unsafe trip counter',origin:new URL('index.html',labUrl).href,trip:'9007199254740992'},
  {name:'Big Rip return date beyond origin horizon',origin:new URL('index.html?fate=big-rip',labUrl).href,years:'22000000001'},
  {name:'Big Crunch return date beyond origin horizon',origin:new URL('index.html?fate=big-crunch',labUrl).href,years:'100000000001'},
];

const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  for(const scenario of cases){
    const page=await browser.newPage();
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    const url=new URL(labUrl);
    url.searchParams.set('seed',safeSeed);
    url.searchParams.set('tmReturn','1');
    url.searchParams.set('tmSeed','ATTACK-SEED');
    url.searchParams.set('tmYears',scenario.years??'100000000.25');
    url.searchParams.set('tmOrigin',scenario.origin);
    url.searchParams.set('tmAtlasReferrer','1');
    url.searchParams.set('tmTrip',scenario.trip ?? '1');
    if(scenario.duplicateKey)url.searchParams.append(scenario.duplicateKey,scenario.duplicateValue);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.locator('#return-origin').waitFor({state:'visible'});

    const expectedOrigin=new URL('index.html',labUrl);
    expectedOrigin.searchParams.set('seed',safeSeed);
    assert.equal(await page.locator('#transit-seed-value').textContent(),safeSeed,
      `${scenario.name}: an invalid return record cannot override the independently supplied safe seed`);
    assert.equal(await page.locator('#return-origin').getAttribute('href'),expectedOrigin.href,
      `${scenario.name}: rejected return state falls back to the same-origin Atlas home`);
    assert.equal(await page.locator('#transit-years').inputValue(),dateYears(CATALOGUE_EPOCH_NS),
      `${scenario.name}: the rejected destination date does not become the applied console date`);
    assert.match(await page.locator('#status').textContent(),/Saved transit return data could not be restored.*set a destination time and begin a new sequence/i,
      `${scenario.name}: rejected return data explains the safe fallback and recovery action`);
    assert.equal(await page.locator('#open-departure-location').isHidden(),true,
      `${scenario.name}: rejected Atlas-referrer metadata does not expose a departure-body link`);
    for(const key of returnKeys)assert.deepEqual(new URL(await page.locator('#return-origin').getAttribute('href')).searchParams.getAll(key),[],
      `${scenario.name}: return metadata is never propagated to the fallback`);
    assert.deepEqual(pageErrors,[],`${scenario.name}: malformed return data does not throw`);
    await page.close();
  }
  const legacyPage=await browser.newPage();
  const legacyErrors=[];
  legacyPage.on('pageerror',error=>legacyErrors.push(error.message));
  const legacyUrl=new URL(labUrl);
  legacyUrl.searchParams.set('tmReturn','1');
  legacyUrl.searchParams.set('tmSeed','LEGACY-RETURN-RECORD');
  legacyUrl.searchParams.set('tmYears','100000000.25');
  legacyUrl.searchParams.set('tmOrigin',new URL('index.html',labUrl).href);
  legacyUrl.searchParams.set('tmAtlasReferrer','0');
  await legacyPage.goto(legacyUrl.href,{waitUntil:'domcontentloaded'});
  assert.equal(await legacyPage.locator('#transit-seed-value').textContent(),'LEGACY-RETURN-RECORD',
    'a return record written before the optional trip counter remains valid');
  assert.equal(await legacyPage.locator('#transit-years').inputValue(),'100000000.25');
  assert.doesNotMatch(await legacyPage.locator('#status').textContent(),/Saved transit return data could not be restored/,
    'a valid legacy return record does not show a rejection warning');
  assert.deepEqual(legacyErrors,[]);
  await legacyPage.close();
  const draftPage=await browser.newPage();
  const draftErrors=[];
  draftPage.on('pageerror',error=>draftErrors.push(error.message));
  await draftPage.addInitScript(origin=>{
    history.replaceState({atlasTemporalTransitDraft:{years:'100000000.25',origin,hasAtlasReferrer:true}},'');
  },credentialedOrigin.href);
  await draftPage.goto(labUrl.href,{waitUntil:'domcontentloaded'});
  await draftPage.locator('#return-origin').waitFor({state:'visible'});
  assert.equal(await draftPage.locator('#return-origin').getAttribute('href'),new URL('index.html',labUrl).href,
    'a saved same-origin draft with credentials falls back to the safe Atlas home');
  assert.deepEqual(draftErrors,[]);
  await draftPage.close();
  const conflictingDraftPage=await browser.newPage();
  const conflictingDraftErrors=[];
  conflictingDraftPage.on('pageerror',error=>conflictingDraftErrors.push(error.message));
  const staleDraftOrigin=new URL('index.html',labUrl);
  staleDraftOrigin.searchParams.set('seed','DRAFT-OVERRIDE-SEED');
  await conflictingDraftPage.addInitScript(({origin})=>{
    history.replaceState({atlasTemporalTransitDraft:{years:'100000000.25',seed:'DRAFT-OVERRIDE-SEED',
      origin,hasAtlasReferrer:true,trip:4}},'');
  },{origin:staleDraftOrigin.href});
  const conflictingReturnUrl=new URL(labUrl);
  conflictingReturnUrl.searchParams.set('seed',safeSeed);
  conflictingReturnUrl.searchParams.set('tmReturn','1');
  conflictingReturnUrl.searchParams.set('tmSeed','ATTACK-SEED');
  conflictingReturnUrl.searchParams.set('tmYears','100000000.25');
  conflictingReturnUrl.searchParams.set('tmOrigin','https://attacker.invalid/landing');
  conflictingReturnUrl.searchParams.set('tmAtlasReferrer','1');
  conflictingReturnUrl.searchParams.set('tmTrip','5');
  await conflictingDraftPage.goto(conflictingReturnUrl.href,{waitUntil:'domcontentloaded'});
  await conflictingDraftPage.locator('#return-origin').waitFor({state:'visible'});
  const safeFallback=new URL('index.html',labUrl);
  safeFallback.searchParams.set('seed',safeSeed);
  assert.equal(await conflictingDraftPage.locator('#transit-seed-value').textContent(),safeSeed,
    'a valid history draft cannot override the independently supplied safe seed when the return URL is rejected');
  assert.equal(await conflictingDraftPage.locator('#transit-years').inputValue(),dateYears(CATALOGUE_EPOCH_NS),
    'a valid history draft cannot restore a destination date after the return URL is rejected');
  assert.equal(await conflictingDraftPage.locator('#return-origin').getAttribute('href'),safeFallback.href,
    'the rejected return uses the independently derived safe Atlas departure point');
  assert.match(await conflictingDraftPage.locator('#status').textContent(),/Saved transit return data could not be restored/);
  assert.deepEqual(conflictingDraftErrors,[]);
  await conflictingDraftPage.close();
  console.log(JSON.stringify({ok:true,cases:cases.map(item=>item.name),legacyReturnWithoutTripAccepted:true,unsafeOriginsRejected:true,
    duplicateSeedOriginDateMarkerReferrerAndTripRejected:true,credentialedQueryAndDraftOriginsRejected:true,
    rejectedReturnIgnoresConflictingSavedDraft:true,
    invalidTripCounterRejected:true,fallbackRemainsSameOrigin:true,rejectedReturnExplainsRecovery:true}));
}finally{
  await browser.close();
}
