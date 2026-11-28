import * as THREE from 'three';
import {ForestImpostors} from '../src/forest-impostor.ts';
import {createLegacyTreeGeometry} from '../src/tree-shape.ts';

const renderer=new THREE.WebGLRenderer({alpha:true,antialias:false,logarithmicDepthBuffer:true,preserveDrawingBuffer:true});
const gl=renderer.getContext();
let contextLost=false,disposed=false;
function requireActive(){if(disposed)throw new Error('Forest impostor lab is disposed; reload before capturing or measuring it');}
renderer.domElement.addEventListener('webglcontextlost',()=>{contextLost=true;});
function assertHealthy(stage='lab'){
  requireActive();
  if(gl.isContextLost())contextLost=true;
  if(contextLost)throw new Error(`${stage}: WebGL context was lost during this run`);
  const error=gl.getError();
  if(error!==gl.NO_ERROR){
    if(error===gl.CONTEXT_LOST_WEBGL)contextLost=true;
    throw new Error(`${stage}: WebGL error 0x${error.toString(16)}`);
  }
}
renderer.setSize(512,512);renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
document.body.append(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-12,12,12,-12,.1,1000);
const perspectiveCamera=new THREE.PerspectiveCamera(50,1,.1,10000);
const geometry=createLegacyTreeGeometry(0),material=new THREE.MeshBasicMaterial({color:0xffffff});
const reference=new THREE.Mesh(geometry,material);reference.scale.setScalar(16);scene.add(reference);
const far=new ForestImpostors(1);far.write(0,new THREE.Vector3(),16,new THREE.Quaternion(),.5,0);far.commit();
far.uniforms.treeMaskOnly.value=1;far.mesh.material.toneMapped=false;scene.add(far.mesh);
far.uniforms.treeEdgeAA.value=0;
const target=new THREE.WebGLRenderTarget(512,512,{format:THREE.RGBAFormat,type:THREE.UnsignedByteType,depthBuffer:true});
const pixels=new Uint8Array(512*512*4),markerScene=new THREE.Scene();
let captureId=0;
const poses=Array.from({length:64},(_,i)=>{const y=1-2*(i+.5)/64,p=i*2.399963229728653,r=Math.sqrt(1-y*y);return [Math.cos(p)*r,y,Math.sin(p)*r];});
// Prime both sides of readback so a no-op render/read cannot reuse an earlier mask.
function capture(view,destination=target,onDrawTarget=null){
  assertHealthy('capture start');
  const previousTarget=renderer.getRenderTarget(),previousCubeFace=renderer.getActiveCubeFace(),previousMipmapLevel=renderer.getActiveMipmapLevel(),clearColor=renderer.getClearColor(new THREE.Color()),clearAlpha=renderer.getClearAlpha();
  const previousScissor=renderer.getScissor(new THREE.Vector4()),previousScissorTest=renderer.getScissorTest(),previousAutoClear=renderer.autoClear;
  const read=(width,height,buffer)=>{
    buffer.fill(165);
    if(destination)renderer.readRenderTargetPixels(destination,0,0,width,height,buffer);
    else gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,buffer);
    assertHealthy('capture readback');
  };
  // Render an empty, scissored scene to resolve the marker into MSAA targets too.
  const paintCorner=(color,alpha)=>{
    // A readback may leave the resolved FBO bound; rebind the multisample draw FBO.
    renderer.setRenderTarget(destination);
    renderer.setScissor(0,0,1,1);renderer.setScissorTest(true);renderer.setClearColor(color,alpha);renderer.autoClear=false;
    renderer.clear(true,false,false);renderer.render(markerScene,view);assertHealthy('capture marker');
  };
  let captureFailed=false;
  try{
    renderer.setRenderTarget(destination);
    // Observe before render/readback can bind a resolved, single-sample FBO.
    onDrawTarget?.();
    let clearFailed=false;
    try{renderer.setClearColor(0xff00ff,1);renderer.clear();}
    catch(error){clearFailed=true;throw error;}
    finally{try{renderer.setClearColor(clearColor,clearAlpha);}catch(error){if(!clearFailed)throw error;}}
    assertHealthy('capture clear');
    renderer.render(scene,view);assertHealthy('capture render');
    const corner=new Uint8Array(4);read(1,1,corner);
    if(corner.every(x=>x===165))throw new Error('Capture corner readback left unwritten pixels');
    if(++captureId>0xffffff)throw new Error('Capture marker sequence exhausted');
    const marker=[captureId&255,(captureId>>>8)&255,(captureId>>>16)&255,255];
    paintCorner(new THREE.Color(marker[0]/255,marker[1]/255,marker[2]/255),1);
    read(512,512,pixels);
    if(marker.some((value,i)=>pixels[i]!==value))throw new Error('Capture readback returned a stale frame marker');
    // Restore the exact measured corner instead of counting the marker as coverage.
    pixels.set(corner,0);
    const alpha=corner[3]/255,divisor=corner[3]||255;
    paintCorner(new THREE.Color(corner[0]/divisor,corner[1]/divisor,corner[2]/divisor),alpha);
    for(let i=0;i<pixels.length;i+=4){
      if(pixels[i]===165&&pixels[i+1]===165&&pixels[i+2]===165&&pixels[i+3]===165)throw new Error('Capture readback left unwritten pixels');
      if(pixels[i]===255&&pixels[i+1]===0&&pixels[i+2]===255&&pixels[i+3]===255)throw new Error('Capture render left sentinel pixels');
    }
  }catch(error){captureFailed=true;throw error;
  }finally{
    let cleanupFailed=false,cleanupError;
    const restore=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    restore(()=>renderer.setClearColor(clearColor,clearAlpha));
    restore(()=>{renderer.autoClear=previousAutoClear;});
    restore(()=>renderer.setRenderTarget(previousTarget,previousCubeFace,previousMipmapLevel));
    restore(()=>renderer.setScissor(previousScissor));
    restore(()=>renderer.setScissorTest(previousScissorTest));
    if(!captureFailed&&cleanupFailed)throw cleanupError;
  }
  assertHealthy('capture restored');
}
function restoreMeasurementMaterials(){reference.material=material;far.uniforms.treeMaskOnly.value=1;}
function render(useFar,pose,scale=1,inflation=1,onDrawTarget=null){
  requireActive();
  restoreMeasurementMaterials();
  reference.visible=!useFar;far.mesh.visible=useFar;far.uniforms.treeRadiusScale.value=scale;far.uniforms.treeBoundInflation.value=inflation;
  camera.position.set(...pose).multiplyScalar(100).add(new THREE.Vector3(0,8,0));camera.up.set(0,1,0);camera.lookAt(0,8,0);camera.updateMatrixWorld();
  capture(camera,target,onDrawTarget);
  let area=0;for(let i=0;i<pixels.length;i+=4)area+=pixels[i]/255;return area;
}
const referenceAreas=poses.map(p=>render(false,p));
function compare(scale,inflation=1){
  requireActive();
  const effectiveScale=scale===undefined?1:scale;
  if(typeof effectiveScale!=='number'||!Number.isFinite(effectiveScale))throw new Error('Compare scale must be a finite number');
  if(typeof inflation!=='number'||!Number.isFinite(inflation))throw new Error('Compare inflation must be a finite number');
  const areas=poses.map(p=>render(true,p,scale,inflation));return {scale,areas,ratios:areas.map((a,i)=>a/referenceAreas[i])};
}
function mask(){return Uint8Array.from({length:512*512},(_,i)=>pixels[i*4+3]>0?1:0);}
function maskDifference(a,b){
  let changed=0,interior=0;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i]){
    changed++;const x=i%512,y=Math.floor(i/512);let edge=false;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
      if(x+dx<0||x+dx>=512||y+dy<0||y+dy>=512)continue;
      const j=i+dy*512+dx;if(a[j]!==a[i]||b[j]!==b[i])edge=true;
    }
    if(!edge)interior++;
  }
  return {changed,interior};
}
function verifyMasks(){requireActive();return poses.map(p=>{
  render(false,p);const referenceMask=mask();render(true,p);const normal=mask();render(true,p,1,2);const inflated=mask();
  return {reference:maskDifference(referenceMask,normal),bounds:maskDifference(normal,inflated)};
});}
function verifyDepthAndPerspective(viewUnitsPerMetre=1){
  requireActive();
  if(typeof viewUnitsPerMetre!=='number'||!Number.isFinite(viewUnitsPerMetre)||viewUnitsPerMetre<=0)throw new TypeError('viewUnitsPerMetre must be a finite positive number');
  const near=.1*viewUnitsPerMetre,farPlane=10000*viewUnitsPerMetre;
  if(!Number.isFinite(near)||!Number.isFinite(farPlane)||near<=0||farPlane<=0||near>=farPlane)throw new RangeError('viewUnitsPerMetre must produce finite positive perspective near/far planes with near < far');
  restoreMeasurementMaterials();
  const results=[],plane=new THREE.Mesh(new THREE.PlaneGeometry(40,40),new THREE.MeshBasicMaterial({color:0,side:THREE.DoubleSide}));
  const previousScale=scene.scale.clone(),previousNear=perspectiveCamera.near,previousFar=perspectiveCamera.far;
  const previousPosition=perspectiveCamera.position.clone(),previousQuaternion=perspectiveCamera.quaternion.clone();
  try{
    scene.scale.setScalar(viewUnitsPerMetre);
    perspectiveCamera.near=near;perspectiveCamera.far=farPlane;perspectiveCamera.updateProjectionMatrix();
    const redMask=()=>Uint8Array.from({length:512*512},(_,i)=>pixels[i*4]>128?1:0);
    scene.add(plane);far.uniforms.treeRadiusScale.value=1;
    for(const distance of [24,64,650,4000])for(const pose of [[1,.4,2],[0,1,0],[0,-1,0]])for(const occlude of [false,true]){
      const aim=new THREE.Vector3(0,8,0),direction=new THREE.Vector3(...pose).normalize();
      perspectiveCamera.position.copy(direction).multiplyScalar(distance).add(aim).multiplyScalar(viewUnitsPerMetre);perspectiveCamera.lookAt(aim.clone().multiplyScalar(viewUnitsPerMetre));perspectiveCamera.updateMatrixWorld();
      plane.visible=occlude;plane.position.copy(aim);plane.quaternion.copy(perspectiveCamera.quaternion);
      const masks=[];
      for(const [useFar,inflation] of [[false,1],[true,1],[true,2]]){
        reference.visible=!useFar;far.mesh.visible=useFar;far.uniforms.treeBoundInflation.value=inflation;
        capture(perspectiveCamera);masks.push(redMask());
      }
      results.push({distance,viewUnitsPerMetre,pose,occlude,referencePixels:masks[0].reduce((s,x)=>s+x,0),reference:maskDifference(masks[0],masks[1]),bounds:maskDifference(masks[1],masks[2])});
    }
    return results;
  }finally{
    scene.scale.copy(previousScale);perspectiveCamera.near=previousNear;perspectiveCamera.far=previousFar;perspectiveCamera.updateProjectionMatrix();
    perspectiveCamera.position.copy(previousPosition);perspectiveCamera.quaternion.copy(previousQuaternion);perspectiveCamera.updateMatrixWorld();
    plane.removeFromParent();plane.geometry.dispose();plane.material.dispose();
  }
}
function verifyAntialiasing(){
  requireActive();
  const results=[],previousSamples=target.samples,previousEdgeAA=far.uniforms.treeEdgeAA.value,previousSampleAA=far.uniforms.treeSampleAA.value;
  try{
    far.uniforms.treeEdgeAA.value=1;
    for(const requestedSamples of [0,2,4]){
      target.dispose();target.samples=requestedSamples;
      let actualSamples=null,sampleObservationReason=null;
      const observeSamples=()=>{
        if(gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)===null)sampleObservationReason='No offscreen draw framebuffer is bound';
        else if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)sampleObservationReason='Draw framebuffer is incomplete';
        else{
          const observed=gl.getParameter(gl.SAMPLES);
          if(Number.isInteger(observed)&&observed>=0)actualSamples=observed;
          else sampleObservationReason='Draw framebuffer sample count is unavailable';
        }
        assertHealthy('AA framebuffer sample observation');
      };
      const reference=poses.map((p,i)=>render(false,p,1,1,i===0?observeSamples:null)),proxy=poses.map(p=>render(true,p));
      const shaderSampleAA=far.uniforms.treeSampleAA.value;
      results.push({requestedSamples,actualSamples,maxSamples:renderer.capabilities.maxSamples,shaderSampleAA,sampleObservationReason,
        actualMatchesRequest:actualSamples===null?null:actualSamples===requestedSamples,
        shaderMatchesActual:actualSamples===null?null:shaderSampleAA===Number(actualSamples>1),
        maxRelativeAreaError:Math.max(...proxy.map((a,i)=>Math.abs(a/reference[i]-1)))});
    }
    return results;
  }finally{target.dispose();target.samples=previousSamples;far.uniforms.treeEdgeAA.value=previousEdgeAA;far.uniforms.treeSampleAA.value=previousSampleAA;}
}
async function verifyOwnership(){
  requireActive();
  restoreMeasurementMaterials();
  // Compile the actual game near material, including its Uint16 seed path.
  const {PlanetForest}=await import('../src/planet-forest.ts');
  requireActive();
  const {galaxies,refByAddress,system}=await import('../src/catalog.ts');
  requireActive();
  const body=system(refByAddress(galaxies('LETHRA-001')[0],'G001/C2128,0,1/0')).planets[1];
  const forest=new PlanetForest(body),nearMaterial=forest.meshes[1].material;
  const compile=nearMaterial.onBeforeCompile;
  nearMaterial.onBeforeCompile=(shader,r)=>{compile.call(nearMaterial,shader,r);shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>','outgoingLight=vec3(1.0);\n#include <opaque_fragment>');};
  nearMaterial.toneMapped=false;
  const nearGeometry=createLegacyTreeGeometry(0),coverage=new THREE.InstancedBufferAttribute(new Float32Array([1]),1);
  nearGeometry.setAttribute('instanceCoverage',coverage);
  nearGeometry.setAttribute('instanceForestSeed',new THREE.InstancedBufferAttribute(new Uint16Array([128]),1));
  const near=new THREE.InstancedMesh(nearGeometry,nearMaterial,1);near.setMatrixAt(0,new THREE.Matrix4().makeScale(16,16,16));near.setColorAt(0,new THREE.Color(1,1,1));scene.add(near);
  const results=[];
  try{
    near.visible=false;render(false,[1,.4,2]);const full=mask();
    reference.visible=false;far.mesh.visible=true;near.visible=true;
    for(const level of [0,1,64,128,255,256]){
      coverage.array[0]=level/256;coverage.needsUpdate=true;far.setOwnership(0,level);far.commit();
      capture(camera);
      results.push({level,...maskDifference(full,mask())});
    }
  }finally{near.removeFromParent();nearGeometry.dispose();forest.dispose();far.setOwnership(0,0);far.commit();}
  return results;
}
const light=new THREE.DirectionalLight(0xffffff,2),ambient=new THREE.AmbientLight(0xffffff,.5);
light.position.set(20,30,40);scene.add(light,ambient);
const litMaterial=new THREE.MeshLambertMaterial({vertexColors:true,color:new THREE.Color(.9,.925,.875),toneMapped:false});
window.impostorLab={assertHealthy,renderer,scene,camera,reference,far,target,poses,referenceAreas,render,compare,
  verifyMasks,verifyDepthAndPerspective,verifyAntialiasing,verifyOwnership,
  show(useFar,pose=[1,.4,2],scale=1,lit=false){requireActive();reference.material=lit?litMaterial:material;far.uniforms.treeMaskOnly.value=lit?0:1;reference.visible=!useFar;far.mesh.visible=useFar;far.uniforms.treeRadiusScale.value=scale;far.uniforms.treeBoundInflation.value=1;
    camera.position.set(...pose).normalize().multiplyScalar(100).add(new THREE.Vector3(0,8,0));camera.lookAt(0,8,0);camera.updateMatrixWorld();
    capture(camera,null);},
  dispose(){
    if(disposed)return;
    disposed=true;window.labReady=false;
    let cleanupFailed=false,cleanupError;
    const cleanup=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    cleanup(()=>far.dispose());
    cleanup(()=>geometry.dispose());
    cleanup(()=>material.dispose());
    cleanup(()=>litMaterial.dispose());
    cleanup(()=>target.dispose());
    cleanup(()=>renderer.dispose());
    if(cleanupFailed)throw cleanupError;
  },
};
window.labReady=true;
