import * as THREE from 'three';
import { cloudCoverAt, createCloudShell, type CloudParams, type CloudSample } from '../src/planet-clouds.ts';
import { VolumetricClouds } from '../src/volumetric-clouds.ts';
import { RENDER_QUALITY, type RenderQualityName } from '../src/render-quality.ts';

const params: CloudParams = { hasAtmosphere: true, hasOcean: true, temperatureK: 285, radiusM: 6_200_000, spinPeriodS: 86_400 };
const FIXTURE_DEFAULTS = { seed: 'LETHRA-CLOUD-LAB', mode: 'shell', viewpoint: 'orbit', coverage: '1', quality: 'high', sceneSamples: '0', date: '3700', dateDirection: 'forward' } as const;
let seed: string = FIXTURE_DEFAULTS.seed;
const address = 'G001/C2128,0,1/0/planet/1';
const radius = params.radiusM;
const view = document.querySelector<HTMLDivElement>('#view')!;
const stamp = document.querySelector<HTMLSpanElement>('#stamp')!;
const status = document.querySelector<HTMLDivElement>('#status')!;
const diagnosticsOutput = document.querySelector<HTMLPreElement>('#diagnostics')!;
const fieldSummary = document.querySelector<HTMLElement>('#field-summary')!;
const fieldSampledDate = document.querySelector<HTMLElement>('#field-sampled-date')!;
const fieldCoverage = document.querySelector<HTMLElement>('#field-coverage')!;
const fieldCloudTop = document.querySelector<HTMLElement>('#field-cloud-top')!;
const downloadDiagnostics = document.querySelector<HTMLButtonElement>('#download-diagnostics')!;
const diagnosticsDownloadStatus = document.querySelector<HTMLDivElement>('#diagnostics-download-status')!;
const savePreviewPng = document.querySelector<HTMLButtonElement>('#save-preview-png')!;
const previewCanvasSize = document.querySelector<HTMLParagraphElement>('#preview-canvas-size')!;
const previewPngStatus = document.querySelector<HTMLDivElement>('#preview-png-status')!;
let diagnosticsSnapshot: string | null = null;
let lastSuccessfulDiagnosticsSnapshot: string | null = null;
let lastFailedDiagnosticsSnapshot: string | null = null;
let diagnosticsDownloadStatusMode: 'idle' | 'preparing' | 'requested' | 'failed' = 'idle';
function syncDiagnosticsDownloadStatus() {
  if (diagnosticsDownloadStatusMode === 'requested' && lastSuccessfulDiagnosticsSnapshot !== null) {
    if (diagnosticsDirty || diagnosticsSnapshot === null) {
      diagnosticsDownloadStatus.textContent = 'Previous diagnostics download remains a snapshot · current diagnostics are updating.';
    } else if (diagnosticsSnapshot === lastSuccessfulDiagnosticsSnapshot) {
      diagnosticsDownloadStatus.textContent = 'Download requested · cloud-comparison-diagnostics.json.';
    } else {
      diagnosticsDownloadStatus.textContent = 'Previous diagnostics download remains a snapshot · current diagnostics changed; download the current snapshot.';
    }
    return;
  }
  if (diagnosticsDownloadStatusMode !== 'failed' || lastFailedDiagnosticsSnapshot === null
    || (!diagnosticsDirty && diagnosticsSnapshot === lastFailedDiagnosticsSnapshot)) return;
  if (diagnosticsDirty || diagnosticsSnapshot === null) {
    diagnosticsDownloadStatus.textContent = lastSuccessfulDiagnosticsSnapshot === null
      ? 'Previous diagnostics request failed · current diagnostics are updating.'
      : 'Previous diagnostics request failed · current diagnostics are updating; the earlier successful download remains a snapshot.';
  } else if (diagnosticsSnapshot === lastSuccessfulDiagnosticsSnapshot) {
    diagnosticsDownloadStatus.textContent = 'Current diagnostics match the previous successful download · the latest retry failed for an older snapshot.';
  } else {
    diagnosticsDownloadStatus.textContent = lastSuccessfulDiagnosticsSnapshot === null
      ? 'Previous diagnostics request failed for an older snapshot · current diagnostics changed; download the current snapshot.'
      : 'Previous diagnostics request failed for an older snapshot · the earlier successful download is also a snapshot; download current diagnostics.';
  }
}
const replayNotice = document.querySelector<HTMLDivElement>('#replay-notice')!;
const replaySyncStatus = document.querySelector<HTMLDivElement>('#replay-sync-status')!;
const replayFallback = document.querySelector<HTMLDivElement>('#replay-link-fallback')!;
const replayUrlInput = document.querySelector<HTMLTextAreaElement>('#replay-link-url')!;
function clearReplayFallback() { replayFallback.hidden = true; replayUrlInput.value = ''; }
const mode = document.querySelector<HTMLSelectElement>('#mode')!;
const viewpoint = document.querySelector<HTMLSelectElement>('#viewpoint')!;
const coverage = document.querySelector<HTMLInputElement>('#coverage')!;
const coverageValue = document.querySelector<HTMLOutputElement>('#coverageValue')!;
const sceneSamples = document.querySelector<HTMLSelectElement>('#scene-samples')!;
const sceneSamplesSummary = document.querySelector<HTMLParagraphElement>('#scene-samples-summary')!;
const qualitySelect = document.querySelector<HTMLSelectElement>('#quality')!;
const targetResolutionSummary = document.querySelector<HTMLParagraphElement>('#target-resolution-summary')!;
const seedInput = document.querySelector<HTMLInputElement>('#weather-seed')!;
const seedError = document.querySelector<HTMLDivElement>('#weather-seed-error')!;
const discardSeedDraft = document.querySelector<HTMLButtonElement>('#discard-weather-seed-draft')!;
function syncSeedDraftControl() {
  discardSeedDraft.disabled = seedInput.value === seed && !seedInput.validity.customError && seedInput.getAttribute('aria-invalid') !== 'true' && !seedError.textContent;
}
function wellFormedUtf16(value: string) { return !/[\uD800-\uDFFF]/u.test(value); }
function validWeatherSeed(value: string) { return value.length > 0 && value.length <= 80 && !/[\u0000-\u001f\u007f]/.test(value) && wellFormedUtf16(value); }
function selectedQuality(): RenderQualityName { return qualitySelect.value === 'floor' ? 'floor' : 'high'; }
function selectedSceneSamples(): 0 | 2 | 4 { return sceneSamples.value === '2' ? 2 : sceneSamples.value === '4' ? 4 : 0; }
function syncCoverageControl() { const disabled = mode.value !== 'volume'; if (coverage.disabled !== disabled) coverage.disabled = disabled; if (sceneSamples.disabled !== disabled) sceneSamples.disabled = disabled; if (qualitySelect.disabled !== disabled) qualitySelect.disabled = disabled; }
const renderOnChangeInput = document.querySelector<HTMLInputElement>('#render-on-change')!;
let renderOnlyOnChanges = renderOnChangeInput.checked, renderDirty = true;
function markRenderDirty() {
  renderDirty = true; downloadDiagnostics.disabled = true;
  if (pngPending) {
    invalidatePreviewPngRequest();
    previewPngStatus.textContent = 'PNG export cancelled because the applied preview changed. Save again after a fresh preview is available.';
  }
  syncPreviewPngControl();
}
const date = document.querySelector<HTMLInputElement>('#date')!;
const exactDate = document.querySelector<HTMLInputElement>('#date-exact')!;
const dateError = document.querySelector<HTMLDivElement>('#date-error')!;
const dateValueOutput = document.querySelector<HTMLOutputElement>('#dateValue')!;
const datePlaybackButton = document.querySelector<HTMLButtonElement>('#date-playback')!;
const previousDateButton = document.querySelector<HTMLButtonElement>('#date-previous-step')!;
const nextDateButton = document.querySelector<HTMLButtonElement>('#date-next-step')!;
const dateDirectionSelect = document.querySelector<HTMLSelectElement>('#date-direction')!;
const datePlaybackStatus = document.querySelector<HTMLDivElement>('#date-playback-status')!;
const rememberDateButton = document.querySelector<HTMLButtonElement>('#date-remember')!;
const returnRememberedDateButton = document.querySelector<HTMLButtonElement>('#date-return-remembered')!;
const clearRememberedDateButton = document.querySelector<HTMLButtonElement>('#date-clear-remembered')!;
const rememberedDateValue = document.querySelector<HTMLElement>('#date-remembered-value')!;
const rememberedDateStatus = document.querySelector<HTMLElement>('#date-remembered-status')!;
let rememberedDate: string | undefined;
const DATE_PLAYBACK_STEP_SECONDS = 10, DATE_PLAYBACK_INTERVAL_MS = 250;
let datePlaying = false, datePlaybackTimer: number | undefined, datePlaybackGeneration = 0;
let datePlaybackDirection: 'forward' | 'backward' = FIXTURE_DEFAULTS.dateDirection;
function syncDateValue() { const value = Number(date.value).toFixed(0); if (dateValueOutput.value !== value) dateValueOutput.value = value; }
function syncDateControls() {
  syncDateValue();
  exactDate.value = date.value;
  exactDate.setCustomValidity('');
  exactDate.removeAttribute('aria-invalid');
  dateError.textContent = '';
}
function restoreFixtureDefaults() {
  seed = FIXTURE_DEFAULTS.seed;
  seedInput.value = seed;
  seedInput.setCustomValidity('');
  seedInput.removeAttribute('aria-invalid');
  seedError.textContent = '';
  syncSeedDraftControl();
  mode.value = FIXTURE_DEFAULTS.mode;
  viewpoint.value = FIXTURE_DEFAULTS.viewpoint;
  coverage.value = FIXTURE_DEFAULTS.coverage;
  qualitySelect.value = FIXTURE_DEFAULTS.quality;
  sceneSamples.value = FIXTURE_DEFAULTS.sceneSamples;
  date.value = FIXTURE_DEFAULTS.date;
  datePlaybackDirection = FIXTURE_DEFAULTS.dateDirection;
  dateDirectionSelect.value = datePlaybackDirection;
  syncDateControls();
}
function viewSize() { return { width: Math.max(1, view.clientWidth), height: Math.max(1, view.clientHeight) }; }

