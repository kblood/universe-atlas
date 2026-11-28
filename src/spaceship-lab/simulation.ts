import type { ShipLayout } from './layout.ts';

const OPEN_DOOR_OXYGEN_MIX_RATE = 0.8;
const OXYGEN_MOLAR_MASS_KG_PER_MOL = 0.031998;
const CARBON_DIOXIDE_MOLAR_MASS_KG_PER_MOL = 0.04401;
const UNIVERSAL_GAS_CONSTANT_J_PER_MOL_K = 8.314462618;
const STANDARD_PRESSURE_PA = 101300;
export const SHIP_FIXED_STEP_SECONDS = 0.05;
export const CREW_OXYGEN_USE_KG_PER_DAY = 0.84;
export const CREW_CARBON_DIOXIDE_OUTPUT_KG_PER_DAY = 1.04;
export const CO2_AMBIENT_PARTIAL_PRESSURE = 0.6 / 760;
export const CO2_NOMINAL_PARTIAL_PRESSURE_LIMIT = 3 / 760;
export const CO2_SCRUBBER_CAPACITY_KG_PER_DAY = 1.1;
export const SHIP_DECK_HEIGHT_METERS = 3.1;
export const SHIP_CABIN_TEMPERATURE_K = 293.15;
export const FIRE_SPREAD_IGNITION_THRESHOLD = 7;
export const FIRE_IGNITION_THRESHOLDS = Object.freeze({ oxygen: 0.1, fuel: 0 } as const);
export const FIRE_MAINTENANCE_THRESHOLDS = Object.freeze({ oxygen: 0.09, pressure: 0.35, fuel: 0 } as const);
export const BREATHABLE_THRESHOLDS = Object.freeze({ pressure: 0.55, oxygen: 0.12, co2: CO2_NOMINAL_PARTIAL_PRESSURE_LIMIT } as const);
export interface RoomState { pressure: number; oxygen: number; co2: number; fire: number; fuel: number; hull: number; breach: boolean; vent: boolean; componentHealth: number; spread: number }
export interface DoorState { open: boolean; health: number }
export interface ShipState {
  rooms: Map<string, RoomState>; doors: Map<string, DoorState>; elapsed: number;
  throttle: number; speed: number; distance: number; heading: number; turn: number; lifeSupportEnabled: boolean;
}
export function createShipState(layout: ShipLayout): ShipState {
  return { rooms: new Map(layout.rooms.map(r => [r.id, { pressure: 1, oxygen: 0.21, co2: CO2_AMBIENT_PARTIAL_PRESSURE, fire: 0, fuel: 1, hull: 100, breach: false, vent: false, componentHealth: 100, spread: 0 }])),
    doors: new Map(layout.doors.map(d => [d.id, { open: false, health: 100 }])), elapsed: 0, throttle: 0, speed: 0, distance: 0, heading: 0, turn: 0, lifeSupportEnabled: true };
}
/** Copy mutable compartment and bulkhead records as well as their maps. */
export function cloneShipState(state: ShipState): ShipState {
  return { ...state,
    rooms: new Map(Array.from(state.rooms, ([id, room]) => [id, { ...room }])),
    doors: new Map(Array.from(state.doors, ([id, door]) => [id, { ...door }])),
  };
}
function assertStateRange(value:number,label:string,min:number,max:number){
  if(!Number.isFinite(value)||value<min||value>max)throw new RangeError(`${label} must be finite and between ${min} and ${max}`);
}
/** Reject corrupt runtime state before the fixed-step solver mutates any room. */
function validateShipState(layout:ShipLayout,state:ShipState){
  assertStateRange(state.elapsed,'Elapsed seconds',0,Number.MAX_VALUE);
  assertStateRange(state.throttle,'Throttle',0,1);
  assertStateRange(state.speed,'Speed',0,5/.045+1e-9);
  assertStateRange(state.distance,'Distance',0,Number.MAX_VALUE);
  assertStateRange(state.heading,'Heading',0,Math.PI*2);
  if(state.heading===Math.PI*2)throw new RangeError('Heading must be less than 2π');
  assertStateRange(state.turn,'Turn input',-1,1);
  if(!Number.isInteger(state.turn))throw new RangeError('Turn input must be -1, 0 or 1');
  if(typeof state.lifeSupportEnabled!=='boolean')throw new RangeError('Life support must be boolean');
  for(const spec of layout.rooms){
    const room=state.rooms.get(spec.id);
    if(!room||typeof room!=='object')throw new RangeError(`Compartment ${spec.id} state is unavailable`);
    assertStateRange(room.pressure,`Compartment ${spec.id} pressure`,0,1);
    assertStateRange(room.oxygen,`Compartment ${spec.id} oxygen`,0,1);
    assertStateRange(room.co2,`Compartment ${spec.id} carbon dioxide`,0,1);
    assertStateRange(room.fire,`Compartment ${spec.id} fire`,0,1);
    assertStateRange(room.fuel,`Compartment ${spec.id} fuel`,0,1);
    assertStateRange(room.hull,`Compartment ${spec.id} hull`,0,100);
    assertStateRange(room.componentHealth,`Compartment ${spec.id} component health`,0,100);
    assertStateRange(room.spread,`Compartment ${spec.id} fire spread`,0,Number.MAX_VALUE);
    if(typeof room.breach!=='boolean'||typeof room.vent!=='boolean')throw new RangeError(`Compartment ${spec.id} breach and vent states must be boolean`);
    if(room.hull===0&&!room.breach)throw new RangeError(`Compartment ${spec.id} zero-integrity hull must be breached`);
    if(room.hull>=75&&room.breach)throw new RangeError(`Compartment ${spec.id} repaired hull must have its breach sealed`);
  }
  for(const spec of layout.doors){
    const door=state.doors.get(spec.id);
    if(!door||typeof door!=='object')throw new RangeError(`Bulkhead ${spec.id} state is unavailable`);
    assertStateRange(door.health,`Bulkhead ${spec.id} integrity`,0,100);
    if(typeof door.open!=='boolean')throw new RangeError(`Bulkhead ${spec.id} open state must be boolean`);
  }
}
export function oxygenPercent(room: RoomState) { return room.pressure > 0.001 ? 100 * room.oxygen / room.pressure : 0; }
export function breathable(room: RoomState) { return room.pressure > BREATHABLE_THRESHOLDS.pressure && room.oxygen > BREATHABLE_THRESHOLDS.oxygen && (room.co2 ?? CO2_AMBIENT_PARTIAL_PRESSURE) < BREATHABLE_THRESHOLDS.co2; }
/** Crew recovers slowly in breathable air and loses health in unsafe air or fire. */
export function advanceCrewHealth(health: number, room: RoomState, dt: number) {
  return Math.max(0, Math.min(100, health + dt * (breathable(room) ? 0.6 : -8) - dt * room.fire * 14));
}
/** Current oxygen and combustible-material requirements for igniting a fire. */
export function canIgniteFire(room: RoomState) {
  return room.oxygen > FIRE_IGNITION_THRESHOLDS.oxygen && room.fuel > FIRE_IGNITION_THRESHOLDS.fuel;
}
/** Current supply requirements for maintaining an existing fire, not ignition. */
export function hasFireSupply(room: RoomState) {
  return room.oxygen > FIRE_MAINTENANCE_THRESHOLDS.oxygen
    && room.pressure > FIRE_MAINTENANCE_THRESHOLDS.pressure
    && room.fuel > FIRE_MAINTENANCE_THRESHOLDS.fuel;
}
export function systemOutput(layout: ShipLayout, state: ShipState, component: string) {
  let total = 0, count = 0;
  for (const room of layout.rooms) if (room.component === component) { total += state.rooms.get(room.id)!.componentHealth / 100; count++; }
  return count ? total / count : 0;
}
type ActiveDoor = { aId: string; bId: string; a: RoomState; b: RoomState; aVolume: number; bVolume: number };
/** Mix oxygen and carbon dioxide from one shared snapshot. Combined flow
 * scaling preserves each gas and prevents the tracked species exceeding room
 * pressure, independent of door ordering at multi-way junctions. */
