export type ShipModuleKind = 'bridge' | 'corridor' | 'quarters' | 'life-support' | 'engineering' | 'thrusters' | 'cargo' | 'hangar';
export type ShipTemplate = 'freighter' | 'custom';
export type DockedCraftStyle = 'shuttle' | 'interceptor' | 'hauler' | 'custom';
export type DockedCraftHullShape = 'fuselage' | 'delta' | 'capsule';
export interface DockedCraftCustomization {
  /** Optional for schema-1 compatibility; omitted older blueprints use the stock hull shape. */
  hullShape?: DockedCraftHullShape;
  wing: 'none' | 'straight' | 'swept';
  engineCount: number;
  cargoPodCount: number;
}

export interface ShipModule {
  id: string;
  kind: ShipModuleKind;
  deck: number;
  x: number;
  z: number;
  widthM: number;
  lengthM: number;
}

export interface DockedCraft {
  id: string;
  name: string;
  style?: DockedCraftStyle;
  customization?: DockedCraftCustomization;
  widthM: number;
  lengthM: number;
  heightM: number;
  massT: number;
  bayModuleId: string;
  slot: number;
  rotated: boolean;
  /** Optional authored one-deck interior. Child craft cannot carry another ship. */
  blueprint?: DockedCraftBlueprint;
}

export interface DockedCraftBlueprint {
  schemaVersion: 1;
  /** Optional: schema-1 blueprints without this field use the physical exterior envelope. */
  interiorMode?: 'expanded';
  name: string;
  seed: string;
  hullWidthM: number;
  hullLengthM: number;
  deckHeightM: number;
  modules: ShipModule[];
}

/** A 2 m × 2 m aligned elevator/shaft footprint between adjacent decks. */
export interface VerticalConnector {
  id: string;
  lowerDeck: number;
  upperDeck: number;
  lowerModuleId: string;
  upperModuleId: string;
  x: number;
  z: number;
  widthM: number;
  lengthM: number;
}

export interface ShipDesign {
  schemaVersion: 1;
  template: ShipTemplate;
  name: string;
  seed: string;
  hullWidthM: number;
  hullLengthM: number;
  deckHeightM: number;
  modules: ShipModule[];
  dockedCraft: DockedCraft[];
  /** Optional to keep schema-1 blueprints authored before vertical shafts compatible. */
  verticalConnectors?: VerticalConnector[];
}

export interface ModuleSize { widthM: number; lengthM: number }
export interface HangarBerthMetrics { slots: number; widthM: number; lengthM: number }

/** Keep a 1 m crew access aisle on both sides of each landed craft. */
export const SHIP_HANGAR_ACCESS_AISLE_M = 1;
export function shipHangarCraftUsableWidthM(berth: HangarBerthMetrics): number {
  return Math.max(0, berth.widthM - 2 * SHIP_HANGAR_ACCESS_AISLE_M);
}

function copyDockedCraft(craft: DockedCraft): DockedCraft {
  return {
    ...craft,
    ...(craft.customization ? { customization: { ...craft.customization } } : {}),
    ...(craft.blueprint ? { blueprint: { ...craft.blueprint, modules: craft.blueprint.modules.map(module => ({ ...module })) } } : {}),
  };
}

