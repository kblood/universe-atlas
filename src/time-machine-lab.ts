import { LeverSequence, chooseDestination, destinationHref, nextTransitTripNumber, transitDraftRestoreStatus, transitReturnDateWithinScenario, type Lever } from './time-machine.ts';
import { adjacentEraCheckpoint } from './time-machine-checkpoints.ts';
import { normalizeUniverseSeed } from './universe-seed.ts';
import { resolveTimeFromUrl, writeTimeToUrl } from './time-nav.ts';
import { dateYears, yearsToDate } from './world-time.ts';
import { ALTERNATE_FUTURE_SCENARIOS } from './future-scenario.ts';
import { ERA_CHECKPOINTS, type EraCheckpoint } from './cosmology.ts';

const sequence = new LeverSequence();
const query = new URLSearchParams(location.search);
const defaultOrigin = new URL('./index.html', location.href);
const transitReturnRequiredKeys = ['tmReturn', 'tmSeed', 'tmYears', 'tmOrigin', 'tmAtlasReferrer'] as const;
const transitReturnKeys = [...transitReturnRequiredKeys, 'tmTrip'] as const;
const transitDraftStateKey = 'atlasTemporalTransitDraft';
const transitDraftYearsMaxLength = 4096;
function isAllowedTransitOrigin(savedOrigin: URL) {
  const atlasDirectory = new URL('./', defaultOrigin).pathname;
  return savedOrigin.origin === location.origin && !savedOrigin.username && !savedOrigin.password
    && (savedOrigin.pathname === defaultOrigin.pathname || savedOrigin.pathname === atlasDirectory);
}
function readTransitDraftState() {
  if (history.state === null || typeof history.state !== 'object') return undefined;
  const state = (history.state as Record<string, unknown>)[transitDraftStateKey];
  if (state === null || typeof state !== 'object') return undefined;
  const draft = state as Record<string, unknown>;
  if (typeof draft.years !== 'string' || draft.years.length > transitDraftYearsMaxLength
    || typeof draft.origin !== 'string' || typeof draft.hasAtlasReferrer !== 'boolean') return undefined;
  const seed = typeof draft.seed === 'string' ? draft.seed : undefined;
  if (draft.seed !== undefined && (!seed || normalizeUniverseSeed(seed) !== seed)) return undefined;
  const trip = draft.trip;
  if (trip !== undefined && (!seed || typeof trip !== 'number' || !Number.isSafeInteger(trip) || trip < 0)) return undefined;
  let savedOrigin: URL;
  try { savedOrigin = new URL(draft.origin, location.href); } catch { return undefined; }
  if (!isAllowedTransitOrigin(savedOrigin)) return undefined;
  return { years: draft.years, seed, origin: savedOrigin, hasAtlasReferrer: draft.hasAtlasReferrer, trip };
}
function readTransitReturnState() {
  if (!transitReturnRequiredKeys.some(key => query.has(key))) return undefined;
  if (transitReturnRequiredKeys.some(key => query.getAll(key).length !== 1)) return undefined;
  if (query.has('tmTrip') && query.getAll('tmTrip').length !== 1) return undefined;
  if (query.get('tmReturn') !== '1') return undefined;
  const seed = query.get('tmSeed') ?? '';
  const normalizedSeed = normalizeUniverseSeed(seed);
  const years = query.get('tmYears') ?? '';
  const atlasReferrer = query.get('tmAtlasReferrer');
  const tripValue = query.get('tmTrip');
  const trip = tripValue === null ? 0 : Number(tripValue);
  if (!normalizedSeed || normalizedSeed !== seed || (atlasReferrer !== '0' && atlasReferrer !== '1')) return undefined;
  if (tripValue !== null && (tripValue.length > 16 || !/^[1-9][0-9]*$/.test(tripValue)
    || !Number.isSafeInteger(trip) || trip < 1)) return undefined;
  let dateNs: bigint;
  let savedOrigin: URL;
  try {
    dateNs = yearsToDate(years);
    savedOrigin = new URL(query.get('tmOrigin') ?? '', location.href);
  } catch { return undefined; }
  if (!isAllowedTransitOrigin(savedOrigin) || !transitReturnDateWithinScenario(dateNs, savedOrigin.searchParams.get('fate'))) return undefined;
  return { seed: normalizedSeed, dateNs, origin: savedOrigin, hasAtlasReferrer: atlasReferrer === '1', trip };
}
const transitReturnState = readTransitReturnState();
const rejectedTransitReturnRecord = transitReturnKeys.some(key => query.has(key)) && transitReturnState === undefined;
// A rejected return URL is the higher-priority record. Do not revive a draft
// left on this history entry after rejecting it; the fallback must use the
// independently supplied safe seed and departure point.
const transitDraftState = transitReturnState || rejectedTransitReturnRecord ? undefined : readTransitDraftState();
const rejectedTransitDraftRecord = !transitReturnState
  && transitDraftRestoreStatus(history.state, transitDraftStateKey, transitDraftState) === 'rejected';
