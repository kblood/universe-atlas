import * as THREE from 'three';

export interface ShipCraftModelSpec {
  id?: string;
  style?: 'shuttle' | 'interceptor' | 'hauler' | 'custom';
  customization?: { hullShape?: 'fuselage' | 'delta' | 'capsule'; wing: 'none' | 'straight' | 'swept'; engineCount: number; cargoPodCount: number };
  widthM: number;
  lengthM: number;
  heightM: number;
}

const material = (color: number, emissive = 0) => new THREE.MeshStandardMaterial({
  color, emissive, emissiveIntensity: 0.65, roughness: 0.62, metalness: 0.45,
});

function box(parent: THREE.Object3D, name: string, width: number, height: number, length: number,
  mat: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, length), mat);
  mesh.name = name; mesh.position.set(x, y, z); parent.add(mesh);
  return mesh;
}

/** Shared exterior model used by the hangar approach and the walk-through carrier. */
export function createShipCraftModel(spec: ShipCraftModelSpec): THREE.Group {
  const { width, length, height } = { width: spec.widthM, length: spec.lengthM, height: spec.heightM };
  if (![width, length, height].every(value => Number.isFinite(value) && value > 0)) {
    throw new RangeError('Craft model dimensions must be finite and positive');
  }
  const group = new THREE.Group();
  group.name = 'procedural-spacecraft';
  group.userData.craftId = spec.id;
  group.userData.craftVisualVersion = 2;
  group.userData.craftStyle = spec.style ?? 'shuttle';

  const hull = material(0xa4b6be), dark = material(0x263c4a);
  const glass = material(0x55a7bd, 0x123746), glow = material(0x6fefff, 0x23aabd);
  const cargo = material(0x927049);

  // +Z is aft; the nose is forward at -Z. Every silhouette stays inside the berth envelope.
  const stockHull = spec.style === 'interceptor' ? 'delta' : spec.style === 'shuttle' ? 'capsule' : 'fuselage';
  const hullShape = spec.customization?.hullShape ?? stockHull;
  if (!['fuselage', 'delta', 'capsule'].includes(hullShape)) throw new RangeError('Unsupported spacecraft hull silhouette');
  group.userData.craftHullShape = hullShape;
  let hullMesh: THREE.Mesh;
  if (hullShape === 'delta') {
    const outline = new THREE.Shape();
    const points: readonly [number, number][] = [
      [0, -length * 0.47], [width * 0.5, length * 0.18], [width * 0.39, length * 0.28],
      [0, length * 0.19], [-width * 0.39, length * 0.28], [-width * 0.5, length * 0.18],
    ];
    outline.moveTo(...points[0]!);
    for (const point of points.slice(1)) outline.lineTo(...point);
    outline.closePath();
    const thickness = height * 0.4;
    hullMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false }), hull);
    hullMesh.rotation.x = Math.PI / 2;
    hullMesh.position.set(0, height * 0.5 + thickness * 0.5, 0);
  } else if (hullShape === 'capsule') {
    const radius = Math.min(width * 0.24, height * 0.2, length * 0.2);
    hullMesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, length * 0.52, 4, 10), hull);
    hullMesh.rotation.x = Math.PI / 2;
    hullMesh.position.set(0, height * 0.48, 0);
  } else {
    hullMesh = new THREE.Mesh(new THREE.BoxGeometry(width * 0.52, height * 0.45, length * 0.66), hull);
    hullMesh.position.set(0, height * 0.48, length * 0.04);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(width * 0.26, length * 0.3, 4), hull);
    nose.name = 'nose'; nose.rotation.x = -Math.PI / 2;
    nose.scale.z = Math.min(1, height * 0.34 / (width * 0.26));
    nose.position.set(0, height * 0.48, -length * 0.29); group.add(nose);
  }
  hullMesh.name = 'hull'; group.add(hullMesh);
  box(group, 'canopy', width * 0.3, height * 0.1, length * 0.18, glass, 0, height * 0.76, -length * 0.13);

  const customization = spec.customization;
  const wingStyle = customization?.wing ?? (spec.style === 'interceptor' ? 'swept' : 'straight');
  if (wingStyle !== 'none') {
    if (wingStyle === 'swept') {
      const outline = new THREE.Shape();
      const points: readonly [number, number][] = [
        [0, -length * 0.1], [width * 0.18, -length * 0.1], [width * 0.5, length * 0.09],
        [width * 0.5, length * 0.16], [width * 0.25, length * 0.04], [0, length * 0.06],
        [-width * 0.25, length * 0.04], [-width * 0.5, length * 0.16], [-width * 0.5, length * 0.09],
        [-width * 0.18, -length * 0.1],
      ];
      outline.moveTo(...points[0]!);
      for (const point of points.slice(1)) outline.lineTo(...point);
      outline.closePath();
      const thickness = height * 0.07;
      const wing = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, { depth: thickness, bevelEnabled: false }), dark);
      wing.name = 'wing'; wing.rotation.x = Math.PI / 2;
      wing.position.y = height * 0.35 + thickness * 0.5; group.add(wing);
    } else {
      box(group, 'wing', width, height * 0.07, length * 0.23, dark, 0, height * 0.35, length * 0.12);
    }
  }

  const engineCount = Math.max(1, Math.min(4, Math.floor(customization?.engineCount ?? 2)));
  for (let index = 0; index < engineCount; index++) {
    const x = engineCount === 1 ? 0 : (index / (engineCount - 1) - 0.5) * width * 0.72;
    const engineZ = length * 0.34, engineDepth = length * 0.25;
    box(group, `engine-${index + 1}`, width * 0.15, height * 0.23, engineDepth, dark, x, height * 0.35, engineZ);
    const engineGlowDepth = Math.min(0.04, length * 0.02);
    box(group, `engine-glow-${index + 1}`, width * 0.11, height * 0.16, engineGlowDepth, glow, x,
      height * 0.35, engineZ + engineDepth * 0.5 + engineGlowDepth * 0.5);
    const engineInner = Math.abs(x) - width * 0.075, hullEdge = width * 0.26;
    if (engineInner > hullEdge) {
      const gap = engineInner - hullEdge, side = Math.sign(x);
      box(group, `engine-pylon-${index + 1}`, gap + width * 0.06, height * 0.1, engineDepth * 0.72,
        dark, side * (hullEdge + gap * 0.5), height * 0.35, engineZ);
    }
  }

  const defaultPods = spec.style === 'hauler' ? 3 : 0;
  const cargoPodCount = Math.max(0, Math.min(4, Math.floor(customization?.cargoPodCount ?? defaultPods)));
  for (let index = 0; index < cargoPodCount; index++) {
    const x = cargoPodCount === 1 ? 0 : (index / (cargoPodCount - 1) - 0.5) * width * 0.66;
    box(group, `cargo-pod-${index + 1}`, width * 0.13, height * 0.24, length * 0.22,
      index % 2 ? dark : cargo, x, height * 0.25, -length * 0.01);
    const podInner = Math.abs(x) - width * 0.065, hullEdge = width * 0.26;
    if (wingStyle === 'none' && podInner > hullEdge) {
      const gap = podInner - hullEdge, side = Math.sign(x);
      box(group, `cargo-pylon-${index + 1}`, gap + width * 0.03, height * 0.08, length * 0.12,
        dark, side * (hullEdge + gap * 0.5), height * 0.3, -length * 0.01);
    }
  }

  for (const [side, x] of [['port', -width * 0.22], ['starboard', width * 0.22]] as const) {
    for (const [index, z] of [-length * 0.24, length * 0.26].entries()) {
      box(group, `landing-strut-${side}-${index + 1}`, width * 0.035, height * 0.25, length * 0.035,
        dark, x, height * 0.13, z);
      box(group, `landing-pad-${side}-${index + 1}`, width * 0.12, height * 0.025, length * 0.1,
        dark, x, height * 0.015, z);
    }
  }
  return group;
}