function assertValidDockedCraftBlueprint(value: unknown, craft: DockedCraft): asserts value is DockedCraftBlueprint {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Docked craft ${craft.name} has an invalid interior blueprint`);
  const blueprint = value as DockedCraftBlueprint;
  if (blueprint.schemaVersion !== 1 || (blueprint.interiorMode !== undefined && blueprint.interiorMode !== 'expanded')
    || typeof blueprint.name !== 'string' || blueprint.name.length < 1 || blueprint.name.length > 80
    || /[\u0000-\u001f\u007f]/.test(blueprint.name) || typeof blueprint.seed !== 'string' || blueprint.seed.length < 1
    || blueprint.seed.length > 60 || /[\u0000-\u001f\u007f]/.test(blueprint.seed)
    || !Array.isArray(blueprint.modules) || blueprint.modules.length > 64) {
    throw new Error(`Docked craft ${craft.name} has an invalid interior blueprint`);
  }
  const child: ShipDesign = {
    schemaVersion: 1, template: 'custom', name: blueprint.name, seed: blueprint.seed,
    hullWidthM: blueprint.hullWidthM, hullLengthM: blueprint.hullLengthM, deckHeightM: blueprint.deckHeightM,
    modules: blueprint.modules.map(module => ({ ...module })), dockedCraft: [],
  };
  assertValidShipDesign(child);
  if (child.modules.some(module => module.deck !== 0)
    || !child.modules.some(module => module.kind === 'life-support')
    || !child.modules.some(module => module.kind === 'thrusters')
    || child.deckHeightM < 2.4 || child.deckHeightM > (blueprint.interiorMode === 'expanded' ? 12 : 7.7)) {
    throw new Error(`Docked craft ${craft.name} interior must be a walkable one-deck plan with life support, thrusters and clear height from 2.4 m to ${blueprint.interiorMode === 'expanded' ? '12' : '7.7'} m`);
  }
  if (blueprint.interiorMode === 'expanded') {
    const exteriorArea = craft.widthM * craft.lengthM, interiorArea = child.hullWidthM * child.hullLengthM;
    if (child.hullWidthM > 36 || child.hullLengthM > 48
      || child.hullWidthM > craft.widthM * 3 || child.hullLengthM > craft.lengthM * 3
      || interiorArea < exteriorArea * 1.25 || interiorArea > exteriorArea * 4
      || child.deckHeightM > Math.min(12, craft.heightM * 2)) {
      throw new Error(`Docked craft ${craft.name} expanded interior must have 1.25–4 times its exterior floor area, no more than twice its exterior height, and stay within 3× each exterior axis and the 36 × 48 × 12 m limit`);
    }
  } else if (child.hullWidthM > 18 || child.hullLengthM > 18
    || child.hullWidthM !== craft.widthM || child.hullLengthM !== craft.lengthM
    || child.deckHeightM + 0.3 > craft.heightM + 1e-9) {
    throw new Error(`Docked craft ${craft.name} physical interior must match its exterior and stay within 18 m along either axis`);
  }
}

function copyVerticalConnector(connector: VerticalConnector): VerticalConnector {
  return { ...connector };
}

export const SHIP_MODULE_SIZES: Readonly<Record<ShipModuleKind, ModuleSize>> = Object.freeze({
  bridge: { widthM: 8, lengthM: 8 },
  corridor: { widthM: 4, lengthM: 8 },
  quarters: { widthM: 12, lengthM: 8 },
  'life-support': { widthM: 8, lengthM: 8 },
  engineering: { widthM: 12, lengthM: 12 },
  thrusters: { widthM: 12, lengthM: 12 },
  cargo: { widthM: 12, lengthM: 12 },
  hangar: { widthM: 16, lengthM: 20 },
});

const isKind = (value: unknown): value is ShipModuleKind => typeof value === 'string' && value in SHIP_MODULE_SIZES;
const isCraftStyle = (value: unknown): value is DockedCraftStyle => value === 'shuttle' || value === 'interceptor' || value === 'hauler' || value === 'custom';
const finite = (value: unknown, label: string) => {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} must be finite`);
  return value;
};
const positive = (value: unknown, label: string) => {
  const number = finite(value, label);
  if (number <= 0) throw new Error(`${label} must be positive`);
  return number;
};
const overlaps = (a: ShipModule, b: ShipModule) => a.deck === b.deck
  && a.x < b.x + b.widthM && a.x + a.widthM > b.x
  && a.z < b.z + b.lengthM && a.z + a.lengthM > b.z;
const touches = (a: ShipModule, b: ShipModule) => a.deck === b.deck && (
  (a.x + a.widthM === b.x || b.x + b.widthM === a.x)
    && Math.max(a.z, b.z) < Math.min(a.z + a.lengthM, b.z + b.lengthM)
  || (a.z + a.lengthM === b.z || b.z + b.lengthM === a.z)
    && Math.max(a.x, b.x) < Math.min(a.x + a.widthM, b.x + b.widthM));

