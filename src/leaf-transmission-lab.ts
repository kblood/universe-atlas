import * as THREE from 'three';
import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {installLeafTransmission} from './tree-leaf-transmission.ts';

// Synthetic calibration, deliberately separate from the tree art/coverage lab.
// Read a float linear target before tone mapping or sRGB encoding.
export type LeafProbe={
  adapter?:boolean;factor?:number;tint?:[number,number,number];
  light?:'directional'|'point'|'spot'|'area'|'hemi'|'ambient'|'probe'|'environment';
  backLight?:boolean;backView?:boolean;angle?:number;normalMap?:boolean;
  shadows?:boolean;blocker?:boolean;specular?:number;castShadow?:boolean;
  baseColor?:[number,number,number];cameraX?:number;
  shadowNormalBias?:number;shadowBias?:number;roughness?:number;normalScale?:number;
};
function supportsFixtureShadows(light:NonNullable<LeafProbe['light']>){return light==='directional'||light==='point'||light==='spot';}
function supportsSpecularIsolation(light:NonNullable<LeafProbe['light']>){return light==='directional'||light==='point'||light==='spot'||light==='area'||light==='environment';}
RectAreaLightUniformsLib.init();
const comparisonStatus=document.querySelector<HTMLElement>('#comparison-status')!;
const report=document.querySelector<HTMLElement>('#report')!;
const comparisonSummary=document.querySelector<HTMLElement>('#comparison-summary')!;
const comparisonSummaryBody=document.querySelector<HTMLTableSectionElement>('#comparison-summary-body')!;
const comparisonSummaryCaption=document.querySelector<HTMLTableCaptionElement>('#comparison-summary-caption')!;
const comparisonSummaryColumn=document.querySelector<HTMLTableCellElement>('#comparison-summary-column')!;
const comparisonSummaryRgbColumns=comparisonSummary.querySelectorAll<HTMLTableCellElement>('thead th:nth-child(n+3)');
const comparisonSummaryHelp=document.querySelector<HTMLElement>('#comparison-summary-help')!;
const comparisonSamplingContext=document.querySelector<HTMLElement>('#comparison-sampling-context')!;
const downloadReportButton=document.querySelector<HTMLButtonElement>('#download-report')!;
const downloadStatus=document.querySelector<HTMLElement>('#download-status')!;
const copyFixtureLinkButton=document.querySelector<HTMLButtonElement>('#copy-fixture-link')!;
const fixtureLinkStatus=document.querySelector<HTMLElement>('#fixture-link-status')!;
const fixtureLinkFallback=document.querySelector<HTMLElement>('#fixture-link-fallback')!;
const fixtureLinkInput=document.querySelector<HTMLInputElement>('#fixture-link')!;
const pendingReportDownloadCleanups=new Set<()=>void>();
function releaseReportDownloads(){
  for(const cleanup of pendingReportDownloadCleanups){
    try{cleanup();}catch{/* Continue releasing the other download requests. */}
  }
}
window.addEventListener('pagehide',releaseReportDownloads);
let latestReport:string|null=null;
let contextReloadRequired=false;
const contextReloadMessage='WebGL context lost. Reload this page to rebuild the calibration environment before measuring again.';
type ComparisonSummaryRow={status:string;signedRgbDelta:number[]|null};
type ComparisonSummary={kind:'factor';light:NonNullable<LeafProbe['light']>;baseline:{status:string;adapterOff:readonly number[]|null};rows:readonly (ComparisonSummaryRow&{factor:number;adapterOn:readonly number[]|null})[]}|{kind:'rotation';light:NonNullable<LeafProbe['light']>;rows:readonly (ComparisonSummaryRow&{angleDegrees:number;adapterOff:readonly number[]|null;adapterOn:readonly number[]|null})[]}|{kind:'paired';light:NonNullable<LeafProbe['light']>;adapterOff:readonly number[]|null;adapterOn:readonly number[]|null;rows:readonly [ComparisonSummaryRow]}|{kind:'faces';light:NonNullable<LeafProbe['light']>;interpretation:string;frontFace:readonly number[]|null;backFace:readonly number[]|null;rows:readonly [ComparisonSummaryRow]}|{kind:'single';mode:LightingMode;light:NonNullable<LeafProbe['light']>;center:readonly number[];fixtureContext:string}|{kind:'specular';light:NonNullable<LeafProbe['light']>;rows:readonly {label:string;status:string;readback:{center:readonly number[];valid:boolean}|null}[]};
function comparisonFixture(light:NonNullable<LeafProbe['light']>){
  const labels={directional:'Directional',point:'Point',spot:'Spot',area:'Rectangular area',environment:'Generated environment',ambient:'Uniform ambient',hemi:'Blue/orange hemisphere',probe:'Fixed SH LightProbe'};
  const context=light==='hemi'?'The blue hemisphere axis stays at −Z, with orange opposite.':light==='ambient'?'Uniform ambient illumination stays fixed.':light==='probe'?'The SH LightProbe coefficients stay fixed.':light==='environment'?'The generated environment stays fixed.':'The direct light stays behind the leaf.';
  return {label:labels[light],context};
}
function clearComparisonSummary(){
  comparisonSummary.hidden=true;comparisonSummaryBody.replaceChildren();comparisonSamplingContext.textContent='';
}
function measurementContext(){return{renderTarget:{width:target.width,height:target.height,type:'FloatType',format:'RGBA'},centerSamplingWindow:{minInclusive:[120,120],maxInclusive:[135,135],width:16,height:16},meaning:'Mean center RGB from a synthetic calibration fixture in linear-light Linear-sRGB float values, with no tone mapping or sRGB output encoding. Not physical transmittance or a pass/fail measurement.'};}
function detachedSummaryEndpoint(result:{finite:boolean;glError:number;center:readonly number[]}|null,lifecycleError:string|null):number[]|null{
  const center=result?.center;
  return !lifecycleError&&result?.finite===true&&result.glError===0&&Array.isArray(center)&&center.length===3&&[0,1,2].every(index=>Number.isFinite(center[index]))?[...center]:null;
}
function showComparisonSummary(summary:ComparisonSummary,context=measurementContext()){
  const window=context.centerSamplingWindow;
  comparisonSamplingContext.textContent=`Sampling procedure: ${context.renderTarget.width} × ${context.renderTarget.height} target pixels; ${window.width} × ${window.height} center window (${window.width*window.height} samples), inclusive bounds (${window.minInclusive.join(', ')}) to (${window.maxInclusive.join(', ')}). This describes sampling, not completion of every row or whole-leaf coverage.`;
  comparisonSummaryRgbColumns.forEach((column,index)=>{column.textContent=`${summary.kind==='single'||summary.kind==='specular'||summary.kind==='paired'||summary.kind==='faces'||summary.kind==='rotation'||summary.kind==='factor'?'':'Δ'}${'RGB'[index]}`;});
  if(summary.kind==='specular'){
    comparisonSummaryCaption.textContent=`Black-base specular isolation · ${summary.light} fixture · synthetic linear-light center RGB`;
    comparisonSummaryColumn.textContent='Adapter / factor';
    comparisonSummaryHelp.textContent='Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. R, G and B are detached mean center RGB readbacks, not differences. Off / 0 versus on / 0 isolates the adapter setting; on / 0 versus on / 1 varies transmission independently. Unavailable means no valid readback completed. These synthetic values are not physical transmittance or a pass/fail result. Details and any separate view restoration error remain in the report below.';
    for(const row of summary.rows){
      const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=row.label;tr.append(label);
      const status=document.createElement('td');status.textContent=row.status;tr.append(status);
      for(let channel=0;channel<3;channel++){
        const cell=document.createElement('td'),value=row.readback?.center[channel];
        cell.textContent=row.readback?.valid&&typeof value==='number'?(Object.is(value,-0)?'-0':String(value)):'Unavailable';tr.append(cell);
      }
      comparisonSummaryBody.append(tr);
    }
    comparisonSummary.hidden=false;return;
  }
  if(summary.kind==='single'){
    const modeLabel=summary.mode==='baseline'?'Baseline (adapter off)':summary.mode==='back'?'Back':'Front';
    const fixtureLabel=summary.light==='directional'?'Directional':summary.light==='point'?'Point':summary.light==='spot'?'Spot':summary.light==='area'?'Rectangular area':summary.light==='hemi'?'Blue/orange hemisphere':summary.light==='ambient'?'Uniform ambient':summary.light==='probe'?'Fixed SH LightProbe':'Generated environment';
    comparisonSummaryCaption.textContent=`${modeLabel} mode · ${fixtureLabel} fixture · synthetic linear-light center RGB`;
    comparisonSummaryColumn.textContent='Lighting mode';
    comparisonSummaryHelp.textContent=`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. Mode: ${modeLabel}; fixture: ${fixtureLabel}. R, G and B are mean center linear-light RGB values, not differences. ${summary.fixtureContext} These synthetic values are not physical transmittance or a pass/fail result. Details remain in the report below.`;
    const row=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=modeLabel;row.append(label);
    const status=document.createElement('td');status.textContent='complete';row.append(status);
    for(const value of summary.center){const cell=document.createElement('td');cell.textContent=Object.is(value,-0)?'-0':String(value);row.append(cell);}
    comparisonSummaryBody.append(row);comparisonSummary.hidden=false;
    return;
  }
  if(summary.kind==='rotation'){
    const fixture=comparisonFixture(summary.light);
    comparisonSummaryCaption.textContent=`Leaf rotation comparison · ${fixture.label} fixture · synthetic linear-light center RGB`;
    comparisonSummaryColumn.textContent='Rotation / adapter setting / difference';
    comparisonSummaryHelp.textContent=`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. ${fixture.context} At each rotation, Adapter off and Adapter on show detached absolute mean center R, G and B readbacks when that endpoint is lifecycle-valid and finite. On minus off requires both valid endpoints and three finite differences. An unavailable endpoint or difference is shown independently; earlier completed pairs remain available if a later pair fails. These synthetic linear-light values are not physical transmittance, a linearity test or pass/fail. Leaf rotations are not calibrated physical incidence angles. Row details and any separate view restoration error remain in the report below.`;
    for(const row of summary.rows){
      const angleLabel=`${row.angleDegrees>0?'+':''}${String(row.angleDegrees).replace('-','−')}°`;
      for(const readout of [{label:'Adapter off',values:row.adapterOff,signed:false},{label:'Adapter on',values:row.adapterOn,signed:false},{label:'On minus off',values:row.signedRgbDelta,signed:true}]){
        const available=readout.signed?row.status==='complete'&&readout.values?.length===3&&readout.values.every(Number.isFinite):readout.values?.length===3&&readout.values.every(Number.isFinite);
        const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=`${angleLabel} · ${readout.label}`;tr.append(label);
        const status=document.createElement('td');status.textContent=readout.signed?row.status:available?'complete':'incomplete';tr.append(status);
        for(let channel=0;channel<3;channel++){
          const cell=document.createElement('td'),value=readout.values?.[channel];
          cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':readout.signed&&value>0?`+${value}`:String(value)):'Unavailable';tr.append(cell);
        }
        comparisonSummaryBody.append(tr);
      }
    }
    comparisonSummary.hidden=false;return;
  }
  const factors=summary.kind==='factor';
  const condition=summary.kind==='paired'?(summary.light==='probe'?'Fixed SH LightProbe':summary.light==='hemi'?'Blue/orange hemisphere · blue axis −Z':summary.light==='ambient'?'Uniform ambient':summary.light==='environment'?'Fixed generated environment':summary.light==='directional'?'Directional back-light':summary.light==='point'?'Point back-light':summary.light==='spot'?'Spot back-light':'Rectangular area back-light'):'';
  const interpretation=summary.kind==='paired'?(summary.light==='probe'?'Both adapter settings use the same fixed SH coefficients; no direct light moves. ':summary.light==='hemi'?'Both adapter settings use blue hemisphere axis −Z, with orange opposite. ':summary.light==='ambient'?'Uniform ambient illumination stays fixed; direct-light positions have no effect. ':summary.light==='environment'?'The generated environment stays fixed; direct-light positions have no effect. ':'The selected direct light stays behind the leaf for both adapter settings. '):'';
  const faceCondition=summary.kind==='faces'?(summary.light==='probe'?'Fixed SH LightProbe':summary.light==='hemi'?'Blue/orange hemisphere':summary.light==='ambient'?'Uniform ambient':summary.light==='environment'?'Fixed generated environment':summary.light==='directional'?'Directional back-light':summary.light==='point'?'Point back-light':summary.light==='spot'?'Spot back-light':'Rectangular area back-light'):'';
  comparisonSummaryCaption.textContent=`${summary.kind==='faces'?`Leaf-face comparison · ${faceCondition} · back-face minus front-face`:summary.kind==='paired'?`${condition} adapter comparison`:factors?`Transmission factor series · ${comparisonFixture(summary.light).label} fixture`:'Leaf rotation comparison'} · synthetic linear-light center RGB`;
  comparisonSummaryColumn.textContent=summary.kind==='faces'?'Leaf-face comparison':summary.kind==='paired'?'Adapter setting / difference':factors?'Factor':'Rotation';
  comparisonSummaryHelp.textContent=summary.kind==='faces'?`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. Front face and Back face show detached absolute mean center R, G and B readbacks. Back-face minus front-face shows their signed differences. ${summary.interpretation} Each endpoint is independently complete only with a lifecycle-valid readback, finite flag true, WebGL error 0 and exactly three finite center channels; a valid endpoint remains visible if the other fails. The difference requires the existing complete pair and three finite differences. Otherwise the corresponding row shows Unavailable. Row details and any view restoration error remain in the report below.`:`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. Signed differences are adapter on minus ${summary.kind==='paired'?'adapter off under the same light condition':factors?'the shared adapter-off baseline':'adapter off at the same rotation'}. ${interpretation}Unavailable means the measurement did not complete or has no usable delta. These synthetic values are not physical transmittance, a linearity test or pass/fail. Row details and any view restoration error remain in the report below.`;
  if(summary.kind==='paired')comparisonSummaryHelp.textContent=`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. Adapter off and Adapter on show absolute mean center R, G and B readbacks under the same light condition. On minus off shows their signed differences. ${interpretation}Each endpoint is independently complete only with a lifecycle-valid readback, finite flag true, WebGL error 0 and exactly three finite center channels; a valid endpoint remains visible if the other fails. The difference requires the existing complete pair and three finite differences. Otherwise the corresponding row shows Unavailable. These synthetic linear-light values are not physical transmittance, a linearity test or pass/fail. Row details and any view restoration error remain in the report below.`;
  if(summary.kind==='factor'){
    comparisonSummaryColumn.textContent='Factor / adapter setting / difference';
    comparisonSummaryHelp.textContent=`Use Tab to focus this region, then Left/Right Arrow to scroll an overflowing table. ${comparisonFixture(summary.light).context} Adapter off shows the shared baseline once. At each factor, Adapter on shows the detached absolute mean center R, G and B readbacks; On minus shared baseline shows their signed differences from that same baseline. Each readout requires its measurement to be complete and its three channels finite; otherwise it shows Unavailable. The baseline is validated independently, and earlier completed factors remain available if a later factor fails. These synthetic linear-light values are not physical transmittance, a linearity test or pass/fail. Row details and any separate view restoration error remain in the report below.`;
    const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent='Adapter off · shared baseline';tr.append(label);
    const status=document.createElement('td');status.textContent=summary.baseline.status;tr.append(status);
    const values=summary.baseline.adapterOff,available=summary.baseline.status==='complete'&&values?.length===3&&values.every(Number.isFinite);
    for(let channel=0;channel<3;channel++){
      const cell=document.createElement('td'),value=values?.[channel];
      cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':String(value)):'Unavailable';tr.append(cell);
    }
    comparisonSummaryBody.append(tr);
  }
  for(const row of summary.rows){
    if(summary.kind==='factor'&&'factor' in row){
      for(const readout of [{label:'Adapter on',values:row.adapterOn,signed:false},{label:'On minus shared baseline',values:row.signedRgbDelta,signed:true}]){
        const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=`${row.factor} · ${readout.label}`;tr.append(label);
        const status=document.createElement('td');status.textContent=row.status;tr.append(status);
        const available=row.status==='complete'&&readout.values?.length===3&&readout.values.every(Number.isFinite);
        for(let channel=0;channel<3;channel++){
          const cell=document.createElement('td'),value=readout.values?.[channel];
          cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':readout.signed&&value>0?`+${value}`:String(value)):'Unavailable';tr.append(cell);
        }
        comparisonSummaryBody.append(tr);
      }
      continue;
    }
    if(summary.kind==='paired'){
      const pairedRows=[{label:'Adapter off',values:summary.adapterOff,signed:false},{label:'Adapter on',values:summary.adapterOn,signed:false},{label:'On minus off',values:row.signedRgbDelta,signed:true}];
      for(const pairedRow of pairedRows){
        const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=pairedRow.label;tr.append(label);
        const available=(!pairedRow.signed||row.status==='complete')&&pairedRow.values?.length===3&&pairedRow.values.every(Number.isFinite);
        const status=document.createElement('td');status.textContent=pairedRow.signed?row.status:available?'complete':'incomplete';tr.append(status);
        for(let channel=0;channel<3;channel++){
          const cell=document.createElement('td'),value=pairedRow.values?.[channel];
          cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':pairedRow.signed&&value>0?`+${value}`:String(value)):'Unavailable';tr.append(cell);
        }
        comparisonSummaryBody.append(tr);
      }
      continue;
    }
    if(summary.kind==='faces'){
      for(const endpoint of [{label:'Front face',values:summary.frontFace},{label:'Back face',values:summary.backFace}]){
        const tr=document.createElement('tr'),label=document.createElement('th');label.scope='row';label.textContent=endpoint.label;tr.append(label);
        const available=endpoint.values?.length===3&&endpoint.values.every(Number.isFinite);
        const status=document.createElement('td');status.textContent=available?'complete':'incomplete';tr.append(status);
        for(let channel=0;channel<3;channel++){
          const cell=document.createElement('td'),value=endpoint.values?.[channel];
          cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':String(value)):'Unavailable';tr.append(cell);
        }
        comparisonSummaryBody.append(tr);
      }
    }
    const tr=document.createElement('tr'),label=document.createElement('th');
    label.scope='row';
    label.textContent='factor' in row?String(row.factor):summary.kind==='faces'?'Back-face minus front-face':condition;
    tr.append(label);
    const status=document.createElement('td');status.textContent=row.status;tr.append(status);
    const available=row.status==='complete'&&row.signedRgbDelta?.length===3&&row.signedRgbDelta.every(Number.isFinite);
    for(let channel=0;channel<3;channel++){
      const cell=document.createElement('td'),value=row.signedRgbDelta?.[channel];
      cell.textContent=available&&typeof value==='number'?(Object.is(value,-0)?'-0':value>0?`+${value}`:String(value)):'Unavailable';
      tr.append(cell);
    }
    comparisonSummaryBody.append(tr);
  }
  comparisonSummary.hidden=false;
}
function showReport(value:unknown,summary?:ComparisonSummary){
  clearComparisonSummary();
  const envelope={format:'universe-atlas-thin-leaf-lighting-report',schemaVersion:1,reportType:'synthetic-leaf-lighting-calibration',threeRevision:THREE.REVISION,
    measurementContext:measurementContext(),
    result:value};
  const serializedReport=JSON.stringify(envelope,null,2),unavailable=disposed||contextReloadRequired||renderer.getContext().isContextLost();
  report.textContent=serializedReport;latestReport=unavailable?null:serializedReport;downloadReportButton.disabled=unavailable;
  if(summary&&!disposed&&!contextReloadRequired)showComparisonSummary(summary,envelope.measurementContext);
}
let renderer:THREE.WebGLRenderer;
try{renderer=new THREE.WebGLRenderer({antialias:false,preserveDrawingBuffer:true});}
catch(error){
  const message=error instanceof Error?error.message:String(error);
  comparisonStatus.textContent='WebGL could not be initialized. This lab needs WebGL support; see the report below.';
  clearComparisonSummary();
  report.textContent=`Renderer startup failed: ${message}`;
  document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('main input, main button, main select').forEach(control=>control.disabled=true);
  throw error;
}
renderer.setSize(256,256);renderer.setPixelRatio(1);renderer.toneMapping=THREE.NoToneMapping;
renderer.outputColorSpace=THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFShadowMap;
document.querySelector('#view')!.append(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0,0,0);
const camera=new THREE.PerspectiveCamera(35,1,.1,30);camera.position.set(.02,0,4);camera.lookAt(0,0,0);
const target=new THREE.WebGLRenderTarget(256,256,{type:THREE.FloatType,format:THREE.RGBAFormat,depthBuffer:true});
target.texture.colorSpace=THREE.LinearSRGBColorSpace;
const probePixelsBuffer=new Float32Array(256*256*4);
const normalMap=new THREE.DataTexture(new Uint8Array([191,128,238,255]),1,1);normalMap.needsUpdate=true;
const parameters={color:new THREE.Color().setRGB(.3,.55,.12),roughness:.8,metalness:0,side:THREE.DoubleSide};
const plain=new THREE.MeshPhysicalMaterial(parameters),adapted=new THREE.MeshPhysicalMaterial(parameters);
const probeMaterials=[plain,adapted] as const;
const DEFAULT_TINT:[number,number,number]=[1,1,1],DEFAULT_BASE_COLOR:[number,number,number]=[.3,.55,.12];
const comparisonButton=document.querySelector<HTMLButtonElement>('#compare-back-lit')!;
const faceComparisonButton=document.querySelector<HTMLButtonElement>('#compare-leaf-faces')!;
const rotationComparisonButton=document.querySelector<HTMLButtonElement>('#compare-rotations')!;
const factorSeriesButton=document.querySelector<HTMLButtonElement>('#compare-factor-series')!;
const specularIsolationButton=document.querySelector<HTMLButtonElement>('#compare-specular-isolation')!;
let factorSeriesRunning=false;
const resetFixtureButton=document.querySelector<HTMLButtonElement>('#reset-fixture')!;
const normalMapInput=document.querySelector<HTMLInputElement>('#normal-map')!;
const normalScaleInput=document.querySelector<HTMLInputElement>('#normal-scale')!;
const normalScaleValue=document.querySelector<HTMLOutputElement>('#normal-scale-value')!;
const shadowBlockerInput=document.querySelector<HTMLInputElement>('#shadow-blocker')!;
const lightInput=document.querySelector<HTMLSelectElement>('#light')!;
Object.freeze(DEFAULT_TINT);Object.freeze(DEFAULT_BASE_COLOR);
const control=installLeafTransmission(adapted);
const factorInput=document.querySelector<HTMLInputElement>('#factor')!;
const factorValue=document.querySelector<HTMLOutputElement>('#factor-value')!;
const tintInputs=['red','green','blue'].map(channel=>document.querySelector<HTMLInputElement>(`#tint-${channel}`)!);
const tintValues=['red','green','blue'].map(channel=>document.querySelector<HTMLOutputElement>(`#tint-${channel}-value`)!);
const angleInput=document.querySelector<HTMLInputElement>('#angle')!;
const angleValue=document.querySelector<HTMLOutputElement>('#angle-value')!;
const geometry=new THREE.PlaneGeometry(2,2);geometry.computeTangents();
const leaf=new THREE.Mesh(geometry,plain);leaf.receiveShadow=true;scene.add(leaf);
const occluder=new THREE.Mesh(new THREE.BoxGeometry(.5,.5,.05),new THREE.MeshBasicMaterial({color:0x888888}));
occluder.castShadow=true;scene.add(occluder);
// Shadow-only blocker: hides it in the colour pass while keeping shadow draws.
occluder.material.colorWrite=false;occluder.material.depthWrite=false;

