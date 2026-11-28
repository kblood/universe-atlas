import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {biosphereAt, generateBiosphere, MIN_DATE_MYR, MAX_DATE_MYR, type BiosphereWorld, type DatedBiosphere, type PlanetProfile, type Species} from "./biosphere-model.ts";
import {createCreatureRig, creatureTerrainHeight, type CreatureGait, type CreaturePoseDiagnostics, type CreatureRig, type TerrainKind} from "./creature-rig.ts";
import {individualCreatureGenome, realisticIndividualCreatureGenome, type CreatureGenome} from "./creature-model.ts";
import {type FaunaMorphologyFamily} from "./fauna-appearance.ts";
import {createFaunaSkinInspector} from "./fauna-skin-inspector.ts";
import {CATALOGUE_EPOCH_NS} from "./world-time.ts";
import {planetAnimalDefinition} from "#creature-kit/planet";
import {parseCreatureLabState, canonicalizeCreatureLabSeed, creatureLabUrl, creatureLabReplayInputError, creatureLabComposerInputError, creatureLabTemplateMismatch, creatureLabInputNotices, creatureLabLightInputError, type CreatureLabState, type SkinPose} from "./creature-lab-state.ts";
import {createComposerLab, type ComposerEyeFrame} from "./creature-lab-composer.ts";
import {loadFaunaTemplate, FAUNA_TEMPLATE_CONTROLS, type FaunaTemplateValues} from "./fauna-template.ts";
import {createFaunaTemplateInspector, type FaunaTemplateInspector, type LoadedFaunaTemplate} from "./fauna-template-inspector.ts";
import {DEER_INDIVIDUAL_RECIPE, applyDeerIndividualRecipe, templateMorphLocks, type TemplateRecipe, type TemplateIndividualIdentity} from "./fauna-template-phenotype.ts";
import {fitFaunaReviewShadow, FAUNA_REVIEW_SHADOWS} from "./fauna-review-lighting.ts";
import {applyFaunaReviewLighting, FAUNA_REVIEW_PRESETS, FAUNA_REVIEW_PRESET_IDS, faunaReviewFillKeyRatio, isFaunaReviewPresetId, type FaunaReviewPresetId} from "./fauna-review-environment.ts";
import {faunaTemplateRevisionLocation} from "./fauna-template-revisions.ts";
import "./creature-lab.css";

type Mode="gallery"|"anatomy"|"arena"|"ancestry"|"skin"|"composer";
type Growth="adult"|"juvenile";
type LabRig=CreatureRig & Partial<Pick<FaunaTemplateInspector,"bounds"|"diagnostics"|"setMorphs">>;
type AnimalSpecies=Species&{creature:CreatureGenome};
const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;"," ":" "}[c]??({"\"":"&quot;","'":"&#39;"}[c]??c)));
const clone=<T>(v:T):T=>structuredClone(v);
const initialState=parseCreatureLabState(location.search);
const seed=$<HTMLInputElement>("seed"),profile=$<HTMLSelectElement>("profile"),date=$<HTMLInputElement>("date-myr"),speciesSelect=$<HTMLSelectElement>("species"),modeSelect=$<HTMLSelectElement>("mode");
const gaitSelect=$<HTMLSelectElement>("gait"),terrainSelect=$<HTMLSelectElement>("terrain"),crowdSelect=$<HTMLSelectElement>("crowd"),timeSlider=$<HTMLInputElement>("time"),normalize=$<HTMLInputElement>("normalize"),skeleton=$<HTMLInputElement>("skeleton"),neutral=$<HTMLInputElement>("neutral"),variant=$<HTMLSelectElement>("variant"),growth=$<HTMLSelectElement>("growth");
const skinSource=$<HTMLSelectElement>("skin-source"),skinReframe=$<HTMLButtonElement>("skin-reframe"),skinSwap=$<HTMLButtonElement>("skin-swap");
const morphControls=Object.fromEntries(FAUNA_TEMPLATE_CONTROLS.map(id=>[id,$<HTMLInputElement>(`morph-${id}`)])) as Record<typeof FAUNA_TEMPLATE_CONTROLS[number],HTMLInputElement>;
const morphLocks=Object.fromEntries(FAUNA_TEMPLATE_CONTROLS.map(id=>[id,$<HTMLInputElement>(`lock-${id}`)])) as typeof morphControls;
let templateRecipe:TemplateRecipe=initialState.templateRecipe,lastRecipeIdentity:string|undefined;
for(const id of templateMorphLocks(initialState.morphLocks))morphLocks[id].checked=true;
const skinFamily=$<HTMLSelectElement>("skin-family"),skinView=$<HTMLSelectElement>("skin-view");
const skinFocus=$<HTMLSelectElement>("skin-focus"),skinPose=$<HTMLSelectElement>("skin-pose"),skinTime=$<HTMLInputElement>("skin-time"),skinCompare=$<HTMLInputElement>("skin-compare"),compareVariant=$<HTMLSelectElement>("compare-variant"),compareGrowth=$<HTMLSelectElement>("compare-growth");
seed.value=initialState.seed;profile.value=initialState.profile;gaitSelect.value=initialState.gait;terrainSelect.value=initialState.terrain;crowdSelect.value=String(initialState.actorCount);let requestedSpecies=initialState.species;let requestedSpeciesUnavailable=false;
skinSource.value=initialState.source;for(const id of FAUNA_TEMPLATE_CONTROLS)morphControls[id].value=String(initialState[id]);
skinFamily.value=initialState.family;skinView.value=initialState.view;variant.value=String(initialState.variant);growth.value=initialState.growth;skinFocus.value=initialState.frame;skinPose.value=initialState.pose;skinTime.value=String(initialState.time);skinCompare.checked=initialState.compare;compareVariant.value=String(initialState.compareVariant);compareGrowth.value=initialState.compareGrowth;neutral.checked=initialState.neutral;skeleton.checked=initialState.skeleton;normalize.checked=initialState.normalize;

