/** A reversible desktop camera lease. The visual's authored transforms are
 * never changed. The caller owns currentness, navigation and clock guards. */
import {Vector3,type Object3D,type PerspectiveCamera,type Sphere} from 'three';
import type {OrbitControls} from 'three/addons/controls/OrbitControls.js';

type FocusFrame={bounds:Sphere;up:Vector3;forward:Vector3};
export class AtlasSettlementIndividualPreviewCamera {
  private saved:{body:Object3D;scale:number;position:Vector3;target:Vector3;up:Vector3;
    near:number;far:number;min:number;max:number;pan:boolean;damping:boolean;autoRotate:boolean;zoomToCursor:boolean;
    minPolar:number;maxPolar:number;minAzimuth:number;maxAzimuth:number}|null=null;
  private eyeBodyLocal=new Vector3();
  get active():boolean{return this.saved!==null;}
  constructor(private readonly camera:PerspectiveCamera,private readonly controls:OrbitControls){}

  begin(body:Object3D,frame:FocusFrame):void {
    this.clear();body.updateWorldMatrix(true,false);
    const camera=this.camera,controls=this.controls,damping=controls.enableDamping;
    // Drain pending damping while the old planetary limits still apply.
    controls.enableDamping=false;controls.update();
    this.saved={body,scale:body.getWorldScale(new Vector3()).x,
      position:body.worldToLocal(camera.position.clone()),target:body.worldToLocal(controls.target.clone()),up:camera.up.clone(),
      near:camera.near,far:camera.far,min:controls.minDistance,max:controls.maxDistance,pan:controls.enablePan,damping,
      autoRotate:controls.autoRotate,zoomToCursor:controls.zoomToCursor,minPolar:controls.minPolarAngle,maxPolar:controls.maxPolarAngle,
      minAzimuth:controls.minAzimuthAngle,maxAzimuth:controls.maxAzimuthAngle};
    controls.enablePan=false;controls.autoRotate=false;controls.zoomToCursor=false;
    controls.minPolarAngle=0;controls.maxPolarAngle=Math.PI;controls.minAzimuthAngle=-Infinity;controls.maxAzimuthAngle=Infinity;
    controls.target.copy(frame.bounds.center);
    const halfFov=Math.min(camera.getEffectiveFOV()*Math.PI/360,Math.atan(Math.tan(camera.getEffectiveFOV()*Math.PI/360)*camera.aspect));
    const distance=frame.bounds.radius*1.4/Math.sin(halfFov);
    camera.position.copy(frame.bounds.center).addScaledVector(frame.forward.clone().addScaledVector(frame.up,.6).normalize(),distance);
    this.capture();this.update(frame);controls.update();this.capture();
  }

  update(frame:FocusFrame):void {
    if(!this.saved)return;
    const camera=this.camera,controls=this.controls,radius=frame.bounds.radius;
    // Reconstruct from the post-controls body-local eye, rather than adding a
    // world delta that rebaseSystem may already have applied to the camera.
    camera.up.copy(frame.up);
    camera.position.copy(this.saved.body.localToWorld(this.eyeBodyLocal.clone()));
    controls.target.copy(frame.bounds.center);
    const halfFov=Math.min(camera.getEffectiveFOV()*Math.PI/360,Math.atan(Math.tan(camera.getEffectiveFOV()*Math.PI/360)*camera.aspect));
    controls.minDistance=radius*1.2;controls.maxDistance=Math.max(radius*40,radius*3/Math.sin(halfFov));
    camera.near=radius*.01;camera.far=controls.maxDistance*3;
    camera.updateProjectionMatrix();
  }

  /** Capture after OrbitControls so user orbit/zoom survives the next fresh
   * body transform without confusing an origin shift with camera motion. */
  capture():void {if(this.saved)this.eyeBodyLocal.copy(this.saved.body.worldToLocal(this.camera.position.clone()));}

  clear(restoreView=true):void {
    const saved=this.saved;if(!saved)return;this.saved=null;
    const camera=this.camera,controls=this.controls;
    saved.body.updateWorldMatrix(true,false);
    const ratio=saved.body.getWorldScale(new Vector3()).x/saved.scale;
    camera.near=saved.near*ratio;camera.far=saved.far*ratio;
    controls.minDistance=saved.min*ratio;controls.maxDistance=saved.max*ratio;
    controls.enablePan=saved.pan;controls.enableDamping=saved.damping;controls.autoRotate=saved.autoRotate;controls.zoomToCursor=saved.zoomToCursor;
    controls.minPolarAngle=saved.minPolar;controls.maxPolarAngle=saved.maxPolar;controls.minAzimuthAngle=saved.minAzimuth;controls.maxAzimuthAngle=saved.maxAzimuth;
    camera.up.copy(saved.up);
    if(restoreView){camera.position.copy(saved.body.localToWorld(saved.position));controls.target.copy(saved.body.localToWorld(saved.target));camera.lookAt(controls.target);}
    camera.updateProjectionMatrix();
  }
}
