import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/';
const lock = await acquireGpuLock({ owner: 'Biosphere regeneration search and lineage identity', capture: false, timeoutMs: 30000 });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('biosphere-lab.html', base).href, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__biosphereLab?.ready === true, undefined, { timeout: 30000 });

  const previous = await page.evaluate(() => ({
    seed: window.__biosphereLab.world.seed,
    species: window.__biosphereLab.world.species[0],
  }));
  assert.ok(previous.species, 'the initial deterministic world has a selectable species');
  await page.locator('#species-search').fill(previous.species.name);
  await page.locator('#species-select').selectOption(previous.species.id);
  await page.locator('#lab-mode').selectOption('lineage');
  await page.waitForFunction(id => window.__biosphereLab?.ready
    && document.querySelector(`#lineage-scroll [data-species-id="${CSS.escape(id)}"]`), previous.species.id);
  assert.equal(await page.locator('#species-search').inputValue(), previous.species.name);

  const nextSeed = 'BIOSPHERE-REGENERATION-SEARCH-IDENTITY-20261025';
  await page.locator('#biosphere-seed').fill(nextSeed);
  await page.locator('#regenerate').click();
  await page.waitForFunction(seed => window.__biosphereLab?.ready && window.__biosphereLab.world.seed === seed,
    nextSeed, { timeout: 30000 });

  const regenerated = await page.evaluate(() => ({
    seed: window.__biosphereLab.world.seed,
    speciesIds: window.__biosphereLab.world.species.map(species => species.id),
    selectedSpeciesId: window.__biosphereLab.selectedSpeciesId,
    search: document.querySelector('#species-search').value,
    optionIds: [...document.querySelector('#species-select').options].map(option => option.value).filter(Boolean),
    lineageIds: [...document.querySelectorAll('#lineage-scroll [data-species-id]')].map(row => row.dataset.speciesId),
  }));
  assert.equal(regenerated.seed, nextSeed);
  assert.equal(regenerated.search, '', 'a query for the previous world is cleared when a new seed is applied');
  assert.ok(regenerated.speciesIds.includes(regenerated.selectedSpeciesId),
    'the selected species belongs to the newly generated world');
  assert.ok(regenerated.optionIds.includes(regenerated.selectedSpeciesId),
    'the species selector is rebuilt around the new world selection');
  assert.ok(regenerated.lineageIds.every(id => regenerated.speciesIds.includes(id)),
    'the rebuilt lineage contains only species from the new world');
  assert.deepEqual(errors, [], 'regeneration rebuilds search and lineage without browser errors');
  console.log(JSON.stringify({ ok: true, checks: ['searchClearedOnRegeneration', 'selectionBelongsToNewWorld', 'lineageContainsOnlyCurrentSpecies'], previousSeed: previous.seed, nextSeed }));
} finally {
  await browser?.close();
  await lock.release();
}
