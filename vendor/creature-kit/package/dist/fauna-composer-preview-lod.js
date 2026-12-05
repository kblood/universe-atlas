import { buildComposerLodChain, composerAnatomyLodConstraints } from "./fauna-composer-lod.js";
/** Same original-vertex reduction as Atlas. A single requested tier is built
 * directly from the source, as in Atlas's requested-tier worker jobs. */
export function composerPreviewLod(skin, graph, target) {
    if (!Number.isInteger(target) || target < 1)
        throw new Error('LOD target must be a positive integer');
    const level = buildComposerLodChain(skin, [target], composerAnatomyLodConstraints(skin, graph)).levels[0];
    let coatLayers = null;
    if (skin.coatLayers) {
        const source = skin.coatLayers, c0 = new Float32Array(level.vertices * 3), c1 = new Float32Array(level.vertices * 3), c2 = new Float32Array(level.vertices * 3), sample = new Float32Array(level.vertices * 4);
        for (let i = 0; i < level.vertices; i++) {
            const vertex = level.sourceVertex[i], destination3 = i * 3, origin3 = vertex * 3;
            for (let k = 0; k < 3; k++) {
                c0[destination3 + k] = source.c0[origin3 + k];
                c1[destination3 + k] = source.c1[origin3 + k];
                c2[destination3 + k] = source.c2[origin3 + k];
            }
            const destination4 = i * 4, origin4 = vertex * 4;
            for (let k = 0; k < 4; k++)
                sample[destination4 + k] = source.sample[origin4 + k];
        }
        coatLayers = { c0, c1, c2, sample };
    }
    const sourceParts = new Map();
    for (const part of skin.parts) {
        let labels = sourceParts.get(part.part);
        if (!labels) {
            labels = new Map();
            sourceParts.set(part.part, labels);
        }
        if (!labels.has(part.label))
            labels.set(part.label, part);
    }
    return { ...skin, positions: level.positions, normals: level.normals, colors: level.colors, skinIndex: level.skinIndex, skinWeight: level.skinWeight, index: level.index, gloss: level.gloss,
        regions: Uint8Array.from(level.sourceVertex, i => skin.regions[i]), coatLayers,
        parts: level.parts.map(p => ({ ...p, part: p.part, bones: [...(sourceParts.get(p.part)?.get(p.label)?.bones ?? [])] })),
        vertexCount: level.vertices, triangleCount: level.triangles, debug: undefined };
}
