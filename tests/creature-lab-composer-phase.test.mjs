import test from 'node:test';
import assert from 'node:assert/strict';
import {createComposerPhaseScrubber} from '../src/creature-lab-composer-phase.ts';

function clock(time=1,period=2){
 const host={time,period,seeks:[]};
 host.scrubber=createComposerPhaseScrubber({
  getTime:()=>host.time,
  getPeriod:()=>host.period,
  seek:time=>{host.time=time;host.seeks.push(time);},
 });
 return host;
}

test('one scrub retains its cycle as seeking advances the host clock; a new scrub snapshots again',()=>{
 const host=clock(),scrubber=host.scrubber;
 scrubber.begin();
 const times=[.5,1,.9,1].map(phase=>{scrubber.input(phase);return host.time;});
 assert.deepEqual(times,[1,2,1.8,2]);
 assert.deepEqual(host.seeks,times);
 scrubber.end();
 scrubber.begin();
 scrubber.input(.9);
 assert.equal(host.time,3.8,'new interaction starts in the cycle at the current endpoint');
});

test('input-only interactions lazily snapshot and retain the cycle until end',()=>{
 const host=clock(),scrubber=host.scrubber;
 for(const phase of [.5,1,.9,1])scrubber.input(phase);
 assert.deepEqual(host.seeks,[1,2,1.8,2]);
 scrubber.end();
 scrubber.input(.9);
 assert.equal(host.time,3.8,'input lazily begins again after end');
});

test('repeated begin retains nonzero cycle start and period despite host changes',()=>{
 const host=clock(7,2),scrubber=host.scrubber;
 scrubber.begin();
 scrubber.input(1);
 assert.equal(host.time,8);
 host.period=3;
 scrubber.begin(); // Key repeat must not resnapshot the advanced clock or changed period.
 scrubber.input(.9);
 assert.equal(host.time,7.8);
 scrubber.input(1);
 assert.equal(host.time,8);
 scrubber.end();
 scrubber.begin();
 scrubber.input(1);
 assert.equal(host.time,9,'next interaction snapshots the new period');
});

test('120-second cap does not move the base when scrubbing back',()=>{
 const host=clock(119.5,7),scrubber=host.scrubber;
 for(const phase of [1,1,0,.1,1])scrubber.input(phase);
 assert.deepEqual(host.seeks,[120,120,119,119.7,120]);
 const atCap=clock(120,2);
 atCap.scrubber.input(0);
 atCap.scrubber.input(1);
 assert.deepEqual(atCap.seeks,[120,120]);
 const negative=clock(-1,2);
 negative.scrubber.input(0);
 assert.equal(negative.time,0);
});

test('phases are bounded and nonfinite phases do not seek',()=>{
 const host=clock(7,2),scrubber=host.scrubber;
 scrubber.input(-1);
 assert.equal(host.time,6);
 scrubber.input(2);
 assert.equal(host.time,8);
 for(const phase of [NaN,Infinity,-Infinity]){
  scrubber.input(phase);
  assert.equal(host.time,8);
 }
 assert.deepEqual(host.seeks,[6,8],'invalid inputs never reach seek');
});

test('finite subnormal periods keep the scrubber base and host time finite',()=>{
 const host=clock(7,Number.MIN_VALUE),scrubber=host.scrubber;
 scrubber.begin();
 scrubber.input(0);
 scrubber.input(1);
 assert.deepEqual(host.seeks,[7,7],'a period below clock resolution stays at the current finite instant');
 assert.ok(host.seeks.every(Number.isFinite),'a valid finite period never sends an infinite seek');
});