function readReplayState() {
  const params = new URLSearchParams(location.search), issues: string[] = [];
  const readValue = (key: string) => {
    const values = params.getAll(key);
    if (values.length > 1) {
      if (!issues.includes(key)) issues.push(key);
      return null;
    }
    return values[0] ?? null;
  };
  const restoreSelect = (key: string, control: HTMLSelectElement) => {
    const value = readValue(key);
    if (value === null) return;
    for (const option of control.options) {
      if (option.value === value) { control.value = value; return; }
    }
    issues.push(key);
  };
  const restoreRange = (key: string, control: HTMLInputElement) => {
    const raw = readValue(key);
    if (raw === null) return;
    const value = Number(raw), min = Number(control.min), max = Number(control.max), step = Number(control.step);
    const snapped = Math.round(value / step) * step;
    if (!raw.trim() || !Number.isFinite(value) || value < min || value > max || Math.abs(snapped - value) > 1e-7) issues.push(key);
    else control.value = snapped.toFixed(step < 1 ? 2 : 0);
  };
  restoreSelect('mode', mode);
  restoreSelect('viewpoint', viewpoint);
  restoreSelect('sceneSamples', sceneSamples);
  restoreSelect('quality', qualitySelect);
  restoreRange('coverage', coverage);
  restoreRange('date', date);
  const replaySeed = readValue('seed');
  if (replaySeed !== null) {
    const value = replaySeed.trim();
    if (validWeatherSeed(value)) seed = value;
    else issues.push('seed');
  }
  seedInput.value = seed;
  syncSeedDraftControl();
  return issues;
}

function replayUrl() {
  const url = new URL(location.href);
  for (const key of ['mode', 'viewpoint', 'coverage', 'date', 'sceneSamples', 'quality', 'seed']) url.searchParams.delete(key);
  url.searchParams.set('seed', seed);
  url.searchParams.set('mode', mode.value);
  url.searchParams.set('viewpoint', viewpoint.value);
  url.searchParams.set('coverage', coverage.value);
  url.searchParams.set('date', date.value);
  url.searchParams.set('sceneSamples', String(selectedSceneSamples()));
  url.searchParams.set('quality', selectedQuality());
  return url;
}

