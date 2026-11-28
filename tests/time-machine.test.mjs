import test from 'node:test';
import assert from 'node:assert/strict';
import { LeverSequence, chooseDestination, destinationHref, nextTransitTripNumber, transitReturnDateWithinScenario } from '../src/time-machine.ts';
import { adjacentEraCheckpoint } from '../src/time-machine-checkpoints.ts';
import { CATALOGUE_EPOCH_NS, UNIVERSE_END_NS, YEAR_NS } from '../src/world-time.ts';
import { ERA_CHECKPOINTS } from '../src/cosmology.ts';
import { BIG_CRUNCH_SCENARIO, BIG_RIP_SCENARIO } from '../src/future-scenario.ts';

test('lever requires coordinates, lock, transit in order', () => {
  const s = new LeverSequence();
  assert.equal(s.pull('lock'), false);
  assert.equal(s.pull('coordinates'), false);
  assert.equal(s.pull('lock'), false);
  assert.equal(s.pull('dematerialize'), true);
});
test('destination selection is deterministic, resolves against catalog and uses Atlas URL keys', () => {
  const a = chooseDestination('test-seed', 8, 8, 'trip-1');
  assert.ok(a);
  assert.deepEqual(chooseDestination('test-seed', 8, 8, 'trip-1'), a);
  assert.notDeepEqual(chooseDestination('test-seed', 8, 8, 'trip-2'), a);
  assert.deepEqual(chooseDestination('test-seed', 99, 99, 'trip-1'), a, 'caller limits cannot exceed the hard search bounds');
  assert.equal(a.ref.galaxyId, a.galaxy.id);
  const route = new URL(destinationHref('test-seed', a), 'https://atlas.invalid/');
  assert.equal(route.searchParams.get('seed'), 'test-seed');
  assert.equal(route.searchParams.get('g'), a.galaxy.id);
  assert.equal(route.searchParams.get('system'), a.ref.id);
  assert.equal(route.searchParams.has('galaxy'), false);
});
test('search is bounded and empty limits return null', () => {
  assert.equal(chooseDestination('test-seed', 0, 32), null);
  assert.equal(chooseDestination('test-seed', 2, 0), null);
  assert.equal(chooseDestination('test-seed', -1, 5), null);
});

test('transit trip identity advances safely and never wraps to a previous destination sequence',()=>{
  assert.equal(nextTransitTripNumber(0),1);
  assert.equal(nextTransitTripNumber(1),2);
  assert.equal(nextTransitTripNumber(Number.MAX_SAFE_INTEGER-1),Number.MAX_SAFE_INTEGER,
    'the final safe trip number remains usable');
  assert.throws(()=>nextTransitTripNumber(Number.MAX_SAFE_INTEGER),
    {name:'RangeError',message:/trip counter exhausted for this seed/});
  for(const invalid of [-1,1.5,Number.NaN,Number.POSITIVE_INFINITY])
    assert.throws(()=>nextTransitTripNumber(invalid),
      {name:'RangeError',message:/non-negative safe integer/});
});

test('era adjacency uses absolute dates after the nonzero catalogue epoch and is strict at checkpoints', () => {
  const destination = CATALOGUE_EPOCH_NS + YEAR_NS;
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, destination, 'previous')?.id, 'catalogue-epoch');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, destination, 'next')?.id, 'stelliferous-ends');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, CATALOGUE_EPOCH_NS, 'previous')?.id, 'galaxy-assembly');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, CATALOGUE_EPOCH_NS, 'next')?.id, 'stelliferous-ends');
});

test('Big Rip era adjacency respects its inclusive scenario ceiling and rejects destinations beyond it', () => {
  const transition = BIG_RIP_SCENARIO.parameters.transitionYears * YEAR_NS;
  const ceiling = BIG_RIP_SCENARIO.endDateNs;
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, transition, 'previous', ceiling)?.id, 'catalogue-epoch');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, transition, 'next', ceiling), undefined,
    'later baseline era checkpoints are outside the Big Rip horizon');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, ceiling, 'previous', ceiling)?.id, 'catalogue-epoch');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, ceiling, 'next', ceiling), undefined,
    'the inclusive scenario endpoint is valid but has no later baseline era');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, ceiling + 1n, 'previous', ceiling), undefined);
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS, ceiling + 1n, 'next', ceiling), undefined);
});

test('transit return dates respect the origin alternate-scenario horizon',()=>{
  for(const scenario of [BIG_CRUNCH_SCENARIO,BIG_RIP_SCENARIO]){
    assert.equal(transitReturnDateWithinScenario(scenario.endDateNs,scenario.id),true,
      scenario.id+' return is valid at its inclusive endpoint');
    assert.equal(transitReturnDateWithinScenario(scenario.endDateNs+1n,scenario.id),false,
      scenario.id+' return beyond its horizon is rejected');
  }
  assert.equal(transitReturnDateWithinScenario(UNIVERSE_END_NS,'baseline'),true,
    'an ordinary Atlas origin has no alternate-scenario ceiling');
  assert.equal(transitReturnDateWithinScenario(UNIVERSE_END_NS,null),true,
    'a direct console visit has no alternate-scenario ceiling');
});
test('baseline era navigation respects the closed universe floor and ceiling at nanosecond precision',()=>{
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,0n,'previous'),undefined,
    'the Big Bang floor has no earlier baseline checkpoint');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,0n,'next')?.id,'nucleosynthesis');

  const immediatelyBeforeEnd=UNIVERSE_END_NS-1n;
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,immediatelyBeforeEnd,'previous')?.id,'black-hole-era');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,immediatelyBeforeEnd,'next')?.id,'heat-death',
    'the last baseline checkpoint is still one nanosecond ahead');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,UNIVERSE_END_NS,'previous')?.id,'black-hole-era',
    'strict previous navigation skips the exact heat-death checkpoint');
  assert.equal(adjacentEraCheckpoint(ERA_CHECKPOINTS,UNIVERSE_END_NS,'next'),undefined,
    'the inclusive universe ceiling has no later checkpoint');
});

test('era navigation rejects an unknown direction instead of treating it as next',()=>{
  assert.throws(()=>adjacentEraCheckpoint(ERA_CHECKPOINTS,CATALOGUE_EPOCH_NS,'forward'),/direction must be previous or next/);
});
