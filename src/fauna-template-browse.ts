import * as THREE from 'three';
import type { FaunaTemplateInstance } from './fauna-template.ts';
import { createFaunaTemplateMotion } from './fauna-template-motion.ts';

type Point = [number, number, number];
const tuple = (p: THREE.Vector3): Point => [p.x, p.y, p.z];
const axis = new THREE.Vector3(0, 0, 1);
const smooth = (x: number) => x * x * (3 - 2 * x);
/** Authored animation limits, not a claim about measured biological ROM. */
export const FAUNA_BROWSE_ANGLES = Object.freeze({ neck1: -.32, neck2: -.24, head: .08 });

/** A deterministic foliage browse along a measured, bounded neck arc.
 * Capture after applying morphology; recreate after changing controls.
 * Heights and planning points use model metres. World placement is reported
 * separately. This does not promise that a short neck can graze at floor level,
 * and the current skeleton has no independently animated jaw. */
export function createFaunaTemplateBrowse(instance: FaunaTemplateInstance) {
  const idle = createFaunaTemplateMotion(instance), { root, bones } = instance;
  const controls = JSON.stringify(instance.controls());
  const chain = (['neck1', 'neck2', 'head'] as const).map(name => {
    const bone = bones.get(name); if (!bone) throw new Error(`Browse missing joint ${name}`);
    return { name, bone };
  });
  if (chain[1]!.bone.parent !== chain[0]!.bone || chain[2]!.bone.parent !== chain[1]!.bone) throw new Error('Browse requires the authored neck1/neck2/head chain');
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), rootQuaternionInverse = root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const rest = chain.map(({ bone }) => ({
    point: bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverse),
    quaternion: bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQuaternionInverse),
  }));
  const supportScratch = new THREE.Vector3();
  let support: { part: THREE.SkinnedMesh; index: number; point: THREE.Vector3; headWeight: number } | undefined;
  root.traverse(object => {
    const part = object as THREE.SkinnedMesh; if (!part.isSkinnedMesh) return;
    const ids = part.geometry.getAttribute('skinIndex'), weights = part.geometry.getAttribute('skinWeight');
    const headInfluence = part.skeleton.bones.map(bone => bone.name === 'head');
    for (let index = 0; index < part.geometry.attributes.position!.count; index++) {
      let headWeight = 0;
      for (let slot = 0; slot < 4; slot++) if (headInfluence[ids.getComponent(index, slot)]) headWeight += weights.getComponent(index, slot);
      if (headWeight < .95) continue;
      const point = part.getVertexPosition(index, supportScratch).applyMatrix4(part.matrixWorld).applyMatrix4(inverse);
      if (!support) support = { part, index, point: point.clone(), headWeight };
      else if (point.x > support.point.x) { support.part = part; support.index = index; support.point.copy(point); support.headWeight = headWeight; }
    }
  });
  if (!support || support.point.x <= rest[2]!.point.x) throw new Error('Browse requires an anterior head-weighted muzzle support vertex');
  const muzzle = support;
  const segments = [rest[1]!.point.clone().sub(rest[0]!.point), rest[2]!.point.clone().sub(rest[1]!.point), muzzle.point.clone().sub(rest[2]!.point)];
  if (segments.some(p => p.length() < 1e-5)) throw new Error('Browse requires nonzero measured neck and muzzle lengths');
  const scratch = new THREE.Vector3();
  const modelRotation = new THREE.Quaternion();
  const rootRotation = new THREE.Quaternion(), worldRotation = new THREE.Quaternion();
  const parentRotation = new THREE.Quaternion();
  const actualWorldScratch = new THREE.Vector3(), actualScratch = new THREE.Vector3(), rootInverseScratch = new THREE.Matrix4();
  const plannedHeightScratch = new THREE.Vector3(), plannedTargetScratch = new THREE.Vector3();
  function planned(amount: number, target = new THREE.Vector3()) {
    const p = target.copy(rest[0]!.point); let angle = 0;
    for (let i = 0; i < chain.length; i++) { const { name } = chain[i]!; angle += FAUNA_BROWSE_ANGLES[name] * amount; p.add(scratch.copy(segments[i]!).applyAxisAngle(axis, angle)); }
    return p;
  }
  const high = planned(0), low = planned(1);
  if (!(low.y < high.y)) throw new Error('Browse profile does not lower the measured muzzle');
  let previous = high.y;
  for (let i = 1; i <= 32; i++) { const height = planned(i / 32, plannedHeightScratch).y; if (height >= previous) throw new Error('Browse height arc must be monotonic'); previous = height; }
  function amountForHeight(height: number) {
    if (height >= high.y) return 0;
    if (height <= low.y) return 1;
    let a = 0, b = 1;
    for (let i = 0; i < 32; i++) { const mid = (a + b) / 2; if (planned(mid, plannedHeightScratch).y > height) a = mid; else b = mid; }
    return (a + b) / 2;
  }
  const cycleS = 8;
  return {
    measurements: {
      cycleS, neckSegmentLengthsM: [segments[0]!.length(), segments[1]!.length()], headToMuzzleLengthM: segments[2]!.length(),
      foliageHeightRangeM: [low.y, high.y] as [number, number], neutralMuzzle: tuple(high), lowerMuzzle: tuple(low),
      support: { part: muzzle.part.name, vertex: muzzle.index, headWeight: muzzle.headWeight },
      angleLimitsRadians: FAUNA_BROWSE_ANGLES,
    },
    update(time: number, options: { foliageHeightM?: number } = {}) {
      if (!Number.isFinite(time) || !Number.isFinite(options.foliageHeightM ?? low.y)) throw new Error('Browse time and foliage height must be finite');
      if (JSON.stringify(instance.controls()) !== controls) throw new Error('Recreate browse after changing morphology');
      const phase = ((time % cycleS) + cycleS) % cycleS / cycleS;
      const blend = phase < .25 ? smooth(phase / .25) : phase <= .70 ? 1 : 1 - smooth((phase - .70) / .30);
      const requestedHeightM = options.foliageHeightM ?? low.y;
      const reachableHeightM = THREE.MathUtils.clamp(requestedHeightM, low.y, high.y);
      const targetHeightM = high.y + (reachableHeightM - high.y) * blend;
      const amount = amountForHeight(targetHeightM), target = planned(amount, plannedTargetScratch);
      const base = idle.update(phase * cycleS, { gait: 'idle', inPlace: true });
      root.getWorldQuaternion(rootRotation);
      let angle = 0;
      const angles: Record<string, number> = {};
      for (let i = 0; i < chain.length; i++) {
        const { name, bone } = chain[i]!;
        angles[name] = FAUNA_BROWSE_ANGLES[name] * amount; angle += angles[name]!;
        modelRotation.setFromAxisAngle(axis, angle).multiply(rest[i]!.quaternion);
        worldRotation.copy(rootRotation).multiply(modelRotation);
        bone.parent!.getWorldQuaternion(parentRotation).invert().multiply(worldRotation);
        bone.quaternion.copy(parentRotation);
        root.updateMatrixWorld(true);
      }
      // Also refresh conservative bounds after changing the neck rotations.
      const poseCorrectives = instance.updatePoseCorrectives();
      muzzle.part.getVertexPosition(muzzle.index, actualWorldScratch).applyMatrix4(muzzle.part.matrixWorld);
      rootInverseScratch.copy(root.matrixWorld).invert();
      const actual = actualScratch.copy(actualWorldScratch).applyMatrix4(rootInverseScratch);
      return {
        time, phase, state: blend === 1 ? 'feeding' as const : 'reaching' as const, blend, angles, base, poseCorrectives,
        requestedHeightM, reachableHeightM, heightClampErrorM: Math.abs(requestedHeightM - reachableHeightM),
        plannedMuzzle: tuple(target), actualMuzzle: tuple(actual), worldMuzzle: tuple(actualWorldScratch),
        reachResidualM: actual.distanceTo(target), heightResidualM: Math.abs(actual.y - targetHeightM),
      };
    },
  };
}
