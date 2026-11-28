import type { ShipLayout } from './layout.ts';

const XML_ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
function xml(value: string): string {
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (!(code === 9 || code === 10 || code === 13 || code >= 0x20 && code <= 0xd7ff || code >= 0xe000 && code <= 0xfffd || code >= 0x10000 && code <= 0x10ffff)) throw new Error('Deck plan text contains an invalid XML character');
  }
  return value.replace(/[&<>"']/g, char => XML_ESCAPES[char]!);
}
function finite(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Invalid deck plan geometry: ${label}`);
  return value;
}
function positive(value: number, label: string): number {
  if (finite(value, label) <= 0) throw new Error(`Invalid deck plan dimension: ${label}`);
  return value;
}

/** Pure deterministic layout-only SVG; no simulation, renderer or browser inputs. */
export function serializeDeckPlan(layout: ShipLayout): string {
  if ((layout.version !== 2 && layout.version !== 3 && layout.version !== 4) || !Array.isArray(layout.rooms) || !layout.rooms.length || !Array.isArray(layout.doors)) throw new Error('Unsupported or empty ship layout');
  if ((layout.version === 3 || layout.version === 4) && (layout.rooms.some(room => !Number.isSafeInteger(room.deck) || room.deck !== 0) || layout.crewSpawn.deck !== 0)) {
    throw new Error('Deck-plan SVG export currently supports only explicit Deck 1 layouts');
  }
  if (layout.version === 2 && layout.rooms.some(room => room.deck !== undefined && room.deck !== 0)) {
    throw new Error('Legacy v2 deck-plan SVG cannot represent upper decks');
  }
  xml(layout.seed); positive(layout.width, 'layout width'); positive(layout.length, 'layout length');
  const roomIds = new Set<string>(), doorIds = new Set<string>();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const room of layout.rooms) {
    xml(room.id); xml(room.name);
    if (roomIds.has(room.id)) throw new Error('Duplicate deck plan room ID'); roomIds.add(room.id);
    finite(room.x, 'room x'); finite(room.z, 'room z'); positive(room.width, 'room width'); positive(room.depth, 'room depth');
    minX = Math.min(minX, finite(room.x - room.width / 2, 'room left'));
    maxX = Math.max(maxX, finite(room.x + room.width / 2, 'room right'));
    minZ = Math.min(minZ, finite(room.z - room.depth / 2, 'room bottom'));
    maxZ = Math.max(maxZ, finite(room.z + room.depth / 2, 'room top'));
  }
  for (const door of layout.doors) {
    xml(door.id); xml(door.a); xml(door.b); finite(door.x, 'door x'); finite(door.z, 'door z');
    if (doorIds.has(door.id) || !roomIds.has(door.a) || !roomIds.has(door.b) || !['x', 'z'].includes(door.axis)) throw new Error('Invalid deck plan door identity, connection or axis');
    doorIds.add(door.id);
    minX = Math.min(minX, door.x - 0.5); maxX = Math.max(maxX, door.x + 0.5);
    minZ = Math.min(minZ, door.z - 0.5); maxZ = Math.max(maxZ, door.z + 0.5);
  }
  const spawn = layout.crewSpawn;
  xml(spawn.roomId); finite(spawn.x, 'spawn x'); finite(spawn.z, 'spawn z');
  if (!roomIds.has(spawn.roomId)) throw new Error('Invalid deck plan crew spawn room');
  minX = Math.min(minX, spawn.x - 0.5); maxX = Math.max(maxX, spawn.x + 0.5);
  minZ = Math.min(minZ, spawn.z - 0.5); maxZ = Math.max(maxZ, spawn.z + 0.5);
  const left = finite(minX - 2, 'view left'), top = finite(-maxZ - 5, 'view top');
  const width = positive(maxX - minX + 4, 'view width'), height = positive(maxZ - minZ + 10, 'view height');
  const text = (x: number, y: number, content: string, extra = '') => `<text x="${finite(x, 'text x')}" y="${finite(y, 'text y')}" ${extra}>${xml(content)}</text>`;
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}" role="img" aria-labelledby="title description">`,
    `<title id="title">${xml(`Layout-only deck plan · ${layout.seed}`)}</title>`,
    '<desc id="description">Top-down metric layout. +X right; +Z up. Rooms use supplied centers and dimensions. Door markers show centers and wall orientation; symbol widths are schematic, not collision apertures. Crew spawn is the layout start, not current crew position. No current door commands, hazards, routes, collision geometry or Blender artwork.</desc>',
    `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#101d27"/>`,
    '<g fill="#e8f4fa" font-family="sans-serif" font-size="0.42">',
    text(minX, -maxZ - 3.8, 'LAYOUT ONLY · +X right / +Z up · metres', 'font-size="0.65"'),
    text(minX, -maxZ - 2.8, `Seed: ${layout.seed}`),
    text(minX, -maxZ - 2, `Declared deck: ${layout.width.toFixed(2)} m wide × ${layout.length.toFixed(2)} m long`),
  ];
  for (const room of layout.rooms) {
    lines.push(`<rect x="${room.x - room.width / 2}" y="${-(room.z + room.depth / 2)}" width="${room.width}" height="${room.depth}" fill="#28475a" stroke="#b8d7e7" stroke-width="0.08"/>`,
      text(room.x, -room.z - 0.7, `${room.id} · ${room.name}`, 'text-anchor="middle"'),
      text(room.x, -room.z - 0.1, `${room.width.toFixed(2)} × ${room.depth.toFixed(2)} m`, 'text-anchor="middle"'));
  }
  for (const door of layout.doors) {
    // axis is the crossing direction: an X crossing opens a Z-oriented wall.
    const dx = door.axis === 'z' ? 0.5 : 0, dz = door.axis === 'x' ? 0.5 : 0;
    const coords = `x1="${door.x - dx}" y1="${-(door.z - dz)}" x2="${door.x + dx}" y2="${-(door.z + dz)}"`;
    lines.push(`<g><title>${xml(`${door.id}: ${door.a} ↔ ${door.b}; crossing axis ${door.axis.toUpperCase()}`)}</title><line ${coords} stroke="#101d27" stroke-width="0.24"/><line ${coords} stroke="#ffcf72" stroke-width="0.12" stroke-dasharray="0.15 0.1"/></g>`);
  }
  lines.push(`<circle cx="${spawn.x}" cy="${-spawn.z}" r="0.18" fill="#85f2b5"/>`,
    text(spawn.x, -spawn.z + 0.7, `Crew spawn · ${spawn.roomId}`, 'text-anchor="middle" fill="#85f2b5"'),
    text(minX, -minZ + 1.5, 'Room dimensions rounded to 0.01 m; drawing uses supplied geometry.'),
    text(minX, -minZ + 2.3, 'Gold dashed symbols: door centers / wall direction; size is schematic.'),
    text(minX, -minZ + 3.1, 'No live door commands, hazards, routes, collision geometry or Blender art.'),
    '</g>', '</svg>', '');
  return lines.join('\n');
}
