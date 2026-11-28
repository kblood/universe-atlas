import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createShipCraftModel } from '../src/ship-lab/craft-model.ts';

function modelSignature(root) {
  const rows = [];
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    rows.push({
      name: object.name,
      geometry: object.geometry.type,
      vertices: Array.from(object.geometry.getAttribute('position').array),
      position: object.position.toArray(),
      rotation: object.rotation.toArray(),
      scale: object.scale.toArray(),
      materials: materials.map(material => ({
        color: material.color?.getHex(),
        emissive: material.emissive?.getHex(),
      })),
    });
  });
  return rows;
}

test('the same authored craft always produces the same shared model and stays inside its saved envelope', () => {
  const spec = {
    id: 'midge-07', style: 'custom', widthM: 6, lengthM: 18, heightM: 4.25,
    customization: { wing: 'swept', engineCount: 4, cargoPodCount: 4 },
  };
  const first = createShipCraftModel(spec), second = createShipCraftModel(spec);
  assert.deepEqual(modelSignature(second), modelSignature(first), 'Ship Lab and SpaceshipLab use this same deterministic geometry recipe');
  assert.equal(first.userData.craftId, 'midge-07');
  assert.equal(first.userData.craftVisualVersion, 2);
  const bounds = new THREE.Box3().setFromObject(first);
  const size = bounds.getSize(new THREE.Vector3());
  assert.ok(size.x <= spec.widthM + 1e-6, `width ${size.x} m exceeds ${spec.widthM} m`);
  assert.ok(size.y <= spec.heightM + 1e-6, `height ${size.y} m exceeds ${spec.heightM} m`);
  assert.ok(size.z <= spec.lengthM + 1e-6, `length ${size.z} m exceeds ${spec.lengthM} m`);
  const names = modelSignature(first).map(part => part.name);
  assert.ok(names.includes('wing'));
  assert.equal(names.filter(name => /^engine-\d+$/.test(name)).length, 4);
  assert.equal(names.filter(name => name.startsWith('cargo-pod-')).length, 4);
});

test('stock profiles retain their distinct wing and cargo defaults in the shared builder', () => {
  const interceptor = createShipCraftModel({ style: 'interceptor', widthM: 6, lengthM: 14, heightM: 3.5 });
  const hauler = createShipCraftModel({ style: 'hauler', widthM: 8, lengthM: 16, heightM: 4 });
  const shuttle = createShipCraftModel({ style: 'shuttle', widthM: 6, lengthM: 12, heightM: 3 });
  assert.ok(modelSignature(interceptor).some(part => part.name === 'wing'));
  assert.equal(modelSignature(hauler).filter(part => part.name.startsWith('cargo-pod-')).length, 3);
  assert.ok(modelSignature(shuttle).some(part => part.name === 'wing'));
  assert.equal(interceptor.userData.craftHullShape, 'delta');
  assert.equal(shuttle.userData.craftHullShape, 'capsule');
  assert.equal(hauler.userData.craftHullShape, 'fuselage');
  assert.throws(() => createShipCraftModel({ widthM: 0, lengthM: 12, heightM: 3 }), /finite and positive/);
});

test('custom hull silhouettes are distinct, deterministic and contained in the hangar envelope', () => {
  const shapes = [
    ['fuselage', 'BoxGeometry'], ['delta', 'ExtrudeGeometry'], ['capsule', 'CapsuleGeometry'],
  ];
  for (const [hullShape, geometry] of shapes) {
    const spec = { style: 'custom', widthM: 8, lengthM: 16, heightM: 4,
      customization: { hullShape, wing: 'none', engineCount: 2, cargoPodCount: 0 } };
    const first = createShipCraftModel(spec), second = createShipCraftModel(spec);
    assert.equal(first.userData.craftHullShape, hullShape);
    assert.equal(first.getObjectByName('hull').geometry.type, geometry);
    assert.deepEqual(modelSignature(second), modelSignature(first), `${hullShape} geometry is deterministic`);
    const size = new THREE.Box3().setFromObject(first).getSize(new THREE.Vector3());
    assert.ok(size.x <= spec.widthM + 1e-6, `${hullShape} width ${size.x} m exceeds ${spec.widthM} m`);
    assert.ok(size.y <= spec.heightM + 1e-6, `${hullShape} height ${size.y} m exceeds ${spec.heightM} m`);
    assert.ok(size.z <= spec.lengthM + 1e-6, `${hullShape} length ${size.z} m exceeds ${spec.lengthM} m`);
  }
  assert.throws(() => createShipCraftModel({ style: 'custom', widthM: 8, lengthM: 16, heightM: 4,
    customization: { hullShape: 'sphere', wing: 'none', engineCount: 2, cargoPodCount: 0 } }), /Unsupported spacecraft hull silhouette/);
});

