/** One authored, non-simulated point overlay. The caller supplies detached
 * display data and a rendered body frame; no panel/core/provider imports. */
import {Object3D,Vector3,Group,BufferGeometry,Float32BufferAttribute,Points,PointsMaterial,LineSegments,LineBasicMaterial,type PerspectiveCamera} from 'three';

export type AtlasSettlementMarkerPresentation=Readonly<{token:string;bindingSha256:string;universeSeed:string;bodyAddress:string;
  sampleNs:string;settlementId:string;decisionId:string;direction:readonly [number,number,number];
  species:Readonly<{id:string;revision:number;selectedCohortCount:string}>|null}>;
/** Annual transport identity is independent of legacy settlement bindings. */
export type AtlasAnnualCohortMarkerPresentation=Readonly<{kind:'annual-cohort';token:string;annualTransportSha256:string;recordSha256:string;
  universeSeed:string;bodyAddress:string;sampleNs:string;destinationIndex:number;destinationLabel:string;decisionId:string;
  direction:readonly [number,number,number];species:Readonly<{id:string;revision:number;selectedCohortCount:string}>}>;
type PointPresentation=AtlasSettlementMarkerPresentation|AtlasAnnualCohortMarkerPresentation;
export type AtlasSettlementMarkerFrame={group:Object3D;radiusM:number;
  renderedGroundHeightM(direction:[number,number,number]):{heightM:number}|null};
export type AtlasSettlementPlanSymbolPresentation=Readonly<{token:string;planSha256:string;mappingSha256:string;bindingSha256?:string;annualTransportSha256?:string;universeSeed:string;bodyAddress:string;sampleNs:string;
  direction:readonly [number,number,number];basis:{xAxisBodyFixed:readonly [number,number,number];yAxisBodyFixed:readonly [number,number,number];zAxisBodyFixed:readonly [number,number,number]};
  instances:readonly {id:string;translationM:readonly [number,number,number];yawDegrees:number}[];
  buildingEnvelopes?:readonly {instanceId:string;buildingRef:string;translationM:readonly [number,number,number];yawDegrees:number;spaces:readonly {id:string;minM:readonly [number,number,number];maxM:readonly [number,number,number]}[]}[];selectedInstanceId:string|null}>;
type Rect={left:number;right:number;top:number;bottom:number};
const short=(value:string,max=64)=>value.length>max?value.slice(0,max-1)+'…':value;
const overlaps=(a:Rect,b:Rect)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;

