import {chromium} from 'playwright';
import {browserArgs} from './browser-options.mjs';
import assert from 'node:assert/strict';

const base=process.env.ATLAS_URL??'http://127.0.0.1:5186/spaceship-lab.html';
const seed='reset-scope-regression-20261023';
const url=new URL(base);url.searchParams.set('seed',seed);
const browser=await chromium.launch({headless:true,args:browserArgs});
try{
  const page=await browser.newPage();
  await page.goto(url.href,{waitUntil:'networkidle'});
  await page.locator('#pause').click();
  await page.waitForFunction(()=>document.querySelector('#save-checkpoint')?.disabled===false);
  await page.locator('#throttle').evaluate(input=>{input.value='40';input.dispatchEvent(new Event('input',{bubbles:true}));});
  await page.locator('#save-checkpoint').click();
  const checkpointBefore=await page.locator('#checkpoint-summary').innerText();
  assert.match(checkpointBefore,/Saved throttle setting: 40%/);

  await page.locator('#start-drill').click();
  await page.waitForFunction(()=>document.querySelector('#drill-checklist')?.hidden===false);
  assert.match(await page.locator('#ship-hazards').innerText(),/Fires 1/);
  assert.match(await page.locator('#ship-maintenance').innerText(),/Damaged components [1-9]/);

  await page.locator('#reset').click();
  assert.equal(await page.locator('#checkpoint-summary').innerText(),checkpointBefore,'reset leaves the saved checkpoint unchanged');
  assert.equal(await page.locator('#drill-checklist').isHidden(),true,'reset ends the active containment drill');
  assert.equal(await page.locator('#drill-status').innerText(),'No active containment drill.');
  assert.match(await page.locator('#ship-hazards').innerText(),/Fires 0 · Unsafe atmospheres 0 · Open vents 0 · Hull breaches 0 · Failed bulkheads 0 · Failed components 0/);
  assert.match(await page.locator('#ship-maintenance').innerText(),/Damaged components 0 · Hull-damaged rooms 0 · Damaged bulkheads 0/);
  assert.match(await page.locator('#health').innerText(),/Crew health 100%/);
  assert.equal(await page.locator('#runtime').innerText(),'PAUSED 00:00');
  assert.equal(await page.locator('#pause').innerText(),'Resume simulation');
  assert.equal(await page.locator('#seed').inputValue(),seed);
  assert.equal(await page.locator('#ship-name').innerText(),seed);
  assert.equal(await page.locator('#throttle').inputValue(),'0');
  assert.match(await page.locator('#notice').innerText(),/crew health restored.*containment drill ended.*saved checkpoint are preserved.*remains paused/i);

  await page.locator('#pause').click();
  await page.evaluate(()=>document.activeElement instanceof HTMLElement&&document.activeElement.blur());
  await page.keyboard.down('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('#heading')?.textContent!=='000°',undefined,{timeout:5000});
  await page.locator('#reset').click();
  assert.equal(await page.locator('#heading').innerText(),'000°','reset returns the helm heading to zero');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#heading').innerText(),'000°','a held pre-reset steering key cannot turn the reset ship');
  await page.keyboard.up('ArrowRight');
  const turnRight=await page.locator('#turn-right').boundingBox();
  assert.ok(turnRight,'the helm turn control is visible for pointer-input cancellation');
  await page.locator('#turn-right').evaluate(button=>{
    button.setPointerCapture=()=>{};
    button.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:431}));
  });
  await page.waitForFunction(()=>document.querySelector('#heading')?.textContent!=='000°',undefined,{timeout:5000});
  await page.locator('#reset').focus();
  await page.keyboard.press('Enter');
  assert.equal(await page.locator('#heading').innerText(),'000°','reset clears a held pointer-steering input');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('#heading').innerText(),'000°','a captured pre-reset pointer cannot turn the reset ship');
  await page.locator('#turn-right').evaluate(button=>
    button.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:431})));
  await page.locator('#pause').click();
  console.log(JSON.stringify({ok:true,base,seed,checkpointPreserved:true,drillEnded:true,liveSystems:'nominal',simulation:'paused',heldSteeringClearedByReset:true}));
}finally{
  await browser.close();
}
