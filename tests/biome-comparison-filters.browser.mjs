import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import {acquireGpuLock} from './helpers/gpu-lock.mjs';

const base=process.env.ATLAS_URL||'http://127.0.0.1:5186/biome-lab.html';
const lock=await acquireGpuLock({owner:'Biome comparison filter browser test',capture:false,timeoutMs:30000});
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage({viewport:{width:1280,height:900}}),pageErrors=[];
  page.on('pageerror',error=>pageErrors.push(error.message));
  await page.goto(base,{waitUntil:'networkidle'});
  await page.waitForFunction(()=>window.__biomeLab?.ready===true,undefined,{timeout:180000});
  const reference=await page.evaluate(()=>({seed:window.__biomeLab.config.seed,recipeCounts:window.__biomeLab.recipeCounts}));
  await page.locator('#pin-patch-reference').click();
  const currentSeed='comparison-filter-contract-20261023';
  await page.locator('#biome-seed').fill(currentSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biomeLab?.ready===true&&window.__biomeLab.config.seed===seed,currentSeed,{timeout:180000});
  const current=await page.evaluate(()=>({seed:window.__biomeLab.config.seed,recipeCounts:window.__biomeLab.recipeCounts,digest:window.__biomeLab.digest}));
  const union=[...new Set([...Object.keys(reference.recipeCounts),...Object.keys(current.recipeCounts)])].sort();
  const differences=Object.fromEntries(union.map(id=>[id,(current.recipeCounts[id]??0)-(reference.recipeCounts[id]??0)]));
  const sortIds=(ids,order)=>order==='absolute-change'
    ?ids.sort((a,b)=>Math.abs(differences[b])-Math.abs(differences[a])||(a<b?-1:a>b?1:0))
    :ids.sort();
  const expected=(direction='any',changedOnly=false,order='id')=>sortIds(union.filter(id=>{
    const delta=differences[id];
    return direction==='higher'?delta>0:direction==='lower'?delta<0:!changedOnly||delta!==0;
  }),order);
  const visibleIds=()=>page.locator('#patch-comparison li').evaluateAll(items=>items.map(item=>{
    const match=item.textContent?.match(/\(([^()]*)\): Reference /);
    return match?.[1]??null;
  }));
  const assertRows=async(direction,changedOnly,order)=>{
    assert.deepEqual(await visibleIds(),expected(direction,changedOnly,order),`${direction}/${changedOnly}/${order} rows match current-minus-reference counts`);
  };

  assert.ok(expected('higher').length>0&&expected('lower').length>0,
    `the fixed seeds provide both positive and negative recipe deltas (${reference.seed} → ${current.seed})`);
  await assertRows('any',false,'id');
  const direction=page.locator('#recipe-comparison-direction');
  const ordering=page.locator('#recipe-comparison-order');
  await direction.selectOption('higher');
  await page.waitForFunction(()=>document.querySelector('#patch-comparison').textContent.includes('Direction: Higher'));
  await assertRows('higher',false,'id');
  await ordering.selectOption('absolute-change');
  await page.waitForFunction(()=>document.querySelector('#patch-comparison').textContent.includes('Largest absolute count change'));
  await assertRows('higher',false,'absolute-change');
  await direction.selectOption('lower');
  await page.waitForFunction(()=>document.querySelector('#patch-comparison').textContent.includes('Direction: Lower'));
  await assertRows('lower',false,'absolute-change');
  await direction.selectOption('any');
  await page.locator('#changed-recipes-only').check();
  await page.waitForFunction(()=>document.querySelector('#patch-comparison').textContent.includes('Showing')
    &&document.querySelector('#patch-comparison').textContent.includes('Direction: Any'));
  await assertRows('any',true,'absolute-change');
  assert.equal(await page.evaluate(()=>window.__biomeLab.digest),current.digest,
    'changing comparison filters does not mutate the applied patch');
  assert.deepEqual(pageErrors,[]);
  console.log(JSON.stringify({higherRows:expected('higher').length,lowerRows:expected('lower').length,
    changedRows:expected('any',true).length,absoluteChangeTiesUseRecipeId:true,appliedDigest:current.digest}));
}finally{
  await browser.close();
  await lock.release();
}
