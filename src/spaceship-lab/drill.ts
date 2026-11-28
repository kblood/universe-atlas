import { compartmentRoute, type ShipLayout } from './layout.ts';
import { breathable, createShipState, type ShipState } from './simulation.ts';

export interface ContainmentDrill { roomId: string; depressurized: boolean }

/** A fresh, reproducible systems exercise using the current seed's Cargo hold. */
export function createContainmentDrill(layout: ShipLayout): { state: ShipState; roomId: string } {
  const cargo = layout.rooms.find(room => room.name === 'Cargo hold');
  if (!cargo) throw new Error('Containment drill requires a Cargo hold.');
  const state = createShipState(layout), room = state.rooms.get(cargo.id)!;
  const route = compartmentRoute(layout,
    new Map(layout.doors.map(door => [door.id, { open: true, health: 100 }])),
    layout.crewSpawn.roomId, cargo.id);
  if (!route) throw new Error('Containment drill requires a bridge-to-Cargo hold route.');
  for (let index = 1; index < route.length; index++) {
    const from = route[index - 1]!, to = route[index]!;
    const door = layout.doors.find(spec => (spec.a === from && spec.b === to) || (spec.a === to && spec.b === from))!;
    state.doors.get(door.id)!.open = true;
  }
  room.fire = 0.35; room.componentHealth = 65; room.hull = 50;
  for (const spec of layout.doors) {
    if (spec.a !== cargo.id && spec.b !== cargo.id) continue;
    const door = state.doors.get(spec.id)!;
    door.open = true; door.health = 65;
  }
  return { state, roomId: cargo.id };
}

export function containmentDrillDepressurized(state: ShipState, drill: ContainmentDrill) {
  const room = state.rooms.get(drill.roomId)!;
  return drill.depressurized || (room.vent && room.pressure * 101.3 <= 5.1);
}

/** Only the vent-pressure demonstration is historical; recovery conditions are live. */
export function containmentDrillObjectives(layout: ShipLayout, state: ShipState, drill: ContainmentDrill) {
  const room = state.rooms.get(drill.roomId)!;
  const connected = layout.doors.filter(door => door.a === drill.roomId || door.b === drill.roomId);
  const isolated = connected.every(spec => {
    const door = state.doors.get(spec.id)!;
    return door.health > 0 && !door.open;
  });
  const depressurized = containmentDrillDepressurized(state, drill);
  const extinguished = room.fire === 0;
  const atmosphereRecovered = !room.vent && !room.breach && breathable(room);
  const repaired = room.componentHealth === 100 && room.hull === 100
    && connected.every(spec => state.doors.get(spec.id)!.health === 100);
  return { isolated, depressurized, extinguished, atmosphereRecovered, repaired,
    complete: isolated && depressurized && extinguished && atmosphereRecovered && repaired };
}