function assertUniqueConnected(modules: readonly ShipModule[]) {
  if (!modules.length) throw new Error('A ship needs at least one compartment');
  const ids = new Set<string>();
  for (const module of modules) {
    if (!/^[a-z][a-z0-9-]{0,47}$/i.test(module.id) || ids.has(module.id)) throw new Error('Ship module IDs must be unique slugs');
    ids.add(module.id);
    if (!isKind(module.kind) || !Number.isSafeInteger(module.deck) || module.deck < 0 || module.deck > 7) throw new Error(`Invalid module type or deck: ${module.id}`);
    for (const [key, value] of [['x', module.x], ['z', module.z], ['width', module.widthM], ['length', module.lengthM]] as const) {
      if (!Number.isSafeInteger(value) || value % 2 !== 0) throw new Error(`Module ${module.id} ${key} must use the 2 m design grid`);
    }
    positive(module.widthM, `Module ${module.id} width`); positive(module.lengthM, `Module ${module.id} length`);
    if (module.x < 0 || module.z < 0 || module.x + module.widthM > 200 || module.z + module.lengthM > 240) throw new Error(`Module ${module.id} is outside the design envelope`);
  }
  for (let i = 0; i < modules.length; i++) for (let j = i + 1; j < modules.length; j++) {
    if (overlaps(modules[i]!, modules[j]!)) throw new Error(`Ship modules overlap: ${modules[i]!.id} and ${modules[j]!.id}`);
  }
  const decks = new Map<number, ShipModule[]>();
  for (const item of modules) decks.set(item.deck, [...(decks.get(item.deck) ?? []), item]);
  for (const [deck, compartments] of decks) {
    const seen = new Set([compartments[0]!.id]), pending = [compartments[0]!];
    while (pending.length) {
      const current = pending.pop()!;
      for (const other of compartments) if (!seen.has(other.id) && touches(current, other)) { seen.add(other.id); pending.push(other); }
    }
    if (seen.size !== compartments.length) throw new Error(`Every compartment on deck ${deck + 1} must connect to the walkable ship interior on that deck`);
  }
}

const module = (id: string, kind: ShipModuleKind, x: number, z: number, widthM = SHIP_MODULE_SIZES[kind].widthM,
  lengthM = SHIP_MODULE_SIZES[kind].lengthM, deck = 0): ShipModule => ({ id, kind, deck, x, z, widthM, lengthM });

/** Berths keep the established 8 m lane width and 1 m clearance at each end. */
export function shipHangarBerthMetrics(hangar: Pick<ShipModule, 'widthM' | 'lengthM'>): HangarBerthMetrics {
  const slots = Math.min(2, Math.floor(hangar.widthM / 8));
  return { slots, widthM: slots > 0 ? 8 : hangar.widthM, lengthM: Math.max(0, hangar.lengthM - 2) };
}

/** Keep craft below the same 76% of deck height used by the walk-through renderer. */
export function shipHangarHeightLimitM(deckHeightM: number): number {
  return Math.floor(Math.max(0, deckHeightM * 0.76) * 100) / 100;
}

function seedVariant(seed: string, count: number): number {
  let hash = 2166136261;
  for (let index = 0; index < seed.length; index++) hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
  return (hash >>> 0) % count;
}

/** The freighter is a deterministic, connected modular ship with a two-slot internal hangar. */
export function generateFreighterDesign(seed = 'WAYFARER-01'): ShipDesign {
  const cleanSeed = seed.trim() || 'WAYFARER-01';
  const variant = seedVariant(cleanSeed, 3), shift = variant * 2;
  const modules = [
    module('bridge', 'bridge', 20 + shift, 0),
    module('forward-spine', 'corridor', 22 + shift, 8, 4, 8),
    module('crew-deck', 'quarters', 16 + shift, 16),
    module('life-support', 'life-support', 8 + shift, 16),
    module('cargo-deck', 'cargo', 4 + shift, 24),
    module('engineering', 'engineering', 16 + shift, 24),
    module('hangar-airlock', 'corridor', 28 + shift, 24, 4, 8),
    module('vehicle-hangar', 'hangar', 32 + shift, 16),
    module('aft-thrusters', 'thrusters', 32 + shift, 36),
  ];
  if (variant > 0) modules.push(module('aft-cargo', 'cargo', 16 + shift, 36, 12, 12));
  const design: ShipDesign = {
    schemaVersion: 1, template: 'freighter', name: `Wayfarer · ${cleanSeed}`, seed: cleanSeed,
    hullWidthM: 48 + variant * 4, hullLengthM: variant === 0 ? 48 : 56 + (variant - 1) * 8, deckHeightM: 5.6,
    modules,
    dockedCraft: [],
  };
  assertValidShipDesign(design);
  return design;
}