let origin = transitReturnState?.origin ?? transitDraftState?.origin ?? defaultOrigin;
let hasAtlasReferrer = transitReturnState?.hasAtlasReferrer ?? transitDraftState?.hasAtlasReferrer ?? false;
if (!transitReturnState) try {
  const referrer = new URL(document.referrer);
  const atlasDirectory = new URL('./', defaultOrigin).pathname;
  if (referrer.origin === location.origin && (referrer.pathname === defaultOrigin.pathname || referrer.pathname === atlasDirectory)) { origin = referrer; hasAtlasReferrer = true; }
} catch { /* Direct visits return to the Atlas home. */ }
let storedSeed = '';
try { storedSeed = localStorage.getItem('atlas-seed') || ''; } catch { /* Storage is optional. */ }
let appliedSeed = transitReturnState?.seed
  || transitDraftState?.seed
  || normalizeUniverseSeed(query.get('seed') ?? '')
  || normalizeUniverseSeed(origin.searchParams.get('seed') ?? '')
  || normalizeUniverseSeed(storedSeed)
  || 'LETHRA-001';
const transitSeedValue = document.querySelector<HTMLElement>('#transit-seed-value')!;
const transitSeedInput = document.querySelector<HTMLInputElement>('#transit-seed-input')!;
const applyTransitSeed = document.querySelector<HTMLButtonElement>('#apply-transit-seed')!;
const discardTransitSeed = document.querySelector<HTMLButtonElement>('#discard-transit-seed')!;
const restartLeverSequence = document.querySelector<HTMLButtonElement>('#restart-lever-sequence')!;
const transitSeedDraftNotice = document.querySelector<HTMLElement>('#transit-seed-draft-notice')!;
const transitSeedError = document.querySelector<HTMLElement>('#transit-seed-error')!;
const transitSeedStatus = document.querySelector<HTMLElement>('#transit-seed-status')!;
transitSeedValue.textContent = appliedSeed;
transitSeedInput.value = appliedSeed;
if (!hasAtlasReferrer && !transitReturnState && !transitDraftState && (query.has('seed') || storedSeed)) origin.searchParams.set('seed', appliedSeed);
try { sessionStorage.setItem('time-machine-origin', origin.href); } catch { /* Storage is optional. */ }
const returnLink = document.querySelector<HTMLAnchorElement>('#return-origin');
if (returnLink) returnLink.href = origin.href;
const transitYears = document.querySelector<HTMLInputElement>('#transit-years')!;
function persistTransitDraft(years = transitYears.value) {
  const url = new URL(location.href);
  for (const key of transitReturnKeys) url.searchParams.delete(key);
  const existing = history.state !== null && typeof history.state === 'object'
    ? history.state as Record<string, unknown>
    : {};
  const next = { ...existing };
  const draftFitsHistoryLimit = years.length <= transitDraftYearsMaxLength;
  if (!draftFitsHistoryLimit) delete next[transitDraftStateKey];
  else {
    const tripKey = `time-machine-trips:${appliedSeed}`;
    const completedTrip = Math.max(
      fallbackTrips.get(tripKey) ?? 0,
      transitReturnState?.seed === appliedSeed ? transitReturnState.trip : 0,
    );
    next[transitDraftStateKey] = {
      years,
      seed: appliedSeed,
      origin: origin.href,
      hasAtlasReferrer,
      ...(completedTrip > 0 ? { trip: completedTrip } : {}),
    };
  }
  try {
    history.replaceState(next, '', `${url.pathname}${url.search}${url.hash}`);
    return draftFitsHistoryLimit;
  } catch { return false; }
}
function saveTransitReturnQuery(seed: string, dateNs: bigint, trip: number) {
  const url = new URL(location.href);
  for (const key of transitReturnKeys) url.searchParams.delete(key);
  url.searchParams.set('tmReturn', '1');
  url.searchParams.set('tmSeed', seed);
  url.searchParams.set('tmYears', dateYears(dateNs));
  url.searchParams.set('tmOrigin', origin.href);
  url.searchParams.set('tmAtlasReferrer', hasAtlasReferrer ? '1' : '0');
  url.searchParams.set('tmTrip', String(trip));
  let nextState = history.state;
  if (nextState !== null && typeof nextState === 'object') {
    const preserved = { ...(nextState as Record<string, unknown>) };
    delete preserved[transitDraftStateKey];
    nextState = preserved;
  }
  history.replaceState(nextState, '', `${url.pathname}${url.search}${url.hash}`);
}
const useDepartureTime = document.querySelector<HTMLButtonElement>('#use-departure-time')!;
const openDepartureLocation = document.querySelector<HTMLButtonElement>('#open-departure-location')!;
const departureLocationHelp = document.querySelector<HTMLElement>('#departure-location-help')!;
const hasDepartureBody = hasAtlasReferrer
  && !!normalizeUniverseSeed(origin.searchParams.get('seed') ?? '')
  && !!origin.searchParams.get('system')?.trim()
  && !!origin.searchParams.get('body')?.trim();
