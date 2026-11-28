import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';
import {formatAddress,parseAddress} from '../src/address.ts';
import {galaxies,refByAddress,system} from '../src/catalog.ts';
import {CURRENT_VERSIONS,encodeVersions} from '../src/time-nav.ts';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/';
const seed='civ-atlas-real-multiplanet-levels';
const yearNs=31_557_600_000_000_000n;
const originNs=13_700_000_000n*yearNs+123456789n;
const sampleDate=originNs+10n*yearNs;
const digest='0'.repeat(64);
const field=pointer=>({pointer,source:'authored-policy',rationale:'Deterministic browser fixture binding; not verified provenance.',evidenceIds:[]});

let selected;
for(const galaxy of galaxies(seed)){
  for(let x=-4;x<=4&&!selected;x++)for(let y=-4;y<=4&&!selected;y++)for(let z=-4;z<=4&&!selected;z++)for(let ordinal=0;ordinal<3&&!selected;ordinal++){
    const ref=refByAddress(galaxy,`${galaxy.id}/C${x},${y},${z}/${ordinal}`);
    if(!ref)continue;
    const generated=system(ref);
    if(generated.planets.length<2)continue;
    const parsed=parseAddress(ref.id);
    assert.ok(parsed&&!('slot'in parsed));
    selected={galaxy,ref,planets:generated.planets,
      addressFor:body=>formatAddress({...parsed,slot:`planet/${generated.planets.indexOf(body)}`})};
  }
}
assert.ok(selected,'the deterministic browser seed must resolve to a system with two planets');
const [homeBody,colonyBody]=selected.planets;
const homeAddress=selected.addressFor(homeBody),colonyAddress=selected.addressFor(colonyBody);
const bundle=JSON.parse(readFileSync(new URL('./fixtures/civilization/annual-multiplanet-bundle-v1.json',import.meta.url),'utf8'));

function envelope(labBody,bodyAddress,sourceBody){
  return {
    version:'atlas-civilization-authoring-envelope-1',fidelity:'authored-scenario',
    policy:{id:'real-multiplanet-browser-fixture',version:'1',rationale:'Bind two exports from one deterministic source run to two generated planets for offline UI regression.'},
    binding:{universeSeed:seed,bodyAddress,domainId:bundle.provenance.domainId,labBody,
      originNs:String(originNs),fromYear:10,untilYear:30,labSystem:'standalone:s00',sourceFixture:'home-system.json',sourceBody},
    evidence:[{id:'same-run-colony-fixture',exporterVersion:'atlas-civilization-environment-evidence-1',bodyAddress,universeSeed:seed,
      artifactPath:'annual-multiplanet-export.json',sha256:digest,coverage:'sampled-points-and-instants'}],
    labInputs:{contract:'civ-transition-table-1',domain:{fixture:'domain.json',sha256:digest,allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,fields:[field('/id')]},
      systems:[{fixture:'home-system.json',sha256:digest,allRequiredFieldsAuthored:true,allAuthoredFieldsHaveProvenance:true,
        fields:[field('/id')],id:'standalone:s00',bodyPrefix:'stub:s00'}]},
  };
}

