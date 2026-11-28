// Hand-off of "which systems hold an imported Civ settlement" from the Atlas page
// to the TARDIS page. Imported Civ observations live only in memory on the Atlas
// page, so a small per-seed summary of system keys is mirrored into localStorage.
// Every storage access is optional: blocked or private storage means "no Civ data".
import { formatAddress, parseAddress } from './address.ts';
import { civKey } from './tardis.ts';

export const CIV_SUMMARY_VERSION = 1;
export const CIV_SUMMARY_MAX_SYSTEMS = 4096;
export const CIV_SUMMARY_PREFIX = 'atlas-tardis-civ:';

export type CivSummary = { version: 1; seed: string; systems: string[]; updatedAt: string };
export type CivRead = { systems: Set<string>; problem?: string };

const KEY_RE = /^G\d{1,6}\u0000G\d{1,6}\/C-?\d{1,9},-?\d{1,9},-?\d{1,9}\/\d{1,9}$/;
export const isCivKey = (value: unknown): value is string => typeof value === 'string' && value.length <= 80 && KEY_RE.test(value);
export const civSummaryStorageKey = (seed: string) => `${CIV_SUMMARY_PREFIX}${seed}`;

/**
 * The TARDIS key for the system that contains a body address, or null. Only the
 * default cluster/group is mapped by the TARDIS pool (galaxy ids without a U/K prefix).
 */
export function civKeyFromBodyAddress(bodyAddress: string): string | null {
  const parsed = parseAddress(bodyAddress);
  if (!parsed || !('slot' in parsed) || formatAddress(parsed) !== bodyAddress) return null;
  if (parsed.clusterCell.some(v => v !== 0n) || parsed.groupCell.some(v => v !== 0n)) return null;
  const galaxyId = `G${String(parsed.galaxyOrdinal + 1).padStart(3, '0')}`;
  const key = civKey(galaxyId, `${galaxyId}/C${parsed.genCell.join(',')}/${parsed.systemOrdinal}`);
  return isCivKey(key) ? key : null;
}

/** Registry keys are JSON `[universeSeed, bodyAddress]`. Returns the system keys of one seed, sorted, deduplicated and capped. */
export function buildCivSummary(seed: string, registryKeys: Iterable<string>, now: Date = new Date()): CivSummary {
  const systems = new Set<string>();
  for (const raw of registryKeys) {
    let parts: unknown;
    try { parts = JSON.parse(raw); } catch { continue; }
    if (!Array.isArray(parts) || parts.length !== 2 || parts[0] !== seed || typeof parts[1] !== 'string') continue;
    const key = civKeyFromBodyAddress(parts[1]);
    if (key) systems.add(key);
  }
  return { version: CIV_SUMMARY_VERSION, seed, systems: [...systems].sort().slice(0, CIV_SUMMARY_MAX_SYSTEMS), updatedAt: now.toISOString() };
}

export function parseCivSummary(raw: string | null, seed: string): CivRead {
  if (raw === null) return { systems: new Set() };
  const bad = (problem: string): CivRead => ({ systems: new Set(), problem });
  if (raw.length > 1_000_000) return bad('stored Civ summary is too large');
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return bad('stored Civ summary is not valid JSON'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return bad('stored Civ summary is not an object');
  const v = value as Record<string, unknown>;
  if (v.version !== CIV_SUMMARY_VERSION) return bad('stored Civ summary has an unknown version');
  if (v.seed !== seed) return bad('stored Civ summary belongs to a different seed');
  if (typeof v.updatedAt !== 'string') return bad('stored Civ summary has no timestamp');
  if (!Array.isArray(v.systems) || v.systems.length > CIV_SUMMARY_MAX_SYSTEMS) return bad('stored Civ summary has an invalid or oversized system list');
  if (!v.systems.every(isCivKey)) return bad('stored Civ summary contains a malformed system key');
  return { systems: new Set(v.systems as string[]) };
}

export function readCivSystems(seed: string, storage?: Pick<Storage, 'getItem'>): CivRead {
  try {
    return parseCivSummary((storage ?? localStorage).getItem(civSummaryStorageKey(seed)), seed);
  } catch { return { systems: new Set(), problem: 'browser storage is not readable' }; }
}

export function writeCivSummary(summary: CivSummary, storage?: Pick<Storage, 'setItem' | 'removeItem'>): void {
  try {
    const s = storage ?? localStorage;
    if (summary.systems.length) s.setItem(civSummaryStorageKey(summary.seed), JSON.stringify(summary));
    else s.removeItem(civSummaryStorageKey(summary.seed));
  } catch { /* Storage is optional. */ }
}

/** The Atlas starts with an empty registry, so summaries from an earlier page life are stale. */
export function purgeCivSummaries(storage?: Pick<Storage, 'key' | 'length' | 'removeItem'>): void {
  try {
    const s = storage ?? localStorage;
    const stale: string[] = [];
    for (let i = 0; i < s.length; i++) { const k = s.key(i); if (k?.startsWith(CIV_SUMMARY_PREFIX)) stale.push(k); }
    for (const k of stale) s.removeItem(k);
  } catch { /* Storage is optional. */ }
}

/**
 * Drop-in Map that mirrors the system summary into storage after each change.
 * Keys must be the panel's `JSON.stringify([universeSeed, bodyAddress])`.
 */
export class CivRegistryMirrorMap<V> extends Map<string, V> {
  private mirrored = new Set<string>();
  constructor() { super(); purgeCivSummaries(); }
  private mirror(): void {
    const seeds = new Set<string>();
    for (const raw of this.keys()) {
      try { const parts = JSON.parse(raw); if (Array.isArray(parts) && typeof parts[0] === 'string') seeds.add(parts[0]); } catch { /* skip */ }
    }
    for (const seed of this.mirrored) if (!seeds.has(seed)) writeCivSummary(buildCivSummary(seed, []));
    for (const seed of seeds) { const summary = buildCivSummary(seed, this.keys()); writeCivSummary(summary); }
    this.mirrored = seeds;
  }
  override set(key: string, value: V): this { super.set(key, value); this.mirror(); return this; }
  override delete(key: string): boolean { const had = super.delete(key); if (had) this.mirror(); return had; }
  override clear(): void { super.clear(); this.mirror(); }
}
