import { ERA_CHECKPOINTS } from '../src/cosmology.ts';
import { dateYears, NS } from '../src/world-time.ts';
import { writeTimeToUrl } from '../src/time-nav.ts';

// Use the same exact checkpoints and bookmark codec as the game.
const explorer = document.querySelector<HTMLElement>('#era-explorer')!;
const select = document.querySelector<HTMLSelectElement>('#era-select')!;
const slider = document.querySelector<HTMLInputElement>('#era-slider')!;
const title = document.querySelector<HTMLElement>('#era-title')!;
const age = document.querySelector<HTMLElement>('#era-age')!;
const description = document.querySelector<HTMLElement>('#era-description')!;
const visit = document.querySelector<HTMLAnchorElement>('#era-visit')!;
const replayStatus = document.querySelector<HTMLElement>('#era-replay-status')!;
const defaultIndex = ERA_CHECKPOINTS.findIndex(era => era.id === 'catalogue-epoch');
if (defaultIndex < 0) throw new Error('The catalogue epoch checkpoint is missing');
ERA_CHECKPOINTS.forEach(era => {
  const option = document.createElement('option');
  option.value = era.id;
  option.textContent = era.label;
  select.append(option);
});
slider.max = String(ERA_CHECKPOINTS.length - 1);
function show(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= ERA_CHECKPOINTS.length) {
    index = defaultIndex;
  }
  const era = ERA_CHECKPOINTS[index];
  select.value = era.id;
  slider.value = String(index);
  slider.setAttribute('aria-valuetext', era.label);
  title.textContent = era.label;
  age.textContent = era.tNs > 0n && era.tNs <= NS
    ? '1 second since the Big Bang'
    : `${dateYears(era.tNs)} years since the Big Bang`;
  description.textContent = era.representation;
  const params = new URLSearchParams();
  writeTimeToUrl(params, era.tNs);
  visit.href = `../?${params.toString()}`;
  const url = new URL(window.location.href);
  url.searchParams.set('era', era.id);
  try { window.history.replaceState(window.history.state, '', url); }
  catch { /* The selected era and visit link remain usable without URL persistence. */ }
}
function choose(index: number) {
  replayStatus.textContent = '';
  replayStatus.hidden = true;
  show(index);
}
select.addEventListener('change', () => choose(ERA_CHECKPOINTS.findIndex(era => era.id === select.value)));
slider.addEventListener('input', () => choose(Number(slider.value)));
// Capture supplied replay errors before show() normalizes the URL to one checkpoint.
const initialIds = new URL(window.location.href).searchParams.getAll('era');
const ambiguousReplay = initialIds.length > 1;
const initialIndex = ERA_CHECKPOINTS.findIndex(era => era.id === initialIds[0]);
const unknownReplay = initialIds.length === 1 && initialIndex < 0;
show(ambiguousReplay ? defaultIndex : initialIndex);
explorer.hidden = false;
if (ambiguousReplay) {
  replayStatus.hidden = false;
  replayStatus.textContent = 'This link contains multiple era values. Opened the Catalogue epoch; choose a checkpoint to continue.';
} else if (unknownReplay) {
  replayStatus.hidden = false;
  replayStatus.textContent = 'This link contains a blank, unknown or obsolete era value. Opened the Catalogue epoch; choose a checkpoint to continue.';
}
