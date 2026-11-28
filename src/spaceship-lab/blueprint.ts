import { parseShipDesign, shipHangarBerthMetrics, type ShipDesign, type ShipModule } from '../ship-lab/design.ts';
import type { CompartmentSpec, DockedCraftSpec, DoorSpec, ShipLayout } from './layout.ts';
import { canOccupyCrewPosition } from './crew-collision.ts';

const moduleColors = Object.freeze({
  bridge: 0x527fbb, corridor: 0x648999, quarters: 0x9682b7,
  'life-support': 0x6ca17b, engineering: 0xc07e54, thrusters: 0x9c8554,
  cargo: 0xa58c5e, hangar: 0x4e8fa8,
} as const);
const moduleNames = Object.freeze({
  bridge: 'Bridge', corridor: 'Corridor / airlock', quarters: 'Crew quarters',
  'life-support': 'Life support', engineering: 'Engineering / reactor',
  thrusters: 'Thrusters', cargo: 'Cargo hold', hangar: 'Vehicle hangar',
} as const);

function simulationIdentity(design: ShipDesign): string {
  const input = JSON.stringify({
    schemaVersion: design.schemaVersion,
    template: design.template,
    name: design.name,
    seed: design.seed,
    hullWidthM: design.hullWidthM,
    hullLengthM: design.hullLengthM,
    deckHeightM: design.deckHeightM,
    modules: [...design.modules].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0).map(({ id, kind, deck, x, z, widthM, lengthM }) => ({ id, kind, deck, x, z, widthM, lengthM })),
    verticalConnectors: [...(design.verticalConnectors ?? [])].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    dockedCraft: [...design.dockedCraft].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  });
  let hash = 0xcbf29ce484222325n;
  for (let index = 0; index < input.length; index++) {
    hash ^= BigInt(input.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 0x100000001b3n);
  }
  return `SHIPLAB-${hash.toString(16).padStart(16, '0').toUpperCase()}`;
}

export type ShipLabOpening = { owner: ShipModule; other: ShipModule; x: number; z: number; axis: 'x' | 'z' };
/** Horizontal hatches only connect adjacent modules on the same deck. */
export function doorBetween(a: ShipModule, b: ShipModule): ShipLabOpening | undefined {
  if (a.deck !== b.deck) return undefined;
  if (a.x + a.widthM === b.x || b.x + b.widthM === a.x) {
    const start = Math.max(a.z, b.z), end = Math.min(a.z + a.lengthM, b.z + b.lengthM);
    if (end > start) return { owner: a.x < b.x ? a : b, other: a.x < b.x ? b : a, x: a.x + a.widthM === b.x ? a.x + a.widthM : a.x, z: (start + end) / 2, axis: 'x' };
  }
  if (a.z + a.lengthM === b.z || b.z + b.lengthM === a.z) {
    const start = Math.max(a.x, b.x), end = Math.min(a.x + a.widthM, b.x + b.widthM);
    if (end > start) return { owner: a.z < b.z ? a : b, other: a.z < b.z ? b : a, x: (start + end) / 2, z: a.z + a.lengthM === b.z ? a.z + a.lengthM : a.z, axis: 'z' };
  }
  return undefined;
}

function resolveCrewSpawn(layout: ShipLayout, bridge: ShipModule): ShipLayout['crewSpawn'] {
  const room = layout.rooms.find(candidate => candidate.id === bridge.id)!;
  const closedDoors = new Map(layout.doors.map(door => [door.id, { open: false, health: 100 }]));
  const spawn = { roomId: bridge.id, x: room.x, z: room.z, deck: bridge.deck };
  if (canOccupyCrewPosition(layout, closedDoors, spawn.x, spawn.z)) return spawn;

  const candidates: { x: number; z: number; distanceSquared: number; dx: number; dz: number }[] = [];
  for (let zStep = -8; zStep <= 8; zStep++) for (let xStep = -8; xStep <= 8; xStep++) {
    if (xStep === 0 && zStep === 0) continue;
    const dx = xStep * 0.25, dz = zStep * 0.25;
    if (Math.abs(dx) >= room.width / 2 || Math.abs(dz) >= room.depth / 2) continue;
    candidates.push({ x: room.x + dx, z: room.z + dz, distanceSquared: dx * dx + dz * dz, dx, dz });
  }
  candidates.sort((a, b) => a.distanceSquared - b.distanceSquared || b.dx - a.dx || b.dz - a.dz);
  const clear = candidates.find(candidate => canOccupyCrewPosition(layout, closedDoors, candidate.x, candidate.z));
  if (!clear) throw new Error(`The bridge compartment ${bridge.id} has no clear crew spawn for the walkable interior.`);
  return { roomId: bridge.id, x: clear.x, z: clear.z, deck: bridge.deck };
}

