/** Sampled physical evidence for a future authored Civilization Lab conversion.
 * This exports Atlas's procedural scenario, not a compiled civil environment
 * or history. Site climate is catalogue-conditioned even at a dated query. */
import {AU, VERSION as CATALOG_VERSION, type Body, type StarSystem, type V3} from './catalog.ts';
import {ADDRESS_VERSION, formatAddress, parseAddress, type BodyAddress, type WorldVersions} from './address.ts';
import {TIME_VERSION, UNIVERSE_END_NS, CATALOGUE_EPOCH_NS} from './world-time.ts';
import {COSMOLOGY_VERSION} from './cosmology.ts';
import {HISTORY_VERSION} from './world-history.ts';
import {GALAXY_HISTORY_VERSION} from './galaxy-history.ts';
import {BIOSPHERE_VERSION} from './biosphere-model.ts';
import {starLifecycle, planetLifecycle, type ParentPlanetContext} from './stellar-evolution.ts';
import {BIOSPHERE_QUERY_VERSION, SURFACE_VERSION, planetSnapshotAt} from './world-surface.ts';
import {PLACE_VERSIONS, placeAt} from './place-query.ts';

export const CIVILIZATION_ENVIRONMENT_EVIDENCE_VERSION = 'atlas-civilization-environment-evidence-1';

/** Current world-model identity shared by evidence export and panel review. */
export function civilizationWorldVersions():WorldVersions {
  return {time:TIME_VERSION,space:ADDRESS_VERSION,cosmology:COSMOLOGY_VERSION,
    catalog:CATALOG_VERSION,history:HISTORY_VERSION,surface:SURFACE_VERSION,
    terrain:PLACE_VERSIONS.terrain,biosphere:BIOSPHERE_VERSION,galaxyHistory:GALAXY_HISTORY_VERSION};
}

export type CivilizationEvidenceSite = {id:string; direction:readonly [number, number, number]};
export type CivilizationEnvironmentEvidenceInput = {
  universeSeed:string;
  /** Already resolved by the caller; no duplicate Body argument is accepted. */
  sys:StarSystem;
  bodyAddress:string|BodyAddress;
  datesNs:readonly bigint[];
  sites:readonly CivilizationEvidenceSite[];
};

type JsonSafe<T> = T extends bigint ? string :
  T extends readonly (infer U)[] ? JsonSafe<U>[] :
  T extends object ? {[K in keyof T]:JsonSafe<T[K]>} : T;

/** Copy evidence without retaining mutable model/cache objects. Reject invalid
 * numeric evidence instead of letting JSON.stringify silently replace it. */
function jsonSafeCopy<T>(value:T):JsonSafe<T> {
  const copy = (item:unknown):unknown => {
    if (typeof item === 'bigint') return item.toString();
    if (typeof item === 'number' && !Number.isFinite(item)) throw new Error('Non-finite physical evidence');
    if (item === null || typeof item === 'string' || typeof item === 'boolean' || typeof item === 'number') return item;
    if (Array.isArray(item)) return item.map(copy);
    if (item && typeof item === 'object') return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, copy(entry)]));
    throw new Error('Unsupported physical evidence value');
  };
  return copy(value) as JsonSafe<T>;
}

function canonicalBody(value:string|BodyAddress):BodyAddress {
  const text = typeof value === 'string' ? value : formatAddress(value);
  const parsed = parseAddress(text);
  if (!parsed || !('slot' in parsed) || formatAddress(parsed) !== text ||
    !/^planet\/(0|[1-9]\d*)(?:\/moon\/(0|[1-9]\d*))?$/.test(parsed.slot)) {
    throw new TypeError('Environment evidence requires a canonical planet or moon address');
  }
  // sectorCell is derived from genCell and is omitted from the string. Do not
  // allow an object to carry a contradictory, silently ignored sector.
  if (typeof value !== 'string' && (!Array.isArray(value.sectorCell) || value.sectorCell.length !== 3 ||
    ![0, 1, 2].every(axis => value.sectorCell[axis] === parsed.sectorCell[axis]))) {
    throw new TypeError('Environment evidence address has a noncanonical sectorCell');
  }
  return parsed;
}

