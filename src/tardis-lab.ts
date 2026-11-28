import { drawTardisTrip, nextTardisTripNumber, tardisDestinationHref, type TardisPick } from './tardis.ts';
import { normalizeUniverseSeed } from './universe-seed.ts';
import { resolveTimeFromUrl } from './time-nav.ts';
import { readCivSystems } from './tardis-civ-bridge.ts';

const query = new URLSearchParams(location.search);
const defaultOrigin = new URL('./index.html', location.href);

// Departure point: a same-origin Atlas referrer, otherwise the Atlas home.
let origin = defaultOrigin;
try {
  const ref = new URL(document.referrer);
  if (ref.origin === location.origin && (ref.pathname === defaultOrigin.pathname || ref.pathname === new URL('./', defaultOrigin).pathname)) origin = ref;
} catch { /* Direct visits return to the Atlas home. */ }

let storedSeed = '';
try { storedSeed = localStorage.getItem('atlas-seed') || ''; } catch { /* Storage is optional. */ }
let seed = normalizeUniverseSeed(query.get('seed') ?? '')
  || normalizeUniverseSeed(origin.searchParams.get('seed') ?? '')
  || normalizeUniverseSeed(storedSeed)
  || 'LETHRA-001';
const departureDate = resolveTimeFromUrl(origin.searchParams);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const seedInput = $<HTMLInputElement>('seed'), tripButton = $<HTMLButtonElement>('trip'), replayButton = $<HTMLButtonElement>('replay');
const status = $('status'), arrival = $('arrival'), tripLabel = $('trip-label'), tierEl = $('tier');
const destinationEl = $('destination'), reasonEl = $('reason'), travel = $<HTMLAnchorElement>('travel');
const returnLink = $<HTMLAnchorElement>('return-origin'), civNote = $('civ-note');
seedInput.value = seed;
returnLink.href = origin.href;

const TIER_LABEL = { 'civ-settlement': 'Imported Civ settlement', biosphere: 'Biosphere world', mapped: 'Mapped system' } as const;
const trips = new Map<string, number>();
let lastTrip: number | undefined;

function tripKey(s: string) { return `tardis-trips:${s}`; }
function completedTrips(s: string): number {
  let value = trips.get(tripKey(s)) ?? 0;
  try { const stored = Number(sessionStorage.getItem(tripKey(s))) || 0; if (Number.isSafeInteger(stored) && stored > value) value = stored; } catch { /* Storage is optional. */ }
  return value;
}
function commitTrip(s: string, trip: number) {
  trips.set(tripKey(s), trip);
  try { sessionStorage.setItem(tripKey(s), String(trip)); } catch { /* Storage is optional. */ }
}

function show(pick: TardisPick) {
  const { candidate } = pick;
  arrival.hidden = false;
  tripLabel.textContent = `Seed ${seed} · trip ${pick.trip}`;
  tierEl.textContent = `Target type: ${TIER_LABEL[pick.tier]}`;
  destinationEl.textContent = `Destination: ${candidate.name} (galaxy ${candidate.galaxyId}, system ${candidate.systemId})`;
  reasonEl.textContent = `Why: ${pick.reason}`;
  const href = new URL(tardisDestinationHref(seed, candidate, departureDate), location.href);
  for (const key of ['quality', 'fate']) { const v = origin.searchParams.get(key); if (v) href.searchParams.set(key, v); }
  travel.href = href.href;
}

// Civ systems imported on the Atlas page, read fresh for the current seed.
function civSystemsForSeed(): ReadonlySet<string> {
  const { systems, problem } = readCivSystems(seed);
  civNote.textContent = systems.size
    ? `Civ settlements: ${systems.size} system${systems.size === 1 ? '' : 's'} with an imported Civ settlement found for this seed. They are used first when drawing a target.`
    : problem
      ? `Civ settlements: none available (${problem}; ignored). Targets are chosen from biosphere worlds, then any mapped system.`
      : 'Civ settlements: none available. Import Civ data on the Atlas page in this browser to prefer those systems. Targets are chosen from biosphere worlds, then any mapped system.';
  return systems;
}

function runTrip(trip: number) {
  const pick = drawTardisTrip(seed, trip, civSystemsForSeed());
  if (!pick) { status.textContent = 'No mapped system found for this seed.'; return; }
  lastTrip = trip;
  show(pick);
  replayButton.disabled = false;
  status.textContent = `Trip ${trip} complete. Trip ${trip + 1} is next.`;
}

