import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  BIOME_DEFINITIONS, BIOME_ECO_LINKS, BIOME_ECOLOGY_VERSION, ELEMENT_RECIPES, generateBiomePatch, biomeBlendAt, recipeFootprintM,
  type BiomeId, type BiomePatch, type BiomePatchConfig, type ElementRecipe,
} from "./biome-ecology.ts";
import { createBiomePatchComparison } from "./biome-patch-comparison.ts";
import { BIOME_PATCH_ARTIFACT_MAX_BYTES, createBiomePatchArtifact, parseBiomePatchArtifact } from "./biome-patch-artifact.ts";
import { combined, pointedRibbon, ecoFormGeometry, ecoVegetationGeometry, ecoInstanceScale, isEcoVegetationForm, renderedFootprintRatio } from "./eco-lab-forms.ts";
import "./biome-lab.css";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const seedInput = $("biome-seed") as HTMLInputElement;
const primary = $("primary-biome") as HTMLSelectElement;
const blend = $("blend-biome") as HTMLSelectElement;
const vegetationInput = $("show-vegetation") as HTMLInputElement;
const recipeInspection = $("inspect-recipe") as HTMLSelectElement;
const savePreviewButton = $<HTMLButtonElement>("save-preview"), previewExportStatus = $("preview-export-status");
let previewSaveBusy = false, previewSaveRequest = 0;
const PREVIEW_SAVE_TIMEOUT_MS = 15_000;
let previewSaveTimeout: ReturnType<typeof setTimeout> | undefined;
const pendingPreviewExportCleanups = new Set<() => void>();
const replayFallback = $("replay-link-fallback"), replayUrlInput = $("replay-link-url") as HTMLTextAreaElement;
const replaySyncStatus = $("replay-sync-status");
function clearReplayFallback() { replayFallback.hidden = true; replayUrlInput.value = ""; }
const countFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const fmt = (value: number) => countFormatter.format(value);
const densityFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const areaFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 4 });
const htmlEscapeEntities: Readonly<Record<string, string>> = Object.freeze({ "&":"&amp;", "<":"&lt;", ">":"&gt;", "\"":"&quot;", "'":"&#39;" });
const escaped = (value: string) => value.replace(/[&<>"']/g, (c) => htmlEscapeEntities[c]!);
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
const recipeById = new Map(ELEMENT_RECIPES.map((recipe) => [recipe.id, recipe]));
let selectedRecipeId="",pendingRecipeReplay:string|null=null,replayRecipeInvalid=false;

for (const biome of BIOME_DEFINITIONS) primary.add(new Option(biome.name, biome.id));
blend.add(new Option("None (single biome)", ""));
for (const biome of BIOME_DEFINITIONS) blend.add(new Option(biome.name, biome.id));
primary.value = "woodland";
type ViewMode = "ground" | "overhead" | "oblique";
let currentView: ViewMode = "ground";
const viewButtons: Record<ViewMode, HTMLButtonElement> = {
  ground: $<HTMLButtonElement>("ground-view"),
  overhead: $<HTMLButtonElement>("overhead-view"),
  oblique: $<HTMLButtonElement>("oblique-view"),
};
function readReplayState() {
  const params = new URLSearchParams(location.search), validBiomes = new Set(BIOME_DEFINITIONS.map((biome) => biome.id));
  const issues: string[] = [];
  // Capture the opened link before regeneration normalizes its URL. Keep this
  // compatibility notice separate from status updates and later copied links.
  const versions = params.getAll("biomeVersion"), versionNotice = $("replay-version-notice");
  const hasReplay = ["seed", "primary", "blend", "view", "vegetation", "recipe", "biomeVersion"].some(key => params.has(key));
  let compatibility = "";
  if (hasReplay && versions.length === 0) compatibility = "The opened replay link has no biome generator version.";
  else if (versions.length > 1) compatibility = "The opened replay link has repeated biome generator versions, so its version is ambiguous.";
  else if (versions.length === 1 && versions[0] !== BIOME_ECOLOGY_VERSION) compatibility = `The opened replay link declares biome generator ${versions[0] || "(empty)"}, which differs from the current version.`;
  versionNotice.textContent = compatibility ? `${compatibility} This lab uses ${BIOME_ECOLOGY_VERSION}; placements may differ from the saved patch. Newly copied links describe the currently applied patch.` : "";
  versionNotice.hidden = !compatibility;
  const readParam = (key: string): string | null => {
    const values = params.getAll(key);
    if (values.length > 1) { issues.push(key); return null; }
    return values[0] ?? null;
  };
  const seed = readParam("seed");
  if (seed !== null) {
    if (seed.length > 80 || !seed.trim() || /[\r\n]/.test(seed) || !isWellFormedUtf16(seed)) issues.push("seed");
    else seedInput.value = seed;
  }
  const biome = readParam("primary");
  if (biome !== null) {
    if (validBiomes.has(biome as BiomeId)) primary.value = biome;
    else issues.push("primary");
  }
  const ecotone = readParam("blend");
  if (ecotone !== null) {
    if (ecotone === "") blend.value = "";
    else if (validBiomes.has(ecotone as BiomeId) && ecotone !== primary.value) blend.value = ecotone;
    else issues.push("blend");
  }
  const view = readParam("view");
  if (view !== null) {
    if (view === "ground" || view === "overhead" || view === "oblique") currentView = view;
    else issues.push("view");
  }
  const vegetation = readParam("vegetation");
  if (vegetation !== null) {
    if (vegetation === "1") vegetationInput.checked = true;
    else if (vegetation === "0") vegetationInput.checked = false;
    else issues.push("vegetation");
  }
  const recipe=readParam("recipe");
  if(recipe!==null){
    if(recipe&&recipeById.has(recipe))pendingRecipeReplay=recipe;
    else issues.push("recipe");
  }
  return issues;
}
function syncEcotoneOptions() {
  const duplicate = !!blend.value && blend.value === primary.value;
  for (const option of blend.options) option.disabled = !!option.value && option.value === primary.value;
  if (duplicate) blend.value = "";
  return duplicate;
}

const scene = new THREE.Scene();
scene.background = new THREE.Color("#07110e");
scene.fog = new THREE.FogExp2("#07110e", 0.009);
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 450);
let renderer: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" }); }
catch (error) {
  document.getElementById("status")!.textContent = "WebGL could not be initialized. This lab needs WebGL support; see the console for details.";
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>("input, select, button").forEach(control => control.disabled = true);
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
const viewport = $("viewport");
viewport.append(renderer.domElement);
renderer.domElement.tabIndex = 0;
renderer.domElement.setAttribute("aria-label", "Biome Lab 3D composition preview");
renderer.domElement.setAttribute("aria-describedby", "biome-camera-help");
let previewState: "available" | "unavailable" | "recovering" = "available";
let renderCountersFresh = false, lastRender = 0;
let previewDirty = true, previewPageAway = false;
let rendererWidth = 0, rendererHeight = 0;
function resizeRenderer() {
  const width = Math.max(1, viewport.clientWidth), height = Math.max(1, viewport.clientHeight);
  if (width === rendererWidth && height === rendererHeight) return;
  invalidateRendererCounters();
  invalidatePreviewSave("Preview resized. Save a new PNG when the view is ready.");
  rendererWidth = width; rendererHeight = height;
  camera.aspect = width / height; camera.updateProjectionMatrix();
  renderer.setSize(width, height);
}
resizeRenderer();
new ResizeObserver(resizeRenderer).observe(viewport);
// Preview availability is independent of patch generation and export validity.
const rendererStatus = $("renderer-status");
function previewAvailable() {
  return previewState === "available" && !renderer.getContext().isContextLost();
}
function rendererSnapshot() {
  const available = renderCountersFresh && previewAvailable();
  return {
    fresh: available,
    calls: available ? renderer.info.render.calls : null,
    previewState,
    triangles: available ? renderer.info.render.triangles : null,
    memory: {
      geometries: available ? renderer.info.memory.geometries : null,
      textures: available ? renderer.info.memory.textures : null,
    },
  };
}
function renderCallsLabel() {
  if (!previewAvailable()) return "Unavailable";
  return renderCountersFresh ? String(renderer.info.render.calls) : "Pending render";
}
function invalidateRendererCounters() {
  previewDirty = true;
  renderCountersFresh = false;
  const calls = $("render-calls");
  if (calls) {
    const label = renderCallsLabel();
    if (calls.textContent !== label) calls.textContent = label;
  }
}
function renderPreviewFrame(time: number) {
  try { renderer.render(scene, camera); }
  catch (error) {
    previewState = renderer.getContext().isContextLost() ? "unavailable" : "recovering";
    invalidateRendererCounters();
    rendererStatus.textContent = `3D preview unavailable: ${error instanceof Error ? error.message : String(error)}. Waiting for a successful render.`;
    invalidatePreviewSave("Preview PNG unavailable after a render failure. Save a new PNG when the preview recovers.");
    syncPreviewSaveAvailability();
    throw error;
  }
  if (renderer.getContext().isContextLost()) {
    invalidateRendererCounters();
    return false;
  }
  previewDirty = false;
  const recovered = previewState === "recovering";
  if (recovered) {
    previewState = "available";
    rendererStatus.textContent = "";
    syncPreviewSaveAvailability();
  }
  const firstFreshFrame = !renderCountersFresh;
  renderCountersFresh = true;
  if (firstFreshFrame || time - lastRender > 300) {
    lastRender = time;
    const calls = $("render-calls");
    if (calls) {
      const count = renderCallsLabel();
      if (calls.textContent !== count) calls.textContent = count;
    }
  }
  return true;
}
renderer.domElement.addEventListener("webglcontextlost", (event) => {
  event.preventDefault();
  previewState = "unavailable";
  invalidateRendererCounters();
  invalidatePreviewSave("Preview PNG unavailable while WebGL is lost. Try again after restoration.");
  syncPreviewSaveAvailability();
  const calls = $("render-calls");
  if (calls) calls.textContent = "Unavailable";
  rendererStatus.textContent = "3D preview unavailable: WebGL context lost. Waiting for the browser to restore the preview.";
});
renderer.domElement.addEventListener("webglcontextrestored", () => {
  previewState = "recovering";
  invalidateRendererCounters();
  invalidatePreviewSave("WebGL preview is recovering. Save a new PNG after restoration.");
  syncPreviewSaveAvailability();
  const calls = $("render-calls");
  if (calls) calls.textContent = "Unavailable";
  rendererStatus.textContent = "WebGL context restored. Rebuilding the 3D preview…";
});
const controls = new OrbitControls(camera, renderer.domElement);
controls.addEventListener("change", () => {
  invalidateRendererCounters();
  if (!previewAvailable()) {
    syncPreviewSaveAvailability();
    return;
  }
  invalidatePreviewSave("Camera changed. Save a new PNG when the view is settled.");
});
controls.enableDamping = true; controls.dampingFactor = 0.07;
controls.minDistance = 9; controls.maxDistance = 220; controls.maxPolarAngle = Math.PI * 0.495;
function cameraInputAvailable() {
  return controls.enabled && labReady && !document.hidden && previewAvailable();
}
// Capture runs before OrbitControls so an unavailable preview cannot consume a camera key.
renderer.domElement.addEventListener("keydown", (event) => {
  const arrowKey = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.code);
  const plainPageKey = (event.code === "PageUp" || event.code === "PageDown") && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
  if ((!arrowKey && !plainPageKey) || cameraInputAvailable()) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, { capture: true });
controls.listenToKeyEvents(renderer.domElement);
renderer.domElement.addEventListener("keydown", (event) => {
  if (!cameraInputAvailable() || (event.code !== "PageUp" && event.code !== "PageDown") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  camera.position.sub(controls.target).multiplyScalar(event.code === "PageUp" ? 0.9 : 1.1).clampLength(controls.minDistance, controls.maxDistance).add(controls.target);
  controls.update();
});
scene.add(new THREE.HemisphereLight("#b6d7ff", "#24331f", 2.1));
const sun = new THREE.DirectionalLight("#ffe1b1", 3.5); sun.position.set(-60, 90, 35); sun.castShadow = false; scene.add(sun);

const groundCanvas = document.createElement("canvas"); groundCanvas.width = groundCanvas.height = 128;
const groundTexture = new THREE.CanvasTexture(groundCanvas); groundTexture.colorSpace = THREE.SRGBColorSpace;
const bed = new THREE.Mesh(new THREE.PlaneGeometry(128, 128), new THREE.MeshStandardMaterial({map:groundTexture, roughness:1}));
bed.rotation.x = -Math.PI / 2; bed.position.set(0, -0.03, 0); scene.add(bed);
const gridPoints: number[] = [];
for (let metre = -60; metre <= 60; metre += 10) { gridPoints.push(metre,.01,-64, metre,.01,64, -64,.01,metre, 64,.01,metre); }
const gridGeometry = new THREE.BufferGeometry(); gridGeometry.setAttribute("position", new THREE.Float32BufferAttribute(gridPoints, 3));
const boundary = new THREE.LineSegments(gridGeometry, new THREE.LineBasicMaterial({color:"#6d9872", transparent:true, opacity:.24})); scene.add(boundary);
const ecologyRoot = new THREE.Group(); scene.add(ecologyRoot);
function recipeIncludedByFilters(id: string) {
  return (!selectedRecipeId || id === selectedRecipeId) && (vegetationInput.checked || recipeById.get(id)?.kind === "rock");
}
function syncFilterInclusionStatus() {
  const status = $("filter-inclusion-status");
  if (!labReady) {
    status.textContent = "Filter inclusion unavailable. Generate a valid patch.";
    return;
  }
  const total = patch.placements.length;
  const included = patch.placements.reduce((count, placement) => count + Number(recipeIncludedByFilters(placement.recipeId)), 0);
  status.textContent = `Filters include ${fmt(included)} of ${fmt(total)} placements.${total === 0 ? " The applied patch has no placements." : included === 0 ? " No placements are enabled by the current filters." : ""}`;
}
function applyVegetationVisibility() {
  invalidateRendererCounters();
  invalidatePreviewSave("Visible recipes changed. Save a new PNG for this inspection.");
  for(const child of ecologyRoot.children){
    const id=child.name.slice("biome:".length);
    child.visible=recipeIncludedByFilters(id);
  }
  syncFilterInclusionStatus();
  syncRecipeInspectionStatus();
  syncFitAvailability();
}

function bladeClump(recipe: ElementRecipe, count: number, reed = false) {
  const parts: {geometry:THREE.BufferGeometry;position:THREE.Vector3;rotation:THREE.Quaternion;color:string}[]=[];
  const yAxis=new THREE.Vector3(0,1,0);
  for(let i=0;i<count;i++) { const angle=i*2.39996, radius=.08+.9*((i*17)%count)/count, height=(reed?.72:.56)+((i*13)%11)/50; parts.push({geometry:pointedRibbon(height,.018+(i%3)*.006,.12+(i%5)*.025),position:new THREE.Vector3(Math.cos(angle)*radius,0,Math.sin(angle)*radius),rotation:new THREE.Quaternion().setFromAxisAngle(yAxis,angle),color:recipe.color}); }
  return combined(parts);
}
function recipeGeometry(recipe: ElementRecipe) {
  // ECO-CLASS-1 forms (BIOME2-ECO, src/eco-lab-forms.ts): vegetation arrives
  // normalised to unit height and unit crown radius; eco rocks stay raw.
  const eco = ecoVegetationGeometry(recipe) ?? ecoFormGeometry(recipe); if (eco) return eco;
  const f = recipe.form.toLowerCase();
  if (recipe.kind === "tree" && (f.includes("conifer") || f.includes("pine"))) return combined([
    { geometry: new THREE.CylinderGeometry(.035, .055, .34, 6), position:new THREE.Vector3(0,.17,0), color:"#60472c" },
    { geometry: new THREE.ConeGeometry(.24, .62, 7), position:new THREE.Vector3(0,.48,0), color:recipe.color },
    { geometry: new THREE.ConeGeometry(.17, .52, 7), position:new THREE.Vector3(0,.72,0), color:recipe.color },
  ]);
  if (recipe.kind === "tree") return combined([
    { geometry: new THREE.CylinderGeometry(.04, .06, .82, 7), position:new THREE.Vector3(0,.41,0), color:"#60472c" },
    { geometry: new THREE.IcosahedronGeometry(.22, 1), position:new THREE.Vector3(0,.8,0), scale:new THREE.Vector3(1.15,.8,1.15), color:recipe.color },
    { geometry: new THREE.IcosahedronGeometry(.15, 1), position:new THREE.Vector3(.11,.84,.04), color:recipe.color },
  ]);
  if ((recipe.kind === "shrub" || recipe.kind === "grass") && (f.includes("reed") || f.includes("rush"))) return bladeClump(recipe, 24, true);
  if (recipe.kind === "shrub") { const radius=f.includes("low") ? .38 : .55; return combined([{geometry:new THREE.IcosahedronGeometry(radius, 1).scale(1,1/radius,1), color:recipe.color}]); }
  if (recipe.kind === "grass") return bladeClump(recipe, 32);
  if (f.includes("slab")) return combined([{geometry:new THREE.BoxGeometry(1.15,.42,.72, 1,1,1).translate(0,.2,0),color:recipe.color}]);
  if (f.includes("angular")) return combined([{geometry:new THREE.DodecahedronGeometry(.55, 0).scale(1,.7,.9).translate(0,.38,0),color:recipe.color}]);
  return combined([{geometry:new THREE.IcosahedronGeometry(.55, 1).scale(1,.7,.9).translate(0,.38,0),color:recipe.color}]);
}
const geometryCache = new Map<string, THREE.BufferGeometry>();
const ecoVegetation = new Set(ELEMENT_RECIPES.filter((r) => r.kind !== "rock" && isEcoVegetationForm(r.form)).map((r) => r.id));
const materialCache = new Map<string, THREE.MeshStandardMaterial>();
const geometryValidation = { checked: 0, failures: [] as string[] };
function normalizeVegetationGeometry(geometry: THREE.BufferGeometry) {
  const positions = geometry.getAttribute("position") as THREE.BufferAttribute;
  let minY:number,maxY:number;
  if(geometry.boundingBox){minY=geometry.boundingBox.min.y;maxY=geometry.boundingBox.max.y;}
  else{minY=Infinity;maxY=-Infinity;for(let i=0;i<positions.count;i++){const y=positions.getY(i);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}}
  const height=maxY-minY;
  if(!Number.isFinite(height)||height<=0) throw new Error("Cannot normalize vegetation geometry with invalid height");
  geometry.scale(1,1/height,1);
  geometry.translate(0,-minY/height,0);
  geometry.computeVertexNormals();
}
function validateGeometry(name: string, geometry: THREE.BufferGeometry) {
  geometryValidation.checked++;
  const positions=geometry.getAttribute("position") as THREE.BufferAttribute|undefined, normals=geometry.getAttribute("normal") as THREE.BufferAttribute|undefined;
  if(!positions || !normals) { geometryValidation.failures.push(`${name}: missing position or normal`); return; }
  if(positions.itemSize!==3||normals.itemSize!==3||positions.count!==normals.count) { geometryValidation.failures.push(`${name}: invalid position or normal shape`); return; }
  for(const attribute of [positions,normals]) for(let i=0;i<attribute.count;i++) for(let c=0;c<attribute.itemSize;c++) if(!Number.isFinite(attribute.getComponent(i,c))) { geometryValidation.failures.push(`${name}: non-finite attribute`); return; }
  if(geometry.index&&geometry.index.itemSize!==1) { geometryValidation.failures.push(`${name}: invalid index shape`); return; }
  const indexAttribute=geometry.index,indexArray=indexAttribute?.array;
  if(indexAttribute&&((indexAttribute as THREE.BufferAttribute&{isFloat16BufferAttribute?:boolean}).isFloat16BufferAttribute||!(indexArray instanceof Uint8Array||indexArray instanceof Uint8ClampedArray||indexArray instanceof Uint16Array||indexArray instanceof Uint32Array))) { geometryValidation.failures.push(`${name}: unsupported index storage`); return; }
  const indices=geometry.index?.array,indexCount=indices?.length??positions.count;
  if(indexCount===0) { geometryValidation.failures.push(`${name}: no triangles`); return; }
  if(indexCount%3) { geometryValidation.failures.push(`${name}: incomplete triangle`); return; }
  const ab=new THREE.Vector3(),ac=new THREE.Vector3();
  for(let i=0;i<indexCount;i+=3) { const a=indices?indices[i]!:i,b=indices?indices[i+1]!:i+1,c=indices?indices[i+2]!:i+2; if(!Number.isInteger(a)||!Number.isInteger(b)||!Number.isInteger(c)||a>=positions.count||b>=positions.count||c>=positions.count||a<0||b<0||c<0) { geometryValidation.failures.push(`${name}: invalid triangle index`); return; } const ax=positions.getX(a),ay=positions.getY(a),az=positions.getZ(a); ab.set(positions.getX(b)-ax,positions.getY(b)-ay,positions.getZ(b)-az); ac.set(positions.getX(c)-ax,positions.getY(c)-ay,positions.getZ(c)-az); if(ab.cross(ac).lengthSq()<1e-12) { geometryValidation.failures.push(`${name}: degenerate triangle`); return; } }
}
const geometryFor = (r: ElementRecipe) => { let geometry=geometryCache.get(r.id); if(!geometry){geometry=recipeGeometry(r); if(r.kind!=="rock") normalizeVegetationGeometry(geometry); validateGeometry(r.id,geometry); validateEcoFootprint(r,geometry); geometryCache.set(r.id,geometry);} return geometry; };
// Rendered crown radius must equal the queryable footprint (recipeFootprintM)
// for every eco vegetation form; a mismatch is a geometry validation failure.
function validateEcoFootprint(r: ElementRecipe, geometry: THREE.BufferGeometry) { if (!ecoVegetation.has(r.id)) return; const ratio = renderedFootprintRatio(r, geometry, r.maxSizeM); if (!Number.isFinite(ratio)||Math.abs(ratio - 1) > .01) geometryValidation.failures.push(`${r.id}: rendered radius ${ratio.toFixed(3)}x its footprint`); }
const materialFor = (r: ElementRecipe) => materialCache.get(r.id) ?? (materialCache.set(r.id, new THREE.MeshStandardMaterial({ color:"#ffffff", vertexColors:true, side:THREE.DoubleSide, roughness:.88, metalness:0, flatShading:true })), materialCache.get(r.id)!);
let patch: BiomePatch;
let currentConfig: BiomePatchConfig;
let appliedSettings: {seed:string;biome:BiomeId;blend:string}|undefined;
let accountedBytes = 0;
let labReady = false, lastError = "", copyReplayRequest = 0;
type PatchReference = Pick<BiomePatch, "version" | "config" | "digest" | "areaHa" | "counts" | "recipeCounts" | "rejected" | "canopyCoverEstimate" | "groundCoverEstimate">;
let patchReference: PatchReference | undefined;
const pinReferenceButton = $<HTMLButtonElement>("pin-patch-reference");
const replaceReferenceButton = $<HTMLButtonElement>("replace-patch-reference");
const clearReferenceButton = $<HTMLButtonElement>("clear-patch-reference");
const useReferenceSettingsButton = $<HTMLButtonElement>("use-reference-settings");
const referenceSettingsStatus = $("reference-settings-status");
const exportComparisonButton = $<HTMLButtonElement>("export-patch-comparison");
const changedRecipesOnlyInput = $<HTMLInputElement>("changed-recipes-only");
let changedRecipesOnly = false;
const recipeComparisonOrderSelect = $<HTMLSelectElement>("recipe-comparison-order");
let recipeComparisonOrder: "id" | "absolute-change" = "id";
const recipeComparisonDirectionSelect = $<HTMLSelectElement>("recipe-comparison-direction");
let recipeComparisonDirection: "any" | "higher" | "lower" = "any";
const comparisonPanel = $("patch-comparison");
function patchIdentity(value: PatchReference) {
  const config = value.config;
  return `Seed: ${config.seed} · Biomes: ${config.biome}${config.blendBiome ? ` / ${config.blendBiome}` : ""} · ${areaFormatter.format(value.areaHa)} ha · Generator: ${value.version} · Digest: ${value.digest}`;
}
function signedCount(value: number) { return `${value > 0 ? "+" : ""}${fmt(value)}`; }
function signedArea(value: number) { return `${value > 0 ? "+" : ""}${areaFormatter.format(value)} ha`; }
function footprintDelta(value: number) {
  const rounded = Number((value * 100).toFixed(1));
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)} pp`;
}
function syncPatchComparison() {
  const pinDisabled = !labReady || !!patchReference;
  if (pinReferenceButton.disabled !== pinDisabled) pinReferenceButton.disabled = pinDisabled;
  const replaceDisabled = !labReady || !patchReference;
  if (replaceReferenceButton.disabled !== replaceDisabled) replaceReferenceButton.disabled = replaceDisabled;
  const clearDisabled = !patchReference;
  if (clearReferenceButton.disabled !== clearDisabled) clearReferenceButton.disabled = clearDisabled;
  const useSettingsDisabled = !patchReference;
  if (useReferenceSettingsButton.disabled !== useSettingsDisabled) useReferenceSettingsButton.disabled = useSettingsDisabled;
  const exportDisabled = !labReady || !patchReference;
  if (exportComparisonButton.disabled !== exportDisabled) exportComparisonButton.disabled = exportDisabled;
  if (changedRecipesOnlyInput.disabled !== exportDisabled) changedRecipesOnlyInput.disabled = exportDisabled;
  changedRecipesOnlyInput.checked = changedRecipesOnly;
  if (recipeComparisonOrderSelect.disabled !== exportDisabled) recipeComparisonOrderSelect.disabled = exportDisabled;
  recipeComparisonOrderSelect.value = recipeComparisonOrder;
  if (recipeComparisonDirectionSelect.disabled !== exportDisabled) recipeComparisonDirectionSelect.disabled = exportDisabled;
  recipeComparisonDirectionSelect.value = recipeComparisonDirection;
  const nodes: HTMLElement[] = [];
  const paragraph = (text: string) => { const node = document.createElement("p"); node.textContent = text; nodes.push(node); };
  paragraph(patchReference ? `Reference — ${patchIdentity(patchReference)}` : "No reference pinned. Pin the applied patch before regenerating a comparison.");
  paragraph(labReady ? `Current — ${patchIdentity(patch)}` : "Current unavailable. Regenerate a complete patch to compare; any pinned reference is retained.");
  if (patchReference && labReady) {
    const reference = patchReference, current = patch;
    paragraph(`Patch area: Reference ${areaFormatter.format(reference.areaHa)} ha · Current ${areaFormatter.format(current.areaHa)} ha · Difference ${signedArea(current.areaHa - reference.areaHa)} (current minus reference; not normalized).`);
    paragraph(`Trees: Reference ${fmt(reference.counts.tree)} · Current ${fmt(patch.counts.tree)} · Difference ${signedCount(patch.counts.tree - reference.counts.tree)}.`);
    paragraph(`Shrubs: Reference ${fmt(reference.counts.shrub)} · Current ${fmt(patch.counts.shrub)} · Difference ${signedCount(patch.counts.shrub - reference.counts.shrub)}.`);
    paragraph(`Grass patches: Reference ${fmt(reference.counts.grass)} · Current ${fmt(patch.counts.grass)} · Difference ${signedCount(patch.counts.grass - reference.counts.grass)}.`);
    paragraph(`Rocks: Reference ${fmt(reference.counts.rock)} · Current ${fmt(patch.counts.rock)} · Difference ${signedCount(patch.counts.rock - reference.counts.rock)}.`);
    paragraph(`Candidates rejected by competition: reference ${fmt(reference.rejected.competition)} · current ${fmt(patch.rejected.competition)} · current minus reference ${signedCount(patch.rejected.competition - reference.rejected.competition)}. This count does not measure ecological quality or coverage.`);
    paragraph(`Canopy footprint: Reference ${(reference.canopyCoverEstimate * 100).toFixed(1)}% · Current ${(patch.canopyCoverEstimate * 100).toFixed(1)}% · Difference ${footprintDelta(patch.canopyCoverEstimate - reference.canopyCoverEstimate)}.`);
    paragraph(`Ground patch footprint: Reference ${(reference.groundCoverEstimate * 100).toFixed(1)}% · Current ${(patch.groundCoverEstimate * 100).toFixed(1)}% · Difference ${footprintDelta(patch.groundCoverEstimate - reference.groundCoverEstimate)}.`);
    paragraph("Footprint values are rounded independently; differences are current minus reference. pp = percentage points. Footprints are projected recipe envelopes, not visible pixel coverage or measured ecological cover.");
    const recipeIds = [...new Set([...Object.keys(reference.recipeCounts), ...Object.keys(current.recipeCounts)])].sort();
    let higherRecipeCounts = 0, lowerRecipeCounts = 0, equalRecipeCounts = 0;
    for (const id of recipeIds) {
      const difference = (current.recipeCounts[id] ?? 0) - (reference.recipeCounts[id] ?? 0);
      if (difference > 0) higherRecipeCounts++;
      else if (difference < 0) lowerRecipeCounts++;
      else equalRecipeCounts++;
    }
    paragraph(`Recipe IDs with current counts higher than reference: ${fmt(higherRecipeCounts)}; lower: ${fmt(lowerRecipeCounts)}; equal: ${fmt(equalRecipeCounts)}.`);
    const visibleRecipeIds = recipeIds.filter(id => {
      const difference = (current.recipeCounts[id] ?? 0) - (reference.recipeCounts[id] ?? 0);
      return recipeComparisonDirection === "higher" ? difference > 0
        : recipeComparisonDirection === "lower" ? difference < 0
        : !changedRecipesOnly || difference !== 0;
    });
    if (recipeComparisonOrder === "absolute-change") visibleRecipeIds.sort((a, b) => {
      const difference = Math.abs((current.recipeCounts[b] ?? 0) - (reference.recipeCounts[b] ?? 0))
        - Math.abs((current.recipeCounts[a] ?? 0) - (reference.recipeCounts[a] ?? 0));
      return difference || (a < b ? -1 : a > b ? 1 : 0);
    });
    paragraph("Recipe counts and differences (current minus reference; missing recipes count as zero):");
    paragraph(`Showing ${fmt(visibleRecipeIds.length)} of ${fmt(recipeIds.length)} recipes · Direction: ${recipeComparisonDirection === "higher" ? "Higher" : recipeComparisonDirection === "lower" ? "Lower" : "Any"} · Order: ${recipeComparisonOrder === "absolute-change" ? "Largest absolute count change (Recipe ID ties)" : "Recipe ID"}.`);
    const list = document.createElement("ul");
    for (const id of visibleRecipeIds) {
      const item = document.createElement("li"), recipe = recipeById.get(id);
      const referenceCount = reference.recipeCounts[id] ?? 0, currentCount = current.recipeCounts[id] ?? 0;
      const label = recipe ? `${recipe.name} (${id})` : id;
      const unit = recipe?.kind === "grass" ? "grass patches" : "placements";
      item.textContent = `${label}: Reference ${fmt(referenceCount)} · Current ${fmt(currentCount)} · Difference ${signedCount(currentCount - referenceCount)} ${unit}`;
      if (recipe && currentCount > 0) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `Inspect current ${recipe.name}`;
        button.setAttribute("aria-describedby", "recipe-inspection-hint recipe-inspection-status");
        button.addEventListener("click", () => {
          if (!button.isConnected || !comparisonPanel.contains(button) || button.disabled || !labReady || patch !== current || patchReference !== reference || !recipeById.has(id) || !(patch.recipeCounts[id] > 0)) return;
          inspectRecipe(id);
        });
        item.append(" ", button);
      }
      list.append(item);
    }
    if (visibleRecipeIds.length) nodes.push(list);
    else if (recipeComparisonDirection !== "any") paragraph(`No recipe counts are ${recipeComparisonDirection} than reference.`);
    else if (changedRecipesOnly) paragraph("No recipe counts differ.");
    else paragraph("No recipe placements in either patch.");
  }
  comparisonPanel.replaceChildren(...nodes);
}
function pinAppliedPatch(replace: boolean) {
  if (!labReady || replace !== !!patchReference) return;
  referenceSettingsStatus.textContent = "";
  // Retain metric records only; placements and Three.js resources stay owned by the applied patch.
  patchReference = {
    version: patch.version, config: { ...patch.config }, digest: patch.digest, areaHa: patch.areaHa,
    counts: { ...patch.counts }, recipeCounts: { ...patch.recipeCounts }, rejected: { ...patch.rejected },
    canopyCoverEstimate: patch.canopyCoverEstimate, groundCoverEstimate: patch.groundCoverEstimate,
  };
  syncPatchComparison();
}
const REPLAY_COPY_TIMEOUT_MS = 15_000;
let cancelReplayCopy: (() => void) | undefined;
function syncPreviewSaveAvailability() {
  const disabled = previewSaveBusy || !labReady || !previewAvailable();
  if (savePreviewButton.disabled !== disabled) savePreviewButton.disabled = disabled;
}
function clearPreviewSaveTimeout() {
  if (previewSaveTimeout !== undefined) clearTimeout(previewSaveTimeout);
  previewSaveTimeout = undefined;
}
function invalidatePreviewSave(message: string) {
  clearPreviewSaveTimeout();
  if (previewSaveBusy) {
    previewSaveRequest++;
    previewSaveBusy = false;
    previewExportStatus.textContent = message;
    syncPreviewSaveAvailability();
  } else if (previewExportStatus.textContent.startsWith("Saved preview")) {
    previewExportStatus.textContent = message;
  }
}
window.addEventListener("pagehide", () => {
  previewPageAway = true;
  invalidateRendererCounters();
  invalidatePreviewSave("Preview PNG request cancelled when leaving this page. Save a new PNG to retry.");
  for (const cleanup of pendingPreviewExportCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other PNG requests. */ }
  }
});
window.addEventListener("pageshow", () => {
  previewPageAway = false;
  invalidateRendererCounters();
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) invalidateRendererCounters();
});
function previewExportSnapshot() {
  return JSON.stringify({
    position: camera.position.toArray(), quaternion: camera.quaternion.toArray(),
    projection: camera.projectionMatrix.elements, target: controls.target.toArray(),
    vegetation: vegetationInput.checked, recipe: selectedRecipeId,
    fogDensity: scene.fog instanceof THREE.FogExp2 ? scene.fog.density : null,
    width: renderer.domElement.width, height: renderer.domElement.height,
  });
}
function savePreview() {
  if (previewSaveBusy) return;
  if (!labReady || !previewAvailable()) {
    previewExportStatus.textContent = "Generate a valid patch and wait for the WebGL preview before saving a PNG.";
    syncPreviewSaveAvailability();
    return;
  }
  const request = ++previewSaveRequest, requestedPatch = patch, canvas = renderer.domElement;
  const width = canvas.width, height = canvas.height;
  previewSaveBusy = true;
  previewExportStatus.textContent = "Preparing preview PNG…";
  syncPreviewSaveAvailability();
  const current = () => request === previewSaveRequest;
  const fail = (error: unknown) => {
    if (current()) previewExportStatus.textContent = `Could not save preview PNG: ${error instanceof Error ? error.message : String(error)}`;
  };
  const finish = () => { if (current()) { clearPreviewSaveTimeout(); previewSaveBusy = false; syncPreviewSaveAvailability(); } };
  try {
    // Render and request the pixel snapshot in the same task; the normal
    // renderer can keep its default preserveDrawingBuffer: false setting.
    if (!renderPreviewFrame(performance.now()) || !previewAvailable()) throw new Error("WebGL preview is lost or recovering. Try again after restoration.");
    const snapshot = previewExportSnapshot();
    previewSaveTimeout = setTimeout(() => {
      if (!current()) return;
      fail(new Error("PNG encoding timed out after 15 seconds. Try saving again."));
      finish();
      // Encoding may continue in the browser, but its late callback must not download.
      previewSaveRequest++;
    }, PREVIEW_SAVE_TIMEOUT_MS);
    canvas.toBlob((blob) => {
      if (!current()) return;
      clearPreviewSaveTimeout();
      let url: string | undefined, revokeTimer: number | undefined, released = false;
      const cleanup = () => {
        if (released) return;
        released = true; pendingPreviewExportCleanups.delete(cleanup);
        try { if (revokeTimer !== undefined) window.clearTimeout(revokeTimer); }
        finally { if (url !== undefined) URL.revokeObjectURL(url); }
      };
      try {
        if (!labReady || patch !== requestedPatch || !previewAvailable() || previewExportSnapshot() !== snapshot) {
          throw new Error("Preview changed while preparing the PNG. Save a new PNG when the view is ready.");
        }
        if (!blob) throw new Error("The browser did not produce a PNG image.");
        url = URL.createObjectURL(blob); pendingPreviewExportCleanups.add(cleanup);
        const link = document.createElement("a");
        link.href = url; link.download = `biome-preview-${requestedPatch.digest}-${width}x${height}.png`;
        document.body.append(link);
        try {
          revokeTimer = window.setTimeout(cleanup, 1000);
          link.click();
        } finally { link.remove(); }
        if (current()) previewExportStatus.textContent = `Saved preview (${width} × ${height} pixels). Controls and diagnostics are excluded.`;
      } catch (error) {
        try { cleanup(); } catch { /* Preserve the request failure in the PNG export status. */ }
        fail(error);
      }
      finally { finish(); }
    }, "image/png");
  } catch (error) { fail(error); finish(); }
}
function syncFitAvailability() {
  const count = ecologyRoot.children.reduce((total, child) => total + (child.visible && child instanceof THREE.InstancedMesh ? child.count : 0), 0);
  $("fit-visible").toggleAttribute("disabled", !labReady || count === 0);
  $("fit-visible-status").textContent = !labReady ? "Generate a valid patch before fitting." : count === 0 ? "No visible elements to fit. Change the recipe or vegetation filter." : `Fit ${fmt(count)} visible elements using the current viewing direction.`;
}
function fitVisibleElements() {
  if (!labReady) { syncFitAvailability(); return; }
  invalidateRendererCounters();
  invalidatePreviewSave("Visible elements are being fitted. Save a new PNG for the fitted view.");
  const bounds = new THREE.Box3(), instance = new THREE.Matrix4(), transform = new THREE.Matrix4(), transformed = new THREE.Box3();
  ecologyRoot.updateWorldMatrix(true, true);
  ecologyRoot.traverseVisible((child) => {
    if (!(child instanceof THREE.InstancedMesh)) return;
    child.geometry.computeBoundingBox();
    const localBounds = child.geometry.boundingBox;
    if (!localBounds || localBounds.isEmpty()) return;
    for (let i = 0; i < child.count; i++) {
      child.getMatrixAt(i, instance);
      transform.multiplyMatrices(child.matrixWorld, instance);
      transformed.copy(localBounds).applyMatrix4(transform);
      bounds.union(transformed);
    }
  });
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  if (bounds.isEmpty() || ![...sphere.center.toArray(), sphere.radius].every(Number.isFinite)) {
    $("fit-visible-status").textContent = "No finite visible geometry bounds are available to fit.";
    return;
  }
  // A bounding sphere fits at every viewing angle, including tall or rotated instances.
  const verticalHalfFov = THREE.MathUtils.degToRad(camera.getEffectiveFOV()) / 2;
  const halfFov = Math.min(verticalHalfFov, Math.atan(Math.tan(verticalHalfFov) * camera.aspect));
  if (!(halfFov > 0 && halfFov < Math.PI / 2)) return;
  const damping = controls.enableDamping;
  try {
    controls.enableDamping = false;
    controls.update(); // Drain pending orbit/pan motion before preserving its direction.
    const direction = camera.position.clone().sub(controls.target).normalize();
    if (direction.lengthSq() === 0) direction.set(0, 0, 1);
    const radius = Math.max(sphere.radius, 0.05), distance = radius / Math.sin(halfFov) * 1.1;
    controls.minDistance = Math.max(0.01, radius * 0.01);
    controls.maxDistance = Math.max(220, distance * 4);
    camera.near = Math.max(0.001, Math.min(0.1, controls.minDistance * 0.1));
    camera.far = Math.max(450, controls.maxDistance + radius * 1.1);
    camera.updateProjectionMatrix();
    controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(direction, distance);
    camera.lookAt(controls.target);
    controls.update();
  } finally {
    controls.enableDamping = damping;
  }
  if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0;
  $("fit-visible-status").textContent = "Visible elements fitted. Replay links still restore the selected named view.";
}
function syncRecipeInspectionStatus(){
  const status=$<HTMLElement>("recipe-inspection-status");
  if(!selectedRecipeId){status.textContent="Showing all recipes.";return;}
  const recipe=recipeById.get(selectedRecipeId),count=patch?.recipeCounts?.[selectedRecipeId]??0;
  status.textContent=recipe?`Inspecting ${recipe.name} · ${fmt(count)} placed. ${recipe.kind!=="rock"&&!vegetationInput.checked?"Show vegetation is off, so this recipe stays hidden.":""}`:"Showing all recipes.";
}
function syncRecipeInspectionOptions(){
  const entries=Object.entries(patch.recipeCounts).filter(([,count])=>count>0).sort(([a],[b])=>(recipeById.get(a)?.name??a).localeCompare(recipeById.get(b)?.name??b));
  const available=new Set(entries.map(([id])=>id));
  if(selectedRecipeId&&!available.has(selectedRecipeId))selectedRecipeId="";
  recipeInspection.replaceChildren(new Option("All recipes",""),...entries.map(([id,count])=>new Option(`${recipeById.get(id)?.name??id} · ${fmt(count)}`,id)));
  recipeInspection.value=selectedRecipeId;syncRecipeInspectionStatus();syncRecipeRowControls();
}
function syncRecipeRowControls(){
  const selectorDisabled=!labReady;
  if(recipeInspection.disabled!==selectorDisabled)recipeInspection.disabled=selectorDisabled;
  for(const button of $("recipe-counts").querySelectorAll<HTMLButtonElement>('button[data-recipe-id]')){
    const disabled=!labReady;
    if(button.disabled!==disabled)button.disabled=disabled;
    const pressed=String(button.dataset.recipeId===selectedRecipeId);
    if(button.getAttribute("aria-pressed")!==pressed)button.setAttribute("aria-pressed",pressed);
  }
}
function inspectRecipe(id:string){
  if(!labReady||id&&(!recipeById.has(id)||!(patch.recipeCounts[id]>0)))return;
  selectedRecipeId=id;recipeInspection.value=id;
  applyVegetationVisibility();syncRecipeRowControls();syncReplayUrl();
}

function setView(mode: ViewMode) {
  if (mode !== "ground" && mode !== "overhead" && mode !== "oblique") throw new Error("Unsupported biome view");
  invalidateRendererCounters();
  invalidatePreviewSave("Named view changed. Save a new PNG for this view.");
  if (scene.fog instanceof THREE.FogExp2) scene.fog.density = 0.009;
  const damping=controls.enableDamping;
  try { controls.enableDamping=false; controls.update(); }
  finally { controls.enableDamping=damping; }
  currentView = mode;
  controls.minDistance = 9; controls.maxDistance = 220;
  camera.near = 0.1; camera.far = 450; camera.updateProjectionMatrix();
  for (const [name, button] of [["ground", viewButtons.ground], ["overhead", viewButtons.overhead], ["oblique", viewButtons.oblique]] as const) {
    const pressed = String(name === mode);
    if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
  }
  controls.target.set(0, mode === "ground" ? 1.4 : mode === "oblique" ? 1 : 0, 0);
  if (mode === "overhead") camera.position.set(0, 115, 0.1);
  else if (mode === "oblique") camera.position.set(30, 16, 36);
  else camera.position.set(20, 1.7, 24);
  camera.lookAt(controls.target); controls.update();
}
function metric(label: string, value: string, id = "") { return `<div><b${id ? ` id="${escaped(id)}"` : ""}>${escaped(value)}</b><span>${escaped(label)}</span></div>`; }
function geometryBytes(geometry: THREE.BufferGeometry) { let bytes = geometry.index?.array.byteLength ?? 0; for (const attribute of Object.values(geometry.attributes)) bytes += attribute.array.byteLength; return bytes; }
function syncDraftSettingsNotice(){
  const notice=$<HTMLElement>("draft-settings-notice");
  const discard=$<HTMLButtonElement>("discard-draft-settings");
  const changed=!!appliedSettings&&((seedInput.value.trim()||"LETHRA-BIOME-01")!==appliedSettings.seed||primary.value!==appliedSettings.biome||blend.value!==appliedSettings.blend);
  const noticeHidden=!changed;
  if(notice.hidden!==noticeHidden)notice.hidden=noticeHidden;
  const canDiscard=changed&&!!appliedSettings;
  const discardHidden=!canDiscard;
  if(discard.hidden!==discardHidden)discard.hidden=discardHidden;
  const discardDisabled=!canDiscard;
  if(discard.disabled!==discardDisabled)discard.disabled=discardDisabled;
}
function discardDraftSettings(){
  if(!appliedSettings)return;
  seedInput.value=appliedSettings.seed;
  primary.value=appliedSettings.biome;
  blend.value=appliedSettings.blend;
  syncEcotoneOptions();
  if(!labReady){safelyRebuild();return;}
  syncDraftSettingsNotice();
  $("status").textContent="Draft inputs restored. The applied patch is unchanged.";
}
function displayPatch() {
  const one = BIOME_DEFINITIONS.find((b) => b.id === currentConfig.biome)!;
  const two = currentConfig.blendBiome && currentConfig.blendBiome !== one.id ? BIOME_DEFINITIONS.find((b) => b.id === currentConfig.blendBiome) : undefined;
  $("biome-title").textContent = two ? `${one.name} ↔ ${two.name}` : one.name;
  $("caption-name").textContent = two ? `${one.name} / ${two.name} ecotone` : `${one.name} test plot`;
  $("biome-description").textContent = two ? `${one.description} Transitioning into ${two.description}` : one.description;
  $("patch-digest").textContent = patch.digest;
  $("summary-metrics").innerHTML = [metric("patch area", `${areaFormatter.format(patch.areaHa)} ha`), metric("placed elements", fmt(patch.placements.length)), metric("canopy footprint", `${(patch.canopyCoverEstimate * 100).toFixed(1)}%`), metric("ground patch footprint", `${(patch.groundCoverEstimate * 100).toFixed(1)}%`), metric("competition rejects", fmt(patch.rejected.competition)), metric("render calls", renderCallsLabel(), "render-calls"), metric("accounted buffers", `${(accountedBytes / 1024).toFixed(1)} KiB`)].join("");
  const primaryIntensities = new Map(one.elements.map((element) => [element.recipeId, element.densityPerHa]));
  const secondaryIntensities = new Map(two?.elements.map((element) => [element.recipeId, element.densityPerHa]) ?? []);
  const acceptedSizeRanges = new Map<string, { min: number; max: number }>();
  for (const placement of patch.placements) {
    const range = acceptedSizeRanges.get(placement.recipeId);
    if (range) {
      range.min = Math.min(range.min, placement.sizeM);
      range.max = Math.max(range.max, placement.sizeM);
    } else acceptedSizeRanges.set(placement.recipeId, { min: placement.sizeM, max: placement.sizeM });
  }
  const sizeRangeLabel = (min: number, max: number) => `${densityFormatter.format(min)}–${densityFormatter.format(max)} m`;
  const recipeIds = [...new Set([...primaryIntensities.keys(), ...secondaryIntensities.keys(), ...Object.keys(patch.recipeCounts)])].sort((a, b) => a < b ? -1 : a > b ? 1 : 0);
  $("recipe-counts").innerHTML = recipeIds.map((id) => {
    const count = patch.recipeCounts[id] ?? 0;
    const recipe = recipeById.get(id);
    const acceptedDensity = `${densityFormatter.format(count / patch.areaHa)} accepted placements/ha${recipe?.kind === "grass" ? " (grass patches)" : ""}`;
    const primaryIntensity = densityFormatter.format(primaryIntensities.get(id) ?? 0);
    const candidateIntensity = two
      ? `Authored candidate intensity before competition: primary (${one.name}) ${primaryIntensity}/ha; secondary (${two.name}) ${densityFormatter.format(secondaryIntensities.get(id) ?? 0)}/ha`
      : `Authored candidate intensity before competition: ${primaryIntensity}/ha`;
    const acceptedSizes = acceptedSizeRanges.get(id);
    const authoredSize = `Authored size parameter: ${recipe ? sizeRangeLabel(recipe.minSizeM, recipe.maxSizeM) : "Unavailable — recipe metadata missing"}`;
    const acceptedSize = `Accepted size parameter: ${acceptedSizes ? sizeRangeLabel(acceptedSizes.min, acceptedSizes.max) : "Unavailable — no accepted placements"}`;
    const details = `${escaped(recipe?.name ?? id)} <small>${recipe?.kind === "grass" ? "patch" : escaped(recipe?.form ?? "")}</small><br><small>${escaped(acceptedDensity)}</small><br><small>${escaped(candidateIntensity)}</small><br><small>${escaped(authoredSize)}</small><br><small>${escaped(acceptedSize)}</small>`;
    return count > 0
      ? `<button type="button" class="recipe-row recipe-inspect" data-recipe-id="${escaped(id)}" aria-pressed="${id===selectedRecipeId}"><span>${details}</span><b>${escaped(fmt(count))}</b></button>`
      : `<div class="recipe-row"><span>${details}<br><small>0 · No accepted placements</small></span></div>`;
  }).join("") || `<span class="subtle">No accepted placements in this patch.</span>`;
  syncRecipeRowControls();
  const fauna = [...one.fauna.map((f, i) => ({ ...f, roleId: BIOME_ECO_LINKS[one.id].faunaRoleIds[i] })), ...(two && two.id !== one.id ? two.fauna.map((f, i) => ({ ...f, roleId: BIOME_ECO_LINKS[two.id].faunaRoleIds[i] })) : [])];
  $("fauna-list").innerHTML = fauna.map((f) => `<div class="fauna-row"><span>${escaped(f.name)} <small>${escaped(f.role)}</small>${f.roleId ? `<code class="eco-role" title="planet eco role (eco-assemblages-1)">${escaped(f.roleId)}</code>` : ""}</span><i>PLANNED</i></div>`).join("") || `<span class="subtle">No habitat members declared.</span>`;
}
function rebuild() {
  const seed = seedInput.value.trim() || "LETHRA-BIOME-01";
  if (!isWellFormedUtf16(seed)) throw new Error("Biome seeds must not contain unpaired UTF-16 surrogates so replay links preserve the exact seed.");
  const nextConfig: BiomePatchConfig = { seed, biome: primary.value as BiomeId, ...(blend.value ? { blendBiome: blend.value as BiomeId } : {}), sizeM:128, originX:-64, originZ:-64 };
  const nextPatch = generateBiomePatch(nextConfig);
  currentConfig = nextConfig; patch = nextPatch; labReady = true; lastError = "";
  if(pendingRecipeReplay!==null){if(patch.recipeCounts[pendingRecipeReplay])selectedRecipeId=pendingRecipeReplay;else{selectedRecipeId="";replayRecipeInvalid=true;}pendingRecipeReplay=null;}
  syncRecipeInspectionOptions();
  ecologyRoot.children.forEach((child) => (child as unknown as {dispose?:()=>void}).dispose?.()); ecologyRoot.clear();
  const grouped = new Map<string, typeof patch.placements>();
  for (const placement of patch.placements) { const list = grouped.get(placement.recipeId) ?? []; list.push(placement); grouped.set(placement.recipeId, list); }
  // This is an explicit retained-buffer estimate: CPU canvas and geometry data,
  // their uploaded GPU counterparts, instance matrices, and a mipmapped ground map.
  accountedBytes = groundCanvas.width * groundCanvas.height * 4 + Math.ceil(groundCanvas.width * groundCanvas.height * 4 * 4 / 3);
  const dummy = new THREE.Object3D();
  for (const [recipeId, placements] of grouped) {
    const recipe = recipeById.get(recipeId); if (!recipe) continue;
    const mesh = new THREE.InstancedMesh(geometryFor(recipe), materialFor(recipe), placements.length);
    mesh.name = `biome:${recipeId}`; mesh.frustumCulled = false;
    let legacyBase: number | undefined;
    for (let i=0; i<placements.length; i++) { const p=placements[i]; dummy.position.set(p.x, 0, p.z); dummy.rotation.set(0,p.rotation,0); if(p.kind !== "rock" && ecoVegetation.has(recipe.id)){dummy.scale.set(...ecoInstanceScale(recipe,p.sizeM));}else if(p.kind !== "rock"){if(legacyBase===undefined){const form=recipe.form.toLowerCase();legacyBase=p.kind === "grass" ? 1 : p.kind === "shrub" ? (form.includes("low") ? .38 : .55) : form.includes("conifer") || form.includes("pine") ? .24 : .25;}const radius=recipeFootprintM(recipe,p.sizeM),horizontalScale=radius/legacyBase; dummy.scale.set(horizontalScale,p.sizeM,horizontalScale);}else dummy.scale.setScalar(p.sizeM); dummy.updateMatrix(); mesh.setMatrixAt(i,dummy.matrix); }
    mesh.instanceMatrix.needsUpdate = true; ecologyRoot.add(mesh);
    accountedBytes += placements.length * 16 * 4 * 2;
  }
  applyVegetationVisibility();
  accountedBytes += geometryBytes(bed.geometry) * 2 + geometryBytes(gridGeometry) * 2;
  for (const geometry of geometryCache.values()) accountedBytes += geometryBytes(geometry) * 2;
  const primaryBiome=BIOME_DEFINITIONS.find(b=>b.id===currentConfig.biome)!,secondaryBiome=currentConfig.blendBiome?BIOME_DEFINITIONS.find(b=>b.id===currentConfig.blendBiome):undefined;
  const accentFirst=primaryBiome.groundAccent||secondaryBiome?.groundAccent?new Uint8Array(128*128):undefined;
  const ctx=groundCanvas.getContext("2d")!, image=ctx.createImageData(128,128), a=new THREE.Color(primaryBiome.groundColor), b=new THREE.Color((secondaryBiome??primaryBiome).groundColor), scratch=new THREE.Color();
  const uniformColor=currentConfig.blendBiome?null:scratch.copy(a).lerp(b,0).convertLinearToSRGB();
  for(let py=0;py<128;py++){const row=py*128,worldZ=-64+(py+.5);for(let px=0;px<128;px++){const t=currentConfig.blendBiome ? biomeBlendAt(currentConfig, -64+(px+.5), worldZ) : 0;if(accentFirst)accentFirst[row+px]=Number(t<.5);const c=uniformColor??scratch.copy(a).lerp(b,t).convertLinearToSRGB(), offset=(row+px)*4; image.data[offset]=Math.round(c.r*255); image.data[offset+1]=Math.round(c.g*255); image.data[offset+2]=Math.round(c.b*255); image.data[offset+3]=255; }} paintGroundAccent(image,accentFirst); ctx.putImageData(image,0,0); groundTexture.needsUpdate=true;
  displayPatch(); $("status").textContent = `Generated ${patch.placements.length} placed elements · ${patch.digest.slice(0, 16)}`; syncJsonExportStatusForAppliedPatch(); syncReplayUrl();appliedSettings={seed:nextConfig.seed,biome:nextConfig.biome,blend:nextConfig.blendBiome??""};seedInput.value=nextConfig.seed;syncDraftSettingsNotice();
}
// ECO-CLASS-1 ground accents (BIOME2-ECO): deterministic value-noise patches
// (ponds, scree, red soil, dune ripples, snow gravel) for biomes that declare
// `groundAccent`. The nine original biomes declare none, so their ground is
// unchanged. Lab-only: never part of a patch digest.
function accentHash(x: number, y: number, salt: number) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1274126177)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function accentNoise(x: number, y: number, salt: number) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy); const a = accentHash(ix, iy, salt), b = accentHash(ix + 1, iy, salt), c = accentHash(ix, iy + 1, salt), d = accentHash(ix + 1, iy + 1, salt); return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy; }
function paintGroundAccent(image: ImageData, accentFirst?:Uint8Array) {
  const config = currentConfig, one = BIOME_DEFINITIONS.find((b) => b.id === config.biome)!, two = config.blendBiome ? BIOME_DEFINITIONS.find((b) => b.id === config.blendBiome) : undefined;
  if (!one.groundAccent && !two?.groundAccent) return;
  const oneAccent=one.groundAccent,twoAccent=two?.groundAccent;
  const oneColor=oneAccent?new THREE.Color(oneAccent.color).convertLinearToSRGB().multiplyScalar(255):undefined;
  const twoColor=twoAccent?new THREE.Color(twoAccent.color).convertLinearToSRGB().multiplyScalar(255):undefined;
  const oneThreshold=oneAccent?1-oneAccent.cover*1.15:undefined,twoThreshold=twoAccent?1-twoAccent.cover*1.15:undefined;
  for (let py = 0; py < 128; py++) { const row=py*128,blendZ=-64+(py+.5),oneNoiseY=oneAccent?(-64+py+.5)/oneAccent.scaleM:undefined,twoNoiseY=twoAccent?(-64+py+.5)/twoAccent.scaleM:undefined; for (let px = 0; px < 128; px++) {
    const t = accentFirst?0:config.blendBiome ? biomeBlendAt(config, -64 + (px + .5), blendZ) : 0;
    const first=accentFirst?accentFirst[row+px]===1:t<.5,accent=first?oneAccent:twoAccent,color=first?oneColor:twoColor; if (!accent||!color) continue;
    const x = (-64 + px + .5) / accent.scaleM, y = first ? oneNoiseY! : twoNoiseY!;
    const n = .62 * accentNoise(x, y, 11) + .38 * accentNoise(x * 2.7, y * 2.7, 29), threshold = first ? oneThreshold! : twoThreshold!;
    if (n < threshold) continue;
    const w = Math.min(1, (n - threshold) * 9), offset = (row + px) * 4, retainedWeight = 1 - w;
    image.data[offset] = Math.round(image.data[offset]! * retainedWeight + color.r * w); image.data[offset + 1] = Math.round(image.data[offset + 1]! * retainedWeight + color.g * w); image.data[offset + 2] = Math.round(image.data[offset + 2]! * retainedWeight + color.b * w);
  } }
}
function replayUrl() {
  const url = new URL(location.href);
  for (const key of ["seed", "primary", "blend", "view", "vegetation", "recipe", "biomeVersion"]) url.searchParams.delete(key);
  url.searchParams.set("biomeVersion", patch.version);
  url.searchParams.set("seed", currentConfig.seed);
  url.searchParams.set("primary", currentConfig.biome);
  if (currentConfig.blendBiome) url.searchParams.set("blend", currentConfig.blendBiome);
  url.searchParams.set("view", currentView);
  url.searchParams.set("vegetation", vegetationInput.checked ? "1" : "0");
  if(selectedRecipeId)url.searchParams.set("recipe",selectedRecipeId);
  return url;
}
function syncReplayUrl() {
  if (!labReady) return;
  const url = replayUrl();
  if (replayUrlInput.value && replayUrlInput.value !== url.href) clearReplayFallback();
  if (url.href !== location.href) {
    cancelReplayCopy?.();
    try { history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`); }
    catch {
      const message = "The browser address could not be updated. The displayed patch and view remain applied. Use Copy replay link to share the current settings.";
      if (replaySyncStatus.textContent !== message) replaySyncStatus.textContent = message;
      if (replaySyncStatus.hidden) replaySyncStatus.hidden = false;
      return;
    }
  }
  if (replaySyncStatus.textContent !== "") replaySyncStatus.textContent = "";
  if (!replaySyncStatus.hidden) replaySyncStatus.hidden = true;
}
async function copyReplayLink() {
  cancelReplayCopy?.();
  if (!labReady) { $("status").textContent = lastError ? `Regenerate the biome patch before copying a replay link. Previous error: ${lastError}` : "Regenerate the biome patch before copying a replay link."; return; }
  const request = ++copyReplayRequest, url = replayUrl().href, requestedPatch = patch;
  const requestIsCurrent = () => request === copyReplayRequest && labReady && patch === requestedPatch && replayUrl().href === url;
  let settled = false, timer: ReturnType<typeof setTimeout> | undefined;
  const retire = () => {
    if (settled) return;
    settled = true;
    if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
    if (cancelReplayCopy === retire) cancelReplayCopy = undefined;
  };
  const complete = () => { if (settled) return false; retire(); return requestIsCurrent(); };
  const manualFallback = (message: string) => {
    replayUrlInput.value = url;
    replayFallback.hidden = false;
    $("status").textContent = message;
  };
  cancelReplayCopy = retire;
  timer = setTimeout(() => {
    if (!complete()) return;
    manualFallback("Clipboard confirmation did not arrive within 15 seconds. Check your clipboard or copy the replay URL in the panel.");
  }, REPLAY_COPY_TIMEOUT_MS);
  try {
    await navigator.clipboard.writeText(url);
    if (!complete()) return;
    clearReplayFallback();
    $("status").textContent = "Replay link copied. It restores the seed, biomes, named view, vegetation visibility and recipe inspection.";
  } catch {
    if (!complete()) return;
    manualFallback("Clipboard unavailable. Copy the replay URL in the panel.");
  }
}
window.addEventListener("pagehide", () => { cancelReplayCopy?.(); });
const jsonExportStatus = $("json-export-status"), pendingJsonExportCleanups = new Set<() => void>();
const jsonImportInput = $<HTMLInputElement>("import-json"), jsonImportStatus = $("json-import-status");
let jsonImportRequest = 0;
let lastSuccessfulJsonExportDigest: string | undefined;
let jsonExportStatusMode: "idle" | "preparing" | "requested" | "failed" = "idle";
let failedJsonExport: { digest?: string; message: string } | undefined;
function successfulJsonExportContext() {
  return lastSuccessfulJsonExportDigest ? `Previous download request · ${lastSuccessfulJsonExportDigest}. ` : "";
}
function syncJsonExportStatusForAppliedPatch() {
  if (jsonExportStatusMode === "idle") {
    jsonExportStatus.textContent = "Current patch ready to export.";
    return;
  }
  if (jsonExportStatusMode === "failed") {
    const failure = failedJsonExport;
    if (!failure) {
      jsonExportStatus.textContent = `${successfulJsonExportContext()}Current patch · ${patch.digest}; export it to retry.`;
      return;
    }
    if (failure.digest === patch.digest) {
      jsonExportStatus.textContent = `${successfulJsonExportContext()}Patch JSON request failed · ${failure.digest}: ${failure.message}. Try exporting again.`;
      return;
    }
    const previousAttempt = failure.digest
      ? `Previous export failed · ${failure.digest}: ${failure.message}. `
      : `Previous export failed while no complete patch was available: ${failure.message}. `;
    jsonExportStatus.textContent = `${successfulJsonExportContext()}${previousAttempt}Current patch · ${patch.digest}; export it to retry.`;
    return;
  }
  if (jsonExportStatusMode !== "requested" || !lastSuccessfulJsonExportDigest) return;
  jsonExportStatus.textContent = lastSuccessfulJsonExportDigest === patch.digest
    ? `Download requested · ${lastSuccessfulJsonExportDigest}.`
    : `Previous download · ${lastSuccessfulJsonExportDigest}. Current patch · ${patch.digest}; export again to download it.`;
}
function syncJsonExportStatusForUnavailablePatch() {
  if (jsonExportStatusMode === "failed") {
    const failure = failedJsonExport;
    const previousAttempt = failure
      ? failure.digest
        ? `Previous export failed · ${failure.digest}: ${failure.message}. `
        : `Previous export failed while no complete patch was available: ${failure.message}. `
      : "";
    jsonExportStatus.textContent = `${successfulJsonExportContext()}${previousAttempt}Current patch unavailable after failed regeneration; regenerate a complete patch before exporting.`;
  } else if (jsonExportStatusMode === "requested" && lastSuccessfulJsonExportDigest) {
    jsonExportStatus.textContent = `Previous download request · ${lastSuccessfulJsonExportDigest}. Current patch unavailable after failed regeneration; regenerate a complete patch before exporting.`;
  } else if (jsonExportStatusMode === "idle") {
    jsonExportStatus.textContent = "Current patch unavailable after failed regeneration. Regenerate a complete patch before exporting.";
  }
}
window.addEventListener("pagehide", () => {
  for (const cleanup of pendingJsonExportCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other export requests. */ }
  }
});
function exportPatch() {
  if (!labReady) {
    jsonExportStatusMode = "failed";
    failedJsonExport = { message: lastError || "No complete biome patch is available." };
    jsonExportStatus.textContent = `${successfulJsonExportContext()}Regenerate the biome patch before exporting. Previous error: ${failedJsonExport.message}`;
    return;
  }
  let url: string | undefined, revokeTimer: number | undefined, released = false, identity = "Applied patch";
  let download: HTMLAnchorElement | undefined;
  const cleanup = () => {
    if (released) return;
    released = true; pendingJsonExportCleanups.delete(cleanup);
    try { download?.remove(); }
    finally {
      try { if (revokeTimer !== undefined) window.clearTimeout(revokeTimer); }
      finally { if (url !== undefined) URL.revokeObjectURL(url); }
    }
  };
  jsonExportStatusMode = "preparing";
  jsonExportStatus.textContent = "Preparing patch JSON…";
  try {
    const requestedPatch = patch, digest = requestedPatch.digest;
    identity = digest;
    const output = createBiomePatchArtifact(requestedPatch);
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
    url = URL.createObjectURL(blob); pendingJsonExportCleanups.add(cleanup);
    download = document.createElement("a"); download.href = url; download.download = `biome-patch-${digest}.json`; download.hidden = true;
    document.body.append(download);
    try {
      revokeTimer = window.setTimeout(cleanup, 1000);
      download.click();
    } finally { download.remove(); }
    lastSuccessfulJsonExportDigest = digest;
    failedJsonExport = undefined;
    jsonExportStatusMode = "requested";
    jsonExportStatus.textContent = `Download requested · ${identity}.`;
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the request failure in the JSON export status. */ }
    jsonExportStatusMode = "failed";
    failedJsonExport = { digest: identity === "Applied patch" ? undefined : identity, message: error instanceof Error ? error.message : String(error) };
    jsonExportStatus.textContent = `${successfulJsonExportContext()}Patch JSON request failed · ${identity}: ${failedJsonExport.message}. Try exporting again.`;
  }
}
const comparisonExportStatus = $("comparison-export-status"), pendingComparisonExportCleanups = new Set<() => void>();
window.addEventListener("pagehide", () => {
  for (const cleanup of pendingComparisonExportCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other comparison requests. */ }
  }
});
function exportPatchComparison() {
  if (!patchReference || !labReady) {
    comparisonExportStatus.textContent = "Pin a reference and generate a complete current patch before exporting a comparison.";
    return;
  }
  let url: string | undefined, download: HTMLAnchorElement | undefined, revokeTimer: number | undefined, released = false, identity = "Applied patch comparison";
  const cleanup = () => {
    if (released) return;
    released = true; pendingComparisonExportCleanups.delete(cleanup);
    try { download?.remove(); }
    finally {
      download = undefined;
      try { if (revokeTimer !== undefined) window.clearTimeout(revokeTimer); }
      finally { if (url !== undefined) URL.revokeObjectURL(url); }
    }
  };
  comparisonExportStatus.textContent = "Preparing comparison JSON…";
  try {
    const output = createBiomePatchComparison(patchReference, patch);
    identity = `Current ${output.current.digest} minus reference ${output.reference.digest}`;
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: "application/json" });
    url = URL.createObjectURL(blob); pendingComparisonExportCleanups.add(cleanup);
    download = document.createElement("a"); download.href = url; download.hidden = true;
    download.download = `biome-comparison-${output.current.digest}-minus-${output.reference.digest}.json`;
    revokeTimer = window.setTimeout(cleanup, 1000);
    document.body.append(download);
    try { download.click(); }
    finally { try { download.remove(); } finally { download = undefined; } }
    comparisonExportStatus.textContent = `Download requested · ${identity}.`;
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the request failure in the comparison export status. */ }
    comparisonExportStatus.textContent = `Comparison JSON request failed · ${identity}: ${error instanceof Error ? error.message : String(error)}. Try exporting again.`;
  }
}
function safelyRebuild() {
  const seed = seedInput.value.trim() || "LETHRA-BIOME-01";
  if (!isWellFormedUtf16(seed)) {
    lastError = "Biome seeds must not contain unpaired UTF-16 surrogates so replay links preserve the exact seed.";
    $("status").textContent = `Could not generate biome patch: ${lastError}`;
    syncDraftSettingsNotice();
    return;
  }
  invalidateRendererCounters(); invalidatePreviewSave("Patch regeneration started. Save a new PNG after generation.");
  try { rebuild(); }
  catch (error) { labReady=false; clearReplayFallback(); lastError=error instanceof Error ? error.message : String(error); $("status").textContent=`Could not generate biome patch: ${lastError}`;syncJsonExportStatusForUnavailablePatch();syncDraftSettingsNotice();syncFitAvailability();syncRecipeRowControls(); }
  finally { syncPreviewSaveAvailability(); syncPatchComparison(); syncFilterInclusionStatus(); }
}
async function importPatchJson(file: File) {
  const request = ++jsonImportRequest;
  let applicationStarted = false;
  jsonImportStatus.textContent = `Reading ${file.name}…`;
  try {
    if (file.size > BIOME_PATCH_ARTIFACT_MAX_BYTES) throw new Error(`File exceeds the ${BIOME_PATCH_ARTIFACT_MAX_BYTES}-byte import limit`);
    const bytes = await file.arrayBuffer();
    if (request !== jsonImportRequest) return;
    if (bytes.byteLength !== file.size) throw new Error("File size changed while it was being read");
    const source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const imported = parseBiomePatchArtifact(source);
    if (request !== jsonImportRequest) return;

    applicationStarted = true;
    seedInput.value = imported.config.seed;
    primary.value = imported.config.biome;
    syncEcotoneOptions();
    blend.value = imported.config.blendBiome ?? "";
    syncDraftSettingsNotice();
    safelyRebuild();
    if (!labReady || patch.digest !== imported.digest) {
      throw new Error(lastError || "The regenerated patch did not match the imported digest");
    }
    jsonImportStatus.textContent = `Loaded ${file.name} · ${imported.digest}; complete patch verified and regenerated.`;
  } catch (error) {
    if (request === jsonImportRequest) {
      const recovery = applicationStarted
        ? "The file passed artifact validation, but applying its settings failed; see the current patch status."
        : "The displayed patch and settings remain unchanged.";
      jsonImportStatus.textContent = `Could not import ${file.name}: ${error instanceof Error ? error.message : String(error)}. ${recovery}`;
    }
  } finally {
    if (request === jsonImportRequest) jsonImportInput.value = "";
  }
}
jsonImportInput.addEventListener("change", () => {
  const file = jsonImportInput.files?.[0];
  if (file) void importPatchJson(file);
});
window.addEventListener("pagehide", () => { jsonImportRequest++; });
pinReferenceButton.addEventListener("click", () => pinAppliedPatch(false));
replaceReferenceButton.addEventListener("click", () => pinAppliedPatch(true));
clearReferenceButton.addEventListener("click", () => { patchReference = undefined; referenceSettingsStatus.textContent = ""; syncPatchComparison(); });
changedRecipesOnlyInput.addEventListener("change", () => {
  if (changedRecipesOnlyInput.disabled) return;
  changedRecipesOnly = changedRecipesOnlyInput.checked;
  syncPatchComparison();
});
recipeComparisonOrderSelect.addEventListener("change", () => {
  if (recipeComparisonOrderSelect.disabled) return;
  recipeComparisonOrder = recipeComparisonOrderSelect.value === "absolute-change" ? "absolute-change" : "id";
  syncPatchComparison();
});
recipeComparisonDirectionSelect.addEventListener("change", () => {
  if (recipeComparisonDirectionSelect.disabled) return;
  recipeComparisonDirection = recipeComparisonDirectionSelect.value === "higher" ? "higher" : recipeComparisonDirectionSelect.value === "lower" ? "lower" : "any";
  syncPatchComparison();
});
useReferenceSettingsButton.addEventListener("click", () => {
  const reference = patchReference;
  if (!reference) return;
  seedInput.value = reference.config.seed;
  primary.value = reference.config.biome;
  blend.value = reference.config.blendBiome ?? "";
  syncEcotoneOptions();
  syncDraftSettingsNotice();
  referenceSettingsStatus.textContent = "Reference settings copied to the three draft fields. Regenerate applies them.";
});
exportComparisonButton.addEventListener("click", exportPatchComparison);
savePreviewButton.addEventListener("click", savePreview);
$("discard-draft-settings").addEventListener("click", discardDraftSettings);
$("fit-visible").addEventListener("click", fitVisibleElements);
$("recipe-counts").addEventListener("click",event=>{
  const button=(event.target as Element).closest<HTMLButtonElement>('button[data-recipe-id]');
  if(button&&!button.disabled)inspectRecipe(button.dataset.recipeId??"");
});
$("regenerate").addEventListener("click", safelyRebuild); seedInput.addEventListener("input",syncDraftSettingsNotice);primary.addEventListener("change",()=>{if(syncEcotoneOptions())$("status").textContent="The primary biome cannot also be its ecotone. The duplicate was cleared; regenerate to apply these settings.";syncDraftSettingsNotice();});blend.addEventListener("change",syncDraftSettingsNotice);seedInput.addEventListener("keydown", (event) => { if (event.key === "Enter" && !event.isComposing && !event.repeat) safelyRebuild(); }); $("export-json").addEventListener("click", exportPatch); $("copy-replay-link").addEventListener("click", copyReplayLink); vegetationInput.addEventListener("change", () => { applyVegetationVisibility(); syncReplayUrl(); });recipeInspection.addEventListener("change",()=>inspectRecipe(recipeInspection.value)); $("ground-view").addEventListener("click", () => { setView("ground"); syncReplayUrl(); }); $("overhead-view").addEventListener("click", () => { setView("overhead"); syncReplayUrl(); }); $("oblique-view").addEventListener("click", () => { setView("oblique"); syncReplayUrl(); });
addEventListener("resize", resizeRenderer);
addEventListener("orientationchange", resizeRenderer);
matchMedia("(max-width:800px)").addEventListener("change", resizeRenderer);
function animate(time: number) {
  requestAnimationFrame(animate);
  if (document.hidden || previewPageAway) return;
  if (previewState === "unavailable" || renderer.getContext().isContextLost()) {
    invalidateRendererCounters();
    invalidatePreviewSave("Preview PNG unavailable while WebGL is lost. Try again after restoration.");
    syncPreviewSaveAvailability();
    return;
  }
  controls.update();
  if (!previewDirty && previewState !== "recovering") return;
  try { renderPreviewFrame(time); }
  catch { /* Preview failure is reported above; the scheduled RAF retries. */ }
}
const replayIssues = readReplayState();if(syncEcotoneOptions())replayIssues.push("blend"); safelyRebuild();if(replayRecipeInvalid)replayIssues.push("recipe");setView(currentView); syncReplayUrl();
if (replayIssues.length) $("status").textContent += ` · Ignored invalid replay parameter${replayIssues.length > 1 ? "s" : ""}: ${replayIssues.join(", ")}.`;
requestAnimationFrame(animate);
Object.defineProperty(window, "__biomeLab", { configurable:false, writable:false, value:{ get ready(){return labReady;}, get lastError(){return lastError || null;}, get config(){return structuredClone(currentConfig);}, get counts(){return {...patch.counts};}, get recipeCounts(){return {...patch.recipeCounts};}, get digest(){return patch.digest;}, get coverage(){return {canopy:patch.canopyCoverEstimate, ground:patch.groundCoverEstimate, canopyEstimate:patch.canopyCoverEstimate, groundEstimate:patch.groundCoverEstimate};}, get renderer(){return rendererSnapshot();}, get camera(){return {position:camera.position.toArray(), target:controls.target.toArray()};}, get geometryValidation(){return {checked:geometryValidation.checked, failures:[...geometryValidation.failures]};}, get accountedBytes(){return accountedBytes;}, setView(mode:"ground"|"overhead"|"oblique"){setView(mode);syncReplayUrl();} } });
