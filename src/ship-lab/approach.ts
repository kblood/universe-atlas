/** Local manoeuvring rehearsal; committing a landed craft to ShipDesign belongs to the caller. */
export const SHIP_APPROACH_FIXED_STEP_S = 1 / 60;
export const SHIP_APPROACH_LIMITS = Object.freeze({
  minRangeM: -20, maxRangeM: 120, maxLateralM: 30,
  maxClosingSpeedMps: 6, maxRetreatSpeedMps: 3, maxLateralSpeedMps: 3, maxHeadingDeg: 180,
  landingRangeM: 0.5, landingLateralM: 0.5, landingSpeedMps: 0.25, landingHeadingDeg: 5,
  maxFrameS: 0.25,
});

export interface ShipApproachState {
  /** Signed distance aft of the berth centre. Negative means the craft overshot it. */
  rangeM: number;
  /** Offset right of the selected berth centre. */
  lateralM: number;
  /** Forward speed along the craft's heading; negative means retreat. */
  closingSpeedMps: number;
  lateralSpeedMps: number;
  /** Heading relative to the berth centreline, positive to starboard/right. */
  headingDeg: number;
  /** The orientation selected by berth fit. A rotated-only fit targets -90 degrees. */
  targetHeadingDeg: number;
  status: 'approaching' | 'landed';
  accumulatorS: number;
}

