import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadTreeAssetFamily,type TreeAssetFamily} from './tree-asset.ts';
import {MAX_TREE_FOLIAGE_SIDECAR_PAYLOAD_BYTES} from './tree-foliage-sidecar.ts';
import {loadTreeCapture,TreeCapturedImpostor,type TreeCapture,type TreeCaptureFiltering} from './tree-captured-impostor.ts';
import {canonicalTreeCaptureAttachmentIdentity} from './tree-capture-identity.ts';
import {indexTreeCaptureFolderFiles,treeCaptureFilteringState,treeCaptureInputSelectionStatus,treeCaptureLoadFailureMessage,nextTreeCaptureInputSelectionRevision,validateTreeCaptureManifestFileSize} from './tree-impostor-lab-state.ts';
import {liveGlsl} from './tree-impostor-reference-shader.ts';

const PROBE_SUPERSAMPLES:readonly number[]=Object.freeze([1,2,4,8,16,32]);
const PROBE_CHANNELS:readonly string[]=Object.freeze(['coverage','depth','colour']);
let renderer:THREE.WebGLRenderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,logarithmicDepthBuffer:true});}
catch(error){
  const message=error instanceof Error?error.message:String(error);
  document.getElementById('load-status')!.textContent='WebGL could not be initialized. Reload this page after enabling WebGL.';
  document.getElementById('status')!.textContent=`Renderer startup failed: ${message}`;
  document.getElementById('capture-view-diagnostic')!.textContent='Unavailable: WebGL could not be initialized.';
  document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('aside input, aside select, aside button').forEach(control=>control.disabled=true);
  throw error;
}
renderer.setPixelRatio(1);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;
document.body.append(renderer.domElement);
renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('role','img');renderer.domElement.setAttribute('aria-label','Tree Capture Comparison 3D preview');renderer.domElement.setAttribute('aria-describedby','camera-help');
const scene=new THREE.Scene();scene.background=new THREE.Color('#a6bfd0');
const camera=new THREE.PerspectiveCamera(50,1,.1,10000);camera.position.set(90,40,220);
const BASE_CAMERA_FAR=camera.far;
const controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,8,0);controls.update();
const sun=new THREE.DirectionalLight(0xfff6e5,3);sun.position.set(-30,55,25);scene.add(sun);
scene.add(new THREE.HemisphereLight(0xc4dcf0,0x41472c,1));
let family:TreeAssetFamily|undefined,batch:ReturnType<TreeAssetFamily['createBatch']>|undefined,capture:TreeCapture|undefined,impostor:TreeCapturedImpostor|undefined;
let mode:'mesh'|'capture'='mesh',loading=false,activeLod:0|1=0,captureFiltering:TreeCaptureFiltering='legacy-unassociated',contextState:'ready'|'lost'|'recovering'|'retrying'='ready';const mask={value:0};
function previewReady(){return contextState==='ready'&&!renderer.getContext().isContextLost();}
let sourceCoverage:'mask'|'hash'='mask',sourceCutoff=.5;
const status=document.getElementById('status')!;
const loadStatus=document.getElementById('load-status')!;
const sourceIdentityStatus=document.getElementById('source-identity-status')!,sourceIdentityDetails=document.getElementById('source-identity-details')!;
const fitFeedback=document.getElementById('fit-feedback')!;
const fitButton=document.getElementById('fit-tree') as HTMLButtonElement;
const fixedViewButtons=Array.from(document.querySelectorAll<HTMLButtonElement>('[data-fit-view]'));
const savePreviewButton=document.getElementById('save-preview') as HTMLButtonElement,previewFeedback=document.getElementById('preview-feedback')!;
const PREVIEW_SAVE_TIMEOUT_MS=15000;
let previewSaveBusy=false,previewSaveRequest=0,previewSaveTimer:ReturnType<typeof setTimeout>|undefined;
const pendingPreviewDownloadCleanups=new Set<()=>void>(),pendingSilhouetteDownloadCleanups=new Set<()=>void>();
const silhouetteButton=document.getElementById('compare-silhouette') as HTMLButtonElement,silhouetteStatus=document.getElementById('silhouette-status')!,silhouetteReport=document.getElementById('silhouette-report')!;
const silhouetteDownloadButton=document.getElementById('download-silhouette') as HTMLButtonElement;
const silhouetteResolutionSelect=document.getElementById('silhouette-resolution') as HTMLSelectElement;
const silhouetteSupersampleSelect=document.getElementById('silhouette-supersample') as HTMLSelectElement;
const silhouetteSummary=document.getElementById('silhouette-summary')!;
const silhouetteSourceAlpha=document.getElementById('silhouette-source-alpha')!,silhouetteSourceAlphaCanvas=document.getElementById('silhouette-source-alpha-canvas') as HTMLCanvasElement;
const silhouetteCaptureAlpha=document.getElementById('silhouette-capture-alpha')!,silhouetteCaptureAlphaCanvas=document.getElementById('silhouette-capture-alpha-canvas') as HTMLCanvasElement;
const silhouetteDifference=document.getElementById('silhouette-difference')!,silhouetteDifferenceCanvas=document.getElementById('silhouette-difference-canvas') as HTMLCanvasElement,silhouetteDifferenceStatus=document.getElementById('silhouette-difference-status')!;
const silhouetteSignedDifference=document.getElementById('silhouette-signed-difference')!,silhouetteSignedDifferenceCanvas=document.getElementById('silhouette-signed-difference-canvas') as HTMLCanvasElement;
const signedDifferenceDownloadButton=document.getElementById('download-signed-difference') as HTMLButtonElement,absoluteDifferenceDownloadButton=document.getElementById('download-absolute-difference') as HTMLButtonElement,differenceDownloadFeedback=document.getElementById('signed-difference-download-feedback')!;
const sourceAlphaDownloadButton=document.getElementById('download-source-alpha') as HTMLButtonElement,captureAlphaDownloadButton=document.getElementById('download-capture-alpha') as HTMLButtonElement;
type DifferenceMapKind='signed'|'absolute'|'source-alpha'|'capture-alpha';
function differenceSaveLabel(kind:DifferenceMapKind){return kind==='source-alpha'?'Source alpha visualization':kind==='capture-alpha'?'Captured alpha visualization':`${kind==='signed'?'Signed':'Absolute'} difference`;}
let differenceSaveBusy=false,differenceSaveRequest=0,differenceSaveKind:DifferenceMapKind='signed',differenceSaveTimer:ReturnType<typeof setTimeout>|undefined;
const pendingDifferenceDownloadCleanups=new Set<()=>void>();
let silhouetteBusy=false,silhouetteSnapshot:string|undefined,silhouetteJson:string|undefined;
// Private serialized snapshot: exported capture.manifest can be mutated by callers.
let comparisonLoadContextJson:string|undefined;
function updateSourceIdentity(){
  // Derive display fields only from the committed private string, never mutable manifests or file drafts.
  let parsed:unknown;
  try{parsed=comparisonLoadContextJson===undefined?undefined:JSON.parse(comparisonLoadContextJson);}catch{/* Display unavailable fields without changing the committed snapshot. */}
  const record=(value:unknown):Record<string,unknown>|undefined=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;
  const context=record(parsed),sourceIdentifiers=context?.sourceByteIdentifiers;
  const identifiers=Array.isArray(sourceIdentifiers)?sourceIdentifiers:[];
  for(const lod of [0,1] as const){
    const identifier=record(identifiers[lod]),name=identifier?.name,byteLength=identifier?.byteLength,sha256=identifier?.sha256;
    document.getElementById(`source-identity-lod${lod}-name`)!.textContent=typeof name==='string'&&name.trim().length>0?name:'Unavailable';
    document.getElementById(`source-identity-lod${lod}-bytes`)!.textContent=typeof byteLength==='number'&&Number.isSafeInteger(byteLength)&&byteLength>=0?`${byteLength} bytes`:'Unavailable';
    document.getElementById(`source-identity-lod${lod}-sha256`)!.textContent=typeof sha256==='string'&&/^[0-9a-f]{64}$/i.test(sha256)?sha256:'Unavailable';
  }
  const lod=context?.activeLod;
  document.getElementById('source-identity-active-lod')!.textContent=lod===0||lod===1?`LOD${lod}`:'Unavailable';
  const resolution=context?.sourceCaptureResolution,grid=context?.grid;
  document.getElementById('source-capture-pixels-per-view')!.textContent=Array.isArray(resolution)&&resolution.length===2&&resolution.every(value=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0)&&resolution[0]===resolution[1]?`${resolution[0]} × ${resolution[1]} pixels`:'Unavailable';
  document.getElementById('source-capture-angular-grid')!.textContent=typeof grid==='number'&&Number.isSafeInteger(grid)&&grid>=3&&grid<=33&&grid%2===1?`${grid} × ${grid}`:'Unavailable';
  const height=context?.heightM,center=context?.centerM,radius=context?.radiusM;
  document.getElementById('source-capture-skeleton-height')!.textContent=typeof height==='number'&&Number.isFinite(height)&&height>=10&&height<=22?`${height.toFixed(3)} m`:'Unavailable';
  document.getElementById('source-capture-center')!.textContent=Array.isArray(center)&&center.length===3&&center.every(value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=100)?`(${center.map(value=>value.toFixed(3)).join(', ')}) m (x, y, z)`:'Unavailable';
  document.getElementById('source-capture-bound-radius')!.textContent=typeof radius==='number'&&Number.isFinite(radius)&&radius>0&&radius<=100?`${radius.toFixed(3)} m`:'Unavailable';
  sourceIdentityDetails.hidden=comparisonLoadContextJson===undefined;
  sourceIdentityStatus.textContent=comparisonLoadContextJson===undefined?'No committed comparison loaded.':'Source-pair identity for the committed comparison.';
}
let ordinaryCaptureFrame:{mesh:TreeCapturedImpostor['mesh']|undefined;drew:boolean}|undefined;
const modeSelect=document.getElementById('mode') as HTMLSelectElement,coverageSelect=document.getElementById('coverage') as HTMLSelectElement,parallaxInput=document.getElementById('parallax') as HTMLInputElement,hashInput=document.getElementById('hash') as HTMLInputElement,modeControlsHint=document.getElementById('mode-controls-hint')!;
const captureViewDiagnostic=document.getElementById('capture-view-diagnostic')!;
let uiLoadRequest=false;
let uiLoadPermit:symbol|undefined;
let activeLoadPermit:symbol|undefined;
let activeLoadAbort:AbortController|undefined;
let inputSelectionRevision=0,committedInputSelectionRevision:number|undefined;
function updateInputSelectionStatus(){document.getElementById('input-selection-status')!.textContent=treeCaptureInputSelectionStatus(committedInputSelectionRevision,inputSelectionRevision);}
function setCaptureViewText(text:string){if(captureViewDiagnostic.textContent!==text)captureViewDiagnostic.textContent=text;}
function syncCaptureViewStatus(){
  setCaptureViewText(!previewReady()?(contextState==='retrying'&&!renderer.getContext().isContextLost()?'Unavailable: preview draw failed; retrying.':'Unavailable: WebGL preview is lost or recovering.'):loading||uiLoadRequest?'Unavailable: capture loading.':silhouetteBusy?'Unavailable: silhouette comparison in progress.':!capture||!impostor?'Unavailable: load a capture first.':mode!=='capture'?'Not applicable: Source mesh is selected.':'Unavailable: waiting for the next ordinary preview frame.');
}
function updateCaptureViewAfterRender(captureDrew:boolean){
  if(!previewReady()||loading||uiLoadRequest||silhouetteBusy||!capture||!impostor||mode!=='capture'){syncCaptureViewStatus();return;}
  if(!captureDrew){setCaptureViewText('Unavailable: the captured tree did not draw in the ordinary preview frame.');return;}
  const layers=impostor.uniforms.captureLayers.value,weights=impostor.uniforms.captureWeights.value;
  setCaptureViewText(`View ${layers[0]}: ${weights.x.toFixed(3)} · View ${layers[1]}: ${weights.y.toFixed(3)} · View ${layers[2]}: ${weights.z.toFixed(3)} (geometric weights)`);
}
function updateFitButton(){const fitDisabled=loading||uiLoadRequest||silhouetteBusy||!capture||!previewReady();if(fitButton.disabled!==fitDisabled)fitButton.disabled=fitDisabled;for(const button of fixedViewButtons){const disabled=fitButton.disabled;if(button.disabled!==disabled)button.disabled=disabled;}const silhouetteDisabled=loading||uiLoadRequest||silhouetteBusy||!capture||!batch||!impostor||!previewReady();if(silhouetteButton.disabled!==silhouetteDisabled)silhouetteButton.disabled=silhouetteDisabled;const resolutionDisabled=silhouetteButton.disabled;if(silhouetteResolutionSelect.disabled!==resolutionDisabled)silhouetteResolutionSelect.disabled=resolutionDisabled;if(silhouetteSupersampleSelect.disabled!==resolutionDisabled)silhouetteSupersampleSelect.disabled=resolutionDisabled;const saveDisabled=previewSaveBusy||loading||uiLoadRequest||silhouetteBusy||!capture||!batch||!impostor||!previewReady();if(savePreviewButton.disabled!==saveDisabled)savePreviewButton.disabled=saveDisabled;const silhouetteDownloadDisabled=loading||uiLoadRequest||silhouetteBusy||!previewReady()||silhouetteSnapshot===undefined||silhouetteJson===undefined;if(silhouetteDownloadButton.disabled!==silhouetteDownloadDisabled)silhouetteDownloadButton.disabled=silhouetteDownloadDisabled;for(const [kind,button] of [['signed',signedDifferenceDownloadButton],['absolute',absoluteDifferenceDownloadButton],['source-alpha',sourceAlphaDownloadButton],['capture-alpha',captureAlphaDownloadButton]] as const){const disabled=differenceSaveBusy||!differenceAvailable(kind);if(button.disabled!==disabled)button.disabled=disabled;}}
function cameraInputAvailable(){return !loading&&!uiLoadRequest&&!silhouetteBusy&&!!capture&&!!batch&&!!impostor&&previewReady()&&!document.hidden;}
renderer.domElement.addEventListener('keydown',event=>{
  if(cameraInputAvailable()||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown'].includes(event.code))return;
  event.preventDefault();event.stopImmediatePropagation();
},{capture:true});
controls.listenToKeyEvents(renderer.domElement);
renderer.domElement.addEventListener('keydown',event=>{
  if(!cameraInputAvailable()||(event.code!=='PageUp'&&event.code!=='PageDown')||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  event.preventDefault();camera.position.sub(controls.target).multiplyScalar(event.code==='PageUp'?.9:1.1).add(controls.target);controls.update();
});
function clearPreviewSaveTimer(){if(previewSaveTimer!==undefined){clearTimeout(previewSaveTimer);previewSaveTimer=undefined;}}
function invalidatePreviewSave(message:string){clearPreviewSaveTimer();previewSaveRequest++;previewSaveBusy=false;previewFeedback.textContent=message;}
function savePreview(){
  if(previewSaveBusy||loading||uiLoadRequest||silhouetteBusy||!capture||!batch||!impostor||!previewReady())return;
  const request=++previewSaveRequest,representation=mode,canvas=renderer.domElement,width=canvas.width,height=canvas.height;
  previewSaveBusy=true;previewFeedback.textContent='Preparing preview PNG…';updateFitButton();
  const current=()=>request===previewSaveRequest;
  const fail=(error:unknown)=>{if(current())previewFeedback.textContent=`Could not save preview PNG: ${error instanceof Error?error.message:String(error)}`;};
  const finish=()=>{if(current()){clearPreviewSaveTimer();previewSaveBusy=false;updateFitButton();}};
  try{
    renderer.render(scene,camera);
    if(!previewReady())throw new Error('WebGL preview is lost or recovering. Try again after restoration.');
    previewSaveTimer=setTimeout(()=>{
      if(!current())return;
      invalidatePreviewSave('Could not save preview PNG: PNG encoding timed out after 15 seconds. Try again.');
      updateFitButton();
    },PREVIEW_SAVE_TIMEOUT_MS);
    canvas.toBlob(blob=>{
      if(!current())return;
      clearPreviewSaveTimer();
      let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:ReturnType<typeof setTimeout>|undefined,released=false;
      const cleanup=()=>{
        if(released)return;
        released=true;pendingPreviewDownloadCleanups.delete(cleanup);
        try{anchor?.remove();}
        finally{
          try{if(revokeTimer!==undefined)clearTimeout(revokeTimer);}
          finally{if(url!==undefined)URL.revokeObjectURL(url);}
        }
      };
      try{
        if(!previewReady()||loading||uiLoadRequest)throw new Error('Preview changed while preparing the PNG. Try again when it is ready.');
        if(!blob)throw new Error('The browser did not produce a PNG image.');
        url=URL.createObjectURL(blob);
        pendingPreviewDownloadCleanups.add(cleanup);
        anchor=document.createElement('a');anchor.href=url;anchor.download=`tree-preview-${representation}-${width}x${height}.png`;
        revokeTimer=setTimeout(cleanup,1000);
        document.body.append(anchor);try{anchor.click();}finally{anchor.remove();anchor=undefined;}
        previewFeedback.textContent=`Download requested: ${representation==='mesh'?'Source mesh':'Captured tree'} preview (${width} × ${height} pixels). Controls and diagnostics are excluded.`;
      }catch(error){
        try{cleanup();}catch{/* Preserve the original download failure. */}
        fail(error);
      }
      finally{finish();}
    },'image/png');
  }catch(error){fail(error);finish();}
}
savePreviewButton.onclick=savePreview;
addEventListener('pagehide',()=>{
  const cancelledActiveLoad=activeLoadPermit!==undefined;
  if(activeLoadPermit!==undefined){
    activeLoadPermit=undefined;
    activeLoadAbort?.abort(new DOMException('Capture load cancelled while leaving this page.','AbortError'));
    activeLoadAbort=undefined;
    loading=false;
  }
  if(uiLoadRequest){
    uiLoadPermit=undefined;uiLoadRequest=false;loadButton.disabled=false;
    loadStatus.textContent='Capture load cancelled while leaving this page. The previous capture is retained; retry after returning.';
    updateFitButton();syncModeControls();
  }else if(cancelledActiveLoad){
    loadStatus.textContent='Capture load cancelled while leaving this page. The previous capture is retained; retry after returning.';
    updateFitButton();syncModeControls();
  }
  for(const cleanup of pendingPreviewDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing other PNG download requests. */}
  }
  for(const cleanup of pendingSilhouetteDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing other silhouette download requests. */}
  }
  for(const cleanup of pendingDifferenceDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing other difference map download requests. */}
  }
  invalidateDifferenceSave(differenceSaveBusy?`${differenceSaveLabel(differenceSaveKind)} PNG save interrupted while leaving this page. Try again after returning.`:differenceDownloadFeedback.textContent??'');
  updateFitButton();
  if(!previewSaveBusy)return;
  invalidatePreviewSave('Preview PNG save interrupted while leaving this page. Try again after returning.');
  updateFitButton();
});
function clearSilhouetteSummary(){silhouetteSummary.textContent='';silhouetteSummary.hidden=true;}
function clearSilhouetteDifference(){invalidateDifferenceSave('');for(const [figure,canvas] of [[silhouetteSourceAlpha,silhouetteSourceAlphaCanvas],[silhouetteCaptureAlpha,silhouetteCaptureAlphaCanvas],[silhouetteDifference,silhouetteDifferenceCanvas],[silhouetteSignedDifference,silhouetteSignedDifferenceCanvas]] as const){figure.hidden=true;canvas.width=0;canvas.height=0;}signedDifferenceDownloadButton.disabled=true;absoluteDifferenceDownloadButton.disabled=true;sourceAlphaDownloadButton.disabled=true;captureAlphaDownloadButton.disabled=true;silhouetteDifferenceStatus.textContent='';silhouetteDifferenceStatus.hidden=true;}
function showSilhouetteDifference(meshPixels:readonly number[],capturePixels:readonly number[],pixels:number){
  const failures:string[]=[];
  for(const [figure,canvas,kind,label] of [[silhouetteSourceAlpha,silhouetteSourceAlphaCanvas,'mesh','Source mesh alpha'],[silhouetteCaptureAlpha,silhouetteCaptureAlphaCanvas,'capture','Captured tree alpha'],[silhouetteDifference,silhouetteDifferenceCanvas,'absolute','Absolute coverage difference'],[silhouetteSignedDifference,silhouetteSignedDifferenceCanvas,'signed','Signed coverage difference']] as const)try{
    canvas.width=pixels;canvas.height=pixels;
    const context=canvas.getContext('2d');
    if(!context)throw new Error('A 2D canvas is unavailable.');
    const image=context.createImageData(pixels,pixels);
    for(let y=0;y<pixels;y++)for(let x=0;x<pixels;x++){
      // WebGL readback starts at the bottom; ImageData starts at the top.
      const source=((pixels-1-y)*pixels+x)*4+3,destination=(y*pixels+x)*4;
      if(kind==='mesh'||kind==='capture'){
        const alpha=Math.round((kind==='mesh'?meshPixels:capturePixels)[source]!);
        image.data[destination]=alpha;image.data[destination+1]=alpha;image.data[destination+2]=alpha;image.data[destination+3]=255;
      }else{
        const signed=kind==='signed',delta=capturePixels[source]!-meshPixels[source]!,difference=Math.round(Math.abs(delta));
        image.data[destination]=!signed||delta<0?difference:0;image.data[destination+1]=!signed||delta>0?difference:0;image.data[destination+2]=difference;image.data[destination+3]=255;
      }
    }
    context.putImageData(image,0,0);figure.hidden=false;
  }catch(error){
    figure.hidden=true;canvas.width=0;canvas.height=0;failures.push(`${label} preview unavailable: ${error instanceof Error?error.message:String(error)}`);
  }
  silhouetteDifferenceStatus.textContent=failures.length?`${failures.join(' ')} Numerical measurements and JSON download are retained.`:'';silhouetteDifferenceStatus.hidden=failures.length===0;
}
function invalidateSilhouette(reason:string){clearSilhouetteSummary();clearSilhouetteDifference();silhouetteSnapshot=undefined;silhouetteJson=undefined;silhouetteDownloadButton.disabled=true;silhouetteReport.textContent='';silhouetteStatus.textContent=reason;}
function staleSilhouette(reason:string){clearSilhouetteDifference();if(silhouetteSnapshot===undefined)return;clearSilhouetteSummary();silhouetteSnapshot=undefined;silhouetteJson=undefined;silhouetteReport.textContent='';silhouetteDownloadButton.disabled=true;silhouetteStatus.textContent=`Stale: ${reason} Run the comparison again for current values.`;}
function silhouetteSettings(){return {loadedFiltering:capture?.filtering??null,sourceCoverage,sourceMaskCutoff:sourceCutoff,appliedSourceAlphaTest:family?.lods[activeLod][1].material.alphaTest??null,captureParallax:impostor?.uniforms.captureParallax.value??null,captureHash:impostor?.uniforms.captureHash.value??null};}
function silhouetteState(){return JSON.stringify({position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),projection:camera.projectionMatrix.elements,target:controls.target.toArray(),outputResolution:silhouetteResolutionSelect.value,supersample:silhouetteSupersampleSelect.value,requestedFiltering:captureFiltering,settings:silhouetteSettings()});}
function differenceMap(kind:DifferenceMapKind){return kind==='source-alpha'?{figure:silhouetteSourceAlpha,canvas:silhouetteSourceAlphaCanvas}:kind==='capture-alpha'?{figure:silhouetteCaptureAlpha,canvas:silhouetteCaptureAlphaCanvas}:kind==='signed'?{figure:silhouetteSignedDifference,canvas:silhouetteSignedDifferenceCanvas}:{figure:silhouetteDifference,canvas:silhouetteDifferenceCanvas};}
function differenceAvailable(kind:DifferenceMapKind){const {figure,canvas}=differenceMap(kind);return !loading&&!uiLoadRequest&&!silhouetteBusy&&previewReady()&&silhouetteSnapshot!==undefined&&silhouetteJson!==undefined&&silhouetteSnapshot===silhouetteState()&&!figure.hidden&&canvas.width>0&&canvas.height>0;}
function clearDifferenceSaveTimer(){if(differenceSaveTimer!==undefined){clearTimeout(differenceSaveTimer);differenceSaveTimer=undefined;}}
function invalidateDifferenceSave(message:string){clearDifferenceSaveTimer();differenceSaveRequest++;differenceSaveBusy=false;differenceDownloadFeedback.textContent=message;}
function downloadDifference(kind:DifferenceMapKind){
  if(differenceSaveBusy)return;
  if(silhouetteSnapshot!==undefined&&silhouetteSnapshot!==silhouetteState()){staleSilhouette('Camera or applied comparison settings changed.');return;}
  if(!differenceAvailable(kind))return;
  const alphaVisualization=kind==='source-alpha'||kind==='capture-alpha',label=alphaVisualization?differenceSaveLabel(kind).toLowerCase():`${kind} difference`;
  const request=++differenceSaveRequest,snapshot=silhouetteSnapshot,canvas=differenceMap(kind).canvas,width=canvas.width,height=canvas.height;
  const current=()=>request===differenceSaveRequest;
  const fresh=()=>differenceAvailable(kind)&&silhouetteSnapshot===snapshot&&canvas.width===width&&canvas.height===height;
  const finish=()=>{if(current()){clearDifferenceSaveTimer();differenceSaveBusy=false;updateFitButton();}};
  const fail=(error:unknown)=>{if(current())differenceDownloadFeedback.textContent=`Could not download ${label} PNG: ${error instanceof Error?error.message:String(error)}`;};
  differenceSaveBusy=true;differenceSaveKind=kind;differenceDownloadFeedback.textContent=`Preparing ${label} PNG…`;updateFitButton();
  try{
    differenceSaveTimer=setTimeout(()=>{
      if(!current())return;
      if(!fresh()){finish();differenceSaveRequest++;return;}
      invalidateDifferenceSave(`Could not download ${label} PNG: PNG encoding timed out after 15 seconds. Try again.`);updateFitButton();
    },PREVIEW_SAVE_TIMEOUT_MS);
    // Encode the displayed 2D diagnostic directly: its row direction, colours,
    // opaque alpha and intrinsic dimensions already define the exported map.
    canvas.toBlob(blob=>{
      if(!current())return;
      if(!fresh()){finish();differenceSaveRequest++;return;}
      clearDifferenceSaveTimer();
      let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:ReturnType<typeof setTimeout>|undefined,released=false;
      const cleanup=()=>{
        if(released)return;
        released=true;pendingDifferenceDownloadCleanups.delete(cleanup);
        try{anchor?.remove();}
        finally{
          try{if(revokeTimer!==undefined)clearTimeout(revokeTimer);}
          finally{if(url!==undefined)URL.revokeObjectURL(url);}
        }
      };
      try{
        if(!blob)throw new Error('The browser did not produce a PNG image.');
        url=URL.createObjectURL(blob);pendingDifferenceDownloadCleanups.add(cleanup);
        anchor=document.createElement('a');anchor.href=url;anchor.download=alphaVisualization?`tree-silhouette-${kind}-visualization-${width}x${height}.png`:`tree-silhouette-${kind}-difference-${width}x${height}.png`;
        revokeTimer=setTimeout(cleanup,1000);
        document.body.append(anchor);try{anchor.click();}finally{anchor.remove();anchor=undefined;}
        differenceDownloadFeedback.textContent=`Download requested: ${alphaVisualization?label:`${kind} difference map`} (${width} × ${height} pixels). Download silhouette JSON for comparison context and metrics.`;
      }catch(error){
        try{cleanup();}catch{/* Preserve the original download failure. */}
        fail(error);
      }
      finally{finish();}
    },'image/png');
  }catch(error){fail(error);finish();}
}
signedDifferenceDownloadButton.onclick=()=>downloadDifference('signed');
absoluteDifferenceDownloadButton.onclick=()=>downloadDifference('absolute');
sourceAlphaDownloadButton.onclick=()=>downloadDifference('source-alpha');
captureAlphaDownloadButton.onclick=()=>downloadDifference('capture-alpha');
function downloadSilhouette(){
  if(loading||uiLoadRequest||silhouetteBusy||!previewReady()||silhouetteSnapshot===undefined||silhouetteJson===undefined)return;
  if(silhouetteSnapshot!==silhouetteState()){staleSilhouette('Camera or applied comparison settings changed.');return;}
  const snapshot=silhouetteSnapshot,json=silhouetteJson;
  silhouetteStatus.textContent='Preparing silhouette JSON…';
  let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:ReturnType<typeof setTimeout>|undefined,released=false;
  const cleanup=()=>{
    if(released)return;
    released=true;pendingSilhouetteDownloadCleanups.delete(cleanup);
    try{anchor?.remove();}
    finally{
      try{if(revokeTimer!==undefined)clearTimeout(revokeTimer);}
      finally{if(url!==undefined)URL.revokeObjectURL(url);}
    }
  };
  try{
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    pendingSilhouetteDownloadCleanups.add(cleanup);
    anchor=document.createElement('a');anchor.href=url;anchor.download='tree-silhouette-v1.json';
    revokeTimer=setTimeout(cleanup,1000);
    document.body.append(anchor);try{anchor.click();}finally{anchor.remove();anchor=undefined;}
    if(!released&&!loading&&!uiLoadRequest&&!silhouetteBusy&&previewReady()&&silhouetteSnapshot===snapshot&&silhouetteJson===json&&snapshot===silhouetteState())silhouetteStatus.textContent='Silhouette JSON download requested. The current report remains available.';
  }catch(error){
    try{cleanup();}catch{/* Preserve the original download failure. */}
    silhouetteStatus.textContent=`Could not download silhouette JSON: ${error instanceof Error?error.message:String(error)}`;
  }
}
silhouetteDownloadButton.onclick=downloadSilhouette;
silhouetteResolutionSelect.onchange=()=>staleSilhouette('Silhouette output resolution changed.');
silhouetteSupersampleSelect.onchange=()=>staleSilhouette('Silhouette supersampling changed.');
controls.addEventListener('change',()=>staleSilhouette('Camera changed.'));
function syncModeControls(){
  syncCaptureViewStatus();
  const loaded=!!family&&!!batch&&!!capture&&!!impostor,rendererReady=previewReady(),busy=loading||uiLoadRequest||silhouetteBusy,ready=loaded&&rendererReady&&!busy;
  const coverageDisabled=!ready||mode!=='mesh';
  if(coverageSelect.disabled!==coverageDisabled)coverageSelect.disabled=coverageDisabled;
  const parallaxDisabled=!ready||mode!=='capture';
  if(parallaxInput.disabled!==parallaxDisabled)parallaxInput.disabled=parallaxDisabled;
  const hashDisabled=!ready||mode!=='capture';
  if(hashInput.disabled!==hashDisabled)hashInput.disabled=hashDisabled;
  const hintText=!rendererReady?'WebGL preview is lost or recovering; representation controls are disabled.':busy?'Representation controls are paused while the capture is loading. Current selections will be kept.':!loaded?'Load a source pair and capture before adjusting representation-specific controls.':mode==='mesh'?'Mesh foliage applies to Source mesh. Parallax and object-space hash apply to Captured tree; their selections are retained.':'Depth parallax and object-space hash apply to Captured tree. Mesh foliage selection is retained for Source mesh.';
  if(modeControlsHint.textContent!==hintText)modeControlsHint.textContent=hintText;
}
function fitTree(){
  return fitTreeDirection(camera.position.clone().sub(controls.target));
}
function fitTreeDirection(viewDirection:THREE.Vector3,worldUp=false){
  if(loading||uiLoadRequest||silhouetteBusy||!capture||!previewReady())return false;
  const center=new THREE.Vector3().fromArray(capture.manifest.center),radius=capture.manifest.radius;
  const direction=viewDirection.clone();
  const directionLengthSq=direction.lengthSq();
  if(!Number.isFinite(directionLengthSq)||directionLengthSq<1e-12)direction.set(0,0,1);else direction.normalize();
  const verticalHalfFov=THREE.MathUtils.degToRad(camera.getEffectiveFOV())/2;
  const horizontalHalfFov=Math.atan(Math.tan(verticalHalfFov)*camera.aspect);
  const limitingHalfFov=Math.min(verticalHalfFov,horizontalHalfFov);
  const distance=radius*1.1/Math.sin(limitingHalfFov);
  if(!Number.isFinite(distance)||distance<=0)throw new Error('Capture bounds cannot be fitted to the current camera');
  const far=Math.max(BASE_CAMERA_FAR,distance+radius*2);
  if(!Number.isFinite(far)||far<=0)throw new Error('Capture bounds cannot be fitted to the current camera');
  if(camera.far!==far){camera.far=far;camera.updateProjectionMatrix();}
  if(worldUp)camera.up.set(0,1,0);
  controls.target.copy(center);camera.position.copy(center).addScaledVector(direction,distance);controls.update();
  return true;
}
function filteringState(){return treeCaptureFilteringState(capture?.filtering??null,captureFiltering);}
function injectDiagnosticAfterInclude(source:string,name:'opaque_fragment'|'dithering_fragment',code:string){
  const pattern=new RegExp('^[ \\t]*#include[ \\t]+<'+name+'>[ \\t]*(?=\\r?$)','gm'),matches=[...liveGlsl(source).matchAll(pattern)];
  if(matches.length!==1)throw new Error(`Tree comparison shader requires one live ${name} include`);
  const match=matches[0]!,end=match.index!+match[0].length;
  const lineEnd=end+(source.startsWith('\r\n',end)?2:source[end]==='\n'?1:0),newline=source.includes('\r\n')?'\r\n':'\n';
  return lineEnd===end?source.slice(0,end)+newline+code+source.slice(end):source.slice(0,lineEnd)+code+newline+source.slice(lineEnd);
}
function updateFilteringStatus(){const target=document.getElementById('filtering-status')!,message=filteringState().message;if(target.textContent!==message)target.textContent=message;}
function reportLoadError(error:unknown){
  updateFilteringStatus();
  const hasCommittedComparison=!!capture&&!!batch&&!!impostor;
  loadStatus.textContent=treeCaptureLoadFailureMessage(String(error),hasCommittedComparison);
  status.textContent=JSON.stringify({error:String(error),...filteringState()},null,2);
  if(hasCommittedComparison){
    previewFeedback.textContent=previewReady()?'Replacement capture failed. Previous capture retained; the preview is ready to save again.':'Replacement capture failed. Previous capture retained; PNG saving resumes when WebGL is ready.';
    silhouetteStatus.textContent=previewReady()?'Previous capture retained. Run the silhouette comparison again; the earlier comparison was cleared for replacement.':'Previous capture retained. Silhouette comparison resumes when WebGL is ready.';
  }else{
    previewFeedback.textContent='No capture is available to save. Load a valid source pair and capture folder.';
    silhouetteStatus.textContent='No capture is available. Load a valid source pair and capture before comparing silhouettes.';
  }
}
function setMode(value:typeof mode){if(value!=='mesh'&&value!=='capture')throw new Error('Invalid tree comparison mode');mode=value;if(batch)batch.group.visible=mode==='mesh';if(impostor)impostor.mesh.visible=mode==='capture';modeSelect.value=value;syncModeControls();}
function setSourceCoverage(value:typeof sourceCoverage){
  if(value!=='mask'&&value!=='hash')throw new Error('Invalid source coverage mode');if(value!==sourceCoverage)staleSilhouette('Applied mesh foliage coverage changed.');sourceCoverage=value;
  if(family&&batch){
    for(const material of [family.lods[activeLod][1].material,batch.meshes[1].customDepthMaterial!,batch.meshes[1].customDistanceMaterial!] as THREE.MeshStandardMaterial[]){
      const alphaHash=value==='hash',alphaTest=value==='hash'?0:sourceCutoff;
      const changed=material.alphaHash!==alphaHash||material.alphaTest!==alphaTest;
      material.alphaHash=alphaHash;material.alphaTest=alphaTest;if(changed)material.needsUpdate=true;
    }
  }
  (document.getElementById('coverage') as HTMLSelectElement).value=value;
}
function setCaptureFiltering(value:TreeCaptureFiltering){
  if(value!=='legacy-unassociated'&&value!=='coverage-weighted')throw new Error('Invalid capture filtering mode');
  if(value!==captureFiltering)staleSilhouette('Requested capture filtering changed.');
  captureFiltering=value;(document.getElementById('filtering') as HTMLSelectElement).value=value;updateFilteringStatus();
}
function dispose(){
  silhouetteResolutionSelect.disabled=true;silhouetteSupersampleSelect.disabled=true;ordinaryCaptureFrame=undefined;invalidatePreviewSave('');invalidateSilhouette('Capture cleared or replaced. Run a new comparison after loading.');
  const failed:string[]=[];
  const retire=(label:string,action:()=>void)=>{try{action();}catch{failed.push(label);}};
  retire('impostor scene detach',()=>{if(impostor)scene.remove(impostor.mesh);});
  retire('batch scene detach',()=>{if(batch)scene.remove(batch.group);});
  retire('impostor',()=>impostor?.dispose());
  retire('batch',()=>batch?.dispose());
  retire('family',()=>family?.dispose());
  retire('capture',()=>capture?.dispose());
  impostor=undefined;batch=undefined;family=undefined;capture=undefined;comparisonLoadContextJson=undefined;updateSourceIdentity();
  return failed;
}
async function hash(buffer:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),v=>v.toString(16).padStart(2,'0')).join('');}
const supportedInputs=[
  ['atlas-branching-v1.glb','atlas-branching-v1.lod1.glb'],
  ['atlas-ez-oak.glb','atlas-ez-oak.lod1.glb'],
  ['atlas-ez-conifer.glb','atlas-ez-conifer.lod1.glb'],
] as const;
function captureInputPair(manifest:any){
  const files=manifest?.input?.files;
  if(!files||typeof files!=='object')throw new Error('Capture manifest does not declare source GLB hashes');
  const pair=supportedInputs.find(([a,b])=>typeof files[a]==='string'&&typeof files[b]==='string');
  if(!pair)throw new Error('Capture inputs are not a supported Atlas or EZ-Tree Oak/Pine GLB pair');
  const lod=manifest.options?.lod??0;
  if(lod!==0&&lod!==1)throw new Error('Capture LOD must be 0 or 1');
  return {pair,lod:lod as 0|1};
}
const MAX_ATLAS_PAIR_INPUT_BYTES=64*1024*1024;
// Proposed lab input cap for source metadata bytes, separate from the decoder contract.
const MAX_SOURCE_MIP_MANIFEST_INPUT_BYTES=1024*1024;
function validateAtlasPairInputSize(lod0Bytes:number,lod1Bytes:number){
  if(!Number.isSafeInteger(lod0Bytes)||lod0Bytes<0||!Number.isSafeInteger(lod1Bytes)||lod1Bytes<0)throw new Error('Atlas GLB input sizes must be nonnegative safe integers.');
  if(lod0Bytes>MAX_ATLAS_PAIR_INPUT_BYTES||lod1Bytes>MAX_ATLAS_PAIR_INPUT_BYTES-lod0Bytes)throw new Error(`Atlas GLB pair exceeds the 64 MiB combined input limit (maximum ${MAX_ATLAS_PAIR_INPUT_BYTES} bytes). Choose a smaller pair and retry loading.`);
}
async function load(lod0:ArrayBuffer,lod1:ArrayBuffer,manifest:any,read:(path:string,expectedBytes?:number)=>Promise<ArrayBuffer>,filtering:TreeCaptureFiltering=captureFiltering,uiPermit?:symbol){
  if(loading||silhouetteBusy||(uiLoadRequest&&(uiPermit===undefined||uiPermit!==uiLoadPermit)))throw new Error('Capture comparison is busy');
  validateAtlasPairInputSize(lod0.byteLength,lod1.byteLength);
  const permit=Symbol('tree-capture-preparation'),abortController=new AbortController();activeLoadPermit=permit;activeLoadAbort=abortController;
  const assertCurrentLoad=()=>{if(activeLoadPermit!==permit||abortController.signal.aborted||(uiPermit!==undefined&&uiLoadPermit!==uiPermit))throw abortController.signal.reason??new DOMException('Capture load cancelled while leaving this page.','AbortError');};
  invalidatePreviewSave('Capture loading. Save a preview after loading completes.');invalidateSilhouette('Capture loading. Previous comparison cleared.');fitFeedback.textContent='';loading=true;updateFitButton();syncModeControls();
  let nextFamily:TreeAssetFamily|undefined,nextCapture:TreeCapture|undefined,nextBatch:typeof batch,nextImpostor:TreeCapturedImpostor|undefined;
  ordinaryCaptureFrame=undefined;
  let nextLod:0|1|undefined;
  let nextLoadContextJson:string|undefined;
  let sourceFoliageMipIdentifiers:{path:string;bytes:number;sha256:string}[]=[];
  try{
    manifest=structuredClone(manifest);
    const {pair,lod}=captureInputPair(manifest);
    nextLod=lod;
    lod0=lod0.slice(0);lod1=lod1.slice(0);
    const [lod0Hash,lod1Hash]=await Promise.all([hash(lod0),hash(lod1)]);
    assertCurrentLoad();
    if(lod0Hash!==manifest.input.files[pair[0]]||lod1Hash!==manifest.input.files[pair[1]])throw new Error('Selected mesh pair does not match capture input hashes');
    let foliageMipSidecar;
    if(manifest.foliageMipSource){
      const source=manifest.foliageMipSource;
      if(source.manifest?.path!=='source-mip-manifest.json'||source.payload?.path!=='source-foliage-mips.rgba8')throw new Error('Unsupported capture foliage source paths');
      const [sourceMetadata,sourceData]=await Promise.all([read(source.manifest.path),read(source.payload.path)]);
      assertCurrentLoad();
      if(sourceMetadata.byteLength>MAX_SOURCE_MIP_MANIFEST_INPUT_BYTES)throw new Error(`Source mip manifest exceeds the 1 MiB lab input limit (maximum ${MAX_SOURCE_MIP_MANIFEST_INPUT_BYTES} bytes).`);
      if(sourceData.byteLength>MAX_TREE_FOLIAGE_SIDECAR_PAYLOAD_BYTES)throw new Error(`Source foliage mip payload exceeds the input limit (maximum ${MAX_TREE_FOLIAGE_SIDECAR_PAYLOAD_BYTES} bytes).`);
      const metadata=sourceMetadata.slice(0),data=sourceData.slice(0);
      const metadataHash=await hash(metadata);assertCurrentLoad();
      const dataHash=await hash(data);assertCurrentLoad();
      if(metadataHash!==source.manifest.sha256||dataHash!==source.payload.sha256)throw new Error('Capture foliage source hash mismatch');
      foliageMipSidecar={manifest:JSON.parse(new TextDecoder().decode(metadata)),data};
      sourceFoliageMipIdentifiers=[
        {path:source.manifest.path,bytes:metadata.byteLength,sha256:source.manifest.sha256},
        {path:source.payload.path,bytes:data.byteLength,sha256:source.payload.sha256},
      ];
    }else if(manifest.foliageSampling==='offline-sidecar')throw new Error('Capture is missing its recorded foliage sidecar');
    nextFamily=await loadTreeAssetFamily(lod0,lod1,{foliageMipSidecar});
    assertCurrentLoad();
    const preflightGl=renderer.getContext() as WebGL2RenderingContext;
    if(preflightGl.isContextLost())throw new Error('Cannot check capture texture limits while the WebGL context is lost. Wait for the preview to recover, then load again.');
    const preflightMaxArrayLayers=preflightGl.getParameter(preflightGl.MAX_ARRAY_TEXTURE_LAYERS);
    if(!Number.isSafeInteger(preflightMaxArrayLayers)||preflightMaxArrayLayers<1)throw new Error('Could not verify this device’s texture array layer limit. Wait for WebGL to recover, then load again.');
    nextCapture=await loadTreeCapture(manifest,read,{filtering,maxArrayLayers:preflightMaxArrayLayers,signal:abortController.signal});
    assertCurrentLoad();
    const gl=renderer.getContext() as WebGL2RenderingContext;
    if(gl.isContextLost())throw new Error('Cannot check capture texture limits while the WebGL context is lost. Wait for the preview to recover, then load again.');
    const maxArrayLayers=gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS);
    if(!Number.isSafeInteger(maxArrayLayers)||maxArrayLayers<1)throw new Error('Could not verify this device’s texture array layer limit. Wait for WebGL to recover, then load again.');
    if(nextCapture.views.length>maxArrayLayers)throw new Error(`Capture has ${nextCapture.views.length} views, but this device supports only ${maxArrayLayers} texture array layers. Load or generate a capture with a smaller view grid.`);
    nextBatch=nextFamily.createBatch(lod,1);nextBatch.setInstance(0,new THREE.Matrix4(),manifest.options.heightM,0);nextFamily.setDate(0n);
    nextImpostor=new TreeCapturedImpostor(nextCapture,nextFamily.lods[lod].map(m=>m.material));
    const captureMesh=nextImpostor.mesh,previousAfterRender=captureMesh.onAfterRender;
    captureMesh.onAfterRender=function(renderer,scene,camera,geometry,material,group){
      previousAfterRender.call(this,renderer,scene,camera,geometry,material,group);
      if(mask.value===0&&ordinaryCaptureFrame?.mesh===captureMesh)ordinaryCaptureFrame.drew=true;
    };
    for(const mesh of nextFamily.lods[lod]){
      const material=mesh.material,previous=material.onBeforeCompile,key=material.customProgramCacheKey();
      material.onBeforeCompile=(shader,host)=>{previous.call(material,shader,host);
        let fragmentShader=injectDiagnosticAfterInclude(shader.fragmentShader,'opaque_fragment','if(treeLabMask>.5&&treeLabMask<2.5)gl_FragColor=vec4(vec3(1),1);');
        fragmentShader=injectDiagnosticAfterInclude(fragmentShader,'dithering_fragment','if(treeLabMask>1.5&&treeLabMask<2.5)gl_FragColor=vec4(vec3(vViewPosition.z),1);');
        shader.uniforms.treeLabMask=mask;shader.fragmentShader='uniform float treeLabMask;\n'+fragmentShader;};
      material.customProgramCacheKey=()=>key+'/capture-lab-mask';material.needsUpdate=true;
    }
    const captureAttachmentIdentityText=canonicalTreeCaptureAttachmentIdentity(nextCapture.verifiedAttachmentIdentifiers);
    const captureAttachmentIdentityBytes=new TextEncoder().encode(captureAttachmentIdentityText);
    const captureAttachmentIdentityDigest=await hash(captureAttachmentIdentityBytes.buffer as ArrayBuffer);assertCurrentLoad();
    nextLoadContextJson=JSON.stringify({
      sourceByteIdentifiers:[{name:pair[0],byteLength:lod0.byteLength,sha256:lod0Hash},{name:pair[1],byteLength:lod1.byteLength,sha256:lod1Hash}],
      sourceByteIdentifierScope:'Names are declared source-pair names. SHA-256 values identify the verified source GLB bytes only; they are not a full capture-attachment fingerprint or license provenance.',
      sourceFoliageMipIdentifiers,
      captureAttachmentFingerprint:{algorithm:'SHA-256',digest:captureAttachmentIdentityDigest,attachments:nextCapture.verifiedAttachmentIdentifiers.length,
        sourceBytes:nextCapture.verifiedAttachmentIdentifiers.reduce((sum,row)=>sum+row.bytes,0),
        canonicalization:'UTF-8 JSON array of [path, byte length, SHA-256] rows sorted by path.',
        scope:'Fingerprints exactly the required renderer-consumed capture attachments, each read and individually hash-verified. It does not authenticate producer identity or license provenance.'},
      activeLod:lod,
      captureContract:{schemaVersion:manifest.schemaVersion,operation:manifest.operation,version:manifest.version},
      grid:manifest.options.grid,sourceCaptureResolution:[manifest.options.size,manifest.options.size],
      sourceCaptureResolutionContext:'Per-view source capture pixels, distinct from the silhouette comparison baseResolution and renderResolution.',
      heightM:manifest.options.heightM,centerM:[...manifest.center],radiusM:manifest.radius,
    });
    assertCurrentLoad();
    // Keep prepared replacements out of the live render loop until every
    // asynchronous identity check and commit payload is ready.
    scene.add(nextBatch.group,nextImpostor.mesh);
  }catch(error){
    const cleanup=(action:()=>void)=>{try{action();}catch{/* Preserve the preparation error and continue cleanup. */}};
    cleanup(()=>{if(nextImpostor)scene.remove(nextImpostor.mesh);});
    cleanup(()=>{if(nextBatch)scene.remove(nextBatch.group);});
    cleanup(()=>nextImpostor?.dispose());
    cleanup(()=>nextBatch?.dispose());
    cleanup(()=>nextFamily?.dispose());
    cleanup(()=>nextCapture?.dispose());
    if(activeLoadPermit===permit&&(uiPermit===undefined||uiLoadPermit===uiPermit))reportLoadError(error);
    throw error;
  }
  finally{if(activeLoadPermit===permit){activeLoadPermit=undefined;activeLoadAbort=undefined;loading=false;updateFitButton();syncModeControls();}}
  const retirementFailures=dispose();family=nextFamily;batch=nextBatch;capture=nextCapture;impostor=nextImpostor;activeLod=nextLod!;comparisonLoadContextJson=nextLoadContextJson;updateSourceIdentity();updateFitButton();updateFilteringStatus();sourceCutoff=family!.lods[activeLod][1].material.alphaTest;setMode(mode);setSourceCoverage(sourceCoverage);
  impostor!.uniforms.captureParallax.value=Number(parallaxInput.checked);
  impostor!.uniforms.captureHash.value=Number(hashInput.checked);
  status.textContent=JSON.stringify({heightM:manifest.options.heightM,lod:activeLod,...filteringState(),foliageSampling:manifest.foliageSampling??'original-mips',views:manifest.views.length,gpuTextureBytes:capture!.bytes,
    format:'RGBA8 colour + RGBA16F normal/depth + RGBA8 class (R used); explicit independent mip chains',
    limits:'Single tree and exact captured height. No game integration, instancing, cast shadows, wind or handoff.'},null,2);
  loadStatus.textContent=`Capture loaded. Diagnostics updated below.${retirementFailures.length?` Warning: old resource cleanup failed (${retirementFailures.join(', ')}).`:''}`;
  silhouetteStatus.textContent='Capture loaded. Run the centered orthographic comparison from the current direction.';
}
/** Fixed orthographic view for silhouette comparisons; returns pixels for the
 * independent browser harness. It restores all renderer and visibility state. */