function syncReplayUrl() {
  const url = replayUrl();
  if (pendingReplayCopyUrl !== null && pendingReplayCopyUrl !== url.href) { replayCopyRequest++; cancelReplayCopy?.(); }
  if (replayUrlInput.value && replayUrlInput.value !== url.href) clearReplayFallback();
  if (url.href !== location.href) {
    try { history.replaceState(history.state, '', `${url.pathname}${url.search}${url.hash}`); }
    catch {
      replaySyncStatus.textContent = 'The browser address could not be updated. The current comparison settings remain applied. Use Copy replay link to share them.';
      replaySyncStatus.hidden = false;
      return;
    }
  }
  replaySyncStatus.textContent = '';
  replaySyncStatus.hidden = true;
}

let replayCopyRequest = 0;
let cancelReplayCopy: (() => void) | undefined, pendingReplayCopyUrl: string | null = null;
function copyReplayLink() {
  pauseDatePlayback('Paused to copy the replay link.');
  cancelReplayCopy?.();
  const request = ++replayCopyRequest;
  const url = replayUrl().href;
  let settled = false, deadline: number | undefined;
  const cancel = () => {
    settled = true;
    if (deadline !== undefined) window.clearTimeout(deadline);
    deadline = undefined;
    if (cancelReplayCopy === cancel) { cancelReplayCopy = undefined; pendingReplayCopyUrl = null; }
  };
  const finish = (result: 'success' | 'unavailable' | 'timeout') => {
    if (settled) return;
    cancel();
    if (webglContextLost || request !== replayCopyRequest || replayUrl().href !== url) return;
    if (result === 'success') {
      clearReplayFallback();
      status.textContent = 'Replay link copied. It restores the weather seed, cloud mode, viewpoint, coverage, volumetric quality, requested scene antialiasing and date.';
      return;
    }
    replayUrlInput.value = url;
    replayFallback.hidden = false;
    status.textContent = result === 'timeout'
      ? 'Clipboard confirmation was not received within 15 seconds. Copy the replay URL in the panel.'
      : 'Clipboard unavailable. Copy the replay URL in the panel.';
  };
  cancelReplayCopy = cancel; pendingReplayCopyUrl = url;
  try {
    if (!navigator.clipboard?.writeText) { finish('unavailable'); return; }
    deadline = window.setTimeout(() => finish('timeout'), 15_000);
    Promise.resolve(navigator.clipboard.writeText(url)).then(() => finish('success'), () => finish('unavailable'));
  } catch {
    finish('unavailable');
  }
}
window.addEventListener('pagehide', () => { replayCopyRequest++; cancelReplayCopy?.(); });

let renderer: THREE.WebGLRenderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
} catch (error) {
  const detail = error instanceof Error ? error.message : String(error);
  status.textContent = `Cloud renderer unavailable: ${detail}`;
  diagnosticsOutput.textContent = 'Cloud diagnostics require a working WebGL renderer.';
  fieldSummary.hidden = true;
  stamp.textContent = 'WebGL unavailable';
  for (const control of document.querySelectorAll<HTMLSelectElement | HTMLInputElement | HTMLButtonElement>('aside select, aside input, aside button')) control.disabled = true;
  throw error;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.5));
const initialSize = viewSize();
renderer.setSize(initialSize.width, initialSize.height);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
view.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#7693ad');
const camera = new THREE.PerspectiveCamera(60, initialSize.width / initialSize.height, .1, 1e8);
const planet = new THREE.Group();
planet.scale.setScalar(radius);
scene.add(planet);
const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 96), new THREE.MeshStandardMaterial({ color: '#55705c', roughness: .95, metalness: 0 }));
globe.name = 'cloud lab terrain globe';
planet.add(globe);
planet.add(new THREE.AmbientLight(0xffffff, .48));
const sunLight = new THREE.DirectionalLight(0xffffff, 3.0);
sunLight.position.set(1, .32, .18);
planet.add(sunLight);

const shell = createCloudShell(params, 384, 192);
planet.add(shell.mesh);
const volume = new VolumetricClouds(params, planet);
function applySelectedQuality() {
  const profile = RENDER_QUALITY[selectedQuality()];
  volume.desktopQuality = { ...profile.clouds };
  volume.sceneScale = profile.sceneScale;
}
const sunDirection = new THREE.Vector3(1, .32, .18).normalize();
const cameraPosition = new THREE.Vector3();
const cameraTarget = new THREE.Vector3();

function setCamera() {
  const point = viewpoint.value;
  if (point === 'orbit') {
    cameraPosition.set(.18 * radius, .2 * radius, 2.55 * radius);
    cameraTarget.set(0, 0, 0);
  } else if (point === 'nightside') {
    cameraPosition.set(-.18 * radius, .1 * radius, -2.55 * radius);
    cameraTarget.set(0, 0, 0);
  } else if (point === 'flight') {
    cameraPosition.set(0, 0, radius + 10_500);
    // Skim toward the horizon through the upper/low deck boundary, rather
    // than pointing the whole frame straight through one cloud column.
    cameraTarget.set(120_000, 0, radius + 4_500);
  } else if (point === 'inside') {
    cameraPosition.set(0, 0, radius + 3_500);
    cameraTarget.set(80_000, 0, radius + 1_500);
  } else {
    cameraPosition.set(0, radius + 8, 0);
    cameraTarget.set(1_200, radius + 3_000, 7_000);
  }
  camera.position.copy(cameraPosition);
  if (point === 'orbit' || point === 'nightside') camera.up.set(0, 1, 0);
  else camera.up.copy(cameraPosition).normalize();
  camera.lookAt(cameraTarget);
  camera.updateMatrixWorld(true);
}

