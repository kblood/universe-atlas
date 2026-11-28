import test from 'node:test';
import assert from 'node:assert/strict';
import { pickTardisTarget, tardisCandidates, drawTardisTrip, tardisDestinationHref, civKey, nextTardisTripNumber } from '../src/tardis.ts';
import { CATALOGUE_EPOCH_NS } from '../src/world-time.ts';

const synthetic = Array.from({ length: 40 }, (_, i) => ({ galaxyId: 'g1', systemId: `s${i}`, name: `Sys ${i}` }));

test('same seed and trip give the same destination; no Math.random', () => {
  const original = Math.random;
  Math.random = () => { throw new Error('Math.random must not be used'); };
  try {
    const a = pickTardisTarget('seed-a', 3, synthetic);
    const b = pickTardisTarget('seed-a', 3, [...synthetic].reverse());
    assert.equal(a.candidate.systemId, b.candidate.systemId, 'input order must not matter');
    const real1 = drawTardisTrip('test-seed', 1), real2 = drawTardisTrip('test-seed', 1);
    assert.ok(real1);
    assert.equal(real1.candidate.systemId, real2.candidate.systemId);
    assert.equal(real1.candidate.galaxyId, real2.candidate.galaxyId);
  } finally { Math.random = original; }
});

test('different trip numbers can give different targets', () => {
  const ids = new Set();
  for (let trip = 1; trip <= 12; trip++) ids.add(pickTardisTarget('seed-a', trip, synthetic).candidate.systemId);
  assert.ok(ids.size > 1, `expected variation, got ${[...ids]}`);
  const real = new Set();
  for (let trip = 1; trip <= 6; trip++) { const p = drawTardisTrip('test-seed', trip); real.add(`${p.candidate.galaxyId}/${p.candidate.systemId}`); }
  assert.ok(real.size > 1);
});

test('priority: Civ settlement beats biosphere beats mapped', () => {
  const civ = new Set([civKey('g1', 's7')]);
  const alive = c => (['s3', 's7', 's9'].includes(c.systemId) ? `Planet ${c.systemId}` : null);
  for (let trip = 1; trip <= 10; trip++) {
    const p = pickTardisTarget('seed-a', trip, synthetic, { civSystems: civ, biosphereOf: alive });
    assert.equal(p.tier, 'civ-settlement');
    assert.equal(p.candidate.systemId, 's7');
  }
  const seen = new Set();
  for (let trip = 1; trip <= 30; trip++) {
    const p = pickTardisTarget('seed-a', trip, synthetic, { biosphereOf: alive });
    assert.equal(p.tier, 'biosphere');
    assert.ok(['s3', 's7', 's9'].includes(p.candidate.systemId));
    assert.match(p.reason, /biosphere/);
    seen.add(p.candidate.systemId);
  }
  assert.ok(seen.size > 1);
  const mapped = pickTardisTarget('seed-a', 1, synthetic, { biosphereOf: () => null });
  assert.equal(mapped.tier, 'mapped');
  assert.match(mapped.reason, /mapped system/);
});

test('fallback when there is no Civ data: empty or missing civ set skips tier (a)', () => {
  const alive = c => (c.systemId === 's5' ? 'Planet five' : null);
  for (const civSystems of [undefined, new Set()]) {
    const p = pickTardisTarget('seed-a', 2, synthetic, { civSystems, biosphereOf: alive });
    assert.equal(p.tier, 'biosphere');
    assert.equal(p.candidate.systemId, 's5');
    assert.match(p.reason, /No Civ settlement data/);
  }
  // A Civ set that matches nothing in the pool also falls through.
  const p = pickTardisTarget('seed-a', 2, synthetic, { civSystems: new Set([civKey('other', 'x')]), biosphereOf: alive });
  assert.equal(p.tier, 'biosphere');
  assert.equal(pickTardisTarget('seed-a', 1, [], {}), null);
});

test('trip numbers are validated and the counter never wraps', () => {
  assert.throws(() => pickTardisTarget('seed-a', 0, synthetic), RangeError);
  assert.throws(() => pickTardisTarget('seed-a', 1.5, synthetic), RangeError);
  assert.equal(nextTardisTripNumber(0), 1);
});

test('real catalogue pool resolves and the URL uses the Atlas transit shape', () => {
  const pool = tardisCandidates('test-seed');
  assert.ok(pool.length > 0);
  const pick = drawTardisTrip('test-seed', 1);
  assert.ok(['biosphere', 'mapped'].includes(pick.tier));
  const url = new URL(tardisDestinationHref('test-seed', pick.candidate, CATALOGUE_EPOCH_NS + 5n), 'https://atlas.invalid/');
  assert.equal(url.pathname, '/index.html');
  assert.equal(url.searchParams.get('seed'), 'test-seed');
  assert.equal(url.searchParams.get('g'), pick.candidate.galaxyId);
  assert.equal(url.searchParams.get('system'), pick.candidate.systemId);
  assert.equal(url.searchParams.get('date'), (CATALOGUE_EPOCH_NS + 5n).toString());
  assert.ok(url.searchParams.get('wv'));
});
