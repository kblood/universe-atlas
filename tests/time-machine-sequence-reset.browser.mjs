import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { ERA_CHECKPOINTS } from '../src/cosmology.ts';
import { dateYears } from '../src/world-time.ts';

const base = process.env.ATLAS_URL || 'http://127.0.0.1:5186/';
const browser = await chromium.launch({ headless: true, args: browserArgs });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  await page.goto(`${base}time-machine-lab.html`, { waitUntil: 'networkidle' });

  const date = page.locator('#transit-years');
  const previous = page.locator('#transit-previous-era');
  const next = page.locator('#transit-next-era');
  await date.fill('100000000');
  assert.match(await previous.textContent(), /Previous era: Recombination \/ CMB/,
    'at an exact checkpoint Previous skips that checkpoint and selects the strictly earlier era');
  assert.match(await next.textContent(), /Next era: Galaxy assembly/,
    'at an exact checkpoint Next selects the strictly later era');

  await previous.click();
  assert.equal(await date.inputValue(),dateYears(ERA_CHECKPOINTS.find(checkpoint=>checkpoint.id==='recombination').tNs),
    'choosing the previous checkpoint applies its exact timestamp');
  assert.equal(await page.locator('#transit-checkpoint').inputValue(),'recombination',
    'the checkpoint selector reflects the exact newly applied date');
  assert.match(await page.locator('#transit-checkpoint-description').textContent(),/atoms form; the whole-sky CMB field is illustrative/,
    'the selected checkpoint description follows the applied timestamp');
  await next.click();
  assert.equal(await date.inputValue(),'100000000','Next returns to the exact later checkpoint');
  assert.equal(await page.locator('#transit-checkpoint').inputValue(),'first-stars');

  await date.fill('100000000.25');
  assert.match(await previous.textContent(), /Previous era: First stars/,
    'a fractional-year draft just after a checkpoint makes that checkpoint the previous era');
  assert.match(await page.locator('#transit-previous-era-date').textContent(), /0\.25 years earlier than the entered destination/,
    'the previous interval retains the exact quarter-year draft offset');
  assert.match(await next.textContent(), /Next era: Galaxy assembly/);
  assert.match(await page.locator('#transit-next-era-date').textContent(), /399999999\.75 years later than the entered destination/,
    'the next interval is measured from the fractional draft rather than the checkpoint or departure');

  const coordinates = page.locator('[data-lever="coordinates"]');
  const lock = page.locator('[data-lever="lock"]');
  const transit = page.locator('[data-lever="dematerialize"]');
  await coordinates.click();
  await lock.click();
  assert.equal(await transit.getAttribute('aria-current'), 'step', 'transit should be armed after coordinates and lock');
  const restart = page.locator('#restart-lever-sequence');
  assert.equal(await restart.isEnabled(), true);
  await restart.click();
  assert.equal(await coordinates.getAttribute('aria-current'), 'step', 'manual restart returns the next action to coordinates');
  assert.equal(await lock.getAttribute('aria-current'), null, 'manual restart clears the armed lock step');
  assert.equal(await transit.getAttribute('aria-current'), null, 'manual restart disarms transit');
  assert.equal(await page.locator('[data-lever].pulled').count(), 0, 'manual restart clears every pulled lever indicator');
  assert.equal(await restart.isDisabled(), true, 'restart disables after the sequence returns to its initial step');
  assert.match(await page.locator('#status').textContent(), /Lever sequence restarted/);

  await coordinates.click();
  await lock.click();
  assert.equal(await transit.getAttribute('aria-current'), 'step', 'the operator can arm a fresh sequence after restart');

  await date.evaluate(element => {
    element.value = '1';
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Pull coordinates and set the lock again'));
  assert.equal(await coordinates.getAttribute('aria-current'), 'step');
  assert.equal(await transit.getAttribute('aria-current'), null, 'changing destination time must disarm transit');
  assert.equal(await page.locator('#restart-lever-sequence').isEnabled(), false);

  await transit.click();
  assert.match(await page.locator('#status').textContent(), /Sequence interrupted/);

  await date.fill('100000000');
  await coordinates.click();
  await lock.click();
  assert.equal(await transit.getAttribute('aria-current'), 'step', 'a valid transit sequence is locked before changing destination seed');
  const seedInput = page.locator('#transit-seed-input');
  const applySeed = page.locator('#apply-transit-seed');
  const appliedSeedBeforeDraft = await page.locator('#transit-seed-value').textContent();
  await seedInput.fill(`  ${appliedSeedBeforeDraft}  `);
  assert.match(await page.locator('#transit-seed-draft-notice').textContent(),
    /normalizes to the applied seed/,
    'whitespace-only seed text explains that normalization leaves the applied identity unchanged');
  await applySeed.click();
  assert.equal(await seedInput.inputValue(), appliedSeedBeforeDraft,
    'applying an equivalent seed draft normalizes the text without changing the seed');
  assert.match(await page.locator('#transit-seed-status').textContent(), /already applied/);
  assert.equal(await transit.getAttribute('aria-current'), 'step',
    'normalizing an equivalent seed does not disarm an already locked transit sequence');
  assert.equal(await page.locator('#transit-seed-draft-notice').isHidden(), true);
  assert.equal(await page.locator('#discard-transit-seed').isDisabled(), true);
  await seedInput.fill('  NEXT-TRANSIT-SEED  ');
  assert.match(await page.locator('#transit-seed-draft-notice').textContent(), /differs from the applied seed/);
  assert.equal(await page.locator('#transit-seed-value').textContent(), appliedSeedBeforeDraft,
    'editing the seed draft does not change the seed used by transit');
  assert.equal(await transit.getAttribute('aria-current'), 'step', 'editing a seed draft does not disarm the locked transit sequence');
  assert.equal(await date.inputValue(), '100000000', 'editing a seed draft preserves destination time');

  await seedInput.fill('   ');
  await applySeed.click();
  assert.equal(await seedInput.getAttribute('aria-invalid'), 'true', 'an empty normalized seed is rejected');
  assert.equal(await transit.getAttribute('aria-current'), 'step', 'rejecting an empty seed preserves the valid locked sequence');
  assert.equal(await date.inputValue(), '100000000', 'rejecting an empty seed preserves destination time');

  await seedInput.fill('  NEXT-TRANSIT-SEED  ');
  await applySeed.click();
  assert.equal(await page.locator('#transit-seed-value').textContent(), 'NEXT-TRANSIT-SEED', 'applying a seed stores its normalized value');
  assert.equal(await seedInput.inputValue(), 'NEXT-TRANSIT-SEED');
  assert.equal(await transit.getAttribute('aria-current'), null, 'applying a different seed disarms the previously locked sequence');
  assert.equal(await coordinates.getAttribute('aria-current'), 'step', 'applying a different seed requires coordinates first');
  assert.equal(await date.inputValue(), '100000000', 'applying a different seed preserves destination time');
  assert.equal(await page.locator('#restart-lever-sequence').isEnabled(), false, 'a reset sequence has no in-progress restart action');
  assert.deepEqual(pageErrors, []);
  console.log('Time Machine sequence reset PASS: date edits and applied seed changes disarm locked transit; seed drafts and invalid seed applications preserve it.');
} finally {
  await browser.close();
}
