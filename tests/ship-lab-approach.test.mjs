import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceShipApproach, completeShipApproach, createShipApproachState, shipApproachLandingCheck, SHIP_APPROACH_FIXED_STEP_S, SHIP_APPROACH_LIMITS } from '../src/ship-lab/approach.ts';

test('approach controls advance at fixed steps, preserve input and produce real heading-dependent motion', () => {
  const initial = createShipApproachState();
  const oneFrame = advanceShipApproach(initial, { throttle: 1, strafe: 1, turn: 1 }, 0.2);
  let smallFrames = initial;
  for (let i = 0; i < 12; i++) smallFrames = advanceShipApproach(smallFrames, { throttle: 1, strafe: 1, turn: 1 }, SHIP_APPROACH_FIXED_STEP_S);
  for (const key of ['rangeM', 'lateralM', 'closingSpeedMps', 'lateralSpeedMps', 'headingDeg']) assert.equal(oneFrame[key], smallFrames[key]);
  assert.deepEqual(initial, createShipApproachState(), 'the original state is untouched');
  assert.ok(oneFrame.rangeM < initial.rangeM && oneFrame.lateralM > 0 && oneFrame.headingDeg > 0);
  const turned = advanceShipApproach(createShipApproachState({ headingDeg: 30, closingSpeedMps: 2 }), {}, 0.2);
  assert.ok(turned.lateralM > 0, 'heading visibly diverts forward thrust away from the berth centreline');
});

test('landing checks reject overshoot, excessive signed speeds, misalignment and lateral drift', () => {
  const aligned = createShipApproachState({ rangeM: 0, closingSpeedMps: 0 });
  assert.equal(shipApproachLandingCheck(aligned).canLand, true);
  for (const initial of [
    { rangeM: 0.501 }, { rangeM: -0.501 }, { lateralM: 0.501 }, { lateralM: -0.501 },
    { closingSpeedMps: 0.251 }, { closingSpeedMps: -0.251 }, { lateralSpeedMps: 0.251 },
    { lateralSpeedMps: -0.251 }, { headingDeg: 5.001 }, { headingDeg: -5.001 },
  ]) {
    const state = { ...aligned, ...initial };
    assert.equal(shipApproachLandingCheck(state).canLand, false, JSON.stringify(initial));
    assert.throws(() => completeShipApproach(state));
  }
  const edge = { ...aligned, rangeM: -0.5, lateralM: 0.5, closingSpeedMps: -0.25, lateralSpeedMps: 0.25, headingDeg: -5 };
  assert.equal(shipApproachLandingCheck(edge).canLand, true, 'slow retreat is subject to the same absolute speed envelope');
  const landed = completeShipApproach(edge);
  assert.equal(landed.status, 'landed');
  assert.deepEqual(advanceShipApproach(landed, { throttle: 1, strafe: 1, turn: 1 }, 0.2), landed);
});

test('rotated-only berth fit requires the full quarter-turn and retains it at touchdown', () => {
  const aligned = createShipApproachState({ rangeM: 0, targetHeadingDeg: -90 });
  assert.equal(shipApproachLandingCheck(aligned).canLand, false, 'a straight-on pose cannot land in a rotated-only berth');
  assert.match(shipApproachLandingCheck(aligned).reasons.join(' '), /within 5 degrees of -90/);
  const quarterTurn = { ...aligned, headingDeg: -90 };
  assert.equal(shipApproachLandingCheck(quarterTurn).canLand, true);
  assert.equal(completeShipApproach(quarterTurn).headingDeg, -90, 'the committed scene orientation stays aligned with the stored rotated berth');
  assert.equal(shipApproachLandingCheck({ ...quarterTurn, headingDeg: -84.99 }).canLand, false);
  assert.equal(shipApproachLandingCheck({ ...quarterTurn, headingDeg: 270 }).canLand, true, 'equivalent wrapped angles use the shortest angular error');
  assert.equal(createShipApproachState({ targetHeadingDeg: 90 }).targetHeadingDeg, 90);
});

test('fixed-step flight permits recoverable overshoot and braking without silently accepting an unsafe touchdown', () => {
  let state = createShipApproachState({ rangeM: 0.1, closingSpeedMps: 6 });
  state = advanceShipApproach(state, { throttle: 1 }, 0.1);
  assert.ok(state.rangeM < 0);
  assert.equal(shipApproachLandingCheck(state).canLand, false);
  for (let i = 0; i < 8; i++) state = advanceShipApproach(state, { brake: true }, 0.25);
  assert.equal(state.closingSpeedMps, 0);
  assert.equal(shipApproachLandingCheck(state).canLand, false, 'braking after overshooting does not reposition the craft');
  const retreated = advanceShipApproach(state, { throttle: -1 }, 0.25);
  assert.ok(retreated.rangeM > state.rangeM);
});

test('flight bounds and elapsed-time cap prevent runaway control or suspended-tab jumps', () => {
  const state = createShipApproachState();
  assert.deepEqual(advanceShipApproach(state, { throttle: 999 }, 900), advanceShipApproach(state, { throttle: 1 }, 0.25));
  let bounded = state;
  for (let i = 0; i < 1000; i++) bounded = advanceShipApproach(bounded, { throttle: 1, strafe: 1, turn: 1 }, 0.25);
  assert.ok(bounded.rangeM >= SHIP_APPROACH_LIMITS.minRangeM && bounded.rangeM <= SHIP_APPROACH_LIMITS.maxRangeM);
  assert.ok(Math.abs(bounded.lateralM) <= SHIP_APPROACH_LIMITS.maxLateralM);
  assert.equal(bounded.headingDeg, SHIP_APPROACH_LIMITS.maxHeadingDeg);
  assert.throws(() => createShipApproachState({ rangeM: NaN }), /finite/);
  assert.throws(() => advanceShipApproach(state, {}, Infinity), /finite/);
  assert.throws(() => advanceShipApproach(state, {}, -1), /nonnegative/);
  assert.equal(shipApproachLandingCheck({ ...state, rangeM: NaN }).canLand, false);
});
