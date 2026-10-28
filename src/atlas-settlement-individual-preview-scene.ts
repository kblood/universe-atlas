/** Main-scene owner for one explicit illustration or staged named group. */
import {Box3,Group,Sphere,Vector3} from 'three';
import type {PlanetRenderer} from './planet-renderer.ts';
import {readBiologicalPackage} from './species-biological-package.ts';
import {atlasSettlementSha256,atlasSettlementCanonicalJson} from './atlas-settlement-binding-json.ts';
import {preflightSpecimenGlb,SPECIMEN_GLB_LIMITS} from './species-glb-preflight.ts';
import {SpeciesGlbObjectLoader,type SpeciesGlbObject} from './species-glb-object.ts';
import {mountAtlasSettlementIndividualPreview,mountAtlasSpeciesPlanetPresentation,type AtlasIndividualPreviewMount} from './atlas-settlement-individual-preview-renderer.ts';
import type {AtlasSettlementIndividualPreviewPresentation} from './atlas-settlement-individual-preview-panel.ts';
import type {AtlasAnnualPreviewPresentation} from './atlas-settlement-annual-plan-panel.ts';
import {reviewAtlasAnnualAppendPresentation} from './atlas-settlement-annual-append-presentation.ts';
import {reviewAtlasAnnualSettlementBuildingVisual} from './atlas-settlement-building-visual.ts';
import {mountAtlasAnnualBuildingVisual} from './atlas-settlement-building-visual-renderer.ts';
import type {AtlasAnnualBuildingVisualPresentation} from './atlas-settlement-annual-plan-panel.ts';
import type {AtlasAnnualNamedPreviewPresentation} from './atlas-settlement-annual-individual-preview-panel.ts';
import {reviewSpeciesPlanetPresentationMapping,type SpeciesPlanetPresentationMapping} from './species-planet-presentation-mapping.ts';
import type {SpeciesPlanetPresentationSceneRequest} from './species-planet-presentation-panel.ts';
import {reviewAnnualSpeciesEvolutionPlanetPresentation,type AnnualSpeciesEvolutionPlanetPresentation} from './annual-species-evolution-planet-presentation.ts';
import type {AnnualEvolutionPlanetSceneRequest} from './annual-species-evolution-visual-panel.ts';
import {reviewAnnualSpeciesLineagePlanetPresentation,type AnnualSpeciesLineagePlanetPresentation} from './annual-species-lineage-planet-presentation.ts';
import type {AnnualLineagePlanetSceneRequest} from './annual-species-lineage-context-panel.ts';
type AuthoredPreviewPresentation=AtlasSettlementIndividualPreviewPresentation|AtlasAnnualPreviewPresentation|AtlasAnnualNamedPreviewPresentation|AtlasAnnualBuildingVisualPresentation;
type ScenePresentation=AuthoredPreviewPresentation|SpeciesPlanetPresentationSceneRequest|AnnualEvolutionPlanetSceneRequest|AnnualLineagePlanetSceneRequest;
type PreviewReview=AuthoredPreviewPresentation['review'];
type NonBuildingPreviewReview=Exclude<PreviewReview,import('./atlas-settlement-building-visual.ts').AtlasSettlementBuildingVisualReview>;
type PlanetMapping=Pick<SpeciesPlanetPresentationMapping,'selection'|'anchor'>|Pick<AnnualSpeciesEvolutionPlanetPresentation,'selection'|'anchor'>|Pick<AnnualSpeciesLineagePlanetPresentation,'selection'|'anchor'>;
type PreparedPreviewMember={review:PreviewReview|SpeciesPlanetPresentationMapping|AnnualSpeciesEvolutionPlanetPresentation|AnnualSpeciesLineagePlanetPresentation;representation:any;bytes:Uint8Array;estimate:number};
const members=(presentation:ScenePresentation):readonly (PreviewReview|SpeciesPlanetPresentationMapping|AnnualSpeciesEvolutionPlanetPresentation|AnnualSpeciesLineagePlanetPresentation)[]=>'kind' in presentation&&presentation.kind==='species-planet-presentation'?[presentation.mapping]:
  'kind' in presentation&&(presentation.kind==='annual-species-evolution-planet'||presentation.kind==='annual-species-lineage-planet')?[presentation.mapping]:
  'reviews' in presentation&&presentation.reviews?presentation.reviews:[presentation.review];

