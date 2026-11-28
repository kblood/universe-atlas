/// <reference types="vite/client" />
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadTreeAssetFamily,type TreeAssetFamily} from './tree-asset.ts';
import {OctahedralImpostor} from './vendor/three-ez-impostor/impostor-reference.js';
import {RenderProfile} from './render-profile.ts';
import {adaptImpostorShader,liveGlsl} from './tree-impostor-reference-shader.ts';
import referenceSource from './vendor/three-ez-impostor/impostor-reference.js?raw';
import referenceManifest from './vendor/three-ez-impostor/reference-manifest.json';

const status=document.getElementById('status')!,captureFeedback=document.getElementById('capture-feedback')!;
const capturedAtlasSummary=document.getElementById('captured-atlas-summary')!;
const capturedAtlasDimensions=document.getElementById('captured-atlas-dimensions')!,capturedAtlasGrid=document.getElementById('captured-atlas-grid')!,capturedAtlasViewPixels=document.getElementById('captured-atlas-view-pixels')!,capturedAtlasMipBytes=document.getElementById('captured-atlas-mip-bytes')!;
const performancePanel=document.getElementById('performance-panel')!,performanceReadout=document.getElementById('performance-readout')!;
const clearPerformanceHistoryButton=document.getElementById('clear-performance-history') as HTMLButtonElement,performanceHistoryFeedback=document.getElementById('performance-history-feedback')!;
let renderer:THREE.WebGLRenderer;
try{
  renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});
}catch(error){
  captureFeedback.textContent='WebGL could not start. Enable WebGL and hardware acceleration in your browser, then reload this page.';
  status.textContent=String(error);
  performancePanel.hidden=false;performanceReadout.textContent='Measurements unavailable: WebGL could not start.';
  for(const control of document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>('aside input, aside select, aside button'))control.disabled=true;
  throw error;
}
renderer.setPixelRatio(1);renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.2;renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.domElement.tabIndex=0;renderer.domElement.setAttribute('aria-label','Tree comparison preview');renderer.domElement.setAttribute('aria-describedby','view-help');
document.body.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color('#a6bfd0');
const camera=new THREE.PerspectiveCamera(50,1,.1,10000);camera.position.set(28,18,46);
let controls=new OrbitControls(camera,renderer.domElement);controls.target.set(0,8,0);controls.update();controls.listenToKeyEvents(renderer.domElement);
function onPreviewKeyDownCapture(event:KeyboardEvent){
  const arrowKey=event.code==='ArrowLeft'||event.code==='ArrowRight'||event.code==='ArrowUp'||event.code==='ArrowDown';
  const pageZoomKey=(event.code==='PageUp'||event.code==='PageDown')&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey;
  if(!arrowKey&&!pageZoomKey)return;
  if(!controls.enabled||!ready||captureInProgress||disposed||contextReloadRequired||renderer.getContext().isContextLost()||document.hidden){event.preventDefault();event.stopImmediatePropagation();}
}
renderer.domElement.addEventListener('keydown',onPreviewKeyDownCapture,true);
function onPreviewKeyDown(event:KeyboardEvent){
  if(event.code!=='PageUp'&&event.code!=='PageDown')return;
  if(!controls.enabled||!ready||captureInProgress||disposed||contextReloadRequired||renderer.getContext().isContextLost()||document.hidden)return;
  if(event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  event.preventDefault();
  const direction=camera.position.clone().sub(controls.target);
  direction.multiplyScalar(event.code==='PageUp' ? .9 : 1.1);
  camera.position.copy(controls.target).add(direction);controls.update();
}
renderer.domElement.addEventListener('keydown',onPreviewKeyDown);
const sun=new THREE.DirectionalLight(0xfff6e5,3);sun.position.set(-30,55,25);scene.add(sun,new THREE.HemisphereLight(0xc4dcf0,0x41472c,1));
const profile=new RenderProfile(renderer.getContext() as WebGL2RenderingContext);profile.setEnabled(true);
const mask={value:0};
const loadButton=document.getElementById('load') as HTMLButtonElement;
const diagnosticsDownloadButton=document.getElementById('diagnostics-download') as HTMLButtonElement;
const nearInput=document.getElementById('near') as HTMLInputElement,midInput=document.getElementById('mid') as HTMLInputElement,fixInput=document.getElementById('fix') as HTMLInputElement,captureTextureSizeSelect=document.getElementById('capture-texture-size') as HTMLSelectElement,captureGridSelect=document.getElementById('capture-grid') as HTMLSelectElement,alphaClampInput=document.getElementById('capture-alpha-clamp') as HTMLInputElement,captureMemoryEstimate=document.getElementById('capture-memory-estimate')!;
function setCaptureInputsDisabled(disabled:boolean){nearInput.disabled=disabled;midInput.disabled=disabled;fixInput.disabled=disabled;captureTextureSizeSelect.disabled=disabled;captureGridSelect.disabled=disabled;alphaClampInput.disabled=disabled;}
function atlasRGBA8MipEstimateBytes(textureSize:number){return Math.round(2*textureSize**2*4*4/3);}
function updateCaptureMemoryEstimate(){
  const bytes=atlasRGBA8MipEstimateBytes(Number(captureTextureSizeSelect.value));
  captureMemoryEstimate.textContent=`Estimated two RGBA8 atlas mip chains: ${(bytes/(1024*1024)).toFixed(1)} MiB (${bytes.toLocaleString()} bytes). Temporary capture targets, decoded source meshes and other GPU memory are additional.`;
}
captureTextureSizeSelect.addEventListener('change',updateCaptureMemoryEstimate);
updateCaptureMemoryEstimate();
const viewSelect=document.getElementById('view') as HTMLSelectElement,viewWarning=document.getElementById('view-warning')!,modeSelect=document.getElementById('mode') as HTMLSelectElement;
const reapplyViewButton=document.getElementById('reapply-view') as HTMLButtonElement;
const silhouetteButton=document.getElementById('compare-silhouette') as HTMLButtonElement,silhouetteStatus=document.getElementById('silhouette-status')!,silhouetteResult=document.getElementById('silhouette-result')!;
const silhouetteSummary=document.getElementById('silhouette-summary')!,silhouetteSummaryCaption=document.getElementById('silhouette-summary-caption')!;
const silhouetteBaselineFraction=document.getElementById('silhouette-baseline-fraction')!,silhouetteTargetFraction=document.getElementById('silhouette-target-fraction')!,silhouetteAlphaDisagreement=document.getElementById('silhouette-alpha-disagreement')!;
const silhouetteAlphaWeightedIou=document.getElementById('silhouette-alpha-weighted-iou')!;
const silhouetteBaselineCentroid=document.getElementById('silhouette-baseline-centroid')!,silhouetteTargetCentroid=document.getElementById('silhouette-target-centroid')!,silhouetteCentroidDisplacement=document.getElementById('silhouette-centroid-displacement')!;
const silhouetteFractionDifference=document.getElementById('silhouette-fraction-difference')!;
const silhouetteOutputGrid=document.getElementById('silhouette-output-grid')!,silhouetteRenderGrid=document.getElementById('silhouette-render-grid')!,silhouetteSampling=document.getElementById('silhouette-completed-sampling')!;
const silhouetteDownloadButton=document.getElementById('download-silhouette-report') as HTMLButtonElement;
const signedDifferenceDownloadButton=document.getElementById('download-signed-difference') as HTMLButtonElement,signedDifferenceDownloadFeedback=document.getElementById('signed-difference-download-feedback')!;
const silhouetteDifferenceFigure=document.getElementById('silhouette-difference')!,silhouetteDifferenceCanvas=document.getElementById('silhouette-difference-canvas') as HTMLCanvasElement,silhouetteDifferenceCaption=document.getElementById('silhouette-difference-caption')!,silhouetteDifferenceStatus=document.getElementById('silhouette-difference-status')!;
const silhouetteBaselineAlphaFigure=document.getElementById('silhouette-baseline-alpha')!,silhouetteBaselineAlphaCanvas=document.getElementById('silhouette-baseline-alpha-canvas') as HTMLCanvasElement,silhouetteBaselineAlphaCaption=document.getElementById('silhouette-baseline-alpha-caption')!;
const silhouetteTargetAlphaFigure=document.getElementById('silhouette-target-alpha')!,silhouetteTargetAlphaCanvas=document.getElementById('silhouette-target-alpha-canvas') as HTMLCanvasElement,silhouetteTargetAlphaCaption=document.getElementById('silhouette-target-alpha-caption')!,silhouetteEndpointAlphaStatus=document.getElementById('silhouette-endpoint-alpha-status')!;
const silhouetteTargetSelect=document.getElementById('silhouette-target') as HTMLSelectElement,silhouettePixelsSelect=document.getElementById('silhouette-pixels') as HTMLSelectElement,silhouetteSamplingSelect=document.getElementById('silhouette-sampling') as HTMLSelectElement;
let silhouetteBusy=false;
let silhouetteReportJson:string|undefined,silhouetteReportSignature:string|undefined;
let silhouetteDifferenceSignature:string|undefined;
let signedDifferenceSaveBusy=false,signedDifferenceSaveRequest=0,signedDifferenceSaveTimer:number|undefined,pageAway=false;
const pendingSignedDifferenceDownloadCleanups=new Set<()=>void>();
function clearSilhouetteDifference(){invalidateSignedDifferenceSave('');silhouetteDifferenceSignature=undefined;signedDifferenceDownloadButton.disabled=true;silhouetteDifferenceFigure.hidden=true;silhouetteDifferenceCaption.textContent='';silhouetteDifferenceStatus.textContent='';silhouetteDifferenceCanvas.width=0;silhouetteDifferenceCanvas.height=0;}
function clearSilhouetteEndpointAlpha(){
  for(const [figure,canvas,caption] of [[silhouetteBaselineAlphaFigure,silhouetteBaselineAlphaCanvas,silhouetteBaselineAlphaCaption],[silhouetteTargetAlphaFigure,silhouetteTargetAlphaCanvas,silhouetteTargetAlphaCaption]] as const){figure.hidden=true;canvas.width=0;canvas.height=0;caption.textContent='';}
  silhouetteEndpointAlphaStatus.textContent='';
}
function showSilhouetteEndpointAlpha(baseline:number[],target:number[],pixels:number,targetLabel:string,hemisphereWarning:string|null,signature:string){
  if(silhouetteReportSignature!==signature||silhouetteComparisonState()!==signature)return;
  const failures:string[]=[];
  for(const [figure,canvas,caption,values,label,warning] of [[silhouetteBaselineAlphaFigure,silhouetteBaselineAlphaCanvas,silhouetteBaselineAlphaCaption,baseline,'Full mesh baseline',null],[silhouetteTargetAlphaFigure,silhouetteTargetAlphaCanvas,silhouetteTargetAlphaCaption,target,`${targetLabel} target`,hemisphereWarning]] as const)try{
    canvas.width=pixels;canvas.height=pixels;
    const context=canvas.getContext('2d');if(!context)throw new Error('Canvas 2D is unavailable');
    const image=context.createImageData(pixels,pixels);
    for(let y=0;y<pixels;y++)for(let x=0;x<pixels;x++){
      const source=((pixels-1-y)*pixels+x)*4+3,destination=(y*pixels+x)*4,alpha=Math.round(values[source]!);
      image.data[destination]=alpha;image.data[destination+1]=alpha;image.data[destination+2]=alpha;image.data[destination+3]=255;
    }
    context.putImageData(image,0,0);
    if(silhouetteReportSignature!==signature||silhouetteComparisonState()!==signature){clearSilhouetteEndpointAlpha();return;}
    caption.textContent=`${label} alpha · ${pixels} × ${pixels} reduced output samples from the same centered perspective synthetic comparison. Black: zero alpha; white: full alpha; gray: fractional alpha. RGB brightness represents measured alpha; display alpha is opaque. Not physical or canopy coverage, transparent cutouts or pass/fail.${warning?' '+warning:''}`;
    figure.hidden=false;
  }catch(error){
    figure.hidden=true;canvas.width=0;canvas.height=0;caption.textContent='';
    failures.push(`${label} alpha preview unavailable: ${error instanceof Error?error.message:String(error)}.`);
  }
  silhouetteEndpointAlphaStatus.textContent=failures.length?`${failures.join(' ')} Other previews, numerical measurements and JSON are retained.`:'';
}
function clearSilhouetteComparison(message:string){silhouetteBaselineCentroid.textContent='Unavailable';silhouetteTargetCentroid.textContent='Unavailable';silhouetteCentroidDisplacement.textContent='Unavailable';silhouetteReportJson=undefined;silhouetteReportSignature=undefined;silhouetteDownloadButton.disabled=true;silhouetteResult.textContent='';silhouetteResult.hidden=true;silhouetteSummary.hidden=true;silhouetteSummaryCaption.textContent='';silhouetteBaselineFraction.textContent='Unavailable';silhouetteTargetFraction.textContent='Unavailable';silhouetteFractionDifference.textContent='Unavailable';silhouetteAlphaDisagreement.textContent='Unavailable';silhouetteAlphaWeightedIou.textContent='Unavailable';silhouetteOutputGrid.textContent='Unavailable';silhouetteRenderGrid.textContent='Unavailable';silhouetteSampling.textContent='Unavailable';silhouetteStatus.textContent=message;clearSilhouetteDifference();clearSilhouetteEndpointAlpha();}
function formatSilhouetteFraction(value:unknown){return typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1?value.toFixed(4):'Unavailable';}
function formatSilhouetteCentroid(value:{x:number;y:number}|null,displacement=false){
  if(value===null)return displacement?'Unavailable (missing endpoint)':'Unavailable (zero alpha)';
  const limit=displacement?1:0;
  if(![value.x,value.y].every(coordinate=>Number.isFinite(coordinate)&&coordinate>=-limit&&coordinate<=1))return 'Unavailable';
  const format=(coordinate:number)=>{const text=coordinate.toFixed(4);return text==='-0.0000'||text==='0.0000'?'0.0000':displacement&&coordinate>0?`+${text}`:text;};
  return `(${format(value.x)}, ${format(value.y)})`;
}
function formatSilhouetteFractionDifference(baseline:unknown,target:unknown){
  if(typeof baseline!=='number'||!Number.isFinite(baseline)||baseline<0||baseline>1||typeof target!=='number'||!Number.isFinite(target)||target<0||target>1)return 'Unavailable';
  const difference=target-baseline,text=difference.toFixed(4);
  return text==='-0.0000'||text==='0.0000'?'0.0000':difference>0?`+${text}`:text;
}
function formatSilhouetteGrid(value:unknown){return Array.isArray(value)&&value.length===2&&[value[0],value[1]].every(dimension=>typeof dimension==='number'&&Number.isSafeInteger(dimension)&&dimension>0)?`${value[0]} × ${value[1]} pixels`:'Unavailable';}
function formatSilhouetteSampling(value:unknown){return typeof value==='number'&&Number.isSafeInteger(value)&&value>=1?value===1?'Native 1×':`Supersampled ${value}×`:'Unavailable';}
function showSilhouetteDifference(baseline:number[],target:number[],pixels:number,targetLabel:string,hemisphereWarning:string|null){
  try{
    const context=silhouetteDifferenceCanvas.getContext('2d');
    if(!context)throw new Error('Canvas 2D is unavailable');
    silhouetteDifferenceCanvas.width=pixels;silhouetteDifferenceCanvas.height=pixels;
    const image=context.createImageData(pixels,pixels);
    for(let y=0;y<pixels;y++)for(let x=0;x<pixels;x++){
      // WebGL readback rows run bottom-up; ImageData rows run top-down.
      const source=((pixels-1-y)*pixels+x)*4,destination=(y*pixels+x)*4;
      const delta=target[source+3]!-baseline[source+3]!,brightness=Math.round(Math.abs(delta));
      image.data[destination]=delta<0?brightness:0;
      image.data[destination+1]=delta>0?brightness:0;
      image.data[destination+2]=brightness;image.data[destination+3]=255;
    }
    context.putImageData(image,0,0);
    silhouetteDifferenceCaption.textContent=`${pixels} × ${pixels} signed alpha difference: ${targetLabel} target minus Full mesh baseline. Cyan: target has more alpha; magenta: target has less alpha; black: equal alpha. Brightness is the rounded absolute alpha difference (0–255), using the comparison’s reduced output samples.${hemisphereWarning?' '+hemisphereWarning:''}`;
    silhouetteDifferenceFigure.hidden=false;
    silhouetteDifferenceSignature=silhouetteReportSignature;
    silhouetteDifferenceStatus.textContent='Signed alpha difference preview ready.';
  }catch(error){
    clearSilhouetteDifference();
    silhouetteDifferenceStatus.textContent=`Difference preview unavailable: ${error instanceof Error?error.message:String(error)}. Numerical measurements and report JSON remain available.`;
  }
}
function syncSilhouetteButton(){
  syncPerformanceHistoryButton();
  const unavailable=!ready||captureInProgress||disposed||contextReloadRequired||renderer.getContext().isContextLost()||silhouetteBusy;
  if(silhouetteButton.disabled!==unavailable)silhouetteButton.disabled=unavailable;
  if(silhouetteTargetSelect.disabled!==unavailable)silhouetteTargetSelect.disabled=unavailable;
  if(silhouettePixelsSelect.disabled!==unavailable)silhouettePixelsSelect.disabled=unavailable;
  if(silhouetteSamplingSelect.disabled!==unavailable)silhouetteSamplingSelect.disabled=unavailable;
  const silhouetteDownloadDisabled=unavailable||silhouetteReportJson===undefined||silhouetteReportSignature===undefined||silhouetteReportSignature!==silhouetteComparisonState();
  if(silhouetteDownloadButton.disabled!==silhouetteDownloadDisabled)silhouetteDownloadButton.disabled=silhouetteDownloadDisabled;
  const signedDifferenceDownloadDisabled=signedDifferenceSaveBusy||!signedDifferenceAvailable();
  if(signedDifferenceDownloadButton.disabled!==signedDifferenceDownloadDisabled)signedDifferenceDownloadButton.disabled=signedDifferenceDownloadDisabled;
}
function signedDifferenceAvailable(){
  const pixels=Number(silhouettePixelsSelect.value);
  return ready&&!captureInProgress&&!disposed&&!contextReloadRequired&&!renderer.getContext().isContextLost()&&!silhouetteBusy&&!document.hidden&&!pageAway
    &&silhouetteReportJson!==undefined&&silhouetteReportSignature!==undefined&&silhouetteDifferenceSignature===silhouetteReportSignature
    &&silhouetteReportSignature===silhouetteComparisonState()&&!silhouetteDifferenceFigure.hidden&&PROBE_PIXEL_SIZES.includes(pixels)
    &&silhouetteDifferenceCanvas.width===pixels&&silhouetteDifferenceCanvas.height===pixels;
}
function clearSignedDifferenceSaveTimer(){if(signedDifferenceSaveTimer!==undefined){window.clearTimeout(signedDifferenceSaveTimer);signedDifferenceSaveTimer=undefined;}}
function invalidateSignedDifferenceSave(message:string){
  clearSignedDifferenceSaveTimer();signedDifferenceSaveRequest++;signedDifferenceSaveBusy=false;
  signedDifferenceDownloadFeedback.textContent=message;
}
function releasePendingSignedDifferenceDownloads(){
  for(const cleanup of [...pendingSignedDifferenceDownloadCleanups])try{cleanup();}catch{/* Continue releasing other PNG requests. */}
}
function downloadSignedDifference(){
  if(signedDifferenceSaveBusy||!signedDifferenceAvailable())return;
  const request=++signedDifferenceSaveRequest,signature=silhouetteDifferenceSignature,json=silhouetteReportJson,canvas=silhouetteDifferenceCanvas,width=canvas.width,height=canvas.height;
  const current=()=>request===signedDifferenceSaveRequest;
  const fresh=()=>signedDifferenceAvailable()&&silhouetteDifferenceSignature===signature&&silhouetteReportJson===json&&canvas.width===width&&canvas.height===height;
  const finish=()=>{if(current()){clearSignedDifferenceSaveTimer();signedDifferenceSaveRequest++;signedDifferenceSaveBusy=false;syncSilhouetteButton();}};
  const fail=(error:unknown)=>{if(current())signedDifferenceDownloadFeedback.textContent=`Could not download signed difference PNG: ${error instanceof Error?error.message:String(error)}. Try again.`;};
  const stopIfStale=()=>{if(fresh())return false;if(current())signedDifferenceDownloadFeedback.textContent='Difference PNG download interrupted because the comparison or preview changed. Try again when the preview is ready.';finish();return true;};
  signedDifferenceSaveBusy=true;signedDifferenceDownloadFeedback.textContent='Preparing signed difference PNG…';syncSilhouetteButton();
  try{
    signedDifferenceSaveTimer=window.setTimeout(()=>{
      if(!current()||stopIfStale())return;
      fail(new Error('PNG encoding timed out after 15 seconds'));finish();
    },15000);
    // The displayed 2D map already has top-down rows, signed colours and opaque
    // alpha. Encode that canvas directly without another render or GPU probe.
    canvas.toBlob(blob=>{
      if(!current()||stopIfStale())return;
      clearSignedDifferenceSaveTimer();
      let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
      const cleanup=()=>{
        if(released)return;released=true;pendingSignedDifferenceDownloadCleanups.delete(cleanup);
        try{anchor?.remove();}
        finally{try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}finally{if(url!==undefined)URL.revokeObjectURL(url);}}
      };
      try{
        if(!blob)throw new Error('The browser did not produce a PNG image');
        url=URL.createObjectURL(blob);pendingSignedDifferenceDownloadCleanups.add(cleanup);
        anchor=document.createElement('a');anchor.href=url;anchor.download=`tree-impostor-reference-signed-difference-${width}x${height}.png`;anchor.hidden=true;
        revokeTimer=window.setTimeout(cleanup,1000);
        document.body.append(anchor);
        if(!current()||stopIfStale()){cleanup();return;}
        try{anchor.click();}finally{anchor.remove();anchor=undefined;}
        if(current())signedDifferenceDownloadFeedback.textContent=`Download requested: signed difference map (${width} × ${height} pixels). Download silhouette report JSON for comparison context and metrics.`;
      }catch(error){try{cleanup();}catch{/* Preserve the original PNG download failure. */}fail(error);}
      finally{finish();}
    },'image/png');
  }catch(error){fail(error);finish();}
}
const viewDirections={oblique:new THREE.Vector3(28,10,46).normalize(),side:new THREE.Vector3(1,0,0).normalize(),top:new THREE.Vector3(0,1,0).normalize(),'below-centre':new THREE.Vector3(28,-10,46).normalize()};
const VIEW_UP_Z=new THREE.Vector3(0,0,1),VIEW_UP_Y=new THREE.Vector3(0,1,0);
const PROBE_PIXEL_SIZES=Object.freeze([8,16,32,64,128,256]),PROBE_SUPERSAMPLES=Object.freeze([1,2,4]),PROBE_DISTANCES=Object.freeze([30,300,1000]);
type NamedView=keyof typeof viewDirections;
let namedView:NamedView='oblique',userAdjustedView=false,applyingNamedView=false;
let attempted=false,captureInProgress=false,disposed=false,ready=false,contextReloadRequired=false,family:TreeAssetFamily|undefined,source:THREE.Group|undefined,midSource:THREE.Group|undefined,proxy:OctahedralImpostor|undefined;
let uiPreparationPermit:symbol|undefined;
let mode:'mesh'|'mid'|'impostor'='mesh',metadata:Record<string,unknown>={};
// Public callers receive a point-in-time copy; later shader compiles can still
// append real audits to the internal capture metadata.
function metadataSnapshot(){return structuredClone(metadata);}
function formatCapturedSquare(value:unknown,unit:string){return typeof value==='number'&&Number.isSafeInteger(value)&&value>0?`${value} × ${value} ${unit}`:'Unavailable';}
function showCapturedAtlasSummary(){
  // Only committed capture metadata belongs here, including public buffer loads.
  // These historical values are independent of preview and performance state.
  capturedAtlasDimensions.textContent=formatCapturedSquare(metadata.textureSize,'pixels');
  capturedAtlasGrid.textContent=formatCapturedSquare(metadata.grid,'views');
  capturedAtlasViewPixels.textContent=formatCapturedSquare(metadata.viewPixels,'pixels');
  const bytes=metadata.atlasRGBA8MipEstimateBytes;
  capturedAtlasMipBytes.textContent=typeof bytes==='number'&&Number.isSafeInteger(bytes)&&bytes>=0?`${bytes.toLocaleString('en-US')} bytes`:'Unavailable';
  capturedAtlasSummary.hidden=false;
}
const shaderAudits:ReturnType<typeof adaptImpostorShader>[]=[];
let metadataDirty=false,sphere=new THREE.Sphere(),last=performance.now();
let excludeNextFrameInterval=document.hidden;
let previewFrameRetryPending=false;
const captureTargets=new Set<NonNullable<Parameters<typeof renderer.setRenderTarget>[0]>>();
const pendingDiagnosticDownloads=new Set<()=>void>();
let lastPerformanceUpdate=-Infinity;
function canClearPerformanceHistory(){
  return ready&&!captureInProgress&&!disposed&&!contextReloadRequired&&!renderer.getContext().isContextLost()&&!document.hidden&&!pageAway
    &&!silhouetteBusy&&!previewFrameRetryPending&&uiPreparationPermit===undefined;
}
function syncPerformanceHistoryButton(){
  const disabled=!canClearPerformanceHistory();
  if(clearPerformanceHistoryButton.disabled!==disabled)clearPerformanceHistoryButton.disabled=disabled;
}
function suspendedPerformanceReadout(){if(previewFrameRetryPending){retryPerformanceReadout();return;}performancePanel.hidden=false;performanceReadout.textContent='Measurements suspended while this tab is hidden. Visible frames will start a fresh measurement history.';lastPerformanceUpdate=-Infinity;}
function hidePerformanceReadout(){if(previewFrameRetryPending&&!disposed&&!contextReloadRequired){retryPerformanceReadout();return;}if(document.hidden&&!disposed&&!contextReloadRequired){suspendedPerformanceReadout();return;}performancePanel.hidden=true;performanceReadout.textContent='';lastPerformanceUpdate=-Infinity;}
function unavailablePerformanceReadout(reason:string){syncPerformanceHistoryButton();performanceHistoryFeedback.textContent='';performancePanel.hidden=false;performanceReadout.textContent=`Measurements unavailable: ${reason}`;lastPerformanceUpdate=-Infinity;}
function retryPerformanceReadout(){unavailablePerformanceReadout('preview frame failed; retrying automatically. Waiting for a successful preview frame.');}
function performanceRepresentation(){return modeSelect.selectedOptions[0]?.textContent||mode;}
function resetPerformanceReadout(){
  profile.clear();lastPerformanceUpdate=-Infinity;performanceHistoryFeedback.textContent='';syncPerformanceHistoryButton();
  if(disposed||contextReloadRequired)return;
  if(previewFrameRetryPending){retryPerformanceReadout();return;}
  if(document.hidden){suspendedPerformanceReadout();return;}
  performancePanel.hidden=!ready||captureInProgress;
  performanceReadout.textContent=`Representation: ${performanceRepresentation()}\nWaiting for measurements from the next rendered frames.`;
}
clearPerformanceHistoryButton.onclick=()=>{
  if(!canClearPerformanceHistory()){syncPerformanceHistoryButton();return;}
  last=performance.now();excludeNextFrameInterval=true;
  resetPerformanceReadout();
  performanceHistoryFeedback.textContent='Performance history cleared. Waiting for measurements from the next rendered frames.';
};
function updatePerformanceReadout(now:number){
  if(contextUnavailable()||disposed||previewFrameRetryPending||document.hidden||!ready||captureInProgress||now-lastPerformanceUpdate<500)return;
  lastPerformanceUpdate=now;
  const snapshot=profile.diagnostics(),cpu=snapshot.statistics['cpu/tree-referenceMs'],gpu=snapshot.statistics['gpu/tree-referenceMs'];
  const timing=(summary:typeof cpu|undefined)=>summary?.p50!=null&&summary.p95!=null?`median ${summary.p50.toFixed(3)} ms · p95 ${summary.p95.toFixed(3)} ms (${summary.samples} samples)`:'Waiting for samples';
  const triangles=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value.toLocaleString('en-US'):'Unavailable';
  performancePanel.hidden=false;
  performanceReadout.textContent=`Representation: ${performanceRepresentation()}\nCPU submission: ${timing(cpu)}\nGPU elapsed (tree-reference pass): ${snapshot.gpuAvailable?timing(gpu):'Unavailable: GPU timer extension unsupported'}\nLast frame: ${snapshot.lastDrawCalls} draw calls · ${snapshot.lastTriangles} triangles\nCaptured geometry triangles per tree: Full mesh ${triangles(metadata.sourceTriangles)} · Middle mesh ${triangles(metadata.midTriangles)} · Impostor proxy ${triangles(metadata.proxyTriangles)}\nGPU queries: ${snapshot.pendingQueries} / ${snapshot.pendingLimit} pending · ${snapshot.skippedQueries} skipped attempts · ${snapshot.disjointQueries} discarded disjoint · ${snapshot.expiredQueries} expired · ${snapshot.invalidQueries} invalid results`;
}
function cancelDiagnosticDownloads(){
  for(const cleanup of [...pendingDiagnosticDownloads]){
    try{cleanup();}catch{/* Continue releasing the other download requests. */}
  }
}
window.addEventListener('pagehide',cancelDiagnosticDownloads);
window.addEventListener('pagehide',()=>{
  pageAway=true;
  if(uiPreparationPermit!==undefined&&!captureInProgress&&!attempted){
    uiPreparationPermit=undefined;loadButton.disabled=attempted||disposed;loadButton.textContent=attempted?'Reload for another capture':'Capture reference';setCaptureInputsDisabled(attempted||disposed);
    if(!disposed){status.textContent='Capture input reading cancelled while leaving this page. The selected files are retained; retry after returning.';captureFeedback.textContent='Capture cancelled while leaving this page. Select the files again only if the browser no longer retains them.';}
  }
  syncPerformanceHistoryButton();invalidateSignedDifferenceSave(signedDifferenceSaveBusy?'Difference PNG download interrupted while leaving this page. Try again after returning.':signedDifferenceDownloadFeedback.textContent??'');releasePendingSignedDifferenceDownloads();syncSilhouetteButton();
});
window.addEventListener('pageshow',()=>{pageAway=false;syncSilhouetteButton();});
function announceContextReload(){
  unavailablePerformanceReadout('WebGL context lost; reload to capture again.');
  contextReloadRequired=true;ready=false;metadataDirty=false;controls.enabled=false;profile.setEnabled(false);renderer.setAnimationLoop(null);
  clearSilhouetteComparison('Silhouette comparison unavailable after WebGL loss; reload and capture again.');syncSilhouetteButton();
  diagnosticsDownloadButton.disabled=true;cancelDiagnosticDownloads();releasePendingSignedDifferenceDownloads();
  loadButton.disabled=true;loadButton.textContent='Reload required';setCaptureInputsDisabled(true);viewSelect.disabled=true;reapplyViewButton.disabled=true;modeSelect.disabled=true;updateViewWarning();
  status.textContent='';captureFeedback.textContent='WebGL context lost. Reload this page; the captured impostor atlas cannot be restored.';
}
function contextUnavailable(){if(contextReloadRequired)return true;if(renderer.getContext().isContextLost()){announceContextReload();return true;}return false;}
function requireContext(){if(contextUnavailable())throw new Error('WebGL context was lost. Reload this page to capture the reference again.');}
function requireActive(){requireContext();if(disposed)throw new Error('Reference lab is disposed');}
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();announceContextReload();});
renderer.domElement.addEventListener('webglcontextrestored',()=>announceContextReload());
document.addEventListener('visibilitychange',()=>{
  if(disposed||contextUnavailable())return;
  if(document.hidden&&signedDifferenceSaveBusy)invalidateSignedDifferenceSave('Difference PNG download interrupted while this tab was hidden. Try again after returning.');
  syncSilhouetteButton();
  last=performance.now();excludeNextFrameInterval=true;
  if(document.hidden){profile.clear();suspendedPerformanceReadout();}
  else if(ready&&!captureInProgress)resetPerformanceReadout();
});
function setMode(value:typeof mode){
  requireActive();
  if(value!=='mesh'&&value!=='mid'&&value!=='impostor')throw new Error('Unsupported mode');
  // Delayed GPU results belong to the previous representation too. clear()
  // deletes its pending queries as well as its retained timing samples.
  const changed=value!==mode;
  mode=value;if(source)source.visible=mode==='mesh';if(midSource)midSource.visible=mode==='mid';if(proxy)proxy.visible=mode==='impostor';modeSelect.value=mode;
  if(changed)resetPerformanceReadout();
}
function updateViewWarning(){const hidden=!ready||camera.position.y>=sphere.center.y-sphere.radius*1e-6;if(viewWarning.hidden!==hidden)viewWarning.hidden=hidden;}
function profileCameraState(){return JSON.stringify({position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),fov:camera.fov,zoom:camera.zoom,aspect:camera.aspect,near:camera.near,far:camera.far,projection:camera.projectionMatrix.elements});}
function silhouetteComparisonState(){return JSON.stringify({camera:profileCameraState(),targetRepresentation:silhouetteTargetSelect.value,outputSize:silhouettePixelsSelect.value,supersample:silhouetteSamplingSelect.value});}
let profileViewState=profileCameraState();
function invalidateProfileForView(){const next=profileCameraState();if(next!==profileViewState){profileViewState=next;resetPerformanceReadout();clearSilhouetteComparison('View changed. Run the silhouette comparison again.');}}
function onControlsChange(){if(contextReloadRequired||disposed)return;invalidateProfileForView();if(!applyingNamedView)userAdjustedView=true;updateViewWarning();}
function attachControlsChange(){controls.addEventListener('change',onControlsChange);}
function opaqueHook(source:string){
  const matches=[...liveGlsl(source).matchAll(/^[ \t]*#include[ \t]+<opaque_fragment>[ \t]*(?=\r?$)/gm)];
  if(matches.length!==1)throw new Error('Expected one live opaque fragment hook');
  return matches[0]!;
}
function injectMaskAfterOpaque(source:string){
  const match=opaqueHook(source),end=match.index!+match[0].length,lineEnd=end+(source.startsWith('\r\n',end)?2:source[end]==='\n'?1:0);
  const newline=source[end]==='\r'&&source[end+1]==='\n'?'\r\n':source[end]==='\n'?'\n':source.includes('\r\n')?'\r\n':'\n';
  const code='if(labMask>.5)gl_FragColor=vec4(vec3(1),1);';
  return lineEnd===end?source.slice(0,end)+newline+code+source.slice(end):source.slice(0,lineEnd)+code+newline+source.slice(lineEnd);
}
function setView(value:NamedView){
  requireActive();
  if(!Object.prototype.hasOwnProperty.call(viewDirections,value))throw new Error('Unsupported viewpoint');
  if(!ready)throw new Error('Capture reference before selecting a viewpoint');
  applyingNamedView=true;
  try{
  // A sphere's silhouette is tangent to the view cone. Fit the narrower FOV,
  // including portrait viewports, and leave a small margin around the capture.
  const verticalHalf=THREE.MathUtils.degToRad(camera.getEffectiveFOV())/2;
  const horizontalHalf=Math.atan(Math.tan(verticalHalf)*camera.aspect);
  const distance=sphere.radius*1.1/Math.sin(Math.min(verticalHalf,horizontalHalf));
  const direction=viewDirections[value];
  const up=Math.abs(direction.y)>.999?VIEW_UP_Z:VIEW_UP_Y;
  // OrbitControls caches its up-axis transform in the constructor.
  if(!camera.up.equals(up)){controls.dispose();camera.up.copy(up);controls=new OrbitControls(camera,renderer.domElement);controls.listenToKeyEvents(renderer.domElement);attachControlsChange();}
  camera.position.copy(sphere.center).addScaledVector(direction,distance);
  camera.near=Math.max(.01,sphere.radius*.001);camera.far=Math.max(10000,distance+sphere.radius*2);
  camera.updateProjectionMatrix();controls.target.copy(sphere.center);camera.lookAt(sphere.center);controls.update();
  namedView=value;viewSelect.value=value;userAdjustedView=false;updateViewWarning();
  }finally{applyingNamedView=false;invalidateProfileForView();}
}
attachControlsChange();
function addMask(material:THREE.MeshStandardMaterial,isProxy=false,repairMapInclude=false){
  const original=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=(shader,host)=>{original.call(material,shader,host);
    if(isProxy)opaqueHook(shader.fragmentShader);
    if(isProxy){shaderAudits.push(adaptImpostorShader(shader,repairMapInclude));metadataDirty=true;}
    const fragmentShader=injectMaskAfterOpaque(shader.fragmentShader);
    shader.uniforms.labMask=mask;shader.fragmentShader='uniform float labMask;\n'+fragmentShader;};
  material.customProgramCacheKey=()=>key+'/reference-mask/'+Number(repairMapInclude);material.needsUpdate=true;
}
async function digest(bytes:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');}
// Original plus owned GLB buffers total at most 128 MiB before decoding.
const MAX_TREE_PAIR_INPUT_BYTES=64*1024*1024;
function validateTreePairInputSize(nearBytes:number,midBytes:number){
  if(!Number.isSafeInteger(nearBytes)||nearBytes<0||!Number.isSafeInteger(midBytes)||midBytes<0)throw new Error('Reference GLB input sizes must be nonnegative safe integers.');
  if(nearBytes>MAX_TREE_PAIR_INPUT_BYTES||midBytes>MAX_TREE_PAIR_INPUT_BYTES-nearBytes)throw new Error(`Reference GLB pair exceeds the 64 MiB combined input limit (maximum ${MAX_TREE_PAIR_INPUT_BYTES} bytes). Choose a smaller pair and retry capture.`);
}
function validateAlphaClamp(value:number){
  if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1)throw new Error('Impostor reconstruction alphaClamp must be a finite number from 0 to 1.');
  return value;
}
async function load(near:ArrayBuffer,mid:ArrayBuffer,options:{grid?:number;textureSize?:number;mapIncludeFix?:boolean;alphaClamp?:number}={},uiPermit?:symbol){
  if(uiPreparationPermit!==undefined&&uiPermit!==uiPreparationPermit)throw new Error('Reference capture inputs are being prepared by the UI');
  const requireUiPreparationPermit=()=>{if(uiPermit!==undefined&&uiPreparationPermit!==uiPermit)throw new Error('Reference capture cancelled while leaving this page');};
  requireUiPreparationPermit();
  requireContext();
  if(disposed)throw new Error('Reference lab is disposed');
  if(attempted)throw new Error('Reload the one-capture research lab before another capture');
  if(captureInProgress)throw new Error('A reference capture is already in progress');
  try{validateTreePairInputSize(near.byteLength,mid.byteLength);}
  catch(error){status.textContent=String(error);captureFeedback.textContent=`Capture could not start: ${error instanceof Error?error.message:String(error)}`;throw error;}
  hidePerformanceReadout();clearSilhouetteComparison('Capture in progress. Compare silhouettes after capture completes.');silhouetteButton.disabled=true;captureInProgress=true;syncSilhouetteButton();viewSelect.disabled=true;reapplyViewButton.disabled=true;diagnosticsDownloadButton.disabled=true;loadButton.disabled=true;loadButton.textContent='Capturing…';captureFeedback.textContent='Capturing reference…';setCaptureInputsDisabled(true);
  try{
  const grid=options.grid??16,textureSize=options.textureSize??2048,requestedMapIncludeFix=options.mapIncludeFix,requestedAlphaClamp=options.alphaClamp;
  const alphaClamp=validateAlphaClamp(requestedAlphaClamp===undefined ? .4 : requestedAlphaClamp);
  if(requestedMapIncludeFix!==undefined&&typeof requestedMapIncludeFix!=='boolean')throw new Error('Invalid map-include repair option');
  const mapIncludeFix=requestedMapIncludeFix??false;
  if(![8,16,32].includes(grid)||![1024,2048,4096].includes(textureSize)||textureSize%grid)throw new Error('Unsupported bounded atlas settings');
  const captureNear=near.slice(0),captureMid=mid.slice(0);
  const [bundleSha256,nearHash,midHash]=await Promise.all([digest(new TextEncoder().encode(referenceSource).buffer),digest(captureNear),digest(captureMid)]),expectedBundle=referenceManifest.artifacts.find(a=>a.path==='impostor-reference.js')!;
  requireUiPreparationPermit();
  requireContext();
  if(bundleSha256!==expectedBundle.sha256)throw new Error('Pinned browser source hash mismatch');
  family=await loadTreeAssetFamily(captureNear,captureMid);
  requireUiPreparationPermit();
  requireContext();
  const staticGroup=(lod:number)=>{const group=new THREE.Group();for(const mesh of family!.lods[lod]){
    const material=mesh.material.clone();material.onBeforeCompile=()=>{};material.customProgramCacheKey=()=> 'atlas-static-source';
    group.add(new THREE.Mesh(mesh.geometry,material));
  }return group;};
  source=staticGroup(0);midSource=staticGroup(1);
  source.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(source);bounds.getBoundingSphere(sphere);
  const originals=new Map<THREE.Mesh,{material:THREE.Material|THREE.Material[];descriptor:PropertyDescriptor}>();
  source.traverse(object=>{const mesh=object as THREE.Mesh;if(mesh.isMesh)originals.set(mesh,{material:mesh.material,descriptor:Object.getOwnPropertyDescriptor(mesh,'material')!});});
  const originalMaterials=new Set([...originals.values()].flatMap(({material})=>Array.isArray(material)?material:[material]));
  const captureMaterials=new Set<THREE.Material>();
  const trackCaptureMaterials=(value:THREE.Material|THREE.Material[])=>{for(const material of Array.isArray(value)?value:[value])if(!originalMaterials.has(material))captureMaterials.add(material);};
  const saved={target:renderer.getRenderTarget(),face:renderer.getActiveCubeFace(),level:renderer.getActiveMipmapLevel(),ratio:renderer.getPixelRatio(),viewport:renderer.getViewport(new THREE.Vector4()),scissor:renderer.getScissor(new THREE.Vector4()),scissorTest:renderer.getScissorTest(),clear:renderer.getClearColor(new THREE.Color()),alpha:renderer.getClearAlpha()};
  const setTarget=renderer.setRenderTarget,start=performance.now(),gl=renderer.getContext();
  let captureFailed=false;
  try{
    renderer.setRenderTarget=(target,...args)=>{if(target&&target!==saved.target)captureTargets.add(target);return setTarget.call(renderer,target,...args);};
    requireContext();
    const existingError=gl.getError();
    if(existingError!==gl.NO_ERROR)throw new Error(`Reference capture cannot start with pre-existing GL error ${existingError}`);
    const maxTextureSize=gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,maxRenderbufferSize=gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    if(textureSize>maxTextureSize||textureSize>maxRenderbufferSize)throw new Error(`Reference atlas size ${textureSize} exceeds WebGL limits (texture ${maxTextureSize}, renderbuffer ${maxRenderbufferSize})`);
    for(const [object,{material,descriptor}] of originals){
      let attachedMaterial=material;
      // Upstream may restore an override before onBeforeRender ever sees it
      // (for example, a hidden mesh). Record ownership when it is attached.
      Object.defineProperty(object,'material',{configurable:true,enumerable:descriptor.enumerable,get:()=>attachedMaterial,set:(value:typeof material)=>{trackCaptureMaterials(value);attachedMaterial=value;}});
      object.onBeforeRender=(_r,_s,_c,_g,material)=>trackCaptureMaterials(material);
    }
    attempted=true;
    proxy=new OctahedralImpostor({target:source,renderer,baseType:THREE.MeshStandardMaterial,useHemiOctahedron:true,textureSize,spritesPerSide:grid,alphaClamp});
  }catch(error){captureFailed=true;throw error;
  }finally{
    let cleanupFailed=false,cleanupError:unknown;
    const restore=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    const restoreRenderer=(action:()=>void)=>restore(()=>{
      if(contextUnavailable())throw new Error('WebGL context lost during capture cleanup; reload required');
      action();
    });
    // Restore the interception itself before any renderer operation. Each
    // subsequent failure must still allow all CPU cleanup and disposals.
    restore(()=>{renderer.setRenderTarget=setTarget;});
    restoreRenderer(()=>renderer.setRenderTarget(saved.target,saved.face,saved.level));
    restoreRenderer(()=>renderer.setPixelRatio(saved.ratio));
    restoreRenderer(()=>renderer.setViewport(saved.viewport));
    restoreRenderer(()=>renderer.setScissor(saved.scissor));
    restoreRenderer(()=>renderer.setScissorTest(saved.scissorTest));
    restoreRenderer(()=>renderer.setClearColor(saved.clear));
    restoreRenderer(()=>renderer.setClearAlpha(saved.alpha));
    for(const [object,{material,descriptor}] of originals){
      restore(()=>{trackCaptureMaterials(object.material);});
      restore(()=>{Object.defineProperty(object,'material',descriptor);});
      restore(()=>{object.material=material;});
      restore(()=>{delete object.userData.ez_originalMaterial;});
      restore(()=>{object.onBeforeRender=()=>{};});
    }
    for(const material of captureMaterials)restore(()=>material.dispose());
    // Preserve the exact primary thrown value, even undefined/null. Cleanup
    // failure after a successful constructor must not publish a usable atlas.
    if(!captureFailed&&cleanupFailed)throw new Error(`Reference capture cleanup failed: ${cleanupError instanceof Error?cleanupError.message:String(cleanupError)}`,{cause:cleanupError});
  }
  requireContext();
  const captureError=gl.getError();
  if(captureError!==gl.NO_ERROR)throw new Error(`Reference capture GL error ${captureError}`);
  const captureWallMs=performance.now()-start;
  // Upstream billboard position/size lives in a shader uniform, outside its
  // unit-plane CPU bounds. Disable culling for this single-object comparison.
  proxy.frustumCulled=false;proxy.material.roughness=.9;proxy.material.metalness=0;
  for(const group of [source,midSource])for(const mesh of group.children)addMask((mesh as THREE.Mesh).material as THREE.MeshStandardMaterial);
  addMask(proxy.material,true,mapIncludeFix);
  // Use exactly the capture's own sphere for matched framing. The upstream
  // union-of-mesh-spheres differs from Box3.getBoundingSphere.
  const transform=(proxy.material as any).ezImpostorUniforms.impostorTransform.value as THREE.Matrix4;
  sphere.center.setFromMatrixPosition(transform);sphere.radius=new THREE.Vector3().setFromMatrixScale(transform).x/2;
  scene.add(source,midSource,proxy);setMode(mode);
  metadata={revision:referenceManifest.revision,bundleSha256,threeRevision:THREE.REVISION,mapIncludeFix,shaderAudits,inputHashes:{near:nearHash,mid:midHash},grid,textureSize,viewPixels:textureSize/grid,captureWallMs,captureTiming:'CPU submission and cleanup; no GPU completion fence',
    center:sphere.center.toArray(),radius:sphere.radius,sourceTriangles:family.lods[0].reduce((n,m)=>n+m.geometry.index!.count/3,0),proxyTriangles:2,
    midTriangles:family.lods[1].reduce((n,m)=>n+m.geometry.index!.count/3,0),atlasRGBA8MipEstimateBytes:atlasRGBA8MipEstimateBytes(textureSize),retainedCaptureTargets:captureTargets.size,
    sourceMaterials:family.lods[0].map(m=>({name:m.material.name,roughness:m.material.roughness,metalness:m.material.metalness,alphaTest:m.material.alphaTest})),proxyMaterial:{roughness:.9,metalness:0,alphaClamp},
    limitations:['Pinned upstream hemi-only reconstruction; optional audited live map-include repair','Below-centre views (including walking near taller trees) outside hemisphere support','Static 16m source, no Atlas wind or physical-height deformation','Proxy uses one roughness; source uses separate bark/leaf PBR','Source alphaTest thresholds leaf texture; proxy alphaClamp thresholds reconstructed coverage','No ground, shadows, species or game integration']};
  status.textContent=JSON.stringify(metadata,null,2);captureFeedback.textContent='Reference captured. Detailed diagnostics are available below.';resetPerformanceReadout();last=performance.now();excludeNextFrameInterval=true;ready=true;setView(namedView);viewSelect.disabled=false;captureInProgress=false;resetPerformanceReadout();syncSilhouetteButton();clearSilhouetteComparison('Capture ready. Compare full-mesh and impostor silhouettes from the current direction.');reapplyViewButton.disabled=false;loadButton.disabled=true;loadButton.textContent='Captured · reload to reset';setCaptureInputsDisabled(true);diagnosticsDownloadButton.disabled=false;
  // Publish only after all capture setup and the returned snapshot succeed.
  const result=metadataSnapshot();showCapturedAtlasSummary();return result;
  }catch(error){
    capturedAtlasSummary.hidden=true;
    const staleUiPreparation=uiPermit!==undefined&&uiPreparationPermit!==uiPermit;
    try{
      if(!attempted){
        for(const group of [source,midSource])for(const object of group?.children??[]){
          const material=(object as THREE.Mesh).material;
          if(Array.isArray(material))for(const item of material)item.dispose();else material.dispose();
        }
        family?.dispose();source=undefined;midSource=undefined;family=undefined;
      }
    }finally{
      captureInProgress=false;
    }
    if(attempted&&!disposed){try{dispose();}catch{/* Preserve the capture failure. */}}
    if(!staleUiPreparation&&!attempted&&!disposed){setCaptureInputsDisabled(false);loadButton.disabled=false;loadButton.textContent='Capture reference';if(!contextReloadRequired){clearSilhouetteComparison('Capture did not complete. Retry capture; silhouette comparison requires a successful capture.');syncSilhouetteButton();}}
    if(!staleUiPreparation){const detail=error instanceof Error?error.message:String(error);if(contextReloadRequired)announceContextReload();else captureFeedback.textContent=attempted||disposed?'Capture failed. Reload this page before another capture.':`Capture could not start: ${detail}`;}
    throw error;
  }
}
function probe(representation:typeof mode,direction:number[],pixels=128,supersample=1,silhouette=true,distanceRadii=30){
  requireActive();
  if(!ready||!source||!proxy)throw new Error('Not loaded');
  if((representation!=='mesh'&&representation!=='mid'&&representation!=='impostor')||direction.length!==3||!Number.isFinite(direction[0])||!Number.isFinite(direction[1])||!Number.isFinite(direction[2])||!PROBE_PIXEL_SIZES.includes(pixels)||!PROBE_SUPERSAMPLES.includes(supersample)||!PROBE_DISTANCES.includes(distanceRadii))throw new Error('Invalid probe');
  const toward=new THREE.Vector3().fromArray(direction),directionLengthSq=toward.lengthSq();if(!Number.isFinite(directionLengthSq))throw new Error('Invalid probe direction');if(directionLengthSq<1e-12)throw new Error('Zero direction');toward.normalize();
  const distance=sphere.radius*distanceRadii,view=new THREE.PerspectiveCamera(2*Math.atan(sphere.radius*1.05/distance)*180/Math.PI,1,.1,distance+sphere.radius*2);
  view.position.copy(sphere.center).addScaledVector(toward,distance);view.up.copy(Math.abs(toward.y)>.999?VIEW_UP_Z:VIEW_UP_Y);view.lookAt(sphere.center);view.updateMatrixWorld(true);
  const size=pixels*supersample,target=new THREE.WebGLRenderTarget(size,size,{depthBuffer:true});
  const saved={target:renderer.getRenderTarget(),face:renderer.getActiveCubeFace(),level:renderer.getActiveMipmapLevel(),viewport:renderer.getViewport(new THREE.Vector4()),scissor:renderer.getScissor(new THREE.Vector4()),scissorTest:renderer.getScissorTest(),background:scene.background,mask:mask.value,mode,clear:renderer.getClearColor(new THREE.Color()),alpha:renderer.getClearAlpha()};
  const data=new Uint8Array(size*size*4);
  let probeFailed=false;
  try{
    setMode(representation);scene.background=null;renderer.setClearColor(0,0);mask.value=Number(silhouette);renderer.setRenderTarget(target);renderer.clear();renderer.render(scene,view);renderer.readRenderTargetPixels(target,0,0,size,size,data);
    const gl=renderer.getContext(),error=gl.getError();if(error!==gl.NO_ERROR)throw new Error(`Probe GL error ${error}`);
    if(gl.isContextLost())throw new Error('Probe WebGL context lost');
    if(supersample===1)return Array.from(data);
    const sampleCount=supersample*supersample;
    const reduced=new Float32Array(pixels*pixels*4);
    const destinationColumn=new Int32Array(size);for(let x=0;x<size;x++)destinationColumn[x]=Math.floor(x/supersample);
    for(let y=0;y<size;y++){
      const row=Math.floor(y/supersample)*pixels,sourceRow=y*size;
      for(let x=0;x<size;x++){
        const p=(sourceRow+x)*4,q=(row+destinationColumn[x]!)*4;
        for(let c=0;c<4;c++)reduced[q+c]+=data[p+c]/sampleCount;
      }
    }
    return Array.from(reduced);
  }catch(error){probeFailed=true;throw error;}
  finally{
    let restorationFailed=false,restorationError:unknown;
    const restore=(action:()=>void)=>{try{action();}catch(error){if(!restorationFailed){restorationFailed=true;restorationError=error;}}};
    const restoreRenderer=(action:()=>void)=>restore(()=>{
      if(contextUnavailable())throw new Error('WebGL context lost during probe restoration; reload required');
      action();
    });
    try{
      // CPU state must recover even after context loss. Do not call setMode:
      // its lifecycle guard would prevent restoring visibility and the select.
      const modeChanged=mode!==saved.mode;
      restore(()=>{scene.background=saved.background;});
      restore(()=>{mask.value=saved.mask;});
      restore(()=>{mode=saved.mode;});
      restore(()=>{if(source)source.visible=saved.mode==='mesh';});
      restore(()=>{if(midSource)midSource.visible=saved.mode==='mid';});
      restore(()=>{if(proxy)proxy.visible=saved.mode==='impostor';});
      restore(()=>{modeSelect.value=saved.mode;});
      // One failed renderer operation must not skip the remaining restorations.
      restoreRenderer(()=>renderer.setRenderTarget(saved.target,saved.face,saved.level));
      restoreRenderer(()=>renderer.setViewport(saved.viewport));
      restoreRenderer(()=>renderer.setScissor(saved.scissor));
      restoreRenderer(()=>renderer.setScissorTest(saved.scissorTest));
      restoreRenderer(()=>renderer.setClearColor(saved.clear,saved.alpha));
      if(modeChanged)restore(()=>{if(!disposed&&!contextUnavailable())resetPerformanceReadout();});
    }finally{
      try{restore(()=>target.dispose());}
      finally{last=performance.now();excludeNextFrameInterval=true;}
    }
    // Preserve a failed render/readback as the primary error. A successful
    // readback is not usable if restoring the live preview failed afterward.
    if(!probeFailed&&restorationFailed)throw new Error(`Probe restoration failed: ${restorationError instanceof Error?restorationError.message:String(restorationError)}`);
  }
}
function compareSilhouettes(){
  if(!ready||captureInProgress||disposed||silhouetteBusy||contextUnavailable())return;
  clearSilhouetteComparison('Comparing centered perspective silhouettes…');silhouetteBusy=true;syncSilhouetteButton();
  try{
    const cameraSignature=profileCameraState(),comparisonSignature=silhouetteComparisonState();
    const targetRepresentation=silhouetteTargetSelect.value;
    if(targetRepresentation!=='mid'&&targetRepresentation!=='impostor')throw new Error('Unsupported silhouette target representation');
    const pixels=Number(silhouettePixelsSelect.value),supersample=Number(silhouetteSamplingSelect.value);
    if(!PROBE_PIXEL_SIZES.includes(pixels)||![1,2].includes(supersample))throw new Error('Unsupported silhouette sampling settings');
    const direction=camera.position.clone().sub(sphere.center),lengthSq=direction.lengthSq();
    if(!Number.isFinite(lengthSq)||lengthSq<1e-12)throw new Error('Camera direction from capture center must be finite and nonzero');
    direction.normalize();const toward=direction.toArray(),distanceRadii=30;
    const belowCentre=camera.position.y<sphere.center.y-sphere.radius*1e-6;
    const baseline=probe('mesh',toward,pixels,supersample,true,distanceRadii),target=probe(targetRepresentation,toward,pixels,supersample,true,distanceRadii);
    if(baseline.length!==pixels*pixels*4||target.length!==baseline.length)throw new Error('Unexpected silhouette readback length');
    if(baseline.some(value=>!Number.isFinite(value))||target.some(value=>!Number.isFinite(value)))throw new Error('Non-finite silhouette readback');
    let baselineCoverage=0,targetCoverage=0,disagreement=0,alphaIntersection=0,alphaUnion=0;
    let baselineWeightedX=0,baselineWeightedY=0,targetWeightedX=0,targetWeightedY=0;
    for(let i=3;i<baseline.length;i+=4){
      const baselineAlpha=baseline[i]!/255,targetAlpha=target[i]!/255;
      baselineCoverage+=baselineAlpha;targetCoverage+=targetAlpha;disagreement+=Math.abs(baseline[i]!-target[i]!)/255;
      alphaIntersection+=Math.min(baselineAlpha,targetAlpha);alphaUnion+=Math.max(baselineAlpha,targetAlpha);
      const pixel=(i-3)/4,x=(pixel%pixels+.5)/pixels,y=(Math.floor(pixel/pixels)+.5)/pixels;
      baselineWeightedX+=baselineAlpha*x;baselineWeightedY+=baselineAlpha*y;
      targetWeightedX+=targetAlpha*x;targetWeightedY+=targetAlpha*y;
    }
    const imagePixels=pixels*pixels;
    const baselineAlphaWeightedCentroidNormalized=baselineCoverage>0?{x:baselineWeightedX/baselineCoverage,y:baselineWeightedY/baselineCoverage}:null;
    const targetAlphaWeightedCentroidNormalized=targetCoverage>0?{x:targetWeightedX/targetCoverage,y:targetWeightedY/targetCoverage}:null;
    const targetMinusBaselineCentroidNormalized=baselineAlphaWeightedCentroidNormalized&&targetAlphaWeightedCentroidNormalized?{x:targetAlphaWeightedCentroidNormalized.x-baselineAlphaWeightedCentroidNormalized.x,y:targetAlphaWeightedCentroidNormalized.y-baselineAlphaWeightedCentroidNormalized.y}:null;
    const unsupportedHemisphere=belowCentre&&targetRepresentation==='impostor';
    const comparison={
      diagnostic:'Centered perspective synthetic silhouette comparison; alpha-weighted image shares and silhouette overlap, not physical or canopy coverage. No pass/fail result.',
      baselineRepresentation:'mesh',targetRepresentation,
      directionFromCaptureCenterToCamera:toward,baseResolution:[pixels,pixels],supersample,renderResolution:[pixels*supersample,pixels*supersample],distanceRadii,silhouette:true,
      baselineCoveredFraction:baselineCoverage/imagePixels,targetCoveredFraction:targetCoverage/imagePixels,meanAbsoluteAlphaDisagreement:disagreement/imagePixels,
      alphaWeightedIntersectionOverUnion:alphaUnion>0?alphaIntersection/alphaUnion:null,
      alphaWeightedIntersectionOverUnionStatus:alphaUnion>0?'available':'unavailable-empty-union',
      alphaWeightedIntersectionOverUnionReason:alphaUnion>0?null:'Both silhouettes have zero alpha at every output pixel; the alpha-weighted union is empty.',
      baselineAlphaWeightedCentroidNormalized,targetAlphaWeightedCentroidNormalized,targetMinusBaselineCentroidNormalized,
      centroidMeaning:'Alpha-weighted image centroids use reduced output pixel centers normalized by image width and height, bottom-left origin, +X right and +Y up. Each centroid is null when its alpha sum is zero; target-minus-baseline displacement is null when either endpoint has zero alpha. Diagnostic image-space displacement, not physical movement or a pass/fail assessment.',
      hemisphereWarning:unsupportedHemisphere?'Below-centre view: outside the pinned Three.ez upper-hemisphere support. Impostor appearance is diagnostic only.':null,
    };
    if(comparisonSignature!==silhouetteComparisonState())throw new Error('Preview camera, target or sampling settings changed during comparison');
    silhouetteReportJson=JSON.stringify({schemaVersion:2,reportType:'tree-impostor-reference-paired-silhouette',comparison,metadata:metadataSnapshot(),profileCameraState:cameraSignature},null,2)+'\n';
    silhouetteReportSignature=comparisonSignature;
    silhouetteResult.textContent=JSON.stringify(comparison,null,2);
    silhouetteResult.hidden=false;
    const targetLabel=comparison.targetRepresentation==='mid'?'Middle mesh':'Three.ez impostor';
    silhouetteSummaryCaption.textContent=`Full mesh baseline and ${targetLabel} target`;
    silhouetteBaselineFraction.textContent=formatSilhouetteFraction(comparison.baselineCoveredFraction);
    silhouetteTargetFraction.textContent=formatSilhouetteFraction(comparison.targetCoveredFraction);
    silhouetteFractionDifference.textContent=formatSilhouetteFractionDifference(comparison.baselineCoveredFraction,comparison.targetCoveredFraction);
    silhouetteAlphaDisagreement.textContent=formatSilhouetteFraction(comparison.meanAbsoluteAlphaDisagreement);
    silhouetteAlphaWeightedIou.textContent=comparison.alphaWeightedIntersectionOverUnionStatus==='unavailable-empty-union'?'Unavailable (empty union)':formatSilhouetteFraction(comparison.alphaWeightedIntersectionOverUnion);
    silhouetteBaselineCentroid.textContent=formatSilhouetteCentroid(comparison.baselineAlphaWeightedCentroidNormalized);
    silhouetteTargetCentroid.textContent=formatSilhouetteCentroid(comparison.targetAlphaWeightedCentroidNormalized);
    silhouetteCentroidDisplacement.textContent=formatSilhouetteCentroid(comparison.targetMinusBaselineCentroidNormalized,true);
    silhouetteOutputGrid.textContent=formatSilhouetteGrid(comparison.baseResolution);
    silhouetteRenderGrid.textContent=formatSilhouetteGrid(comparison.renderResolution);
    silhouetteSampling.textContent=formatSilhouetteSampling(comparison.supersample);
    silhouetteSummary.hidden=false;
    silhouetteStatus.textContent=`Comparison complete: Full mesh baseline and ${targetLabel} target.${unsupportedHemisphere?' Below-centre direction is outside the impostor’s supported hemisphere; see the warning in the result.':''}`;
    showSilhouetteDifference(baseline,target,pixels,targetLabel,comparison.hemisphereWarning);
    showSilhouetteEndpointAlpha(baseline,target,pixels,targetLabel,comparison.hemisphereWarning,comparisonSignature);
  }catch(error){clearSilhouetteComparison(`Silhouette comparison unavailable: ${error instanceof Error?error.message:String(error)}`);}
  finally{
    silhouetteBusy=false;syncSilhouetteButton();updateViewWarning();
    if(!disposed&&!contextUnavailable()){resetPerformanceReadout();last=performance.now();}
  }
}
function downloadSilhouetteReport(){
  if(!ready||captureInProgress||disposed||silhouetteBusy||contextUnavailable()||silhouetteReportJson===undefined||silhouetteReportSignature===undefined)return;
  if(silhouetteReportSignature!==silhouetteComparisonState()){clearSilhouetteComparison('View, target or sampling settings changed. Run the silhouette comparison again before downloading.');syncSilhouetteButton();return;}
  const json=silhouetteReportJson,signature=silhouetteReportSignature;
  const current=()=>ready&&!captureInProgress&&!disposed&&!silhouetteBusy&&!contextUnavailable()&&silhouetteReportJson===json&&silhouetteComparisonState()===signature;
  let url:string|undefined,link:HTMLAnchorElement|undefined,cleanupTimer:number|undefined;
  const cleanup=()=>{
    const timer=cleanupTimer,downloadUrl=url,downloadLink=link;
    cleanupTimer=undefined;url=undefined;link=undefined;
    let cleanupFailed=false,cleanupError:unknown;
    const attempt=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    attempt(()=>{if(timer!==undefined)window.clearTimeout(timer);});
    attempt(()=>downloadLink?.remove());
    attempt(()=>{if(downloadUrl!==undefined)URL.revokeObjectURL(downloadUrl);});
    attempt(()=>pendingDiagnosticDownloads.delete(cleanup));
    if(cleanupFailed)throw cleanupError;
  };
  pendingDiagnosticDownloads.add(cleanup);
  try{
    if(!current())return;
    silhouetteStatus.textContent='Preparing silhouette report JSON download…';
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    if(!current())return;
    link=document.createElement('a');link.href=url;link.download='tree-impostor-reference-silhouette-report.json';link.hidden=true;document.body.append(link);
    if(!current())return;
    link.click();
    if(!current())return;
    cleanupTimer=window.setTimeout(cleanup,1000);
    if(current())silhouetteStatus.textContent='Silhouette report JSON download requested.';
  }catch(error){if(current())silhouetteStatus.textContent=`Could not download silhouette report: ${error instanceof Error?error.message:String(error)}`;}
  finally{
    if(cleanupTimer===undefined)cleanup();
    else{try{link?.remove();}catch{/* The grace timer still owns full resource cleanup. */}}
  }
}
function dispose(){
  if(disposed)return;
  if(captureInProgress)throw new Error('Wait for the reference capture to finish before disposing the lab');
  clearSilhouetteComparison('Silhouette comparison unavailable: lab disposed.');silhouetteButton.disabled=true;silhouetteTargetSelect.disabled=true;silhouettePixelsSelect.disabled=true;silhouetteSamplingSelect.disabled=true;
  diagnosticsDownloadButton.disabled=true;cancelDiagnosticDownloads();releasePendingSignedDifferenceDownloads();
  disposed=true;ready=false;unavailablePerformanceReadout('lab disposed; reload for another capture.');loadButton.disabled=true;loadButton.textContent='Reload for another capture';setCaptureInputsDisabled(true);viewSelect.disabled=true;reapplyViewButton.disabled=true;modeSelect.disabled=true;updateViewWarning();renderer.domElement.removeEventListener('keydown',onPreviewKeyDownCapture,true);renderer.domElement.removeEventListener('keydown',onPreviewKeyDown);controls.dispose();renderer.setAnimationLoop(null);profile.setEnabled(false);for(const target of captureTargets)target.dispose();for(const group of [source,midSource])for(const mesh of group?.children??[]){((mesh as THREE.Mesh).material as THREE.Material).dispose();}proxy?.geometry.dispose();proxy?.material.dispose();family?.dispose();renderer.dispose();
}
loadButton.onclick=async()=>{
  if(uiPreparationPermit!==undefined||loadButton.disabled||disposed||contextUnavailable())return;
  const permit=Symbol('tree-impostor-reference-ui-load');uiPreparationPermit=permit;syncPerformanceHistoryButton();
  try{
    const near=nearInput.files?.[0],mid=midInput.files?.[0];
    if(!near||!mid)throw new Error('Select both GLBs');
    validateTreePairInputSize(near.size,mid.size);
    const mapIncludeFix=fixInput.checked,textureSize=Number(captureTextureSizeSelect.value),grid=Number(captureGridSelect.value);
    const alphaClamp=validateAlphaClamp(alphaClampInput.valueAsNumber);
    if(![1024,2048,4096].includes(textureSize))throw new Error('Choose a supported capture atlas resolution');
    if(![8,16,32].includes(grid))throw new Error('Choose a supported capture grid');
    hidePerformanceReadout();clearSilhouetteComparison('Reading capture inputs…');silhouetteButton.disabled=true;
    diagnosticsDownloadButton.disabled=true;loadButton.disabled=true;loadButton.textContent='Capturing…';setCaptureInputsDisabled(true);
    status.textContent='Capturing…';
    const [nearBuffer,midBuffer]=await Promise.all([near.arrayBuffer(),mid.arrayBuffer()]);
    if(uiPreparationPermit!==permit)return;
    if(disposed||contextUnavailable())return;
    await load(nearBuffer,midBuffer,{mapIncludeFix,textureSize,grid,alphaClamp},permit);
    if(disposed||contextUnavailable())return;
    loadButton.textContent='Captured · reload to reset';
  }catch(error){
    if(disposed||uiPreparationPermit!==permit||contextUnavailable())return;
    status.textContent=String(error);
    const detail=error instanceof Error?error.message:String(error);
    captureFeedback.textContent=attempted||disposed?'Capture failed. Reload this page before another capture.':`Could not capture reference: ${detail}`;
    if(attempted||disposed){loadButton.disabled=true;loadButton.textContent='Reload for another capture';setCaptureInputsDisabled(true);}
    else{loadButton.disabled=false;loadButton.textContent='Capture reference';setCaptureInputsDisabled(false);clearSilhouetteComparison('Capture did not complete. Retry capture; silhouette comparison requires a successful capture.');syncSilhouetteButton();}
  }finally{if(uiPreparationPermit===permit)uiPreparationPermit=undefined;syncPerformanceHistoryButton();}
};
function canDownloadDiagnostics(){return !disposed&&!captureInProgress&&ready&&!contextUnavailable();}
diagnosticsDownloadButton.onclick=()=>{
  if(diagnosticsDownloadButton.disabled||!canDownloadDiagnostics())return;
  captureFeedback.textContent='Preparing capture diagnostics JSON download…';
  let url:string|undefined,link:HTMLAnchorElement|undefined,cleanupTimer:number|undefined;
  const cleanup=()=>{
    const timer=cleanupTimer,downloadUrl=url,downloadLink=link;
    cleanupTimer=undefined;url=undefined;link=undefined;
    let cleanupFailed=false,cleanupError:unknown;
    const attempt=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
    attempt(()=>{if(timer!==undefined)window.clearTimeout(timer);});
    attempt(()=>downloadLink?.remove());
    attempt(()=>{if(downloadUrl!==undefined)URL.revokeObjectURL(downloadUrl);});
    attempt(()=>pendingDiagnosticDownloads.delete(cleanup));
    if(cleanupFailed)throw cleanupError;
  };
  pendingDiagnosticDownloads.add(cleanup);
  try{
    // Snapshot at click time: later proxy compilation can append audits. An
    // empty shaderAudits array stays empty; it does not establish shader success.
    const report=structuredClone({schemaVersion:1,reportType:'tree-impostor-reference-capture-diagnostics',metadata});
    const json=JSON.stringify(report,null,2)+'\n';
    if(!canDownloadDiagnostics())return;
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    if(!canDownloadDiagnostics())return;
    link=document.createElement('a');link.href=url;link.download='tree-impostor-reference-capture-diagnostics.json';link.hidden=true;document.body.append(link);
    if(!canDownloadDiagnostics())return;
    link.click();
    if(!canDownloadDiagnostics())return;
    // Give the browser time to consume the Blob; terminal lifecycle events
    // cancel this timer and revoke the URL immediately.
    cleanupTimer=window.setTimeout(cleanup,1000);
    if(canDownloadDiagnostics())captureFeedback.textContent='Capture diagnostics JSON download requested.';
  }catch(error){
    if(!disposed&&!contextUnavailable())captureFeedback.textContent=`Could not download capture diagnostics: ${error instanceof Error?error.message:String(error)}`;
  }finally{
    if(cleanupTimer===undefined)cleanup();
    else{try{link?.remove();}catch{/* The grace timer still owns full resource cleanup. */}}
  }
};
modeSelect.onchange=e=>setMode((e.target as HTMLSelectElement).value as typeof mode);
viewSelect.onchange=()=>setView(viewSelect.value as NamedView);
function onSilhouetteSamplingChange(){clearSilhouetteComparison('Sampling settings changed. Run the silhouette comparison again.');syncSilhouetteButton();}
silhouetteTargetSelect.onchange=()=>{clearSilhouetteComparison('Target representation changed. Run the silhouette comparison again.');syncSilhouetteButton();};
silhouettePixelsSelect.onchange=onSilhouetteSamplingChange;silhouetteSamplingSelect.onchange=onSilhouetteSamplingChange;
silhouetteButton.onclick=compareSilhouettes;
silhouetteDownloadButton.onclick=downloadSilhouetteReport;
signedDifferenceDownloadButton.onclick=downloadSignedDifference;
reapplyViewButton.onclick=()=>{if(!ready||captureInProgress||disposed||contextUnavailable())return;setView(viewSelect.value as NamedView);};
function resize(){
  if(disposed||contextUnavailable())return;
  const width=Math.max(1,innerWidth),height=Math.max(1,innerHeight),oldWidth=renderer.domElement.width,oldHeight=renderer.domElement.height,oldAspect=camera.aspect;
  renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();
  const framebufferChanged=renderer.domElement.width!==oldWidth||renderer.domElement.height!==oldHeight;
  if(framebufferChanged)resetPerformanceReadout();
  invalidateProfileForView();
  if(ready&&!userAdjustedView&&(framebufferChanged||camera.aspect!==oldAspect))setView(namedView);
}addEventListener('resize',resize);resize();
renderer.setAnimationLoop(()=>{
  if(disposed||contextUnavailable())return;
  const now=performance.now();
  if(document.hidden){last=now;return;}
  if(!ready||captureInProgress){last=now;return;}
  try{
    if(silhouetteReportSignature!==undefined&&silhouetteReportSignature!==silhouetteComparisonState())clearSilhouetteComparison('View, target or sampling settings changed. Run the silhouette comparison again.');
    profile.beginFrame(excludeNextFrameInterval?Number.NaN:now-last);last=now;
    profile.pass('tree-reference',()=>renderer.render(scene,camera));
    profile.endFrame(renderer.info.render.calls,renderer.info.render.triangles);
    if(disposed||contextUnavailable())return;
    excludeNextFrameInterval=false;previewFrameRetryPending=false;syncPerformanceHistoryButton();
    updatePerformanceReadout(now);
    if(metadataDirty&&ready&&!captureInProgress&&!disposed){metadata.shaderAudits=shaderAudits;status.textContent=JSON.stringify(metadata,null,2);metadataDirty=false;}
  }catch{
    if(disposed||contextUnavailable())return;
    profile.clear();last=performance.now();excludeNextFrameInterval=true;
    if(!previewFrameRetryPending){previewFrameRetryPending=true;retryPerformanceReadout();}
  }
});
Object.assign(window,{__impostorReferenceLab:{load,setMode,setView,probe,dispose,renderer,scene,camera,get controls(){return controls;},profile,sun,get metadata(){return metadataSnapshot();},get ready(){return ready;},get source(){return source;},get midSource(){return midSource;},get proxy(){return proxy;}}});