let lastTime = -1;
let diagnosticsDirty = true;
let fieldSample: CloudSample | null = null;
let sampledDateSeconds = -1;
let webglContextLost = false, contextRecoveryPending = false, drawRecoveryPending = false;
let previewAvailable = false, pngPending = false, pngRequest = 0;
const PREVIEW_PNG_TIMEOUT_MS = 15_000;
let previewPngTimeout: ReturnType<typeof setTimeout> | undefined;
function clearPreviewPngTimeout() {
  if (previewPngTimeout !== undefined) clearTimeout(previewPngTimeout);
  previewPngTimeout = undefined;
}
function invalidatePreviewPngRequest() { clearPreviewPngTimeout();pngRequest++;pngPending = false;syncPreviewPngControl(); }
const previewDownloadUrls = new Set<string>();
function syncPreviewPngControl() { savePreviewPng.disabled = pngPending || renderDirty || !previewAvailable || webglContextLost || contextRecoveryPending || renderer.getContext().isContextLost(); }
function markDiagnosticsDirty() { diagnosticsDirty = true; fieldSummary.hidden = true; sceneSamplesSummary.hidden = true; targetResolutionSummary.hidden = true; previewCanvasSize.hidden = true; syncDiagnosticsDownloadStatus(); }
function requestRender() { markRenderDirty(); markDiagnosticsDirty(); }
const toneMappingNames: Readonly<Record<number, string>> = {
  [THREE.NoToneMapping]: 'NoToneMapping',
  [THREE.LinearToneMapping]: 'LinearToneMapping',
  [THREE.ReinhardToneMapping]: 'ReinhardToneMapping',
  [THREE.CineonToneMapping]: 'CineonToneMapping',
  [THREE.ACESFilmicToneMapping]: 'ACESFilmicToneMapping',
  [THREE.CustomToneMapping]: 'CustomToneMapping',
  [THREE.AgXToneMapping]: 'AgXToneMapping',
  [THREE.NeutralToneMapping]: 'NeutralToneMapping',
};
function refreshDiagnostics() {
  if (!diagnosticsDirty) return;
  const context = renderer.getContext(), canvas = renderer.domElement;
  const canvasWidthPx = canvas.width, canvasHeightPx = canvas.height;
  const volumeDiagnostics = volume.diagnostics();
  const snapshot = JSON.stringify({
    schemaVersion: 1,
    lab: 'cloud-comparison',
    seed,
    address,
    params,
    applied: {
      worldDateSeconds: sampledDateSeconds,
      mode: mode.value,
      viewpoint: viewpoint.value,
      volumetricCoverageScale: volume.coverageScale,
      requestedSceneSamples: volume.sceneSamples,
      volumetricQuality: { name: selectedQuality(), sceneScale: volume.sceneScale, clouds: { ...volume.desktopQuality } },
      renderOnlyOnChanges,
      camera: { position: camera.position.toArray(), quaternion: camera.quaternion.toArray(), fov: camera.fov, aspect: camera.aspect, near: camera.near, far: camera.far },
    },
    renderedFrame: {
      drawingBuffer: { widthPx: context.drawingBufferWidth, heightPx: context.drawingBufferHeight },
      canvas: { widthPx: canvasWidthPx, heightPx: canvasHeightPx, clientWidthCssPx: canvas.clientWidth, clientHeightCssPx: canvas.clientHeight },
      rendererPixelRatio: renderer.getPixelRatio(),
      outputColorSpace: renderer.outputColorSpace,
      toneMapping: renderer.toneMapping,
      toneMappingName: toneMappingNames[renderer.toneMapping] ?? 'UnknownToneMapping',
      toneMappingExposure: renderer.toneMappingExposure,
      threeRevision: THREE.REVISION,
    },
    replayUrl: replayUrl().href,
    fieldSample: { direction: [0, 0, 1], worldDateSeconds: sampledDateSeconds, cloudCover: fieldSample },
    diagnosticsScope: 'Volume-subsystem diagnostics in every mode. Shell and clear modes do not render the volume.',
    diagnostics: volumeDiagnostics,
    resourceEstimate: 'Declared render-resource estimate; not measured device memory.',
    webgl2: renderer.capabilities.isWebGL2,
    renderer: renderer.getContext().getParameter(renderer.getContext().RENDERER),
  }, null, 2);
  diagnosticsSnapshot = snapshot;
  diagnosticsOutput.textContent = snapshot;
  previewCanvasSize.hidden = true;
  if (Number.isSafeInteger(canvasWidthPx) && canvasWidthPx > 0 && Number.isSafeInteger(canvasHeightPx) && canvasHeightPx > 0) {
    previewCanvasSize.textContent = `Last rendered canvas: ${canvasWidthPx} × ${canvasHeightPx} px. PNG uses these canvas pixels; controls and caption are excluded. These are not intermediate target or CSS display dimensions.`;
    previewCanvasSize.hidden = false;
  }
  sceneSamplesSummary.hidden = true;
  targetResolutionSummary.hidden = true;
  if (mode.value === 'volume' && volumeDiagnostics.enabled === true) {
    const requested = volumeDiagnostics.requestedSceneSamples, effective = volumeDiagnostics.effectiveSceneSamples;
    if (Number.isInteger(requested) && requested >= 0 && Number.isInteger(effective) && effective >= 0) {
      const formatSamples = (count: number) => count === 0 ? 'Off' : `${count} samples`;
      sceneSamplesSummary.textContent = `Captured-scene antialiasing: requested ${formatSamples(requested)} · effective ${formatSamples(effective)}.`;
      sceneSamplesSummary.hidden = false;
    }
    if (volumeDiagnostics.eyes === 1 && Array.isArray(volumeDiagnostics.targets) && volumeDiagnostics.targets.length === 1 && Array.isArray(volumeDiagnostics.cloudTargets) && volumeDiagnostics.cloudTargets.length === 1) {
      const sceneTarget = volumeDiagnostics.targets[0], cloudTarget = volumeDiagnostics.cloudTargets[0];
      const positivePixelCount = (value: number) => Number.isSafeInteger(value) && value > 0;
      if (sceneTarget && cloudTarget && positivePixelCount(sceneTarget.width) && positivePixelCount(sceneTarget.height) && positivePixelCount(cloudTarget.width) && positivePixelCount(cloudTarget.height)) {
        targetResolutionSummary.textContent = `Intermediate target pixels: scene capture ${sceneTarget.width} × ${sceneTarget.height} px · cloud integration ${cloudTarget.width} × ${cloudTarget.height} px.`;
        targetResolutionSummary.hidden = false;
      }
    }
  }
  if (fieldSample !== null) {
    fieldSampledDate.textContent = `${sampledDateSeconds} seconds`;
    fieldCoverage.textContent = `${(fieldSample.coverage * 100).toFixed(1)}%`;
    fieldCloudTop.textContent = `${fieldSample.heightM.toFixed(0)} metres`;
    fieldSummary.hidden = false;
  }
  diagnosticsDirty = false;
  syncDiagnosticsDownloadStatus();
}
function update() {
  if (webglContextLost) return;
  const dateValue = Number(date.value);
  if (lastTime !== dateValue) {
    const t = BigInt(Math.round(dateValue * 1e9));
    shell.update(seed, address, t);
    volume.update(seed, address, t, sunDirection);
    fieldSample = cloudCoverAt(seed, address, params, [0, 0, 1], t);
    sampledDateSeconds = dateValue;
    lastTime = dateValue;
    markDiagnosticsDirty();
    markRenderDirty();
  }
  if (renderOnlyOnChanges && !renderDirty) return;
  syncDateValue();
  syncCoverageControl();
  const coverageScale = Number(coverage.value);
  volume.coverageScale = coverageScale;
  volume.sceneSamples = selectedSceneSamples();
  const formattedCoverage = coverageScale.toFixed(2);
  if (coverageValue.value !== formattedCoverage) coverageValue.value = formattedCoverage;
  const selectedMode = mode.value;
  shell.mesh.visible = selectedMode === 'shell';
  volume.enabled = selectedMode === 'volume';
  const caption = `${mode.options[mode.selectedIndex].text} · ${viewpoint.options[viewpoint.selectedIndex].text}`;
  if (stamp.textContent !== caption) stamp.textContent = caption;
  setCamera();
  if (selectedMode === 'volume') volume.render(renderer, scene, camera);
  else renderer.render(scene, camera);
  if (webglContextLost || renderer.getContext().isContextLost()) { markDiagnosticsDirty(); return; }
  renderDirty = false;
  refreshDiagnostics();
  if (contextRecoveryPending) { status.textContent = 'Cloud renderer restored; diagnostics are current.'; contextRecoveryPending = false;previewPngStatus.textContent = 'PNG export available again after a successful restored preview render.'; }
  else if (drawRecoveryPending) { status.textContent = 'Cloud preview frame resumed after failure; diagnostics are current.';previewPngStatus.textContent = 'PNG export available again after a successful preview frame retry.'; }
  drawRecoveryPending = false;
  previewAvailable = true;syncPreviewPngControl();
  syncDatePlaybackControl();
  downloadDiagnostics.disabled = diagnosticsSnapshot === null;
}

