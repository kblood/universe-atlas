import { galaxies, sector, refByAddress, system, type SystemRef } from './catalog.ts';
import { profileFromPhysicalProperties } from './biosphere-model.ts';
import { normalizeUniverseSeed } from './universe-seed.ts';
import { writeTimeToUrl } from './time-nav.ts';
import type { Ns } from './world-time.ts';

/**
 * TARDIS random travel: pure, DOM-free destination logic.
 *
 * A trip draws its destination from hash(seed, tripNumber). The same seed and
 * trip number always give the same place; there is no Math.random and no clock.
 */

export type HelpTier = 'civ-settlement' | 'biosphere' | 'mapped';
export const HELP_TIER_ORDER: readonly HelpTier[] = ['civ-settlement', 'biosphere', 'mapped'];

export type TardisCandidate = {
  galaxyId: string;
  systemId: string;
  name: string;
  /** Present for real catalogue candidates; used by the default biosphere check. */
  ref?: SystemRef;
};

/** Anything that can answer "does this system have a planet with life data?". */
export type BiosphereCheck = (candidate: TardisCandidate) => string | null;

export type TardisPick = {
  candidate: TardisCandidate;
  tier: HelpTier;
  trip: number;
  reason: string;
};

const MAX_GALAXIES = 8, MAX_SECTORS = 8;

export function tardisHash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}

export function validTripNumber(trip: number): boolean {
  return Number.isSafeInteger(trip) && trip >= 1;
}

/** Next per-seed trip number. Same rule as the Time Machine Lab's transit
 * counter, kept local so the TARDIS page does not depend on that lab. */
export function nextTardisTripNumber(previous: number): number {
  if (!Number.isSafeInteger(previous) || previous < 0)
    throw new RangeError('TARDIS trip counter must be a non-negative safe integer');
  if (previous === Number.MAX_SAFE_INTEGER)
    throw new RangeError('TARDIS trip counter exhausted for this seed');
  return previous + 1;
}

/** Deterministic per-candidate draw key for one trip; lowest key wins within a tier. */
export function tripDrawKey(seed: string, trip: number, candidate: TardisCandidate): number {
  return tardisHash(`${normalizeUniverseSeed(seed)}/tardis/${trip}/${candidate.galaxyId}/${candidate.systemId}`);
}

function drawOrder(seed: string, trip: number, candidates: readonly TardisCandidate[]): TardisCandidate[] {
  return candidates
    .map(candidate => ({ candidate, key: tripDrawKey(seed, trip, candidate) }))
    .sort((a, b) => a.key - b.key
      || (a.candidate.galaxyId < b.candidate.galaxyId ? -1 : a.candidate.galaxyId > b.candidate.galaxyId ? 1 : 0)
      || (a.candidate.systemId < b.candidate.systemId ? -1 : a.candidate.systemId > b.candidate.systemId ? 1 : 0))
    .map(item => item.candidate);
}

export function civKey(galaxyId: string, systemId: string): string {
  return `${galaxyId}\u0000${systemId}`;
}

/**
 * Help priority: (a) a system with an imported Civ settlement, (b) a system
 * with a planet that has biosphere data, (c) any mapped system. The winner is
 * the lowest hash(seed, trip, system) inside the best non-empty tier.
 *
 * `civSystems` is the set of civKey(galaxyId, systemId) values for systems with
 * an imported Civ settlement; omit it (or pass an empty set) when no Civ bundle
 * is readable. `biosphereOf` returns the name of a living planet or null; it is
 * evaluated lazily and only until the first hit.
 */
