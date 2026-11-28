import {AtlasSettlementIndividualMembershipWorkspace,retainedIndividualMembershipBytes,type RetainedSettlementIndividualMembership,type SettlementIndividualMembershipOwner} from './atlas-settlement-individual-membership-panel.ts';
import {AtlasSettlementIndividualArrangementWorkspace,retainedIndividualArrangementBytes,type RetainedSettlementIndividualArrangement,type SettlementIndividualArrangementOwner} from './atlas-settlement-individual-arrangement-panel.ts';
import {AtlasSettlementIndividualPreviewWorkspace,retainedIndividualPreviewBytes,sameIndividualPreviewOwner,
 type RetainedSettlementIndividualPreview,type SettlementIndividualPreviewOwner} from './atlas-settlement-individual-preview-panel.ts';
import {AtlasSettlementPlanWorkspace,retainedPlanBytes,type RetainedAtlasSettlementPlan,type AtlasPlanOwner} from './atlas-settlement-plan-panel.ts';
import {AtlasSettlementSpeciesIllustrationWorkspace,retainedSettlementSpeciesIllustrationBytes,type RetainedSettlementSpeciesIllustration,
  type SettlementSpeciesIllustrationOwner} from './atlas-settlement-species-presentation-panel.ts';
/** Memory-only, declared Atlas time binding of imported scenario observations.
 * This UI never supplies a CivilizationProvider, known snapshot or Atlas event. */
import {CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES, parseCivilizationAuthoringEnvelopeJson, type CivilizationAuthoringReview} from './civilization-authoring-envelope.ts';
import {decodeCivilizationObservationExport, CIVILIZATION_OBSERVATION_IMPORT_LIMITS,
  type CivilizationObservationEvent, type CivilizationObservationImport, type CivilizationObservationRow} from './civilization-observation-import.ts';
import type {CivilizationArcSnapshot} from './civilization-query.ts';
import {CIVILIZATION_ERAS} from './civilization-query.ts';
import {civilizationObservationIndexAt,civilizationObservationNeighborsAt} from './civilization-observation-time.ts';
import {civilizationArcTimelineSvg} from './civilization-observation-timeline.ts';
import {canRetainCivilizationObservationImport,CIVILIZATION_OBSERVATION_REGISTRY_LIMITS} from './civilization-observation-registry.ts';
import {CivRegistryMirrorMap} from './tardis-civ-bridge.ts';
import {formatAddress, parseAddress,type WorldVersions} from './address.ts';
import {YEAR_NS, type Ns} from './world-time.ts';
import {civilizationCanonicalPin,type CivilizationCanonicalPin} from './civilization-observation-canonical.ts';
import {reviewCivilizationAllocationAttachment,CIVILIZATION_ALLOCATION_MAX_BYTES,type CivilizationAllocationAttachment} from './civilization-allocation-import.ts';
import {allocationReviewHtml,allocationViewSelection} from './civilization-allocation-view.ts';
import {settlementSampleSelection,settlementSampleIdentities,settlementSampleTimelineHtml} from './civilization-settlement-sample-timeline.ts';
import {reviewCivilizationSpatialAttachment,CIVILIZATION_SPATIAL_LIMITS,type CivilizationSpatialAttachment} from './civilization-spatial-observation-import.ts';
import {createAtlasSettlementBinding,decodeAtlasSettlementBinding,reviewAtlasSettlementBinding,
  type AtlasSettlementBindingContext,type AtlasSettlementBindingReview,type AtlasSettlementBinding} from './atlas-settlement-binding.ts';
import {atlasSettlementCanonicalJson,atlasSettlementSha256,ATLAS_SETTLEMENT_JSON_LIMITS} from './atlas-settlement-binding-json.ts';
import {createAtlasSettlementSpeciesLink,decodeAtlasSettlementSpeciesLink,reviewAtlasSettlementSpeciesLink,ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS,
  type AtlasSettlementSpeciesLink,type AtlasSettlementSpeciesLinkReview,type AtlasSettlementSpeciesLinkContext} from './atlas-settlement-species-link.ts';
import {readSpeciesCompositionPacket} from './species-composition-import.ts';
import {readAnnualSpeciesAttachment,type AnnualSpeciesAttachment,type AnnualSpeciesFiles,type AnnualSpeciesOwner,type AnnualSpeciesFileRole} from './annual-species-population-import.ts';
import {readCivSpeciesAtlasStarter,reviewCivSpeciesAtlasStarterResult} from './civ-species-atlas-starter-import.ts';
import {readBiologicalPackage} from './species-biological-package.ts';
import {reviewAnnualSpeciesSeries,annualSpeciesSeriesAt,ANNUAL_SPECIES_SERIES_LIMITS,type AnnualSpeciesSeries,type AnnualSpeciesOriginalSet} from './annual-species-population-series.ts';
import {AnnualSpeciesSeriesPanel,type AnnualSpeciesSeriesPanelOwner} from './annual-species-population-series-panel.ts';
import {ANNUAL_SPECIES_PAGE_SIZE,annualSpeciesHtml,annualSpeciesViewState} from './annual-species-population-view.ts';
import type {JsonObject} from './species-composition-sources.ts';
import {readAnnualSpeciesBiology,ANNUAL_SPECIES_BIOLOGY_MAX_BYTES,type AnnualSpeciesBiologyAttachment} from './annual-species-biology-import.ts';
import {readAnnualSpeciesEvolution,ANNUAL_SPECIES_EVOLUTION_LIMITS,type AnnualSpeciesEvolutionAttachment} from './annual-species-evolution-import.ts';
import {annualEvolutionViewState} from './annual-species-evolution-view.ts';
import {AnnualSpeciesEvolutionVisualPanel,type AnnualEvolutionVisualOwner,type AnnualEvolutionPlanetSceneRequest} from './annual-species-evolution-visual-panel.ts';
import {AnnualSpeciesEvolutionSourcePanel} from './annual-species-evolution-source-panel.ts';
import {AnnualSpeciesSpecimenPanel,type AnnualSpecimenOwner} from './annual-species-specimen-panel.ts';
import {AnnualSpeciesLineageContextPanel,type AnnualLineageContextOwner,type AnnualLineagePlanetSceneRequest} from './annual-species-lineage-context-panel.ts';
import {readAnnualSettlementSpeciesAttachment,ANNUAL_SETTLEMENT_SPECIES_MAX_BYTES,type AnnualSettlementSpeciesAttachment} from './annual-settlement-species-import.ts';
import {ANNUAL_COHORT_PAGE_SIZE,annualCohortHtml,annualCohortViewState} from './annual-settlement-species-view.ts';
import {annualCohortIllustrationSelection,createAnnualCohortIllustration,reviewAnnualCohortIllustrationReplay,
  type AnnualCohortIllustrationProposal} from './annual-cohort-illustration.ts';
import type {AtlasAnnualCohortMarkerPresentation} from './atlas-settlement-marker.ts';
import {readAnnualSettlementIndividualMembership,ANNUAL_MEMBERSHIP_MAX_BYTES,type AnnualMembershipAttachment} from './annual-settlement-individual-membership-import.ts';
import {annualMembershipHtml,annualMembershipViewState,annualMembershipRecordBinding} from './annual-settlement-individual-membership-view.ts';
import {AtlasAnnualPlanWorkspace,annualPlanBytes,annualOccupantOwner,type RetainedAnnualPlan,type AnnualPlanOwner} from './atlas-settlement-annual-plan-panel.ts';
import {annualOccupantComparisonBytes,sameAnnualOccupantSources,type RetainedAnnualOccupantComparison} from './atlas-settlement-annual-occupant-panel.ts';
import type {RetainedAnnualPlanSymbols} from './atlas-settlement-annual-plan-symbols.ts';
import {AtlasAnnualNamedPreviewWorkspace,annualNamedPreviewBytes,type RetainedAnnualNamedPreview,type AnnualNamedPreviewOwner} from './atlas-settlement-annual-individual-preview-panel.ts';

export type CivilizationObservationPanelContext = {universeSeed:string; bodyAddress:string; dateNs:Ns;
  /** Required for settlement authoring/review; observation-only callers may omit it. */
  versions?:WorldVersions;
  /** Presentation is restricted to the focused desktop body by the caller. */
  focused?:boolean};
/** Detached display data only. No source objects, evidence, counts-as-numbers,
 * renderer handles or provider claims cross this presentation boundary. */
export type CivilizationSettlementPresentation=Readonly<{token:string;bindingSha256:string;universeSeed:string;bodyAddress:string;
  sampleNs:string;settlementId:string;decisionId:string;direction:readonly [number,number,number];
  species:Readonly<{id:string;revision:number;selectedCohortCount:string}>|null}>;
export type CivilizationObservationUniverseContext = {universeSeed:string; dateNs:Ns;versions?:WorldVersions};
export type CivilizationObservationUniverseBinding = {universeSeed:string; bodyAddress:string; importIdentity:object};
type Loaded = {authoring:CivilizationAuthoringReview; observations:CivilizationObservationImport;
  starterManifestBytes:Uint8Array|null;starterBiologicalBytes:Uint8Array|null;
  envelopeBytes:Uint8Array;annualBytes:Uint8Array;annualSpecies:AnnualSpeciesAttachment|null;annualSpeciesSeries:AnnualSpeciesSeries|null;annualSpeciesSeriesBiology:Map<string,AnnualSpeciesBiologyAttachment>;annualSpeciesBiology:AnnualSpeciesBiologyAttachment|null;annualSpeciesEvolution:AnnualSpeciesEvolutionAttachment|null;
  spatialBytes:Uint8Array|null;annualCohorts:AnnualSettlementSpeciesAttachment|null;annualMembership:AnnualMembershipAttachment|null;annualPlan:RetainedAnnualPlan|null;annualPlanSymbols:RetainedAnnualPlanSymbols|null;annualOccupantComparison:RetainedAnnualOccupantComparison|null;annualNamedPreview:RetainedAnnualNamedPreview|null;
  originNs:Ns; rowIndices:ReadonlyMap<number,number>;annualBodyPin:CivilizationCanonicalPin;
  spatial:CivilizationSpatialAttachment|null;allocation:CivilizationAllocationAttachment|null;allocationBytes:Uint8Array|null;
  settlementBindings:Map<string,RetainedSettlement>;
  settlementIndividualPreview:RetainedSettlementIndividualPreview|null;settlementIndividualArrangement:RetainedSettlementIndividualArrangement|null;settlementIndividualMembership:RetainedSettlementIndividualMembership|null;settlementPlan:RetainedAtlasSettlementPlan|null;settlementSpeciesIllustration:RetainedSettlementSpeciesIllustration|null;settlement:RetainedSettlement|null;settlementSpeciesLink:RetainedSettlementSpeciesLink|null;settlementSpeciesComposition:SettlementSpeciesComposition|null};
type RetainedSettlement=Awaited<ReturnType<typeof decodeAtlasSettlementBinding>>&{
  review:AtlasSettlementBindingReview|null;reviewContext:string|null;reviewError:string|null};
type SettlementSpeciesComposition={originalBytes:Uint8Array;sha256:string;proposalId:string;proposalRevision:number;effectiveNs:string};
type RetainedSettlementSpeciesLink=Awaited<ReturnType<typeof decodeAtlasSettlementSpeciesLink>>&{
  review:AtlasSettlementSpeciesLinkReview|null;reviewContext:string|null;reviewError:string|null;
  reviewedComposition:SettlementSpeciesComposition|null;reviewedBinding:RetainedSettlement|null;reviewedAllocationBytes:Uint8Array|null};
const settlementContextKey=(context:CivilizationObservationPanelContext)=>atlasSettlementCanonicalJson({universeSeed:context.universeSeed,
  bodyAddress:context.bodyAddress,dateNs:context.dateNs.toString(),versions:context.versions??null});
type RegistryEntry = {loaded:Loaded;sourceBytes:number;page:number;year:number|null};
type ArcHistoryFocus = {section:'universe-current'|'selected'|'current';rowIndex:number;arcIndex:number};
type FileKind = 'envelope'|'observations';
const LABEL = 'Importerede civilisation-observationer · deklareret tidsbinding, ikke verificeret';
const FLAGS = {artifactBytesVerified:false, providerReady:false, coverageVerified:false,
  provenanceVerified:false, labValidation:'required'} as const;