/** A smaller editable hull. Add compartments by placing them against the existing walkable interior. */
export function generateCustomDesign(seed = 'CUSTOM-01'): ShipDesign {
  const cleanSeed = seed.trim() || 'CUSTOM-01';
  const variant = seedVariant(cleanSeed, 2), shift = variant * 2;
  const modules = [
    module('bridge', 'bridge', 20 + shift, 0),
    module('spine-forward', 'corridor', 22 + shift, 8, 4, 8),
    module('crew-deck', 'quarters', 16 + shift, 16),
    module('life-support', 'life-support', 8 + shift, 16),
    module('engineering', 'engineering', 16 + shift, 24),
    module('thrusters', 'thrusters', 16 + shift, 36),
    module('cargo-deck', 'cargo', shift, 24),
  ];
  if (variant === 1) modules.push(module('auxiliary-cargo', 'cargo', 28 + shift, 32));
  const design: ShipDesign = {
    schemaVersion: 1, template: 'custom', name: `Custom ship · ${cleanSeed}`, seed: cleanSeed,
    hullWidthM: 48 + variant * 4, hullLengthM: 64, deckHeightM: 5.6,
    modules,
    dockedCraft: [],
  };
  assertValidShipDesign(design);
  return design;
}

/** Compact, walkable craft plan that fits inside the freighter's authored-craft envelope. */
export function generateCompactCraftDesign(seed = 'MIDGE-01'): ShipDesign {
  const cleanSeed = seed.trim() || 'MIDGE-01';
  const design: ShipDesign = {
    schemaVersion: 1, template: 'custom', name: `Small craft · ${cleanSeed}`, seed: cleanSeed,
    hullWidthM: 4, hullLengthM: 14, deckHeightM: 3.6,
    modules: [
      module('bridge', 'bridge', 0, 0, 4, 4),
      module('life-support', 'life-support', 0, 4, 4, 2),
      module('engineering', 'engineering', 0, 6, 4, 4),
      module('thrusters', 'thrusters', 0, 10, 4, 4),
    ],
    dockedCraft: [],
  };
  assertValidShipDesign(design);
  return design;
}

export function addShipModule(design: ShipDesign, value: ShipModule): ShipDesign {
  const modules = [...design.modules, { ...value }];
  assertUniqueConnected(modules);
  if (modules.some(item => item.kind === 'bridge' && item.id !== 'bridge')) throw new Error('A ship can have only one bridge');
  const next = { ...design, modules, dockedCraft: design.dockedCraft.map(copyDockedCraft),
    ...(design.verticalConnectors ? { verticalConnectors: design.verticalConnectors.map(copyVerticalConnector) } : {}) };
  assertValidShipDesign(next);
  return next;
}

export function removeShipModule(design: ShipDesign, id: string): ShipDesign {
  const selected = design.modules.find(item => item.id === id);
  if (!selected) throw new Error(`Unknown ship module: ${id}`);
  if (design.verticalConnectors?.some(connector => connector.lowerModuleId === id || connector.upperModuleId === id)) {
    throw new Error(`Remove the vertical connector attached to ${id} before removing this compartment`);
  }
  if (selected.kind === 'bridge' || selected.kind === 'engineering' || selected.kind === 'life-support' || selected.kind === 'thrusters') throw new Error(`${selected.kind} is required and cannot be removed`);
  if (selected.kind === 'hangar' && design.dockedCraft.some(craft => craft.bayModuleId === id)) throw new Error('Launch docked craft before removing its hangar');
  const modules = design.modules.filter(item => item.id !== id);
  assertUniqueConnected(modules);
  const next = { ...design, modules, dockedCraft: design.dockedCraft.map(copyDockedCraft),
    ...(design.verticalConnectors ? { verticalConnectors: design.verticalConnectors.map(copyVerticalConnector) } : {}) };
  assertValidShipDesign(next);
  return next;
}