/** One preview at a time. The estimate is reserved from terrain before texture
 * decoding or GLTF parsing. A stale async load retains its lease until settled. */
export class AtlasSettlementIndividualPreviewScene {
  private loaders:SpeciesGlbObjectLoader[]=[];
  private generation=0;
  private token:string|null=null;
  private renderer:PlanetRenderer|null=null;
  private mount:AtlasIndividualPreviewMount|null=null;
  private load:Promise<unknown>|null=null;
  private releasePending:Promise<void>=Promise.resolve();
  private ready:{members:PreparedPreviewMember[];estimate:number}|null=null;
  private state:'preparing'|'waiting'|'loading'|'shown'|'rejected'|null=null;

  constructor(private readonly report:(token:string,status:'loading'|'shown'|'rejected',message?:string)=>void){}

  /** Status observers only update detached UI. A callback failure must not
   * leave a loaded scene mounted under a rejected state or retain its lease. */
  private publish(token:string,status:'loading'|'shown'|'rejected',message?:string):void {
    try{this.report(token,status,message);}
    catch(error){console.error('Atlas individual preview status observer failed.',error);}
  }

  /** Never reuse mount-time world bounds: the body can have rebased or changed
   * render units since attachment. This reads geometry without moving it. */
  focusFrame(presentation:ScenePresentation,target:PlanetRenderer|null):{bounds:Sphere;up:Vector3;forward:Vector3}|null {
    if(!target||this.state!=='shown'||!this.mount||this.mount.root.parent!==target.group||
      !this.live(presentation,target,this.generation))return null;
    target.group.updateWorldMatrix(true,true);
    const box=new Box3().setFromObject(this.mount.root),bounds=box.getBoundingSphere(new Sphere());
    if(box.isEmpty()||!Number.isFinite(bounds.radius)||bounds.radius<=0||!bounds.center.toArray().every(Number.isFinite))return null;
    const basis='kind' in presentation&&presentation.kind==='species-planet-presentation'?presentation.mapping.anchor.basis:
      'kind' in presentation&&presentation.kind==='annual-species-evolution-planet'?presentation.mapping.anchor.basis:
      'kind' in presentation&&presentation.kind==='annual-species-lineage-planet'?presentation.mapping.anchor.basis:
      'selectedScene' in presentation.review?presentation.review.mapping:presentation.review.bodyFixedBasis;
    const up=new Vector3(...basis.yAxisBodyFixed).transformDirection(target.group.matrixWorld);
    const forward=new Vector3(...basis.zAxisBodyFixed).transformDirection(target.group.matrixWorld);
    return {bounds,up,forward};
  }

  update(presentation:ScenePresentation|null,target:PlanetRenderer|null):void {
    if(!presentation||!target||!target.group.parent||!target.group.visible||!presentation.isCurrent()){
      this.clear();return;
    }
    if(this.token!==presentation.token||this.renderer!==target){
      this.clear();const generation=++this.generation;
      this.token=presentation.token;this.renderer=target;this.state='preparing';
      this.publish(presentation.token,'loading','Checking the original package and estimating the scene reservation.');
      void this.prepare(presentation,target,generation);
      return;
    }
    if(!presentation.isCurrent()) {this.clear();return;}
    if(this.state==='waiting'&&this.ready&&target.canLoadIndividualPreview())void this.loadAndMount(presentation,target,this.generation);
  }

