import type {ComposerGraph} from './fauna-composer-rig.ts';
import type {ComposerSkin, ComposerCoatLayers} from './fauna-composer-mesh.ts';
import {buildComposerLodChain, composerAnatomyLodConstraints, COMPOSER_ANATOMY_LOD_VERSION, COMPOSER_LOD_CONSTRAINTS_VERSION, type ComposerLodLevel} from './fauna-composer-lod.ts';
import {canonicalComposerJson, type FaunaComposerBuildReceipt} from './fauna-composer-build-receipt.ts';

export const FAUNA_COMPOSER_RENDER_VERSION = 'fauna-composer-render-1';
export const FAUNA_COMPOSER_TIERS = ['near', 'middle', 'far'] as const;
export type FaunaComposerTier = typeof FAUNA_COMPOSER_TIERS[number];
export type FaunaComposerRenderSkin = Pick<ComposerSkin, 'positions'|'normals'|'colors'|'skinIndex'|'skinWeight'|'index'|'gloss'|'coatCrisp'|'coatLayers'> & {
  /** Immutable original skin revision, shared by every tier. */
  version: ComposerSkin['version'];
  /** Exact original vertex for every reduced vertex; null for the original mesh. */
  sourceVertex: Uint32Array | null;
};
export interface FaunaComposerSource {graph: ComposerGraph; skin: ComposerSkin; sourceVersion?: string}
export interface FaunaComposerBuildJob<D> {
  key: string; definition: D; tiers: readonly FaunaComposerTier[];
  /** Operational metadata only; does not change source construction or identity. */
  diagnosticRetry?: {failedFrame: number; currentFrame: number};
  /** Borrowed: a worker provider must COPY these arrays, never detach resident buffers. */
  loadedSource?: FaunaComposerSource;
}
export interface FaunaComposerBuildResult {
  key: string; source: FaunaComposerSource;
  levels: Partial<Record<FaunaComposerTier, FaunaComposerRenderSkin>>;
  buildMs: number;
  receipt?: FaunaComposerBuildReceipt;
}
export interface FaunaComposerSourceProvider<D> {
  /** Must return asynchronously (normally a single worker). One request is active at a time. */
  build(job: FaunaComposerBuildJob<D>, signal: AbortSignal): Promise<FaunaComposerBuildResult>;
  /** Fixed conservative reserve for bounded provider diagnostic records. */
  readonly diagnosticBytes?: number;
  diagnostics?(): unknown;
  dispose?(): void;
}
/** Full definition includes phenotype, IDs and provenance, not merely recipe text. */
export function faunaComposerSourceKey(definition: unknown, sourceVersion: string, presentation = 'realism-1'): string {
  return canonicalComposerJson([FAUNA_COMPOSER_RENDER_VERSION, sourceVersion, 'fauna-composer-graph-4', 'fauna-composer-skin-6', 'fauna-composer-lod-1', COMPOSER_LOD_CONSTRAINTS_VERSION, COMPOSER_ANATOMY_LOD_VERSION, presentation, definition]);
}
export function composerRenderSkin(skin: ComposerSkin): FaunaComposerRenderSkin {
  return {version: skin.version, positions: skin.positions, normals: skin.normals, colors: skin.colors,
    skinIndex: skin.skinIndex, skinWeight: skin.skinWeight, index: skin.index, gloss: skin.gloss,
    coatCrisp: skin.coatCrisp, coatLayers: skin.coatLayers, sourceVertex: null};
}
export function composerRenderLod(skin: ComposerSkin, level: ComposerLodLevel): FaunaComposerRenderSkin {
  if (!level.normals || !level.gloss) throw new Error('Composer LOD lost normals or gloss');
  const layers = skin.coatLayers;
  let coatLayers:ComposerCoatLayers|null=null;
  if(layers){
    const count=level.sourceVertex.length,c0=new Float32Array(count*3),c1=new Float32Array(count*3),c2=new Float32Array(count*3),sample=new Float32Array(count*4);
    for(let i=0;i<count;i++){
      const vertex=level.sourceVertex[i]!,from3=vertex*3,to3=i*3,from4=vertex*4,to4=i*4;
      c0[to3]=layers.c0[from3]!;c0[to3+1]=layers.c0[from3+1]!;c0[to3+2]=layers.c0[from3+2]!;
      c1[to3]=layers.c1[from3]!;c1[to3+1]=layers.c1[from3+1]!;c1[to3+2]=layers.c1[from3+2]!;
      c2[to3]=layers.c2[from3]!;c2[to3+1]=layers.c2[from3+1]!;c2[to3+2]=layers.c2[from3+2]!;
      sample[to4]=layers.sample[from4]!;sample[to4+1]=layers.sample[from4+1]!;sample[to4+2]=layers.sample[from4+2]!;sample[to4+3]=layers.sample[from4+3]!;
    }
    coatLayers={c0,c1,c2,sample};
  }
  return {version: skin.version, positions: level.positions, normals: level.normals, colors: level.colors,
    skinIndex: level.skinIndex, skinWeight: level.skinWeight, index: level.index, gloss: level.gloss,
    coatCrisp: skin.coatCrisp, coatLayers, sourceVertex: level.sourceVertex};
}
/** Run off the render thread. Reduction may stop above target to preserve anatomy. */
export function buildFaunaComposerLevels(source: FaunaComposerSource, targets: readonly [number, number] = [4500, 1500]): Record<FaunaComposerTier, FaunaComposerRenderSkin> {
  const chain = buildComposerLodChain(source.skin, targets, composerAnatomyLodConstraints(source.skin, source.graph));
  return {near: composerRenderSkin(source.skin), middle: composerRenderLod(source.skin, chain.levels[0]!), far: composerRenderLod(source.skin, chain.levels[1]!)};
}
/** A first coarse job need not allocate/copy an unused middle snapshot. The
 * reducer still starts from the same original skin and anatomic constraints. */