/** Resize only the custom ship's rectangular hull envelope; compartments stay fixed in place. */
export function resizeShipHull(design: ShipDesign, widthM: number, lengthM: number): ShipDesign {
  if (design.template !== 'custom') throw new Error('Only a custom hull can be resized');
  for (const [label, value, maximum] of [['width', widthM, 200], ['length', lengthM, 240]] as const) {
    if (!Number.isSafeInteger(value) || value <= 0 || value % 2 !== 0 || value > maximum) {
      throw new Error(`Custom hull ${label} must be an even whole number of metres within the ${maximum} m design limit`);
    }
  }
  const next = { ...design, hullWidthM: widthM, hullLengthM: lengthM,
    modules: design.modules.map(item => ({ ...item })), dockedCraft: design.dockedCraft.map(copyDockedCraft),
    ...(design.verticalConnectors ? { verticalConnectors: design.verticalConnectors.map(copyVerticalConnector) } : {}) };
  assertValidShipDesign(next);
  return next;
}

export function assertValidShipDesign(value: ShipDesign): void {
  if (!value || value.schemaVersion !== 1 || !['freighter', 'custom'].includes(value.template)) throw new Error('Unsupported ship blueprint version or template');
  if (typeof value.name !== 'string' || value.name.length < 1 || value.name.length > 80 || /[\u0000-\u001f\u007f]/.test(value.name)) throw new Error('Ship name must be 1–80 printable characters');
  if (typeof value.seed !== 'string' || value.seed.length < 1 || value.seed.length > 60 || /[\u0000-\u001f\u007f]/.test(value.seed)) throw new Error('Ship seed must be 1–60 printable characters');
  const width = positive(value.hullWidthM, 'Hull width'), length = positive(value.hullLengthM, 'Hull length'), height = positive(value.deckHeightM, 'Deck height');
  if (width > 200 || length > 240 || height > 20 || !Array.isArray(value.modules) || value.modules.length > 64 || !Array.isArray(value.dockedCraft) || value.dockedCraft.length > 16) throw new Error('Ship blueprint exceeds its bounded dimensions or item counts');
  assertUniqueConnected(value.modules);
  if (value.modules.filter(item => item.kind === 'bridge').length !== 1
    || value.modules.filter(item => item.kind === 'engineering').length !== 1) throw new Error('A ship needs one bridge and one engineering compartment');
  for (const item of value.modules) if (item.x + item.widthM > width || item.z + item.lengthM > length) throw new Error(`Module ${item.id} exceeds the declared hull`);
  const ids = new Set(value.modules.map(item => item.id));
  if (value.verticalConnectors !== undefined && !Array.isArray(value.verticalConnectors)) throw new Error('Vertical connectors must be an array');
  const connectors = value.verticalConnectors ?? [];
  if (connectors.length > 32) throw new Error('Ship blueprint supports at most 32 vertical connectors');
  const connectorIds = new Set<string>(), connectorFootprints: VerticalConnector[] = [];
  for (const connector of connectors) {
    if (!connector || typeof connector.id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/i.test(connector.id)
      || connectorIds.has(connector.id)
      || !Number.isSafeInteger(connector.lowerDeck) || connector.lowerDeck < 0 || connector.lowerDeck > 6
      || connector.upperDeck !== connector.lowerDeck + 1
      || typeof connector.lowerModuleId !== 'string' || typeof connector.upperModuleId !== 'string'
      || !Number.isSafeInteger(connector.x) || connector.x % 2 !== 0
      || !Number.isSafeInteger(connector.z) || connector.z % 2 !== 0
      || connector.widthM !== 2 || connector.lengthM !== 2) {
      throw new Error('Vertical connector identity, adjacent deck pair or 2 m footprint is invalid');
    }
    const lower = value.modules.find(item => item.id === connector.lowerModuleId);
    const upper = value.modules.find(item => item.id === connector.upperModuleId);
    if (!lower || !upper || lower.deck !== connector.lowerDeck || upper.deck !== connector.upperDeck) {
      throw new Error(`Vertical connector ${connector.id} must link named modules on its adjacent decks`);
    }
    const contained = (module: ShipModule) => connector.x >= module.x && connector.z >= module.z
      && connector.x + connector.widthM <= module.x + module.widthM
      && connector.z + connector.lengthM <= module.z + module.lengthM;
    if (!contained(lower) || !contained(upper)) throw new Error(`Vertical connector ${connector.id} is not aligned inside both endpoint compartments`);
    for (const other of connectorFootprints) {
      const sameShaft = other.lowerDeck === connector.lowerDeck && other.upperDeck === connector.upperDeck
        && connector.x < other.x + other.widthM && connector.x + connector.widthM > other.x
        && connector.z < other.z + other.lengthM && connector.z + connector.lengthM > other.z;
      if (sameShaft) throw new Error(`Vertical connector ${connector.id} overlaps ${other.id}`);
    }
    connectorIds.add(connector.id); connectorFootprints.push(connector);
  }
  const craftIds = new Set<string>(), occupied = new Set<string>();
  let carriedBlueprintBytes = 0;
  for (const craft of value.dockedCraft) {
    if (!craft || typeof craft.id !== 'string' || !/^[a-z][a-z0-9-]{0,47}$/i.test(craft.id) || craftIds.has(craft.id)
      || typeof craft.name !== 'string' || !craft.name.trim() || craft.name.length > 80 || !ids.has(craft.bayModuleId)
      || (craft.style !== undefined && !isCraftStyle(craft.style))
      || (craft.style === 'custom' && (!craft.customization || !['none', 'straight', 'swept'].includes(craft.customization.wing)
        || (craft.customization.hullShape !== undefined && !['fuselage', 'delta', 'capsule'].includes(craft.customization.hullShape))
        || !Number.isSafeInteger(craft.customization.engineCount) || craft.customization.engineCount < 1 || craft.customization.engineCount > 4
        || !Number.isSafeInteger(craft.customization.cargoPodCount) || craft.customization.cargoPodCount < 0 || craft.customization.cargoPodCount > 4))
      || (craft.style !== 'custom' && craft.customization !== undefined)
      || value.modules.find(item => item.id === craft.bayModuleId)?.kind !== 'hangar'
      || !Number.isSafeInteger(craft.slot) || craft.slot < 0) throw new Error('Invalid or duplicate docked craft identity/slot');
    craftIds.add(craft.id);
    const key = `${craft.bayModuleId}:${craft.slot}`;
    if (occupied.has(key)) throw new Error('Hangar slot already occupied');
    occupied.add(key);
    for (const [field, number] of [['width', craft.widthM], ['length', craft.lengthM], ['height', craft.heightM], ['mass', craft.massT]] as const) positive(number, `Docked craft ${field}`);
    if (craft.blueprint !== undefined) {
      if (craft.style !== 'custom') throw new Error(`Docked craft ${craft.name} must use the custom style to carry an authored interior`);
      assertValidDockedCraftBlueprint(craft.blueprint, craft);
      carriedBlueprintBytes += new TextEncoder().encode(JSON.stringify(craft.blueprint)).byteLength;
      if (carriedBlueprintBytes > 20 * 1024) throw new Error('Carried custom craft interiors exceed the 20 KiB ship blueprint budget');
    }
    const hangar = value.modules.find(item => item.id === craft.bayModuleId)!;
    const berth = shipHangarBerthMetrics(hangar);
    if (typeof craft.rotated !== 'boolean') throw new Error(`Docked craft ${craft.name} has an invalid berth orientation`);
    const placedWidthM = craft.rotated ? craft.lengthM : craft.widthM;
    const placedLengthM = craft.rotated ? craft.widthM : craft.lengthM;
    const fits = placedWidthM <= shipHangarCraftUsableWidthM(berth) && placedLengthM <= berth.lengthM;
    if (!fits || craft.heightM > shipHangarHeightLimitM(value.deckHeightM) || craft.massT > 100) throw new Error(`Docked craft ${craft.name} exceeds the selected hangar berth's usable dimensions and 1 m crew aisles on both sides, ${shipHangarHeightLimitM(value.deckHeightM).toFixed(2)} m vertical clearance, or 100 t mass limit`);
  }
  for (const hangar of value.modules.filter(item => item.kind === 'hangar')) {
    const maxSlots = shipHangarBerthMetrics(hangar).slots;
    for (const craft of value.dockedCraft.filter(item => item.bayModuleId === hangar.id)) if (craft.slot >= maxSlots) throw new Error(`Docked craft ${craft.name} has no matching hangar slot`);
  }
}