export class AtlasSettlementMarker<T extends PointPresentation=AtlasSettlementMarkerPresentation> {
  private symbolGroup=new Group();
  private symbolPointsGeometry=new BufferGeometry();
  private symbolTicksGeometry=new BufferGeometry();
  private symbolEnvelopeGeometry=new BufferGeometry();
  private symbolPointsMaterial=new PointsMaterial({size:6,sizeAttenuation:false,vertexColors:true,depthWrite:false,depthTest:true});
  private symbolTicksMaterial=new LineBasicMaterial({color:0xf0c870,depthWrite:false,depthTest:true});
  private symbolEnvelopeMaterial=new LineBasicMaterial({color:0x52d6c6,depthWrite:false,depthTest:true});
  private symbolPoints=new Points(this.symbolPointsGeometry,this.symbolPointsMaterial);
  private symbolTicks=new LineSegments(this.symbolTicksGeometry,this.symbolTicksMaterial);
  private symbolEnvelopes=new LineSegments(this.symbolEnvelopeGeometry,this.symbolEnvelopeMaterial);
  private symbolToken:string|null=null;
  private symbolSelection:string|null=null;
  private anchor=new Object3D();
  private layer=document.createElement('div');
  private button=document.createElement('button');
  private heading=document.createElement('strong');
  private subject=document.createElement('span');
  private annotation=document.createElement('small');
  private frame:Object3D|null=null;
  private presentation:T|null=null;
  private disposed=false;
  private world=new Vector3();
  private eye=new Vector3();
  private localEye=new Vector3();
  private delta=new Vector3();
  private projected=new Vector3();
  constructor(private host:HTMLElement,activate:(presentation:T)=>void) {
    this.anchor.name='Authored settlement point · no simulated settlement';
    this.symbolGroup.name='Authored settlement symbols and Building space envelopes · no construction or people';this.symbolGroup.visible=false;this.symbolGroup.add(this.symbolPoints,this.symbolTicks,this.symbolEnvelopes);
    this.layer.className='atlas-settlement-marker-layer';this.button.className='atlas-settlement-marker';this.button.type='button';
    this.button.hidden=true;this.heading.textContent='◇ Authored settlement point';
    this.button.append(this.heading,this.subject,this.annotation);this.layer.append(this.button);host.append(this.layer);
    // This sibling of the WebGL canvas owns its input. It never enters the
    // generic canvas/body ray picker or OrbitControls pointer path.
    for(const type of ['pointerdown','pointerup','pointermove','dblclick','wheel'] as const)this.button.addEventListener(type,event=>event.stopPropagation());
    this.button.addEventListener('click',event=>{
      event.preventDefault();event.stopImmediatePropagation();
      if(!this.disposed&&!this.button.hidden&&this.button.isConnected&&this.presentation)activate(this.presentation);
    });
  }
  hide():void {this.button.hidden=true;this.presentation=null;this.symbolGroup.visible=false;}
  update(presentation:T,frame:AtlasSettlementMarkerFrame,camera:PerspectiveCamera,canvas:HTMLElement,blockers:readonly HTMLElement[]):void {
    if(this.disposed)return;
    this.presentation=null;
    if(!this.host.isConnected||!frame.group.parent||!frame.group.visible||!Number.isFinite(frame.radiusM)||frame.radiusM<=0){this.hide();return;}
    const direction=presentation.direction;
    if(direction.length!==3||!direction.every(Number.isFinite)||Math.abs(Math.hypot(...direction)-1)>1e-12){this.hide();return;}
    if(this.frame!==frame.group){this.anchor.removeFromParent();frame.group.add(this.anchor);this.frame=frame.group;}
    // Drawn height is a visual offset only. Missing coverage falls back to the
    // reference sphere; neither case captures or authenticates surface evidence.
    const display:PointPresentation=presentation;
    const annual='annualTransportSha256' in display;
    const drawn=annual?null:frame.renderedGroundHeightM([direction[0],direction[1],direction[2]]);
    const hasDrawn=!!drawn&&Number.isFinite(drawn.heightM)&&Math.abs(drawn.heightM)<frame.radiusM*.5;
    const height=hasDrawn?drawn!.heightM:0;
    const lift=Math.min(25,Math.max(.25,frame.radiusM*1e-7));
    const radial=1+(height+lift)/frame.radiusM;
    this.anchor.position.set(...direction).multiplyScalar(radial);
    frame.group.updateWorldMatrix(true,false);this.anchor.updateWorldMatrix(false,false);camera.updateMatrixWorld();
    this.anchor.getWorldPosition(this.world);camera.getWorldPosition(this.eye);
    this.projected.copy(this.world).applyMatrix4(camera.matrixWorldInverse);
    if(this.projected.z>=0){this.hide();return;}
    this.localEye.copy(this.eye);frame.group.worldToLocal(this.localEye);
    this.delta.copy(this.anchor.position).sub(this.localEye);const length=this.delta.length();
    if(!Number.isFinite(length)||length<=1e-12){this.hide();return;}
    this.delta.divideScalar(length);
    // Same analytic planet occlusion as ordinary labels, in the exact local
    // body frame. Use the lower camera/point radius for below-datum terrain.
    const along=-this.localEye.dot(this.delta),core=Math.min(1,radial,this.localEye.length());
    if(along>1e-10&&along<length-1e-10&&this.localEye.lengthSq()-along*along<core*core-1e-12){this.hide();return;}
    this.projected.copy(this.world).project(camera);
    if(![this.projected.x,this.projected.y,this.projected.z].every(Number.isFinite)||this.projected.z<=-1||this.projected.z>=1){this.hide();return;}
    const viewport=this.host.getBoundingClientRect(),view=canvas.getBoundingClientRect();
    const bounds:Rect={left:Math.max(viewport.left,view.left,0),right:Math.min(viewport.right,view.right,innerWidth),
      top:Math.max(viewport.top,view.top,0),bottom:Math.min(viewport.bottom,view.bottom,innerHeight)};
    if(bounds.right<=bounds.left||bounds.bottom<=bounds.top){this.hide();return;}
    const x=view.left+(this.projected.x*.5+.5)*view.width,y=view.top+(-this.projected.y*.5+.5)*view.height;
    this.heading.textContent=annual?'◇ Authored cohort illustration':'◇ Authored settlement point';
    this.subject.textContent=annual?display.destinationLabel:short(display.settlementId);
    const species=display.species,count=species?.selectedCohortCount;
    const countText=count&&/^[1-9][0-9]{0,4095}(?![\s\S])/.test(count)
      ?count.length<=12?`${count} authored cohort`:`Authored count: ${count.length} digits · see panel`:null;
    this.annotation.textContent=annual?`${display.species.id}@${display.species.revision} · authored count ${display.species.selectedCohortCount}`:
      species&&countText?`${short(species.id,36)}@${species.revision} · ${countText}`:'Authored point only · no presence claim';
    this.button.setAttribute('aria-label',annual?`Authored cohort illustration. ${display.species.id} revision ${display.species.revision}, authored count ${display.species.selectedCohortCount}. Open the exact annual cohort selection. No residents or presence claim.`:
      `Inspect authored settlement point ${display.settlementId}. ${species&&countText?countText+'. ':''}Not simulated; opens the existing binding declaration.`);
    this.button.title=`${presentation.decisionId} · ${hasDrawn?'drawn-ground visual offset':'reference-sphere projection'} · no physical settlement claim`;
    this.button.hidden=false;
    const width=this.button.offsetWidth,heightPx=this.button.offsetHeight;
    const rect:Rect={left:x-12,right:x-12+width,top:y-heightPx*.5,bottom:y+heightPx*.5};
    if(rect.left<bounds.left+8||rect.right>bounds.right-8||rect.top<bounds.top+8||rect.bottom>bounds.bottom-8||blockers.some(element=>{
      if(!element.getClientRects().length)return false;
      const blocked=element.getBoundingClientRect();return blocked.width>0&&blocked.height>0&&overlaps(rect,blocked);
    })){this.hide();return;}
    this.button.style.left=`${rect.left-viewport.left}px`;this.button.style.top=`${rect.top-viewport.top}px`;
    this.presentation=presentation;
  }
  /** Two batches only: fixed-pixel points plus fixed-length orientation ticks.
   * Exact reference-sphere centres are d+B*t/R; drawn terrain is never queried. */
  updateSymbols(presentation:AtlasSettlementPlanSymbolPresentation|null,frame:AtlasSettlementMarkerFrame):void {
    if(this.disposed||!presentation||!this.host.isConnected||!frame.group.parent||!frame.group.visible||!Number.isFinite(frame.radiusM)||frame.radiusM<=0){this.symbolGroup.visible=false;return;}
    const axes=[presentation.basis.xAxisBodyFixed,presentation.basis.yAxisBodyFixed,presentation.basis.zAxisBodyFixed],d=presentation.direction;
    const envelopes=presentation.buildingEnvelopes??[];if(presentation.instances.length>4096||envelopes.length>400||envelopes.reduce((n,row)=>n+row.spaces.length,0)>10000||d.length!==3||!d.every(Number.isFinite)||axes.some(axis=>axis.length!==3||!axis.every(Number.isFinite))){this.symbolGroup.visible=false;return;}
    if(this.symbolGroup.parent!==frame.group){this.symbolGroup.removeFromParent();frame.group.add(this.symbolGroup);this.symbolToken=null;}
    if(this.symbolToken!==presentation.token){
      const centres:number[]=[],ticks:number[]=[],colors:number[]=[],envelopeLines:number[]=[];
      const [x,y,z]=axes,scale=1/frame.radiusM,envelopeLift=Math.min(25,Math.max(.25,frame.radiusM*1e-7))/frame.radiusM;
      for(const instance of presentation.instances){
        const t=instance.translationM,angle=instance.yawDegrees*Math.PI/180;
        if(t.length!==3||!t.every(Number.isFinite)||!Number.isFinite(angle)){this.symbolGroup.visible=false;return;}
        const centre=d.map((value,index)=>value+(x![index]!*t[0]+y![index]!*t[1]+z![index]!*t[2])*scale);
        // B * rightHandedYawAboutLocalY: local +Z maps to sin(yaw)*X+cos(yaw)*Z.
        const forward=d.map((_value,index)=>(x![index]!*Math.sin(angle)+z![index]!*Math.cos(angle))*2*scale);
        if(![...centre,...forward].every(Number.isFinite)){this.symbolGroup.visible=false;return;}
        centres.push(...centre);ticks.push(...centre,...centre.map((value,index)=>value+forward[index]!));colors.push(.95,.72,.3);
      }
      const edgePairs:[[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number],[number,number]]=[[0,1],[0,2],[1,3],[2,3],[4,5],[4,6],[5,7],[6,7],[0,4],[1,5],[2,6],[3,7]];
      for(const envelope of envelopes){const yaw=envelope.yawDegrees*Math.PI/180,c=Math.cos(yaw),s=Math.sin(yaw),t=envelope.translationM;if(t.length!==3||!t.every(Number.isFinite)||!Number.isFinite(yaw)){this.symbolGroup.visible=false;return;}
        for(const space of envelope.spaces){if(space.minM.length!==3||space.maxM.length!==3||![...space.minM,...space.maxM].every(Number.isFinite)){this.symbolGroup.visible=false;return;}
          const corners:number[][]=[];for(let mask=0;mask<8;mask++){const lx=(mask&1)?space.maxM[0]:space.minM[0],ly=(mask&2)?space.maxM[1]:space.minM[1],lz=(mask&4)?space.maxM[2]:space.minM[2],rx=c*lx+s*lz,rz=-s*lx+c*lz,local=[t[0]+rx,t[1]+ly,t[2]+rz];
            const point=d.map((value,index)=>value*(1+envelopeLift)+(x[index]!*local[0]+y[index]!*local[1]+z[index]!*local[2])*scale);if(!point.every(Number.isFinite)){this.symbolGroup.visible=false;return;}corners.push(point);}
          for(const [a,b] of edgePairs)envelopeLines.push(...corners[a]!,...corners[b]!);
        }
      }
      this.symbolPointsGeometry.setAttribute('position',new Float32BufferAttribute(centres,3));this.symbolPointsGeometry.setAttribute('color',new Float32BufferAttribute(colors,3));this.symbolPointsGeometry.computeBoundingSphere();
      this.symbolTicksGeometry.setAttribute('position',new Float32BufferAttribute(ticks,3));this.symbolTicksGeometry.computeBoundingSphere();
      this.symbolEnvelopeGeometry.setAttribute('position',new Float32BufferAttribute(envelopeLines,3));this.symbolEnvelopeGeometry.computeBoundingSphere();
      this.symbolToken=presentation.token;this.symbolSelection=null;
    }
    if(this.symbolSelection!==presentation.selectedInstanceId){
      const colors=this.symbolPointsGeometry.getAttribute('color');
      for(let index=0;index<presentation.instances.length;index++){const selected=presentation.instances[index]!.id===presentation.selectedInstanceId;colors.setXYZ(index,selected ? 0.3 : 0.95,selected ? 1 : 0.72,selected ? 1 : 0.3);}colors.needsUpdate=true;this.symbolSelection=presentation.selectedInstanceId;
    }
    this.symbolGroup.visible=true;
  }
  dispose():void {
    if(this.disposed)return;this.disposed=true;this.hide();this.anchor.removeFromParent();this.frame=null;this.layer.remove();this.symbolGroup.removeFromParent();this.symbolPointsGeometry.dispose();this.symbolTicksGeometry.dispose();this.symbolEnvelopeGeometry.dispose();this.symbolPointsMaterial.dispose();this.symbolTicksMaterial.dispose();this.symbolEnvelopeMaterial.dispose();
  }
}