function mixTrackedGases(doors: readonly ActiveDoor[], state: ShipState, volumes: ReadonlyMap<string, number>, fraction: number) {
  const species = ['oxygen', 'co2'] as const;
  const flows: { species: typeof species[number]; source: string; target: string; amount: number }[] = [];
  const outgoing = new Map<string, number>(), incoming = new Map<string, number>();
  for (const gas of species) for (const door of doors) {
    const { a, b, aId, bId, aVolume, bVolume } = door;
    if (a.pressure <= 0 || b.pressure <= 0) continue;
    const aConcentration = a[gas] / a.pressure, bConcentration = b[gas] / b.pressure;
    if (aConcentration === bConcentration) continue;
    const source = aConcentration > bConcentration ? aId : bId;
    const target = source === aId ? bId : aId;
    const amount = Math.min(a.pressure * aVolume, b.pressure * bVolume)
      * fraction * Math.abs(aConcentration - bConcentration);
    flows.push({ species: gas, source, target, amount });
    outgoing.set(source, (outgoing.get(source) ?? 0) + amount);
    incoming.set(target, (incoming.get(target) ?? 0) + amount);
  }
  const sourceScale = new Map<string, number>(), targetScale = new Map<string, number>();
  for (const [id, amount] of outgoing) {
    const room = state.rooms.get(id)!;
    const inventory = (room.oxygen + room.co2) * volumes.get(id)!;
    sourceScale.set(id, Math.min(1, inventory / amount));
  }
  for (const [id, amount] of incoming) {
    const room = state.rooms.get(id)!;
    const capacity = Math.max(0, room.pressure - room.oxygen - room.co2) * volumes.get(id)!;
    targetScale.set(id, Math.min(1, capacity / amount));
  }
  const deltas = new Map<string, { oxygen: number; co2: number }>(
    Array.from(state.rooms.keys(), id => [id, { oxygen: 0, co2: 0 }]),
  );
  for (const flow of flows) {
    const amount = flow.amount * Math.min(sourceScale.get(flow.source) ?? 1, targetScale.get(flow.target) ?? 1);
    deltas.get(flow.source)![flow.species] -= amount;
    deltas.get(flow.target)![flow.species] += amount;
  }
  return deltas;
}
/** Fixed 50 ms solver. Room footprint is the relative atmosphere volume; deck
 * height is shared by all generated compartments. Oxygen and carbon dioxide
 * are partial pressures relative to 101.3 kPa. */