tripButton.addEventListener('click', () => {
  try {
    const trip = nextTardisTripNumber(completedTrips(seed));
    runTrip(trip);
    if (lastTrip === trip) commitTrip(seed, trip);
  } catch (error) {
    status.textContent = error instanceof RangeError ? 'This seed has exhausted its trip counter. Use a different seed.' : 'The trip failed. Try again.';
  }
});
replayButton.addEventListener('click', () => { if (lastTrip !== undefined) runTrip(lastTrip); });
function applySeed() {
  const candidate = normalizeUniverseSeed(seedInput.value);
  if (!candidate) { status.textContent = 'Enter a non-empty seed.'; return; }
  seedInput.value = candidate;
  if (candidate === seed) return;
  seed = candidate;
  lastTrip = undefined;
  replayButton.disabled = true;
  arrival.hidden = true;
  civSystemsForSeed();
  status.textContent = `Seed applied. Trip ${completedTrips(seed) + 1} is next.`;
}
seedInput.addEventListener('change', applySeed);
seedInput.addEventListener('keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); applySeed(); } });
status.textContent = `Ready. Trip ${completedTrips(seed) + 1} is next.`;
civSystemsForSeed();

// Optional models: the exterior and interior are shown one at a time with a switch
// (the 12 m interior cannot share a frame with the 1.4 m exterior at a useful scale).
// A missing file keeps the placeholder note and never blocks the page. three.js is
// imported lazily; the view being replaced has its geometry, materials and textures disposed.
const MODEL_BASE = `${import.meta.env.BASE_URL}assets/tardis/`;
const MODELS = { exterior: `${MODEL_BASE}tardis-exterior.glb`, interior: `${MODEL_BASE}tardis-interior.glb` } as const;
type ModelKind = keyof typeof MODELS;
async function modelExists(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: 'HEAD' });
    const type = response.headers.get('content-type') ?? '';
    return response.ok && !/text\/html/i.test(type);
  } catch { return false; }
}
async function loadModels() {
  const stage = $('model-stage'), note = $('model-note'), switcher = $('model-switch');
  const buttons = { exterior: $<HTMLButtonElement>('view-exterior'), interior: $<HTMLButtonElement>('view-interior') };
  const found = await Promise.all((Object.keys(MODELS) as ModelKind[]).map(async kind => ({ kind, ok: await modelExists(MODELS[kind]) })));
  const present = found.filter(m => m.ok).map(m => m.kind);
  if (!present.length) {
    note.textContent = 'TARDIS model not yet available. Expected tardis-exterior.glb and tardis-interior.glb under assets/tardis/ in the site base path. Travel works without it.';
    return;
  }
  try {
    const canvas = document.createElement('canvas');
    if (!canvas.getContext('webgl2') && !canvas.getContext('webgl')) throw new Error('WebGL unavailable');
    const THREE = await import('three');
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdde8ff, 0x203040, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 2); sun.position.set(3, 5, 4); scene.add(sun);
    const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 100);
    const loader = new GLTFLoader();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let current: { kind: ModelKind; root: InstanceType<typeof THREE.Object3D> } | undefined;
    let token = 0, running = false, dead = false;

    const disposeView = () => {
      if (!current) return;
      scene.remove(current.root);
      current.root.traverse(object => {
        const mesh = object as InstanceType<typeof THREE.Mesh>;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const material of materials) {
          for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose();
          material.dispose();
        }
      });
      current = undefined;
    };
    const resize = () => { const w = stage.clientWidth || 320; renderer.setSize(w, 260, false); camera.aspect = w / 260; camera.updateProjectionMatrix(); };
    const frame = () => {
      running = false;
      if (dead) return;
      try {
        if (current && !reduced) current.root.rotation.y += 0.005;
        renderer.render(scene, camera);
      } catch { dead = true; note.textContent = 'The 3D view stopped. Travel works without it.'; return; }
      if (!document.hidden) { running = true; requestAnimationFrame(frame); }
    };
    const kick = () => { if (!running && !dead) { running = true; requestAnimationFrame(frame); } };

    async function showModel(kind: ModelKind) {
      const mine = ++token;
      const gltf = await loader.loadAsync(MODELS[kind]);
      if (mine !== token) { gltf.scene.traverse(o => { const m = o as InstanceType<typeof THREE.Mesh>; m.geometry?.dispose(); }); return; }
      disposeView();
      const root = gltf.scene;
      if (kind === 'exterior') {
        const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
        root.position.sub(center);
        const radius = Math.max(size.x, size.y, size.z) || 1;
        camera.fov = 40; camera.position.set(radius * 1.6, radius * 0.6, radius * 1.6); camera.lookAt(0, 0, 0);
      } else {
        // Inside the round room: the room turns about its centre, the camera stands near the wall facing the rotor.
        camera.fov = 70; camera.position.set(0, 1.7, 4.5); camera.lookAt(0, 1.6, 0);
      }
      camera.updateProjectionMatrix();
      scene.add(root);
      current = { kind, root };
      for (const k of Object.keys(buttons) as ModelKind[]) buttons[k].setAttribute('aria-pressed', String(k === kind));
      note.textContent = kind === 'exterior' ? 'Exterior' : 'Interior';
    }

    const first = present.includes('exterior') ? 'exterior' : present[0];
    await showModel(first);
    stage.replaceChildren(renderer.domElement);
    resize(); addEventListener('resize', resize);
    for (const kind of present) {
      buttons[kind].disabled = false;
      buttons[kind].addEventListener('click', () => {
        showModel(kind).catch(() => { note.textContent = `The ${kind} model could not be loaded. Travel works without it.`; });
      });
    }
    switcher.hidden = false;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
    addEventListener('pagehide', () => { dead = true; disposeView(); renderer.dispose(); });
    kick();
  } catch {
    // No WebGL or a failed load: leave the text and links in place, no retry loop.
    note.textContent = 'The 3D view is unavailable (no WebGL or the model could not be loaded). Travel works without it.';
  }
}
void loadModels();