export function buildFaunaComposerRequestedLevels(source: FaunaComposerSource, tiers: readonly FaunaComposerTier[], targets: readonly [number, number] = [4500, 1500]): Partial<Record<FaunaComposerTier, FaunaComposerRenderSkin>> {
  const levels: Partial<Record<FaunaComposerTier, FaunaComposerRenderSkin>> = {};
  if (tiers.includes('near')) levels.near = composerRenderSkin(source.skin);
  const reduced = (['middle', 'far'] as const).filter(tier => tiers.includes(tier));
  if (reduced.length) {
    const chain = buildComposerLodChain(source.skin, reduced.map(tier => targets[tier === 'middle' ? 0 : 1]), composerAnatomyLodConstraints(source.skin, source.graph));
    reduced.forEach((tier, i) => {levels[tier] = composerRenderLod(source.skin, chain.levels[i]!);});
  }
  return levels;
}
/** Unique backing buffers, including source attributes that geometry does not upload. */
export function composerTypedBytes(value: unknown, externallyOwned: ReadonlySet<ArrayBufferLike> = new Set()): number {
  const buffers = new Set<ArrayBufferLike>(), seen = new Set<object>();
  function visit(v: unknown): void {
    if (!v || typeof v !== 'object' || seen.has(v)) return; seen.add(v);
    if (v instanceof ArrayBuffer || (typeof SharedArrayBuffer !== 'undefined' && v instanceof SharedArrayBuffer)) {
      if (!externallyOwned.has(v)) buffers.add(v); return;
    }
    if (ArrayBuffer.isView(v)) {if (!externallyOwned.has(v.buffer)) buffers.add(v.buffer); return;}
    for (const child of Object.values(v)) visit(child);
  }
  visit(value); let bytes = 0; for (const buffer of buffers) bytes += buffer.byteLength; return bytes;
}
export function validateComposerRenderSkin(skin: FaunaComposerRenderSkin, bones: number): void {
  const n = skin.positions.length / 3;
  if (!Number.isInteger(n) || n < 1 || skin.index.length % 3 || !skin.index.length ||
      skin.normals.length !== n * 3 || skin.colors.length !== n * 3 || skin.gloss.length !== n ||
      skin.skinIndex.length !== n * 4 || skin.skinWeight.length !== n * 4 ||
      (skin.sourceVertex !== null && skin.sourceVertex.length !== n)) throw new Error('Invalid Composer render attribute lengths');
  for (const data of [skin.positions, skin.normals, skin.colors, skin.gloss, skin.skinWeight]) for (const x of data) if (!Number.isFinite(x)) throw new Error('Non-finite Composer render attribute');
  for (const index of skin.index) if (!Number.isInteger(index) || index < 0 || index >= n) throw new Error('Composer index exceeds vertices');
  for (let v = 0; v < n; v++) {
    let sum = 0; for (let k = 0; k < 4; k++) {const j = v * 4 + k;
      const bone=skin.skinIndex[j]!;
      if (!Number.isInteger(bone) || bone<0 || bone>=bones || skin.skinWeight[j]!<0) throw new Error('Composer weight references invalid bone'); sum += skin.skinWeight[j]!;}
    if (Math.abs(sum - 1) > 1e-4) throw new Error('Composer skin weights are not normalized');
  }
  if (!!skin.coatCrisp !== !!skin.coatLayers) throw new Error('Composer crisp coat layers missing');
  if (skin.coatLayers) {
    for (const name of ['c0', 'c1', 'c2', 'sample'] as const) {
      if (!Object.prototype.hasOwnProperty.call(skin.coatLayers, name)) throw new Error('Composer crisp coat attribute missing');
    }
    for (const [name, data] of Object.entries(skin.coatLayers)) {
      if (!data || typeof data.some !== 'function' || data.length !== n * (name === 'sample' ? 4 : 3) || data.some((x: number) => !Number.isFinite(x))) throw new Error('Invalid Composer crisp coat attribute');
    }
  }
}
/** Proof of identity through reduction: every rendered attribute is an exact
 * surviving original vertex. Positions, joints and appearance cannot come from another animal. */