const directional=new THREE.DirectionalLight(0xffffff,.5);
directional.castShadow=true;directional.shadow.mapSize.set(1024,1024);
Object.assign(directional.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.1,far:12});
directional.shadow.camera.updateProjectionMatrix();directional.shadow.bias=-.0001;
const point=new THREE.PointLight(0xffffff,4.5,0,2);point.castShadow=true;point.shadow.mapSize.set(512,512);point.shadow.bias=-.0001;
const spot=new THREE.SpotLight(0xffffff,4.5,0,Math.PI/4,0,2);spot.castShadow=true;spot.shadow.mapSize.set(512,512);spot.shadow.bias=-.0001;
const shadowLights=[directional,point,spot] as const;
const area=new THREE.RectAreaLight(0xffffff,2,2,2);
const hemi=new THREE.HemisphereLight(0x3355ff,0xff4400,.5);
const ambient=new THREE.AmbientLight(0xffffff,.5);
const probe=new THREE.LightProbe(new THREE.SphericalHarmonics3());
probe.sh.coefficients[0].set(.5,.5,.5);probe.sh.coefficients[2].set(.1,.05,-.05);
const lights={directional,point,spot,area,hemi,ambient,probe};
const lightEntries=Object.entries(lights);
scene.add(...Object.values(lights),directional.target,spot.target);

