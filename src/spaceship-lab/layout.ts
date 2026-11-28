/** Pure, engine-independent ship contract. Coordinates are metres; Y is up. */
export interface CompartmentSpec {
  id: string; name: string; x: number; z: number; width: number; depth: number;
  /** Optional in legacy v2 layouts; required as deck 0 in the current v3 handoff. */
  color: number; component: 'reactor' | 'engines' | 'life-support' | 'console' | 'storage'; deck?: number;
}
export interface DoorSpec { id: string; a: string; b: string; x: number; z: number; axis: 'x' | 'z' | 'vertical'; deck?: number; upperDeck?: number; connectorId?: string }
export interface DockedCraftSpec { id: string; name: string; style?: 'shuttle' | 'interceptor' | 'hauler' | 'custom'; customization?: { hullShape?: 'fuselage' | 'delta' | 'capsule'; wing: 'none' | 'straight' | 'swept'; engineCount: number; cargoPodCount: number }; x: number; z: number; widthM: number; lengthM: number; heightM: number; rotated: boolean; deck?: number }
export interface ShipLayout { version: 2 | 3 | 4; seed: string; rooms: CompartmentSpec[]; doors: DoorSpec[]; width: number; length: number; deckHeightM?: number; dockedCraft?: DockedCraftSpec[]; crewSpawn: { roomId: string; x: number; z: number; deck?: number } }

/** Clear room height plus a structural slab and service gap between stacked decks. */
export const SHIP_DECK_STRUCTURAL_SPACING_M = 0.42;
export function deckOriginY(layout: Pick<ShipLayout, 'deckHeightM'>, deck: number): number {
  if (!Number.isSafeInteger(deck) || deck < 0 || deck > 7) throw new RangeError('Ship deck must be an integer from 0 through 7.');
  return deck * ((layout.deckHeightM ?? 3.1) + SHIP_DECK_STRUCTURAL_SPACING_M);
}