const lock=await acquireGpuLock({owner:'Real Civilization multi-planet levels browser regression',capture:true,timeoutMs:30000});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage({viewport:{width:1440,height:1000}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  const url=new URL('index.html',base);
  for(const [key,value] of Object.entries({seed,g:selected.galaxy.id,system:selected.ref.id,body:homeBody.id,date:String(sampleDate),wv:encodeVersions(CURRENT_VERSIONS)}))url.searchParams.set(key,value);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__atlas?.ready&&window.__atlas.state.level==='body',undefined,{timeout:90000});

  const importOnCurrentPlanet=async(labBody,bodyAddress,sourceBody,name)=>{
    const panel=page.locator('#civilization-observations');
    await page.locator('#civ-envelope-file').setInputFiles({name:`${name}-envelope.json`,mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(envelope(labBody,bodyAddress,sourceBody)))});
    await page.locator('#civ-observations-file').setInputFiles({name:`${name}.json`,mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify(bundle))});
    await page.waitForFunction(()=>{
      const status=document.querySelector('#civilization-observations [role="status"]')?.textContent??'';
      return status.includes('Deklarationer matcher denne planets seed/adresse')||status.includes('Import afvist;');
    },undefined,{timeout:15000});
    if(!await panel.evaluate(element=>element.open))await panel.locator('#civ-observations-summary').click();
    const text=await panel.innerText();
    assert.match(text,/Deklarationer matcher denne planets seed\/adresse/,
      `${name} must be accepted for its own generated planet: ${text}`);
    return text;
  };

  const homeText=await importOnCurrentPlanet('stub:s00:b0',homeAddress,'source:b0','annual-multiplanet-home-v2');
  assert.match(homeText,/Observeret arc-æra: E0/);
  assert.ok(homeText.includes('arc:stub:s00:b0:lin:stub:s00:b0:0'));
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(sampleDate));

  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:90000});
  const catalogue=page.locator('#panel-content details').filter({has:page.locator('#address')});
  if(!await catalogue.evaluate(element=>element.open))await catalogue.locator('summary').click();
  await page.locator('#address').fill(selected.ref.id);
  await page.locator('#find-address').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='system',undefined,{timeout:90000});
  await page.locator(`#panel-content [data-select="${colonyBody.id}"]`).click();
  await page.locator('#explore').click();
  await page.waitForFunction(body=>window.__atlas.state.level==='body'&&window.__atlas.state.body.id===body,colonyBody.id,{timeout:15000});
  const colonyText=await importOnCurrentPlanet('stub:s00:b1',colonyAddress,'source:b1','annual-multiplanet-colony-v2');
  assert.match(colonyText,/Observeret arc-æra: E5/);
  assert.ok(colonyText.includes('arc:stub:s00:b1:lin:stub:s00:b0:0'));
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(sampleDate));

  await page.locator('#breadcrumbs [data-level="universe"]').click();
  await page.waitForFunction(()=>window.__atlas.state.level==='universe',undefined,{timeout:90000});
  const registry=page.locator('#civilization-universe-registry');
  if(!await registry.evaluate(element=>element.open))await registry.locator('summary').click();
  const homeEntry=registry.locator('[data-civ-registry-key]').filter({hasText:homeAddress});
  await homeEntry.locator('[data-civ-registry-activate]').click();
  await page.waitForFunction(()=>document.querySelector('#civilization-universe-events')?.textContent.includes('arc:stub:s00:b0:lin:stub:s00:b0:0'),undefined,{timeout:15000});
  const homeTimeline=await page.locator('#civilization-universe-events').innerText();
  assert.match(homeTimeline,/Observeret arc-æra: E0/);
  assert.match(homeTimeline,/1 matchende arc-records af 1 leverede arc-records/,
    'the active home timeline contains only its own body arc');
  const inactiveColony=registry.locator('[data-civ-registry-key]').filter({hasText:colonyAddress});
  const colonyCardText=await inactiveColony.innerText();
  assert.match(colonyCardText,/Observeret arc-æra: E5/,'the same-date colony sample is visible beside the active home E0 timeline');
  assert.ok(colonyCardText.includes('arc:stub:s00:b1:lin:stub:s00:b0:0'));
  assert.ok(!colonyCardText.includes('arc:stub:s00:b0:'),'the colony card keeps the source-body arc separate');
  assert.equal(await page.evaluate(()=>window.__atlas.date.offsetNs),String(sampleDate));

  await inactiveColony.locator('[data-civ-registry-activate]').click();
  await page.waitForFunction(()=>document.querySelector('#civilization-universe-events')?.textContent.includes('arc:stub:s00:b1:lin:stub:s00:b0:0'),undefined,{timeout:15000});
  const colonyTimeline=await page.locator('#civilization-universe-events').innerText();
  assert.match(colonyTimeline,/Observeret arc-æra: E5/);
  assert.match(colonyTimeline,/1 matchende arc-records af 1 leverede arc-records/,
    'the active colony timeline contains only its own body arc');
  const inactiveHome=registry.locator('[data-civ-registry-key]').filter({hasText:homeAddress});
  assert.match(await inactiveHome.innerText(),/Observeret arc-æra: E0/);
  assert.deepEqual(pageErrors,[]);
  process.stdout.write(JSON.stringify({ok:true,homeAddress,colonyAddress,sampleDate:String(sampleDate),
    eras:[0,5],sameSourceRun:true,sharedLineage:true,separatePlanetArcIds:true,
    bothVisibleAtOneUniverseDate:true,perPlanetUniverseTimelinesIsolated:true,pageErrors:[]}));
  await page.close();
}finally{
  try{await browser?.close();}finally{await lock.release();}
}
