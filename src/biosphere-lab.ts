import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  biosphereAt, communityPlacements, generateBiosphere, habitatMembership, specimenTraits, BIOSPHERE_VERSION, MIN_DATE_MYR, MAX_DATE_MYR,
  type BiosphereWorld, type DatedBiosphere, type Habitat, type Membership, type PlanetProfile, type Species,
} from "./biosphere-model.ts";
import { createRockGeometry, createSpeciesGeometry } from "./biosphere-geometry.ts";
import { adjacentBiosphereEventDates, canGoToBiosphereHistoryEvent } from "./biosphere-event-dates.ts";
import { canReapplyBiosphereDate } from "./biosphere-retained-date.ts";
import { createBiosphereLabSnapshotArtifact } from "./biosphere-export-artifact.ts";
import "./biosphere-lab.css";

type Mode = "nursery" | "community" | "lineage";
type Stage = "juvenile" | "adult";
const $ = <T extends HTMLElement>(id:string) => document.getElementById(id) as T;
const htmlEscapeEntities: Readonly<Record<string, string>> = Object.freeze({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;" });
const esc=(v:string)=>v.replace(/[&<>"']/g,c=>htmlEscapeEntities[c]!);
const clone=<T>(value:T):T=>structuredClone(value);
function isWellFormedUtf16(value: string) {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(i + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
      i++;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}
const DEFAULT_BIOSPHERE_SEED="LETHRA-BIOSPHERE-01";
const seedInput=$("biosphere-seed") as HTMLInputElement, seedDraftNotice=$("seed-draft-notice"), profile=$("planet-profile") as HTMLSelectElement;
const discardSeedDraftButton=$("discard-seed-draft") as HTMLButtonElement,seedDiscardStatus=$("seed-discard-status");
const dateInput=$("date-myr") as HTMLInputElement, dateError=$("date-error"), habitatSelect=$("habitat-select") as HTMLSelectElement;
const reapplyRetainedDateButton=$("reapply-retained-date") as HTMLButtonElement,retainedDateHint=$("retained-date-hint");
function clearDateError(){dateError.textContent="";dateError.hidden=true;dateInput.removeAttribute("aria-invalid");}
function validCommunityDateDraft(value:string){
  const trimmed=value.trim();if(!trimmed)return false;
  const dateMyr=Number(trimmed);
  return Number.isFinite(dateMyr)&&Number.isInteger(dateMyr)&&dateMyr>=MIN_DATE_MYR&&dateMyr<=MAX_DATE_MYR;
}
dateInput.addEventListener("input",()=>{const wasInvalid=dateInput.getAttribute("aria-invalid")==="true";clearDateError();if(wasInvalid)$("status").textContent="Date changed. Apply it to validate.";syncMembershipCommunityControls();syncRetainedDateControl();});
const speciesSelect=$("species-select") as HTMLSelectElement, growthSelect=$("growth-stage") as HTMLSelectElement;
const speciesSearchInput=$("species-search") as HTMLInputElement,clearSpeciesSearchButton=$("clear-species-search") as HTMLButtonElement,speciesSearchCount=$("species-search-count");
const speciesOriginButton=$("go-to-species-origin") as HTMLButtonElement,speciesOriginHint=$("species-origin-hint");
const speciesExtinctionButton=$("go-to-species-extinction") as HTMLButtonElement,speciesExtinctionHint=$("species-extinction-hint");
const inspectParentSpeciesButton=$("inspect-parent-species") as HTMLButtonElement,parentSpeciesHint=$("parent-species-hint");
const childSpeciesSelect=$("child-species") as HTMLSelectElement,inspectChildSpeciesButton=$("inspect-child-species") as HTMLButtonElement,childSpeciesHint=$("child-species-hint");
const neutral=$("neutral-material") as HTMLInputElement, modeSelect=$("lab-mode") as HTMLSelectElement;
const focusSpeciesButton=$("focus-view") as HTMLButtonElement,focusSpeciesHint=$("focus-species-hint");
const firstComplexLifeButton=$("first-complex-life") as HTMLButtonElement,firstComplexLifeHint=$("first-complex-life-hint");
const microbialEraButton=document.querySelector<HTMLButtonElement>('[data-era="microbial"]')!,microbialEraHint=$("microbial-era-hint");
const copyWorldDateLinkButton=$("copy-world-date-link") as HTMLButtonElement,worldDateLinkInput=$("world-date-link") as HTMLInputElement,worldDateLinkStatus=$("world-date-link-status");
const copyInspectionLinkButton=$("copy-inspection-link") as HTMLButtonElement,inspectionLinkInput=$("inspection-link") as HTMLInputElement,inspectionLinkStatus=$("inspection-link-status");
const historyEventSelect=$("history-event-select") as HTMLSelectElement,goToHistoryEventButton=$("go-to-history-event") as HTMLButtonElement;
const historyEventKindSelect=$("history-event-kind") as HTMLSelectElement;
const filterEventDateNavigation=$("filter-event-date-navigation") as HTMLInputElement;
let selectedHistoryEventKind="";
const previousEventDateButton=$("previous-event-date") as HTMLButtonElement,nextEventDateButton=$("next-event-date") as HTMLButtonElement,eventDateNavigationHint=$("event-date-navigation-hint");
const eventsAtAppliedDate=$("events-at-applied-date"),eventsAtAppliedDateStatus=$("events-at-applied-date-status");
const saveLineageSvgButton=$("save-lineage-svg") as HTMLButtonElement,lineageSvgStatus=$("lineage-svg-status");
const lineageScopeSelect=$("lineage-scope") as HTMLSelectElement,lineageScopeStatus=$("lineage-scope-status");
const revealSelectedLineageRowButton=$("reveal-selected-lineage-row") as HTMLButtonElement;
const communityComposition=$("community-composition"),communityCompositionRows=$("community-composition-rows"),communityCompositionTable=$("community-composition-table"),communityCompositionStatus=$("community-composition-status");
const previousCommunityRepresentationButton=$("previous-community-representation") as HTMLButtonElement,nextCommunityRepresentationButton=$("next-community-representation") as HTMLButtonElement,communityRepresentationStatus=$("community-representation-status");
const communityRepresentationDetails=$("community-representation-details"),communityRepresentationDetailValues=["community-placement-id","community-placement-variant","community-placement-x","community-placement-z","community-placement-scale"].map(id=>$(id));

const scene=new THREE.Scene(); scene.background=new THREE.Color("#07110e"); scene.fog=null;
const camera=new THREE.PerspectiveCamera(48,innerWidth/innerHeight,.1,240);
let renderer:THREE.WebGLRenderer;
try{renderer=new THREE.WebGLRenderer({antialias:true,powerPreference:"high-performance"});}
catch(cause){const detail=cause instanceof Error?cause.message:String(cause);$("status").textContent=`WebGL unavailable. Biosphere Lab controls are disabled. ${detail}`;document.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLButtonElement>("input,select,button").forEach(control=>{control.disabled=true;});throw cause;}
renderer.setPixelRatio(Math.min(devicePixelRatio,1.65)); renderer.setSize(innerWidth,innerHeight); renderer.outputColorSpace=THREE.SRGBColorSpace; renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12; $("viewport").append(renderer.domElement);
renderer.domElement.tabIndex=0;
renderer.domElement.setAttribute("aria-label","Interactive biosphere preview");
renderer.domElement.setAttribute("aria-describedby","biosphere-camera-help");
// GPU availability is independent of the generated world and its validation state.
const rendererStatus=$("renderer-status");
let previewState:"available"|"unavailable"|"rebuilding"|"restored"="available",renderedTriangles=0;
// A rejected date draft can leave a valid committed preview while ready is false.
// Rebuilds invalidate this flag before changing the scene; only a ready view's
// successful render can establish a new measurement.
let rendererFresh=false;
// Drawing is independent of metric freshness: even a failed view may need a
// redraw, while an unchanged committed view can retain valid measurements.
let renderDirty=true,previewPageDeparted=false;
function invalidateRendererFreshness(){renderDirty=true;rendererFresh=false;const counter=$("render-triangles");if(counter&&counter.textContent!=="Unavailable")counter.textContent="Unavailable";}
function markPreviewUnavailable(){
  previewState="unavailable";
  syncRevealSelectedLineageRowControl();
  invalidateRendererFreshness();
  syncMembershipCommunityControls();
  const counter=$("render-triangles");if(counter&&counter.textContent!=="Unavailable")counter.textContent="Unavailable";
  rendererStatus.textContent="3D preview unavailable: WebGL context lost. Waiting for the browser to restore the preview.";
  noteJsonExportStateChange();
}
function rendererDiagnostics(){
  // Loss can be observed before the browser dispatches webglcontextlost.
  if(renderer.getContext().isContextLost())markPreviewUnavailable();
  const available=rendererFresh&&previewState!=="unavailable"&&previewState!=="rebuilding";
  return {previewState,fresh:rendererFresh,calls:available?renderer.info.render.calls:null,triangles:available?renderer.info.render.triangles:null,memory:{geometries:available?renderer.info.memory.geometries:null,textures:available?renderer.info.memory.textures:null}};
}
renderer.domElement.addEventListener("webglcontextlost",event=>{
  event.preventDefault();
  markPreviewUnavailable();
});
renderer.domElement.addEventListener("webglcontextrestored",()=>{
  previewState="rebuilding";
  syncRevealSelectedLineageRowControl();
  invalidateRendererFreshness();
  syncMembershipCommunityControls();
  rendererStatus.textContent="WebGL context restored. Rebuilding the 3D preview…";
  noteJsonExportStateChange();
});
const captionNode=document.querySelector<HTMLElement>(".caption")!;
const captionHome=document.createComment("Biosphere caption original position");
captionNode.before(captionHome);
function syncLineageCaptionPlacement(){
  const lineagePanel=$("lineage-main-panel");
  if(innerWidth<=560&&!lineagePanel.hidden){
    if(captionNode.parentElement!==lineagePanel)lineagePanel.insertBefore(captionNode,$("lineage-graph"));
  }else if(captionNode.parentNode!==captionHome.parentNode)captionHome.after(captionNode);
}
let rendererWidth=0,rendererHeight=0;
function layoutRenderer(){
  syncLineageCaptionPlacement();
  const viewport=$("viewport");
  viewport.style.top="0";viewport.style.bottom="0";
  if(innerWidth>850)viewport.style.right="370px";
  else if(innerWidth>560){
    viewport.style.right="309px";
    const headerBottom=document.querySelector<HTMLElement>(".topbar")!.getBoundingClientRect().bottom;
    const captionTop=document.querySelector<HTMLElement>(".caption")!.getBoundingClientRect().top;
    const footerTop=document.querySelector<HTMLElement>("footer")!.getBoundingClientRect().top;
    const top=Math.max(0,Math.min(headerBottom,innerHeight-1));
    const bottomEdge=Math.max(top+1,Math.min(captionTop,footerTop));
    viewport.style.top=`${top}px`;viewport.style.bottom=`${Math.max(0,innerHeight-bottomEdge)}px`;
  }
  else{
    viewport.style.right="0";
    const headerBottom=document.querySelector<HTMLElement>(".topbar")!.getBoundingClientRect().bottom;
    const lineagePanel=$("lineage-main-panel");
    const lineageBottom=lineagePanel.hidden?0:lineagePanel.getBoundingClientRect().bottom;
    const captionBottom=captionNode.parentElement===lineagePanel?lineageBottom:captionNode.getBoundingClientRect().bottom;
    const panelTop=document.querySelector<HTMLElement>(".side-panel")!.getBoundingClientRect().top;
    const footerTop=document.querySelector<HTMLElement>("footer")!.getBoundingClientRect().top;
    const top=Math.max(0,Math.min(Math.max(headerBottom,captionBottom,lineageBottom),innerHeight-1));
    const bottomEdge=Math.max(top+1,Math.min(panelTop,footerTop));
    viewport.style.top=`${top}px`;viewport.style.bottom=`${Math.max(0,innerHeight-bottomEdge)}px`;
  }
  const width=Math.max(1,viewport.clientWidth),height=Math.max(1,viewport.clientHeight),aspect=width/height;
  const sizeChanged=width!==rendererWidth||height!==rendererHeight,projectionChanged=camera.aspect!==aspect;
  if(sizeChanged||projectionChanged){
    invalidateRendererFreshness();camera.aspect=aspect;camera.updateProjectionMatrix();
    if(sizeChanged){renderer.setSize(width,height);rendererWidth=width;rendererHeight=height;}
    noteJsonExportStateChange();
  }
}
const controls=new OrbitControls(camera,renderer.domElement); controls.enableDamping=true; controls.dampingFactor=.07; controls.minDistance=4; controls.maxDistance=130; controls.maxPolarAngle=Math.PI*.495;
function rendererViewSignature(){return JSON.stringify({position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),projection:camera.projectionMatrix.elements});}
let rendererViewState=rendererViewSignature();
function syncRendererViewFreshness(){const next=rendererViewSignature();if(next!==rendererViewState){rendererViewState=next;invalidateRendererFreshness();}}
controls.addEventListener("change",()=>{syncRendererViewFreshness();noteJsonExportStateChange();});
function cameraInputAvailable(){return controls.enabled&&ready&&hasGeneratedWorld&&!document.hidden&&previewState==="available"&&!renderer.getContext().isContextLost();}
// Capture precedes OrbitControls' key listener, including throughout preview recovery.
renderer.domElement.addEventListener("keydown",event=>{
  const arrowKey=["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(event.code);
  const plainPageKey=(event.code==="PageUp"||event.code==="PageDown")&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey;
  if((!arrowKey&&!plainPageKey)||cameraInputAvailable())return;
  event.preventDefault();event.stopImmediatePropagation();
},{capture:true});
controls.listenToKeyEvents(renderer.domElement);
renderer.domElement.addEventListener("keydown",event=>{
  if(!cameraInputAvailable()||!controls.enableZoom||(event.code!=="PageUp"&&event.code!=="PageDown")||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  event.preventDefault();
  camera.position.sub(controls.target).multiplyScalar(event.code==="PageUp" ? .9 : 1.1).clampLength(controls.minDistance,controls.maxDistance).add(controls.target);
  controls.update();syncRendererViewFreshness();
});
scene.add(new THREE.HemisphereLight("#d9edff","#344a2b",3.1)); scene.add(new THREE.AmbientLight("#809777",.85)); const sun=new THREE.DirectionalLight("#ffe4ba",4.2); sun.position.set(-28,52,24); scene.add(sun);
const bedGeometry=new THREE.PlaneGeometry(64,64), bedMaterial=new THREE.MeshStandardMaterial({color:"#33452c",roughness:1}), bed=new THREE.Mesh(bedGeometry,bedMaterial); bed.rotation.x=-Math.PI/2; bed.position.y=-.025; scene.add(bed);
const grid:number[]=[]; for(let m=-32;m<=32;m+=8)grid.push(m,.002,-32,m,.002,32,-32,.002,m,32,.002,m);
const gridGeometry=new THREE.BufferGeometry(); gridGeometry.setAttribute("position",new THREE.Float32BufferAttribute(grid,3)); const gridLine=new THREE.LineSegments(gridGeometry,new THREE.LineBasicMaterial({color:"#91ae86",transparent:true,opacity:.28})); scene.add(gridLine);
const content=new THREE.Group(); scene.add(content);

let world:BiosphereWorld, dated:DatedBiosphere, mode:Mode="nursery", habitatId="", selectedSpeciesId="", placements:ReturnType<typeof communityPlacements>=[], memberships:Membership[]=[];
let lastGeneratedSeed:string|null=null,hasGeneratedWorld=false,worldDateLinkRequest=0,seedDraftError="";
let inspectionLinkRequest=0,inspectionLinkState:string|null|undefined;
function retainedDateTarget(){
  return lastGeneratedSeed!==null&&dated&&Number.isInteger(dated.dateMyr)&&dated.dateMyr>=MIN_DATE_MYR&&dated.dateMyr<=MAX_DATE_MYR?dated.dateMyr:undefined;
}
function syncRetainedDateControl(){
  const retainedDate=retainedDateTarget();
  reapplyRetainedDateButton.disabled=!canReapplyBiosphereDate(retainedDate,dateInput.value,dateInput.getAttribute("aria-invalid")==="true",ready);
  reapplyRetainedDateButton.textContent=retainedDate===undefined?"Reapply retained date":`Reapply retained date · ${retainedDate} Myr`;
  const text=retainedDate===undefined?"Generate a valid current biosphere before reapplying a retained date.":`Retained date: ${retainedDate} Myr. Reapplies this date through normal date validation and view rebuilding; it does not restore a prior rendered scene. Available when the date draft differs, date validation is flagged, or the generated view needs recovery.`;
  if(retainedDateHint.textContent!==text)retainedDateHint.textContent=text;
}
type ReplayCopyChannel={cancel?:()=>void;resumePending?:boolean};
const worldDateLinkCopy:ReplayCopyChannel={},inspectionLinkCopy:ReplayCopyChannel={};
function syncSeedDraftNotice(){
  discardSeedDraftButton.disabled=lastGeneratedSeed===null||seedInput.value===lastGeneratedSeed;
  seedDiscardStatus.textContent="";
  const requestedSeed=seedInput.value.trim()||DEFAULT_BIOSPHERE_SEED,pending=lastGeneratedSeed!==null&&requestedSeed!==lastGeneratedSeed;
  const hidden=!pending&&!seedDraftError;
  if(seedDraftNotice.hidden!==hidden)seedDraftNotice.hidden=hidden;
  const text=[pending?`Unapplied seed. View and JSON export still use ${lastGeneratedSeed}. Select Regenerate to apply.`:"",
    seedDraftError?`Regeneration rejected: ${seedDraftError}${lastGeneratedSeed!==null?" The current biosphere and preview remain unchanged.":""}`:""].filter(Boolean).join(" ");
  if(seedDraftNotice.textContent!==text)seedDraftNotice.textContent=text;
}
function handleSeedDraftInput(){if(seedDraftError)seedDraftError="";syncSeedDraftNotice();}
function discardSeedDraft(){
  if(lastGeneratedSeed===null||seedInput.value===lastGeneratedSeed){syncSeedDraftNotice();return;}
  seedInput.value=lastGeneratedSeed;
  seedDraftError="";
  syncSeedDraftNotice();
  seedDiscardStatus.textContent="Seed draft discarded. Restored the last generated seed.";
}
// Community always renders adults; keep the inspection preference separately.
let preferredGrowthStage:Stage="adult";
const growthStage=():Stage=>mode==="community"?"adult":preferredGrowthStage;
let ready=false,error="",restoreReadyAfterViewFailure=false,accountedBytes=0, geometryValidation={checked:0,failures:[] as string[]};
// Placement records become inspectable only after the entire view build succeeds.
let communityCompositionApplied=false;
let communityRepresentationIndex=0;
let activeView:"ground"|"overhead"|"focus"="ground";
let prototypes=new Map<string,THREE.BufferGeometry>(), materials=new Map<string,THREE.MeshStandardMaterial>();
const instanceTransform=new THREE.Object3D();

function syncWorldDateLinkControl(){
  syncLineageSvgControl();
  worldDateLinkCopy.cancel?.();
  worldDateLinkRequest++;
  const disabled=!ready;
  if(copyWorldDateLinkButton.disabled!==disabled)copyWorldDateLinkButton.disabled=disabled;
  if(!worldDateLinkInput.hidden)worldDateLinkInput.hidden=true;
  const statusText=ready?`Link target: ${world.seed} · ${world.profile} · ${dated.dateMyr} Myr.`:"Generate a valid biosphere to copy its world/date link.";
  if(worldDateLinkStatus.textContent!==statusText)worldDateLinkStatus.textContent=statusText;
  syncInspectionLinkControl();
}
const inspectionReplayKeys=["inspection","selectedSpeciesId","mode","habitatId","preferredGrowthStage","neutralMaterial"] as const;
type InspectionReplay={mode?:Mode;selectedSpeciesId?:string;habitatId?:string;preferredGrowthStage?:Stage;neutralMaterial?:boolean};
function readStartupWorldDateReplay(){
  const params=new URLSearchParams(location.search),issues:string[]=[],validProfiles=new Set<PlanetProfile>(["temperate","arid","cold","airless"]);
  const readWorldParameter=(key:"seed"|"profile"|"dateMyr")=>{const values=params.getAll(key);if(values.length>1){issues.push(key);return null;}return values[0]??null;};
  const seed=readWorldParameter("seed"),profileValue=readWorldParameter("profile"),dateValue=readWorldParameter("dateMyr");
  let date:number|undefined,versionNotice="";
  // Replay must preserve the exact seed through text-input sanitization and Regenerate trimming.
  if(seed!==null){if(!seed||seed!==seed.trim()||seed.length>80||/[\x00-\x1f\x7f]/.test(seed))issues.push("seed");else seedInput.value=seed;}
  if(profileValue!==null){if(validProfiles.has(profileValue as PlanetProfile))profile.value=profileValue;else issues.push("profile");}
  if(dateValue!==null){const parsed=Number(dateValue);if(!/^-?\d+$/.test(dateValue)||!Number.isSafeInteger(parsed)||parsed<MIN_DATE_MYR||parsed>MAX_DATE_MYR)issues.push("dateMyr");else date=parsed;}
  const replayVersion=params.getAll("biosphereVersion"),hasWorldReplay=["seed","profile","dateMyr"].some(key=>params.has(key));
  if(replayVersion.length>1)issues.push("biosphereVersion");
  else if(hasWorldReplay&&replayVersion.length===0)versionNotice=` This saved link has no biosphere version; showing ${BIOSPHERE_VERSION}, so historical identities cannot be confirmed.`;
  else if(replayVersion.length===1&&replayVersion[0]!==BIOSPHERE_VERSION)versionNotice=` This link uses ${replayVersion[0]||"an unknown biosphere version"}; showing ${BIOSPHERE_VERSION}, so species identities and histories may differ.`;
  let inspection:InspectionReplay|undefined;
  const identitiesStable=replayVersion.length===1&&replayVersion[0]===BIOSPHERE_VERSION;
  if(params.has("inspection")){
    // Inspection needs an unambiguous applied world/date before presentation is restored.
    const completeWorld=["seed","profile","dateMyr"].every(key=>params.getAll(key).length===1)&&date!==undefined&&!issues.some(key=>key==="seed"||key==="profile"||key==="dateMyr");
    if(params.getAll("inspection").length!==1||params.get("inspection")!=="1"||!completeWorld)issues.push("inspection");
    else{
      inspection={};
      const read=(key:typeof inspectionReplayKeys[number])=>{const values=params.getAll(key);if(values.length>1){issues.push(key);return null;}return values[0]??null;};
      const replayMode=read("mode"),stage=read("preferredGrowthStage"),neutralMaterial=read("neutralMaterial");
      if(replayMode!==null){if(replayMode==="nursery"||replayMode==="community"||replayMode==="lineage")inspection.mode=replayMode;else issues.push("mode");}
      if(stage!==null){if(stage==="adult"||stage==="juvenile")inspection.preferredGrowthStage=stage;else issues.push("preferredGrowthStage");}
      if(neutralMaterial!==null){if(neutralMaterial==="true"||neutralMaterial==="false")inspection.neutralMaterial=neutralMaterial==="true";else issues.push("neutralMaterial");}
      const speciesId=read("selectedSpeciesId"),replayHabitatId=read("habitatId");
      if(identitiesStable){if(speciesId!==null)inspection.selectedSpeciesId=speciesId;if(replayHabitatId!==null)inspection.habitatId=replayHabitatId;}
      else versionNotice+=" Saved inspection species and habitat identities were not restored because the biosphere version could not be matched.";
    }
  }
  return {date,issues,versionNotice,inspection};
}
function committedWorldDateUrl(){
  const url=new URL(location.href);for(const key of inspectionReplayKeys)url.searchParams.delete(key);url.searchParams.set("seed",world.seed);url.searchParams.set("profile",world.profile);url.searchParams.set("dateMyr",String(dated.dateMyr));url.searchParams.set("biosphereVersion",BIOSPHERE_VERSION);return url.href;
}
function committedInspectionUrl(){
  const url=new URL(committedWorldDateUrl());url.searchParams.set("inspection","1");url.searchParams.set("selectedSpeciesId",selectedSpeciesId);url.searchParams.set("mode",mode);url.searchParams.set("habitatId",habitatId);url.searchParams.set("preferredGrowthStage",preferredGrowthStage);url.searchParams.set("neutralMaterial",String(neutral.checked));return url.href;
}
function syncInspectionLinkControl(){
  const state=ready?committedInspectionUrl():null;
  const disabled=!ready;
  if(copyInspectionLinkButton.disabled!==disabled)copyInspectionLinkButton.disabled=disabled;
  if(state===inspectionLinkState)return;
  inspectionLinkCopy.cancel?.();
  inspectionLinkState=state;inspectionLinkRequest++;inspectionLinkInput.hidden=true;
  inspectionLinkStatus.textContent=ready?`Inspection target: ${world.seed} · ${dated.dateMyr} Myr · ${mode}.`:"Generate a valid biosphere to copy its inspection link.";
}
function copyWorldDateLink(){
  worldDateLinkCopy.cancel?.();
  if(!ready){worldDateLinkStatus.textContent=`Copy unavailable. Apply a valid date or regenerate first${error?`: ${error}`:"."}`;return;}
  const request=++worldDateLinkRequest,url=committedWorldDateUrl();worldDateLinkStatus.textContent="Copying applied world/date link…";
  const current=()=>request===worldDateLinkRequest&&ready&&committedWorldDateUrl()===url;
  copyReplayLink(url,copyWorldDateLinkButton,worldDateLinkInput,worldDateLinkStatus,current,"Applied world/date link copied.",worldDateLinkCopy);
}
function copyInspectionLink(){
  inspectionLinkCopy.cancel?.();
  if(!ready){inspectionLinkStatus.textContent=`Copy unavailable. Apply a valid date or regenerate first${error?`: ${error}`:"."}`;return;}
  const request=++inspectionLinkRequest,url=committedInspectionUrl();inspectionLinkStatus.textContent="Copying applied inspection link…";
  const current=()=>request===inspectionLinkRequest&&ready&&committedInspectionUrl()===url;
  copyReplayLink(url,copyInspectionLinkButton,inspectionLinkInput,inspectionLinkStatus,current,"Applied inspection link copied. Camera is not included.",inspectionLinkCopy);
}
function copyReplayLink(url:string,button:HTMLButtonElement,input:HTMLInputElement,status:HTMLElement,current:()=>boolean,success:string,channel:ReplayCopyChannel){
  channel.cancel?.();channel.resumePending=false;
  let ownsCopyFocus=document.activeElement===button,settled=false,deadline:number|undefined;
  const releaseCopyFocus=()=>{ownsCopyFocus=false;};
  const cancel=()=>{
    settled=true;
    if(deadline!==undefined)window.clearTimeout(deadline);
    deadline=undefined;button.removeEventListener("blur",releaseCopyFocus);
    if(channel.cancel===cancel)channel.cancel=undefined;
  };
  const finish=(result:"success"|"unavailable"|"timeout")=>{
    if(settled)return;
    cancel();
    if(!current())return;
    if(result==="success"){input.hidden=true;status.textContent=success;return;}
    const reason=result==="timeout"?"Clipboard did not respond within 15 seconds.":"Clipboard unavailable.";
    input.value=url;input.hidden=false;
    if(ownsCopyFocus&&document.activeElement===button){
      input.focus();input.select();status.textContent=`${reason} The link is selected so you can copy it.`;
    }else status.textContent=`${reason} The link is available for manual copying.`;
  };
  channel.cancel=cancel;
  button.addEventListener("blur",releaseCopyFocus,{once:true});
  try{
    if(!navigator.clipboard?.writeText){finish("unavailable");return;}
    deadline=window.setTimeout(()=>finish("timeout"),15_000);
    Promise.resolve(navigator.clipboard.writeText(url)).then(()=>finish("success"),()=>finish("unavailable"));
  }catch{
    finish("unavailable");
  }
}
window.addEventListener("pagehide",()=>{
  previewPageDeparted=true;renderDirty=true;
  worldDateLinkRequest++;inspectionLinkRequest++;
  if(worldDateLinkCopy.cancel)worldDateLinkCopy.resumePending=true;
  if(inspectionLinkCopy.cancel)inspectionLinkCopy.resumePending=true;
  worldDateLinkCopy.cancel?.();inspectionLinkCopy.cancel?.();
});
window.addEventListener("pageshow",()=>{
  previewPageDeparted=false;renderDirty=true;
  for(const [channel,status,pendingLabel] of [
    [worldDateLinkCopy,worldDateLinkStatus,"Copying applied world/date link…"],
    [inspectionLinkCopy,inspectionLinkStatus,"Copying applied inspection link…"],
  ] as const){
    if(channel.resumePending&&!channel.cancel&&status.textContent===pendingLabel){
      status.textContent="Page restored. The clipboard result is unknown; check your clipboard or copy this link again.";
    }
    channel.resumePending=false;
  }
});
function restoreStartupInspection(replay:InspectionReplay,issues:string[]){
  if(!ready)return;
  if(replay.selectedSpeciesId!==undefined){
    if(world.species.some(species=>species.id===replay.selectedSpeciesId)||(replay.selectedSpeciesId===""&&world.species.length===0))selectedSpeciesId=replay.selectedSpeciesId;
    else issues.push("selectedSpeciesId");
  }
  if(replay.habitatId!==undefined){
    if(world.habitats.some(habitat=>habitat.id===replay.habitatId)||(replay.habitatId===""&&world.habitats.length===0))habitatId=replay.habitatId;
    else issues.push("habitatId");
  }
  if(replay.mode!==undefined)mode=replay.mode;
  if(replay.preferredGrowthStage!==undefined)preferredGrowthStage=replay.preferredGrowthStage;
  if(replay.neutralMaterial!==undefined)neutral.checked=replay.neutralMaterial;
  updateSelections();buildView();
}

function geometryBytes(g:THREE.BufferGeometry){let bytes=g.index?.array.byteLength??0; for(const attr of Object.values(g.attributes))bytes+=attr.array.byteLength; return bytes;}
function validate(name:string,g:THREE.BufferGeometry){
  geometryValidation.checked++; const p=g.getAttribute("position") as THREE.BufferAttribute|undefined, n=g.getAttribute("normal") as THREE.BufferAttribute|undefined;
  if(!p||!n){geometryValidation.failures.push(`${name}: missing position or normal`);return;}
  if(p.itemSize!==3||n.itemSize!==3||p.count!==n.count){geometryValidation.failures.push(`${name}: invalid position or normal shape`);return;}
  for(const a of [p,n])for(let i=0;i<a.count;i++)for(let j=0;j<a.itemSize;j++)if(!Number.isFinite(a.getComponent(i,j))){geometryValidation.failures.push(`${name}: non-finite attribute`);return;}
  if(g.index&&g.index.itemSize!==1){geometryValidation.failures.push(`${name}: invalid index shape`);return;}
  const indexAttribute=g.index,indexArray=indexAttribute?.array;
  if(indexAttribute&&((indexAttribute as THREE.BufferAttribute&{isFloat16BufferAttribute?:boolean}).isFloat16BufferAttribute||!(indexArray instanceof Uint8Array||indexArray instanceof Uint8ClampedArray||indexArray instanceof Uint16Array||indexArray instanceof Uint32Array))){geometryValidation.failures.push(`${name}: unsupported index storage`);return;}
  const indices=g.index?.array,indexCount=indices?.length??p.count; if(indexCount===0){geometryValidation.failures.push(`${name}: no triangles`);return;} if(indexCount%3){geometryValidation.failures.push(`${name}: incomplete triangle`);return;}
  const ab=new THREE.Vector3(),ac=new THREE.Vector3(); for(let i=0;i<indexCount;i+=3){const a=indices?indices[i]:i,b=indices?indices[i+1]:i+1,c=indices?indices[i+2]:i+2;if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c)||a<0||b<0||c<0||a>=p.count||b>=p.count||c>=p.count){geometryValidation.failures.push(`${name}: invalid triangle index`);return;}const ax=p.getX(a),ay=p.getY(a),az=p.getZ(a);ab.set(p.getX(b)-ax,p.getY(b)-ay,p.getZ(b)-az);ac.set(p.getX(c)-ax,p.getY(c)-ay,p.getZ(c)-az);if(ab.cross(ac).lengthSq()<1e-12){geometryValidation.failures.push(`${name}: degenerate triangle`);return;}}
}
function disposeContent(){content.traverse(o=>{const instance=o as THREE.InstancedMesh;if(instance.isInstancedMesh)instance.dispose();});content.clear(); for(const g of prototypes.values())g.dispose(); prototypes.clear(); for(const m of materials.values())m.dispose(); materials.clear();}
function material(key:string){const current=materials.get(key);if(current)return current;const isNeutral=neutral.checked,m=new THREE.MeshStandardMaterial({color:isNeutral?"#bec5b9":"#fff",vertexColors:!isNeutral,roughness:.9,metalness:0,flatShading:true,side:THREE.DoubleSide});materials.set(key,m);return m;}
function speciesGeometry(species:Species,variant:number,stage:Stage){const key=`s:${species.id}:${variant}:${stage}`;let g=prototypes.get(key);if(!g){g=createSpeciesGeometry(species,variant,stage);validate(key,g);prototypes.set(key,g);}return g;}
function rockGeometry(rock:BiosphereWorld["rocks"][number],variant:number){const key=`r:${rock.id}:${variant}`;let g=prototypes.get(key);if(!g){g=createRockGeometry(rock,variant);validate(key,g);prototypes.set(key,g);}return g;}
function mesh(g:THREE.BufferGeometry,key:string,x:number,z:number,rot=0,scale=1){const m=new THREE.Mesh(g,material(key));m.position.set(x,0,z);m.rotation.y=rot;m.scale.setScalar(scale);content.add(m);}
function instanced(g:THREE.BufferGeometry,key:string,items:{x:number;z:number;rotation:number;scale:number}[]){const instance=new THREE.InstancedMesh(g,material(key),items.length);instance.frustumCulled=false;for(let i=0;i<items.length;i++){const p=items[i];instanceTransform.position.set(p.x,0,p.z);instanceTransform.rotation.set(0,p.rotation,0);instanceTransform.scale.setScalar(p.scale);instanceTransform.updateMatrix();instance.setMatrixAt(i,instanceTransform.matrix);}instance.instanceMatrix.needsUpdate=true;content.add(instance);}
function selected(){return world.species.find(s=>s.id===selectedSpeciesId)??world.species[0];}
function speciesAtDate(s:Species){return s.birthMyr<=dated.dateMyr&&(s.deathMyr===null||dated.dateMyr<s.deathMyr);}
function populationEligible(s:Species){return dated.surfaceAvailable&&dated.stage==="complex"&&speciesAtDate(s);}
function selectedCommunityPlacements(){
  if(mode!=="community"||!communityCompositionApplied||!hasGeneratedWorld)return [];
  const species=world.species.find(candidate=>candidate.id===selectedSpeciesId);
  return species&&populationEligible(species)?placements.filter(placement=>placement.speciesId===species.id):[];
}
function selectedCommunityPlacement(){return selectedCommunityPlacements()[communityRepresentationIndex];}
function syncCommunityRepresentationControls(){
  const current=selectedCommunityPlacements(),dateDraftValid=validCommunityDateDraft(dateInput.value),available=!!current[communityRepresentationIndex]&&dateDraftValid&&cameraInputAvailable();
  const previousDisabled=!available||communityRepresentationIndex===0;
  if(previousCommunityRepresentationButton.disabled!==previousDisabled)previousCommunityRepresentationButton.disabled=previousDisabled;
  const nextDisabled=!available||communityRepresentationIndex>=current.length-1;
  if(nextCommunityRepresentationButton.disabled!==nextDisabled)nextCommunityRepresentationButton.disabled=nextDisabled;
  const statusText=!communityCompositionApplied||mode!=="community"?"Apply a valid community view to browse representations.":!current.length?"The selected species has no representation in this community.":`Representation ${communityRepresentationIndex+1} of ${current.length}.${available?"":!dateDraftValid?" Invalid date draft; correct it to browse representations.":" Camera navigation unavailable; apply a valid date and restore the foreground preview."}`;
  if(communityRepresentationStatus.textContent!==statusText)communityRepresentationStatus.textContent=statusText;
  // Applied CPU placement data remains inspectable when camera input is unavailable.
  const placement=current[communityRepresentationIndex];
  const detailsAvailable=!!placement&&typeof placement.id==="string"&&placement.id.trim().length>0&&placement.rockId===null&&Number.isInteger(placement.variant)&&placement.variant>=0&&placement.variant<4&&Number.isFinite(placement.x)&&Number.isFinite(placement.z)&&Number.isFinite(placement.rotation)&&Number.isFinite(placement.scale)&&placement.scale>0;
  const values=detailsAvailable?[placement.id,String(placement.variant),placement.x.toFixed(3),placement.z.toFixed(3),placement.scale.toFixed(3)]:["","","","",""];
  for(let index=0;index<communityRepresentationDetailValues.length;index++){
    const node=communityRepresentationDetailValues[index];
    if(node.textContent!==values[index])node.textContent=values[index];
  }
  if(communityRepresentationDetails.hidden===detailsAvailable)communityRepresentationDetails.hidden=!detailsAvailable;
}
function navigateCommunityRepresentation(direction:-1|1){
  const current=selectedCommunityPlacements(),next=communityRepresentationIndex+direction;
  if(!validCommunityDateDraft(dateInput.value)||!cameraInputAvailable()||!current[communityRepresentationIndex]||next<0||next>=current.length){syncCommunityRepresentationControls();return;}
  communityRepresentationIndex=next;setView("focus");syncCommunityRepresentationControls();noteJsonExportStateChange();
}
function canFocusSpecies(){return mode==="community"?!!selectedCommunityPlacement():!!selected()&&dated.stage==="complex";}
function canInspectMembershipCommunity(){return validCommunityDateDraft(dateInput.value)&&ready&&previewState==="available"&&!renderer.getContext().isContextLost();}
function syncMembershipCommunityControls(){
  syncCommunityCompositionControls();
  for(const button of $("membership-list").querySelectorAll<HTMLButtonElement>("button[data-community-habitat-id]")){
    const disabled=!canInspectMembershipCommunity()||!world?.habitats.some(habitat=>habitat.id===button.dataset.communityHabitatId);
    if(button.disabled!==disabled)button.disabled=disabled;
  }
}
function syncCommunityCompositionControls(){
  syncCommunityRepresentationControls();
  for(const button of communityCompositionRows.querySelectorAll<HTMLButtonElement>("button[data-community-species-id]")){
    const id=button.dataset.communitySpeciesId,species=world?.species.find(candidate=>candidate.id===id);
    const disabled=!communityCompositionApplied||mode!=="community"||!canInspectMembershipCommunity()||!species||!populationEligible(species)||!placements.some(placement=>placement.speciesId===id);
    if(button.disabled!==disabled)button.disabled=disabled;
  }
}
function invalidateCommunityComposition(){
  communityCompositionApplied=false;
  communityComposition.hidden=mode!=="community";
  communityCompositionRows.replaceChildren();
  communityCompositionTable.hidden=true;
  communityCompositionStatus.textContent="Composition unavailable. Apply a valid community view to read its placement set.";
  syncCommunityRepresentationControls();
}
function renderCommunityComposition(){
  communityComposition.hidden=mode!=="community";
  communityCompositionRows.replaceChildren();communityCompositionTable.hidden=true;
  if(mode!=="community"||!communityCompositionApplied)return;
  const counts=new Map<string,number>();let geological=0;
  for(const placement of placements){
    if(placement.speciesId)counts.set(placement.speciesId,(counts.get(placement.speciesId)??0)+1);
    else if(placement.rockId)geological++;
  }
  const speciesById=new Map(world.species.map(species=>[species.id,species]));
  const rows=[...counts].sort(([a],[b])=>(speciesById.get(a)?.name??a).localeCompare(speciesById.get(b)?.name??b)||a.localeCompare(b));
  let biological=0;
  for(const [id,count] of rows){
    biological+=count;
    const species=speciesById.get(id),row=document.createElement("tr"),name=document.createElement("th"),representations=document.createElement("td"),action=document.createElement("td"),button=document.createElement("button");
    name.scope="row";name.textContent=species?.name??id;representations.textContent=String(count);
    button.type="button";button.textContent="Inspect";button.dataset.communitySpeciesId=id;button.setAttribute("aria-label",`Inspect ${species?.name??id}`);
    if(id===selectedSpeciesId)button.setAttribute("aria-current","true");
    action.append(button);row.append(name,representations,action);communityCompositionRows.append(row);
  }
  communityCompositionTable.hidden=!rows.length;
  const habitat=world.habitats.find(candidate=>candidate.id===habitatId);
  const emptyReason=rows.length?"":!dated.surfaceAvailable?" No surface is available at this date.":dated.stage==="sterile"?" This is a sterile stage with no biological species placements.":dated.stage==="microbial"?" This is a microbial stage; microbes have no individual placement records.":" No biological species placements were generated for this habitat at this date.";
  communityCompositionStatus.textContent=`${dated.dateMyr} Myr · ${habitat?.name??"No habitat"} · ${biological} biological representations across ${counts.size} species. ${geological} geological representations, excluded from species counts.${emptyReason}`;
  syncCommunityCompositionControls();
}
communityCompositionRows.addEventListener("click",event=>{
  const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>("button[data-community-species-id]"):null;
  if(!button||!communityCompositionRows.contains(button)||button.disabled||!communityCompositionApplied||mode!=="community"||!canInspectMembershipCommunity())return;
  const id=button.dataset.communitySpeciesId,species=world.species.find(candidate=>candidate.id===id);
  if(!id||!species||!populationEligible(species)||!placements.some(placement=>placement.speciesId===id))return;
  const restoreFocus=document.activeElement===button;
  selectLineageSpecies(id);
  if(restoreFocus)for(const replacement of communityCompositionRows.querySelectorAll<HTMLButtonElement>("button[data-community-species-id]")){
    if(replacement.dataset.communitySpeciesId===id){replacement.focus({preventScroll:true});break;}
  }
});
function syncFocusSpeciesControl(){
  syncLineageSvgControl();
  syncMembershipCommunityControls();
  historyEventKindSelect.disabled=!ready||!hasGeneratedWorld;
  const focusAvailable=ready&&hasGeneratedWorld&&canFocusSpecies();
  const focusDisabled=!focusAvailable;
  if(focusSpeciesButton.disabled!==focusDisabled)focusSpeciesButton.disabled=focusDisabled;
  if(focusSpeciesHint.hidden!==focusAvailable)focusSpeciesHint.hidden=focusAvailable;
  const hintText=focusAvailable?"":!ready||!hasGeneratedWorld?"Apply a valid date or regenerate before focusing a species specimen.":mode==="community"?"The selected species has no rendered specimen in this habitat at this date.":mode==="nursery"?"No species specimen is rendered in Nursery at this date.":"No species specimen is rendered in the Lineage archive at this date.";
  if(focusSpeciesHint.textContent!==hintText)focusSpeciesHint.textContent=hintText;
}
function syncSpeciesChoices(){
  const available=lastGeneratedSeed!==null&&hasGeneratedWorld;
  speciesSearchInput.disabled=!available;clearSpeciesSearchButton.disabled=!available||speciesSearchInput.value==='';speciesSelect.disabled=!available;
  if(!available){speciesSelect.replaceChildren();speciesSearchCount.textContent='0 matching / 0 total generated species · Generate a valid biosphere.';return;}
  const query=speciesSearchInput.value.trim().toLowerCase();
  const matches=world.species.filter(species=>!query||species.name.toLowerCase().includes(query)||species.id.toLowerCase().includes(query));
  const options=document.createDocumentFragment(),selectedSpecies=world.species.find(species=>species.id===selectedSpeciesId);
  const label=(species:Species)=>`${species.name}${speciesAtDate(species)?'':' · archive'}`;
  if(selectedSpecies&&!matches.some(species=>species.id===selectedSpeciesId))options.append(new Option(`Selected · outside search · ${label(selectedSpecies)}`,selectedSpecies.id));
  for(const species of matches)options.append(new Option(label(species),species.id));
  speciesSelect.replaceChildren(options);speciesSelect.value=selectedSpeciesId;
  const text=`${matches.length} matching / ${world.species.length} total generated species${selectedSpecies&&!matches.some(species=>species.id===selectedSpeciesId)?' · Selected outside-search option excluded from matching count.':'.'}`;
  if(speciesSearchCount.textContent!==text)speciesSearchCount.textContent=text;
}
function updateSelections(){
  const prior=selectedSpeciesId; habitatSelect.innerHTML=world.habitats.map(h=>`<option value="${esc(h.id)}">${esc(h.name)}</option>`).join(""); habitatId=world.habitats.some(h=>h.id===habitatId)?habitatId:world.habitats[0]?.id??""; habitatSelect.value=habitatId;
  if(world.species.some(s=>s.id===prior))selectedSpeciesId=prior;
  else{const preferred=world.species.find(s=>s.family==="branching"&&s.parentId!==null&&speciesAtDate(s))??world.species.find(speciesAtDate)??world.species[0];selectedSpeciesId=preferred?.id??"";}
  syncSpeciesChoices();
}
function currentMemberships(){const s=selected();return s?world.habitats.map(h=>habitatMembership(world,s,h,dated.dateMyr)):[];}
function buildView(){
  communityRepresentationIndex=0;
  invalidateCommunityComposition();
  try{
  invalidateRendererFreshness();
  disposeContent(); geometryValidation={checked:0,failures:[]}; placements=[]; memberships=currentMemberships(); const s=selected();
  bed.visible=dated.surfaceAvailable; gridLine.visible=dated.surfaceAvailable; const selectedHabitat=world.habitats.find(h=>h.id===habitatId); if(selectedHabitat)bedMaterial.color.set(selectedHabitat.groundColor);
  if(mode==="nursery"){
    if(s&&dated.stage==="complex"){const stage=growthStage(),sample=speciesGeometry(s,0,stage);if(!sample.boundingBox)sample.computeBoundingBox();const bounds=sample.boundingBox!.getSize(new THREE.Vector3()),spacing=Math.max(3,bounds.x*1.6);for(let i=0;i<4;i++)mesh(speciesGeometry(s,i,stage),`s:${s.id}:${i}:${stage}`,(i-1.5)*spacing,0,(i-.5)*.24,1);}
    if(dated.surfaceAvailable){world.rocks.forEach((r,i)=>mesh(rockGeometry(r,i),`r:${r.id}:${i}`,-12+i*12,-8,.5+i,.9));}
  } else if(mode==="community"){
    placements=dated.surfaceAvailable?communityPlacements(world,habitatId,dated.dateMyr):[];
    const ids=new Map(world.species.map(s=>[s.id,s])); const rocks=new Map(world.rocks.map(r=>[r.id,r]));
    const groups=new Map<string,{geometry:THREE.BufferGeometry;items:{x:number;z:number;rotation:number;scale:number}[]}>();
    for(const p of placements){let key="",g:THREE.BufferGeometry|undefined;if(p.speciesId){const sp=ids.get(p.speciesId);if(sp&&populationEligible(sp)){key=`s:${sp.id}:${p.variant}`;g=speciesGeometry(sp,p.variant,"adult");}}else if(p.rockId&&dated.surfaceAvailable){const r=rocks.get(p.rockId);if(r){key=`r:${r.id}:${p.variant}`;g=rockGeometry(r,p.variant);}}if(g){const group=groups.get(key)??{geometry:g,items:[]};group.items.push(p);groups.set(key,group);}}
    for(const [key,group] of groups)instanced(group.geometry,key,group.items);
  } else if(s&&dated.stage==="complex"){const stage=growthStage();mesh(speciesGeometry(s,0,stage),`s:${s.id}:0:${stage}`,0,0,0,1);}
  accountedBytes=geometryBytes(bedGeometry)*2+geometryBytes(gridGeometry)*2;for(const g of prototypes.values())accountedBytes+=geometryBytes(g)*2;for(const o of content.children){const instance=o as THREE.InstancedMesh;if(instance.isInstancedMesh)accountedBytes+=instance.instanceMatrix.array.byteLength*2;else accountedBytes+=16*4*2;}
  if(restoreReadyAfterViewFailure){ready=true;error="";restoreReadyAfterViewFailure=false;syncFirstComplexLifeControl();syncHistoryEvents(true);syncWorldDateLinkControl();}
  communityCompositionApplied=mode==="community";
  renderPanels();
  syncRetainedDateControl();
  syncInspectionLinkControl();
  noteJsonExportStateChange();
  }catch(cause){invalidateCommunityComposition();restoreReadyAfterViewFailure=restoreReadyAfterViewFailure||ready;ready=false;syncHistoryEventAction();syncFocusSpeciesControl();error=cause instanceof Error?cause.message:String(cause);syncFirstComplexLifeControl();syncWorldDateLinkControl();syncRetainedDateControl();$("status").textContent=`Could not rebuild biosphere view: ${error}`;throw cause;}
}
function applySpeciesSelection(id:string){
  const reuseCommunity=mode==="community"&&ready&&hasGeneratedWorld&&communityCompositionApplied&&world.species.some(species=>species.id===id);
  selectedSpeciesId=id;syncSpeciesChoices();
  if(!reuseCommunity){buildView();return;}
  communityRepresentationIndex=0;memberships=currentMemberships();
  renderPanels();syncInspectionLinkControl();noteJsonExportStateChange();
}
function selectLineageSpecies(id:string,restoreFocus=false){
  applySpeciesSelection(id);setView("focus");
  if(restoreFocus){
    for(const row of document.querySelectorAll<SVGElement>("[data-species-id]")){
      if(row.dataset.speciesId!==id)continue;
      (row as SVGElement&{focus(options?:FocusOptions):void}).focus({preventScroll:true});
      break;
    }
  }
}
$("membership-list").addEventListener("click",event=>{
  const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>("button[data-community-habitat-id]"):null;
  if(!button||!$("membership-list").contains(button)||!canInspectMembershipCommunity())return;
  const id=button.dataset.communityHabitatId;
  if(!id||!world.habitats.some(habitat=>habitat.id===id))return;
  const restoreFocus=event.detail===0;
  habitatId=id;habitatSelect.value=id;mode="community";buildView();
  if(restoreFocus)for(const replacement of $("membership-list").querySelectorAll<HTMLButtonElement>("button[data-community-habitat-id]")){
    if(replacement.dataset.communityHabitatId===id){replacement.focus({preventScroll:true});break;}
  }
});
function statusFor(s:Species):"living"|"extinct"|"unborn / archive"{if(s.birthMyr>dated.dateMyr)return "unborn / archive";if(s.deathMyr!==null&&dated.dateMyr>=s.deathMyr)return "extinct";return "living";}
function selectedSpeciesOriginTarget(){
  if(!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  const species=world.species.find(candidate=>candidate.id===selectedSpeciesId);
  return species&&Number.isInteger(species.birthMyr)&&species.birthMyr>=MIN_DATE_MYR&&species.birthMyr<=MAX_DATE_MYR?species:undefined;
}
function syncSpeciesOriginControl(){
  const species=hasGeneratedWorld?world.species.find(candidate=>candidate.id===selectedSpeciesId):undefined;
  const disabled=!selectedSpeciesOriginTarget();
  if(speciesOriginButton.disabled!==disabled)speciesOriginButton.disabled=disabled;
  const hintText=!hasGeneratedWorld?"Generate a valid biosphere and select a species to choose its origin.":!species?"This profile has no selected species origin.":`Origin destination: ${species.birthMyr} Myr · ${species.name}.${speciesOriginButton.disabled?" Apply a valid date or regenerate before choosing this origin.":""}`;
  if(speciesOriginHint.textContent!==hintText)speciesOriginHint.textContent=hintText;
}
function selectedSpeciesExtinctionTarget(){
  if(!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  const species=world.species.find(candidate=>candidate.id===selectedSpeciesId);
  if(!species||species.deathMyr===null||!Number.isInteger(species.deathMyr)||species.deathMyr<MIN_DATE_MYR||species.deathMyr>MAX_DATE_MYR)return;
  return {species,dateMyr:species.deathMyr};
}
function syncSpeciesExtinctionControl(){
  const species=hasGeneratedWorld?world.species.find(candidate=>candidate.id===selectedSpeciesId):undefined,target=selectedSpeciesExtinctionTarget();
  const disabled=!target;
  if(speciesExtinctionButton.disabled!==disabled)speciesExtinctionButton.disabled=disabled;
  const hintText=!hasGeneratedWorld?"Generate a valid biosphere and select a species to choose its modeled extinction date.":!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR?"Apply a valid date or regenerate before choosing a species extinction.":!species?"This profile has no selected species extinction.":species.deathMyr===null?`${species.name} has an open-ended lifetime and no modeled extinction date.`:!target?"The selected species has no valid modeled extinction date within the lab date range.":`Extinction destination: ${target.dateMyr} Myr · ${species.name}. The species is extinct at this date and remains available as an archive specimen.`;
  if(speciesExtinctionHint.textContent!==hintText)speciesExtinctionHint.textContent=hintText;
}
function selectedParentSpeciesTarget(){
  if(!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  const species=world.species.find(candidate=>candidate.id===selectedSpeciesId);
  if(!species||species.parentId===null)return;
  return world.species.find(candidate=>candidate.id===species.parentId);
}
function syncParentSpeciesControl(){
  const species=hasGeneratedWorld?world.species.find(candidate=>candidate.id===selectedSpeciesId):undefined,parent=selectedParentSpeciesTarget();
  const disabled=!parent;
  if(inspectParentSpeciesButton.disabled!==disabled)inspectParentSpeciesButton.disabled=disabled;
  const hintText=!hasGeneratedWorld?"Generate a valid biosphere and select a species to inspect its parent.":!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR?"Apply a valid date or regenerate before inspecting a parent species.":!species?"This biosphere has no selected species to inspect.":species.parentId===null?`${species.name} is a founder and has no parent species.`:!parent?"The selected species' parent is missing from this generated biosphere.":`Inspect ${parent.name} at the current date (${dated.dateMyr} Myr).`;
  if(parentSpeciesHint.textContent!==hintText)parentSpeciesHint.textContent=hintText;
}
function selectedChildSpeciesTarget(){
  if(!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  if(!world.species.some(species=>species.id===selectedSpeciesId))return;
  return world.species.find(species=>species.id===childSpeciesSelect.value&&species.parentId===selectedSpeciesId);
}
function syncChildSpeciesControl(){
  const species=hasGeneratedWorld?world.species.find(candidate=>candidate.id===selectedSpeciesId):undefined;
  const children=species?world.species.filter(candidate=>candidate.parentId===species.id):[],prior=childSpeciesSelect.value;
  const validDate=!!dated&&Number.isInteger(dated.dateMyr)&&dated.dateMyr>=MIN_DATE_MYR&&dated.dateMyr<=MAX_DATE_MYR;
  childSpeciesSelect.replaceChildren(...(children.length?children.map(child=>{const status=validDate?statusFor(child):null;return new Option(`${child.name}${status==="unborn / archive"?" · unborn / archive":status==="extinct"?" · extinct / archive":""}`,child.id);}):[new Option("No modeled direct children","")]));
  if(children.some(child=>child.id===prior))childSpeciesSelect.value=prior;
  const selectorDisabled=!hasGeneratedWorld||!ready||!validDate||!children.length;
  if(childSpeciesSelect.disabled!==selectorDisabled)childSpeciesSelect.disabled=selectorDisabled;
  const child=selectedChildSpeciesTarget(),inspectDisabled=!child;
  if(inspectChildSpeciesButton.disabled!==inspectDisabled)inspectChildSpeciesButton.disabled=inspectDisabled;
  const hintText=!hasGeneratedWorld?"Generate a valid biosphere and select a species to inspect its direct children.":!ready||!validDate?"Apply a valid date or regenerate before inspecting a child species.":!species?"This biosphere has no selected species to inspect.":!children.length?`${species.name} has no modeled direct children.`:child?`Inspect ${child.name}, a direct child of ${species.name}, at the current date (${dated.dateMyr} Myr). Later descendants are not listed.`:"Select a direct child species to inspect.";
  if(childSpeciesHint.textContent!==hintText)childSpeciesHint.textContent=hintText;
}
function syncFirstComplexLifeControl(){
  syncEventDateNavigation();
  const hasSpecies=world.species.length>0;
  const disabled=!ready||!hasSpecies;
  if(firstComplexLifeButton.disabled!==disabled)firstComplexLifeButton.disabled=disabled;
  const hintText=hasSpecies?"Jump to the earliest generated macroscopic species origin.":"This profile has no modeled species origin.";
  if(firstComplexLifeHint.textContent!==hintText)firstComplexLifeHint.textContent=hintText;
  syncMicrobialEraPreset();
  syncSpeciesOriginControl();
  syncSpeciesExtinctionControl();
  syncParentSpeciesControl();
  syncChildSpeciesControl();
}
function syncMicrobialEraPreset(){
  const hasMilestone=hasGeneratedWorld&&world.microbialMyr!==null,available=ready&&hasMilestone;
  const disabled=!available;
  if(microbialEraButton.disabled!==disabled)microbialEraButton.disabled=disabled;
  if(microbialEraHint.hidden!==available)microbialEraHint.hidden=available;
  const hintText=available?"":!hasGeneratedWorld?"Generate a valid biosphere before choosing the microbial era.":!ready?"Apply a valid date or regenerate before choosing the microbial era.":"This profile has no modeled microbial origin.";
  if(microbialEraHint.textContent!==hintText)microbialEraHint.textContent=hintText;
}
function syncHistoryEventAction(){
  const kindDisabled=!ready||!hasGeneratedWorld;
  if(historyEventKindSelect.disabled!==kindDisabled)historyEventKindSelect.disabled=kindDisabled;
  const filterDisabled=!ready||!hasGeneratedWorld;
  if(filterEventDateNavigation.disabled!==filterDisabled)filterEventDateNavigation.disabled=filterDisabled;
  const goDisabled=!canGoToBiosphereHistoryEvent(ready,world.events,historyEventSelect.value,selectedHistoryEventKind||null);
  if(goToHistoryEventButton.disabled!==goDisabled)goToHistoryEventButton.disabled=goDisabled;
}
function resetHistoryEventFilter(){selectedHistoryEventKind="";historyEventKindSelect.replaceChildren(new Option("All types",""));historyEventKindSelect.disabled=true;}
function adjacentEventDates(){
  if(!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  const kindFilter=filterEventDateNavigation.checked&&selectedHistoryEventKind?selectedHistoryEventKind:null;
  return adjacentBiosphereEventDates(world.events,dated.dateMyr,MIN_DATE_MYR,MAX_DATE_MYR,kindFilter)??undefined;
}
function syncEventsAtAppliedDate(){
  let message="";
  if(!hasGeneratedWorld)message="Generate a valid biosphere and apply a date to read its events.";
  else if(!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)message="No valid applied date. Apply a valid date or regenerate to read its events.";
  else if(!world.events.length)message="This profile has no generated history events.";
  if(message){eventsAtAppliedDate.replaceChildren();if(eventsAtAppliedDateStatus.textContent!==message)eventsAtAppliedDateStatus.textContent=message;return;}
  const events=world.events.filter(event=>event.dateMyr===dated.dateMyr);
  const statusText=events.length?`${events.length} generated event${events.length===1?"":"s"} at applied date ${dated.dateMyr} Myr.`:`No generated events at applied date ${dated.dateMyr} Myr.`;
  if(eventsAtAppliedDateStatus.textContent!==statusText)eventsAtAppliedDateStatus.textContent=statusText;
  if(!events.length){eventsAtAppliedDate.replaceChildren();return;}
  eventsAtAppliedDate.innerHTML=`<ul class="subtle">${events.map(event=>{
    const species=event.speciesId?world.species.find(candidate=>candidate.id===event.speciesId):undefined;
    const context=event.speciesId?` · Species: ${species?.name??event.speciesId}`:"";
    const inspect=species?` <button type="button" data-inspect-event-id="${esc(event.id)}">Inspect ${esc(species.name)}</button>`:"";
    return `<li>${esc(`${event.dateMyr} Myr · ${event.kind} · ${event.label}${context}`)}${inspect}</li>`;
  }).join("")}</ul>`;
}
eventsAtAppliedDate.addEventListener("pointerdown",event=>{
  if(!event.isPrimary||event.button!==0||!(event.target instanceof Element))return;
  const button=event.target.closest<HTMLButtonElement>("button[data-inspect-event-id]");
  if(button&&eventsAtAppliedDate.contains(button)&&!button.disabled)event.preventDefault();
});
eventsAtAppliedDate.addEventListener("click",event=>{
  const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>("button[data-inspect-event-id]"):null;
  if(!button||!eventsAtAppliedDate.contains(button)||!hasGeneratedWorld||!ready||!dated||!Number.isInteger(dated.dateMyr)||dated.dateMyr<MIN_DATE_MYR||dated.dateMyr>MAX_DATE_MYR)return;
  const historyEvent=world.events.find(candidate=>candidate.id===button.dataset.inspectEventId&&candidate.dateMyr===dated.dateMyr);
  const species=historyEvent?.speciesId?world.species.find(candidate=>candidate.id===historyEvent.speciesId):undefined;
  if(!historyEvent||!species)return;
  const restoreFocus=document.activeElement===button;
  selectLineageSpecies(species.id);
  if(restoreFocus)for(const replacement of eventsAtAppliedDate.querySelectorAll<HTMLButtonElement>("button[data-inspect-event-id]")){
    if(replacement.dataset.inspectEventId===historyEvent.id){replacement.focus({preventScroll:true});break;}
  }
});
function syncEventDateNavigation(refreshAppliedDateEvents=true){
  if(refreshAppliedDateEvents)syncEventsAtAppliedDate();
  const targets=adjacentEventDates();
  const filterDisabled=!targets;
  if(filterEventDateNavigation.disabled!==filterDisabled)filterEventDateNavigation.disabled=filterDisabled;
  const matching=filterEventDateNavigation.checked&&!!selectedHistoryEventKind;
  const eventScope=matching?"matching event":"event";
  for(const [button,label,direction,target] of [[previousEventDateButton,`Previous ${eventScope} date`,"earlier",targets?.previous],[nextEventDateButton,`Next ${eventScope} date`,"later",targets?.next]] as const){
    const disabled=!target;
    if(button.disabled!==disabled)button.disabled=disabled;
    const text=target?`${label}: ${target[0]} Myr · ${target[1]} ${eventScope}${target[1]===1?"":"s"}`:targets?`No ${direction} ${eventScope} date`:label;
    if(button.textContent!==text)button.textContent=text;
  }
  const scope=matching?`Selected type: ${selectedHistoryEventKind}.`:"All generated event types.";
  const hintText=!targets?"Apply a valid date or regenerate before navigating event dates.":!targets.count?`${scope} No ${eventScope} dates within lab bounds (${MIN_DATE_MYR} to ${MAX_DATE_MYR} Myr, inclusive).`:`${scope} Relative to applied date ${dated.dateMyr} Myr. Simultaneous ${eventScope}s share one stop; selected species is preserved.${!targets.previous?` No earlier ${eventScope} date within lab bounds.`:""}${!targets.next?` No later ${eventScope} date within lab bounds.`:""}`;
  if(eventDateNavigationHint.textContent!==hintText)eventDateNavigationHint.textContent=hintText;
}
function syncHistoryEvents(preserveSelection=false){
  const selectedId=preserveSelection?historyEventSelect.value:"";
  const kindCounts=new Map<string,number>();
  for(const event of world.events)kindCounts.set(event.kind,(kindCounts.get(event.kind)??0)+1);
  const kinds=[...kindCounts.keys()];
  if(!kinds.some(kind=>kind===selectedHistoryEventKind))selectedHistoryEventKind="";
  historyEventKindSelect.replaceChildren(new Option(`All types (${world.events.length} generated records)`,""),...kinds.map(kind=>new Option(`${kind} (${kindCounts.get(kind)} generated records)`,kind)));
  historyEventKindSelect.value=selectedHistoryEventKind;
  const events=world.events.filter(event=>!selectedHistoryEventKind||event.kind===selectedHistoryEventKind);
  historyEventSelect.replaceChildren(new Option("Choose a generated event",""),...events.map(event=>new Option(`${event.dateMyr} Myr · ${event.kind} · ${event.label}`,event.id)));
  if(selectedId&&events.some(event=>event.id===selectedId))historyEventSelect.value=selectedId;
  syncHistoryEventAction();
  syncEventDateNavigation();
  $("history-event-hint").textContent=`${events.length} of ${world.events.length} generated events, ordered by date. Species are selected when an event names one.${!world.events.length?" This profile has no generated history events.":""}`;
}
let lineageScrollWorldDigest:string|null=null,lineageScrollLeft=0;
function lineageScopeLabel(scope:string){return scope==="selected-ancestry"?"selected ancestry":scope==="selected-descendants"?"selected descendants":"all species";}
function lineageSpeciesView(){
  const byId=new Map(world.species.map(species=>[species.id,species])),selection=byId.get(selectedSpeciesId);
  if(lineageScopeSelect.value==="all-species"||!selection)return {species:world.species,scope:"all-species",traversalIssue:""};
  if(lineageScopeSelect.value==="selected-descendants"){
    const childrenByParent=new Map<string,Species[]>();
    for(const species of world.species){
      if(species.parentId===null)continue;
      const siblings=childrenByParent.get(species.parentId);
      if(siblings)siblings.push(species);else childrenByParent.set(species.parentId,[species]);
    }
    const descendantIds=new Set([selection.id]),pending=[selection.id];
    let traversalIssue="";
    for(let index=0;index<pending.length;index++)for(const child of childrenByParent.get(pending[index])??[]){
      if(descendantIds.has(child.id)){traversalIssue="A parent cycle was encountered; traversal skipped the repeated species and retained only distinct descendants.";continue;}
      descendantIds.add(child.id);pending.push(child.id);
    }
    return {species:world.species.filter(species=>descendantIds.has(species.id)),scope:"selected-descendants",traversalIssue};
  }
  const ancestryIds=new Set<string>();
  let species:Species|undefined=selection,traversalIssue="";
  while(species){
    if(ancestryIds.has(species.id)){traversalIssue="A parent cycle was encountered; traversal stopped at the last distinct species.";break;}
    ancestryIds.add(species.id);
    if(species.parentId===null)break;
    const parent=byId.get(species.parentId);
    if(!parent){traversalIssue="A parent record is missing; only the available ancestry is shown.";break;}
    species=parent;
  }
  return {species:world.species.filter(species=>ancestryIds.has(species.id)),scope:"selected-ancestry",traversalIssue};
}
function selectedLineageRow(){
  const panel=$("lineage-main-panel"),chart=$("lineage-scroll");
  if(!hasGeneratedWorld||!ready||mode!=="lineage"||panel.hidden||!panel.isConnected||!chart.isConnected||!panel.contains(chart)||previewState!=="available"||renderer.getContext().isContextLost()||!world.species.some(species=>species.id===selectedSpeciesId))return null;
  for(const row of chart.querySelectorAll<SVGElement>("svg > g[data-species-id]")){
    if(row.isConnected&&row.dataset.speciesId===selectedSpeciesId&&row.getAttribute("aria-current")==="true")return row;
  }
  return null;
}
function syncRevealSelectedLineageRowControl(){
  const disabled=!selectedLineageRow();
  if(revealSelectedLineageRowButton.disabled!==disabled)revealSelectedLineageRowButton.disabled=disabled;
}
function revealSelectedLineageRow(){
  // Resolve the live row again: renderPanels replaces the chart's SVG nodes.
  const row=selectedLineageRow();
  if(!row){syncRevealSelectedLineageRowControl();return;}
  const chart=$("lineage-scroll"),panel=$("lineage-main-panel");
  const nearestDelta=(start:number,end:number,visibleStart:number,visibleEnd:number)=>{
    if(start<visibleStart&&end>visibleEnd)return 0;
    if(start<visibleStart)return end-start>visibleEnd-visibleStart?end-visibleEnd:start-visibleStart;
    if(end>visibleEnd)return end-start>visibleEnd-visibleStart?start-visibleStart:end-visibleEnd;
    return 0;
  };
  // Only these two containers may move; never scroll the page or another panel.
  const rowBounds=row.getBoundingClientRect(),chartBounds=chart.getBoundingClientRect();
  const chartLeft=chartBounds.left+chart.clientLeft;
  chart.scrollLeft+=nearestDelta(rowBounds.left,rowBounds.right,chartLeft,chartLeft+chart.clientWidth);
  const panelBounds=panel.getBoundingClientRect(),panelTop=panelBounds.top+panel.clientTop;
  const currentRowBounds=row.getBoundingClientRect();
  panel.scrollTop+=nearestDelta(currentRowBounds.top,currentRowBounds.bottom,panelTop,panelTop+panel.clientHeight);
  (row as SVGElement&{focus(options?:FocusOptions):void}).focus({preventScroll:true});
}
function syncLineageScopeControl(){
  const disabled=!ready||!hasGeneratedWorld||!world.species.some(species=>species.id===selectedSpeciesId);
  if(lineageScopeSelect.disabled!==disabled)lineageScopeSelect.disabled=disabled;
}
function renderPanels(){
  const lineageScroll=$("lineage-scroll"),lineagePanel=$("lineage-main-panel");
  const resetLineageScroll=lineageScrollWorldDigest!==world.digest||!world.species.length;
  if(resetLineageScroll){lineageScrollWorldDigest=world.digest;lineageScrollLeft=0;}
  else if(!lineagePanel.hidden&&lineageScroll.clientWidth>0)lineageScrollLeft=lineageScroll.scrollLeft;
  syncSpeciesOriginControl();
  syncSpeciesExtinctionControl();
  syncParentSpeciesControl();
  syncChildSpeciesControl();
  const s=selected(), habitat=world.habitats.find(h=>h.id===habitatId), notice=$("notice");
  syncFocusSpeciesControl();
  const growthDisabled=mode==="community";
  if(growthSelect.disabled!==growthDisabled)growthSelect.disabled=growthDisabled;
  const stage=growthStage(); growthSelect.value=stage;
  const growthNotice=$("growth-stage-notice"),growthNoticeHidden=mode!=="community";
  if(growthNotice.hidden!==growthNoticeHidden)growthNotice.hidden=growthNoticeHidden;
  const creatureLink=$("creature-inspect") as HTMLAnchorElement,creatureLinkHidden=!s?.creature;
  if(creatureLink.hidden!==creatureLinkHidden)creatureLink.hidden=creatureLinkHidden;
  const creatureNotice=$("creature-inspect-notice"),creatureNoticeHidden=creatureLink.hidden;
  if(creatureNotice.hidden!==creatureNoticeHidden)creatureNotice.hidden=creatureNoticeHidden;
  creatureLink.href=`./creature-lab.html?${new URLSearchParams({seed:world.seed,profile:world.profile,species:s?.id??''})}`;
  for(const btn of document.querySelectorAll<HTMLButtonElement>("[data-mode]"))btn.classList.toggle("active",btn.dataset.mode===mode); modeSelect.value=mode;
  const lineageMainPanel=$("lineage-main-panel"),lineagePanelHidden=mode!=="lineage";
  if(lineageMainPanel.hidden!==lineagePanelHidden)lineageMainPanel.hidden=lineagePanelHidden;
  syncLineageCaptionPlacement();
  const labTitle=$("lab-title"),titleText=mode==="nursery"?"Nursery specimens":mode==="community"?"Habitat community":"Lineage archive";
  if(labTitle.textContent!==titleText)labTitle.textContent=titleText;
  const captionName=$("caption-name"),captionText=mode==="community"?`${habitat?.name??"Habitat"} community`:mode==="lineage"?"Dated branching lineage":"Biosphere nursery";
  if(captionName.textContent!==captionText)captionName.textContent=captionText;
  const archive=s&&s.birthMyr>dated.dateMyr, extinct=s&&s.deathMyr!==null&&dated.dateMyr>=s.deathMyr; const nurseryCount=mode==="nursery"&&s&&dated.stage==="complex"?4:0;
  let why="";
  if(!dated.surfaceAvailable)why=`This date is before surface formation. The reference bed and all rocks are intentionally absent.`;
  else if(dated.stage==="sterile")why=mode==="lineage"
    ?`The surface is sterile. Lineage mode does not render geological specimens; switch to Nursery to inspect the rocks.`
    :`The surface is sterile. Only geological specimens are rendered; no decorative plants are added.`;
  else if(dated.stage==="microbial")why=mode==="lineage"
    ?`This microbial stage has no macroscopic life. Lineage mode does not render geological specimens; switch to Nursery to inspect the rocks.`
    :`This microbial stage has no macroscopic life in this lab. Geological specimens remain visible, but no plants are forced into view.`;
  else if((mode==="lineage"||mode==="nursery")&&archive)why=`Archive specimen: this species has not originated at the selected date and cannot populate an earlier community.`;
  else if((mode==="lineage"||mode==="nursery")&&extinct)why=`Archive specimen: this species is extinct at the selected date and cannot populate a later community.`;
  else if(mode==="community"&&placements.length===0)why=`No eligible community representations at this date and habitat. Archived specimens cannot populate the past.`;
  notice.hidden=!why; notice.textContent=why; $("lab-description").textContent=mode==="community"?"Generated membership and stable candidate slots; suitability is separate from occupancy.":mode==="lineage"?"A dated branching graph. Archive specimens are inspectable but cannot populate earlier communities.":"Four variants preserve a shared species structure. Geological specimens remain available after surface formation.";
  const captionCopy=$("caption-copy"),captionCopyText=mode==="community"?"Generated members appear on a fixed 64 m flat reference bed. Counts are representations, not population estimates.":mode==="nursery"?(nurseryCount===4?"Four deterministic variants at fixed metre scale. Static fauna are morphology prototypes, not animated population simulations.":"No macroscopic specimen is shown at this date; geological specimens are retained after surface formation."):"Static fauna are morphology prototypes, not animated population simulations.";
  if(captionCopy.textContent!==captionCopyText)captionCopy.textContent=captionCopyText;
  const worldDigest=$("world-digest"),worldDigestText=`${world.digest} · ${dated.digest}`;
  if(worldDigest.textContent!==worldDigestText)worldDigest.textContent=worldDigestText;
  const parentName=s?.parentId?world.species.find(x=>x.id===s.parentId)?.name??"unknown parent":"founder";
  const traitRows=s?[['base species height',`${s.traits.heightM.toFixed(2)} m`],['base species width ratio',s.traits.widthRatio.toFixed(2)],['base species branches',String(s.traits.branchCount)],['base species branch angle',s.traits.branchAngle.toFixed(2)],['base species leaf length',s.traits.leafLength.toFixed(2)],['base species leaf width',s.traits.leafWidth.toFixed(2)],['base species leaf density',s.traits.leafDensity.toFixed(2)],['base species curvature',s.traits.curvature.toFixed(2)],['base species leg ratio',s.traits.legRatio.toFixed(2)],['base species body length',s.traits.bodyLength.toFixed(2)],['base species head ratio',s.traits.headRatio.toFixed(2)],['base species tail length',s.traits.tailLength.toFixed(2)],['base species leaf colour',s.traits.color],['base species wood colour',s.traits.woodColor]]:[];
  const variants=s?Array.from({length:4},(_,i)=>{const t=specimenTraits(s,i,stage);return `v${i+1}: ${t.heightM.toFixed(2)}m · ${t.widthRatio.toFixed(2)}w · ${t.branchCount} branches`;}).join('<br>'):'';
  const identityHtml=s?`<div class="detail-row species-identity"><b>Species ID</b><span>${esc(s.id)}</span></div><div class="detail-row species-identity"><b>Recorded parent ID</b><span>${esc(s.parentId??"None (founder)")}</span></div>`:"";
  const speciesStatus=s?statusFor(s):"";
  const speciesDuration=s?s.deathMyr===null?"Open-ended; no modeled extinction date":`${s.deathMyr-s.birthMyr} Myr from modeled origin to extinction`:"";
  const speciesHistory=s?speciesStatus==="unborn / archive"?`${s.birthMyr-dated.dateMyr} Myr until modeled origin`:speciesStatus==="extinct"&&s.deathMyr!==null?`${dated.dateMyr-s.deathMyr} Myr since modeled extinction`:`${dated.dateMyr-s.birthMyr} Myr since modeled origin`:"";
  const speciesHtml=s?identityHtml+[["status",speciesStatus],["family",s.family],["parent",parentName],["life",`${s.birthMyr} → ${s.deathMyr??"open"} Myr`],["modeled duration",speciesDuration],["modeled history",speciesHistory],["diet",s.diet],...traitRows,[`4 variants · ${stage}`,variants]].map(([k,v])=>`<div class="detail-row"><b>${k}</b><span>${v.includes('<br>')?v:esc(v)}</span></div>`).join(""):"<span class=\"subtle\">No biological species for this profile.</span>"; $("species-detail").innerHTML=speciesHtml;
  const nicheSummary=s?`<div class="detail-row"><b>Selected species niche</b><span>${esc(`Temperature ${s.niche.minTempK} to ${s.niche.maxTempK} K · moisture ${s.niche.minMoisture} to ${s.niche.maxMoisture} (0–1 index) · maxSlope ${s.niche.maxSlope} (normalized fixture index, not degrees)`)}</span></div>`:"";
  const habitatRows=memberships.map((m,i)=>{
    const h=world.habitats[i];
    const inputs=`Temperature ${h.temperatureK} K · moisture ${h.moisture} (0–1 index) · slope ${h.slope} (normalized fixture index, not degrees) · ${h.reachable?"reachable":"unreachable"}`;
    return `<div class="detail-row"><b>${esc(h.name)}</b><span><i class="membership-state ${m.occupied?"occupied":"excluded"}">${m.occupied?"MODELLED: ELIGIBLE":"MODELLED: INELIGIBLE"}</i> ${Math.round(m.suitability*100)}% · ${esc(m.reasons.join(", "))}<br>${esc(inputs)}<br><button type="button" data-community-habitat-id="${esc(h.id)}" aria-label="Inspect community in ${esc(h.name)}">Inspect community</button></span></div>`;
  }).join("");
  $("membership-list").innerHTML=nicheSummary+(habitatRows||"<span class=\"subtle\">No habitat membership for a sterile world.</span>");
  syncMembershipCommunityControls();
  const lineageView=lineageSpeciesView(),visibleLineageSpecies=lineageView.species;
  const lineageStatusCounts={living:0,extinct:0,"unborn / archive":0};
  visibleLineageSpecies.forEach(species=>{lineageStatusCounts[statusFor(species)]++;});
  const lineageScopeStatusText=!world.species.length?"No species lineage is available.":`${lineageView.scope==="selected-ancestry"?"Selected species and ancestors":lineageView.scope==="selected-descendants"?"Selected species and descendants":"All world species"} · ${visibleLineageSpecies.length} of ${world.species.length} species shown. At ${dated.dateMyr} Myr, among shown species: ${lineageStatusCounts.living} living, ${lineageStatusCounts.extinct} extinct, ${lineageStatusCounts["unborn / archive"]} unborn / archive. ${lineageView.traversalIssue}`.trim();
  if(lineageScopeStatus.textContent!==lineageScopeStatusText)lineageScopeStatus.textContent=lineageScopeStatusText;
  let minLineageDate=Infinity,maxLineageDate=-Infinity,lineageDateCount=0;
  world.species.forEach(species=>{minLineageDate=Math.min(minLineageDate,species.birthMyr);maxLineageDate=Math.max(maxLineageDate,species.birthMyr);lineageDateCount++;if(species.deathMyr!==null){minLineageDate=Math.min(minLineageDate,species.deathMyr);maxLineageDate=Math.max(maxLineageDate,species.deathMyr);lineageDateCount++;}});
  const bounds=lineageDateCount?[minLineageDate-20,maxLineageDate+70]:[dated.dateMyr,dated.dateMyr+1];const span=Math.max(1,bounds[1]-bounds[0]),axisX=180,axisWidth=480,rowH=32;const xAt=(date:number)=>axisX+(date-bounds[0])/span*axisWidth;const rowOf=new Map(visibleLineageSpecies.map((x,i)=>[x.id,i]));
  const timeline=visibleLineageSpecies.map((x,i)=>{const y=40+i*rowH,state=statusFor(x),archive=state==="unborn / archive",selected=x.id===selectedSpeciesId,birth=xAt(x.birthMyr),death=xAt(x.deathMyr??bounds[1]),parentRow=x.parentId?rowOf.get(x.parentId):undefined,connector=parentRow===undefined?"":`<path d="M ${birth} ${40+parentRow*rowH+12} L ${birth} ${y+12}" stroke="#789b73" stroke-width="1" fill="none"/>`;return `${connector}<g data-species-id="${esc(x.id)}" data-date-myr="${x.birthMyr}" aria-current="${selected?"true":"false"}" role="button" tabindex="0" style="cursor:pointer"><rect x="0" y="${y}" width="690" height="${rowH}" fill="${selected?"#203a2a":"transparent"}" pointer-events="all"/><title>${esc(x.name)}: born at ${x.birthMyr} Myr; ${x.deathMyr===null?"no modeled extinction date":`extinct from ${x.deathMyr} Myr`}; ${state} at selected date ${dated.dateMyr} Myr</title><text x="${axisX-8}" y="${y+15}" text-anchor="end" fill="#dcebdc" font-size="11">${esc(x.name)}</text><line x1="${birth}" y1="${y+12}" x2="${death}" y2="${y+12}" stroke="${archive?"#d7a977":state==="extinct"?"#aa8c88":"#a6d981"}" stroke-width="5" stroke-linecap="round"/><circle cx="${birth}" cy="${y+12}" r="5" fill="${archive?"#d7a977":state==="extinct"?"#aa8c88":"#a6d981"}"/><text x="${axisX+axisWidth+8}" y="${y+15}" fill="#91aa98" font-size="9">${archive?"ARCHIVE":state.toUpperCase()}</text></g>`;}).join("");
  const currentMarkerX=dated.dateMyr>=bounds[0]&&dated.dateMyr<=bounds[1]?xAt(dated.dateMyr):null;
  const lineageDateStatus=$("lineage-date-status");
  const lineageDateStatusHidden=!world.species.length;
  if(lineageDateStatus.hidden!==lineageDateStatusHidden)lineageDateStatus.hidden=lineageDateStatusHidden;
  const lineageDateStatusText=!world.species.length?"":currentMarkerX!==null?`Applied date ${dated.dateMyr} Myr is within the displayed lineage range (${bounds[0]} to ${bounds[1]} Myr, inclusive); its marker is shown.`:`Applied date ${dated.dateMyr} Myr is ${dated.dateMyr<bounds[0]?"before":"after"} the displayed lineage range (${bounds[0]} to ${bounds[1]} Myr); its marker is outside the chart.`;
  if(lineageDateStatus.textContent!==lineageDateStatusText)lineageDateStatus.textContent=lineageDateStatusText;
  const currentMarker=currentMarkerX===null?"":`<line x1="${currentMarkerX}" y1="22" x2="${currentMarkerX}" y2="${40+visibleLineageSpecies.length*rowH}" stroke="#f1d987" stroke-width="1.5"/><text x="${currentMarkerX+3}" y="15" fill="#f1d987" font-size="9">selected ${dated.dateMyr}</text>`;
  lineageScroll.innerHTML=world.species.length?`<svg data-lineage-scope="${lineageView.scope}" viewBox="0 0 740 ${64+visibleLineageSpecies.length*rowH}" width="100%" style="min-width:650px" preserveAspectRatio="xMinYMin meet" aria-label="Dated species lineage timeline; ${esc(lineageScopeStatus.textContent??"")}; horizontal axis: Myr offsets from catalogue reference date"><line x1="${axisX}" y1="25" x2="${axisX+axisWidth}" y2="25" stroke="#6f9270"/><text x="${axisX}" y="18" fill="#9eb99a" font-size="10">${bounds[0]} Myr</text><text x="${axisX+axisWidth}" y="18" text-anchor="end" fill="#9eb99a" font-size="10">${bounds[1]} Myr</text>${timeline}<g pointer-events="none" aria-hidden="true">${currentMarker}</g><text x="${axisX}" y="${56+visibleLineageSpecies.length*rowH}" fill="#9eb99a" font-size="10">Myr offsets from catalogue reference date</text></svg>`:"<span class=\"subtle\">No lineage on an airless profile.</span>";
  syncLineageSvgControl();
  if(resetLineageScroll||!lineagePanel.hidden&&lineageScroll.clientWidth>0)lineageScroll.scrollLeft=lineageScrollLeft;
  document.querySelectorAll<SVGElement>("[data-species-id]").forEach(row=>{
    row.onclick=()=>selectLineageSpecies(row.dataset.speciesId??selectedSpeciesId);
    row.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();if(!e.repeat)selectLineageSpecies(row.dataset.speciesId??selectedSpeciesId,true);}};
  });
  const triangleCount=rendererDiagnostics().triangles===null?"Unavailable":String(renderedTriangles);
  const rocks=dated.surfaceAvailable?world.rocks.length:0; $("summary-metrics").innerHTML=[["stage",dated.stage],["species",String(dated.species.length)],["members",String(placements.length)],["rock families",String(rocks)],["triangles",triangleCount],["buffers",`${Math.round(accountedBytes/1024)} KB`]].map(([k,v])=>`<div><b${k==="triangles"?' id="render-triangles"':""}>${esc(v)}</b><span>${esc(k)}</span></div>`).join("");
  if(!error)$("status").textContent=`${mode} · ${dated.stage} · ${placements.length} placed representations · ${world.digest.slice(0,12)}`;
  renderCommunityComposition();
}
function focusSpeciesBounds(){
  const bounds=new THREE.Box3(),species=selected();
  if(!species)return bounds;
  content.updateWorldMatrix(true,true);
  if(mode==="community"){
    const placement=selectedCommunityPlacement();if(!placement)return bounds;
    const geometry=prototypes.get(`s:${species.id}:${placement.variant}:adult`);if(!geometry)return bounds;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    if(!geometry.boundingBox)return bounds;
    const rotation=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),placement.rotation);
    const transform=new THREE.Matrix4().compose(new THREE.Vector3(placement.x,0,placement.z),rotation,new THREE.Vector3().setScalar(placement.scale));
    transform.premultiply(content.matrixWorld);
    return bounds.copy(geometry.boundingBox).applyMatrix4(transform);
  }
  const stage=growthStage(),geometries=new Set<THREE.BufferGeometry>();
  for(let variant=0;variant<(mode==="nursery"?4:1);variant++){
    const geometry=prototypes.get(`s:${species.id}:${variant}:${stage}`);if(geometry)geometries.add(geometry);
  }
  for(const child of content.children){
    const specimen=child as THREE.Mesh;
    if(!specimen.isMesh||!specimen.visible||!geometries.has(specimen.geometry))continue;
    if(!specimen.geometry.boundingBox)specimen.geometry.computeBoundingBox();
    if(specimen.geometry.boundingBox)bounds.union(specimen.geometry.boundingBox.clone().applyMatrix4(specimen.matrixWorld));
  }
  return bounds;
}
function setView(view:"ground"|"overhead"|"focus"){
  if(view==="focus"&&(!ready||!hasGeneratedWorld||!canFocusSpecies()))return;
  let focusSphere:THREE.Sphere|undefined,focusDistance=0;
  if(view==="focus"){
    layoutRenderer();
    const bounds=focusSpeciesBounds();if(bounds.isEmpty())return;
    const sphere=bounds.getBoundingSphere(new THREE.Sphere());
    if(![...bounds.min.toArray(),...bounds.max.toArray(),...sphere.center.toArray(),sphere.radius].every(Number.isFinite))return;
    const verticalHalfFov=THREE.MathUtils.degToRad(camera.getEffectiveFOV())/2;
    const halfFov=Math.min(verticalHalfFov,Math.atan(Math.tan(verticalHalfFov)*camera.aspect));
    if(!(halfFov>0&&halfFov<Math.PI/2))return;
    const distance=Math.max(4,Math.max(.05,sphere.radius)*1.1/Math.sin(halfFov));
    if(!Number.isFinite(distance))return;
    focusSphere=sphere;focusDistance=distance;
  }
  const damping=controls.enableDamping;
  try{controls.enableDamping=false;controls.update();}finally{controls.enableDamping=damping;}
  controls.minDistance=4;
  if(view==="focus"&&focusSphere){
    controls.maxDistance=Math.max(130,focusDistance*2);
    camera.near=.1;camera.far=Math.max(240,controls.maxDistance+focusSphere.radius*1.1);
    controls.target.copy(focusSphere.center);
    camera.position.copy(focusSphere.center).addScaledVector(new THREE.Vector3(1,.48,1).normalize(),focusDistance);
  }else{
    controls.maxDistance=130;camera.near=.1;camera.far=240;
    if(view==="overhead"){controls.target.set(0,0,0);camera.position.set(0,76,.1);}
    else{controls.target.set(0,1.2,0);camera.position.set(22,3.2,26);}
  }
  camera.updateProjectionMatrix();camera.lookAt(controls.target);controls.update();activeView=view;syncRendererViewFreshness();noteJsonExportStateChange();
}
// Package C rekey (contract §2.4): generateBiosphere now requires a
// bodyAddress so two different catalogue planets never share a biosphere
// history. This lab has no real catalogue body behind it (seed+profile are
// hand-picked, not resolved from an address) — it stays in the demo-planet
// mode the contract explicitly allows, with a fixed placeholder address.
const LAB_DEMO_BODY_ADDRESS="biosphere-lab/demo-planet";
function regenerate(){
  const seed=seedInput.value.trim()||DEFAULT_BIOSPHERE_SEED;
  let nextWorld:BiosphereWorld;
  try{
    if(/[\x00-\x1f\x7f]/.test(seed))throw new Error('Biosphere seed must not contain control characters');
    if(!isWellFormedUtf16(seed))throw new Error('Biosphere seed must not contain unpaired UTF-16 surrogates so replay links preserve the exact seed');
    nextWorld=generateBiosphere(seed,profile.value as PlanetProfile,LAB_DEMO_BODY_ADDRESS);
  }catch(cause){
    seedDraftError=cause instanceof Error?cause.message:String(cause);
    if(lastGeneratedSeed===null){error=seedDraftError;ready=false;$('status').textContent=`Could not generate biosphere: ${seedDraftError}`;}
    else $('status').textContent=`Could not regenerate biosphere: ${seedDraftError}. The current biosphere and preview remain unchanged.`;
    syncSeedDraftNotice();
    return;
  }
  seedDraftError="";
  invalidateCommunityComposition();
  invalidateRendererFreshness();
  ready=false;syncFocusSpeciesControl();
  resetHistoryEventFilter();
  syncJsonExportStatusForCurrentState();
  restoreReadyAfterViewFailure=false;clearDateError();firstComplexLifeButton.disabled=true;goToHistoryEventButton.disabled=true;
  lastGeneratedSeed=null;hasGeneratedWorld=false;syncSeedDraftNotice();syncRetainedDateControl();speciesSearchInput.value='';syncSpeciesChoices();
  syncEventDateNavigation();
  syncSpeciesOriginControl();
  syncSpeciesExtinctionControl();
  syncParentSpeciesControl();
  syncChildSpeciesControl();
  try{
    ready=false;error="";syncWorldDateLinkControl();disposeContent();
    world=nextWorld;hasGeneratedWorld=true;
    dateInput.value="0";dated=biosphereAt(world,0);habitatId="";selectedSpeciesId="";updateSelections();syncHistoryEvents();buildView();ready=true;syncFocusSpeciesControl();setView(canFocusSpecies()?"focus":"ground");
    syncFirstComplexLifeControl();syncHistoryEvents();lastGeneratedSeed=world.seed;seedInput.value=world.seed;syncSeedDraftNotice();syncWorldDateLinkControl();syncRetainedDateControl();syncSpeciesChoices();syncJsonExportStatusForCurrentState();
  }catch(e){
    resetHistoryEventFilter();
    lastGeneratedSeed=null;
    syncSpeciesChoices();
    error=e instanceof Error?e.message:String(e);ready=false;syncFocusSpeciesControl();syncSeedDraftNotice();syncWorldDateLinkControl();syncRetainedDateControl();firstComplexLifeButton.disabled=true;firstComplexLifeHint.textContent="Generate a valid biosphere before choosing a species milestone.";syncMicrobialEraPreset();goToHistoryEventButton.disabled=true;historyEventSelect.replaceChildren(new Option("Choose a generated event",""));$("history-event-hint").textContent="Generate a valid biosphere before choosing a history event.";$("status").textContent=`Could not generate biosphere: ${error}`;
    syncJsonExportStatusForCurrentState();
    syncSpeciesOriginControl();
    syncSpeciesExtinctionControl();
    syncParentSpeciesControl();
    syncChildSpeciesControl();
    syncEventDateNavigation();
  }
}
function setDate(value:number,selectSpeciesId?:string){if(!hasGeneratedWorld){$("status").textContent=error?`Could not apply date; regenerate the biosphere first. Generation error: ${error}`:"Generate a valid biosphere before applying a date.";syncRetainedDateControl();return;}const refocusCommunity=mode==="community"&&activeView==="focus";let dateValidated=false;try{if(!Number.isFinite(value)||!Number.isInteger(value)||value<MIN_DATE_MYR||value>MAX_DATE_MYR)throw new Error(`dateMyr must be a finite integer between ${MIN_DATE_MYR} and ${MAX_DATE_MYR}`);dateValidated=true;restoreReadyAfterViewFailure=false;const nextDated=biosphereAt(world,value);dated=nextDated;if(selectSpeciesId&&world.species.some(species=>species.id===selectSpeciesId))selectedSpeciesId=selectSpeciesId;dateInput.value=String(value);clearDateError();error="";ready=true;updateSelections();buildView();if(refocusCommunity)setView(canFocusSpecies()?"focus":"ground");if(hasGeneratedWorld&&lastGeneratedSeed===null){lastGeneratedSeed=world.seed;syncSpeciesChoices();syncSeedDraftNotice();}syncFirstComplexLifeControl();syncHistoryEvents(true);syncWorldDateLinkControl();syncJsonExportStatusForCurrentState();}catch(e){const message=e instanceof Error?e.message:String(e);error=message;ready=false;syncFocusSpeciesControl();syncFirstComplexLifeControl();syncHistoryEvents(true);syncWorldDateLinkControl();if(!dateValidated){dateError.textContent=`Invalid date: ${message}`;dateError.hidden=false;dateInput.setAttribute("aria-invalid","true");}else clearDateError();$("status").textContent=`Could not apply date: ${message}`;}finally{syncRetainedDateControl();}}
function jumpToFirstComplexLife(){let first:Species|undefined;for(const species of world.species)if(!first||species.birthMyr<first.birthMyr)first=species;if(first)setDate(first.birthMyr,first.id);}
function lineageSvgUnavailableReason(){
  if(!ready||!hasGeneratedWorld)return "SVG export unavailable. Apply a valid date or regenerate the biosphere first.";
  const draft=dateInput.value.trim(),date=draft?Number(draft):Number.NaN;
  if(dateInput.getAttribute("aria-invalid")==="true"||!Number.isInteger(date)||date<MIN_DATE_MYR||date>MAX_DATE_MYR||date!==dated.dateMyr)return "SVG export unavailable. Apply the edited date before saving the displayed lineage chart.";
  if(world.profile==="airless"||!world.species.length)return "SVG export unavailable. This profile has no species lineage.";
  if(!document.querySelector<SVGSVGElement>("#lineage-scroll > svg"))return "SVG export unavailable. No rendered lineage chart is available.";
  return "";
}
let lineageSvgSnapshotIdentity:string|null=null;
function syncLineageSvgControl(){
  syncLineageScopeControl();
  syncRevealSelectedLineageRowControl();
  const reason=lineageSvgUnavailableReason(),wasDisabled=saveLineageSvgButton.disabled;
  const snapshot=reason?null:JSON.stringify([world.digest,dated.dateMyr,selectedSpeciesId,lineageScopeSelect.value]);
  const snapshotChanged=snapshot!==lineageSvgSnapshotIdentity;
  lineageSvgSnapshotIdentity=snapshot;
  const disabled=!!reason;
  if(saveLineageSvgButton.disabled!==disabled)saveLineageSvgButton.disabled=disabled;
  if(reason){if(lineageSvgStatus.textContent!==reason)lineageSvgStatus.textContent=reason;}
  else if(wasDisabled||snapshotChanged)lineageSvgStatus.textContent=`Ready to save the displayed ${lineageScopeLabel(lineageSpeciesView().scope)} chart.`;
}
lineageScopeSelect.onchange=()=>{if(lineageScopeSelect.disabled)return;renderPanels();noteJsonExportStateChange();};
revealSelectedLineageRowButton.onclick=revealSelectedLineageRow;
dateInput.addEventListener("input",syncLineageSvgControl);
const exportJsonStatus=$("export-json-status"),pendingJsonExportCleanups=new Set<()=>void>(),pendingLineageSvgExportCleanups=new Set<()=>void>();
let lastSuccessfulJsonExportIdentity:string|undefined;
let lastSuccessfulJsonHistorySelection:string|undefined;
let jsonExportStateRevision=0,lastSuccessfulJsonStateRevision:number|undefined;
let jsonExportStatusMode:"idle"|"preparing"|"requested"|"failed"="idle";
function noteJsonExportStateChange(){
  if(jsonExportStatusMode==="requested"){
    jsonExportStateRevision++;
    syncJsonExportStatusForCurrentState();
  }
}
function syncJsonExportStatusForCurrentState(){
  if(!ready||!hasGeneratedWorld){
    exportJsonStatus.textContent=lastSuccessfulJsonExportIdentity
      ?`Previous download · ${lastSuccessfulJsonExportIdentity}. Current biosphere unavailable; generate a valid biosphere before exporting again.`
      :"Export unavailable. Generate a valid biosphere before exporting.";
    return;
  }
  if(!lastSuccessfulJsonExportIdentity){
    if(jsonExportStatusMode!=="preparing")exportJsonStatus.textContent="Ready to export the current biosphere.";
    return;
  }
  const currentIdentity=`${world.digest} · ${dated.dateMyr} Myr`;
  const currentHistorySelection=JSON.stringify([selectedHistoryEventKind,historyEventSelect.value]);
  const historySelectionChanged=lastSuccessfulJsonHistorySelection!==currentHistorySelection;
  const exportStateChanged=lastSuccessfulJsonStateRevision!==jsonExportStateRevision;
  exportJsonStatus.textContent=jsonExportStatusMode==="requested"&&lastSuccessfulJsonExportIdentity===currentIdentity&&!historySelectionChanged&&!exportStateChanged
    ?`Download requested · ${lastSuccessfulJsonExportIdentity}.`
    :`Previous download · ${lastSuccessfulJsonExportIdentity}.${historySelectionChanged?" History-event selection changed since that export.":exportStateChanged&&lastSuccessfulJsonExportIdentity===currentIdentity?" Lab view or export settings changed since that download.":""} Current biosphere · ${currentIdentity}; export again to capture it.`;
}
window.addEventListener("pagehide",()=>{
  for(const cleanup of [...pendingJsonExportCleanups,...pendingLineageSvgExportCleanups]){
    try{cleanup();}catch{/* Continue releasing the other export requests. */}
  }
});
function exportLineageSvg(){
  const unavailable=lineageSvgUnavailableReason();
  if(unavailable){syncLineageSvgControl();return;}
  let url:string|undefined,revokeTimer:number|undefined,released=false,identity="Applied biosphere lineage";
  const cleanup=()=>{
    if(released)return;
    released=true;pendingLineageSvgExportCleanups.delete(cleanup);
    try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
    finally{if(url!==undefined)URL.revokeObjectURL(url);}
  };
  lineageSvgStatus.textContent="Preparing displayed lineage SVG…";
  try{
    // Clone the entire synchronous chart DOM; scrolling and GPU state do not
    // affect its geometry, selected row, or applied-date marker.
    const source=document.querySelector<SVGSVGElement>("#lineage-scroll > svg");
    if(!source)throw new Error("The displayed lineage chart is missing");
    const svg=source.cloneNode(true) as SVGSVGElement,ns="http://www.w3.org/2000/svg";
    const box=(svg.getAttribute("viewBox")??"").trim().split(/\s+/).map(Number);
    if(box.length!==4||!box.every(Number.isFinite)||box[2]<=0||box[3]<=0)throw new Error("The displayed lineage chart has invalid dimensions");
    const [minX,minY,width,chartHeight]=box as [number,number,number,number];
    const disclosure=$("lineage-date-status").textContent??"";
    const scopeDisclosure=lineageScopeStatus.textContent??"",scope=source.dataset.lineageScope??"all-species";
    const visibleSpeciesIds=Array.from(source.querySelectorAll<SVGElement>("[data-species-id]"),row=>row.dataset.speciesId!);
    const lines:string[]=[];
    for(const word of `${scopeDisclosure} ${disclosure}`.split(/\s+/).filter(Boolean)){
      const last=lines.length-1;
      if(last<0||lines[last].length+1+word.length>100)lines.push(word);else lines[last]+=` ${word}`;
    }
    const height=chartHeight+24+lines.length*16;
    const exportWorld=world,dateMyr=dated.dateMyr,selectedSpecies=exportWorld.species.find(species=>species.id===selectedSpeciesId);
    identity=`${exportWorld.digest} · ${dateMyr} Myr · ${lineageScopeLabel(scope)}`;
    svg.setAttributeNS("http://www.w3.org/2000/xmlns/","xmlns",ns);
    svg.setAttribute("width",String(width));svg.setAttribute("height",String(height));
    svg.setAttribute("viewBox",`${minX} ${minY} ${width} ${height}`);
    svg.removeAttribute("style");svg.setAttribute("font-family","system-ui, sans-serif");
    svg.setAttribute("role","img");svg.removeAttribute("aria-label");svg.setAttribute("aria-labelledby","lineage-export-title lineage-export-description");
    for(const row of svg.querySelectorAll<SVGElement>("[data-species-id]")){
      row.removeAttribute("role");row.removeAttribute("tabindex");row.style.removeProperty("cursor");
    }
    const background=document.createElementNS(ns,"rect");
    for(const [name,value] of Object.entries({x:minX,y:minY,width,height,fill:"#07110e"}))background.setAttribute(name,String(value));
    svg.insertBefore(background,svg.firstChild);
    const title=document.createElementNS(ns,"title");title.id="lineage-export-title";title.textContent=`Biosphere lineage · ${exportWorld.name} · ${dateMyr} Myr · ${lineageScopeLabel(scope)}`;
    const description=document.createElementNS(ns,"desc");description.id="lineage-export-description";
    description.textContent=`${scopeDisclosure} ${disclosure} Selected species: ${selectedSpecies?.name??"none"}. Myr offsets from catalogue reference date.`;
    const metadata=document.createElementNS(ns,"metadata");metadata.textContent=JSON.stringify({
      kind:"biosphere-lineage-svg",biosphereVersion:exportWorld.version,generatorVersion:BIOSPHERE_VERSION,
      worldDigest:exportWorld.digest,seed:exportWorld.seed,profile:exportWorld.profile,bodyAddress:exportWorld.bodyAddress,
      planetId:exportWorld.planetId,appliedDateMyr:dateMyr,
      selectedSpecies:selectedSpecies?{id:selectedSpecies.id,name:selectedSpecies.name}:null,
      scope,scopeDisclosure,visibleSpeciesIds,totalWorldSpeciesCount:exportWorld.species.length,
      dateRangeDisclosure:disclosure,
    },null,2);
    svg.prepend(title,description,metadata);
    const footer=document.createElementNS(ns,"text");footer.setAttribute("fill","#dcebdc");footer.setAttribute("font-size","11");
    lines.forEach((line,index)=>{const span=document.createElementNS(ns,"tspan");span.setAttribute("x",String(minX+16));span.setAttribute("y",String(minY+chartHeight+20+index*16));span.textContent=line;footer.append(span);});
    svg.append(footer);
    const blob=new Blob([new XMLSerializer().serializeToString(svg)],{type:"image/svg+xml;charset=utf-8"});
    url=URL.createObjectURL(blob);pendingLineageSvgExportCleanups.add(cleanup);
    const lineageFileIdentity=selectedSpecies?encodeURIComponent(selectedSpecies.id):"all";
    const download=document.createElement("a");download.href=url;download.download=`biosphere-lineage-${exportWorld.digest}-${dateMyr}Myr-${scope}-${lineageFileIdentity}.svg`;
    revokeTimer=window.setTimeout(cleanup,1000);download.click();
    lineageSvgStatus.textContent=`Download requested · ${identity}.`;
  }catch(cause){
    try{cleanup();}catch{/* Preserve the export failure feedback. */}
    lineageSvgStatus.textContent=`SVG export request failed · ${identity}: ${cause instanceof Error?cause.message:String(cause)}. Try saving again.`;
  }
}
saveLineageSvgButton.onclick=exportLineageSvg;
function exportJson(){
  if(!ready){jsonExportStatusMode="failed";exportJsonStatus.textContent="Export unavailable. Apply a valid date or regenerate the biosphere first.";return;}
  let url:string|undefined,revokeTimer:number|undefined,released=false,identity="Applied biosphere";
  const cleanup=()=>{
    if(released)return;
    released=true;pendingJsonExportCleanups.delete(cleanup);
    try{if(revokeTimer!==undefined)window.clearTimeout(revokeTimer);}
    finally{if(url!==undefined)URL.revokeObjectURL(url);}
  };
  jsonExportStatusMode="preparing";exportJsonStatus.textContent="Preparing complete lab JSON…";
  try{
    const exportWorld=world,exportDated=dated,digest=exportWorld.digest,dateMyr=exportDated.dateMyr;
    const view=lineageSpeciesView(),visibleSpeciesIds=view.species.map(species=>species.id);
    const selectedPlacements=selectedCommunityPlacements(),selectedPlacement=selectedPlacements[communityRepresentationIndex];
    const communityRepresentation=mode==="community"&&communityCompositionApplied&&hasGeneratedWorld?{representationCount:selectedPlacements.length,selectedIndex:selectedPlacement?communityRepresentationIndex:null,selectedPlacementId:selectedPlacement?.id??null}:null;
    const cameraSnapshot={position:camera.position.toArray(),quaternion:camera.quaternion.toArray(),up:camera.up.toArray(),target:controls.target.toArray(),projectionMatrix:camera.projectionMatrix.toArray(),fov:camera.fov,aspect:camera.aspect,near:camera.near,far:camera.far,zoom:camera.zoom};
    identity=`${digest} · ${dateMyr} Myr`;
    const output=createBiosphereLabSnapshotArtifact({world:exportWorld,dated:exportDated,mode,selectedSpeciesId,selectedHistoryEventId:historyEventSelect.value,selectedHistoryEventKind,habitatId,placements,memberships,communityRepresentation,camera:cameraSnapshot,lineageView:{requestedScope:lineageScopeSelect.value,effectiveScope:view.scope,visibleSpeciesIds,visibleSpeciesCount:visibleSpeciesIds.length,traversalIssue:view.traversalIssue},presentation:{growthStage:growthStage(),preferredGrowthStage,neutralMaterial:neutral.checked},metrics:{renderer:rendererDiagnostics(),accountedBytes,geometryValidation}});
    const blob=new Blob([JSON.stringify(output,null,2)],{type:"application/json"});
    url=URL.createObjectURL(blob);pendingJsonExportCleanups.add(cleanup);
    const download=document.createElement("a");download.href=url;download.download=`biosphere-${digest}-${dateMyr}Myr.json`;
    revokeTimer=window.setTimeout(cleanup,1000);
    download.click();
    lastSuccessfulJsonExportIdentity=identity;lastSuccessfulJsonHistorySelection=JSON.stringify([selectedHistoryEventKind,historyEventSelect.value]);lastSuccessfulJsonStateRevision=jsonExportStateRevision;jsonExportStatusMode="requested";exportJsonStatus.textContent=`Download requested · ${identity}.`;
  }catch(cause){
    try{cleanup();}catch{/* Preserve the request failure in the export status. */}
    jsonExportStatusMode="failed";
    exportJsonStatus.textContent=`JSON export request failed · ${identity}: ${cause instanceof Error?cause.message:String(cause)}. Try exporting again.`;
  }
}
// Keep a pointer activation from first committing the date draft through blur/change.
for(const button of [reapplyRetainedDateButton,previousEventDateButton,nextEventDateButton])button.onpointerdown=event=>{if(event.isPrimary&&event.button===0&&!button.disabled)event.preventDefault();};
reapplyRetainedDateButton.onclick=()=>{const retainedDate=retainedDateTarget();if(retainedDate!==undefined&&!reapplyRetainedDateButton.disabled)setDate(retainedDate);};
speciesSearchInput.addEventListener('input',()=>{if(!speciesSearchInput.disabled)syncSpeciesChoices();});
clearSpeciesSearchButton.addEventListener('click',()=>{if(clearSpeciesSearchButton.disabled)return;speciesSearchInput.value='';syncSpeciesChoices();speciesSearchInput.focus({preventScroll:true});});
discardSeedDraftButton.onclick=discardSeedDraft;
$("regenerate").onclick=regenerate;seedInput.oninput=handleSeedDraftInput;seedInput.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&!e.repeat)regenerate();};profile.onchange=regenerate;const commitDate=()=>setDate(dateInput.value.trim()?Number(dateInput.value):Number.NaN);dateInput.onchange=commitDate;dateInput.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing&&!e.repeat)commitDate();};habitatSelect.onchange=()=>{habitatId=habitatSelect.value;buildView();if(activeView==="focus"&&!canFocusSpecies())setView("ground");};speciesSelect.onchange=()=>{applySpeciesSelection(speciesSelect.value);if(mode==="nursery")setView("focus");};growthSelect.onchange=()=>{preferredGrowthStage=growthSelect.value as Stage;buildView();if(mode==="nursery")setView("focus");};neutral.onchange=buildView;modeSelect.onchange=()=>{mode=modeSelect.value as Mode;buildView();if(mode==="nursery")setView("focus");};document.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach(b=>b.onclick=()=>{mode=b.dataset.mode as Mode;buildView();if(mode==="nursery")setView("focus");});document.querySelectorAll<HTMLButtonElement>("[data-era]").forEach(b=>b.onclick=()=>{const era=b.dataset.era;if(era==="microbial"){if(world.microbialMyr===null){syncMicrobialEraPreset();$("status").textContent="This profile has no modeled microbial origin.";return;}setDate(world.microbialMyr);return;}setDate(era==="formation"?world.formationMyr:0);});$("export-json").onclick=exportJson;$("ground-view").onclick=()=>setView("ground");$("overhead-view").onclick=()=>setView("overhead");$("focus-view").onclick=()=>setView("focus");
firstComplexLifeButton.onclick=jumpToFirstComplexLife;
previousCommunityRepresentationButton.onclick=()=>navigateCommunityRepresentation(-1);
nextCommunityRepresentationButton.onclick=()=>navigateCommunityRepresentation(1);
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden)renderDirty=true;
  syncCommunityRepresentationControls();
});
speciesOriginButton.onclick=()=>{const species=selectedSpeciesOriginTarget();if(species)setDate(species.birthMyr,species.id);};
speciesExtinctionButton.onclick=()=>{const target=selectedSpeciesExtinctionTarget();if(target)setDate(target.dateMyr,target.species.id);};
inspectParentSpeciesButton.onclick=()=>{const parent=selectedParentSpeciesTarget();if(parent)selectLineageSpecies(parent.id);};
childSpeciesSelect.onchange=syncChildSpeciesControl;
inspectChildSpeciesButton.onclick=()=>{const child=selectedChildSpeciesTarget();if(child)selectLineageSpecies(child.id);};
copyWorldDateLinkButton.onclick=copyWorldDateLink;
copyInspectionLinkButton.onclick=copyInspectionLink;
historyEventKindSelect.onchange=()=>{
  if(!ready||!hasGeneratedWorld)return;
  const kind=historyEventKindSelect.value;
  if(kind&&!world.events.some(event=>event.kind===kind))return;
  selectedHistoryEventKind=kind;syncHistoryEvents(true);noteJsonExportStateChange();
};
historyEventSelect.onchange=()=>{syncHistoryEventAction();noteJsonExportStateChange();};
filterEventDateNavigation.onchange=()=>{if(!ready||!hasGeneratedWorld)return;syncEventDateNavigation(false);};
goToHistoryEventButton.onclick=()=>{if(!ready)return;const event=world.events.find(item=>item.id===historyEventSelect.value&&(!selectedHistoryEventKind||item.kind===selectedHistoryEventKind));if(event)setDate(event.dateMyr,event.speciesId);};
previousEventDateButton.onclick=()=>{const target=adjacentEventDates()?.previous;if(target)setDate(target[0]);};
nextEventDateButton.onclick=()=>{const target=adjacentEventDates()?.next;if(target)setDate(target[0]);};
addEventListener("resize",layoutRenderer);
const layoutObserver=new ResizeObserver(layoutRenderer);
for(const selector of [".topbar",".side-panel",".caption","#lineage-main-panel","footer"])layoutObserver.observe(document.querySelector<HTMLElement>(selector)!);
function animate(){
  requestAnimationFrame(animate);
  // A suspended page must retain any pending redraw until it is visible again.
  if(document.hidden||previewPageDeparted)return;
  if(previewState==="unavailable")return;
  if(renderer.getContext().isContextLost()){markPreviewUnavailable();return;}
  let previousRendererFresh=rendererFresh,previousPreviewState=previewState;
  try{
    // Keep damping alive; OrbitControls' change event invalidates visible camera
    // movement without treating sub-threshold floating point drift as new work.
    controls.update();
    if(!renderDirty&&previewState!=="rebuilding"&&previewState!=="restored")return;
    previousRendererFresh=rendererFresh;previousPreviewState=previewState;
    renderer.render(scene,camera);
  }catch(cause){
    try{invalidateRendererFreshness();}catch{/* Preserve the original frame failure if counter feedback also fails. */}
    throw cause;
  }
  if(renderer.getContext().isContextLost()){markPreviewUnavailable();return;}
  renderDirty=false;
  if(ready){renderedTriangles=renderer.info.render.triangles;rendererFresh=true;}
  const counter=$("render-triangles"),triangleCount=rendererDiagnostics().triangles===null?"Unavailable":String(renderedTriangles);
  if(counter&&counter.textContent!==triangleCount)counter.textContent=triangleCount;
  if(previewState==="rebuilding"){
    previewState="restored";
    renderDirty=true;
    rendererStatus.textContent="3D preview restored.";
  }else if(previewState==="restored"){
    previewState="available";
    syncRevealSelectedLineageRowControl();
    syncMembershipCommunityControls();
    rendererStatus.textContent="";
  }
  if(rendererFresh!==previousRendererFresh||previewState!==previousPreviewState)noteJsonExportStateChange();
}
function startupReplayDateMatches(dateMyr:number){return ready&&dated.dateMyr===dateMyr;}
const startupReplay=readStartupWorldDateReplay();
layoutRenderer();requestAnimationFrame(animate);regenerate();
if(startupReplay.date!==undefined&&ready){
  setDate(startupReplay.date);
  if(startupReplay.inspection&&startupReplayDateMatches(startupReplay.date)){
    try{restoreStartupInspection(startupReplay.inspection,startupReplay.issues);}catch{/* buildView reports the failed replay and disables copy controls. */}
  }
}
const replayNotice=document.querySelector<HTMLElement>("#replay-notice")!;
const replayFeedback=[startupReplay.issues.length?`Ignored invalid replay parameter${startupReplay.issues.length>1?"s":""}: ${startupReplay.issues.join(", ")}.`:"",startupReplay.versionNotice.trim()].filter(Boolean).join(" ");
if(replayFeedback){replayNotice.textContent=replayFeedback;replayNotice.hidden=false;}
Object.defineProperty(window,"__biosphereLab",{configurable:false,writable:false,value:{get ready(){return ready;},get error(){return error||null;},get world(){return clone(world);},get dated(){return clone(dated);},get mode(){return mode;},get selectedSpeciesId(){return selectedSpeciesId;},get habitatId(){return habitatId;},get placements(){return clone(placements);},get memberships(){return clone(memberships);},get renderer(){return rendererDiagnostics();},get accountedBytes(){return accountedBytes;},get camera(){return {position:camera.position.toArray(),target:controls.target.toArray()};},get geometryValidation(){return {checked:geometryValidation.checked,failures:[...geometryValidation.failures]};}}});