/** Add an aligned elevator footprint at the center of two adjacent deck compartments' overlap. */
export function addVerticalConnector(design: ShipDesign, lowerModuleId: string, upperModuleId: string): ShipDesign {
  assertValidShipDesign(design);
  const lower = design.modules.find(item => item.id === lowerModuleId);
  const upper = design.modules.find(item => item.id === upperModuleId);
  if (!lower || !upper || upper.deck !== lower.deck + 1) throw new Error('Choose compartments on adjacent lower and upper decks');
  const left = Math.max(lower.x, upper.x), right = Math.min(lower.x + lower.widthM, upper.x + upper.widthM);
  const front = Math.max(lower.z, upper.z), back = Math.min(lower.z + lower.lengthM, upper.z + upper.lengthM);
  if (right - left < 2 || back - front < 2) throw new Error('Endpoint compartments need a shared aligned area at least 2 m × 2 m');
  const x = left + Math.floor((right - left - 2) / 4) * 2;
  const z = front + Math.floor((back - front - 2) / 4) * 2;
  const connectors = design.verticalConnectors ?? [];
  const prefix = `elevator-deck-${lower.deck + 1}-${upper.deck + 1}`;
  let suffix = 1;
  while (connectors.some(connector => connector.id === `${prefix}-${suffix}`)) suffix++;
  const connector: VerticalConnector = {
    id: `${prefix}-${suffix}`, lowerDeck: lower.deck, upperDeck: upper.deck,
    lowerModuleId, upperModuleId, x, z, widthM: 2, lengthM: 2,
  };
  const next = { ...design, dockedCraft: design.dockedCraft.map(copyDockedCraft),
    verticalConnectors: [...connectors.map(copyVerticalConnector), connector] };
  assertValidShipDesign(next);
  return next;
}

