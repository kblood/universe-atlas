import * as THREE from 'three';
import {FaunaFieldRenderer} from '../src/fauna-field-renderer.ts';
import {FaunaSkinnedBatch,FaunaBonePaletteWriter} from '../src/fauna-skinned-batch.ts';
import {FaunaLodPoseWriter} from '../src/fauna-lod-pose.ts';
import {faunaMemberActivityAtWorldNs} from '../src/fauna-runtime.ts';
import {createFaunaMaterial} from '../src/fauna-material.ts';
import {faunaBodyGeometry} from '../src/fauna-near-rig.ts';
const streaming=new URLSearchParams(location.search),paletteRingSize=Number(streaming.get('paletteRingSize')||1),paletteUploadMode=streaming.get('paletteUploadMode')||'full',compactMode=streaming.get('compact');
const dataPath=streaming.get('data')||'/test-results/body-lod-assets/data.json',label=document.getElementById('label');
const movingStride=Number(streaming.get('movingStride')||1);
if(!Number.isInteger(movingStride)||movingStride<1||movingStride>128){const message='Invalid moving stride. Use an integer from 1 to 128.';label.textContent=message;throw new RangeError(message);}
if(![1,2,3].includes(paletteRingSize)){const message='Invalid paletteRingSize. Use 1, 2 or 3.';label.textContent=message;throw new RangeError(message);}
if(!['full','adaptive-rows'].includes(paletteUploadMode)){const message='Invalid paletteUploadMode. Use full or adaptive-rows.';label.textContent=message;throw new RangeError(message);}
if(compactMode&&!['float','packed'].includes(compactMode)){const message='Invalid compact. Use float or packed; an omitted or empty value disables it.';label.textContent=message;throw new RangeError(message);}
label.textContent=`Loading Fauna LOD fixture: ${dataPath}`;
let data;
try{
  const response=await fetch(dataPath);
  if(!response.ok)throw new Error(`HTTP ${response.status}${response.statusText?' '+response.statusText:''}`);
  data=await response.json();
  if(!data||!Array.isArray(data.rows)||data.rows.length===0)throw new Error('Expected a JSON object with a nonempty rows array');
  if(!data.rows.every(row=>row!==null&&typeof row==='object'&&!Array.isArray(row)&&row.genome!==null&&typeof row.genome==='object'&&!Array.isArray(row.genome)))throw new Error('Expected every rows entry to be an object with a non-null genome object');
}catch(error){
  label.textContent=`Unable to load Fauna LOD fixture: ${dataPath}\n${error instanceof Error?error.message:String(error)}\nProvide fixture JSON with ?data=/path/to/data.json.`;
  throw error;
}
let method='existing-qem';
function methodRows(next){
  return data.rows.map(row=>{
    if(!row.chains)return row;
    const chain=row.chains.find(c=>c.method===next);
    if(!chain)throw new Error('Unknown frozen LOD method '+next);
    return {...row,name:row.id,levels:chain.levels.map(l=>({...l,plan:row.plan}))};
  });
}
const CrispBatch=compactMode?(await import('../src/fauna-planet-crisp-batch.ts')).FaunaPlanetCrispBatch:null;
function crispGeometry(row,target){
const level=row.crispLevels?.find(l=>l.target===target);
if(!level)throw new Error('Missing compact LOD target '+target);
const basis=compactMode==='float'?level.crispFloat:level.crispPacked;
if(!basis||!['c0','c1','c2','sample','clip'].every(key=>Array.isArray(basis[key])))throw new Error('Missing or invalid compact basis for target '+target);
const geometry=decode({...level,plan:row.plan});
return {...basis,sourceGeometry:geometry,source:{plan:row.plan},c0:new (compactMode==='float'?Float32Array:Int16Array)(basis.c0),c1:new (compactMode==='float'?Float32Array:Int16Array)(basis.c1),c2:new (compactMode==='float'?Float32Array:Int16Array)(basis.c2),sample:new Float32Array(basis.sample),clip:new Uint8Array(basis.clip)};}
let renderer;
try{renderer=new THREE.WebGLRenderer({antialias:false});}
catch(error){label.textContent=`WebGL could not be initialized for the Fauna LOD fixture. Enable WebGL and reload this page.\n${error instanceof Error?error.message:String(error)}`;throw error;}
renderer.setSize(1440,1000);renderer.setPixelRatio(1);
renderer.shadowMap.enabled=true;document.body.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#242b34');
scene.add(new THREE.HemisphereLight(0xeaf5ff,0x2b241d,2));
const light=new THREE.DirectionalLight(0xfff0dc,3);light.position.set(35,90,55);light.castShadow=true;
light.shadow.mapSize.set(1024,1024);light.shadow.camera.left=-80;light.shadow.camera.right=80;light.shadow.camera.top=130;light.shadow.camera.bottom=-80;light.shadow.camera.far=250;scene.add(light);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,220),new THREE.MeshStandardMaterial({color:'#69735d',roughness:1}));
ground.rotation.x=-Math.PI/2;ground.position.set(30,-.02,55);ground.receiveShadow=true;scene.add(ground);
const camera=new THREE.PerspectiveCamera(48,1.44,.1,500);camera.position.set(32,85,165);camera.lookAt(32,0,62);
let active=null,mode='body2',target=500,count=512,paused=true,frame=0,lastCpu=null,poseMode='canonical',handles=[],restPose=false,applied=null;
let updateFresh=false,renderFresh=false,measurementState='pending-update',contextRevision=0;
let frameFailure=null,frameLabel=label.textContent,contextFramePending=false;
function syncFixtureLabel(){
  const state=measurementState==='context-lost'||renderer.getContext().isContextLost()?'WebGL context lost; measurements unavailable.':[frameFailure,contextFramePending?'Waiting for a complete update/render after the WebGL context change; measurements unavailable.':null].filter(Boolean).join('\n');
  const text=frameLabel+(state?`\n${state}`:'');if(label.textContent!==text)label.textContent=text;
}
function frameErrorDetail(error){try{return error instanceof Error?error.message:String(error);}catch{return 'Unprintable thrown value';}}
function invalidateMeasurements(invalidateUpdate=true,state){
  renderFresh=false;
  if(invalidateUpdate){updateFresh=false;lastCpu=null;}
  measurementState=state??(updateFresh?'pending-render':'pending-update');
}
function syncContextFreshness(){
  if(renderer.getContext().isContextLost()){contextFramePending=true;invalidateMeasurements(true,'context-lost');syncFixtureLabel();return false;}
  return true;
}
renderer.domElement.addEventListener('webglcontextlost',()=>{contextRevision++;contextFramePending=true;invalidateMeasurements(true,'context-lost');syncFixtureLabel();});
renderer.domElement.addEventListener('webglcontextrestored',()=>{contextRevision++;contextFramePending=true;invalidateMeasurements();syncFixtureLabel();});
const origin=new THREE.Vector3(),root=new THREE.Matrix4(),restIdentity=new THREE.Matrix4(),writer=new FaunaBonePaletteWriter(),cheap=new FaunaLodPoseWriter();
const members=Array.from({length:512},(_,i)=>({id:'lab/'+i,anchorOffsetX:0,anchorOffsetZ:0,orbitRadiusM:4,
  orbitAngularSpeed:.1,orbitPhase:i*.1,gaitPeriodS:12}));