function probe(direction:readonly number[],representation:'mesh'|'capture',pixels=128,supersample=1,channel:'coverage'|'depth'|'colour'='coverage'){
  if(!previewReady())throw new Error('Tree capture preview is unavailable while the WebGL context is lost or recovering');
  if(!capture||!impostor||!batch)throw new Error('Load a capture first');
  if(direction.length!==3||!Number.isFinite(direction[0])||!Number.isFinite(direction[1])||!Number.isFinite(direction[2])||!Number.isInteger(pixels)||pixels<32||pixels>512||!PROBE_SUPERSAMPLES.includes(supersample)||pixels*supersample>2048||!PROBE_CHANNELS.includes(channel))throw new Error('Invalid probe');
  const toward=new THREE.Vector3().fromArray(direction),directionLengthSq=toward.lengthSq();if(!Number.isFinite(directionLengthSq)||directionLengthSq<1e-12)throw new Error('Invalid probe direction');toward.normalize();
  if(representation!=='mesh'&&representation!=='capture')throw new Error('Invalid tree comparison mode');
  const center=new THREE.Vector3().fromArray(capture.manifest.center),radius=capture.manifest.radius;
  const view=new THREE.OrthographicCamera(-radius,radius,radius,-radius,.5,2*radius+1.5);view.position.copy(center).addScaledVector(toward,radius+1);
  if(Math.abs(toward.y)>.999)view.up.set(0,0,1);else view.up.set(0,1,0);view.lookAt(center);view.updateMatrixWorld(true);
  const resolution=pixels*supersample;
  const floating=channel!=='coverage';
  const oldTarget=renderer.getRenderTarget(),oldFace=renderer.getActiveCubeFace(),oldLevel=renderer.getActiveMipmapLevel(),oldViewport=renderer.getViewport(new THREE.Vector4()),oldScissor=renderer.getScissor(new THREE.Vector4()),oldScissorTest=renderer.getScissorTest(),oldMode=mode,background=scene.background,oldClear=new THREE.Color(),alpha=renderer.getClearAlpha();renderer.getClearColor(oldClear);
  const probeBatch=batch,probeImpostor=impostor,oldBatchVisible=probeBatch.group.visible,oldImpostorVisible=probeImpostor.mesh.visible,oldMask=mask.value,oldCaptureMask=probeImpostor.uniforms.captureMask.value;
  const data=floating?new Float32Array(resolution*resolution*4):new Uint8Array(resolution*resolution*4);
  if(floating)data[0]=Number.NaN;
  const target=new THREE.WebGLRenderTarget(resolution,resolution,{depthBuffer:true,type:floating?THREE.FloatType:THREE.UnsignedByteType});
  let probeFailed=false;
  try{
    target.samples=!floating&&supersample===1?4:0;
    setMode(representation);mask.value=channel==='coverage'?1:channel==='depth'?2:3;probeImpostor.uniforms.captureMask.value=mask.value;scene.background=null;renderer.setClearColor(0,0);
    renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,view);renderer.readRenderTargetPixels(target,0,0,resolution,resolution,data);
    const gl=renderer.getContext(),error=gl.getError();if(error!==gl.NO_ERROR)throw new Error(`Probe GL error ${error}`);
    if(gl.isContextLost())throw new Error('Probe WebGL context lost');
    if(floating&&!Number.isFinite(data[0]))throw new Error('Probe float readback did not produce a finite first component');
    if(supersample===1)return Array.from(data);
    const sampleCount=supersample*supersample;
    const reduced=new Float32Array(pixels*pixels*4);
    const destinationColumn=new Int32Array(resolution);for(let x=0;x<resolution;x++)destinationColumn[x]=Math.floor(x/supersample);
    for(let y=0;y<resolution;y++){
      const row=Math.floor(y/supersample)*pixels,sourceRow=y*resolution;
      for(let x=0;x<resolution;x++){
        const p=(sourceRow+x)*4,q=(row+destinationColumn[x]!)*4;
        const sourceAlpha=floating?data[p+3]!:1;
        for(let c=0;c<4;c++)reduced[q+c]+=data[p+c]*(floating&&c<3?sourceAlpha:1)/sampleCount;
      }
    }
    if(floating)for(let p=0;p<reduced.length;p+=4){const alphaValue=reduced[p+3]!;if(alphaValue>0)for(let c=0;c<3;c++)reduced[p+c]/=alphaValue;}
    return Array.from(reduced);
  }catch(error){probeFailed=true;throw error;}
  finally{
    let cleanupFailed=false,cleanupError:unknown;
    const restore=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    const requireCleanupContext=()=>{if(!previewReady())throw new Error('WebGL context lost or recovering during probe cleanup');};
    const restoreRenderer=(action:()=>void)=>restore(()=>{requireCleanupContext();action();requireCleanupContext();});
    try{
      // CPU state and visibility must recover even when renderer or UI work fails.
      restore(()=>{scene.background=background;});
      restore(()=>{mask.value=oldMask;});
      restore(()=>{probeImpostor.uniforms.captureMask.value=oldCaptureMask;});
      restore(()=>{mode=oldMode;});
      restore(()=>{probeBatch.group.visible=oldBatchVisible;});
      restore(()=>{probeImpostor.mesh.visible=oldImpostorVisible;});
      restore(()=>{modeSelect.value=oldMode;});
      restore(()=>syncModeControls());
      restoreRenderer(()=>renderer.setRenderTarget(oldTarget,oldFace,oldLevel));
      restoreRenderer(()=>renderer.setViewport(oldViewport));
      restoreRenderer(()=>renderer.setScissor(oldScissor));
      restoreRenderer(()=>renderer.setScissorTest(oldScissorTest));
      restoreRenderer(()=>renderer.setClearColor(oldClear,alpha));
    }finally{
      restore(()=>target.dispose());
      restore(requireCleanupContext);
    }
    // Keep the exact primary thrown value; cleanup-only failure rejects readback.
    if(!probeFailed&&cleanupFailed)throw cleanupError;
  }
}
function compareSilhouette(){
  if(loading||uiLoadRequest||silhouetteBusy){invalidateSilhouette('Comparison unavailable while the lab is busy.');return;}
  if(!capture||!batch||!impostor){invalidateSilhouette('Load a capture before comparing silhouettes.');return;}
  if(!previewReady()){invalidateSilhouette('Comparison unavailable while WebGL is lost or recovering.');return;}
  invalidateSilhouette('Comparing centered orthographic silhouettes…');silhouetteBusy=true;updateFitButton();syncModeControls();
  try{
    const direction=camera.position.clone().sub(new THREE.Vector3().fromArray(capture.manifest.center));
    const directionLengthSq=direction.lengthSq();
    if(!Number.isFinite(directionLengthSq)||directionLengthSq<1e-12)throw new Error('Camera must have a finite position away from the capture center');
    direction.normalize();const toward=direction.toArray(),pixels=Number(silhouetteResolutionSelect.value),supersample=Number(silhouetteSupersampleSelect.value),settings={...silhouetteSettings(),requestedFiltering:captureFiltering};
    if(![64,128,256].includes(pixels))throw new Error('Unsupported silhouette output resolution');
    if(![2,4].includes(supersample))throw new Error('Unsupported silhouette supersampling');
    const meshPixels=probe(toward,'mesh',pixels,supersample,'coverage'),capturePixels=probe(toward,'capture',pixels,supersample,'coverage');
    if(meshPixels.length!==pixels*pixels*4||capturePixels.length!==meshPixels.length)throw new Error('Probe readback has an unexpected size');
    if(meshPixels.some(value=>!Number.isFinite(value))||capturePixels.some(value=>!Number.isFinite(value)))throw new Error('Probe readback contains non-finite pixel data');
    let meshArea=0,captureArea=0,disagreement=0,captureExcess=0,captureDeficit=0,alphaIntersection=0,alphaUnion=0;
    for(let p=3;p<meshPixels.length;p+=4){const delta=(capturePixels[p]!-meshPixels[p]!)/255;meshArea+=meshPixels[p]!/255;captureArea+=capturePixels[p]!/255;disagreement+=Math.abs(delta);captureExcess+=Math.max(delta,0);captureDeficit+=Math.max(-delta,0);alphaIntersection+=Math.min(meshPixels[p]!,capturePixels[p]!)/255;alphaUnion+=Math.max(meshPixels[p]!,capturePixels[p]!)/255;}
    const pixelCount=pixels*pixels,meshCoveredFraction=meshArea/pixelCount,captureCoveredFraction=captureArea/pixelCount,meanAbsoluteAlphaDisagreement=disagreement/pixelCount,meanCaptureExcessAlpha=captureExcess/pixelCount,meanCaptureDeficitAlpha=captureDeficit/pixelCount;
    const alphaWeightedIntersectionOverUnion=alphaUnion>0?alphaIntersection/alphaUnion:null;
    const alphaWeightedIntersectionOverUnionStatus=alphaUnion>0?'available':'unavailable-empty-union';
    const alphaWeightedIntersectionOverUnionReason=alphaUnion>0?null:'Both silhouettes have zero alpha at every output pixel; the alpha-weighted union is empty. No overlap score is assigned.';
    // WebGL readbacks start at the bottom-left; use reduced pixel centers.
    let meshWeightedX=0,meshWeightedY=0,captureWeightedX=0,captureWeightedY=0;
    for(let p=3;p<meshPixels.length;p+=4){const index=(p-3)/4,x=(index%pixels+.5)/pixels,y=(Math.floor(index/pixels)+.5)/pixels,meshWeight=meshPixels[p]!/255,captureWeight=capturePixels[p]!/255;meshWeightedX+=x*meshWeight;meshWeightedY+=y*meshWeight;captureWeightedX+=x*captureWeight;captureWeightedY+=y*captureWeight;}
    const sourceAlphaWeightedCentroidNormalized=meshArea>0?{x:meshWeightedX/meshArea,y:meshWeightedY/meshArea}:null,captureAlphaWeightedCentroidNormalized=captureArea>0?{x:captureWeightedX/captureArea,y:captureWeightedY/captureArea}:null;
    const captureMinusSourceCentroidNormalized=sourceAlphaWeightedCentroidNormalized&&captureAlphaWeightedCentroidNormalized?{x:captureAlphaWeightedCentroidNormalized.x-sourceAlphaWeightedCentroidNormalized.x,y:captureAlphaWeightedCentroidNormalized.y-sourceAlphaWeightedCentroidNormalized.y}:null;
    const formatCentroid=(value:{x:number;y:number}|null)=>value?`(${value.x.toFixed(4)}, ${value.y.toFixed(4)})`:'unavailable (zero alpha coverage)';
    silhouetteJson=JSON.stringify({format:'universe-atlas.tree-silhouette.v1',diagnostic:'Synthetic centered orthographic alpha coverage; not canopy coverage, perspective output, or a pass/fail assessment',loadedComparisonContext:comparisonLoadContextJson===undefined?null:JSON.parse(comparisonLoadContextJson),captureHashContext:'The coverage probe bypasses the Captured tree display hash threshold. captureHash is recorded as context and does not affect these coverage metrics.',directionFromCaptureCenterToCamera:toward,baseResolution:[pixels,pixels],supersample,renderResolution:[pixels*supersample,pixels*supersample],...settings,meshCoveredPixelArea:meshArea,captureCoveredPixelArea:captureArea,meshCoveredFraction,captureCoveredFraction,coveredFractionMeaning:'Alpha-weighted share of the orthographic image (covered pixel area divided by base-resolution pixel count); not canopy coverage.',meanAbsoluteAlphaDisagreement,meanCaptureExcessAlpha,meanCaptureDeficitAlpha,alphaWeightedIntersectionOverUnion,alphaWeightedIntersectionOverUnionStatus,alphaWeightedIntersectionOverUnionReason,alphaWeightedIntersectionOverUnionMeaning:'Synthetic alpha-weighted silhouette overlap on a 0–1 scale: sum(min(mesh alpha, capture alpha) / 255) divided by sum(max(mesh alpha, capture alpha) / 255), over the same reduced output pixels. Empty union is unavailable, not zero or one. Not physical coverage or a pass/fail assessment.',sourceAlphaWeightedCentroidNormalized,captureAlphaWeightedCentroidNormalized,captureMinusSourceCentroidNormalized,centroidMeaning:'Alpha-weighted image centroids use base-resolution pixel centers normalized by image width and height, bottom-left origin, +X right and +Y up. Each centroid is null when its alpha sum is zero; capture-minus-source displacement is null when either alpha sum is zero. This is image coverage displacement, not world movement or a pass/fail assessment.',units:'Area = sum(alpha / 255) in base-resolution pixels; meanAbsoluteAlphaDisagreement = mean(abs(mesh alpha - capture alpha) / 255); meanCaptureExcessAlpha = mean(max(capture alpha - mesh alpha, 0) / 255); meanCaptureDeficitAlpha = mean(max(mesh alpha - capture alpha, 0) / 255). Means include every base-resolution pixel.'},null,2);
    silhouetteReport.textContent=silhouetteJson;
    silhouetteSummary.textContent=`Synthetic centered orthographic alpha coverage: Source mesh ${(meshCoveredFraction*100).toFixed(2)}% · Captured tree ${(captureCoveredFraction*100).toFixed(2)}%. Mean absolute alpha disagreement ${(meanAbsoluteAlphaDisagreement*100).toFixed(2)}% = mean(abs(mesh alpha − capture alpha) / 255). Mean capture excess alpha ${(meanCaptureExcessAlpha*100).toFixed(2)}% = mean(max(capture alpha − mesh alpha, 0) / 255). Mean capture deficit alpha ${(meanCaptureDeficitAlpha*100).toFixed(2)}% = mean(max(mesh alpha − capture alpha, 0) / 255). Means include every output pixel. Synthetic alpha-weighted silhouette IoU (0–1): ${alphaWeightedIntersectionOverUnion===null?'Unavailable (empty union; both images have zero alpha, no overlap score assigned)':alphaWeightedIntersectionOverUnion.toFixed(4)}. Alpha-weighted image centroids: Source mesh ${formatCentroid(sourceAlphaWeightedCentroidNormalized)} · Captured tree ${formatCentroid(captureAlphaWeightedCentroidNormalized)}. Image coverage displacement (capture − source): ${formatCentroid(captureMinusSourceCentroidNormalized)}. Coordinates use pixel centers normalized by image width and height, bottom-left origin, +X right and +Y up. Not world movement, canopy coverage, perspective output, or a pass/fail assessment.`;silhouetteSummary.hidden=false;
    silhouetteSnapshot=silhouetteState();silhouetteStatus.textContent='Current centered orthographic diagnostic. Camera and representation selection retained.';
    showSilhouetteDifference(meshPixels,capturePixels,pixels);
  }catch(error){invalidateSilhouette(`Comparison unavailable; no metrics reported: ${error instanceof Error?error.message:String(error)}`);}
  finally{silhouetteBusy=false;updateFitButton();syncModeControls();}
}
silhouetteButton.onclick=compareSilhouette;
const loadButton=document.getElementById('load') as HTMLButtonElement;
for(const id of ['lod0','lod1','capture'])document.getElementById(id)!.addEventListener('change',()=>{inputSelectionRevision=nextTreeCaptureInputSelectionRevision(inputSelectionRevision);updateInputSelectionStatus();});
updateInputSelectionStatus();
loadButton.onclick=async()=>{
  if(loading||uiLoadRequest||silhouetteBusy)return;
  const permit=Symbol('tree-capture-ui-load');uiLoadPermit=permit;uiLoadRequest=true;
  const selectionRevision=inputSelectionRevision;
  try{
    invalidatePreviewSave('Capture loading. Save a preview after loading completes.');invalidateSilhouette('Capture loading. Previous comparison cleared.');fitFeedback.textContent='';loadStatus.textContent='Checking inputs and loading capture…';loadButton.disabled=true;updateFitButton();syncModeControls();
    const a=(document.getElementById('lod0') as HTMLInputElement).files?.[0],b=(document.getElementById('lod1') as HTMLInputElement).files?.[0];
    const files=Array.from((document.getElementById('capture') as HTMLInputElement).files??[]),{manifestFile,fileMap}=indexTreeCaptureFolderFiles(files);
    if(!a||!b)throw new Error('Select both source GLBs');
    validateAtlasPairInputSize(a.size,b.size);
    validateTreeCaptureManifestFileSize(manifestFile.size);
    status.textContent='Checking inputs and loading capture…';
    // Snapshot before reading files; newer selector changes remain pending after this load.
    const filtering=captureFiltering;
    const [lod0,lod1,manifestText]=await Promise.all([a.arrayBuffer(),b.arrayBuffer(),manifestFile.text()]);
    if(uiLoadPermit!==permit)return;
    await load(lod0,lod1,JSON.parse(manifestText),async (path,expectedBytes)=>{
      const file=fileMap.get(path);if(!file)throw new Error(`Missing capture ${path}`);
      if(path==='source-mip-manifest.json'){
        if(!Number.isSafeInteger(file.size)||file.size<0)throw new Error('Source mip manifest file size must be a nonnegative safe integer.');
        if(file.size>MAX_SOURCE_MIP_MANIFEST_INPUT_BYTES)throw new Error(`Source mip manifest exceeds the 1 MiB lab input limit (maximum ${MAX_SOURCE_MIP_MANIFEST_INPUT_BYTES} bytes).`);
      }
      if(path==='source-foliage-mips.rgba8'){
        if(!Number.isSafeInteger(file.size)||file.size<0)throw new Error('Source foliage mip payload file size must be a nonnegative safe integer.');
        if(file.size>MAX_TREE_FOLIAGE_SIDECAR_PAYLOAD_BYTES)throw new Error(`Source foliage mip payload exceeds the input limit (maximum ${MAX_TREE_FOLIAGE_SIDECAR_PAYLOAD_BYTES} bytes).`);
      }
      if(expectedBytes!==undefined&&file.size!==expectedBytes)throw new Error(`Capture attachment length mismatch: ${path} (expected ${expectedBytes} bytes, got ${file.size})`);
      return file.arrayBuffer();
  },filtering,permit);
    committedInputSelectionRevision=selectionRevision;updateInputSelectionStatus();
  }catch(error){if(uiLoadPermit===permit)reportLoadError(error);}
  finally{if(uiLoadPermit===permit){uiLoadPermit=undefined;uiLoadRequest=false;loadButton.disabled=false;updateFitButton();syncModeControls();}}
};
fitButton.onclick=()=>{try{if(fitTree())fitFeedback.textContent='Camera fitted to the loaded capture bounds.';}catch(error){fitFeedback.textContent=`Could not fit camera: ${String(error)}`;}};
for(const button of fixedViewButtons)button.onclick=()=>{
  const direction=button.dataset.fitView==='front'?new THREE.Vector3(0,0,1):button.dataset.fitView==='side'?new THREE.Vector3(1,0,0):new THREE.Vector3(1,.5,1);
  try{if(fitTreeDirection(direction,true))fitFeedback.textContent=`${button.textContent} viewpoint fitted to the loaded capture bounds (world Y-up).`;}
  catch(error){fitFeedback.textContent=`Could not fit viewpoint: ${String(error)}`;}
};
modeSelect.onchange=event=>setMode((event.target as HTMLSelectElement).value as typeof mode);
coverageSelect.onchange=event=>setSourceCoverage((event.target as HTMLSelectElement).value as typeof sourceCoverage);
document.getElementById('filtering')!.onchange=event=>setCaptureFiltering((event.target as HTMLSelectElement).value as TreeCaptureFiltering);
parallaxInput.onchange=()=>{if(impostor){const value=Number(parallaxInput.checked);if(impostor.uniforms.captureParallax.value!==value)staleSilhouette('Applied capture parallax changed.');impostor.uniforms.captureParallax.value=value;}};
hashInput.onchange=()=>{if(impostor){const value=Number(hashInput.checked);if(impostor.uniforms.captureHash.value!==value)staleSilhouette('Applied capture hash changed.');impostor.uniforms.captureHash.value=value;}};
function resize(){const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight);renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();}addEventListener('resize',resize);resize();
const rendererStatus=document.getElementById('renderer-status')!;
renderer.domElement.addEventListener('webglcontextlost',event=>{
  event.preventDefault();contextState='lost';invalidatePreviewSave('Preview PNG unavailable while WebGL is lost. Try again after restoration.');invalidateSilhouette('WebGL context lost. Run a new comparison after restoration.');rendererStatus.textContent='WebGL context lost. The loaded capture is retained while the preview waits for restoration.';rendererStatus.hidden=false;updateFitButton();syncModeControls();
});
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  contextState='recovering';invalidatePreviewSave('WebGL is recovering. Save a preview when it is ready.');invalidateSilhouette('WebGL is recovering. Run a new comparison when the preview is ready.');rendererStatus.textContent='WebGL context restored. Rebuilding the preview…';rendererStatus.hidden=false;updateFitButton();syncModeControls();
});
updateFitButton();syncModeControls();
renderer.setAnimationLoop(()=>{
  if(silhouetteSnapshot!==undefined&&silhouetteSnapshot!==silhouetteState())staleSilhouette('Camera or applied comparison settings changed.');
  if(contextState==='lost'||renderer.getContext().isContextLost()){syncCaptureViewStatus();return;}
  const captureFrame={mesh:impostor?.mesh,drew:false};ordinaryCaptureFrame=captureFrame;
  try{renderer.render(scene,camera);}
  catch{
    if(renderer.getContext().isContextLost()){syncCaptureViewStatus();return;}
    if(contextState==='ready'){
      contextState='retrying';
      invalidatePreviewSave('Preview draw failed. Save a new PNG after the preview resumes.');
      invalidateSilhouette('Preview draw failed. Run a new comparison after the preview resumes.');
      rendererStatus.textContent='Preview draw failed. Retrying automatically; the loaded capture and view are retained.';rendererStatus.hidden=false;
      updateFitButton();syncModeControls();
    }
    return;
  }
  finally{ordinaryCaptureFrame=undefined;}
  if(renderer.getContext().isContextLost()){syncCaptureViewStatus();return;}
  if((contextState==='recovering'||contextState==='retrying')&&!renderer.getContext().isContextLost()){
    const recoveryLabel=contextState==='retrying'?'Preview resumed after draw failure.':'Preview restored.';
    contextState='ready';rendererStatus.hidden=true;previewFeedback.textContent=`${recoveryLabel} ${capture?'Ready to save a new PNG.':'Load a capture to save a PNG.'}`;updateFitButton();syncModeControls();
  }
  updateCaptureViewAfterRender(captureFrame.drew);
});
Object.assign(window,{__treeImpostorLab:{load,setMode,setSourceCoverage,setCaptureFiltering,fitTree,probe,renderer,scene,camera,controls,sun,get capture(){return capture;},get impostor(){return impostor;},get filtering(){return capture?.filtering??null;},get requestedFiltering(){return captureFiltering;},get reloadRequired(){return filteringState().reloadRequired;},get family(){return family;},get ready(){return !!impostor&&!loading&&!uiLoadRequest&&previewReady();}}});
