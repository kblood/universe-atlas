/** Memory-only plan workspace. All source attachments belong to the host's
 * existing observation-registry entry; this controller retains no source store. */
import {decodeAtlasSettlementPlanBytes,type AtlasSettlementPlan} from './atlas-settlement-plan-declarations.ts';
import {reviewAtlasSettlementPlan,decodeAtlasSettlementPlanPresentation,createAtlasSettlementPlanPresentation,atlasSettlementPlanPresentationMatches,
 type AtlasSettlementPlanReview,type AtlasSettlementPlanMappingReview,type AtlasSettlementPlanPresentation} from './atlas-settlement-plan.ts';
import {atlasSettlementSha256,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import type {AtlasSettlementBinding,AtlasSettlementBindingContext} from './atlas-settlement-binding.ts';
import {reviewAtlasSettlementPlanOccupantContext,ATLAS_PLAN_OCCUPANT_LIMITS,type AtlasSettlementPlanOccupantInspection} from './atlas-settlement-plan-occupant-context.ts';
import {reviewAtlasSettlementPlanOccupantAssessment,ATLAS_OCCUPANT_ASSESSMENT_LIMITS,type AtlasOccupantAssessmentResult} from './atlas-settlement-plan-occupant-assessment.ts';
type OccupantSources={buildingBytes:Uint8Array|null;speciesSourceZipBytes:Uint8Array|null;inspection:AtlasSettlementPlanOccupantInspection['report']|null;
 operatingCaseBytes:Uint8Array|null;assessmentBytes:Uint8Array|null;comparison:AtlasOccupantAssessmentResult['comparison']|null;spaceId:string;
 contextKey:string|null;binding:object|null;allocation:object|null;owner:object|null;instanceId:string;profilePinId:string};
export type RetainedAtlasSettlementPlan={originalBytes:Uint8Array;originalSha256:string;plan:AtlasSettlementPlan;mapping:AtlasSettlementPlanMappingReview|null;
 review:AtlasSettlementPlanReview|null;reviewContext:string|null;reviewedBinding:object|null;reviewedAllocation:object|null;occupantSources?:OccupantSources};
export type AtlasPlanOwner={identity:object;attachment:RetainedAtlasSettlementPlan|null;bindingIdentity:object;allocationIdentity:object;binding:AtlasSettlementBinding;
 bindingBytes:Uint8Array;allocationBytes:Uint8Array;context:AtlasSettlementBindingContext;contextKey:string;focused:boolean};
export type AtlasPlanHost={getOwner:()=>AtlasPlanOwner|null;canReplace:(owner:AtlasPlanOwner,bytes:number)=>boolean;
 replace:(owner:AtlasPlanOwner,attachment:RetainedAtlasSettlementPlan|null)=>boolean;refresh:()=>void;current:()=>boolean;claimSymbols:()=>void};
export type AtlasSettlementInstanceSymbols=Readonly<{token:string;planSha256:string;mappingSha256:string;bindingSha256:string;universeSeed:string;bodyAddress:string;sampleNs:string;
 direction:readonly [number,number,number];basis:AtlasSettlementPlanPresentation['mapping'];instances:readonly {id:string;translationM:readonly [number,number,number];yawDegrees:number}[];selectedInstanceId:string|null}>;
export const retainedPlanBytes=(attachment:RetainedAtlasSettlementPlan|null)=>attachment?(attachment.originalBytes.length+(attachment.mapping?.originalBytes.length??0)+(attachment.occupantSources?.buildingBytes?.length??0)+(attachment.occupantSources?.speciesSourceZipBytes?.length??0)+(attachment.occupantSources?.operatingCaseBytes?.length??0)+(attachment.occupantSources?.assessmentBytes?.length??0)):0;
const escape=(value:unknown)=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]!));
const PAGE=20;
export class AtlasSettlementPlanWorkspace{
 private request=0;private busy=false;private error:string|null=null;private page=0;private selected='';private declarationPage=0;private allocationPage=0;private root:HTMLElement|null=null;
 private occupantRequest=0;private occupantBusy=false;private occupantError:string|null=null;private profilePin='';private selectedSpace='';private sourceSpacePage=0;private sourceArtifactPage=0;
 private draft={id:'',revision:'',x:'',y:'',z:''};private show:{token:string;identity:object;attachment:RetainedAtlasSettlementPlan;review:AtlasSettlementPlanReview;mapping:AtlasSettlementPlanMappingReview;instances:AtlasSettlementInstanceSymbols['instances'];contextKey:string;binding:object;allocation:object}|null=null;
 private retireComparison(attachment?:RetainedAtlasSettlementPlan|null):void{++this.occupantRequest;this.occupantBusy=false;this.occupantError=null;if(attachment?.occupantSources)attachment.occupantSources.comparison=null;this.root?.querySelector('[data-comparison-output]')?.remove();}
 private retireInspection(attachment?:RetainedAtlasSettlementPlan|null):void{this.retireComparison(attachment);if(attachment?.occupantSources)attachment.occupantSources.inspection=null;}
 retire(attachment?:RetainedAtlasSettlementPlan|null):void{this.retireInspection(attachment);++this.request;this.busy=false;this.error=null;this.show=null;if(attachment){attachment.review=null;attachment.reviewContext=null;attachment.reviewedBinding=null;attachment.reviewedAllocation=null;}}
 hide():void{this.show=null;}
 html(owner:AtlasPlanOwner|null):string{
  const saved=owner?.attachment,review=saved?.reviewContext===owner?.contextKey&&saved?.reviewedBinding===owner?.bindingIdentity&&saved?.reviewedAllocation===owner?.allocationIdentity?saved?.review:null;
  const mapped=!!owner&&!!saved?.mapping&&!!review&&atlasSettlementPlanPresentationMatches(saved.mapping.presentation,review,owner.binding,owner.context);
  const instances=saved?.plan.instances??[],pages=Math.max(1,Math.ceil(instances.length/PAGE));this.page=Math.min(this.page,pages-1);
  const selected=instances.find(row=>row.id===this.selected),input=(name:'id'|'revision'|'x'|'y'|'z',label:string)=>`<label>${label}<input data-plan-draft="${name}" value="${escape(this.draft[name])}" maxlength="4096"></label>`;
  const sources=saved?.occupantSources;
  if((sources?.inspection||sources?.comparison)&&(sources.contextKey!==owner?.contextKey||sources.owner!==owner?.identity||sources.binding!==owner?.bindingIdentity||sources.allocation!==owner?.allocationIdentity||sources.instanceId!==this.selected||sources.profilePinId!==this.profilePin))this.retireInspection(saved);
  if(sources?.comparison&&sources.spaceId!==this.selectedSpace)this.retireComparison(saved);
  const demandPages=Math.max(1,Math.ceil(Math.max(saved?.plan.civ.speciesCohort.assignments.length??0,saved?.plan.civ.upstreamResidualContext.notLocated.length??0,saved?.plan.buildingUnallocated.length??0,saved?.plan.buildings.length??0,saved?.plan.assessmentContext.length??0)/PAGE));
  this.declarationPage=Math.max(0,Math.min(this.declarationPage,demandPages-1));
  const allocationPages=Math.max(1,Math.ceil((selected?.allocations.length??0)/PAGE));this.allocationPage=Math.max(0,Math.min(this.allocationPage,allocationPages-1));
  const pageRows=(rows:any[])=>rows.slice(this.declarationPage*PAGE,(this.declarationPage+1)*PAGE);
  return `<section id="civ-settlement-plan" aria-label="Settlement plan declaration attachment"><h4>Settlement plan · declarations and instance symbols only</h4>
  <p>Attach one exact-sample settlement-plan-1. Counts remain Civ-authored demand. Plan review leaves Building/Species artifacts not-reviewed. A separate explicit selected-source inspection is available below; capacities, physiology, construction and residence remain unverified. No symbols appear without an explicitly authored and reviewed presentation basis.</p>
  <label>Original plan JSON · at most 16 MiB<input data-plan-file="plan" type="file" accept=".json,application/json" ${!owner||this.busy?'disabled':''}></label>
  <p role="status">${this.busy?'Reopening exact original sources…':this.error?escape(this.error):saved?'Original plan retained locally.':'No plan attached.'}</p>
  ${saved?`<p class="code">${escape(saved.plan.id)}@${saved.plan.revision} · ${saved.originalBytes.length} original bytes<br>${saved.originalSha256}</p>
  <p>Review: ${escape(review?.status??'explicit review required')} · admission not-integrated. Building: not-reviewed. Species: not-reviewed.</p>
  <button type="button" data-plan-action="review" ${!owner||this.busy?'disabled':''}>Review against fresh current Civ and binding sources</button>
  <button type="button" data-plan-action="download-plan">Download original plan JSON</button><button type="button" data-plan-action="clear">Detach plan and mapping</button>
  <h5>Explicit reference-sphere presentation mapping</h5><p>Enter all three body-fixed axes. No orientation is inferred or normalized. The basis must be orthonormal and right-handed; +Y must equal the binding direction within 10⁻¹². Coordinates are three comma-separated finite numbers; blank axes are rejected.</p>
  ${input('id','Presentation ID')}${input('revision','Explicit positive revision')}${input('x','xAxisBodyFixed: x,y,z')}${input('y','yAxisBodyFixed: x,y,z')}${input('z','zAxisBodyFixed: x,y,z')}
  <button type="button" data-plan-action="author" ${!review||this.busy?'disabled':''}>Author and review explicit mapping</button>
  <label>Original presentation sidecar JSON · at most 64 KiB<input data-plan-file="mapping" type="file" accept=".json,application/json" ${this.busy?'disabled':''}></label>
  ${saved.mapping?`<p class="code">Mapping ${escape(saved.mapping.presentation.id)}@${saved.mapping.presentation.revision} · ${saved.mapping.originalBytes.length} original bytes · ${saved.mapping.originalSha256}</p><button type="button" data-plan-action="download-mapping">Download original mapping JSON</button><button type="button" data-plan-action="clear-mapping">Detach mapping</button>`:'<p>No presentation mapping; no planet symbols.</p>'}
  <button type="button" data-plan-action="show" ${!mapped||!owner?.focused||this.busy?'disabled':''}>Show authored instance symbols · not buildings</button><button type="button" data-plan-action="hide">Hide symbols</button>
  <p>Reference-sphere ticks only. No terrain projection, footprint, GLB or people. Counts never change symbol number or size. All safety, habitation, construction and physical-placement claims remain false.</p>
  <h5>Paged instance declarations</h5><p>${instances.length} explicit instances · page ${this.page+1}/${pages}. Selected instance is highlighted at fixed symbol size.</p>
  <button type="button" data-plan-action="previous" ${this.page===0?'disabled':''}>Previous declarations</button><button type="button" data-plan-action="next" ${this.page+1>=pages?'disabled':''}>Next declarations</button>
  <label>Explicit instance selection<select data-plan-selection><option value="">No selected instance</option>${instances.slice(this.page*PAGE,(this.page+1)*PAGE).map(row=>`<option value="${escape(row.id)}" ${row.id===this.selected?'selected':''}>${escape(row.id)}</option>`).join('')}</select></label>
  ${selected?`<details open><summary>Selected instance ${escape(selected.id)}</summary><pre class="code">${escape(JSON.stringify({...selected,allocations:selected.allocations.slice(this.allocationPage*PAGE,(this.allocationPage+1)*PAGE)},null,2))}</pre></details>`:''}
  ${this.occupantHtml(owner,selected)}
  <p>Selected allocation page ${this.allocationPage+1}/${allocationPages}</p><button type="button" data-plan-action="allocation-previous">Previous selected allocations</button><button type="button" data-plan-action="allocation-next">Next selected allocations</button><details><summary>Current page declarations</summary><pre class="code">${escape(JSON.stringify(instances.slice(this.page*PAGE,(this.page+1)*PAGE).map(row=>({id:row.id,buildingRef:row.buildingRef,capacityScenarioRef:row.capacityScenarioRef,transform:row.transform,allocationRows:row.allocations.length})),null,2))}</pre></details>
  <p>Source declaration page ${this.declarationPage+1}/${demandPages}</p><button type="button" data-plan-action="declarations-previous">Previous source declarations</button><button type="button" data-plan-action="declarations-next">Next source declarations</button><details><summary>Selected destination demand and distinct residual declarations</summary><pre class="code">${escape(JSON.stringify({sample:saved.plan.sample,destination:saved.plan.destination,civ:{residentAllocation:saved.plan.civ.residentAllocation,speciesCohort:{...saved.plan.civ.speciesCohort,assignments:pageRows(saved.plan.civ.speciesCohort.assignments)},upstreamResidualContext:{...saved.plan.civ.upstreamResidualContext,notLocated:pageRows(saved.plan.civ.upstreamResidualContext.notLocated)}},buildingUnallocated:pageRows(saved.plan.buildingUnallocated)},null,2))}</pre></details>
  <details><summary>Building source declaration list and assessment context · not reviewed</summary><p>${saved.plan.buildings.length} compact Building declarations; source artifacts not opened.</p><pre class="code">${escape(JSON.stringify({buildingSources:pageRows(saved.plan.buildings).map((row:any)=>({id:row.id,definition:row.definition})),assessmentContext:pageRows(saved.plan.assessmentContext)},null,2))}</pre></details>`:''}</section>`;
 }
 private occupantHtml(owner:AtlasPlanOwner|null,instance:AtlasSettlementPlan['instances'][number]|undefined):string{
  const saved=owner?.attachment,sources=saved?.occupantSources,report=sources?.inspection;
  const building=instance?saved?.plan.buildings.find((row:any)=>row.id===instance.buildingRef):null;
  const assigned=instance?.allocations.map(row=>building?.occupantProfiles.find((p:any)=>p.id===row.profilePinRef)).filter(Boolean)??[];
  const pretty=(value:unknown)=>`<pre class="code">${escape(JSON.stringify(value,null,2))}</pre>`;
  const rows=(value:any[],page:number)=>value.slice(page*PAGE,(page+1)*PAGE);
  const authored=report?.authoredBuilding,spaces=authored?.spaces??[],artifacts=authored?.artifacts??[];
  this.sourceSpacePage=Math.max(0,Math.min(this.sourceSpacePage,Math.max(0,Math.ceil(spaces.length/PAGE)-1)));this.sourceArtifactPage=Math.max(0,Math.min(this.sourceArtifactPage,Math.max(0,Math.ceil(artifacts.length/PAGE)-1)));
  return `<section aria-label="Selected original Building and Species source inspection"><h5>Selected original source inspection · separate from plan review</h5>
   <p>Explicitly select an instance and one assigned profile. Open its exact original Building JSON and Species direct-source artifact ZIP. This reopens current Civ and binding originals before resolving the selection. Plan-wide Building/Species states remain not-reviewed.</p>
   <label>Assigned profile pin<select data-plan-profile><option value="">No selected profile</option>${assigned.map((p:any)=>`<option value="${escape(p.id)}" ${p.id===this.profilePin?'selected':''}>${escape(p.id)} · ${escape(p.species.id)}@${p.species.revision}</option>`).join('')}</select></label>
   <label>Original complete Building JSON · at most 4 MiB<input data-plan-source="building" type="file" accept=".json,application/json" ${this.occupantBusy?'disabled':''}></label>
   <label>Original Species direct-source ZIP · reader limit 72 MiB; available shared 32 MiB registry applies first<input data-plan-source="species" type="file" accept=".zip,application/zip" ${this.occupantBusy?'disabled':''}></label>
   <p>Retained source bytes: Building ${sources?.buildingBytes?.length??0}; Species ZIP ${sources?.speciesSourceZipBytes?.length??0}. Complete files must fit the existing shared registry.</p>
   <button type="button" data-plan-action="inspect-occupant" ${!instance||!this.profilePin||!sources?.buildingBytes||!sources?.speciesSourceZipBytes||this.occupantBusy||this.busy?'disabled':''}>Recompute selected source inspection</button>
   <button type="button" data-plan-action="clear-occupant-sources">Detach selected-source originals and inspection</button>
   <p role="status">${this.occupantBusy?'Reopening selected original sources…':this.occupantError?escape(this.occupantError):report?'Selected original source context recomputed.':'No current selected-source inspection.'}</p>
   ${sources?.buildingBytes?'<button type="button" data-plan-action="download-building-source">Download original Building JSON</button>':''}${sources?.speciesSourceZipBytes?'<button type="button" data-plan-action="download-species-source">Download original Species source ZIP</button>':''}
   ${report?`<button type="button" data-plan-action="download-occupant-inspection">Download scoped inspection JSON</button>
    <p>Source bytes and exact joins only. Unknown requirements remain unknown. No physiological, capacity, rights, consent, geometry, safety, construction, residence, placement or simulation validity follows. Saved inspection JSON alone validates nothing. A supplied Building authored comparison can be reopened separately below.</p>
    <details open><summary>Exact selected source pins and recomputed receipt</summary>${pretty({plan:report.plan,binding:report.binding,instanceId:report.instanceId,selectedProfilePin:report.selectedProfilePin,building:report.building,speciesSourcePackage:report.speciesSourcePackage,speciesSourcePackageReview:report.speciesSourcePackageReview})}</details>
    <details open><summary>Species authored envelope and every requirement, including unknowns</summary>${pretty({designEnvelope:report.authoredSpecies.designEnvelope,requirements:report.authoredSpecies.requirements})}</details>
    <details><summary>Species profile provenance and evidence declarations</summary>${pretty(report.authoredSpecies.provenance)}</details>
    <details open><summary>Separate Civ allocation counts · no capacity validity</summary>${pretty({selectedAllocation:report.allocationDeclarations.selectedAllocation,instanceAllocationRows:report.allocationDeclarations.instanceAllocations.length,residents:report.allocationDeclarations.residentAllocation.residents,cohortBudget:report.allocationDeclarations.speciesCohort.budget,speciesUnassigned:report.allocationDeclarations.speciesCohort.speciesUnassigned})}<p>Complete unchanged residual declarations remain in the plan and inspection download.</p></details>
    <details open><summary>Exact Building selected alternative capacity scenario · declaration only</summary>${pretty(authored.selectedCapacityScenario)}</details>
    <p>Building spaces page ${this.sourceSpacePage+1}/${Math.max(1,Math.ceil(spaces.length/PAGE))}</p><button type="button" data-plan-action="source-space-previous">Previous spaces</button><button type="button" data-plan-action="source-space-next">Next spaces</button><details open><summary>Exact Building space declarations</summary>${pretty(rows(spaces,this.sourceSpacePage))}</details>
    <details><summary>Building provenance, license and consent declarations</summary>${pretty(authored.provenance)}</details>
    <p>Building artifact declaration page ${this.sourceArtifactPage+1}/${Math.max(1,Math.ceil(artifacts.length/PAGE))}</p><button type="button" data-plan-action="source-artifact-previous">Previous artifacts</button><button type="button" data-plan-action="source-artifact-next">Next artifacts</button><details><summary>Building artifact provenance, license and consent · bytes unresolved except selected profile</summary>${pretty(rows(artifacts,this.sourceArtifactPage))}</details>
    <details><summary>Building collision and environmental declarations</summary>${pretty({collision:authored.collision,environmentalZones:authored.environmentalZones})}</details>`:''}
   <h5>Supplied Building stationary-space comparison · authored static context only</h5>
   <p>This operating case has no Atlas time pin. It does not establish conditions at the Atlas sample. Reopen the exact original case and saved Building assessment against fresh current plan, Civ, Building and Species inputs. No overall habitability or pass verdict, simulation, capacity, residents, safety, geometry, physiology, rights, construction or placement claim follows.</p>
   <label>Explicit Building space ID<input data-plan-space value="${escape(this.selectedSpace)}" maxlength="128" placeholder="Select an ID from the inspected Building spaces"></label>
   <label>Original Building operating case JSON · at most 1 MiB<input data-plan-source="case" type="file" accept=".json,application/json" ${this.occupantBusy?'disabled':''}></label>
   <label>Original saved Building assessment JSON · at most 4 MiB<input data-plan-source="assessment" type="file" accept=".json,application/json" ${this.occupantBusy?'disabled':''}></label>
   <p>Retained original case bytes: ${sources?.operatingCaseBytes?.length??0}; saved assessment bytes: ${sources?.assessmentBytes?.length??0}. Each complete original is charged once to the same shared 32 MiB registry.</p>
   <button type="button" data-plan-action="compare-occupant" ${!instance||!this.profilePin||!this.selectedSpace||!sources?.buildingBytes||!sources?.speciesSourceZipBytes||!sources?.operatingCaseBytes||!sources?.assessmentBytes||this.occupantBusy||this.busy?'disabled':''}>Recompute and reopen supplied Building comparison</button>
   <button type="button" data-plan-action="clear-occupant-comparison">Detach case, saved assessment and comparison</button>
   ${sources?.operatingCaseBytes?'<button type="button" data-plan-action="download-operating-case">Download original operating case</button>':''}${sources?.assessmentBytes?'<button type="button" data-plan-action="download-building-assessment">Download original saved Building assessment</button>':''}
   ${sources?.comparison?`<div data-comparison-output><p role="status">Authored static comparison recomputed · ${sources.comparison.relation==='exact-existing-plan-context-reference'?'matches an existing exact plan assessmentContext reference':'separate, unattached context'}. Conditions at the Atlas sample remain unestablished.</p>
    <button type="button" data-plan-action="download-comparison-context">Download Atlas authored comparison context</button>
    <details open><summary>Exact context relation and original source pins</summary>${pretty({instanceId:sources.comparison.instanceId,profilePinId:sources.comparison.profilePinId,spaceId:sources.comparison.spaceId,temporalMeaning:sources.comparison.temporalMeaning,assessmentSource:sources.comparison.assessmentSource,operatingCaseSource:sources.comparison.operatingCaseSource,relation:sources.comparison.relation,matchingPlanReferences:sources.comparison.matchingPlanReferences})}</details>
    <details open><summary>Authored conditions, alignment and orientation</summary>${pretty(sources.comparison.assessment.authoredAlignment)}</details>
    <details open><summary>Every requirement comparison and reason · no aggregate verdict</summary>${pretty(sources.comparison.assessment.comparisons)}</details>
    <details><summary>Complete freshly recomputed authored assessment and unchanged false claims</summary>${pretty(sources.comparison.assessment)}</details></div>`:'<p>No current reopened Building comparison.</p>'}
   </section>`;
 }
 private publishSources(owner:AtlasPlanOwner,sources:OccupantSources|undefined,host:AtlasPlanHost):boolean{
  if(!owner.attachment)return false;const replacement={...owner.attachment,occupantSources:sources};if(!host.replace(owner,replacement))return false;
  // Source inspection never changes authored symbol visibility or plan review.
  if(this.show?.attachment===owner.attachment)this.show.attachment=replacement;return true;
 }
 private eligible(owner:AtlasPlanOwner|null):owner is AtlasPlanOwner{
  const saved=owner?.attachment;return !!owner&&!!saved&&!!saved.review&&!!saved.mapping&&saved.reviewContext===owner.contextKey&&saved.reviewedBinding===owner.bindingIdentity&&saved.reviewedAllocation===owner.allocationIdentity&&atlasSettlementPlanPresentationMatches(saved.mapping.presentation,saved.review,owner.binding,owner.context);
 }
 presentation(owner:AtlasPlanOwner|null):AtlasSettlementInstanceSymbols|null{
  const shown=this.show;
  if(!shown)return null;
  if(!this.root?.isConnected||!owner?.focused||!this.eligible(owner)||owner.identity!==shown.identity||owner.attachment!==shown.attachment||owner.attachment!.review!==shown.review||owner.attachment!.mapping!==shown.mapping||owner.contextKey!==shown.contextKey||owner.bindingIdentity!==shown.binding||owner.allocationIdentity!==shown.allocation){this.hide();return null;}
  const saved=owner.attachment!;
  return {token:shown.token,planSha256:saved.originalSha256,mappingSha256:saved.mapping!.originalSha256,bindingSha256:saved.review!.bindingOriginal.sha256,universeSeed:owner.context.universeSeed,bodyAddress:owner.context.bodyAddress,sampleNs:owner.context.dateNs,
   direction:owner.binding.point.direction,basis:saved.mapping!.presentation.mapping,instances:shown.instances,selectedInstanceId:this.selected||null};
 }
 bind(root:HTMLElement,host:AtlasPlanHost):void{
  this.root=root.querySelector<HTMLElement>('#civ-settlement-plan');if(!this.root)return;
  const action=(name:string,callback:()=>void)=>{const button=this.root!.querySelector<HTMLButtonElement>(`[data-plan-action="${name}"]`);if(button)button.onclick=()=>{if(host.current()&&this.root?.isConnected)callback();};};
  this.root.querySelectorAll<HTMLInputElement>('[data-plan-draft]').forEach(input=>{input.oninput=()=>{if(!host.current())return;this.retireInspection(host.getOwner()?.attachment);this.retire();this.draft[input.dataset.planDraft as keyof typeof this.draft]=input.value;};});
  this.root.querySelectorAll<HTMLInputElement>('[data-plan-file]').forEach(input=>{input.onchange=()=>{if(!host.current())return;const file=input.files?.[0]??null;input.value='';if(file)void this.work(input.dataset.planFile==='plan'?'plan':'mapping',file,host);};});
  this.root.querySelectorAll<HTMLInputElement>('[data-plan-source]').forEach(input=>{input.onchange=()=>{if(!host.current())return;const file=input.files?.[0]??null;input.value='';const kind=input.dataset.planSource as 'building'|'species'|'case'|'assessment';if(kind==='case'||kind==='assessment')this.retireComparison(host.getOwner()?.attachment);else{this.retireInspection(host.getOwner()?.attachment);this.selectedSpace='';}if(file)void this.occupantWork(kind,file,host);else host.refresh();};});
  const profile=this.root.querySelector<HTMLSelectElement>('[data-plan-profile]');if(profile)profile.onchange=()=>{if(!host.current())return;this.retireInspection(host.getOwner()?.attachment);this.profilePin=profile.value;this.selectedSpace='';this.sourceSpacePage=0;this.sourceArtifactPage=0;host.refresh();};
  const space=this.root.querySelector<HTMLInputElement>('[data-plan-space]');if(space)space.oninput=()=>{if(!host.current())return;this.retireComparison(host.getOwner()?.attachment);this.selectedSpace=space.value;const button=this.root?.querySelector<HTMLButtonElement>('[data-plan-action="compare-occupant"]');if(button){const sources=host.getOwner()?.attachment?.occupantSources;button.disabled=!this.selected||!this.profilePin||!this.selectedSpace||!sources?.buildingBytes||!sources?.speciesSourceZipBytes||!sources?.operatingCaseBytes||!sources?.assessmentBytes||this.busy;}this.root?.querySelector('[data-comparison-output]')?.remove();};
  action('inspect-occupant',()=>{void this.occupantWork('inspect',null,host);});
  action('compare-occupant',()=>{void this.occupantWork('compare',null,host);});
  action('clear-occupant-comparison',()=>{const owner=host.getOwner();this.retireComparison(owner?.attachment);const sources=owner?.attachment?.occupantSources;if(owner&&sources)this.publishSources(owner,{...sources,operatingCaseBytes:null,assessmentBytes:null,comparison:null},host);host.refresh();});
  action('clear-occupant-sources',()=>{const owner=host.getOwner();this.retireInspection(owner?.attachment);if(owner)this.publishSources(owner,undefined,host);host.refresh();});
  for(const part of ['space','artifact'] as const)for(const direction of ['previous','next'] as const)action(`source-${part}-${direction}`,()=>{const delta=direction==='previous'?-1:1;if(part==='space')this.sourceSpacePage=Math.max(0,this.sourceSpacePage+delta);else this.sourceArtifactPage=Math.max(0,this.sourceArtifactPage+delta);host.refresh();});
  action('review',()=>{void this.work('review',null,host);});action('author',()=>{void this.work('author',null,host);});
  action('clear',()=>{this.retire();const owner=host.getOwner();if(owner)host.replace(owner,null);host.refresh();});
  action('clear-mapping',()=>{const owner=host.getOwner();this.retire(owner?.attachment);if(owner?.attachment)host.replace(owner,{...owner.attachment,mapping:null,review:null,reviewContext:null});host.refresh();});
  action('show',()=>{const owner=host.getOwner();this.hide();if(this.eligible(owner)&&owner.focused){host.claimSymbols();this.show={token:String(++this.request),identity:owner.identity,attachment:owner.attachment!,review:owner.attachment!.review!,mapping:owner.attachment!.mapping!,instances:Object.freeze(owner.attachment!.plan.instances.map(row=>Object.freeze({id:row.id,translationM:Object.freeze([...row.transform.translationM]) as readonly [number,number,number],yawDegrees:row.transform.yawDegrees}))),contextKey:owner.contextKey,binding:owner.bindingIdentity,allocation:owner.allocationIdentity};}host.refresh();});
  action('hide',()=>{this.hide();host.refresh();});
  action('declarations-previous',()=>{this.declarationPage=Math.max(0,this.declarationPage-1);host.refresh();});action('declarations-next',()=>{this.declarationPage++;host.refresh();});
  action('allocation-previous',()=>{this.allocationPage=Math.max(0,this.allocationPage-1);host.refresh();});action('allocation-next',()=>{this.allocationPage++;host.refresh();});
  action('previous',()=>{this.page=Math.max(0,this.page-1);host.refresh();});action('next',()=>{this.page++;host.refresh();});
  const selection=this.root.querySelector<HTMLSelectElement>('[data-plan-selection]');if(selection)selection.onchange=()=>{if(host.current()){this.retireInspection(host.getOwner()?.attachment);this.selected=selection.value;this.profilePin='';this.selectedSpace='';this.allocationPage=0;host.refresh();}};
  for(const kind of ['building-source','species-source','occupant-inspection','operating-case','building-assessment','comparison-context'] as const)action(`download-${kind}`,()=>{const owner=host.getOwner(),sources=owner?.attachment?.occupantSources;if(!sources)return;
   const currentInspection=sources.inspection&&sources.contextKey===owner?.contextKey&&sources.binding===owner?.bindingIdentity&&sources.allocation===owner?.allocationIdentity&&sources.owner===owner?.identity&&sources.instanceId===this.selected&&sources.profilePinId===this.profilePin;
   const bytes=kind==='building-source'?sources.buildingBytes:kind==='species-source'?sources.speciesSourceZipBytes:kind==='operating-case'?sources.operatingCaseBytes:kind==='building-assessment'?sources.assessmentBytes:kind==='comparison-context'?currentInspection&&sources.comparison&&sources.spaceId===this.selectedSpace?new TextEncoder().encode(JSON.stringify(sources.comparison,null,2)+'\n'):null:currentInspection?new TextEncoder().encode(JSON.stringify(sources.inspection,null,2)+'\n'):null;if(!bytes)return;
   const filenames={'building-source':'original-building-definition.json','species-source':'original-species-direct-source.zip','occupant-inspection':'atlas-selected-occupant-source-inspection.json','operating-case':'original-building-operating-case.json','building-assessment':'original-building-occupant-assessment.json','comparison-context':'atlas-authored-occupant-comparison-context.json'};
   const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:kind==='species-source'?'application/zip':'application/json'})),a=document.createElement('a');a.href=url;a.download=filenames[kind];try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}});
  for(const kind of ['plan','mapping'] as const)action(`download-${kind}`,()=>{const saved=host.getOwner()?.attachment,bytes=kind==='plan'?saved?.originalBytes:saved?.mapping?.originalBytes;if(!bytes)return;const url=URL.createObjectURL(new Blob([bytes.slice().buffer],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=kind==='plan'?'original-settlement-plan.json':'original-atlas-settlement-plan-presentation.json';try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),0);}});
 }
 private async occupantWork(kind:'building'|'species'|'case'|'assessment'|'inspect'|'compare',file:File|null,host:AtlasPlanHost):Promise<void>{
  const owner=host.getOwner();if(kind==='case'||kind==='assessment')this.retireComparison(owner?.attachment);else this.retireInspection(owner?.attachment);if(!owner?.attachment)return;const retained=owner.attachment,request=this.occupantRequest,instanceId=this.selected,profilePinId=this.profilePin,spaceId=this.selectedSpace;
  const current=()=>{const latest=host.getOwner();return request===this.occupantRequest&&host.current()&&!!this.root?.isConnected&&latest?.identity===owner.identity&&latest.attachment===retained&&latest.bindingIdentity===owner.bindingIdentity&&latest.allocationIdentity===owner.allocationIdentity&&latest.contextKey===owner.contextKey&&this.selected===instanceId&&this.profilePin===profilePinId&&this.selectedSpace===spaceId;};
  this.occupantBusy=true;host.refresh();try{
   const old=retained.occupantSources,sources:OccupantSources={buildingBytes:null,speciesSourceZipBytes:null,operatingCaseBytes:null,assessmentBytes:null,inspection:null,contextKey:null,binding:null,allocation:null,owner:null,...old,comparison:null,instanceId,profilePinId,spaceId};
   if(kind!=='inspect'&&kind!=='compare'){
    const sourceKey=({building:'buildingBytes',species:'speciesSourceZipBytes',case:'operatingCaseBytes',assessment:'assessmentBytes'} as const)[kind];
    const max=({building:ATLAS_PLAN_OCCUPANT_LIMITS.building,species:ATLAS_PLAN_OCCUPANT_LIMITS.zip,case:ATLAS_OCCUPANT_ASSESSMENT_LIMITS.operatingCase,assessment:ATLAS_OCCUPANT_ASSESSMENT_LIMITS.assessment})[kind];if(!file||file.size<1||file.size>max)throw new Error('Selected original source is empty or exceeds its reader limit.');
    const replacing=sources[sourceKey]?.length??0;
    if(!host.canReplace(owner,retainedPlanBytes(retained)-replacing+file.size))throw new Error('Complete original file exceeds available shared 32 MiB registry; rejected before reading.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new Error('Original source file size changed.');sources[sourceKey]=bytes;
   }else{
    if(!sources.buildingBytes||!sources.speciesSourceZipBytes)throw new Error('Both complete original source files are required.');
    const input={planBytes:retained.originalBytes,planContext:{bindingBytes:owner.bindingBytes,allocationBytes:owner.allocationBytes,bindingContext:owner.context,isCurrent:current},instanceId,profilePinId,buildingBytes:sources.buildingBytes,speciesSourceZipBytes:sources.speciesSourceZipBytes,isCurrent:current};
    if(kind==='compare'){
     if(!sources.operatingCaseBytes||!sources.assessmentBytes||!spaceId)throw new Error('Explicit space, original operating case and saved Building assessment are required.');
     const result=await reviewAtlasSettlementPlanOccupantAssessment({...input,spaceId,operatingCaseBytes:sources.operatingCaseBytes,assessmentBytes:sources.assessmentBytes});if(!current())return;sources.inspection=result.inspection;sources.comparison=result.comparison;
    }else{const result=await reviewAtlasSettlementPlanOccupantContext(input);if(!current())return;sources.inspection=result.report;}
    sources.contextKey=owner.contextKey;sources.binding=owner.bindingIdentity;sources.allocation=owner.allocationIdentity;sources.owner=owner.identity;
   }
   if(!current())return;const total=retainedPlanBytes({...retained,occupantSources:sources});
   if(!host.canReplace(owner,total)||!this.publishSources(owner,sources,host))throw new Error('Registry rejected entire selected-source replacement before publication.');
  }catch(problem){if(current())this.occupantError=problem instanceof Error?problem.message:String(problem);}
  finally{if(request===this.occupantRequest){this.occupantBusy=false;host.refresh();}}
 }
 private async work(kind:'plan'|'mapping'|'review'|'author',file:File|null,host:AtlasPlanHost):Promise<void>{
  const owner=host.getOwner();this.retire(owner?.attachment);const request=this.request;if(!owner)return;const retained=owner.attachment;
  const current=()=>{const latest=host.getOwner();return request===this.request&&host.current()&&!!this.root?.isConnected&&latest?.identity===owner.identity&&latest.attachment===retained&&latest.bindingIdentity===owner.bindingIdentity&&latest.allocationIdentity===owner.allocationIdentity&&latest.contextKey===owner.contextKey;};
  this.busy=true;host.refresh();
  try{
   if(kind==='plan'){
    if(!file||file.size<1||file.size>16777216)throw new Error('Plan must contain 1 byte..16 MiB.');if(!host.canReplace(owner,file.size))throw new Error('Whole attachment exceeds the existing shared 32 MiB source registry; nothing accepted.');
    const originalBytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(originalBytes.length!==file.size)throw new Error('Plan file size changed.');const plan=decodeAtlasSettlementPlanBytes(originalBytes),originalSha256=await atlasSettlementSha256(originalBytes);if(!current())return;
    if(!host.replace(owner,{originalBytes,originalSha256,plan,mapping:null,review:null,reviewContext:null,reviewedBinding:null,reviewedAllocation:null}))throw new Error('Registry source budget rejected entire attachment.');this.page=0;this.selected='';this.profilePin='';this.selectedSpace='';
   }else if(kind==='mapping'){
    if(!retained||!file||file.size<1||file.size>65536)throw new Error('Mapping requires a retained plan and 1 byte..64 KiB.');if(!host.canReplace(owner,retainedPlanBytes(retained)-(retained.mapping?.originalBytes.length??0)+file.size))throw new Error('Mapping exceeds the existing shared source registry.');
    const bytes=new Uint8Array(await file.arrayBuffer());if(!current())return;if(bytes.length!==file.size)throw new Error('Mapping file size changed.');const mapping=await decodeAtlasSettlementPlanPresentation(bytes);if(!current())return;
    if(!host.replace(owner,{...retained,mapping,review:null,reviewContext:null,reviewedBinding:null,reviewedAllocation:null}))throw new Error('Registry rejected whole mapping.');
   }else{
    if(!retained)throw new Error('Attach an original plan first.');
    const review=await reviewAtlasSettlementPlan(retained.originalBytes,{bindingBytes:owner.bindingBytes,allocationBytes:owner.allocationBytes,bindingContext:owner.context,isCurrent:current});if(!current())return;
    let mapping=retained.mapping;
    if(kind==='author'){
     const axis=(value:string):[number,number,number]=>{const parts=value.split(',');if(parts.length!==3||parts.some(part=>!part.trim()))throw new Error('Enter every authored axis component explicitly.');const numbers=parts.map(Number);if(numbers.some(n=>!Number.isFinite(n)||Object.is(n,-0)))throw new Error('Finite axis values without negative zero required.');return numbers as [number,number,number];};
     if(!/^[1-9][0-9]*(?![\s\S])/.test(this.draft.revision)||!Number.isSafeInteger(Number(this.draft.revision)))throw new Error('Explicit positive safe presentation revision required.');
     const value=createAtlasSettlementPlanPresentation(this.draft.id,Number(this.draft.revision),{kind:'reference-sphere-local-metres-1',xAxisBodyFixed:axis(this.draft.x),yAxisBodyFixed:axis(this.draft.y),zAxisBodyFixed:axis(this.draft.z)},review,owner.context);
     const bytes=new TextEncoder().encode(atlasSettlementCanonicalJson(value)+'\n');if(!host.canReplace(owner,retainedPlanBytes(retained)-(retained.mapping?.originalBytes.length??0)+bytes.length))throw new Error('Authored mapping exceeds shared source registry.');mapping=await decodeAtlasSettlementPlanPresentation(bytes);if(!current())return;
    }
    if(mapping&&!atlasSettlementPlanPresentationMatches(mapping.presentation,review,owner.binding,owner.context))throw new Error('Mapping original source pins, current context, or authored +Y direction do not match.');
    if(!host.replace(owner,{originalBytes:review.originalBytes,originalSha256:review.originalSha256,plan:review.plan,mapping,review,reviewContext:owner.contextKey,reviewedBinding:owner.bindingIdentity,reviewedAllocation:owner.allocationIdentity,occupantSources:retained.occupantSources}))throw new Error('Registry rejected whole reviewed attachment.');
   }
  }catch(problem){if(current())this.error=problem instanceof Error?problem.message:String(problem);}
  finally{const latest=host.getOwner();if(request===this.request&&latest?.identity===owner.identity&&latest.contextKey===owner.contextKey){this.busy=false;host.refresh();}}
 }
}


