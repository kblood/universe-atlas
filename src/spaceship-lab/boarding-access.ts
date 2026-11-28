import { SHIP_HANGAR_ACCESS_AISLE_M, shipHangarBerthMetrics, shipHangarCraftUsableWidthM } from '../ship-lab/design.ts';
import { canWalk, CREW_COLLISION_RADIUS_M, type CompartmentSpec, type DockedCraftSpec, type ShipLayout } from './layout.ts';
import { breathable, type ShipState } from './simulation.ts';

export interface BoardingApproachPoint {
  /** World axes, after the craft's berth rotation has been applied. */
  side: '-x' | '+x' | '-z' | '+z';
  x: number;
  z: number;
}

export interface DockedCraftBoardingAccess {
  craftId: string;
  roomId: string;
  deck: number;
  slot: number;
  footprint: { minX: number; maxX: number; minZ: number; maxZ: number };
  /** Stable order: -X, +X, -Z, +Z. Live fixtures/state still require the caller's occupancy check. */
  points: BoardingApproachPoint[];
}

/**
 * Check the live carrier boundary before the page-level handoff into a docked
 * craft. The current lab has no suit or pressure-equalizing airlock simulation,
 * so boarding is only available from a sealed, breathable, fire-free hangar.
 */
export function hangarBoardingSafety(layout: ShipLayout, state: ShipState, roomId: string): string | null {
  if (!layout || !state || typeof roomId !== 'string' || !roomId
    || !Array.isArray(layout.rooms) || !Array.isArray(layout.doors)
    || layout.doors.length > 4096 || !(state.rooms instanceof Map) || !(state.doors instanceof Map))
    return 'Hangar safety state is unavailable; restore the carrier systems before boarding.';
  const rooms = layout.rooms.filter(room => room?.id === roomId);
  if (rooms.length !== 1 || !rooms[0])
    return 'Hangar safety state is unavailable; restore the carrier systems before boarding.';
  const room = state.rooms.get(roomId);
  if (!room || ![room.pressure, room.oxygen, room.co2, room.fire].every(value => Number.isFinite(value) && value >= 0)
    || typeof room.vent !== 'boolean' || typeof room.breach !== 'boolean')
    return 'Hangar safety state is unavailable; restore the carrier systems before boarding.';
  if (room.fire > 0) return 'Extinguish the hangar fire before boarding a craft.';
  if (room.vent || room.breach) return 'Close the hangar vent and seal any hull breach before boarding.';
  if (!breathable(room)) return 'Restore breathable pressure and oxygen and lower hangar CO₂ before boarding.';

  const connectedDoors = layout.doors.filter(door => door?.a === roomId || door?.b === roomId);
  for (const door of connectedDoors) {
    if (!door || typeof door.id !== 'string' || !door.id || typeof door.a !== 'string' || typeof door.b !== 'string'
      || door.a === door.b || !layout.rooms.some(other => other.id === (door.a === roomId ? door.b : door.a)))
      return 'Hangar bulkhead data is unavailable; verify the carrier layout before boarding.';
    const live = state.doors.get(door.id);
    if (!live || typeof live.open !== 'boolean' || !Number.isFinite(live.health) || live.health <= 0 || live.health > 100)
      return 'Close or repair every hangar bulkhead before boarding a craft.';
    if (live.open) return 'Close every hangar bulkhead before boarding a craft.';
  }
  return null;
}

const EPSILON_M = 1e-7;
const APPROACH_OFFSET_M = SHIP_HANGAR_ACCESS_AISLE_M / 2;
const closedDoors = new Map<string, { open: boolean; health: number }>();

function validCraft(craft: DockedCraftSpec): boolean {
  return !!craft && typeof craft.id === 'string' && /^[a-z][a-z0-9-]{0,47}$/i.test(craft.id)
    && typeof craft.rotated === 'boolean'
    && [craft.x, craft.z, craft.widthM, craft.lengthM, craft.heightM].every(Number.isFinite)
    && craft.widthM > 0 && craft.widthM <= 240 && craft.lengthM > 0 && craft.lengthM <= 240
    && craft.heightM > 0 && craft.heightM <= 20;
}

function validRoom(room: CompartmentSpec, layout: ShipLayout): boolean {
  const deck = room?.deck ?? 0;
  return !!room && typeof room.id === 'string' && !!room.id
    && [room.x, room.z, room.width, room.depth].every(Number.isFinite)
    && room.width > 0 && room.width <= layout.width && room.depth > 0 && room.depth <= layout.length
    && Math.abs(room.x) + room.width / 2 <= layout.width / 2 + EPSILON_M
    && Math.abs(room.z) + room.depth / 2 <= layout.length / 2 + EPSILON_M
    && Number.isSafeInteger(deck) && deck >= 0 && deck <= 7;
}