export function removeVerticalConnector(design: ShipDesign, connectorId: string): ShipDesign {
  if (!design.verticalConnectors?.some(connector => connector.id === connectorId)) throw new Error(`Unknown vertical connector: ${connectorId}`);
  const next = { ...design, dockedCraft: design.dockedCraft.map(copyDockedCraft),
    verticalConnectors: design.verticalConnectors.filter(connector => connector.id !== connectorId).map(copyVerticalConnector) };
  assertValidShipDesign(next);
  return next;
}

export function dockCraft(design: ShipDesign, craft: Omit<DockedCraft, 'bayModuleId' | 'slot' | 'rotated' | 'style'> & { style?: DockedCraftStyle; bayModuleId?: string }): ShipDesign {
  if (design.dockedCraft.some(item => item.id === craft.id)) throw new Error(`Craft is already aboard: ${craft.id}`);
  const hangars = design.modules.filter(item => item.kind === 'hangar' && (!craft.bayModuleId || item.id === craft.bayModuleId));
  if (craft.bayModuleId && !hangars.length) throw new Error(`Unknown ship hangar: ${craft.bayModuleId}`);
  for (const hangar of hangars) {
    const berth = shipHangarBerthMetrics(hangar), maxSlots = berth.slots;
    const free = Array.from({ length: maxSlots }, (_, slot) => slot).find(slot => !design.dockedCraft.some(item => item.bayModuleId === hangar.id && item.slot === slot));
    if (free === undefined) continue;
    const straightFits = craft.widthM <= shipHangarCraftUsableWidthM(berth) && craft.lengthM <= berth.lengthM;
    const rotatedFits = craft.lengthM <= shipHangarCraftUsableWidthM(berth) && craft.widthM <= berth.lengthM;
    if ((!straightFits && !rotatedFits) || craft.heightM > shipHangarHeightLimitM(design.deckHeightM) || craft.massT > 100) continue;
    const rotated = !straightFits;
    const next = { ...design, dockedCraft: [...design.dockedCraft.map(copyDockedCraft), {
      ...craft,
      ...(craft.customization ? { customization: { ...craft.customization } } : {}),
      ...(craft.style && craft.style !== 'shuttle' ? { style: craft.style } : {}),
      bayModuleId: hangar.id, slot: free, rotated,
    }], ...(design.verticalConnectors ? { verticalConnectors: design.verticalConnectors.map(copyVerticalConnector) } : {}) };
    assertValidShipDesign(next);
    return next;
  }
  throw new Error('No free hangar slot can accept this craft within the selected bay’s usable width, 1 m crew aisles on both sides, length, height and mass limits');
}

export function launchCraft(design: ShipDesign, craftId: string): ShipDesign {
  if (!design.dockedCraft.some(craft => craft.id === craftId)) throw new Error(`Craft is not aboard: ${craftId}`);
  const next = { ...design, dockedCraft: design.dockedCraft.filter(craft => craft.id !== craftId).map(copyDockedCraft),
    ...(design.verticalConnectors ? { verticalConnectors: design.verticalConnectors.map(copyVerticalConnector) } : {}) };
  assertValidShipDesign(next);
  return next;
}

