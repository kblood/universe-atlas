import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const gpuLock = await acquireGpuLock({ owner: 'Biosphere event-date draft regression', capture: false, timeoutMs: 30000 });
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}biosphere-lab.html`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready, undefined, { timeout: 30000 });

  const target = await page.evaluate(() => {
    const lab = window.__biosphereLab;
    const applied = lab.dated.dateMyr;
    const dates = [...new Set(lab.world.events.map(event => event.dateMyr))].sort((a, b) => a - b);
    const previous = dates.filter(date => date < applied).at(-1);
    const next = dates.find(date => date > applied);
    return { applied, destination: next ?? previous, direction: next === undefined ? 'previous' : 'next' };
  });
  assert.notEqual(target.destination, undefined, 'fixture should contain an event date adjacent to its initial date');
  const selectedEvent = await page.evaluate(destination => {
    const lab = window.__biosphereLab;
    const event = lab.world.events.find(candidate => candidate.dateMyr !== destination
      && candidate.speciesId && candidate.speciesId !== lab.selectedSpeciesId);
    return event && { id: event.id, dateMyr: event.dateMyr, kind:event.kind, label:event.label, speciesId:event.speciesId };
  }, target.destination);
  assert.ok(selectedEvent, 'fixture should contain an event on a date other than the adjacent navigation target');
  await page.locator('#history-event-select').selectOption(selectedEvent.id);

  const draftDate = target.applied === 20000 ? -20000 : 20000;
  await page.locator('#date-myr').evaluate((element, value) => {
    element.value = String(value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, draftDate);
  assert.equal(await page.locator('#date-myr').inputValue(), String(draftDate));
  assert.equal(await page.evaluate(() => window.__biosphereLab.dated.dateMyr), target.applied, 'typing a date must not apply it');

  await page.locator(`#${target.direction}-event-date`).click();
  await page.waitForFunction(expected => window.__biosphereLab?.dated.dateMyr === expected, target.destination);
  assert.equal(await page.locator('#date-myr').inputValue(), String(target.destination), 'event navigation replaces the unapplied draft');
  assert.equal(await page.evaluate(() => window.__biosphereLab.dated.dateMyr), target.destination, 'event navigation is anchored to the prior applied date');
  assert.equal(await page.locator('#history-event-select').inputValue(), selectedEvent.id, 'date navigation preserves the exact chosen event identity');
  await page.locator('#go-to-history-event').click();
  await page.waitForFunction(expected => window.__biosphereLab?.dated.dateMyr === expected, selectedEvent.dateMyr);
  assert.equal(await page.locator('#history-event-select').inputValue(), selectedEvent.id, 'Go to event retains the chosen event after applying its exact date');
  assert.match(await page.locator('#events-at-applied-date-status').textContent(),/generated events? at applied date/,
    'the applied-date event list reports records at the exact selected event date');
  assert.ok(await page.locator('#events-at-applied-date li').filter({hasText:`${selectedEvent.dateMyr} Myr · ${selectedEvent.kind} · ${selectedEvent.label}`}).count()>0,
    'the selected event identity is present in the list for its applied date');
  const inspectButtons=page.locator('#events-at-applied-date button[data-inspect-event-id]');
  const inspectIndex=await inspectButtons.evaluateAll((buttons,id)=>buttons.findIndex(button=>button.dataset.inspectEventId===id),selectedEvent.id);
  assert.notEqual(inspectIndex,-1,'the selected event has an Inspect action on its applied date');
  const inspectButton=inspectButtons.nth(inspectIndex);
  await inspectButton.focus();
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-inspect-event-id')??null),selectedEvent.id,
    'the targeted Inspect action receives keyboard focus before activation');
  await inspectButton.press('Enter');
  assert.equal(await page.evaluate(()=>document.activeElement?.getAttribute('data-inspect-event-id')??null),selectedEvent.id,
    'keyboard focus returns to the matching Inspect action after the species view updates');
  const responsiveNavigation=[];
  for(const width of [320,390,560,561,680,850]){
    await page.setViewportSize({width,height:800});
    responsiveNavigation.push(await page.evaluate(()=>{
      const rect=selector=>{const element=document.querySelector(selector);if(!element)return null;const r=element.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
      const brand=rect('.brand'),labCenter=rect('.topbar > a[href="./lab-center.html"]'),topbar=rect('.topbar'),panel=rect('.side-panel');
      const inspect=[...document.querySelectorAll('#events-at-applied-date button[data-inspect-event-id]')].map(button=>button.getBoundingClientRect().height);
      const navigation=['#previous-event-date','#next-event-date'].map(rect);
      const overlaps=(a,b)=>!!a&&!!b&&a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom;
      return {width:innerWidth,documentWidth:document.documentElement.scrollWidth,brand,labCenter,topbar,panel,inspect,navigation,
        headerTargetsDoNotOverlap:!overlaps(brand,labCenter),panelClearsHeader:panel.top>=topbar.bottom};
    }));
  }
  assert.ok(responsiveNavigation.every(layout=>layout.documentWidth<=layout.width),
    'Biosphere navigation and event controls fit within mobile/tablet viewport widths');
  assert.ok(responsiveNavigation.every(layout=>layout.brand.height>=44&&layout.labCenter.height>=44),
    'the Atlas and Lab Center navigation links meet 44 px touch targets');
  assert.ok(responsiveNavigation.every(layout=>layout.headerTargetsDoNotOverlap&&layout.panelClearsHeader),
    'the enlarged brand target does not cover Lab Center and the side panel clears the header');
  assert.ok(responsiveNavigation.every(layout=>layout.inspect.length>0&&layout.inspect.every(height=>height>=44)
    &&layout.navigation.every(button=>button&&button.height>=44)),
    'applied-date Inspect and Previous/Next event controls remain 44 px touch targets');
  await page.setViewportSize({width:1440,height:1000});
  const eventDateInput=page.locator('#date-myr');
  const eventDateBounds={min:Number(await eventDateInput.getAttribute('min')),max:Number(await eventDateInput.getAttribute('max'))};
  const lineageDraft=selectedEvent.dateMyr!==eventDateBounds.max?eventDateBounds.max:eventDateBounds.min;
  await eventDateInput.fill(String(lineageDraft));
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),selectedEvent.dateMyr,
    'typing the inspection draft leaves the selected event date applied');
  assert.equal(await page.evaluate(() => window.__biosphereLab.selectedSpeciesId), selectedEvent.speciesId,
    'Inspect on a dated history event selects the exact linked species');
  assert.equal(await page.evaluate(() => window.__biosphereLab.dated.dateMyr), selectedEvent.dateMyr,
    'Inspect changes lineage focus without moving the applied timeline date');
  assert.equal(await eventDateInput.inputValue(),String(lineageDraft),
    'Inspecting another lineage preserves the unapplied date draft');
  assert.equal(await page.locator('#history-event-select').inputValue(), selectedEvent.id,
    'Inspect preserves the exact selected history event identity');
  const blurDate=eventDateInput.inputValue()===String(eventDateBounds.min)?eventDateBounds.max:eventDateBounds.min;
  await eventDateInput.fill(String(blurDate));
  await page.locator('#history-event-kind').focus();
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,blurDate);
  assert.equal(await eventDateInput.inputValue(),String(blurDate),
    'leaving the edited date field applies its valid draft');

  const filteredTarget = await page.evaluate(excludedKind => {
    const lab = window.__biosphereLab;
    const applied = lab.dated.dateMyr;
    const kinds = [...new Set(lab.world.events.map(event => event.kind))];
    for (const kind of kinds) {
      if (kind === excludedKind) continue;
      const dates = [...new Set(lab.world.events.filter(event => event.kind === kind).map(event => event.dateMyr))].sort((a, b) => a - b);
      const previous = dates.filter(date => date < applied).at(-1);
      const next = dates.find(date => date > applied);
      if (next !== undefined || previous !== undefined) return { kind, destination: next ?? previous, direction: next === undefined ? 'previous' : 'next' };
    }
    return undefined;
  }, selectedEvent.kind);
  assert.ok(filteredTarget, 'fixture should contain an adjacent event date for an event type different from the selected event');
  await page.locator('#history-event-kind').selectOption(filteredTarget.kind);
  assert.equal(await page.locator('#history-event-select').inputValue(), '',
    'changing the event-type filter clears the previously selected event when it is excluded');
  assert.equal(await page.locator('#go-to-history-event').isDisabled(), true,
    'an event excluded by the active type filter cannot remain actionable');
  await page.locator('#filter-event-date-navigation').check();
  const filteredDraft = filteredTarget.destination === 20000 ? -20000 : 20000;
  await page.locator('#date-myr').evaluate((element, value) => {
    element.value = String(value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  }, filteredDraft);
  const filteredButton = page.locator(`#${filteredTarget.direction}-event-date`);
  await filteredButton.click();
  await page.waitForFunction(expected => window.__biosphereLab?.dated.dateMyr === expected, filteredTarget.destination);
  assert.equal(await page.locator('#date-myr').inputValue(), String(filteredTarget.destination), 'filtered navigation applies its matching event date and replaces the draft');
  assert.match(await filteredButton.innerText(), /matching event date/);

  const dateMin=Number(await page.locator('#date-myr').getAttribute('min'));
  const dateMax=Number(await page.locator('#date-myr').getAttribute('max'));
  const noMatchingKindDate=await page.evaluate(({kind,min,max})=>{
    const events=window.__biosphereLab.world.events;
    const hasKindAt=(date)=>events.some(event=>event.kind===kind&&event.dateMyr===date);
    const otherTypeDate=events.find(event=>event.kind!==kind&&!hasKindAt(event.dateMyr))?.dateMyr;
    const dates=[...new Set(events.filter(event=>event.kind===kind).map(event=>event.dateMyr))].sort((a,b)=>a-b);
    const result=(date)=>({date,otherEventCount:events.filter(event=>event.dateMyr===date).length,
      previous:dates.some(candidate=>candidate<date),next:dates.some(candidate=>candidate>date)});
    if(otherTypeDate!==undefined)return result(otherTypeDate);
    for(let date=min;date<=max;date++)if(!hasKindAt(date))return result(date);
    return null;
  },{kind:filteredTarget.kind,min:dateMin,max:dateMax});
  assert.ok(noMatchingKindDate,'the selected event type must have at least one in-range date without a matching event');
  const noMatchDateInput=page.locator('#date-myr');
  await noMatchDateInput.fill(String(noMatchingKindDate.date));
  await noMatchDateInput.press('Enter');
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,noMatchingKindDate.date);
  const navigationHint=page.locator('#event-date-navigation-hint');
  assert.equal(await navigationHint.getAttribute('role'),'status','empty filtered-navigation feedback is announced as a status update');
  assert.equal(await navigationHint.getAttribute('aria-live'),'polite');
  assert.match(await navigationHint.textContent(),new RegExp(`Selected type: ${filteredTarget.kind}\\. Relative to applied date ${noMatchingKindDate.date} Myr\\.`));
  assert.equal(await page.locator('#previous-event-date').isDisabled(),!noMatchingKindDate.previous,'Previous availability reflects matching event dates around the applied date');
  assert.equal(await page.locator('#next-event-date').isDisabled(),!noMatchingKindDate.next,'Next availability reflects matching event dates around the applied date');
  assert.match(await page.locator('#events-at-applied-date-status').textContent(),new RegExp(`${noMatchingKindDate.otherEventCount} generated event`),
    'the exact-date event list remains unfiltered while the navigation type filter is active');
  await noMatchDateInput.fill(String(filteredTarget.destination));
  assert.match(await navigationHint.textContent(),new RegExp(`Relative to applied date ${noMatchingKindDate.date} Myr\\.`),
    'typing a different date draft does not change the empty-filter navigation status anchored to the applied date');

  const matchingDates=await page.evaluate(kind=>window.__biosphereLab.world.events
    .filter(event=>event.kind===kind).map(event=>event.dateMyr),filteredTarget.kind);
  await noMatchDateInput.fill(String(dateMin));
  await noMatchDateInput.press('Enter');
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,dateMin);
  assert.equal(await page.locator('#previous-event-date').isDisabled(),true,
    'the timeline minimum never offers a previous matching event date');
  assert.equal(await page.locator('#next-event-date').isDisabled(),!matchingDates.some(date=>date>dateMin),
    'next availability at the minimum reflects matching dates inside the model range');
  await noMatchDateInput.fill(String(dateMax));
  await noMatchDateInput.press('Enter');
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,dateMax);
  assert.equal(await page.locator('#next-event-date').isDisabled(),true,
    'the timeline maximum never offers a later matching event date');
  assert.equal(await page.locator('#previous-event-date').isDisabled(),!matchingDates.some(date=>date<dateMax),
    'previous availability at the maximum reflects matching dates inside the model range');

  const dateInput=page.locator('#date-myr'),keyboardDate=target.applied===1?2:1;
  await dateInput.fill('20001');
  await dateInput.press('Enter');
  await page.waitForFunction(()=>document.querySelector('#date-myr').getAttribute('aria-invalid')==='true');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.dated.dateMyr),dateMax,
    'an invalid Enter commit keeps the previously applied date');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.ready),true,
    'an invalid date draft does not mark the already generated biosphere unavailable');
  assert.equal(await page.evaluate(()=>window.__biosphereLab.error),null,
    'an invalid date draft does not replace the world-level error state');
  assert.ok((await page.evaluate(()=>window.__biosphereLab.renderer.calls))>0,
    'the existing biosphere preview remains rendered after an invalid date commit');
  assert.match(await page.locator('#date-error').innerText(),/Invalid date/);
  await dateInput.fill(String(keyboardDate));
  await dateInput.press('Enter');
  await page.waitForFunction(expected=>window.__biosphereLab?.dated.dateMyr===expected,keyboardDate);
  assert.equal(await dateInput.inputValue(),String(keyboardDate));
  assert.equal(await dateInput.getAttribute('aria-invalid'),null,'a valid Enter commit clears the invalid-date state');

  await page.locator('#history-event-kind').selectOption('');
  const previousEventId=await page.evaluate(()=>window.__biosphereLab.world.events[0]?.id);
  assert.ok(previousEventId,'the generated scenario has a history event to select before regeneration');
  await page.locator('#history-event-select').selectOption(previousEventId);
  assert.equal(await page.locator('#go-to-history-event').isDisabled(),false,'the selected prior-world event can be navigated before regeneration');
  const regeneratedSeed='BIOSPHERE-EVENT-RESET-20261023';
  await page.locator('#biosphere-seed').fill(regeneratedSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed=>window.__biosphereLab?.ready&&window.__biosphereLab.world.seed===seed,regeneratedSeed);
  assert.equal(await page.locator('#history-event-select').inputValue(),'','regenerating a world clears the selected event identity from the previous history');
  assert.equal(await page.locator('#go-to-history-event').isDisabled(),true,'the previous event cannot remain actionable in the regenerated world');
  assert.equal(await page.locator('#history-event-kind').inputValue(),"",'regeneration resets the old world event-type selection');
  assert.deepEqual(pageErrors, []);
  console.log(JSON.stringify({ok:true,appliedEventDateReplacedDraft:true,eventKindFilterClearsExcludedSelection:true,excludedEventCannotBeActivated:true,eventInspectionRestoresKeyboardFocus:true,mobileNavigationAndEvents:true,regenerationClearsPriorEvent:true}));
} finally {
  await browser.close();
  await gpuLock.release();
}