export function pickTardisTarget(
  seed: string,
  trip: number,
  candidates: readonly TardisCandidate[],
  options: { civSystems?: ReadonlySet<string>; biosphereOf?: BiosphereCheck } = {},
): TardisPick | null {
  if (!validTripNumber(trip)) throw new RangeError('TARDIS trip number must be a safe integer of at least 1');
  if (!candidates.length) return null;
  const ordered = drawOrder(seed, trip, candidates);
  const civ = options.civSystems;
  if (civ && civ.size) {
    const hit = ordered.find(c => civ.has(civKey(c.galaxyId, c.systemId)));
    if (hit) return { candidate: hit, tier: 'civ-settlement', trip, reason: `${hit.name} holds an imported Civ settlement, the highest help priority.` };
  }
  if (options.biosphereOf) {
    for (const c of ordered) {
      const planet = options.biosphereOf(c);
      if (planet) return { candidate: c, tier: 'biosphere', trip, reason: `${c.name} has a planet with biosphere data (${planet}).${civ && civ.size ? ' No mapped system here has an imported Civ settlement.' : ' No Civ settlement data was available, so biosphere worlds were preferred.'}` };
    }
  }
  const first = ordered[0];
  return { candidate: first, tier: 'mapped', trip, reason: `${first.name} is a mapped system. No Civ settlement or biosphere world was available, so any mapped system was drawn.` };
}

/** Name of the first planet whose derived profile is not airless, or null. */
export function catalogueBiospherePlanet(candidate: TardisCandidate): string | null {
  if (!candidate.ref) return null;
  const sys = system(candidate.ref);
  for (const planet of sys.planets) {
    if (profileFromPhysicalProperties(planet, 'main-sequence') !== 'airless') return planet.name;
  }
  return null;
}

const poolCache = new Map<string, TardisCandidate[]>();
/** Bounded, seed-determined pool of mapped systems (independent of the trip number). */
export function tardisCandidates(seed: string, maxGalaxies = MAX_GALAXIES, maxSectors = MAX_SECTORS): TardisCandidate[] {
  const universe = normalizeUniverseSeed(seed);
  const galaxyLimit = Math.min(maxGalaxies, MAX_GALAXIES), sectorLimit = Math.min(maxSectors, MAX_SECTORS);
  if (!universe || galaxyLimit < 1 || sectorLimit < 1) return [];
  const cacheKey = `${universe}/${galaxyLimit}/${sectorLimit}`;
  const cached = poolCache.get(cacheKey);
  if (cached) return cached;
  const all = galaxies(universe);
  const pool: TardisCandidate[] = [];
  if (all.length) {
    const firstGalaxy = tardisHash(`${universe}/tardis/galaxy`) % all.length;
    const seen = new Set<string>();
    for (let g = 0; g < Math.min(galaxyLimit, all.length); g++) {
      const galaxy = all[(firstGalaxy + g) % all.length];
      const firstSector = tardisHash(`${universe}/tardis/${galaxy.id}/sector`) % 64;
      for (let i = 0; i < sectorLimit; i++) {
        const index = (firstSector + i) % 64;
        const coords: [number, number, number] = [index % 8, Math.floor(index / 8), 0];
        for (const ref of sector(galaxy, coords, 96).refs) {
          const valid = refByAddress(galaxy, ref.id);
          const key = civKey(galaxy.id, ref.id);
          if (valid && !seen.has(key)) { seen.add(key); pool.push({ galaxyId: galaxy.id, systemId: valid.id, name: valid.name, ref: valid }); }
        }
      }
    }
  }
  poolCache.set(cacheKey, pool);
  return pool;
}

/** Same URL shape as the existing transit: seed, g, system, plus date (and version keys) when given. */
export function tardisDestinationHref(seed: string, candidate: Pick<TardisCandidate, 'galaxyId' | 'systemId'>, dateNs?: Ns, page = './index.html'): string {
  const params = new URLSearchParams({ seed: normalizeUniverseSeed(seed), g: candidate.galaxyId, system: candidate.systemId });
  if (dateNs !== undefined) writeTimeToUrl(params, dateNs);
  return `${page}?${params}`;
}

/** Convenience for the page: pool plus catalogue biosphere check. */
export function drawTardisTrip(seed: string, trip: number, civSystems?: ReadonlySet<string>): TardisPick | null {
  return pickTardisTarget(seed, trip, tardisCandidates(seed), { civSystems, biosphereOf: catalogueBiospherePlanet });
}