  clear():void {
    const renderer=this.renderer,mount=this.mount,pending=this.load;
    ++this.generation;this.token=null;this.renderer=null;this.ready=null;this.state=null;this.mount=null;this.load=null;
    mount?.dispose();for(const loader of this.loaders)loader.dispose();this.loaders=[];
    if(renderer){
      if(pending){
        this.releasePending=this.releasePending.catch(()=>{}).then(()=>pending.catch(()=>{})).then(()=>renderer.reserveIndividualPreview(0));
      }else renderer.reserveIndividualPreview(0);
    }
  }

  private live(presentation:ScenePresentation,target:PlanetRenderer,generation:number):boolean {
    // The observation host intentionally returns a fresh lightweight wrapper
    // on each render-loop poll. The explicit Show token and live owner check,
    // rather than wrapper object identity, define continuity.
    return generation===this.generation&&this.token===presentation.token&&this.renderer===target&&presentation.isCurrent()&&
      !!target.group.parent&&target.group.visible;
  }

  private async prepare(presentation:ScenePresentation,target:PlanetRenderer,generation:number):Promise<void> {
    try{
      await this.releasePending;
      if(!this.live(presentation,target,generation))return;
      if('kind' in presentation&&presentation.kind==='annual-building-visual'){
        const fresh=await reviewAtlasAnnualSettlementBuildingVisual(presentation.input);if(!this.live(presentation,target,generation))return;
        const estimateProfile=preflightSpecimenGlb(fresh.geometryBytes,fresh.selectedScene.index),estimate=estimateProfile.estimatedPreviewBytes;
        if(estimateProfile.sceneIndex!==fresh.selectedScene.index||estimateProfile.sceneCount!==fresh.selectedScene.count||!Number.isSafeInteger(estimate)||estimate<=0||estimate>SPECIMEN_GLB_LIMITS.runtimePreviewBytes)
          throw new RangeError(`The selected Building GLB scene exceeds Atlas's complete-file 16 MiB preview estimate or scene profile.`);
        const representation={coordinates:{metersPerUnit:1,handedness:'right',up:'+Y',forward:'+Z'}};
        target.reserveIndividualPreview(estimate);if(!this.live(presentation,target,generation)){target.reserveIndividualPreview(0);return;}
        this.ready={members:[{review:fresh,representation,bytes:fresh.geometryBytes,estimate}],estimate};this.state='waiting';
        this.publish(presentation.token,'loading','Waiting for terrain memory to fit the selected Building scene.');return;
      }
      if('kind' in presentation&&presentation.kind==='species-planet-presentation'){
        const mapping=await reviewSpeciesPlanetPresentationMapping(presentation.mapping,presentation.packet,presentation.context);
        if(!this.live(presentation,target,generation))return;
        const packet=presentation.packet,archive=await readBiologicalPackage(
          new Blob([packet.biological.originalBytes.slice().buffer as ArrayBuffer]),new Set([packet.biological.bundleSha256]));
        if(!this.live(presentation,target,generation))return;
        if(archive.byteLength!==packet.biological.byteLength||archive.archiveSha256!==packet.biological.archiveSha256||archive.bundleSha256!==packet.biological.bundleSha256)
          throw new TypeError('Fresh Species biological ZIP, bundle or archive digest differs from the reviewed source.');
        const bytes=archive.entries.get(mapping.selection.glb.path),pin=mapping.selection.glb;
        if(!bytes||bytes.length!==pin.byteLength||await atlasSettlementSha256(bytes)!==pin.sha256)
          throw new TypeError('Fresh Species GLB bytes differ from the Atlas mapping path, length or SHA-256.');
        if(!this.live(presentation,target,generation))return;
        const representation=packet.candidate?.representation;
        if(!representation)throw new TypeError('A reviewed GLB representation is required for planet display.');
        const profile=preflightSpecimenGlb(bytes),estimate=profile.estimatedPreviewBytes;
        if(!Number.isSafeInteger(estimate)||estimate<=0||estimate>SPECIMEN_GLB_LIMITS.runtimePreviewBytes)
          throw new RangeError('The selected Species GLB exceeds Atlas\'s complete-file 16 MiB preview reservation.');
        target.reserveIndividualPreview(estimate);if(!this.live(presentation,target,generation)){target.reserveIndividualPreview(0);return;}
        this.ready={members:[{review:mapping,representation,bytes,estimate}],estimate};this.state='waiting';
        this.publish(presentation.token,'loading','Waiting for terrain memory to fit the explicitly mapped Species illustration.');return;
      }
      if('kind' in presentation&&presentation.kind==='annual-species-evolution-planet'){
        const fresh=await reviewAnnualSpeciesEvolutionPlanetPresentation(presentation.mapping,{sidecar:presentation.sidecar,biologicalZip:presentation.biologicalZip,
          owner:presentation.owner, current:presentation.isCurrent});
        if(!this.live(presentation,target,generation))return;
        const estimateProfile=preflightSpecimenGlb(fresh.candidate.bytes),estimate=estimateProfile.estimatedPreviewBytes;
        if(!Number.isSafeInteger(estimate)||estimate<=0||estimate>SPECIMEN_GLB_LIMITS.runtimePreviewBytes)throw new RangeError('The selected evolution GLB exceeds Atlas\'s complete-file 16 MiB preview reservation.');
        target.reserveIndividualPreview(estimate);if(!this.live(presentation,target,generation)){target.reserveIndividualPreview(0);return;}
        this.ready={members:[{review:fresh.mapping,representation:fresh.candidate.representation,bytes:fresh.candidate.bytes,estimate}],estimate};this.state='waiting';
        this.publish(presentation.token,'loading','Waiting for terrain memory to fit the explicitly mapped event representation.');return;
      }
      if('kind' in presentation&&presentation.kind==='annual-species-lineage-planet'){
        const fresh=await reviewAnnualSpeciesLineagePlanetPresentation(presentation.mapping,{annual:presentation.annual,context:presentation.context,baseZipBytes:presentation.baseZipBytes,
          extensionZipBytes:presentation.extensionZipBytes,eventBytes:presentation.eventBytes,dateNs:presentation.dateNs,current:presentation.isCurrent});
        if(!this.live(presentation,target,generation))return;
        const estimateProfile=preflightSpecimenGlb(fresh.candidate.bytes),estimate=estimateProfile.estimatedPreviewBytes;
        if(!Number.isSafeInteger(estimate)||estimate<=0||estimate>SPECIMEN_GLB_LIMITS.runtimePreviewBytes)throw new RangeError('The selected lineage descendant GLB exceeds Atlas\'s complete-file 16 MiB preview reservation.');
        target.reserveIndividualPreview(estimate);if(!this.live(presentation,target,generation)){target.reserveIndividualPreview(0);return;}
        this.ready={members:[{review:fresh.mapping,representation:fresh.candidate.representation,bytes:fresh.candidate.bytes,estimate}],estimate};this.state='waiting';
        this.publish(presentation.token,'loading','Waiting for terrain memory to fit the exact lineage descendant GLB.');return;
      }
      let reviews=members(presentation) as readonly NonBuildingPreviewReview[];
      if(reviews.length<1||reviews.length>4||('reviews' in presentation&&presentation.reviews&&(reviews.length<2||reviews[0]!==presentation.review)))throw new TypeError('A staged group needs two to four exact named individuals with its first review retained.');
      if(reviews.length>1){
        const shared=(review:NonBuildingPreviewReview)=>{const {glb:_,...sources}=review.proposal.sources;return atlasSettlementCanonicalJson({sources,context:review.proposal.context,mapping:'mapping' in review.proposal?review.proposal.mapping:null});};
        if(reviews.some(review=>!('kind' in review)||review.kind!=='annual-named-individual')||new Set(reviews.map(review=>review.individual?.id)).size!==reviews.length||reviews.some(review=>shared(review)!==shared(reviews[0]!)))throw new TypeError('Group members need unique named identities and exact shared original pins, context and body mapping.');
      }
      let archive:Awaited<ReturnType<typeof readBiologicalPackage>>;
      if('appendSources' in presentation&&presentation.review.kind==='annual-plan-appended-illustration'){
        if(!presentation.appendSources)throw new TypeError('The appended annual preview requires both exact source ZIPs.');
        const fresh=await reviewAtlasAnnualAppendPresentation(presentation.review.proposal,presentation.appendSources,presentation.isCurrent);
        if(!this.live(presentation,target,generation))return;
        archive=fresh.appendReview.appearance;reviews=[fresh];
      }else if('biologicalPackageBytes' in presentation){
        const biologicalPackageBytes='biologicalPackageBytes' in presentation?presentation.biologicalPackageBytes:undefined;
        if(!biologicalPackageBytes)throw new TypeError('The annual preview requires its exact original biological ZIP.');
        const proposal:any=presentation.review.proposal;
        archive=await readBiologicalPackage(new Blob([biologicalPackageBytes.slice().buffer as ArrayBuffer]),new Set([proposal.sources.speciesBundle.sha256]));
        if(!this.live(presentation,target,generation))return;
        if(archive.byteLength!==proposal.sources.biologicalPackage.byteLength||archive.archiveSha256!==proposal.sources.biologicalPackage.sha256||archive.bundleSha256!==proposal.sources.speciesBundle.sha256)
          throw new TypeError('The fresh biological ZIP, bundle or archive digest differs from the reviewed original.');
      }else throw new TypeError('The active preview does not contain its required exact source ZIP.');
      const candidates:PreparedPreviewMember[]=[];let estimate=0;
      // One archive reopening and all digest/preflight work finish before any
      // image decode or GLTF parse. Each eventual object has its own loader.
      for(const review of reviews){
        const bytes=archive.entries.get(review.glbPath),pin=review.proposal.sources.glb;
        if(!bytes||bytes.length!==pin.byteLength||await atlasSettlementSha256(bytes)!==pin.sha256)throw new TypeError('A selected GLB artifact no longer matches its reviewed path, length and SHA-256.');
        if(!this.live(presentation,target,generation))return;
        const profile=preflightSpecimenGlb(bytes),memberEstimate=profile.estimatedPreviewBytes;
        if(!Number.isSafeInteger(memberEstimate)||memberEstimate<=0)throw new RangeError('Invalid individual scene estimate.');
        estimate+=memberEstimate;candidates.push({review,representation:review.representation,bytes,estimate:memberEstimate});
      }
      if(!Number.isSafeInteger(estimate)||estimate>SPECIMEN_GLB_LIMITS.runtimePreviewBytes)
        throw new RangeError(`The selected illustrations need an estimated ${(estimate/1048576).toFixed(1)} MiB scene reservation; Atlas allows 16 MiB in total.`);
      target.reserveIndividualPreview(estimate);
      if(!this.live(presentation,target,generation)){target.reserveIndividualPreview(0);return;}
      this.ready={members:candidates,estimate};this.state='waiting';
      this.publish(presentation.token,'loading','Waiting for terrain memory to fit the complete illustration reservation.');
    }catch(error){
      if(this.live(presentation,target,generation)){
        // Release any lease acquired before a later preparation failure. A
        // rejected preview must not keep terrain admission reduced until clear.
        target.reserveIndividualPreview(0);this.ready=null;
        this.state='rejected';this.publish(presentation.token,'rejected',error instanceof Error?error.message:String(error));
      }
    }
  }

