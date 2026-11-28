import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/spaceship-lab.html';
const url=new URL(base);
url.searchParams.set('seed','INITIAL');
url.searchParams.delete('keep');
url.searchParams.append('keep','retained');
url.searchParams.append('keep','also-retained');
const expected='ABCD🚀'+'X'.repeat(54);
const lock=await acquireGpuLock({owner:'SpaceshipLab seed canonicalization browser test',capture:false});
let browser;
try{
  browser=await chromium.launch({headless:true,args:browserArgs});
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__layoutCopies',{value:[],configurable:true});
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{
      writeText:async value=>{window.__layoutCopies.push(value);},
    }});
  });
  await page.goto(url.href,{waitUntil:'networkidle'});
  await page.locator('#ship-name').waitFor({state:'visible'});

  const raw='  A\u0001B\u007fC\ud800D🚀'+'X'.repeat(60)+' ';
  await page.locator('#seed').evaluate((input,value)=>{input.value=value;},raw);
  await Promise.all([
    page.waitForURL(next=>next.searchParams.get('seed')===expected),
    page.locator('#generate button[type="submit"]').click(),
  ]);
  await page.waitForFunction(seed=>document.querySelector('#ship-name')?.textContent===seed,expected);
  assert.equal(await page.locator('#seed').inputValue(),expected,'Build applies the canonical seed to the form');
  assert.equal(await page.locator('#ship-name').innerText(),expected,'the ship name uses the same canonical seed');
  assert.deepEqual(new URL(page.url()).searchParams.getAll('keep'),['retained','also-retained'],
    'Build preserves unrelated repeated query values');
  assert.equal(new URL(page.url()).searchParams.getAll('seed').length,1,'Build leaves one canonical seed parameter');

  await page.locator('#seed').fill('UNAPPLIED-DRAFT');
  assert.equal(new URL(page.url()).searchParams.get('seed'),expected,
    'editing a seed draft does not replace the applied seed in the current URL');
  await page.locator('#copy-layout-link').click();
  await page.waitForFunction(()=>window.__layoutCopies?.length===1);
  const copied=new URL(await page.evaluate(()=>window.__layoutCopies[0]));
  assert.equal(copied.searchParams.get('seed'),expected,'the copied layout link uses the applied canonical seed');
  assert.equal(await page.locator('#seed').inputValue(),'UNAPPLIED-DRAFT',
    'copying the applied layout link does not silently apply or discard the seed draft');
  assert.equal(copied.searchParams.getAll('seed').length,1,'the copied link contains one seed parameter');
  assert.deepEqual(copied.searchParams.getAll('keep'),['retained','also-retained'],
    'the copied link preserves unrelated repeated query values');

  const boundary='Q'.repeat(59)+'🚀';
  await page.locator('#seed').evaluate((input,value)=>{input.value=value;},boundary);
  await Promise.all([
    page.waitForURL(next=>next.searchParams.get('seed')==='Q'.repeat(59)),
    page.locator('#generate button[type="submit"]').click(),
  ]);
  await page.waitForFunction(seed=>document.querySelector('#ship-name')?.textContent===seed,'Q'.repeat(59));
  assert.equal(await page.locator('#seed').inputValue(),'Q'.repeat(59),
    'truncation drops a valid surrogate pair rather than splitting it at the 60-unit boundary');
  assert.deepEqual(new URL(page.url()).searchParams.getAll('keep'),['retained','also-retained']);
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({ok:true,controlsRemoved:true,loneSurrogateRemoved:true,unicodePairPreserved:true,
    canonicalSeedLength:expected.length,queryValuesPreserved:true,copyLinkMatchesAppliedSeed:true,
    truncationDoesNotSplitSurrogatePair:true}));
}finally{
  await browser?.close();
  await lock.release();
}
