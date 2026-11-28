// Fair-protocol analysis (argv[2] = the scripts/cost-fair/run.sh OUT dir; decisions addendum (6), Q-A): medians over processes, distribution-free 95% CI of the median
// (order statistics; n = 30 -> ranks 10 and 21), A/A bias demonstrated only if the A/A CI excludes 0.
import {readFileSync, rmSync, writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
if (!process.argv[2]) throw new Error('usage: node scripts/cost-fair/analyze.mjs <outDir>');
const O = pathToFileURL(process.argv[2].replace(/[\\/]?$/, '/'));
rmSync(new URL('analysis.json', O), {force:true});
rmSync(new URL('analysis.txt', O), {force:true});
const lines = f => readFileSync(new URL(f, O), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const c1 = lines('c1.jsonl'), orbit = lines('orbit.jsonl');
const worlds = ['Maithea', 'Selawyn', 'Raiva', 'Lethuris'];
const parsedOrbit = orbit.flatMap((r, index) => {
  if (!worlds.includes(r?.world)) return [];
  const match = typeof r.label === 'string' ? /^(AB|AA)\|first=(ref|cand)$/.exec(r.label) : null;
  if (!match || match[0] !== r.label) throw new Error(`Invalid orbit label for ${r.world} row ${index}: expected exactly AB|first=ref, AB|first=cand, AA|first=ref or AA|first=cand`);
  return [{...r, kind: match[1], first: match[2]}];
});
for (const w of worlds) {
  for (const kind of ['AB', 'AA']) {
    if (!c1.some(r => r.world === w && r.label === kind)) throw new Error(`Missing C1 rows for ${w} ${kind}: expected at least one row`);
    if (!parsedOrbit.some(r => r.world === w && r.kind === kind)) throw new Error(`Missing orbit rows for ${w} ${kind}: expected at least one row`);
  }
}
const sorted = a => [...a].sort((x, y) => x - y);
const median = a => {const s = sorted(a), n = s.length;return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2;};
// Binomial order-statistic CI for the median: largest k with P(Bin(n,.5) < k) <= .025.
const ciRanks = n => {const total = 1n << BigInt(n);let cumulative = 0n, coefficient = 1n, k = 0;
  // coefficient = C(n,k); .025 = 1/40, so compare integer counts without Number overflow or rounding.
  while (k <= n && 40n * (cumulative + coefficient) <= total) {
    cumulative += coefficient;coefficient = coefficient * BigInt(n - k) / BigInt(k + 1);k++;
  }return [k, n - k + 1];};
const ci = a => {const s = sorted(a), [lo, hi] = ciRanks(s.length);return [s[lo - 1], s[hi - 1]];};
const pct = x => (100 * x).toFixed(2);
const out = [];const verdict = {};
const orbitGrowth = r => {const {first} = r;const med = a => sorted(a)[a.length >> 1];
  // first=ref: rootA = ref (main1), rootB = cand; first=cand: rootA = cand, rootB = ref.
  const ref = first === 'ref' ? r.aMs : r.bMs, cand = first === 'ref' ? r.bMs : r.aMs;return med(cand) / med(ref) - 1;};
for (const w of worlds) {
  const rows = {};
  for (const kind of ['AB', 'AA']) {
    const c = c1.filter(r => r.world === w && r.label === kind), o = parsedOrbit.filter(r => r.world === w && r.kind === kind);
    for (let i = 0; i < c.length; i++) {
      if (!Number.isFinite(c[i].weighted)) throw new Error(`Invalid weighted C1 value for ${w} ${kind} row ${i}: expected a finite number`);
      if (c[i].first !== 'ref' && c[i].first !== 'cand') throw new Error(`Invalid C1 first arm for ${w} ${kind} row ${i}: expected exactly ref or cand`);
    }
    for (let i = 0; i < o.length; i++) {
      for (const arm of ['aMs', 'bMs']) {
        const durations = o[i][arm];
        if (!Array.isArray(durations) || !durations.length) throw new Error(`Invalid orbit timing for ${w} ${kind} row ${i} arm ${arm}: expected a nonempty array`);
        for (let sample = 0; sample < durations.length; sample++) if (!Number.isFinite(durations[sample]) || durations[sample] <= 0) throw new Error(`Invalid orbit timing for ${w} ${kind} row ${i} arm ${arm} sample ${sample}: expected a finite positive numeric duration`);
      }
      if (o[i].aMs.length !== o[i].bMs.length) throw new Error(`Invalid orbit timing for ${w} ${kind} row ${i} arm bMs: paired arrays must have equal lengths (aMs=${o[i].aMs.length}, bMs=${o[i].bMs.length})`);
    }
    rows[kind] = {
      n: c.length, nOrbit: o.length,
      weighted: c.map(r => r.weighted), outside: c.map(r => r.outsideOverhead), inMassif: c.map(r => r.inMassifOverhead),
      orbit: o.map(orbitGrowth),
      byFirst: Object.fromEntries(['ref', 'cand'].map(f => [f, median(c.filter(r => r.first === f).map(r => r.weighted))])),
      orbitByFirst: Object.fromEntries(['ref', 'cand'].map(f => [f, median(o.filter(r => r.first === f).map(orbitGrowth))])),
    };
  }
  const judge = (metric, budget) => {
    const ab = rows.AB[metric], aa = rows.AA[metric], mAB = median(ab), mAA = median(aa), ciAA = ci(aa), ciAB = ci(ab);
    const demonstrated = ciAA[0] > 0 || ciAA[1] < 0, judged = demonstrated ? mAB - mAA : mAB;
    const r = {metric, n: ab.length, nAA: aa.length, medianAB: mAB, ciAB, medianAA: mAA, ciAA, aaBiasDemonstrated: demonstrated, judged, budget, met: judged <= budget};
    out.push(`${w} ${metric}: A/B median ${pct(mAB)}% [${pct(ciAB[0])}, ${pct(ciAB[1])}] (n=${ab.length}); A/A median ${pct(mAA)}% [${pct(ciAA[0])}, ${pct(ciAA[1])}] (n=${aa.length}); A/A bias ${demonstrated ? 'DEMONSTRATED' : 'not demonstrated'}; judged ${pct(judged)}% vs ${pct(budget)}% -> ${r.met ? 'MET' : 'NOT MET'}`);
    return r;
  };
  verdict[w] = {c1: judge('weighted', .08), orbit: judge('orbit', .05),
    info: {outsideAB: median(rows.AB.outside), outsideAA: median(rows.AA.outside), inMassifAB: median(rows.AB.inMassif), inMassifAA: median(rows.AA.inMassif),
      rangeAB: [Math.min(...rows.AB.weighted), Math.max(...rows.AB.weighted)], rangeAA: [Math.min(...rows.AA.weighted), Math.max(...rows.AA.weighted)],
      orbitRangeAB: [Math.min(...rows.AB.orbit), Math.max(...rows.AB.orbit)], orbitRangeAA: [Math.min(...rows.AA.orbit), Math.max(...rows.AA.orbit)],
      c1ByFirstAB: rows.AB.byFirst, c1ByFirstAA: rows.AA.byFirst, orbitByFirstAB: rows.AB.orbitByFirst, orbitByFirstAA: rows.AA.orbitByFirst}};
  const i = verdict[w].info;
  out.push(`${w} INFO: C1 outside A/B ${pct(i.outsideAB)}% A/A ${pct(i.outsideAA)}%; in-massif A/B ${pct(i.inMassifAB)}% A/A ${pct(i.inMassifAA)}%; C1 range A/B ${pct(i.rangeAB[0])}..${pct(i.rangeAB[1])}% A/A ${pct(i.rangeAA[0])}..${pct(i.rangeAA[1])}%; orbit range A/B ${pct(i.orbitRangeAB[0])}..${pct(i.orbitRangeAB[1])}% A/A ${pct(i.orbitRangeAA[0])}..${pct(i.orbitRangeAA[1])}%; C1 by first arm A/B ref ${pct(i.c1ByFirstAB.ref)} cand ${pct(i.c1ByFirstAB.cand)}, A/A ref ${pct(i.c1ByFirstAA.ref)} cand ${pct(i.c1ByFirstAA.cand)}; orbit by first A/B ref ${pct(i.orbitByFirstAB.ref)} cand ${pct(i.orbitByFirstAB.cand)}, A/A ref ${pct(i.orbitByFirstAA.ref)} cand ${pct(i.orbitByFirstAA.cand)}`);
}
const all = Object.values(verdict).every(v => v.c1.met && v.orbit.met);
out.push(`ALL MET: ${all}  (CI ranks for n=30: ${ciRanks(30)})`);
console.log(out.join('\n'));
writeFileSync(new URL('analysis.json', O), JSON.stringify(verdict, null, 1) + '\n');
writeFileSync(new URL('analysis.txt', O), out.join('\n') + '\n');