/** Allocate a local craft ID that remains unique after importing or restoring a ship. */
export function nextDockedCraftId(design: Pick<ShipDesign, 'dockedCraft'>, currentSequence: number): { id: string; sequence: number } {
  if (!Number.isSafeInteger(currentSequence) || currentSequence < 0) throw new RangeError('Craft ID sequence must be a nonnegative safe integer');
  const used = new Set(design.dockedCraft.map(craft => craft.id));
  let sequence = currentSequence;
  do {
    if (sequence >= Number.MAX_SAFE_INTEGER) throw new RangeError('No safe craft ID remains');
    sequence++;
  } while (used.has(`craft-${sequence}`));
  return { id: `craft-${sequence}`, sequence };
}

export function serializeShipDesign(design: ShipDesign): string {
  assertValidShipDesign(design);
  return `${JSON.stringify(design, null, 2)}\n`;
}

export function parseShipDesign(input: unknown): ShipDesign {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Ship blueprint must be a JSON object');
  const value = input as ShipDesign;
  const clone: ShipDesign = {
    schemaVersion: value.schemaVersion, template: value.template, name: value.name, seed: value.seed,
    hullWidthM: value.hullWidthM, hullLengthM: value.hullLengthM, deckHeightM: value.deckHeightM,
    modules: Array.isArray(value.modules) ? value.modules.map(item => ({ ...item })) : value.modules,
    dockedCraft: Array.isArray(value.dockedCraft) ? value.dockedCraft.map(copyDockedCraft) : value.dockedCraft,
    ...(value.verticalConnectors === undefined ? {} : { verticalConnectors: Array.isArray(value.verticalConnectors)
      ? value.verticalConnectors.map(copyVerticalConnector) : value.verticalConnectors }),
  };
  assertValidShipDesign(clone);
  return clone;
}

/** Keep only a bounded, walkable, single-deck custom ship as a carried-craft interior. */
export function createDockedCraftBlueprint(input: unknown, expandedInterior = false): DockedCraftBlueprint {
  const design = parseShipDesign(input);
  if (design.template !== 'custom') throw new Error('Import a custom ship blueprint for the small craft interior');
  if (design.dockedCraft.length || design.verticalConnectors?.length || design.modules.some(module => module.deck !== 0)) {
    throw new Error('A carried craft interior must be one deck and cannot contain docked craft or vertical connectors');
  }
  if (!design.modules.some(module => module.kind === 'life-support') || !design.modules.some(module => module.kind === 'thrusters')) {
    throw new Error('A carried craft interior needs life support and thrusters');
  }
  if (design.hullWidthM < 4 || design.hullLengthM < 8
    || design.hullWidthM > (expandedInterior ? 36 : 18) || design.hullLengthM > (expandedInterior ? 48 : 18)) {
    throw new Error(expandedInterior
      ? 'An expanded craft interior must be at least 4 × 8 m and no more than 36 × 48 m'
      : 'A carried craft hull must be at least 4 × 8 m and no more than 18 m along either axis');
  }
  if (design.deckHeightM < 2.4 || design.deckHeightM > (expandedInterior ? 12 : 7.7)) {
    throw new Error(`A carried craft interior needs 2.4–${expandedInterior ? '12' : '7.7'} m of clear height`);
  }
  const blueprint: DockedCraftBlueprint = {
    schemaVersion: 1, ...(expandedInterior ? { interiorMode: 'expanded' as const } : {}), name: design.name, seed: design.seed,
    hullWidthM: design.hullWidthM, hullLengthM: design.hullLengthM, deckHeightM: design.deckHeightM,
    modules: design.modules.map(module => ({ ...module })),
  };
  const fitProbe = {
    name: design.name, widthM: design.hullWidthM, lengthM: design.hullLengthM,
    heightM: design.deckHeightM + 0.3,
  } as DockedCraft;
  if (!expandedInterior) assertValidDockedCraftBlueprint(blueprint, fitProbe);
  if (new TextEncoder().encode(JSON.stringify(blueprint)).byteLength > 20 * 1024) {
    throw new Error('Custom craft interior exceeds the 20 KiB carried-blueprint limit');
  }
  return blueprint;
}
