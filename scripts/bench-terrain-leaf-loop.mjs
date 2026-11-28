// Node microbenchmark for PlanetRenderer.update() terrain work
// (docs/terrain-budget-2026-09-29.md). Usage:
//   node scripts/bench-terrain-leaf-loop.mjs [revision ...]
// Each argument is a git revision of src/planet-renderer.ts, or `worktree`; labels must be unique.
// Revisions run sequentially in one process against the same cached tiles,
// excluding tile building. Round 0 uses argument order; later rounds rotate
// the starting revision cyclically (A/B/C, B/C/A, C/A/B) to vary execution slots.
// Source identities cover only src/planet-renderer.ts; imports and dependencies
// resolve to the current checkout for every revision.
import {createHash} from 'node:crypto';
import {rendererModule,maithea,readSource} from '../tests/terrain-renderer-fixture.mjs';
import {runScenario,benchPoses,gitRendererSource,percentile} from '../tests/terrain-leaf-scenario.mjs';

const revisions=process.argv.slice(2).length?process.argv.slice(2):['worktree'];
const seenRevisions=new Set();
const duplicateRevision=revisions.find(revision=>{if(seenRevisions.has(revision))return true;seenRevisions.add(revision);return false;});
if(duplicateRevision!==undefined)throw new Error(`duplicate revision label ${JSON.stringify(duplicateRevision)}; revision labels must be unique`);
const roundsText=process.env.BENCH_ROUNDS??'3';
if(!/^[0-9]+$/.test(roundsText))throw new Error('BENCH_ROUNDS must be a positive decimal integer from 1 to 100');
const rounds=Number(roundsText);
if(!Number.isSafeInteger(rounds)||rounds<1||rounds>100)throw new Error('BENCH_ROUNDS must be a positive decimal integer from 1 to 100');
const body=maithea(),poses=benchPoses(),results=new Map();
const modules=new Map(),sourceIdentities=[];
let failed=false;
try{
  for(const revision of revisions){
    const source=revision==='worktree'?await readSource('src/planet-renderer.ts'):gitRendererSource(revision);
    if(source===null)throw new Error(`no planet-renderer.ts at ${revision}`);
    const sourceBytes=Buffer.from(source,'utf8');
    sourceIdentities.push({revision,sourceSha256:createHash('sha256').update(sourceBytes).digest('hex'),utf8Bytes:sourceBytes.length});
    modules.set(revision,await rendererModule({prefix:'atlas-leaf-bench-',rendererSource:source}));
  }
  for(let round=0;round<rounds;round++)for(let slot=0;slot<revisions.length;slot++){
    const revision=revisions[(round+slot)%revisions.length];
    const {timings,final}=await runScenario(modules.get(revision).module,body,poses,{deterministicClock:false});
    const bucket=results.get(revision)??new Map();results.set(revision,bucket);
    for(const {phase,ms} of timings)if(phase!=='settle'){(bucket.get(phase)??bucket.set(phase,[]).get(phase)).push(ms);}
    bucket.meta={visible:final.visible,resident:final.resident};
  }
  const rows=[];
  for(const [revision,bucket] of results)for(const [phase,values] of bucket)
    rows.push({revision,phase,frames:values.length,meanMs:+(values.reduce((a,b)=>a+b,0)/values.length).toFixed(3),p50Ms:+percentile(values,.5).toFixed(3),p95Ms:+percentile(values,.95).toFixed(3),maxMs:+Math.max(...values).toFixed(3),visible:bucket.meta.visible,resident:bucket.meta.resident});
  console.table(rows);
  console.log(JSON.stringify({node:process.version,rounds,revisionSchedule:'cyclic-rotation',sourceIdentityScope:'src/planet-renderer.ts only; imports and dependencies resolve to the current checkout',sourceIdentities,rows}));
}catch(error){
  failed=true;
  throw error;
}finally{
  let cleanupFailed=false,cleanupError;
  for(const {cleanup} of modules.values()){
    try{await cleanup();}catch(error){
      if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}
    }
  }
  if(!failed&&cleanupFailed)throw cleanupError;
}