// A directional, non-uniform environment makes a wrong hemisphere observable.
const envScene=new THREE.Scene();
const envMaterials=[0xff2200,0x0022ff,0x2244ff,0xff4400,0x33ff55,0xff2255].map(color=>new THREE.MeshBasicMaterial({color,side:THREE.BackSide}));
const envBox=new THREE.Mesh(new THREE.BoxGeometry(10,10,10),envMaterials);envScene.add(envBox);
const envTarget=(()=>{
  let pmrem:THREE.PMREMGenerator|undefined,preparedTarget:THREE.WebGLRenderTarget|undefined;
  try{
    pmrem=new THREE.PMREMGenerator(renderer);
    preparedTarget=pmrem.fromScene(envScene,.05,.1,20);
    pmrem.dispose();pmrem=undefined;
    envBox.geometry.dispose();envMaterials.forEach(m=>m.dispose());
    return preparedTarget;
  }catch(error){
    const message=error instanceof Error?error.message:String(error);
    const guidance='Reload this page to rebuild the calibration environment before measuring again.';
    comparisonStatus.textContent=`Environment startup failed: ${message}. ${guidance}`;
    clearComparisonSummary();
    report.textContent=`Environment startup failed: ${message}\n${guidance}`;
    document.querySelectorAll<HTMLInputElement|HTMLButtonElement|HTMLSelectElement>('main input, main button, main select').forEach(control=>control.disabled=true);
    for(const resource of [preparedTarget,pmrem,envBox.geometry,...envMaterials]){
      try{resource?.dispose();}catch{/* Preserve the startup error and continue releasing acquired resources. */}
    }
    throw error;
  }
})();

let disposed=false;
function configure(options:LeafProbe={}){
  if(contextReloadRequired)throw new Error(contextReloadMessage);
  if(disposed)throw new Error('Leaf transmission lab is disposed');
  const o={adapter:true,factor:0,tint:DEFAULT_TINT,light:'directional' as const,backLight:false,backView:false,angle:0,normalMap:false,shadows:false,blocker:false,specular:0,castShadow:false,baseColor:DEFAULT_BASE_COLOR,cameraX:options.light==='area'?.6:.02,shadowNormalBias:0,shadowBias:-.0001,roughness:.8,normalScale:1,...options};
  if(o.light!=='environment'&&!Object.hasOwn(lights,o.light))throw new Error('Unsupported leaf probe light');
  if(o.light==='probe')o.backLight=false;
  if(!supportsFixtureShadows(o.light)){o.shadows=false;o.blocker=false;}
  if(!Number.isFinite(o.angle)||!Number.isFinite(o.cameraX))throw new Error('Leaf probe angle and cameraX must be finite');
  if(!Array.isArray(o.baseColor)||o.baseColor.length!==3||!Number.isFinite(o.baseColor[0])||!Number.isFinite(o.baseColor[1])||!Number.isFinite(o.baseColor[2]))throw new Error('Leaf probe baseColor must have three finite components');
  if(!Number.isFinite(o.specular)||!Number.isFinite(o.roughness)||!Number.isFinite(o.normalScale)||!Number.isFinite(o.shadowNormalBias)||!Number.isFinite(o.shadowBias))throw new Error('Leaf probe material and shadow settings must be finite');
  control.set({factor:o.factor,tint:o.tint});
  control.assertInstalled();
  for(const m of probeMaterials){
    if(!!m.normalMap!==o.normalMap){m.normalMap=o.normalMap?normalMap:null;m.needsUpdate=true;}
    m.specularIntensity=o.specular;
    m.color.setRGB(...o.baseColor);
    m.roughness=o.roughness;m.normalScale.setScalar(o.normalScale);
  }
  leaf.material=o.adapter?adapted:plain;
  leaf.rotation.y=o.angle;leaf.receiveShadow=o.shadows;leaf.castShadow=o.castShadow;
  camera.position.set(o.cameraX,0,o.backView?-4:4);camera.lookAt(0,0,0);
  const z=o.backLight?-3:3;
  for(const [name,light] of lightEntries){light.visible=name===o.light;light.position.set(.2,.15,z);}
  area.lookAt(0,0,0);hemi.position.set(0,0,z);
  for(const light of shadowLights){light.shadow.normalBias=o.shadowNormalBias;light.shadow.bias=o.shadowBias;}
  occluder.position.set(.08,.06,z/3);occluder.visible=o.blocker&&o.shadows;
  scene.environment=o.light==='environment'?envTarget.texture:null;
  scene.updateMatrixWorld(true);camera.updateMatrixWorld(true);
  return {...o,baseColor:[...o.baseColor] as [number,number,number],factor:control.factor,tint:[...control.tint] as [number,number,number]};
}