openDepartureLocation.hidden = !hasDepartureBody;
departureLocationHelp.hidden = !hasDepartureBody;
const departureTimeLabel = document.querySelector<HTMLElement>('#departure-time')!;
const scenarioBoundary = document.querySelector<HTMLElement>('#transit-scenario-boundary')!;
const eraCheckpointSelect = document.querySelector<HTMLSelectElement>('#transit-checkpoint')!;
const previousEraButton = document.querySelector<HTMLButtonElement>('#transit-previous-era')!;
const nextEraButton = document.querySelector<HTMLButtonElement>('#transit-next-era')!;
const scenarioDates = document.querySelector<HTMLElement>('#transit-scenario-dates')!;
const scenarioTransitionButton = document.querySelector<HTMLButtonElement>('#transit-scenario-transition')!;
const scenarioEndButton = document.querySelector<HTMLButtonElement>('#transit-scenario-end')!;
const scenarioUncertainty = document.querySelector<HTMLElement>('#transit-scenario-uncertainty')!;
const checkpointDescription = document.querySelector<HTMLElement>('#transit-checkpoint-description')!;
const destinationCheckpointContext = document.querySelector<HTMLElement>('#transit-destination-checkpoint-context')!;
const transitDisplacement = document.querySelector<HTMLElement>('#transit-displacement')!;
const transitScenarioInterval = document.querySelector<HTMLElement>('#transit-scenario-interval')!;
let transitPending = false;
const departureFate = origin.searchParams.get('fate');
const departureScenario = departureFate === 'big-crunch' || departureFate === 'big-rip'
  ? ALTERNATE_FUTURE_SCENARIOS[departureFate]
  : null;
const departureLimit = departureScenario?.endDateNs ?? null;
const scenarioCheckpoints: EraCheckpoint[] = departureScenario ? [
  { id: 'scenario-transition', label: `${departureScenario.name} · illustrative transition (not a prediction)`, tNs: yearsToDate(departureScenario.parameters.transitionYears.toString()), representation: departureScenario.uncertainty },
  { id: 'scenario-end', label: `${departureScenario.name} · illustrative scenario end (not a prediction)`, tNs: departureScenario.endDateNs, representation: departureScenario.uncertainty },
] : [];
scenarioDates.hidden = departureScenario === null;
scenarioUncertainty.textContent = departureScenario?.uncertainty ?? '';
for (const [button, checkpoint] of [[scenarioTransitionButton, scenarioCheckpoints[0]], [scenarioEndButton, scenarioCheckpoints[1]]] as const) {
  if (checkpoint) button.textContent = `${checkpoint.label}: ${dateYears(checkpoint.tNs)} years after the Big Bang`;
}
scenarioBoundary.hidden = departureScenario === null;
if (departureScenario !== null && departureLimit !== null) scenarioBoundary.textContent = `Illustrative scenario boundary · ${departureScenario.name}. Maximum destination time: ${dateYears(departureLimit)} years after the Big Bang (inclusive).`;
const resolvedDepartureTime = resolveTimeFromUrl(origin.searchParams);
const departureTime = departureLimit !== null && resolvedDepartureTime > departureLimit
  ? departureLimit
  : resolvedDepartureTime;
const restoredDestinationDate = transitReturnState
  && (departureLimit === null || transitReturnState.dateNs <= departureLimit)
  ? transitReturnState.dateNs
  : undefined;