const scene=new THREE.Scene(); scene.background=new THREE.Color("#08131a"); scene.fog=null;
const camera=new THREE.PerspectiveCamera(47,1,.05,280);
let renderer:THREE.WebGLRenderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});}
catch(cause){const detail=cause instanceof Error?cause.message:String(cause),message=`WebGL unavailable. Creature Lab controls are disabled. ${detail}`;$("status").textContent=message;$("notice").hidden=false;$("notice").textContent=message;document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>("input,select,button").forEach(control=>{control.disabled=true;});throw cause;}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;$("viewport").append(renderer.domElement);
renderer.domElement.tabIndex=0;renderer.domElement.setAttribute("aria-label","Creature Lab 3D specimen preview");renderer.domElement.setAttribute("aria-describedby","camera-controls-help");
const controls=new OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.dampingFactor=.075;controls.minDistance=2;controls.maxDistance=180;controls.maxPolarAngle=Math.PI*.49;
let userAdjustedCamera=false;
function cameraInputAvailable(){return controls.enabled&&specimenReadyForMeasurement()&&!document.hidden&&previewState==="available"&&!renderer.getContext().isContextLost();}
function skinReframeAvailable(){return mode==="skin"&&cameraInputAvailable()&&rigs.length>0;}
function skinSwapAvailable(){return ready&&!error&&mode==="skin"&&cameraInputAvailable()&&skinCompare.checked&&!wantsTemplate()&&rigs.length===2&&rigs.every(r=>r.source==="procedural")&&(variant.value!==compareVariant.value||growth.value!==compareGrowth.value);}
function syncSkinReframe(){skinReframe.disabled=!skinReframeAvailable();skinSwap.disabled=!skinSwapAvailable();syncPreviewSave();}
let controlsBeforePreviewRecovery:boolean|undefined;
function suspendCameraControlsForPreviewRecovery(){
 if(controlsBeforePreviewRecovery===undefined)controlsBeforePreviewRecovery=controls.enabled;
 controls.enabled=false;syncSkinReframe();
}
function resumeCameraControlsAfterPreviewRecovery(){
 if(controlsBeforePreviewRecovery!==undefined){controls.enabled=controlsBeforePreviewRecovery;controlsBeforePreviewRecovery=undefined;}
 syncSkinReframe();
}
renderer.domElement.addEventListener("keydown",event=>{
 const arrowKey=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.code),plainPageKey=(event.code==="PageUp"||event.code==="PageDown")&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey;
 if(!arrowKey&&!plainPageKey)return;
 if(!cameraInputAvailable()){event.preventDefault();event.stopImmediatePropagation();return;}
 userAdjustedCamera=true;invalidateRendererMeasurement();
},{capture:true});
controls.listenToKeyEvents(renderer.domElement);
renderer.domElement.addEventListener("keydown",event=>{
 if(!cameraInputAvailable()||(event.code!=="PageUp"&&event.code!=="PageDown")||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
 event.preventDefault();camera.position.sub(controls.target).multiplyScalar(event.code==="PageUp"?.9:1.1).add(controls.target);controls.update();
});
controls.addEventListener("start",()=>{userAdjustedCamera=true;invalidateRendererMeasurement();});
// Review lighting: 'studio' is the original Lab rig; planet presets match the in-game surface light.
// Only composer and planet-skin modes offer (and link) a preset; every other mode keeps studio.
const lightSelect=$<HTMLSelectElement>("lighting");lightSelect.innerHTML=FAUNA_REVIEW_PRESET_IDS.map(id=>`<option value="${id}">${esc(FAUNA_REVIEW_PRESETS[id].label)}</option>`).join("");lightSelect.value=initialState.light;
let lightInputError=creatureLabLightInputError(location.search);let inputNotices=creatureLabInputNotices(location.search);
const lightingModes=new Set<string>(["composer","skin"]);
let lighting=applyFaunaReviewLighting(scene,"studio"),key=lighting.key;renderer.toneMappingExposure=lighting.preset.exposure;
function effectiveLight():FaunaReviewPresetId{return lightingModes.has(mode)&&isFaunaReviewPresetId(lightSelect.value)?lightSelect.value:"studio";}
/** Swaps the light rig when the effective preset changes; keeps shadow casting and refits the shadow frustum. */
function applyLighting(){
 const id=effectiveLight();$("lighting-row").hidden=!lightingModes.has(mode);if(lighting.preset.id===id)return;
 retireSpecimenShare();invalidateRendererMeasurement();
 const cast=key.castShadow;lighting.dispose();lighting=applyFaunaReviewLighting(scene,id);key=lighting.key;key.castShadow=cast;renderer.toneMappingExposure=lighting.preset.exposure;
 if(terrainMesh&&!(mode==="arena"&&terrain==="steps"))(terrainMesh.material as THREE.MeshStandardMaterial).color.set(groundColor());
 reviewShadowEnvelope.makeEmpty();fitLabShadow(true);metricsPending=true;
}
function groundColor(){return mode==="arena"&&terrain==="steps"?"#4c5550":lightingModes.has(mode)?lighting.preset.ground:"#36504a";}
const worldGroup=new THREE.Group();scene.add(worldGroup);const actorGroup=new THREE.Group();worldGroup.add(actorGroup);
let terrainMesh:THREE.Mesh|undefined,grid:THREE.LineSegments|undefined;
const arenaPosePinned=initialState.mode==="arena"&&new URLSearchParams(location.search).has("time");
function clampArenaTime(value:number){return Math.max(0,Math.min(20,value));}
let world!:BiosphereWorld,dated!:DatedBiosphere,selectedSpeciesId="",mode:Mode=initialState.mode,ready=false,error="",time=initialState.time,playing=!arenaPosePinned,skinPlaying=false,gait:CreatureGait=initialState.gait,terrain:TerrainKind=initialState.terrain,actorCount:CreatureLabState["actorCount"]=initialState.actorCount,cpuMs:number|null=null,lastFrame=performance.now(),fps:number|null=null,frameN=0,lastFps=lastFrame,metricsPending=true;
let expectedTemplateHash=initialState.assetHash;
let expectedSidecarHash=initialState.sidecarHash,replayInputError=creatureLabReplayInputError(location.search);
// Keep the last verified revision when another mode releases the template cache.
let templateRevision:Pick<CreatureLabState,"assetHash"|"sidecarHash"|"replayVersion">={assetHash:initialState.assetHash,sidecarHash:initialState.sidecarHash,replayVersion:initialState.replayVersion};
let rebuildGeneration=0,shareRequest=0,templateCache:LoadedFaunaTemplate|undefined,templatePromise:Promise<LoadedFaunaTemplate>|undefined;
const arenaPoseValidity:{valid:boolean;generation:number;time:number;gait:CreatureGait;terrain:TerrainKind}={valid:false,generation:-1,time:NaN,gait:initialState.gait,terrain:initialState.terrain};
let cancelSpecimenShare:(()=>void)|undefined;
let previewState:"available"|"unavailable"|"recovering"="available";
let measurementFresh=false,updatingFrameView=false;
function specimenReadyForMeasurement(){return ready&&!error&&(mode!=="composer"||(!composer.building&&!composer.error));}
function rendererMetricsAvailable(){return measurementFresh&&specimenReadyForMeasurement()&&!document.hidden&&previewState==="available"&&!renderer.getContext().isContextLost();}
function rendererSnapshot(){
 const available=rendererMetricsAvailable();
 const effectiveState=renderer.getContext().isContextLost()?"unavailable":previewState;
 return {available,previewState:effectiveState,measurementFresh:available,calls:available?renderer.info.render.calls:null,triangles:available?renderer.info.render.triangles:null,memory:{geometries:available?renderer.info.memory.geometries:null,textures:available?renderer.info.memory.textures:null}};
}
function resetRendererTiming(){cpuMs=null;fps=null;frameN=0;lastFrame=lastFps=performance.now();metricsPending=true;}
function invalidateRendererMeasurement(resetTiming=true){
 measurementFresh=false;
 if(resetTiming)resetRendererTiming();else metricsPending=true;
 if(previewState==="available"&&!renderer.getContext().isContextLost())$("renderer-status").textContent="3D preview available. Renderer measurements pending a successful specimen frame.";
 updateMetrics();
}
function markPreviewUnavailable(){
 cancelPreviewCapture("Preview PNG cancelled: the WebGL context was lost.");
 previewState="unavailable";suspendCameraControlsForPreviewRecovery();invalidateRendererMeasurement();
 $("renderer-status").textContent="3D preview unavailable: WebGL context lost. Waiting for restoration; specimen data and JSON export remain available.";
 updateMetrics();
}
function retireSpecimenShare(){
 shareRequest++;cancelSpecimenShare?.();
 $<HTMLInputElement>("share-link").value="";
 $("share-fallback").hidden=true;
 $("share-status").textContent="";
}
let templateCacheKey="",templatePromiseKey="";
let rigs:{rig:LabRig;source:"procedural"|"blender-reference";offset:THREE.Vector3;species:Species;id:string;genome:CreatureGenome}[]=[];let poses:CreaturePoseDiagnostics[]=[];let displayedSpeciesIds:string[]=[];let followed=new THREE.Vector3(),labelSignature="";
const arenaFollowPosition=new THREE.Vector3(),arenaFollowDelta=new THREE.Vector3();
const creatureLabelPositionScratch=new THREE.Vector3(),creatureLabelBoundsScratch=new THREE.Box3();
const creatureLabelCards=new Map<string,HTMLButtonElement>();
const composer=createComposerLab({group:actorGroup,initial:initialState,inputError:creatureLabComposerInputError(location.search),notices:inputNotices,getTime:()=>time,setTime:t=>{time=t;composer.syncTime(t);invalidateRendererMeasurement();},retireShare:retireSpecimenShare,rebuild:()=>rebuild(),refresh:()=>{updateRigs();invalidateRendererMeasurement();},fit:()=>fitCamera(),
 progress:done=>{if(mode!=="composer")return;invalidateRendererMeasurement();updateRigs();if(done){error=composer.error??"";ready=!error&&composer.hasPreview;fitCamera();applyComposerText();if(error){$("notice").hidden=false;const invalidLink=error.startsWith("Invalid composer link:");$("notice").textContent=`${invalidLink?"Composer link rejected.":"Composer build failed."} ${composer.hasPreview?"The previous successful preview remains visible.":"No preview is available yet."} ${error}`;}else $("notice").hidden=true;}$("status").textContent=composer.status();metricsPending=true;}});

function wantsTemplate(){return mode==="skin"&&skinSource.value==="blender-reference";}
function syncSkinComparisonDetails(){
 const detail=$("skin-comparison-dimensions"),first=$("skin-comparison-first-dimensions"),second=$("skin-comparison-second-dimensions"),difference=$("skin-comparison-difference-dimensions");
 const notes=$("skin-comparison-notes"),firstNotes=$("skin-comparison-first-notes"),secondNotes=$("skin-comparison-second-notes");
 const available=ready&&!error&&mode==="skin"&&skinCompare.checked&&!wantsTemplate()&&rigs.length===2&&rigs.every(r=>r.source==="procedural");
 detail.hidden=!available;
 first.textContent=available?`First: torso ${rigs[0]!.genome.torsoLength.toFixed(2)} m · legs ${rigs[0]!.genome.legLength.toFixed(2)} m · neck ${rigs[0]!.genome.neckLength.toFixed(2)} m · tail ${rigs[0]!.genome.tailLength.toFixed(2)} m`:"";
 second.textContent=available?`Second: torso ${rigs[1]!.genome.torsoLength.toFixed(2)} m · legs ${rigs[1]!.genome.legLength.toFixed(2)} m · neck ${rigs[1]!.genome.neckLength.toFixed(2)} m · tail ${rigs[1]!.genome.tailLength.toFixed(2)} m`:"";
 const signedLength=(value:number)=>{const rounded=value.toFixed(2);return Number(rounded)===0?"0.00":value>0?`+${rounded}`:rounded;};
 difference.textContent=available?`Second − First: torso ${signedLength(rigs[1]!.genome.torsoLength-rigs[0]!.genome.torsoLength)} m · legs ${signedLength(rigs[1]!.genome.legLength-rigs[0]!.genome.legLength)} m · neck ${signedLength(rigs[1]!.genome.neckLength-rigs[0]!.genome.neckLength)} m · tail ${signedLength(rigs[1]!.genome.tailLength-rigs[0]!.genome.tailLength)} m`:"";
 const additionalNotes=(r:typeof rigs[number])=>{
  const baseline=r.species.creature?.mutationLog??[];
  const added=r.genome.mutationLog.filter(note=>!baseline.includes(note));
  return added.length?added.join(" · "):"No additional notes recorded";
 };
 notes.hidden=!available;
 firstNotes.textContent=available?`First: ${additionalNotes(rigs[0]!)}`:"";
 secondNotes.textContent=available?`Second: ${additionalNotes(rigs[1]!)}`:"";
}
function morphValues():FaunaTemplateValues{return Object.fromEntries(FAUNA_TEMPLATE_CONTROLS.map(id=>[id,Number(morphControls[id].value)]));}
function refreshMorphLabels(){for(const id of FAUNA_TEMPLATE_CONTROLS)$("value-"+id).textContent=Number(morphControls[id].value).toFixed(2);refreshRecipeStatus();}
function lockedMorphs(){return FAUNA_TEMPLATE_CONTROLS.filter(id=>morphLocks[id].checked);}
function recipeIdentity():TemplateIndividualIdentity{return {seed:world.seed,profile:world.profile,species:selectedSpeciesId,variant:Number(variant.value),growth:growth.value as Growth};}
function refreshRecipeStatus(){$("template-recipe-status").textContent=`${templateRecipe==="manual"?"Manual shape":"Individual recipe active"} | ${lockedMorphs().length} locked traits`;}
function writeRecipeValues(){const values=applyDeerIndividualRecipe(recipeIdentity(),morphValues(),lockedMorphs());for(const id of FAUNA_TEMPLATE_CONTROLS)morphControls[id].value=String(values[id]);}
function syncIndividualRecipe(){
 if(!wantsTemplate())return;
 const identity=JSON.stringify(recipeIdentity());
 // Saved numeric values are authoritative on the initial load, even with an active recipe.
 if(templateRecipe===DEER_INDIVIDUAL_RECIPE&&lastRecipeIdentity!==undefined&&identity!==lastRecipeIdentity)writeRecipeValues();
 lastRecipeIdentity=identity;
}
async function ensureTemplate(){
 const route=faunaTemplateRevisionLocation("deer-doe-v1",{assetHash:expectedTemplateHash,sidecarHash:expectedSidecarHash}),key=route.relativeRoot;
 if(templateCache&&templateCacheKey===key)return templateCache;
 if(!templatePromise||templatePromiseKey!==key){releaseTemplate();templatePromiseKey=key;const promise=loadFaunaTemplate(new URL(route.runtimePath,location.href).href,new URL(route.sidecarPath,location.href).href).then(value=>{if(templatePromise!==promise){value.dispose();return value;}templateCache=value;templateCacheKey=key;return value;}).finally(()=>{if(templatePromise===promise){templatePromise=undefined;templatePromiseKey="";}});templatePromise=promise;}
 return templatePromise;
}
function releaseTemplate(){templateCache?.dispose();templateCache=undefined;templateCacheKey="";}
function animal(s:Species):s is AnimalSpecies{return s.kind==="animal"&&!!s.creature;}
function animals(){return world.species.filter(animal);}
function selected(){return animals().find(s=>s.id===selectedSpeciesId)||animals()[0];}
function isExtant(s:Species){return dated.stage==="complex"&&dated.species.some(x=>x.id===s.id);}
function linkHeight(x:number,z:number){return creatureTerrainHeight(x,z,mode==="arena"?terrain:"flat");}
function disposeActors(){arenaPoseValidity.valid=false;composer.disposeActors();for(const r of rigs)r.rig.dispose();rigs=[];poses=[];followed.set(0,0,0);actorGroup.clear();}
function disposeTerrain(){if(terrainMesh){worldGroup.remove(terrainMesh);terrainMesh.geometry.dispose();(terrainMesh.material as THREE.Material).dispose();terrainMesh=undefined;}if(grid){worldGroup.remove(grid);grid.geometry.dispose();(grid.material as THREE.Material).dispose();grid=undefined;}}
function buildTerrain(){disposeTerrain();const rangeX=mode==="arena"?220:36,rangeZ=36,pos:number[]=[],idx:number[]=[];const quad=(a:number[],b:number[],c:number[],d:number[])=>{const n=pos.length/3;pos.push(...a,...b,...c,...d);idx.push(n,n+2,n+1,n+1,n+2,n+3);};if(mode==="arena"&&terrain==="steps"){const z0=-rangeZ,z1=rangeZ,bounds=Array.from({length:24},(_,i)=>-.35+.7*(i-11));const tread=(a:number,b:number)=>{const h=linkHeight((a+b)/2,0);quad([a,h,z0],[b,h,z0],[a,h,z1],[b,h,z1]);};tread(-rangeX,bounds[0]!);for(let i=0;i<bounds.length-1;i++)tread(bounds[i]!,bounds[i+1]!);tread(bounds.at(-1)!,rangeX);for(const b of bounds){const lo=linkHeight(b-.001,0),hi=linkHeight(b+.001,0);if(Math.abs(hi-lo)>1e-8)quad([b,lo,z0],[b,lo,z1],[b,hi,z0],[b,hi,z1]);}}else{const stepX=mode==="arena"?4:1,stepZ=mode==="arena"?2:1,nx=Math.floor(rangeX*2/stepX)+1,nz=Math.floor(rangeZ*2/stepZ)+1;for(let iz=0;iz<nz;iz++)for(let ix=0;ix<nx;ix++){const x=-rangeX+ix*stepX,z=-rangeZ+iz*stepZ;pos.push(x,linkHeight(x,z),z);}for(let z=0;z<nz-1;z++)for(let x=0;x<nx-1;x++){const a=z*nx+x;idx.push(a,a+nx,a+1,a+1,a+nx,a+nx+1);}}const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();terrainMesh=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:groundColor(),roughness:1,flatShading:mode==="arena"&&terrain==="steps",side:THREE.DoubleSide}));terrainMesh.receiveShadow=true;worldGroup.add(terrainMesh);const lines:number[]=[];for(let p=-32;p<=32;p+=8){lines.push(p,linkHeight(p,-32)+.012,-32,p,linkHeight(p,32)+.012,32,-32,linkHeight(-32,p)+.012,p,32,linkHeight(32,p)+.012,p);}const lg=new THREE.BufferGeometry();lg.setAttribute("position",new THREE.Float32BufferAttribute(lines,3));grid=new THREE.LineSegments(lg,new THREE.LineBasicMaterial({color:"#9dc1b3",transparent:true,opacity:.25}));worldGroup.add(grid);}
function normalizedScale(s:AnimalSpecies){const g=s.creature;return normalize.checked&&mode!=="arena"&&mode!=="skin"?1/Math.max(.2,g.torsoLength+g.neckLength+g.tailLength):1;}
function addActor(s:AnimalSpecies,id:string,offset:THREE.Vector3,variantNumber=0,stage:Growth="adult",authored=wantsTemplate()){
 const creature=mode==="skin"?realisticIndividualCreatureGenome(s.creature,id,variantNumber,stage,skinFamily.value==="inherited"?undefined:skinFamily.value as FaunaMorphologyFamily):individualCreatureGenome(s.creature,id,variantNumber,stage);
 if(authored&&!templateCache)throw new Error("Blender reference has not loaded");
 const rig:LabRig=authored?createFaunaTemplateInspector(templateCache!,morphValues(),{pose:skinPose.value==="walk"?"walk":skinPose.value==="idle"?"idle":"neutral"}):mode==="skin"?createFaunaSkinInspector(creature,id,{pose:skinPose.value==="neutral"?"idle":skinPose.value as Exclude<SkinPose,"neutral">,...(skinPose.value==="dated"?{referenceWorldNs:CATALOGUE_EPOCH_NS+BigInt(dated.dateNs)}:{})}):createCreatureRig(creature);
 try{rig.group.position.copy(offset);rig.group.scale.setScalar(normalizedScale(s));rig.setSkeletonVisible(skeleton.checked&&(mode==="anatomy"||mode==="skin"));rig.setNeutral(neutral.checked&&(mode==="anatomy"||mode==="skin"));actorGroup.add(rig.group);rigs.push({rig,source:authored?"blender-reference":"procedural",offset,species:s,id,genome:creature});}
 catch(error){try{rig.dispose();}catch{/* Preserve the setup failure. */}throw error;}
}
function ancestry(s:AnimalSpecies){const chain:AnimalSpecies[]=[];const visited=new Set<string>();let cursor:AnimalSpecies|undefined=s;while(cursor&&!visited.has(cursor.id)){chain.push(cursor);visited.add(cursor.id);const parentId:string|null=cursor.parentId;const parent:Species|undefined=parentId?world.species.find(p=>p.id===parentId):undefined;cursor=parent&&animal(parent)?parent:undefined;}return chain.reverse();}
function skinBounds(rig:LabRig,head=false){
 if(rig.bounds)return rig.bounds(head);
 const box=new THREE.Box3(),p=new THREE.Vector3();rig.group.updateMatrixWorld(true);
 rig.group.traverse(o=>{if(!(o instanceof THREE.SkinnedMesh))return;const ids=o.geometry.getAttribute("skinIndex"),weights=o.geometry.getAttribute("skinWeight");for(let i=0;i<ids.count;i++){if(head&&!(ids.getX(i)===6&&weights.getX(i)>.5))continue;o.getVertexPosition(i,p);box.expandByPoint(o.localToWorld(p));}});return box;
}
function skinViewDirection(){return skinView.value==="side"?new THREE.Vector3(0,0,1):skinView.value==="front"?new THREE.Vector3(1,0,0):new THREE.Vector3(1,.42,1).normalize();}
function arrangeSkinComparison(){
 if(mode!=="skin"||rigs.length!==2)return;
 // Keep ground centres at equal camera depth; body heights retain their natural perspective.
 const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),skinViewDirection()).normalize();
 const bounds=rigs.map(r=>skinBounds(r.rig));const widths=bounds.map(b=>{const size=b.getSize(new THREE.Vector3());return Math.abs(right.x)*size.x+Math.abs(right.z)*size.z;});
 const depth=skinViewDirection();depth.y=0;depth.normalize();
 const gap=.4,centres=[-(widths[1]!+gap)/2,(widths[0]!+gap)/2];
 const center=new THREE.Vector3();
 rigs.forEach((r,i)=>{const projectedCenter=bounds[i]!.getCenter(center),move=centres[i]!-projectedCenter.dot(right),depthOffset=-projectedCenter.dot(depth);r.offset.addScaledVector(right,move).addScaledVector(depth,depthOffset);r.rig.group.position.copy(r.offset);});
}
const reviewShadowEnvelope=new THREE.Box3();
const reviewShadowBounds=new THREE.Box3();
function fitLabShadow(force=false){
 if(!key.castShadow||(!rigs.length&&mode!=="composer"))return;
 const fullBounds=mode==="composer"?composer.envelope(reviewShadowBounds):reviewShadowBounds.setFromObject(actorGroup);
 if(fullBounds.isEmpty())return;
 if(force||!reviewShadowEnvelope.containsBox(fullBounds)){
  reviewShadowEnvelope.copy(fullBounds).expandByScalar(.1);
  fitFaunaReviewShadow(key,reviewShadowEnvelope,{groundY:0,depthBiasM:FAUNA_REVIEW_SHADOWS.depthBiasM,normalBiasM:FAUNA_REVIEW_SHADOWS.normalBiasM});
 }
}
function fitSkinCamera(){
 const head=skinFocus.value==="head",box=new THREE.Box3();for(const r of rigs)box.union(skinBounds(r.rig,head));
 fitViewCamera(box,skinViewDirection(),head?.25:1,head?.12:.5);
}
/** Near plane of the Lab camera; the eye close-up moves it in so a centimetre-sized eye is not clipped. */
const CAMERA_NEAR=.05;
function setNear(near:number){if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}}
/** Composer eye close-up: the eye centre the camera follows while the animal plays (null when not following). */
let eyeFollow:THREE.Vector3|null=null,eyeFollowTime=NaN;
const eyeFollowDelta=new THREE.Vector3();
function flushOrbitMotion(){const damping=controls.enableDamping;try{controls.enableDamping=false;controls.update();}finally{controls.enableDamping=damping;}}
function fitViewCamera(box:THREE.Box3,direction:THREE.Vector3,minFit:number,minDistance:number){
 if(box.isEmpty())return;
 flushOrbitMotion();
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right).normalize();
 const extent=(axis:THREE.Vector3)=>Math.abs(axis.x)*size.x+Math.abs(axis.y)*size.y+Math.abs(axis.z)*size.z;
 const tanV=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2),distance=Math.max(minFit,extent(right)/(2*tanV*camera.aspect*.8),extent(up)/(2*tanV*.8))+extent(direction)/2;
 setNear(CAMERA_NEAR);
 if(mode==="composer"){
  controls.maxDistance=Math.max(180,distance*2);
  camera.far=Math.max(280,controls.maxDistance+size.length());camera.updateProjectionMatrix();
 }
 controls.minDistance=minDistance;controls.maxPolarAngle=Math.PI/2;controls.enableRotate=true;controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);camera.lookAt(center);controls.update();
 fitLabShadow(true);
}
/** Eye close-up: the visible eye (or a forward-facing pair) fills frame.fill of the viewport, seen along frame.direction
 * (the view's direction, or a front-quarter view of a lateral eye); the near plane drops with the distance. */