export function validateComposerRenderLod(source: ComposerSkin, level: FaunaComposerRenderSkin): void {
  const n = level.positions.length / 3, original = source.positions.length / 3;
  if (level.sourceVertex === null && n !== original) throw new Error('Original Composer tier has a different vertex count');
  const arrays: [Float32Array | Uint16Array, Float32Array | Uint16Array, number][] = [
    [source.positions, level.positions, 3], [source.normals, level.normals, 3], [source.colors, level.colors, 3],
    [source.skinIndex, level.skinIndex, 4], [source.skinWeight, level.skinWeight, 4], [source.gloss, level.gloss, 1],
  ];
  if (JSON.stringify(source.coatCrisp) !== JSON.stringify(level.coatCrisp)) throw new Error('LOD coat parameters changed');
  if (source.coatLayers) {
    if (!level.coatLayers) throw new Error('LOD coat layers missing');
    for (const key of ['c0', 'c1', 'c2', 'sample'] as const) arrays.push([source.coatLayers[key], level.coatLayers[key], key === 'sample' ? 4 : 3]);
  }
  const comparisons = level.sourceVertex === null ? arrays.filter(([a, b]) => a !== b) : arrays;
  if (!comparisons.length && level.sourceVertex === null) return;
  for (let v = 0; v < n; v++) {
    const sv = level.sourceVertex === null ? v : level.sourceVertex[v];
    if (typeof sv !== 'number' || !Number.isInteger(sv) || sv < 0 || sv >= original) throw new Error('LOD source vertex outside original animal');
    for (const [a, b, width] of comparisons) for (let k = 0; k < width; k++) if (!Object.is(a[sv * width + k], b[v * width + k])) throw new Error('LOD attribute differs from original Composer animal');
  }
}