export function stepShip(layout: ShipLayout, state: ShipState, dt: number, crewRoomId?: string) {
  if (!Number.isFinite(dt) || dt < 0) throw new RangeError('Ship timestep must be finite and nonnegative');
  if (dt > SHIP_FIXED_STEP_SECONDS) throw new RangeError('Ship timestep must not exceed the fixed 50 ms solver step');
  const crewRoom = crewRoomId === undefined ? undefined : layout.rooms.find(room => room.id === crewRoomId);
  if (crewRoomId !== undefined && (!crewRoom || !state.rooms.has(crewRoomId))) throw new RangeError(`Crew compartment ${crewRoomId} is unavailable`);
  if (state.rooms.size !== layout.rooms.length || layout.rooms.some(room => !state.rooms.has(room.id))) {
    throw new RangeError('Ship room state does not match the current layout');
  }
  if (state.doors.size !== layout.doors.length || layout.doors.some(door => !state.doors.has(door.id))) {
    throw new RangeError('Ship bulkhead state does not match the current layout');
  }
  validateShipState(layout,state);
  const deckHeight=layout.deckHeightM??SHIP_DECK_HEIGHT_METERS;
  if(!Number.isFinite(deckHeight)||deckHeight<=0)throw new RangeError('Ship deck height must be finite and positive');
  const volumes=new Map<string,number>();
  for(const room of layout.rooms){
    const volume=room.width*room.depth;
    if(!Number.isFinite(volume)||volume<=0)throw new RangeError(`Compartment ${room.id} must have a finite positive volume`);
    volumes.set(room.id,volume);
  }
  if(dt===0)return;
  state.elapsed += dt;
  const power = systemOutput(layout, state, 'reactor');
  const support = state.lifeSupportEnabled ? systemOutput(layout, state, 'life-support') * power : 0;
  const crewOxygenPressureDrop = crewRoom
    ? CREW_OXYGEN_USE_KG_PER_DAY / 86400 / OXYGEN_MOLAR_MASS_KG_PER_MOL
      * UNIVERSAL_GAS_CONSTANT_J_PER_MOL_K * SHIP_CABIN_TEMPERATURE_K * dt
      / (STANDARD_PRESSURE_PA * volumes.get(crewRoom.id)! * deckHeight)
    : 0;
  const crewCo2PressureRise = crewRoom
    ? CREW_CARBON_DIOXIDE_OUTPUT_KG_PER_DAY / 86400 / CARBON_DIOXIDE_MOLAR_MASS_KG_PER_MOL
      * UNIVERSAL_GAS_CONSTANT_J_PER_MOL_K * SHIP_CABIN_TEMPERATURE_K * dt
      / (STANDARD_PRESSURE_PA * volumes.get(crewRoom.id)! * deckHeight)
    : 0;
  const ventRetention = 1 - Math.min(0.95, dt * 0.75);
  const doorOxygenMixFraction = Math.min(0.5, dt * OPEN_DOOR_OXYGEN_MIX_RATE);
  const spreadDecay = dt * 0.08;
  const activeDoors: ActiveDoor[] = [];
  for (const door of layout.doors) {
    const d = state.doors.get(door.id)!;
    const a = state.rooms.get(door.a)!, b = state.rooms.get(door.b)!;
    const activeFireA = hasFireSupply(a) ? a.fire : 0;
    const activeFireB = hasFireSupply(b) ? b.fire : 0;
    const fire = Math.max(activeFireA, activeFireB);
    if (!d.open && d.health > 0) {
      if (fire > 0.25) d.health = Math.max(0, d.health - fire * dt * 0.7);
      if (d.health > 0) continue;
    }
    activeDoors.push({ aId: door.a, bId: door.b, a, b, aVolume:volumes.get(door.a)!, bVolume:volumes.get(door.b)! });
    // Hot gas only crosses open or failed bulkheads. Exposure accumulates before ignition.
    if (activeFireA > 0.45 && b.fire === 0 && canIgniteFire(b)) b.spread += activeFireA * dt;
    if (activeFireB > 0.45 && a.fire === 0 && canIgniteFire(a)) a.spread += activeFireB * dt;
    if (fire > 0.25) d.health = Math.max(0, d.health - fire * dt * 0.7);
  }

  // Compute every door's pressure flow from the same compartment snapshot.
  // Applying a door immediately made a multi-door ship depend on layout.doors
  // order, so an upstream exchange could change the next edge's source rate.
  const pressureBefore = new Map(Array.from(state.rooms, ([id, room]) => [id, room.pressure * volumes.get(id)!]));
  const oxygenBefore = new Map(Array.from(state.rooms, ([id, room]) => [id, room.oxygen * volumes.get(id)!]));
  const co2Before = new Map(Array.from(state.rooms, ([id, room]) => [id, room.co2 * volumes.get(id)!]));
  const pressureDelta = new Map(Array.from(state.rooms.keys(), id => [id, 0]));
  const oxygenDelta = new Map(Array.from(state.rooms.keys(), id => [id, 0]));
  const co2Delta = new Map(Array.from(state.rooms.keys(), id => [id, 0]));
  const pressureFlows: { source: string; target: string; amount: number }[] = [];
  const pressureOut = new Map<string, number>();
  for (const door of activeDoors) {
    const pressureA = door.a.pressure;
    const pressureB = door.b.pressure;
    if (pressureA === pressureB) continue;
    const source = pressureA > pressureB ? door.aId : door.bId;
    const target = source === door.aId ? door.bId : door.aId;
    const sourceVolume = volumes.get(source)!;
    const otherVolume = volumes.get(target)!;
    const sourcePressureVolume = pressureBefore.get(source)!;
    // Keep the equal-volume response while converting the exchange to a
    // conserved pressure-volume amount for compartments of different sizes.
    const exchangeVolume = 2 * sourceVolume * otherVolume / (sourceVolume + otherVolume);
    const amount = Math.min(sourcePressureVolume * 0.2, Math.abs(pressureA - pressureB) * dt * 0.8 * exchangeVolume);
    pressureFlows.push({ source, target, amount });
    pressureOut.set(source, (pressureOut.get(source) ?? 0) + amount);
  }
  const pressureScale = new Map<string, number>();
  for (const [source, outgoing] of pressureOut) pressureScale.set(source, outgoing > 0 ? Math.min(1, pressureBefore.get(source)! / outgoing) : 1);
  for (const flow of pressureFlows) {
    const amount = flow.amount * pressureScale.get(flow.source)!;
    const sourcePressure = pressureBefore.get(flow.source)!;
    const oxygen = amount * (sourcePressure > 0 ? oxygenBefore.get(flow.source)! / sourcePressure : 0);
    const co2 = amount * (sourcePressure > 0 ? co2Before.get(flow.source)! / sourcePressure : 0);
    pressureDelta.set(flow.source, pressureDelta.get(flow.source)! - amount);
    pressureDelta.set(flow.target, pressureDelta.get(flow.target)! + amount);
    oxygenDelta.set(flow.source, oxygenDelta.get(flow.source)! - oxygen);
    oxygenDelta.set(flow.target, oxygenDelta.get(flow.target)! + oxygen);
    co2Delta.set(flow.source, co2Delta.get(flow.source)! - co2);
    co2Delta.set(flow.target, co2Delta.get(flow.target)! + co2);
  }
  for (const [id, room] of state.rooms) {
    const volume=volumes.get(id)!;
    room.pressure += pressureDelta.get(id)! / volume;
    room.oxygen += oxygenDelta.get(id)! / volume;
    room.co2 += co2Delta.get(id)! / volume;
  }

  // Equal-pressure rooms still mix tracked gas composition. Snapshot and scale
  // all oxygen/CO₂ exchanges together so multi-way junctions are order independent.
  if (doorOxygenMixFraction > 0) {
    const mixedDelta = mixTrackedGases(activeDoors, state, volumes, doorOxygenMixFraction);
    for (const [id, room] of state.rooms) {
      room.oxygen += mixedDelta.get(id)!.oxygen / volumes.get(id)!;
      room.co2 += mixedDelta.get(id)!.co2 / volumes.get(id)!;
    }
  }
  for (const spec of layout.rooms) {
    const r = state.rooms.get(spec.id)!;
    if (r.breach || r.vent) { r.pressure *= ventRetention; r.oxygen *= ventRetention; r.co2 *= ventRetention; }
    if (support > 0 && !r.breach && !r.vent) {
      const fill = Math.max(0, 1 - r.pressure) * dt * 0.09 * support;
      r.pressure += fill; r.oxygen += fill * 0.21;
      r.oxygen += (r.pressure * 0.21 - r.oxygen) * dt * 0.025 * support;
      const scrubCapacity = CO2_SCRUBBER_CAPACITY_KG_PER_DAY / 86400 / CARBON_DIOXIDE_MOLAR_MASS_KG_PER_MOL
        * UNIVERSAL_GAS_CONSTANT_J_PER_MOL_K * SHIP_CABIN_TEMPERATURE_K * dt
        / (STANDARD_PRESSURE_PA * volumes.get(spec.id)! * deckHeight) * support;
      const scrubbedCo2 = Math.min(scrubCapacity, Math.max(0, r.co2 - CO2_AMBIENT_PARTIAL_PRESSURE));
      r.co2 -= scrubbedCo2;
      r.pressure -= scrubbedCo2;
    }
    if (spec.id === crewRoomId) {
      r.oxygen = Math.max(0, r.oxygen - crewOxygenPressureDrop);
      r.co2 += crewCo2PressureRise;
      r.pressure = Math.max(r.oxygen + r.co2, r.pressure - crewOxygenPressureDrop + crewCo2PressureRise);
    }
    if (r.spread > FIRE_SPREAD_IGNITION_THRESHOLD && canIgniteFire(r)) { r.fire = 0.16; r.spread = 0; }
    r.spread = Math.max(0, r.spread - spreadDecay);
    if (r.fire > 0) {
      const feeds = hasFireSupply(r);
      r.fire = Math.max(0, Math.min(1, r.fire + dt * (feeds ? 0.075 : -0.15)));
      if (feeds) {
        const fireExposure = r.fire * dt;
        const fireOxygenUse = Math.min(r.oxygen, fireExposure * 0.012);
        r.oxygen -= fireOxygenUse;
        r.co2 += fireOxygenUse;
        r.fuel = Math.max(0, r.fuel - fireExposure * 0.004);
        r.componentHealth = Math.max(0, r.componentHealth - fireExposure * 1.5);
        r.hull = Math.max(0, r.hull - fireExposure * 0.3);
        if (r.hull === 0) r.breach = true;
      }
      if (r.fire < 0.002) r.fire = 0;
    }
    r.oxygen = Math.max(0, Math.min(r.pressure, r.oxygen));
    r.co2 = Math.max(0, Math.min(r.pressure - r.oxygen, r.co2));
  }
  const engines = systemOutput(layout, state, 'engines') * power;
  state.speed = Math.max(0, state.speed + (state.throttle * engines * 5 - state.speed * 0.045) * dt);
  state.distance += state.speed * dt;
  state.heading = (state.heading + state.turn * engines * dt * 0.4 + Math.PI * 2) % (Math.PI * 2);
  if (state.heading < 0) state.heading += Math.PI * 2;
}

function assertIntegrity(value:number,label:string){
  if(!Number.isFinite(value)||value<0||value>100)throw new RangeError(`${label} integrity must be finite and between 0 and 100`);
}
export function repairComponent(room: RoomState): boolean {
  assertIntegrity(room.componentHealth,'Component');
  const before=room.componentHealth;
  room.componentHealth = Math.min(100, room.componentHealth + 25);
  return room.componentHealth!==before;
}
export function repairHull(room: RoomState): boolean {
  assertIntegrity(room.hull,'Hull');
  const before=room.hull,wasBreached=room.breach;
  room.hull = Math.min(100, room.hull + 25);
  if (room.hull >= 75) room.breach = false;
  return room.hull!==before||room.breach!==wasBreached;
}
