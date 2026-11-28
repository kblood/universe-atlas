import { galaxies, sector, refByAddress, type SystemRef, type Galaxy } from './catalog.ts';
import { normalizeUniverseSeed } from './universe-seed.ts';
import { ALTERNATE_FUTURE_SCENARIOS } from './future-scenario.ts';

export type Lever = 'coordinates' | 'lock' | 'dematerialize';
const MAX_GALAXIES = 8, MAX_SECTORS = 8;

/** Advance a persisted transit identity without ever wrapping to a prior trip. */
export function nextTransitTripNumber(previous: number): number {
  if (!Number.isSafeInteger(previous) || previous < 0)
    throw new RangeError('Temporal transit trip counter must be a non-negative safe integer');
  if (previous === Number.MAX_SAFE_INTEGER)
    throw new RangeError('Temporal transit trip counter exhausted for this seed');
  return previous + 1;
}

/** Return destinations must stay inside an alternate fate encoded by their origin. */
export function transitReturnDateWithinScenario(dateNs: bigint, originFate: string | null): boolean {
  const scenario = originFate === 'big-crunch' || originFate === 'big-rip'
    ? ALTERNATE_FUTURE_SCENARIOS[originFate] : undefined;
  return !scenario || dateNs <= scenario.endDateNs;
}
/** Distinguish an absent browser-history draft from one that failed validation. */
export function transitDraftRestoreStatus(
  historyState: unknown, stateKey: string, restoredDraft: unknown,
): 'absent'|'restored'|'rejected' {
  if (!historyState || typeof historyState !== 'object' || !Object.hasOwn(historyState, stateKey)) return 'absent';
  return restoredDraft === undefined ? 'rejected' : 'restored';
}

export class LeverSequence {
  private step = 0;
  private readonly order: Lever[] = ['coordinates', 'lock', 'dematerialize'];
  get expected(): Lever { return this.order[this.step]; }
  pull(lever: Lever): boolean {
    const order = this.order;
    if (lever !== order[this.step]) { this.step = lever === order[0] ? 1 : 0; return false; }
    this.step++;
    if (this.step === order.length) { this.step = 0; return true; }
    return false;
  }
  reset() { this.step = 0; }
}

function hash(value: string) {
  let h = 2166136261;
  // Hash every UTF-16 code unit, including both halves of supplementary characters.
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}

/** Bounded deterministic scan of actual generated galaxy sectors; empty catalogs return null. */
export function chooseDestination(seed: string, maxGalaxies = MAX_GALAXIES, maxSectors = MAX_SECTORS, selectionSeed = normalizeUniverseSeed(seed)): { galaxy: Galaxy; ref: SystemRef } | null {
  if (!Number.isInteger(maxGalaxies) || maxGalaxies < 0 || !Number.isInteger(maxSectors) || maxSectors < 0) return null;
  const galaxyLimit = Math.min(maxGalaxies, MAX_GALAXIES), sectorLimit = Math.min(maxSectors, MAX_SECTORS);
  if (!galaxyLimit || !sectorLimit) return null;
  const allGalaxies = galaxies(normalizeUniverseSeed(seed));
  if (!allGalaxies.length) return null;
  const firstGalaxy = hash(`${selectionSeed}/galaxy`) % allGalaxies.length;
  const candidates: { galaxy: Galaxy; ref: SystemRef }[] = [];
  for (let g = 0; g < galaxyLimit; g++) {
    const galaxy = allGalaxies[(firstGalaxy + g) % allGalaxies.length];
    const firstSector = hash(`${selectionSeed}/${galaxy.id}/sector`) % 64;
    for (let i = 0; i < sectorLimit; i++) {
      const sectorIndex = (firstSector + i) % 64;
      const coords: [number, number, number] = [sectorIndex % 8, Math.floor(sectorIndex / 8), 0];
      for (const ref of sector(galaxy, coords, 96).refs) {
        const valid = refByAddress(galaxy, ref.id);
        if (valid) candidates.push({ galaxy, ref: valid });
      }
    }
  }
  if (!candidates.length) return null;
  // The universe seed defines generated objects; selectionSeed varies the trip.
  return candidates[hash(`${selectionSeed}/destination`) % candidates.length];
}

export function destinationHref(seed: string, destination: { galaxy: Galaxy; ref: SystemRef }, page = './index.html'): string {
  const params = new URLSearchParams({ seed: normalizeUniverseSeed(seed), g: destination.galaxy.id, system: destination.ref.id });
  return `${page}?${params}`;
}