savePreviewPng.addEventListener('click', () => {
  pauseDatePlayback('Paused to save the preview PNG.');
  if (pngPending || !previewAvailable || webglContextLost || contextRecoveryPending || renderer.getContext().isContextLost()) return;
  try {
    requestRender();update();
    if (renderDirty || webglContextLost || contextRecoveryPending || renderer.getContext().isContextLost()) throw new Error('A fresh preview could not be rendered.');
  } catch (error) {
    pauseDatePlayback('Paused after the preview PNG request failed.');
    previewPngStatus.textContent = `PNG export failed: ${error instanceof Error ? error.message : String(error)}`;
    return;
  }
  const request = ++pngRequest;
  pngPending = true;syncPreviewPngControl();previewPngStatus.textContent = 'Preparing preview PNG…';
  const current = () => request === pngRequest && pngPending && previewAvailable && !webglContextLost && !contextRecoveryPending && !renderer.getContext().isContextLost();
  const finish = () => { if (request === pngRequest) { clearPreviewPngTimeout();pngPending = false;syncPreviewPngControl(); } };
  try {
    const snapshot = { seed, mode: mode.value, viewpoint: viewpoint.value, dateSeconds: sampledDateSeconds, width: renderer.domElement.width, height: renderer.domElement.height };
    const description = `seed ${JSON.stringify(snapshot.seed)} · ${snapshot.mode} · ${snapshot.viewpoint} · ${snapshot.dateSeconds} s · ${snapshot.width}×${snapshot.height} pixels`;
    const safeSeed = snapshot.seed.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'seed';
    previewPngTimeout = setTimeout(() => {
      if (request !== pngRequest || !pngPending) return;
      invalidatePreviewPngRequest();
      previewPngStatus.textContent = 'PNG export failed: encoding did not finish within 15 seconds. Try saving again.';
    }, PREVIEW_PNG_TIMEOUT_MS);
    renderer.domElement.toBlob(blob => {
      if (request === pngRequest) clearPreviewPngTimeout();
      if (!current()) { finish();return; }
      try {
        if (!blob) throw new Error('The browser returned no PNG data.');
        const url = URL.createObjectURL(blob);previewDownloadUrls.add(url);
        const anchor = document.createElement('a');anchor.href = url;
        anchor.download = `cloud-${safeSeed}-${snapshot.mode}-${snapshot.viewpoint}-${snapshot.dateSeconds}s-${snapshot.width}x${snapshot.height}.png`;
        try { document.body.append(anchor);if (current()) { anchor.click();previewPngStatus.textContent = `Preview PNG download requested: ${description}. Canvas only; controls and caption are excluded.`; } }
        finally { anchor.remove();setTimeout(() => { URL.revokeObjectURL(url);previewDownloadUrls.delete(url); }, 0); }
      } catch (error) { if (current()) previewPngStatus.textContent = `PNG export failed: ${error instanceof Error ? error.message : String(error)}`; }
      finally { finish(); }
    }, 'image/png');
  } catch (error) {
    pauseDatePlayback('Paused after the preview PNG request failed.');
    if (current()) previewPngStatus.textContent = `PNG export failed: ${error instanceof Error ? error.message : String(error)}`;
    finish();
  }
});