transitYears.value = transitDraftState?.years ?? dateYears(restoredDestinationDate ?? departureTime);
for (const checkpoint of ERA_CHECKPOINTS) {
  const option = new Option(checkpoint.label, checkpoint.id);
  option.disabled = departureLimit !== null && checkpoint.tNs > departureLimit;
  option.title = `${dateYears(checkpoint.tNs)} years after the Big Bang${option.disabled ? ' · beyond this scenario boundary' : ''}`;
  eraCheckpointSelect.add(option);
}
function syncTransitDisplacement() {
  let text = 'Time difference unavailable for this destination.';
  let scenarioIntervalText = 'Interval to the chosen illustrative scenario end unavailable for this destination. The end is a chosen scenario input, not a prediction or countdown.';
  try {
    const destination = yearsToDate(transitYears.value);
    if (departureLimit === null || destination <= departureLimit) {
      const difference = destination - departureTime;
      text = difference === 0n ? 'Time difference: 0 years (same as departure).'
        : `Time difference: ${dateYears(difference < 0n ? -difference : difference)} years ${difference < 0n ? 'earlier' : 'later'} than departure.`;
      if (departureLimit !== null) scenarioIntervalText = `Interval from entered destination to the chosen illustrative scenario end: ${dateYears(departureLimit - destination)} years${destination === departureLimit ? ' (at the inclusive scenario end)' : ''}. The end is a chosen scenario input, not a prediction or countdown.`;
    }
  } catch { /* Invalid drafts have no displayed difference. */ }
  transitDisplacement.textContent = text;
  transitScenarioInterval.hidden = departureLimit === null;
  transitScenarioInterval.textContent = departureLimit === null ? '' : scenarioIntervalText;
}
function syncCheckpointSelection() {
  let applied: bigint | undefined;
  try { applied = yearsToDate(transitYears.value); } catch { /* Invalid drafts have no matching checkpoint. */ }
  const checkpoint = ERA_CHECKPOINTS.find(item => item.tNs === applied && (departureLimit === null || item.tNs <= departureLimit));
  const descriptionCheckpoint = checkpoint ?? scenarioCheckpoints.find(item => item.tNs === applied);
  eraCheckpointSelect.value = checkpoint?.id ?? '';
  checkpointDescription.textContent = descriptionCheckpoint?.representation ?? '';
  checkpointDescription.hidden = !descriptionCheckpoint;
  syncTransitDisplacement();
  syncEraNavigation();
}
function adjacentCheckpoint(direction: 'previous' | 'next'): EraCheckpoint | undefined {
  try {
    return adjacentEraCheckpoint(ERA_CHECKPOINTS, yearsToDate(transitYears.value), direction, departureLimit);
  } catch { return undefined; }
}
function syncDestinationCheckpointContext() {
  let context = '';
  if (!transitPending) try {
    const destination = yearsToDate(transitYears.value);
    if (departureLimit === null || destination <= departureLimit) {
      const exactCheckpoint = [...ERA_CHECKPOINTS, ...scenarioCheckpoints].some(checkpoint => checkpoint.tNs === destination);
      if (!exactCheckpoint) {
        let baseline: EraCheckpoint | undefined;
        for (const checkpoint of ERA_CHECKPOINTS) {
          if (checkpoint.tNs <= destination && (departureLimit === null || checkpoint.tNs <= departureLimit)
            && (!baseline || checkpoint.tNs > baseline.tNs)) baseline = checkpoint;
        }
        if (baseline) context = `Destination checkpoint context · baseline Atlas checkpoint at or before the entered destination: ${baseline.label} (${dateYears(baseline.tNs)} years after the Big Bang). ${baseline.representation}. Navigation context only, not verified body conditions.${departureScenario ? ` This is baseline context; the chosen ${departureScenario.name} scenario retains its own boundary and uncertainty shown separately.` : ''}`;
      }
    }
  } catch { /* Invalid drafts have no destination checkpoint context. */ }
  destinationCheckpointContext.textContent = context;
  destinationCheckpointContext.hidden = !context;
}
function canDiscardTransitSeedDraft() {
  return !transitPending && transitSeedInput.value !== appliedSeed;
}
function syncTransitSeedDraft() {
  const literalDraft = transitSeedInput.value !== appliedSeed;
  const equivalentDraft = literalDraft && normalizeUniverseSeed(transitSeedInput.value) === appliedSeed;
  discardTransitSeed.disabled = !canDiscardTransitSeedDraft();
  transitSeedDraftNotice.hidden = !literalDraft;
  transitSeedDraftNotice.textContent = equivalentDraft
    ? 'This text normalizes to the applied seed. Applying it will not change the destination seed.'
    : 'Destination seed draft differs from the applied seed. Transit uses the applied seed until you apply this draft.';
}
function syncEraNavigation() {
  restartLeverSequence.disabled = transitPending || sequence.expected === 'coordinates';
  transitSeedInput.disabled = transitPending;
  applyTransitSeed.disabled = transitPending;
  syncTransitSeedDraft();
  scenarioTransitionButton.disabled = transitPending || !scenarioCheckpoints[0];
  scenarioEndButton.disabled = transitPending || !scenarioCheckpoints[1];
  for (const [button, direction] of [[previousEraButton, 'previous'], [nextEraButton, 'next']] as const) {
    const checkpoint = adjacentCheckpoint(direction);
    const label = direction === 'previous' ? 'Previous era' : 'Next era';
    button.textContent = checkpoint ? `${label}: ${checkpoint.label}` : `${label} (unavailable)`;
    button.disabled = transitPending || !checkpoint;
    const preview = document.getElementById(`transit-${direction}-era-date`)!;
    if (checkpoint && !transitPending) {
      const destination = yearsToDate(transitYears.value);
      const interval = direction === 'previous' ? destination - checkpoint.tNs : checkpoint.tNs - destination;
      preview.textContent = `${label} checkpoint input: ${dateYears(checkpoint.tNs)} years after the Big Bang · ${dateYears(interval)} years ${direction === 'previous' ? 'earlier' : 'later'} than the entered destination.`;
    } else preview.textContent = '';
    preview.hidden = transitPending || !checkpoint;
  }
  let validDepartureDate = false;
  try {
    const selectedDate = yearsToDate(transitYears.value);
    validDepartureDate = departureLimit === null || selectedDate <= departureLimit;
  } catch { /* Invalid drafts cannot open the departure body. */ }
  openDepartureLocation.disabled = !hasDepartureBody || transitPending || !validDepartureDate;
  syncDestinationCheckpointContext();
}
syncCheckpointSelection();
departureTimeLabel.textContent = `${dateYears(departureTime)} years after the Big Bang${departureTime !== resolvedDepartureTime ? ' (clamped to this timeline’s end)' : ''}`;

