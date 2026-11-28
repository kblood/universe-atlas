import * as THREE from 'three';
import {ForestImpostors} from '../src/forest-impostor.ts';
import {forestMeshBufferFootprint} from '../src/forest-resource-accounting.ts';
import {treeQuaternion,createLegacyTreeGeometry} from '../src/tree-shape.ts';
const worker=new Worker(new URL('./forest-impostor-field-worker.mjs',import.meta.url),{type:'module'});
const data=await new Promise((resolve,reject)=>{
  let settled=false;
  function settle(succeeded,value){
    if(settled)return;
    settled=true;
    worker.onmessage=null;worker.onerror=null;worker.onmessageerror=null;
    try{worker.terminate();}
    catch(error){if(succeeded){reject(error);return;}}
    if(succeeded)resolve(value);else reject(value);
  }
  worker.onmessage=({data})=>data.error?settle(false,Error(data.error)):settle(true,data);
  worker.onerror=event=>settle(false,event.error??(event.message?Error(event.message):event));
  worker.onmessageerror=event=>settle(false,event.error??new Error(event.message||'Forest field worker startup message could not be deserialized',{cause:event}));
});
// super-three requests an alpha canvas even when its alpha option is false.
// The game composites through its postprocess target. This isolated lab uses
// an explicitly opaque context so A2C alpha is not composited over page white.
const canvas=document.createElement('canvas'),context=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:true});
if(!context)throw Error('Forest field lab requires a WebGL2 context');
let contextLost=false,contextLossEvents=0;
canvas.addEventListener('webglcontextlost',()=>{contextLost=true;contextLossEvents++;});
function contextStatus(){
  contextLost=contextLost||context.isContextLost();
  return {lost:contextLost,lossEvents:contextLossEvents};
}
function assertContext(){if(contextStatus().lost)throw Error('Forest field lab WebGL context was lost; benchmark measurements are invalid');}
const renderer=new THREE.WebGLRenderer({canvas,context,logarithmicDepthBuffer:true});
renderer.setSize(1440,900);renderer.setClearColor(0x91acc3);renderer.outputColorSpace=THREE.SRGBColorSpace;document.body.append(renderer.domElement);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(55,1440/900,.1,20000);
const sun=new THREE.DirectionalLight(0xfff4de,2.5);sun.position.set(1000,1800,800);scene.add(sun,new THREE.AmbientLight(0xb2c7e0,.8));
const count=data.records.length/9,far=new ForestImpostors(count),geometry=createLegacyTreeGeometry(0);
const reference=new THREE.InstancedMesh(geometry,new THREE.MeshLambertMaterial({vertexColors:true}),count);reference.frustumCulled=false;
const frame=new THREE.Matrix4().makeBasis(new THREE.Vector3(...data.east),new THREE.Vector3(...data.center),new THREE.Vector3(...data.north));
const inverseFrame=frame.clone().invert(),frameRotation=new THREE.Quaternion().setFromRotationMatrix(inverseFrame);
const origin=new THREE.Vector3(...data.center).multiplyScalar(data.radiusM+data.ground);
const direction=new THREE.Vector3(),position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scratch=new THREE.Quaternion(),matrix=new THREE.Matrix4(),scale=new THREE.Vector3(),color=new THREE.Color();
for(let i=0;i<count;i++){
  const p=data.records.subarray(i*9,i*9+9);direction.set(p[1],p[2],p[3]);position.copy(direction).multiplyScalar(data.radiusM+p[7]).sub(origin).applyMatrix4(inverseFrame);
  treeQuaternion(direction,p[6],rotation,scratch);rotation.premultiply(frameRotation);
  far.write(i,position,p[5],rotation,p[4],p[7]);matrix.compose(position,rotation,scale.setScalar(p[5]));reference.setMatrixAt(i,matrix);reference.setColorAt(i,color.setRGB(.8+p[4]*.2,.85+p[4]*.15,.75+p[4]*.25));
}
far.commit();scene.add(far.mesh,reference);
const groundGeometry=new THREE.BufferGeometry(),indices=[];groundGeometry.setAttribute('position',new THREE.BufferAttribute(data.terrain,3));
for(let y=0;y<data.size-1;y++)for(let x=0;x<data.size-1;x++){const a=y*data.size+x,b=a+1,c=a+data.size,d=c+1;indices.push(a,c,b,b,c,d);}
groundGeometry.setIndex(indices);groundGeometry.computeVertexNormals();const ground=new THREE.Mesh(groundGeometry,new THREE.MeshLambertMaterial({color:0x6a7543,side:THREE.DoubleSide}));scene.add(ground);
const gl=renderer.getContext(),timer=gl.getExtension('EXT_disjoint_timer_query_webgl2');
const NEXT_FRAME_TIMEOUT_MS=30_000;
const nextFrame=()=>new Promise((resolve,reject)=>{
  let settled=false,deadline,rafId;
  const finish=(succeeded,value)=>{
    if(settled)return;
    settled=true;
    let cleanupFailed=false,cleanupError;
    const cleanup=action=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    cleanup(()=>{if(deadline!==undefined)clearTimeout(deadline);});
    cleanup(()=>{if(rafId!==undefined)cancelAnimationFrame(rafId);});
    deadline=undefined;rafId=undefined;
    if(!succeeded)reject(value);else if(cleanupFailed)reject(cleanupError);else resolve(value);
  };
  try{
    deadline=setTimeout(()=>finish(false,new Error(`Forest field benchmark animation frame wait timed out after ${NEXT_FRAME_TIMEOUT_MS} ms`)),NEXT_FRAME_TIMEOUT_MS);
    // Even synchronous scheduling shims must not leave a late timer or frame behind.
    if(settled){clearTimeout(deadline);deadline=undefined;return;}
    rafId=requestAnimationFrame(timestamp=>finish(true,timestamp));
    if(settled){cancelAnimationFrame(rafId);rafId=undefined;}
  }catch(error){finish(false,error);}
});
const percentile=(a,p)=>[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.floor(a.length*p))];
function render(){assertContext();renderer.render(scene,camera);assertContext();}
let benchmarkActive=false,disposed=false;
function requireBenchmarkIdle(){if(benchmarkActive)throw Error('Forest field benchmark is active; competing benchmark/show/dispose calls are unavailable until it settles');}
function requireActive(){if(disposed)throw new Error('Forest field lab is disposed; reload before showing or benchmarking it');}
function validateViewArguments(useFar,height){
  if(typeof useFar!=='boolean')throw new TypeError('Forest field view useFar must be a boolean');
  if(typeof height!=='number'||!Number.isFinite(height))throw new TypeError('Forest field view height must be a finite number');
}
function configureView(useFar,height=120){reference.visible=!useFar;far.mesh.visible=useFar;camera.position.set(0,height,0);camera.lookAt(0,height*.15,-2000);camera.updateMatrixWorld();}
function show(useFar,height=120){requireActive();requireBenchmarkIdle();validateViewArguments(useFar,height);configureView(useFar,height);render();}
async function benchmark(useFar,height=120){
  requireActive();requireBenchmarkIdle();validateViewArguments(useFar,height);benchmarkActive=true;
  try{
    const cpu=[],gpu=[],frames=[];
    const gpuMeasurement={support:Boolean(timer),status:timer?'incomplete':'unavailable',expected:timer?40:0,allocated:0,collected:0,allocationFailures:0,timeouts:0,disjoint:0,invalidResults:0,reason:timer?null:'EXT_disjoint_timer_query_webgl2 unavailable'};
    configureView(useFar,height);render();for(let i=0;i<10;i++){await nextFrame();render();}
    for(let i=0;i<40;i++){
      await nextFrame();assertContext();
      if(timer&&gl.getQuery(timer.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)!==null)throw new Error('Forest field benchmark cannot measure while an external GPU timer query is active');
      const query=timer?gl.createQuery():null;let queryActive=false;
      if(timer){if(query)gpuMeasurement.allocated++;else gpuMeasurement.allocationFailures++;}
      try{
        if(query){gl.beginQuery(timer.TIME_ELAPSED_EXT,query);queryActive=true;}
        const start=performance.now();renderer.render(scene,camera);const cpuSubmitMs=performance.now()-start;assertContext();cpu.push(cpuSubmitMs);
        if(query){gl.endQuery(timer.TIME_ELAPSED_EXT);queryActive=false;gl.flush();let available=false;
          for(let poll=0;poll<120&&!available;poll++){await nextFrame();assertContext();available=gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE);}
          if(!available)gpuMeasurement.timeouts++;
          else if(gl.getParameter(timer.GPU_DISJOINT_EXT))gpuMeasurement.disjoint++;
          else{
            const elapsedNs=gl.getQueryParameter(query,gl.QUERY_RESULT),elapsedMs=elapsedNs/1e6;
            if(Number.isFinite(elapsedNs)&&elapsedNs>=0&&Number.isFinite(elapsedMs))gpu.push(elapsedMs);
            else gpuMeasurement.invalidResults++;
          }
        }
        assertContext();
        frames.push(performance.now()-start);
      }finally{
        if(query){
          try{if(queryActive&&!gl.isContextLost()&&gl.getQuery(timer.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)===query)gl.endQuery(timer.TIME_ELAPSED_EXT);}
          finally{gl.deleteQuery(query);}
        }
      }
    }
    gpuMeasurement.collected=gpu.length;
    if(timer){
      gpuMeasurement.status=gpu.length===gpuMeasurement.expected?'complete':'incomplete';
      gpuMeasurement.reason=gpuMeasurement.status==='complete'?null:[
        gpuMeasurement.allocationFailures?`${gpuMeasurement.allocationFailures} query allocations failed`:null,
        gpuMeasurement.timeouts?`${gpuMeasurement.timeouts} queries exceeded the 120-frame polling bound`:null,
        gpuMeasurement.disjoint?`${gpuMeasurement.disjoint} query results were disjoint`:null,
        gpuMeasurement.invalidResults?`${gpuMeasurement.invalidResults} query results were invalid`:null,
      ].filter(Boolean).join('; ');
    }
    // Elapsed samples include asynchronous timer polling; they are not game frame times.
    return {useFar,height,samples:cpu.length,cpuSubmitMs:{p50:percentile(cpu,.5),p95:percentile(cpu,.95)},frameElapsedMs:{samples:frames.length,p50:percentile(frames,.5),p95:percentile(frames,.95)},gpuMeasurement,gpuMs:gpuMeasurement.status==='complete'?{samples:gpu.length,p50:percentile(gpu,.5),p95:percentile(gpu,.95)}:null,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  }finally{benchmarkActive=false;}
}
const ext=gl.getExtension('WEBGL_debug_renderer_info');
window.fieldLab={renderer,scene,camera,far,reference,show,benchmark,contextStatus,summary:{bodyId:data.bodyId,trees:count,patches:data.patches,workerMs:data.workerMs,cache:data.cache,renderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unavailable',instanceBytes:forestMeshBufferFootprint([far.mesh]).instanceBytes},dispose(){requireBenchmarkIdle();if(disposed)return;disposed=true;window.fieldReady=false;far.dispose();geometry.dispose();reference.material.dispose();groundGeometry.dispose();ground.material.dispose();renderer.dispose();}};
show(true);window.fieldReady=true;