/** Convert a validated blueprint into the SpaceshipLab systems/cutaway contract. Multi-deck layouts remain cutaway-only. */
export function shipDesignToWalkableLayout(input: unknown): { design: ShipDesign; layout: ShipLayout } {
  const design = parseShipDesign(input);
  if (!design.modules.some(module => module.kind === 'life-support')) throw new Error('This ship has no life-support module. Add one before opening it in SpaceshipLab.');
  if (!design.modules.some(module => module.kind === 'thrusters')) throw new Error('This ship has no thrusters module. Add one before opening it in SpaceshipLab.');
  const bridge = design.modules.find(module => module.kind === 'bridge')!;
  if (bridge.deck !== 0) throw new Error('SpaceshipLab systems inspection currently requires the bridge on Deck 1 so the crew starts in the supported deck.');

  const modules = [...design.modules].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const rooms: CompartmentSpec[] = modules.map(module => ({
    id: module.id,
    name: `${moduleNames[module.kind]} · ${module.id}`,
    x: module.x + module.widthM / 2 - design.hullWidthM / 2,
    z: module.z + module.lengthM / 2 - design.hullLengthM / 2,
    width: module.widthM,
    depth: module.lengthM,
    color: moduleColors[module.kind],
    deck: module.deck,
    component: module.kind === 'engineering' ? 'reactor'
      : module.kind === 'thrusters' ? 'engines'
        : module.kind === 'life-support' ? 'life-support'
          : module.kind === 'bridge' || module.kind === 'corridor' ? 'console' : 'storage',
  }));

  const doors: DoorSpec[] = [];
  for (let i = 0; i < modules.length; i++) for (let j = i + 1; j < modules.length; j++) {
    const a = modules[i]!, b = modules[j]!, opening = doorBetween(a, b);
    if (opening) doors.push({ id: `hatch-${opening.owner.id}-${opening.other.id}`, a: opening.owner.id, b: opening.other.id,
      x: opening.x - design.hullWidthM / 2, z: opening.z - design.hullLengthM / 2, axis: opening.axis, deck: opening.owner.deck });
  }
  for (const connector of design.verticalConnectors ?? []) {
    doors.push({
      id: `vertical-hatch-${connector.id}`,
      connectorId: connector.id,
      a: connector.lowerModuleId,
      b: connector.upperModuleId,
      x: connector.x + connector.widthM / 2 - design.hullWidthM / 2,
      z: connector.z + connector.lengthM / 2 - design.hullLengthM / 2,
      axis: 'vertical',
      deck: connector.lowerDeck,
      upperDeck: connector.upperDeck,
    });
  }
  const dockedCraft: DockedCraftSpec[] = design.dockedCraft.map(craft => {
    const bay = modules.find(module => module.id === craft.bayModuleId)!;
    const berth = shipHangarBerthMetrics(bay);
    return {
      id: craft.id,
      name: craft.name,
      ...(craft.style ? { style: craft.style } : {}),
      ...(craft.customization ? { customization: { ...craft.customization } } : {}),
      x: bay.x + craft.slot * berth.widthM + berth.widthM / 2 - design.hullWidthM / 2,
      z: bay.z + bay.lengthM / 2 - design.hullLengthM / 2,
      widthM: craft.widthM,
      lengthM: craft.lengthM,
      heightM: craft.heightM,
      rotated: craft.rotated,
      deck: bay.deck,
    };
  });
  const layout: ShipLayout = {
    version: modules.some(module => module.deck !== 0) ? 4 : 3,
    seed: simulationIdentity(design),
    rooms,
    doors,
    width: design.hullWidthM,
    length: design.hullLengthM,
    deckHeightM: design.deckHeightM,
    dockedCraft,
    crewSpawn: { roomId: bridge.id, x: rooms.find(room => room.id === bridge.id)!.x, z: rooms.find(room => room.id === bridge.id)!.z, deck: bridge.deck },
  };
  layout.crewSpawn = resolveCrewSpawn(layout, bridge);
  return { design, layout };
}

/** Create a compact, walkable standalone blueprint for a craft parked in a carrier hangar. */
export function dockedCraftToWalkableDesign(input: unknown, craftId: string): ShipDesign {
  const carrier = parseShipDesign(input);
  const craft = carrier.dockedCraft.find(item => item.id === craftId);
  if (!craft) throw new Error(`Docked craft ${craftId} is not aboard this carrier.`);
  if (craft.blueprint) {
    return parseShipDesign({
      schemaVersion: 1,
      template: 'custom',
      name: craft.name,
      seed: craft.blueprint.seed,
      hullWidthM: craft.blueprint.hullWidthM,
      hullLengthM: craft.blueprint.hullLengthM,
      deckHeightM: craft.blueprint.deckHeightM,
      modules: craft.blueprint.modules.map(module => ({ ...module })),
      dockedCraft: [],
    });
  }
  // `rotated` records berth placement only; the boarded craft keeps its own forward axis.
  const width = Math.floor(craft.widthM / 2) * 2;
  const length = Math.floor(craft.lengthM / 2) * 2;
  const deckHeightM = Math.floor(Math.min(3.2, craft.heightM - 0.3) * 10) / 10;
  if (width < 4 || length < 8 || deckHeightM < 2.4) {
    throw new Error('This craft is too small to board: the walkable interior needs at least 4 m width, 8 m length and 2.4 m clear height.');
  }

  const kinds = length >= 10
    ? ['bridge', 'quarters', 'life-support', 'engineering', 'thrusters'] as const
    : ['bridge', 'life-support', 'engineering', 'thrusters'] as const;
  let z = 0;
  const modules = kinds.map((kind, index) => {
    const lengthM = index === kinds.length - 1 ? length - z : 2;
    const module = { id: kind, kind, deck: 0, x: 0, z, widthM: width, lengthM };
    z += lengthM;
    return module;
  });
  return parseShipDesign({
    schemaVersion: 1,
    template: 'custom',
    name: craft.name,
    seed: `CRAFT-${craft.id.toUpperCase()}`,
    hullWidthM: width,
    hullLengthM: length,
    deckHeightM,
    modules,
    dockedCraft: [],
  });
}
