import { canWalk, CREW_COLLISION_RADIUS_M } from './layout.ts';
import type { ShipLayout } from './layout.ts';

/** Keep fixture, hull and docked-craft occupancy identical for walking and saved starts. */
export function canOccupyCrewPosition(layout: ShipLayout, doors: ReadonlyMap<string, { open: boolean; health: number }>, x: number, z: number, deck = 0) {
  if (!canWalk(layout, doors, x, z, undefined, deck)) return false;
  for (const room of layout.rooms) {
    if ((room.deck ?? 0) !== deck) continue;
    const fixtureX = room.x - room.width * 0.27, fixtureZ = room.z - room.depth * 0.29;
    if (Math.abs(x - fixtureX) < 0.95 && Math.abs(z - fixtureZ) < 0.65) return false;
    if ((room.component === 'reactor' || room.component === 'life-support')
      && Math.hypot(x - (fixtureX + 0.85), z - fixtureZ) < 0.27 + CREW_COLLISION_RADIUS_M) return false;
  }
  for (const craft of layout.dockedCraft ?? []) {
    if ((craft.deck ?? 0) !== deck) continue;
    const halfWidth = (craft.rotated ? craft.lengthM : craft.widthM) / 2 + CREW_COLLISION_RADIUS_M;
    const halfLength = (craft.rotated ? craft.widthM : craft.lengthM) / 2 + CREW_COLLISION_RADIUS_M;
    if (Math.abs(x - craft.x) < halfWidth && Math.abs(z - craft.z) < halfLength) return false;
  }
  return true;
}

/** Multi-deck walking is available only when valid adjacent vertical hatches connect every populated deck. */
export function supportsDeckTraversal(layout: ShipLayout) {
  const decks = new Set(layout.rooms.map(room => room.deck ?? 0));
  if (decks.size <= 1) return true;
  const spawn = layout.rooms.find(room => room.id === layout.crewSpawn.roomId);
  const start = layout.crewSpawn.deck ?? spawn?.deck ?? 0;
  if (!spawn || (spawn.deck ?? 0) !== start || !decks.has(start)) return false;
  const reachable = new Set([start]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const door of layout.doors) {
      if (door.axis !== 'vertical') continue;
      const lower = layout.rooms.find(room => room.id === door.a);
      const upper = layout.rooms.find(room => room.id === door.b);
      if (!lower || !upper) continue;
      const lowerDeck = lower.deck ?? 0, upperDeck = upper.deck ?? 0;
      if (upperDeck !== lowerDeck + 1 || door.deck !== undefined && door.deck !== lowerDeck || door.upperDeck !== undefined && door.upperDeck !== upperDeck) continue;
      if (reachable.has(lowerDeck) && !reachable.has(upperDeck)) { reachable.add(upperDeck); expanded = true; }
      if (reachable.has(upperDeck) && !reachable.has(lowerDeck)) { reachable.add(lowerDeck); expanded = true; }
    }
  }
  return [...decks].every(deck => reachable.has(deck));
}

/** Find a safe landing outside the hatch footprint in the connected compartment on the other deck. */
export function verticalHatchLanding(layout: ShipLayout, doors: ReadonlyMap<string, { open: boolean; health: number }>, doorId: string, fromDeck: number) {
  const spec = layout.doors.find(door => door.id === doorId && door.axis === 'vertical');
  if (!spec) return undefined;
  const status = doors.get(doorId);
  if (!status || (!status.open && status.health > 0)) return undefined;
  const roomA = layout.rooms.find(room => room.id === spec.a), roomB = layout.rooms.find(room => room.id === spec.b);
  if (!roomA || !roomB) return undefined;
  const deckA = roomA.deck ?? 0, deckB = roomB.deck ?? 0;
  if (Math.abs(deckA - deckB) !== 1 || spec.deck !== undefined && spec.deck !== Math.min(deckA, deckB)
    || spec.upperDeck !== undefined && spec.upperDeck !== Math.max(deckA, deckB)) return undefined;
  const target = deckA === fromDeck ? roomB : deckB === fromDeck ? roomA : undefined;
  if (!target) return undefined;
  const targetDeck = target.deck ?? 0;
  // The aligned shaft uses a 2 × 2 m footprint. Keep the crew capsule 1.15 m from its centre.
  const offsets = [[1.25, 0], [-1.25, 0], [0, 1.25], [0, -1.25], [1.25, 1.25], [-1.25, 1.25], [1.25, -1.25], [-1.25, -1.25]] as const;
  for (const [dx, dz] of offsets) {
    const x = spec.x + dx, z = spec.z + dz;
    if (canOccupyCrewPosition(layout, doors, x, z, targetDeck)) return { x, z, deck: targetDeck, roomId: target.id };
  }
  return undefined;
}
