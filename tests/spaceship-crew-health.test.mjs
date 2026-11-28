import assert from 'node:assert/strict';
import test from 'node:test';
import { advanceCrewHealth, BREATHABLE_THRESHOLDS } from '../src/spaceship-lab/simulation.ts';

test('sealed hull damage does not restore crew health while atmosphere remains unsafe', () => {
  const repairedButUnbreathable = { pressure: 0.99, oxygen: 0.119, fire: 0 };
  assert.ok(advanceCrewHealth(64, repairedButUnbreathable, 0.05) < 64);
});

test('crew health does not recover in carbon-dioxide-rich air', () => {
  const co2Unsafe = { pressure: 0.99, oxygen: 0.13, co2: BREATHABLE_THRESHOLDS.co2, fire: 0 };
  assert.ok(advanceCrewHealth(64, co2Unsafe, 0.05) < 64,
    'the strict carbon-dioxide limit participates in the same unsafe-atmosphere gate');
});

test('crew health recovers gradually in breathable air and fire can outweigh recovery', () => {
  const breathableRoom = { pressure: 0.99, oxygen: 0.13, fire: 0 };
  const recovering = advanceCrewHealth(64, breathableRoom, 0.05);
  assert.ok(recovering > 64 && recovering < 65, 'breathable air restores health gradually');

  const burningRoom = { ...breathableRoom, fire: 0.1 };
  assert.ok(advanceCrewHealth(64, burningRoom, 0.05) < 64,
    'a fire hazard can outweigh the breathable-air recovery rate');
});

test('crew health remains clamped to its 0–100 range', () => {
  const breathableRoom = { pressure: 0.99, oxygen: 0.13, fire: 0 };
  const unsafeRoom = { pressure: 0, oxygen: 0, fire: 0 };
  assert.equal(advanceCrewHealth(99.99, breathableRoom, 0.05), 100);
  assert.equal(advanceCrewHealth(0, unsafeRoom, 0.05), 0);
});
