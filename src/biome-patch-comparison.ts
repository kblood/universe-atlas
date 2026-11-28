import type {BiomePatch} from './biome-ecology.ts';
import {BIOME_DEFINITIONS,normalizeBiomePatchConfig} from './biome-ecology.ts';

const biomeIds=new Set(BIOME_DEFINITIONS.map(biome=>biome.id));

export type BiomePatchMetrics = Pick<BiomePatch,
  'version'|'config'|'digest'|'areaHa'|'counts'|'recipeCounts'|'rejected'|'canopyCoverEstimate'|'groundCoverEstimate'>;

function requireFinite(name:string,value:number) {
  if(!Number.isFinite(value))throw new Error(`${name} must be finite`);
}

function requireCount(name:string,value:number) {
  if(!Number.isSafeInteger(value)||value<0)throw new Error(`${name} must be a non-negative safe integer`);
}

function requireText(name:string,value:unknown) {
  if(typeof value!=='string'||value.trim().length===0)throw new Error(`${name} must be a non-empty string`);
}

function snapshot(value:BiomePatchMetrics):BiomePatchMetrics {
  if(!value||typeof value!=='object')throw new Error('Biome patch comparison metrics are required');
  requireText('version',value.version);
  if(typeof value.digest!=='string'||!/^[a-f0-9]{16}$/.test(value.digest))throw new Error('digest must be a 16-character lowercase hexadecimal generator digest');
  if(!value.config||typeof value.config!=='object'||Array.isArray(value.config))throw new Error('config must be an object');
  requireText('config.seed',value.config.seed);
  requireText('config.biome',value.config.biome);
  if(!biomeIds.has(value.config.biome))throw new Error('config.biome must be a known biome ID');
  if(value.config.blendBiome!==undefined){
    requireText('config.blendBiome',value.config.blendBiome);
    if(!biomeIds.has(value.config.blendBiome))throw new Error('config.blendBiome must be a known biome ID');
  }
  for(const key of ['sizeM','originX','originZ'] as const)
    if(value.config[key]!==undefined)requireFinite(`config.${key}`,value.config[key]!);
  const config=normalizeBiomePatchConfig(value.config);
  requireFinite('areaHa',value.areaHa);
  if(value.areaHa<=0)throw new Error('areaHa must be positive');
  requireFinite('canopyCoverEstimate',value.canopyCoverEstimate);
  if(value.canopyCoverEstimate<0||value.canopyCoverEstimate>1)throw new Error('canopyCoverEstimate must be between 0 and 1');
  requireFinite('groundCoverEstimate',value.groundCoverEstimate);
  if(value.groundCoverEstimate<0||value.groundCoverEstimate>1)throw new Error('groundCoverEstimate must be between 0 and 1');
  requireCount('counts.tree',value.counts?.tree);
  requireCount('counts.shrub',value.counts?.shrub);
  requireCount('counts.grass',value.counts?.grass);
  requireCount('counts.rock',value.counts?.rock);
  if(!value.recipeCounts||typeof value.recipeCounts!=='object'||Array.isArray(value.recipeCounts))throw new Error('recipeCounts must be an object');
  for(const [id,count] of Object.entries(value.recipeCounts)){
    if(!id)throw new Error('recipeCounts must use non-empty recipe IDs');
    requireCount(`recipeCounts.${id}`,count);
  }
  requireCount('rejected.competition',value.rejected?.competition);
  return {
    version:value.version,
    config,
    digest:value.digest,
    areaHa:value.areaHa,
    counts:{...value.counts},
    recipeCounts:{...value.recipeCounts},
    rejected:{...value.rejected},
    canopyCoverEstimate:value.canopyCoverEstimate,
    groundCoverEstimate:value.groundCoverEstimate,
  };
}

/** Build a detached metrics-only artifact for two complete applied patches. */
export function createBiomePatchComparison(referenceInput:BiomePatchMetrics,currentInput:BiomePatchMetrics) {
  const reference=snapshot(referenceInput),current=snapshot(currentInput);
  const recipeIds=[...new Set([...Object.keys(reference.recipeCounts),...Object.keys(current.recipeCounts)])].sort();
  return {
    schemaVersion:1,
    artifact:'biome-patch-comparison',
    differenceDirection:'current-minus-reference',
    scope:{
      patches:'metrics for complete applied patches',
      independentOf:['draft settings','visibility and recipe filters','camera'],
      placements:'Neither exported snapshot includes placement records; the comparison contains metrics only.',
      footprintEstimates:'projected recipe envelopes; not visible pixel coverage or measured ecological cover',
      recipeDifferences:'sorted union of recipe IDs; absent counts treated as zero',
      grassCounts:'grass patches, not individual organisms',
      competitionRejections:'candidates rejected by competition; not a measure of ecological quality or coverage',
      conditions:'Each patch retains its own generator version, configuration and area; differences are not normalized and do not establish matching experimental conditions.',
    },
    reference,
    current,
    differences:{
      areaHa:current.areaHa-reference.areaHa,
      counts:{
        tree:current.counts.tree-reference.counts.tree,
        shrub:current.counts.shrub-reference.counts.shrub,
        grass:current.counts.grass-reference.counts.grass,
        rock:current.counts.rock-reference.counts.rock,
      },
      recipeCounts:Object.fromEntries(recipeIds.map(id=>[id,(current.recipeCounts[id]??0)-(reference.recipeCounts[id]??0)])),
      rejected:{competition:current.rejected.competition-reference.rejected.competition},
      canopyFootprintPercentagePoints:(current.canopyCoverEstimate-reference.canopyCoverEstimate)*100,
      groundFootprintPercentagePoints:(current.groundCoverEstimate-reference.groundCoverEstimate)*100,
    },
  } as const;
}
