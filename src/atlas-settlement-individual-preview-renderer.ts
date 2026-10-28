/** One explicitly authored metre-scale visual attached to an Atlas body frame.
 * It performs no terrain query, collision, simulation, selection or inference. */
import {Box3,Group,Matrix4,Vector3,type Object3D} from 'three';
import type {AtlasSettlementIndividualPreviewReview} from './atlas-settlement-individual-preview.ts';
import type {AtlasAnnualPresentationReview} from './atlas-settlement-annual-presentation.ts';
import type {AtlasAnnualAppendPresentationReview} from './atlas-settlement-annual-append-presentation.ts';
import type {AtlasAnnualIndividualSceneReview} from './atlas-settlement-annual-individual-preview.ts';
import type {SpeciesGlbObject} from './species-glb-object.ts';
import type {SpeciesPlanetPresentationMapping} from './species-planet-presentation-mapping.ts';
import type {AnnualSpeciesEvolutionPlanetPresentation} from './annual-species-evolution-planet-presentation.ts';
import type {AnnualSpeciesLineagePlanetPresentation} from './annual-species-lineage-planet-presentation.ts';

export type AtlasIndividualPreviewFrame=Readonly<{group:Object3D;radiusM:number}>;
export type AtlasIndividualPreviewMount=Readonly<{root:Group;bodyLocalBounds:Box3;dispose:()=>void}>;

const finite=(values:readonly number[])=>values.every(Number.isFinite);

/**
 * On success, transfers ownership of one already reviewed GLB object to this
 * mount. Validation failures before body attachment leave ownership with caller.
 *
 * The body-local root follows PlanetRenderer transforms and rebasing. Its
 * hierarchy applies: body mapping, existing instance translation/yaw, authored
 * individual translation/yaw, then the metres-scaled GLB whose origin is
 * preserved by SpeciesGlbObjectLoader.
 */
export function mountAtlasSettlementIndividualPreview(
  review:AtlasSettlementIndividualPreviewReview|AtlasAnnualPresentationReview|AtlasAnnualAppendPresentationReview|AtlasAnnualIndividualSceneReview,
  object:SpeciesGlbObject,
  frame:AtlasIndividualPreviewFrame,
):AtlasIndividualPreviewMount {
  if(review.status!=='consistent-with-supplied-reviews-only')throw new TypeError('A current supplied-review individual pose is required');
  if(!frame.group.parent||!frame.group.visible||!Number.isFinite(frame.radiusM)||frame.radiusM<=0)throw new TypeError('A visible, attached Atlas body frame is required');
  const annual='kind' in review&&(review.kind==='annual-plan-illustration'||review.kind==='annual-plan-appended-illustration'),namedAnnual='kind' in review&&review.kind==='annual-named-individual';
  if(!annual&&!namedAnnual&&(review as AtlasSettlementIndividualPreviewReview).proposal.sources.planMapping.sha256!==(review as AtlasSettlementIndividualPreviewReview).planMappingSha256)
    throw new TypeError('The reviewed plan mapping digest differs from the placement proposal');

  const basis=review.bodyFixedBasis;
  const x=new Vector3(...basis.xAxisBodyFixed),y=new Vector3(...basis.yAxisBodyFixed),z=new Vector3(...basis.zAxisBodyFixed);
  if(!finite([...x.toArray(),...y.toArray(),...z.toArray()])||
    Math.abs(x.length()-1)>1e-12||Math.abs(y.length()-1)>1e-12||Math.abs(z.length()-1)>1e-12||
    Math.abs(x.dot(y))>1e-12||Math.abs(x.dot(z))>1e-12||Math.abs(y.dot(z))>1e-12||x.clone().cross(y).dot(z)<1-1e-12)
    throw new TypeError('The reviewed body-fixed basis is not orthonormal and right-handed');

  const instance=review.instance,pose=review.proposal.pose;
  if(instance.id!==review.proposal.selection.instanceRef||!finite([...instance.transform.translationM,instance.transform.yawDegrees,...pose.translationM,pose.yawDegrees]))
    throw new TypeError('The selected instance or authored local pose is invalid');

  let disposed=false;
  const root=new Group();root.name=annual?'Representative annual allocation illustration · no named resident':'Authored individual preview · no residence claim';
  const bodyAnchor=new Group();bodyAnchor.name='Explicit Atlas body-fixed presentation mapping';
  bodyAnchor.position.copy(y);bodyAnchor.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));bodyAnchor.scale.setScalar(1/frame.radiusM);
  const instancePose=new Group();instancePose.name=`Authored plan instance ${instance.id}`;
  instancePose.position.set(instance.transform.translationM[0],instance.transform.translationM[1],instance.transform.translationM[2]);instancePose.rotation.y=instance.transform.yawDegrees*Math.PI/180;
  const individualPose=new Group();individualPose.name=annual?`Representative species illustration ${review.species.id}@${review.species.revision}`:`Authored individual pose ${review.individual!.id}@${review.individual!.revision}`;
  individualPose.position.set(pose.translationM[0],pose.translationM[1],pose.translationM[2]);individualPose.rotation.y=pose.yawDegrees*Math.PI/180;
  root.add(bodyAnchor);bodyAnchor.add(instancePose);instancePose.add(individualPose);individualPose.add(object.group);
  frame.group.add(root);
  let bodyLocalBounds:Box3;
  try{
    frame.group.updateWorldMatrix(true,true);root.updateWorldMatrix(false,true);
    bodyLocalBounds=new Box3().setFromObject(root).applyMatrix4(frame.group.matrixWorld.clone().invert());
    if(bodyLocalBounds.isEmpty()||![...bodyLocalBounds.min.toArray(),...bodyLocalBounds.max.toArray()].every(Number.isFinite))
      throw new TypeError('Reviewed individual preview has invalid bounded geometry');
  }catch(error){root.removeFromParent();object.dispose();throw error;}
  const dispose=()=>{if(disposed)return;disposed=true;root.removeFromParent();object.dispose();};
  return Object.freeze({root,bodyLocalBounds,dispose});
}