const keys=members.map(()=>({})),palettes=members.map(()=>new Float32Array(22*16));
const decode=l=>({...l,positions:new Float32Array(l.positions),normals:new Float32Array(l.normals),colors:new Uint8Array(l.colors),
  skinIndex:new Uint8Array(l.skinIndex),skinWeight:new Uint8Array(l.skinWeight),index:new Uint16Array(l.index)});
function choose(next,nextTarget=500,n=512,nextMethod=method){
  if(typeof next!=='string'||(next!=='body2'&&next!=='source'&&next!=='derived'))throw new Error('Unsupported Fauna LOD mode; expected body2, source or derived');
  if(!Number.isInteger(n)||n<1||n>members.length)throw new RangeError(`Animal count must be an integer from 1 to ${members.length}`);
  if(next==='source'&&n!==6)throw new Error('Full source is a six-specimen rest gallery, not a field renderer');
  const derived=next!=='body2'&&next!=='source';
  const rows=!derived?data.rows:compactMode?data.rows.map(row=>({...row,name:row.id??row.name,levels:row.crispLevels?.map(l=>({...l,plan:row.plan}))})):methodRows(nextMethod),levels=!derived?[]:rows.map(row=>{
    const level=row.levels?.find(l=>l.target===nextTarget);
    if(!level)throw new Error(`Missing ${compactMode?'compact ':''}LOD target `+nextTarget);
    return level;
  });
  let candidate=null,nextHandles=[],nextApplied;
  try{
    if(next==='body2')candidate=new FaunaFieldRenderer({bodyPlan:true});
    else if(next==='source'){
      const group=new THREE.Group(),resources=[];
      candidate={group,dispose(){resources.forEach(resource=>resource.dispose());group.clear();group.removeFromParent();}};
      for(let i=0;i<n;i++){
        const d=decode(rows[i].source),bones=d.plan.bones.map(()=>new THREE.Bone());
        d.plan.bones.forEach((b,j)=>{const parent=b.parent>=0?d.plan.bones[b.parent].rest:[0,0,0];bones[j].position.set(...b.rest.map((v,k)=>v-parent[k]));if(b.parent>=0)bones[b.parent].add(bones[j]);});
        bones[0].updateMatrixWorld(true);
        const skeleton=new THREE.Skeleton(bones,d.plan.bones.map(b=>new THREE.Matrix4().makeTranslation(-b.rest[0],-b.rest[1],-b.rest[2])));
        resources.push(skeleton);
        const geometry=faunaBodyGeometry(d);resources.push(geometry);
        const material=createFaunaMaterial(true);resources.push(material);
        const mesh=new THREE.SkinnedMesh(geometry,material);mesh.bindMode=THREE.DetachedBindMode;mesh.bind(skeleton,new THREE.Matrix4());
        mesh.position.x=i*4;mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
      }
    }
    else if(compactMode){candidate=new CrispBatch({cacheMode:'atlas-owned',basisStorage:compactMode==='float'?'float32':'packed-snorm16',capacity:n,maxVerticesPerAnimal:500,maxIndicesPerAnimal:1500,paletteRingSize,paletteUploadMode});
      for(let i=0;i<n;i++){const key='individual/'+i;if(!candidate.registerGeometry(key,crispGeometry(rows[i%rows.length],nextTarget))||!candidate.prepareAnimal(members[i].id,key))throw new Error('Unique-key compact admission failed '+i);}
      nextHandles=members.slice(0,n).map((m,i)=>cheap.prepare(levels[i%rows.length].plan,m));
    }
    else{candidate=new FaunaSkinnedBatch({capacity:n,maxVerticesPerAnimal:nextTarget===1500?900:nextTarget===500?500:200,maxIndicesPerAnimal:nextTarget*3,maxGeometryEntries:rows.length,maxBufferBytes:n>128?64*1024*1024:16*1024*1024,paletteRingSize,paletteUploadMode});
      levels.forEach((l,i)=>{if(!candidate.registerGeometry('sample/'+i,decode(l)))throw new Error('LOD admission failed');});
      for(let i=0;i<n;i++)if(!candidate.prepareAnimal(members[i].id,'sample/'+(i%rows.length)))throw new Error('Actor admission failed');
      nextHandles=members.slice(0,n).map((m,i)=>cheap.prepare(levels[i%rows.length].plan,m));
    }
    nextApplied={method:derived?(compactMode?'joint-constrained-qem':nextMethod):null,
      geometrySource:derived?(compactMode?'crispLevels':'levels'):next,
      rows:rows.map((r,i)=>({name:r.name??r.id,genome:r.genome,level:derived?levels[i].quality??null:null}))};
  }catch(error){
    candidate?.group.removeFromParent();
    candidate?.dispose();
    throw error;
  }
  const previous=active;
  scene.add(candidate.group);
  data.rows=rows;method=nextMethod;active=candidate;mode=next;target=nextTarget;count=n;frame=0;handles=nextHandles;applied=nextApplied;
  // Admission/preparation failures above retain the previous scene and diagnostics.
  invalidateMeasurements();
  previous?.group.removeFromParent();previous?.dispose();
  frameLabel=`Prototype only | ${mode==='body2'?'current body2 four primitive batches':mode==='source'?'loaded full source':`derived target ${target}`} | ${count} animals`;syncFixtureLabel();
}