function fitEyeCamera(e:ComposerEyeFrame){
 flushOrbitMotion();
 const tanV=Math.tan(THREE.MathUtils.degToRad(camera.fov)/2);
 const distance=Math.max(.004,e.half.up/(tanV*e.fill.up),e.half.right/(tanV*camera.aspect*e.fill.right))+e.half.depth;
 setNear(Math.min(CAMERA_NEAR,Math.max(5e-4,distance*.1)));
 controls.minDistance=.002;controls.maxPolarAngle=Math.PI/2;controls.enableRotate=true;controls.target.copy(e.centre);camera.position.copy(e.centre).addScaledVector(e.direction,distance);camera.lookAt(e.centre);controls.update();
 fitLabShadow(true);
}
function fitCamera(){
 invalidateRendererMeasurement();
 userAdjustedCamera=false;eyeFollow=null;setNear(CAMERA_NEAR);
 controls.maxDistance=180;
 if(camera.far!==280){camera.far=280;camera.updateProjectionMatrix();}
 if(mode==="skin"){fitSkinCamera();return;}
 if(mode==="composer"){
  const eye=composer.focus()==="eyes"&&!composer.building?composer.eyeFrame():null;
  if(eye){fitEyeCamera(eye);eyeFollow=eye.centre.clone();eyeFollowTime=time;return;}
  if(composer.focus()!=="body"&&!composer.building)fitViewCamera(composer.headEnvelope(),composer.viewDirection(),.12,.1);
  else fitViewCamera(composer.envelope(),composer.viewDirection(),.4,.15);
  return;
 }
 const box=new THREE.Box3().setFromObject(actorGroup);
 if(box.isEmpty()){controls.maxPolarAngle=Math.PI*.49;controls.minDistance=2;return;}
 flushOrbitMotion();controls.maxPolarAngle=Math.PI*.49;controls.minDistance=2;
 const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),vFov=THREE.MathUtils.degToRad(camera.fov),tanV=Math.tan(vFov/2),hFov=2*Math.atan(tanV*camera.aspect);
 let d:number;
 if(mode==="ancestry"){
  d=Math.max(size.x/(2*Math.tan(hFov/2)*.8),size.y/(2*tanV*.72),4);
  controls.target.copy(center).add(new THREE.Vector3(0,size.y*.08,0));camera.position.set(center.x,center.y+size.y*.18,center.z+d);controls.enableRotate=false;
 }else if(mode==="gallery"){
  d=Math.max(size.x/(2*Math.tan(hFov/2)*.70),size.z/(2*tanV*.60),size.y/(2*tanV*.60),5);
  controls.target.copy(center);camera.position.set(center.x,center.y+d*.5,center.z+d*.9);controls.enableRotate=true;
 }else{
  d=Math.max(4,Math.max(size.x,size.y,size.z)*1.75);
  const direction=new THREE.Vector3(1,.42,1),previousOffsetLength=d*direction.length();direction.normalize();
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),direction).normalize(),up=new THREE.Vector3().crossVectors(direction,right).normalize();
  const extent=(axis:THREE.Vector3)=>Math.abs(axis.x)*size.x+Math.abs(axis.y)*size.y+Math.abs(axis.z)*size.z;
  const projectedDistance=Math.max(extent(right)/(2*tanV*camera.aspect*.8),extent(up)/(2*tanV*.8))+extent(direction)/2;
  const distance=Math.max(previousOffsetLength,projectedDistance);
  controls.maxDistance=Math.max(180,distance*2);
  camera.far=Math.max(280,controls.maxDistance+size.length());camera.updateProjectionMatrix();
  controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);controls.enableRotate=true;
 }
 if(mode==="gallery"||mode==="ancestry"){
  const distance=camera.position.distanceTo(controls.target);
  controls.maxDistance=Math.max(180,distance*2);
  camera.far=Math.max(280,controls.maxDistance+size.length());camera.updateProjectionMatrix();
 }
 camera.lookAt(controls.target);controls.update();
}
function buildActors(){if(mode!=="composer")disposeActors();key.castShadow=mode==="skin"||mode==="composer";if(mode==="composer"){displayedSpeciesIds=[];composer.build({skeleton:skeleton.checked,neutral:neutral.checked});buildTerrain();updateRigs();fitCamera();return;}const s=selected();displayedSpeciesIds=[];if(!s||dated.stage!=="complex"){buildTerrain();return;}if(mode==="gallery"){const list=animals();displayedSpeciesIds=list.map(x=>x.id);list.forEach((x,i)=>{const col=i%4,row=Math.floor(i/4);addActor(x,`${x.id}/gallery`,new THREE.Vector3((col-1.5)*4.1,0,(row-1)*4.3),i%4);});}
 else if(mode==="ancestry"){const chain=ancestry(s);displayedSpeciesIds=chain.map(x=>x.id);const widths=chain.map(x=>x.creature.torsoLength+x.creature.neckLength+x.creature.headLength+x.creature.tailLength),total=widths.reduce((a,b)=>a+b,0)+(chain.length-1)*.8;let cursor=-total/2;chain.forEach((x,i)=>{const width=widths[i]!;addActor(x,`${x.id}/ancestry`,new THREE.Vector3(cursor+width/2,0,0),0);cursor+=width+.8;});}
 else if(mode==="anatomy"||mode==="skin"){displayedSpeciesIds=[s.id];const comparing=mode==="skin"&&skinCompare.checked;addActor(s,`${s.id}/anatomy`,new THREE.Vector3(),Number(variant.value),growth.value as Growth);if(comparing){addActor(s,`${s.id}/anatomy`,new THREE.Vector3(),wantsTemplate()?Number(variant.value):Number(compareVariant.value),wantsTemplate()?growth.value as Growth:compareGrowth.value as Growth,false);displayedSpeciesIds.push(s.id);}}
 else if(isExtant(s)){const n=actorCount;displayedSpeciesIds=Array.from({length:n},()=>s.id);for(let i=0;i<n;i++){const off=new THREE.Vector3(0,0,(i-(n-1)/2)*2.25);off.y=linkHeight(0,off.z);addActor(s,`${s.id}/arena/${i}`,off,i%4,"adult");}}
 buildTerrain();updateRigs();arrangeSkinComparison();fitCamera();}
