import { Matrix4, Quaternion, Vector3 } from 'three';
import { COMPOSER_MOTIONS } from "./fauna-composer-rig.js";
function assertFiniteMetadata(value, path = 'measurement') {
    if (typeof value === 'number') {
        if (!Number.isFinite(value))
            throw new Error(`Composer measurement metadata must be finite at ${path}`);
    }
    else if (Array.isArray(value)) {
        value.forEach((entry, index) => assertFiniteMetadata(entry, `${path}[${index}]`));
    }
    else if (value && typeof value === 'object') {
        for (const [key, entry] of Object.entries(value))
            assertFiniteMetadata(entry, `${path}.${key}`);
    }
}
/** Actual generated/skinned vertex bounds, kept distinct from nominal genome
 * dimensions. This audit helper never modifies source buffers or animation. */
export function measurePlanetComposerSource(source, pose) {
    const { graph, skin } = source, locomotion = graph.locomotion, p = new Vector3(), q = new Vector3(), result = new Vector3(), one = new Vector3(1, 1, 1);
    const finite = (values) => { for (let i = 0; i < values.length; i++)
        if (!Number.isFinite(values[i]))
            return false; return true; };
    if (![locomotion.period, locomotion.duty, locomotion.stride, locomotion.speed, locomotion.lift, locomotion.bob, locomotion.sway].every(Number.isFinite) ||
        locomotion.period <= 0 || locomotion.duty <= 0 || locomotion.duty > 1 || locomotion.stride < 0 || locomotion.speed < 0 || !Number.isFinite(locomotion.stride / locomotion.duty))
        throw new Error('Composer locomotion metadata must be finite and within measurement bounds');
    if (!Number.isSafeInteger(skin.vertexCount) || skin.vertexCount < 1 || skin.positions.length !== skin.vertexCount * 3 ||
        skin.skinIndex.length !== skin.vertexCount * 4 || skin.skinWeight.length !== skin.vertexCount * 4)
        throw new Error('Composer skin arrays do not match vertex count');
    if (!finite(skin.positions))
        throw new Error('Composer skin positions must be finite');
    if (!finite(skin.skinWeight))
        throw new Error('Composer skin weights must be finite');
    if (pose && (pose.positions.length !== graph.bones.length * 3 || pose.quaternions.length !== graph.bones.length * 4 || pose.radialScale.length !== graph.bones.length || pose.chordScale.length !== graph.bones.length))
        throw new Error('Pose does not match Composer source graph');
    if (pose && !COMPOSER_MOTIONS.includes(pose.motion))
        throw new Error('Pose motion must be supported');
    if (pose && (!finite(pose.positions) || !finite(pose.quaternions) || !finite(pose.radialScale) || !finite(pose.chordScale)))
        throw new Error('Pose values must be finite');
    if (pose && !Number.isFinite(pose.time))
        throw new Error('Pose time must be finite');
    if (pose)
        for (const bone of graph.bones) {
            if (bone.restPosition.length !== 3 || !finite(bone.restPosition))
                throw new Error('Composer bind positions must contain three finite values');
            if (bone.restQuaternion.length !== 4 || !finite(bone.restQuaternion))
                throw new Error('Composer bind quaternions must contain four finite values');
            if (Math.abs(Math.hypot(...bone.restQuaternion) - 1) > 1e-5)
                throw new Error('Composer bind quaternions must be normalized');
        }
    if (pose)
        for (let bone = 0; bone < graph.bones.length; bone++)
            if (pose.radialScale[bone] <= 0 || pose.chordScale[bone] <= 0)
                throw new Error('Pose scales must be positive');
    if (pose)
        for (let bone = 0; bone < graph.bones.length; bone++) {
            const offset = bone * 4;
            if (Math.abs(Math.hypot(pose.quaternions[offset], pose.quaternions[offset + 1], pose.quaternions[offset + 2], pose.quaternions[offset + 3]) - 1) > 1e-5)
                throw new Error('Pose quaternions must be normalized');
        }
    for (let v = 0; v < skin.vertexCount; v++) {
        let weightSum = 0;
        for (let k = 0; k < 4; k++) {
            const index = v * 4 + k, weight = skin.skinWeight[index];
            if (weight < 0 || weight > 1)
                throw new Error('Composer skin weights must be between 0 and 1');
            if (!Number.isSafeInteger(skin.skinIndex[index]) || skin.skinIndex[index] < 0 || skin.skinIndex[index] >= graph.bones.length)
                throw new Error('Composer skin bone index is outside the source graph');
            weightSum += weight;
        }
        if (Math.abs(weightSum - 1) > 1e-5)
            throw new Error('Composer skin weights must sum to 1 per vertex');
    }
    const matrices = pose ? graph.bones.map((b, i) => {
        const rest = new Matrix4().compose(new Vector3(...b.restPosition), new Quaternion(...b.restQuaternion), one).invert(), r = pose.radialScale[i];
        return new Matrix4().compose(new Vector3().fromArray(pose.positions, i * 3), new Quaternion().fromArray(pose.quaternions, i * 4), new Vector3(1, r, r * pose.chordScale[i])).multiply(rest);
    }) : null;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let v = 0; v < skin.vertexCount; v++) {
        p.fromArray(skin.positions, v * 3);
        result.copy(p);
        if (matrices) {
            result.set(0, 0, 0);
            for (let k = 0; k < 4; k++) {
                const w = skin.skinWeight[v * 4 + k];
                if (w)
                    result.addScaledVector(q.copy(p).applyMatrix4(matrices[skin.skinIndex[v * 4 + k]]), w);
            }
        }
        if (!Number.isFinite(result.x) || !Number.isFinite(result.y) || !Number.isFinite(result.z))
            throw new Error('Composer measurement produced non-finite bounds');
        min[0] = Math.min(min[0], result.x);
        min[1] = Math.min(min[1], result.y);
        min[2] = Math.min(min[2], result.z);
        max[0] = Math.max(max[0], result.x);
        max[1] = Math.max(max[1], result.y);
        max[2] = Math.max(max[2], result.z);
    }
    const report = { units: 'm', frame: 'Composer model space; +X forward, +Y up', motion: pose?.motion ?? 'bind', time: pose?.time ?? 0, bounds: { min, max },
        requested: graph.phenotype ? structuredClone(graph.phenotype.dimensions) : null,
        resolved: { bodyLength: graph.dims.bodyLength, torsoWidth: graph.dims.torsoWidth * 2, torsoHeight: graph.dims.torsoHeight * 2, neckLength: graph.dims.neckLength, headLength: graph.dims.headLength, headWidth: graph.dims.craniumWidth * 2,
            legs: graph.limbs.filter(l => l.kind === 'leg').map(l => ({ limb: l.index, reach: l.segments.reduce((a, b) => a + b, 0), footLength: l.footLength, footHeight: l.footHeight, rest: [...l.rest] })),
            stride: graph.locomotion.stride, cycleLength: graph.locomotion.stride / graph.locomotion.duty, speed: graph.locomotion.speed, period: graph.locomotion.period }, fit: graph.phenotypeFit ? structuredClone(graph.phenotypeFit) : null, constraints: graph.constraints.map(c => ({ ...c })) };
    assertFiniteMetadata(report);
    return report;
}
