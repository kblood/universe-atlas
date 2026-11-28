import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadTreeAssetFamily,treeVertexMeters,TREE_REFERENCE_HEIGHT_M,type TreeAssetFamily} from './tree-asset.ts';
import {treeAllometryCardScale} from './tree-allometry.ts';
import {parseUniqueJson} from './unique-json.ts';

let renderer:THREE.WebGLRenderer;
const rendererStatus=document.getElementById('renderer-status')!;
let rendererState:'available'|'lost'|'recovering'|'retrying'='available';
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}
catch(error){
  const message=error instanceof Error?error.message:String(error);
  rendererStatus.textContent='3D preview unavailable: WebGL could not start.';
  document.getElementById('measurement-status')!.textContent='WebGL could not be initialized. Reload this page after enabling WebGL.';
  document.getElementById('status')!.textContent=`Renderer startup failed: ${message}`;
  document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('aside input, aside select, aside button').forEach(control=>control.disabled=true);
  throw error;
}
renderer.setPixelRatio(1);
renderer.domElement.tabIndex=0;
renderer.domElement.setAttribute('aria-label','Tree reference comparison preview');
renderer.domElement.setAttribute('aria-describedby','preview-controls-help');
renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;document.body.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#a6bfd0');
const camera=new THREE.PerspectiveCamera(50,1,.1,20000);const controls=new OrbitControls(camera,renderer.domElement);
controls.listenToKeyEvents(renderer.domElement);
const sun=new THREE.DirectionalLight(0xfff6e5,3);sun.position.set(-30,55,25);scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4dcf0,0x41472c,1));
let family:TreeAssetFamily|undefined,atlas:ReturnType<TreeAssetFamily['createBatch']>|undefined;
let references=new Map<string,THREE.Group>(),referenceTextures:THREE.Texture[]=[],referenceMaterials:THREE.MeshStandardMaterial[]=[];
const REFERENCE_ATTRIBUTES=[['position',3],['normal',3],['uv',2]] as const;
const referenceNormalModes=new WeakMap<THREE.BufferGeometry,'source'|'geometric'>();
let mode='atlas',detail='full',normalMode='source',population=1,height=16,manifest:any,loading=false,measuring=false,preparingLoad=false;
let previewSaveBusy=false,previewSaveRequest=0,previewSaveTimer:number|undefined,previewPageAway=false;
const pendingPreviewExportCleanups=new Set<()=>void>();
// The canvas and its listener share the document lifetime, including BFCache restores.
renderer.domElement.addEventListener('keydown',event=>{
  if(!controls.enabled||loading||preparingLoad||measuring||rendererState!=='available'||renderer.getContext().isContextLost())return;
  if((event.code!=='PageUp'&&event.code!=='PageDown')||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  event.preventDefault();
  camera.position.sub(controls.target).multiplyScalar(event.code==='PageUp' ? .9 : 1.1).add(controls.target);
  controls.update();
});
let uiLoadPermit:symbol|undefined,activeLoadPermit:symbol|undefined;
let atlasLod:0|1=0;
type InputFingerprint={bytes:number;sha256:string};
type ComparisonInputFingerprints={algorithm:'SHA-256';description:string;atlas:{lod0:InputFingerprint;lod1:InputFingerprint};referenceGeometry:Array<InputFingerprint&{path:string}>};
let inputFingerprints:ComparisonInputFingerprints|undefined;
let previousComparisonCleanup:{status:'complete'|'failed';firstError:string|null}|undefined;
let viewportRevision=0;
let viewportWidth=-1,viewportHeight=-1;
function requireIdle(){if(previewSaveBusy)throw new Error('Preview PNG encoding is in progress');requireRendererAvailable();if(measuring)throw new Error('Measurement already in progress');}
const status=document.getElementById('status')!;
const measureButton=document.getElementById('measure') as HTMLButtonElement,measurementStatus=document.getElementById('measurement-status')!,measurementResult=document.getElementById('measurement-result')!;
const exportMeasurementButton=document.getElementById('export-measurement') as HTMLButtonElement;
const cancelMeasurementButton=document.getElementById('cancel-measurement') as HTMLButtonElement;
const measuredFramesSelect=document.getElementById('measured-frames') as HTMLSelectElement;
const fitButton=document.getElementById('fit-comparison') as HTMLButtonElement;
const atlasLodSelect=document.getElementById('atlas-lod') as HTMLSelectElement;
const savePreviewButton=document.getElementById('save-preview') as HTMLButtonElement,previewExportStatus=document.getElementById('preview-export-status')!;
let measurementExportJson:string|null=null;
type MeasurementComparisonSnapshot={
  mode:string;atlasLod:number|null;selectedAtlasLod:number;detail:string;normalMode:string;population:number;
  frames:number;requestedMeasuredFrames:number;cpuSampleCount:number;gpuSampleCount:number;
  cpuTiming:{status:string;reason:string|null};gpuTimer:{status:string;reason:string|null;coverageDescription:string};
  camera:{position:number[];quaternion:number[];up:number[];target:number[];fov:number;aspect:number;zoom:number;near:number;far:number};
  reference:{preset:string;heightM:number;sourceRevision:string};inputFingerprints:ComparisonInputFingerprints|undefined;
  canvas:{width:number;height:number;pixelRatio:number;devicePixelRatio:number};
  cpuSubmissionMs:{median:number;p95:number}|null;gpuMs:{median:number;p95:number}|null;
  render:{calls:number;triangles:number};
};
const pinMeasurementButton=document.getElementById('pin-measurement') as HTMLButtonElement;
const clearPinnedMeasurementButton=document.getElementById('clear-pinned-measurement') as HTMLButtonElement;
const restorePinnedViewButton=document.getElementById('restore-pinned-view') as HTMLButtonElement;
const restorePinnedViewStatus=document.getElementById('restore-pinned-view-status')!;
const usePinnedSettingsButton=document.getElementById('use-pinned-settings') as HTMLButtonElement,usePinnedSettingsStatus=document.getElementById('use-pinned-settings-status')!;
const comparisonResult=document.getElementById('measurement-comparison')!;
const exportComparisonButton=document.getElementById('export-comparison') as HTMLButtonElement;
const comparisonExportStatus=document.getElementById('comparison-export-status')!;
let currentMeasurement:MeasurementComparisonSnapshot|null=null,pinnedMeasurement:MeasurementComparisonSnapshot|null=null;
let comparisonExportGateReason:string|null|undefined;
let pinnedSettingsGateReason:string|null|undefined,pinnedSettingsStatusPin:MeasurementComparisonSnapshot|null|undefined;
// Own only report scalars and copied metadata. Neither the exported report nor
// the renderer/asset objects can mutate a retained comparison snapshot.
function freezeComparisonSnapshot<T>(value:T):T{
  if(value!==null&&typeof value==='object'){for(const child of Object.values(value))freezeComparisonSnapshot(child);Object.freeze(value);}
  return value;
}
function comparisonSnapshot(result:MeasurementComparisonSnapshot):MeasurementComparisonSnapshot{
  const {mode,atlasLod,selectedAtlasLod,detail,normalMode,population,frames,requestedMeasuredFrames,cpuSampleCount,gpuSampleCount,camera,reference,inputFingerprints,canvas,cpuSubmissionMs,gpuMs}=result;
  return freezeComparisonSnapshot(structuredClone({mode,atlasLod,selectedAtlasLod,detail,normalMode,population,frames,requestedMeasuredFrames,cpuSampleCount,gpuSampleCount,
    cpuTiming:{status:result.cpuTiming.status,reason:result.cpuTiming.reason},
    gpuTimer:{status:result.gpuTimer.status,reason:result.gpuTimer.reason,coverageDescription:result.gpuTimer.coverageDescription},
    camera,reference,inputFingerprints,canvas,cpuSubmissionMs,gpuMs,render:{calls:result.render.calls,triangles:result.render.triangles}}));
}
function comparisonMismatch(pinned:MeasurementComparisonSnapshot,current:MeasurementComparisonSnapshot){
  const mismatches:string[]=[];
  if(!pinned.inputFingerprints||!current.inputFingerprints)mismatches.push('input fingerprints unavailable');
  else if(JSON.stringify(pinned.inputFingerprints)!==JSON.stringify(current.inputFingerprints))mismatches.push('input fingerprints');
  if(pinned.population!==current.population)mismatches.push('population');
  if(pinned.reference.preset!==current.reference.preset)mismatches.push('reference preset');
  if(pinned.reference.sourceRevision!==current.reference.sourceRevision)mismatches.push('reference source revision');
  if(pinned.reference.heightM!==current.reference.heightM)mismatches.push('tree height');
  if(pinned.requestedMeasuredFrames!==current.requestedMeasuredFrames)mismatches.push('requested measured frames');
  if(JSON.stringify(pinned.camera)!==JSON.stringify(current.camera))mismatches.push('camera');
  if(JSON.stringify(pinned.canvas)!==JSON.stringify(current.canvas))mismatches.push('canvas size or pixel ratios');
  return mismatches;
}
function restorePinnedViewUnavailableReason(){
  if(!pinnedMeasurement)return 'Pin a completed measurement before restoring its view.';
  if(loading||preparingLoad)return 'Wait for comparison loading to finish before restoring the pinned view.';
  if(measuring)return 'Wait for the measurement to finish or cancel it before restoring the pinned view.';
  if(previewSaveBusy)return 'Wait for preview PNG encoding to finish before restoring the pinned view.';
  if(rendererState!=='available'||renderer.getContext().isContextLost())return 'Wait for the WebGL preview to recover before restoring the pinned view.';
  const expected=pinnedMeasurement.canvas;
  if(renderer.domElement.width!==expected.width||renderer.domElement.height!==expected.height||renderer.getPixelRatio()!==expected.pixelRatio||devicePixelRatio!==expected.devicePixelRatio||camera.aspect!==pinnedMeasurement.camera.aspect){
    return `Pinned view unavailable: viewport differs. Pinned canvas ${expected.width} × ${expected.height}, renderer pixel ratio ${expected.pixelRatio}, device pixel ratio ${expected.devicePixelRatio}, aspect ${pinnedMeasurement.camera.aspect}; current canvas ${renderer.domElement.width} × ${renderer.domElement.height}, renderer pixel ratio ${renderer.getPixelRatio()}, device pixel ratio ${devicePixelRatio}, aspect ${camera.aspect}. Return to the pinned viewport before restoring.`;
  }
  return null;
}
function updateRestorePinnedViewControls(){
  const reason=restorePinnedViewUnavailableReason();
  const disabled=reason!==null;
  if(restorePinnedViewButton.disabled!==disabled)restorePinnedViewButton.disabled=disabled;
  const message=reason??'The pinned viewport matches. Restore its camera and orbit target, then measure again.';
  if(restorePinnedViewStatus.textContent!==message)restorePinnedViewStatus.textContent=message;
}
function restorePinnedView(){
  const reason=restorePinnedViewUnavailableReason();
  if(reason){updateRestorePinnedViewControls();return;}
  const view=pinnedMeasurement!.camera;
  const copyView=()=>{
    camera.position.fromArray(view.position);camera.quaternion.fromArray(view.quaternion);camera.up.fromArray(view.up);
    controls.target.fromArray(view.target);
    camera.fov=view.fov;camera.aspect=view.aspect;camera.zoom=view.zoom;camera.near=view.near;camera.far=view.far;
  };
  copyView();camera.updateProjectionMatrix();
  // Synchronize OrbitControls, then undo its spherical round-trip rounding.
  // The preview does not update controls each frame; subsequent user input
  // derives a new orbit from the restored position and target as usual.
  controls.update();copyView();camera.updateMatrixWorld();
  clearMeasurement('Pinned camera and orbit target restored. Measure the selected scene again to compare it with the pinned run.');
}
function usePinnedSettingsUnavailableReason(pin=pinnedMeasurement){
  if(!pin||pin!==pinnedMeasurement)return 'Pin a completed measurement before using its population and frame count.';
  if(loading||preparingLoad||measuring)return 'Wait for comparison loading or measurement to finish before using pinned settings.';
  if(previewSaveBusy)return 'Wait for preview PNG encoding to finish before using pinned settings.';
  if(!family||!atlas||!manifest)return 'Load the pinned comparison assets before using pinned settings.';
  if(rendererState!=='available'||renderer.getContext().isContextLost())return 'Wait for the WebGL preview to recover before using pinned settings.';
  if(document.hidden)return 'Keep this tab visible before using pinned settings.';
  if(!pin.inputFingerprints||!inputFingerprints||JSON.stringify(pin.inputFingerprints)!==JSON.stringify(inputFingerprints)
    ||pin.reference.preset!==manifest.preset||pin.reference.sourceRevision!==manifest.source?.revision||pin.reference.heightM!==height)return 'Pinned settings unavailable: the loaded comparison assets or reference identity differ from the pin.';
  if(![1,3,64,192].includes(pin.population)||!Number.isInteger(pin.requestedMeasuredFrames)||pin.requestedMeasuredFrames<10||pin.requestedMeasuredFrames>180)return 'Pinned settings unavailable: population or measured-frame count is outside the supported range.';
  return null;
}
function updateUsePinnedSettingsControls(){
  const reason=usePinnedSettingsUnavailableReason();
  const disabled=reason!==null;
  if(usePinnedSettingsButton.disabled!==disabled)usePinnedSettingsButton.disabled=disabled;
  if(reason!==pinnedSettingsGateReason||pinnedMeasurement!==pinnedSettingsStatusPin)usePinnedSettingsStatus.textContent=reason??`Ready to use pinned population ${pinnedMeasurement!.population} and ${pinnedMeasurement!.requestedMeasuredFrames} measured frames.`;
  pinnedSettingsGateReason=reason;pinnedSettingsStatusPin=pinnedMeasurement;
}
function removeUnusedRestoredFrameOptions(){
  for(const option of measuredFramesSelect.querySelectorAll<HTMLOptionElement>('option[data-restored-frame-count]'))if(option.value!==measuredFramesSelect.value)option.remove();
}
function usePinnedSettings(){
  const pin=pinnedMeasurement,reason=usePinnedSettingsUnavailableReason(pin);
  if(reason||!pin){updateUsePinnedSettingsControls();return;}
  if(population===pin.population&&Number(measuredFramesSelect.value)===pin.requestedMeasuredFrames){
    usePinnedSettingsStatus.textContent='Population and requested measured frames already match the pin. Existing results are retained.';return;
  }
  try{
    if(population!==pin.population)setPopulation(pin.population,false);
    const frames=String(pin.requestedMeasuredFrames);
    if(!Array.from(measuredFramesSelect.options).some(option=>option.value===frames)){
      const option=new Option(`${frames} · restored count`,frames);option.dataset.restoredFrameCount='true';measuredFramesSelect.add(option);
    }
    measuredFramesSelect.value=frames;removeUnusedRestoredFrameOptions();
    clearMeasurement('Pinned population and requested frame count applied. Select Measure current scene to collect a fresh run.');
    usePinnedSettingsStatus.textContent=`Applied pinned population ${pin.population} and ${pin.requestedMeasuredFrames} measured frames. Measure current scene to collect fresh results.`;
  }catch(error){
    clearMeasurement('Could not fully apply pinned settings. Check the population and frame count, then measure again.');
    usePinnedSettingsStatus.textContent=`Could not apply pinned settings: ${error instanceof Error?error.message:String(error)}. Check the settings and try again.`;
  }
}
function completeComparisonTiming(run:MeasurementComparisonSnapshot,channel:'cpu'|'gpu'){
  const timing=channel==='cpu'?run.cpuSubmissionMs:run.gpuMs;
  const diagnostics=channel==='cpu'?run.cpuTiming:run.gpuTimer;
  const count=channel==='cpu'?run.cpuSampleCount:run.gpuSampleCount;
  if(diagnostics.status!=='complete'||count!==run.requestedMeasuredFrames||!timing||![timing.median,timing.p95].every(value=>Number.isFinite(value)&&value>=0)){
    return {timing:null,reason:diagnostics.reason??`${diagnostics.status}; ${count} of ${run.requestedMeasuredFrames} valid samples`};
  }
  return {timing,reason:null};
}
function buildMeasurementComparison(pinned:MeasurementComparisonSnapshot,current:MeasurementComparisonSnapshot){
  const mismatches=comparisonMismatch(pinned,current);
  const workloadReason=mismatches.length?`Mismatched ${mismatches.join(', ')}.`:null;
  const timingDifference=(channel:'cpu'|'gpu')=>{
    const before=completeComparisonTiming(pinned,channel),after=completeComparisonTiming(current,channel);
    if(workloadReason||!before.timing||!after.timing)return {status:'unavailable' as const,reason:workloadReason??[before.timing?null:`Pinned: ${before.reason}`,after.timing?null:`Current: ${after.reason}`].filter(Boolean).join(' ')};
    return {status:'available' as const,median:after.timing.median-before.timing.median,p95:after.timing.p95-before.timing.p95};
  };
  const renderDifference=(key:'calls'|'triangles')=>{
    const before=pinned.render[key],after=current.render[key];
    if(workloadReason)return {status:'unavailable' as const,reason:workloadReason};
    if(!Number.isFinite(before)||before<0||!Number.isFinite(after)||after<0)return {status:'unavailable' as const,reason:'Pinned or current submitted count is unavailable or invalid.'};
    return {status:'available' as const,value:after-before};
  };
  return {
    version:1,reportType:'tree-reference-measurement-comparison',differenceDirection:'current-minus-pinned',
    scope:'Standalone Tree Reference Lab fixture; retained measurement summaries, not raw measurement reports or full renderer performance.',
    pinned,current,workload:{matched:mismatches.length===0,mismatches},
    differences:{cpuSubmissionMs:timingDifference('cpu'),gpuMs:timingDifference('gpu'),submittedDraws:renderDifference('calls'),submittedTriangles:renderDifference('triangles')},
  };
}
function comparisonExportUnavailableReason(){
  if(!pinnedMeasurement||!currentMeasurement)return 'Pin a measurement and collect a current measurement before exporting a comparison.';
  if(loading||preparingLoad||measuring)return 'Wait for loading or measurement to finish before exporting a comparison.';
  if(previewSaveBusy)return 'Wait for preview PNG encoding to finish before exporting a comparison.';
  if(rendererState!=='available'||renderer.getContext().isContextLost())return 'Wait for the WebGL preview to recover before exporting a comparison.';
  return null;
}
function updateComparisonExportControls(resetStatus=false){
  const reason=comparisonExportUnavailableReason();
  const disabled=reason!==null;
  if(exportComparisonButton.disabled!==disabled)exportComparisonButton.disabled=disabled;
  if(resetStatus||reason!==comparisonExportGateReason)comparisonExportStatus.textContent=reason??'Pinned and current summaries are ready to export, including any mismatches or unavailable differences.';
  comparisonExportGateReason=reason;
}
function updateMeasurementComparison(){
  comparisonResult.replaceChildren();
  updateComparisonExportControls(true);
  pinMeasurementButton.textContent=pinnedMeasurement?'Replace pinned measurement':'Pin measurement';
  const paragraph=(message:string)=>{const element=document.createElement('p');element.textContent=message;comparisonResult.append(element);};
  if(!pinnedMeasurement){paragraph('Pin a completed measurement to compare another representation. The pin is kept in this tab until cleared or a new comparison loads.');return;}
  const table=document.createElement('table'),header=document.createElement('tr');
  for(const label of ['Run','Pinned','Current']){const cell=document.createElement('th');cell.scope='col';cell.textContent=label;header.append(cell);}
  const head=document.createElement('thead');head.append(header);table.append(head);
  const body=document.createElement('tbody');
  const timingEndpoint=(run:MeasurementComparisonSnapshot,channel:'cpu'|'gpu',statistic:'median'|'p95')=>{
    const result=completeComparisonTiming(run,channel);
    return result.timing?`${result.timing[statistic].toFixed(3)} ms`:`Unavailable: ${result.reason}`;
  };
  const submittedCountEndpoint=(run:MeasurementComparisonSnapshot,key:'calls'|'triangles')=>{
    const value=run.render?.[key];
    return Number.isFinite(value)&&value>=0?String(value):'Unavailable';
  };
  const validFrameCount=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
  const sampleCoverageEndpoint=(run:MeasurementComparisonSnapshot,channel:'cpu'|'gpu')=>{
    const requested=run.requestedMeasuredFrames,count=channel==='cpu'?run.cpuSampleCount:run.gpuSampleCount;
    const requestedValid=validFrameCount(requested);
    return `${requestedValid&&validFrameCount(count)&&count<=requested?count:'Unavailable'} / ${requestedValid?requested:'Unavailable'}`;
  };
  const collectionStatusEndpoint=(run:MeasurementComparisonSnapshot,channel:'cpu'|'gpu')=>{
    const status=channel==='cpu'?run.cpuTiming?.status:run.gpuTimer?.status;
    return typeof status==='string'&&status.trim()?status:'Unavailable';
  };
  const canvasPixelsEndpoint=(run:MeasurementComparisonSnapshot)=>{
    const width=run.canvas?.width,height=run.canvas?.height;
    return typeof width==='number'&&Number.isSafeInteger(width)&&width>0&&typeof height==='number'&&Number.isSafeInteger(height)&&height>0?`${width} × ${height}`:'Unavailable';
  };
  const pixelRatioEndpoint=(run:MeasurementComparisonSnapshot,key:'pixelRatio'|'devicePixelRatio')=>{
    const value=run.canvas?.[key];
    return typeof value==='number'&&Number.isFinite(value)&&value>0?String(value):'Unavailable';
  };
  const labelRows:Array<[string,(run:MeasurementComparisonSnapshot)=>string]>=[
    ['Tree',run=>run.mode==='atlas'?'Atlas family':'EZ-Tree reference'],
    ['Atlas LOD',run=>run.atlasLod===null?`inactive (selected ${run.selectedAtlasLod})`:`LOD${run.atlasLod}`],
    ['Reference detail',run=>`${run.detail}${run.mode==='atlas'?' (inactive)':''}`],
    ['Card normals',run=>`${run.normalMode}${run.mode==='atlas'?' (inactive)':''}`],
    ['Population / height',run=>`${run.population} / ${run.reference.heightM} m`],
    ['Canvas backing pixels',canvasPixelsEndpoint],
    ['Renderer pixel ratio',run=>pixelRatioEndpoint(run,'pixelRatio')],
    ['Device pixel ratio',run=>pixelRatioEndpoint(run,'devicePixelRatio')],
    ['Requested frames',run=>validFrameCount(run.requestedMeasuredFrames)?String(run.requestedMeasuredFrames):'Unavailable'],
    ['CPU valid samples / requested frames',run=>sampleCoverageEndpoint(run,'cpu')],
    ['CPU collection status',run=>collectionStatusEndpoint(run,'cpu')],
    ['CPU submission median',run=>timingEndpoint(run,'cpu','median')],
    ['CPU submission p95',run=>timingEndpoint(run,'cpu','p95')],
    ['GPU valid samples / requested frames',run=>sampleCoverageEndpoint(run,'gpu')],
    ['GPU collection status',run=>collectionStatusEndpoint(run,'gpu')],
    ['GPU elapsed median',run=>timingEndpoint(run,'gpu','median')],
    ['GPU elapsed p95',run=>timingEndpoint(run,'gpu','p95')],
    ['Submitted draws',run=>submittedCountEndpoint(run,'calls')],
    ['Submitted triangles',run=>submittedCountEndpoint(run,'triangles')],
  ];
  for(const [label,read] of labelRows){const row=document.createElement('tr'),heading=document.createElement('th');heading.scope='row';heading.textContent=label;row.append(heading);for(const run of [pinnedMeasurement,currentMeasurement]){const cell=document.createElement('td');cell.textContent=run?read(run):'Unavailable';row.append(cell);}body.append(row);}
  table.append(body);comparisonResult.append(table);
  paragraph('Submitted counts are each run\'s recorded renderer submission counts, not unique geometry or totals across measured frames. Counts alone do not establish performance.');
  paragraph('Timing endpoints describe individual runs. Differences still require matched workloads and complete timing for both runs.');
  if(!currentMeasurement){paragraph('Current measurement unavailable. Measure the selected scene to compare it with the pinned run.');return;}
  const comparison=buildMeasurementComparison(pinnedMeasurement,currentMeasurement),mismatches=comparison.workload.mismatches;
  const cameraDetails=document.createElement('details'),cameraSummary=document.createElement('summary');
  cameraSummary.textContent='Recorded camera settings · pinned and current';cameraDetails.append(cameraSummary);
  const cameraTable=document.createElement('table'),cameraCaption=document.createElement('caption');
  cameraCaption.textContent='Recorded view settings from retained measurement snapshots';cameraTable.append(cameraCaption);
  const cameraHead=document.createElement('thead'),cameraHeader=document.createElement('tr');
  for(const label of ['Setting','Pinned','Current']){const cell=document.createElement('th');cell.scope='col';cell.textContent=label;cameraHeader.append(cell);}
  cameraHead.append(cameraHeader);cameraTable.append(cameraHead);
  const cameraBody=document.createElement('tbody');
  const cameraVector=(value:unknown,components:readonly string[])=>{
    if(!Array.isArray(value)||value.length!==components.length||!components.every((_,index)=>typeof value[index]==='number'&&Number.isFinite(value[index])))return 'Unavailable';
    return components.map((component,index)=>`${component}=${String(value[index])}`).join(', ');
  };
  const cameraScalar=(value:unknown,valid:(value:number)=>boolean,suffix='')=>typeof value==='number'&&Number.isFinite(value)&&valid(value)?`${String(value)}${suffix}`:'Unavailable';
  const cameraRows:Array<[string,(run:MeasurementComparisonSnapshot)=>string]>=[
    ['Position',run=>cameraVector(run.camera?.position,['x','y','z'])],
    ['Quaternion',run=>cameraVector(run.camera?.quaternion,['x','y','z','w'])],
    ['Up',run=>cameraVector(run.camera?.up,['x','y','z'])],
    ['Orbit target',run=>cameraVector(run.camera?.target,['x','y','z'])],
    ['Vertical FOV',run=>cameraScalar(run.camera?.fov,value=>value>0&&value<180,' degrees')],
    ['Aspect',run=>cameraScalar(run.camera?.aspect,value=>value>0)],
    ['Zoom',run=>cameraScalar(run.camera?.zoom,value=>value>0)],
    ['Near',run=>cameraScalar(run.camera?.near,value=>value>0)],
    ['Far',run=>cameraScalar(run.camera?.far,value=>value>0&&Number.isFinite(run.camera?.near)&&value>run.camera.near)],
  ];
  for(const [label,read] of cameraRows){const row=document.createElement('tr'),heading=document.createElement('th');heading.scope='row';heading.textContent=label;row.append(heading);for(const run of [pinnedMeasurement,currentMeasurement]){const cell=document.createElement('td');cell.textContent=read(run);row.append(cell);}cameraBody.append(row);}
  cameraTable.append(cameraBody);cameraDetails.append(cameraTable);
  const cameraHelp=document.createElement('p');
  cameraHelp.textContent='These are recorded view settings, not live camera values. Matching settings do not establish visual equivalence or render success. Restore pinned view applies the saved camera and orbit target when available; measure again afterward.';
  cameraDetails.append(cameraHelp);comparisonResult.append(cameraDetails);
  if(mismatches.length){paragraph(`Comparison unavailable: mismatched ${mismatches.join(', ')}. Match these inputs and measure again.`);return;}
  paragraph('Matched workload, input fingerprints, camera and canvas. Differences below are current minus pinned; representation settings may differ.');
  const delta=(value:number)=>`${value>0?'+':''}${value.toFixed(3)}`;
  const relativeChange=(pinned:number,current:number)=>{
    if(pinned===0)return 'relative change unavailable (pinned value is zero)';
    const percentage=100*(current-pinned)/pinned;
    return Number.isFinite(percentage)?`${percentage>=0?'+':''}${percentage.toFixed(1)}% relative to pinned`:'relative change unavailable (non-finite result)';
  };
  for(const [key,label] of [['cpuSubmissionMs','CPU submission'],['gpuMs','GPU elapsed']] as const){
    const difference=comparison.differences[key];
    if(difference.status==='available'){
      const pinned=pinnedMeasurement[key]!,current=currentMeasurement[key]!;
      paragraph(`${label}: median ${delta(difference.median)} ms (${relativeChange(pinned.median,current.median)}); p95 ${delta(difference.p95)} ms (${relativeChange(pinned.p95,current.p95)}).`);
    }else paragraph(`${label}: unavailable. ${difference.reason}`);
  }
  for(const [key,differenceKey,label] of [['calls','submittedDraws','Submitted draws'],['triangles','submittedTriangles','Submitted triangles']] as const){
    const pinned=pinnedMeasurement.render[key],current=currentMeasurement.render[key];
    const difference=comparison.differences[differenceKey];
    paragraph(difference.status==='available'?`${label}: ${difference.value>0?'+':''}${difference.value} (${pinned} → ${current}).`:`${label}: unavailable. ${difference.reason}`);
  }
}
let activeMeasurement:AbortController|undefined;
const contextLossAbort=new DOMException('Measurement interrupted because the WebGL context was lost','AbortError');
const pageLeaveMeasurementAbort=new DOMException('Measurement interrupted because the page was left','AbortError');
const competingControls=['load','lod0','lod1','reference','mode','atlas-lod','detail','normals','population','measured-frames'].map(id=>document.getElementById(id) as HTMLButtonElement|HTMLInputElement|HTMLSelectElement);
function updateControls(){
  const busy=loading||preparingLoad||measuring||previewSaveBusy,unavailable=rendererState!=='available'||renderer.getContext().isContextLost();
  for(const control of competingControls){const disabled=busy||unavailable;if(control.disabled!==disabled)control.disabled=disabled;}
  for(const id of ['detail','normals']){
    const control=document.getElementById(id) as HTMLSelectElement,disabled=busy||unavailable||mode==='atlas';
    if(control.disabled!==disabled)control.disabled=disabled;
  }
  const atlasLodDisabled=busy||unavailable||!family||mode!=='atlas';
  if(atlasLodSelect.disabled!==atlasLodDisabled)atlasLodSelect.disabled=atlasLodDisabled;
  const measureDisabled=busy||unavailable||!family||document.hidden||previewPageAway;
  if(measureButton.disabled!==measureDisabled)measureButton.disabled=measureDisabled;
  const cancelDisabled=!measuring;
  if(cancelMeasurementButton.disabled!==cancelDisabled)cancelMeasurementButton.disabled=cancelDisabled;
  const fitDisabled=busy||unavailable||!family;
  if(fitButton.disabled!==fitDisabled)fitButton.disabled=fitDisabled;
  const exportDisabled=busy||unavailable||measurementExportJson===null;
  if(exportMeasurementButton.disabled!==exportDisabled)exportMeasurementButton.disabled=exportDisabled;
  updateComparisonExportControls();
  const pinDisabled=busy||unavailable||currentMeasurement===null;
  if(pinMeasurementButton.disabled!==pinDisabled)pinMeasurementButton.disabled=pinDisabled;
  const clearPinDisabled=busy||pinnedMeasurement===null;
  if(clearPinnedMeasurementButton.disabled!==clearPinDisabled)clearPinnedMeasurementButton.disabled=clearPinDisabled;
  updateRestorePinnedViewControls();
  updateUsePinnedSettingsControls();
  const saveDisabled=previewSaveBusy||!previewSaveAvailable();
  if(savePreviewButton.disabled!==saveDisabled)savePreviewButton.disabled=saveDisabled;
}
function previewSaveAvailable(){
  return !!family&&!loading&&!preparingLoad&&!measuring&&!previewPageAway&&!document.hidden
    &&rendererState==='available'&&!renderer.getContext().isContextLost()&&renderer.domElement.width>0&&renderer.domElement.height>0;
}
function previewSaveState(){
  return JSON.stringify({mode,atlasLod,detail,normalMode,population,treeHeightM:height,viewportRevision,
    position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),projection:camera.projectionMatrix.elements,
    canvasWidth:renderer.domElement.width,canvasHeight:renderer.domElement.height,pixelRatio:renderer.getPixelRatio(),devicePixelRatio});
}
function clearPreviewSaveTimer(){if(previewSaveTimer!==undefined){window.clearTimeout(previewSaveTimer);previewSaveTimer=undefined;}}
function invalidatePreviewSave(message:string){
  const wasBusy=previewSaveBusy;clearPreviewSaveTimer();previewSaveRequest++;previewSaveBusy=false;
  for(const cleanup of [...pendingPreviewExportCleanups])try{cleanup();}catch{/* Continue releasing other PNG downloads. */}
  if(wasBusy)previewExportStatus.textContent=message;
  updateControls();
}
function savePreview(){
  if(previewSaveBusy||!previewSaveAvailable())return;
  const request=++previewSaveRequest,requestedFamily=family,canvas=renderer.domElement,width=canvas.width,heightPixels=canvas.height;
  const snapshot=previewSaveState();
  const settings=mode==='atlas'?`Atlas family · LOD${atlasLod}`:`EZ-Tree reference · ${detail} · ${normalMode} card normals`;
  const description=`${settings} · population ${population} · ${height} m`;
  const filename=`tree-reference-preview-${mode}-${population}-${width}x${heightPixels}.png`;
  const current=()=>request===previewSaveRequest;
  const fresh=()=>previewSaveAvailable()&&family===requestedFamily&&previewSaveState()===snapshot;
  const finish=()=>{
    if(!current())return;
    clearPreviewSaveTimer();previewSaveRequest++;previewSaveBusy=false;
    updateControls();
  };
  const fail=(error:unknown)=>{if(current())previewExportStatus.textContent=`Could not download preview PNG: ${error instanceof Error?error.message:String(error)}. Try again when the preview is ready.`;};
  previewSaveBusy=true;
  previewExportStatus.textContent='Preparing current preview PNG…';updateControls();
  try{
    // Request the pixel snapshot in the same task as the explicit render;
    // preserveDrawingBuffer remains false, and no measurement is rerun.
    renderer.render(scene,camera);
    if(!fresh())throw new Error('The preview changed or became unavailable');
    previewSaveTimer=window.setTimeout(()=>{
      if(!current())return;
      invalidatePreviewSave('Preview PNG encoding timed out after 15 seconds. Try again; the browser encoding may still finish, but its result is ignored.');
    },15000);
    canvas.toBlob(blob=>{
      if(!current())return;
      clearPreviewSaveTimer();
      let url:string|undefined,link:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
      const cleanup=()=>{
        if(released)return;released=true;pendingPreviewExportCleanups.delete(cleanup);
        try{link?.remove();}finally{try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}finally{if(url!==undefined)URL.revokeObjectURL(url);}}
      };
      try{
        if(!fresh())throw new Error('The preview changed or became unavailable during encoding');
        if(!blob)throw new Error('The browser did not produce a PNG image');
        url=URL.createObjectURL(blob);pendingPreviewExportCleanups.add(cleanup);
        link=document.createElement('a');link.href=url;link.download=filename;link.hidden=true;
        revokeTimer=window.setTimeout(cleanup,1000);document.body.append(link);
        if(!current()||!fresh()){fail(new Error('The preview changed before download activation'));cleanup();return;}
        try{link.click();}finally{link.remove();link=undefined;}
        if(current())previewExportStatus.textContent=`Download requested: ${description} (${width} × ${heightPixels} pixels). Controls and diagnostics are excluded.`;
      }catch(error){try{cleanup();}catch{/* Preserve the PNG request failure. */}fail(error);}
      finally{finish();}
    },'image/png');
  }catch(error){fail(error);finish();}
}
function clearMeasurement(message:string){measurementExportJson=null;currentMeasurement=null;measurementStatus.textContent=message;measurementResult.textContent='';measurementResult.hidden=true;updateMeasurementComparison();updateControls();}
function markRendererLost(){
  rendererState='lost';rendererStatus.textContent='3D preview unavailable: WebGL context lost. Waiting for restoration; loaded comparison and view are retained.';
  invalidatePreviewSave('Preview PNG cancelled because WebGL was lost. Try again after the preview recovers.');
  activeMeasurement?.abort(contextLossAbort);
  clearMeasurement('WebGL context lost. Measure again after the preview recovers.');
}
function requireRendererAvailable(){
  if(renderer.getContext().isContextLost())markRendererLost();
  if(rendererState!=='available')throw new Error(rendererState==='retrying'?'Preview draw failed; wait for a successful preview frame.':'WebGL preview is lost or recovering; wait for a successful preview frame.');
}
function renderPreview(){
  updateRestorePinnedViewControls();
  if(rendererState==='lost'||measuring||document.hidden||previewPageAway)return;
  if(renderer.getContext().isContextLost()){markRendererLost();return;}
  try{renderer.render(scene,camera);}catch(error){
    if(renderer.getContext().isContextLost()){markRendererLost();return;}
    if(rendererState==='recovering'){const message='WebGL context restored; waiting for a successful preview render.';if(rendererStatus.textContent!==message)rendererStatus.textContent=message;return;}
    if(rendererState!=='retrying'){
      rendererState='retrying';
      invalidatePreviewSave('Preview PNG cancelled because the preview draw failed. Try again after a successful preview frame.');
      clearMeasurement('Preview draw failed. Existing measurement cleared; measure again after a successful preview frame.');
      rendererStatus.textContent='3D preview draw failed. Retrying automatically; comparison controls and measurements are unavailable until a successful preview frame.';
    }
    return;
  }
  if(renderer.getContext().isContextLost()){markRendererLost();return;}
  if(rendererState==='recovering'||rendererState==='retrying'){rendererState='available';rendererStatus.textContent='3D preview available. Measure again to collect fresh results.';updateControls();}
}
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();markRendererLost();});
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  if(renderer.getContext().isContextLost()){markRendererLost();return;}
  rendererState='recovering';rendererStatus.textContent='WebGL context restored. Recovering the 3D preview…';updateControls();
});
function invalidateMeasurementForView(){if(previewSaveBusy)invalidatePreviewSave('Preview PNG cancelled because the camera changed. Save a new preview.');if(measuring||measurementExportJson===null)return;clearMeasurement('View changed; measure again.');}
function reportLoadError(error:unknown){
  status.textContent=String(error);
  if(family){
    measurementStatus.textContent=rendererState==='available'
      ?'Replacement failed. The previous scene and its measurement remain available; retry the replacement or measure the previous scene again.'
      :measurementExportJson!==null
        ?'Replacement failed. The previous scene and its measurement are retained; wait for a successful preview recovery before measuring.'
        :'Replacement failed. The previous scene is retained; wait for a successful preview recovery before measuring.';
    updateControls();
  }else clearMeasurement('Load failed. Load a valid comparison before measuring.');
}
async function sha(data:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');}
function geometry(data:any){
  if(!Array.isArray(data.position)||data.position.length<9||data.position.length%3||data.position.length>65535*3||data.normal?.length!==data.position.length||data.uv?.length!==data.position.length/3*2||!Array.isArray(data.index)||data.index.length%3||data.index.length>300000)throw new Error('Invalid reference geometry shape');
  const validAttribute=(values:ArrayLike<number>)=>{for(let i=0;i<values.length;i++){const x=values[i]!;if(!Number.isFinite(x)||Math.abs(x)>100000)return false;}return true;};
  if(!validAttribute(data.position)||!validAttribute(data.normal)||!validAttribute(data.uv))throw new Error('Invalid reference geometry values');
  const vertexCount=data.position.length/3;
  for(const x of data.index)if(!Number.isInteger(x)||x<0||x>=vertexCount)throw new Error('Invalid reference geometry values');
  const g=new THREE.BufferGeometry();for(const [key,size] of REFERENCE_ATTRIBUTES)g.setAttribute(key,new THREE.Float32BufferAttribute(data[key],size));
  g.setIndex(data.index);g.computeBoundingBox();g.computeBoundingSphere();g.userData.sourceNormals=g.attributes.normal.array.slice();referenceNormalModes.set(g,'source');return g;
}
function dispose(){
  const retiredGroups=Array.from(references.values(),group=>({group,children:Array.from(group.children as THREE.InstancedMesh[],mesh=>({mesh,geometry:mesh.geometry}))}));
  const retiredMaterials=referenceMaterials,retiredTextures=referenceTextures,retiredAtlas=atlas,retiredFamily=family;
  // Release the lab's old ownership before invoking disposal event listeners.
  references=new Map();referenceMaterials=[];referenceTextures=[];atlas=undefined;family=undefined;manifest=undefined;inputFingerprints=undefined;
  let failed=false,error:unknown;
  const cleanup=(action:()=>void)=>{try{action();}catch(cause){if(!failed){failed=true;error=cause;}}};
  for(const {group} of retiredGroups)cleanup(()=>group.removeFromParent());
  cleanup(()=>retiredAtlas?.group.removeFromParent());
  for(const {children} of retiredGroups){
    for(const {mesh,geometry} of children){cleanup(()=>geometry.dispose());cleanup(()=>mesh.dispose());}
  }
  for(const material of retiredMaterials)cleanup(()=>material.dispose());
  for(const texture of retiredTextures)cleanup(()=>texture.dispose());
  cleanup(()=>retiredAtlas?.dispose());
  cleanup(()=>retiredFamily?.dispose());
  return {failed,error};
}
function show(){
  if(atlas)atlas.group.visible=mode==='atlas';for(const [id,group] of references)group.visible=mode==='reference'&&id===detail;
  clearMeasurement(family?'Scene ready. Measure the selected number of frames after 20 warm-up frames.':'Load a comparison before measuring.');
  const activeAtlasFamily=mode==='atlas'?family:undefined,allometryReference=activeAtlasFamily?.canopyPresentation.allometry??null;
  status.textContent=manifest?JSON.stringify({preset:manifest.preset,heightM:height,population,mode,atlasLod:mode==='atlas'?atlasLod:null,selectedAtlasLod:atlasLod,detail,normalMode,
    atlasBaseCardAllometryScale:activeAtlasFamily?treeAllometryCardScale(allometryReference,height,1,1):null,
    atlasSelectedLodScale:activeAtlasFamily?Math.max(1,atlasLod===1?activeAtlasFamily.lod1CardScale:1):null,
    atlasAllometryReferenceStatus:activeAtlasFamily?(allometryReference?'available':'missing-authored-card-fallback'):null,
    sourceRevision:manifest.source.revision,previousComparisonCleanup,
    texturePolicy:'Atlas bark maps; Atlas top-left foliage tile on 1.2m square reference cards, V flipped so the sprig stem meets the attachment. Atlas native card offsets use the base allometry and selected LOD scale factors; these are not physical or screen-space dimensions. Missing allometry references retain authored card offsets (base factor 1). Distance compensation is disabled.',
    limits:'Static shape/LOD comparison. No external textures, source wind, shadow casting or game integration.',
    geometry:manifest.metrics.lods.map((l:any)=>({id:l.id,triangles:l.triangles,height:l.bounds.max[1]}))},null,2):'Awaiting files.';
}
function setMode(value:string){requireIdle();if(value!=='atlas'&&value!=='reference')throw new Error('Invalid mode');mode=value;(document.getElementById('mode') as HTMLSelectElement).value=value;show();}
function setAtlasLod(value:number){
  requireIdle();
  if(loading||preparingLoad||!family||!atlas)throw new Error('Load a comparison and wait for it to finish before changing Atlas LOD.');
  if(value!==0&&value!==1)throw new Error('Invalid Atlas LOD');
  if(value===atlasLod){atlasLodSelect.value=String(atlasLod);return;}
  const previous=atlas;let next:ReturnType<TreeAssetFamily['createBatch']>|undefined=undefined;
  try{
    next=family.createBatch(value,192);
    const source=previous.meshes[0],tree=source.geometry.getAttribute('instanceTree'),shape=source.geometry.getAttribute('instanceTreeShape'),matrix=new THREE.Matrix4();
    for(let i=0;i<source.count;i++){
      source.getMatrixAt(i,matrix);
      next.setInstance(i,matrix,tree.getX(i)*TREE_REFERENCE_HEIGHT_M,tree.getY(i),shape.getX(i),{crownRatio:tree.getZ(i),trunkRatio:tree.getW(i)});
      const colors=previous.meshes.map(mesh=>{const color=mesh.instanceColor!;return [color.getX(i),color.getY(i),color.getZ(i)] as [number,number,number];});
      next.setAppearance(i,colors[0],colors[1]);
    }
    // Keep the existing scene transform and view; only the geometry LOD changes.
    next.group.position.copy(previous.group.position);next.group.quaternion.copy(previous.group.quaternion);next.group.scale.copy(previous.group.scale);
    next.group.matrixAutoUpdate=previous.group.matrixAutoUpdate;next.group.matrix.copy(previous.group.matrix);next.group.visible=previous.group.visible;
    requireRendererAvailable();
  }catch(error){
    try{next?.dispose();}catch{/* Preserve the original replacement failure. */}
    atlasLodSelect.value=String(atlasLod);
    status.textContent=`Atlas LOD${atlasLod} retained. LOD replacement failed: ${error instanceof Error?error.message:String(error)}`;
    throw error;
  }
  scene.add(next.group);atlas=next;atlasLod=value;atlasLodSelect.value=String(atlasLod);
  let cleanupFailed=false,cleanupError:unknown;
  try{scene.remove(previous.group);previous.dispose();}catch(error){cleanupFailed=true;cleanupError=error;}finally{show();}
  if(cleanupFailed){
    let detail:string;
    try{detail=cleanupError instanceof Error?cleanupError.message:String(cleanupError);}catch{detail='Cleanup threw an error that could not be formatted.';}
    status.textContent=`Atlas LOD${atlasLod} active. Previous LOD cleanup failed: ${detail}`;
    clearMeasurement(`Atlas LOD${atlasLod} active, but previous LOD cleanup failed. Some retired resources may remain; you can measure the new LOD.`);
    throw cleanupError;
  }
}
function setDetail(value:string){requireIdle();if(value!=='full'&&value!=='wood-reduced'&&value!=='upstream-lod1'&&value!=='upstream-lod2')throw new Error('Invalid detail');detail=value;(document.getElementById('detail') as HTMLSelectElement).value=value;show();}
function setNormals(value:string){
  requireIdle();if(value!=='source'&&value!=='geometric')throw new Error('Invalid normal mode');normalMode=value;
  for(const group of references.values()){
    const g=(group.children[1] as THREE.Mesh).geometry;
    if(referenceNormalModes.get(g)===value)continue;
    referenceNormalModes.delete(g);
    if(value==='geometric')g.computeVertexNormals();else {const normal=g.attributes.normal as THREE.BufferAttribute;normal.array.set(g.userData.sourceNormals);normal.needsUpdate=true;}
    referenceNormalModes.set(g,value);
  }
  (document.getElementById('normals') as HTMLSelectElement).value=value;show();
}
function setPopulation(value:number,reframe=true){
  requireIdle();if(value!==1&&value!==3&&value!==64&&value!==192)throw new Error('Invalid population');population=value;
  if(!atlas){(document.getElementById('population') as HTMLSelectElement).value=String(value);return;}
  atlas.setCount(0);const cols=Math.ceil(Math.sqrt(value)),rows=Math.ceil(value/cols),columnCenter=(cols-1)/2,rowCenter=(rows-1)/2,matrix=new THREE.Matrix4();
  for(let i=0;i<value;i++){
    const x=value===1?0:(i%cols-columnCenter)*22,z=value===1?0:(Math.floor(i/cols)-rowCenter)*22;
    matrix.makeTranslation(x,0,z);atlas.setInstance(i,matrix,height,0);
    for(const group of references.values())for(const mesh of group.children as THREE.InstancedMesh[])mesh.setMatrixAt(i,matrix);
  }
  for(const group of references.values())for(const mesh of group.children as THREE.InstancedMesh[]){mesh.count=value;mesh.instanceMatrix.needsUpdate=true;}
  if(reframe){camera.position.set(value===1?24:cols*15,value===1?12:cols*8,value===1?36:cols*26);controls.target.set(0,height*.5,0);controls.update();}
  (document.getElementById('population') as HTMLSelectElement).value=String(value);show();
}
function fitComparisonPopulation(){
  requireIdle();if(loading||preparingLoad||!family||!atlas)return;
  const bounds=new THREE.Box3(),localBounds=new THREE.Box3(),instanceBounds=new THREE.Box3(),matrix=new THREE.Matrix4(),worldMatrix=new THREE.Matrix4();
  const position=new THREE.Vector3(),pivot=new THREE.Vector3();
  // Visibility selects a representation, not its framing. Include every detail
  // and rebuild instance bounds, since cached Three bounds can predate a population change.
  for(const group of [atlas.group,...references.values()]){
    group.updateWorldMatrix(true,true);
    for(const mesh of group.children as THREE.InstancedMesh[]){
      if(!mesh.count)continue;
      const geometry=mesh.geometry;localBounds.makeEmpty();
      if(group===atlas.group){
        // This fixture uses one height, authored structure and rest wind for all
        // Atlas instances. Include both LODs so fitting stays independent of the
        // selector, including the reduced LOD's shader-scaled card offsets.
        const renderedHeight=geometry.getAttribute('instanceTree').getX(0)*TREE_REFERENCE_HEIGHT_M;
        const allometry={crownRatio:1,trunkRatio:1,...(family.canopyPresentation.allometry??{trunkRadiusM:0})};
        for(const [lod,sources] of family.lods.entries())for(const source of sources){
          const positions=source.geometry.getAttribute('position'),pivots=source.geometry.getAttribute('_leaf_pivot'),levels=source.geometry.getAttribute('_branch_level');
          const cardScale=Math.max(1,lod===1?family.lod1CardScale:1);
          for(let i=0;i<positions.count;i++){
            position.fromBufferAttribute(positions,i);pivot.fromBufferAttribute(pivots,i);
            const leaf=levels.getX(i)>3.5;
            if(leaf)position.sub(pivot).multiplyScalar(cardScale).add(pivot);
            localBounds.expandByPoint(treeVertexMeters(position,pivot,leaf,renderedHeight,0,0,0,allometry));
          }
        }
      }else{
        geometry.computeBoundingBox();localBounds.copy(geometry.boundingBox!);
      }
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);worldMatrix.multiplyMatrices(mesh.matrixWorld,matrix);
        bounds.union(instanceBounds.copy(localBounds).applyMatrix4(worldMatrix));
      }
    }
  }
  if(bounds.isEmpty())return;
  const sphere=bounds.getBoundingSphere(new THREE.Sphere()),radius=Math.max(sphere.radius,.1);
  const viewport=renderer.getSize(new THREE.Vector2());camera.aspect=Math.max(viewport.x,1)/Math.max(viewport.y,1);
  const verticalHalfFov=THREE.MathUtils.degToRad(camera.getEffectiveFOV())/2;
  const horizontalHalfFov=Math.atan(Math.tan(verticalHalfFov)*camera.aspect);
  // A sphere fitted against the narrower field of view also contains the near
  // corners in perspective, with the same camera for every representation.
  const distance=radius*1.1/Math.sin(Math.min(verticalHalfFov,horizontalHalfFov));
  const backward=camera.getWorldDirection(new THREE.Vector3()).negate();
  controls.target.copy(sphere.center);camera.position.copy(sphere.center).addScaledVector(backward,distance);
  camera.near=.1;camera.far=Math.max(20000,distance+radius*2);
  camera.updateProjectionMatrix();
  // Repeated fits still invalidate a measurement through the existing listener.
  if(!controls.update())controls.dispatchEvent({type:'change'});
}
// This cap covers only the Atlas pair's source buffers, before owned copies.
const MAX_ATLAS_PAIR_INPUT_BYTES=64*1024*1024;
// Separate browser File.text() cap; programmatic manifest objects are excluded.
const MAX_REFERENCE_MANIFEST_INPUT_BYTES=1*1024*1024;
// Four JSON geometry variants are parsed and installed together; cap their combined source bytes.
const MAX_REFERENCE_LOD_TOTAL_INPUT_BYTES=64*1024*1024;
const REFERENCE_BOUNDS_TOLERANCE_M=0.02;
function validateAtlasPairInputSize(lod0Bytes:number,lod1Bytes:number){
  if(!Number.isSafeInteger(lod0Bytes)||lod0Bytes<0||!Number.isSafeInteger(lod1Bytes)||lod1Bytes<0)throw new Error('Atlas GLB input sizes must be nonnegative safe integers.');
  if(lod0Bytes>MAX_ATLAS_PAIR_INPUT_BYTES||lod1Bytes>MAX_ATLAS_PAIR_INPUT_BYTES-lod0Bytes)throw new Error(`Atlas GLB pair exceeds the 64 MiB combined input limit (maximum ${MAX_ATLAS_PAIR_INPUT_BYTES} bytes). Choose a smaller pair and retry loading.`);
}
async function load(a:ArrayBuffer,b:ArrayBuffer,m:any,read:(path:string,expectedBytes:number)=>Promise<ArrayBuffer>,uiPermit?:symbol){
  if(preparingLoad&&(uiPermit===undefined||uiPermit!==uiLoadPermit))throw new Error('UI comparison load already in progress');
  requireIdle();if(loading)throw new Error('Load already in progress');
  validateAtlasPairInputSize(a.byteLength,b.byteLength);
  const permit=Symbol('tree-reference-load');activeLoadPermit=permit;
  const assertCurrentLoad=()=>{if(activeLoadPermit!==permit)throw new DOMException('Comparison load cancelled while leaving this page.','AbortError');};
  loading=true;updateControls();
  let nextFamily:TreeAssetFamily|undefined,nextAtlas:typeof atlas;const nextGroups=new Map<string,THREE.Group>(),nextTextures:THREE.Texture[]=[],nextMaterials:THREE.MeshStandardMaterial[]=[];
  let nextInputFingerprints:ComparisonInputFingerprints|undefined;
  try{
    // Copy both caller-owned inputs before the first await, then hash and load
    // those same bytes so later caller mutations cannot change their identity.
    const atlas0=a.slice(0),atlas1=b.slice(0);
    m=structuredClone(m);
    if(m.operation!=='atlas-ez-tree-reference-1'||m.source?.revision!=='dcf309bd86bd521083d9c70f01f2de45fdc7c457'||typeof m.preset!=='string'||!m.preset.trim()||!Number.isFinite(m.height)||m.height<10||m.height>22||!Array.isArray(m.artifacts))throw new Error('Unsupported reference manifest');
    const artifactPaths=new Set<string>();
    for(const entry of m.artifacts){
      if(!entry||typeof entry.path!=='string'||!entry.path.trim()||artifactPaths.has(entry.path))throw new Error('Invalid or duplicate reference LOD artifact path');
      artifactPaths.add(entry.path);
    }
    const metricIds=new Set<string>();
    if(!Array.isArray(m.metrics?.lods)||!m.metrics.lods.length)throw new Error('Invalid reference LOD display bounds');
    for(const entry of m.metrics.lods){
      if(!entry||typeof entry.id!=='string'||!entry.id.trim()||metricIds.has(entry.id)||!Array.isArray(entry.bounds?.max)||!Number.isFinite(entry.bounds.max[1]))throw new Error('Invalid or duplicate reference LOD display metadata');
      metricIds.add(entry.id);
    }
    const [atlas0Hash,atlas1Hash]=await Promise.all([sha(atlas0),sha(atlas1)]);
    assertCurrentLoad();
    nextInputFingerprints={algorithm:'SHA-256',description:'Input fingerprints identify loaded bytes; they do not establish license or provenance.',atlas:{lod0:{bytes:atlas0.byteLength,sha256:atlas0Hash},lod1:{bytes:atlas1.byteLength,sha256:atlas1Hash}},referenceGeometry:[]};
    nextFamily=await loadTreeAssetFamily(atlas0,atlas1);
    assertCurrentLoad();
    if(nextFamily.lods[0][0].material.name!=='MAT_AtlasBark'||nextFamily.lods[0][1].material.name!=='MAT_AtlasFoliage')throw new Error('Unexpected Atlas material roles');
    nextFamily.setDate(0n);nextAtlas=nextFamily.createBatch(atlasLod,192);
    for(const source of nextFamily.lods[0]){const mat=source.material.clone();mat.onBeforeCompile=()=>{};mat.customProgramCacheKey=()=> 'atlas-reference-material-1';nextMaterials.push(mat);}
    // Reuse one original Atlas foliage tile. Clone texture transforms without
    // taking ownership of the family's shared ImageBitmap source. EZ-Tree v=0
    // is the attachment edge; the unflipped glTF image stores stems at the
    // bottom of each tile. Reverse V within this tile to join stem to branch.
    for(const key of ['map','normalMap'] as const){
      const texture=nextMaterials[1][key]?.clone();if(texture){texture.repeat.set(.25,-.25);texture.offset.set(0,.25);texture.needsUpdate=true;nextMaterials[1][key]=texture;nextTextures.push(texture);}
    }
    let referenceLodInputBytes=0;
    for(const id of ['full','wood-reduced','upstream-lod1','upstream-lod2']){
      const record=m.artifacts.find((r:any)=>r.path===`${id}.json`);
      if(!record||!Number.isSafeInteger(record.bytes)||record.bytes<0||record.bytes>32*1024*1024)throw new Error('Missing or invalid-size reference LOD');
      referenceLodInputBytes+=record.bytes;
      if(referenceLodInputBytes>MAX_REFERENCE_LOD_TOTAL_INPUT_BYTES)throw new Error('Combined reference LOD JSON inputs exceed the 64 MiB limit (maximum 64 MiB). Choose a smaller reference set and retry loading.');
    }
    for(const id of ['full','wood-reduced','upstream-lod1','upstream-lod2']){
      const path=`${id}.json`,record=m.artifacts.find((r:any)=>r.path===path);
      if(!record||!Number.isSafeInteger(record.bytes)||record.bytes<0||record.bytes>32*1024*1024)throw new Error('Missing or invalid-size reference LOD');
      if(typeof record.sha256!=='string'||!/^[a-f0-9]{64}$/.test(record.sha256))throw new Error('Invalid reference LOD hash metadata');const sourceBytes=await read(path,record.bytes);assertCurrentLoad();
      if(sourceBytes.byteLength!==record.bytes)throw new Error('Reference LOD hash mismatch');const bytes=sourceBytes.slice(0);
      const hash=await sha(bytes);assertCurrentLoad();if(hash!==record.sha256)throw new Error('Reference LOD hash mismatch');
      const data=parseUniqueJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes),32) as any,group=new THREE.Group();nextGroups.set(id,group);
      let actualMaxY=-Infinity;
      for(const [i,part] of [data.wood,data.leaves].entries()){
        const sourceGeometry=geometry(part);actualMaxY=Math.max(actualMaxY,sourceGeometry.boundingBox!.max.y);
        const mesh=new THREE.InstancedMesh(sourceGeometry,nextMaterials[i],192);mesh.count=0;mesh.frustumCulled=false;group.add(mesh);
      }
      const triangles=(data.wood.index.length+data.leaves.index.length)/3;
      const lodMetric=m.metrics.lods.find((entry:any)=>entry.id===id);
      if(data.id!==id||data.triangles!==triangles||lodMetric?.triangles!==triangles)throw new Error('Reference triangle metadata mismatch');
      if(Math.abs(actualMaxY-lodMetric.bounds.max[1])>REFERENCE_BOUNDS_TOLERANCE_M)throw new Error('Reference LOD height metadata mismatch');
      nextInputFingerprints.referenceGeometry.push({path,bytes:bytes.byteLength,sha256:hash});
    }
    requireRendererAvailable();assertCurrentLoad();
  }catch(error){
    let cleanupFailed=false,cleanupError:unknown;
    const cleanup=(action:()=>void)=>{try{action();}catch(cause){if(!cleanupFailed){cleanupFailed=true;cleanupError=cause;}}};
    for(const group of nextGroups.values())for(const child of group.children as THREE.InstancedMesh[]){
      cleanup(()=>child.geometry.dispose());
      cleanup(()=>child.dispose());
    }
    for(const material of nextMaterials)cleanup(()=>material.dispose());
    for(const texture of nextTextures)cleanup(()=>texture.dispose());
    cleanup(()=>nextAtlas?.dispose());
    cleanup(()=>nextFamily?.dispose());
    if(cleanupFailed){try{console.warn('Staged reference cleanup failed after a load preparation error. Some staged resources may remain.',cleanupError);}catch{/* Preserve the original preparation error. */}}
    try{if(activeLoadPermit===permit)reportLoadError(error);}finally{throw error;}
  }finally{if(activeLoadPermit===permit){activeLoadPermit=undefined;loading=false;updateControls();}}
  const retirement=dispose();
  let cleanupError:string|null=null;
  if(retirement.failed){try{cleanupError=retirement.error instanceof Error?retirement.error.message:String(retirement.error);}catch{cleanupError='Cleanup threw an error that could not be formatted.';}}
  previousComparisonCleanup={status:retirement.failed?'failed':'complete',firstError:cleanupError};
  family=nextFamily;atlas=nextAtlas;references=nextGroups;referenceTextures=nextTextures;referenceMaterials=nextMaterials;manifest=m;height=m.height;inputFingerprints=nextInputFingerprints;
  scene.add(atlas!.group,...references.values());setNormals(normalMode);setPopulation(population);show();updateControls();
  pinnedMeasurement=null;updateMeasurementComparison();updateControls();
  if(retirement.failed)clearMeasurement('New comparison loaded, but previous-resource cleanup failed. Some old resources may remain; scene status includes the first cleanup error. You can measure the new comparison.');
}
const MEASUREMENT_FRAME_TIMEOUT_MS=30_000;
function measurementFrame(signal:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    if(signal.aborted){reject(signal.reason);return;}
    let settled=false,frame:number|undefined,deadline:number|undefined;
    const onAbort=()=>finish(false,signal.reason);
    const cleanup=()=>{
      let failed=false,error:unknown;
      const attempt=(action:()=>void)=>{try{action();}catch(cause){if(!failed){failed=true;error=cause;}}};
      const pendingDeadline=deadline,pendingFrame=frame;deadline=undefined;frame=undefined;
      attempt(()=>{if(pendingDeadline!==undefined)window.clearTimeout(pendingDeadline);});
      attempt(()=>{if(pendingFrame!==undefined)cancelAnimationFrame(pendingFrame);});
      attempt(()=>signal.removeEventListener('abort',onAbort));
      return {failed,error};
    };
    function finish(succeeded:boolean,value?:unknown){
      if(settled)return;
      settled=true;
      const result=cleanup();
      if(!succeeded)reject(value);else if(result.failed)reject(result.error);else resolve();
    }
    try{
      signal.addEventListener('abort',onAbort,{once:true});
      if(settled){cleanup();return;}
      if(signal.aborted){finish(false,signal.reason);return;}
      deadline=window.setTimeout(()=>finish(false,new Error(`Tree Reference measurement animation frame wait timed out after ${MEASUREMENT_FRAME_TIMEOUT_MS} ms`)),MEASUREMENT_FRAME_TIMEOUT_MS);
      // Retire handles returned after a synchronous scheduling callback has settled.
      if(settled){cleanup();return;}
      frame=requestAnimationFrame(()=>finish(true));
      if(settled)cleanup();
    }catch(error){if(settled)cleanup();else finish(false,error);}
  });
}
/** CPU submission and GPU elapsed render measurements; no full-game claim. */
async function measure(frames=60){
  requireIdle();
  if(document.hidden){const message='Keep this tab visible before starting a measurement.';measurementStatus.textContent=message;throw new Error(message);}
  if(loading||preparingLoad||!family||!Number.isInteger(frames)||frames<10||frames>180)throw new Error('Invalid measurement');
  const run=new AbortController();activeMeasurement=run;
  const visibilityAbort=new DOMException('Measurement interrupted because the tab became hidden','AbortError');
  const onMeasurementVisibilityChange=()=>{if(document.hidden)run.abort(visibilityAbort);};
  measuring=true;updateControls();clearMeasurement(`Warming up 20 frames before measuring ${frames} frames…`);
  const orbitEnabled=controls.enabled,queries:WebGLQuery[]=[];let measurementGl:WebGL2RenderingContext|undefined;
  const measuredViewportRevision=viewportRevision;
  const assertViewportStable=()=>{if(run.signal.aborted)throw run.signal.reason;if(measurementGl?.isContextLost()){markRendererLost();throw contextLossAbort;}if(rendererState!=='available')throw contextLossAbort;if(viewportRevision!==measuredViewportRevision)throw new Error('Viewport changed; retry measurement');};
  try{
    document.addEventListener('visibilitychange',onMeasurementVisibilityChange);
    onMeasurementVisibilityChange();
    controls.enabled=false;renderer.setAnimationLoop(null);
    const gl=measurementGl=renderer.getContext() as WebGL2RenderingContext;assertViewportStable();const ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),cpu:number[]=[];
    const validTiming=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0;
    let invalidCpuSamples=0,invalidGpuSamples=0,allocatedGpuSamples=0;
    for(let i=0;i<20;i++){renderer.render(scene,camera);await measurementFrame(run.signal);assertViewportStable();}
    measurementStatus.textContent=`Measuring ${frames} requested frames…`;
    for(let i=0;i<frames;i++){
      if(ext&&gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))throw new Error('GPU timer query is already active');
      const q=ext?gl.createQuery():null;if(q){allocatedGpuSamples++;queries.push(q);gl.beginQuery(ext.TIME_ELAPSED_EXT,q);}
      const start=performance.now();try{renderer.render(scene,camera);}finally{if(q){gl.endQuery(ext.TIME_ELAPSED_EXT);}}
      const elapsed=performance.now()-start;if(validTiming(elapsed))cpu.push(elapsed);else invalidCpuSamples++;
      await measurementFrame(run.signal);assertViewportStable();
    }
    const gpu:number[]=[];
    if(queries.length)measurementStatus.textContent='Collecting GPU timer query results…';
    for(let wait=0;queries.length&&wait<120;wait++){
      if(gl.getParameter(ext.GPU_DISJOINT_EXT))throw new Error('Disjoint GPU measurement');
      while(queries.length&&gl.getQueryParameter(queries[0],gl.QUERY_RESULT_AVAILABLE)){
        const q=queries.shift()!;
        try{const nanoseconds:unknown=gl.getQueryParameter(q,gl.QUERY_RESULT);if(validTiming(nanoseconds))gpu.push(nanoseconds/1e6);else invalidGpuSamples++;}
        finally{gl.deleteQuery(q);}
      }
      if(queries.length){await measurementFrame(run.signal);assertViewportStable();}
    }
    const gpuTimedOut=queries.length>0;
    assertViewportStable();
    const stats=(x:number[])=>{const s=x.slice().sort((a,b)=>a-b);return s.length?{median:s[Math.floor(s.length*.5)],p95:s[Math.min(s.length-1,Math.floor(s.length*.95))]}:null;};
    const cpuReason=invalidCpuSamples?'CPU submission timing included non-finite or negative values; collected CPU samples are excluded from aggregate timing statistics.':null;
    const gpuTimeoutReason='GPU timer queries remained pending after 120 polling frames; collected GPU samples are excluded from aggregate timing statistics.';
    const gpuInvalidReason='GPU timer queries returned non-numeric, non-finite or negative values; collected GPU samples are excluded from aggregate timing statistics.';
    const gpuReason=[invalidGpuSamples?gpuInvalidReason:null,gpuTimedOut?gpuTimeoutReason:null].filter(Boolean).join(' ')||null;
    const gpuTimerStatus=invalidGpuSamples?'invalid-samples':gpuTimedOut?'timeout':!ext?'unsupported':gpu.length===0?'no-query-samples':gpu.length<frames?'partial':'complete';
    const gpuCoverageDescription=gpuReason??(!ext?'GPU timer extension unsupported':gpu.length===0?'GPU timer extension available, but no GPU timer queries were allocated; zero samples collected':gpu.length<frames?'partial GPU sample coverage':'complete GPU sample coverage');
    const glError=gl.getError();if(glError!==gl.NO_ERROR)throw new Error(`WebGL error ${glError} during measurement`);
    const result={mode,atlasLod:mode==='atlas'?atlasLod:null,selectedAtlasLod:atlasLod,detail,population,normalMode,frames,
      requestedMeasuredFrames:frames,cpuSampleCount:cpu.length,gpuSampleCount:gpu.length,
      timingSamplesMs:{cpuSubmission:cpu.slice(),gpuElapsed:gpu.slice()},
      timingSampleSemantics:{validSamplesOnly:true,warmupFramesExcluded:20,order:'collection order within each channel',
        framePairing:'Channel arrays do not identify paired frames.',
        aggregateConvention:'Sort a copy ascending; median index floor(n * 0.5), p95 index min(n - 1, floor(n * 0.95)); zero-based indices, no interpolation.'},
      cpuTiming:{status:invalidCpuSamples?'invalid-samples':'complete',invalidSampleCount:invalidCpuSamples,reason:cpuReason},
      gpuTimer:{extension:'EXT_disjoint_timer_query_webgl2',supported:!!ext,status:gpuTimerStatus,reason:gpuReason,coverageDescription:gpuCoverageDescription,
        allocatedSampleCount:allocatedGpuSamples,allocationFailureCount:ext?frames-allocatedGpuSamples:0,invalidSampleCount:invalidGpuSamples,pendingSampleCount:queries.length,timedOut:gpuTimedOut},
      camera:{position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),fov:camera.fov,aspect:camera.aspect,zoom:camera.zoom,near:camera.near,far:camera.far},
      reference:{preset:manifest.preset,heightM:height,sourceRevision:manifest.source.revision},
      inputFingerprints:structuredClone(inputFingerprints),
      canvas:{width:renderer.domElement.width,height:renderer.domElement.height,pixelRatio:renderer.getPixelRatio(),devicePixelRatio},cpuSubmissionMs:invalidCpuSamples?null:stats(cpu),gpuMs:gpuTimedOut||invalidGpuSamples?null:stats(gpu),render:{...renderer.info.render},memory:{...renderer.info.memory},glError};
    const timing=(value:{median:number;p95:number}|null)=>value?`median ${value.median.toFixed(3)} ms; p95 ${value.p95.toFixed(3)} ms`:'unavailable';
    measurementExportJson=JSON.stringify(result,null,2);
    currentMeasurement=comparisonSnapshot(result);updateMeasurementComparison();
    measurementResult.textContent=[`CPU submission: ${timing(result.cpuSubmissionMs)} · ${cpu.length} of ${frames} valid measured frames${cpuReason?` (${cpuReason})`:''}`,`GPU elapsed: ${timing(result.gpuMs)} · ${gpu.length} of ${frames} valid measured frames (${gpuCoverageDescription})`,'',measurementExportJson].join('\n');
    measurementResult.hidden=false;
    measurementStatus.textContent=invalidCpuSamples||gpuReason?`Measurement collected. CPU submission: ${invalidCpuSamples?'invalid timing values; aggregate unavailable':'complete'}. GPU elapsed: ${gpuTimerStatus}. Valid channel results and collection diagnostics can be exported.`:'Measurement complete. CPU submission and GPU elapsed times are reported separately.';
    return result;
  }catch(error){clearMeasurement(error===contextLossAbort||run.signal.reason===contextLossAbort?'Measurement interrupted because the WebGL context was lost. Measure again after the preview recovers.':run.signal.aborted?(run.signal.reason===visibilityAbort?'Measurement interrupted because the tab became hidden. Keep this tab visible and measure again.':run.signal.reason===pageLeaveMeasurementAbort?'Measurement interrupted because the page was left. Return to this tab and measure again.':'Measurement cancelled. You can measure again.'):`Measurement failed: ${error instanceof Error?error.message:String(error)}. You can retry.`);throw error;}
  finally{document.removeEventListener('visibilitychange',onMeasurementVisibilityChange);for(const q of queries)measurementGl?.deleteQuery(q);controls.enabled=orbitEnabled;if(activeMeasurement===run)activeMeasurement=undefined;measuring=false;updateControls();renderer.setAnimationLoop(renderPreview);}
}
function indexReferenceDirectoryFiles(files:readonly File[]){
  const manifests=files.filter(file=>file.name==='reference-manifest.json'&&file.webkitRelativePath.split('/').length===2);
  if(manifests.length!==1)throw new Error('Select exactly one reference directory containing one root reference-manifest.json');
  const manifestFile=manifests[0]!,root=manifestFile.webkitRelativePath.split('/')[0]!;
  if(!root)throw new Error('Reference directory has an invalid root path');
  const map=new Map<string,File>();
  for(const file of files){
    const parts=file.webkitRelativePath.split('/'),relativePath=parts.slice(1).join('/');
    if(parts.length<2||parts[0]!==root)throw new Error('Selected reference files must all come from the same directory as reference-manifest.json');
    if(parts.some(part=>!part||part==='.'||part==='..')||map.has(relativePath))throw new Error(`Reference directory has an invalid or duplicate relative path: ${relativePath}`);
    map.set(relativePath,file);
  }
  return {manifestFile,map};
}
document.getElementById('load')!.onclick=async()=>{
  if(loading||preparingLoad||measuring||previewSaveBusy||rendererState!=='available'||renderer.getContext().isContextLost())return;
  const permit=Symbol('tree-reference-ui-load');uiLoadPermit=permit;preparingLoad=true;
  try{
    updateControls();status.textContent='Reading comparison files…';
    const a=(document.getElementById('lod0') as HTMLInputElement).files?.[0],b=(document.getElementById('lod1') as HTMLInputElement).files?.[0],files=Array.from((document.getElementById('reference') as HTMLInputElement).files??[]);
    const {manifestFile:mf,map}=indexReferenceDirectoryFiles(files);if(!a||!b)throw new Error('Select both Atlas GLBs');
    validateAtlasPairInputSize(a.size,b.size);
    if(!Number.isSafeInteger(mf.size)||mf.size<0)throw new Error('Reference manifest file size must be a nonnegative safe integer.');
    if(mf.size>MAX_REFERENCE_MANIFEST_INPUT_BYTES)throw new Error(`Reference manifest exceeds the 1 MiB text file input limit (maximum ${MAX_REFERENCE_MANIFEST_INPUT_BYTES} bytes). Choose a smaller manifest and retry loading.`);
    const [lod0,lod1,manifestBytes]=await Promise.all([a.arrayBuffer(),b.arrayBuffer(),mf.arrayBuffer()]);
    if(uiLoadPermit!==permit)return;
    if(manifestBytes.byteLength!==mf.size)throw new Error('Reference manifest size changed while it was being read.');
    const manifestText=new TextDecoder('utf-8',{fatal:true}).decode(manifestBytes);
    await load(lod0,lod1,parseUniqueJson(manifestText,32),async(p,expectedBytes)=>{const file=map.get(p);if(!file)throw new Error(`Missing ${p}`);if(file.size!==expectedBytes)throw new Error(`Reference LOD size mismatch for ${p}`);return file.arrayBuffer();},permit);
  }catch(error){if(uiLoadPermit===permit)reportLoadError(error);}
  finally{if(uiLoadPermit===permit){uiLoadPermit=undefined;preparingLoad=false;updateControls();}}
};
measureButton.onclick=async()=>{const frames=Number(measuredFramesSelect.value);try{await measure(frames);}catch{/* measure() reports the error and restores controls. */}};
pinMeasurementButton.onclick=()=>{if(loading||preparingLoad||measuring||previewSaveBusy||!currentMeasurement||rendererState!=='available'||renderer.getContext().isContextLost())return;pinnedMeasurement=currentMeasurement;updateMeasurementComparison();updateControls();};
clearPinnedMeasurementButton.onclick=()=>{if(loading||preparingLoad||measuring||previewSaveBusy)return;pinnedMeasurement=null;updateMeasurementComparison();updateControls();};
restorePinnedViewButton.onclick=restorePinnedView;
usePinnedSettingsButton.onclick=usePinnedSettings;
measuredFramesSelect.addEventListener('change',removeUnusedRestoredFrameOptions);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&previewSaveBusy)invalidatePreviewSave('Preview PNG cancelled while this tab was hidden. Try again after returning.');updateControls();});
savePreviewButton.onclick=savePreview;
window.addEventListener('pageshow',()=>{previewPageAway=false;updateControls();});
cancelMeasurementButton.onclick=()=>activeMeasurement?.abort(new DOMException('Measurement cancelled','AbortError'));
fitButton.onclick=fitComparisonPopulation;
const pendingMeasurementExportCleanups=new Set<()=>void>();
const pendingComparisonExportCleanups=new Set<()=>void>();
window.addEventListener('pagehide',()=>{
  previewPageAway=true;activeMeasurement?.abort(pageLeaveMeasurementAbort);invalidatePreviewSave('Preview PNG cancelled while leaving this page. Try again after returning.');
  const cancelledLoad=activeLoadPermit!==undefined;
  if(cancelledLoad){activeLoadPermit=undefined;loading=false;}
  if(uiLoadPermit!==undefined){
    uiLoadPermit=undefined;preparingLoad=false;
    status.textContent='Comparison file read cancelled while leaving this page. Select the files and retry after returning.';
    updateControls();
  }else if(cancelledLoad){
    status.textContent='Comparison load cancelled while leaving this page. Select the files and retry after returning.';
    clearMeasurement('Comparison load cancelled while leaving this page. The previous scene is retained; retry after returning.');
    updateControls();
  }
  for(const cleanup of pendingMeasurementExportCleanups){
    try{cleanup();}catch{/* Continue releasing other download requests. */}
  }
  for(const cleanup of pendingComparisonExportCleanups){
    try{cleanup();}catch{/* Continue releasing other comparison download requests. */}
  }
});
exportMeasurementButton.onclick=()=>{
  if(!measurementExportJson||loading||preparingLoad||measuring||previewSaveBusy||rendererState!=='available'||renderer.getContext().isContextLost())return;
  const json=measurementExportJson;
  let url:string|undefined,link:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
  const cleanup=()=>{
    if(released)return;
    released=true;pendingMeasurementExportCleanups.delete(cleanup);
    try{link?.remove();}
    finally{
      try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
      finally{if(url!==undefined)URL.revokeObjectURL(url);}
    }
  };
  measurementStatus.textContent='Preparing measurement JSON download…';
  try{
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    pendingMeasurementExportCleanups.add(cleanup);
    link=document.createElement('a');link.href=url;link.download='tree-reference-measurement.json';link.hidden=true;
    revokeTimer=window.setTimeout(cleanup,0);
    document.body.append(link);
    try{link.click();}finally{link.remove();link=undefined;}
    measurementStatus.textContent='Download requested. The existing measurement result remains available.';
  }catch(error){
    try{cleanup();}catch{/* Preserve the download failure in the visible feedback. */}
    measurementStatus.textContent=`Measurement JSON download failed: ${error instanceof Error?error.message:String(error)}. The existing result is retained; retry export.`;
  }
};
exportComparisonButton.onclick=()=>{
  const reason=comparisonExportUnavailableReason();
  if(reason){updateComparisonExportControls(true);return;}
  // Both snapshots own frozen copies of report metadata. Capture this pair at
  // click time; export never renders, measures or reads live scene settings.
  const pinned=pinnedMeasurement!,current=currentMeasurement!;
  let url:string|undefined,link:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
  const cleanup=()=>{
    if(released)return;
    released=true;pendingComparisonExportCleanups.delete(cleanup);
    try{link?.remove();}
    finally{
      try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
      finally{if(url!==undefined)URL.revokeObjectURL(url);}
    }
  };
  comparisonExportStatus.textContent='Preparing comparison JSON download…';
  try{
    const json=JSON.stringify(buildMeasurementComparison(pinned,current),null,2);
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    pendingComparisonExportCleanups.add(cleanup);
    link=document.createElement('a');link.href=url;link.download='tree-reference-comparison.json';link.hidden=true;
    revokeTimer=window.setTimeout(cleanup,0);
    document.body.append(link);
    try{link.click();}finally{link.remove();link=undefined;}
    comparisonExportStatus.textContent='Download requested. The pinned and current measurement summaries remain available.';
  }catch(error){
    try{cleanup();}catch{/* Preserve the download failure in the visible feedback. */}
    comparisonExportStatus.textContent=`Comparison JSON download failed: ${error instanceof Error?error.message:String(error)}. Both summaries are retained; retry export.`;
  }
};
for(const [id,action] of [['mode',setMode],['detail',setDetail],['normals',setNormals]] as const)document.getElementById(id)!.onchange=e=>action((e.target as HTMLSelectElement).value);
atlasLodSelect.onchange=()=>{try{setAtlasLod(Number(atlasLodSelect.value));}catch{atlasLodSelect.value=String(atlasLod);/* Keep the selector on the active LOD: preparation failures retain the old batch; cleanup failures keep the committed replacement. Both are reported by setAtlasLod. */}};
document.getElementById('population')!.onchange=e=>setPopulation(Number((e.target as HTMLSelectElement).value));
controls.addEventListener('change',invalidateMeasurementForView);
function resize(){const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);if(width===viewportWidth&&height===viewportHeight&&camera.aspect===width/height)return;viewportWidth=width;viewportHeight=height;viewportRevision++;renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();invalidateMeasurementForView();updateRestorePinnedViewControls();}addEventListener('resize',resize);resize();setPopulation(1);updateControls();
renderer.setAnimationLoop(renderPreview);
Object.assign(window,{__treeReferenceLab:{load,setMode,setAtlasLod,setDetail,setNormals,setPopulation,fitComparisonPopulation,measure,renderer,scene,camera,controls,sun,get atlasLod(){return atlasLod;},get manifest(){return manifest===undefined?undefined:structuredClone(manifest);},get ready(){return !!family&&!loading&&!preparingLoad&&rendererState === 'available'&&!renderer.getContext().isContextLost();}}});