function normalizedSites(sites:readonly CivilizationEvidenceSite[]) {
  if (!Array.isArray(sites) || sites.length < 1 || sites.length > 32) throw new RangeError('Evidence requires 1..32 named sites');
  const ids = new Set<string>();
  return Array.from(sites, (site:CivilizationEvidenceSite) => {
    if (!site || typeof site.id !== 'string' || !site.id.trim() || ids.has(site.id)) throw new TypeError('Evidence site IDs must be nonempty and unique');
    ids.add(site.id);
    const direction = site.direction;
    if (!Array.isArray(direction) || direction.length !== 3 ||
      ![0, 1, 2].every(axis => typeof direction[axis] === 'number' && Number.isFinite(direction[axis]))) {
      throw new TypeError('Evidence site directions require three finite coordinates');
    }
    const scale = Math.max(...direction.map(Math.abs));
    if (scale === 0) throw new RangeError('Evidence site direction must be nonzero');
    // Scaling first handles both subnormal and very large finite coordinates.
    const scaled:V3 = [direction[0] / scale, direction[1] / scale, direction[2] / scale];
    const length = Math.hypot(...scaled);
    return {id:site.id, direction:scaled.map(coordinate => coordinate / length) as V3};
  });
}

/** Export only the requested instants and named points, never coverage between
 * them. The caller owns the provenance of the supplied resolved system. */