const fallbackTrips = new Map<string, number>();
let sessionTripStorageAvailable = true;
if (transitReturnState && transitReturnState.trip > 0) {
  fallbackTrips.set(`time-machine-trips:${transitReturnState.seed}`, transitReturnState.trip);
} else if (transitDraftState?.seed && transitDraftState.trip !== undefined && transitDraftState.trip > 0) {
  fallbackTrips.set(`time-machine-trips:${transitDraftState.seed}`, transitDraftState.trip);
}
function nextTripSeed(seed: string) {
  const key = `time-machine-trips:${seed}`;
  let previous = fallbackTrips.get(key) ?? 0;
  if (sessionTripStorageAvailable) try {
    const stored = Number(sessionStorage.getItem(key)) || 0;
    if (Number.isSafeInteger(stored) && stored >= 0) previous = Math.max(previous, stored);
  } catch { sessionTripStorageAvailable = false; }
  const trip = nextTransitTripNumber(previous);
  return { selectionSeed: `${seed}/temporal-transit/${trip}`, trip };
}
function commitTripSeed(seed: string, trip: number) {
  const key = `time-machine-trips:${seed}`;
  fallbackTrips.set(key, trip);
  if (sessionTripStorageAvailable) try { sessionStorage.setItem(key, String(trip)); } catch { sessionTripStorageAvailable = false; }
}