function renderProbe(options:LeafProbe={}){
  clearComparisonSummary();
  if(contextReloadRequired)throw new Error(contextReloadMessage);
  comparisonStatus.textContent='';
  const effective=configure(options),pixels=probePixelsBuffer;pixels.fill(Number.NaN);
  const lightProbe=effective.light==='probe'?{intensity:probe.intensity,coefficientOrder:'Three.js SphericalHarmonics3 coefficient indices 0–8',componentOrder:'RGB',coefficients:probe.sh.coefficients.map(coefficient=>coefficient.toArray())}:null;
  const previousTarget=renderer.getRenderTarget(),previousFace=renderer.getActiveCubeFace(),previousLevel=renderer.getActiveMipmapLevel();
  let probeFailed=false,probeError:unknown;
  try{renderer.setRenderTarget(target);renderer.render(scene,camera);renderer.readRenderTargetPixels(target,0,0,256,256,pixels);renderer.setRenderTarget(null);renderer.render(scene,camera);}
  catch(error){probeFailed=true;probeError=error;}
  try{renderer.setRenderTarget(previousTarget,previousFace,previousLevel);}
  catch(error){if(!probeFailed)throw error;}
  if(probeFailed)throw probeError;
  let red=0,green=0,blue=0,finite=true;
  for(const value of pixels)if(!Number.isFinite(value)){finite=false;break;}
  for(let y=120;y<136;y++){const rowOffset=y*256*4;for(let x=120;x<136;x++){const pixelOffset=rowOffset+x*4;red+=pixels[pixelOffset]!/256;green+=pixels[pixelOffset+1]!/256;blue+=pixels[pixelOffset+2]!/256;}}
  const center=[red,green,blue];
  const error=renderer.getContext().getError();
  const result={effective,...(lightProbe?{lightProbe}:{}),fixtureContext:effective.light==='probe'?'Synthetic fixed SH LightProbe illumination; camera reversal does not move or rotate its coefficients.':effective.light==='hemi'?`Synthetic blue/orange hemisphere illumination; blue hemisphere axis ${effective.backLight?'−Z':'+Z'}, orange opposite.`:effective.light==='ambient'?'Uniform ambient illumination stays fixed; front/back direct-light positions have no effect.':effective.light==='environment'?'Fixed generated environment; front/back direct-light positions do not move this environment.':'Selected direct or ambient light fixture.',angleDegrees:THREE.MathUtils.radToDeg(effective.angle),center,finite,glError:error,drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles};
  showReport(result);
  return {...result,pixels};
}
function probePixels(options:LeafProbe={}){const result=renderProbe(options);return {...result,pixels:Array.from(result.pixels)};}
function dispose(){
  if(disposed)return;
  disposed=true;
  clearComparisonSummary();
  retireFixtureLinkCopy('Fixture-link copy interrupted by lab disposal. The clipboard outcome is unknown; the browser write may still complete.');
  let cleanupFailed=false,cleanupError:unknown;
  const cleanup=(action:()=>void)=>{try{action();}catch(error){if(!cleanupFailed){cleanupFailed=true;cleanupError=error;}}};
  cleanup(()=>releaseReportDownloads());
  for(const control of [factorInput,...tintInputs,angleInput,comparisonButton,faceComparisonButton,rotationComparisonButton,factorSeriesButton,specularIsolationButton,resetFixtureButton,downloadReportButton,copyFixtureLinkButton,fixtureLinkInput,normalMapInput,normalScaleInput,shadowBlockerInput,lightInput,...modeButtons]){
    cleanup(()=>{control.disabled=true;});
  }
  cleanup(()=>target.dispose());
  cleanup(()=>envTarget.dispose());
  cleanup(()=>normalMap.dispose());
  cleanup(()=>geometry.dispose());
  cleanup(()=>plain.dispose());
  cleanup(()=>adapted.dispose());
  cleanup(()=>occluder.geometry.dispose());
  cleanup(()=>occluder.material.dispose());
  for(const light of shadowLights)cleanup(()=>light.dispose());
  cleanup(()=>renderer.dispose());
  if(cleanupFailed)throw cleanupError;
}
(window as any).__leafTransmissionLab={probe:probePixels,configure,renderer,scene,camera,leaf,plain,adapted,control,dispose};
type LightingMode='front'|'back'|'baseline';
let lightingMode:LightingMode='front';
const modeButtons=document.querySelectorAll<HTMLButtonElement>('#front, #back, #baseline');
renderer.domElement.addEventListener('webglcontextlost',event=>{
  clearComparisonSummary();
  event.preventDefault();contextReloadRequired=true;latestReport=null;report.textContent='The generated environment PMREM was lost with the WebGL context.';downloadReportButton.disabled=true;
  retireFixtureLinkCopy('Fixture-link copy interrupted by WebGL context loss. The clipboard outcome is unknown; the browser write may still complete. Reload before retrying.');
  for(const control of [comparisonButton,faceComparisonButton,rotationComparisonButton,factorSeriesButton,specularIsolationButton,resetFixtureButton,downloadReportButton,copyFixtureLinkButton,fixtureLinkInput,normalMapInput,normalScaleInput,shadowBlockerInput,factorInput,...tintInputs,angleInput,lightInput,...modeButtons])control.disabled=true;
  comparisonStatus.textContent=contextReloadMessage;
});
renderer.domElement.addEventListener('webglcontextrestored',()=>{
  comparisonStatus.textContent='WebGL context restored, but the generated environment fixture was lost. Reload this page to rebuild it before measuring.';
});
function selectedFactor(){const value=Number(factorInput.value);return Number.isFinite(value)?THREE.MathUtils.clamp(value,0,1):0;}
function selectedTint():[number,number,number]{return tintInputs.map(input=>{const value=Number(input.value);return Number.isFinite(value)?THREE.MathUtils.clamp(value,0,1):1;}) as [number,number,number];}
function updateTintReadouts(tint:[number,number,number]){tintValues.forEach((output,index)=>{output.value=tint[index]!.toFixed(2);});}
function selectedNormalScale(){const value=Number(normalScaleInput.value);return Number.isFinite(value)?THREE.MathUtils.clamp(value,0,2):1;}
function selectedAngle(){const degrees=Number(angleInput.value);return THREE.MathUtils.degToRad(Number.isFinite(degrees)?THREE.MathUtils.clamp(degrees,-60,60):0);}
function updateAngleReadout(){angleValue.value=`${Math.round(THREE.MathUtils.radToDeg(selectedAngle()))}°`;}
function selectedLight():NonNullable<LeafProbe['light']>{
  const value=lightInput.value;
  if(value==='directional'||value==='point'||value==='spot'||value==='area'||value==='environment'||value==='ambient'||value==='hemi'||value==='probe')return value;
  throw new Error('Unsupported selected leaf probe light');
}
function selectedShadowBlocker(light:NonNullable<LeafProbe['light']>){return shadowBlockerInput.checked&&supportsFixtureShadows(light);}
const fixtureLinkPrefix='leafFixture.';
const fixtureLinkFields=['version','light','mode','factor','tintR','tintG','tintB','normalMap','normalScale','shadowBlocker','angle'] as const;
type UiFixture={light:NonNullable<LeafProbe['light']>;mode:LightingMode;factor:number;tint:[number,number,number];normalMap:boolean;normalScale:number;shadowBlocker:boolean;angle:number};
function parseFixtureLink(params:URLSearchParams):UiFixture|null{
  const grouped=[...params.keys()].filter(key=>key.startsWith(fixtureLinkPrefix));
  if(grouped.length===0)return null;
  if(grouped.some(key=>!fixtureLinkFields.some(field=>key===fixtureLinkPrefix+field)))throw new Error('Unknown fixture field.');
  const read=(field:typeof fixtureLinkFields[number])=>{
    const values=params.getAll(fixtureLinkPrefix+field);
    if(values.length!==1)throw new Error(`Fixture field ${field} must occur exactly once.`);
    return values[0]!;
  };
  if(read('version')!=='1')throw new Error('Unsupported fixture version.');
  const light=read('light'),mode=read('mode');
  if(light!=='directional'&&light!=='point'&&light!=='spot'&&light!=='area'&&light!=='environment'&&light!=='ambient'&&light!=='hemi'&&light!=='probe')throw new Error('Unsupported fixture light.');
  if(mode!=='front'&&mode!=='back'&&mode!=='baseline')throw new Error('Unsupported fixture mode.');
  const numeric=(field:typeof fixtureLinkFields[number],min:number,max:number,step:number)=>{
    const raw=read(field),value=Number(raw);
    if(!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)||!Number.isFinite(value)||value<min||value>max||value!==Number(value.toFixed(step===1?0:2)))throw new Error(`Fixture field ${field} must be on the ${min}–${max} step-${step} grid.`);
    return value;
  };
  const boolean=(field:'normalMap'|'shadowBlocker')=>{
    const raw=read(field);
    if(raw!=='true'&&raw!=='false')throw new Error(`Fixture field ${field} must be true or false.`);
    return raw==='true';
  };
  return {light,mode,factor:numeric('factor',0,1,.01),tint:[numeric('tintR',0,1,.01),numeric('tintG',0,1,.01),numeric('tintB',0,1,.01)],normalMap:boolean('normalMap'),normalScale:numeric('normalScale',0,2,.01),shadowBlocker:boolean('shadowBlocker'),angle:numeric('angle',-60,60,1)};
}
function selectedFixtureParams(){
  const params=new URLSearchParams();
  const values={version:'1',light:lightInput.value,mode:lightingMode,factor:factorInput.value,tintR:tintInputs[0]!.value,tintG:tintInputs[1]!.value,tintB:tintInputs[2]!.value,normalMap:String(normalMapInput.checked),normalScale:normalScaleInput.value,shadowBlocker:String(shadowBlockerInput.checked),angle:angleInput.value};
  for(const field of fixtureLinkFields)params.set(fixtureLinkPrefix+field,values[field]);
  parseFixtureLink(params); // Validate the entire UI selection before serializing it.
  return params;
}
function restoreFixtureLink(){
  const defaults:UiFixture={light:'directional',mode:'front',factor:0,tint:[1,1,1],normalMap:false,normalScale:1,shadowBlocker:false,angle:0};
  const apply=(fixture:UiFixture)=>{
    lightInput.value=fixture.light;lightingMode=fixture.mode;factorInput.value=String(fixture.factor);
    tintInputs.forEach((input,index)=>{input.value=String(fixture.tint[index]!);});
    normalMapInput.checked=fixture.normalMap;normalScaleInput.value=String(fixture.normalScale);
    shadowBlockerInput.checked=fixture.shadowBlocker;angleInput.value=String(fixture.angle);
  };
  try{
    const fixture=parseFixtureLink(new URLSearchParams(window.location.search));
    // Parsing completes before any control changes, including inactive preferences.
    apply(fixture??defaults);
    if(!fixture)return;
    fixtureLinkStatus.textContent='Fixture link restored. A fresh selected-mode probe runs on this device; previous reports and comparisons are not replayed.';
  }catch(error){
    apply(defaults);
    fixtureLinkStatus.textContent=`Fixture link rejected; all fixture defaults retained. ${error instanceof Error?error.message:String(error)}`;
  }
}
let fixtureCopyPageHidden=false;
let activeFixtureLinkCopy:{retire:(message?:string)=>void}|undefined;
function syncFixtureCopyAvailability(){
  const disabled=disposed||contextReloadRequired||fixtureCopyPageHidden||!!activeFixtureLinkCopy;
  if(copyFixtureLinkButton.disabled!==disabled)copyFixtureLinkButton.disabled=disabled;
}
function retireFixtureLinkCopy(message?:string){activeFixtureLinkCopy?.retire(message);}
window.addEventListener('pagehide',()=>{
  fixtureCopyPageHidden=true;
  retireFixtureLinkCopy('Fixture-link copy interrupted by page navigation. The clipboard outcome is unknown; the browser write may still complete. Retry when this page is available.');
  syncFixtureCopyAvailability();
});
window.addEventListener('pageshow',()=>{
  fixtureCopyPageHidden=false;
  syncFixtureCopyAvailability();
});
copyFixtureLinkButton.addEventListener('click',()=>{
  if(disposed||contextReloadRequired||fixtureCopyPageHidden)return;
  retireFixtureLinkCopy();
  fixtureLinkFallback.hidden=true;
  let link:string;
  try{
    const fixtureParams=selectedFixtureParams(),url=new URL(window.location.href);
    for(const key of [...url.searchParams.keys()])if(key.startsWith(fixtureLinkPrefix))url.searchParams.delete(key);
    for(const [key,value] of fixtureParams)url.searchParams.set(key,value);
    link=url.href;
  }catch(error){
    fixtureLinkStatus.textContent=`Could not create fixture link: ${error instanceof Error?error.message:String(error)}. Retry after selecting valid fixture settings.`;
    syncFixtureCopyAvailability();return;
  }
  let settled=false,deadline:number|undefined,ownsCopyFocus=document.activeElement===copyFixtureLinkButton;
  let disablingInitiator=false,focusReleasedByDisable=false;
  const releaseCopyFocus=()=>{ownsCopyFocus=false;};
  const observeButtonBlur=()=>{
    if(disablingInitiator){focusReleasedByDisable=true;return;}
    releaseCopyFocus();
  };
  const observeFocusDeparture=(event:FocusEvent)=>{
    if(!disablingInitiator&&event.target!==copyFixtureLinkButton)releaseCopyFocus();
  };
  const observePointerDeparture=(event:PointerEvent)=>{if(event.target!==copyFixtureLinkButton)releaseCopyFocus();};
  const observeKeyboardDeparture=(event:KeyboardEvent)=>{if(event.key==='Tab')releaseCopyFocus();};
  const request:{retire:(message?:string)=>void}={retire:(message?:string)=>{
    if(settled)return;
    settled=true;
    if(deadline!==undefined)window.clearTimeout(deadline);
    deadline=undefined;copyFixtureLinkButton.removeEventListener('blur',observeButtonBlur);
    document.removeEventListener('focusin',observeFocusDeparture,true);
    document.removeEventListener('pointerdown',observePointerDeparture,true);
    document.removeEventListener('keydown',observeKeyboardDeparture,true);
    window.removeEventListener('blur',releaseCopyFocus);
    if(activeFixtureLinkCopy!==request)return;
    activeFixtureLinkCopy=undefined;
    if(message)fixtureLinkStatus.textContent=message;
    syncFixtureCopyAvailability();
  }};
  const finish=(outcome:'copied'|'unavailable'|'timeout')=>{
    if(settled||activeFixtureLinkCopy!==request)return;
    request.retire();
    if(disposed||contextReloadRequired||fixtureCopyPageHidden)return;
    if(outcome==='copied'){
      fixtureLinkFallback.hidden=true;
      fixtureLinkStatus.textContent='Fixture link copied for the captured UI selections, including inactive preferences. No measurement was run.';
      return;
    }
    const reason=outcome==='timeout'?'Clipboard confirmation did not arrive within 15 seconds. The browser write may still complete.':'Clipboard unavailable.';
    fixtureLinkInput.value=link;fixtureLinkFallback.hidden=false;
    const focused=document.activeElement;
    const mayRestoreDisabledFocus=focusReleasedByDisable&&(focused===document.body||focused===null);
    if(ownsCopyFocus&&document.hasFocus()&&(focused===copyFixtureLinkButton||mayRestoreDisabledFocus)){
      fixtureLinkInput.focus();fixtureLinkInput.select();
      fixtureLinkStatus.textContent=`${reason} The captured fixture link is selected for manual copying. No measurement was run.`;
    }else fixtureLinkStatus.textContent=`${reason} Copy the captured fixture link below manually. No measurement was run.`;
  };
  activeFixtureLinkCopy=request;
  copyFixtureLinkButton.addEventListener('blur',observeButtonBlur);
  document.addEventListener('focusin',observeFocusDeparture,true);
  document.addEventListener('pointerdown',observePointerDeparture,true);
  document.addEventListener('keydown',observeKeyboardDeparture,true);
  window.addEventListener('blur',releaseCopyFocus);
  fixtureLinkFallback.hidden=true;fixtureLinkStatus.textContent='Copying the captured fixture link…';
  // Disabling the initiating button can itself blur it to body. Preserve that
  // ownership, while subsequent input/focus/window departure relinquishes it.
  disablingInitiator=true;
  try{
    syncFixtureCopyAvailability();
    if(ownsCopyFocus&&(document.activeElement===document.body||document.activeElement===null))focusReleasedByDisable=true;
  }finally{disablingInitiator=false;}
  try{
    deadline=window.setTimeout(()=>finish('timeout'),15_000);
    if(!navigator.clipboard?.writeText){finish('unavailable');return;}
    Promise.resolve(navigator.clipboard.writeText(link)).then(()=>finish('copied'),()=>finish('unavailable'));
  }catch{
    finish('unavailable');
  }
});
function syncFixtureLabels(light:NonNullable<LeafProbe['light']>){
  if(light==='probe'){
    document.getElementById('front')!.textContent='LightProbe · adapter on';
    document.getElementById('back')!.textContent='LightProbe · opposite face';
    document.getElementById('baseline')!.textContent='LightProbe · baseline (adapter off)';
    comparisonButton.textContent='Compare LightProbe adapter on/off';
    faceComparisonButton.textContent='Compare LightProbe leaf faces';
    document.getElementById('lighting-mode-help')!.textContent='Synthetic LightProbe illumination uses fixed spherical-harmonic (SH) coefficients. Adapter-on modes show opposite leaf faces by reversing only the camera. Baseline keeps the front camera with the adapter off.';
    document.getElementById('transmission-comparison-help')!.textContent='Compares adapter on versus off under the same fixed SH LightProbe illumination; no direct light is moved.';
    document.getElementById('face-comparison-help')!.textContent='Compare LightProbe leaf faces reverses only the camera; the SH coefficients stay fixed. This synthetic diagnostic has no pass/fail result.';
    return;
  }
  if(light==='hemi'){
    document.getElementById('front')!.textContent='Hemisphere · blue axis +Z';
    document.getElementById('back')!.textContent='Hemisphere · blue axis −Z';
    document.getElementById('baseline')!.textContent='Hemisphere · axis −Z baseline (adapter off)';
    comparisonButton.textContent='Compare hemisphere adapter on/off';
    faceComparisonButton.textContent='Compare hemisphere leaf faces';
    document.getElementById('lighting-mode-help')!.textContent='Synthetic blue/orange hemisphere illumination: front uses blue hemisphere axis +Z; back uses axis −Z with the adapter on. Baseline uses axis −Z with the adapter off. The orange hemisphere is opposite the blue axis.';
    document.getElementById('transmission-comparison-help')!.textContent='Compares adapter on versus off with the same synthetic blue/orange hemisphere illumination and blue axis −Z.';
    document.getElementById('face-comparison-help')!.textContent='Compare hemisphere leaf faces reverses the camera and hemisphere axis together: front camera with blue axis −Z, reversed camera with blue axis +Z. This synthetic diagnostic has no pass/fail result.';
    return;
  }
  if(light==='ambient'){
    document.getElementById('front')!.textContent='Ambient · adapter on';
    document.getElementById('back')!.textContent='Ambient · opposite face';
    document.getElementById('baseline')!.textContent='Ambient · baseline (adapter off)';
    comparisonButton.textContent='Compare ambient adapter on/off';
    faceComparisonButton.textContent='Compare ambient leaf faces';
    document.getElementById('lighting-mode-help')!.textContent='Uniform ambient illumination stays fixed. The adapter-on modes show opposite leaf faces by reversing the camera. Baseline keeps the front camera and disables the adapter.';
    document.getElementById('transmission-comparison-help')!.textContent='Compares adapter on versus off under the same uniform ambient illumination.';
    document.getElementById('face-comparison-help')!.textContent='Compare ambient leaf faces reverses only the camera under fixed uniform ambient illumination, using the current factor and normal map. This synthetic diagnostic has no pass/fail result.';
    return;
  }
  faceComparisonButton.textContent='Compare leaf faces';
  const environment=light==='environment';
  document.getElementById('front')!.textContent=environment?'Environment · adapter on':'Front light';
  document.getElementById('back')!.textContent=environment?'Environment · opposite face':'Back light';
  document.getElementById('baseline')!.textContent=environment?'Environment · baseline (adapter off)':'Back light · baseline';
  comparisonButton.textContent=environment?'Compare environment transmission':'Compare back-lit transmission';
  document.getElementById('lighting-mode-help')!.textContent=environment?'The adapter-on modes show opposite leaf faces by reversing the camera under the same fixed generated environment. Front/back direct-light positions do not move the environment. Baseline keeps the front camera and disables the adapter.':'Front and back modes move the direct light; baseline disables the transmission adapter.';
  document.getElementById('transmission-comparison-help')!.textContent=environment?'Compares adapter on versus off under the same fixed generated environment; this is not a back-lit comparison.':'Compares adapter on versus off with the direct light behind the leaf.';
  document.getElementById('face-comparison-help')!.textContent=environment?'Compare leaf faces reverses the camera under the same fixed generated environment, using the current factor and normal map. The environment does not reverse. This synthetic diagnostic has no pass/fail result.':'Compare leaf faces reverses the camera and light together to keep both faces backlit, using the current factor and normal map. This is a synthetic diagnostic with no pass/fail result.';
}
function renderSelectedMode(tint:[number,number,number]=selectedTint()){
  if(disposed||contextReloadRequired)return;
  const factor=selectedFactor();
  factorValue.value=factor.toFixed(2);
  const angle=selectedAngle();
  updateAngleReadout();
  const disabled=lightingMode==='baseline';
  if(factorInput.disabled!==disabled)factorInput.disabled=disabled;
  for(const input of tintInputs)if(input.disabled!==disabled)input.disabled=disabled;
  updateTintReadouts(tint);
  for(const button of modeButtons){
    const pressed=String(button.id===lightingMode);
    if(button.getAttribute('aria-pressed')!==pressed)button.setAttribute('aria-pressed',pressed);
  }
  const normalMap=normalMapInput.checked,normalScale=selectedNormalScale(),light=selectedLight();
  specularIsolationButton.disabled=!supportsSpecularIsolation(light)||renderer.getContext().isContextLost();
  const normalScaleDisabled=!normalMap;
  if(normalScaleInput.disabled!==normalScaleDisabled)normalScaleInput.disabled=normalScaleDisabled;
  normalScaleValue.value=normalScale.toFixed(2);
  syncFixtureLabels(light);
  const shadowBlockerDisabled=!supportsFixtureShadows(light);
  if(shadowBlockerInput.disabled!==shadowBlockerDisabled)shadowBlockerInput.disabled=shadowBlockerDisabled;
  const shadows=selectedShadowBlocker(light);
  if(lightingMode==='baseline') return renderProbe({adapter:false,factor,tint,backLight:light!=='ambient'&&light!=='probe',normalMap,normalScale,light,angle,shadows,blocker:shadows});
  else if(lightingMode==='back') return renderProbe({adapter:true,factor,tint,backLight:light!=='ambient'&&light!=='probe',backView:light==='environment'||light==='ambient'||light==='probe',normalMap,normalScale,light,angle,shadows,blocker:shadows});
  else return renderProbe({adapter:true,factor,tint,normalMap,normalScale,light,angle,shadows,blocker:shadows});
}
function renderSelectedModeFromUi(){
  clearComparisonSummary();
  try{
    const result=renderSelectedMode();
    if(disposed||contextReloadRequired){
      latestReport=null;downloadReportButton.disabled=true;
      if(!result)report.textContent=contextReloadRequired?'The generated environment PMREM was lost with the WebGL context.':'No measurement is available after disposal.';
      comparisonStatus.textContent=contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed. Reload this page before measuring again.';
      return;
    }
    if(!result){
      latestReport=null;report.textContent='';downloadReportButton.disabled=true;
      comparisonStatus.textContent='The selected lighting mode did not return a readback. No measurement is available.';
      return;
    }
    if(!result.finite||result.glError!==0||!result.center.every(Number.isFinite)){
      latestReport=null;downloadReportButton.disabled=true;
      comparisonStatus.textContent='The selected lighting mode returned a non-finite readback or a WebGL error. No usable measurement is available; raw diagnostics are shown below.';
      return;
    }
    showComparisonSummary({kind:'single',mode:lightingMode,light:result.effective.light,center:result.center,fixtureContext:result.fixtureContext});
    comparisonStatus.textContent='Selected lighting mode rendered. Measurements are in the report below.';
  }
  catch(error){
    latestReport=null;report.textContent='';downloadReportButton.disabled=true;
    comparisonStatus.textContent=`Could not render the selected lighting mode: ${error instanceof Error?error.message:String(error)}`;
  }
}
function compareSpecularIsolation(){
  if(disposed||contextReloadRequired||renderer.getContext().isContextLost()){
    specularIsolationButton.disabled=true;
    comparisonStatus.textContent=disposed?'Leaf transmission lab is disposed. Reload before measuring.':contextReloadMessage;
    return;
  }
  let light:NonNullable<LeafProbe['light']>;
  try{light=selectedLight();}
  catch{specularIsolationButton.disabled=true;comparisonStatus.textContent='Select a directional, point, spot, rectangular area or environment fixture for black-base specular isolation.';return;}
  if(!supportsSpecularIsolation(light)){
    specularIsolationButton.disabled=true;
    comparisonStatus.textContent='Black-base specular isolation requires a directional, point, spot, rectangular area or environment fixture.';
    return;
  }
  const previousMode=lightingMode,tint=selectedTint();
  const settings:LeafProbe={light,baseColor:[0,0,0],specular:1,roughness:.8,tint:[1,1,1],angle:0,normalMap:false,normalScale:1,shadows:false,blocker:false,castShadow:false,backLight:false,backView:false,shadowNormalBias:0,shadowBias:0};
  type Readback={effective:ReturnType<typeof configure>;center:number[];finite:boolean;glError:number;valid:boolean};
  type IsolationRow={label:string;adapter:boolean;factor:number;status:'not-run'|'incomplete'|'failed'|'complete';readback:Readback|null;detail:string};
  const rows:IsolationRow[]=[{label:'Off / 0',adapter:false,factor:0},{label:'On / 0',adapter:true,factor:0},{label:'On / 1',adapter:true,factor:1}].map(row=>({...row,status:'not-run',readback:null,detail:'Not run.'}));
  const assertAvailable=()=>{if(disposed||contextReloadRequired||renderer.getContext().isContextLost())throw new Error(disposed?'Leaf transmission lab is disposed':contextReloadMessage);};
  let error:string|null=null,restoreError:string|null=null;
  try{
    for(const row of rows){
      row.status='incomplete';row.detail='No valid readback completed.';
      assertAvailable();
      const result=renderProbe({...settings,adapter:row.adapter,factor:row.factor});
      // Copy RGB immediately: later probes and view restoration reuse the pixel buffer.
      row.readback={effective:result.effective,center:[...result.center],finite:result.finite,glError:result.glError,valid:result.finite&&result.glError===0&&result.center.length===3&&result.center.every(Number.isFinite)};
      assertAvailable();
      if(!row.readback.valid){row.status='failed';throw new Error(`${row.label} readback was non-finite or reported a WebGL error.`);}
      row.status='complete';row.detail='Valid finite linear-light center RGB readback with no WebGL error.';
    }
  }catch(caught){
    error=caught instanceof Error?caught.message:String(caught);
    for(const row of rows)if(row.status!=='complete')row.detail=row.status==='not-run'?`Not run because the comparison stopped: ${error}`:error;
  }finally{
    lightingMode=previousMode;
    try{
      assertAvailable();
      const restored=renderSelectedMode(tint);
      assertAvailable();
      if(!restored||!restored.finite||restored.glError!==0||!restored.center.every(Number.isFinite))throw new Error('Restored view readback was non-finite or reported a WebGL error.');
    }catch(caught){restoreError=caught instanceof Error?caught.message:String(caught);}
  }
  // Restoration publishes a single probe; retain the comparison after it completes.
  showReport({
    comparison:'Black-base specular isolation',measurementStatus:error?'incomplete':'complete',settings,rows,error,restoreError,
    restoredView:{mode:previousMode,status:restoreError?'failed':'restored'},
    interpretation:'Synthetic linear-light center RGB readbacks and validity only. Black base suppresses diffuse colour; specular intensity is 1 and roughness is 0.8. Adapter off / factor 0 versus adapter on / factor 0 isolates the adapter setting; adapter on / factor 0 versus adapter on / factor 1 varies transmission independently. All other settings are fixed, with the front camera and direct light in front, or the same fixed generated environment. Not physical transmittance or a pass/fail result.',
  },{kind:'specular',light,rows});
  comparisonStatus.textContent=disposed?'Leaf transmission lab is disposed. Reload before measuring.':contextReloadRequired||renderer.getContext().isContextLost()?contextReloadMessage:restoreError?'Black-base specular comparison ended, but restoring the selected view failed. See the separate restoration error below.':error?'Black-base specular comparison stopped before all readbacks were valid. See the report below.':'Black-base specular comparison complete. Three synthetic RGB readbacks and their validity are in the report below.';
}
function compareBackLitTransmission(){
  if(disposed||contextReloadRequired)return;
  const previousMode=lightingMode,factor=selectedFactor(),tint=selectedTint(),light=selectedLight(),angle=selectedAngle(),normalScale=selectedNormalScale();
  const shadows=selectedShadowBlocker(light);
  let baseline:any=null,adaptedResult:any=null,error:string|null=null,restoreError:string|null=null;
  const summarize=(result:ReturnType<typeof renderProbe>)=>{const {pixels,...summary}=result;return summary;};
  try{
    const normalMap=normalMapInput.checked;
    baseline=summarize(renderProbe({adapter:false,factor,tint,backLight:light!=='ambient'&&light!=='probe',normalMap,normalScale,light,angle,shadows,blocker:shadows}));
    if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
    adaptedResult=summarize(renderProbe({adapter:true,factor,tint,backLight:light!=='ambient'&&light!=='probe',normalMap,normalScale,light,angle,shadows,blocker:shadows}));
    if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
  }catch(caught){error=caught instanceof Error?caught.message:String(caught);}
  finally{
    lightingMode=previousMode;
    try{
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      const restored=renderSelectedMode(tint);
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      if(!restored||!restored.finite||restored.glError!==0||!restored.center.every(Number.isFinite))throw new Error('Restored view readback was non-finite or reported a WebGL error.');
    }catch(caught){restoreError=caught instanceof Error?caught.message:String(caught);}
  }
  const lifecycleError=contextReloadRequired?contextReloadMessage:disposed?'Leaf transmission lab is disposed':null;
  const valid=!lifecycleError&&baseline?.finite===true&&adaptedResult?.finite===true&&baseline.glError===0&&adaptedResult.glError===0&&baseline.center.every(Number.isFinite)&&adaptedResult.center.every(Number.isFinite);
  const delta=valid?adaptedResult.center.map((value:number,index:number)=>value-baseline.center[index]):null;
  showReport({
    comparison:light==='probe'?'Fixed SH LightProbe center RGB, adapter on versus off':light==='hemi'?'Synthetic blue/orange hemisphere center RGB, blue axis −Z, adapter on versus off':light==='ambient'?'Uniform ambient center RGB, adapter on versus off':light==='environment'?'Fixed environment center RGB, adapter on versus off':'Back-lit center RGB, adapter on versus off',factor,light,angleDegrees:THREE.MathUtils.radToDeg(angle),
    adapterOff:baseline,adapterOn:adaptedResult,
    signedRgbDelta:delta,
    deltaStatus:valid?'Available; linear-light center RGB difference only.':`Unavailable: ${error??lifecycleError??'one or both readbacks were non-finite or reported a WebGL error'}.`,
    restoreError,
    interpretation:`${light==='probe'?'Fixed SH LightProbe illumination uses the same coefficients for both adapter settings; no direct light is moved. ':light==='hemi'?'Synthetic blue/orange hemisphere illumination uses blue axis −Z for both adapter settings; orange is opposite. ':light==='ambient'?'Uniform ambient illumination stays fixed; front/back direct-light positions have no effect. ':light==='environment'?'The generated environment remains fixed; front/back direct-light positions have no effect. ':''}RGB difference from this synthetic calibration fixture; not a physical transmittance value or pass/fail result.`,
  },{kind:'paired',light,adapterOff:detachedSummaryEndpoint(baseline,lifecycleError),adapterOn:detachedSummaryEndpoint(adaptedResult,lifecycleError),rows:[{status:valid?'complete':'incomplete',signedRgbDelta:delta}]});
  comparisonStatus.textContent=restoreError?(error?'Comparison and view restoration failed. See the detailed report below.':'Comparison finished, but restoring the previous view failed. See the report below.'):error?'Comparison failed. See the detailed report below.':valid?`${light==='probe'?'LightProbe':light==='hemi'?'Hemisphere':light==='ambient'?'Ambient':light==='environment'?'Environment':'Back-lit'} comparison complete. Measurements are in the report below.`:'Comparison completed, but a valid WebGL readback was unavailable. See the report below.';
}
function compareRotations(){
  if(disposed||contextReloadRequired)return;
  const previousMode=lightingMode,previousAngle=selectedAngle();
  const factor=selectedFactor(),tint=selectedTint(),light=selectedLight(),normalMap=normalMapInput.checked,normalScale=selectedNormalScale();
  const shadowPreference=shadowBlockerInput.checked,shadows=selectedShadowBlocker(light);
  const settings={factor,tint,light,normalMap,normalScale,shadows,blocker:shadows,backLight:light!=='ambient'&&light!=='probe',backView:false};
  type Summary=Omit<ReturnType<typeof renderProbe>,'pixels'>;
  type RotationRow={angleDegrees:number;status:'not-run'|'incomplete'|'complete';adapterOff:Summary|null;adapterOn:Summary|null;signedRgbDelta:number[]|null;detail:string};
  const rows:RotationRow[]=[-45,0,45].map(angleDegrees=>({angleDegrees,status:'not-run',adapterOff:null,adapterOn:null,signedRgbDelta:null,detail:'Not run.'}));
  const summarize=(result:ReturnType<typeof renderProbe>):Summary=>{const {pixels,...summary}=result;return summary;};
  const valid=(result:Summary)=>result.finite&&result.glError===0&&result.center.every(Number.isFinite);
  let error:string|null=null,restoreError:string|null=null;
  try{
    for(const row of rows){
      row.status='incomplete';row.detail='Adapter pair is incomplete.';
      const angle=THREE.MathUtils.degToRad(row.angleDegrees);
      row.adapterOff=summarize(renderProbe({...settings,angle,adapter:false}));
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      if(!valid(row.adapterOff))throw new Error(`Adapter-off readback at ${row.angleDegrees}° was non-finite or reported a WebGL error.`);
      row.adapterOn=summarize(renderProbe({...settings,angle,adapter:true}));
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      if(!valid(row.adapterOn))throw new Error(`Adapter-on readback at ${row.angleDegrees}° was non-finite or reported a WebGL error.`);
      row.signedRgbDelta=row.adapterOn.center.map((value,index)=>value-row.adapterOff!.center[index]!);
      row.status='complete';row.detail='Available; adapter-on minus adapter-off linear-light center RGB.';
    }
  }catch(caught){
    error=caught instanceof Error?caught.message:String(caught);
    for(const row of rows)if(row.status!=='complete')row.detail=row.status==='incomplete'?error:`Not run because the comparison stopped: ${error}`;
  }finally{
    lightingMode=previousMode;
    try{
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      const restored=renderSelectedMode(tint);
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      if(!restored||!valid(restored))throw new Error('Restored view readback was non-finite or reported a WebGL error.');
    }catch(caught){restoreError=caught instanceof Error?caught.message:String(caught);}
  }
  const lifecycleError=contextReloadRequired?contextReloadMessage:disposed?'Leaf transmission lab is disposed':null;
  showReport({
    comparison:'Leaf rotations −45°, 0°, +45°; adapter on versus off',
    status:error||restoreError?'incomplete':'complete',measurementStatus:error?'incomplete':'complete',settings,shadowBlockerPreference:shadowPreference,rows,error,
    restoredView:{mode:previousMode,angleDegrees:THREE.MathUtils.radToDeg(previousAngle),status:restoreError?'failed':'restored',error:restoreError},
    interpretation:'Synthetic linear-light center RGB differences only; not physical transmittance or a pass/fail result. Each adapter pair uses the same captured settings. Direct fixtures stay behind the leaf; the hemisphere uses blue axis −Z, while ambient, SH LightProbe and the generated environment stay fixed. Leaf rotations are not calibrated physical incidence angles.',
  },{kind:'rotation',light,rows:rows.map(row=>({angleDegrees:row.angleDegrees,status:row.status,adapterOff:detachedSummaryEndpoint(row.adapterOff,lifecycleError),adapterOn:detachedSummaryEndpoint(row.adapterOn,lifecycleError),signedRgbDelta:!lifecycleError&&row.status==='complete'&&row.signedRgbDelta?.length===3&&row.signedRgbDelta.every(Number.isFinite)?[...row.signedRgbDelta]:null}))});
  if(contextReloadRequired||disposed)downloadReportButton.disabled=true;
  comparisonStatus.textContent=restoreError?'Rotation comparison ended, but restoring the previous view failed. See the detailed report below.':error?'Rotation comparison stopped before all pairs were complete. See the detailed report below.':'Rotation comparison complete. Three synthetic linear-light RGB pairs are in the report below.';
}
function compareFactorSeries(){
  if(disposed||contextReloadRequired||factorSeriesRunning)return;
  const previousMode=lightingMode;
  const captured={factor:factorInput.value,tint:tintInputs.map(input=>input.value),light:lightInput.value,angle:angleInput.value,normalMap:normalMapInput.checked,normalScale:normalScaleInput.value,shadowBlocker:shadowBlockerInput.checked};
  const tint=selectedTint(),light=selectedLight(),angle=selectedAngle(),normalMap=normalMapInput.checked,normalScale=selectedNormalScale(),shadows=selectedShadowBlocker(light);
  const settings={tint,light,angle,normalMap,normalScale,shadows,blocker:shadows,backLight:light!=='ambient'&&light!=='probe',backView:false};
  type Summary=Omit<ReturnType<typeof renderProbe>,'pixels'>;
  type Status='not-run'|'incomplete'|'failed'|'complete';
  type SeriesRow={factor:number;status:Status;adapterOn:Summary|null;signedRgbDelta:number[]|null;detail:string};
  const baseline:{status:Status;adapterOff:Summary|null;detail:string}={status:'not-run',adapterOff:null,detail:'Not run.'};
  const rows:SeriesRow[]=[0,.25,.5,.75,1].map(factor=>({factor,status:'not-run',adapterOn:null,signedRgbDelta:null,detail:'Not run.'}));
  const summarize=(result:ReturnType<typeof renderProbe>):Summary=>{const {pixels,...summary}=result;return summary;};
  const valid=(result:Summary)=>result.finite&&result.glError===0&&result.center.every(Number.isFinite);
  const assertAvailable=()=>{if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');};
  let error:string|null=null,restoreError:string|null=null;
  factorSeriesRunning=true;factorSeriesButton.disabled=true;
  try{
    baseline.status='incomplete';baseline.detail='Adapter-off baseline did not finish.';
    baseline.adapterOff=summarize(renderProbe({...settings,adapter:false,factor:0}));
    assertAvailable();
    if(!valid(baseline.adapterOff)){
      baseline.status='failed';throw new Error('Adapter-off baseline was non-finite or reported a WebGL error.');
    }
    baseline.status='complete';baseline.detail='One shared adapter-off baseline; its inactive factor is zero.';
    for(const row of rows){
      row.status='incomplete';row.detail='Adapter-on measurement did not finish.';
      row.adapterOn=summarize(renderProbe({...settings,adapter:true,factor:row.factor}));
      assertAvailable();
      if(!valid(row.adapterOn)){
        row.status='failed';throw new Error(`Adapter-on readback at factor ${row.factor} was non-finite or reported a WebGL error.`);
      }
      row.signedRgbDelta=row.adapterOn.center.map((value,index)=>value-baseline.adapterOff!.center[index]!);
      row.status='complete';row.detail='Available; adapter-on minus the shared adapter-off baseline, linear-light center RGB.';
    }
  }catch(caught){
    error=caught instanceof Error?caught.message:String(caught);
    if(baseline.status!=='complete')baseline.detail=error;
    for(const row of rows)if(row.status!=='complete')row.detail=row.status==='not-run'?`Not run because the series stopped: ${error}`:error;
  }finally{
    lightingMode=previousMode;
    factorInput.value=captured.factor;tintInputs.forEach((input,index)=>{input.value=captured.tint[index]!;});
    lightInput.value=captured.light;angleInput.value=captured.angle;normalMapInput.checked=captured.normalMap;
    normalScaleInput.value=captured.normalScale;shadowBlockerInput.checked=captured.shadowBlocker;
    try{
      assertAvailable();
      const restored=renderSelectedMode(tint);
      assertAvailable();
      if(!restored||!valid(restored))throw new Error('Restored view readback was non-finite or reported a WebGL error.');
    }catch(caught){restoreError=caught instanceof Error?caught.message:String(caught);}
    factorSeriesRunning=false;factorSeriesButton.disabled=disposed||contextReloadRequired;
  }
  // Restoration renders its own probe report; publish the series only afterwards.
  showReport({
    comparison:'Transmission factors 0, 0.25, 0.5, 0.75, 1 versus one adapter-off baseline',
    status:error||restoreError?'incomplete':'complete',measurementStatus:error?'incomplete':'complete',
    settings,shadowBlockerPreference:captured.shadowBlocker,baseline,rows,error,
    restoredView:{mode:previousMode,factor:Number(captured.factor),angleDegrees:THREE.MathUtils.radToDeg(angle),status:restoreError?'failed':'restored',error:restoreError},
    interpretation:'Synthetic linear-light center RGB differences only; not physical transmittance, a linearity test or a pass/fail result. One adapter-off baseline is followed serially by five adapter-on factors, with all other captured settings shared. Direct fixtures stay behind the leaf; the hemisphere uses blue axis −Z, while ambient, SH LightProbe and the generated environment stay fixed. The front camera is used throughout the series.',
  },{kind:'factor',light,baseline:{status:baseline.status,adapterOff:baseline.status==='complete'&&baseline.adapterOff?[...baseline.adapterOff.center]:null},rows:rows.map(row=>({factor:row.factor,status:row.status,adapterOn:row.status==='complete'&&row.adapterOn?[...row.adapterOn.center]:null,signedRgbDelta:row.signedRgbDelta?[...row.signedRgbDelta]:null}))});
  comparisonStatus.textContent=restoreError?'Factor series ended, but restoring the previous view failed. See the separate restoration error below.':error?'Factor series stopped before all measurements were complete. Failed, incomplete and unrun measurements are identified below.':'Factor series complete. Five synthetic linear-light center RGB comparisons are in the report below.';
}
function compareLeafFaces(){
  if(disposed||contextReloadRequired)return;
  const previousMode=lightingMode,factor=selectedFactor(),tint=selectedTint(),normalMap=normalMapInput.checked,normalScale=selectedNormalScale(),light=selectedLight(),angle=selectedAngle();
  const shadows=selectedShadowBlocker(light);
  type Summary=Omit<ReturnType<typeof renderProbe>,'pixels'>;
  let frontFace:Summary|null=null,backFace:Summary|null=null,error:string|null=null,restoreError:string|null=null;
  const summarize=(result:ReturnType<typeof renderProbe>)=>{const {pixels,...summary}=result;return summary;};
  try{
    frontFace=summarize(renderProbe({adapter:true,factor,tint,normalMap,normalScale,light,angle,shadows,blocker:shadows,backView:false,backLight:light!=='ambient'&&light!=='probe'}));
    if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
    backFace=summarize(renderProbe({adapter:true,factor,tint,normalMap,normalScale,light,angle,shadows,blocker:shadows,backView:true,backLight:false}));
    if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
  }catch(caught){error=caught instanceof Error?caught.message:String(caught);}
  finally{
    lightingMode=previousMode;
    try{
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      const restored=renderSelectedMode(tint);
      if(contextReloadRequired||disposed)throw new Error(contextReloadRequired?contextReloadMessage:'Leaf transmission lab is disposed');
      if(!restored||!restored.finite||restored.glError!==0||!restored.center.every(Number.isFinite))throw new Error('Restored view readback was non-finite or reported a WebGL error.');
    }catch(caught){restoreError=caught instanceof Error?caught.message:String(caught);}
  }
  const lifecycleError=contextReloadRequired?contextReloadMessage:disposed?'Leaf transmission lab is disposed':null;
  const valid=!lifecycleError&&frontFace?.finite===true&&backFace?.finite===true&&frontFace.glError===0&&backFace.glError===0&&frontFace.center.every(Number.isFinite)&&backFace.center.every(Number.isFinite);
  const delta=valid?backFace!.center.map((value,index)=>value-frontFace!.center[index]!):null;
  const interpretation=light==='probe'?'Synthetic fixed SH LightProbe diagnostic: only the camera reverses; SH coefficients stay fixed. Not a physical transmittance value or pass/fail result.':light==='hemi'?'Synthetic blue/orange hemisphere diagnostic: camera and hemisphere axis reverse together, from front camera with blue axis −Z to reversed camera with blue axis +Z. Orange remains opposite the blue axis. Not a physical transmittance value or pass/fail result.':light==='ambient'?'Synthetic diagnostic with only the camera reversed under the same uniform ambient illumination. Not a physical transmittance value or pass/fail result.':light==='environment'?'Synthetic diagnostic with the camera reversed under the same fixed generated environment; the environment does not reverse. Not a physical transmittance value or pass/fail result.':'Synthetic diagnostic with the camera and light reversed together to preserve backlighting; not a physical transmittance value or pass/fail result.';
  showReport({
    comparison:light==='probe'?'Fixed SH LightProbe leaf faces, reversed camera versus front camera':light==='hemi'?'Synthetic blue/orange hemisphere leaf faces, reversed camera and hemisphere axis versus front camera':light==='ambient'?'Uniform ambient leaf faces, reversed camera versus front camera':light==='environment'?'Fixed environment leaf faces, reversed camera versus front camera':'Back-lit leaf faces, reversed camera versus front camera',factor,normalMap,light,angleDegrees:THREE.MathUtils.radToDeg(angle),
    frontFace,backFace,
    signedRgbDelta:delta,
    deltaStatus:valid?'Available; back-face minus front-face linear-light center RGB.':`Unavailable: ${error??lifecycleError??'one or both readbacks were non-finite or reported a WebGL error'}.`,
    restoreError,
    interpretation,
  },{kind:'faces',light,interpretation,frontFace:detachedSummaryEndpoint(frontFace,lifecycleError),backFace:detachedSummaryEndpoint(backFace,lifecycleError),rows:[{status:valid?'complete':'incomplete',signedRgbDelta:delta}]});
  comparisonStatus.textContent=restoreError?(error?'Leaf-face comparison and view restoration failed. See the detailed report below.':'Leaf-face comparison finished, but restoring the previous view failed. See the report below.'):error?'Leaf-face comparison failed. See the detailed report below.':valid?`${light==='probe'?'LightProbe leaf-face':light==='hemi'?'Hemisphere leaf-face':light==='ambient'?'Ambient leaf-face':'Leaf-face'} comparison complete. Measurements are in the report below.`:'Leaf-face comparison completed, but a valid WebGL readback was unavailable. See the report below.';
}

downloadReportButton.addEventListener('click',()=>{
  if(!latestReport||disposed||contextReloadRequired)return;
  const json=latestReport;
  let url:string|undefined,anchor:HTMLAnchorElement|undefined,revokeTimer:number|undefined,released=false;
  const cleanup=()=>{
    if(released)return;
    released=true;pendingReportDownloadCleanups.delete(cleanup);
    try{anchor?.remove();}
    finally{
      try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
      finally{if(url!==undefined)URL.revokeObjectURL(url);}
    }
  };
  downloadStatus.textContent='Preparing report download…';
  try{
    url=URL.createObjectURL(new Blob([json],{type:'application/json'}));
    pendingReportDownloadCleanups.add(cleanup);
    anchor=document.createElement('a');anchor.href=url;anchor.download='thin-leaf-lighting-report.json';anchor.hidden=true;
    revokeTimer=window.setTimeout(cleanup,1000);
    document.body.append(anchor);
    try{anchor.click();}finally{anchor.remove();anchor=undefined;}
    downloadStatus.textContent='Download requested. The last report remains available.';
  }catch(error){
    try{cleanup();}catch{/* Preserve the download failure in the separate status. */}
    downloadStatus.textContent=`Report download failed: ${error instanceof Error?error.message:String(error)}. The last report is retained; retry download.`;
  }
});
document.querySelector('#front')!.addEventListener('click',()=>{lightingMode='front';renderSelectedModeFromUi();});
document.querySelector('#back')!.addEventListener('click',()=>{lightingMode='back';renderSelectedModeFromUi();});
document.querySelector('#baseline')!.addEventListener('click',()=>{lightingMode='baseline';renderSelectedModeFromUi();});
comparisonButton.addEventListener('click',compareBackLitTransmission);
faceComparisonButton.addEventListener('click',compareLeafFaces);
rotationComparisonButton.addEventListener('click',compareRotations);
factorSeriesButton.addEventListener('click',compareFactorSeries);
specularIsolationButton.addEventListener('click',compareSpecularIsolation);
resetFixtureButton.addEventListener('click',()=>{
  if(disposed||contextReloadRequired)return;
  lightInput.value='directional';lightingMode='front';factorInput.value='0';
  for(const input of tintInputs)input.value='1';
  normalMapInput.checked=false;normalScaleInput.value='1';shadowBlockerInput.checked=false;angleInput.value='0';
  fixtureLinkStatus.textContent='Fixture controls reset to defaults. The page URL still contains its original shared fixture; refreshing restores that link.';
  renderSelectedModeFromUi();
});
normalMapInput.addEventListener('change',renderSelectedModeFromUi);
function showControlDraftStatus(){
  if(disposed||contextReloadRequired||renderer.getContext().isContextLost())return;
  const text=latestReport===null
    ? report.textContent.trim()
      ? 'Controls are a draft. The visible report contains diagnostics from the last probe, but no valid report is available to download. Release the control to run a fresh selected-mode probe.'
      : 'Controls are a draft. No captured report is currently available to download. Release the control to run a fresh selected-mode probe.'
    : 'Controls are a draft. Rendered results, comparison and the downloadable report still refer to the prior capture. Release the control to run a fresh selected-mode probe.';
  if(comparisonStatus.textContent!==text)comparisonStatus.textContent=text;
}
normalScaleInput.addEventListener('change',renderSelectedModeFromUi);
normalScaleInput.addEventListener('input',()=>{normalScaleValue.value=selectedNormalScale().toFixed(2);showControlDraftStatus();});
shadowBlockerInput.addEventListener('change',renderSelectedModeFromUi);
lightInput.addEventListener('change',renderSelectedModeFromUi);
factorInput.addEventListener('change',renderSelectedModeFromUi);
factorInput.addEventListener('input',()=>{factorValue.value=selectedFactor().toFixed(2);showControlDraftStatus();});
for(const input of tintInputs){
  input.addEventListener('change',renderSelectedModeFromUi);
  input.addEventListener('input',()=>{updateTintReadouts(selectedTint());showControlDraftStatus();});
}
angleInput.addEventListener('change',renderSelectedModeFromUi);
angleInput.addEventListener('input',()=>{updateAngleReadout();showControlDraftStatus();});
restoreFixtureLink();
syncFixtureCopyAvailability();
renderSelectedModeFromUi();