export function exportCivilizationEnvironment(input:CivilizationEnvironmentEvidenceInput) {
  const {universeSeed, sys, datesNs} = input;
  if (typeof universeSeed !== 'string' || !universeSeed.trim()) throw new TypeError('Evidence requires a universe seed');
  if (!Array.isArray(datesNs) || datesNs.length < 1 || datesNs.length > 32) throw new RangeError('Evidence requires 1..32 dates');
  for (let index = 0; index < datesNs.length; index++) {
    const date = datesNs[index];
    if (typeof date !== 'bigint' || date < 0n || date > UNIVERSE_END_NS || (index > 0 && date <= datesNs[index - 1])) {
      throw new RangeError('Evidence dates must be strictly ascending BigInts within [0, UNIVERSE_END_NS]');
    }
  }
  const sites = normalizedSites(input.sites);
  if (datesNs.length * sites.length > 256) throw new RangeError('Evidence permits at most 256 date/site queries');
  if (sys.id !== sys.ref.id) throw new TypeError('Evidence system identity disagrees with its reference');
  const systemAddress = parseAddress(sys.ref.id);
  if (!systemAddress || !('systemOrdinal' in systemAddress) || 'slot' in systemAddress || formatAddress(systemAddress) !== sys.ref.id) {
    throw new TypeError('Evidence requires a canonical resolved system address');
  }
  const address = canonicalBody(input.bodyAddress);
  const bodyId = formatAddress(address);
  if (bodyId !== `${sys.ref.id}/${address.slot}`) throw new TypeError('Evidence body belongs to a different system');
  const bodies = [...sys.stars, ...sys.planets, ...sys.moons];
  const uniqueBody = (id:string):Body => {
    const matches = bodies.filter(body => body.id === id);
    if (matches.length !== 1) throw new Error(`Evidence requires exactly one resolved body for ${id}`);
    return matches[0];
  };
  const body = uniqueBody(bodyId);
  const moon = address.slot.includes('/moon/');
  if (body.kind !== (moon ? 'moon' : 'planet') || !(moon ? sys.moons : sys.planets).includes(body)) {
    throw new TypeError('Evidence body kind or system membership disagrees with its address');
  }
  // placeAt uses the first system star; retain that same host convention.
  const host = sys.stars[0];
  const hostAddress = host && parseAddress(host.id);
  if (!host || host.kind !== 'star' || !hostAddress || !('slot' in hostAddress) ||
    !/^star\/(0|[1-9]\d*)$/.test(hostAddress.slot) || formatAddress(hostAddress) !== host.id ||
    host.id !== `${sys.ref.id}/${hostAddress.slot}` || uniqueBody(host.id) !== host) {
    throw new TypeError('Evidence requires a unique canonical primary star');
  }
  const star = starLifecycle(universeSeed, hostAddress, host);
  let parent:Body|undefined;
  let parentContext:ParentPlanetContext|undefined;
  if (moon) {
    const parentId = `${sys.ref.id}/${address.slot.split('/moon/')[0]}`;
    parent = uniqueBody(parentId);
    if (body.parentId !== parentId || parent.kind !== 'planet' || !sys.planets.includes(parent) ||
      !parent.orbit || !(parent.orbit.a > 0) || !Number.isFinite(parent.orbit.a)) {
      throw new TypeError('Evidence moon requires its uniquely resolved canonical parent planet and stellar orbit');
    }
    parentContext = {starOrbitAu:parent.orbit.a / AU,
      lifecycle:planetLifecycle(universeSeed, {...address, slot:address.slot.split('/moon/')[0]}, parent, star)};
  }
  const planet = planetLifecycle(universeSeed, address, body, star, parentContext);
  const worldVersions=civilizationWorldVersions();
  return jsonSafeCopy({
    version:CIVILIZATION_ENVIRONMENT_EVIDENCE_VERSION,
    fidelity:'procedural scenario' as const,
    coverage:'sampled-points-and-instants' as const,
    universeSeed, bodyAddress:bodyId, systemAddress:sys.ref.id,
    resolvedSource:{systemSeed:sys.ref.seed, systemVersion:sys.version, bodySeed:body.seed, hostBodyId:host.id, parentBodyId:parent?.id ?? null},
    versions:{exporter:CIVILIZATION_ENVIRONMENT_EVIDENCE_VERSION, ...worldVersions,
      // stellar-evolution exposes no independent version; world-history owns
      // the versioned lifecycle aggregation used by Atlas's query contract.
      lifecycle:HISTORY_VERSION, biosphereQuery:BIOSPHERE_QUERY_VERSION, place:{...PLACE_VERSIONS}},
    catalogueReference:{dateNs:CATALOGUE_EPOCH_NS, bodyType:body.type, massKg:body.massKg,
      radiusM:body.radiusM, temperatureK:body.temperatureK, waterInventory:body.water},
    lifecycle:{host:star, body:planet, parent:parentContext?.lifecycle ?? null},
    sites,
    unsupportedCivilizationInputs:[
      'Kbase', 'resources', 'domesticables', 'civilization-regions-and-adjacency',
      'routes-and-transport', 'oxic-anoxic-chemistry', 'environment-epochs-and-complete-coverage',
      'domain-binding-and-origin', 'development-era-and-population',
    ],
    samples:datesNs.map((dateNs:bigint) => {
      const snapshot = planetSnapshotAt(universeSeed, bodyId, body, planet, star, dateNs, worldVersions, parent);
      const biosphere = snapshot.biosphere();
      return {dateNs, state:snapshot.state, environment:snapshot.environment, ocean:snapshot.ocean,
        biosphere:{version:biosphere.version, stage:biosphere.stage, surfaceAvailable:biosphere.surfaceAvailable},
        sites:sites.map(site => {
          const place = placeAt({sys, body, t:dateNs}, site.direction, 'S4');
          if (!place.exists) return {siteId:site.id, place};
          const {climate, ...physicalPlace} = place;
          return {siteId:site.id, place:{...physicalPlace, catalogueClimate:climate}};
        })};
    }),
  });
}

export type CivilizationEnvironmentEvidence = ReturnType<typeof exportCivilizationEnvironment>;