const status = document.querySelector<HTMLElement>('#status')!;
if (rejectedTransitReturnRecord) {
  status.textContent = 'Saved transit return data could not be restored. The console kept its safe seed and departure point; set a destination time and begin a new sequence.';
} else if (rejectedTransitDraftRecord) {
  status.textContent = 'Saved destination draft could not be restored. The console kept its safe seed and departure point; confirm the destination time before beginning a new sequence.';
}
const transitTimeError = document.querySelector<HTMLElement>('#transit-time-error')!;
const transitDraftPersistenceWarning = ' Browser history could not save this draft for reload restoration; current-page controls remain available.';
function clearTransitTimeError() { transitTimeError.textContent = ''; transitTimeError.hidden = true; transitYears.removeAttribute('aria-invalid'); }
if (transitDraftState) {
  try {
    const restoredDate = yearsToDate(transitYears.value);
    if (departureLimit !== null && restoredDate > departureLimit) {
      throw new RangeError(`This timeline ends at ${dateYears(departureLimit)} years after the Big Bang.`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    transitTimeError.textContent = `Saved destination draft is invalid: ${message} Correct the destination time before transit.`;
    transitTimeError.hidden = false;
    transitYears.setAttribute('aria-invalid', 'true');
    status.textContent = 'Saved destination time is invalid. Correct the destination time before continuing.';
  }
}
function clearTransitSeedError() { transitSeedError.textContent = ''; transitSeedError.hidden = true; transitSeedInput.removeAttribute('aria-invalid'); }
transitSeedInput.addEventListener('input', () => {
  syncTransitSeedDraft();
  if (transitPending) return;
  clearTransitSeedError();
  transitSeedStatus.textContent = '';
});
discardTransitSeed.addEventListener('click', () => {
  if (!canDiscardTransitSeedDraft()) return;
  transitSeedInput.value = appliedSeed;
  clearTransitSeedError();
  transitSeedStatus.textContent = 'Destination seed draft restored to the applied seed.';
  syncTransitSeedDraft();
});
transitSeedInput.addEventListener('keydown', event => {
  if (event.key !== 'Enter' || event.isComposing || event.repeat || transitPending || applyTransitSeed.disabled) return;
  event.preventDefault();
  applyTransitSeed.click();
});
applyTransitSeed.addEventListener('click', () => {
  if (transitPending) return;
  const candidate = normalizeUniverseSeed(transitSeedInput.value);
  if (!candidate) {
    transitSeedError.textContent = 'Enter a non-empty destination seed after Atlas seed cleanup.';
    transitSeedError.hidden = false;
    transitSeedInput.setAttribute('aria-invalid', 'true');
    transitSeedStatus.textContent = '';
    transitSeedInput.focus();
    return;
  }
  clearTransitSeedError();
  transitSeedInput.value = candidate;
  if (candidate === appliedSeed) {
    syncTransitSeedDraft();
    transitSeedStatus.textContent = transitYears.getAttribute('aria-invalid') === 'true'
      ? 'Destination seed is already applied. Destination time is still invalid; correct it before transit.'
      : 'Destination seed is already applied.';
    return;
  }
  appliedSeed = candidate;
  const draftSaved = persistTransitDraft();
  transitSeedValue.textContent = appliedSeed;
  sequence.reset();
  for (const button of leverButtons) button.classList.remove('pulled');
  syncNextLever();
  transitSeedStatus.textContent = draftSaved ? 'Destination seed applied to this console.'
    : `Destination seed applied to this console, but its draft could not be saved.${transitDraftPersistenceWarning}`;
  status.textContent = transitYears.getAttribute('aria-invalid') === 'true'
    ? 'Destination time is still invalid; correct it, then pull coordinates and set the lock again before transit.'
    : 'Pull coordinates and set the lock again before transit.';
  if (!draftSaved) status.textContent += transitDraftPersistenceWarning;
});
transitYears.addEventListener('input', () => {
  const draftSaved = persistTransitDraft();
  const wasInvalid = transitYears.getAttribute('aria-invalid') === 'true';
  clearTransitTimeError();
  syncCheckpointSelection();
  if (!transitPending && (sequence.expected === 'lock' || sequence.expected === 'dematerialize')) {
    sequence.reset();
    for (const button of leverButtons) button.classList.remove('pulled');
    status.textContent = wasInvalid
      ? 'Destination time changed; validation feedback cleared. Pull coordinates and set the lock again before transit.'
      : 'Destination time changed. Pull coordinates and set the lock again before transit.';
  } else if (wasInvalid) status.textContent = 'Destination time changed. Pull coordinates, set the lock, then pull transit to revalidate.';
  if (!draftSaved) status.textContent += transitDraftPersistenceWarning;
  syncNextLever();
});
const leverButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-lever]'));
let departedForTransit = false, interruptedTransit = false, transitAttemptGeneration = 0;
type TransitAttempt = { generation: number; navigationStarted: boolean; settleWait?: () => void };
let activeTransitAttempt: TransitAttempt | undefined;
function waitForTransitSearch(attempt: TransitAttempt) {
  return new Promise<void>(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined, settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      if (attempt.settleWait === settle) attempt.settleWait = undefined;
      resolve();
    };
    attempt.settleWait = settle;
    timer = setTimeout(settle, 0);
  });
}
function syncNextLever() {
  for (const button of leverButtons) {
    if (!transitPending && button.dataset.lever === sequence.expected) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
  }
  syncEraNavigation();
}
syncNextLever();
restartLeverSequence.addEventListener('click', () => {
  if (transitPending || sequence.expected === 'coordinates') return;
  sequence.reset();
  for (const button of leverButtons) button.classList.remove('pulled');
  syncNextLever();
  status.textContent = transitYears.getAttribute('aria-invalid') === 'true'
    ? 'Lever sequence restarted. Destination time is still invalid; correct it, then pull coordinates and set the lock again before transit.'
    : 'Lever sequence restarted. Pull coordinates and set the lock again before transit.';
});
function selectCheckpoint(checkpoint: EraCheckpoint) {
  if (transitPending) return;
  if (departureLimit !== null && checkpoint.tNs > departureLimit) { syncCheckpointSelection(); return; }
  transitYears.value = dateYears(checkpoint.tNs);
  const draftSaved = persistTransitDraft();
  clearTransitTimeError();syncCheckpointSelection();sequence.reset();
  syncNextLever();
  for (const button of leverButtons) button.classList.remove('pulled');
  status.textContent = `${checkpoint.label} selected. Pull coordinates and set the lock before transit.${draftSaved ? '' : transitDraftPersistenceWarning}`;
}
for (const [button, checkpoint] of [[scenarioTransitionButton, scenarioCheckpoints[0]], [scenarioEndButton, scenarioCheckpoints[1]]] as const) {
  button.addEventListener('click', () => { if (checkpoint) selectCheckpoint(checkpoint); });
}
eraCheckpointSelect.addEventListener('change', () => {
  if (transitPending) return;
  const checkpoint = ERA_CHECKPOINTS.find(item => item.id === eraCheckpointSelect.value);
  if (!checkpoint) { syncCheckpointSelection(); transitYears.focus(); return; }
  selectCheckpoint(checkpoint);
});
for (const [button, direction] of [[previousEraButton, 'previous'], [nextEraButton, 'next']] as const) {
  button.addEventListener('click', () => {
    if (transitPending) return;
    const checkpoint = adjacentCheckpoint(direction);
    if (checkpoint) selectCheckpoint(checkpoint);
    else syncEraNavigation();
  });
}
useDepartureTime.addEventListener('click', () => {
  if (transitPending) return;
  transitYears.value = dateYears(departureTime);
  const draftSaved = persistTransitDraft();
  clearTransitTimeError();
  syncCheckpointSelection();
  sequence.reset();
  syncNextLever();
  for (const button of leverButtons) button.classList.remove('pulled');
  status.textContent = `Departure time restored. Pull coordinates and set the lock again before transit.${draftSaved ? '' : transitDraftPersistenceWarning}`;
});
openDepartureLocation.addEventListener('click', () => {
  if (!hasDepartureBody || transitPending) return;
  let selectedDate: bigint;
  try {
    selectedDate = yearsToDate(transitYears.value);
    if (departureLimit !== null && selectedDate > departureLimit) {
      throw new RangeError(`This timeline ends at ${dateYears(departureLimit)} years after the Big Bang.`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    transitTimeError.textContent = `Destination time is invalid: ${message}`;
    transitTimeError.hidden = false;
    transitYears.setAttribute('aria-invalid', 'true');
    status.textContent = `Destination time is invalid: ${message}`;
    syncEraNavigation();
    transitYears.focus();
    return;
  }
  clearTransitTimeError();
  const destination = new URL(origin.href);
  writeTimeToUrl(destination.searchParams, selectedDate);
  location.href = destination.href;
});
function restoreInterruptedTransitControls(message: string) {
  departedForTransit = false; interruptedTransit = false;
  transitAttemptGeneration++;
  activeTransitAttempt?.settleWait?.();
  activeTransitAttempt = undefined;
  transitPending = false;
  sequence.reset();
  syncNextLever();
  clearTransitTimeError();
  syncCheckpointSelection();
  for (const button of leverButtons) { button.disabled = false; button.classList.remove('pulled'); }
  transitYears.disabled = false;
  useDepartureTime.disabled = false;
  eraCheckpointSelect.disabled = false;
  status.textContent = message;
}
document.addEventListener('visibilitychange', () => {
  const attempt = activeTransitAttempt;
  if (!document.hidden || !transitPending || !attempt || attempt.navigationStarted) return;
  restoreInterruptedTransitControls('Transit was interrupted because the page was hidden. Pull coordinates and set the lock again to retry.');
});
window.addEventListener('pagehide', () => {
  const attempt = activeTransitAttempt;
  // Our own successful navigation also hides this page; it is not cancellation.
  if (!attempt || !transitPending || attempt.navigationStarted) return;
  transitAttemptGeneration++;
  activeTransitAttempt = undefined;
  interruptedTransit = true;
  attempt.settleWait?.();
});
window.addEventListener('pageshow', event => {
  if (!event.persisted || (!departedForTransit && !interruptedTransit)) { syncCheckpointSelection(); return; }
  const interrupted = interruptedTransit;
  restoreInterruptedTransitControls(interrupted
    ? 'Transit was interrupted before departure. Pull coordinates and set the lock again to retry.'
    : 'Returned from transit. Pull coordinates to begin a new sequence.');
});
for (const button of leverButtons) {
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  button.addEventListener('click', async () => {
    if (transitPending) return;
    const lever = button.dataset.lever as Lever;
    const expected = sequence.expected;
    let transitDateNs: bigint | undefined;
    if (lever === 'dematerialize' && expected === 'dematerialize') {
      try {
        transitDateNs = yearsToDate(transitYears.value);
        if (departureLimit !== null && transitDateNs > departureLimit) {
          throw new RangeError(`This timeline ends at ${dateYears(departureLimit)} years after the Big Bang.`);
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        transitTimeError.textContent = `Destination time is invalid: ${message}`;
        transitTimeError.hidden = false;
        transitYears.setAttribute('aria-invalid', 'true');
        status.textContent = `Destination time is invalid: ${message}`;
        syncNextLever();
        transitYears.focus();
        return;
      }
      clearTransitTimeError();
    }
    button.classList.add('pulled');
    if (releaseTimer !== undefined) clearTimeout(releaseTimer);
    releaseTimer = setTimeout(() => { button.classList.remove('pulled'); releaseTimer = undefined; }, 300);
    const completed = sequence.pull(lever);
    syncNextLever();
    if (!completed) {
      if (lever === expected) status.textContent = lever === 'coordinates' ? 'Coordinates set. Lock them next.' : 'Lock set. Pull the transit lever.';
      else status.textContent = lever === 'coordinates' ? 'Coordinates reset. Lock them next.' : 'Sequence interrupted. Start with coordinates.';
      return;
    }
    const attempt: TransitAttempt = { generation: ++transitAttemptGeneration, navigationStarted: false };
    const transitSeed = appliedSeed;
    activeTransitAttempt = attempt;
    const current = () => activeTransitAttempt === attempt && attempt.generation === transitAttemptGeneration;
    transitPending = true;
    syncNextLever();
    for (const leverButton of leverButtons) leverButton.disabled = true;
    transitYears.disabled = true;
    useDepartureTime.disabled = true;
    eraCheckpointSelect.disabled = true;
    status.textContent = 'Transit sequence complete. Searching the Atlas catalogue…';
    try {
      if (!current()) return;
      await waitForTransitSearch(attempt);
      if (!current()) return;
      const transitTrip = nextTripSeed(transitSeed);
      const dest = chooseDestination(transitSeed, 8, 8, transitTrip.selectionSeed);
      if (!current()) return;
      if (!dest) { status.textContent = 'No valid destination found within the bounded catalogue search.'; return; }
      if (transitDateNs === undefined) throw new Error('Transit date was not captured.');
      const destination = new URL(destinationHref(transitSeed, dest), location.href);
      writeTimeToUrl(destination.searchParams, transitDateNs);
      const fate = origin.searchParams.get('fate');
      if (fate === 'big-crunch' || fate === 'big-rip') destination.searchParams.set('fate', fate);
      const quality = origin.searchParams.get('quality');
      if (quality === 'high' || quality === 'floor' || quality === 'auto') destination.searchParams.set('quality', quality);
      for (const preference of ['detail', 'lighting', 'trees', 'horizon']) {
        if (origin.searchParams.get(preference) === '0') destination.searchParams.set(preference, '0');
      }
      if (!current()) return;
      saveTransitReturnQuery(transitSeed, transitDateNs, transitTrip.trip);
      attempt.navigationStarted = true;
      departedForTransit = true;
      try {
        location.href = destination.href;
        commitTripSeed(transitSeed, transitTrip.trip);
      }
      catch (error) { attempt.navigationStarted = false; if (current()) departedForTransit = false; throw error; }
    } catch (error) {
      if (current()) status.textContent = error instanceof RangeError && /trip counter exhausted for this seed/i.test(error.message)
        ? 'This destination seed has exhausted its trip counter. Apply a different destination seed to continue.'
        : 'Transit search failed. Start the sequence again to retry.';
    } finally {
      attempt.settleWait?.();
      if (current() && !attempt.navigationStarted) {
        activeTransitAttempt = undefined;
        transitPending = false;
        syncNextLever();
        for (const leverButton of leverButtons) leverButton.disabled = false;
        transitYears.disabled = false;
        useDepartureTime.disabled = false;
        eraCheckpointSelect.disabled = false;
      }
    }
  });
}