test('swept wings fit the full berth envelope on a wide, short craft', () => {
  const craft = createShipCraftModel({
    style: 'custom', widthM: 18, lengthM: 4, heightM: 4,
    customization: { wing: 'swept', engineCount: 2, cargoPodCount: 0 },
  });
  const size = new THREE.Box3().setFromObject(craft).getSize(new THREE.Vector3());
  assert.ok(size.x <= 18 + 1e-6, `width ${size.x} m exceeds the craft envelope`);
  assert.ok(size.z <= 4 + 1e-6, `length ${size.z} m exceeds the craft envelope`);
  assert.ok(Math.abs(new THREE.Box3().setFromObject(craft).min.x + size.x * 0.5) <= 1e-6,
    'port and starboard swept wing tips stay symmetric around the hull centerline');
});

test('landing gear, engine glows and wingless custom modules attach to the hull', () => {
  const spec = {
    style: 'custom', widthM: 6, lengthM: 18, heightM: 4.25,
    customization: { wing: 'none', engineCount: 4, cargoPodCount: 4 },
  };
  const craft = createShipCraftModel(spec), part = name => craft.getObjectByName(name);
  const bounds = name => new THREE.Box3().setFromObject(part(name));
  const hull = bounds('hull');
  for (const name of ['landing-strut-port-1', 'landing-strut-port-2', 'landing-strut-starboard-1', 'landing-strut-starboard-2']) {
    assert.ok(Math.abs(bounds(name).max.y - hull.min.y) <= 1e-6, `${name} meets the hull underside`);
  }
  for (let index = 1; index <= 4; index++) {
    const engine = bounds(`engine-${index}`), exhaust = bounds(`engine-glow-${index}`);
    assert.ok(Math.abs(engine.max.z - exhaust.min.z) <= 1e-6, `engine ${index} exhaust meets its housing`);
    if (index === 1 || index === 4) {
      assert.ok(bounds(`engine-pylon-${index}`).intersectsBox(hull), `engine ${index} pylon reaches the hull`);
      assert.ok(bounds(`engine-pylon-${index}`).intersectsBox(bounds(`engine-${index}`)), `engine ${index} pylon reaches its housing`);
      assert.ok(bounds(`cargo-pylon-${index}`).intersectsBox(hull), `cargo pod ${index} pylon reaches the hull`);
      assert.ok(bounds(`cargo-pylon-${index}`).intersectsBox(bounds(`cargo-pod-${index}`)), `cargo pod ${index} pylon reaches its container`);
    }
  }
  const modelBounds = new THREE.Box3().setFromObject(craft).getSize(new THREE.Vector3());
  assert.ok(modelBounds.x <= spec.widthM + 1e-6 && modelBounds.z <= spec.lengthM + 1e-6,
    'all mounts and exhaust panels remain inside the design envelope');
});

test('swept wings keep aft engine housings connected to the hull', () => {
  const craft = createShipCraftModel({
    style: 'interceptor', widthM: 6, lengthM: 14, heightM: 3.5,
    customization: { wing: 'swept', engineCount: 2, cargoPodCount: 0 },
  });
  const hull = new THREE.Box3().setFromObject(craft.getObjectByName('hull'));
  for (const index of [1, 2]) {
    const pylon = new THREE.Box3().setFromObject(craft.getObjectByName(`engine-pylon-${index}`));
    assert.ok(pylon.intersectsBox(hull), `swept craft engine ${index} pylon reaches the hull`);
    assert.ok(pylon.intersectsBox(new THREE.Box3().setFromObject(craft.getObjectByName(`engine-${index}`))),
      `swept craft engine ${index} pylon reaches the engine`);
  }
});
