import * as THREE from 'three';
import { shipHangarBerthMetrics, type DockedCraft, type ShipDesign } from './design.ts';
import { createShipApproachState, type ShipApproachState } from './approach.ts';
import { createShipCraftModel } from './craft-model.ts';

export type ShipApproachCraft = Pick<DockedCraft, 'widthM' | 'lengthM' | 'heightM'>
  & Partial<Pick<DockedCraft, 'style' | 'customization'>>;

/** An isolated procedural rehearsal scene. It neither owns input nor changes a blueprint. */
export class ShipApproachScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(48, 1, 0.1, 1200);
  private readonly scene = new THREE.Scene();
  private readonly craft = new THREE.Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly targetX: number;
  private readonly bayLengthM: number;
  private readonly bayWidthM: number;
  private lastState = createShipApproachState();
  private visible = true;
  private disposed = false;
  private contextLost = false;
  private cameraMode: 'overview' | 'chase' = 'overview';

  constructor(private readonly host: HTMLElement, design: Readonly<ShipDesign>, bayModuleId: string, slot: number, craft: ShipApproachCraft) {
    const hangar = design.modules.find(module => module.id === bayModuleId && module.kind === 'hangar');
    if (!hangar) throw new Error('Approach scene needs an existing hangar');
    const berth = shipHangarBerthMetrics(hangar);
    if (!Number.isInteger(slot) || slot < 0 || slot >= berth.slots) throw new Error('Approach scene needs a valid hangar berth');
    for (const dimension of [craft.widthM, craft.lengthM, craft.heightM]) {
      if (!Number.isFinite(dimension) || dimension <= 0 || dimension > 240) throw new Error('Approach craft dimensions must be finite and positive');
    }
    this.bayWidthM = hangar.widthM; this.bayLengthM = hangar.lengthM;
    this.targetX = -hangar.widthM / 2 + berth.widthM * (slot + 0.5);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x050b16);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.25;
    const canvas = this.renderer.domElement;
    canvas.style.width = '100%'; canvas.style.height = '100%'; canvas.style.display = 'block';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Live shuttle approach to the selected freighter hangar berth');
    canvas.dataset.shipApproachScene = 'true';
    this.scene.add(new THREE.HemisphereLight(0xb6dbff, 0x1c2836, 2.8));
    const key = new THREE.DirectionalLight(0xf1f7ff, 3.5); key.position.set(12, 25, 18); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x48cce8, 1.5); rim.position.set(-18, 6, -18); this.scene.add(rim);

    const metal = this.material(0x344a5b), dark = this.material(0x152632), trim = this.material(0x67828e);
    const cyan = this.material(0x70eeff, 0x209caf), amber = this.material(0xf5ad51, 0x87500d);
    const height = design.deckHeightM;
    this.box(this.scene, hangar.widthM + 1.2, 0.5, hangar.lengthM + 1.2, metal, 0, -0.25, 0);
    // Roof and near/starboard wall are removed so the berth and craft remain visible.
    this.box(this.scene, 0.5, height, hangar.lengthM, dark, -hangar.widthM / 2 - 0.25, height / 2, 0);
    this.box(this.scene, hangar.widthM, height, 0.5, dark, 0, height / 2, -hangar.lengthM / 2 - 0.25);
    for (const x of [-hangar.widthM / 2, hangar.widthM / 2]) {
      this.box(this.scene, 0.45, height, 0.65, trim, x, height / 2, hangar.lengthM / 2);
      this.box(this.scene, 0.08, height * 0.8, 0.08, cyan, x, height / 2, hangar.lengthM / 2 + 0.36);
    }
    this.box(this.scene, hangar.widthM + 0.5, 0.45, 0.65, trim, 0, height, hangar.lengthM / 2);
    for (let z = -hangar.lengthM / 2 + 2; z < hangar.lengthM / 2; z += 2) {
      this.box(this.scene, hangar.widthM - 0.5, 0.012, 0.025, trim, 0, 0.015, z);
    }
    for (let berthSlot = 0; berthSlot < berth.slots; berthSlot++) {
      const x = -hangar.widthM / 2 + berth.widthM * (berthSlot + 0.5);
      const occupant = design.dockedCraft.find(item => item.bayModuleId === bayModuleId && item.slot === berthSlot);
      const marker = occupant ? amber : berthSlot === slot ? cyan : trim;
      for (const edge of [-1, 1]) {
        this.box(this.scene, 0.07, 0.035, berth.lengthM, marker, x + edge * (berth.widthM / 2 - 1), 0.03, 0);
        this.box(this.scene, berth.widthM - 2, 0.035, 0.07, marker, x, 0.03, edge * berth.lengthM / 2);
      }
      this.box(this.scene, 2, 0.035, 0.08, marker, x, 0.035, 0);
      this.box(this.scene, 0.08, 0.035, 2, marker, x, 0.035, 0);
      if (occupant) {
        const parked = createShipCraftModel(occupant);
        parked.name = `occupied-berth-${berthSlot}`;
        parked.position.set(x, 0.04, 0); parked.rotation.y = occupant.rotated ? Math.PI / 2 : 0;
        this.scene.add(parked);
      }
    }
    // Approach centreline is spatially continuous with the selected berth, including outside the bay.
    for (let z = 2; z < 100; z += 3) this.box(this.scene, 0.1, 0.025, 1.1, cyan, this.targetX, 0.02, z);
    const shuttle = createShipCraftModel(craft); this.craft.add(shuttle); this.craft.name = 'piloted-shuttle'; this.scene.add(this.craft);
    const stars = new Float32Array(240 * 3);
    let seed = 19121;
    const random = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return (seed >>> 0) / 4294967296; };
    for (let i = 0; i < stars.length; i += 3) {
      stars[i] = (random() - 0.5) * 550; stars[i + 1] = 35 + random() * 160; stars[i + 2] = (random() - 0.5) * 550;
    }
    this.scene.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(stars, 3)), new THREE.PointsMaterial({ color: 0xb7d2ed, size: 0.4 })));
    canvas.addEventListener('webglcontextlost', this.onContextLost);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    host.append(canvas);
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(host);
    this.resize();
  }

  private material(color: number, emissive = 0) {
    return new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.65, roughness: 0.62, metalness: 0.45 });
  }

  private box(parent: THREE.Object3D, width: number, height: number, length: number, material: THREE.Material, x: number, y: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), material);
    mesh.position.set(x, y, z); parent.add(mesh); return mesh;
  }

  setCameraMode(mode: 'overview' | 'chase'): void { this.cameraMode = mode; this.draw(this.lastState); }

  setVisible(visible: boolean): void {
    this.visible = visible;
    if (visible) this.resize();
  }

  resize(): void {
    if (this.disposed || this.contextLost || !this.visible || document.hidden) return;
    const width = this.host.clientWidth, height = this.host.clientHeight;
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height; this.camera.updateProjectionMatrix();
    this.draw(this.lastState);
  }

  draw(state: Readonly<ShipApproachState>): void {
    if (this.disposed) return;
    this.lastState = { ...state };
    if (!this.visible || document.hidden || this.contextLost || this.host.clientWidth <= 0 || this.host.clientHeight <= 0) return;
    const x = this.targetX + state.lateralM, z = state.rangeM;
    this.craft.position.set(x, 0.04, z);
    this.craft.rotation.y = -state.headingDeg * Math.PI / 180;
    if (this.cameraMode === 'chase') {
      const yaw = state.headingDeg * Math.PI / 180;
      this.camera.position.set(x - Math.sin(yaw) * 16, 9, z + Math.cos(yaw) * 16);
      this.camera.lookAt(x + Math.sin(yaw) * 7, 1, z - Math.cos(yaw) * 7);
    } else {
      const span = Math.max(this.bayWidthM, this.bayLengthM, Math.abs(z) + 18, Math.abs(x) * 2 + 12);
      const fit = span * Math.max(1, 1 / this.camera.aspect);
      this.camera.position.set(fit * 0.65, fit * 0.75, z / 2 + fit * 0.95);
      this.camera.lookAt(this.targetX / 2, 1, z / 2);
    }
    const canvas = this.renderer.domElement;
    canvas.dataset.rangeM = state.rangeM.toFixed(3); canvas.dataset.lateralM = state.lateralM.toFixed(3);
    canvas.dataset.closingSpeedMps = state.closingSpeedMps.toFixed(3); canvas.dataset.lateralSpeedMps = state.lateralSpeedMps.toFixed(3);
    canvas.dataset.headingDeg = state.headingDeg.toFixed(3); canvas.dataset.approachStatus = state.status;
    canvas.dataset.targetHeadingDeg = state.targetHeadingDeg.toFixed(3);
    this.renderer.render(this.scene, this.camera);
  }

  private readonly onVisibilityChange = () => { if (!document.hidden) this.resize(); };
  private readonly onContextLost = (event: Event) => { event.preventDefault(); this.contextLost = true; };
  private readonly onContextRestored = () => { this.contextLost = false; this.resize(); };

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.resizeObserver.disconnect();
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.onContextLost);
    canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>();
    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh) && !(object instanceof THREE.Points)) return;
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    this.renderer.dispose(); this.renderer.forceContextLoss(); canvas.remove(); this.scene.clear();
  }
}