renderOnChangeInput.addEventListener('change', () => { renderOnlyOnChanges = renderOnChangeInput.checked; requestRender(); });
const pendingDiagnosticsDownloadCleanups = new Set<() => void>();
let diagnosticsDownloadRequest = 0;
window.addEventListener('pagehide', () => {
  for (const cleanup of pendingDiagnosticsDownloadCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other download requests. */ }
  }
});
downloadDiagnostics.addEventListener('click', () => {
  pauseDatePlayback('Paused to download diagnostics JSON.');
  if (downloadDiagnostics.disabled || renderDirty || webglContextLost || renderer.getContext().isContextLost() || contextRecoveryPending || diagnosticsSnapshot === null) return;
  const snapshot = diagnosticsSnapshot, filename = 'cloud-comparison-diagnostics.json', request = ++diagnosticsDownloadRequest;
  const report = (message: string) => { if (request === diagnosticsDownloadRequest) diagnosticsDownloadStatus.textContent = message; };
  diagnosticsDownloadStatusMode = 'preparing';
  let url: string | undefined, anchor: HTMLAnchorElement | undefined, timer: ReturnType<typeof setTimeout> | undefined, released = false;
  const cleanup = () => {
    if (released) return;
    released = true; pendingDiagnosticsDownloadCleanups.delete(cleanup);
    try { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } }
    finally { try { anchor?.remove(); } finally { if (url !== undefined) { URL.revokeObjectURL(url); url = undefined; } } }
  };
  try {
    url = URL.createObjectURL(new Blob([snapshot], { type: 'application/json' }));
    pendingDiagnosticsDownloadCleanups.add(cleanup);
    anchor = document.createElement('a'); anchor.href = url; anchor.download = filename;
    document.body.append(anchor);
    try { anchor.click(); } finally { anchor.remove(); anchor = undefined; }
    if (!released) timer = setTimeout(() => { try { cleanup(); } catch { /* Cleanup does not replace completed download feedback. */ } }, 1000);
    lastSuccessfulDiagnosticsSnapshot = snapshot;
    diagnosticsDownloadStatusMode = 'requested';
    report(`Download requested · ${filename}.`);
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the original request failure. */ }
    lastFailedDiagnosticsSnapshot = snapshot;
    diagnosticsDownloadStatusMode = 'failed';
    report(`Diagnostics JSON request failed: ${error instanceof Error ? error.message : String(error)}. The current snapshot is retained; retry the download.`);
  }
});
mode.addEventListener('change', () => { syncCoverageControl(); volume.enabled = mode.value === 'volume'; markDiagnosticsDirty(); markRenderDirty(); syncReplayUrl(); });
viewpoint.addEventListener('change', () => { setCamera(); markDiagnosticsDirty(); markRenderDirty(); syncReplayUrl(); });
coverage.addEventListener('input', () => { volume.coverageScale = Number(coverage.value); markDiagnosticsDirty(); markRenderDirty(); syncReplayUrl(); });
sceneSamples.addEventListener('change', () => { volume.sceneSamples = selectedSceneSamples(); markDiagnosticsDirty(); markRenderDirty(); syncReplayUrl(); });
qualitySelect.addEventListener('change', () => { applySelectedQuality(); markDiagnosticsDirty(); markRenderDirty(); syncReplayUrl(); });
function commitWeatherSeed() {
  const value = seedInput.value.trim();
  if (!validWeatherSeed(value)) {
    seedInput.setAttribute('aria-invalid', 'true');
    seedError.textContent = 'Enter a weather seed with 1 to 80 UTF-16 code units after trimming surrounding whitespace, without C0 or DEL control characters or unpaired UTF-16 surrogates.';
    syncSeedDraftControl();
    return;
  }
  seed = value;seedInput.value = value;
  seedInput.removeAttribute('aria-invalid');seedError.textContent = '';
  syncSeedDraftControl();
  lastTime = -1;
  markDiagnosticsDirty();markRenderDirty();syncReplayUrl();
}
document.querySelector<HTMLButtonElement>('#apply-weather-seed')!.addEventListener('click', commitWeatherSeed);
discardSeedDraft.addEventListener('click', () => {
  seedInput.value = seed;
  seedInput.setCustomValidity('');
  seedInput.removeAttribute('aria-invalid');
  seedError.textContent = '';
  syncSeedDraftControl();
  seedInput.focus({ preventScroll: true });
});
seedInput.addEventListener('input', syncSeedDraftControl);
seedInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault();commitWeatherSeed(); }
});
function applyDateChange() {
  lastTime = -1;
  syncDateControls();
  markDiagnosticsDirty();
  markRenderDirty();
  syncReplayUrl();
  syncDatePlaybackControl();
}
function datePlaybackUnavailable() {
  return document.hidden || webglContextLost || contextRecoveryPending || drawRecoveryPending || !previewAvailable || renderer.getContext().isContextLost();
}
function datePlaybackAtBoundary() {
  return datePlaybackDirection === 'backward' ? Number(date.value) <= Number(date.min) : Number(date.value) >= Number(date.max);
}
function syncDatePlaybackControl() {
  const stepUnavailable = datePlaybackUnavailable();
  rememberDateButton.disabled = stepUnavailable || !validBookmarkDate(date.value);
  returnRememberedDateButton.disabled = stepUnavailable || rememberedDate === undefined || !validBookmarkDate(rememberedDate);
  clearRememberedDateButton.disabled = rememberedDate === undefined;
  const rememberedText = rememberedDate === undefined ? 'No applied date remembered in this tab.' : `Remembered applied date: ${rememberedDate} seconds.`;
  if (rememberedDateValue.textContent !== rememberedText) rememberedDateValue.textContent = rememberedText;
  previousDateButton.disabled = stepUnavailable || Number(date.value) <= Number(date.min);
  nextDateButton.disabled = stepUnavailable || Number(date.value) >= Number(date.max);
  const label = datePlaying ? 'Pause date playback' : 'Play date';
  if (datePlaybackButton.textContent !== label) datePlaybackButton.textContent = label;
  datePlaybackButton.setAttribute('aria-pressed', String(datePlaying));
  datePlaybackButton.disabled = !datePlaying && (datePlaybackUnavailable() || datePlaybackAtBoundary());
  dateDirectionSelect.disabled = datePlaying;
}
function pauseDatePlayback(message: string) {
  datePlaybackGeneration++;
  datePlaying = false;
  if (datePlaybackTimer !== undefined) window.clearTimeout(datePlaybackTimer);
  datePlaybackTimer = undefined;
  if (datePlaybackStatus.textContent !== message) datePlaybackStatus.textContent = message;
  syncDatePlaybackControl();
}
function scheduleDatePlayback() {
  if (!datePlaying || datePlaybackTimer !== undefined) return;
  const generation = datePlaybackGeneration;
  let timer: number;
  timer = window.setTimeout(() => {
    if (generation !== datePlaybackGeneration || datePlaybackTimer !== timer) return;
    datePlaybackTimer = undefined;
    if (!datePlaying) return;
    if (datePlaybackUnavailable()) { pauseDatePlayback('Paused while the cloud preview is unavailable or the page is hidden.'); return; }
    try {
      const min = Number(date.min), max = Number(date.max);
      const current = min + Math.round((Number(date.value) - min) / DATE_PLAYBACK_STEP_SECONDS) * DATE_PLAYBACK_STEP_SECONDS;
      const step = datePlaybackDirection === 'backward' ? -DATE_PLAYBACK_STEP_SECONDS : DATE_PLAYBACK_STEP_SECONDS;
      date.value = String(Math.max(min, Math.min(max, current + step)));
      applyDateChange();
      if (datePlaybackAtBoundary()) {
        pauseDatePlayback(`Reached ${date.value} seconds. Choose another date or change direction to play again.`);
        return;
      }
      scheduleDatePlayback();
    } catch {
      pauseDatePlayback('Paused because applying the next date failed. The selected date is retained.');
    }
  }, DATE_PLAYBACK_INTERVAL_MS);
  datePlaybackTimer = timer;
}
datePlaybackButton.addEventListener('click', () => {
  if (datePlaying) { pauseDatePlayback(`Paused at ${date.value} seconds.`); return; }
  if (datePlaybackUnavailable() || datePlaybackAtBoundary()) { syncDatePlaybackControl(); return; }
  datePlaying = true;
  datePlaybackStatus.textContent = `Playing ${datePlaybackDirection}: ${datePlaybackDirection === 'backward' ? '−' : '+'}10 seconds every 250 ms (40 sampled date seconds per wall second). Delayed ticks do not catch up.`;
  syncDatePlaybackControl();
  scheduleDatePlayback();
});
function stepDate(direction: -1 | 1) {
  const current = Number(date.value), min = Number(date.min), max = Number(date.max);
  if (datePlaybackUnavailable() || (direction === -1 ? current <= min : current >= max)) { syncDatePlaybackControl(); return; }
  pauseDatePlayback('Paused for a single date step.');
  date.value = String(Math.max(min, Math.min(max, current + direction * DATE_PLAYBACK_STEP_SECONDS)));
  applyDateChange();
  datePlaybackStatus.textContent = `Paused at ${date.value} seconds after a single ${direction === -1 ? 'previous' : 'next'} 10-second step. Direction: ${datePlaybackDirection}.`;
}
previousDateButton.addEventListener('click', () => stepDate(-1));
nextDateButton.addEventListener('click', () => stepDate(1));
function validBookmarkDate(value: string) {
  const seconds = Number(value), min = Number(date.min), max = Number(date.max), step = Number(date.step);
  return !!value.trim() && Number.isFinite(seconds) && Number.isInteger(seconds) && seconds >= min && seconds <= max && (seconds - min) % step === 0;
}
// Pointer steps use the applied slider date; Return and Clear also avoid committing an unrelated draft.
// Preserve focus until click so pointer blur cannot apply the draft first; ordinary field blur still commits.
for (const button of [previousDateButton, nextDateButton, returnRememberedDateButton, clearRememberedDateButton, savePreviewPng]) button.addEventListener('pointerdown', event => {
  if (event.isPrimary && event.button === 0 && !button.disabled) event.preventDefault();
});
rememberDateButton.addEventListener('click', () => {
  if (datePlaybackUnavailable() || !validBookmarkDate(date.value)) { syncDatePlaybackControl(); return; }
  pauseDatePlayback('Paused to remember the applied date.');
  rememberedDate = date.value;
  syncDatePlaybackControl();
  rememberedDateStatus.textContent = `Remembered ${rememberedDate} seconds from the applied slider date. Exact-date drafts and other settings are not stored.`;
});
returnRememberedDateButton.addEventListener('click', () => {
  if (datePlaybackUnavailable() || rememberedDate === undefined || !validBookmarkDate(rememberedDate)) { syncDatePlaybackControl(); return; }
  pauseDatePlayback('Paused to return to the remembered date.');
  date.value = rememberedDate;
  applyDateChange();
  rememberedDateStatus.textContent = `Returned to ${date.value} seconds. The exact-date draft was replaced; current fixture settings determine appearance. Playback remains paused.`;
});
clearRememberedDateButton.addEventListener('click', () => {
  if (rememberedDate === undefined) { syncDatePlaybackControl(); return; }
  rememberedDate = undefined;
  syncDatePlaybackControl();
  rememberedDateStatus.textContent = 'Remembered date cleared. The applied date and playback are unchanged.';
});
dateDirectionSelect.addEventListener('change', () => {
  if (datePlaying) { dateDirectionSelect.value = datePlaybackDirection; return; }
  datePlaybackDirection = dateDirectionSelect.value === 'backward' ? 'backward' : 'forward';
  dateDirectionSelect.value = datePlaybackDirection;
  datePlaybackStatus.textContent = `Paused at ${date.value} seconds. Direction: ${datePlaybackDirection}.`;
  syncDatePlaybackControl();
});
function commitExactDate() {
  pauseDatePlayback('Paused for a manual date or replay action.');
  const value = exactDate.valueAsNumber, min = Number(date.min), max = Number(date.max), step = Number(date.step);
  if (!exactDate.value.trim() || !Number.isFinite(value) || !Number.isInteger(value) || value < min || value > max || (value - min) % step !== 0) {
    const message = `Enter a whole number from ${min} to ${max}, in steps of ${step} seconds.`;
    exactDate.setCustomValidity(message);
    exactDate.setAttribute('aria-invalid', 'true');
    dateError.textContent = message;
    return;
  }
  if (date.value === String(value)) { syncDateControls(); syncDatePlaybackControl(); return; }
  date.value = String(value);
  applyDateChange();
}
date.addEventListener('input', () => { pauseDatePlayback('Paused for a manual date edit.'); applyDateChange(); });
exactDate.addEventListener('input', () => { pauseDatePlayback('Paused for an exact date edit. Apply the draft with Enter or Replay selected date.'); });
exactDate.addEventListener('change', commitExactDate);
exactDate.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing && !event.repeat) { event.preventDefault(); commitExactDate(); }
});
document.querySelector<HTMLButtonElement>('#replay')!.addEventListener('click', commitExactDate);
document.querySelector<HTMLButtonElement>('#reset-fixture-defaults')!.addEventListener('click', () => {
  pauseDatePlayback('Paused to reset fixture defaults. Resume manually after the next available preview.');
  const wasPngPending = pngPending;
  invalidatePreviewPngRequest();
  if (wasPngPending) previewPngStatus.textContent = 'PNG export cancelled by fixture reset. Save again after a fresh preview is available.';
  restoreFixtureDefaults();
  applySelectedQuality();
  syncCoverageControl();
  volume.coverageScale = Number(coverage.value);
  coverageValue.value = volume.coverageScale.toFixed(2);
  volume.sceneSamples = selectedSceneSamples();
  volume.enabled = mode.value === 'volume';
  replayNotice.textContent = '';
  applyDateChange();
});

