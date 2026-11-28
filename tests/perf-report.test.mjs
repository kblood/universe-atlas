import test from 'node:test';
import assert from 'node:assert/strict';
import {aggregateReport,markdownSummary,BUDGET_ROWS} from './helpers/perf-report.mjs';

function run(condition,repeat){
  const capture={
    samples:Object.fromEntries(BUDGET_ROWS.flatMap(r=>r.cpuSystems).map(s=>[`cpu/system/${s}Ms`,[.001]])),
    stats:{'cpu/frameWorkMs':{p95:.1},frameIntervalMs:{p50:.1,p95:.2,p99:.3,max:.4}},
    forestWritesSampled:{matrix:0,color:0},
  };
  const hidden=['none','none-after','all',...BUDGET_ROWS.flatMap(r=>Array.isArray(r.gpuHide)?r.gpuHide:[])];
  return {
    condition,repeat,errors:[],scenarios:{S1:{groundPaused:capture,low100Paused:capture}},
    cpuLoadBefore:{maxPct:0},gpuBefore:{maxUtilizationPct:0},gpuAfter:{},
    gpuAttribution:['low100','groundEye'].map(pose=>({pose,rows:hidden.map(hidden=>({hidden,gpu:{p50:.01,p95:(hidden==='none'||hidden==='none-after') ? .05 : .01}}))})),
  };
}

function report(runs=[run('native',1),run('cpu-proxy',1),run('cpu-proxy',2),run('native',2)],config={}){
  return {config:{conditions:['native','cpu-proxy'],repeats:2,scenarios:['S1'],viewport:[2560,1440],...config},runs};
}

function assertIncomplete(result,reason){
  assert.equal(result.ok,false);
  assert.equal(result.completeness.complete,false);
  assert.match(result.completeness.reasons.join('; '),reason);
  assert.match(result.verdict.overall,/^FAIL \(INCOMPLETE\)/);
  assert.match(markdownSummary(result),/\*\*INCOMPLETE — not acceptance evidence\*\*/);
  assert.match(markdownSummary(result),reason);
}

test('partial saved report keeps available passing tables but cannot pass overall',()=>{
  const partial=report([run('native',1),run('cpu-proxy',1)]);
  partial.ok=true;
  partial.verdict={overall:'PASS'};
  const result=aggregateReport(partial);
  assertIncomplete(result,/missing run native r2; missing run cpu-proxy r2/);
  assert.equal(result.completeness.expectedRuns,4);
  assert.equal(result.completeness.successfulRuns,2);
  assert.equal(result.verdict.cpu,'PASS');
  assert.equal(result.verdict.gpu,'PASS');
  assert.ok(result.budget.length>0);
  assert.ok(result.scenarioTable.length>0);
  assert.match(markdownSummary(result),/Scenario frame distribution/);
  assert.equal(result.contended,false,'incompleteness does not invent contention');
});

test('exactly one successful run for every configured pair completes regardless of order',()=>{
  const result=aggregateReport(report());
  assert.equal(result.ok,true);
  assert.deepEqual(result.completeness,{complete:true,expectedRuns:4,successfulRuns:4,reasons:[]});
  assert.equal(result.verdict.overall,'PASS');
  assert.doesNotMatch(markdownSummary(result),/INCOMPLETE/);
});

test('duplicate successful pair rejects even when every configured pair is present',()=>{
  const input=report();
  input.runs.push(run('native',1));
  const result=aggregateReport(input);
  assertIncomplete(result,/duplicate run native r1 \(2 entries\)/);
  assert.equal(result.verdict.cpu,'PASS');
  assert.equal(result.verdict.gpu,'PASS');
});

test('failed pair rejects completion and retains failure contention label',()=>{
  const input=report();
  input.runs[0].failed=true;
  const result=aggregateReport(input);
  assertIncomplete(result,/run native r1 failed/);
  assert.equal(result.completeness.successfulRuns,3);
  assert.match(result.verdict.overall,/\(CONTENDED\)/);
  assert.ok(result.contentionReasons.includes('run native r1 failed'));
});

test('explicit one condition one repeat slice is complete',()=>{
  const result=aggregateReport(report([run('native',1)],{conditions:['native'],repeats:1}));
  assert.equal(result.ok,true);
  assert.equal(result.completeness.expectedRuns,1);
  assert.equal(result.verdict.overall,'PASS');
});

test('missing condition is incomplete even if all repeats of the other condition are saved',()=>{
  assertIncomplete(aggregateReport(report([run('native',1),run('native',2)])),/missing runs cpu-proxy r1–r2/);
});

test('empty run set is incomplete',()=>{
  assertIncomplete(aggregateReport(report([])),/missing runs native r1–r2/);
});

test('enormous repeat count reports missing ranges without enumerating configured runs',()=>{
  const repeats=Number.MAX_SAFE_INTEGER;
  const input=report([run('native',repeats),run('native',1)],{conditions:['native'],repeats});
  const result=aggregateReport(input);
  assertIncomplete(result,/missing runs native r2–r9007199254740990/);
  assert.equal(result.completeness.expectedRuns,repeats);
  assert.equal(result.completeness.successfulRuns,2);
  assert.deepEqual(result.completeness.reasons,['missing runs native r2–r9007199254740990']);
});

for(const [name,extra] of [
  ['missing identity',{}],['null record',null],['nonobject record','native'],
  ['string repeat',{condition:'native',repeat:'1'}],['zero repeat',{condition:'native',repeat:0}],
  ['fractional repeat',{condition:'native',repeat:1.5}],['missing condition',{repeat:1}],
])test(`malformed pair (${name}) cannot be hidden by a complete run set`,()=>{
  const input=report();
  input.runs.push(extra);
  assertIncomplete(aggregateReport(input),/malformed run 5/);
});

for(const extra of [run('unknown',1),run('native',3)])test(`unexpected pair ${extra.condition} r${extra.repeat} rejects completion`,()=>{
  const input=report();
  input.runs.push(extra);
  assertIncomplete(aggregateReport(input),new RegExp(`unexpected run ${extra.condition} r${extra.repeat}`));
});

test('contention and short labels survive incompleteness and subsequent completion',()=>{
  const input=report([run('native',1)],{short:true});
  input.runs[0].gpuBefore.contenders=['foreign.exe'];
  const result=aggregateReport(input);
  assertIncomplete(result,/missing run native r2/);
  assert.equal(result.verdict.overall,'FAIL (INCOMPLETE) (CONTENDED) (SHORT windows)');
  result.runs.push(run('native',2),run('cpu-proxy',1),run('cpu-proxy',2));
  aggregateReport(result);
  assert.equal(result.ok,true);
  assert.equal(result.verdict.overall,'PASS (CONTENDED) (SHORT windows)');
  assert.deepEqual(result.completeness.reasons,[],'reaggregation clears stale incompleteness');
});

test('a completed harness remains ok when a timing budget fails',()=>{
  const input=report();
  for(const r of input.runs)r.scenarios.S1.groundPaused.stats['cpu/frameWorkMs'].p95=100;
  const result=aggregateReport(input);
  assert.equal(result.ok,true);
  assert.equal(result.verdict.overall,'FAIL');
  assert.doesNotMatch(markdownSummary(result),/INCOMPLETE/);
});