/**
 * Resolve a canonical Ship Lab berth to nearby crew approach positions in metres.
 * Craft X/Z are footprint centres, matching rendering and collision. The layout
 * omits bay/slot IDs, so identify the unique room and centred 8 m berth from its
 * geometry. Unknown IDs, ambiguous rooms and malformed/overhanging craft fail closed.
 * This is geometric access only; callers must also check live occupancy and boarding eligibility.
 */
export function dockedCraftBoardingAccess(layout: ShipLayout, craftId: string): DockedCraftBoardingAccess | undefined {
  if (!layout || typeof craftId !== 'string' || !craftId
    || ![layout.width, layout.length].every(Number.isFinite)
    || layout.width <= 0 || layout.width > 200 || layout.length <= 0 || layout.length > 240
    || !Array.isArray(layout.rooms) || layout.rooms.length > 64
    || !Array.isArray(layout.doors) || layout.doors.length > 4096
    || !Array.isArray(layout.dockedCraft) || layout.dockedCraft.length > 16) return undefined;
  const matches = layout.dockedCraft.filter(craft => craft?.id === craftId);
  if (matches.length !== 1 || !validCraft(matches[0]!)) return undefined;
  const craft = matches[0]!;
  const halfWidth = (craft.rotated ? craft.lengthM : craft.widthM) / 2;
  const halfLength = (craft.rotated ? craft.widthM : craft.lengthM) / 2;
  const candidates: { room: CompartmentSpec; slot: number }[] = [];
  for (const room of layout.rooms) {
    if (!validRoom(room, layout)) return undefined;
    const berth = shipHangarBerthMetrics({ widthM: room.width, lengthM: room.depth });
    if (halfWidth * 2 > shipHangarCraftUsableWidthM(berth) + EPSILON_M
      || halfLength * 2 > berth.lengthM + EPSILON_M) continue;
    const left = room.x - room.width / 2;
    const slot = Math.round((craft.x - left - berth.widthM / 2) / berth.widthM);
    if (slot < 0 || slot >= berth.slots
      || Math.abs(craft.x - (left + (slot + 0.5) * berth.widthM)) > EPSILON_M
      || Math.abs(craft.z - room.z) > EPSILON_M
      || Math.abs(craft.x - room.x) + halfWidth + SHIP_HANGAR_ACCESS_AISLE_M > room.width / 2 + EPSILON_M
      || Math.abs(craft.z - room.z) + halfLength + SHIP_HANGAR_ACCESS_AISLE_M > room.depth / 2 + EPSILON_M) continue;
    candidates.push({ room, slot });
  }
  if (candidates.length !== 1) return undefined;
  const { room, slot } = candidates[0]!;
  const deck = room.deck ?? 0;
  const footprint = { minX: craft.x - halfWidth, maxX: craft.x + halfWidth,
    minZ: craft.z - halfLength, maxZ: craft.z + halfLength };
  const points: BoardingApproachPoint[] = [
    { side: '-x', x: footprint.minX - APPROACH_OFFSET_M, z: craft.z },
    { side: '+x', x: footprint.maxX + APPROACH_OFFSET_M, z: craft.z },
    { side: '-z', x: craft.x, z: footprint.minZ - APPROACH_OFFSET_M },
    { side: '+z', x: craft.x, z: footprint.maxZ + APPROACH_OFFSET_M },
  ];
  // Use the same expanded rectangular craft collision as the walk-through.
  // The bounded handoff has at most 16 craft and 64 rooms.
  if (!layout.dockedCraft.every(validCraft)) return undefined;
  const clearPoints = points.filter(point => [point.x, point.z].every(Number.isFinite)
    && canWalk(layout, closedDoors, point.x, point.z, CREW_COLLISION_RADIUS_M, deck)
    && layout.dockedCraft!.every(other => {
      const width = (other.rotated ? other.lengthM : other.widthM) / 2 + CREW_COLLISION_RADIUS_M;
      const length = (other.rotated ? other.widthM : other.lengthM) / 2 + CREW_COLLISION_RADIUS_M;
      return Math.abs(point.x - other.x) >= width || Math.abs(point.z - other.z) >= length;
    }));
  return clearPoints.length ? { craftId, roomId: room.id, deck, slot, footprint, points: clearPoints } : undefined;
}