document.querySelector<HTMLButtonElement>('#copy-replay-link')!.addEventListener('click', copyReplayLink);
new ResizeObserver(() => {
  const size = viewSize();
  renderer.setSize(size.width, size.height);
  camera.aspect = size.width / size.height;
  camera.updateProjectionMatrix();
  markDiagnosticsDirty();
  markRenderDirty();
}).observe(view);
renderer.domElement.addEventListener('webglcontextlost', event => {
  event.preventDefault();
  webglContextLost = true;drawRecoveryPending = false;
  markDiagnosticsDirty();
  pauseDatePlayback('Paused because the WebGL context was lost. Resume manually after recovery.');
  previewAvailable = false;invalidatePreviewPngRequest();
  for (const url of previewDownloadUrls) URL.revokeObjectURL(url);previewDownloadUrls.clear();
  previewPngStatus.textContent = 'PNG export unavailable while the WebGL preview is lost.';
  clearReplayFallback();
  diagnosticsSnapshot = null;
  downloadDiagnostics.disabled = true;
  replayCopyRequest++; cancelReplayCopy?.();
  status.textContent = 'WebGL context lost. Rendering is paused while the browser attempts to restore it.';
  stamp.textContent = 'WebGL context lost';
  diagnosticsOutput.textContent = 'Rendering paused because the WebGL context was lost. The current controls and date are retained.';
});
window.addEventListener('pagehide', () => {
  pauseDatePlayback('Paused because the page was left. Resume manually after returning.');
  const wasPending = pngPending;
  invalidatePreviewPngRequest();
  for (const url of previewDownloadUrls) URL.revokeObjectURL(url);previewDownloadUrls.clear();
  if (wasPending) previewPngStatus.textContent = 'PNG export cancelled because the page was left. Save again after returning.';
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  webglContextLost = false;
  contextRecoveryPending = true;drawRecoveryPending = false;
  syncDatePlaybackControl();
  previewAvailable = false;syncPreviewPngControl();
  replayCopyRequest++; cancelReplayCopy?.();
  status.textContent = 'WebGL context restored. Refreshing the cloud comparison…';
  markDiagnosticsDirty();
  markRenderDirty();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseDatePlayback('Paused because the page is hidden. Resume manually after returning.');
    const wasPngPending = pngPending;
    if (wasPngPending) {
      invalidatePreviewPngRequest();
      previewPngStatus.textContent = 'PNG export cancelled because the page was hidden. Save again after returning.';
    }
  }
  else syncDatePlaybackControl();
});

