import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { deckOriginY, type CompartmentSpec, type DockedCraftSpec, type ShipLayout } from './layout.ts';
import { systemOutput, type ShipState } from './simulation.ts';
import { dockedCraftBoardingAccess } from './boarding-access.ts';
import { supportsDeckTraversal } from './crew-collision.ts';
import { createShipCraftModel } from '../ship-lab/craft-model.ts';

export const isFireVisible = (fire: number) => fire > 0;

const material = (color: number, emissive = 0) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.45, emissive, emissiveIntensity: 0.55 });
function box(w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); mesh.position.set(x, y, z); return mesh;
}
function roomLabel(text: string) {
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#081725dd'; ctx.roundRect(4, 4, 504, 88, 12); ctx.fill();
  ctx.fillStyle = '#d8edfa'; ctx.textAlign = 'center'; ctx.font = '600 34px system-ui'; ctx.fillText(text, 256, 60);
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true })); sprite.scale.set(4.7, 0.88, 1); return sprite;
}
export class ShipKitInstallationError extends Error {
  constructor(cause: unknown) {
    super('Ship kit installation failed; partial installation may remain. Reload recommended.', { cause });
    this.name = 'ShipKitInstallationError';
  }
}
export interface ShipView {
  renderer: THREE.WebGLRenderer; camera: THREE.PerspectiveCamera; controls: OrbitControls;
  setWalking(walking: boolean): void; resize(): void; draw(state: ShipState, selected: string, time: number): void;
  pick(clientX: number, clientY: number): string | undefined;
  loadKit(url: string): Promise<number>;
}
/** Optional art is presentation only: it never owns doors, collision, atmosphere or IDs. */
export function createShipView(host: HTMLElement, layout: ShipLayout): ShipView {
  const renderer = new THREE.WebGLRenderer({ antialias: true }); renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setClearColor(0x050b16); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.3;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', 'Interactive three dimensional ship cutaway');
  renderer.domElement.setAttribute('aria-describedby', 'mode-help'); host.append(renderer.domElement);
  const pressureTint = new THREE.Color(0x16344f), fireTint = new THREE.Color(0xa13818);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.07, 2000);
  const maxDeck = Math.max(0, ...layout.rooms.map(room => room.deck ?? 0));
  const deckCount = maxDeck + 1, multiDeck = maxDeck > 0;
  renderer.domElement.dataset.deckCount = String(deckCount);
  renderer.domElement.dataset.walkingSupported = String(supportsDeckTraversal(layout));
  const deckStackHeight = deckOriginY(layout, maxDeck) + (layout.deckHeightM ?? 3.1);
  const cameraTarget = new THREE.Vector3(0, deckStackHeight / 2, 0);
  const cameraOffset = new THREE.Vector3(24, 27, 29);
  cameraOffset.setLength(Math.max(cameraOffset.length(), Math.max(layout.width, layout.length, deckStackHeight) * 0.85));
  const initialCameraPosition = cameraOffset.clone().add(cameraTarget);
  camera.position.copy(initialCameraPosition);
  const controls = new OrbitControls(camera, renderer.domElement); controls.target.copy(cameraTarget); controls.enableDamping = true; controls.maxDistance = Math.max(85, cameraOffset.length() * 1.8); controls.minDistance = 12; controls.maxPolarAngle = Math.PI * 0.47;
  controls.listenToKeyEvents(renderer.domElement);
  scene.add(new THREE.HemisphereLight(0x9bc9e4, 0x19232e, 2));
  const sun = new THREE.DirectionalLight(0xe0eeff, 3); sun.position.set(12, 24, -8); scene.add(sun);
  const rim = new THREE.DirectionalLight(0x307a9b, 1.5); rim.position.set(-20, 6, 16); scene.add(rim);
  const stars = new THREE.Group(); scene.add(stars);
  const coords = new Float32Array(1800 * 3); let starSeed = 273791;
  const rand = () => { starSeed = Math.imul(starSeed, 1664525) + 1013904223 | 0; return (starSeed >>> 0) / 4294967296; };
  for (let i = 0; i < 1800; i++) { const a = rand() * Math.PI * 2, y = rand() * 2 - 1, r = 170 + rand() * 400, offset = i * 3, radial = Math.sqrt(1 - y * y); coords[offset] = Math.cos(a) * radial * r; coords[offset + 1] = y * r; coords[offset + 2] = Math.sin(a) * radial * r; }
  stars.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(coords, 3)), new THREE.PointsMaterial({ color: 0xb2cee1, size: 0.5, sizeAttenuation: true })));
  const hull = new THREE.Group(); scene.add(hull);
  const steel = material(0x344753), edge = material(0x162934), trim = material(0x2c596b), doorMat = material(0x668797), ceilingMat = material(0x22313d);
  const walls: THREE.Mesh[] = [], ceilings: THREE.Mesh[] = [], ceilingSlabs: THREE.Mesh[] = [], labels: THREE.Sprite[] = [];
  const floors = new Map<string, THREE.Mesh>(), components = new Map<string, THREE.Group>(), fires = new Map<string, THREE.Group>();
  const dockedCraftMeshes = new Map<string, THREE.Group>();
  const dockedCraftBoardingMarkers = new Map<string, THREE.Group[]>();
  const doorMeshes = new Map<string, THREE.Mesh>(), doorFrames = new Map<string, THREE.Mesh>(), breachMeshes = new Map<string, THREE.Mesh>();
  const deckSeams: THREE.Mesh[] = [];
  const wallSegments: { mesh: THREE.Mesh; x: number; z: number; span: number; height: number; bottom: number; axis: 'x' | 'z' }[] = [];
  const kitWalls = new THREE.Group(), kitCeilings = new THREE.Group(), kitFrames = new THREE.Group(), kitDecks = new THREE.Group();
  hull.add(kitWalls, kitCeilings, kitFrames, kitDecks);
  const kitDoorLeaves = new Map<string, THREE.Group>(), deckWashes = new Map<string, THREE.Mesh>();
  const kitBreachPanels = new Map<string, THREE.Group>();
  let kitLoadInProgress = false, kitInstallationStarted = false;
  const panelMatrix = new THREE.Matrix4(), panelPosition = new THREE.Vector3(), panelScale = new THREE.Vector3(), panelRotation = new THREE.Quaternion();
  function placement(x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, yaw = 0) {
    panelPosition.set(x, y, z); panelScale.set(sx, sy, sz); panelRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
    return panelMatrix.compose(panelPosition, panelRotation, panelScale).clone();
  }
  // Materials are independent per moving/damageable prop; static batches share the source materials.
  function usableMeshSource(source: THREE.Object3D | undefined) {
    let hasMesh = false;
    source?.traverse(object => { if (object instanceof THREE.Mesh) hasMesh = true; });
    return hasMesh ? source : undefined;
  }
  function cloneProp(source: THREE.Object3D) {
    const clone = source.clone(true), materials = new Map<THREE.Material, THREE.Material>();
    clone.position.set(0, 0, 0); clone.rotation.set(0, 0, 0); clone.scale.set(1, 1, 1);
    const copyMaterial = (original: THREE.Material) => {
      if (!materials.has(original)) materials.set(original, original.clone());
      return materials.get(original)!;
    };
    clone.traverse(o => { if (o instanceof THREE.Mesh) o.material = Array.isArray(o.material) ? o.material.map(copyMaterial) : copyMaterial(o.material); });
    return clone;
  }
  // Baselines belong to each prop's cloned material, so repairs restore exact colors;
  // replacement kit materials get fresh baselines after the holder's material cache is cleared.
  const propBaseColors = new WeakMap<THREE.MeshStandardMaterial, THREE.Color>();
  const damagedPropTint = new THREE.Color(0x733426);
  function updatePropMaterialEmission(mat: THREE.Material, healthScale: number, tintDamage: boolean) {
    if (!(mat instanceof THREE.MeshStandardMaterial)) return;
    mat.userData.healthyEmission ??= mat.emissiveIntensity;
    mat.emissiveIntensity = mat.userData.healthyEmission * healthScale;
    if (tintDamage) {
      let baseline = propBaseColors.get(mat);
      if (!baseline) { baseline = mat.color.clone(); propBaseColors.set(mat, baseline); }
      const damage = 1 - Math.min(1, healthScale);
      mat.color.copy(baseline).lerp(damagedPropTint, damage * 0.55).multiplyScalar(1 - damage * 0.45);
    }
  }
  const propMaterials = new WeakMap<THREE.Object3D, THREE.Material[]>();
  function propEmission(root: THREE.Object3D, health: number, tintDamage = false) {
    const healthScale = Math.max(0, health / 100);
    let materials = propMaterials.get(root);
    if (!materials) {
      materials = [];
      root.traverse(o => {
        if (!(o instanceof THREE.Mesh)) return;
        if (Array.isArray(o.material)) materials!.push(...o.material);
        else materials!.push(o.material);
      });
      propMaterials.set(root, materials);
    }
    for (const mat of materials) updatePropMaterialEmission(mat, healthScale, tintDamage);
  }
  const deckHeight = layout.deckHeightM ?? 3.1, hatchLintelHeight = Math.min(0.7, layout.deckHeightM ? layout.deckHeightM * 0.24 : 0.7);
  const deckY = (deck: number | undefined) => deckOriginY(layout, deck ?? 0);
  const glow = material(0x40e3fa, 0x29bad8), orange = material(0xfc7e24, 0xff4c00);
  function createDockedCraft(spec: DockedCraftSpec) {
    const model = createShipCraftModel(spec);
    model.name = `docked-craft-${spec.id}`;
    model.position.set(spec.x, deckY(spec.deck) + 0.03, spec.z); model.rotation.y = spec.rotated ? Math.PI / 2 : 0;
    return model;
  }
  for (const craft of layout.dockedCraft ?? []) {
    const model = createDockedCraft(craft); hull.add(model); dockedCraftMeshes.set(craft.id, model);
    const access = dockedCraftBoardingAccess(layout, craft.id);
    if (access) {
      const markers: THREE.Group[] = [];
      for (const [index, point] of access.points.entries()) {
        const marker = new THREE.Group(); marker.name = `boarding-access-${craft.id}-${point.side}`;
        marker.userData.craftId = craft.id; marker.position.set(point.x, deckY(craft.deck) + 0.035, point.z);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 24),
          new THREE.MeshBasicMaterial({ color: 0x74edff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; marker.add(ring);
        const label = roomLabel(`BOARD · ${craft.name}`); label.scale.set(2.8, 0.52, 1); label.position.y = 1.55; marker.add(label);
        marker.userData.pointIndex = index; marker.visible = false; hull.add(marker); markers.push(marker);
      }
      dockedCraftBoardingMarkers.set(craft.id, markers);
    }
  }
  renderer.domElement.dataset.dockedCraftCount = String(dockedCraftMeshes.size);
  renderer.domElement.dataset.boardingAccessMarkerCount = String(Array.from(dockedCraftBoardingMarkers.values()).reduce((total, markers) => total + markers.length, 0));
  renderer.domElement.dataset.boardingAccessMarkersVisible = 'false';
  const selection = new THREE.Box3Helper(new THREE.Box3(), 0x78e7ff); scene.add(selection);
  function wall(x: number, z: number, length: number, axis: 'x' | 'z', doorCenters: readonly number[], deck: number) {
    const originY = deckY(deck);
    const add = (offset: number, span: number, h: number, y: number) => {
      const mesh = box(axis === 'z' ? span : 0.18, h, axis === 'x' ? span : 0.18, steel, x + (axis === 'z' ? offset : 0), originY + y, z + (axis === 'x' ? offset : 0));
      mesh.userData.originalLocalY = y; mesh.userData.deckOriginY = originY; mesh.userData.originalH = h; walls.push(mesh); hull.add(mesh);
      wallSegments.push({ mesh, x: mesh.position.x, z: mesh.position.z, span, height: h, bottom: originY + y - h / 2, axis });
    };
    const height = deckHeight, half = length / 2;
    let cursor = -half;
    for (const center of [...doorCenters].sort((a, b) => a - b)) {
      const offset = center - (axis === 'x' ? z : x), openStart = Math.max(-half, offset - 0.9), openEnd = Math.min(half, offset + 0.9);
      if (openStart > cursor) add((cursor + openStart) / 2, openStart - cursor, height, height / 2);
      if (openEnd > openStart) add((openStart + openEnd) / 2, openEnd - openStart, hatchLintelHeight, height - hatchLintelHeight / 2);
      cursor = Math.max(cursor, openEnd);
    }
    if (cursor < half) add((cursor + half) / 2, half - cursor, height, height / 2);
  }
  function fallbackComponent(spec: CompartmentSpec) {
    const group = new THREE.Group();
    group.add(box(1.15, 1.4, 0.7, edge, 0, 0.7, 0), box(0.88, 0.5, 0.04, glow, 0, 1.12, 0.38));
    for (let i = 0; i < 3; i++) group.add(box(0.65, 0.055, 0.04, trim, 0, 0.3 + i * 0.13, 0.38));
    if (spec.component === 'reactor' || spec.component === 'life-support') {
      const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 1.6, 12), spec.component === 'reactor' ? orange : glow); cylinder.position.set(0.85, 0.8, 0); group.add(cylinder);
    }
    return cloneProp(group);
  }
  for (const room of layout.rooms) {
    const originY = deckY(room.deck);
    const floorMat = material(room.color); const floor = box(room.width - 0.12, 0.18, room.depth - 0.12, floorMat, room.x, originY - 0.09, room.z); floor.userData.room = room.id; hull.add(floor); floors.set(room.id, floor);
    // Subtle deck seams give scale when walking.
    for (let x = -room.width / 2 + 1; x < room.width / 2; x += 1) { const seam = box(0.025, 0.012, room.depth - 0.3, edge, room.x + x, originY + 0.008, room.z); hull.add(seam); deckSeams.push(seam); }
    const ceil = box(room.width, 0.15, room.depth, ceilingMat, room.x, originY + deckHeight + 0.08, room.z); hull.add(ceil); ceilings.push(ceil); ceilingSlabs.push(ceil);
    const light = new THREE.PointLight(0x9edbff, 6, 10, 1.5); light.position.set(room.x, originY + deckHeight * 0.84, room.z); hull.add(light);
    const lamp = box(2, 0.04, 0.12, glow, room.x, originY + deckHeight - 0.14, room.z); hull.add(lamp); ceilings.push(lamp);
    const label = roomLabel(`DECK ${String((room.deck ?? 0) + 1).padStart(2, '0')} · ${room.name}`); label.position.set(room.x, originY + deckHeight * 0.71, room.z); hull.add(label); labels.push(label);
    const component = new THREE.Group(); component.position.set(room.x - room.width * 0.27, originY, room.z - room.depth * 0.29); component.add(fallbackComponent(room)); hull.add(component); components.set(room.id, component);
    const flame = new THREE.Group();
    for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.7, 7), new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffba35 : 0xfa5422, transparent: true, opacity: 0.8 })); m.position.set(Math.sin(i * 5) * 0.7, 0.8, Math.cos(i * 5) * 0.7); flame.add(m); }
    flame.position.set(room.x, originY + 0.02, room.z); hull.add(flame); fires.set(room.id, flame);
    const breach = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.09, 6, 16), new THREE.MeshBasicMaterial({ color: 0xfa6c55 })); breach.rotation.x = -Math.PI / 2; breach.position.set(room.x + room.width * 0.28, originY + 0.04, room.z - room.depth * 0.24); hull.add(breach); breachMeshes.set(room.id, breach);
    const atPositiveX = room.x + room.width / 2, atNegativeX = room.x - room.width / 2;
    const atPositiveZ = room.z + room.depth / 2, atNegativeZ = room.z - room.depth / 2;
    const uncoveredNegativeEdge = (axis: 'x' | 'z', edge: number): [number, number][] => {
      const start = axis === 'x' ? room.z - room.depth / 2 : room.x - room.width / 2;
      const end = axis === 'x' ? room.z + room.depth / 2 : room.x + room.width / 2;
      const spans = layout.rooms.filter(other => other.id !== room.id && (other.deck ?? 0) === (room.deck ?? 0)).flatMap(other => {
        const otherEdge = axis === 'x' ? other.x + other.width / 2 : other.z + other.depth / 2;
        if (Math.abs(otherEdge - edge) >= 1e-8) return [];
        const overlapStart = Math.max(start, axis === 'x' ? other.z - other.depth / 2 : other.x - other.width / 2);
        const overlapEnd = Math.min(end, axis === 'x' ? other.z + other.depth / 2 : other.x + other.width / 2);
        return overlapEnd > overlapStart ? [[overlapStart, overlapEnd] as [number, number]] : [];
      }).sort((a, b) => a[0] - b[0]);
      const exposed: [number, number][] = [];
      let cursor = start;
      for (const [coverStart, coverEnd] of spans) {
        if (coverStart > cursor) exposed.push([cursor, coverStart]);
        cursor = Math.max(cursor, coverEnd);
      }
      if (cursor < end) exposed.push([cursor, end]);
      return exposed;
    };
    const doorsOn = (axis: 'x' | 'z', edge: number, positive: boolean, coordinate: 'x' | 'z') => {
      if (!positive) return [];
      return layout.doors.filter(door => door.a === room.id && door.axis === axis && Math.abs(door[axis] - edge) < 1e-8).map(door => door[coordinate]);
    };
    wall(atPositiveX, room.z, room.depth, 'x', doorsOn('x', atPositiveX, true, 'z'), room.deck ?? 0);
    wall(room.x, atPositiveZ, room.width, 'z', doorsOn('z', atPositiveZ, true, 'x'), room.deck ?? 0);
    for (const [start, end] of uncoveredNegativeEdge('x', atNegativeX)) wall(atNegativeX, (start + end) / 2, end - start, 'x', [], room.deck ?? 0);
    for (const [start, end] of uncoveredNegativeEdge('z', atNegativeZ)) wall((start + end) / 2, atNegativeZ, end - start, 'z', [], room.deck ?? 0);
  }
  const floorPickTargets = [...floors.values()];
  for (const door of layout.doors) {
    const originY = deckY(door.deck);
    if (door.axis === 'vertical') {
      const upperOriginY = deckY(door.upperDeck);
      const mesh = box(1.72, 0.12, 1.72, doorMat.clone(), door.x, (originY + deckHeight + upperOriginY) / 2, door.z);
      hull.add(mesh); doorMeshes.set(door.id, mesh);
      const frame = box(1.9, 0.045, 1.9, glow.clone(), door.x, upperOriginY - 0.22, door.z);
      frame.userData.deckOriginY = upperOriginY; hull.add(frame); doorFrames.set(door.id, frame);
      continue;
    }
    const mesh = box(door.axis === 'z' ? 1.7 : 0.16, 2.4, door.axis === 'x' ? 1.7 : 0.16, doorMat.clone(), door.x, originY + 1.2, door.z); mesh.userData.deckOriginY = originY; hull.add(mesh); doorMeshes.set(door.id, mesh);
    const sill = box(door.axis === 'z' ? 1.8 : 0.22, 0.025, door.axis === 'x' ? 1.8 : 0.22, glow, door.x, originY + 0.025, door.z); hull.add(sill);
  }
  // Nose, aft drive and rails are separate from the pressure/collision graph.
  const nose = new THREE.Mesh(new THREE.ConeGeometry(layout.width * 0.5, 4, 4), trim); nose.rotation.x = -Math.PI / 2; nose.rotation.z = Math.PI / 4; nose.scale.z = 0.16; nose.position.set(0, -0.7, -layout.length / 2 - 1.7); hull.add(nose);
  const engineGlows: THREE.Mesh[] = [], flameScales = new Array<number>(5);
  for (const x of [-layout.width * 0.28, layout.width * 0.28]) {
    hull.add(box(2.2, 1.4, 3.4, edge, x, -0.4, layout.length / 2 + 0.6));
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.7, 3, 12), new THREE.MeshBasicMaterial({ color: 0x54cfff, transparent: true, opacity: 0.7 })); plume.rotation.x = Math.PI / 2; plume.position.set(x, -0.3, layout.length / 2 + 3); hull.add(plume); engineGlows.push(plume);
  }
  let walking = false;
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  function resize() { const rect = host.getBoundingClientRect(), width = Number.isFinite(rect.width) ? Math.max(1, rect.width) : 1, height = Number.isFinite(rect.height) ? Math.max(1, rect.height) : 1; renderer.setSize(width, height); camera.aspect = width / height; camera.updateProjectionMatrix(); }
  resize();
  return {
    renderer, camera, controls, resize,
    setWalking(value) {
      walking = value; controls.enabled = !value;
      renderer.domElement.dataset.boardingAccessMarkersVisible = String(value);
      for (const markers of dockedCraftBoardingMarkers.values()) for (const marker of markers) marker.visible = value;
      ceilings.forEach(m => m.visible = value); labels.forEach(m => m.visible = !value);
      kitCeilings.visible = value; kitWalls.visible = !multiDeck; kitWalls.scale.y = value ? 1 : 0.25; kitFrames.visible = !multiDeck; kitFrames.scale.y = value ? 1 : 0.28;
      for (const wall of walls) { const scale = value ? 1 : 0.25; wall.scale.y = scale; wall.position.y = wall.userData.deckOriginY + wall.userData.originalLocalY * scale; }
      if (!value) { const damping=controls.enableDamping; try { controls.enableDamping=false; controls.update(); } finally { controls.enableDamping=damping; } camera.position.copy(initialCameraPosition); camera.rotation.order = 'XYZ'; controls.target.copy(cameraTarget); controls.update(); }
    },
    draw(state, selected, time) {
      selection.visible = !walking;
      if (!walking) {
        const room = layout.rooms.find(r => r.id === selected)!;
        const originY = deckY(room.deck);
        selection.box.min.set(room.x - room.width / 2 + 0.12, originY + 0.02, room.z - room.depth / 2 + 0.12); selection.box.max.set(room.x + room.width / 2 - 0.12, originY + 0.09, room.z + room.depth / 2 - 0.12);
      }
      for (let i = 0; i < flameScales.length; i++) flameScales[i] = 0.8 + Math.sin(time * 11 + i) * 0.22;
      const flameRotation = time * 0.8;
      for (const spec of layout.rooms) {
        const r = state.rooms.get(spec.id)!, floor = floors.get(spec.id)!;
        const mat = floor.material as THREE.MeshStandardMaterial;
        mat.color.setHex(spec.color).lerp(pressureTint, 1 - r.pressure).lerp(fireTint, r.fire * 0.8);
        const wash = deckWashes.get(spec.id);
        if (wash) { const washMaterial = wash.material as THREE.MeshBasicMaterial; washMaterial.color.copy(mat.color); washMaterial.opacity = !walking ? 0.19 + r.fire * 0.15 + (1 - r.pressure) * 0.13 : 0.1 + r.fire * 0.1; }
        const flame = fires.get(spec.id)!; flame.visible = isFireVisible(r.fire);
        if (flame.visible) {
          flame.scale.setScalar(0.4 + r.fire * 0.9); flame.rotation.y = flameRotation;
          for (let i = 0; i < flame.children.length; i++) flame.children[i]!.scale.y = flameScales[i]!;
        }
        breachMeshes.get(spec.id)!.visible = r.breach;
        propEmission(components.get(spec.id)!, r.componentHealth, true);
        const breachPanel = kitBreachPanels.get(spec.id); if (breachPanel) breachPanel.visible = r.breach;
      }
      const doorScale = walking ? 1 : 0.28, closedDoorHeight = walking ? Math.min(1.2, deckHeight * 0.4) : 0.34, openDoorHeight = walking ? deckHeight + 0.5 : 1.8, openLeafHeight = walking ? deckHeight * 0.8 : 1.05;
      const doorMotion = walking ? 1 : 0.17; // Match immediate passage collision while aboard.
      for (const door of layout.doors) {
        const stateDoor = state.doors.get(door.id)!, mesh = doorMeshes.get(door.id)!;
        const open = stateDoor.open || stateDoor.health === 0;
        if (door.axis === 'vertical') {
          mesh.visible = !open && stateDoor.health > 0;
          const frame = doorFrames.get(door.id);
          if (frame) (frame.material as THREE.MeshStandardMaterial).color.setHex(stateDoor.health === 0 ? 0xae533b : open ? 0x29bad8 : 0x40e3fa);
          continue;
        }
        mesh.scale.y = doorScale;
        const originY = deckY(door.deck);
        mesh.position.y += ((originY + (open ? openDoorHeight : closedDoorHeight) - mesh.position.y) * doorMotion);
        const leaf = kitDoorLeaves.get(door.id);
        mesh.visible = !leaf && stateDoor.health > 0;
        if (leaf) {
          leaf.visible = stateDoor.health > 0; leaf.scale.y = doorScale;
          leaf.position.y += ((originY + (open ? openLeafHeight : 0) - leaf.position.y) * doorMotion);
          propEmission(leaf, stateDoor.health);
        }
        (mesh.material as THREE.MeshStandardMaterial).color.setHex(stateDoor.health < 30 ? 0xae533b : 0x668797);
      }
      const thrust = state.throttle * systemOutput(layout, state, 'reactor') * systemOutput(layout, state, 'engines');
      const plumeScale = 0.1 + thrust * (0.9 + Math.sin(time * 17) * 0.04);
      for (const plume of engineGlows) { plume.visible = thrust > 0.01; plume.scale.y = plumeScale; }
      stars.rotation.y = -state.heading; stars.position.z = (state.distance * 0.12) % 160;
      if (!walking) controls.update(); renderer.render(scene, camera);
    },
    pick(clientX, clientY) {
      const rect = renderer.domElement.getBoundingClientRect(); if (!Number.isFinite(rect.width) || rect.width <= 0 || !Number.isFinite(rect.height) || rect.height <= 0) return undefined;
      pointer.set((clientX - rect.left) / rect.width * 2 - 1, -(clientY - rect.top) / rect.height * 2 + 1);
      camera.updateMatrixWorld();
      raycaster.setFromCamera(pointer, camera); return raycaster.intersectObjects(floorPickTargets)[0]?.object.userData.room;
    },
    async loadKit(url) {
      if (kitLoadInProgress || kitInstallationStarted) throw new Error('A ship kit is loading or has already begun installation; create a new view to replace it');
      kitLoadInProgress = true;
      try {
      const resolved = new URL(url, location.href);
      if (resolved.origin !== location.origin) throw new Error('The ship kit must be hosted on this origin.');
      const manager = new THREE.LoadingManager();
      manager.setURLModifier(resource => {
        const dependency = new URL(resource, resolved.href);
        if (dependency.protocol !== 'data:' && dependency.origin !== location.origin) throw new Error('Ship kit dependencies must remain on this origin.');
        return dependency.href;
      });
      const gltf = await new GLTFLoader(manager).loadAsync(resolved.href);
      kitInstallationStarted = true;
      gltf.scene.updateMatrixWorld(true);
      let count = 0;
      // A module becomes a small batch of instanced material primitives, regardless of how
      // many deck tiles or wall panels use it. Preserve the mesh-to-root transform so the
      // catalogue translation is removed without losing authored child pivots.
      function batch(name: string, transforms: THREE.Matrix4[], parent: THREE.Group) {
        const source = gltf.scene.getObjectByName(name);
        if (!source || !transforms.length) return false;
        const rootInverse = source.matrixWorld.clone().invert(); let primitives = 0;
        source.traverse(o => {
          if (!(o instanceof THREE.Mesh)) return;
          const relative = new THREE.Matrix4().multiplyMatrices(rootInverse, o.matrixWorld);
          const instances = new THREE.InstancedMesh(o.geometry, o.material, transforms.length);
          const composed = new THREE.Matrix4();
          instances.name = `${name}-instances`; instances.userData.moduleType = name;
          for (let i = 0; i < transforms.length; i++) instances.setMatrixAt(i, composed.multiplyMatrices(transforms[i], relative));
          instances.instanceMatrix.needsUpdate = true; instances.computeBoundingSphere(); parent.add(instances); primitives++;
        });
        if (primitives) count += transforms.length;
        return primitives > 0;
      }
      const deckPlacements: THREE.Matrix4[] = [], ceilingPlacements: THREE.Matrix4[] = [];
      for (const room of layout.rooms) {
        const columns = Math.ceil(room.width / 2), rows = Math.ceil(room.depth / 2);
        const width = room.width / columns, depth = room.depth / rows;
        const originY = deckY(room.deck);
        for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
          const x = room.x - room.width / 2 + width * (column + 0.5), z = room.z - room.depth / 2 + depth * (row + 0.5);
          deckPlacements.push(placement(x, originY, z, width / 2, 1, depth / 2));
          ceilingPlacements.push(placement(x, originY + deckHeight, z, width / 2, 1, depth / 2));
        }
      }
      if (batch('deck_panel_2m', deckPlacements, kitDecks)) {
        for (const room of layout.rooms) {
          // Invisible procedural floors stay in the picking map; a light wash keeps
          // compartment pressure/fire colors legible above the authored traction plates.
          const floorMaterial = floors.get(room.id)!.material as THREE.MeshStandardMaterial;
          floorMaterial.colorWrite = false; floorMaterial.depthWrite = false;
          const wash = new THREE.Mesh(new THREE.PlaneGeometry(room.width - 0.18, room.depth - 0.18), new THREE.MeshBasicMaterial({ color: room.color, transparent: true, opacity: 0.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
          wash.rotation.x = -Math.PI / 2; wash.position.set(room.x, deckY(room.deck) + 0.018, room.z); hull.add(wash); deckWashes.set(room.id, wash);
        }
        deckSeams.forEach(mesh => mesh.visible = false);
      }
      if (batch('ceiling_panel_2m', ceilingPlacements, kitCeilings)) {
        // Keep the narrow procedural lamps, replace only the plain ceiling slabs.
        for (const ceiling of ceilingSlabs) {
          ceiling.removeFromParent(); ceiling.geometry.dispose();
          const index = ceilings.indexOf(ceiling); if (index >= 0) ceilings.splice(index, 1);
        }
        ceilingSlabs.length = 0;
      }
      const authoredWallSegments = wallSegments.filter(s => s.height > 2), wallPlacements: THREE.Matrix4[] = [];
      for (const segment of authoredWallSegments) {
        const tiles = Math.ceil(segment.span / 2), span = segment.span / tiles;
        for (let tile = 0; tile < tiles; tile++) {
          const offset = -segment.span / 2 + span * (tile + 0.5);
          const x = segment.x + (segment.axis === 'z' ? offset : 0), z = segment.z + (segment.axis === 'x' ? offset : 0);
          // Back-to-back skins give both compartments finished wall faces. The total
          // thickness remains within the existing bulkhead collision margin.
          for (const side of [-1, 1]) wallPlacements.push(placement(x + (segment.axis === 'x' ? side * 0.065 : 0), segment.bottom, z + (segment.axis === 'z' ? side * 0.065 : 0), span / 2, segment.height / 2.8, 0.6, (segment.axis === 'x' ? Math.PI / 2 : 0) + (side === -1 ? Math.PI : 0)));
        }
      }
      if (batch('wall_panel_2m', wallPlacements, kitWalls)) authoredWallSegments.forEach(s => s.mesh.visible = false);
      const hatchPlacements = layout.doors.filter(d => d.axis !== 'vertical').map(d => placement(d.x, deckY(d.deck), d.z, 1.25, 2.4 / 2.2, 0.85, d.axis === 'x' ? Math.PI / 2 : 0));
      batch('hatch_frame', hatchPlacements, kitFrames);
      const hatchSource = usableMeshSource(gltf.scene.getObjectByName('hatch_leaf'));
      if (hatchSource) for (const door of layout.doors.filter(d => d.axis !== 'vertical')) {
        const leaf = new THREE.Group(), art = cloneProp(hatchSource);
        art.scale.set(1.82 / 1.4, 2.42 / 2.1, 0.8); leaf.add(art);
        leaf.position.set(door.x, deckY(door.deck), door.z); leaf.rotation.y = door.axis === 'x' ? Math.PI / 2 : 0;
        leaf.userData.doorId = door.id; hull.add(leaf); kitDoorLeaves.set(door.id, leaf); count++;
      }
      const moduleNames: Record<CompartmentSpec['component'], string> = { reactor: 'power_cabinet', engines: 'coolant_pump', 'life-support': 'oxygen_rack', console: 'navigation_console', storage: 'cargo_case' };
      for (const room of layout.rooms) {
        const source = room.id === 'r11'
          ? usableMeshSource(gltf.scene.getObjectByName('repair_station')) ?? usableMeshSource(gltf.scene.getObjectByName('navigation_console'))
          : usableMeshSource(gltf.scene.getObjectByName(moduleNames[room.component]));
        if (!source) continue;
        const clone = cloneProp(source);
        const holder = components.get(room.id)!;
        propMaterials.delete(holder);
        for (const old of [...holder.children]) { holder.remove(old); old.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); for (const mat of Array.isArray(o.material) ? o.material : [o.material]) mat.dispose(); } }); }
        holder.add(clone); count++;
      }
      // The authored rupture panel is a diagnostic insert, rather than an extra hole
      // in collision. It appears only during hull breach, at the existing floor marker.
      const breachSource = usableMeshSource(gltf.scene.getObjectByName('breach_panel'));
      if (breachSource) for (const room of layout.rooms) {
        const panel = new THREE.Group(), art = cloneProp(breachSource);
        art.rotation.x = -Math.PI / 2; art.scale.set(0.48, 0.48, 0.48); panel.add(art);
        panel.position.copy(breachMeshes.get(room.id)!.position); panel.position.y = deckY(room.deck) + 0.11;
        panel.userData.roomId = room.id; panel.visible = false; hull.add(panel); kitBreachPanels.set(room.id, panel); count++;
      }
      kitCeilings.visible = walking; kitWalls.visible = !multiDeck; kitWalls.scale.y = walking ? 1 : 0.25; kitFrames.visible = !multiDeck; kitFrames.scale.y = walking ? 1 : 0.28;
      return count;
      } catch (error) {
        if (kitInstallationStarted) throw new ShipKitInstallationError(error);
        throw error;
      } finally { kitLoadInProgress = false; }
    },
  };
}
