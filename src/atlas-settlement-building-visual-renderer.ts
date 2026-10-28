/** Mounts one freshly reviewed annual Building GLB scene as a visual proposal. */
import {Box3,Group,Matrix4,Vector3,type Object3D} from 'three';
import type {PlanetRenderer} from './planet-renderer.ts';
import type {SpeciesGlbObject} from './species-glb-object.ts';
import type {AtlasSettlementBuildingVisualReview} from './atlas-settlement-building-visual.ts';
import type {AtlasIndividualPreviewMount} from './atlas-settlement-individual-preview-renderer.ts';

const finite=(values:readonly number[])=>values.every(Number.isFinite);
export function mountAtlasAnnualBuildingVisual(review:AtlasSettlementBuildingVisualReview,object:SpeciesGlbObject,frame:{group:Object3D;radiusM:number}):AtlasIndividualPreviewMount{
 if(review.status!=='current-supplied-annual-building-visual-declarations-only'||!frame.group.parent||!frame.group.visible||!Number.isFinite(frame.radiusM)||frame.radiusM<=0)
  throw new TypeError('A current reviewed Building visual and visible Atlas body are required.');
 if(object.profile.sceneIndex!==review.selectedScene.index||object.profile.sceneCount!==review.selectedScene.count)
  throw new TypeError('Loaded GLB scene profile differs from the reviewed binding selection.');
 const mapping=review.mapping,x=new Vector3(...mapping.xAxisBodyFixed),y=new Vector3(...mapping.yAxisBodyFixed),z=new Vector3(...mapping.zAxisBodyFixed);
 if(!finite([...x.toArray(),...y.toArray(),...z.toArray(),...mapping.direction])||Math.abs(x.length()-1)>1e-12||Math.abs(y.length()-1)>1e-12||Math.abs(z.length()-1)>1e-12||
  Math.abs(x.dot(y))>1e-12||Math.abs(x.dot(z))>1e-12||Math.abs(y.dot(z))>1e-12||x.clone().cross(y).dot(z)<1-1e-12)
  throw new TypeError('The reviewed body-fixed basis is not orthonormal and right-handed.');
 const transform=review.binding.transform as any,instance=review.selectedInstance;
 if(!finite([...instance.translationM,instance.yawDegrees,...transform.translationM,...transform.rotationQuaternionXyzw,...transform.scale]))throw new TypeError('Reviewed Building or plan transform is nonfinite.');
 const root=new Group();root.name=`Building scene proposal · ${instance.id}`;
 const bodyAnchor=new Group();bodyAnchor.name='Explicit body-fixed Building visual mapping';bodyAnchor.position.set(mapping.direction[0]!,mapping.direction[1]!,mapping.direction[2]!);bodyAnchor.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x,y,z));bodyAnchor.scale.setScalar(1/frame.radiusM);
 const planInstance=new Group();planInstance.name=`Exact annual plan instance ${instance.id}`;planInstance.position.set(...instance.translationM);planInstance.rotation.y=instance.yawDegrees*Math.PI/180;
 const bindingRoot=new Group();bindingRoot.name=`Building visual binding ${review.binding.id}`;bindingRoot.position.set(transform.translationM[0],transform.translationM[1],transform.translationM[2]);bindingRoot.quaternion.set(transform.rotationQuaternionXyzw[0],transform.rotationQuaternionXyzw[1],transform.rotationQuaternionXyzw[2],transform.rotationQuaternionXyzw[3]);bindingRoot.scale.set(transform.scale[0],transform.scale[1],transform.scale[2]);
 root.add(bodyAnchor);bodyAnchor.add(planInstance);planInstance.add(bindingRoot);bindingRoot.add(object.group);frame.group.add(root);
 let bodyLocalBounds:Box3;try{frame.group.updateWorldMatrix(true,true);root.updateWorldMatrix(false,true);bodyLocalBounds=new Box3().setFromObject(root).applyMatrix4(frame.group.matrixWorld.clone().invert());if(bodyLocalBounds.isEmpty()||!finite([...bodyLocalBounds.min.toArray(),...bodyLocalBounds.max.toArray()]))throw new TypeError('Selected Building scene has invalid or empty bounds.');}
 catch(error){root.removeFromParent();object.dispose();throw error;}
 let disposed=false;const dispose=()=>{if(disposed)return;disposed=true;root.removeFromParent();object.dispose();};
 return Object.freeze({root,bodyLocalBounds,dispose});
}