/** Attach one explicitly mapped Species GLB to the current body frame. This
 * preserves the authored model origin and performs no terrain query/contact. */
export function mountAtlasSpeciesPlanetPresentation(mapping:Pick<SpeciesPlanetPresentationMapping,'anchor'|'selection'>|Pick<AnnualSpeciesEvolutionPlanetPresentation,'anchor'|'selection'>|Pick<AnnualSpeciesLineagePlanetPresentation,'anchor'|'selection'>,object:SpeciesGlbObject,frame:AtlasIndividualPreviewFrame):AtlasIndividualPreviewMount {
  if(!frame.group.parent||!frame.group.visible||!Number.isFinite(frame.radiusM)||frame.radiusM<=0)throw new TypeError('A visible, attached Atlas body frame is required');
  const {direction,basis,offsetM}=mapping.anchor,x=new Vector3(...basis.xAxisBodyFixed),y=new Vector3(...basis.yAxisBodyFixed),z=new Vector3(...basis.zAxisBodyFixed);
  if(!finite([...x.toArray(),...y.toArray(),...z.toArray(),...direction])||
    Math.abs(x.length()-1)>1e-12||Math.abs(y.length()-1)>1e-12||Math.abs(z.length()-1)>1e-12||
    Math.abs(x.dot(y))>1e-12||Math.abs(x.dot(z))>1e-12||Math.abs(y.dot(z))>1e-12||x.clone().cross(y).dot(z)<1-1e-12||
    Math.hypot(y.x-direction[0],y.y-direction[1],y.z-direction[2])>1e-12||
    !Number.isFinite(offsetM)||offsetM<0||offsetM>1_000_000)throw new TypeError('The reviewed Species body-fixed mapping is invalid');
  let disposed=false;
  const root=new Group();root.name=`Atlas Species illustration ${mapping.selection.representation.id}@${mapping.selection.representation.revision} · no occurrence claim`;
  const bodyAnchor=new Group();bodyAnchor.name='Explicit Atlas Species body-fixed display mapping';
  bodyAnchor.position.copy(y).multiplyScalar((frame.radiusM+offsetM)/frame.radiusM);
  bodyAnchor.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));bodyAnchor.scale.setScalar(1/frame.radiusM);
  root.add(bodyAnchor);bodyAnchor.add(object.group);frame.group.add(root);
  let bodyLocalBounds:Box3;
  try{
    frame.group.updateWorldMatrix(true,true);root.updateWorldMatrix(false,true);
    bodyLocalBounds=new Box3().setFromObject(root).applyMatrix4(frame.group.matrixWorld.clone().invert());
    if(bodyLocalBounds.isEmpty()||![...bodyLocalBounds.min.toArray(),...bodyLocalBounds.max.toArray()].every(Number.isFinite))throw new TypeError('Mapped Species GLB has invalid bounded geometry');
  }catch(error){root.removeFromParent();object.dispose();throw error;}
  const dispose=()=>{if(disposed)return;disposed=true;root.removeFromParent();object.dispose();};
  return Object.freeze({root,bodyLocalBounds,dispose});
}