restoreFixtureDefaults();
const replayIssues = readReplayState();
applySelectedQuality();
volume.sceneSamples = selectedSceneSamples();
syncCoverageControl();
syncDateControls();
syncDatePlaybackControl();
setCamera(); syncReplayUrl();
volume.enabled = mode.value === 'volume';
if (replayIssues.length) replayNotice.textContent = `Ignored invalid replay parameter${replayIssues.length > 1 ? 's' : ''}: ${replayIssues.join(', ')}.`;
status.textContent = 'Diagnostics update with rendered previews.';
(window as any).__cloudLab = { renderer, scene, camera, planet, shell, volume, params, get seed() { return seed; }, address, status, diagnosticsOutput, replayNotice, requestRender };
renderer.setAnimationLoop(() => {
  try { update(); }
  catch {
    pauseDatePlayback('Paused after a cloud preview frame failure. Resume manually after recovery.');
    const firstDrawFailure = !drawRecoveryPending;
    previewAvailable = false;invalidatePreviewPngRequest();
    syncDatePlaybackControl();
    diagnosticsSnapshot = null;markDiagnosticsDirty();markRenderDirty();
    replayCopyRequest++;cancelReplayCopy?.();
    if (webglContextLost || renderer.getContext().isContextLost() || contextRecoveryPending) return;
    drawRecoveryPending = true;
    if (firstDrawFailure) {
      status.textContent = 'Cloud preview frame failed. Retrying automatically; PNG and diagnostics downloads are unavailable until a successful preview frame.';
      previewPngStatus.textContent = 'PNG export unavailable after a preview frame failure. Try again after the preview frame resumes.';
      diagnosticsOutput.textContent = 'Cloud diagnostics are unavailable until a successful preview frame. The current controls and date are retained.';
    }
  }
});
