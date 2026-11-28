/** Freshly bind one Species visual timeline sample to an annual named preview. */
import {reviewAtlasAnnualIndividualPreview,type AtlasAnnualIndividualPreviewReview,type AtlasAnnualIndividualPreviewSources} from './atlas-settlement-annual-individual-preview.ts';
import {reviewAtlasIndividualVisualTimeline} from './species-individual-visual-timeline-import.ts';
import {refKey,type JsonObject} from './species-composition-sources.ts';

export const ATLAS_ANNUAL_INDIVIDUAL_TIMELINE_REVIEW_VERSION='atlas-annual-individual-timeline-review-1';
export type AtlasAnnualIndividualTimelineSelection=Readonly<{
  version:typeof ATLAS_ANNUAL_INDIVIDUAL_TIMELINE_REVIEW_VERSION;
  status:'exact-source-context-reviewed';
  outcome:'selected-glb';
  timeline:{id:string;revision:number;sha256:string;byteLength:number};
  sampleNs:string;
  segment:{id:string;label:string;interval:{validFromNs:string;validUntilNs:string|null}};
  representation:{id:string;revision:number};
  checks:{sameAnnualSample:true;sameNamedIndividual:true;sameSelectedGlb:true;rightsVerified:false;biologicalStageVerified:false;growthSimulated:false;populationChanged:false;residenceEstablished:false};
}>;
export type AtlasAnnualIndividualTimelinePreviewReview=AtlasAnnualIndividualPreviewReview&{visualTimeline:AtlasAnnualIndividualTimelineSelection};
const need=(ok:unknown,message:string):void=>{if(!ok)throw new TypeError(`Atlas annual individual timeline: ${message}`);};
const sameRef=(a:JsonObject,b:JsonObject)=>refKey(a)===refKey(b);

/** Reopens the annual preview sources and Species timeline together. A visual
 * can pass only if the exact sample selects a GLB and its subject/revision is
 * the same one already chosen in the annual preview proposal. No fallback,
 * interpolation or closest-segment behavior is provided. */
export async function reviewAtlasAnnualIndividualTimelinePreview(
  previewValue:unknown,timelineInput:Uint8Array,input:AtlasAnnualIndividualPreviewSources,current:()=>boolean=()=>true
):Promise<AtlasAnnualIndividualTimelinePreviewReview>{
  need(timelineInput instanceof Uint8Array&&timelineInput.length>0&&timelineInput.length<=1024*1024,'timeline JSON missing or over 1 MiB');
  need(input.biologicalBytes instanceof Uint8Array,'individual biological ZIP required');
  const timelineBytes=timelineInput.slice(),biologicalBytes=input.biologicalBytes.slice(),stable={...input,biologicalBytes};
  const annual=await reviewAtlasAnnualIndividualPreview(previewValue,stable,current);need(current(),'annual review retired');
  const selected=await reviewAtlasIndividualVisualTimeline({timelineBytes,biologicalZipBytes:biologicalBytes,
    expectedSpeciesBundleSha256:annual.proposal.sources.speciesBundle.sha256,
    species:annual.proposal.selection.species,individual:annual.proposal.selection.individual,
    sampleNs:annual.proposal.context.sampleNs,current});need(current(),'timeline review retired');
  if(selected.outcome!=='selected-glb'||!selected.segment||!selected.representation||!selected.candidate)throw new TypeError('Atlas annual individual timeline: the exact annual sample has no active GLB segment');
  need(sameRef(selected.representation,annual.representation),'timeline-selected representation differs from the annual preview selection');
  const visualTimeline=Object.freeze({version:ATLAS_ANNUAL_INDIVIDUAL_TIMELINE_REVIEW_VERSION,status:'exact-source-context-reviewed' as const,outcome:'selected-glb' as const,
    timeline:Object.freeze({id:selected.timeline.id,revision:selected.timeline.revision,sha256:selected.pins.timeline.sha256,byteLength:selected.pins.timeline.byteLength}),
    sampleNs:selected.sampleNs,segment:Object.freeze({id:selected.segment.id,label:selected.segment.label,interval:Object.freeze({validFromNs:selected.segment.interval.validFromNs,validUntilNs:selected.segment.interval.validUntilNs})}),
    representation:Object.freeze({id:selected.representation.id as string,revision:selected.representation.revision as number}),
    checks:Object.freeze({sameAnnualSample:true as const,sameNamedIndividual:true as const,sameSelectedGlb:true as const,rightsVerified:false as const,biologicalStageVerified:false as const,growthSimulated:false as const,populationChanged:false as const,residenceEstablished:false as const})});
  return Object.assign(annual,{visualTimeline});
}
