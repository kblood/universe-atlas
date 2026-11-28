import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

// These are the generator's direct inputs, including modules loaded through
// its constructed SRC URL. Keep the reviewed static-import closure below in
// sync; the provenance test checks for missing relative imports.
export const CLIMATE_REPORT_INPUTS=Object.freeze([
  'scripts/climate-calibration-report.mjs',
  'scripts/climate-report-artifacts.mjs',
  'scripts/climate-report-computation.mjs',
  'scripts/climate-report-output.mjs',
  'scripts/climate-report-provenance.mjs',
  'src/address.ts',
  'src/biosphere-model.ts',
  'src/catalog.ts',
  'src/creature-model.ts',
  'src/det-math.ts',
  'src/galaxy-field.ts',
  'src/inland-rivers.ts',
  'src/lod-ladder.ts',
  'src/mountain-assembly.ts',
  'src/mountain-carving.ts',
  'src/mountain-envelope.ts',
  'src/mountain-layout.ts',
  'src/mountain-rock-detail.ts',
  'src/ocean-volume.ts',
  'src/planet-craters.ts',
  'src/planet-geophysics.ts',
  'src/planet-landforms.ts',
  'src/regional-landform.ts',
  'src/river-physical-field.ts',
  'src/river-sample.ts',
  'src/river-surface-bank.ts',
  'src/river-surface-conform.ts',
  'src/river-surface.ts',
  'src/river-types.ts',
  'src/stellar-evolution.ts',
  'src/surface-biomes.ts',
  'src/surface-climate.ts',
  'src/surface-roughness.ts',
  'src/terrain.ts',
  'src/world-surface.ts',
  'src/world-time.ts',
  'tests/harness-sites.mjs',
  'tests/helpers/surface-biomes-1-legacy.mjs',
].sort());

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');

export function climateReportProvenance(root){
  const files=CLIMATE_REPORT_INPUTS.map(path=>({path,sha256:digest(readFileSync(join(root,path)))}));
  return {
    schema:'universe-atlas.climate-report-provenance',
    version:2,
    scope:'direct-and-static-import-closure',
    sha256:digest(JSON.stringify(files)),
    files,
  };
}
