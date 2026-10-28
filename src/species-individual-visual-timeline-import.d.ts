import type {BiologicalPackage} from './species-biological-package.ts';
import type {JsonObject} from './species-composition-sources.ts';

export const SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION: 'species-individual-visual-timeline-1';
export const ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_BYTES: number;
export const ATLAS_INDIVIDUAL_VISUAL_TIMELINE_MAX_ZIP_BYTES: number;
export interface AtlasIndividualVisualTimelineRef {id: string; revision: number}
export interface AtlasIndividualVisualTimelineSegment {
  id: string; label: string;
  interval: {axis: 'big-bang-nanoseconds'; validFromNs: string; validUntilNs: string|null};
  representation: AtlasIndividualVisualTimelineRef; rationale: string;
}
export interface AtlasIndividualVisualTimeline {
  version: typeof SPECIES_INDIVIDUAL_VISUAL_TIMELINE_VERSION; id: string; revision: number; rationale: string;
  meaning: 'authored-individual-representation-schedule'; integrationStatus: 'proposal-only';
  species: AtlasIndividualVisualTimelineRef; individual: AtlasIndividualVisualTimelineRef;
  source: {speciesBundleSha256: string}; segments: readonly AtlasIndividualVisualTimelineSegment[];
  claims: Readonly<{sourceBytesVerified:false;rightsVerified:false;representationRuntimeVerified:false;
    growthSimulated:false;biologicalStageVerified:false;causalTransitionEstablished:false;populationChanged:false}>;
}
export interface AtlasIndividualVisualTimelineResult {
  status: 'exact-source-context-reviewed';
  outcome: 'selected-glb'|'selected-recipe-reference'|'unassigned-gap'|'individual-inactive';
  timeline: AtlasIndividualVisualTimeline; sampleNs: string;
  segment: AtlasIndividualVisualTimelineSegment|null; representation: JsonObject|null;
  candidate: {representation: JsonObject; bytes: Uint8Array}|null;
  originalTimelineBytes: Uint8Array; originalTimelineSha256: string; biological: BiologicalPackage;
  pins: {timeline: {sha256: string; byteLength: number}; biologicalZip: {sha256: string; byteLength: number}; speciesBundle: {sha256: string; byteLength: number}};
  checks: {timelineDeclaration:'exact-supported-version';bundle:'exact-original-bundle-bytes';individual:'exact-named-individual';
    segment:'exact-sample-or-explicit-gap';artifactBytes:'complete-biological-package-closure';rightsVerified:false;
    biologicalStageVerified:false;growthSimulated:false;populationChanged:false;residenceEstablished:false};
}
export function reviewAtlasIndividualVisualTimeline(input: {
  timelineBytes: Uint8Array; biologicalZipBytes: Uint8Array; expectedSpeciesBundleSha256: string;
  species: AtlasIndividualVisualTimelineRef; individual: AtlasIndividualVisualTimelineRef;
  sampleNs: string; current?: () => boolean;
}): Promise<AtlasIndividualVisualTimelineResult>;