export interface ShipApproachControls {
  /** -1 reverse, +1 forward thrust. */
  throttle?: number;
  /** -1 left, +1 right translation. */
  strafe?: number;
  /** -1 left, +1 right rotation. */
  turn?: number;
  /** Translation braking in the freighter's local frame. */
  brake?: boolean;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
function finite(value: number, label: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
  return value;
}
function towardZero(value: number, amount: number): number {
  return Math.sign(value) * Math.max(0, Math.abs(value) - amount);
}

export function createShipApproachState(initial: Partial<Omit<ShipApproachState, 'status' | 'accumulatorS'>> = {}): ShipApproachState {
  const limits = SHIP_APPROACH_LIMITS;
  return {
    rangeM: clamp(finite(initial.rangeM ?? 36, 'Range'), limits.minRangeM, limits.maxRangeM),
    lateralM: clamp(finite(initial.lateralM ?? 0, 'Lateral offset'), -limits.maxLateralM, limits.maxLateralM),
    closingSpeedMps: clamp(finite(initial.closingSpeedMps ?? 0, 'Closing speed'), -limits.maxRetreatSpeedMps, limits.maxClosingSpeedMps),
    lateralSpeedMps: clamp(finite(initial.lateralSpeedMps ?? 0, 'Lateral speed'), -limits.maxLateralSpeedMps, limits.maxLateralSpeedMps),
    headingDeg: clamp(finite(initial.headingDeg ?? 0, 'Heading'), -limits.maxHeadingDeg, limits.maxHeadingDeg),
    targetHeadingDeg: clamp(finite(initial.targetHeadingDeg ?? 0, 'Target heading'), -limits.maxHeadingDeg, limits.maxHeadingDeg),
    status: 'approaching', accumulatorS: 0,
  };
}

/** Fixed 60 Hz simulation. Hidden-tab/frame stalls contribute at most 0.25 seconds. */
export function advanceShipApproach(state: Readonly<ShipApproachState>, controls: Readonly<ShipApproachControls>, elapsedS: number): ShipApproachState {
  finite(elapsedS, 'Elapsed time');
  if (elapsedS < 0) throw new RangeError('Elapsed time must be nonnegative');
  const next = { ...createShipApproachState(state), status: state.status, accumulatorS: finite(state.accumulatorS, 'Accumulator') };
  if (next.accumulatorS < 0 || next.accumulatorS >= SHIP_APPROACH_FIXED_STEP_S) throw new RangeError('Accumulator must be within one fixed step');
  if (next.status !== 'approaching' && next.status !== 'landed') throw new RangeError('Unknown approach status');
  if (next.status === 'landed') return { ...next, accumulatorS: 0 };
  const throttle = clamp(finite(controls.throttle ?? 0, 'Throttle'), -1, 1);
  const strafe = clamp(finite(controls.strafe ?? 0, 'Strafe'), -1, 1);
  const turn = clamp(finite(controls.turn ?? 0, 'Turn'), -1, 1);
  const dt = SHIP_APPROACH_FIXED_STEP_S, limits = SHIP_APPROACH_LIMITS;
  const total = next.accumulatorS + Math.min(elapsedS, limits.maxFrameS);
  const steps = Math.floor((total + 1e-10) / dt);
  next.accumulatorS = Math.max(0, total - steps * dt);
  for (let step = 0; step < steps; step++) {
    next.headingDeg = clamp(next.headingDeg + turn * 35 * dt, -limits.maxHeadingDeg, limits.maxHeadingDeg);
    if (controls.brake) {
      next.closingSpeedMps = towardZero(next.closingSpeedMps, 5 * dt);
      next.lateralSpeedMps = towardZero(next.lateralSpeedMps, 5 * dt);
    } else {
      next.closingSpeedMps = clamp(next.closingSpeedMps + throttle * 2 * dt, -limits.maxRetreatSpeedMps, limits.maxClosingSpeedMps);
      next.lateralSpeedMps = clamp(next.lateralSpeedMps + strafe * 2 * dt, -limits.maxLateralSpeedMps, limits.maxLateralSpeedMps);
      if (!throttle) next.closingSpeedMps = towardZero(next.closingSpeedMps, 0.25 * dt);
      if (!strafe) next.lateralSpeedMps = towardZero(next.lateralSpeedMps, 0.8 * dt);
    }
    const yaw = next.headingDeg * Math.PI / 180;
    next.rangeM = clamp(next.rangeM - next.closingSpeedMps * Math.cos(yaw) * dt, limits.minRangeM, limits.maxRangeM);
    next.lateralM = clamp(next.lateralM + (next.lateralSpeedMps + next.closingSpeedMps * Math.sin(yaw)) * dt, -limits.maxLateralM, limits.maxLateralM);
  }
  return next;
}

/** A slow retreat is allowed; both signed velocities must have magnitude <= 0.25 m/s. */
export function shipApproachLandingCheck(state: Readonly<ShipApproachState>): { canLand: boolean; reasons: string[] } {
  const reasons: string[] = [], limits = SHIP_APPROACH_LIMITS;
  if (state.status !== 'approaching') reasons.push('Craft is already landed.');
  if (!Number.isFinite(state.rangeM) || Math.abs(state.rangeM) > limits.landingRangeM) reasons.push('Bring the craft within 0.5 m of the berth centre.');
  if (!Number.isFinite(state.lateralM) || Math.abs(state.lateralM) > limits.landingLateralM) reasons.push('Centre the craft within 0.5 m of the berth centreline.');
  if (!Number.isFinite(state.closingSpeedMps) || Math.abs(state.closingSpeedMps) > limits.landingSpeedMps
    || !Number.isFinite(state.lateralSpeedMps) || Math.abs(state.lateralSpeedMps) > limits.landingSpeedMps) reasons.push('Brake forward and lateral speeds to 0.25 m/s or less.');
  const headingError = Number.isFinite(state.headingDeg) && Number.isFinite(state.targetHeadingDeg)
    ? ((state.headingDeg - state.targetHeadingDeg + 540) % 360) - 180
    : Number.POSITIVE_INFINITY;
  if (Math.abs(headingError) > limits.landingHeadingDeg) reasons.push(`Align the heading within 5 degrees of ${state.targetHeadingDeg} degrees.`);
  return { canLand: reasons.length === 0, reasons };
}

export function completeShipApproach(state: Readonly<ShipApproachState>): ShipApproachState {
  const check = shipApproachLandingCheck(state);
  if (!check.canLand) throw new Error(check.reasons.join(' '));
  return { ...state, rangeM: 0, lateralM: 0, closingSpeedMps: 0, lateralSpeedMps: 0,
    headingDeg: state.targetHeadingDeg, status: 'landed', accumulatorS: 0 };
}