function update(){const start=performance.now(),seconds=restPose?0:paused?2:++frame/60;
  if(mode==='source'){for(const mesh of active.group.children)mesh.skeleton.update();lastCpu=performance.now()-start;return;}
  active.beginFrame(origin);
  for(let i=0;i<count;i++){
    const row=data.rows[i%data.rows.length],memberSeconds=restPose?0:paused||i%movingStride?2:seconds,
      activity=faunaMemberActivityAtWorldNs(members[i],BigInt(Math.round(memberSeconds*1e9)));
    root.makeTranslation((i%16)*4,0,Math.floor(i/16)*4);
    if(mode==='body2')active.submit(row.genome,root,memberSeconds,restPose?'idle':activity.pose.gait,30,keys[i],restPose?0:activity.stateS);
    else{const level=row.levels.find(l=>l.target===target),palette=palettes[i];
      if(restPose)for(let bone=0;bone<22;bone++)restIdentity.toArray(palette,bone*16);
      else if(poseMode==='approximate')cheap.write(handles[i],activity,memberSeconds,palette);
      else writer.pose({member:members[i],activity,ground:()=>0,rigSeconds:memberSeconds},level.plan,palette);
      active.submit(members[i].id,root,palette);}
  }active.endFrame();lastCpu=performance.now()-start;
}
choose('body2');renderer.setAnimationLoop(()=>{
  const frameContextRevision=contextRevision;
  let phase='update';
  try{
    update();
    if(!syncContextFreshness()||contextRevision!==frameContextRevision)return;
    // The GPU benchmark reads info().lastCpu inside its renderer.render wrapper.
    // A completed update is valid before the render-counter channel is fresh.
    updateFresh=true;if(!renderFresh)measurementState='pending-render';
    phase='render';renderer.render(scene,camera);
    if(!syncContextFreshness()||contextRevision!==frameContextRevision)return;
    renderFresh=true;measurementState='current';
    if(frameFailure!==null||contextFramePending){frameFailure=null;contextFramePending=false;syncFixtureLabel();}
  }catch(error){
    if(!syncContextFreshness()||contextRevision!==frameContextRevision)return;
    invalidateMeasurements(phase==='update',`${phase}-failed`);
    const message=`${phase} failed: ${frameErrorDetail(error)} | retrying next frame`;
    if(frameFailure===null)console.error(`Fauna LOD frame failure: ${message}`);
    if(frameFailure!==message){frameFailure=message;syncFixtureLabel();}
    return;
  }
});
window.__lodLab={renderer,scene,camera,choose,
  setPaused(value){if(paused!==value){paused=value;invalidateMeasurements();}},
  setPoseMode(value){if(value!=='canonical'&&value!=='approximate')throw new Error('Unsupported Fauna LOD pose mode; expected canonical or approximate');poseMode=value;handles.forEach(h=>cheap.invalidate(h));invalidateMeasurements();},
  setRestPose(value){restPose=value;handles.forEach(h=>cheap.invalidate(h));invalidateMeasurements();},
  closeup(sample=0){if(!Number.isInteger(sample)||sample<0||sample>=6)throw new RangeError('Fauna LOD closeup sample must be an integer from 0 to 5');choose(mode,target,6);camera.position.set(sample*4+7,3.5,9);camera.lookAt(sample*4,1,0);invalidateMeasurements(false);},
  field(){const rows=Math.ceil(count/16),z=(rows-1)*2;camera.position.set(32,count>128?85:45,z+(count>128?103:75));camera.lookAt(32,0,z);invalidateMeasurements(false);},
  info(){
    syncContextFreshness();
    return {mode,...applied,poseMode,target,count,lastCpu:updateFresh?lastCpu:null,
      measurementFresh:updateFresh&&renderFresh,measurementState,updateFresh,renderFresh,
      sourceModuleDigest:data.moduleDigest,render:{calls:renderFresh?renderer.info.render.calls:null,triangles:renderFresh?renderer.info.render.triangles:null},
      batches:active.group.children.map(m=>({name:m.name,instances:m.count,triangles:(m.geometry.index?.count||m.geometry.attributes.position.count)/3})),
      backend:active.diagnostics?.()};
  }};