function labelFor(s:AnimalSpecies){const state=isExtant(s)?"EXTANT":"ARCHIVE";return `<div class="ancestor" data-creature-id="${esc(s.id)}"><button data-creature-id="${esc(s.id)}">${esc(s.name)}</button><span>${s.birthMyr} Myr · ${state}</span><span>${esc(s.creature.mutationLog.join(" · ")||"founder morphology")}</span></div>`;}
const definitionExportStatus=$("definition-export-status"),pendingDefinitionExportCleanups=new Set<()=>void>();
let definitionExportRequest=0;
window.addEventListener("pagehide",()=>composer.cancelBuild());
window.addEventListener("pagehide",()=>{
 for(const cleanup of pendingDefinitionExportCleanups){try{cleanup();}catch{/* Continue releasing the other definition requests. */}}
});
function exportDefinition(){
 const request=++definitionExportRequest,report=(message:string)=>{if(request===definitionExportRequest)definitionExportStatus.textContent=message;};
 if(!ready||error){report("Load a valid specimen before exporting an animal definition.");return;}
 const specimen=mode==="skin"?rigs.find(r=>r.source==="procedural"):undefined;if(!specimen)return;
 const filename="planet-animal-definition.json";
 let url:string|undefined,link:HTMLAnchorElement|undefined,timer:ReturnType<typeof setTimeout>|undefined,released=false;
 const cleanup=()=>{
  if(released)return;
  released=true;pendingDefinitionExportCleanups.delete(cleanup);
  try{if(timer!==undefined){clearTimeout(timer);timer=undefined;}}
  finally{try{link?.remove();}finally{if(url!==undefined){URL.revokeObjectURL(url);url=undefined;}}}
 };
 try{
  const definition=planetAnimalDefinition({individualId:specimen.id,speciesId:specimen.species.id,genome:specimen.genome});
  const serialized=JSON.stringify(definition,null,2);
  url=URL.createObjectURL(new Blob([serialized],{type:"application/json"}));pendingDefinitionExportCleanups.add(cleanup);
  link=document.createElement("a");link.href=url;link.download=filename;document.body.append(link);
  link.click();link.remove();link=undefined;
  if(!released)timer=setTimeout(()=>{try{cleanup();}catch{/* Cleanup does not replace completed download feedback. */}},1000);
  report(`Download requested · ${filename}.`);
 }catch(exportError){
  try{cleanup();}catch{/* Preserve the original definition request failure. */}
  report(`Animal definition request failed: ${exportError instanceof Error?exportError.message:String(exportError)}. The specimen is retained; try exporting again.`);
 }
}
function applyComposerText(){
 const on=mode==="composer";composer.setActive(on);
 const definitionButton=$<HTMLButtonElement>("export-definition");definitionButton.hidden=mode!=="skin";definitionButton.disabled=!rigs.some(r=>r.source==="procedural");definitionButton.onclick=exportDefinition;
 for(const el of [date,speciesSelect,normalize,variant,growth])el.closest("label")!.hidden=on;
 document.querySelector<HTMLElement>(".header-controls")!.style.display=on?"none":"";
 $("experiment-label").textContent=on?"MODULAR CREATURE EXPERIMENT":"RIGGED QUADRUPED EXPERIMENT";
 $("species-heading").textContent=on?"Composed creature":"Selected species";
 if(!on)return;
 const t=composer.text();modeSelect.value=mode;$("title").textContent=t.title;$("description").textContent=t.description;$("caption-title").textContent=t.captionTitle;$("caption-copy").textContent=t.captionCopy;$("species-detail").innerHTML=t.detail;
 $("caption-eyebrow").textContent="EXPERIMENTAL · COMMON METRE SCALE";$("anatomy-controls").style.display="grid";$("skin-controls").hidden=true;$("arena-controls").style.display="none";$("ancestry-panel").hidden=true;$("notice").hidden=true;
}
function updateText(){applyComposerText();if(mode==="composer")return;$("caption-eyebrow").textContent="COMMON METRE SCALE";const s=selected();const invalid=!s||dated.stage!=="complex";$("title").textContent=mode==="gallery"?"Reference specimen gallery":mode==="skin"?"Planetary skin inspection":mode==="anatomy"?"Anatomical inspection":mode==="arena"?"Gait arena":"Dated ancestry";$("description").textContent=mode==="skin"?"The connected skin, facial anatomy and dated pose used by nearby animals on planets. Select a species, growth stage and pose time to inspect it.":mode==="ancestry"?"Each figure is a real parent in the selected species chain, oldest to selected.":"Articulated anatomy prototype. Choose Planet skin to inspect the connected body used by nearby animals in the game.";$("anatomy-controls").style.display=mode==="anatomy"||mode==="skin"?"grid":"none";$("skin-controls").hidden=mode!=="skin";$("skin-compare-controls").hidden=!skinCompare.checked||wantsTemplate();$("template-controls").hidden=!wantsTemplate();$("compare-label").textContent=wantsTemplate()?"Compare with procedural specimen":"Compare two individuals";skinPose.disabled=false;skinTime.disabled=false;$<HTMLButtonElement>("skin-play").disabled=false;for(const option of skinPose.options)option.disabled=wantsTemplate()?!["neutral","idle","walk"].includes(option.value):option.value==="neutral";variant.disabled=false;growth.disabled=false;skinFamily.disabled=wantsTemplate()&&!skinCompare.checked;refreshMorphLabels();normalize.disabled=mode==="skin";modeSelect.value=mode;$("arena-controls").style.display=mode==="arena"?"grid":"none";$("ancestry-panel").hidden=mode!=="ancestry";const archive=s&&!isExtant(s);const notice=$("notice");notice.hidden=!invalid&&!((mode==="arena")&&archive);notice.textContent=!s?"This profile has no generated animal species. Choose another planet profile to inspect creatures.":invalid?"This date predates macroscopic life. Creature figures are unavailable until the complex-life stage.":archive&&mode==="arena"?"Archive comparison: this species is not extant at the selected date, so the arena remains empty.":"";if(!s){$("species-detail").textContent="No animal species exist for this world profile.";$("ancestry-list").textContent="";$("caption-title").textContent="No animal species in this profile";$("caption-copy").textContent="Choose another planet profile to inspect creatures and their ancestry.";return;}$("species-detail").innerHTML=`<div><b>${esc(s.name)}</b></div><div>${esc(s.creature.archetype)} quadruped · ${isExtant(s)?"extant":"archive comparison"}</div><div>Born ${s.birthMyr} Myr · ${s.deathMyr??"present"}</div><div>Torso ${s.creature.torsoLength.toFixed(2)} m · legs ${s.creature.legLength.toFixed(2)} m</div>`;if(mode==="skin"&&rigs[0]){const g=rigs[0].genome;$("species-detail").innerHTML+=`<div>Displayed: ${esc(g.morphology?.family||g.archetype)} | ${esc(g.morphology?.footType||"foot")}<br>Torso ${g.torsoLength.toFixed(2)} m | legs ${g.legLength.toFixed(2)} m${g.morphology?.trunkLength?"<br>Trunk follows head; curling is not animated":""}${g.morphology?.wingState==="folded"?"<br>Resting wings; grounded specimen":""}${(()=>{const added=g.mutationLog.filter(line=>!s.creature.mutationLog.includes(line));return added.length?`<br>This individual: ${esc(added.join(" · "))}`:"";})()}</div>`;}const ancestryChain=mode==="ancestry"?ancestry(s):[];$("ancestry-list").innerHTML=mode==="ancestry"?ancestryChain.map(labelFor).join(""):"";$("caption-title").textContent=mode==="ancestry"?`${ancestryChain.length} generations → ${s.name}`:mode==="gallery"?`${animals().length} labelled animal species`:s.name;$("caption-copy").textContent=mode==="arena"?"Terrain geometry samples the same deterministic height function used by the foot solver.":mode==="ancestry"?"Branching relationships remain in the archive cards; the displayed row is the selected parentId chain.":mode==="skin"?(skinCompare.checked?`First: specimen ${Number(variant.value)+1} (${growth.value}); second: specimen ${Number(compareVariant.value)+1} (${compareGrowth.value}). Shared metre scale, lighting and pose time.`:"Actual metre scale. Choose comparison to inspect individual or growth differences."):"Common metre scale is preserved unless normalized display scale is enabled.";if(wantsTemplate()){$("title").textContent="Blender reference inspection";$("description").textContent="Authored red deer candidate. Inspect bounded morphs, standing and a centred walk. Appearance and motion remain under review.";$("caption-title").textContent=templateCache?.sidecar.id||"Loading deer reference";$("caption-copy").textContent=skinCompare.checked?"Left: authored reference. Right: procedural specimen. Shared metre scale, light and pose time. Centred gait inspection; contact validation is separate.":"Reference candidate at its authored metre scale. Centred walk uses a treadmill view; genuine world contacts require a travelling-root check.";$("species-detail").innerHTML=`<div><b>Red deer hind reference</b></div><div>Asset ${esc(templateCache?.sidecar.id||"loading")} | reference candidate</div>${skinCompare.checked?`<div>Procedural comparison: ${esc(s.name)} | specimen ${Number(variant.value)+1}</div>`:""}`;}document.querySelectorAll<HTMLElement>("#ancestry-list .ancestor[data-creature-id]").forEach(el=>el.onclick=event=>{
 const target=event.target instanceof HTMLElement?event.target.closest<HTMLButtonElement>("button[data-creature-id]"):null;
 const focusId=event.detail===0&&target&&el.contains(target)?target.dataset.creatureId:undefined;
 const id=el.dataset.creatureId;
 if(id){
  selectedSpeciesId=id;speciesSelect.value=id;rebuild();
  if(focusId)Array.from(document.querySelectorAll<HTMLButtonElement>("#ancestry-list button[data-creature-id]")).find(button=>button.dataset.creatureId===focusId)?.focus();
 }
});}
function updateMetrics(){
 syncSkinReframe();
 const snapshot=rendererSnapshot(),calls=snapshot.calls,triangles=snapshot.triangles;
 const cpu=snapshot.available&&cpuMs!==null?`${cpuMs.toFixed(2)} ms`:"Unavailable";
 const frameRate=snapshot.available&&fps!==null?`${fps.toFixed(0)} fps`:"FPS unavailable";
 if(mode==="composer"){
  const shadow=calls!==null&&key.castShadow?composer.shadowCasters():0;
  $("metrics").innerHTML=`${composer.metrics()}<div><b>Draw calls</b> ${calls??"Unavailable"}${shadow&&calls!==null?` (${calls-shadow} scene + ${shadow} shadow)`:""}</div><div><b>Triangles drawn</b> ${triangles??"Unavailable"}${shadow?" (scene and shadow passes)":""}</div><div><b>Lighting</b> ${esc(lighting.preset.label)} · fill/key ${faunaReviewFillKeyRatio(lighting.preset).toFixed(2)}</div><div><b>CPU</b> ${cpu} · ${frameRate}</div>`;
  if(ready&&!error&&calls!==null){
   const status=$("status"),message=composer.status(calls);
   if(status.textContent!==message)status.textContent=message;
  }
  return;
 }
 let penetration=0,reach=0;for(const p of poses){penetration=Math.max(penetration,p.maxPenetration);reach=Math.max(reach,p.maxReachError);}
 $("metrics").innerHTML=`<div><b>Actors</b> ${rigs.length}</div><div><b>Calls</b> ${calls??"Unavailable"}</div><div><b>Triangles</b> ${triangles??"Unavailable"}</div><div><b>CPU</b> ${cpu} · ${frameRate}</div><div><b>Foot penetration</b> ${penetration.toFixed(4)+" m"}</div><div><b>Reach error</b> ${reach.toFixed(4)+" m"}</div>`;
}
function updateSelections(){const prior=selectedSpeciesId||requestedSpecies||"";const list=animals();requestedSpeciesUnavailable=Boolean(requestedSpecies)&&!list.some(s=>s.id===requestedSpecies);speciesSelect.innerHTML=list.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}${isExtant(s)?"":" · archive"}</option>`).join("");selectedSpeciesId=list.some(s=>s.id===prior)?prior:(dated.species.filter(animal)[0]?.id||list[0]?.id||"");speciesSelect.value=selectedSpeciesId;showInputNotices();}
async function rebuild(){
 if(previewCapture)cancelPreviewCapture("Preview PNG cancelled: the selected specimen or view changed. Save again to capture the current preview.");
 const generation=++rebuildGeneration;
 ready=false;syncSkinComparisonDetails();
 arenaPoseValidity.valid=false;
 invalidateRendererMeasurement();
 retireSpecimenShare();
 applyLighting();applyComposerText();showInputNotices();
 try{
  error="";syncSkinReframe();if(lightingModes.has(mode)&&lightInputError&&mode!=="composer")throw new Error(lightInputError);if(wantsTemplate()&&!["neutral","idle","walk"].includes(skinPose.value))skinPose.value="neutral";if(!wantsTemplate()&&skinPose.value==="neutral")skinPose.value="idle";
  const rawDate=date.value.trim(),draftDate=rawDate?Number(rawDate):Number.NaN;
  // Composer does not consume the hidden date draft; keep diagnostics on a valid snapshot.
  const sampleDate=mode==="composer"&&(!Number.isInteger(draftDate)||draftDate<MIN_DATE_MYR||draftDate>MAX_DATE_MYR)?dated?.dateMyr??0:draftDate;
  dated=biosphereAt(world,sampleDate);updateSelections();syncIndividualRecipe();
  if(wantsTemplate()&&replayInputError)throw new Error(replayInputError);
  if(wantsTemplate()&&(!templateCache||templateCacheKey!==faunaTemplateRevisionLocation('deer-doe-v1',{assetHash:expectedTemplateHash,sidecarHash:expectedSidecarHash}).relativeRoot)){disposeActors();buildTerrain();updateText();$("status").textContent="Loading Blender reference candidate...";await ensureTemplate();if(generation!==rebuildGeneration){if(!wantsTemplate())releaseTemplate();return;}}
  if(wantsTemplate()&&templateCache){const mismatch=creatureLabTemplateMismatch({assetHash:expectedTemplateHash,sidecarHash:expectedSidecarHash},templateCache);if(mismatch)throw new Error(mismatch+" Switch Source to Planet procedural skin and back to Blender reference to inspect the current candidate, then copy a new link.");}
  buildActors();if(!wantsTemplate())releaseTemplate();updateText();labelSignature="";renderLabels();metricsPending=true;ready=true;if(wantsTemplate()&&templateCache)templateRevision={assetHash:templateCache.sourceHash||"",sidecarHash:templateCache.sidecarHash||"",replayVersion:2};$("status").textContent=mode==="composer"?composer.status():`${world.name} | ${dated.stage} | ${rigs.length} rigged actor${rigs.length===1?"":"s"}`;
 }catch(e){if(generation!==rebuildGeneration)return;error=e instanceof Error?e.message:String(e);const retainedComposer=mode==="composer"&&composer.hasPreview;if(retainedComposer)ready=true;else disposeActors();$("status").textContent=`Creature lab error: ${error}`;$("notice").hidden=false;$("notice").textContent=retainedComposer?`Could not build the replacement Composer preview: ${error}. The previous successful preview remains visible; measurements are unavailable until a build succeeds.`:`Could not load or display the requested specimen: ${error}`;}finally{syncSkinComparisonDetails();syncSkinReframe();}
}
// Package C rekey (contract §2.4): generateBiosphere now requires a
// bodyAddress. This lab has no real catalogue body behind it, so it keeps
// the demo-planet mode with a fixed placeholder address (see biosphere-lab.ts).
const LAB_DEMO_BODY_ADDRESS="creature-lab/demo-planet";
function syncSeedDraftNotice(){const notice=$("seed-draft-notice"),committed=world?.seed,pending=mode!=="composer"&&committed!==undefined&&canonicalizeCreatureLabSeed(seed.value,"LETHRA-BIOSPHERE-01")!==committed;notice.hidden=!pending;notice.textContent=pending?`Unapplied seed. Share links and JSON export still use ${committed}. Select Regenerate to apply it.`:"";}
seed.addEventListener("input",syncSeedDraftNotice);
function regenerate(preserveInitial=false){invalidateRendererMeasurement();try{world=generateBiosphere(canonicalizeCreatureLabSeed(seed.value,"LETHRA-BIOSPHERE-01"),profile.value as PlanetProfile,LAB_DEMO_BODY_ADDRESS);seed.value=world.seed;date.value=String(preserveInitial?initialState.date:0);time=preserveInitial?(mode==="arena"?clampArenaTime(initialState.time):initialState.time):0;timeSlider.value=String(time);skinTime.value=String(time);rebuild();}catch(e){rebuildGeneration++;retireSpecimenShare();error=e instanceof Error?e.message:String(e);ready=false;$('status').textContent=`Creature lab error: ${error}`;$('notice').hidden=false;$('notice').textContent=`Could not generate the requested specimen: ${error}`;}finally{syncSeedDraftNotice();syncSkinComparisonDetails();syncSkinReframe();}}
function updateRigs(){
 if(mode==="arena"&&!playing&&arenaPoseValidity.valid&&arenaPoseValidity.generation===rebuildGeneration&&arenaPoseValidity.time===time&&arenaPoseValidity.gait===gait&&arenaPoseValidity.terrain===terrain)return;
 // Retire validity before any fallible solve, follow or shadow work. A partial
 // update must be retried even when the paused inputs themselves did not change.
 arenaPoseValidity.valid=false;
 if(mode==="composer"){composer.update(time);followEye();}
 poses=rigs.map(r=>r.rig.update(time,mode==="arena"?gait:"idle",mode==="arena"?terrain:"flat"));
 if(mode==="arena"&&poses[0]&&rigs[0]){const p=poses[0].root,o=rigs[0].offset,next=arenaFollowPosition.set(p[0]+o.x,p[1]+o.y+.7,p[2]+o.z);if(followed.lengthSq()===0)followed.copy(next);const delta=arenaFollowDelta.copy(next).sub(followed);camera.position.add(delta);controls.target.add(delta);followed.copy(next);}
 fitLabShadow();
 if(mode==="arena"){
  arenaPoseValidity.generation=rebuildGeneration;arenaPoseValidity.time=time;arenaPoseValidity.gait=gait;arenaPoseValidity.terrain=terrain;arenaPoseValidity.valid=true;
 }
}
/** Keeps the eye in the close-up whenever the pose changes (playing, Pose time, Phase): the camera and its target move
 * with the eye centre (orbit and zoom kept). */
function followEye(){
 if(!eyeFollow||composer.focus()!=="eyes"||time===eyeFollowTime)return;
 eyeFollowTime=time;
 const e=composer.eyeFrame();if(!e)return;
 const delta=eyeFollowDelta.copy(e.centre).sub(eyeFollow);camera.position.add(delta);controls.target.add(delta);eyeFollow.copy(e.centre);
}
function skinDetails(){const out:{version:string;vertices:number;triangles:number;bones:number;features:unknown[];structuralTriangles:number;morphology:unknown}[]=[];for(const r of rigs)r.rig.group.traverse(o=>{if(o instanceof THREE.SkinnedMesh)out.push({version:o.geometry.userData.bodyVersion,vertices:o.geometry.getAttribute("position").count,triangles:(o.geometry.index?.count||0)/3,bones:o.skeleton.bones.length,features:structuredClone(o.geometry.userData.faceFeatures||[]),structuralTriangles:o.geometry.userData.structuralTriangleCount||0,morphology:structuredClone(o.geometry.userData.morphology||null)});});return out;}
function lightingDetails(){const p=lighting.preset;return {preset:p.id,label:p.label,fillKeyRatio:faunaReviewFillKeyRatio(p),exposure:renderer.toneMappingExposure,shadows:key.castShadow,keyIntensity:key.intensity,hemisphereIntensity:lighting.hemisphere.intensity,ambientIntensity:lighting.ambient.intensity,background:p.background,ground:p.ground};}
function cameraDetails(){camera.updateMatrixWorld();return {position:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov,aspect:camera.aspect,near:camera.near,projectionMatrix:camera.projectionMatrix.toArray(),matrixWorldInverse:camera.matrixWorldInverse.toArray()};}
const previewSave=$<HTMLButtonElement>("save-preview"),previewExportStatus=$("preview-export-status");
const pendingPreviewDownloadCleanups=new Set<()=>void>();
let previewPageHidden=false;
type PreviewCaptureRequest={copyFrame:()=>boolean;cancel:(message:string)=>void};
let previewCapture:PreviewCaptureRequest|undefined;
function previewSaveAvailable(){return !previewPageHidden&&!document.hidden&&previewState==="available"&&!renderer.getContext().isContextLost()&&specimenReadyForMeasurement();}
function syncPreviewSave(){previewSave.disabled=Boolean(previewCapture)||!previewSaveAvailable();}
function cancelPreviewCapture(message:string){
 previewCapture?.cancel(message);
 for(const cleanup of pendingPreviewDownloadCleanups){try{cleanup();}catch{/* Continue releasing the other PNG downloads. */}}
 syncPreviewSave();
}
previewSave.onclick=()=>{
 if(previewCapture)return;
 if(!previewSaveAvailable()){previewExportStatus.textContent="Wait for a visible, ready 3D preview before saving a PNG.";syncPreviewSave();return;}
 let frozen:HTMLCanvasElement|undefined,deadline:ReturnType<typeof setTimeout>|undefined,finished=false;
 const finish=(message:string)=>{
  if(finished)return;
  finished=true;
  if(deadline!==undefined){clearTimeout(deadline);deadline=undefined;}
  if(frozen){frozen.width=0;frozen.height=0;frozen=undefined;}
  if(previewCapture===request)previewCapture=undefined;
  previewExportStatus.textContent=message;syncPreviewSave();
 };
 const request:PreviewCaptureRequest={cancel:finish,copyFrame:()=>{
  if(finished||previewCapture!==request)return false;
  if(!previewSaveAvailable()){finish("Preview PNG cancelled: the 3D preview is no longer available.");return false;}
  // Copy immediately after the ordinary render: the WebGL drawing buffer is
  // not preserved between frames. Encoding only reads this detached canvas.
  const width=renderer.domElement.width,height=renderer.domElement.height,capturedMode=mode,capturedTime=time;
  const identity=`${capturedMode} · pose time ${capturedTime.toFixed(3)} s · ${width} × ${height} px · canvas only (DOM labels, captions and controls excluded)`;
  try{
   if(width<1||height<1)throw new Error("the preview has no drawable pixels");
   frozen=document.createElement("canvas");frozen.width=width;frozen.height=height;
   const context=frozen.getContext("2d");if(!context)throw new Error("a 2D capture canvas is unavailable");
   context.drawImage(renderer.domElement,0,0);
   // Leave the request busy while encoding, but never copy another frame.
   request.copyFrame=()=>false;
   previewExportStatus.textContent=`Encoding PNG · ${identity}.`;
   frozen.toBlob(blob=>{
    if(finished||previewCapture!==request)return;
    if(!previewSaveAvailable()){finish("Preview PNG cancelled: the 3D preview is no longer available.");return;}
    if(!blob){finish("Preview PNG failed: the browser could not encode this frame. Try saving again.");return;}
    let url:string|undefined,link:HTMLAnchorElement|undefined,releaseTimer:ReturnType<typeof setTimeout>|undefined,released=false;
    const cleanup=()=>{
     if(released)return;
     released=true;pendingPreviewDownloadCleanups.delete(cleanup);
     try{if(releaseTimer!==undefined){clearTimeout(releaseTimer);releaseTimer=undefined;}}
     finally{try{link?.remove();}finally{if(url!==undefined){URL.revokeObjectURL(url);url=undefined;}}}
    };
    try{
     url=URL.createObjectURL(blob);pendingPreviewDownloadCleanups.add(cleanup);
     link=document.createElement("a");link.href=url;link.download=`creature-lab-${capturedMode}-${capturedTime.toFixed(3)}s.png`;
     document.body.append(link);try{link.click();}finally{link.remove();link=undefined;}
     if(!released)releaseTimer=setTimeout(()=>{try{cleanup();}catch{/* Preserve completed download feedback. */}},1000);
     finish(`Download requested · Preview PNG · ${identity}.`);
    }catch(cause){
     try{cleanup();}catch{/* Preserve the original PNG download failure. */}
     finish(`Preview PNG failed: ${cause instanceof Error?cause.message:String(cause)}. Try saving again.`);
    }finally{invalidateRendererMeasurement();}
   },"image/png");
  }catch(cause){finish(`Preview PNG failed: ${cause instanceof Error?cause.message:String(cause)}. Try saving again.`);}
  return true;
 }};
 previewCapture=request;syncPreviewSave();
 previewExportStatus.textContent="Waiting for the next ready preview frame · canvas only.";
 deadline=setTimeout(()=>finish("Preview PNG timed out after 15 seconds. Try saving again."),15_000);
};
window.addEventListener("pagehide",()=>{
 previewPageHidden=true;cancelPreviewCapture("Preview PNG cancelled: the page was hidden.");
});
window.addEventListener("pageshow",()=>{previewPageHidden=false;syncPreviewSave();});
// Legacy top-level playing describes Arena; playback also identifies the active mode.
const jsonExportStatus=$("json-export-status"),pendingJsonExportCleanups=new Set<()=>void>();
let jsonExportRequest=0;
window.addEventListener("pagehide",()=>{
 for(const cleanup of pendingJsonExportCleanups){try{cleanup();}catch{/* Continue releasing the other JSON requests. */}}
});
function exportJson(){
 const request=++jsonExportRequest,report=(message:string)=>{if(request===jsonExportRequest)jsonExportStatus.textContent=message;};
 if(mode==="composer"&&composer.hasPreview&&(composer.error||composer.buildCancelled)){
  const result=composer.error?`The requested Composer build failed: ${composer.error}.`:"The Composer build was cancelled.";
  report(`${result} The previous successful preview remains visible. Complete a successful rebuild before exporting lab JSON.`);return;
 }
 if(!ready||error){report("Load a valid specimen before exporting lab JSON.");return;}
 if(mode==="composer"&&composer.building){report("Composer is rebuilding the specimen. Wait for the preview to finish before exporting lab JSON.");return;}
 let url:string|undefined,link:HTMLAnchorElement|undefined,timer:ReturnType<typeof setTimeout>|undefined,released=false,identity="Current specimen";
 const cleanup=()=>{
  if(released)return;
  released=true;pendingJsonExportCleanups.delete(cleanup);
  try{if(timer!==undefined){clearTimeout(timer);timer=undefined;}}
  finally{try{link?.remove();}finally{if(url!==undefined){URL.revokeObjectURL(url);url=undefined;}}}
 };
 try{
   const composerDetails=mode==="composer"?composer.details() as {seed:string;playing:boolean;actors:{index:number;individual:{seed:number};encoded:string;recipe:unknown}[]}:null;const individuals=composerDetails?composerDetails.actors.map(actor=>({id:`composer/${composerDetails.seed}/${actor.index}/${actor.individual.seed}`,source:"procedural",speciesId:selectedSpeciesId,genome:null,composer:{encoded:actor.encoded,recipe:clone(actor.recipe),individual:clone(actor.individual)}})):rigs.map(r=>({id:r.id,source:r.source,speciesId:r.species.id,genome:r.source==="procedural"?clone(r.genome):null}));const composerPlaying=composerDetails?.playing??composer.playing;const playback={activePlaying:mode==="arena"?playing:mode==="skin"?skinPlaying:mode==="composer"?composerPlaying:false,arenaPlaying:playing,skinPlaying,composerPlaying};const out={specimenUrl:creatureLabUrl(location.href,specimenState()),composer:composerDetails,world,dated,mode,selectedSpeciesId,displayedSpeciesIds,time,gait,playing,playback,terrain,actorCount,skinDetails:skinDetails(),authoredDetails:rigs.flatMap(r=>r.rig.diagnostics?[{...r.rig.diagnostics(),sidecarHash:templateCache?.sidecarHash??null}]:[]),settings:{variant:Number(variant.value),growth:growth.value,normalize:normalize.checked,neutral:neutral.checked,skeleton:skeleton.checked},individuals,poses,renderer:rendererSnapshot(),camera:cameraDetails(),lighting:lightingDetails(),cpuMs:rendererMetricsAvailable()?cpuMs:null,fps:rendererMetricsAvailable()?fps:null};
  const digest=out.world.digest;identity=digest;
  const serialized=JSON.stringify(out,null,2);
  url=URL.createObjectURL(new Blob([serialized],{type:"application/json"}));pendingJsonExportCleanups.add(cleanup);
  link=document.createElement("a");link.href=url;link.download=`creature-lab-${digest}.json`;
  document.body.append(link);try{link.click();}finally{link.remove();}
  if(!released)timer=setTimeout(()=>{try{cleanup();}catch{/* Cleanup does not change completed download feedback. */}},1000);
  report(`Download requested · Complete lab JSON · ${digest}.`);
 }catch(exportError){
  try{cleanup();}catch{/* Preserve the original export failure. */}
  report(`Lab JSON request failed · ${identity}: ${exportError instanceof Error?exportError.message:String(exportError)}. Try exporting again.`);
 }
}
function specimenState():CreatureLabState{return {seed:world.seed,profile:world.profile,species:selectedSpeciesId,mode,gait,terrain,actorCount,normalize:normalize.checked,variant:Number(variant.value),growth:growth.value as Growth,frame:skinFocus.value as "body"|"head",family:skinFamily.value as CreatureLabState["family"],view:skinView.value as CreatureLabState["view"],pose:skinPose.value as SkinPose,time,date:dated.dateMyr,compare:skinCompare.checked,compareVariant:Number(compareVariant.value),compareGrowth:compareGrowth.value as Growth,neutral:neutral.checked,skeleton:skeleton.checked,source:skinSource.value as CreatureLabState["source"],...templateRevision,templateRecipe,morphLocks:lockedMorphs().join(","),...morphValues(),recipe:"",compareRecipe:"",composerSeed:initialState.composerSeed,motion:initialState.motion,herd:1,light:effectiveLight(),...(mode==="composer"?composer.state():{})} as CreatureLabState;}
const shareUrlStatus=$("share-url-status");
function syncSpecimenUrl(url:string){
 if(url!==location.href){
  try{history.replaceState(null,"",url);}
  catch{
   shareUrlStatus.textContent="The browser address could not be updated. The specimen link still uses the captured current settings.";
   shareUrlStatus.hidden=false;
   return;
  }
 }
 shareUrlStatus.textContent="";shareUrlStatus.hidden=true;
}
$("share-specimen").onclick=()=>{
 const shareButton=$("share-specimen");
 let ownsCopyFocus=document.activeElement===shareButton;
 retireSpecimenShare();
 if(!ready||error){$("share-status").textContent="Load a valid specimen before copying its link.";return;}
 setSkinPlaying(false);if(mode==="arena")setArenaPlaying(false);composer.setPlaying(false);
 const request=++shareRequest,generation=rebuildGeneration,url=creatureLabUrl(location.href,specimenState());syncSpecimenUrl(url);requestedSpecies=selectedSpeciesId;inputNotices=inputNotices.filter(notice=>!notice.startsWith("Biosphere version:"));requestedSpeciesUnavailable=false;showInputNotices();
 const requestIsCurrent=()=>{if(request!==shareRequest||generation!==rebuildGeneration||!ready||error)return false;try{return creatureLabUrl(location.href,specimenState())===url;}catch{return false;}};
 let settled=false,deadline:number|undefined;
 const releaseCopyFocus=()=>{ownsCopyFocus=false;};
 const cancel=()=>{
  settled=true;
  if(deadline!==undefined)window.clearTimeout(deadline);
  deadline=undefined;shareButton.removeEventListener("blur",releaseCopyFocus);
  if(cancelSpecimenShare===cancel)cancelSpecimenShare=undefined;
 };
 const finish=(result:"success"|"unavailable"|"timeout")=>{
  if(settled)return;
  cancel();
  if(!requestIsCurrent())return;
  if(result==="success"){$("share-status").textContent="Specimen link copied.";$("share-fallback").hidden=true;return;}
  const reason=result==="timeout"?"Clipboard did not respond within 15 seconds.":"Clipboard unavailable.";
  const shareLink=$<HTMLInputElement>("share-link");shareLink.value=url;$("share-fallback").hidden=false;
  if(ownsCopyFocus&&document.activeElement===shareButton){
   shareLink.focus();shareLink.select();$("share-status").textContent=`${reason} The specimen link is selected so you can copy it.`;
  }else $("share-status").textContent=`${reason} The specimen link is available for manual copying.`;
 };
 cancelSpecimenShare=cancel;
 shareButton.addEventListener("blur",releaseCopyFocus,{once:true});
 try{
  if(!navigator.clipboard?.writeText){finish("unavailable");return;}
  deadline=window.setTimeout(()=>finish("timeout"),15_000);
  Promise.resolve(navigator.clipboard.writeText(url)).then(()=>finish("success"),()=>finish("unavailable"));
 }catch{
  finish("unavailable");
 }
};
window.addEventListener("pagehide",()=>{shareRequest++;cancelSpecimenShare?.();});
function setArenaPlaying(value:boolean){if(value)retireSpecimenShare();playing=value;$("play").textContent=playing?"Pause":"Play";}
setArenaPlaying(playing);
function setSkinPlaying(value:boolean){if(value)retireSpecimenShare();skinPlaying=value;$("skin-play").textContent=skinPlaying?"Pause pose":"Play pose";}
$("skin-play").onclick=()=>setSkinPlaying(!skinPlaying);
skinReframe.onclick=()=>{if(!skinReframeAvailable())return;fitCamera();};
skinSwap.onclick=()=>{
 if(!skinSwapAvailable())return;
 const firstVariant=variant.value,firstGrowth=growth.value,secondVariant=compareVariant.value,secondGrowth=compareGrowth.value;
 variant.value=secondVariant;growth.value=secondGrowth;compareVariant.value=firstVariant;compareGrowth.value=firstGrowth;
 rebuild();
};
skinSource.onchange=()=>{expectedTemplateHash="";expectedSidecarHash="";templateRevision={assetHash:"",sidecarHash:"",replayVersion:1};replayInputError=null;setSkinPlaying(false);rebuild();};
function applyMorphSliders(){retireSpecimenShare();setSkinPlaying(false);refreshMorphLabels();if(!wantsTemplate())return;for(const r of rigs)r.rig.setMorphs?.(morphValues());for(const r of rigs){r.offset.set(0,0,0);r.rig.group.position.set(0,0,0);}updateRigs();arrangeSkinComparison();fitCamera();metricsPending=true;}
for(const id of FAUNA_TEMPLATE_CONTROLS){
 morphControls[id].oninput=()=>{templateRecipe="manual";applyMorphSliders();};
 morphLocks[id].onchange=()=>{retireSpecimenShare();refreshRecipeStatus();};
}
$("template-apply-recipe").onclick=()=>{if(!wantsTemplate())return;templateRecipe=DEER_INDIVIDUAL_RECIPE;lastRecipeIdentity=JSON.stringify(recipeIdentity());writeRecipeValues();applyMorphSliders();};
$("template-reset").onclick=()=>{templateRecipe="manual";for(const id of FAUNA_TEMPLATE_CONTROLS){morphControls[id].value="0";morphLocks[id].checked=false;}applyMorphSliders();};
lightSelect.onchange=()=>{inputNotices=inputNotices.filter(n=>!/^Lighting/.test(n));showInputNotices();if(lightInputError&&mode==="skin"){lightInputError=null;rebuild();return;}applyLighting();};
function showInputNotices(){const el=$("input-notices"),list=inputNotices.filter(n=>n.startsWith("Lab mode:")||(mode!=="composer"&&(n.startsWith("Biosphere version:")||n.startsWith("Biosphere input:")||n.startsWith("Seed identity:")||(mode==="skin"&&/^Lighting/.test(n)))));if(mode!=="composer"&&requestedSpeciesUnavailable)list.push(`Requested species ${requestedSpecies} is unavailable in ${world.version}; showing ${selectedSpeciesId||"the first available animal"}. Re-share this specimen to create a current link.`);el.hidden=!list.length;el.textContent=list.join(" ");}
skinFamily.onchange=rebuild;skinView.onchange=()=>{retireSpecimenShare();skinCompare.checked?rebuild():fitCamera();};skinPose.onchange=rebuild;skinCompare.onchange=rebuild;compareVariant.onchange=rebuild;compareGrowth.onchange=rebuild;
function setMode(v:Mode){if(mode!=="composer"&&v==="composer")disposeActors();mode=v;if(v==="arena")time=clampArenaTime(time);modeSelect.value=v;syncSeedDraftNotice();$<HTMLInputElement>("skin-time").value=String(time);if(v==="arena")timeSlider.value=String(time);rebuild();}
$<HTMLSelectElement>("skin-focus").onchange=()=>{retireSpecimenShare();fitCamera();};
skinTime.onfocus=()=>setSkinPlaying(false);
$<HTMLInputElement>("skin-time").oninput=()=>{const raw=$<HTMLInputElement>("skin-time").value;if(!raw.trim())return;const value=Number(raw);if(Number.isFinite(value)){retireSpecimenShare();setSkinPlaying(false);time=Math.max(0,Math.min(120,value));updateRigs();if($<HTMLSelectElement>("skin-focus").value==="head")fitCamera();invalidateRendererMeasurement();}};
$<HTMLInputElement>("skin-time").onblur=()=>{skinTime.value=String(time);};
$("regenerate").onclick=()=>regenerate();seed.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&!e.repeat)regenerate();};profile.onchange=()=>regenerate();date.onchange=rebuild;modeSelect.onchange=()=>setMode(modeSelect.value as Mode);speciesSelect.onchange=()=>{selectedSpeciesId=speciesSelect.value;rebuild();};normalize.onchange=rebuild;skeleton.onchange=rebuild;neutral.onchange=rebuild;variant.onchange=rebuild;growth.onchange=rebuild;gaitSelect.onchange=()=>{retireSpecimenShare();gait=gaitSelect.value as CreatureGait;invalidateRendererMeasurement();};terrainSelect.onchange=()=>{terrain=terrainSelect.value as TerrainKind;rebuild();};crowdSelect.onchange=()=>{actorCount=Number(crowdSelect.value) as CreatureLabState["actorCount"];rebuild();};$("play").onclick=()=>setArenaPlaying(!playing);$("reset").onclick=()=>{retireSpecimenShare();if(mode==="arena")setArenaPlaying(false);time=0;timeSlider.value="0";updateRigs();invalidateRendererMeasurement();};timeSlider.onfocus=()=>setArenaPlaying(false);timeSlider.oninput=()=>{const raw=timeSlider.value;if(!raw.trim())return;const value=Number(raw);if(!Number.isFinite(value))return;retireSpecimenShare();setArenaPlaying(false);time=clampArenaTime(value);timeSlider.value=String(time);updateRigs();invalidateRendererMeasurement();};timeSlider.onblur=()=>{timeSlider.value=String(time);};$("export-json").onclick=exportJson;
function layout(){invalidateRendererMeasurement();const vp=$("viewport"),panel=document.querySelector<HTMLElement>(".side-panel"),labels=$("creature-labels"),header=document.querySelector<HTMLElement>(".topbar"),bottom=innerWidth<=850&&panel?`${Math.ceil(panel.getBoundingClientRect().height)}px`:"32px",top=`${Math.ceil(header?.getBoundingClientRect().height||82)}px`;vp.style.top=top;vp.style.bottom=bottom;labels.style.top=top;labels.style.bottom=bottom;camera.aspect=Math.max(1,vp.clientWidth)/Math.max(1,vp.clientHeight);camera.updateProjectionMatrix();renderer.setSize(Math.max(1,vp.clientWidth),Math.max(1,vp.clientHeight));if(ready&&!userAdjustedCamera)fitCamera();}addEventListener("resize",layout);const layoutObserver=new ResizeObserver(()=>layout());layoutObserver.observe(document.querySelector<HTMLElement>(".side-panel")!);layoutObserver.observe(document.querySelector<HTMLElement>(".topbar")!);
Object.defineProperty(window,"__creatureLab",{configurable:false,writable:false,value:{get ready(){return ready;},get error(){return error||null;},get world(){return clone(world);},get dated(){return clone(dated);},get mode(){return mode;},get selectedSpeciesId(){return selectedSpeciesId;},get displayedSpeciesIds(){return [...displayedSpeciesIds];},get time(){return time;},get gait(){return gait;},get playing(){return playing;},get skinPlaying(){return skinPlaying;},get terrain(){return terrain;},get actorCount(){return rigs.length;},get poses(){return clone(poses);},get skinDetails(){return skinDetails();},get authoredDetails(){return rigs.flatMap(r=>r.rig.diagnostics?[{...r.rig.diagnostics(),sidecarHash:templateCache?.sidecarHash??null}]:[]);},get specimenState(){return specimenState();},get specimenUrl(){return creatureLabUrl(location.href,specimenState());},get individuals(){return rigs.map(r=>({id:r.id,speciesId:r.species.id,genome:r.source==="procedural"?clone(r.genome):null,source:r.source,scale:r.rig.group.scale.toArray()}));},get renderer(){return rendererSnapshot();},get cpuMs(){return rendererMetricsAvailable()?cpuMs:null;},get fps(){return rendererMetricsAvailable()?fps:null;},get composer(){return mode==="composer"?composer.details():null;},get eyeView(){return mode==="composer"&&composer.focus()==="eyes"?composer.eyeView(camera):null;},get camera(){return cameraDetails();},get lighting(){return lightingDetails();}}});
renderer.domElement.addEventListener("webglcontextlost",event=>{event.preventDefault();markPreviewUnavailable();});
renderer.domElement.addEventListener("webglcontextrestored",()=>{
 cancelPreviewCapture("Preview PNG cancelled: the WebGL context was restored. Save a new frame once the preview is ready.");
 previewState="recovering";suspendCameraControlsForPreviewRecovery();invalidateRendererMeasurement();
 $("renderer-status").textContent="WebGL context restored. Rebuilding the preview; measurements remain unavailable until a successful render.";
 updateMetrics();
});
// Orbit input can change the view between frames. Damping/follow changes inside
// frame() are immediately followed by the render and keep the metric cadence.
controls.addEventListener("change",()=>{if(!updatingFrameView)invalidateRendererMeasurement(false);});
document.addEventListener("visibilitychange",()=>{if(document.hidden)cancelPreviewCapture("Preview PNG cancelled: the page was hidden.");invalidateRendererMeasurement();});
function frame(now:number){
 requestAnimationFrame(frame);
 if(document.hidden){lastFrame=now;return;}
 const start=performance.now(),dt=Math.min(.1,Math.max(0,(now-lastFrame)/1000));lastFrame=now;
 if(skinPlaying&&mode==="skin"){time=(time+dt)%120;skinTime.value=time.toFixed(2);}
 if(playing&&mode==="arena"){time=(time+dt)%20;timeSlider.value=time.toFixed(2);}
 if(mode==="composer"&&composer.playing){time=(time+dt)%120;composer.syncTime(time);}
 updatingFrameView=true;
 try{updateRigs();controls.update();positionCreatureLabels();}
 catch(cause){
  arenaPoseValidity.valid=false;
  try{invalidateRendererMeasurement();}catch{/* Preserve the original update failure if diagnostics also fail. */}
  throw cause;
 }finally{updatingFrameView=false;}
 if(renderer.getContext().isContextLost()&&previewState!=="unavailable")markPreviewUnavailable();
 if(previewState==="unavailable"){
  if(metricsPending){metricsPending=false;updateMetrics();}
  return;
 }
 try{renderer.render(scene,camera);}catch(cause){
  if(renderer.getContext().isContextLost()){markPreviewUnavailable();return;}
  previewState="recovering";
  suspendCameraControlsForPreviewRecovery();
  cancelPreviewCapture("Preview PNG cancelled: the 3D preview could not render. Save again after recovery.");
  invalidateRendererMeasurement();
  const message="The 3D preview could not render yet. Retrying; measurements and camera controls remain unavailable.";
  if($("renderer-status").textContent!==message)$("renderer-status").textContent=message;
  return;
 }
 if(renderer.getContext().isContextLost()){
  markPreviewUnavailable();
  return;
 }
 if(previewState==="recovering"){
  previewState="available";resumeCameraControlsAfterPreviewRecovery();resetRendererTiming();lastFrame=lastFps=now;
  $("renderer-status").textContent="3D preview restored. Renderer measurements await a ready specimen frame.";
 }
 if(!specimenReadyForMeasurement()||document.hidden){
  if(measurementFresh||cpuMs!==null||fps!==null)metricsPending=true;
  measurementFresh=false;
  cpuMs=null;fps=null;frameN=0;lastFps=now;
  if(metricsPending){metricsPending=false;updateMetrics();}
  return;
 }
 if(previewCapture?.copyFrame()){
  // Capture/encoding setup and its frame interval are diagnostic overhead,
  // not a renderer CPU/FPS sample. Playback flags and pose time stay intact.
  invalidateRendererMeasurement();
  return;
 }
 if(!measurementFresh){
  measurementFresh=true;fps=null;frameN=0;lastFps=now;metricsPending=true;
  $("renderer-status").textContent="3D preview available. Renderer measurements are from a successful specimen frame.";
 }
 cpuMs=performance.now()-start;frameN++;
 if(now-lastFps>500){fps=frameN*1000/(now-lastFps);frameN=0;lastFps=now;metricsPending=true;}
 if(metricsPending){metricsPending=false;updateMetrics();}
}
layout();regenerate(true);layout();requestAnimationFrame(frame);
for(const navigation of [$<HTMLElement>("creature-labels"),$<HTMLElement>("ancestry-list")])navigation.addEventListener("pointerdown",event=>{
 if(!event.isPrimary||event.button!==0||!(event.target instanceof Element))return;
 const button=event.target.closest<HTMLButtonElement>("button[data-creature-id]");
 if(button&&navigation.contains(button)&&!button.disabled)event.preventDefault();
});
function renderLabels(){const layer=$("creature-labels"),ids=mode==="gallery"||mode==="ancestry"?displayedSpeciesIds:[],signature=`${mode}/${dated?.dateMyr}/${ids.join("/")}`;if(signature===labelSignature)return;labelSignature=signature;layer.className=mode;const labelSpecies=new Map<string,AnimalSpecies>();if(ids.length)for(const s of animals())if(!labelSpecies.has(s.id))labelSpecies.set(s.id,s);layer.innerHTML=ids.map(id=>{const s=labelSpecies.get(id);return s?`<button class="creature-card ${isExtant(s)?"":"archive"}" data-creature-id="${esc(id)}">${esc(s.name)}<span>${s.birthMyr} Myr · ${isExtant(s)?"EXTANT":"ARCHIVE"}</span></button>`:"";}).join("");creatureLabelCards.clear();layer.querySelectorAll<HTMLButtonElement>("[data-creature-id]").forEach(b=>{const id=b.dataset.creatureId!;if(!creatureLabelCards.has(id))creatureLabelCards.set(id,b);b.onclick=()=>{selectedSpeciesId=id;speciesSelect.value=selectedSpeciesId;mode="anatomy";modeSelect.value=mode;rebuild();};});positionCreatureLabels();}
function positionCreatureLabels(){if(mode!=="gallery"&&mode!=="ancestry")return;const lr=$("creature-labels").getBoundingClientRect(),v=creatureLabelPositionScratch,box=creatureLabelBoundsScratch;for(let i=0;i<rigs.length;i++){const card=creatureLabelCards.get(rigs[i]!.species.id);if(!card)continue;box.setFromObject(rigs[i]!.rig.group);box.getCenter(v);v.y=box.min.y-.08;v.project(camera);const visible=Number.isFinite(v.x)&&Number.isFinite(v.y)&&Number.isFinite(v.z)&&v.z>=-1&&v.z<=1;const hidden=!visible;if(card.hidden!==hidden)card.hidden=hidden;if(!visible)continue;card.style.left=`${(v.x+1)*.5*lr.width}px`;card.style.top=`${(1-v.y)*.5*lr.height+4}px`;}}
addEventListener("creature-label-refresh",renderLabels);renderLabels();