const ENVELOPE_BYTES = CIVILIZATION_AUTHORING_ENVELOPE_MAX_BYTES, PAGE_SIZE = 25;
const {imports:REGISTRY_IMPORTS,sourceBytes:REGISTRY_SOURCE_BYTES}=CIVILIZATION_OBSERVATION_REGISTRY_LIMITS;
const registryCapacityMessage=`Det lokale register må højst beholde ${REGISTRY_IMPORTS} afsluttede imports og ${REGISTRY_SOURCE_BYTES/(1024*1024)} MiB samlede kildebytes. Fjern en import i universvisningen først.`;
const escapes:Readonly<Record<string,string>>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escape = (value:unknown) => String(value).replace(/[&<>"']/g,char=>escapes[char]!);
function arcEraDistribution(arcs:readonly CivilizationArcSnapshot[]):string|null {
  if(!arcs.length)return null;
  const counts=new Map<number|null,number>();
  for(const arc of arcs)counts.set(arc.era,(counts.get(arc.era)??0)+1);
  return ([0,1,2,3,4,5,6,7,null] as const).flatMap(level=>{
    const count=counts.get(level);
    return count?[`${level===null?'null (ukendt / ingen observeret æra)':`E${level} · ${CIVILIZATION_ERAS[level]}`}: ${count}`]:[];
  }).join(' · ');
}
const eventJson = (value:unknown) => JSON.stringify(value,(_key,item)=>typeof item==='bigint'?item.toString():item,2);
const identity = (context:Pick<CivilizationObservationPanelContext,'universeSeed'|'bodyAddress'>) => JSON.stringify([context.universeSeed,context.bodyAddress]);
const era = (value:number|null) => value===null?'Ukendt / ingen observeret æra (null)':`E${value} · ${CIVILIZATION_ERAS[value]}`;

/** Scenario seed has no equivalent field in the envelope. It is retained as a
 * source declaration, never equated with Atlas universeSeed or bridge worldSeed. */
function bindDeclarations(authoring:CivilizationAuthoringReview, observations:CivilizationObservationImport,
  context:CivilizationObservationPanelContext,annualBodyPin:CivilizationCanonicalPin,envelopeBytes:Uint8Array,annualBytes:Uint8Array):Loaded {
  const binding=authoring.envelope.binding, artifact=observations.artifact;
  const parsed=parseAddress(context.bodyAddress);
  if(!parsed||!('slot' in parsed)||formatAddress(parsed)!==context.bodyAddress||
    binding.universeSeed!==context.universeSeed||binding.bodyAddress!==context.bodyAddress) {
    throw new Error('Envelope seed eller kanoniske planetadresse matcher ikke den aktuelle planet.');
  }
  if(artifact.provenance.domainId!==binding.domainId||artifact.body!==binding.labBody) {
    throw new Error('Eksportens deklarerede domainId eller Lab-body matcher ikke envelope.');
  }
  const interval=artifact.interval;
  if(interval.fromYear!==binding.fromYear||interval.configuredUntilYear!==binding.untilYear||
    interval.compiledUntilYear<binding.fromYear||interval.compiledUntilYear>binding.untilYear) {
    throw new Error('Eksportens fromYear/configuredUntilYear eller kompilerede slutgrænse matcher ikke envelope.');
  }
  return {authoring,observations,starterManifestBytes:null,starterBiologicalBytes:null,annualBodyPin,envelopeBytes,annualBytes,annualSpecies:null,annualSpeciesSeries:null,annualSpeciesSeriesBiology:new Map(),annualSpeciesBiology:null,annualSpeciesEvolution:null,spatialBytes:null,annualCohorts:null,annualMembership:null,annualPlan:null,annualPlanSymbols:null,annualOccupantComparison:null,annualNamedPreview:null,spatial:null,allocation:null,allocationBytes:null,settlementIndividualPreview:null,settlementIndividualArrangement:null,settlementIndividualMembership:null,settlementPlan:null,settlement:null,settlementBindings:new Map(),
    settlementSpeciesLink:null,settlementSpeciesComposition:null,settlementSpeciesIllustration:null,originNs:BigInt(binding.originNs),
    rowIndices:new Map(artifact.observations.map((row,index)=>[row.year,index]))};
}

export class CivilizationObservationPanel {
  private key:string|null=null;
  private universeSeed:string|null=null;
  private activeBodyKey:string|null=null;
  private files:Record<FileKind,File|null>={envelope:null,observations:null};
  private loaded:Loaded|null=null;
  private registry=new CivRegistryMirrorMap<RegistryEntry>();
  private registryOpen=false;
  private request=0;
  private starterRequest:number|null=null;
  private busy=false;
  private error:string|null=null;
  private open=false;
  private selectedIndex=0;
  private indexDraft:string|null=null;
  private selectedArcPage=0;
  private currentArcPage=0;
  private planetLevelFilters:{selected:'all'|number|null;current:'all'|number|null}={selected:'all',current:'all'};
  private currentYear:number|null=null;
  private arcHistory:{id:string;lineageId:string;page:number;returnFocus:ArcHistoryFocus}|null=null;
  private universeSample={page:0,year:null as number|null};
  private universeSampleDate:Ns|null=null;
  private universeLevelFilter:'all'|number|null='all';
  private universeDatesPage=0;
  private eventPages={planet:{page:0,count:null as number|null},universe:{page:0,count:null as number|null}};
  private bodyEventPages={planet:{page:0,rowIndex:null as number|null},universe:{page:0,rowIndex:null as number|null}};
  private universeOpen=false;
  private allocationRequest=0;
  private allocationBusy=false;
  private allocationError:string|null=null;
  private allocationSelection={planet:allocationViewSelection(),universe:allocationViewSelection()};
  private settlementSampleSelection={planet:settlementSampleSelection(),universe:settlementSampleSelection()};
  private spatialRequest=0;
  private spatialBusy=false;
  private spatialError:string|null=null;
  private annualSpeciesRequest=0;
  private annualSpeciesBusy=false;
  private annualSpeciesError:string|null=null;
  private annualSpeciesBiologyRequest=0;
  private annualSpeciesBiologyBusy=false;
  private annualSpeciesBiologyError:string|null=null;
  private annualSpeciesEvolutionRequest=0;
  private annualSpeciesEvolutionBusy=false;
  private annualSpeciesEvolutionError:string|null=null;
  private annualSpeciesSeriesRequest=0;
  private annualSpeciesSeriesBusy=false;
  private annualSpeciesSeriesError:string|null=null;
  private annualSpeciesSeriesBiologyBusy=false;
  private annualSpeciesSeriesBiologyError:string|null=null;
  private annualSpeciesSeriesPanel=new AnnualSpeciesSeriesPanel();
  private annualEvolutionVisual=new AnnualSpeciesEvolutionVisualPanel();
  private annualEvolutionSource=new AnnualSpeciesEvolutionSourcePanel();
  private annualSpecimen=new AnnualSpeciesSpecimenPanel();
  private annualLineageContext=new AnnualSpeciesLineageContextPanel();
  private annualSpeciesSelection={planet:annualSpeciesViewState(),universe:annualSpeciesViewState()};
  private annualCohortRequest=0;
  private annualCohortBusy=false;
  private annualCohortError:string|null=null;
  private annualCohortSelection={planet:annualCohortViewState(),universe:annualCohortViewState()};
  private annualPointGeneration=0;
  private annualPointBusy=false;
  private annualPointError:string|null=null;
  private annualPointRequest:{owner:NonNullable<ReturnType<CivilizationObservationPanel['currentAnnualCohortPoint']>>;
    proposal:AnnualCohortIllustrationProposal;token:string}|null=null;
  private annualMembershipRequest=0;
  private annualMembershipBusy=false;
  private annualMembershipError:string|null=null;
  private annualMembershipSelection={planet:annualMembershipViewState(),universe:annualMembershipViewState()};
  private spatialSelection={planet:{row:null as number|null,arc:0,region:0},universe:{row:null as number|null,arc:0,region:0}};
  private planWorkspace=new AtlasSettlementPlanWorkspace();
  private speciesIllustration=new AtlasSettlementSpeciesIllustrationWorkspace();
  private individualMembership=new AtlasSettlementIndividualMembershipWorkspace();
  private individualArrangement=new AtlasSettlementIndividualArrangementWorkspace();
  private individualPreview=new AtlasSettlementIndividualPreviewWorkspace();
  private annualPlanWorkspace=new AtlasAnnualPlanWorkspace();
  private annualNamedWorkspace=new AtlasAnnualNamedPreviewWorkspace();
  private settlementRequest=0;
  private settlementBusy=false;
  private settlementError:string|null=null;
  private settlementContext:string|null=null;
  private settlementDraft={resident:'',destination:'',cohort:'',id:'',author:'',rationale:'',latitude:'',longitude:''};
  private speciesLinkRequest=0;
  private speciesLinkBusy=false;
  private speciesLinkError:string|null=null;
  private speciesLinkDraft={species:'',id:'',author:'',rationale:''};
  private pointContext:CivilizationObservationPanelContext|null=null;
  private pointGeneration=0;
  private pointRequest:{token:string;contextKey:string;loaded:Loaded;entry:RegistryEntry;spatial:CivilizationSpatialAttachment;
    allocation:CivilizationAllocationAttachment;binding:RetainedSettlement;review:AtlasSettlementBindingReview;
    authoring:CivilizationAuthoringReview;observations:CivilizationObservationImport;annualBodyPin:CivilizationCanonicalPin;
    resident:object;cohort:object|null}|null=null;

  constructor(){
    if(typeof window!=='undefined')window.addEventListener('pagehide',()=>{
      if(this.starterRequest===this.request){
        ++this.request;this.busy=false;
        const starter=document.getElementById('civ-species-starter-files') as HTMLInputElement|null;
        if(starter){starter.value='';starter.disabled=false;}
        const status=document.querySelector<HTMLElement>('#civilization-observations > p[role="status"]');
        if(status)status.textContent='Starter-import blev afbrudt ved pagehide. Vælg originalerne og eventuel Species-ZIP igen; tidligere afsluttet import er bevaret.';
      }
      this.starterRequest=null;
      this.annualLineageContext.reset();
      this.hideAnnualCohortIllustration();
      this.annualSpecimen.reset();
      this.annualEvolutionVisual.reset();this.annualEvolutionSource.reset();
      this.annualSpeciesSeriesPanel.pagehide();++this.annualSpeciesSeriesRequest;this.annualSpeciesSeriesBusy=false;this.annualSpeciesSeriesError=null;
      this.annualSpeciesSeriesBiologyBusy=false;this.annualSpeciesSeriesBiologyError=null;
      for(const entry of this.registry.values()){
        if(entry.loaded.annualSpeciesSeries){entry.sourceBytes-=entry.loaded.annualSpeciesSeries.sourceBytes;entry.loaded.annualSpeciesSeries=null;}
        for(const biology of entry.loaded.annualSpeciesSeriesBiology.values())entry.sourceBytes-=biology.sourceBytes;
        entry.loaded.annualSpeciesSeriesBiology.clear();
      }
      for(const view of ['planet','universe'] as const){const prefix=`civ-annual-species-series-${view}`;
        document.querySelector<HTMLElement>(`[data-annual-species-series-root="${view}"] [data-series-result]`)?.replaceChildren();
        const status=document.querySelector<HTMLElement>(`#${prefix} [role="status"]`);
        if(status)status.textContent='Series af årlige species-ankre blev ryddet ved pagehide. Vælg de fire originaler igen.';
        const input=document.getElementById(`${prefix}-files`) as HTMLInputElement|null;if(input){input.value='';input.disabled=!this.loaded;}
        const add=document.querySelector<HTMLButtonElement>(`[data-annual-species-series-root="${view}"] [data-series-add]`);if(add)add.disabled=true;
        const review=document.querySelector<HTMLButtonElement>(`[data-annual-species-series-root="${view}"] [data-series-review]`);if(review)review.disabled=true;
      }
      ++this.annualMembershipRequest;this.annualMembershipBusy=false;this.annualMembershipError=null;
      for(const entry of this.registry.values())if(entry.loaded.annualMembership){entry.sourceBytes-=entry.loaded.annualMembership.sourceBytes;entry.loaded.annualMembership=null;}
      for(const view of ['planet','universe'] as const){const prefix=`civ-annual-membership-${view}`;document.getElementById(`${prefix}-result`)?.replaceChildren();const status=document.getElementById(`${prefix}-status`);if(status)status.textContent='Annual membership blev ryddet ved pagehide. Genindlæs annual cohort og membership-originalerne.';const input=document.getElementById(`${prefix}-file`) as HTMLInputElement|null;if(input){input.value='';input.disabled=true;}}
      this.annualNamedWorkspace.retire();
      for(const entry of this.registry.values())if(entry.loaded.annualNamedPreview){entry.sourceBytes-=annualNamedPreviewBytes(entry.loaded.annualNamedPreview);entry.loaded.annualNamedPreview=null;}
      this.annualPlanWorkspace.retire();
      for(const entry of this.registry.values())if(entry.loaded.annualOccupantComparison){entry.sourceBytes-=annualOccupantComparisonBytes(entry.loaded.annualOccupantComparison);entry.loaded.annualOccupantComparison=null;}
      for(const entry of this.registry.values())if(entry.loaded.annualPlanSymbols){entry.sourceBytes-=entry.loaded.annualPlanSymbols.originalBytes.length;entry.loaded.annualPlanSymbols=null;}
      for(const entry of this.registry.values())if(entry.loaded.annualPlan){entry.sourceBytes-=annualPlanBytes(entry.loaded.annualPlan);entry.loaded.annualPlan=null;}
      ++this.annualCohortRequest;this.annualCohortBusy=false;this.annualCohortError=null;
      for(const entry of this.registry.values())if(entry.loaded.annualCohorts){entry.sourceBytes-=entry.loaded.annualCohorts.sourceBytes;entry.loaded.annualCohorts=null;}
      for(const view of ['planet','universe'] as const){
        const prefix=`civ-annual-cohorts-${view}`;
        document.getElementById(`${prefix}-result`)?.replaceChildren();
        const status=document.getElementById(`${prefix}-status`);if(status)status.textContent='Annual cohort-vedhæftningen blev ryddet ved pagehide. Vælg transport-originalen igen.';
        const input=document.getElementById(`${prefix}-file`) as HTMLInputElement|null;if(input){input.disabled=!this.loaded?.spatialBytes;input.value='';}
      }
      ++this.annualSpeciesEvolutionRequest;this.annualSpeciesEvolutionBusy=false;this.annualSpeciesEvolutionError=null;
      for(const entry of this.registry.values())if(entry.loaded.annualSpeciesEvolution){entry.sourceBytes-=entry.loaded.annualSpeciesEvolution.sourceBytes;entry.loaded.annualSpeciesEvolution=null;}
      ++this.annualSpeciesBiologyRequest;this.annualSpeciesBiologyBusy=false;this.annualSpeciesBiologyError=null;
      for(const entry of this.registry.values())if(entry.loaded.annualSpeciesBiology){entry.sourceBytes-=entry.loaded.annualSpeciesBiology.sourceBytes;entry.loaded.annualSpeciesBiology=null;}
      ++this.annualSpeciesRequest;this.annualSpeciesBusy=false;this.annualSpeciesError=null;
      for(const entry of this.registry.values())if(entry.loaded.starterBiologicalBytes){
        entry.sourceBytes-=entry.loaded.starterBiologicalBytes.length;entry.loaded.starterBiologicalBytes=null;
      }
      for(const entry of this.registry.values())if(entry.loaded.annualSpecies){
        entry.sourceBytes-=entry.loaded.annualSpecies.sourceBytes;entry.loaded.annualSpecies=null;
      }
      for(const view of ['planet','universe'] as const){
        const prefix=`civ-annual-species-${view}`;
        document.getElementById(`${prefix}-result`)?.replaceChildren();
        const status=document.getElementById(`${prefix}-status`);
        if(status)status.textContent='Annual species-vedhæftningen blev ryddet ved pagehide. Vælg de fire originaler igen.';
        const input=document.getElementById(`${prefix}-files`) as HTMLInputElement|null;
        if(input){input.disabled=false;input.value='';}
      }
    });
  }

  syncContext(context:CivilizationObservationPanelContext|null,universeSeed:string|null=context?.universeSeed??this.universeSeed):void {
    if(context?.focused!==this.pointContext?.focused||!context||!this.pointContext||settlementContextKey(context)!==settlementContextKey(this.pointContext))this.hideAnnualCohortIllustration();
    if(context?.dateNs!==this.pointContext?.dateNs){this.annualSpecimen.retire();this.annualLineageContext.retire();}
    if(context?.focused!==this.pointContext?.focused||!!context!==!!this.pointContext||context&&this.pointContext&&settlementContextKey(context)!==settlementContextKey(this.pointContext)){this.annualPlanWorkspace.retire();this.annualNamedWorkspace.retire();}
    if(context?.focused!==this.pointContext?.focused||!context||!this.pointContext||settlementContextKey(context)!==settlementContextKey(this.pointContext))this.individualPreview.retire(this.loaded?.settlementIndividualPreview);
    if(context?.focused!==this.pointContext?.focused){this.hideSettlementPoint();this.planWorkspace.retire(this.loaded?.settlementPlan);this.speciesIllustration.retire(this.loaded?.settlementSpeciesIllustration);this.individualMembership.retire(this.loaded?.settlementIndividualMembership);this.individualArrangement.retire(this.loaded?.settlementIndividualArrangement);}
    this.pointContext=context?{...context,versions:context.versions?{...context.versions}:undefined}:null;
    const settlementKey=context?settlementContextKey(context):null;
    if(settlementKey!==this.settlementContext){this.retireSettlementRequest();this.retireSpeciesLinkRequest();
      this.invalidateSpeciesLinkReview();this.settlementContext=settlementKey;
      // A point draft belongs to its original exact instant. Author another
      // sample explicitly; coordinates/representation never inherit a date.
      this.settlementDraft.latitude='';this.settlementDraft.longitude='';
      // Archived originals survive, but a previous exact-date review must not
      // revive merely because the user returns to the same timestamp later.
      const imports=new Set([...this.registry.values()].map(entry=>entry.loaded));if(this.loaded)imports.add(this.loaded);
      for(const retained of imports)for(const saved of retained.settlementBindings.values()){
        saved.review=null;saved.reviewContext=null;saved.reviewError=null;}}
    const next=context?identity(context):null;
    if(next!==this.activeBodyKey){this.annualLineageContext.reset();this.annualSpecimen.reset();this.annualEvolutionVisual.retire();this.annualEvolutionSource.retire();this.dropAnnualCohorts();++this.allocationRequest;this.allocationBusy=false;this.allocationError=null;
    this.retireAnnualSpeciesSeriesRequest();
    ++this.annualSpeciesEvolutionRequest;this.annualSpeciesEvolutionBusy=false;this.annualSpeciesEvolutionError=null;
    ++this.annualSpeciesBiologyRequest;this.annualSpeciesBiologyBusy=false;this.annualSpeciesBiologyError=null;
    ++this.annualSpeciesRequest;this.annualSpeciesBusy=false;this.annualSpeciesError=null;
    ++this.spatialRequest;this.spatialBusy=false;this.spatialError=null;}
    if(next!==this.activeBodyKey)this.arcHistory=null;
    if(universeSeed!==this.universeSeed){this.registry.clear();this.registryOpen=false;}
    if(universeSeed!==this.universeSeed||(next!==null&&next!==this.key)){
      this.clear();this.key=next;this.open=false;this.universeOpen=false;
    }else if(next===null&&this.activeBodyKey!==null){
      // Only completed imports survive parent navigation. Retire a pending
      // read even if the same planet is selected again before it resolves.
      if(!this.loaded){this.clear();this.key=null;this.open=false;}
      else {++this.request;this.busy=false;}
    }
    this.universeSeed=universeSeed;this.activeBodyKey=next;
  }

  private clear():void {
    this.annualLineageContext.reset();
    this.annualSpecimen.reset();
    this.annualEvolutionVisual.reset();this.annualEvolutionSource.reset();
    this.retireAnnualSpeciesSeriesRequest();
    this.dropAnnualCohorts();
    this.individualPreview.retire(this.loaded?.settlementIndividualPreview);
    this.hideSettlementPoint();
    this.retireSpeciesLinkRequest();this.speciesLinkDraft={species:'',id:'',author:'',rationale:''};
    this.retireSettlementRequest();
    this.settlementDraft={resident:'',destination:'',cohort:'',id:'',author:'',rationale:'',latitude:'',longitude:''};
    ++this.request;
    ++this.annualSpeciesEvolutionRequest;this.annualSpeciesEvolutionBusy=false;this.annualSpeciesEvolutionError=null;
    ++this.annualSpeciesBiologyRequest;this.annualSpeciesBiologyBusy=false;this.annualSpeciesBiologyError=null;
    ++this.annualSpeciesRequest;this.annualSpeciesBusy=false;this.annualSpeciesError=null;
    this.annualSpeciesSelection={planet:annualSpeciesViewState(),universe:annualSpeciesViewState()};
    ++this.allocationRequest;this.allocationBusy=false;this.allocationError=null;
    ++this.spatialRequest;this.spatialBusy=false;this.spatialError=null;
    this.spatialSelection={planet:{row:null,arc:0,region:0},universe:{row:null,arc:0,region:0}};
    this.files={envelope:null,observations:null};
    this.settlementSampleSelection={planet:settlementSampleSelection(),universe:settlementSampleSelection()};
    this.loaded=null;this.busy=false;this.error=null;
    this.selectedIndex=0;this.indexDraft=null;this.selectedArcPage=0;this.currentArcPage=0;this.currentYear=null;
    this.planetLevelFilters={selected:'all',current:'all'};
    this.arcHistory=null;
    this.universeSample={page:0,year:null};
    this.universeSampleDate=null;this.universeLevelFilter='all';
    this.universeDatesPage=0;
    this.eventPages={planet:{page:0,count:null},universe:{page:0,count:null}};
    this.bodyEventPages={planet:{page:0,rowIndex:null},universe:{page:0,rowIndex:null}};
  }

  private clearCurrent():void {
    const binding=this.loaded?.authoring.envelope.binding;
    const key=this.key??(binding?identity(binding):null);
    this.dropAnnualSpeciesSeries();
    if(key!==null)this.registry.delete(key);
    this.clear();
  }

  private canRetainCurrentImport(incomingSourceBytes:number):boolean {
    const replacing=this.key===null?undefined:this.registry.get(this.key);
    const retainedSourceBytes=[...this.registry.values()].reduce((sum,entry)=>sum+entry.sourceBytes,0);
    return canRetainCivilizationObservationImport(this.registry.size,retainedSourceBytes,incomingSourceBytes,replacing?.sourceBytes);
  }

  private dropAnnualCohorts():void{
    this.hideAnnualCohortIllustration();
    this.dropAnnualMembership();
    this.dropAnnualPlan();
    ++this.annualCohortRequest;this.annualCohortBusy=false;this.annualCohortError=null;
    const loaded=this.loaded;
    if(loaded?.annualCohorts){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualCohorts.sourceBytes;loaded.annualCohorts=null;}
    this.annualCohortSelection={planet:annualCohortViewState(),universe:annualCohortViewState()};
  }

  private dropAnnualMembership():void{
    this.dropAnnualNamedPreview();
    ++this.annualMembershipRequest;this.annualMembershipBusy=false;this.annualMembershipError=null;const loaded=this.loaded;
    if(loaded?.annualMembership){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualMembership.sourceBytes;loaded.annualMembership=null;}
    this.annualMembershipSelection={planet:annualMembershipViewState(),universe:annualMembershipViewState()};
  }
  private annualMembershipHtml(dateNs:Ns,view:'planet'|'universe'):string{const loaded=this.loaded!;return annualMembershipHtml(loaded.annualMembership,dateNs,view,this.annualMembershipSelection[view],this.annualMembershipBusy,this.annualMembershipError,!!loaded.annualCohorts&&!!loaded.spatialBytes&&!this.busy&&!this.spatialBusy&&!this.annualCohortBusy,loaded.authoring.envelope.binding);}
  private async selectAnnualMembership(file:File,refresh:()=>void,getDate:()=>Ns|null):Promise<void>{
    this.dropAnnualMembership();const loaded=this.loaded,key=this.key,request=this.annualMembershipRequest,date=getDate();
    if(!loaded?.annualCohorts||!loaded.spatial||!loaded.spatialBytes||key===null||date===null){refresh();return;}
    const annual=loaded.annualCohorts,spatial=loaded.spatial,spatialBytes=loaded.spatialBytes,entry=this.registry.get(key),current=()=>request===this.annualMembershipRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key)===entry&&loaded.annualCohorts===annual&&loaded.spatial===spatial&&loaded.spatialBytes===spatialBytes&&getDate()===date;
    this.annualMembershipBusy=true;refresh();try{
      if(!file.size||file.size>ANNUAL_MEMBERSHIP_MAX_BYTES)throw new TypeError('Annual membership-transport skal være 1 byte–32 MiB.');if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new TypeError(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new TypeError('Membership-originalens byte-længde ændrede sig.');const b=loaded.authoring.envelope.binding;
      const attachment=await readAnnualSettlementIndividualMembership(bytes,{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,spatialBytes,observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,universeSeed:b.universeSeed,bodyAddress:b.bodyAddress,labBody:b.labBody,annualCohortBytes:annual.originalBytes,dateNs:date.toString()},current);
      if(!current())return;if(!this.canRetainCurrentImport(entry.sourceBytes+attachment.sourceBytes))throw new TypeError(registryCapacityMessage);entry.sourceBytes+=attachment.sourceBytes;loaded.annualMembership=attachment;
    }catch(error){if(current())this.annualMembershipError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualMembershipRequest){this.annualMembershipBusy=false;refresh();}}
  }
  private bindAnnualMembership(root:HTMLElement,view:'planet'|'universe',current:()=>boolean,getDate:()=>Ns|null,refresh:()=>void,seek:(date:Ns)=>void):void{
    const loaded=this.loaded,attachment=loaded?.annualMembership,annual=loaded?.annualCohorts;if(!loaded)return;const ownsImport=()=>root.isConnected&&current()&&this.loaded===loaded&&loaded.annualCohorts===annual,owns=()=>ownsImport()&&loaded.annualMembership===attachment;
    const input=root.querySelector<HTMLInputElement>(`#civ-annual-membership-${view}-file`);if(input)input.onchange=()=>{if(!ownsImport()||!annual||this.busy||this.spatialBusy||this.annualCohortBusy)return;const file=input.files?.[0];input.value='';if(file)void this.selectAnnualMembership(file,refresh,getDate);};
    const clear=root.querySelector<HTMLButtonElement>(`#civ-annual-membership-${view}-clear`);if(clear)clear.onclick=()=>{if(owns()){this.dropAnnualMembership();refresh();}};
    if(!attachment)return;const state=this.annualMembershipSelection[view];
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-member-${view}-record]`))button.onclick=()=>{if(!owns())return;const digest=button.getAttribute(`data-annual-member-${view}-record`);if(!attachment.records.some(row=>row.record.recordSha256===digest))return;state.record=digest;state.namesPage=0;state.pinsPage=0;refresh();};
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-member-${view}-page]`))button.onclick=()=>{if(!owns())return;const kind=button.getAttribute(`data-annual-member-${view}-page`),delta=Number(button.dataset.delta),field=kind==='names'?'namesPage':kind==='history'?'historyPage':kind==='pins'?'pinsPage':null;if(field&&(delta===1||delta===-1)){state[field]=Math.max(0,state[field]+delta);refresh();}};
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-member-${view}-seek]`))button.onclick=()=>{if(!owns())return;const digest=button.getAttribute(`data-annual-member-${view}-seek`),row=attachment.records.find(row=>row.record.recordSha256===digest)?.record;if(!row||state.record!==digest)return;const b=annualMembershipRecordBinding(row),owner=loaded.authoring.envelope.binding;if(b.universeSeed!==owner.universeSeed||b.bodyAddress!==owner.bodyAddress)return;seek(BigInt(row.sample.effectiveNs));};
    const download=root.querySelector<HTMLButtonElement>(`#civ-annual-membership-${view}-download`);if(download)download.onclick=()=>{if(!owns())return;const url=URL.createObjectURL(new Blob([attachment.originalBytes.slice().buffer as ArrayBuffer])),anchor=document.createElement('a');anchor.href=url;anchor.download='original-annual-individual-membership-review.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
  }

  private dropAnnualPlan():void{this.dropAnnualNamedPreview();this.annualPlanWorkspace.retire();const loaded=this.loaded;if(loaded?.annualOccupantComparison){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=annualOccupantComparisonBytes(loaded.annualOccupantComparison);loaded.annualOccupantComparison=null;}if(loaded?.annualPlanSymbols){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualPlanSymbols.originalBytes.length;loaded.annualPlanSymbols=null;}if(loaded?.annualPlan){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=annualPlanBytes(loaded.annualPlan);loaded.annualPlan=null;}}
  private annualPlanContext(dateNs:Ns,versions?:WorldVersions,focused=false):CivilizationObservationPanelContext|null{const b=this.loaded?.authoring.envelope.binding;return b&&versions?{universeSeed:b.universeSeed,bodyAddress:b.bodyAddress,dateNs,versions,focused}:null;}
  private annualPlanOwner(context:CivilizationObservationPanelContext|null):AnnualPlanOwner|null{
    const loaded=this.loaded,annual=loaded?.annualCohorts;if(!loaded||!annual||!loaded.spatialBytes||!loaded.spatial||!context?.versions||annual.sampleNs!==context.dateNs.toString())return null;
    if(context.focused&&(!this.pointContext?.focused||settlementContextKey(this.pointContext)!==settlementContextKey(context)))return null;
    const b=loaded.authoring.envelope.binding;if(b.universeSeed!==context.universeSeed||b.bodyAddress!==context.bodyAddress)return null;
    return {identity:loaded,annualIdentity:annual,contextKey:settlementContextKey(context),context:{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,spatialBytes:loaded.spatialBytes,observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,universeSeed:b.universeSeed,bodyAddress:b.bodyAddress,labBody:b.labBody,dateNs:context.dateNs.toString()},versions:context.versions,focused:!!context.focused,annualTransportBytes:annual.originalBytes,state:loaded.annualPlan,symbolsState:()=>loaded.annualPlanSymbols,occupantState:()=>loaded.annualOccupantComparison};
  }
  private bindAnnualPlan(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void{
    const loaded=this.loaded,key=this.key,getOwner=()=>this.annualPlanOwner(getContext());
    this.annualPlanWorkspace.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),claimPreview:()=>{this.individualPreview.hide();this.annualPlanWorkspace.hide();this.annualNamedWorkspace.hide();},claimSymbols:()=>this.planWorkspace.hide(),
      canReplaceOccupant:(owner,bytes)=>{const entry=key?this.registry.get(key):null,now=annualOccupantOwner(getOwner());return !!loaded&&entry?.loaded===loaded&&!!now&&sameAnnualOccupantSources(owner,now)&&owner.attachment===now.attachment&&this.canRetainCurrentImport(entry.sourceBytes-annualOccupantComparisonBytes(loaded.annualOccupantComparison)+bytes);},
      replaceOccupant:(owner,value)=>{const entry=key?this.registry.get(key):null,now=annualOccupantOwner(getOwner());if(!loaded||entry?.loaded!==loaded||!now||!sameAnnualOccupantSources(owner,now)||owner.attachment!==now.attachment)return false;const bytes=entry.sourceBytes-annualOccupantComparisonBytes(loaded.annualOccupantComparison)+annualOccupantComparisonBytes(value);if(!this.canRetainCurrentImport(bytes))return false;entry.sourceBytes=bytes;loaded.annualOccupantComparison=value;return true;},
      canReplaceSymbols:(owner,bytes)=>{const entry=key?this.registry.get(key):null,now=getOwner();return !!loaded&&entry?.loaded===loaded&&!!now&&owner.identity===now.identity&&owner.annualIdentity===now.annualIdentity&&owner.planBytes===now.state?.planBytes&&owner.sidecar===now.symbolsState()&&owner.contextKey===now.contextKey&&owner.focused===now.focused&&this.canRetainCurrentImport(entry.sourceBytes-(loaded.annualPlanSymbols?.originalBytes.length??0)+bytes);},
      replaceSymbols:(owner,value)=>{const entry=key?this.registry.get(key):null,now=getOwner();if(!loaded||entry?.loaded!==loaded||!now||owner.identity!==now.identity||owner.annualIdentity!==now.annualIdentity||owner.planBytes!==now.state?.planBytes||owner.sidecar!==now.symbolsState()||owner.contextKey!==now.contextKey||owner.focused!==now.focused)return false;const bytes=entry.sourceBytes-(loaded.annualPlanSymbols?.originalBytes.length??0)+(value?.originalBytes.length??0);if(!this.canRetainCurrentImport(bytes))return false;entry.sourceBytes=bytes;loaded.annualPlanSymbols=value;return true;},
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return entry?.loaded===loaded&&owner.identity===loaded&&this.canRetainCurrentImport(entry!.sourceBytes-annualPlanBytes(loaded?.annualPlan??null)+bytes);},
      replace:(owner,value)=>{const entry=key?this.registry.get(key):null,now=getOwner();if(!loaded||entry?.loaded!==loaded||!now||owner.identity!==now.identity||owner.annualIdentity!==now.annualIdentity||owner.contextKey!==now.contextKey||owner.state!==now.state)return false;const bytes=entry.sourceBytes-annualPlanBytes(loaded.annualPlan)+annualPlanBytes(value);if(!this.canRetainCurrentImport(bytes))return false;this.dropAnnualNamedPreview();entry.sourceBytes=entry.sourceBytes-annualPlanBytes(loaded.annualPlan)+annualPlanBytes(value);loaded.annualPlan=value;return true;}});
  }

  private dropAnnualNamedPreview():void{this.annualNamedWorkspace.retire();const loaded=this.loaded;if(loaded?.annualNamedPreview){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=annualNamedPreviewBytes(loaded.annualNamedPreview);loaded.annualNamedPreview=null;}}
  private annualNamedOwner(context:CivilizationObservationPanelContext|null):AnnualNamedPreviewOwner|null{
    const annual=this.annualPlanOwner(context),loaded=this.loaded,membership=loaded?.annualMembership,planState=loaded?.annualPlan;
    if(!annual||!membership||!planState?.planBytes||membership.sampleNs!==annual.context.dateNs||membership.annualTransportSha256!==loaded?.annualCohorts?.sha256)return null;
    return {...annual,membershipIdentity:membership,membershipTransportBytes:membership.originalBytes,planState,state:loaded!.annualNamedPreview};
  }
  private bindAnnualNamed(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void{
    const loaded=this.loaded,key=this.key,getOwner=()=>this.annualNamedOwner(getContext());
    this.annualNamedWorkspace.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),claimPreview:()=>{this.individualPreview.hide();this.annualPlanWorkspace.hide();},
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return entry?.loaded===loaded&&owner.identity===loaded&&this.canRetainCurrentImport(entry!.sourceBytes-annualNamedPreviewBytes(loaded?.annualNamedPreview??null)+bytes);},
      replace:(owner,value)=>{const entry=key?this.registry.get(key):null,now=getOwner();if(!loaded||entry?.loaded!==loaded||!now||owner.identity!==now.identity||owner.annualIdentity!==now.annualIdentity||owner.membershipIdentity!==now.membershipIdentity||owner.planState!==now.planState||owner.contextKey!==now.contextKey||owner.state!==now.state)return false;const bytes=entry.sourceBytes-annualNamedPreviewBytes(loaded.annualNamedPreview)+annualNamedPreviewBytes(value);if(!this.canRetainCurrentImport(bytes))return false;entry.sourceBytes=bytes;loaded.annualNamedPreview=value;return true;}});
  }

  private annualCohortHtml(dateNs:Ns,view:'planet'|'universe'):string{
    const loaded=this.loaded!;
    const request=this.annualPointRequest;
    const replayContext=this.pointContext;
    const specimenTarget=this.annualCohortSpecimenTarget(view,dateNs);
    const markerStatus=this.annualPointBusy?'Genreviewer proposal mod aktuelle kilder og forbereder lokale bytes…':this.annualPointError?escape(this.annualPointError):request?
      `<p class="code">Memory-only Atlas proposal · ${request.proposal.originalBytes.length} bytes · SHA-256 ${request.proposal.sha256}</p><button type="button" data-annual-illustration-download>Download exact proposal JSON</button><details><summary>Exact proposal JSON bytes · UTF-8, no newline</summary><pre class="code">${escape(new TextDecoder().decode(request.proposal.originalBytes))}</pre></details>`:
      'Intet lokalt proposal. Visning kræver den fokuserede desktop-planet ved den eksakte sample. Et vist proposal gemmes kun i hukommelsen indtil download.';
    return annualCohortHtml(loaded.annualCohorts,dateNs,view,this.annualCohortSelection[view],this.annualCohortBusy,this.annualCohortError,
      !!loaded.spatial&&!!loaded.spatialBytes&&!this.busy&&!this.spatialBusy,
      !!this.pointContext&&this.pointContext.dateNs===dateNs&&!!this.currentAnnualCohortPoint(this.pointContext)&&!this.annualPointBusy,markerStatus,
      view==='planet'&&!this.annualPointBusy&&!!replayContext&&replayContext.dateNs===dateNs&&!!this.currentAnnualCohortReplayOwner(replayContext),specimenTarget?.speciesId??null);
  }

  private annualCohortSpecimenTarget(view:'planet'|'universe',dateNs:bigint):{rowIndex:number;speciesId:string;species:{id:string;revision:number}}|null{
    if(view!=='planet')return null;
    const loaded=this.loaded,cohort=loaded?.annualCohorts,annual=loaded?.annualSpecies,state=this.annualCohortSelection.planet;
    if(!cohort||!annual||this.busy||this.annualSpeciesBusy||this.annualSpeciesBiologyBusy||this.annualSpeciesEvolutionBusy||!state.markerDestination||state.markerSpecies===null)return null;
    const record=cohort.document.ledger.records.find((row:JsonObject)=>row.recordSha256===state.record),active=cohort.active.some(row=>
      row.record.recordSha256===record?.recordSha256&&row.status==='current-supplied-sources-only');
    if(!record||!active||record.sample.effectiveNs!==dateNs.toString()||record.refinement.refinementSha256!==annual.refinement.refinementSha256||
      record.refinement.speciesSource.bundleSha256!==annual.refinement.speciesSource.bundleSha256)return null;
    const destination=record.destinations[state.destination],assignment=destination?.assignments[state.markerSpecies];
    if(!assignment||typeof assignment.count!=='string'||!/^[1-9][0-9]{0,4095}(?![\s\S])/.test(assignment.count))return null;
    const rowIndex=annual.refinement.rows.findIndex((row:JsonObject)=>row.year===record.sample.sampleYear&&row.sourceTick===record.sample.sourceTick&&row.effectiveNs===record.sample.effectiveNs);
    const row=annual.refinement.rows[rowIndex],annualAssignment=(row?.population?.assignments as JsonObject[]|undefined)?.find(item=>
      item.species?.id===assignment.species.id&&item.species?.revision===assignment.species.revision&&typeof item.count==='string'&&/^[1-9][0-9]{0,4095}(?![\s\S])/.test(item.count));
    return rowIndex>=0&&annualAssignment?{rowIndex,speciesId:`${assignment.species.id}@${assignment.species.revision}`,species:{id:assignment.species.id,revision:assignment.species.revision}} :null;
  }

  /** Discarding a marker also releases its generated original-byte charge. */
  hideAnnualCohortIllustration():void {
    ++this.annualPointGeneration;this.annualPointBusy=false;this.annualPointError=null;
    const request=this.annualPointRequest;this.annualPointRequest=null;
    if(request)request.owner.entry.sourceBytes-=request.proposal.originalBytes.length;
  }
  private currentAnnualCohortPoint(context:CivilizationObservationPanelContext){
    const loaded=this.loaded,annual=loaded?.annualCohorts,spatial=loaded?.spatial,spatialBytes=loaded?.spatialBytes,state=this.annualCohortSelection.planet;
    if(!context.focused||!context.versions||!loaded||!annual||!spatial||!spatialBytes||!state.markerDestination||
      this.busy||this.spatialBusy||this.annualCohortBusy||!this.pointContext?.focused||settlementContextKey(this.pointContext)!==settlementContextKey(context))return null;
    const key=identity(context),entry=this.registry.get(key),b=loaded.authoring.envelope.binding;
    if(key!==this.key||!entry||entry.loaded!==loaded||b.universeSeed!==context.universeSeed||b.bodyAddress!==context.bodyAddress)return null;
    const selection=annualCohortIllustrationSelection(annual,state.record,state.destination,state.markerSpecies,context.dateNs.toString());
    if(!selection)return null;
    return {loaded,entry,annual,spatial,spatialBytes,state,...selection,authoring:loaded.authoring,observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,
      contextKey:settlementContextKey(context),directionKey:JSON.stringify(state.markerDirection),rationale:state.markerRationale};
  }
  private currentAnnualCohortReplayOwner(context:CivilizationObservationPanelContext){
    const loaded=this.loaded,annual=loaded?.annualCohorts,spatial=loaded?.spatial,spatialBytes=loaded?.spatialBytes,key=this.key;
    if(!context.focused||!context.versions||!loaded||!annual||!spatial||!spatialBytes||this.busy||this.spatialBusy||this.annualCohortBusy||
      !this.pointContext?.focused||settlementContextKey(this.pointContext)!==settlementContextKey(context))return null;
    const ownerKey=identity(context),entry=this.registry.get(ownerKey),binding=loaded.authoring.envelope.binding;
    if(ownerKey!==key||!entry||entry.loaded!==loaded||binding.universeSeed!==context.universeSeed||binding.bodyAddress!==context.bodyAddress)return null;
    return {loaded,annual,spatial,spatialBytes,key,entry,contextKey:settlementContextKey(context),authoring:loaded.authoring,
      observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,state:this.annualCohortSelection.planet,
      stateKey:JSON.stringify(this.annualCohortSelection.planet)};
  }
  private annualCohortPointMatches(owner:NonNullable<ReturnType<CivilizationObservationPanel['currentAnnualCohortPoint']>>,context:CivilizationObservationPanelContext|null):boolean{
    const now=context?this.currentAnnualCohortPoint(context):null;
    return !!now&&(['loaded','entry','annual','spatial','spatialBytes','state','record','destination','assignment','authoring','observations','annualBodyPin','contextKey','directionKey','rationale'] as const).every(key=>owner[key]===now[key]);
  }
  annualCohortIllustrationPresentation(context:CivilizationObservationPanelContext|null):AtlasAnnualCohortMarkerPresentation|null{
    const request=this.annualPointRequest;if(!request)return null;
    if(!this.annualCohortPointMatches(request.owner,context)){this.hideAnnualCohortIllustration();return null;}
    return Object.freeze({...request.proposal.presentation,token:request.token});
  }
  focusAnnualCohortIllustration(content:HTMLElement,context:CivilizationObservationPanelContext,presentation:AtlasAnnualCohortMarkerPresentation):boolean{
    const current=this.annualCohortIllustrationPresentation(context);
    if(!current||current.token!==presentation.token||current.annualTransportSha256!==presentation.annualTransportSha256||current.recordSha256!==presentation.recordSha256)return false;
    const card=content.querySelector<HTMLElement>('#civ-annual-cohorts-planet-illustration');
    if(!content.isConnected||!card?.isConnected||card.dataset.annualIllustrationRecord!==current.recordSha256||card.dataset.annualIllustrationDestination!==String(current.destinationIndex)||
      card.dataset.annualIllustrationSpecies!==String(this.annualCohortSelection.planet.markerSpecies))return false;
    for(let node:HTMLElement|null=card;node;node=node.parentElement)if(node instanceof HTMLDetailsElement)node.open=true;
    this.open=true;card.querySelector<HTMLElement>('h5')?.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});return true;
  }
  private async showAnnualCohortIllustration(getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void>{
    this.hideAnnualCohortIllustration();const context=getContext(),owner=context?this.currentAnnualCohortPoint(context):null;
    if(!owner||!context?.versions){refresh();return;}const generation=this.annualPointGeneration;
    const owns=()=>generation===this.annualPointGeneration&&this.annualCohortPointMatches(owner,getContext());
    this.annualPointBusy=true;refresh();try{
      const proposal=await createAnnualCohortIllustration({attachment:owner.annual,recordSha256:owner.record.recordSha256,destinationIndex:owner.state.destination,
        speciesIndex:owner.state.markerSpecies!,universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,versions:context.versions,dateNs:context.dateNs.toString(),
        direction:[...owner.state.markerDirection],rationale:owner.state.markerRationale});
      if(!owns())return;if(!this.canRetainCurrentImport(owner.entry.sourceBytes+proposal.originalBytes.length))throw new TypeError(registryCapacityMessage);
      owner.entry.sourceBytes+=proposal.originalBytes.length;this.annualPointRequest={owner,proposal,token:`annual-cohort-${generation}`};
    }catch(error){if(owns())this.annualPointError=error instanceof Error?error.message:String(error);}
    finally{if(generation===this.annualPointGeneration){this.annualPointBusy=false;refresh();}}
  }

  private async selectAnnualCohorts(file:File,refresh:()=>void):Promise<void>{
    this.dropAnnualCohorts();const loaded=this.loaded,key=this.key,request=this.annualCohortRequest;
    if(!loaded||key===null||!loaded.spatial||!loaded.spatialBytes){refresh();return;}
    const spatial=loaded.spatial,spatialBytes=loaded.spatialBytes,entry=this.registry.get(key);
    const current=()=>request===this.annualCohortRequest&&this.loaded===loaded&&this.key===key&&loaded.spatial===spatial&&loaded.spatialBytes===spatialBytes&&this.registry.get(key)===entry;
    this.annualCohortBusy=true;refresh();
    try{
      if(!file.size||file.size>ANNUAL_SETTLEMENT_SPECIES_MAX_BYTES)throw new Error('Annual cohort-transport skal være 1 byte–32 MiB.');
      if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new Error(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
      if(bytes.length!==file.size)throw new Error('Transportens byte-længde ændrede sig under læsning.');
      const binding=loaded.authoring.envelope.binding;
      const attachment=await readAnnualSettlementSpeciesAttachment(bytes,{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,
        spatialBytes,observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,
        universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody},current);
      if(!current())return;if(!this.canRetainCurrentImport(entry.sourceBytes+attachment.sourceBytes))throw new Error(registryCapacityMessage);
      entry.sourceBytes+=attachment.sourceBytes;loaded.annualCohorts=attachment;
    }catch(error){if(current())this.annualCohortError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.annualCohortBusy=false;refresh();}}
  }

  private bindAnnualCohorts(root:HTMLElement,view:'planet'|'universe',current:()=>boolean,refresh:()=>void,seek:(date:Ns)=>void,getContext?:()=>CivilizationObservationPanelContext|null):void{
    const loaded=this.loaded,attachment=loaded?.annualCohorts;if(!loaded)return;
    const spatial=loaded.spatial,spatialBytes=loaded.spatialBytes;
    const ownsImport=()=>root.isConnected&&current()&&this.loaded===loaded&&loaded.spatial===spatial&&loaded.spatialBytes===spatialBytes;
    const owns=()=>ownsImport()&&loaded.annualCohorts===attachment;
    const input=root.querySelector<HTMLInputElement>(`#civ-annual-cohorts-${view}-file`);
    if(input)input.onchange=()=>{if(!ownsImport()||!loaded.spatialBytes||this.busy||this.spatialBusy)return;const file=input.files?.[0];input.value='';if(file)void this.selectAnnualCohorts(file,refresh);};
    const clear=root.querySelector<HTMLButtonElement>(`#civ-annual-cohorts-${view}-clear`);if(clear)clear.onclick=()=>{if(owns()){this.dropAnnualCohorts();refresh();}};
    if(!attachment)return;
    const state=this.annualCohortSelection[view],records=attachment.document.ledger.records;
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-cohort-${view}-record]`))button.onclick=()=>{
      if(!owns())return;const digest=button.getAttribute(`data-annual-cohort-${view}-record`);if(!records.some((row:Record<string,any>)=>row.recordSha256===digest))return;
      this.hideAnnualCohortIllustration();state.markerDestination=false;state.markerSpecies=null;
      state.record=digest;state.destination=0;state.destinationPage=0;state.speciesPage=0;state.notLocatedPage=0;refresh();
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-cohort-${view}-destination]`))button.onclick=()=>{
      if(!owns())return;const selected=records.find((row:Record<string,any>)=>row.recordSha256===state.record),index=Number(button.getAttribute(`data-annual-cohort-${view}-destination`));
      if(!selected||!Number.isInteger(index)||index<0||!selected.destinations[index])return;this.hideAnnualCohortIllustration();state.markerDestination=true;state.markerSpecies=null;state.destination=index;state.speciesPage=0;refresh();
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-cohort-${view}-page]`))button.onclick=()=>{
      if(!owns())return;const kind=button.getAttribute(`data-annual-cohort-${view}-page`),delta=Number(button.dataset.delta);
      if(delta!==-1&&delta!==1)return;const field=kind==='destination'?'destinationPage':kind==='species'?'speciesPage':kind==='notLocated'?'notLocatedPage':kind==='history'?'historyPage':null;
      if(field){state[field]=Math.max(0,state[field]+delta);refresh();}
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-cohort-${view}-seek]`))button.onclick=()=>{
      if(!owns())return;const digest=button.getAttribute(`data-annual-cohort-${view}-seek`),record=records.find((row:Record<string,any>)=>row.recordSha256===digest);
      if(record&&digest===state.record)seek(BigInt(record.sample.effectiveNs));
    };
    if(view!=='planet'||!getContext)return;
    const openSpecimen=root.querySelector<HTMLButtonElement>('[data-annual-cohort-open-specimen]');if(openSpecimen)openSpecimen.onclick=()=>{
      if(!owns())return;const context=getContext(),target=context?this.annualCohortSpecimenTarget(view,context.dateNs):null;if(!context||!target)return;
      const state=this.annualSpeciesSelection.planet;state.date=context.dateNs.toString();state.selected=target.rowIndex;state.samplePage=Math.floor(target.rowIndex/ANNUAL_SPECIES_PAGE_SIZE);state.assignmentPage=0;
      refresh();const specimen=document.querySelector<HTMLDetailsElement>('#civ-annual-species-planet [data-annual-specimen-root]');if(!specimen)return;
      specimen.open=true;specimen.querySelector<HTMLElement>('summary')?.focus({preventScroll:true});specimen.scrollIntoView({block:'nearest'});
    };
    const replayInput=root.querySelector<HTMLInputElement>('[data-annual-illustration-import]');if(replayInput)replayInput.onchange=()=>{
      if(!owns()){replayInput.value='';return;}const file=replayInput.files?.[0];replayInput.value='';if(file)void this.reopenAnnualCohortIllustration(file,getContext,refresh);
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-annual-cohort-planet-species]'))button.onclick=()=>{
      if(!owns()||!state.markerDestination)return;const index=Number(button.dataset.annualCohortPlanetSpecies),record=records.find((row:Record<string,any>)=>row.recordSha256===state.record);
      if(!Number.isInteger(index)||index<0||!record?.destinations[state.destination]?.assignments[index])return;
      this.hideAnnualCohortIllustration();state.markerSpecies=index;refresh();
    };
    for(const input of root.querySelectorAll<HTMLInputElement>('[data-annual-illustration-axis]'))input.oninput=()=>{
      if(!owns())return;const index=Number(input.dataset.annualIllustrationAxis);if(index!==0&&index!==1&&index!==2)return;
      this.hideAnnualCohortIllustration();state.markerDirection[index]=input.value;
      // Preserve caret/focus while immediately removing stale download/hash UI.
      root.querySelector('#civ-annual-cohorts-planet-illustration [role="status"]')?.replaceChildren();
      const context=getContext(),show=root.querySelector<HTMLButtonElement>('#civ-annual-cohorts-planet-illustration-form button[type="submit"]');if(show)show.disabled=!context||!this.currentAnnualCohortPoint(context);
    };
    const rationale=root.querySelector<HTMLTextAreaElement>('[data-annual-illustration-rationale]');if(rationale)rationale.oninput=()=>{
      if(!owns())return;this.hideAnnualCohortIllustration();state.markerRationale=rationale.value;root.querySelector('#civ-annual-cohorts-planet-illustration [role="status"]')?.replaceChildren();
      const context=getContext(),show=root.querySelector<HTMLButtonElement>('#civ-annual-cohorts-planet-illustration-form button[type="submit"]');if(show)show.disabled=!context||!this.currentAnnualCohortPoint(context);
    };
    const form=root.querySelector<HTMLFormElement>('#civ-annual-cohorts-planet-illustration-form');if(form)form.onsubmit=event=>{event.preventDefault();if(owns())void this.showAnnualCohortIllustration(getContext,refresh);};
    const hide=root.querySelector<HTMLButtonElement>('[data-annual-illustration-hide]');if(hide)hide.onclick=()=>{if(owns()){this.hideAnnualCohortIllustration();refresh();}};
    const shown=this.annualPointRequest,download=root.querySelector<HTMLButtonElement>('[data-annual-illustration-download]');if(download)download.onclick=()=>{
      if(!owns()||!shown||shown!==this.annualPointRequest||!this.annualCohortPointMatches(shown.owner,getContext()))return;
      const url=URL.createObjectURL(new Blob([shown.proposal.originalBytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');
      anchor.href=url;anchor.download='atlas-annual-cohort-illustration.json';try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),30000);}
    };
  }

  private async reopenAnnualCohortIllustration(file:File,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void>{
    this.hideAnnualCohortIllustration();const context=getContext(),owner=context?this.currentAnnualCohortReplayOwner(context):null;
    if(!owner||!context?.versions){refresh();return;}const generation=this.annualPointGeneration,stateKey=JSON.stringify(owner.state);
    const owns=()=>{const now=getContext(),current=now?this.currentAnnualCohortReplayOwner(now):null;
      return generation===this.annualPointGeneration&&!!current&&current.loaded===owner.loaded&&current.annual===owner.annual&&current.spatial===owner.spatial&&
        current.spatialBytes===owner.spatialBytes&&current.key===owner.key&&current.entry===owner.entry&&current.contextKey===owner.contextKey&&
        current.authoring===owner.authoring&&current.observations===owner.observations&&current.annualBodyPin===owner.annualBodyPin&&current.stateKey===stateKey;};
    this.annualPointBusy=true;this.annualPointError=null;refresh();
    try{
      if(!file.size||file.size>1024*1024)throw new TypeError('Annual cohort illustration JSON skal være 1 byte–1 MiB.');
      if(!this.canRetainCurrentImport(owner.entry.sourceBytes+file.size))throw new TypeError(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!owns())return;if(bytes.length!==file.size)throw new TypeError('Proposalens byte-længde ændrede sig under læsning.');
      const transportOriginal=owner.annual.originalBytes.slice(),binding=owner.loaded.authoring.envelope.binding;
      const freshAnnual=await readAnnualSettlementSpeciesAttachment(transportOriginal,{envelopeBytes:owner.loaded.envelopeBytes,annualBytes:owner.loaded.annualBytes,
        spatialBytes:owner.spatialBytes,observations:owner.loaded.observations,annualBodyPin:owner.loaded.annualBodyPin,universeSeed:binding.universeSeed,
        bodyAddress:binding.bodyAddress,labBody:binding.labBody},owns);
      if(!owns())return;if(freshAnnual.sha256!==owner.annual.sha256||freshAnnual.originalBytes.length!==owner.annual.originalBytes.length||
        !freshAnnual.originalBytes.every((value,index)=>value===owner.annual.originalBytes[index]))throw new TypeError('Current annual transport bytes changed since attachment review.');
      const replay=await reviewAnnualCohortIllustrationReplay(bytes,{attachment:freshAnnual,universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,versions:context.versions,dateNs:context.dateNs.toString()});
      if(!owns())return;if(!this.canRetainCurrentImport(owner.entry.sourceBytes+replay.proposal.originalBytes.length))throw new TypeError(registryCapacityMessage);
      const state=owner.state;state.record=replay.recordSha256;state.destination=replay.destinationIndex;state.markerDestination=true;state.markerSpecies=replay.speciesIndex;
      state.markerDirection=replay.direction;state.markerRationale=replay.rationale;state.destinationPage=Math.floor(state.destination/ANNUAL_COHORT_PAGE_SIZE);state.speciesPage=Math.floor(state.markerSpecies/ANNUAL_COHORT_PAGE_SIZE);
      const recordIndex=owner.annual.document.ledger.records.findIndex((row:JsonObject)=>row.recordSha256===state.record);state.historyPage=Math.max(0,Math.floor(recordIndex/ANNUAL_COHORT_PAGE_SIZE));
      const pointOwner=this.currentAnnualCohortPoint(getContext()!);if(!pointOwner)throw new TypeError('Proposal no longer matches the focused exact annual cohort context.');
      owner.entry.sourceBytes+=replay.proposal.originalBytes.length;this.annualPointRequest={owner:pointOwner,proposal:replay.proposal,token:`annual-cohort-${generation}`};
    }catch(error){if(owns())this.annualPointError=error instanceof Error?error.message:String(error);}
    finally{if(generation===this.annualPointGeneration){this.annualPointBusy=false;refresh();}}
  }

  private dropAnnualSpecies():void{
    this.annualLineageContext.reset();
    this.dropAnnualSpeciesBiology();
    ++this.annualSpeciesRequest;this.annualSpeciesBusy=false;this.annualSpeciesError=null;
    const loaded=this.loaded;
    if(loaded?.starterBiologicalBytes){
      this.annualSpecimen.reset();
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.starterBiologicalBytes.length;
      loaded.starterBiologicalBytes=null;
    }
    if(loaded?.annualSpecies){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualSpecies.sourceBytes;
      loaded.annualSpecies=null;
    }
    this.annualSpeciesSelection={planet:annualSpeciesViewState(),universe:annualSpeciesViewState()};
  }

  private retireAnnualSpeciesSeriesRequest():void{
    ++this.annualSpeciesSeriesRequest;this.annualSpeciesSeriesBusy=false;this.annualSpeciesSeriesError=null;this.annualSpeciesSeriesBiologyBusy=false;this.annualSpeciesSeriesBiologyError=null;this.annualSpeciesSeriesPanel.retire();
  }
  private dropAnnualSpeciesSeriesBiology(loaded:Loaded,anchorId?:string):void{
    if(anchorId!==undefined){const biology=loaded.annualSpeciesSeriesBiology.get(anchorId);if(!biology)return;
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=biology.sourceBytes;
      loaded.annualSpeciesSeriesBiology.delete(anchorId);return;
    }
    for(const biology of loaded.annualSpeciesSeriesBiology.values())for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=biology.sourceBytes;
    loaded.annualSpeciesSeriesBiology.clear();
  }
  private dropAnnualSpeciesSeries():void{
    this.retireAnnualSpeciesSeriesRequest();const loaded=this.loaded,series=loaded?.annualSpeciesSeries;
    if(!loaded)return;
    this.dropAnnualSpeciesSeriesBiology(loaded);
    if(series){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=series.sourceBytes;loaded.annualSpeciesSeries=null;}
  }
  private annualSpeciesSeriesContext(loaded:Loaded):AnnualSpeciesOwner{
    const binding=loaded.authoring.envelope.binding;
    return {envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody};
  }
  private async addAnnualSpeciesSeriesBiology(anchorId:string,file:File,refresh:()=>void,viewCurrent:()=>boolean):Promise<void>{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),series=loaded?.annualSpeciesSeries,
      seriesEntry=series?.entries.find(item=>item.anchorId===anchorId),previous=loaded?.annualSpeciesSeriesBiology.get(anchorId);
    if(!loaded||!entry||!series||!seriesEntry||!viewCurrent())return;
    const request=++this.annualSpeciesSeriesRequest,owner=this.annualSpeciesSeriesContext(loaded);
    const current=()=>request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key!)===entry&&
      loaded.annualSpeciesSeries===series&&series.entries.some(item=>item.anchorId===anchorId&&item.attachment===seriesEntry.attachment);
    this.annualSpeciesSeriesBiologyBusy=true;this.annualSpeciesSeriesBiologyError=null;refresh();
    try{
      if(!file.size||file.size>ANNUAL_SPECIES_BIOLOGY_MAX_BYTES)throw new TypeError('Species bundle.json skal være 1 byte–4 MiB.');
      if(!this.canRetainCurrentImport(entry.sourceBytes-(previous?.sourceBytes??0)+file.size))throw new TypeError(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
      if(bytes.length!==file.size)throw new TypeError('Original Species bundle-længde ændrede sig under læsning.');
      const biology=await readAnnualSpeciesBiology(bytes,seriesEntry.attachment,owner,current);if(!current())return;
      const nextBytes=entry.sourceBytes-(previous?.sourceBytes??0)+biology.sourceBytes;
      if(!this.canRetainCurrentImport(nextBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes=nextBytes;loaded.annualSpeciesSeriesBiology.set(anchorId,biology);
    }catch(error){if(current())this.annualSpeciesSeriesBiologyError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry){this.annualSpeciesSeriesBiologyBusy=false;refresh();}}
  }
  private async addAnnualSpeciesSeries(files:File[],refresh:()=>void,viewCurrent:()=>boolean):Promise<void>{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),previous=loaded?.annualSpeciesSeries;
    if(!loaded||!entry||!viewCurrent())return;
    const request=++this.annualSpeciesSeriesRequest,owner=this.annualSpeciesSeriesContext(loaded);
    const current=()=>request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key!)===entry&&loaded.annualSpeciesSeries===previous;
    this.annualSpeciesSeriesBusy=true;this.annualSpeciesSeriesError=null;refresh();
    try{
      if((previous?.entries.length??0)>=ANNUAL_SPECIES_SERIES_LIMITS.entries)throw new TypeError(`Maksimalt ${ANNUAL_SPECIES_SERIES_LIMITS.entries} ankre kan beholdes.`);
      const names:Record<AnnualSpeciesFileRole,string>={refinement:'refinement.json',speciesCompositionLedger:'species-composition-ledger.json',compositionSource:'composition-source.json',annualBody:'annual-body.json'};
      const limits:Record<AnnualSpeciesFileRole,number>={refinement:32*1024*1024,speciesCompositionLedger:32*1024*1024,compositionSource:16*1024*1024,annualBody:16*1024*1024};
      if(files.length!==4||new Set(files.map(file=>file.name)).size!==4||files.some(file=>!Object.values(names).includes(file.name)))
        throw new TypeError('Vælg præcis ét komplet sæt af de fire navngivne CLI-originaler.');
      const selected=Object.fromEntries((Object.keys(names) as AnnualSpeciesFileRole[]).map(role=>[role,files.find(file=>file.name===names[role])!])) as Record<AnnualSpeciesFileRole,File>;
      let possibleAdditional=0;
      for(const role of Object.keys(names) as AnnualSpeciesFileRole[]){const file=selected[role];
        if(!file.size||file.size>limits[role])throw new TypeError(`${names[role]} har ugyldig filstørrelse.`);
        const mayShare=(role==='annualBody'||role==='compositionSource')&&file.size===owner.annualBytes.length;
        if(!mayShare)possibleAdditional+=file.size;
      }
      const previousBytes=previous?.sourceBytes??0,seriesUpper=previousBytes+possibleAdditional;
      if(seriesUpper>ANNUAL_SPECIES_SERIES_LIMITS.sourceBytes||!this.canRetainCurrentImport(entry.sourceBytes-previousBytes+seriesUpper))
        throw new TypeError(registryCapacityMessage);
      const originals={} as AnnualSpeciesOriginalSet;
      for(const role of ['annualBody','compositionSource','speciesCompositionLedger','refinement'] as const){
        const bytes=new Uint8Array(await selected[role].arrayBuffer());if(!current())return;
        if(bytes.length!==selected[role].size)throw new TypeError(`${names[role]} ændrede størrelse under læsning.`);originals[role]=bytes;
      }
      let actualAdditional=0;
      for(const role of ['annualBody','compositionSource','speciesCompositionLedger','refinement'] as const){
        const bytes=originals[role],mayShare=(role==='annualBody'||role==='compositionSource')&&bytes.length===owner.annualBytes.length&&bytes.every((value,index)=>value===owner.annualBytes[index]);
        if(!mayShare)actualAdditional+=bytes.length;
      }
      if(previousBytes+actualAdditional>ANNUAL_SPECIES_SERIES_LIMITS.sourceBytes||!this.canRetainCurrentImport(entry.sourceBytes-previousBytes+previousBytes+actualAdditional))
        throw new TypeError(registryCapacityMessage);
      const sets=[...(previous?.entries.map(item=>item.attachment.originals)??[]),originals];
      const reviewed=await reviewAnnualSpeciesSeries(sets,owner,current);if(!current())return;
      const nextBytes=entry.sourceBytes-previousBytes+reviewed.sourceBytes;
      if(!this.canRetainCurrentImport(nextBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes=nextBytes;loaded.annualSpeciesSeries=reviewed;
    }catch(error){if(current())this.annualSpeciesSeriesError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry){this.annualSpeciesSeriesBusy=false;refresh();}}
  }
  private async reviewAnnualSpeciesSeries(refresh:()=>void,viewCurrent:()=>boolean):Promise<void>{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),previous=loaded?.annualSpeciesSeries;
    if(!loaded||!entry||!previous||!viewCurrent())return;
    const request=++this.annualSpeciesSeriesRequest,owner=this.annualSpeciesSeriesContext(loaded);
    const current=()=>request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key!)===entry&&loaded.annualSpeciesSeries===previous;
    this.annualSpeciesSeriesBusy=true;this.annualSpeciesSeriesError=null;refresh();
    try{
      const sets=previous.entries.map(item=>item.attachment.originals),reviewed=await reviewAnnualSpeciesSeries(sets,owner,current);if(!current())return;
      const nextBytes=entry.sourceBytes-previous.sourceBytes+reviewed.sourceBytes;
      if(!this.canRetainCurrentImport(nextBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes=nextBytes;loaded.annualSpeciesSeries=reviewed;
    }catch(error){if(current())this.annualSpeciesSeriesError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry){this.annualSpeciesSeriesBusy=false;refresh();}}
  }
  private async removeAnnualSpeciesSeries(anchorId:string,refresh:()=>void,viewCurrent:()=>boolean):Promise<void>{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),previous=loaded?.annualSpeciesSeries;
    if(!loaded||!entry||!previous||!previous.entries.some(item=>item.anchorId===anchorId)||!viewCurrent())return;
    const remaining=previous.entries.filter(item=>item.anchorId!==anchorId);
    if(!remaining.length){this.dropAnnualSpeciesSeries();refresh();return;}
    const request=++this.annualSpeciesSeriesRequest,owner=this.annualSpeciesSeriesContext(loaded);
    const current=()=>request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key!)===entry&&loaded.annualSpeciesSeries===previous;
    this.annualSpeciesSeriesBusy=true;this.annualSpeciesSeriesError=null;refresh();
    try{
      const reviewed=await reviewAnnualSpeciesSeries(remaining.map(item=>item.attachment.originals),owner,current);if(!current())return;
      const nextBytes=entry.sourceBytes-previous.sourceBytes+reviewed.sourceBytes;
      if(!this.canRetainCurrentImport(nextBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes=nextBytes;loaded.annualSpeciesSeries=reviewed;
      this.dropAnnualSpeciesSeriesBiology(loaded,anchorId);this.annualSpeciesSeriesBiologyError=null;
    }catch(error){if(current())this.annualSpeciesSeriesError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry){this.annualSpeciesSeriesBusy=false;refresh();}}
  }
  private async activateAnnualSpeciesSeriesAnchor(anchorId:string,exactNs:bigint,refresh:()=>void,viewCurrent:()=>boolean):Promise<void>{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),series=loaded?.annualSpeciesSeries,
      seriesEntry=series?.entries.find(item=>item.anchorId===anchorId);
    if(!loaded||!entry||!series||!seriesEntry||!viewCurrent()||this.busy||this.annualSpeciesBusy||this.annualSpeciesBiologyBusy||this.annualSpeciesEvolutionBusy||this.annualSpeciesSeriesBusy||this.annualSpeciesSeriesBiologyBusy)return;
    const selected=annualSpeciesSeriesAt(series,exactNs).entries.find(item=>item.anchorId===anchorId);
    if(selected?.status!=='derived'||!selected.row)return;
    const request=++this.annualSpeciesRequest,seriesRequest=++this.annualSpeciesSeriesRequest,owner=this.annualSpeciesSeriesContext(loaded);
    const current=()=>request===this.annualSpeciesRequest&&seriesRequest===this.annualSpeciesSeriesRequest&&this.loaded===loaded&&this.key===key&&
      this.registry.get(key!)===entry&&loaded.annualSpeciesSeries===series&&series.entries.some(item=>item.anchorId===anchorId&&item.attachment===seriesEntry.attachment)&&viewCurrent();
    this.annualSpeciesBusy=true;this.annualSpeciesError=null;this.annualSpeciesSeriesBusy=false;this.annualSpeciesSeriesBiologyBusy=false;this.annualSpeciesSeriesError=null;refresh();
    try{
      const roles=['refinement','speciesCompositionLedger','compositionSource','annualBody'] as const;
      const files=Object.fromEntries(roles.map(role=>[role,new Blob([seriesEntry.attachment.originals[role].slice().buffer])])) as AnnualSpeciesFiles;
      const active=await readAnnualSpeciesAttachment(files,owner,REGISTRY_SOURCE_BYTES);if(!current())return;
      if(active.refinement.refinementSha256!==seriesEntry.attachment.refinement.refinementSha256)throw new TypeError('Fresh anchor review differs from the retained series entry.');
      const timeResult=annualSpeciesSeriesAt(loaded.annualSpeciesSeries!,exactNs).entries.find(item=>item.anchorId===anchorId);
      if(timeResult?.status!=='derived'||timeResult.row?.effectiveNs!==exactNs.toString())throw new TypeError('This anchor has no derived sample at the exact current Atlas instant.');
      let biology:AnnualSpeciesBiologyAttachment|null=null;
      const savedBiology=loaded.annualSpeciesSeriesBiology.get(anchorId);
      if(savedBiology&&savedBiology.refinementSha256===active.refinement.refinementSha256)
        biology=await readAnnualSpeciesBiology(savedBiology.originalBytes,active,owner,current);
      if(!current())return;
      const retiredBytes=(loaded.annualSpecies?.sourceBytes??0)+(loaded.annualSpeciesBiology?.sourceBytes??0)+(loaded.annualSpeciesEvolution?.sourceBytes??0)+
        (loaded.starterBiologicalBytes?.byteLength??0)+(loaded.annualCohorts?.sourceBytes??0)+(loaded.annualMembership?.sourceBytes??0)+
        annualNamedPreviewBytes(loaded.annualNamedPreview)+(annualOccupantComparisonBytes(loaded.annualOccupantComparison))+
        (loaded.annualPlanSymbols?.originalBytes.byteLength??0)+annualPlanBytes(loaded.annualPlan);
      const nextBytes=entry.sourceBytes-retiredBytes+active.sourceBytes+(biology?.sourceBytes??0);
      if(nextBytes<0||!this.canRetainCurrentImport(nextBytes))throw new TypeError(registryCapacityMessage);
      // Commit all replacements synchronously after every independent review
      // and capacity check has succeeded. Downstream plans and illustrations
      // are retired because they may belong to another adopted Species anchor.
      this.dropAnnualSpecies();this.dropAnnualCohorts();entry.sourceBytes+=active.sourceBytes+(biology?.sourceBytes??0);
      loaded.annualSpecies=active;loaded.annualSpeciesBiology=biology;
      if(biology)this.annualSpeciesBiologyError=null;
      this.annualSpeciesBusy=false;this.annualSpeciesError=null;refresh();
    }catch(error){if(current())this.annualSpeciesSeriesError=error instanceof Error?error.message:String(error);}
    finally{if(request===this.annualSpeciesRequest&&this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry){this.annualSpeciesBusy=false;refresh();}}
  }

  private annualSpeciesHtml(dateNs:Ns,view:'planet'|'universe'):string{
    if(!this.loaded!.annualSpecies){this.annualSpecimen.reset();this.annualLineageContext.reset();}
    return annualSpeciesHtml(this.loaded!.annualSpecies,dateNs,view,this.annualSpeciesSelection[view],this.annualSpeciesBusy,this.annualSpeciesError,this.loaded!.annualSpeciesBiology,this.annualSpeciesBiologyBusy,this.annualSpeciesBiologyError,this.loaded!.annualSpeciesEvolution,this.annualSpeciesEvolutionBusy,this.annualSpeciesEvolutionError,()=>{const owner=this.annualEvolutionVisualOwner(dateNs,view);return this.annualEvolutionVisual.html(owner)+this.annualEvolutionSource.html(owner);},()=>this.annualSpecimen.html(this.annualSpecimenOwner(dateNs,view)),()=>this.annualLineageContext.html(this.annualLineageContextOwner(dateNs,view)));
  }

  private annualLineageContextOwner(dateNs:Ns,view:'planet'|'universe'):AnnualLineageContextOwner|null{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),annual=loaded?.annualSpecies;
    if(!loaded||entry?.loaded!==loaded||!annual||this.busy||this.annualSpeciesBusy)return null;
    return {identity:loaded,annual,dateNs,view,context:this.annualSpeciesSeriesContext(loaded)};
  }

  private annualSpecimenOwner(dateNs:Ns,view:'planet'|'universe'):AnnualSpecimenOwner|null{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),annual=loaded?.annualSpecies;
    if(!loaded||entry?.loaded!==loaded||!annual||this.busy||this.annualSpeciesBusy||this.annualSpeciesBiologyBusy||this.annualSpeciesEvolutionBusy)return null;
    const row=annual.refinement.rows[this.annualSpeciesSelection[view].selected];if(!row)return null;
    const target=this.annualCohortSpecimenTarget(view,dateNs),speciesFilter=target?.rowIndex===this.annualSpeciesSelection[view].selected?target.species:null;
    return {identity:loaded,annual,biology:loaded.annualSpeciesBiology,events:loaded.annualSpeciesEvolution,starterBiologicalBytes:loaded.starterBiologicalBytes,row,dateNs,speciesFilter,context:this.annualSpeciesSeriesContext(loaded)};
  }

  private annualSpeciesSeriesOwner(loaded:Loaded=this.loaded!):AnnualSpeciesSeriesPanelOwner{const active=loaded.annualSpecies,activeParent=active?.refinement.parents?.compositionRecordSha256;
    const activeAnchorId=active&&typeof activeParent==='string'&&loaded.annualSpeciesSeries?.entries.some(item=>item.anchorId===activeParent&&item.attachment.refinement.refinementSha256===active.refinement.refinementSha256)?activeParent:null;
    return {identity:loaded,series:loaded.annualSpeciesSeries,activeAnchorId,biologyByAnchor:loaded.annualSpeciesSeriesBiology,
    biologyBusy:this.annualSpeciesSeriesBiologyBusy,biologyError:this.annualSpeciesSeriesBiologyError};}
  private annualSpeciesSeriesHtml(dateNs:Ns,view:'planet'|'universe'):string{
    return this.annualSpeciesSeriesPanel.html(this.annualSpeciesSeriesOwner(),dateNs,view,this.annualSpeciesSeriesBusy||this.annualSpeciesSeriesBiologyBusy||this.annualSpeciesBusy,this.annualSpeciesSeriesError);
  }
  private bindAnnualSpeciesSeries(root:HTMLElement,view:'planet'|'universe',getDate:()=>Ns|null,refresh:()=>void,seek:(date:Ns)=>void):void{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key);if(!loaded)return;
    const current=()=>this.loaded===loaded&&this.key===key&&key!==null&&this.registry.get(key)===entry&&entry?.loaded===loaded;
    const host={getOwner:()=>current()?this.annualSpeciesSeriesOwner(loaded):null,
      getDate:()=>getDate()??loaded.originNs,refresh,seek:(date:bigint)=>{if(current())seek(date);},
      openComposition:(anchorId:string)=>{if(!current())return;const binding=loaded.authoring.envelope.binding;
        window.dispatchEvent(new CustomEvent('atlas-species-composition-anchor',{detail:{anchorId,universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress}}));},
      add:(files:File[])=>void this.addAnnualSpeciesSeries(files,refresh,current),
      addBiology:(anchorId:string,file:File)=>void this.addAnnualSpeciesSeriesBiology(anchorId,file,refresh,current),
      activate:(anchorId:string,exactNs:bigint)=>void this.activateAnnualSpeciesSeriesAnchor(anchorId,exactNs,refresh,()=>current()&&getDate()===exactNs),
      removeBiology:(anchorId:string)=>{if(current()){this.dropAnnualSpeciesSeriesBiology(loaded,anchorId);this.annualSpeciesSeriesBiologyError=null;refresh();}},
      review:()=>void this.reviewAnnualSpeciesSeries(refresh,current),
      remove:(anchorId:string)=>void this.removeAnnualSpeciesSeries(anchorId,refresh,current),
      clear:()=>{if(current()){this.dropAnnualSpeciesSeries();refresh();}}};
    this.annualSpeciesSeriesPanel.bind(root,host,view);
  }

  private annualEvolutionVisualOwner(dateNs:Ns,view:'planet'|'universe'):AnnualEvolutionVisualOwner|null{
    const loaded=this.loaded,key=this.key,entry=key===null?null:this.registry.get(key),annual=loaded?.annualSpecies,biology=loaded?.annualSpeciesBiology,events=loaded?.annualSpeciesEvolution;
    if(!loaded||entry?.loaded!==loaded||!annual||!biology||!events||this.busy||this.annualSpeciesBusy||this.annualSpeciesBiologyBusy||this.annualSpeciesEvolutionBusy)return null;
    const row=events.events[this.annualSpeciesSelection[view].evolution.selected];if(!row)return null;const binding=loaded.authoring.envelope.binding;
    return{identity:loaded,annual,biology,events,row,dateNs,view,context:{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody}};
  }

  private dropAnnualSpeciesBiology():void{
    this.dropAnnualSpeciesEvolution();
    ++this.annualSpeciesBiologyRequest;this.annualSpeciesBiologyBusy=false;this.annualSpeciesBiologyError=null;
    const loaded=this.loaded;if(loaded?.annualSpeciesBiology){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualSpeciesBiology.sourceBytes;loaded.annualSpeciesBiology=null;}
  }

  private dropAnnualSpeciesEvolution():void{
    this.annualSpecimen.reset();
    this.annualEvolutionVisual.reset();this.annualEvolutionSource.reset();
    ++this.annualSpeciesEvolutionRequest;this.annualSpeciesEvolutionBusy=false;this.annualSpeciesEvolutionError=null;
    const loaded=this.loaded;if(loaded?.annualSpeciesEvolution){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.annualSpeciesEvolution.sourceBytes;loaded.annualSpeciesEvolution=null;}
    for(const view of ['planet','universe'] as const)this.annualSpeciesSelection[view].evolution=annualEvolutionViewState();
  }

  private async selectAnnualSpeciesEvolution(files:File[],refresh:()=>void):Promise<void>{
    this.dropAnnualSpeciesEvolution();const loaded=this.loaded,key=this.key,annual=loaded?.annualSpecies,biology=loaded?.annualSpeciesBiology,request=this.annualSpeciesEvolutionRequest;
    if(!loaded||!annual||!biology||key===null){refresh();return;}
    const entry=this.registry.get(key),current=()=>request===this.annualSpeciesEvolutionRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key)===entry&&loaded.annualSpecies===annual&&loaded.annualSpeciesBiology===biology;
    this.annualSpeciesEvolutionBusy=true;refresh();
    try{
      if(files.length<1||files.length>ANNUAL_SPECIES_EVOLUTION_LIMITS.files)throw new TypeError('Vælg 1–32 event-originaler samlet.');
      let total=0;for(const file of files){if(!file.size||file.size>ANNUAL_SPECIES_EVOLUTION_LIMITS.file)throw new TypeError('Hver event-original skal være 1 byte–1 MiB.');total+=file.size;}
      if(total>ANNUAL_SPECIES_EVOLUTION_LIMITS.total)throw new TypeError('Event-originalerne må højst fylde 8 MiB tilsammen.');
      if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+total))throw new TypeError(registryCapacityMessage);
      const inputs:{name:string;bytes:Uint8Array}[]=[];
      for(const file of files){const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new TypeError('Event-originalens længde ændrede sig.');inputs.push({name:file.name,bytes});}
      const binding=loaded.authoring.envelope.binding;
      const events=await readAnnualSpeciesEvolution(inputs,annual,biology,{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody},current);
      if(!current())return;if(!this.canRetainCurrentImport(entry.sourceBytes+events.sourceBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes+=events.sourceBytes;loaded.annualSpeciesEvolution=events;
    }catch(error){if(current())this.annualSpeciesEvolutionError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.annualSpeciesEvolutionBusy=false;refresh();}}
  }

  private async selectAnnualSpeciesBiology(file:File,refresh:()=>void):Promise<void>{
    this.dropAnnualSpeciesBiology();const loaded=this.loaded,key=this.key,attachment=loaded?.annualSpecies,request=this.annualSpeciesBiologyRequest;
    if(!loaded||!attachment||key===null){refresh();return;}
    const entry=this.registry.get(key),current=()=>request===this.annualSpeciesBiologyRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key)===entry&&loaded.annualSpecies===attachment;
    this.annualSpeciesBiologyBusy=true;refresh();
    try{
      if(!file.size||file.size>ANNUAL_SPECIES_BIOLOGY_MAX_BYTES)throw new TypeError('Species bundle.json skal være 1 byte–4 MiB.');
      if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new TypeError(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new TypeError('Original bundle-længde ændrede sig.');
      const binding=loaded.authoring.envelope.binding;
      const biological=await readAnnualSpeciesBiology(bytes,attachment,{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody},current);
      if(!current())return;if(!this.canRetainCurrentImport(entry.sourceBytes+biological.sourceBytes))throw new TypeError(registryCapacityMessage);
      entry.sourceBytes+=biological.sourceBytes;loaded.annualSpeciesBiology=biological;
    }catch(error){if(current())this.annualSpeciesBiologyError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.annualSpeciesBiologyBusy=false;refresh();}}
  }

  private async selectAnnualSpecies(files:File[],refresh:()=>void):Promise<void>{
    this.dropAnnualSpecies();
    const loaded=this.loaded,key=this.key,request=this.annualSpeciesRequest;
    if(!loaded||key===null){refresh();return;}
    const entry=this.registry.get(key);
    const current=()=>request===this.annualSpeciesRequest&&this.loaded===loaded&&this.key===key&&this.registry.get(key)===entry;
    this.annualSpeciesBusy=true;refresh();
    try{
      if(!entry)throw new Error('Den aktuelle import findes ikke længere i registeret.');
      const names={refinement:'refinement.json',speciesCompositionLedger:'species-composition-ledger.json',compositionSource:'composition-source.json',annualBody:'annual-body.json'} as const;
      if(files.length!==4||new Set(files.map(file=>file.name)).size!==4||files.some(file=>!Object.values(names).some(name=>name===file.name)))
        throw new Error('Vælg præcis de fire navngivne CLI-outputfiler samlet.');
      const selected:AnnualSpeciesFiles={
        refinement:files.find(file=>file.name===names.refinement)!,
        speciesCompositionLedger:files.find(file=>file.name===names.speciesCompositionLedger)!,
        compositionSource:files.find(file=>file.name===names.compositionSource)!,
        annualBody:files.find(file=>file.name===names.annualBody)!,
      };
      const retained=[...this.registry.values()].reduce((sum,value)=>sum+value.sourceBytes,0);
      const binding=loaded.authoring.envelope.binding;
      const attachment=await readAnnualSpeciesAttachment(selected,{envelopeBytes:loaded.envelopeBytes,annualBytes:loaded.annualBytes,
        universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody},REGISTRY_SOURCE_BYTES-retained);
      if(!current())return;
      if(!this.canRetainCurrentImport(entry.sourceBytes+attachment.sourceBytes))throw new Error(registryCapacityMessage);
      entry.sourceBytes+=attachment.sourceBytes;loaded.annualSpecies=attachment;
    }catch(error){if(current())this.annualSpeciesError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.annualSpeciesBusy=false;refresh();}}
  }

  private bindAnnualSpecies(root:HTMLElement,view:'planet'|'universe',current:()=>boolean,getDate:()=>Ns|null,refresh:()=>void,seek:(date:Ns)=>void):void{
    const loaded=this.loaded,attachment=loaded?.annualSpecies;
    if(!loaded)return;
    const ownsImport=()=>root.isConnected&&current()&&this.loaded===loaded;
    const owns=()=>ownsImport()&&loaded.annualSpecies===attachment;
    const input=root.querySelector<HTMLInputElement>(`#civ-annual-species-${view}-files`);
    // Source selection belongs to the retained import, so it stays usable after
    // pagehide retires an attachment while the browser preserves this DOM.
    if(input)input.onchange=()=>{if(!ownsImport()||this.busy)return;const files=Array.from(input.files??[]);input.value='';if(files.length)void this.selectAnnualSpecies(files,refresh);};
    const clear=root.querySelector<HTMLButtonElement>(`#civ-annual-species-${view}-clear`);
    if(clear)clear.onclick=()=>{if(owns()){this.dropAnnualSpecies();refresh();}};
    if(!attachment)return;
    const specimenKey=this.key,specimenEntry=specimenKey===null?null:this.registry.get(specimenKey);
    const specimenStable=()=>specimenKey!==null&&!!specimenEntry&&this.registry.get(specimenKey)===specimenEntry&&specimenEntry.loaded===loaded&&this.loaded===loaded&&this.key===specimenKey&&loaded.annualSpecies===attachment;
    this.annualLineageContext.bind(root,{
      getOwner:()=>{const date=getDate();return specimenStable()&&date!==null?this.annualLineageContextOwner(date,view):null;},refresh,
      onShow:()=>this.annualEvolutionVisual.hidePlanetPresentation(),
      seek:date=>{if(specimenStable()&&getDate()!==null)seek(date);},
      replaceCharge:(before,after)=>{
        if(!specimenEntry)return false;
        // Always debit the captured entry on release, even after body/import
        // navigation or registry removal. A new active entry must never pay it.
        if(after===0){specimenEntry.sourceBytes-=before;return true;}
        if(!specimenStable()||!this.canRetainCurrentImport(specimenEntry.sourceBytes-before+after))return false;
        specimenEntry.sourceBytes=specimenEntry.sourceBytes-before+after;return true;
      }
    });
    this.annualSpecimen.bind(root,{
      getOwner:()=>{const date=getDate();return specimenStable()&&date!==null?this.annualSpecimenOwner(date,view):null;},refresh,
      canReplace:bytes=>specimenStable()&&this.canRetainCurrentImport(specimenEntry!.sourceBytes-this.annualSpecimen.sourceBytes+bytes),
      clearSpeciesFilter:()=>{if(!specimenStable()||view!=='planet')return;this.hideAnnualCohortIllustration();this.annualCohortSelection.planet.markerSpecies=null;refresh();},
      replaceCharge:(before,after)=>{
        if(!specimenEntry||specimenKey===null||this.registry.get(specimenKey)!==specimenEntry)return after===0;
        if(after>0&&(!specimenStable()||!this.canRetainCurrentImport(specimenEntry.sourceBytes-before+after)))return false;
        specimenEntry.sourceBytes=specimenEntry.sourceBytes-before+after;return true;
      }
    });
    const biology=loaded.annualSpeciesBiology,ownsBiology=()=>owns()&&loaded.annualSpeciesBiology===biology;
    const biologyInput=root.querySelector<HTMLInputElement>(`#civ-annual-species-${view}-biology-file`);
    if(biologyInput)biologyInput.onchange=()=>{if(!owns()||this.busy||this.annualSpeciesBusy)return;const file=biologyInput.files?.[0];biologyInput.value='';if(file)void this.selectAnnualSpeciesBiology(file,refresh);};
    const biologyClear=root.querySelector<HTMLButtonElement>(`#civ-annual-species-${view}-biology-clear`);
    if(biologyClear)biologyClear.onclick=()=>{if(ownsBiology()){this.dropAnnualSpeciesBiology();refresh();}};
    const biologyOriginal=root.querySelector<HTMLButtonElement>(`#civ-annual-species-${view}-biology-original`);
    if(biologyOriginal)biologyOriginal.onclick=()=>{if(!ownsBiology()||!biology)return;const url=URL.createObjectURL(new Blob([biology.originalBytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download='original-annual-species-bundle.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
    const evolution=loaded.annualSpeciesEvolution,ownsEvolution=()=>ownsBiology()&&loaded.annualSpeciesEvolution===evolution,prefix=`civ-annual-evolution-${view}`;
    const evolutionInput=root.querySelector<HTMLInputElement>(`#${prefix}-files`);
    if(evolutionInput)evolutionInput.onchange=()=>{if(!ownsBiology()||!biology||this.busy||this.annualSpeciesBusy||this.annualSpeciesBiologyBusy)return;const files=Array.from(evolutionInput.files??[]);evolutionInput.value='';if(files.length)void this.selectAnnualSpeciesEvolution(files,refresh);};
    const evolutionClear=root.querySelector<HTMLButtonElement>(`#${prefix}-clear`);
    if(evolutionClear)evolutionClear.onclick=()=>{if(ownsEvolution()){this.dropAnnualSpeciesEvolution();refresh();}};
    if(evolution){
      const state=this.annualSpeciesSelection[view].evolution;
      for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-evolution-${view}-inspect]`))button.onclick=()=>{if(!ownsEvolution())return;const index=Number(button.getAttribute(`data-annual-evolution-${view}-inspect`));if(!Number.isInteger(index)||!evolution.events[index])return;state.selected=index;state.changePage=0;state.relationshipPage=0;refresh();};
      for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-evolution-${view}-page]`))button.onclick=()=>{if(!ownsEvolution())return;const kind=button.getAttribute(`data-annual-evolution-${view}-page`),delta=Number(button.dataset.delta),field=kind==='event'?'eventPage':kind==='change'?'changePage':kind==='relationship'?'relationshipPage':null;if(field&&(delta===1||delta===-1)){state[field]=Math.max(0,state[field]+delta);refresh();}};
      for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-evolution-${view}-seek]`))button.onclick=()=>{if(!ownsEvolution())return;const index=Number(button.getAttribute(`data-annual-evolution-${view}-seek`)),event=evolution.events[index];if(!Number.isInteger(index)||index!==state.selected||!event)return;seek(BigInt(event.instantNs));};
      for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-evolution-${view}-original]`))button.onclick=()=>{if(!ownsEvolution())return;const index=Number(button.getAttribute(`data-annual-evolution-${view}-original`)),event=evolution.events[index];if(!Number.isInteger(index)||index!==state.selected||!event)return;const url=URL.createObjectURL(new Blob([event.originalBytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download=`annual-evolution-event-${String(index+1).padStart(3,'0')}.json`;anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
      const key=this.key,entry=key===null?null:this.registry.get(key);
      // Async work survives its own synchronous rerender. DOM connectivity is
      // owned by the workspace; this join binds retained sources, not old nodes.
      const stable=()=>key!==null&&!!entry&&this.registry.get(key)===entry&&entry.loaded===loaded&&this.loaded===loaded&&this.key===key&&loaded.annualSpecies===attachment&&loaded.annualSpeciesBiology===biology&&loaded.annualSpeciesEvolution===evolution;
      this.annualEvolutionVisual.bind(root,{
        getOwner:()=>{const date=getDate();return stable()&&date!==null?this.annualEvolutionVisualOwner(date,view):null;},refresh,
        onShow:()=>this.annualLineageContext.hidePlanetPresentation(),
        canReplace:bytes=>stable()&&this.canRetainCurrentImport(entry!.sourceBytes-this.annualEvolutionVisual.sourceBytes+bytes),
        replaceCharge:(before,after)=>{
          if(!entry||key===null||this.registry.get(key)!==entry)return after===0;
          if(after>0&&(!stable()||!this.canRetainCurrentImport(entry.sourceBytes-before+after)))return false;
          entry.sourceBytes=entry.sourceBytes-before+after;return true;
        }
      });
      this.annualEvolutionSource.bind(root,{
        getOwner:()=>{const date=getDate();return stable()&&date!==null?this.annualEvolutionVisualOwner(date,view):null;},refresh,
        canReplace:bytes=>stable()&&this.canRetainCurrentImport(entry!.sourceBytes-this.annualEvolutionSource.sourceBytes+bytes),
        replaceCharge:(before,after)=>{
          if(!entry||key===null||this.registry.get(key)!==entry)return after===0;
          if(after>0&&(!stable()||!this.canRetainCurrentImport(entry.sourceBytes-before+after)))return false;
          entry.sourceBytes=entry.sourceBytes-before+after;return true;
        }
      });
    }
    const state=this.annualSpeciesSelection[view],rows=attachment.refinement.rows;
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-${view}-inspect]`))button.onclick=()=>{
      if(!owns())return;const index=Number(button.getAttribute(`data-annual-${view}-inspect`));
      if(!Number.isInteger(index)||index<0||!rows[index])return;if(index!==state.selected)this.annualSpecimen.reset();state.selected=index;state.assignmentPage=0;refresh();
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-${view}-page]`))button.onclick=()=>{
      if(!owns())return;const kind=button.getAttribute(`data-annual-${view}-page`),delta=Number(button.dataset.delta);
      if(delta!==1&&delta!==-1)return;
      const field=kind==='sample'?'samplePage':kind==='assignment'?'assignmentPage':kind==='gap'?'gapPage':null;
      if(field){state[field]=Math.max(0,state[field]+delta);refresh();}
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-annual-${view}-seek]`))button.onclick=()=>{
      if(!owns())return;const index=Number(button.getAttribute(`data-annual-${view}-seek`));
      if(!Number.isInteger(index)||index<0||index!==state.selected||!rows[index])return;
      seek(BigInt(rows[index].effectiveNs));
    };
  }

  private dropSpatial():void {
    this.dropAnnualCohorts();
    this.dropAllocation();
    ++this.allocationRequest;this.allocationBusy=false;this.allocationError=null;
    ++this.spatialRequest;this.spatialBusy=false;this.spatialError=null;
    const loaded=this.loaded;
    if(loaded?.spatial){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.spatial.sourceBytes;
      loaded.spatial=null;
    }
    if(loaded)loaded.spatialBytes=null;
    this.spatialSelection={planet:{row:null,arc:0,region:0},universe:{row:null,arc:0,region:0}};
  }

  private spatialHtml(dateNs:Ns,view:'planet'|'universe'):string {
    const loaded=this.loaded!,attachment=loaded.spatial,index=this.currentIndex(dateNs,loaded);
    const file=view==='planet'?`<label for="civ-spatial-file">Valgfri lokal annual-spatial-observations-1 JSON til denne præcise body-v2-import</label>
      <input id="civ-spatial-file" type="file" accept=".json,application/json" ${this.busy?'disabled':''}>
      <p role="status">${this.spatialBusy?'Læser og kontrollerer regional vedhæftning…':this.spatialError?`Regional vedhæftning afvist: ${escape(this.spatialError)}`:attachment?'Regional vedhæftning matcher hele den kanoniske annual-body-import. Kildebytes og simulation er ikke verificeret.':'Ingen regional vedhæftning indlæst.'}</p>`:'';
    let details='';
    if(attachment){
      const row=index===null?null:attachment.observations[index]!;
      const state=this.spatialSelection[view];
      if(state.row!==index){state.row=index;state.arc=0;state.region=0;}
      const nav=this.missingSpatialSampleButtons(dateNs,view);
      details=`<p class="code">Kanonisk body-v2 SHA-256: ${escape(attachment.annualBodyPin.sha256)}<br>Body-v2 kanoniske bytes: ${attachment.annualBodyPin.byteLength} · regionale kildebytes: ${attachment.sourceBytes}<br>Regionpartition: ${escape(attachment.policies.regionPartitionVersion)} · celler: ${escape(attachment.policies.cellPartitionVersion)}</p>${nav}`;
      if(!row)details+='<p>Ukendt regional tilstand · ingen leveret observation for dette lokale år/dato. Der interpoleres eller ekstrapoleres ikke; slutgrænsen gælder kun præcis ved slutdatoen.</p>';
      else{
        details+=`<p class="code">Leveret år ${row.year} · sourceTick ${escape(row.sourceTick)} · annualOffset ${row.annualOffset}<br>Præcis deklareret sampledato: ${this.sampleDate(loaded.observations.artifact.observations[index!]!,loaded)} ns<br>Status: ${escape(row.status)} · årlig observeret body-population: ${row.population===null?'ukendt':escape(row.population)}</p>`;
        if(dateNs!==this.sampleDate(loaded.observations.artifact.observations[index!]!,loaded))details+='<p>Atlas-datoen bruger den leverede observation for dette lokale år, efter den eksisterende årsdatoregel. Dette er ikke en interpoleret regional tilstand.</p>';
        if(!row.arcs.length)details+=`<p>${row.status==='not-inspected'?'Kildedekaden blev ikke inspiceret.':'Ingen aktiv stepped arc leveret i denne inspektion.'} Regioner, bosættelser og beboere udledes ikke.</p>`;
        else{
          state.arc=Math.max(0,Math.min(state.arc,row.arcs.length-1));
          const arc=row.arcs[state.arc]!;
          state.region=Math.max(0,Math.min(state.region,Math.max(0,arc.regions.length-1)));
          details+=`<label for="civ-spatial-${view}-arc">Observeret arc-indeks (1–${row.arcs.length})</label><input id="civ-spatial-${view}-arc" type="number" min="1" max="${row.arcs.length}" step="1" value="${state.arc+1}">
            <p class="code">Arc: ${escape(arc.id)}<br>Lineage: ${escape(arc.lineageId)}<br>Årlig observeret arc-population: ${escape(arc.population)} · æra: ${escape(era(arc.era))}<br>Samplet kategorisk arc-æra: E${arc.sampledState.era}</p>`;
          if(!arc.regions.length)details+='<p>Ingen regioner leveret for denne arc.</p>';
          else{
            const region=arc.regions[state.region]!;
            details+=`<label for="civ-spatial-${view}-region">Observeret regionindeks (1–${arc.regions.length})</label><input id="civ-spatial-${view}-region" type="number" min="1" max="${arc.regions.length}" step="1" value="${state.region+1}">
              <p class="code">Region: ${escape(region.id)}<br>localId: ${escape(region.localId)}<br>Årlig observeret regionspopulation: ${escape(region.population)}</p>
              <details><summary>Præcis regional kategorisk sample</summary><pre class="code">${escape(eventJson(region.sampledState))}</pre></details>
              <p>16 leverede celler. Årlig observeret population er adskilt fra boundary-population og tærskelaktivitet. Resident allocations require the explicit ledger attachment below. Arvens kategoriske cellestate er regionens staircase-sample, ikke en selvstændig årlig samfundssimulation.</p>
              ${region.cells.map(cell=>{
                const threshold=cell.thresholdState,episode=threshold.episode;
                return `<details><summary>${escape(cell.id)} · årlig population ${escape(cell.population)} · boundary-tærskel ${escape(threshold.status)}</summary>
                  <p class="code">Årlig observeret cellepopulation: ${escape(cell.population)}<br>Boundary-population: ${escape(threshold.boundaryPopulation)}<br>Tærskel: ${threshold.threshold} · boundaryTick: ${escape(threshold.boundaryTick)}<br>Tilgængelig sammenhængende boundary-historik fra tick: ${escape(threshold.historyAvailableFromTick)}<br>Logisk site: ${escape(cell.site.id)}<br>Opaque placementToken: ${cell.site.placementToken} · ingen fysisk position</p>
                  <p>${!episode?'Inaktiv boundary-tærskel; ingen aktiv tærskel-episode.':episode.leftCensored?`Venstrecensureret tærskel-episode: onset ukendt. Først observeret aktiv ved tick ${escape(episode.firstObservedActiveTick)}; foundingTick og townId er null.`:`Deklareret observeret tærskelkrydsning ved tick ${escape(episode.firstObservedActiveTick)}. Kildens foundingTick: ${escape(episode.foundingTick)}; threshold townId: ${escape(episode.townId)}. Det er ikke en bosættelses grundlæggelse.`}</p>
                  <pre class="code">${escape(eventJson(cell.sampledState))}</pre></details>`;
              }).join('')}`;
          }
        }
      }
      details+=`<button type="button" id="civ-spatial-${view}-clear">Ryd regional vedhæftning</button>`;
    }
    return `<section aria-label="Regional population observations"><h4>Regional population observations · deklareret scenarie, ikke verificeret</h4>
      <p>Regioner, celler og logiske sites er observationsidentiteter. Tokens er opaque og angiver ingen koordinater, terrænplacering eller bosættelse. Boundary-tærskler etablerer ingen settlement residents, artsmedlemskab, kontinuitet, grundlæggelsesdato eller Atlas-events.</p>${file}${details}</section>${this.allocationHtml(dateNs,view)}`;
  }

  private dropAllocation():void {
    this.dropSettlement(true);
    ++this.allocationRequest;this.allocationBusy=false;this.allocationError=null;
    const loaded=this.loaded;
    if(loaded?.allocation){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.allocation.sourceBytes;
      loaded.allocation=null;
    }
    if(loaded)loaded.allocationBytes=null;
    this.allocationSelection={planet:allocationViewSelection(),universe:allocationViewSelection()};
    this.settlementSampleSelection={planet:settlementSampleSelection(),universe:settlementSampleSelection()};
  }

  private allocationHtml(dateNs:Ns,view:'planet'|'universe'):string {
    const loaded=this.loaded!;if(!loaded.spatial)return '';
    const attachment=loaded.allocation;
    const file=view==='planet'?`<label for="civ-allocation-file">Valgfri komplet resident-allocation-ledger-1 eller Atlas cohort-review-input-1 JSON</label>
      <input id="civ-allocation-file" type="file" accept=".json,application/json" ${this.busy||this.spatialBusy?'disabled':''}>
      <p role="status">${this.allocationBusy?'Læser komplette allocation-historikker…':this.allocationError?`Allocation afvist: ${escape(this.allocationError)}`:attachment?'Allocation-historik indlæst. Kildestatus vises pr. beslutning.':'Ingen allocation-historik indlæst.'}</p>`:'';
    return `<section aria-label="Settlement allocation ledger review"><h4>Settlement allocations · forfattede scenariebeslutninger</h4>
      <p>Review af leverede ledgers. Ingen koordinater, fysisk bosættelse, individer, artsbiologi eller populationsprovider oprettes.</p>${file}
      ${attachment?settlementSampleTimelineHtml(attachment,loaded.spatial.artifact,loaded.originNs,dateNs,view,this.settlementSampleSelection[view],
        [...loaded.settlementBindings.values()].map(retained=>({binding:retained.binding,sha256:retained.originalSha256,
          current:!this.busy&&!this.spatialBusy&&!this.allocationBusy&&!this.settlementBusy&&retained.reviewContext===this.settlementContext&&
            retained.review?.status==='current-supplied-context-only'&&retained.binding.atlas.sampleNs===dateNs.toString()})),loaded.authoring.envelope.binding)+
        allocationReviewHtml(attachment,dateNs,loaded.originNs,view,this.allocationSelection[view],loaded.spatial.artifact)+`<button type="button" id="civ-allocation-${view}-clear">Ryd allocation-vedhæftning</button>`:''}</section>${view==='planet'&&attachment?this.settlementHtml(dateNs):''}`;
  }

  private retireSettlementRequest():void {
    this.individualPreview.retire(this.loaded?.settlementIndividualPreview);
    this.individualArrangement.retire(this.loaded?.settlementIndividualArrangement);
    this.speciesIllustration.retire(this.loaded?.settlementSpeciesIllustration);this.individualMembership.retire(this.loaded?.settlementIndividualMembership);
    this.planWorkspace.retire(this.loaded?.settlementPlan);
    this.hideSettlementPoint();
    ++this.settlementRequest;this.settlementBusy=false;this.settlementError=null;
  }

  private dropSettlement(all=false):void {
    this.dropSettlementPlan();
    this.dropSettlementSpecies();
    this.retireSettlementRequest();
    const loaded=this.loaded;
    if(loaded){
      const removed=all?[...loaded.settlementBindings.values()]:loaded.settlement?[loaded.settlement]:[];
      const bytes=removed.reduce((sum,binding)=>sum+binding.originalBytes.length,0);
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=bytes;
      if(all)loaded.settlementBindings.clear();else if(loaded.settlement)loaded.settlementBindings.delete(loaded.settlement.originalSha256);
      loaded.settlement=null;
    }
    this.settlementDraft={resident:'',destination:'',cohort:'',id:'',author:'',rationale:'',latitude:'',longitude:''};
  }

  /** Mirrors the complete-history resident selector, including replaced rows.
   * Only active, source-current records become authoring choices. */
  private settlementChoices() {
    const attachment=this.loaded?.allocation;
    const history=attachment?.document.residentAllocationLedger??attachment?.document;
    const resident=history?.records[this.allocationSelection.planet.resident];
    const active=attachment?.residents.find(row=>row.record.recordSha256===resident?.recordSha256);
    const destinations:AtlasSettlementBinding['destination'][]=resident?.allocations.flatMap((region:any)=>region.cells.flatMap((cell:any)=>
      cell.settlements.map((settlement:any)=>({kind:'settlement' as const,regionId:region.regionId,cellId:cell.cellId,siteId:cell.siteId,settlementId:settlement.id}))))??[];
    const cohorts=attachment?.cohorts.filter(row=>row.status==='current-supplied-sources-only'&&
      row.record.parents.residentAllocation.recordSha256===resident?.recordSha256)??[];
    return {resident,active,destinations,cohorts};
  }

  private settlementHtml(dateNs:Ns):string {
    const loaded=this.loaded!,{resident,active,destinations,cohorts}=this.settlementChoices(),draft=this.settlementDraft;
    if(draft.resident!==(resident?.recordSha256??'')){
      this.retireSettlementRequest();draft.resident=resident?.recordSha256??'';draft.destination='';draft.cohort='';draft.latitude='';draft.longitude='';
    }
    const exact=resident?loaded.originNs+BigInt(resident.observation.year)*YEAR_NS:null;
    const eligible=active?.status==='current-supplied-sources-only'&&dateNs===exact&&destinations.length>0;
    const retained=loaded.settlement,review=retained&&retained.reviewContext===this.settlementContext?retained.review:null;
    const field=(id:string,label:string,type='text',extra='')=>`<label for="civ-binding-${id}">${label}</label><input id="civ-binding-${id}" type="${type}" ${extra} value="${escape(draft[id as keyof typeof draft])}">`;
    return `<section aria-label="Authored Atlas settlement binding"><h4>Atlas settlement binding · forfattet punkt</h4>
      <p>Vælg en eksplicit bosættelse fra den valgte resident-beslutning ovenfor. Punktet er en forfatterdeklaration; fysisk overfladeevidens indhentes ikke her. Ingen fysisk bosættelse, egnethed, konstruktion eller population etableres.</p>
      <p class="code">Valgt resident: ${escape(resident?.recordSha256??'ingen')}<br>Resident-status: ${escape(active?.status??'replaced-or-missing')}<br>Præcis sampledato: ${exact??'ingen'} ns · aktuel Atlas-dato: ${dateNs} ns</p>
      <form id="civ-binding-form">
      <label for="civ-binding-destination">Eksplicit settlement-destination · nul beboere tilladt</label>
      <select id="civ-binding-destination" required><option value="">Vælg bosættelse</option>${destinations.map(destination=>{
        const value=atlasSettlementCanonicalJson(destination);
        return `<option value="${escape(value)}" ${draft.destination===value?'selected':''}>${escape(destination.settlementId)} · ${escape(destination.regionId)} / ${escape(destination.cellId)} / ${escape(destination.siteId)}</option>`;
      }).join('')}</select>
      <label for="civ-binding-cohort">Valgfri aktuel cohort med samme resident-parent</label>
      <select id="civ-binding-cohort"><option value="">Ingen cohort-parent</option>${cohorts.map(row=>`<option value="${escape(row.record.recordSha256)}" ${draft.cohort===row.record.recordSha256?'selected':''}>${escape(row.record.decision.id)} · ${escape(row.record.recordSha256)}</option>`).join('')}</select>
      ${field('id','Forfattet beslutnings-ID','text','required maxlength="256"')}
      ${field('author','Forfatternavn · deklaration','text','required maxlength="256"')}
      <label for="civ-binding-rationale">Begrundelse for det forfattede punkt</label><textarea id="civ-binding-rationale" required maxlength="4096">${escape(draft.rationale)}</textarea>
      ${field('latitude','Atlas sfærisk breddegrad (grader, −90 til 90)','number','required min="-90" max="90" step="any"')}
      ${field('longitude','Atlas sfærisk længdegrad (grader, −180 til 180)','number','required min="-180" max="180" step="any"')}
      <p>Body-fixed Y-up: +Y er nordpolen; 0° længde peger mod +X, +90° mod +Z. Ground-surface, højdeoffset 0 m er deklareret uden fysisk overfladekontrol.</p>
      <button type="submit" ${!eligible||this.settlementBusy||this.busy||this.spatialBusy||this.allocationBusy?'disabled':''}>Opret og review forfattet binding</button></form>
      ${!eligible?'<p>Oprettelse kræver en aktuel resident-parent, en eksplicit settlement og dens præcise sampledato.</p>':''}
      <label for="civ-binding-file">Genåbn lokal atlas-settlement-binding-1 JSON (højst 1 MiB)</label><input id="civ-binding-file" type="file" accept=".json,application/json">
      <label for="civ-binding-retained">Separat beholdt bindingsoriginal · valg flytter ingen dato eller punkt</label>
      <select id="civ-binding-retained"><option value="">Vælg original binding</option>${[...loaded.settlementBindings.values()].map(saved=>`<option value="${saved.originalSha256}" ${saved===retained?'selected':''}>${escape(saved.binding.destination.settlementId)} · år ${saved.binding.observation.year} · ${escape(saved.binding.decision.id)} · ${saved.originalSha256}</option>`).join('')}</select>
      <p>Hver original bruger sit eget kildebytebudget og præcise sample/parent. Re-review gælder kun aktuel eksakt dato; øvrige originals og deres punkter anvendes ikke automatisk.</p>
      <p role="status">${this.settlementBusy?'Kontrollerer binding mod de aktuelle kilder…':this.settlementError?`Binding afvist: ${escape(this.settlementError)}`:retained?'Binding beholdes lokalt i hukommelsen.':'Ingen Atlas settlement binding indlæst.'}</p>
      ${retained?`<p class="code">Binding: ${escape(retained.binding.decision.id)} · ${escape(retained.binding.destination.settlementId)}<br>Atlas body: ${escape(retained.binding.atlas.bodyAddress)}<br>Eksakt bindingsdato: ${escape(retained.binding.atlas.sampleNs)} ns<br>Original SHA-256: ${retained.originalSha256} · ${retained.originalBytes.length} bytes<br>Kanonisk parsed SHA-256: ${retained.canonicalPin.sha256}</p>
        <p>Forfatter: ${escape(retained.binding.decision.author)} · ${escape(retained.binding.decision.rationale)}</p>
        <details id="civ-binding-declaration" data-civ-binding-sha="${retained.canonicalPin.sha256}"><summary>Beholdt bindingsdeklaration, punkt og kildepins</summary><pre class="code">${escape(JSON.stringify(retained.binding,null,2))}</pre></details>
        <p>Review: ${escape(review?.status??'afventer review af aktuel Atlas-kontekst')}. Konsistens med leverede kilder autentificerer ikke deres ophav.</p>
        ${review?`<dl>${Object.entries(review.checks).map(([check,status])=>`<dt>${escape(check)}</dt><dd>${escape(status)}</dd>`).join('')}</dl>`:''}
        ${retained.reviewContext===this.settlementContext&&retained.reviewError?`<p>Review fejlede: ${escape(retained.reviewError)}</p>`:''}
        <p>Physical surface evidence: ${retained.binding.surfaceEvidence?'indlæst snapshot; kræver uafhængig query til evidensreview':'ingen (kun forfattet punkt)'}. Provider, population, konstruktion og egnethed: false.</p>
        <button type="button" id="civ-binding-review" ${this.settlementBusy?'disabled':''}>Review igen mod aktuel dato og kilder</button>
        <button type="button" id="civ-binding-point-show" ${!this.pointContext||!this.currentSettlementPoint(this.pointContext)?'disabled':''}>Show authored point · ikke simuleret</button>
        <button type="button" id="civ-binding-point-hide" ${!this.pointRequest?'disabled':''}>Hide authored point</button>
        <p>Kun én eksplicit aktiveret skærmpin på den fokuserede planet. Ingen bygninger, beboere, navigation eller fysisk settlement etableres. Dato, body, rejse eller parent-review/replacement kræver et nyt Show-valg.</p>
        <button type="button" id="civ-binding-download">Download bindings-JSON · beholdte originalbytes</button>
        <button type="button" id="civ-binding-clear">Ryd Atlas binding</button>`:''}</section>${retained?this.settlementSpeciesHtml(dateNs):''}${retained?this.planWorkspace.html(this.settlementPlanOwner(this.pointContext)):''}${retained?this.individualArrangement.html(this.settlementIndividualArrangementOwner(this.pointContext)):''}${retained?this.individualPreview.html(this.settlementIndividualPreviewOwner(this.pointContext)):''}`;
  }

  private settlementPlanOwner(context:CivilizationObservationPanelContext|null):AtlasPlanOwner|null {
    const loaded=this.loaded,entry=this.key?this.registry.get(this.key):null;
    if(!context?.versions||!loaded?.settlement||!loaded.spatial||!loaded.allocation||!loaded.allocationBytes||entry?.loaded!==loaded||identity(context)!==this.key||this.busy||this.spatialBusy||this.allocationBusy||this.settlementBusy)return null;
    return {identity:loaded,attachment:loaded.settlementPlan,bindingIdentity:loaded.settlement,allocationIdentity:loaded.allocation,
      binding:loaded.settlement.binding,bindingBytes:loaded.settlement.originalBytes,allocationBytes:loaded.allocationBytes,
      context:this.settlementReviewContext(context,loaded),contextKey:settlementContextKey(context),focused:context.focused===true};
  }
  private dropSettlementPlan():void {
    this.dropIndividualArrangement();
    this.planWorkspace.retire(this.loaded?.settlementPlan);const loaded=this.loaded;
    if(loaded?.settlementPlan){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=retainedPlanBytes(loaded.settlementPlan);loaded.settlementPlan=null;}
  }
  hideSettlementPlanSymbols():void {this.planWorkspace.retire(this.loaded?.settlementPlan);this.annualPlanWorkspace.retireSymbols();}
  settlementPlanPresentation(context:CivilizationObservationPanelContext|null) {
    const annual=this.annualPlanWorkspace.symbolsPresentation(this.annualPlanOwner(context));
    if(annual){this.planWorkspace.hide();return annual;}
    if(!context||!this.currentSettlementPoint(context)){this.planWorkspace.hide();return null;}
    return this.planWorkspace.presentation(this.settlementPlanOwner(context));
  }
  private bindSettlementPlan(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const loaded=this.loaded,key=this.key;
    const getOwner=()=>this.settlementPlanOwner(getContext());
    this.planWorkspace.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),claimSymbols:()=>this.annualPlanWorkspace.hideSymbols(),
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return owner.identity===loaded&&entry?.loaded===loaded&&this.canRetainCurrentImport(entry!.sourceBytes-retainedPlanBytes(loaded?.settlementPlan??null)+bytes);},
      replace:(owner,attachment)=>{
        const entry=key?this.registry.get(key):null;
        if(!loaded||this.loaded!==loaded||owner.identity!==loaded||owner.bindingIdentity!==loaded.settlement||owner.allocationIdentity!==loaded.allocation||owner.attachment!==loaded.settlementPlan||entry?.loaded!==loaded)return false;
        const dropArrangement=!attachment||attachment.originalSha256!==loaded.settlementPlan?.originalSha256;
        const removed=dropArrangement?retainedIndividualArrangementBytes(loaded.settlementIndividualArrangement)+retainedIndividualPreviewBytes(loaded.settlementIndividualPreview):0;
        const bytes=entry!.sourceBytes-retainedPlanBytes(loaded.settlementPlan)+retainedPlanBytes(attachment)-removed;
        if(!this.canRetainCurrentImport(bytes))return false;
        this.individualPreview.retire(loaded.settlementIndividualPreview);
        this.individualArrangement.retire(loaded.settlementIndividualArrangement);
        if(dropArrangement)this.dropIndividualArrangement();
        entry!.sourceBytes=bytes;loaded.settlementPlan=attachment;return true;
      }});
  }
  private settlementReviewContext(context:CivilizationObservationPanelContext,loaded:Loaded):AtlasSettlementBindingContext {
    if(!loaded.spatial||!loaded.allocation)throw new Error('Regional og allocation-vedhæftning kræves.');
    if(!context.versions)throw new Error('Aktuelle Atlas world-model-versioner kræves til bindingsreview.');
    return {authoring:loaded.authoring,spatial:loaded.spatial,allocation:loaded.allocation,
      annualBodyJson:loaded.observations.canonicalBodyJson,universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,
      dateNs:context.dateNs.toString(),versions:{...context.versions}};
  }

  private async workSettlement(kind:'create'|'import'|'review',file:File|null,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void> {
    // A binding replacement attempt retires its dependent link and source ZIP,
    // even if the previous binding remains after a failed replacement.
    if(kind!=='review'){this.dropSettlementPlan();this.dropSettlementSpecies();}else {this.retireSpeciesLinkRequest();this.invalidateSpeciesLinkReview();}
    this.retireSettlementRequest();
    const request=this.settlementRequest,loaded=this.loaded,context=getContext(),key=this.key;
    if(!loaded?.spatial||!loaded.allocation||!context||identity(context)!==key)return;
    const spatial=loaded.spatial,allocation=loaded.allocation,retained=loaded.settlement;
    const entry=key===null?undefined:this.registry.get(key),contextKey=settlementContextKey(context);
    const current=()=>{
      const latest=getContext();
      return request===this.settlementRequest&&this.loaded===loaded&&loaded.spatial===spatial&&loaded.allocation===allocation&&
        loaded.settlement===retained&&this.key===key&&key!==null&&this.registry.get(key)===entry&&entry?.loaded===loaded&&
        !!latest&&settlementContextKey(latest)===contextKey;
    };
    this.settlementBusy=true;refresh();
    try{
      const reviewContext=this.settlementReviewContext(context,loaded);
      if(kind==='review'){
        if(!retained)return;
        const review=await reviewAtlasSettlementBinding(retained.binding,reviewContext);
        if(!current())return;
        retained.review=review;retained.reviewContext=contextKey;retained.reviewError=null;
      }else{
        let bytes:Uint8Array;
        if(kind==='import'){
          if(!file||file.size<1||file.size>ATLAS_SETTLEMENT_JSON_LIMITS.bytes)throw new Error('Binding JSON skal være 1 byte..1 MiB.');
          if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new Error(registryCapacityMessage);
          bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
          if(bytes.length!==file.size)throw new Error('Bindingsfilens størrelse ændrede sig under læsning.');
        }else{
          const {resident,destinations,cohorts}=this.settlementChoices(),draft={...this.settlementDraft};
          const destination=destinations.find(value=>atlasSettlementCanonicalJson(value)===draft.destination);
          if(!resident||!destination||draft.resident!==resident.recordSha256)throw new Error('Vælg en eksplicit settlement fra den valgte resident-parent.');
          if(draft.cohort&&!cohorts.some(row=>row.record.recordSha256===draft.cohort))throw new Error('Vælg en aktuel cohort med samme resident-parent.');
          if(!draft.latitude.trim()||!draft.longitude.trim())throw new Error('Angiv Atlas sfærisk breddegrad og længdegrad.');
          const latitude=Number(draft.latitude),longitude=Number(draft.longitude);
          if(!Number.isFinite(latitude)||latitude< -90||latitude>90||!Number.isFinite(longitude)||longitude< -180||longitude>180)throw new Error('Atlas sfæriske koordinater er uden for det tilladte interval.');
          const phi=latitude*Math.PI/180,theta=longitude*Math.PI/180;
          const clean=(value:number)=>value===0?0:value;
          const direction=latitude===90?[0,1,0] as const:latitude=== -90?[0,-1,0] as const:
            [clean(Math.cos(phi)*Math.cos(theta)),clean(Math.sin(phi)),clean(Math.cos(phi)*Math.sin(theta))] as const;
          const binding=await createAtlasSettlementBinding({decision:{id:draft.id,author:draft.author,rationale:draft.rationale},
            parents:{residentAllocationRecordSha256:resident.recordSha256,cohortAllocationRecordSha256:draft.cohort||null},destination,direction},reviewContext);
          if(!current())return;
          bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(binding)+'\n');
        }
        const decoded=await decodeAtlasSettlementBinding(bytes);if(!current())return;
        const review=await reviewAtlasSettlementBinding(decoded.binding,reviewContext);if(!current())return;
        const existing=loaded.settlementBindings.get(decoded.originalSha256);
        const sourceBytes=entry!.sourceBytes+(existing?0:decoded.originalBytes.length);
        if(!this.canRetainCurrentImport(sourceBytes))throw new Error(registryCapacityMessage);
        const saved=existing??{...decoded,review,reviewContext:contextKey,reviewError:null};
        saved.review=review;saved.reviewContext=contextKey;saved.reviewError=null;
        loaded.settlementBindings.set(saved.originalSha256,saved);loaded.settlement=saved;entry!.sourceBytes=sourceBytes;
        if(kind==='import'){
          const binding=decoded.binding,history=allocation.document.residentAllocationLedger??allocation.document;
          const index=history.records.findIndex((row:any)=>row.recordSha256===binding.parents.residentAllocationRecordSha256);
          if(index>=0){
            this.allocationSelection.planet.resident=index;this.allocationSelection.planet.cell=0;
            const [x,y,z]=binding.point.direction;
            this.settlementDraft={resident:binding.parents.residentAllocationRecordSha256,destination:atlasSettlementCanonicalJson(binding.destination),
              cohort:binding.parents.cohortAllocationRecordSha256??'',id:binding.decision.id,author:binding.decision.author,rationale:binding.decision.rationale,
              latitude:String(Math.asin(y)*180/Math.PI),longitude:String(Math.atan2(z,x)*180/Math.PI)};
          }
        }
      }
    }catch(error){
      if(current()){
        const message=error instanceof Error?error.message:String(error);this.settlementError=message;
        if(kind==='review'&&retained){retained.review=null;retained.reviewContext=contextKey;retained.reviewError=message;}
      }
    }finally{
      // Successful replacement changes loaded.settlement, so completion checks
      // ownership/context separately from the pre-replacement artifact guard.
      const latest=getContext();
      if(request===this.settlementRequest&&this.loaded===loaded&&latest&&settlementContextKey(latest)===contextKey){this.settlementBusy=false;refresh();}
    }
  }

  private bindSettlement(root:HTMLElement,current:()=>boolean,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const form=root.querySelector<HTMLFormElement>('#civ-binding-form');if(!form)return;
    for(const field of ['destination','cohort','id','author','rationale','latitude','longitude'] as const){
      const input=root.querySelector<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>(`#civ-binding-${field}`);
      if(input)input.oninput=()=>{if(current()){
        const busy=this.settlementBusy;this.retireSettlementRequest();this.settlementDraft[field]=input.value;if(busy)refresh();
      }};
    }
    form.onsubmit=event=>{event.preventDefault();if(current())void this.workSettlement('create',null,getContext,refresh);};
    const file=root.querySelector<HTMLInputElement>('#civ-binding-file');
    if(file)file.onchange=()=>{if(current()){const selected=file.files?.[0]??null;file.value='';if(selected)void this.workSettlement('import',selected,getContext,refresh);}};
    const review=root.querySelector<HTMLButtonElement>('#civ-binding-review');
    if(review)review.onclick=()=>{if(current())void this.workSettlement('review',null,getContext,refresh);};
    const retainedChoice=root.querySelector<HTMLSelectElement>('#civ-binding-retained');
    if(retainedChoice)retainedChoice.onchange=()=>{
      const loaded=this.loaded,saved=loaded?.settlementBindings.get(retainedChoice.value);
      if(!current()||!loaded||!saved)return;
      this.dropSettlementPlan();this.dropSettlementSpecies();this.retireSettlementRequest();
      saved.review=null;saved.reviewContext=null;saved.reviewError=null;loaded.settlement=saved;
      this.settlementDraft.latitude='';this.settlementDraft.longitude='';refresh();
    };
    const clear=root.querySelector<HTMLButtonElement>('#civ-binding-clear');
    if(clear)clear.onclick=()=>{if(current()){this.dropSettlement();refresh();}};
    const show=root.querySelector<HTMLButtonElement>('#civ-binding-point-show');
    if(show)show.onclick=()=>{
      if(!current())return;const context=getContext(),state=context?this.currentSettlementPoint(context):null;
      this.hideSettlementPoint();
      if(context&&state)this.pointRequest={...state,token:String(++this.pointGeneration),contextKey:settlementContextKey(context)};
      refresh();
    };
    const hide=root.querySelector<HTMLButtonElement>('#civ-binding-point-hide');
    if(hide)hide.onclick=()=>{if(current()){this.hideSettlementPoint();refresh();}};
    const download=root.querySelector<HTMLButtonElement>('#civ-binding-download');
    if(download)download.onclick=()=>{
      if(!current()||!this.loaded?.settlement)return;
      const saved=this.loaded.settlement,url=URL.createObjectURL(new Blob([saved.originalBytes.slice().buffer],{type:'application/json'}));
      const anchor=document.createElement('a');anchor.href=url;anchor.download='atlas-settlement-binding.json';
      try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}
    };
    const context=getContext(),retained=this.loaded?.settlement;
    if(current()&&context&&retained&&retained.reviewContext!==settlementContextKey(context)&&!this.settlementBusy){
      void this.workSettlement('review',null,getContext,refresh);
    }
  }

  hideSettlementPoint():void {this.pointRequest=null;}

  private currentSettlementPoint(context:CivilizationObservationPanelContext) {
    const loaded=this.loaded,binding=loaded?.settlement,spatial=loaded?.spatial,allocation=loaded?.allocation;
    if(!context.focused||!context.versions||!loaded||!binding||!spatial||!allocation||this.busy||this.spatialBusy||this.allocationBusy||this.settlementBusy)return null;
    const key=identity(context),entry=this.registry.get(key),review=binding.review,b=binding.binding;
    if(key!==this.key||entry?.loaded!==loaded||settlementContextKey(context)!==this.settlementContext||
      binding.reviewContext!==this.settlementContext||review?.status!=='current-supplied-context-only'||
      review.canonicalPin.sha256!==binding.canonicalPin.sha256||review.canonicalPin.byteLength!==binding.canonicalPin.byteLength||
      b.atlas.universeSeed!==context.universeSeed||b.atlas.bodyAddress!==context.bodyAddress||b.atlas.sampleNs!==context.dateNs.toString()||
      atlasSettlementCanonicalJson(b.atlas.versions)!==atlasSettlementCanonicalJson(context.versions)||
      b.sources.spatial.sha256!==spatial.canonicalPin.sha256||b.sources.spatial.byteLength!==spatial.canonicalPin.byteLength||
      b.sources.annualBody.sha256!==loaded.annualBodyPin.sha256||b.sources.annualBody.byteLength!==loaded.annualBodyPin.byteLength||
      b.sources.allocationOriginal.sha256!==allocation.sha256||b.sources.allocationOriginal.byteLength!==allocation.sourceBytes)return null;
    const resident=allocation.residents.find(row=>row.record.recordSha256===b.parents.residentAllocationRecordSha256&&row.status==='current-supplied-sources-only');
    const cohort=b.parents.cohortAllocationRecordSha256===null?null:allocation.cohorts.find(row=>row.record.recordSha256===b.parents.cohortAllocationRecordSha256&&
      row.status==='current-supplied-sources-only'&&row.record.parents.residentAllocation.recordSha256===b.parents.residentAllocationRecordSha256);
    if(!resident||b.parents.cohortAllocationRecordSha256!==null&&!cohort)return null;
    return {loaded,entry:entry!,spatial,allocation,binding,review,authoring:loaded.authoring,observations:loaded.observations,annualBodyPin:loaded.annualBodyPin,
      resident:resident.record as object,cohort:cohort?cohort.record as object:null};
  }

  /** Synchronous freshness check on every frame. Returning to an earlier date
   * or completing a new review cannot recreate a retired explicit Show intent. */
  settlementPresentation(context:CivilizationObservationPanelContext|null):CivilizationSettlementPresentation|null {
    const request=this.pointRequest;if(!request)return null;
    const state=context?this.currentSettlementPoint(context):null;
    if(!context||!state||request.contextKey!==settlementContextKey(context)||request.loaded!==state.loaded||request.entry!==state.entry||
      request.spatial!==state.spatial||request.allocation!==state.allocation||request.binding!==state.binding||request.review!==state.review||
      request.authoring!==state.authoring||request.observations!==state.observations||request.annualBodyPin!==state.annualBodyPin||
      request.resident!==state.resident||request.cohort!==state.cohort){this.hideSettlementPoint();return null;}
    const binding=state.binding.binding,loaded=state.loaded,link=loaded.settlementSpeciesLink,composition=loaded.settlementSpeciesComposition;
    const review=link?.review;
    const species=link&&composition&&review?.status==='current-supplied-context-only'&&!this.speciesLinkBusy&&
      link.reviewContext===this.settlementContext&&link.reviewedBinding===state.binding&&link.reviewedComposition===composition&&
      link.reviewedAllocationBytes===loaded.allocationBytes&&review.canonicalPin.sha256===link.canonicalPin.sha256&&
      review.canonicalPin.byteLength===link.canonicalPin.byteLength&&
      review.link.sources.binding.sha256===state.binding.canonicalPin.sha256&&review.link.sources.binding.byteLength===state.binding.canonicalPin.byteLength&&
      review.link.sources.allocationOriginal.sha256===state.allocation.sha256&&review.link.sources.allocationOriginal.byteLength===loaded.allocationBytes?.length&&
      review.link.sources.compositionZip.sha256===composition.sha256&&review.link.sources.compositionZip.byteLength===composition.originalBytes.length&&
      review.link.atlas.sampleNs===context.dateNs.toString()&&
      typeof review.selectedCohortCount==='string'&&/^[1-9][0-9]{0,4095}(?![\s\S])/.test(review.selectedCohortCount)
      ?Object.freeze({id:link.link.species.id,revision:link.link.species.revision,selectedCohortCount:review.selectedCohortCount}):null;
    return Object.freeze({token:request.token,bindingSha256:state.binding.canonicalPin.sha256,universeSeed:binding.atlas.universeSeed,
      bodyAddress:binding.atlas.bodyAddress,sampleNs:binding.atlas.sampleNs,settlementId:binding.destination.settlementId,decisionId:binding.decision.id,
      direction:Object.freeze([...binding.point.direction]) as readonly [number,number,number],species});
  }

  /** Marker activation opens existing declarations after checking the exact
   * shown binding again; it never changes date, destination or navigation. */
  focusSettlementPresentation(content:HTMLElement,context:CivilizationObservationPanelContext,presentation:CivilizationSettlementPresentation):boolean {
    const current=this.settlementPresentation(context);
    if(!current||current.token!==presentation.token||current.bindingSha256!==presentation.bindingSha256)return false;
    const declaration=content.querySelector<HTMLDetailsElement>('#civ-binding-declaration');
    if(!content.isConnected||!declaration?.isConnected||declaration.dataset.civBindingSha!==current.bindingSha256)return false;
    for(let node:HTMLElement|null=declaration;node;node=node.parentElement)if(node instanceof HTMLDetailsElement)node.open=true;
    this.open=true;declaration.querySelector<HTMLElement>('summary')?.focus({preventScroll:true});declaration.scrollIntoView({block:'nearest'});
    return true;
  }

  private retireSpeciesLinkRequest():void {
    this.individualPreview.retire(this.loaded?.settlementIndividualPreview);
    this.individualArrangement.retire(this.loaded?.settlementIndividualArrangement);
    this.speciesIllustration.retire(this.loaded?.settlementSpeciesIllustration);this.individualMembership.retire(this.loaded?.settlementIndividualMembership);
    ++this.speciesLinkRequest;this.speciesLinkBusy=false;this.speciesLinkError=null;
  }

  private invalidateSpeciesLinkReview():void {
    const retained=this.loaded?.settlementSpeciesLink;
    if(retained){retained.review=null;retained.reviewContext=null;retained.reviewError=null;
      retained.reviewedComposition=null;retained.reviewedBinding=null;retained.reviewedAllocationBytes=null;}
  }

  private dropSpeciesComposition():void {
    this.dropSpeciesIllustration();
    this.retireSpeciesLinkRequest();this.invalidateSpeciesLinkReview();
    const loaded=this.loaded;
    if(loaded?.settlementSpeciesComposition){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.settlementSpeciesComposition.originalBytes.length;
      loaded.settlementSpeciesComposition=null;
    }
  }

  private dropSpeciesLink():void {
    this.dropSpeciesIllustration();
    this.retireSpeciesLinkRequest();const loaded=this.loaded;
    if(loaded?.settlementSpeciesLink){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=loaded.settlementSpeciesLink.originalBytes.length;
      loaded.settlementSpeciesLink=null;
    }
    this.speciesLinkDraft={species:'',id:'',author:'',rationale:''};
  }

  private dropSettlementSpecies():void {this.dropSpeciesComposition();this.dropSpeciesLink();}

  private dropSpeciesIllustration():void {
    this.dropIndividualArrangement();
    const membership=this.loaded?.settlementIndividualMembership;this.individualMembership.retire(membership);
    if(this.loaded&&membership){for(const entry of this.registry.values())if(entry.loaded===this.loaded)entry.sourceBytes-=retainedIndividualMembershipBytes(membership);this.loaded.settlementIndividualMembership=null;}
    const loaded=this.loaded;this.speciesIllustration.retire(loaded?.settlementSpeciesIllustration);
    if(loaded?.settlementSpeciesIllustration){
      for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=retainedSettlementSpeciesIllustrationBytes(loaded.settlementSpeciesIllustration);
      loaded.settlementSpeciesIllustration=null;
    }
  }

  private settlementSpeciesIllustrationOwner(context:CivilizationObservationPanelContext|null):SettlementSpeciesIllustrationOwner|null {
    const loaded=this.loaded,entry=this.key?this.registry.get(this.key):null;
    if(!context?.versions||!loaded?.settlementSpeciesLink||!loaded.settlementSpeciesComposition||!loaded.settlement||!loaded.allocation||!loaded.allocationBytes||!loaded.spatial||
      entry?.loaded!==loaded||identity(context)!==this.key||this.busy||this.spatialBusy||this.allocationBusy||this.settlementBusy||this.speciesLinkBusy)return null;
    return {identity:loaded,attachment:loaded.settlementSpeciesIllustration,linkIdentity:loaded.settlementSpeciesLink,
      compositionIdentity:loaded.settlementSpeciesComposition,bindingIdentity:loaded.settlement,allocationIdentity:loaded.allocationBytes,
      link:loaded.settlementSpeciesLink.link,linkBytes:loaded.settlementSpeciesLink.originalBytes,context:this.settlementSpeciesContext(context,loaded),
      contextKey:settlementContextKey(context),focused:context.focused===true};
  }

  private bindSpeciesIllustration(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const loaded=this.loaded,key=this.key,getOwner=()=>this.settlementSpeciesIllustrationOwner(getContext());
    this.speciesIllustration.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return owner.identity===loaded&&entry?.loaded===loaded&&
        this.canRetainCurrentImport(entry!.sourceBytes-retainedSettlementSpeciesIllustrationBytes(loaded?.settlementSpeciesIllustration??null)+bytes);},
      replace:(owner,attachment)=>{
        const entry=key?this.registry.get(key):null,now=getOwner();
        if(!loaded||!now||now.identity!==owner.identity||now.attachment!==owner.attachment||now.linkIdentity!==owner.linkIdentity||now.compositionIdentity!==owner.compositionIdentity||
          now.bindingIdentity!==owner.bindingIdentity||now.allocationIdentity!==owner.allocationIdentity||now.contextKey!==owner.contextKey||entry?.loaded!==loaded)return false;
        const bytes=entry!.sourceBytes-retainedSettlementSpeciesIllustrationBytes(loaded.settlementSpeciesIllustration)+retainedSettlementSpeciesIllustrationBytes(attachment);
        if(!this.canRetainCurrentImport(bytes))return false;
        entry!.sourceBytes=bytes;loaded.settlementSpeciesIllustration=attachment;return true;
      }});
  }

  private settlementIndividualMembershipOwner(context:CivilizationObservationPanelContext|null):SettlementIndividualMembershipOwner|null {
    const owner=this.settlementSpeciesIllustrationOwner(context);return owner&&this.loaded?{...owner,attachment:this.loaded.settlementIndividualMembership}:null;
  }

  private bindIndividualMembership(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const loaded=this.loaded,key=this.key,getOwner=()=>this.settlementIndividualMembershipOwner(getContext());
    this.individualMembership.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return owner.identity===loaded&&entry?.loaded===loaded&&
        this.canRetainCurrentImport(entry!.sourceBytes-retainedIndividualMembershipBytes(loaded?.settlementIndividualMembership??null)+bytes);},
      replace:(owner,attachment)=>{
        const entry=key?this.registry.get(key):null,now=getOwner();
        if(!loaded||!now||now.identity!==owner.identity||now.attachment!==owner.attachment||now.linkIdentity!==owner.linkIdentity||now.compositionIdentity!==owner.compositionIdentity||
          now.bindingIdentity!==owner.bindingIdentity||now.allocationIdentity!==owner.allocationIdentity||now.contextKey!==owner.contextKey||entry?.loaded!==loaded)return false;
        const dropArrangement=!attachment||attachment.transport.sha256!==loaded.settlementIndividualMembership?.transport.sha256;
        const removed=dropArrangement?retainedIndividualArrangementBytes(loaded.settlementIndividualArrangement)+retainedIndividualPreviewBytes(loaded.settlementIndividualPreview):0;
        const bytes=entry!.sourceBytes-retainedIndividualMembershipBytes(loaded.settlementIndividualMembership)+retainedIndividualMembershipBytes(attachment)-removed;
        if(!this.canRetainCurrentImport(bytes))return false;
        this.individualPreview.retire(loaded.settlementIndividualPreview);
        this.individualArrangement.retire(loaded.settlementIndividualArrangement);
        if(dropArrangement)this.dropIndividualArrangement();
        entry!.sourceBytes=bytes;loaded.settlementIndividualMembership=attachment;return true;
      }});
  }

  private dropIndividualArrangement():void {
    this.dropIndividualPreview();
    const loaded=this.loaded,value=loaded?.settlementIndividualArrangement;this.individualArrangement.retire(value);
    if(loaded&&value){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=retainedIndividualArrangementBytes(value);loaded.settlementIndividualArrangement=null;}
  }
  private settlementIndividualArrangementOwner(context:CivilizationObservationPanelContext|null):SettlementIndividualArrangementOwner|null {
    const member=this.settlementIndividualMembershipOwner(context),plan=this.settlementPlanOwner(context),membership=member?.attachment;
    if(!member||!plan?.attachment||!membership||!this.loaded)return null;
    return {...member,attachment:this.loaded.settlementIndividualArrangement,planIdentity:plan.attachment,planBytes:plan.attachment.originalBytes,
      membershipIdentity:membership,membershipBytes:membership.transport.originalBytes,selection:membership.selection,symbols:this.planWorkspace.presentation(plan)};
  }
  private bindIndividualArrangement(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const loaded=this.loaded,key=this.key,getOwner=()=>this.settlementIndividualArrangementOwner(getContext());
    this.individualArrangement.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return owner.identity===loaded&&entry?.loaded===loaded&&
        this.canRetainCurrentImport(entry!.sourceBytes-retainedIndividualArrangementBytes(loaded?.settlementIndividualArrangement??null)+bytes);},
      replace:(owner,attachment)=>{
        const entry=key?this.registry.get(key):null,now=getOwner();
        if(!loaded||!now||now.identity!==owner.identity||now.attachment!==owner.attachment||now.linkIdentity!==owner.linkIdentity||now.compositionIdentity!==owner.compositionIdentity||
          now.bindingIdentity!==owner.bindingIdentity||now.allocationIdentity!==owner.allocationIdentity||now.planIdentity!==owner.planIdentity||now.membershipIdentity!==owner.membershipIdentity||now.selection!==owner.selection||now.contextKey!==owner.contextKey||entry?.loaded!==loaded)return false;
        const bytes=entry!.sourceBytes-retainedIndividualArrangementBytes(loaded.settlementIndividualArrangement)+retainedIndividualArrangementBytes(attachment);
        if(!this.canRetainCurrentImport(bytes))return false;this.individualPreview.retire(loaded.settlementIndividualPreview);entry!.sourceBytes=bytes;loaded.settlementIndividualArrangement=attachment;return true;
      }});
  }

  private dropIndividualPreview():void {
    const loaded=this.loaded,value=loaded?.settlementIndividualPreview;this.individualPreview.retire(value);
    if(loaded&&value){for(const entry of this.registry.values())if(entry.loaded===loaded)entry.sourceBytes-=retainedIndividualPreviewBytes(value);loaded.settlementIndividualPreview=null;}
  }
  private settlementIndividualPreviewOwner(context:CivilizationObservationPanelContext|null):SettlementIndividualPreviewOwner|null {
    const loaded=this.loaded,owner=this.settlementIndividualArrangementOwner(context),plan=loaded?.settlementPlan,arrangement=loaded?.settlementIndividualArrangement,
      membership=loaded?.settlementIndividualMembership,biological=loaded?.settlementSpeciesIllustration?.biological,link=loaded?.settlementSpeciesLink;
    if(!context||!loaded||!owner||!plan?.review||!plan.mapping||!arrangement?.review||!membership?.review||!biological||!this.currentSettlementPoint(context))return null;
    if(plan.reviewContext!==owner.contextKey||plan.reviewedBinding!==owner.bindingIdentity||plan.reviewedAllocation!==loaded.allocation||
      link?.review?.status!=='current-supplied-context-only'||link.reviewContext!==owner.contextKey||link.reviewedBinding!==loaded.settlement||link.reviewedComposition!==loaded.settlementSpeciesComposition||link.reviewedAllocationBytes!==loaded.allocationBytes)return null;
    const m=membership.reviewOwner,a=arrangement.reviewOwner;
    const matches=(value:SettlementIndividualMembershipOwner|SettlementIndividualArrangementOwner|null)=>!!value&&value.identity===owner.identity&&value.linkIdentity===owner.linkIdentity&&value.compositionIdentity===owner.compositionIdentity&&value.bindingIdentity===owner.bindingIdentity&&value.allocationIdentity===owner.allocationIdentity&&value.contextKey===owner.contextKey;
    if(!matches(m)||!matches(a)||membership.review.record.recordSha256!==membership.selection||a!.planIdentity!==plan||a!.membershipIdentity!==membership||a!.selection!==membership.selection||
      biological.bundleSha256!==membership.review.sourceBytePins.speciesBundle.sha256||biological.bundleSha256!==link.link.sources.speciesBundle.sha256)return null;
    return {attachment:loaded.settlementIndividualPreview,arrangementOwner:owner,arrangement,arrangementReview:arrangement.review,membership,plan,bindingReview:loaded.settlement!.review!,biological};
  }
  /** Explicit Show intent, polled by the scene owner. Original ZIP bytes remain
   * registry-owned; the scene must reopen and hash-check before GLB loading. */
  settlementIndividualPreviewPresentation(context:CivilizationObservationPanelContext|null) {
    const namedOwner=()=>this.annualNamedOwner(context),named=this.annualNamedWorkspace.presentation(namedOwner(),namedOwner);if(named)return named;
    const annualOwner=()=>this.annualPlanOwner(context),building=this.annualPlanWorkspace.buildingVisualPresentation(annualOwner(),annualOwner);if(building)return building;
    const annual=this.annualPlanWorkspace.presentation(annualOwner(),annualOwner);if(annual)return annual;
    const getOwner=()=>this.settlementIndividualPreviewOwner(context);
    return this.individualPreview.presentation(getOwner(),getOwner);
  }
  annualEvolutionPlanetPresentation(context:CivilizationObservationPanelContext|null):AnnualEvolutionPlanetSceneRequest|null {
    if(!context){this.annualEvolutionVisual.hidePlanetPresentation();return null;}const presentation=this.annualEvolutionVisual.planetPresentation();
    if(!presentation)return null;
    if(presentation.owner.dateNs!==context.dateNs||presentation.owner.context.universeSeed!==context.universeSeed||presentation.owner.context.bodyAddress!==context.bodyAddress){this.annualEvolutionVisual.hidePlanetPresentation();return null;}
    return presentation;
  }
  annualLineagePlanetPresentation(context:CivilizationObservationPanelContext|null):AnnualLineagePlanetSceneRequest|null {
    if(!context){this.annualLineageContext.hidePlanetPresentation();return null;}const presentation=this.annualLineageContext.planetPresentation();
    if(!presentation)return null;
    if(presentation.dateNs!==context.dateNs||presentation.context.universeSeed!==context.universeSeed||presentation.context.bodyAddress!==context.bodyAddress){this.annualLineageContext.hidePlanetPresentation();return null;}
    return presentation;
  }
  ownsAnnualEvolutionPlanetToken(token:string):boolean{return this.annualEvolutionVisual.ownsPlanetPresentationToken(token);}
  reportAnnualEvolutionPlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{this.annualEvolutionVisual.reportPlanetPresentation(token,status,message);}
  reportAnnualEvolutionPlanetFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void{this.annualEvolutionVisual.reportPlanetFocus(token,request,available,message,active);}
  retireAnnualEvolutionPlanetFocus(token?:string,request?:string):void{this.annualEvolutionVisual.retirePlanetFocus(token,request);}
  hideAnnualEvolutionPlanetPresentation():void{this.annualEvolutionVisual.hidePlanetPresentation();}
  ownsAnnualLineagePlanetToken(token:string):boolean{return this.annualLineageContext.ownsPlanetPresentationToken(token);}
  reportAnnualLineagePlanetPresentation(token:string,status:'loading'|'shown'|'rejected',message?:string):void{this.annualLineageContext.reportPlanetPresentation(token,status,message);}
  reportAnnualLineagePlanetFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void{this.annualLineageContext.reportPlanetFocus(token,request,available,message,active);}
  retireAnnualLineagePlanetFocus(token?:string,request?:string):void{this.annualLineageContext.retirePlanetFocus(token,request);}
  hideAnnualLineagePlanetPresentation():void{this.annualLineageContext.hidePlanetPresentation();}
  reportSettlementIndividualPreview(token:string,status:'loading'|'shown'|'rejected',message?:string):void {this.individualPreview.report(token,status,message);this.annualPlanWorkspace.report(token,status,message);this.annualNamedWorkspace.report(token,status,message);}
  reportSettlementIndividualFocus(token:string|null,request:string|null,available:boolean,message:string,active=false):void {this.individualPreview.reportFocus(token,request,available,message,active);this.annualPlanWorkspace.reportFocus(token,request,available,message,active);this.annualNamedWorkspace.reportFocus(token,request,available,message,active);}
  retireSettlementIndividualFocus(token?:string,request?:string):void {this.individualPreview.retireFocus(token,request);this.annualPlanWorkspace.retireFocus(token,request);this.annualNamedWorkspace.retireFocus(token,request);}
  hideSettlementIndividualPreview():void {this.individualPreview.hide();this.annualPlanWorkspace.hide();this.annualNamedWorkspace.hide();}
  private bindIndividualPreview(root:HTMLElement,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const loaded=this.loaded,key=this.key,getOwner=()=>this.settlementIndividualPreviewOwner(getContext());
    this.individualPreview.bind(root,{getOwner,refresh,current:()=>this.loaded===loaded&&this.key===key&&!!getOwner(),claimPreview:()=>{this.annualPlanWorkspace.hide();this.annualNamedWorkspace.hide();},
      canReplace:(owner,bytes)=>{const entry=key?this.registry.get(key):null;return owner.arrangementOwner.identity===loaded&&entry?.loaded===loaded&&this.canRetainCurrentImport(entry!.sourceBytes-retainedIndividualPreviewBytes(loaded?.settlementIndividualPreview??null)+bytes);},
      replace:(owner,value)=>{const entry=key?this.registry.get(key):null,now=getOwner();if(!loaded||entry?.loaded!==loaded||!sameIndividualPreviewOwner(owner,now)||owner.attachment!==now?.attachment)return false;
        const bytes=entry.sourceBytes-retainedIndividualPreviewBytes(loaded.settlementIndividualPreview)+retainedIndividualPreviewBytes(value);if(!this.canRetainCurrentImport(bytes))return false;
        entry.sourceBytes=bytes;loaded.settlementIndividualPreview=value;return true;}});
  }

  /** Choices belong to the retained binding, independently of the editable
   * resident/settlement authoring selectors above it. Never select a default. */
  private settlementSpeciesChoices(dateNs:Ns):AtlasSettlementSpeciesLink['species'][] {
    const loaded=this.loaded,bound=loaded?.settlement,binding=bound?.binding;
    if(!loaded?.allocation||!bound||!binding||bound.reviewContext!==this.settlementContext||
      bound.review?.status!=='current-supplied-context-only'||binding.atlas.sampleNs!==dateNs.toString())return [];
    const cohort=loaded.allocation.cohorts.find(row=>row.record.recordSha256===binding.parents.cohortAllocationRecordSha256&&
      row.status==='current-supplied-sources-only'&&row.record.parents.residentAllocation.recordSha256===binding.parents.residentAllocationRecordSha256);
    const d=binding.destination,destination=cohort?.record.destinations.find((row:any)=>row.kind==='settlement'&&row.regionId===d.regionId&&
      row.cellId===d.cellId&&row.siteId===d.siteId&&row.settlementId===d.settlementId);
    return (destination?.assignments??[]).filter((row:any)=>BigInt(row.count)>0n)
      .map((row:any)=>({id:row.species.id,revision:row.species.revision}));
  }

  private settlementSpeciesHtml(dateNs:Ns):string {
    const loaded=this.loaded!,bound=loaded.settlement!,retained=loaded.settlementSpeciesLink,composition=loaded.settlementSpeciesComposition;
    const choices=this.settlementSpeciesChoices(dateNs),draft=this.speciesLinkDraft;
    const review=retained&&retained.reviewContext===this.settlementContext&&retained.reviewedBinding===bound&&
      retained.reviewedComposition===composition&&retained.reviewedAllocationBytes===loaded.allocationBytes&&!this.speciesLinkBusy?retained.review:null;
    const current=review?.status==='current-supplied-context-only',selected=choices.some(ref=>atlasSettlementCanonicalJson(ref)===draft.species);
    const parentsBusy=this.busy||this.spatialBusy||this.allocationBusy||this.settlementBusy;
    const ready=!!loaded.allocationBytes&&!!composition&&!parentsBusy&&!this.speciesLinkBusy;
    return `<section aria-label="Authored settlement Species link"><h4>Settlement Species link · eksplicit scenarieannotation</h4>
      <p>Dette link gælder den beholdte bindings præcise settlement, cohort-parent og sampledato, ikke de redigerbare valg ovenfor. Vælg kun en positiv forfattet artsassignment fra denne destination. Ingen Species-revision eller kildefil vælges automatisk.</p>
      <p class="code">Binding ${escape(bound.binding.decision.id)} · ${escape(bound.binding.destination.settlementId)}<br>Præcis bindingsdato ${escape(bound.binding.atlas.sampleNs)} ns · aktuel dato ${dateNs} ns<br>Cohort-parent ${escape(bound.binding.parents.cohortAllocationRecordSha256??'ingen')}</p>
      ${!loaded.allocationBytes?`<label for="civ-species-link-allocation-file">Original allocation JSON mangler · vælg de eksakte allerede indlæste bytes (højst 32 MiB)</label><input id="civ-species-link-allocation-file" type="file" accept=".json,application/json"><p>SHA-256 og længde skal matche den beholdte attachment. Originalbytes rekonstrueres ikke fra parsed JSON; de er allerede medregnet én gang i registerets kildebudget.</p>`:
        `<p class="code">Original allocation beholdt: ${loaded.allocationBytes.length} bytes · SHA-256 ${escape(loaded.allocation!.sha256)} · medregnet én gang.</p>`}
      <label for="civ-species-link-composition-file">Særskilt original Species composition ZIP · højst 55 MiB og inden for det fælles 32 MiB-kilderegister</label>
      <input id="civ-species-link-composition-file" type="file" accept=".zip,application/zip">
      <p>Species composition-panelets state genbruges ikke. Hver ZIP læses uafhængigt; en ny kildefil fjerner den tidligere ZIP og pensionerer linkets review. Linkets eksakte pins ændres ikke.</p>
      ${composition?`<p class="code">Composition ${escape(composition.proposalId)}@${composition.proposalRevision} · deklareret sample ${escape(composition.effectiveNs)} ns<br>Original ZIP SHA-256 ${composition.sha256} · ${composition.originalBytes.length} bytes</p><p>ZIP-format, originale dokumentbytes og receipt er kontrolleret; match til binding/adoption afgøres kun ved link-review.</p><button type="button" id="civ-species-link-source-clear">Ryd composition ZIP · behold linkdeklaration</button>`:'<p>Ingen særskilt composition ZIP indlæst. Linkreview og count er ukendt.</p>'}
      <form id="civ-species-link-form">
      <label for="civ-species-link-species">Eksakt Species ID/revision fra positiv assignment ved den aktuelle bundne sample</label>
      <select id="civ-species-link-species" required><option value="">Vælg en eksakt artsrevision</option>
        ${draft.species&&!selected?`<option value="${escape(draft.species)}" selected disabled>Beholdt valg er ikke tilgængeligt ved den aktuelle binding/dato · ${escape(draft.species)}</option>`:''}
        ${choices.map(ref=>{const value=atlasSettlementCanonicalJson(ref);return `<option value="${escape(value)}" ${draft.species===value?'selected':''}>${escape(ref.id)}@${ref.revision}</option>`;}).join('')}</select>
      <label for="civ-species-link-id">Forfattet linkbeslutnings-ID</label><input id="civ-species-link-id" type="text" required maxlength="256" value="${escape(draft.id)}">
      <label for="civ-species-link-author">Forfatternavn · deklaration</label><input id="civ-species-link-author" type="text" required maxlength="256" value="${escape(draft.author)}">
      <label for="civ-species-link-rationale">Begrundelse for den eksplicitte kobling</label><textarea id="civ-species-link-rationale" required maxlength="4096">${escape(draft.rationale)}</textarea>
      <button type="submit" ${!ready||!selected?'disabled':''}>Opret og review Species link</button></form>
      ${!choices.length?'<p>Ingen valgbare artsrevisioner: en aktuelt reviewed binding med cohort-parent, eksakt dato og positiv settlement-assignment kræves.</p>':''}
      <label for="civ-species-link-file">Genåbn original atlas-settlement-species-link-1 JSON · højst 1 MiB</label><input id="civ-species-link-file" type="file" accept=".json,application/json">
      <p role="status">${this.speciesLinkBusy?'Læser originale kilder og kontrollerer Species link…':this.speciesLinkError?`Species link afvist: ${escape(this.speciesLinkError)}`:retained?'Linkdeklaration beholdes lokalt; review afhænger af de eksplicit indlæste kilder og den aktuelle kontekst.':'Intet Species link indlæst.'}</p>
      <p><strong>Valgt cohort-count: ${current?escape(review?.selectedCohortCount??'ukendt / null'):'ukendt / null'}</strong> · kun recomputed forfattet scenarieassignment ved et fuldt aktuelt review; aldrig accepteret population eller evidens for fysisk tilstedeværelse.</p>
      ${retained?`<p class="code">Link ${escape(retained.link.decision.id)} · ${escape(retained.link.species.id)}@${retained.link.species.revision}<br>Linkets settlement ${escape(retained.link.destination.settlementId)} · sample ${escape(retained.link.atlas.sampleNs)} ns<br>Original SHA-256 ${retained.originalSha256} · ${retained.originalBytes.length} bytes<br>Kanonisk parsed SHA-256 ${retained.canonicalPin.sha256}</p>
        <p>Review: ${escape(review?.status??'ukendt · eksplicit re-review kræves')}${retained.reviewContext===this.settlementContext&&retained.reviewError?` · ${escape(retained.reviewError)}`:''}</p>
        ${review?`<dl>${Object.entries(review.checks).map(([check,status])=>`<dt>${escape(check)}</dt><dd>${escape(status)}</dd>`).join('')}</dl><details><summary>Bindingens separate checks fra frisk core-review</summary><pre class="code">${escape(JSON.stringify(review.bindingChecks,null,2))}</pre></details>`:''}
        <details><summary>Eksakt linkdeklaration og kildepins · ingen lagret count</summary><pre class="code">${escape(JSON.stringify(retained.link,null,2))}</pre></details>
        <button type="button" id="civ-species-link-review" ${!ready?'disabled':''}>Re-review mod den indlæste ZIP og aktuelle kilder</button>
        <button type="button" id="civ-species-link-download">Download Species link · beholdte originalbytes</button>
        <button type="button" id="civ-species-link-clear">Ryd Species link · behold composition ZIP</button>`:''}
      <p>Admission: not-integrated · closure: listed-json-documents-only. Kildeautenticitet, biologisk sandhed, rettigheder og biologisk artifact-closure er ikke verificeret. Artsforekomst, settlement-eksistens, historisk medlemskab, kontinuitet og fysisk placering etableres ikke. Population og simulation ændres ikke; providerReady og representationSelected forbliver false. Linket vælger eller indlæser ingen GLB.</p></section>${this.individualMembership.html(this.settlementIndividualMembershipOwner(this.pointContext))}${this.speciesIllustration.html(this.settlementSpeciesIllustrationOwner(this.pointContext))}`;
  }

  private settlementSpeciesContext(context:CivilizationObservationPanelContext,loaded:Loaded):AtlasSettlementSpeciesLinkContext {
    if(!loaded.settlement||!loaded.allocationBytes||!loaded.settlementSpeciesComposition)throw new Error('Eksakte bindingsbytes, originale allocation-bytes og en særskilt composition ZIP kræves.');
    return {bindingBytes:loaded.settlement.originalBytes,allocationBytes:loaded.allocationBytes,
      compositionPacketZip:loaded.settlementSpeciesComposition.originalBytes,bindingContext:this.settlementReviewContext(context,loaded)};
  }

  private async workSettlementSpecies(kind:'allocation'|'composition'|'create'|'import'|'review',file:File|null,
    getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void> {
    if(kind==='composition')this.dropSpeciesComposition();else this.retireSpeciesLinkRequest();
    this.invalidateSpeciesLinkReview();
    const request=this.speciesLinkRequest,loaded=this.loaded,context=getContext(),key=this.key;
    if(!loaded?.spatial||!loaded.allocation||!loaded.settlement||!context||identity(context)!==key){refresh();return;}
    const spatial=loaded.spatial,allocation=loaded.allocation,binding=loaded.settlement,allocationBytes=loaded.allocationBytes,
      composition=loaded.settlementSpeciesComposition,retained=loaded.settlementSpeciesLink;
    const parentRequest=this.request,spatialRequest=this.spatialRequest,allocationRequest=this.allocationRequest,bindingRequest=this.settlementRequest;
    const entry=key===null?undefined:this.registry.get(key),contextKey=settlementContextKey(context),draft={...this.speciesLinkDraft};
    const owns=()=>{const latest=getContext();return request===this.speciesLinkRequest&&parentRequest===this.request&&spatialRequest===this.spatialRequest&&
      allocationRequest===this.allocationRequest&&bindingRequest===this.settlementRequest&&this.loaded===loaded&&loaded.spatial===spatial&&
      loaded.allocation===allocation&&loaded.settlement===binding&&this.key===key&&key!==null&&this.registry.get(key)===entry&&entry?.loaded===loaded&&
      !!latest&&settlementContextKey(latest)===contextKey;};
    const current=()=>owns()&&loaded.allocationBytes===allocationBytes&&loaded.settlementSpeciesComposition===composition&&loaded.settlementSpeciesLink===retained;
    const reviewLink=async(link:AtlasSettlementSpeciesLink)=>{
      if(!allocationBytes||!composition)return {review:null,error:'Indlæs originale allocation-bytes og en særskilt composition ZIP, og vælg re-review.'};
      try{return {review:await reviewAtlasSettlementSpeciesLink(link,this.settlementSpeciesContext(context,loaded)),error:null};}
      catch(error){return {review:null,error:error instanceof Error?error.message:String(error)};}
    };
    const applyReview=(target:RetainedSettlementSpeciesLink,result:Awaited<ReturnType<typeof reviewLink>>)=>{
      target.review=result.review;target.reviewError=result.error;target.reviewContext=contextKey;
      target.reviewedComposition=composition;target.reviewedBinding=binding;target.reviewedAllocationBytes=allocationBytes;
    };
    this.speciesLinkBusy=true;refresh();
    try{
      if(!entry)throw new Error('Den præcise owning import findes ikke i registeret.');
      if(kind==='allocation'){
        if(!file||file.size<1||file.size>CIVILIZATION_ALLOCATION_MAX_BYTES)throw new Error('Original allocation JSON skal være 1 byte..32 MiB.');
        if(file.size!==allocation.sourceBytes)throw new Error('Original allocation-længde matcher ikke den beholdte attachment.');
        const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
        if(bytes.length!==file.size)throw new Error('Original allocation-størrelse ændrede sig under læsning.');
        const sha256=await atlasSettlementSha256(bytes);if(!current())return;
        if(sha256!==allocation.sha256)throw new Error('Vælg den eksakte originale allocation-fil; SHA-256 matcher ikke.');
        // The attachment's sourceBytes are already charged. Restoring its exact
        // missing bytes changes no registry total and never reconstructs JSON.
        loaded.allocationBytes=bytes;
      }else if(kind==='composition'){
        if(!file||file.size<22||file.size>ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.compositionZip)throw new Error('Composition ZIP skal være 22 bytes..55 MiB.');
        if(!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new Error(registryCapacityMessage);
        const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
        if(bytes.length!==file.size)throw new Error('Composition ZIP-størrelse ændrede sig under læsning.');
        const packet=await readSpeciesCompositionPacket(bytes,{universeSeed:context.universeSeed,bodyAddress:context.bodyAddress,dateNs:context.dateNs});if(!current())return;
        const sha256=await atlasSettlementSha256(packet.originalZip);if(!current())return;
        if(!this.canRetainCurrentImport(entry.sourceBytes+packet.originalZip.length))throw new Error(registryCapacityMessage);
        loaded.settlementSpeciesComposition={originalBytes:packet.originalZip,sha256,proposalId:packet.proposal.id,
          proposalRevision:packet.proposal.revision,effectiveNs:packet.proposal.temporal.effectiveNs};entry.sourceBytes+=packet.originalZip.length;
      }else if(kind==='review'){
        if(!retained)throw new Error('Genåbn eller opret et Species link først.');
        const result=await reviewLink(retained.link);if(!current())return;applyReview(retained,result);
      }else{
        let bytes:Uint8Array;
        if(kind==='import'){
          if(!file||file.size<1||file.size>ATLAS_SETTLEMENT_SPECIES_LINK_LIMITS.bytes)throw new Error('Species link JSON skal være 1 byte..1 MiB.');
          if(!this.canRetainCurrentImport(entry.sourceBytes-(retained?.originalBytes.length??0)+file.size))throw new Error(registryCapacityMessage);
          bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
          if(bytes.length!==file.size)throw new Error('Species link-størrelse ændrede sig under læsning.');
        }else{
          if(this.busy||this.spatialBusy||this.allocationBusy||this.settlementBusy)throw new Error('Afvent parent-review før oprettelse.');
          const species=this.settlementSpeciesChoices(context.dateNs).find(ref=>atlasSettlementCanonicalJson(ref)===draft.species);
          if(!species)throw new Error('Vælg en positiv assignment fra den præcise aktuelle binding/cohort/destination.');
          const link=await createAtlasSettlementSpeciesLink({decision:{id:draft.id,author:draft.author,rationale:draft.rationale},species},
            this.settlementSpeciesContext(context,loaded));if(!current())return;
          bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(link)+'\n');
        }
        const decoded=await decodeAtlasSettlementSpeciesLink(bytes);if(!current())return;
        const result=await reviewLink(decoded.link);if(!current())return;
        const sourceBytes=entry.sourceBytes-(retained?.originalBytes.length??0)+decoded.originalBytes.length;
        if(!this.canRetainCurrentImport(sourceBytes))throw new Error(registryCapacityMessage);
        const saved:RetainedSettlementSpeciesLink={...decoded,review:null,reviewContext:null,reviewError:null,
          reviewedComposition:null,reviewedBinding:null,reviewedAllocationBytes:null};applyReview(saved,result);
        loaded.settlementSpeciesLink=saved;entry.sourceBytes=sourceBytes;
        this.speciesLinkDraft={species:atlasSettlementCanonicalJson(decoded.link.species),id:decoded.link.decision.id,
          author:decoded.link.decision.author,rationale:decoded.link.decision.rationale};
      }
    }catch(error){if(current()){
      this.speciesLinkError=error instanceof Error?error.message:String(error);
      if(retained){retained.review=null;retained.reviewError=this.speciesLinkError;retained.reviewContext=contextKey;}
    }}finally{
      // A parent draft edit may retire its generation without replacing the
      // retained parent. Drop the result, but still release this request's busy
      // state; never finish a newer Species request or a different context.
      const latest=getContext();
      if(request===this.speciesLinkRequest&&this.loaded===loaded&&latest&&settlementContextKey(latest)===contextKey){this.speciesLinkBusy=false;refresh();}
    }
  }

  private bindSettlementSpecies(root:HTMLElement,current:()=>boolean,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):void {
    const form=root.querySelector<HTMLFormElement>('#civ-species-link-form');if(!form)return;
    for(const field of ['species','id','author','rationale'] as const){
      const input=root.querySelector<HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement>(`#civ-species-link-${field}`);
      if(input)input.oninput=()=>{if(current()){
        const busy=this.speciesLinkBusy;this.retireSpeciesLinkRequest();this.speciesLinkDraft[field]=input.value;
        if(field==='species'||busy)refresh();
      }};
    }
    form.onsubmit=event=>{event.preventDefault();if(current())void this.workSettlementSpecies('create',null,getContext,refresh);};
    for(const [id,kind] of [['civ-species-link-allocation-file','allocation'],['civ-species-link-composition-file','composition'],['civ-species-link-file','import']] as const){
      const input=root.querySelector<HTMLInputElement>(`#${id}`);
      if(input)input.onchange=()=>{if(!current())return;const file=input.files?.[0]??null;input.value='';if(file)void this.workSettlementSpecies(kind,file,getContext,refresh);};
    }
    const action=(id:string,callback:()=>void)=>{const button=root.querySelector<HTMLButtonElement>(`#${id}`);if(button)button.onclick=()=>{if(current())callback();};};
    action('civ-species-link-review',()=>{void this.workSettlementSpecies('review',null,getContext,refresh);});
    action('civ-species-link-clear',()=>{this.dropSpeciesLink();refresh();});
    action('civ-species-link-source-clear',()=>{this.dropSpeciesComposition();refresh();});
    action('civ-species-link-download',()=>{
      const saved=this.loaded?.settlementSpeciesLink;if(!saved)return;
      const url=URL.createObjectURL(new Blob([saved.originalBytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');
      anchor.href=url;anchor.download='atlas-settlement-species-link.json';try{anchor.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}
    });
  }

  private async selectAllocationFile(file:File|null,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void>{
    this.dropAllocation();
    const loaded=this.loaded,spatial=loaded?.spatial,key=this.key,context=getContext(),request=this.allocationRequest;
    if(!file||!loaded||!spatial||!context||identity(context)!==key){refresh();return;}
    const entry=key===null?undefined:this.registry.get(key);
    const current=()=>{
      const value=getContext();
      return request===this.allocationRequest&&this.loaded===loaded&&loaded.spatial===spatial&&this.key===key&&
        !!value&&value.universeSeed===context.universeSeed&&identity(value)===key&&key!==null&&this.registry.get(key)===entry&&entry?.loaded===loaded;
    };
    this.allocationBusy=true;refresh();
    try{
      if(!file.size||file.size>CIVILIZATION_ALLOCATION_MAX_BYTES)throw new Error('Allocation JSON skal være 1 byte..32 MiB.');
      if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new Error(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;
      if(bytes.length!==file.size)throw new Error('Allocation-filstørrelse ændrede sig under læsning.');
      const attachment=await reviewCivilizationAllocationAttachment(bytes,spatial,loaded.observations.canonicalBodyJson,current);
      if(!current())return;
      if(!this.canRetainCurrentImport(entry.sourceBytes+bytes.length))throw new Error(registryCapacityMessage);
      // This exact original byte array is the source already charged below;
      // retaining it adds no second source-byte charge for the parsed wrapper.
      loaded.allocation=attachment;loaded.allocationBytes=bytes;entry.sourceBytes+=bytes.length;
    }catch(error){if(current())this.allocationError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.allocationBusy=false;refresh();}}
  }

  private missingSpatialSampleButtons(dateNs:Ns,view:'planet'|'universe'):string {
    const loaded=this.loaded!,rows=loaded.observations.artifact.observations;
    const neighbors=civilizationObservationNeighborsAt(dateNs,loaded.originNs,rows),index=this.currentIndex(dateNs,loaded);
    const indices=[neighbors.previousIndex,index,neighbors.nextIndex].filter((value):value is number=>value!==null);
    return `<div class="mini-buttons">${[...new Set(indices)].map(value=>`<button type="button" data-civ-spatial-${view}-seek="${value}">Gå til præcis leveret sample · år ${rows[value]!.year}<small>${this.sampleDate(rows[value]!,loaded)} ns</small></button>`).join('')}</div>`;
  }

  private bindSpatial(root:HTMLElement,view:'planet'|'universe',current:()=>boolean,date:()=>Ns|null,refresh:()=>void,seek:(date:Ns)=>void):void {
    const loaded=this.loaded;if(!loaded)return;
    const owns=()=>root.isConnected&&current()&&this.loaded===loaded;
    const sampleState=this.settlementSampleSelection[view];
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-civ-settlement-sample-${view}-identity]`))button.onclick=()=>{
      if(!owns()||!loaded.allocation)return;
      const index=Number(button.getAttribute(`data-civ-settlement-sample-${view}-identity`));
      const selected=settlementSampleIdentities(loaded.allocation)[index];
      if(!selected)return;sampleState.identity=selected.key;sampleState.page=0;refresh();
    };
    const identityInput=root.querySelector<HTMLInputElement>(`#civ-settlement-sample-${view}-identity`);
    if(identityInput)identityInput.onchange=()=>{
      if(!owns()||!loaded.allocation)return;
      if(!identityInput.value.trim()){sampleState.identity='';sampleState.page=0;refresh();return;}
      const index=Number(identityInput.value)-1,identities=settlementSampleIdentities(loaded.allocation);
      if(!Number.isInteger(index)||index<0||index>=identities.length){refresh();return;}
      sampleState.identity=identities[index]!.key;sampleState.page=0;refresh();
    };
    const samplePage=root.querySelector<HTMLInputElement>(`#civ-settlement-sample-${view}-page`);
    if(samplePage)samplePage.onchange=()=>{
      if(!owns())return;const page=Number(samplePage.value)-1;
      if(Number.isInteger(page)&&page>=0&&page<Math.ceil(loaded.observations.artifact.observations.length/25))sampleState.page=page;
      refresh();
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-civ-settlement-sample-${view}-seek]`))button.onclick=()=>{
      if(!owns()||!loaded.allocation)return;
      const year=Number(button.getAttribute(`data-civ-settlement-sample-${view}-seek`));
      const sample=loaded.observations.artifact.observations.find(row=>row.year===year);
      if(sample)seek(this.sampleDate(sample,loaded));
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-civ-allocation-${view}-seek]`))button.onclick=()=>{
      if(!owns()||!loaded.allocation)return;
      const year=Number(button.getAttribute(`data-civ-allocation-${view}-seek`));
      const row=loaded.observations.artifact.observations.find(row=>row.year===year);
      if(row)seek(this.sampleDate(row,loaded));
    };
    const allocationClear=root.querySelector<HTMLButtonElement>(`#civ-allocation-${view}-clear`);
    if(allocationClear)allocationClear.onclick=()=>{if(owns()){this.dropAllocation();refresh();}};
    for(const field of ['resident','cell','cohort','destination','species'] as const){
      const input=root.querySelector<HTMLInputElement>(`#civ-allocation-${view}-${field}`);
      if(input)input.onchange=()=>{
        if(!owns()||!loaded.allocation)return;
        const value=Number(input.value)-1,max=Number(input.dataset.allocationMax),state=this.allocationSelection[view];
        if(!Number.isInteger(value)||value<0||value>=max){input.value=String(state[field]+1);return;}
        state[field]=value;if(field==='resident')state.cell=0;if(field==='cohort'){state.destination=0;state.species=0;}refresh();
      };
    }
    const clear=root.querySelector<HTMLButtonElement>(`#civ-spatial-${view}-clear`);
    if(clear)clear.onclick=()=>{if(owns()){this.dropSpatial();refresh();}};
    for(const field of ['arc','region'] as const){
      const input=root.querySelector<HTMLInputElement>(`#civ-spatial-${view}-${field}`);
      if(input)input.onchange=()=>{
        if(!owns()||!loaded.spatial)return;
        const dateNs=date(),state=this.spatialSelection[view],index=dateNs===null?null:this.currentIndex(dateNs,loaded);
        if(index===null||state.row!==index)return;
        const row=loaded.spatial.observations[index]!,max=field==='arc'?row.arcs.length:row.arcs[state.arc]?.regions.length??0,value=Number(input.value)-1;
        if(!Number.isInteger(value)||value<0||value>=max){input.value=String(state[field]+1);return;}
        state[field]=value;if(field==='arc')state.region=0;refresh();
      };
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>(`[data-civ-spatial-${view}-seek]`))button.onclick=()=>{
      if(!owns()||!loaded.spatial)return;
      const index=Number(button.getAttribute(`data-civ-spatial-${view}-seek`));
      if(!Number.isInteger(index)||index<0)return;
      const row=loaded.observations.artifact.observations[index];if(row)seek(this.sampleDate(row,loaded));
    };
  }

  private resetReviewStateForImport():void {
    this.selectedIndex=0;this.indexDraft=null;this.selectedArcPage=0;this.currentArcPage=0;this.currentYear=null;
    this.planetLevelFilters={selected:'all',current:'all'};
    this.arcHistory=null;
    this.universeSample={page:0,year:null};this.universeSampleDate=null;this.universeLevelFilter='all';this.universeDatesPage=0;
    this.eventPages={planet:{page:0,count:null},universe:{page:0,count:null}};
    this.bodyEventPages={planet:{page:0,rowIndex:null},universe:{page:0,rowIndex:null}};
  }

  private activateRetained(key:string,entry:RegistryEntry):void {
    // Retire pending file reads and active-view drafts without removing any
    // completed registry entry or reading its source files again.
    this.clear();this.key=key;this.loaded=entry.loaded;this.universeOpen=true;
  }

  private sampleDate(row:CivilizationObservationRow,loaded:Loaded=this.loaded!):Ns {
    return loaded.originNs+BigInt(row.year)*YEAR_NS;
  }

  private missingPlanetSampleHtml(dateNs:Ns,rows:readonly CivilizationObservationRow[]):string {
    const loaded=this.loaded!,neighbors=civilizationObservationNeighborsAt(dateNs,loaded.originNs,rows);
    const buttons=[neighbors.previousIndex,neighbors.nextIndex].flatMap((index,position)=>{
      if(index===null)return [];
      const row=rows[index]!;
      return [`<button type="button" data-civ-seek="${index}">Gå til ${position===0?'forrige':'næste'} leverede sampledato · år ${row.year}<small>${this.sampleDate(row)} ns</small></button>`];
    });
    return `<p>Ukendt · ingen leveret observation for denne planets lokale år/dato. Der interpoleres eller ekstrapoleres ikke, og en slutgrænse forlænges ikke.</p>${buttons.length?`<p>Nærmeste leverede samples kan åbnes som præcise Atlas-datoer; de udfylder ikke mellemliggende år.</p><div class="mini-buttons">${buttons.join('')}</div>`:''}`;
  }

  private eventDate(event:CivilizationObservationEvent):Ns {
    return this.loaded!.originNs+BigInt(event.dateYear)*YEAR_NS;
  }

  private eventCount(dateNs:Ns):number {
    const events=this.loaded!.observations.artifact.events;
    // Import validation preserves nondecreasing declared years. Use the exact
    // mapped date, without converting absolute dates to Number or rounding.
    let lower=0,upper=events.length;
    while(lower<upper){const middle=Math.floor((lower+upper)/2);if(this.eventDate(events[middle]!)<=dateNs)lower=middle+1;else upper=middle;}
    return lower;
  }

  private eventsHtml(dateNs:Ns,view:'planet'|'universe'='planet'):string {
    const events=this.loaded!.observations.artifact.events, count=this.eventCount(dateNs);
    const state=this.eventPages[view];
    if(state.count!==count){state.page=0;state.count=count;}
    const pageCount=Math.max(1,Math.ceil(count/PAGE_SIZE));
    state.page=Math.max(0,Math.min(state.page,pageCount-1));
    const start=state.page*PAGE_SIZE;
    return `<h4>Importeret domæne-eventspor gennem ${view==='planet'?'aktuel planetdato':'valgt samtidig Atlas-dato'} · ikke verificeret</h4>
      <p>Domænedækkende kilde-events med deklareret mappedato ≤ ${dateNs} ns. Scope er fortsat ${escape(this.loaded!.observations.artifact.eventScope)}; owner afgrænses ikke til denne planet. Dette er ikke planetmilepæle eller Atlas-events. Datomapping forbedrer ikke kildens præcision; udfald og fuldstændighed udledes ikke.</p>
      ${count?`<p>${start+1}–${Math.min(start+PAGE_SIZE,count)} af ${count} importerede domæne-events gennem denne dato · side ${state.page+1} af ${pageCount}.</p>
      ${events.slice(start,Math.min(start+PAGE_SIZE,count)).map((event,offset)=>{
        const data=event.data as Readonly<Record<string,unknown>>;
        let transitionHtml='';
        if(event.kind==='ENERGY_TRANSITION'){
          const params:Readonly<Record<string,unknown>>=event.params!==null&&typeof event.params==='object'&&!Array.isArray(event.params)?event.params:{};
          const declaredEra=(value:unknown)=>typeof value==='string'&&value.length===1&&/^[0-7]$/.test(value)
            ?`E${value} · ${CIVILIZATION_ERAS[Number(value)]}`:'Ukendt (ingen kanonisk E0–E7-deklaration)';
          const arcIds=Array.isArray(event.refs)?event.refs.flatMap(ref=>
            ref!==null&&typeof ref==='object'&&!Array.isArray(ref)&&ref.role==='arc'&&typeof ref.entityId==='string'?[ref.entityId]:[]):[];
          transitionHtml=`<p>Deklareret regional energi-/æraovergang: ${escape(declaredEra(params.fromEra))} → ${escape(declaredEra(params.toEra))}.<br>
            Deklarerede arc-ID'er: ${arcIds.length?arcIds.map(id=>escape(eventJson(id))).join(', '):'Ukendt (ingen gyldig arc-reference)'}.<br>
            ${event.resolution==='pre-empted'?'Pre-empted: overgangen er ikke bekræftet eller fuldført.':'Kildedeklaration; fuldførelse og virkning er ikke verificeret.'} Owner og domæne-scope er uændret; dette er ikke planetens samlede udviklingsniveau.</p>`;
        }
        return `<div><p class="code">ID: ${escape(event.id)}<br>Owner: ${escape(event.ownerId)}<br>Kind: ${escape(event.kind)}<br>
          Oprindelig dateYear: ${event.dateYear} · precision: ${escape(event.precision)}<br>Deklareret mappedato: ${this.eventDate(event)} ns<br>
          resolution: ${escape(event.resolution)}<br>reason: ${escape(eventJson(event.reason))}<br>data.stage: ${escape(eventJson(data.stage))}<br>data.outcome: ${escape(eventJson(data.outcome))}</p>
          ${transitionHtml}
          <button type="button" id="civ-${view}-domain-event-seek-${start+offset}" data-civ-event-seek="${start+offset}">Gå til deklareret eventdato · år ${event.dateYear}</button>
          <details id="civ-${view}-event-record-${start+offset}"><summary>Original importeret eventrecord</summary><pre class="code">${escape(eventJson(event))}</pre></details></div>`;
      }).join('')}
      ${pageCount>1?`<div class="mini-buttons"><button type="button" id="civ-events-prev" ${state.page===0?'disabled':''}>Forrige domæne-events</button><button type="button" id="civ-events-next" ${state.page===pageCount-1?'disabled':''}>Næste domæne-events</button></div>`:''}`:'<p>Ingen importerede domæne-events gennem denne dato. Historik og dækning er fortsat ukendt; der udledes ikke fravær af hændelser.</p>'}`;
  }

  private bodyCivilisationEventsHtml(dateNs:Ns,view:'planet'|'universe'):string {
    const loaded=this.loaded!,artifact=loaded.observations.artifact;
    const rowIndex=this.currentIndex(dateNs,loaded),row=rowIndex===null?null:artifact.observations[rowIndex]!;
    const state=this.bodyEventPages[view];
    if(state.rowIndex!==rowIndex){state.page=0;state.rowIndex=rowIndex;}
    let content:string;
    if(!artifact.civilisationEventScope){
      content='<p>Denne ældre V2/V1-eksport indeholder ikke en planettilknyttet civilisationseventliste.</p>';
    }else if(!row){
      content='<p>Ukendt · ingen leveret observation for dette planet-lokale år. Eventtilknytninger interpoleres ikke.</p>';
    }else if(row.civilisationEventIds===null){
      content='<p>Ukendt · kildedekaden blev ikke inspiceret.</p>';
    }else if(!row.civilisationEventIds){
      content='<p>Denne observation indeholder ingen planettilknyttet civilisationseventliste.</p>';
    }else if(row.civilisationEventIds.length===0){
      content='<p>Inspektionen leverede ingen event-ID’er til de observerede civilisation-arcs. Det fastslår ikke fravær af planetbegivenheder.</p>';
    }else{
      const ids=row.civilisationEventIds,byId=new Map(artifact.events.map((event,index)=>[event.id,{event,index}]));
      // Observation IDs are a sorted union for deterministic validation, not
      // a timeline. Keep the annual export's chronological event order when
      // presenting this planet-linked subset and preserve its seek indices.
      const records=ids.flatMap(id=>{const item=byId.get(id);return item?[item]:[];})
        .sort((a,b)=>a.index-b.index);
      const pageCount=Math.max(1,Math.ceil(records.length/PAGE_SIZE));
      state.page=Math.max(0,Math.min(state.page,pageCount-1));
      const start=state.page*PAGE_SIZE;
      content=`<p>${start+1}–${Math.min(start+PAGE_SIZE,records.length)} af ${records.length} event-ID’er knyttet til observerede civilisation-arcs for Lab-body ${escape(artifact.body)} i den præcise sample for år ${row.year}. Inspektionsassociationer; ikke årsag eller komplet planet-eventhistorik.</p>
        ${records.slice(start,start+PAGE_SIZE).map(({event,index})=>`<div><p class="code">År ${event.dateYear} · ${escape(event.kind)} · ${escape(event.resolution)}<br>Event-ID: ${escape(event.id)}<br>Owner: ${escape(event.ownerId)} · precision: ${escape(event.precision)}</p>
          <button type="button" id="civ-${view}-body-event-seek-${index}" data-civ-event-seek="${index}">Gå til deklareret eventdato · år ${event.dateYear}</button>
          <details id="civ-${view}-body-event-record-${index}"><summary>Original importeret eventrecord</summary><pre class="code">${escape(eventJson(event))}</pre></details></div>`).join('')}
        ${pageCount>1?`<div class="mini-buttons"><button type="button" id="civ-body-events-${view}-prev" ${state.page===0?'disabled':''}>Forrige planettilknyttede events</button><button type="button" id="civ-body-events-${view}-next" ${state.page===pageCount-1?'disabled':''}>Næste planettilknyttede events</button></div>`:''}`;
    }
    return `<section aria-label="Planettilknyttede civilisationsevents"><h4>Observerede civilisationsevents for denne planet · deklareret, ikke verificeret</h4>
      <p>Separat fra domænekataloget nedenfor. Viser kun event-ID’er, der er knyttet til observerede arcs i den leverede års-sample, som den aktuelle Atlas-dato mappes til via envelope-origin. Den deklarerede envelope matcher planetadresse og seed; adresse, tidsbinding, dækning og årsag er ikke verificeret. Dette er ikke Atlas-events.</p>${content}</section>`;
  }

  universeBinding(universeSeed:string):CivilizationObservationUniverseBinding|null {
    if(!this.loaded||this.universeSeed!==universeSeed)return null;
    return {universeSeed,bodyAddress:this.loaded.authoring.envelope.binding.bodyAddress,importIdentity:this.loaded};
  }

  matchesUniverseBinding(binding:CivilizationObservationUniverseBinding):boolean {
    return this.loaded===binding.importIdentity&&this.universeSeed===binding.universeSeed&&
      this.loaded?.authoring.envelope.binding.bodyAddress===binding.bodyAddress;
  }

  universeHtml(context:CivilizationObservationUniverseContext):string {
    const registry=this.registryHtml(context);
    const binding=this.universeBinding(context.universeSeed);
    if(!binding)return registry;
    const artifact=this.loaded!.observations.artifact;
    const atIndex=this.currentIndex(context.dateNs),sample=atIndex===null?null:artifact.observations[atIndex]!;
    if(this.universeSampleDate!==context.dateNs){
      this.universeSample={page:0,year:sample?.year??null};this.universeSampleDate=context.dateNs;
      if(atIndex!==null)this.universeDatesPage=Math.floor(atIndex/PAGE_SIZE);
    }
    return registry+`<details id="civilization-universe-events" ${this.universeOpen?'open':''}><summary>Importeret civilisation-domæne for ${escape(binding.bodyAddress)} i universvisning · ikke verificeret</summary>
      <p>Én lokal import bundet til deklareret planet ${escape(binding.bodyAddress)} i seed ${escape(binding.universeSeed)}. Domain: ${escape(artifact.provenance.domainId)} · Lab-body: ${escape(artifact.body)}.</p>
      <p>Dette er domænedækkende importerede kildedata, ikke universets komplette historik, planetmilepæle eller Atlas-events. Filtrering bruger den valgte samtidige Atlas-dato, også i observeret himmel; lysets emissionstid bruges ikke. Dækning og udfald er ukendt.</p>
      <pre class="code">${escape(JSON.stringify(FLAGS,null,2))}</pre>
      <button type="button" id="civ-universe-clear">Ryd den lokale import fra hukommelsen</button>
      <h4>Aktuel Atlas-dato · den deklarerede planets importerede arc-niveauer, ikke verificeret</h4>
      <p class="code">${context.dateNs} ns · ${escape(binding.bodyAddress)} · seed ${escape(binding.universeSeed)}</p>
      <p>Aktuel-dato-afsnittet bruger kun den leverede observation for dette lokale år; der interpoleres eller ekstrapoleres ikke. Mellemliggende tilstand og dækning er ukendt. Arc-niveauer E0–E7 er separate observationer, ikke planetens eller universets samlede udviklingsniveau.</p>
      <label for="civ-universe-level-filter">Vis arc-records på udviklingsniveau</label>
      <select id="civ-universe-level-filter" aria-describedby="civ-universe-level-filter-help" ${sample?.arcs.length?'':'disabled'}>
        <option value="all" ${this.universeLevelFilter==='all'?'selected':''}>Alle niveauer</option>
        ${([0,1,2,3,4,5,6,7,null] as const).map(level=>`<option value="${level===null?'null':level}" ${this.universeLevelFilter===level?'selected':''}>${escape(era(level))}</option>`).join('')}
      </select>
      <p id="civ-universe-level-filter-help">${sample?.arcs.length?'Filtrerer kun arc-listen i denne aktuelle sample før sideinddeling. Niveaufordeling og populationssum bruger fortsat alle leverede arc-records i samplen.':'Ingen arc-records er leveret i denne sample, så udviklingsniveau kan ikke filtreres. Det bekræfter ikke fravær eller udryddelse.'}</p>
      ${sample?this.sampleHtml(sample,'universe-current'):'<p>Ukendt · ingen leveret observation for denne planets lokale år/dato. Huller udfyldes ikke, og en slutgrænse forlænges ikke.</p>'}
      ${this.spatialHtml(context.dateNs,'universe')}
      ${this.annualSpeciesHtml(context.dateNs,'universe')}
      ${this.annualSpeciesSeriesHtml(context.dateNs,'universe')}
      ${this.annualCohortHtml(context.dateNs,'universe')}
      ${this.annualMembershipHtml(context.dateNs,'universe')}
      ${this.annualPlanWorkspace.html(this.annualPlanOwner(this.annualPlanContext(context.dateNs,context.versions)))}
      ${this.annualNamedWorkspace.html(this.annualNamedOwner(this.annualPlanContext(context.dateNs,context.versions)))}
      ${this.arcHistoryHtml(this.currentLocalYear(context.dateNs))}
      ${this.universeSamplesHtml(context.dateNs)}
      ${this.bodyCivilisationEventsHtml(context.dateNs,'universe')}
      ${this.eventsHtml(context.dateNs,'universe')}</details>`;
  }

  private universeSamplesHtml(dateNs:Ns):string {
    const loaded=this.loaded!,artifact=loaded.observations.artifact,rows=artifact.observations;
    const pageCount=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
    this.universeDatesPage=Math.max(0,Math.min(this.universeDatesPage,pageCount-1));
    const start=this.universeDatesPage*PAGE_SIZE;
    return `<h4>Daterede leverede års-samples · lokal import, ikke verificeret</h4>
      <p>Vælg en præcis deklareret sampledato i Atlas. Listen bruger kun importerede rækker; huller og datoer uden for det kompilerede interval er ukendte, uden interpolation eller ekstrapolation. Højeste samtidigt observerede arc-æra er ikke hele planetens udviklingsniveau. Ingen provider eller Atlas-events etableres.</p>
      ${rows.length?`<p>${start+1}–${Math.min(start+PAGE_SIZE,rows.length)} af ${rows.length} leverede samples · side ${this.universeDatesPage+1} af ${pageCount}.</p>
      <div class="mini-buttons">${rows.slice(start,start+PAGE_SIZE).map((row,offset)=>{
        const mappedDate=this.sampleDate(row,loaded);
        const distribution=arcEraDistribution(row.arcs);
        const levels=distribution
          ?`<br>Leverede arc-niveauer i denne sample (${row.arcs.length} records): ${escape(distribution)}`
          :'<br>Ingen arc-records leveret; udviklingsniveau ukendt.';
        return `<button type="button" data-civ-universe-sample-seek="${start+offset}" ${dateNs===mappedDate?'aria-current="date"':''}>Importeret år ${row.year}${row.year===artifact.interval.compiledUntilYear?' · boundary sample':''}<small>Status: ${escape(row.status)}<br>Højeste samtidigt observerede arc-æra: ${escape(era(row.era))}${levels}<br>Deklareret Atlas-sampledato: ${mappedDate} ns</small></button>`;
      }).join('')}</div>
      ${pageCount>1?`<div class="mini-buttons"><button type="button" id="civ-universe-samples-prev" ${this.universeDatesPage===0?'disabled':''}>Forrige importerede sampledatoer</button><button type="button" id="civ-universe-samples-next" ${this.universeDatesPage===pageCount-1?'disabled':''}>Næste importerede sampledatoer</button></div>`:''}`:'<p>Ingen leverede samples; historik og dækning er ukendt.</p>'}`;
  }

  bindUniverse(content:HTMLElement,getContext:()=>CivilizationObservationUniverseContext|null,
    refresh:()=>void,seek:(dateNs:Ns,binding:CivilizationObservationUniverseBinding)=>void):void {
    this.bindRegistry(content,getContext,refresh);
    const root=content.querySelector<HTMLDetailsElement>('#civilization-universe-events');
    const context=getContext(),binding=context?this.universeBinding(context.universeSeed):null;
    if(!root||!binding)return;
    const current=()=>{const context=getContext();return root.isConnected&&context&&context.universeSeed===binding.universeSeed&&this.matchesUniverseBinding(binding)?context:null;};
    root.ontoggle=()=>{if(root.isConnected&&current())this.universeOpen=root.open;};
    const clear=root.querySelector<HTMLButtonElement>('#civ-universe-clear');
    if(clear)clear.onclick=()=>{if(current()){this.clearCurrent();refresh();}};
    const levelFilter=root.querySelector<HTMLSelectElement>('#civ-universe-level-filter');
    if(levelFilter)levelFilter.onchange=()=>{
      if(!current())return;
      const value=levelFilter.value;
      if(value!=='all'&&value!=='null'&&!/^[0-7]$/.test(value))return;
      this.universeLevelFilter=value==='all'?'all':value==='null'?null:Number(value);
      this.universeSample.page=0;refresh();
    };
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      const button=root.querySelector<HTMLButtonElement>(`#civ-universe-current-arcs-${direction}`);
      if(button)button.onclick=()=>{if(current()){this.universeSample.page+=delta;refresh();}};
    }
    const loaded=this.loaded!,rows=loaded.observations.artifact.observations;
    this.bindSpatial(root,'universe',()=>!!current(),()=>current()?.dateNs??null,refresh,date=>seek(date,binding));
    this.bindAnnualSpecies(root,'universe',()=>!!current(),()=>{const next=getContext();return next&&next.universeSeed===binding.universeSeed&&this.matchesUniverseBinding(binding)?next.dateNs:null;},refresh,date=>seek(date,binding));
    this.bindAnnualSpeciesSeries(root,'universe',()=>{const next=getContext();return next&&next.universeSeed===binding.universeSeed&&this.matchesUniverseBinding(binding)?next.dateNs:null;},refresh,date=>seek(date,binding));
    this.bindAnnualCohorts(root,'universe',()=>!!current(),refresh,date=>seek(date,binding));
    this.bindAnnualMembership(root,'universe',()=>!!current(),()=>getContext()?.dateNs??null,refresh,date=>seek(date,binding));
    this.bindAnnualPlan(root,()=>{const c=getContext();return c&&c.universeSeed===binding.universeSeed&&this.matchesUniverseBinding(binding)?this.annualPlanContext(c.dateNs,c.versions):null;},refresh);
    this.bindAnnualNamed(root,()=>{const c=getContext();return c&&c.universeSeed===binding.universeSeed&&this.matchesUniverseBinding(binding)?this.annualPlanContext(c.dateNs,c.versions):null;},refresh);
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      const button=root.querySelector<HTMLButtonElement>(`#civ-universe-samples-${direction}`);
      if(button)button.onclick=()=>{
        if(!current())return;
        this.universeDatesPage=Math.max(0,Math.min(this.universeDatesPage+delta,Math.max(0,Math.ceil(rows.length/PAGE_SIZE)-1)));
        refresh();
      };
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-universe-sample-seek]'))button.onclick=()=>{
      if(!current())return;
      const index=Number(button.dataset.civUniverseSampleSeek);
      if(!Number.isInteger(index)||index<0||index>=rows.length)return;
      const row=rows[index];
      if(row)seek(this.sampleDate(row,loaded),binding);
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-arc-history-open="universe-current"]'))button.onclick=()=>{
      const context=current();if(!context||this.loaded!==loaded)return;
      const rowIndex=Number(button.dataset.civArcHistoryRow),arcIndex=Number(button.dataset.civArcHistoryIndex);
      if(!Number.isInteger(rowIndex)||!Number.isInteger(arcIndex)||rowIndex<0||arcIndex<0||rowIndex!==this.currentIndex(context.dateNs,loaded))return;
      const arc=rows[rowIndex]?.arcs[arcIndex];
      if(!arc)return;
      this.arcHistory={id:arc.id,lineageId:arc.lineageId,page:0,
        returnFocus:{section:'universe-current',rowIndex,arcIndex}};
      refresh();content.querySelector<HTMLButtonElement>('#civ-arc-history-close')?.focus();
    };
    const history=this.arcHistory;
    const historyAction=(action:()=>void)=>{if(current()&&this.loaded===loaded&&this.arcHistory===history)action();};
    const closeHistory=root.querySelector<HTMLButtonElement>('#civ-arc-history-close');
    if(closeHistory)closeHistory.onclick=()=>historyAction(()=>{
      const returnFocus=history?.returnFocus;
      this.arcHistory=null;refresh();
      if(returnFocus)this.focusArcHistorySource(content,returnFocus);
    });
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      const button=root.querySelector<HTMLButtonElement>(`#civ-arc-history-${direction}`);
      if(button)button.onclick=()=>historyAction(()=>{
        this.arcHistory!.page=Math.max(0,Math.min(this.arcHistory!.page+delta,Math.max(0,Math.ceil(this.arcHistoryRows().length/PAGE_SIZE)-1)));
        refresh();
      });
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-arc-history-seek]'))button.onclick=()=>historyAction(()=>{
      const rowIndex=Number(button.dataset.civArcHistorySeek);
      if(!Number.isInteger(rowIndex)||rowIndex<0)return;
      const row=rows[rowIndex];
      if(!row||!this.arcHistoryRows().some(record=>record.index===rowIndex))return;
      seek(this.sampleDate(row,loaded),binding);
    });
    this.bindEvents(root,'universe',current,refresh,date=>seek(date,binding));
  }

  private registryHtml(context:CivilizationObservationUniverseContext):string {
    if(context.universeSeed!==this.universeSeed)return '';
    const bytes=[...this.registry.values()].reduce((sum,entry)=>sum+entry.sourceBytes,0);
    const entries=[...this.registry].filter(([,entry])=>entry.loaded!==this.loaded);
    const activeRegistered=[...this.registry.values()].some(entry=>entry.loaded===this.loaded);
    return `<details id="civilization-universe-registry" ${this.registryOpen?'open':''}><summary>Lokalt register · importerede planetobservationer, ikke verificeret</summary>
      <p>Seed ${escape(context.universeSeed)} · aktuel Atlas-dato ${context.dateNs} ns. ${this.registry.size}/${REGISTRY_IMPORTS} imports · ${bytes}/${REGISTRY_SOURCE_BYTES} kildebytes inklusive originale envelope/hele annual-filer, annual species-vedhæftninger, serier af anker-originaler og deres Species bundle companions, regionale vedhæftninger, originale allocations, Atlas bindings, Species links, deres særskilte composition ZIP-kilder, biologiske ZIPs, illustrationssidecars og originale medlemskabsfiler. Identiske annual-originaler deles inden for deres egen import og tælles én gang. Kun afsluttede imports beholdes i denne fanes hukommelse; kildebytegrænsen er ikke et mål for dekodet hukommelse.</p>
      <p>Hver deklareret planet og arc vises separat ved den samtidige Atlas-dato, også i observeret himmel. Kun leverede års-samples bruges, uden interpolation eller ekstrapolation. Huller og datoer uden for det kompilerede interval er ukendte. Ingen samlet planettilstand, populationsfravær, autoritativ provider eller fuld dækning udledes. Event-scope forbliver domænedækkende; registeret sammenlægger ikke eventspor.</p>
      <pre class="code">${escape(JSON.stringify(FLAGS,null,2))}</pre>
      <button type="button" id="civ-registry-clear-all">Ryd alle lokale imports og afventende læsninger</button>
      ${activeRegistered?'<p>Den aktive import og dens aktuelle arc-niveauer vises i det tilstødende domæne-eventafsnit og tæller fortsat med i registerets grænser.</p>':''}
      ${entries.length?entries.map(([key,entry])=>{
        const index=[...this.registry.keys()].indexOf(key);
        const loaded=entry.loaded,binding=loaded.authoring.envelope.binding,artifact=loaded.observations.artifact;
        const atIndex=this.currentIndex(context.dateNs,loaded),row=atIndex===null?null:artifact.observations[atIndex]!;
        if(entry.year!==(row?.year??null)){entry.page=0;entry.year=row?.year??null;}
        return `<section data-civ-registry-key="${escape(key)}"><h4>Deklareret planet ${escape(binding.bodyAddress)}</h4>
          <p class="code">Seed: ${escape(binding.universeSeed)} · Domain: ${escape(artifact.provenance.domainId)} · Lab-body: ${escape(artifact.body)}<br>Event-scope: ${escape(artifact.eventScope)} · kildebytes: ${entry.sourceBytes}</p>
          <button type="button" data-civ-registry-activate aria-label="Åbn importeret tidslinje for ${escape(binding.bodyAddress)} i universvisningen">Åbn denne imports tidslinje i universvisningen</button>
          <button type="button" data-civ-registry-remove>Fjern denne planets import</button>
          ${row?this.sampleHtml(row,`registry-${index}`,loaded,entry):'<p>Ukendt · ingen leveret observation for denne planets lokale år/dato. Huller udfyldes ikke, og en slutgrænse forlænges ikke.</p>'}</section>`;
      }).join(''):activeRegistered?'':'<p>Ingen afsluttede planetimports i registeret. Population, udvikling og historik er ukendt.</p>'}</details>`;
  }

  private bindRegistry(content:HTMLElement,getContext:()=>CivilizationObservationUniverseContext|null,refresh:()=>void):void {
    const root=content.querySelector<HTMLDetailsElement>('#civilization-universe-registry'),seed=getContext()?.universeSeed;
    if(!root||seed===undefined||seed!==this.universeSeed)return;
    const current=()=>root.isConnected&&getContext()?.universeSeed===seed&&this.universeSeed===seed;
    root.ontoggle=()=>{if(current())this.registryOpen=root.open;};
    const clear=root.querySelector<HTMLButtonElement>('#civ-registry-clear-all');
    if(clear)clear.onclick=()=>{
      if(!current())return;
      this.registry.clear();this.clear();refresh();
      content.querySelector<HTMLButtonElement>('#civ-registry-clear-all')?.focus({preventScroll:true});
    };
    for(const [index,[key,entry]] of [...this.registry].entries()){
      const card=Array.from(root.querySelectorAll<HTMLElement>('[data-civ-registry-key]')).find(card=>card.dataset.civRegistryKey===key);
      if(!card)continue;
      const owns=()=>current()&&this.registry.get(key)===entry;
      const activate=card.querySelector<HTMLButtonElement>('[data-civ-registry-activate]');
      if(activate)activate.onclick=()=>{
        if(!owns())return;
        this.activateRetained(key,entry);refresh();
        if(getContext()?.universeSeed!==seed||this.universeSeed!==seed||this.registry.get(key)!==entry||this.loaded!==entry.loaded||this.key!==key)return;
        const timeline=content.querySelector<HTMLDetailsElement>('#civilization-universe-events');
        if(!timeline?.isConnected)return;
        // The refresh callback restores the previous details state. Opening
        // afterwards makes an explicit activation visible even if it was shut.
        this.universeOpen=true;timeline.open=true;
        timeline.querySelector<HTMLElement>('summary')?.focus();
      };
      const remove=card.querySelector<HTMLButtonElement>('[data-civ-registry-remove]');
      if(remove)remove.onclick=()=>{
        if(!owns())return;
        if(this.loaded===entry.loaded)this.dropAnnualSpeciesSeries();
        this.registry.delete(key);
        if(this.loaded===entry.loaded)this.clear();
        refresh();
        content.querySelector<HTMLElement>('#civilization-universe-registry summary')?.focus({preventScroll:true});
      };
      for(const [direction,delta] of [['prev',-1],['next',1]] as const){
        const button=card.querySelector<HTMLButtonElement>(`#civ-registry-${index}-arcs-${direction}`);
        if(button)button.onclick=()=>{if(owns()){entry.page+=delta;refresh();}};
      }
    }
  }

  private bindEvents(root:HTMLElement,view:'planet'|'universe',
    getContext:()=>CivilizationObservationUniverseContext|null,refresh:()=>void,seek:(dateNs:Ns)=>void):void {
    const loaded=this.loaded;
    const current=()=>{const context=getContext();return root.isConnected&&this.loaded===loaded&&loaded?context:null;};
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      const button=root.querySelector<HTMLButtonElement>(`#civ-events-${direction}`);
      if(button)button.onclick=()=>{
        const context=current();if(!context)return;
        const count=this.eventCount(context.dateNs),state=this.eventPages[view];
        if(state.count!==count){state.page=0;state.count=count;}
        else state.page=Math.max(0,Math.min(state.page+delta,Math.max(0,Math.ceil(count/PAGE_SIZE)-1)));
        refresh();
      };
    }
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      const button=root.querySelector<HTMLButtonElement>(`#civ-body-events-${view}-${direction}`);
      if(button)button.onclick=()=>{
        const context=current();if(!context)return;
        const state=this.bodyEventPages[view],rowIndex=this.currentIndex(context.dateNs);
        if(rowIndex===null||state.rowIndex!==rowIndex)return;
        const row=this.loaded!.observations.artifact.observations[rowIndex];
        const count=row?.civilisationEventIds?.length??0;
        state.page=Math.max(0,Math.min(state.page+delta,Math.max(0,Math.ceil(count/PAGE_SIZE)-1)));
        refresh();
      };
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-event-seek]'))button.onclick=()=>{
      const context=current();if(!context)return;
      const index=Number(button.dataset.civEventSeek);
      if(!Number.isInteger(index)||index<0||index>=this.eventCount(context.dateNs))return;
      const event=loaded!.observations.artifact.events[index];
      if(event)seek(this.eventDate(event));
    };
  }

  private currentIndex(dateNs:Ns,loaded:Loaded|null=this.loaded):number|null {
    if(!loaded)return null;
    const {originNs,observations,rowIndices}=loaded, interval=observations.artifact.interval;
    return civilizationObservationIndexAt(dateNs,originNs,interval,rowIndices);
  }

  private currentLocalYear(dateNs:Ns,loaded:Loaded|null=this.loaded):number|null {
    if(!loaded)return null;
    const interval=loaded.observations.artifact.interval,offset=dateNs-loaded.originNs;
    if(offset<BigInt(interval.fromYear)*YEAR_NS||offset>BigInt(interval.compiledUntilYear)*YEAR_NS)return null;
    return Number(offset/YEAR_NS);
  }

  private sampleHtml(row:CivilizationObservationRow, section:string,loaded:Loaded=this.loaded!,pageState?:{page:number}):string {
    const boundary=row.year===loaded.observations.artifact.interval.compiledUntilYear;
    const descriptions={observed:'Leverede arc-observationer; fuld planetdækning er ukendt.',
      'not-inspected':'Ukendt · ikke inspiceret. Ingen population eller æra udledes.',
      'no-active-arc-observed':'Ukendt planetstatus · ingen stepped arc i denne inspektion. Ingen ubeboet status eller udryddelse udledes.'};
    let levelDistribution='';
    if(row.status==='observed'&&row.arcs.length){
      const groups=arcEraDistribution(row.arcs)!;
      levelDistribution=`<p>Leverede arc-records fordelt på niveau i denne sample (${row.arcs.length} i alt): <span class="code">${groups}</span>.<br>Hver arc-record tælles separat, også ved fælles lineage. Dette er ikke antal civilisationer, populationsandele eller hele planetens tilstand/dækning.</p>`;
    }
    const levelFilter=section==='universe-current'?this.universeLevelFilter:
      section==='selected'||section==='current'?this.planetLevelFilters[section]:'all';
    const filterActive=levelFilter!=='all';
    // Keep the original row index through filtering and pagination: history
    // handlers resolve this index against the unfiltered source row.
    const matchingArcs=row.arcs.map((arc,index)=>({arc,index})).filter(({arc})=>!filterActive||arc.era===levelFilter);
    const pageCount=Math.max(1,Math.ceil(matchingArcs.length/PAGE_SIZE));
    const page=Math.max(0,Math.min(pageState?pageState.page:section==='selected'?this.selectedArcPage:section==='current'?this.currentArcPage:this.universeSample.page,pageCount-1));
    if(pageState)pageState.page=page;else if(section==='selected')this.selectedArcPage=page;else if(section==='current')this.currentArcPage=page;else this.universeSample.page=page;
    const start=page*PAGE_SIZE, arcs=matchingArcs.slice(start,start+PAGE_SIZE);
    return `<p>Importeret år ${row.year} · ${boundary?'Boundary sample / grænsesample ved kompileret slutgrænse; gælder kun dette tidspunkt.':'leveret års-sample uden interpolation.'}<br>
      <span class="code">Deklareret sampledato: ${this.sampleDate(row,loaded)} ns · sourceTick: ${escape(row.sourceTick)}</span><br>
      ${escape(row.status)} · ${descriptions[row.status]}</p>
      ${row.status==='observed'?`<p>Leveret arc-populationssum: <span class="code">${row.population}</span> · højeste samtidigt observerede arc-niveau: ${escape(era(row.era))}. Dette er ikke hele planetens udviklingsniveau.</p>`:''}
      ${levelDistribution}
      <p>Årligt lineage-udfald: ukendt / ${escape(row.annualOutcome.status)} · ${escape(row.annualOutcome.reason)}</p>
      ${section==='universe-current'||section==='selected'||section==='current'?`<p>${matchingArcs.length} matchende arc-records af ${row.arcs.length} leverede arc-records i samplen${levelFilter!=='all'?` · niveau ${escape(era(levelFilter))}`:' · alle niveauer'}.</p>`:''}
      ${arcs.length?`<p>${start+1}–${start+arcs.length} af ${matchingArcs.length} ${filterActive?'matchende':'leverede'} arcs; lineage vises separat og populationer sammenlægges ikke efter lineage.</p>
      ${arcs.map(({arc,index})=>`<div><p class="code">Arc: ${escape(arc.id)}<br>Lineage: ${escape(arc.lineageId)}<br>Observeret arc-population: ${arc.population}<br>Observeret arc-æra: ${escape(era(arc.era))}</p>${section==='selected'||section==='current'||section==='universe-current'?`<button type="button" data-civ-arc-history-open="${section}" data-civ-arc-history-row="${loaded.rowIndices.get(row.year)}" data-civ-arc-history-index="${index}">Åbn denne præcise arcs leverede datohistorik</button>`:''}</div>`).join('')}
      ${pageCount>1?`<div class="mini-buttons"><button type="button" id="civ-${section}-arcs-prev" ${page===0?'disabled':''}>Forrige importerede arcs</button><button type="button" id="civ-${section}-arcs-next" ${page===pageCount-1?'disabled':''}>Næste importerede arcs</button></div>`:''}`:filterActive&&row.arcs.length?'<p>Ingen leverede arc-records matcher det valgte niveau i denne sample. Andre leverede niveauer er skjult af filteret; planetens fulde tilstand er fortsat ukendt.</p>':'<p>Ingen arc-tilstand leveret; population, udvikling og lineage-historik for planeten er ukendt.</p>'}`;
  }

  private planetLevelFilterHtml(section:'selected'|'current',hasArcs:boolean):string {
    const selected=this.planetLevelFilters[section];
    return `<label for="civ-${section}-level-filter">Vis arc-records på udviklingsniveau</label>
      <select id="civ-${section}-level-filter" aria-describedby="civ-${section}-level-filter-help" ${hasArcs?'':'disabled'}>
        <option value="all" ${selected==='all'?'selected':''}>Alle niveauer</option>
        ${([0,1,2,3,4,5,6,7,null] as const).map(level=>`<option value="${level===null?'null':level}" ${selected===level?'selected':''}>${escape(era(level))}</option>`).join('')}
      </select>
      <p id="civ-${section}-level-filter-help">${hasArcs?'Filtrerer kun arc-listen i denne sample før sideinddeling. Niveaufordeling og populationssum bruger fortsat alle leverede arc-records i samplen. Arc-niveauer er ikke planetens samlede udviklingsniveau.':'Ingen arc-records er leveret i denne sample, så udviklingsniveau kan ikke filtreres. Det bekræfter ikke fravær eller udryddelse.'}</p>`;
  }

  private arcHistoryRows() {
    const history=this.arcHistory;
    if(!history||!this.loaded)return [];
    return this.loaded.observations.artifact.observations.map((row,index)=>{
      const arc=row.arcs.find(arc=>arc.id===history.id&&arc.lineageId===history.lineageId);
      return {row,index,arc};
    });
  }

  private focusArcHistorySource(content:HTMLElement,target:ArcHistoryFocus):void {
    content.querySelector<HTMLButtonElement>(`[data-civ-arc-history-open="${target.section}"][data-civ-arc-history-row="${target.rowIndex}"][data-civ-arc-history-index="${target.arcIndex}"]`)?.focus();
  }

  private arcHistoryHtml(activeYear:number|null=null):string {
    const history=this.arcHistory;
    if(!history)return '';
    const records=this.arcHistoryRows(),pageCount=Math.max(1,Math.ceil(records.length/PAGE_SIZE));
    history.page=Math.max(0,Math.min(history.page,pageCount-1));
    const start=history.page*PAGE_SIZE;
    return `<section aria-label="Præcis importeret arc-historik"><h4>Dateret arc-historik · leverede observationer, ikke verificeret</h4>
      <p class="code">Arc: ${escape(history.id)}<br>Lineage: ${escape(history.lineageId)}</p>
      <p>Alle leverede observationsrækker vises kronologisk. Population og niveau vises kun, når rækken indeholder præcis samme arc-ID og lineage-ID. Ikke-inspicerede år, rækker uden denne arc og år uden en leveret sample er ukendte; der udledes ikke opståen, ophør, udryddelse eller kontinuitet. Forskelle i observeret niveau er ikke overgangsdatoer eller milepæle. Ingen interpolation, provider eller Atlas-events etableres.</p>
      <button type="button" id="civ-arc-history-close">Luk arc-historik</button>
      ${records.length?civilizationArcTimelineSvg(records.map(({row,arc})=>({year:row.year,...(arc?{era:arc.era}:{})})),history.id,history.lineageId,activeYear??undefined):''}
      ${records.length?`<p>${start+1}–${Math.min(start+PAGE_SIZE,records.length)} af ${records.length} leverede observationsrækker for denne arc · side ${history.page+1} af ${pageCount}.</p>
      ${records.slice(start,start+PAGE_SIZE).map(({row,index,arc})=>{
        const arcState=arc?`Observeret arc-population: ${arc.population}<br>Observeret arc-æra: ${escape(era(arc.era))}`:
          row.status==='not-inspected'?'Ukendt arc-tilstand · dette år blev ikke inspiceret.':
          row.status==='no-active-arc-observed'?'Ingen stepped arc leveret i denne inspektion. Dette fastslår ikke ubeboet status eller udryddelse.':
          'Denne inspicerede sample leverede ikke denne præcise arc. Population og niveau er ukendt; ophør eller udryddelse udledes ikke.';
        return `<div><p class="code">Importeret år ${row.year}${row.year===this.loaded!.observations.artifact.interval.compiledUntilYear?' · boundary sample; gælder kun dette tidspunkt':''}<br>Deklareret sampledato: ${this.sampleDate(row)} ns<br>sourceTick: ${escape(row.sourceTick)}<br>Inspektionsstatus: ${escape(row.status)}<br>${arcState}</p><button type="button" data-civ-arc-history-seek="${index}">Gå til deklareret sampledato · år ${row.year}</button></div>`;
      }).join('')}
      ${pageCount>1?`<div class="mini-buttons"><button type="button" id="civ-arc-history-prev" ${history.page===0?'disabled':''}>Forrige arc-observationer</button><button type="button" id="civ-arc-history-next" ${history.page===pageCount-1?'disabled':''}>Næste arc-observationer</button></div>`:''}`:'<p>Ingen leverede rækker for denne præcise arc; historik er ukendt.</p>'}</section>`;
  }

  html(context:CivilizationObservationPanelContext):string {
    this.syncContext(context);
    let data='';
    if(this.loaded){
      const {authoring,observations,originNs}=this.loaded, artifact=observations.artifact;
      const rows=artifact.observations, selected=rows[this.selectedIndex]!;
      const atIndex=this.currentIndex(context.dateNs), current=atIndex===null?null:rows[atIndex]!;
      if(this.currentYear!==(current?.year??null)){this.currentArcPage=0;this.currentYear=current?.year??null;}
      const pageStart=Math.floor(this.selectedIndex/PAGE_SIZE)*PAGE_SIZE;
      data=`<p class="code">Deklareret Atlas seed: ${escape(authoring.envelope.binding.universeSeed)}<br>
        Adresse: ${escape(authoring.envelope.binding.bodyAddress)}<br>Domain: ${escape(artifact.provenance.domainId)} · Lab-body: ${escape(artifact.body)}<br>
        Selvstændigt deklareret Lab-scenarie-seed: ${escape(artifact.provenance.seed)}<br>
        originNs: ${originNs} · konfigureret interval: [${artifact.interval.fromYear}, ${artifact.interval.configuredUntilYear})<br>
        Faktisk kompileret interval: [${artifact.interval.fromYear}, ${artifact.interval.compiledUntilYear}); dette dokumenterer ikke dækning.<br>
        Event scope beholdes: ${escape(artifact.eventScope)}; ingen events tilføjes Atlas.</p>
        <h4>Aktuel planetdato · importeret observation, ikke verificeret</h4><p class="code">${context.dateNs} ns</p>
        ${this.planetLevelFilterHtml('current',!!current?.arcs.length)}
        ${current?`${context.dateNs!==this.sampleDate(current)?'<p>Den aktuelle dato bruger kun den leverede observation for dette lokale år, uden interpolation. Mellemliggende tilstand og dækning er ukendt.</p>':''}${this.sampleHtml(current,'current')}<button type="button" id="civ-seek-current" data-civ-seek="${atIndex}">Gå til præcis importeret sampledato · år ${current.year}</button>`:this.missingPlanetSampleHtml(context.dateNs,rows)}
        ${this.spatialHtml(context.dateNs,'planet')}
        ${this.annualSpeciesHtml(context.dateNs,'planet')}
        ${this.annualSpeciesSeriesHtml(context.dateNs,'planet')}
        ${this.annualCohortHtml(context.dateNs,'planet')}
        ${this.annualMembershipHtml(context.dateNs,'planet')}
        ${this.annualPlanWorkspace.html(this.annualPlanOwner(context))}
        ${this.annualNamedWorkspace.html(this.annualNamedOwner(context))}
        ${this.bodyCivilisationEventsHtml(context.dateNs,'planet')}
        ${this.eventsHtml(context.dateNs)}
        <h4>Valgt importeret sample · ikke verificeret</h4>
        <label for="civ-sample-index">Importeret sampleindeks (1–${rows.length})</label><input id="civ-sample-index" type="number" min="1" max="${rows.length}" step="1" value="${escape(this.indexDraft??this.selectedIndex+1)}">
        <div class="mini-buttons"><button type="button" id="civ-sample-prev" ${this.selectedIndex===0?'disabled':''}>Forrige importerede sample</button><button type="button" id="civ-sample-next" ${this.selectedIndex===rows.length-1?'disabled':''}>Næste importerede sample</button></div>
        ${this.planetLevelFilterHtml('selected',!!selected.arcs.length)}
        ${this.sampleHtml(selected,'selected')}
        ${this.arcHistoryHtml(this.currentLocalYear(context.dateNs))}
        <div class="mini-buttons">${rows.slice(pageStart,pageStart+PAGE_SIZE).map((row,offset)=>`<button type="button" id="civ-sample-date-${pageStart+offset}" data-civ-seek="${pageStart+offset}" ${pageStart+offset===this.selectedIndex?'aria-current="true"':''}>Importeret år ${row.year}${row.year===artifact.interval.compiledUntilYear?' · boundary sample':''}<small>${this.sampleDate(row)} ns</small></button>`).join('')}</div>`;
    }
    return `<details id="civilization-observations" ${this.open?'open':''}><summary id="civ-observations-summary">${LABEL}</summary>
      <p class="subtle">Kun lokal visning i denne fanes hukommelse. Ingen provider, fuld historik, dækning eller verifikation etableres. Envelope deklarerer Atlas-tidsbinding; Lab-scenarie-seed er en separat oplysning.</p>
      <pre class="code">${escape(JSON.stringify(FLAGS,null,2))}</pre>
      <p id="civ-import-replacement-help">Én import pr. planet. Den tidligere import beholdes, indtil et matchende nyt filpar er valideret; en afvist import ændrer ikke registeret. Ved en multi-body bundle vælger Atlas kun den Lab-body, som envelope deklarerer. Genbrug bundlen med en separat envelope for hver planet.</p>
      <label for="civ-species-starter-files">Importér Civ Species → Atlas starter samlet · seks originaler og valgfri Species biologisk ZIP</label><input id="civ-species-starter-files" type="file" multiple accept=".json,.zip,application/json,application/zip" ${this.busy?'disabled':''} aria-describedby="civ-species-starter-help">
      <p id="civ-species-starter-help" class="subtle">Vælg manifest.json, atlas-envelope.json, annual-body.json, refinement.json, species-composition-ledger.json og composition-source.json fra samme v2/v3-output. Tilføj eventuelt den komplette Species Lab-download biological-species-package.zip (eller aliaset species-biological-package.zip); ZIP'en er ikke et Civ-output. Atlas kontrollerer originale bytepins og genberegner både planetbinding og årlige species-tal. Den valgfrie ZIP kræver fuld artifact-closure og refinementets eksakte bundle-pin, før én samlet erstatning. ZIP'en kan derefter vælges i annual-samplets specimen-panel uden nyt filvalg. Manifestets påstande autentificerer ingen kilde. Alle kilder deler registerets 32 MiB-grænse.</p>
      ${this.loaded?.starterManifestBytes?`<p class="code">Originalt starter-manifest beholdt: ${this.loaded.starterManifestBytes.length} bytes · inkluderet i kildebudgettet.</p><button type="button" id="civ-starter-manifest-original">Download originalt starter-manifest</button>`:''}
      <label for="civ-envelope-file">Lokal authoring-envelope JSON · ikke verificeret</label><input id="civ-envelope-file" type="file" accept=".json,application/json" aria-describedby="civ-import-replacement-help">
      <p class="code">Valgt i hukommelsen: ${escape(this.files.envelope?.name??'ingen envelope')}</p>
      <label for="civ-observations-file">Lokal annual-body-export eller multi-body bundle JSON · ikke verificeret</label><input id="civ-observations-file" type="file" accept=".json,application/json" aria-describedby="civ-import-replacement-help">
      <p class="code">Valgt i hukommelsen: ${escape(this.files.observations?.name??'ingen observationsfil')}</p>
      <button type="button" id="civ-clear">Ryd importerede observationer fra hukommelsen</button>
      <p role="status">${this.busy?'Læser lokale filer i hukommelsen…':this.error?`Import afvist; ${this.loaded?'tidligere observationer vises stadig':'ingen observationer er indlæst'}. ${escape(this.error)}`:this.loaded?'Deklarationer matcher denne planets seed/adresse. Proveniens og dækning er ikke verificeret.':'Vælg begge lokale filer. Ingen importerede observationer indlæst.'}</p>${data}</details>`;
  }

  bind(content:HTMLElement, getContext:()=>CivilizationObservationPanelContext|null,
    refresh:()=>void, seek:(dateNs:Ns)=>void):void {
    const root=content.querySelector<HTMLDetailsElement>('#civilization-observations');
    if(!root)return;
    const boundKey=this.key;
    const boundLoaded=this.loaded;
    const current=()=>{const context=getContext();return root.isConnected&&context&&identity(context)===boundKey&&boundKey===this.key&&this.loaded===boundLoaded;};
    root.ontoggle=()=>{if(current())this.open=root.open;};
    const action=(id:string,callback:()=>void)=>{const button=root.querySelector<HTMLButtonElement>(`#${id}`);if(button)button.onclick=()=>{if(current())callback();};};
    const starter=root.querySelector<HTMLInputElement>('#civ-species-starter-files');
    if(starter)starter.onchange=()=>{if(!current()||this.busy)return;const files=Array.from(starter.files??[]);starter.value='';if(files.length)void this.selectSpeciesStarter(files,getContext,refresh);};
    action('civ-starter-manifest-original',()=>{const bytes=this.loaded?.starterManifestBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/json'})),anchor=document.createElement('a');anchor.href=url;anchor.download='manifest.json';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});
    for(const [kind,id] of [['envelope','civ-envelope-file'],['observations','civ-observations-file']] as const){
      const input=root.querySelector<HTMLInputElement>(`#${id}`);
      if(input)input.onchange=()=>{
        if(!current())return;
        const file=input.files?.[0]??null;input.value='';
        const context=getContext();
        if(!context||identity(context)!==boundKey){this.syncContext(context);refresh();return;}
        void this.selectFile(kind,file,getContext,refresh);
      };
    }
    action('civ-clear',()=>{this.clearCurrent();refresh();});
    this.bindSpatial(root,'planet',()=>!!current(),()=>getContext()?.dateNs??null,refresh,seek);
    this.bindAnnualSpecies(root,'planet',()=>!!current(),()=>{const next=getContext();return next&&identity(next)===boundKey?next.dateNs:null;},refresh,seek);
    this.bindAnnualSpeciesSeries(root,'planet',()=>{const next=getContext();return next&&identity(next)===boundKey?next.dateNs:null;},refresh,seek);
    this.bindAnnualCohorts(root,'planet',()=>!!current(),refresh,seek,getContext);
    this.bindAnnualMembership(root,'planet',()=>!!current(),()=>getContext()?.dateNs??null,refresh,seek);
    this.bindAnnualPlan(root,getContext,refresh);
    this.bindAnnualNamed(root,getContext,refresh);
    this.bindSettlement(root,()=>!!current(),getContext,refresh);
    this.bindSettlementSpecies(root,()=>!!current(),getContext,refresh);
    this.bindSpeciesIllustration(root,getContext,refresh);
    this.bindIndividualMembership(root,getContext,refresh);
    this.bindSettlementPlan(root,getContext,refresh);
    this.bindIndividualArrangement(root,getContext,refresh);
    this.bindIndividualPreview(root,getContext,refresh);
    const allocationFile=root.querySelector<HTMLInputElement>('#civ-allocation-file');
    if(allocationFile)allocationFile.onchange=()=>{
      if(!current()||this.busy||this.spatialBusy)return;
      const file=allocationFile.files?.[0]??null;allocationFile.value='';
      void this.selectAllocationFile(file,getContext,refresh);
    };
    const spatialFile=root.querySelector<HTMLInputElement>('#civ-spatial-file');
    if(spatialFile)spatialFile.onchange=()=>{
      if(!current()||this.busy)return;
      const file=spatialFile.files?.[0]??null;spatialFile.value='';
      void this.selectSpatialFile(file,getContext,refresh);
    };
    const select=(index:number)=>{
      if(!current()||!this.loaded||!Number.isInteger(index)||index<0||index>=this.loaded.observations.artifact.observations.length)return;
      this.selectedIndex=index;this.indexDraft=null;this.selectedArcPage=0;refresh();
    };
    action('civ-sample-prev',()=>select(this.selectedIndex-1));
    action('civ-sample-next',()=>select(this.selectedIndex+1));
    const index=root.querySelector<HTMLInputElement>('#civ-sample-index');
    if(index){
      index.oninput=()=>{if(current())this.indexDraft=index.value;};
      index.onchange=()=>{
        if(!current()||!this.loaded)return;
        this.indexDraft=null;
        const selectedIndex=Number(index.value)-1;
        if(!Number.isInteger(selectedIndex)||selectedIndex<0||selectedIndex>=this.loaded.observations.artifact.observations.length){
          index.value=String(this.selectedIndex+1);return;
        }
        select(selectedIndex);
      };
    }
    for(const section of ['selected','current'] as const){
      const levelFilter=root.querySelector<HTMLSelectElement>(`#civ-${section}-level-filter`);
      if(levelFilter)levelFilter.onchange=()=>{
        if(!current())return;
        const value=levelFilter.value;
        if(value!=='all'&&value!=='null'&&!/^[0-7]$/.test(value))return;
        this.planetLevelFilters[section]=value==='all'?'all':value==='null'?null:Number(value);
        if(section==='selected')this.selectedArcPage=0;else this.currentArcPage=0;
        refresh();
      };
      for(const [direction,delta] of [['prev',-1],['next',1]] as const){
        action(`civ-${section}-arcs-${direction}`,()=>{if(section==='selected')this.selectedArcPage+=delta;else this.currentArcPage+=delta;refresh();});
      }
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-arc-history-open]'))button.onclick=()=>{
      if(!current()||!boundLoaded)return;
      const context=getContext();if(!context)return;
      const rowIndex=Number(button.dataset.civArcHistoryRow),arcIndex=Number(button.dataset.civArcHistoryIndex);
      const section=button.dataset.civArcHistoryOpen;
      if(!Number.isInteger(rowIndex)||!Number.isInteger(arcIndex)||rowIndex<0||arcIndex<0||
        (section!=='selected'&&section!=='current')||
        rowIndex!==(section==='selected'?this.selectedIndex:this.currentIndex(context.dateNs)))return;
      const arc=boundLoaded.observations.artifact.observations[rowIndex]?.arcs[arcIndex];
      if(!arc)return;
      this.arcHistory={id:arc.id,lineageId:arc.lineageId,page:0,
        returnFocus:{section,rowIndex,arcIndex}};
      refresh();content.querySelector<HTMLButtonElement>('#civ-arc-history-close')?.focus();
    };
    const history=this.arcHistory;
    action('civ-arc-history-close',()=>{
      if(!history||this.arcHistory!==history)return;
      const returnFocus=history.returnFocus;
      this.arcHistory=null;refresh();this.focusArcHistorySource(content,returnFocus);
    });
    for(const [direction,delta] of [['prev',-1],['next',1]] as const){
      action(`civ-arc-history-${direction}`,()=>{
        if(!history||this.arcHistory!==history)return;
        history.page=Math.max(0,Math.min(history.page+delta,Math.max(0,Math.ceil(this.arcHistoryRows().length/PAGE_SIZE)-1)));
        refresh();
      });
    }
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-arc-history-seek]'))button.onclick=()=>{
      if(!current()||!history||this.arcHistory!==history||!boundLoaded)return;
      const rowIndex=Number(button.dataset.civArcHistorySeek);
      if(!Number.isInteger(rowIndex)||rowIndex<0)return;
      const row=boundLoaded.observations.artifact.observations[rowIndex];
      if(!row||!this.arcHistoryRows().some(record=>record.index===rowIndex))return;
      seek(this.sampleDate(row,boundLoaded));
    };
    for(const button of root.querySelectorAll<HTMLButtonElement>('[data-civ-seek]'))button.onclick=()=>{
      if(!current())return;
      const context=getContext();
      if(!context||identity(context)!==this.key){this.syncContext(context);refresh();return;}
      const sampleIndex=Number(button.dataset.civSeek), row=this.loaded?.observations.artifact.observations[sampleIndex];
      if(!row)return;
      this.selectedIndex=sampleIndex;this.indexDraft=null;this.selectedArcPage=0;
      seek(this.sampleDate(row));
    };
    this.bindEvents(root,'planet',()=>{
      const context=getContext();
      return context&&identity(context)===boundKey&&boundKey===this.key?context:null;
    },refresh,seek);
  }

  private async selectSpeciesStarter(files:File[],getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void>{
    const context=getContext();this.syncContext(context);
    const key=this.key,previous=this.loaded,entry=key===null?undefined:this.registry.get(key);
    if(!context||key===null){refresh();return;}
    const request=++this.request;
    this.starterRequest=request;this.busy=true;this.error=null;refresh();
    // Parent imports belong to a planet and scenario, not to one moving timeline sample.
    const current=()=>{const next=getContext();return request===this.request&&this.key===key&&this.loaded===previous&&
      this.registry.get(key)===entry&&!!next&&identity(next)===key;};
    try{
      const otherBytes=[...this.registry.values()].reduce((sum,value)=>sum+value.sourceBytes,0)-(entry?.sourceBytes??0);
      if(!this.canRetainCurrentImport(0))throw new Error(registryCapacityMessage);
      const input=await readCivSpeciesAtlasStarter(files,REGISTRY_SOURCE_BYTES-otherBytes,current);
      if(!current())return;
      const decoder=new TextDecoder('utf-8',{fatal:true});
      const authoring=parseCivilizationAuthoringEnvelopeJson(decoder.decode(input.envelopeBytes));
      const observations=decodeCivilizationObservationExport(decoder.decode(input.annualBytes),authoring.envelope.binding.labBody);
      const annualBodyPin=await civilizationCanonicalPin(observations.canonicalBodyJson,observations.artifact.schemaVersion);
      if(!current())return;
      const candidate=bindDeclarations(authoring,observations,getContext()!,annualBodyPin,input.envelopeBytes,input.annualBytes);
      const baseBytes=input.manifestBytes.length+input.envelopeBytes.length+input.annualBytes.length;
      const binding=authoring.envelope.binding;
      const attachment=await readAnnualSpeciesAttachment(input.annualFiles,{envelopeBytes:candidate.envelopeBytes,annualBytes:candidate.annualBytes,
        universeSeed:binding.universeSeed,bodyAddress:binding.bodyAddress,labBody:binding.labBody},REGISTRY_SOURCE_BYTES-otherBytes-baseBytes);
      if(!current())return;
      reviewCivSpeciesAtlasStarterResult(input.manifest,attachment);
      let sourceBytes=baseBytes+attachment.sourceBytes;
      if(input.biologicalFile){
        // Species owns this optional original; it is deliberately outside the
        // Civ manifest. Review full closure only against Atlas' fresh annual pin.
        if(!this.canRetainCurrentImport(sourceBytes+input.biologicalFile.size))throw new Error(registryCapacityMessage);
        const biological=await readBiologicalPackage(input.biologicalFile,new Set([attachment.refinement.speciesSource.bundleSha256]));
        if(!current())return;
        candidate.starterBiologicalBytes=biological.originalBytes;sourceBytes+=biological.byteLength;
      }
      if(!this.canRetainCurrentImport(sourceBytes))throw new Error(registryCapacityMessage);
      // All supplied-source reviews and final ownership/capacity gates have passed.
      // Retire old view state synchronously; publish the detached result once.
      candidate.starterManifestBytes=input.manifestBytes;candidate.annualSpecies=attachment;
      this.clear();this.key=key;
      this.files={envelope:files.find(file=>file.name==='atlas-envelope.json')!,observations:files.find(file=>file.name==='annual-body.json')!};
      this.registry.set(key,{loaded:candidate,sourceBytes,page:0,year:null});
      this.loaded=candidate;this.starterRequest=null;refresh();
    }catch(error){if(current())this.error=error instanceof Error?error.message:String(error);}
    finally{if(request===this.request){this.starterRequest=null;this.busy=false;refresh();}}
  }

  private async selectFile(kind:FileKind,file:File|null,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void> {
    const context=getContext();this.syncContext(context);
    // A parent replacement attempt retires its attachment immediately, including
    // failed/partial replacements that leave the older parent in the registry.
    this.dropSpatial();
    this.dropAnnualSpeciesSeries();
    this.dropAnnualSpecies();
    this.files[kind]=file;this.error=null;this.busy=false;
    const request=++this.request, key=this.key, envelope=this.files.envelope, observations=this.files.observations;
    if(!context||!envelope||!observations){refresh();return;}
    this.busy=true;refresh();
    try{
      if(envelope.size>ENVELOPE_BYTES||observations.size>CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes)throw new Error('Envelope må højst fylde 1 MiB; observationseksport højst 16 MiB.');
      if(!this.canRetainCurrentImport(envelope.size+observations.size)){
        throw new Error(registryCapacityMessage);
      }
      const [envelopeBytes,observationBytes]=await Promise.all([envelope.arrayBuffer(),observations.arrayBuffer()]);
      if(request!==this.request)return;
      const current=getContext();
      if(!current||identity(current)!==key){this.syncContext(current);refresh();return;}
      if(envelopeBytes.byteLength>ENVELOPE_BYTES||observationBytes.byteLength>CIVILIZATION_OBSERVATION_IMPORT_LIMITS.jsonBytes)throw new Error('Filernes bytegrænse er overskredet.');
      const decoder=new TextDecoder('utf-8',{fatal:true});
      const authoring=parseCivilizationAuthoringEnvelopeJson(decoder.decode(envelopeBytes));
      const imported=decodeCivilizationObservationExport(decoder.decode(observationBytes),authoring.envelope.binding.labBody);
      const annualBodyPin=await civilizationCanonicalPin(imported.canonicalBodyJson,imported.artifact.schemaVersion);
      if(request!==this.request)return;
      const latest=getContext();
      if(!latest||identity(latest)!==key){this.syncContext(latest);refresh();return;}
      const loaded=bindDeclarations(authoring,imported,latest,annualBodyPin,new Uint8Array(envelopeBytes),new Uint8Array(observationBytes)),sourceBytes=envelopeBytes.byteLength+observationBytes.byteLength;
      if(!this.canRetainCurrentImport(sourceBytes)){
        throw new Error(registryCapacityMessage);
      }
      this.resetReviewStateForImport();
      this.registry.set(identity(current),{loaded,sourceBytes,page:0,year:null});
      this.loaded=loaded;
    }catch(error){if(request===this.request)this.error=error instanceof Error?error.message:String(error);}
    finally{if(request===this.request){this.busy=false;refresh();}}
  }

  private async selectSpatialFile(file:File|null,getContext:()=>CivilizationObservationPanelContext|null,refresh:()=>void):Promise<void>{
    this.dropSpatial();
    const loaded=this.loaded,key=this.key,context=getContext(),request=this.spatialRequest;
    if(!file||!loaded||!context||identity(context)!==key){refresh();return;}
    const entry=key===null?undefined:this.registry.get(key);
    const current=()=>{
      const value=getContext();
      return request===this.spatialRequest&&this.loaded===loaded&&this.key===key&&
        !!value&&value.universeSeed===context.universeSeed&&identity(value)===key&&
        key!==null&&this.registry.get(key)===entry&&entry?.loaded===loaded;
    };
    this.spatialBusy=true;refresh();
    try{
      if(file.size>CIVILIZATION_SPATIAL_LIMITS.bytes)throw new Error('Regional JSON må højst fylde 32 MiB; vælg færre eksporterede år.');
      if(!entry||!this.canRetainCurrentImport(entry.sourceBytes+file.size))throw new Error(registryCapacityMessage);
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(!current())return;
      if(bytes.length!==file.size)throw new Error('Regional filstørrelse ændrede sig under læsning.');
      const attachment=await reviewCivilizationSpatialAttachment(bytes,loaded.observations,loaded.annualBodyPin,current);
      if(!current())return;
      if(!this.canRetainCurrentImport(entry.sourceBytes+bytes.length))throw new Error(registryCapacityMessage);
      loaded.spatial=attachment;loaded.spatialBytes=bytes;entry.sourceBytes+=bytes.length;
    }catch(error){if(current())this.spatialError=error instanceof Error?error.message:String(error);}
    finally{if(current()){this.spatialBusy=false;refresh();}}
  }
}

