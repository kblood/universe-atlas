import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const worlds = ['Maithea', 'Selawyn', 'Raiva', 'Lethuris'];
const analyzer = fileURLToPath(new URL('./analyze.mjs', import.meta.url));

function fixture(t, mutateOrbit = () => {}) {
  const dir = mkdtempSync(join(tmpdir(), 'cost-fair-analyze-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const c1 = [], orbit = [];
  for (const world of worlds) for (const kind of ['AB', 'AA']) {
    for (let i = 0; i < 6; i++) {
      const first = i % 2 ? 'cand' : 'ref';
      const growth = kind === 'AB' ? .02 : 0;
      c1.push({world, label: kind, first, weighted: growth, outsideOverhead: growth, inMassifOverhead: growth});
      const ref = [100, 100, 100], cand = ref.map(ms => ms * (1 + growth));
      orbit.push({world, label: `${kind}|first=${first}`, rounds: 3,
        aMs: first === 'ref' ? ref : cand, bMs: first === 'ref' ? cand : ref});
    }
  }
  mutateOrbit(orbit);
  for (const [name, rows] of [['c1', c1], ['orbit', orbit]]) {
    writeFileSync(join(dir, `${name}.jsonl`), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  }
  return {dir, result: spawnSync(process.execPath, [analyzer, dir], {encoding: 'utf8', timeout: 10_000})};
}

test('malformed selected orbit timings fail before reports are created', t => {
  const {dir, result} = fixture(t, rows => {rows[0].bMs = [null];});
  assert.ifError(result.error);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid orbit timing for Maithea AB row 0 arm bMs sample 0: expected a finite positive numeric duration/);
  assert.equal(existsSync(join(dir, 'analysis.json')), false);
  assert.equal(existsSync(join(dir, 'analysis.txt')), false);
});

test('valid producer-shaped timing records create both reports', t => {
  const {dir, result} = fixture(t);
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(readFileSync(join(dir, 'analysis.json'), 'utf8'));
  assert.deepEqual(Object.keys(report), worlds);
  for (const world of worlds) {
    assert.equal(report[world].c1.met, true);
    assert.equal(report[world].orbit.met, true);
    assert.equal(report[world].orbit.n, 6);
    assert.equal(report[world].orbit.nAA, 6);
    assert.ok(Math.abs(report[world].orbit.medianAB - .02) < 1e-12);
    assert.equal(report[world].orbit.medianAA, 0);
  }
  assert.match(readFileSync(join(dir, 'analysis.txt'), 'utf8'), /ALL MET: true/);
});
