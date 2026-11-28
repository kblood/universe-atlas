// Browser check of tardis-lab.html against a built dist (run `npm run build` first).
// Usage: node tests/tardis-lab.browser.mjs   (starts `vite preview` on a free port unless ATLAS_URL is set)
// Not part of `npm test`. Screenshots go to test-results/tardis/.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { tardisCandidates } from '../src/tardis.ts';
import { buildCivSummary, civSummaryStorageKey } from '../src/tardis-civ-bridge.ts';
import { startDistPreview, stopServer } from './helpers/free-port.mjs';

const shots = 'test-results/tardis';
await mkdir(shots, { recursive: true });
let server = null;
let base = process.env.ATLAS_URL;
if (!base) { server = await startDistPreview({ root: '.', dist: 'dist' }); base = server.base; }
const browser = await chromium.launch({ headless: true, args: browserArgs });
const results = {};
try {
  const context = await browser.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await context.newPage();
  const consoleErrors = [], pageErrors = [], glbResponses = [];
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('response', r => { if (r.url().endsWith('.glb')) glbResponses.push({ url: r.url(), status: r.status(), method: r.request().method() }); });

  await page.goto(`${base}tardis-lab.html?seed=BROWSER-CHECK`, { waitUntil: 'networkidle' });
  assert.equal(await page.locator('#seed').inputValue(), 'BROWSER-CHECK', 'seed from the query is applied');
  await page.waitForSelector('#model-stage canvas', { timeout: 30000 });
  results.canvas = true;
  await page.waitForFunction(() => !document.querySelector('#view-exterior').disabled && !document.querySelector('#view-interior').disabled);
  assert.equal(await page.locator('#view-exterior').getAttribute('aria-pressed'), 'true');
  await page.screenshot({ path: `${shots}/tardis-exterior-desktop.png` });

  await page.locator('#view-interior').click();
  await page.waitForFunction(() => document.querySelector('#view-interior').getAttribute('aria-pressed') === 'true', null, { timeout: 30000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${shots}/tardis-interior-desktop.png` });
  await page.locator('#view-exterior').click();
  await page.waitForFunction(() => document.querySelector('#view-exterior').getAttribute('aria-pressed') === 'true', null, { timeout: 30000 });
  results.viewSwitch = true;

  for (const name of ['exterior', 'interior']) {
    const get = glbResponses.filter(r => r.url.includes(`tardis-${name}.glb`) && r.method === 'GET');
    assert.ok(get.length && get.every(r => r.status === 200), `${name} GLB loaded with 200`);
  }
  assert.ok(glbResponses.every(r => r.status < 400), 'no GLB 404');
  results.glb = glbResponses.map(r => `${r.method} ${r.status} ${r.url.split('/').pop()}`);

  // Seed input and a trip.
  await page.locator('#seed').fill('Seed Two');
  await page.locator('#seed').press('Enter');
  assert.equal(await page.locator('#seed').inputValue(), 'Seed Two');
  await page.locator('#trip').click();
  await page.waitForSelector('#arrival:not([hidden])');
  const destination = await page.locator('#destination').textContent();
  const reason = await page.locator('#reason').textContent();
  assert.match(destination, /^Destination: .+\(galaxy .+, system .+\)$/);
  assert.match(reason, /^Why: .{5,}/);
  const href = new URL(await page.locator('#travel').getAttribute('href'), page.url());
  const m = destination.match(/galaxy (\S+), system ([^)]+)\)/);
  assert.equal(href.searchParams.get('seed'), 'Seed Two');
  assert.equal(href.searchParams.get('g'), m[1]);
  assert.equal(href.searchParams.get('system'), m[2]);
  assert.equal(href.searchParams.get('date'), null, 'a departure at the catalogue epoch omits date');
  for (const key of ['wv', 'mv', 'bv']) assert.ok(href.searchParams.get(key), `travel link carries ${key}`);
  results.trip = { destination, reason, href: href.search };
  await page.locator('#trip').click();
  assert.match(await page.locator('#trip-label').textContent(), /trip 2$/, 'second trip increments');
  await page.screenshot({ path: `${shots}/tardis-trip-desktop.png`, fullPage: true });

  assert.deepEqual(consoleErrors, [], 'no console errors');
  assert.deepEqual(pageErrors, [], 'no page errors');
  results.consoleErrors = 0;

  // 390 px viewport: no horizontal scrolling.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, bodyScroll: document.body.scrollWidth }));
  assert.ok(overflow.scrollWidth <= overflow.clientWidth && overflow.bodyScroll <= overflow.clientWidth, `no horizontal scroll at 390px ${JSON.stringify(overflow)}`);
  results.mobile = overflow;
  await page.screenshot({ path: `${shots}/tardis-trip-390.png`, fullPage: true });

  // A departure with a date (same-origin Atlas referrer) carries that date to the destination.
  const dated = await context.newPage();
  await dated.route('**/index.html*', route => route.fulfill({ contentType: 'text/html', body: '<a>atlas</a>' }));
  await dated.goto(`${base}index.html?seed=Dated&date=1000000000000000`);
  await dated.evaluate(href => { location.href = href; }, `${base}tardis-lab.html`);
  await dated.waitForURL(/tardis-lab\.html/);
  await dated.waitForSelector('#trip');
  await dated.locator('#trip').click();
  await dated.waitForSelector('#arrival:not([hidden])');
  const datedHref = new URL(await dated.locator('#travel').getAttribute('href'), dated.url());
  results.datedTravel = datedHref.search;
  assert.equal(datedHref.searchParams.get('seed'), 'Dated', 'seed comes from the departure Atlas');
  assert.ok(datedHref.searchParams.get('date'), 'a dated departure carries date to the travel link');
  await context.close();

  // Imported Civ systems: a valid per-seed summary in localStorage is read and preferred.
  {
    const civSeed = 'CIV-BRIDGE';
    const pool = tardisCandidates(civSeed);
    const target = pool[Math.floor(pool.length / 3)];
    const summary = buildCivSummary(civSeed, [JSON.stringify([civSeed, `${target.systemId}/planet/0`])]);
    const civContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await civContext.addInitScript(([key, value]) => { try { localStorage.setItem(key, value); } catch { /* ignore */ } }, [civSummaryStorageKey(civSeed), JSON.stringify(summary)]);
    const civPage = await civContext.newPage();
    const civErrors = [];
    civPage.on('pageerror', e => civErrors.push(e.message));
    await civPage.goto(`${base}tardis-lab.html?seed=${civSeed}`, { waitUntil: 'networkidle' });
    assert.match(await civPage.locator('#civ-note').textContent(), /1 system with an imported Civ settlement found/);
    await civPage.locator('#trip').click();
    await civPage.waitForSelector('#arrival:not([hidden])');
    assert.match(await civPage.locator('#tier').textContent(), /Imported Civ settlement/);
    assert.ok((await civPage.locator('#destination').textContent()).includes(`system ${target.systemId})`), 'trip lands in the imported Civ system');
    // A malformed summary is ignored and reported, and the trip falls back.
    await civPage.evaluate(key => localStorage.setItem(key, '{"version":1'), civSummaryStorageKey(civSeed));
    await civPage.locator('#trip').click();
    assert.match(await civPage.locator('#civ-note').textContent(), /none available \(.*ignored\)/);
    assert.doesNotMatch(await civPage.locator('#tier').textContent(), /Civ settlement/);
    assert.deepEqual(civErrors, [], 'no page errors with Civ data');
    results.civBridge = { target: target.systemId, tier: 'civ-settlement' };
    await civContext.close();
  }

  // No-WebGL fallback: text and links stay, no errors.
  const noGl = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await noGl.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) { return /webgl/i.test(String(type)) ? null : original.call(this, type, ...rest); };
  });
  const p2 = await noGl.newPage();
  const errs2 = [];
  p2.on('pageerror', e => errs2.push(e.message));
  p2.on('console', m => { if (m.type() === 'error') errs2.push(m.text()); });
  await p2.goto(`${base}tardis-lab.html`, { waitUntil: 'networkidle' });
  await p2.waitForFunction(() => /unavailable/.test(document.querySelector('#model-note').textContent), null, { timeout: 15000 });
  assert.equal(await p2.locator('#model-stage canvas').count(), 0);
  await p2.locator('#trip').click();
  await p2.waitForSelector('#arrival:not([hidden])');
  assert.ok(await p2.locator('#travel').getAttribute('href'));
  assert.ok(await p2.locator('#return-origin').isVisible());
  assert.deepEqual(errs2, [], 'no errors without WebGL');
  await p2.screenshot({ path: `${shots}/tardis-no-webgl-390.png`, fullPage: true });
  results.noWebGl = true;
  console.log(JSON.stringify({ ok: true, ...results }, null, 1));
} finally {
  await browser.close();
  if (server) stopServer(server.child);
}
