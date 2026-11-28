/** Bounded catalogue search, ordered by supplied galaxy refs then planet order.
 * Uses dated biosphere gates only: no terrain, landing, census or renderer scan.
 * Counts describe living species histories, not a guaranteed animal at a landing.
 */
import {refByAddress, system, type Galaxy, type SystemRef} from './catalog.ts';
import {formatAddress, parseAddress, type SystemAddress, type WorldVersions} from './address.ts';
import {starLifecycle, starStateAt} from './stellar-evolution.ts';
import {biosphereStateAt} from './world-surface.ts';
import {UNIVERSE_END_NS} from './world-time.ts';
import {forestBodyEligible} from './surface-biomes.ts';

export const ANIMAL_WORLD_MAX_SYSTEMS = 512;
export const ANIMAL_WORLD_MAX_RESULTS = 5;
export type AnimalWorld = {
  id: string; name: string; systemId: string; systemName: string;
  animalSpeciesCount: number; plantSpeciesCount: number; forestPossible:boolean; stage: 'complex';
};
export type AnimalWorldCursor = {systemIndex:number;planetIndex:number};
export type AnimalWorldSearchOptions = {
  seed: string; galaxy: Galaxy; refs: readonly SystemRef[]; dateNs: bigint;
  versions: WorldVersions; maxSystems?: number; maxResults?: number; startIndex?: number;
  cursor?: AnimalWorldCursor;
};
export type AnimalWorldSearchResult = {
  galaxyId: string; dateNs: string; worlds: AnimalWorld[];
  scannedSystems: number; totalSystems: number; nextIndex: number;
  /** Exact continuation point, including unexamined planets in a capped system. */
  nextCursor: AnimalWorldCursor|null;
  /** Every provided system was visited without stopping at the result cap.
   * This never means the entire procedural galaxy was searched. */
  exhausted: boolean; limitedBy: 'results' | 'systems' | 'exhausted';
};
function validAnimalWorldIdentity(world:AnimalWorld,galaxyId:string):boolean{
  const systemAddress=parseAddress(world.systemId),bodyAddress=parseAddress(world.id);
  return !!systemAddress&&'systemOrdinal'in systemAddress&&!('slot'in systemAddress)&&
    formatAddress(systemAddress)===world.systemId&&world.systemId.startsWith(`${galaxyId}/`)&&
    !!bodyAddress&&'systemOrdinal'in bodyAddress&&'slot'in bodyAddress&&
    formatAddress(bodyAddress)===world.id&&world.id.startsWith(`${world.systemId}/`)&&
    /^planet\/(?:0|[1-9]\d*)$/.test(bodyAddress.slot);
}
/** Reject malformed worker payloads before UI code stores or renders them. */
export function assertAnimalWorldSearchResult(value:unknown,galaxyId:string,dateNs:string,refs:readonly SystemRef[],
  inputCursor:AnimalWorldCursor={systemIndex:0,planetIndex:0}):asserts value is AnimalWorldSearchResult{
  if(!value||typeof value!=='object')throw new Error('Animal-world search returned an invalid result');
  const result=value as Partial<AnimalWorldSearchResult>,cursor=result.nextCursor;
  const count=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
  const label=(text:unknown):text is string=>typeof text==='string'&&text.trim().length>0;
  const startSystemIndex=inputCursor.systemIndex;
  // nextIndex points at the next system: either the cursor is there, or a
  // result-cap cursor remains inside the system immediately before it.
  const cursorMatchesProgress=cursor===null
    ? result.nextIndex===result.totalSystems
    : !!cursor&&typeof cursor==='object'&&!Array.isArray(cursor)&&
      (cursor.planetIndex===0
        ? cursor.systemIndex===result.nextIndex
        : count(cursor.planetIndex)&&cursor.planetIndex>0&&cursor.systemIndex+1===result.nextIndex);
  let cursorFollowsLastWorld=true;
  if(cursor&&typeof cursor==='object'&&!Array.isArray(cursor)&&count(cursor.planetIndex)&&cursor.planetIndex>0){
    const lastWorld=Array.isArray(result.worlds)?result.worlds.at(-1):undefined;
    const lastAddress=lastWorld&&typeof lastWorld.id==='string'?parseAddress(lastWorld.id):null;
    const planetSlot=lastAddress&&'slot'in lastAddress&&typeof lastAddress.slot==='string'
      ?/^planet\/(0|[1-9]\d*)$/.exec(lastAddress.slot):null;
    cursorFollowsLastWorld=!!planetSlot&&Number(planetSlot[1])+1===cursor.planetIndex;
  }
  if(result.galaxyId!==galaxyId||result.dateNs!==dateNs||!Array.isArray(result.worlds)||
    result.worlds.length>ANIMAL_WORLD_MAX_RESULTS||!count(result.scannedSystems)||result.scannedSystems>ANIMAL_WORLD_MAX_SYSTEMS||
    (result.scannedSystems===0&&(!result.exhausted||result.worlds.length>0))||
    !count(result.totalSystems)||result.totalSystems!==refs.length||result.scannedSystems>result.totalSystems||!count(result.nextIndex)||result.nextIndex>result.totalSystems||
    !count(startSystemIndex)||startSystemIndex>result.totalSystems||
    !count(inputCursor.planetIndex)||(startSystemIndex===refs.length&&inputCursor.planetIndex!==0)||
    result.nextIndex-startSystemIndex!==result.scannedSystems||result.nextIndex<result.scannedSystems||!cursorMatchesProgress||!cursorFollowsLastWorld||
    typeof result.exhausted!=='boolean'||!['results','systems','exhausted'].includes(result.limitedBy??'')||
    result.exhausted!==(cursor===null)||
    (result.limitedBy==='exhausted')!==result.exhausted||
    (result.limitedBy==='systems'&&cursor!==null&&cursor!==undefined&&cursor.planetIndex!==0)||
    (result.limitedBy==='results'&&result.worlds.length===0)||
    (cursor!==null&&(!cursor||typeof cursor!=='object'||!count(cursor.systemIndex)||
      !count(cursor.planetIndex)||cursor.systemIndex>=result.totalSystems))||
    result.worlds.some(world=>!world||typeof world.id!=='string'||!label(world.name)||
      typeof world.systemId!=='string'||!label(world.systemName)||
      !count(world.animalSpeciesCount)||world.animalSpeciesCount===0||!count(world.plantSpeciesCount)||
      typeof world.forestPossible!=='boolean'||world.stage!=='complex'||!validAnimalWorldIdentity(world,galaxyId))||
    new Set(result.worlds.map(world=>world.id)).size!==result.worlds.length)
    throw new Error('Animal-world search returned an invalid result');
  // Bind canonical body IDs to this request's catalogue interval and cursor.
  const scannedIndices=new Map(refs.slice(startSystemIndex,result.nextIndex).map((ref,index)=>[ref.id,startSystemIndex+index]));
  let previousSystemIndex=-1,previousPlanetIndex=-1;
  for(const world of result.worlds){
    const systemIndex=scannedIndices.get(world.systemId),planetIndex=Number(world.id.slice((world.systemId+'/planet/').length));
    if(systemIndex===undefined||!count(planetIndex)||
      (systemIndex===startSystemIndex&&planetIndex<inputCursor.planetIndex)||
      systemIndex<previousSystemIndex||(systemIndex===previousSystemIndex&&planetIndex<=previousPlanetIndex))
      throw new Error('Animal-world search returned an invalid result');
    previousSystemIndex=systemIndex;previousPlanetIndex=planetIndex;
  }
  if(cursor&&cursor.planetIndex>0&&previousSystemIndex!==cursor.systemIndex)
    throw new Error('Animal-world search returned an invalid result');
}
function integer(value: number, min: number, max: number, name: string) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`Invalid ${name}`);
}
const vector = (value: unknown) => Array.isArray(value) && value.length === 3 &&
  Number.isFinite(value[0]) && Number.isFinite(value[1]) && Number.isFinite(value[2]);