  private async loadAndMount(presentation:ScenePresentation,target:PlanetRenderer,generation:number):Promise<void> {
    const candidate=this.ready;if(!candidate||this.state!=='waiting'||!this.live(presentation,target,generation))return;
    const buildingVisual='kind' in presentation&&presentation.kind==='annual-building-visual',speciesVisual='kind' in presentation&&(presentation.kind==='species-planet-presentation'||presentation.kind==='annual-species-evolution-planet'||presentation.kind==='annual-species-lineage-planet');
    this.state='loading';this.publish(presentation.token,'loading',buildingVisual?'Loading the pinned Building GLB scene under the complete-file preview profile.':speciesVisual?'Loading the freshly pinned Species GLB under the complete-file preview profile.':'Loading the pinned static GLBs serially.');
    const loaders=candidate.members.map(()=>new SpeciesGlbObjectLoader());this.loaders=loaders;
    const objects:SpeciesGlbObject[]=[];
    const operation=(async()=>{for(let index=0;index<candidate.members.length;index++){
      if(!this.live(presentation,target,generation))return false;
      const member=candidate.members[index]!,sceneIndex='selectedScene' in member.review?member.review.selectedScene.index:undefined,
        object=await loaders[index]!.load({representation:member.representation,bytes:member.bytes},()=>this.live(presentation,target,generation),sceneIndex);
      if(!object)return false;objects.push(object);
      if(!this.live(presentation,target,generation))return false;
      if(object.profile.estimatedPreviewBytes!==member.estimate)throw new TypeError('Loaded GLB resource profile differs from its reserved estimate.');
    }return true;})();
    this.load=operation;
    try{
      if(!await operation||!this.live(presentation,target,generation))return;
      const root=new Group();root.name=speciesVisual?'Selected Atlas Species planet illustration':buildingVisual?'Selected annual Building scene proposal':candidate.members.length>1?'Selected named illustrations · memory only':'Selected individual illustration';
      const mounted:AtlasIndividualPreviewMount[]=[];target.group.add(root);
      let disposed=false;
      const dispose=()=>{if(disposed)return;disposed=true;root.removeFromParent();for(const mount of mounted)mount.dispose();for(const object of objects)object.dispose();};
      let mount:AtlasIndividualPreviewMount;
      try{
        for(let index=0;index<candidate.members.length;index++){const member=candidate.members[index]!;mounted.push(speciesVisual?
          mountAtlasSpeciesPlanetPresentation(member.review as PlanetMapping,objects[index]!,{group:root,radiusM:target.body.radiusM}):
          'selectedScene' in member.review?mountAtlasAnnualBuildingVisual(member.review,objects[index]!,{group:root,radiusM:target.body.radiusM}):
          mountAtlasSettlementIndividualPreview(member.review as NonBuildingPreviewReview,objects[index]!,{group:root,radiusM:target.body.radiusM}));}
        const bounds=new Box3();for(const member of mounted)bounds.union(member.bodyLocalBounds);
        mount={root,bodyLocalBounds:bounds,dispose};
      }catch(error){dispose();throw error;}
      if(!this.live(presentation,target,generation)){mount.dispose();return;}
      this.mount=mount;this.ready=null;this.state='shown';this.publish(presentation.token,'shown',buildingVisual?'Selected annual plan Building scene attached at the authored body mapping and plan/binding transforms. No construction, occupancy, collision, suitability or rights claim is made.':speciesVisual?('kind' in presentation&&presentation.kind==='annual-species-lineage-planet'?'Selected descendant GLB attached at its exact lineage event and Atlas-authored body-fixed mapping. No occurrence, population, inheritance, causation, residency or simulation claim is made.':'kind' in presentation&&presentation.kind==='annual-species-evolution-planet'?'Selected source or descendant GLB attached at its exact annual evolution event and authored body-fixed mapping. No occurrence, population, inheritance, causation, residency or simulation claim is made.':'Selected Species GLB attached at the exact Atlas-authored body-fixed display mapping. No occurrence, population, residency, terrain-contact or simulation claim is made.'):`${candidate.members.length} selected static illustration(s) attached to the current planet. No settlement, population, residency or simulation claim is made.`);
    }catch(error){
      for(const loader of loaders)loader.dispose();
      this.ready=null;
      if(this.live(presentation,target,generation)){this.state='rejected';this.publish(presentation.token,'rejected',error instanceof Error?error.message:String(error));}
    }finally{
      if(this.load===operation)this.load=null;
      if(generation!==this.generation||!this.mount){
        for(const loader of loaders)loader.dispose();for(const object of objects)object.dispose();
        if(this.renderer===target)target.reserveIndividualPreview(0);
      }
    }
  }
}
