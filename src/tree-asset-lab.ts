import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadTreeAssetFamily,TREE_REFERENCE_HEIGHT_M,TREE_WIND_PERIOD_NS,type TreeAssetFamily,type TreeAssetOptions} from './tree-asset.ts';
import {TREE_FAMILY_ALLOMETRY_ENVELOPE,treeAllometryCardScale} from './tree-allometry.ts';
import {RenderProfile} from './render-profile.ts';
import {fitFaunaReviewShadow} from './fauna-review-lighting.ts';
import {treePreviewFilename} from './tree-preview-source-identity.ts';

const $=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
const status=$<HTMLElement>('status'),diagnosticsOutput=$<HTMLPreElement>('diagnostics'),rendererStatus=$<HTMLElement>('renderer-status'),diagnosticsDownloadButton=$<HTMLButtonElement>('download-diagnostics');
const savePreviewButton=$<HTMLButtonElement>('save-preview'),previewExportStatus=$<HTMLElement>('preview-export-status');
const clearPerformanceHistoryButton=$<HTMLButtonElement>('clear-performance-history'),performanceHistoryStatus=$<HTMLElement>('performance-history-status');
const renderShadowsInput=$<HTMLInputElement>('render-shadows');
const woodVisibleInput=$<HTMLInputElement>('wood-visible'),foliageVisibleInput=$<HTMLInputElement>('foliage-visible');
const animationInput=$<HTMLInputElement>('animate');
const singleSpecimenHeightInput=$<HTMLInputElement>('single-specimen-height'),singleSpecimenHeightStatus=$<HTMLElement>('single-specimen-height-status');
const [MIN_SINGLE_SPECIMEN_HEIGHT_M,MAX_SINGLE_SPECIMEN_HEIGHT_M]=TREE_FAMILY_ALLOMETRY_ENVELOPE.heightM;
singleSpecimenHeightInput.min=String(MIN_SINGLE_SPECIMEN_HEIGHT_M);singleSpecimenHeightInput.max=String(MAX_SINGLE_SPECIMEN_HEIGHT_M);
singleSpecimenHeightStatus.textContent=`Choose an integer from ${MIN_SINGLE_SPECIMEN_HEIGHT_M} to ${MAX_SINGLE_SPECIMEN_HEIGHT_M} m after loading trees and selecting one specimen. The height preference is retained across populations.`;
const transmissionSelect=$<HTMLSelectElement>('transmission');
const transmissionPresetValues=new Set(Array.from(transmissionSelect.options,option=>option.value));
let customTransmissionOption:HTMLOptionElement|null=null;
function syncTransmissionSelection(value:string){
  customTransmissionOption?.remove();customTransmissionOption=null;
  if(!transmissionPresetValues.has(value)){
    customTransmissionOption=new Option(`${value} (custom)`,value);transmissionSelect.add(customTransmissionOption);
  }
  transmissionSelect.value=value;
}
let renderer:THREE.WebGLRenderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:'high-performance'});}
catch(error){
  const message=error instanceof Error?error.message:String(error);
  status.textContent='WebGL could not be initialized. This lab needs WebGL support; see the diagnostic details.';
  diagnosticsOutput.textContent=`Renderer startup failed: ${message}`;
  document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('aside input, aside select, aside button').forEach(control=>control.disabled=true);
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.2;renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.shadowMap.enabled=renderShadowsInput.checked;renderer.shadowMap.type=THREE.PCFShadowMap;
renderer.info.autoReset=false; // Explicit frame reset includes both shadow and main draws.
const profile=new RenderProfile(renderer.getContext() as WebGL2RenderingContext);profile.setEnabled(true);
$('viewport').append(renderer.domElement);
renderer.domElement.tabIndex=0;
renderer.domElement.setAttribute('aria-label','Tree Asset Lab 3D preview');
renderer.domElement.setAttribute('aria-describedby','tree-camera-help');
const scene=new THREE.Scene();scene.background=new THREE.Color('#a6bfd0');
const camera=new THREE.PerspectiveCamera(50,1,.1,400);camera.position.set(40,22,64);
let controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,9,0);controls.update();
renderer.domElement.addEventListener('keydown',event=>{
  if(cameraInputAvailable()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.code))return;
  event.preventDefault();event.stopImmediatePropagation();
},{capture:true});
controls.listenToKeyEvents(renderer.domElement);
renderer.domElement.addEventListener('keydown',event=>{
  if(!cameraInputAvailable())return;
  if((event.code!=='PageUp'&&event.code!=='PageDown')||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  event.preventDefault();
  camera.position.sub(controls.target).multiplyScalar(event.code==='PageUp'?.9:1.1).add(controls.target);
  controls.update();
});
const sun=new THREE.DirectionalLight(0xfff6e5,3);sun.position.set(-30,55,25);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-45,right:45,top:35,bottom:-35,near:1,far:140});
// A signed authored-normal offset can push a backlit two-sided card into its
// own shadow. Use the same depth bias for off/transmission lab comparisons.
sun.shadow.normalBias=0;sun.shadow.bias=-.0001;scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4dcf0,0x41472c,1));
const ground=new THREE.Mesh(new THREE.PlaneGeometry(180,180),new THREE.MeshStandardMaterial({color:0x72765b,roughness:1}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const grid=new THREE.GridHelper(100,20,0x465246,0x697463);grid.position.y=.01;scene.add(grid);
let family:TreeAssetFamily|undefined,batches:ReturnType<TreeAssetFamily['createBatch']>[]=[];
type SourceByteIdentifier={bytes:number,sha256:string|null,hashStatus:'available'|'unavailable',reason:string|null};
type InputIdentifiers={algorithm:'SHA-256',description:string,lod0:SourceByteIdentifier,lod1:SourceByteIdentifier};
let inputIdentifiers:InputIdentifiers|null=null;
type SourceTriangleLevel={wood:number,foliage:number,total:number};
type SourceTriangleCounts={lod0:SourceTriangleLevel,lod1:SourceTriangleLevel};
let sourceTriangleCounts:SourceTriangleCounts|null=null;
function countSourceTriangles(target:TreeAssetFamily):SourceTriangleCounts{
  const count=(geometry:THREE.BufferGeometry)=>{
    const elements=geometry.index?.count??geometry.getAttribute('position')?.count;
    if(typeof elements!=='number'||!Number.isSafeInteger(elements)||elements<0||!Number.isSafeInteger(elements/3))throw new Error('Source tree geometry requires a finite integral triangle count.');
    return elements/3;
  };
  const level=(index:0|1):SourceTriangleLevel=>{
    // The loader sorts its validated bark/foliage primitives by material name.
    const parts=target.lods[index];
    if(parts.length!==2||parts[0].material.name!=='MAT_AtlasBark'||parts[1].material.name!=='MAT_AtlasFoliage')throw new Error('Unexpected source tree wood/foliage ordering.');
    const wood=count(parts[0].geometry),foliage=count(parts[1].geometry),total=wood+foliage;
    if(!Number.isSafeInteger(total))throw new Error('Source tree triangle total exceeds the safe integer range.');
    return {wood,foliage,total};
  };
  return {lod0:level(0),lod1:level(1)};
}
function syncSourceTriangleTable(){
  for(const index of [0,1] as const){
    const row=$<HTMLTableRowElement>(`source-triangles-lod${index}`),counts=sourceTriangleCounts?.[index===0?'lod0':'lod1'];
    row.classList.toggle('selected-lod',index===lod);row.setAttribute('aria-current',String(index===lod));
    row.querySelector('th')!.textContent=`LOD${index}${index===lod?' (selected)':''}`;
    for(const key of ['wood','foliage','total'] as const)row.querySelector<HTMLElement>(`[data-part="${key}"]`)!.textContent=counts?counts[key].toLocaleString('en-US'):'—';
  }
  const change=$('source-triangles-change');
  const signed=(value:number)=>`${value>0?'+':''}${value.toLocaleString('en-US')}`;
  for(const key of ['wood','foliage','total'] as const){
    const differenceCell=$('source-triangles-difference').querySelector<HTMLElement>(`[data-part="${key}"]`)!,percentageCell=$('source-triangles-percentage').querySelector<HTMLElement>(`[data-part="${key}"]`)!;
    if(!sourceTriangleCounts){differenceCell.textContent='Unavailable';percentageCell.textContent='Unavailable';continue;}
    const baseline=sourceTriangleCounts.lod0[key],difference=sourceTriangleCounts.lod1[key]-baseline;
    differenceCell.textContent=signed(difference);
    percentageCell.textContent=baseline===0?'Unavailable':`${difference>0?'+':''}${(difference/baseline*100).toFixed(1)}%`;
  }
  change.textContent=sourceTriangleCounts?'Changes are LOD1 minus LOD0 per tree. Each percentage uses its own column’s LOD0 count; a zero LOD0 count makes that percentage unavailable.':'Load a valid LOD pair to compare source geometry.';
}
let date=0n,lod:0|1=0,loading=false,loadRequest=false,loadError='',frames=0,last=performance.now(),renderCPUms=0,webglContextLost=false,contextRecoveryPending=false;
function syncWindCycleOffset(){
  const offset=((date%TREE_WIND_PERIOD_NS)+TREE_WIND_PERIOD_NS)%TREE_WIND_PERIOD_NS;
  const seconds=(value:bigint)=>{const whole=value/1_000_000_000n,fraction=(value%1_000_000_000n).toString().padStart(9,'0').replace(/0+$/,'');return `${whole}${fraction?'.'+fraction:''}`;};
  const text=`Applied wind-date cycle offset: ${seconds(offset)} s / ${seconds(TREE_WIND_PERIOD_NS)} s.`;
  const output=$('wind-cycle-offset');if(output.textContent!==text)output.textContent=text;
}
syncWindCycleOffset();
let population=3,lastFit:{population:number,target:[number,number,number],radiusM:number,distanceM:number,aspect:number}|null=null;
let singleSpecimenHeightM=16;
let foliageCoverage:'mask'|'hash'='mask';
let woodVisible=woodVisibleInput.checked,foliageVisible=foliageVisibleInput.checked;
let diagnosticsRefreshPending=false;
let invalidDateDraft=false;
let discardedDateValue:string|null=null;
const dateDraftStatus=$('date-draft-status');
let animationEnabled=animationInput.checked;
let skipNextFrameInterval=document.hidden;
let performanceHistoryResetPending=false;
let previewSaveBusy=false,previewSaveRequest=0,previewEncodesPending=0;
let activePreviewSaveCleanup:(()=>void)|null=null;
const pendingPreviewDownloadCleanups=new Set<()=>void>();
function cameraInputAvailable(){return controls.enabled&&!loading&&!loadRequest&&!webglContextLost&&!contextRecoveryPending&&!renderer.getContext().isContextLost()&&!document.hidden;}
function previewUnavailable(requireFreshMeasurements=true){return !family||loading||loadRequest||webglContextLost||renderer.getContext().isContextLost()||contextRecoveryPending||document.hidden||requireFreshMeasurements&&diagnosticsRefreshPending;}
function syncFitButtons(){
  const disabled=!family||!cameraInputAvailable();
  const fitPopulationButton=$<HTMLButtonElement>('fit-population');
  if(fitPopulationButton.disabled!==disabled)fitPopulationButton.disabled=disabled;
  const fitFrontButton=$<HTMLButtonElement>('fit-front');
  if(fitFrontButton.disabled!==disabled)fitFrontButton.disabled=disabled;
  const fitSideButton=$<HTMLButtonElement>('fit-side');
  if(fitSideButton.disabled!==disabled)fitSideButton.disabled=disabled;
  const fitTopButton=$<HTMLButtonElement>('fit-top');
  if(fitTopButton.disabled!==disabled)fitTopButton.disabled=disabled;
  const heightDisabled=disabled||population!==1;
  if(singleSpecimenHeightInput.disabled!==heightDisabled)singleSpecimenHeightInput.disabled=heightDisabled;
}
function syncDiagnosticsDownload(){
  const diagnosticsDisabled=previewUnavailable();
  if(diagnosticsDownloadButton.disabled!==diagnosticsDisabled)diagnosticsDownloadButton.disabled=diagnosticsDisabled;
  if(clearPerformanceHistoryButton.disabled!==diagnosticsDisabled)clearPerformanceHistoryButton.disabled=diagnosticsDisabled;
  const saveDisabled=previewSaveBusy||previewUnavailable();
  if(savePreviewButton.disabled!==saveDisabled)savePreviewButton.disabled=saveDisabled;
}
function invalidatePreviewSave(message:string,completedMessage='Preview changed. Save a new PNG for the current view.'){
  const wasBusy=previewSaveBusy;previewSaveRequest++;activePreviewSaveCleanup?.();previewSaveBusy=false;
  if(wasBusy)previewExportStatus.textContent=message;
  else if(previewExportStatus.textContent.startsWith('Preview PNG download requested'))previewExportStatus.textContent=completedMessage;
  syncDiagnosticsDownload();
}
function invalidateMeasurements(){invalidatePreviewSave('Preview changed while preparing the PNG. Save a new PNG for the applied view.','Preview changed. Save a new PNG for the current view.');profile.clear();diagnosticsRefreshPending=true;syncDiagnosticsDownload();}
function invalidateMeasurementsForVisibilityChange(hidden:boolean){
  if(hidden)invalidatePreviewSave('Tree Asset Lab tab became hidden while preparing the PNG. Save a new PNG after returning.','Tree Asset Lab tab visibility changed. Save a new PNG after returning.');
  else invalidatePreviewSave('Preview changed while preparing the PNG. Save a new PNG for the applied view.','Preview changed. Save a new PNG for the current view.');
  profile.clear();diagnosticsRefreshPending=true;syncDiagnosticsDownload();
}
function clearPerformanceHistory(){
  if(previewUnavailable()){
    syncDiagnosticsDownload();
    performanceHistoryStatus.textContent='Performance history can be cleared after loading finishes and a fresh preview frame is available in this visible tab with a working WebGL context.';
    return;
  }
  profile.clear();diagnosticsRefreshPending=true;skipNextFrameInterval=true;performanceHistoryResetPending=true;
  syncDiagnosticsDownload();diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
  performanceHistoryStatus.textContent='Performance history cleared. Waiting for the next successfully rendered frame.';
}
function treePartVisibility(){return {wood:woodVisible,foliage:foliageVisible};}
function applyTreePartVisibility(target=batches){
  for(const batch of target){batch.meshes[0].visible=woodVisible;batch.meshes[1].visible=foliageVisible;}
}
function treePartDescription(){return woodVisible&&foliageVisible?'wood and foliage':woodVisible?'wood only':foliageVisible?'foliage only':'no tree parts (ground and grid only)';}
function syncTreePartStatus(){
  const target=$('tree-parts-status'),text=woodVisible||foliageVisible?`Visible tree parts: ${treePartDescription()}. Ground and grid remain visible.`:'All tree parts are hidden. Ground and grid remain visible.';
  if(target.textContent!==text)target.textContent=text;
}
function setTreePartVisibility(){
  const changed=woodVisible!==woodVisibleInput.checked||foliageVisible!==foliageVisibleInput.checked;
  woodVisible=woodVisibleInput.checked;foliageVisible=foliageVisibleInput.checked;
  applyTreePartVisibility();syncTreePartStatus();
  if(changed)invalidateMeasurements();
}
function setAnimationEnabled(enabled:boolean){if(animationInput.checked!==enabled)animationInput.checked=enabled;if(animationEnabled===enabled)return;animationEnabled=enabled;invalidateMeasurements();}
controls.addEventListener('change',invalidateMeasurements);
document.addEventListener('visibilitychange',()=>{
  skipNextFrameInterval=true;
  invalidateMeasurementsForVisibilityChange(document.hidden);
  syncFitButtons();
  if(!webglContextLost&&!renderer.getContext().isContextLost()&&!contextRecoveryPending&&(family||loadError))diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
});
function syncLoadControls(){const busy=loading||loadRequest;if(busy)invalidatePreviewSave('Tree assets are being replaced. Save a new PNG after loading.','Preview is being replaced. Save a new PNG after loading.');for(const id of ['lod0-file','lod1-file','coverage','transmission'])$<HTMLInputElement|HTMLSelectElement>(id).disabled=busy;$<HTMLButtonElement>('load-assets').disabled=busy;syncFitButtons();syncDiagnosticsDownload();}
const fileRequestPermit=Symbol('Tree Asset Lab file request');
let fileRequestGeneration=0;
window.addEventListener('pagehide',()=>{
  if(!loadRequest)return;
  fileRequestGeneration++;
  loadRequest=false;
  status.textContent='Tree asset replacement cancelled while leaving this page. The applied pair is unchanged; retry after returning.';
  syncLoadControls();
});
function fitSnapshot(fit=lastFit){return fit?{...fit,target:[...fit.target] as [number,number,number]}:null;}
function setLOD(value:0|1){
  if(value!==0&&value!==1)throw new Error('Unsupported lab LOD');
  const changed=value!==lod;
  lod=value;$<HTMLSelectElement>('lod').value=String(lod);batches.forEach((batch,i)=>batch.group.visible=i===lod);syncSourceTriangleTable();
  if(changed)invalidateMeasurements();
}
function setRenderShadows(enabled:boolean){
  renderShadowsInput.checked=enabled;
  if(renderer.shadowMap.enabled===enabled)return;
  renderer.shadowMap.enabled=enabled;invalidateMeasurements();
}
function clearInvalidDateDraft(){invalidDateDraft=false;$('date').removeAttribute('aria-invalid');}
function applyDate(value:bigint,fromAnimation:boolean){
  if(typeof value!=='bigint')throw new TypeError('Tree Asset Lab date must be bigint nanoseconds');
  const changed=value!==date;
  family?.setDate(value);date=value;
  syncWindCycleOffset();
  if(!fromAnimation&&changed)invalidateMeasurements();
  if(document.activeElement!==$('date')&&(!fromAnimation||!invalidDateDraft)){
    $<HTMLInputElement>('date').value=String(date);
    if(!fromAnimation)clearInvalidDateDraft();
  }
}
// Explicit API dates retain the focused-input policy; only animation protects a rejected blurred draft.
function setDate(value:bigint){applyDate(value,false);}
const WIND_INSPECTION_STEP_NS=100_000_000n;
function stepWind(sign:-1|1){
  setAnimationEnabled(false);
  try{
    const replaceInvalidDateStatus=invalidDateDraft&&status.textContent==='Enter an integer nanosecond date.';
    clearInvalidDateDraft();
    setDate(date+BigInt(sign)*WIND_INSPECTION_STEP_NS);$<HTMLInputElement>('date').value=String(date);loadError='';
    if(replaceInvalidDateStatus)status.textContent=`Date ${date} ns applied; wind animation paused.`;
    $('wind-step-status').textContent=`Leaf-wind pose stepped ${sign<0?'backward':'forward'} by 0.1 s; animation paused.`;
  }catch(error){
    loadError=error instanceof Error?error.message:String(error);
    $('wind-step-status').textContent=`Could not step leaf-wind pose: ${loadError}`;
  }
}
function textureRGBA8MipBytesEstimate(){
  if(!family)return 0;
  let sum=0;
  for(const t of family.textures){
    if(t.mipmaps.length){
      for(const image of t.mipmaps as {width:number;height:number}[]){
        const w=image?.width,h=image?.height;
        if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1)throw new Error('Cannot estimate texture bytes: invalid mipmap dimensions');
        sum+=w*h*4;
      }
      continue;
    }
    const image=t.image as {width:number;height:number};let w=image.width,h=image.height,total=0;
    if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1)throw new Error('Cannot estimate texture bytes: invalid image dimensions');
    while(true){total+=w*h*4;if(!t.generateMipmaps||w===1&&h===1)break;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2));}
    sum+=total;
  }
  return sum;
}
function syncSourceTextureSummary(){
  if(!family)return;
  const display=(id:string,read:()=>number,suffix='')=>{
    let text='Unavailable';
    try{
      const value=read();
      if(Number.isSafeInteger(value)&&value>=0)text=`${value.toLocaleString('en-US')}${suffix}`;
    }catch{/* Keep each source value independently unavailable if it cannot be read. */}
    $(id).textContent=text;
  };
  display('source-textures-count',()=>family!.textures.size);
  display('source-textures-png-bytes',()=>family!.embeddedTextureBytes,' bytes');
  display('source-textures-rgba8-bytes',textureRGBA8MipBytesEstimate,' bytes (estimate)');
  const rows:HTMLTableRowElement[]=[];
  for(const texture of family.textures){
    const row=document.createElement('tr'),heading=document.createElement('th');
    heading.scope='row';heading.textContent=`Loaded texture ${rows.length+1}${typeof texture.name==='string'&&texture.name.length?` · ${texture.name}`:''}`;row.append(heading);
    const readText=(read:()=>string)=>{try{return read();}catch{return 'Unavailable';}};
    const values=[
      readText(()=>{const image=texture.image as {width?:unknown;height?:unknown}|null|undefined,w=image?.width,h=image?.height;return typeof w==='number'&&Number.isSafeInteger(w)&&w>0&&typeof h==='number'&&Number.isSafeInteger(h)&&h>0?`${w} × ${h}`:'Unavailable';}),
      readText(()=>Array.isArray(texture.mipmaps)?String(texture.mipmaps.length):'Unavailable'),
      readText(()=>typeof texture.generateMipmaps==='boolean'?(texture.generateMipmaps?'Yes':'No'):'Unavailable'),
    ];
    for(const value of values){const cell=document.createElement('td');cell.textContent=value;row.append(cell);}
    rows.push(row);
  }
  $('source-texture-rows').replaceChildren(...rows);
  $('source-textures-status').textContent='Applied LOD pair. Values are retained until another pair is successfully applied.';
}
function diagnostics(){
  const measurementState=webglContextLost||renderer.getContext().isContextLost()?'context-lost':contextRecoveryPending?'recovering':document.hidden?'hidden':diagnosticsRefreshPending?'pending':'current';
  const measurementsCurrent=measurementState==='current';
  let materialCount=0;
  if(family){const materials=new Set<THREE.Material>();for(const level of family.lods)for(const mesh of level)materials.add(mesh.material);materialCount=materials.size;}
  return {ready:!!family,loading:loading||loadRequest,error:loadError,lod,date:String(date),animationEnabled,profilePoseScope:animationEnabled?'Samples span successive animated wind poses.':'Samples describe the currently applied static wind pose.',renderShadows:renderer.shadowMap.enabled,treePartVisibility:treePartVisibility(),foliageCoverage,specimenSkeletonHeightsM:[...SPECIMEN_HEIGHTS_M],specimenSkeletonHeightsDescription:'Reference heights for the three-specimen view, not the active single-specimen height.',singleSpecimenSkeletonHeight:{preferredM:singleSpecimenHeightM,appliedM:family&&population===1?singleSpecimenHeightM:null,rangeM:[MIN_SINGLE_SPECIMEN_HEIGHT_M,MAX_SINGLE_SPECIMEN_HEIGHT_M]},textures:family?.textures.size??0,
  inputIdentifiers:inputIdentifiers?structuredClone(inputIdentifiers):null,
  leafCardScaling:family?{
    description:'Base family allometry factors for physical skeleton heights, with crown/trunk ratios of 1, before selected LOD and optional distance compensation. These are not final rendered scales.',
    hasAllometryReference:family.canopyPresentation.allometry!==null,
    baseAllometryFactors:SPECIMEN_HEIGHTS_M.map(heightM=>({skeletonHeightM:heightM,scale:treeAllometryCardScale(family!.canopyPresentation.allometry,heightM,1,1)})),
    activeSingleSpecimenBaseAllometry:population===1?{skeletonHeightM:singleSpecimenHeightM,scale:treeAllometryCardScale(family.canopyPresentation.allometry,singleSpecimenHeightM,1,1)}:null,
    lod1Factor:family.lod1CardScale,selectedLODFactor:lod===1?family.lod1CardScale:1,
    distanceCompensation:{enabled:!!family.cardCompensation&&family.cardCompensation.maxScale>1,maxScale:family.cardCompensation?.maxScale??1,targetPixels:family.cardCompensation?.targetPixels??null},
  }:null,
  sourceGeometryTrianglesPerTree:sourceTriangleCounts?{description:'Full source geometry triangles per tree, from index count or non-indexed position count divided by three. Independent of part visibility, population, shadows, foliage coverage and measured rendering performance.',...structuredClone(sourceTriangleCounts)}:null,
  leafTransmission:family?.leafTransmission?{factor:family.leafTransmission.factor,tint:family.leafTransmission.tint}:null,
  coverageMaterials:family?{color:family.lods[0].map(m=>({name:m.material.name,alphaTest:m.material.alphaTest,alphaHash:m.material.alphaHash})),shadows:batches.map(b=>b.meshes.map(m=>({depth:{alphaTest:m.customDepthMaterial!.alphaTest,alphaHash:m.customDepthMaterial!.alphaHash},distance:{alphaTest:m.customDistanceMaterial!.alphaTest,alphaHash:m.customDistanceMaterial!.alphaHash}})))}:null,
  materials:materialCount,shadowMaterials:batches.length*4,sharedMaterials:family?.lods[0].every((m,i)=>m.material===family!.lods[1][i].material)??false,
  texturePNGContainerBytes:family?.embeddedTextureBytes??0,textureRGBA8MipBytesEstimate:textureRGBA8MipBytesEstimate(),
  viewConfiguration:{
    description:'Current camera and drawing-buffer configuration; separate from historical lastFit and render timing measurements.',
    camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),fov:camera.fov,zoom:camera.zoom,aspect:camera.aspect,near:camera.near,far:camera.far},
    drawingBuffer:{width:renderer.domElement.width,height:renderer.domElement.height,pixelRatio:renderer.getPixelRatio()},
  },
  measurementState,profileHistoryScope:'Profile history covers the current visible session since the last automatic or explicit clear. Frame intervals exclude PNG capture/encoding windows and the first unknown interval after visibility, context recovery or an explicit clear; PNG capture draws are not profiled.',renderer:{calls:measurementsCurrent?renderer.info.render.calls:null,triangles:measurementsCurrent?renderer.info.render.triangles:null,textures:measurementsCurrent?renderer.info.memory.textures:null,geometries:measurementsCurrent?renderer.info.memory.geometries:null},renderCPUSubmissionMs:measurementsCurrent?renderCPUms:null,
  counterMeaning:'Draws include main and enabled shadow passes; renderer textures include retained shadow targets even when shadows are disabled; geometry counts track uploaded objects. Shared materials count PBR objects only; resource identity is not a measured GPU saving.',
  population,lastFit:fitSnapshot(),profile:profile.diagnostics(),lighting:'ACES exposure 1.2, sun 3, hemisphere 1; lab lighting, not whole-game acceptance',wind:'rigid leaf rotation only; branch wind pending'};
}
const diagnosticsDownloadStatus=$<HTMLElement>('diagnostics-download-status'),pendingDiagnosticsDownloadCleanups=new Set<()=>void>();
window.addEventListener('pagehide',()=>{
  for(const cleanup of pendingPreviewDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing other PNG download requests. */}
  }
  for(const cleanup of pendingDiagnosticsDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing other diagnostic download requests. */}
  }
});
function downloadDiagnostics(){
  if(diagnosticsDownloadButton.disabled){diagnosticsDownloadStatus.textContent=webglContextLost||contextRecoveryPending?'Diagnostics download is unavailable while WebGL is lost or recovering.':document.hidden?'Keep this tab visible to render fresh diagnostics.':diagnosticsRefreshPending?'Diagnostics will be available after the next rendered frame.':'Load a valid tree asset pair before downloading diagnostics.';return;}
  let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false,identity='Applied tree state';
  const cleanup=()=>{
    if(released)return;
    released=true;pendingDiagnosticsDownloadCleanups.delete(cleanup);
    try{anchor?.remove();}
    finally{
      try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
      finally{if(url!==undefined)URL.revokeObjectURL(url);}
    }
  };
  diagnosticsDownloadStatus.textContent='Preparing diagnostics JSON…';
  try{
    const capturedDiagnostics=diagnostics(),capturedDate=capturedDiagnostics.date;
    identity=`Wind pose at ${capturedDate} ns`;
    const snapshot={format:'universe-atlas.tree-asset-lab-diagnostics',version:1,generatedAt:new Date().toISOString(),limitations:['Diagnostic snapshot of current applied Tree Asset Lab state.','GPU resource estimates and profiling values are reported measurements or estimates as identified in the diagnostics.','This is not a whole-game performance or asset acceptance report.'],diagnostics:capturedDiagnostics};
    url=URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:'application/json'}));
    pendingDiagnosticsDownloadCleanups.add(cleanup);
    anchor=document.createElement('a');anchor.href=url;anchor.download=`tree-asset-diagnostics-${capturedDate}.json`;anchor.hidden=true;
    revokeTimer=window.setTimeout(cleanup,1000);
    document.body.append(anchor);
    try{anchor.click();}finally{anchor.remove();anchor=undefined;}
    diagnosticsDownloadStatus.textContent=`Download requested · ${identity}.`;
  }catch(error){
    try{cleanup();}catch{/* Preserve the request failure in the dedicated status. */}
    diagnosticsDownloadStatus.textContent=`Diagnostics download failed · ${identity}: ${error instanceof Error?error.message:String(error)}. Retry download.`;
  }
}
function previewViewSnapshot(){
  // Automatic wind dates deliberately do not invalidate the frozen pixel copy.
  // Explicit date changes already invalidate through invalidateMeasurements().
  return JSON.stringify({lod,population,singleSpecimenSkeletonHeightM:population===1?singleSpecimenHeightM:null,shadows:renderer.shadowMap.enabled,treePartVisibility:treePartVisibility(),animationEnabled,
    position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),projection:camera.projectionMatrix.elements,target:controls.target.toArray(),
    width:renderer.domElement.width,height:renderer.domElement.height,exposure:renderer.toneMappingExposure,
  });
}
function savePreview(){
  if(previewSaveBusy)return;
  if(previewUnavailable()){
    previewExportStatus.textContent='Load a valid tree asset pair and wait for a visible, ready WebGL preview before saving a PNG.';syncDiagnosticsDownload();return;
  }
  const request=++previewSaveRequest,requestedFamily=family,requestedInputIdentifiers=inputIdentifiers,capturedDate=String(date),capturedLOD=lod,capturedPopulation=population,capturedShadows=renderer.shadowMap.enabled,capturedTreeParts=treePartDescription();
  const canvas=renderer.domElement,width=canvas.width,height=canvas.height,snapshot=document.createElement('canvas');
  const view=previewViewSnapshot(),current=()=>request===previewSaveRequest;
  let encodingPending=false,cleaned=false,deadline:number|undefined;
  previewSaveBusy=true;previewExportStatus.textContent=`Preparing PNG of wind pose at ${capturedDate} ns…`;syncDiagnosticsDownload();
  const fail=(error:unknown)=>{if(current())previewExportStatus.textContent=`Could not save preview PNG: ${error instanceof Error?error.message:String(error)}`;};
  const finish=()=>{
    if(cleaned)return;cleaned=true;
    if(deadline!==undefined){clearTimeout(deadline);deadline=undefined;}
    if(encodingPending){encodingPending=false;previewEncodesPending--;}
    snapshot.width=0;snapshot.height=0;
    if(activePreviewSaveCleanup===finish)activePreviewSaveCleanup=null;
    if(current()){previewSaveBusy=false;syncDiagnosticsDownload();}
    skipNextFrameInterval=true;
  };
  activePreviewSaveCleanup=finish;
  try{
    snapshot.width=width;snapshot.height=height;
    const context=snapshot.getContext('2d');if(!context)throw new Error('The browser could not allocate a PNG snapshot canvas.');
    // Render and copy pixels in the same task with preserveDrawingBuffer off.
    // This draw is outside RenderProfile and must not alter diagnostic counts.
    const counters={...renderer.info.render};
    try{renderer.render(scene,camera);context.drawImage(canvas,0,0);}
    finally{Object.assign(renderer.info.render,counters);skipNextFrameInterval=true;}
    if(previewUnavailable())throw new Error('WebGL preview is lost, hidden or recovering. Try again after restoration.');
    if(!current())return;
    encodingPending=true;previewEncodesPending++;
    deadline=window.setTimeout(()=>{
      if(!current())return;
      invalidatePreviewSave('Could not save preview PNG: encoding exceeded 15 seconds. Try saving again.');
    },15000);
    snapshot.toBlob(blob=>{
      if(!current())return;
      let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
      const cleanup=()=>{
        if(released)return;
        released=true;pendingPreviewDownloadCleanups.delete(cleanup);
        try{anchor?.remove();}
        finally{
          try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
          finally{if(url!==undefined)URL.revokeObjectURL(url);}
        }
      };
      try{
        // A history-only clear does not change the captured pixels. View changes
        // still cancel this request through invalidatePreviewSave().
        if(previewUnavailable(false)||family!==requestedFamily||inputIdentifiers!==requestedInputIdentifiers||previewViewSnapshot()!==view)throw new Error('Preview changed while preparing the PNG. Save a new PNG for the applied view.');
        if(!blob)throw new Error('The browser did not produce a PNG image.');
        url=URL.createObjectURL(blob);
        pendingPreviewDownloadCleanups.add(cleanup);
        anchor=document.createElement('a');anchor.href=url;anchor.download=treePreviewFilename(requestedInputIdentifiers,{lod:capturedLOD,population:capturedPopulation,date:capturedDate,width,height});
        revokeTimer=window.setTimeout(cleanup,1000);
        document.body.append(anchor);try{anchor.click();}finally{anchor.remove();anchor=undefined;}
        if(current())previewExportStatus.textContent=`Preview PNG download requested (${width} × ${height} pixels), LOD${capturedLOD}, ${capturedPopulation} trees, visible parts: ${capturedTreeParts}, shadows ${capturedShadows?'on':'off'}, wind pose at ${capturedDate} ns. Animation may continue after this captured pose.`;
      }catch(error){
        try{cleanup();}catch{/* Preserve the request failure in the dedicated status. */}
        fail(error);
      }
      finally{finish();}
    },'image/png');
  }catch(error){fail(error);finish();}
}
const SPECIMEN_HEIGHTS_M=[10,16,22] as const;
type PopulationInstanceScratch={x:number;z:number;heightM:number};
function populationInstance(index:number,count:number,rowCenter:number,result:PopulationInstanceScratch){
  result.x=count===1?0:count===3?(index-1)*22:(index%16-7.5)*8;
  result.z=count===1||count===3?0:(Math.floor(index/16)-rowCenter)*8;
  result.heightM=count===1?singleSpecimenHeightM:count===3?SPECIMEN_HEIGHTS_M[index]:10+(index*7%13);
}
function populate(target:typeof batches,count:number){
  const matrix=new THREE.Matrix4(),placement:PopulationInstanceScratch={x:0,z:0,heightM:0},rowCenter=Math.ceil(count/16)/2;
  for(const batch of target){
    for(let i=0;i<count;i++){
      populationInstance(i,count,rowCenter,placement);const {x,z,heightM}=placement;
      // Isolate the centre scale specimen with its original orientation and wind phase.
      const specimenIndex=count===1?1:i;
      batch.setInstance(i,matrix.makeRotationY(specimenIndex*2.399963).setPosition(x,0,z),heightM,specimenIndex*.7);
    }
    batch.setCount(count);
  }
}
function fitPopulationShadow(targetFamily=family){
  if(!targetFamily)return;
  const bounds=new THREE.Box3(),point=new THREE.Vector3(),placement:PopulationInstanceScratch={x:0,z:0,heightM:0},rowCenter=Math.ceil(population/16)/2;
  // The family radius already encloses its complete height/wind envelope.
  // Keep it unscaled around every instance root, including off-camera trees.
  const radiusM=targetFamily.maxRadiusM;
  for(let i=0;i<population;i++){
    populationInstance(i,population,rowCenter,placement);
    bounds.expandByPoint(point.set(placement.x-radiusM,-radiusM,placement.z-radiusM));
    bounds.expandByPoint(point.set(placement.x+radiusM,radiusM,placement.z+radiusM));
  }
  const bias=sun.shadow.bias,normalBias=sun.shadow.normalBias;
  try{fitFaunaReviewShadow(sun,bounds,{groundY:0,paddingM:.1,depthBiasM:0,normalBiasM:0});}
  finally{sun.shadow.bias=bias;sun.shadow.normalBias=normalBias;}
}
function syncPopulationDescription(){
  const heights=population===1?`One centred ${singleSpecimenHeightM} m physical skeleton specimen, with the same orientation and wind phase as the centre tree of the three-specimen view.`:population===3?'Left: 10 m · centre: 16 m · right: 22 m physical skeleton heights.':`${population} trees · physical skeleton heights range from 10 to 22 m.`;
  const description=$<HTMLParagraphElement>('population-description'),text=`${heights} Family allometry adjusts leaf-card scale; the selected LOD may add a factor. Optional distance compensation can change the final screen-space scale.`;
  if(description.textContent!==text)description.textContent=text;
}
function setSingleSpecimenHeight(heightM:number){
  if(!Number.isInteger(heightM)||heightM<MIN_SINGLE_SPECIMEN_HEIGHT_M||heightM>MAX_SINGLE_SPECIMEN_HEIGHT_M)throw new Error(`Enter an integer skeleton height from ${MIN_SINGLE_SPECIMEN_HEIGHT_M} to ${MAX_SINGLE_SPECIMEN_HEIGHT_M} m.`);
  if(!family||population!==1||!cameraInputAvailable())throw new Error('Load trees and select one specimen with a ready, visible preview before applying its skeleton height.');
  const changed=heightM!==singleSpecimenHeightM;
  singleSpecimenHeightM=heightM;singleSpecimenHeightInput.value=String(heightM);singleSpecimenHeightInput.removeAttribute('aria-invalid');
  if(changed){populate(batches,population);lastFit=null;syncPopulationDescription();invalidateMeasurements();diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);}
  singleSpecimenHeightStatus.textContent=`Applied ${heightM} m skeleton height to both LODs. Camera framing is retained; use Fit population, Fit front, Fit side or Fit top to reframe.`;
}
function commitSingleSpecimenHeight(){
  try{
    const raw=singleSpecimenHeightInput.value.trim();
    if(!raw)throw new Error(`Enter an integer skeleton height from ${MIN_SINGLE_SPECIMEN_HEIGHT_M} to ${MAX_SINGLE_SPECIMEN_HEIGHT_M} m.`);
    setSingleSpecimenHeight(Number(raw));
  }catch(error){singleSpecimenHeightInput.setAttribute('aria-invalid','true');singleSpecimenHeightStatus.textContent=`${error instanceof Error?error.message:String(error)} The applied scene is unchanged.`;}
}
function setPopulation(count:number){
  if(count!==1&&count!==3&&count!==64&&count!==192)throw new Error('Unsupported lab population');
  const changed=count!==population;
  population=count;lastFit=null;if(changed)populate(batches,count);$<HTMLSelectElement>('population').value=String(count);
  if(changed)fitPopulationShadow();
  syncPopulationDescription();syncFitButtons();
  invalidateMeasurements();diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
}
function fitPopulation(front:boolean|'side'|'top'=false){
  if(!family){$('status').textContent='Load both tree assets before fitting the population.';return null;}
  if(front&&!cameraInputAvailable())return null;
  const bounds=new THREE.Box3(),point=new THREE.Vector3(),placement:PopulationInstanceScratch={x:0,z:0,heightM:0},rowCenter=Math.ceil(population/16)/2;
  for(let i=0;i<population;i++){
    populationInstance(i,population,rowCenter,placement);const {x,z,heightM}=placement;
    const radiusM=family.maxRadiusM;
    bounds.expandByPoint(point.set(x-radiusM,-radiusM,z-radiusM));
    bounds.expandByPoint(point.set(x+radiusM,heightM+radiusM,z+radiusM));
  }
  const sphere=bounds.getBoundingSphere(new THREE.Sphere());
  const verticalHalfFov=THREE.MathUtils.degToRad(camera.getEffectiveFOV())/2;
  const horizontalHalfFov=Math.atan(Math.tan(verticalHalfFov)*camera.aspect);
  const limitingHalfFov=Math.min(verticalHalfFov,horizontalHalfFov);
  const distanceM=Math.max(1,sphere.radius/Math.sin(limitingHalfFov)*1.12);
  const direction=(front==='top'?point.set(0,1,0):front==='side'?point.set(1,0,0):front?point.set(0,0,1):point.copy(camera.position).sub(controls.target)).normalize();
  const directionLengthSq=direction.lengthSq();
  if(!Number.isFinite(directionLengthSq)||directionLengthSq<1e-8)direction.set(.42,.28,.86).normalize();
  if(front){
    const up=front==='top'?new THREE.Vector3(0,0,1):new THREE.Vector3(0,1,0);
    // OrbitControls caches the camera up-axis transform in its constructor.
    if(!camera.up.equals(up)){
      controls.removeEventListener('change',invalidateMeasurements);controls.dispose();camera.up.copy(up);
      controls=new OrbitControls(camera,renderer.domElement);
      controls.listenToKeyEvents(renderer.domElement);controls.addEventListener('change',invalidateMeasurements);
    }
  }
  controls.target.copy(sphere.center);
  camera.position.copy(sphere.center).addScaledVector(direction,distanceM);
  camera.near=.1;
  camera.far=Math.max(400,distanceM+sphere.radius*2+10);
  camera.updateProjectionMatrix();controls.update();
  lastFit={population,target:[sphere.center.x,sphere.center.y,sphere.center.z],radiusM:sphere.radius,distanceM,aspect:camera.aspect};
  $('status').textContent=`Fitted ${front==='top'?'top (+Y) · ':front==='side'?'side (+X) · ':front?'front (+Z) · ':''}${population} trees · ${distanceM.toFixed(1)} m camera distance · ${camera.aspect.toFixed(2)} aspect`;
  return fitSnapshot()!;
}
async function identifySourceBytes(buffer:ArrayBuffer):Promise<SourceByteIdentifier>{
  const bytes=buffer.byteLength;
  try{
    const digest=await globalThis.crypto.subtle.digest('SHA-256',buffer);
    const sha256=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    return {bytes,sha256,hashStatus:'available',reason:null};
  }catch{return {bytes,sha256:null,hashStatus:'unavailable',reason:'Web Crypto SHA-256 is unavailable or failed; no fallback identifier was generated.'};}
}
// Original plus owned GLB buffers total at most 128 MiB before decoding.
const MAX_TREE_PAIR_INPUT_BYTES=64*1024*1024;
function validateTreePairInputSize(lod0Bytes:number,lod1Bytes:number){
  if(!Number.isSafeInteger(lod0Bytes)||lod0Bytes<0||!Number.isSafeInteger(lod1Bytes)||lod1Bytes<0)throw new Error('Tree asset GLB input sizes must be nonnegative safe integers.');
  const total=lod0Bytes+lod1Bytes;
  if(total>MAX_TREE_PAIR_INPUT_BYTES)throw new Error(`Tree asset GLB pair exceeds the 64 MiB combined input limit (${total} bytes supplied; maximum ${MAX_TREE_PAIR_INPUT_BYTES}). The applied scene is unchanged.`);
}
async function load(buffers:[ArrayBuffer,ArrayBuffer],options:TreeAssetOptions={},permit?:symbol,requestGeneration?:number){
  if(loading||loadRequest&&permit!==fileRequestPermit)throw new Error('Tree load already in progress');
  const fileRequestIsStale=()=>permit===fileRequestPermit&&requestGeneration!==fileRequestGeneration;
  try{validateTreePairInputSize(buffers[0].byteLength,buffers[1].byteLength);}
  catch(error){loadError=String(error);status.textContent=loadError;throw error;}
  loading=true;syncLoadControls();loadError='';$('status').textContent='Preparing replacement pair; the currently applied pair stays in the preview until validation succeeds.';
  let next:TreeAssetFamily|undefined,nextInputIdentifiers:InputIdentifiers|undefined,nextSourceTriangleCounts:SourceTriangleCounts|undefined,ownedBuffers:[ArrayBuffer,ArrayBuffer]|null=null;const nextBatches:typeof batches=[];
  try{
    ownedBuffers=[buffers[0].slice(0),buffers[1].slice(0)];
    // Start the loader before hash work so it consumes options at the original call boundary.
    const loadingFamily=loadTreeAssetFamily(...ownedBuffers,options);
    const identifying=Promise.all([identifySourceBytes(ownedBuffers[0]),identifySourceBytes(ownedBuffers[1])]);
    void identifying.catch(()=>{});
    next=await loadingFamily;
    if(fileRequestIsStale())throw new Error('Tree asset replacement cancelled while leaving this page.');
    const [lod0,lod1]=await identifying;
    if(fileRequestIsStale())throw new Error('Tree asset replacement cancelled while leaving this page.');
    nextInputIdentifiers={algorithm:'SHA-256',description:'Source-byte identifiers for the supplied original GLBs; not filenames, paths, license or provenance evidence.',lod0,lod1};
    nextSourceTriangleCounts=countSourceTriangles(next);
    for(const level of [0,1] as const){
      const batch=next.createBatch(level,192);nextBatches.push(batch);
    }
    populate(nextBatches,population);
    applyTreePartVisibility(nextBatches);
    next.setDate(date);nextBatches.forEach((batch,i)=>{batch.group.visible=i===lod;scene.add(batch.group);});
    fitPopulationShadow(next);
  }catch(error){
    for(const batch of nextBatches){
      try{batch.group.removeFromParent();}catch{/* Preserve the preparation failure while continuing cleanup. */}
      try{batch.dispose();}catch{/* Continue disposing the remaining staged resources. */}
    }
    try{next?.dispose();}catch{/* Preserve the original preparation failure. */}
    if(fileRequestIsStale())status.textContent='Tree asset replacement cancelled while leaving this page. The applied pair is unchanged; retry after returning.';
    else{loadError=String(error);status.textContent=loadError;}
    throw error;
  }
  finally{ownedBuffers=null;loading=false;syncLoadControls();}
  // Commit only after all fallible preparation/scene attachment succeeded.
  const oldFamily=family,oldBatches=batches;family=next;inputIdentifiers=nextInputIdentifiers!;sourceTriangleCounts=nextSourceTriangleCounts!;batches=nextBatches;lastFit=null;foliageCoverage=family.lods[0][1].material.alphaHash?'hash':'mask';$<HTMLSelectElement>('coverage').value=foliageCoverage;syncSourceTriangleTable();syncSourceTextureSummary();
  syncFitButtons();
  syncTransmissionSelection(family.leafTransmission?String(family.leafTransmission.factor):'off');
  let cleanupFailed=false,cleanupError:unknown;
  const retire=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
  for(const batch of oldBatches){
    retire(()=>batch.group.removeFromParent());
    retire(()=>batch.dispose());
  }
  retire(()=>oldFamily?.dispose());
  loadError=cleanupFailed?`Tree assets loaded and applied, but old-resource cleanup failed: ${cleanupError instanceof Error?cleanupError.message:String(cleanupError)}`:'';
  profile.clear();diagnosticsRefreshPending=true;status.textContent=loadError||'Tree assets loaded. Fit the population to frame the specimens.';syncDiagnosticsDownload();diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
}
$('load-assets').onclick=async()=>{
  if(loadRequest||loading)return;
  const loadButton=$<HTMLButtonElement>('load-assets'),restoreLoadFocus=document.activeElement===loadButton;
  const a=$<HTMLInputElement>('lod0-file').files?.[0],b=$<HTMLInputElement>('lod1-file').files?.[0];
  if(!a||!b){$('status').textContent='Select both exported GLBs.';return;}
  try{validateTreePairInputSize(a.size,b.size);}
  catch(error){loadError=String(error);status.textContent=loadError;return;}
  const transmission=transmissionSelect.value,factor=Number(transmission);
  if(transmission!=='off'&&(!transmission.trim()||!transmissionPresetValues.has(transmission)&&customTransmissionOption?.value!==transmission||!Number.isFinite(factor)||factor<0||factor>1)){
    loadError='Select Off or a known finite leaf transmission factor from 0 to 1.';status.textContent=loadError;return;
  }
  const requestGeneration=++fileRequestGeneration;
  loadRequest=true;syncLoadControls();loadError='';status.textContent='Reading selected tree asset files; the currently applied pair stays in the preview until replacement validation succeeds.';
  if(restoreLoadFocus)status.focus({preventScroll:true});
  const coverage=$<HTMLSelectElement>('coverage').value as 'mask'|'hash';
  try{
    if(!webglContextLost&&!renderer.getContext().isContextLost()&&!contextRecoveryPending)diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
    const buffers=await Promise.all([a.arrayBuffer(),b.arrayBuffer()]);
    if(requestGeneration!==fileRequestGeneration)return;
    await load(buffers,{foliageCoverage:coverage,...(transmission==='off'?{}:{leafTransmission:{factor}})},fileRequestPermit,requestGeneration);
  }catch(error){if(requestGeneration===fileRequestGeneration){loadError=String(error);$('status').textContent=loadError;}}
  finally{
    if(requestGeneration===fileRequestGeneration){loadRequest=false;syncLoadControls();
      if(!webglContextLost&&!renderer.getContext().isContextLost()&&!contextRecoveryPending)diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
      if(restoreLoadFocus&&document.activeElement===status)loadButton.focus({preventScroll:true});}
  }
};
transmissionSelect.onchange=()=>{if(customTransmissionOption&&transmissionSelect.value!==customTransmissionOption.value){customTransmissionOption.remove();customTransmissionOption=null;}};
$('download-diagnostics').addEventListener('click',downloadDiagnostics);
clearPerformanceHistoryButton.addEventListener('click',clearPerformanceHistory);
savePreviewButton.addEventListener('click',savePreview);
addEventListener('pagehide',()=>invalidatePreviewSave('Page was hidden while preparing the PNG. Save a new PNG after returning.','Page visibility changed. Save a new PNG after returning.'));
$<HTMLSelectElement>('lod').onchange=()=>setLOD($<HTMLSelectElement>('lod').value==='1'?1:0);
renderShadowsInput.onchange=()=>setRenderShadows(renderShadowsInput.checked);
woodVisibleInput.addEventListener('change',setTreePartVisibility);
foliageVisibleInput.addEventListener('change',setTreePartVisibility);
syncTreePartStatus();
$<HTMLSelectElement>('population').onchange=()=>setPopulation(Number($<HTMLSelectElement>('population').value));
singleSpecimenHeightInput.addEventListener('change',commitSingleSpecimenHeight);
singleSpecimenHeightInput.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||singleSpecimenHeightInput.disabled||event.isComposing||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented)return;
  event.preventDefault();
  singleSpecimenHeightInput.value=String(singleSpecimenHeightM);singleSpecimenHeightInput.removeAttribute('aria-invalid');
  singleSpecimenHeightStatus.textContent=`Height draft discarded. Currently applied skeleton height: ${singleSpecimenHeightM} m.`;
});
singleSpecimenHeightInput.addEventListener('keydown',event=>{if(event.key!=='Enter'||event.isComposing||event.repeat)return;event.preventDefault();commitSingleSpecimenHeight();});
$<HTMLButtonElement>('fit-population').onclick=()=>fitPopulation();
$<HTMLButtonElement>('fit-front').onclick=()=>fitPopulation(true);
$<HTMLButtonElement>('fit-side').onclick=()=>fitPopulation('side');
$<HTMLButtonElement>('fit-top').onclick=()=>fitPopulation('top');
$<HTMLButtonElement>('step-wind-back').onclick=()=>stepWind(-1);
$<HTMLButtonElement>('step-wind-forward').onclick=()=>stepWind(1);
function commitDate(){
  discardedDateValue=null;dateDraftStatus.textContent='';
  const input=$<HTMLInputElement>('date');
  try{
    const raw=input.value.trim();if(!raw)throw new Error('Empty date');
    setDate(BigInt(raw));input.value=String(date);clearInvalidDateDraft();setAnimationEnabled(false);loadError='';
    status.textContent=`Date ${date} ns applied; wind animation paused.`;
  }catch{invalidDateDraft=true;input.setAttribute('aria-invalid','true');loadError='Enter an integer nanosecond date.';status.textContent=loadError;}
}
$<HTMLInputElement>('date').onchange=()=>{if(discardedDateValue!==null&&$<HTMLInputElement>('date').value===discardedDateValue)return;commitDate();};
animationInput.addEventListener('change',()=>setAnimationEnabled(animationInput.checked));
$<HTMLButtonElement>('apply-date').onclick=commitDate;
$<HTMLInputElement>('date').addEventListener('input',()=>{discardedDateValue=null;dateDraftStatus.textContent='';});
$<HTMLInputElement>('date').addEventListener('keydown',event=>{
  if(event.key!=='Escape'||$<HTMLInputElement>('date').disabled||event.isComposing||event.repeat||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented)return;
  event.preventDefault();
  const input=$<HTMLInputElement>('date'),wasInvalid=invalidDateDraft,dateError='Enter an integer nanosecond date.';
  input.value=String(date);discardedDateValue=input.value;clearInvalidDateDraft();
  const message=`Date draft discarded. Restored applied date: ${date} ns. Playback is unchanged; animation can continue and the applied date may advance afterward.`;
  if(wasInvalid&&loadError===dateError)loadError='';
  if(wasInvalid&&status.textContent===dateError)status.textContent=message;
  dateDraftStatus.textContent=message;
});
$<HTMLInputElement>('date').addEventListener('keydown',event=>{
  if(event.key!=='Enter'||event.isComposing||event.repeat)return;
  event.preventDefault();commitDate();
});
let viewportWidth=0,viewportHeight=0;
function resize(){
  const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);
  if(width===viewportWidth&&height===viewportHeight)return;
  renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();
  viewportWidth=width;viewportHeight=height;invalidateMeasurements();
}
addEventListener('resize',resize);resize();
renderer.domElement.addEventListener('webglcontextlost',event=>{
  event.preventDefault();webglContextLost=true;contextRecoveryPending=false;profile.setEnabled(false);
  syncFitButtons();
  invalidatePreviewSave('WebGL context was lost while preparing the PNG. Save a new PNG after restoration.','WebGL context changed. Save a new PNG after restoration.');
  syncDiagnosticsDownload();
  rendererStatus.textContent='Preview paused. WebGL context lost; waiting for the browser to restore it.';rendererStatus.hidden=false;
  diagnosticsOutput.textContent='Preview paused because the WebGL context was lost. Tree assets and controls are retained.';
});
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  webglContextLost=false;contextRecoveryPending=true;renderer.shadowMap.enabled=renderShadowsInput.checked;last=performance.now();skipNextFrameInterval=true;profile.setEnabled(true);
  syncFitButtons();
  syncDiagnosticsDownload();
  rendererStatus.textContent='WebGL context restored. Resuming the preview…';rendererStatus.hidden=false;
});
renderer.setAnimationLoop(()=>{
  if(webglContextLost)return;
  const now=performance.now(),delta=now-last;last=now;
  setAnimationEnabled(animationInput.checked);
  if(animationEnabled)applyDate(date+BigInt(Math.round(delta*1e6)),true);
  if(document.hidden){syncDiagnosticsDownload();return;}
  try{
    profile.beginFrame(skipNextFrameInterval||previewEncodesPending>0?Number.NaN:delta);renderer.info.reset();const start=performance.now();profile.pass('trees-and-ground',()=>renderer.render(scene,camera));renderCPUms=performance.now()-start;
    profile.endFrame(renderer.info.render.calls,renderer.info.render.triangles);
  }catch{
    skipNextFrameInterval=true;invalidateMeasurements();
    if(!webglContextLost&&!renderer.getContext().isContextLost()&&!contextRecoveryPending){
      rendererStatus.textContent='Preview frame failed. Retrying automatically; measurements and downloads will be available after a successful draw.';rendererStatus.hidden=false;
      try{diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);}
      catch{diagnosticsOutput.textContent='Renderer measurements are unavailable until a successful preview frame.';}
    }
    return;
  }
  if(webglContextLost||renderer.getContext().isContextLost()||document.hidden){syncDiagnosticsDownload();return;}
  skipNextFrameInterval=false;
  frames++;
  if(performanceHistoryResetPending){performanceHistoryResetPending=false;performanceHistoryStatus.textContent='Performance history cleared. Fresh frame samples are being recorded; GPU timings arrive when available.';}
  if(contextRecoveryPending||diagnosticsRefreshPending){contextRecoveryPending=false;diagnosticsRefreshPending=false;diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);rendererStatus.hidden=true;syncFitButtons();syncDiagnosticsDownload();}
  else if(frames%30===0&&(family||loadError))diagnosticsOutput.textContent=JSON.stringify(diagnostics(),null,2);
});
Object.assign(window,{__treeAssetLab:{load,setDate,setLOD,setPopulation,setSingleSpecimenHeight,fitPopulation,diagnostics,renderer,scene,camera,profile,sun,ground,grid,get controls(){return controls;},get family(){return family;},get batches(){return batches;}}});