const versionKeys: (keyof WorldVersions)[] = ['time','space','cosmology','catalog','history','surface','terrain','biosphere','galaxyHistory'];
/** Pure result at the exact seed/date. Pagination is bounded by systems and
 * can resume within a system after reaching the result cap. No inputs or
 * model values mutate. */
export function findAnimalWorlds(options: AnimalWorldSearchOptions): AnimalWorldSearchResult {
  if (!options || typeof options !== 'object') throw new Error('Invalid animal-world search options');
  const {seed, galaxy, refs, dateNs, versions, maxSystems = ANIMAL_WORLD_MAX_SYSTEMS,
    maxResults = ANIMAL_WORLD_MAX_RESULTS, startIndex: requestedStartIndex, cursor: requestedCursor} = options;
  if (typeof seed !== 'string' || !seed.length || !galaxy || typeof galaxy.id !== 'string' ||
    !/^G\d+$/.test(galaxy.id) || typeof galaxy.seed !== 'string' ||
    !Number.isFinite(galaxy.radiusLy) || galaxy.radiusLy <= 0 || !vector(galaxy.position) || !vector(galaxy.rotation) ||
    !['Spiral','Barred spiral','Elliptical','Irregular'].includes(galaxy.type) ||
    !Number.isSafeInteger(galaxy.arms) || galaxy.arms < 1 ||
    ![galaxy.phase, galaxy.pitch, galaxy.tint].every(Number.isFinite)) throw new Error('Invalid seed or galaxy');
  let galaxyKey;
  try {galaxyKey = JSON.parse(galaxy.seed);} catch {throw new Error('Invalid galaxy seed');}
  if (!Array.isArray(galaxyKey) || galaxyKey[0] !== seed) throw new Error('Galaxy belongs to a different seed');
  if (typeof dateNs !== 'bigint' || dateNs < 0n || dateNs > UNIVERSE_END_NS) throw new Error('Invalid dateNs');
  if (!versions || versionKeys.some(key => typeof versions[key] !== 'string' || !versions[key])) throw new Error('Invalid versions');
  if (!Array.isArray(refs)) throw new Error('Invalid galaxy refs');
  integer(maxSystems, 1, ANIMAL_WORLD_MAX_SYSTEMS, 'maxSystems');
  integer(maxResults, 1, ANIMAL_WORLD_MAX_RESULTS, 'maxResults');
  if (requestedCursor !== undefined && requestedStartIndex !== undefined) throw new Error('Invalid cursor and startIndex');
  const startIndex = requestedStartIndex ?? 0;
  integer(startIndex, 0, refs.length, 'startIndex');
  let nextCursor:AnimalWorldCursor|null;
  if (requestedCursor === undefined) nextCursor = startIndex < refs.length ? {systemIndex:startIndex,planetIndex:0} : null;
  else {
    if (!requestedCursor || typeof requestedCursor !== 'object' || Array.isArray(requestedCursor)) throw new Error('Invalid cursor');
    integer(requestedCursor.systemIndex, 0, refs.length, 'cursor systemIndex');
    integer(requestedCursor.planetIndex, 0, Number.MAX_SAFE_INTEGER, 'cursor planetIndex');
    if (requestedCursor.systemIndex === refs.length && requestedCursor.planetIndex !== 0) throw new Error('Invalid cursor planetIndex');
    nextCursor = requestedCursor.systemIndex < refs.length ? {...requestedCursor} : null;
  }
  const seen = new Set<string>();
  for (const ref of refs) {
    if (!ref || typeof ref.id !== 'string' || ref.galaxyId !== galaxy.id ||
      !ref.id.startsWith(galaxy.id + '/') || seen.has(ref.id)) throw new Error('Invalid or duplicate galaxy ref');
    const address = parseAddress(ref.id);
    if (!address || !('systemOrdinal' in address) || 'slot' in address ||
      formatAddress(address) !== ref.id) throw new Error('Invalid or duplicate galaxy ref');
    seen.add(ref.id);
  }
  const worlds: AnimalWorld[] = [];
  let nextIndex = nextCursor?.systemIndex ?? refs.length, scannedSystems = 0, hitResults = false;
  while (nextCursor && scannedSystems < maxSystems && !hitResults) {
    const systemIndex = nextCursor.systemIndex;
    const supplied = refs[systemIndex], canonical = refByAddress(galaxy, supplied.id);
    if (!canonical || supplied.seed !== canonical.seed || supplied.ordinal !== canonical.ordinal ||
      !Array.isArray(supplied.cell) || supplied.cell.length !== 3 ||
      supplied.cell[0] !== canonical.cell[0] || supplied.cell[1] !== canonical.cell[1] || supplied.cell[2] !== canonical.cell[2]) throw new Error(`Invalid catalogue ref: ${supplied.id}`);
    scannedSystems++;
    const address = parseAddress(canonical.id) as SystemAddress, sys = system(canonical);
    if (nextCursor.planetIndex > sys.planets.length) throw new Error('Invalid cursor planetIndex');
    const firstPlanetIndex = nextCursor.planetIndex;
    nextIndex = Math.max(nextIndex, systemIndex + 1);
    nextCursor = systemIndex + 1 < refs.length ? {systemIndex:systemIndex + 1,planetIndex:0} : null;
    const star = starLifecycle(seed, {...address, slot: 'star/0'}, sys.stars[0]);
    if (starStateAt(star, dateNs).stage !== 'main-sequence') continue;
    for (let planetIndex = firstPlanetIndex; planetIndex < sys.planets.length; planetIndex++) {
      const body = sys.planets[planetIndex];
      if (body.kind !== 'planet' || body.type === 'Gas giant' || !(body.water > 0)) continue;
      const life = biosphereStateAt(seed, body.id, body, dateNs, 'baseline', versions, star);
      if (life.stage !== 'complex' || !life.surfaceAvailable) continue;
      let animalSpeciesCount = 0, plantSpeciesCount = 0;
      for (const species of life.species) {
        if (species.kind === 'animal' && species.creature) animalSpeciesCount++;
        else if (species.kind !== 'animal') plantSpeciesCount++;
      }
      if (!animalSpeciesCount) continue;
      worlds.push({id: body.id, name: body.name, systemId: canonical.id, systemName: sys.name,
        animalSpeciesCount, plantSpeciesCount,
        forestPossible:forestBodyEligible(body)&&life.species.some(s=>s.kind==='tree'),stage: 'complex'});
      if (worlds.length >= maxResults) {
        hitResults = true;
        if (planetIndex + 1 < sys.planets.length) nextCursor = {systemIndex,planetIndex:planetIndex + 1};
        break;
      }
    }
  }
  const exhausted = nextCursor === null;
  return {galaxyId: galaxy.id, dateNs: dateNs.toString(), worlds, scannedSystems,
    totalSystems: refs.length, nextIndex, nextCursor, exhausted,
    limitedBy: hitResults && !exhausted ? 'results' : exhausted ? 'exhausted' : 'systems'};
}
