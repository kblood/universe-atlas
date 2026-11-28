import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCivSummary, parseCivSummary, civKeyFromBodyAddress, readCivSystems, writeCivSummary, purgeCivSummaries,
  CivRegistryMirrorMap, civSummaryStorageKey, CIV_SUMMARY_MAX_SYSTEMS, CIV_SUMMARY_PREFIX,
} from '../src/tardis-civ-bridge.ts';
import { civKey, tardisCandidates, drawTardisTrip, pickTardisTarget } from '../src/tardis.ts';

const SEED = 'BRIDGE-TEST';
const pool = tardisCandidates(SEED);
const regKey = (seed, address) => JSON.stringify([seed, address]);
const bodyOf = c => `${c.systemId}/planet/0`;

function fakeStorage() {
  const m = new Map();
  return {
    m, getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => void m.set(k, String(v)), removeItem: k => void m.delete(k),
    get length() { return m.size; }, key: i => [...m.keys()][i] ?? null,
  };
}

test('body address maps to the TARDIS system key', () => {
  const c = pool[0];
  assert.equal(civKeyFromBodyAddress(bodyOf(c)), civKey(c.galaxyId, c.systemId));
  assert.equal(civKeyFromBodyAddress(`${bodyOf(c)}/moon/1`), civKey(c.galaxyId, c.systemId));
  assert.equal(civKeyFromBodyAddress('not an address'), null);
  assert.equal(civKeyFromBodyAddress(c.systemId), null, 'a system address without a body slot is not a body');
});

test('build then parse round trip', () => {
  const [a, b] = pool;
  const summary = buildCivSummary(SEED, [regKey(SEED, bodyOf(a)), regKey(SEED, bodyOf(b)), regKey(SEED, `${bodyOf(a)}/moon/0`), regKey('OTHER', bodyOf(pool[2])), 'garbage'], new Date(0));
  assert.equal(summary.version, 1);
  assert.equal(summary.seed, SEED);
  assert.equal(summary.updatedAt, '1970-01-01T00:00:00.000Z');
  assert.deepEqual(new Set(summary.systems), new Set([civKey(a.galaxyId, a.systemId), civKey(b.galaxyId, b.systemId)]));
  const read = parseCivSummary(JSON.stringify(summary), SEED);
  assert.equal(read.problem, undefined);
  assert.deepEqual(read.systems, new Set(summary.systems));
});

test('missing data is not a problem; malformed or wrong-seed data is rejected and reported', () => {
  assert.deepEqual(parseCivSummary(null, SEED), { systems: new Set() });
  const good = buildCivSummary(SEED, [regKey(SEED, bodyOf(pool[0]))]);
  const wrongSeed = parseCivSummary(JSON.stringify(good), 'ANOTHER');
  assert.equal(wrongSeed.systems.size, 0);
  assert.match(wrongSeed.problem, /different seed/);
  for (const raw of ['{', '[]', 'null', JSON.stringify({ ...good, version: 2 }), JSON.stringify({ ...good, systems: 'x' }),
    JSON.stringify({ ...good, systems: ['nope'] }), JSON.stringify({ ...good, systems: [good.systems[0], 7] }), JSON.stringify({ ...good, updatedAt: 5 })]) {
    const r = parseCivSummary(raw, SEED);
    assert.equal(r.systems.size, 0, raw);
    assert.ok(r.problem, raw);
  }
});

test('size cap on build and on parse', () => {
  const many = Array.from({ length: CIV_SUMMARY_MAX_SYSTEMS + 50 }, (_, i) => regKey(SEED, `G001/C${i},0,0/0/planet/0`));
  const built = buildCivSummary(SEED, many);
  assert.equal(built.systems.length, CIV_SUMMARY_MAX_SYSTEMS);
  assert.equal(parseCivSummary(JSON.stringify(built), SEED).systems.size, CIV_SUMMARY_MAX_SYSTEMS);
  const oversized = { ...built, systems: [...built.systems, civKey('G001', 'G001/C9999,0,0/0')] };
  assert.match(parseCivSummary(JSON.stringify(oversized), SEED).problem, /oversized/);
});

test('storage failures mean no Civ data and never throw', () => {
  const throwing = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); }, key() { throw new Error('blocked'); }, length: 1 };
  const read = readCivSystems(SEED, throwing);
  assert.equal(read.systems.size, 0);
  assert.ok(read.problem);
  assert.doesNotThrow(() => writeCivSummary(buildCivSummary(SEED, [regKey(SEED, bodyOf(pool[0]))]), throwing));
  assert.doesNotThrow(() => purgeCivSummaries(throwing));
});

test('mirror map writes on set, replace and delete, and clears an empty seed', () => {
  const store = fakeStorage();
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: store, configurable: true });
  try {
    store.setItem(`${CIV_SUMMARY_PREFIX}STALE`, '{}');
    store.setItem('unrelated', '1');
    const map = new CivRegistryMirrorMap();
    assert.equal(store.getItem(`${CIV_SUMMARY_PREFIX}STALE`), null, 'stale summaries are purged at start');
    assert.equal(store.getItem('unrelated'), '1');
    const k1 = regKey(SEED, bodyOf(pool[0])), k2 = regKey(SEED, bodyOf(pool[1]));
    map.set(k1, 1);
    assert.equal(readCivSystems(SEED, store).systems.size, 1);
    map.set(k1, 2); // replacement
    map.set(k2, 3);
    assert.equal(readCivSystems(SEED, store).systems.size, 2);
    map.delete(k1);
    assert.deepEqual(readCivSystems(SEED, store).systems, new Set([civKey(pool[1].galaxyId, pool[1].systemId)]));
    map.clear();
    assert.equal(store.getItem(civSummaryStorageKey(SEED)), null, 'empty registry removes the entry');
  } finally {
    if (original === undefined) delete globalThis.localStorage; else Object.defineProperty(globalThis, 'localStorage', { value: original, configurable: true });
  }
});

test('tardis prefers a Civ system when the set is non-empty', () => {
  assert.ok(pool.length > 5);
  for (let trip = 1; trip <= 5; trip++) {
    const target = pool[(trip * 7) % pool.length];
    const civ = new Set([civKey(target.galaxyId, target.systemId)]);
    const pick = drawTardisTrip(SEED, trip, civ);
    assert.equal(pick.tier, 'civ-settlement');
    assert.equal(pick.candidate.systemId, target.systemId);
    assert.equal(pick.candidate.galaxyId, target.galaxyId);
  }
  assert.notEqual(pickTardisTarget(SEED, 1, pool, { civSystems: new Set() }).tier, 'civ-settlement');
  assert.notEqual(pickTardisTarget(SEED, 1, pool, { civSystems: new Set([civKey('G999', 'G999/C0,0,0/0')]) }).tier, 'civ-settlement', 'a Civ system outside the pool falls through');
});