function randomFor(seed: string) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => { state += 0x6d2b79f5; let t = state; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

/** A central spine guarantees a connected layout; seed changes dimensions and side-room assignments. */
export function generateShip(seed: string): ShipLayout {
  const rand = randomFor(seed), width = 5.2 + rand() * 1.6, depth = 6.2 + rand() * 1.6;
  const sideRooms: [string, CompartmentSpec['component'], number][] = [
    ['Sensor bay', 'console', 0x4e8fa8], ['Crew quarters', 'storage', 0x9682b7],
    ['Cargo hold', 'storage', 0xa58c5e], ['Med bay', 'console', 0x53a99b],
    ['Life support', 'life-support', 0x6ca17b], ['Reactor', 'reactor', 0xc07e54],
  ];
  for (let i = sideRooms.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [sideRooms[i], sideRooms[j]] = [sideRooms[j], sideRooms[i]]; }
  const rooms: CompartmentSpec[] = [], doors: DoorSpec[] = [];
  let side = 0;
  for (let row = 0; row < 3; row++) for (let col = 0; col < 3; col++) {
    const [name, component, color] = col === 1
      ? ([['Bridge', 'console', 0x527fbb], ['Transit hub', 'console', 0x648999], ['Engineering', 'engines', 0x9c8554]][row] as typeof sideRooms[number])
      : sideRooms[side++];
    rooms.push({ id: `r${row}${col}`, name, component, color, x: (col - 1) * width, z: (row - 1) * depth, width, depth });
  }
  for (const room of rooms) {
    const row = Number(room.id[1]), col = Number(room.id[2]);
    if (col < 2) doors.push({ id: `d-${room.id}-r${row}${col + 1}`, a: room.id, b: `r${row}${col + 1}`, x: room.x + width / 2, z: room.z, axis: 'x' });
    if (row < 2 && (col === 1 || rand() > 0.4)) doors.push({ id: `d-${room.id}-r${row + 1}${col}`, a: room.id, b: `r${row + 1}${col}`, x: room.x, z: room.z + depth / 2, axis: 'z' });
  }
  const bridge = rooms.find(room => room.name === 'Bridge')!;
  return { version: 2, seed, rooms, doors, width: width * 3, length: depth * 3,
    crewSpawn: { roomId: bridge.id, x: bridge.x, z: bridge.z } };
}

const MAX_DECK_INDEX = 7;
const deckOf = (room: CompartmentSpec) => room.deck ?? 0;
function validDeck(deck: number) { return Number.isSafeInteger(deck) && deck >= 0 && deck <= MAX_DECK_INDEX; }

export function roomAt(layout: ShipLayout, x: number, z: number, deck = 0) {
  if (!validDeck(deck)) return undefined;
  for (let i = 0; i < layout.rooms.length; i++) {
    const room = layout.rooms[i]!;
    if (deckOf(room) !== deck) continue;
    if (Math.abs(x - room.x) <= room.width / 2 && Math.abs(z - room.z) <= room.depth / 2) return room;
  }
  return undefined;
}

/** Shortest compartment route through currently open or failed-open bulkheads, skipping excluded next rooms. */
export function compartmentRoute(layout: ShipLayout, doors: ReadonlyMap<string, { open: boolean; health: number }>, fromRoomId: string, toRoomId: string, excludedRoomIds?: ReadonlySet<string>): string[] | undefined {
  if (!layout.rooms.some(room => room.id === fromRoomId) || !layout.rooms.some(room => room.id === toRoomId)) return undefined;
  const previous = new Map<string, string | null>([[fromRoomId, null]]), pending = [fromRoomId];
  for (let index = 0; index < pending.length; index++) {
    const roomId = pending[index]!;
    if (roomId === toRoomId) break;
    for (const spec of layout.doors) {
      if (spec.a !== roomId && spec.b !== roomId) continue;
      const state = doors.get(spec.id);
      if (!state || (!state.open && state.health > 0)) continue;
      const next = spec.a === roomId ? spec.b : spec.a;
      if (previous.has(next) || excludedRoomIds?.has(next)) continue;
      previous.set(next, roomId);
      pending.push(next);
    }
  }
  if (!previous.has(toRoomId)) return undefined;
  const route: string[] = [];
  for (let roomId: string | null = toRoomId; roomId !== null; roomId = previous.get(roomId) ?? null) route.push(roomId);
  return route.reverse();
}

const WALK_AXES = ['x', 'z'] as const;
const WALK_SIGNS = [-1, 1] as const;
export const CREW_COLLISION_RADIUS_M = 0.25;
// Includes authored v1 wall stiffeners (0.149 m) and closed hatch handle (0.188 m), from kit source/scene transform.
const WALL_COLLISION_HALF_THICKNESS_M = 0.19;
const WALK_APERTURE_ROUNDING_TOLERANCE_M = 1e-9;
/** Capsule approximation. Sampled movement prevents tunnelling through bulkheads. */
export function canWalk(layout: ShipLayout, doors: ReadonlyMap<string, { open: boolean; health: number }>, x: number, z: number, radius = CREW_COLLISION_RADIUS_M, deck = 0) {
  if (!Number.isFinite(radius) || radius < 0 || !validDeck(deck)) return false;
  const room = roomAt(layout, x, z, deck);
  if (!room) return false;
  const wallMargin = radius + WALL_COLLISION_HALF_THICKNESS_M, apertureHalfWidth = 0.9 - radius;
  for (const axis of WALK_AXES) for (const sign of WALK_SIGNS) {
    const edge = room[axis] + sign * (axis === 'x' ? room.width : room.depth) / 2;
    if (Math.abs((axis === 'x' ? x : z) - edge) >= wallMargin) continue;
    let passableOpening = false;
    for (let i = 0; i < layout.doors.length; i++) {
      const candidate = layout.doors[i]!;
      if ((candidate.a !== room.id && candidate.b !== room.id) || candidate.axis !== axis || Math.abs(candidate[axis] - edge) >= 0.01) continue;
      const state = doors.get(candidate.id);
      if (!state || (!state.open && state.health > 0)) continue;
      const lateralOffset = axis === 'x' ? z - candidate.z : x - candidate.x;
      if (Math.abs(lateralOffset) <= apertureHalfWidth + WALK_APERTURE_ROUNDING_TOLERANCE_M) {
        passableOpening = true;
        break;
      }
    }
    if (!passableOpening) return false;
  }
  return true;
}

/** Move a crew capsule in bounded axis-separated steps, retaining wall sliding. */
export function moveCrewWithCollision(layout: ShipLayout, doors: ReadonlyMap<string, { open: boolean; health: number }>,
  x: number, z: number, dx: number, dz: number, canOccupy?: (x: number, z: number) => boolean, deck = 0) {
  if (![x, z, dx, dz].every(Number.isFinite)) throw new RangeError('Crew movement must use finite coordinates and displacement.');
  if (!validDeck(deck)) throw new RangeError('Crew movement must use a supported deck index.');
  const canOccupyPosition = canOccupy ?? ((nextX, nextZ) => canWalk(layout, doors, nextX, nextZ, CREW_COLLISION_RADIUS_M, deck));
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  const stepX = dx / steps, stepZ = dz / steps;
  for (let i = 0; i < steps; i++) {
    if (canOccupyPosition(x + stepX, z)) x += stepX;
    if (canOccupyPosition(x, z + stepZ)) z += stepZ;
  }
  return {x, z};
}
