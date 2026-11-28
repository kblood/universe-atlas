import { addShipModule, addVerticalConnector, createDockedCraftBlueprint, dockCraft, generateCompactCraftDesign, generateCustomDesign, generateFreighterDesign, launchCraft, nextDockedCraftId, parseShipDesign, removeShipModule, removeVerticalConnector, resizeShipHull, serializeShipDesign, shipHangarBerthMetrics, shipHangarHeightLimitM, shipHangarCraftUsableWidthM, SHIP_MODULE_SIZES, type DockedCraftBlueprint, type DockedCraftStyle, type ShipDesign, type ShipModuleKind } from './ship-lab/design.ts';
import { advanceShipApproach, createShipApproachState, shipApproachLandingCheck, type ShipApproachControls } from './ship-lab/approach.ts';
import { ShipApproachScene } from './ship-lab/approach-scene.ts';
import { dockedCraftToWalkableDesign, shipDesignToWalkableLayout } from './spaceship-lab/blueprint.ts';

const el = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T;
const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const template = el<HTMLSelectElement>('template'), seedInput = el<HTMLInputElement>('seed'), nameInput = el<HTMLInputElement>('ship-name');
const plan = el<SVGSVGElement>('ship-plan'), moduleKind = el<HTMLSelectElement>('module-kind'), moduleStatus = el('module-status');
const moduleWidthInput = el<HTMLInputElement>('module-width'), moduleLengthInput = el<HTMLInputElement>('module-length');
const deckSelect = el<HTMLSelectElement>('deck-select'), deckLabel = el('deck-label');
const connectorDeckSelect = el<HTMLSelectElement>('connector-deck-pair');
const connectorLowerSelect = el<HTMLSelectElement>('connector-lower-module'), connectorUpperSelect = el<HTMLSelectElement>('connector-upper-module');
const hangarTargetSelect = el<HTMLSelectElement>('hangar-target');
const craftWidthInput = el<HTMLInputElement>('craft-width'), craftLengthInput = el<HTMLInputElement>('craft-length');
const craftHeightInput = el<HTMLInputElement>('craft-height'), craftBlueprintFile = el<HTMLInputElement>('craft-blueprint-file');
const expandedInteriorInput = el<HTMLInputElement>('craft-expanded-interior');
const craftStyleSelect = el<HTMLSelectElement>('craft-style'), craftCustomControls = el<HTMLElement>('craft-custom-controls');
const customHullControls = el<HTMLElement>('custom-hull-controls');
const hullWidthInput = el<HTMLInputElement>('hull-width'), hullLengthInput = el<HTMLInputElement>('hull-length');
const landingSceneHost = el<HTMLDivElement>('landing-scene-host');
let design: ShipDesign = generateFreighterDesign(seedInput.value), selectedId: string | null = null, placing: { kind: ShipModuleKind; widthM: number; lengthM: number } | null = null, craftSequence = 0, activeDeck = 0, visibleDeckCount = 1;
let pendingCraftBlueprint: DockedCraftBlueprint | undefined, craftBlueprintRequest = 0, designImportRequest = 0;
let approach = createShipApproachState({ rangeM: 24 }), approachScene: ShipApproachScene | null = null, approachSceneSignature = '';

function message(text: string) { moduleStatus.textContent = text; }
const shipBlueprintKey = 'universe-atlas-ship-lab-blueprint-v1';
const carrierReturnKey = 'universe-atlas-ship-lab-carrier-return-v1';
if (new URLSearchParams(location.search).get('restoreCarrier') === '1') {
  try {
    const serialized = sessionStorage.getItem(carrierReturnKey);
    if (!serialized) throw new Error('The saved freighter design is missing or expired.');
    const restored = parseShipDesign(JSON.parse(serialized));
    sessionStorage.removeItem(carrierReturnKey);
    design = restored; template.value = restored.template; seedInput.value = restored.seed; nameInput.value = restored.name;
    activeDeck = 0; visibleDeckCount = Math.max(1, ...restored.modules.map(item => item.deck + 1));
    message(`Restored ${restored.name} after boarding a docked craft.`);
  } catch (error) {
    try { sessionStorage.removeItem(carrierReturnKey); } catch { /* Storage can be unavailable in restricted contexts. */ }
    message(`Freighter design could not be restored: ${error instanceof Error ? error.message : String(error)}`);
  }
}
function syncHullControls() {
  hullWidthInput.value = String(design.hullWidthM); hullLengthInput.value = String(design.hullLengthM);
  hullWidthInput.min = String(Math.max(...design.modules.map(item => item.x + item.widthM)));
  hullLengthInput.min = String(Math.max(...design.modules.map(item => item.z + item.lengthM)));
  customHullControls.hidden = template.value === 'freighter' || design.template !== 'custom';
}
function syncDeckControls() {
  const highestDesignedDeck = Math.max(0, ...design.modules.map(item => item.deck));
  visibleDeckCount = Math.max(visibleDeckCount, highestDesignedDeck + 1);
  deckSelect.replaceChildren(...Array.from({ length: visibleDeckCount }, (_, deck) => new Option(`Deck ${String(deck + 1).padStart(2, '0')}`, String(deck))));
  activeDeck = Math.min(activeDeck, visibleDeckCount - 1); deckSelect.value = String(activeDeck);
  deckLabel.textContent = `Deck ${String(activeDeck + 1).padStart(2, '0')} / compartment plan`;
  syncVerticalConnectorControls();
}
function syncVerticalConnectorControls() {
  const pairs = Array.from({ length: Math.max(0, visibleDeckCount - 1) }, (_, lowerDeck) => lowerDeck)
    .filter(lowerDeck => design.modules.some(item => item.deck === lowerDeck)
      && design.modules.some(item => item.deck === lowerDeck + 1));
  const previousDeck = Number(connectorDeckSelect.value);
  connectorDeckSelect.replaceChildren(...(pairs.length
    ? pairs.map(lowerDeck => new Option(`Deck ${String(lowerDeck + 1).padStart(2, '0')} ↕ ${String(lowerDeck + 2).padStart(2, '0')}`, String(lowerDeck)))
    : [new Option('No populated adjacent decks', '')]));
  connectorDeckSelect.disabled = !pairs.length;
  const lowerDeck = pairs.includes(previousDeck) ? previousDeck : pairs[0];
  if (lowerDeck === undefined) {
    connectorLowerSelect.replaceChildren(new Option('No lower-deck compartments', ''));
    connectorUpperSelect.replaceChildren(new Option('No upper-deck compartments', ''));
    connectorLowerSelect.disabled = true; connectorUpperSelect.disabled = true;
    el<HTMLButtonElement>('add-vertical-connector').disabled = true;
    el('vertical-connector-status').textContent = 'Add connected compartments to two adjacent decks before creating a shaft.';
    return;
  }
  connectorDeckSelect.value = String(lowerDeck);
  const fillModules = (select: HTMLSelectElement, deck: number, placeholder: string) => {
    const modules = design.modules.filter(item => item.deck === deck).sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const previous = select.value;
    select.replaceChildren(...(modules.length
      ? modules.map(item => new Option(`${item.id} · ${item.kind.replace('-', ' ')} · ${item.widthM} × ${item.lengthM} m`, item.id))
      : [new Option(placeholder, '')]));
    select.disabled = !modules.length;
    if (modules.some(item => item.id === previous)) select.value = previous;
  };
  fillModules(connectorLowerSelect, lowerDeck, 'No lower-deck compartments');
  fillModules(connectorUpperSelect, lowerDeck + 1, 'No upper-deck compartments');
  el<HTMLButtonElement>('add-vertical-connector').disabled = connectorLowerSelect.disabled || connectorUpperSelect.disabled;
  el('vertical-connector-status').textContent = 'The 2 m × 2 m footprint is placed in the shared overlap of both selected compartments. This blueprint connector is not walkable in SpaceshipLab yet.';
}
function resetApproach() { clearApproachInputs(); approach = createShipApproachState({ rangeM: 24 }); }
function currentCraftDraft(id: string): Parameters<typeof dockCraft>[1] {
  const number = (field: string) => Number(el<HTMLInputElement>(field).value);
  const style = craftStyleSelect.value as DockedCraftStyle;
  return { id, name: el<HTMLInputElement>('craft-name').value.trim() || 'Unnamed craft', bayModuleId: hangarTargetSelect.value, style,
    ...(style === 'custom' && pendingCraftBlueprint ? { blueprint: { ...pendingCraftBlueprint,
      ...(expandedInteriorInput.checked ? { interiorMode: 'expanded' as const } : { interiorMode: undefined }) } } : {}),
    ...(style === 'custom' ? { customization: {
      hullShape: el<HTMLSelectElement>('craft-hull-shape').value as 'fuselage' | 'delta' | 'capsule',
      wing: el<HTMLSelectElement>('craft-wing').value as 'none' | 'straight' | 'swept',
      engineCount: number('craft-engines'), cargoPodCount: number('craft-pods'),
    } } : {}), widthM: number('craft-width'), lengthM: number('craft-length'), heightM: number('craft-height'), massT: number('craft-mass') };
}
function syncLandingScene(bay: ShipDesign['modules'][number] | undefined, slot: number | undefined) {
  if (!bay || slot === undefined) {
    approachScene?.dispose(); approachScene = null; approachSceneSignature = '';
    landingSceneHost.replaceChildren();
    el('landing-scene-status').textContent = 'Select or install a hangar with a free berth to rehearse a landing.';
    return;
  }
  const draft = currentCraftDraft('approach-preview');
  const craft = { widthM: draft.widthM, lengthM: draft.lengthM, heightM: draft.heightM,
    style: draft.style, ...(draft.customization ? { customization: draft.customization } : {}) };
  const signature = JSON.stringify([design, bay.id, slot, craft]);
  if (signature !== approachSceneSignature) {
    approachScene?.dispose(); approachScene = null; approachSceneSignature = '';
    try {
      approachScene = new ShipApproachScene(landingSceneHost, design, bay.id, slot, craft);
      approachSceneSignature = signature;
      el('landing-scene-status').textContent = `Live cutaway · ${bay.id} · berth ${slot + 1} · static carrier · local approach rehearsal.`;
    } catch (error) {
      el('landing-scene-status').textContent = `3D hangar preview unavailable: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  approachScene?.draw(approach);
}
function syncLandingControls() {
  const bay = design.modules.find(module => module.id === hangarTargetSelect.value && module.kind === 'hangar');
  const berth = bay ? shipHangarBerthMetrics(bay) : undefined;
  const occupied = bay ? new Set(design.dockedCraft.filter(craft => craft.bayModuleId === bay.id).map(craft => craft.slot)) : new Set<number>();
  const hasFreeBerth = !!berth && Array.from({ length: berth.slots }, (_, slot) => slot).some(slot => !occupied.has(slot));
  const selectedSlot = berth ? Array.from({ length: berth.slots }, (_, slot) => slot).find(slot => !occupied.has(slot)) : undefined;
  let craftRejection = '', previewLanding: ShipDesign['dockedCraft'][number] | undefined;
  if (bay && hasFreeBerth) {
    try {
      // dockCraft validates a new design; discarding it leaves the carrier and ID sequence unchanged.
      const preview = dockCraft(design, currentCraftDraft(nextDockedCraftId(design, craftSequence).id));
      previewLanding = preview.dockedCraft.at(-1);
    } catch (error) { craftRejection = error instanceof Error ? error.message : String(error); }
  }
  const targetHeadingDeg = previewLanding?.rotated ? -90 : 0;
  if (approach.targetHeadingDeg !== targetHeadingDeg) approach = { ...approach, targetHeadingDeg };
  const landingCheck = shipApproachLandingCheck(approach), ready = !!bay && hasFreeBerth && !craftRejection && landingCheck.canLand;
  el('approach-readout').textContent = `Range ${approach.rangeM.toFixed(1)} m · lateral ${approach.lateralM.toFixed(1)} m · forward ${approach.closingSpeedMps.toFixed(2)} m/s · lateral speed ${approach.lateralSpeedMps.toFixed(2)} m/s · heading ${approach.headingDeg.toFixed(1)}° / target ${targetHeadingDeg}°`;
  const guidance = el('approach-guidance');
  if (!bay) guidance.textContent = 'Install or select a hangar module before beginning an approach.';
  else if (!hasFreeBerth) guidance.textContent = 'The selected hangar has no free berths. Launch a parked craft or choose another hangar.';
  else if (craftRejection) guidance.textContent = `Landing held: ${craftRejection}. Selected berth accepts ${shipHangarCraftUsableWidthM(berth!)} × ${berth!.lengthM} m craft (90° rotation allowed), up to ${shipHangarHeightLimitM(design.deckHeightM).toFixed(2)} m high and 100 t.`;
  else if (ready) guidance.textContent = 'Landing envelope reached. The craft fits the selected berth limits and final orientation; you can commit the landing.';
  else guidance.textContent = `Landing held: ${landingCheck.reasons.join(' ')}`;
  const controlsEnabled = hasFreeBerth && approach.status !== 'landed';
  el<HTMLButtonElement>('dock-craft').disabled = !ready;
  for (const button of document.querySelectorAll<HTMLButtonElement>('[data-approach]')) button.disabled = !controlsEnabled;
  syncLandingScene(bay, selectedSlot);
}
function render() {
  const hasCarrierHangar = design.modules.some(module => module.kind === 'hangar');
  const maxCraftHeightM = hasCarrierHangar ? shipHangarHeightLimitM(design.deckHeightM) : 8;
  craftHeightInput.max = maxCraftHeightM.toFixed(2);
  if (hasCarrierHangar && Number(craftHeightInput.value) > maxCraftHeightM) craftHeightInput.value = maxCraftHeightM.toFixed(1);
  const width = design.hullWidthM, length = design.hullLengthM;
  plan.setAttribute('viewBox', `-2 -2 ${width + 4} ${length + 4}`);
  plan.setAttribute('aria-label', `${design.name}, deck ${activeDeck + 1} of ${visibleDeckCount}, ${width} metres wide by ${length} metres long`);
  const modules = design.modules.filter(item => item.deck === activeDeck).map(item => `<g class="module ${item.kind}${selectedId === item.id ? ' selected' : ''}" data-module-id="${escape(item.id)}" tabindex="0" role="button" aria-label="${escape(item.kind)} compartment, ${item.widthM} by ${item.lengthM} metres"><title>${escape(item.id)} · ${escape(item.kind)} · Deck ${item.deck + 1} · ${item.widthM} × ${item.lengthM} m</title><rect x="${item.x}" y="${item.z}" width="${item.widthM}" height="${item.lengthM}"/><text x="${item.x + item.widthM / 2}" y="${item.z + item.lengthM / 2 - .25}">${escape(item.kind.replace('-', ' '))}</text><text x="${item.x + item.widthM / 2}" y="${item.z + item.lengthM / 2 + 1.25}">${item.widthM} × ${item.lengthM} m</text></g>`).join('');
  const craft = design.dockedCraft.filter(item => design.modules.find(module => module.id === item.bayModuleId)?.deck === activeDeck).map(item => {
    const bay = design.modules.find(module => module.id === item.bayModuleId)!; const metrics = shipHangarBerthMetrics(bay);
    const craftWidth = item.rotated ? item.lengthM : item.widthM, craftLength = item.rotated ? item.widthM : item.lengthM, style = item.style ?? 'shuttle';
    const x = bay.x + item.slot * metrics.widthM + metrics.widthM / 2 - craftWidth / 2;
    const z = bay.z + (bay.lengthM - craftLength) / 2;
    return `<g class="craft ${style}"><title>${escape(item.name)} · ${style} · berth ${item.slot + 1}${item.rotated ? ' · rotated 90°' : ''}</title><rect x="${x}" y="${z}" width="${craftWidth}" height="${craftLength}"/><text x="${x + craftWidth / 2}" y="${z + craftLength / 2}">${escape(item.name)}</text></g>`;
  }).join('');
  const connectorMarkers = (design.verticalConnectors ?? []).filter(item => item.lowerDeck === activeDeck || item.upperDeck === activeDeck).map(item => {
    const direction = item.lowerDeck === activeDeck ? 'UP' : 'DOWN';
    return `<g class="connector"><title>${escape(item.id)} · ${direction} · aligned 2 × 2 m shaft · Deck ${item.lowerDeck + 1} to ${item.upperDeck + 1}</title><rect x="${item.x}" y="${item.z}" width="${item.widthM}" height="${item.lengthM}"/><text x="${item.x + 1}" y="${item.z + 1.25}">↕</text></g>`;
  }).join('');
  plan.innerHTML = `<defs><pattern id="grid" width="2" height="2" patternUnits="userSpaceOnUse"><path d="M 2 0 L 0 0 0 2" fill="none" stroke="#29414d" stroke-width=".08"/></pattern></defs><rect x="0" y="0" width="${width}" height="${length}" fill="#0a141d" stroke="#7795a7" stroke-width=".45"/><rect x="0" y="0" width="${width}" height="${length}" fill="url(#grid)"/>${modules}${connectorMarkers}${craft}<text x="${width / 2}" y="-${.7}" text-anchor="middle" fill="#a7bfcb" font-size="1.4">BOW / FORWARD</text><text x="${width / 2}" y="${length + 1.4}" text-anchor="middle" fill="#a7bfcb" font-size="1.4">STERN / ENGINEERING</text>`;
  el('plan-title').textContent = design.name;
  const bays = design.modules.filter(item => item.kind === 'hangar').length;
  const hullLabel = design.template === 'freighter' ? 'Freighter hull' : width <= 4 && length <= 18 ? 'Compact craft hull' : 'Custom hull';
  el('plan-summary').textContent = `${hullLabel} · ${width} × ${length} m · Deck ${activeDeck + 1} of ${visibleDeckCount} · ${design.modules.filter(item => item.deck === activeDeck).length} compartments here / ${design.modules.length} total · ${(design.verticalConnectors ?? []).length} vertical connector${(design.verticalConnectors ?? []).length === 1 ? '' : 's'} · ${bays} internal hangar${bays === 1 ? '' : 's'} · ${design.dockedCraft.length} craft aboard`;
  el('vertical-connectors').innerHTML = (design.verticalConnectors ?? []).length
    ? (design.verticalConnectors ?? []).map(item => `<div class="connector-row"><span><strong>${escape(item.id)}</strong><small>Deck ${item.lowerDeck + 1} ↕ ${item.upperDeck + 1} · ${escape(item.lowerModuleId)} / ${escape(item.upperModuleId)} · ${item.widthM} × ${item.lengthM} m at ${item.x}, ${item.z} m</small></span><button type="button" data-remove-connector="${escape(item.id)}" aria-label="Remove ${escape(item.id)}">Remove</button></div>`).join('')
    : '<p class="hint">No vertical shafts in this blueprint.</p>';
  const walkBlueprint = el<HTMLButtonElement>('walk-blueprint');
  const hasUpperDeck = design.modules.some(item => item.deck > 0);
  const bridgeOnDeckOne = design.modules.some(item => item.kind === 'bridge' && item.deck === 0);
  walkBlueprint.textContent = hasUpperDeck ? 'Inspect stacked systems in SpaceshipLab' : 'Walk and operate this ship in SpaceshipLab';
  walkBlueprint.disabled = !bridgeOnDeckOne;
  el<HTMLButtonElement>('remove-module').disabled = !selectedId || !design.modules.some(item => item.id === selectedId);
  const hangars = design.modules.filter(item => item.kind === 'hangar');
  const freeSlots = (bay: ShipDesign['modules'][number]) => {
    const metrics = shipHangarBerthMetrics(bay), occupied = new Set(design.dockedCraft.filter(craft => craft.bayModuleId === bay.id).map(craft => craft.slot));
    return Array.from({ length: metrics.slots }, (_, slot) => slot).filter(slot => !occupied.has(slot)).length;
  };
  const previousHangarId = hangarTargetSelect.value;
  const preferredHangarId = hangars.some(bay => bay.id === previousHangarId && freeSlots(bay) > 0)
    ? previousHangarId : hangars.find(bay => freeSlots(bay) > 0)?.id ?? hangars[0]?.id;
  hangarTargetSelect.replaceChildren(...(hangars.length
    ? hangars.map(bay => {
      const free = freeSlots(bay), option = new Option(`${bay.id} · Deck ${bay.deck + 1} · ${free} berth${free === 1 ? '' : 's'} open`, bay.id, false, preferredHangarId === bay.id);
      option.disabled = free === 0; return option;
    })
    : [new Option('No hangar installed', '')]));
  hangarTargetSelect.disabled = !hangars.length;
  el<HTMLButtonElement>('dock-craft').disabled = !hangars.some(bay => bay.id === hangarTargetSelect.value && freeSlots(bay) > 0);
  el('hangar-slots').innerHTML = hangars.length ? hangars.map(bay => {
    const metrics = shipHangarBerthMetrics(bay), docked = design.dockedCraft.filter(craft => craft.bayModuleId === bay.id);
    const rows = Array.from({ length: metrics.slots }, (_, slot) => {
      const craft = docked.find(item => item.slot === slot);
    return `<div class="slot-row"><span>Berth ${slot + 1}<small>${metrics.widthM} × ${metrics.lengthM} m · max ${shipHangarCraftUsableWidthM(metrics)} m craft width / 1 m aisles · max ${shipHangarHeightLimitM(design.deckHeightM).toFixed(2)} m high / 100 t</small></span>${craft ? `<span>${escape(craft.name)}<small>${craft.style ?? 'shuttle'} profile${craft.blueprint ? ' · authored interior' : ''}</small><button type="button" data-board="${escape(craft.id)}" aria-label="Board ${escape(craft.name)}">Board</button><button type="button" data-launch="${escape(craft.id)}" aria-label="Launch ${escape(craft.name)}">Launch</button></span>` : '<span class="tag">OPEN</span>'}</div>`;
    }).join('');
    return `<div class="hangar-card"><strong>${escape(bay.id)} · Deck ${bay.deck + 1} · ${bay.widthM} × ${bay.lengthM} m internal</strong>${rows}</div>`;
  }).join('') : '<p class="hint">No hangar module is installed. Place an internal hangar module on the connected deck plan to accept craft.</p>';
  syncLandingControls();
  const selected = design.modules.find(item => item.id === selectedId);
  el('selected-module').innerHTML = selected ? `<strong>${escape(selected.kind.replace('-', ' '))} · ${escape(selected.id)}</strong><span class="tag">Deck ${selected.deck + 1} · ${selected.widthM} × ${selected.lengthM} m · ${selected.x}, ${selected.z} m from bow/port origin</span>` : '<strong>No module selected</strong><span class="tag">Select a compartment in the deck plan.</span>';
}

function build() {
  const seed = seedInput.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60) || 'CUSTOM-01';
  seedInput.value = seed;
  design = template.value === 'freighter' ? generateFreighterDesign(seed)
    : template.value === 'small-craft' ? generateCompactCraftDesign(seed) : generateCustomDesign(seed);
  design.name = nameInput.value.trim() || (template.value === 'freighter' ? `Wayfarer · ${seed}` : `Custom ship · ${seed}`);
  nameInput.value = design.name; selectedId = null; placing = null; craftSequence = 0; activeDeck = 0; visibleDeckCount = 1; resetApproach();
  syncHullControls(); syncDeckControls(); message('Hull built. Select a module to inspect it, or place another connected compartment.'); render();
}

function syncCraftControls() {
  craftCustomControls.hidden = craftStyleSelect.value !== 'custom';
  craftStyleSelect.disabled = pendingCraftBlueprint !== undefined;
  craftWidthInput.disabled = pendingCraftBlueprint !== undefined && !expandedInteriorInput.checked;
  craftLengthInput.disabled = pendingCraftBlueprint !== undefined && !expandedInteriorInput.checked;
  el<HTMLButtonElement>('clear-craft-blueprint').disabled = pendingCraftBlueprint === undefined;
  el('craft-blueprint-status').textContent = pendingCraftBlueprint
    ? `Authored interior loaded: ${pendingCraftBlueprint.name} · ${pendingCraftBlueprint.modules.length} rooms · ${pendingCraftBlueprint.hullWidthM} × ${pendingCraftBlueprint.hullLengthM} m inside${expandedInteriorInput.checked ? ' an independent exterior envelope' : ''}. Clear it to return to a generated interior.`
    : 'Optional: import a custom one-deck Ship Lab blueprint to preserve its authored rooms when you board this craft.';
  syncLandingControls();
}

el<HTMLButtonElement>('use-current-design-as-craft').addEventListener('click', () => {
  try {
    const blueprint = createDockedCraftBlueprint(design, expandedInteriorInput.checked);
    const craftHeightM = Math.ceil((blueprint.deckHeightM + 0.3) * 10) / 10;
    pendingCraftBlueprint = blueprint;
    craftStyleSelect.value = 'custom';
    if (!expandedInteriorInput.checked) {
      craftWidthInput.value = String(blueprint.hullWidthM);
      craftLengthInput.value = String(blueprint.hullLengthM);
      craftHeightInput.value = craftHeightM.toFixed(1);
    }
    el<HTMLInputElement>('craft-name').value = blueprint.name;
    syncCraftControls();
    el('craft-blueprint-status').textContent = `Current custom plan selected as ${expandedInteriorInput.checked ? 'expanded' : 'physical'} craft interior: ${blueprint.name} · ${blueprint.hullWidthM} × ${blueprint.hullLengthM} m inside · ${blueprint.modules.length} rooms. Set the exterior berth dimensions, then land this craft.`;
  } catch (error) {
    el('craft-blueprint-status').textContent = `Current plan cannot be used as a carried craft interior: ${error instanceof Error ? error.message : String(error)}`;
  }
});

el('build-form').addEventListener('submit', event => { event.preventDefault(); build(); });
template.addEventListener('change', syncHullControls);
craftStyleSelect.addEventListener('change', syncCraftControls);
expandedInteriorInput.addEventListener('change', () => {
  if (pendingCraftBlueprint && !expandedInteriorInput.checked) {
    const canReturnToPhysical = pendingCraftBlueprint.hullWidthM <= 18 && pendingCraftBlueprint.hullLengthM <= 18
      && pendingCraftBlueprint.deckHeightM <= 7.7;
    if (canReturnToPhysical) {
      craftWidthInput.value = String(pendingCraftBlueprint.hullWidthM);
      craftLengthInput.value = String(pendingCraftBlueprint.hullLengthM);
      craftHeightInput.value = Math.min(8, Math.ceil((pendingCraftBlueprint.deckHeightM + 0.3) * 10) / 10).toFixed(1);
    } else {
      pendingCraftBlueprint = undefined;
      el('craft-blueprint-status').textContent = 'Expanded interior cleared because it cannot fit inside a physical hull. The selected exterior dimensions remain available.';
    }
  }
  syncCraftControls();
});
for (const id of ['craft-name', 'craft-width', 'craft-length', 'craft-height', 'craft-mass', 'craft-hull-shape', 'craft-wing', 'craft-engines', 'craft-pods']) {
  el(id).addEventListener('input', syncLandingControls);
  el(id).addEventListener('change', syncLandingControls);
}
craftBlueprintFile.addEventListener('change', async event => {
  const input = event.currentTarget as HTMLInputElement, file = input.files?.[0], request = ++craftBlueprintRequest;
  if (!file) return;
  if (file.size > 1024 * 1024) {
    if (request === craftBlueprintRequest) {
      el('craft-blueprint-status').textContent = 'Custom craft blueprint exceeds the 1 MiB import limit.';
      input.value = '';
    }
    return;
  }
  try {
    const blueprint = createDockedCraftBlueprint(JSON.parse(await file.text()), expandedInteriorInput.checked);
    if (request !== craftBlueprintRequest) return;
    if (!expandedInteriorInput.checked && blueprint.deckHeightM + 0.3 > shipHangarHeightLimitM(design.deckHeightM)) {
      throw new Error(`The authored interior exceeds this freighter's ${shipHangarHeightLimitM(design.deckHeightM).toFixed(2)} m craft height clearance`);
    }
    pendingCraftBlueprint = blueprint;
    craftStyleSelect.value = 'custom';
    if (!expandedInteriorInput.checked) {
      craftWidthInput.value = String(blueprint.hullWidthM);
      craftLengthInput.value = String(blueprint.hullLengthM);
      craftHeightInput.value = (Math.ceil((blueprint.deckHeightM + 0.3) * 10) / 10).toFixed(1);
    }
    el<HTMLInputElement>('craft-name').value = blueprint.name;
    syncCraftControls();
    el('craft-blueprint-status').textContent = `Imported ${expandedInteriorInput.checked ? 'expanded' : 'physical'} interior: ${blueprint.name} · ${blueprint.hullWidthM} × ${blueprint.hullLengthM} m inside. ${expandedInteriorInput.checked ? 'Set a separate exterior craft envelope that fits the freighter berth.' : 'Exterior envelope follows the interior dimensions.'}`;
  } catch (error) {
    if (request === craftBlueprintRequest) el('craft-blueprint-status').textContent = `Custom craft blueprint was not applied: ${error instanceof Error ? error.message : String(error)} The current craft settings remain available.`;
  } finally { if (request === craftBlueprintRequest) input.value = ''; }
});
el<HTMLButtonElement>('clear-craft-blueprint').addEventListener('click', () => {
  craftBlueprintRequest++;
  pendingCraftBlueprint = undefined;
  syncCraftControls();
});
deckSelect.addEventListener('change', () => { activeDeck = Number(deckSelect.value); selectedId = null; placing = null; syncDeckControls(); render(); message(`Showing deck ${activeDeck + 1}.`); });
connectorDeckSelect.addEventListener('change', syncVerticalConnectorControls);
el<HTMLButtonElement>('add-vertical-connector').addEventListener('click', () => {
  try {
    design = addVerticalConnector(design, connectorLowerSelect.value, connectorUpperSelect.value);
    syncVerticalConnectorControls(); render();
    el('vertical-connector-status').textContent = 'Aligned 2 m × 2 m connector footprint added to both adjacent deck plans. SpaceshipLab can inspect stacked systems, but this shaft remains blueprint-only until it has linked bulkheads, crew movement and atmosphere/fire transfer.';
  } catch (error) {
    el('vertical-connector-status').textContent = error instanceof Error ? error.message : String(error);
  }
});
el('vertical-connectors').addEventListener('click', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-remove-connector]') : null;
  if (!button) return;
  try {
    design = removeVerticalConnector(design, button.dataset.removeConnector!);
    syncVerticalConnectorControls(); render();
    el('vertical-connector-status').textContent = 'Vertical connector removed from the blueprint.';
  } catch (error) {
    el('vertical-connector-status').textContent = error instanceof Error ? error.message : String(error);
  }
});
el<HTMLButtonElement>('add-deck').addEventListener('click', () => {
  if (visibleDeckCount >= 8) { message('A ship blueprint supports at most 8 decks.'); return; }
  activeDeck = visibleDeckCount++; selectedId = null; placing = null; syncDeckControls(); render();
  message(`Deck ${activeDeck + 1} added to the editor. Place a room to include it in the blueprint, then connect every populated deck to the crew start deck with vertical shafts to enable multi-deck walking.`);
});
moduleKind.addEventListener('change', () => {
  const size = SHIP_MODULE_SIZES[moduleKind.value as ShipModuleKind];
  moduleWidthInput.value = String(size.widthM); moduleLengthInput.value = String(size.lengthM);
});
nameInput.addEventListener('input', () => { design.name = nameInput.value.slice(0, 80); render(); });
el<HTMLButtonElement>('apply-hull-size').addEventListener('click', () => {
  try {
    design = resizeShipHull(design, Number(hullWidthInput.value), Number(hullLengthInput.value));
    el('hull-size-status').textContent = `Custom hull envelope set to ${design.hullWidthM} × ${design.hullLengthM} m.`;
    syncHullControls(); render();
  } catch (error) {
    el('hull-size-status').textContent = error instanceof Error ? error.message : String(error);
  }
});
el<HTMLButtonElement>('place-module').addEventListener('click', event => {
  event.preventDefault();
  const kind = moduleKind.value as ShipModuleKind, widthM = Number(moduleWidthInput.value), lengthM = Number(moduleLengthInput.value);
  if (!Number.isSafeInteger(widthM) || widthM < 2 || widthM > 200 || widthM % 2 !== 0
    || !Number.isSafeInteger(lengthM) || lengthM < 2 || lengthM > 240 || lengthM % 2 !== 0) {
    placing = null; message('Room width must be an even whole number from 2 to 200 m; length must be even from 2 to 240 m.'); return;
  }
  placing = { kind, widthM, lengthM };
  const deckModules = design.modules.filter(item => item.deck === activeDeck);
  message(deckModules.length
    ? `Click the plan beside an existing module to place ${kind.replace('-', ' ')} on deck ${activeDeck + 1} (${widthM} × ${lengthM} m).`
    : `Click the plan to place the first ${kind.replace('-', ' ')} on deck ${activeDeck + 1} (${widthM} × ${lengthM} m).`);
});
el<HTMLButtonElement>('remove-module').addEventListener('click', () => {
  if (!selectedId) return;
  try { design = removeShipModule(design, selectedId); selectedId = null; message('Module removed.'); syncHullControls(); syncDeckControls(); render(); }
  catch (error) { message(error instanceof Error ? error.message : String(error)); }
});
plan.addEventListener('click', event => {
  const target = event.target instanceof Element ? event.target.closest<SVGGElement>('[data-module-id]') : null;
  if (!placing) { selectedId = target?.dataset.moduleId ?? null; render(); return; }
  const transform = plan.getScreenCTM(); if (!transform) { message('The deck plan is not ready for module placement.'); return; }
  const point = plan.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
  const cursor = point.matrixTransform(transform.inverse());
  const pending = placing, x = Math.floor((cursor.x - pending.widthM / 2) / 2) * 2, z = Math.floor((cursor.y - pending.lengthM / 2) / 2) * 2;
  const id = `${pending.kind}-${Math.max(1, ...design.modules.map(item => Number(item.id.match(/-(\d+)$/)?.[1] ?? 0))) + 1}`;
  try { design = addShipModule(design, { id, kind: pending.kind, deck: activeDeck, x, z, widthM: pending.widthM, lengthM: pending.lengthM }); selectedId = id; placing = null; message(`${id} placed and connected on deck ${activeDeck + 1}.`); syncHullControls(); syncDeckControls(); render(); }
  catch (error) { message(error instanceof Error ? error.message : String(error)); }
});
plan.addEventListener('keydown', event => {
  if (!(event instanceof KeyboardEvent) || !['Enter', ' '].includes(event.key)) return;
  const target = event.target instanceof Element ? event.target.closest<SVGGElement>('[data-module-id]') : null;
  if (!target || placing) return;
  event.preventDefault(); selectedId = target.dataset.moduleId ?? null; render();
});
const heldApproachInputs = new Map<string, Set<string>>();
function setApproachInput(action: string, source: string, active: boolean) {
  const sources = heldApproachInputs.get(action) ?? new Set<string>();
  if (active) sources.add(source); else sources.delete(source);
  if (sources.size) heldApproachInputs.set(action, sources); else heldApproachInputs.delete(action);
}
function clearApproachInputs() { heldApproachInputs.clear(); }
function currentApproachControls(): ShipApproachControls {
  const held = (action: string) => (heldApproachInputs.get(action)?.size ?? 0) > 0;
  return {
    throttle: Number(held('advance')) - Number(held('reverse')),
    strafe: Number(held('right')) - Number(held('left')),
    turn: Number(held('yaw-right')) - Number(held('yaw-left')),
    brake: held('brake'),
  };
}
const actionButtons = el('landing-approach');
actionButtons.addEventListener('pointerdown', event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-approach]') : null;
  if (!button || button.disabled) return;
  button.setPointerCapture(event.pointerId);
  setApproachInput(button.dataset.approach!, `pointer-${event.pointerId}`, true);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) actionButtons.addEventListener(type, event => {
  const pointer = event as PointerEvent;
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-approach]') : null;
  if (button?.dataset.approach) setApproachInput(button.dataset.approach, `pointer-${pointer.pointerId}`, false);
});
actionButtons.addEventListener('click', event => {
  // Keyboard activation of each button gives a brief pulse. Pointer users hold
  // the button; this avoids turning a pointerdown/keyup pair into two inputs.
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-approach]') : null;
  if (!button || button.disabled || event.detail !== 0) return;
  setApproachInput(button.dataset.approach!, 'keyboard-pulse', true);
  approach = advanceShipApproach(approach, currentApproachControls(), 0.2);
  setApproachInput(button.dataset.approach!, 'keyboard-pulse', false);
  syncLandingControls();
});
const approachKeys: Readonly<Record<string, string>> = Object.freeze({ w: 'advance', s: 'reverse', x: 'brake', a: 'left', d: 'right', q: 'yaw-left', e: 'yaw-right' });
window.addEventListener('keydown', event => {
  const action = approachKeys[event.key.toLowerCase()], target = event.target;
  if (!action || target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName))) return;
  event.preventDefault();
  setApproachInput(action, `key-${event.key.toLowerCase()}`, true);
});
window.addEventListener('keyup', event => {
  const action = approachKeys[event.key.toLowerCase()];
  if (action) setApproachInput(action, `key-${event.key.toLowerCase()}`, false);
});
window.addEventListener('blur', clearApproachInputs);
document.addEventListener('visibilitychange', () => { if (document.hidden) clearApproachInputs(); });
let lastApproachUiUpdate = 0, previousApproachFrame = performance.now();
function updateApproachFrame(now: number) {
  const elapsed = Math.min(0.25, Math.max(0, (now - previousApproachFrame) / 1000));
  previousApproachFrame = now;
  approach = advanceShipApproach(approach, currentApproachControls(), elapsed);
  approachScene?.draw(approach);
  if (now - lastApproachUiUpdate >= 100) { syncLandingControls(); lastApproachUiUpdate = now; }
  requestAnimationFrame(updateApproachFrame);
}
requestAnimationFrame(updateApproachFrame);
el<HTMLButtonElement>('approach-camera-mode').addEventListener('click', event => {
  const button = event.currentTarget as HTMLButtonElement, chase = button.dataset.mode !== 'chase';
  button.dataset.mode = chase ? 'chase' : 'overview';
  button.textContent = chase ? 'Switch to overview camera' : 'Switch to chase camera';
  approachScene?.setCameraMode(chase ? 'chase' : 'overview');
});
hangarTargetSelect.addEventListener('change', () => { resetApproach(); syncLandingControls(); });
el<HTMLButtonElement>('dock-craft').addEventListener('click', () => {
  syncLandingControls();
  if (el<HTMLButtonElement>('dock-craft').disabled) return;
  try {
    const identity = nextDockedCraftId(design, craftSequence), craft = currentCraftDraft(identity.id);
    design = dockCraft(design, craft);
    craftSequence = identity.sequence;
    const landed = design.dockedCraft.at(-1)!, landedBay = design.modules.find(module => module.id === landed.bayModuleId)!;
    el('file-status').textContent = `${craft.name} landed in ${landed.bayModuleId} on deck ${landedBay.deck + 1}, berth ${landed.slot + 1}${landed.blueprint ? ' with its authored interior preserved' : ''}.`;
    resetApproach(); render();
  } catch (error) { el('file-status').textContent = error instanceof Error ? error.message : String(error); }
});
el('hangar-slots').addEventListener('click', event => {
  const board = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-board]') : null;
  if (board) {
    try {
      const interior = dockedCraftToWalkableDesign(design, board.dataset.board!);
      const carrierPayload = serializeShipDesign(design), payload = serializeShipDesign(interior);
      if (new TextEncoder().encode(carrierPayload).byteLength > 64 * 1024 || new TextEncoder().encode(payload).byteLength > 64 * 1024) {
        throw new Error('Craft boarding handoff exceeds the 64 KiB limit.');
      }
      sessionStorage.setItem(carrierReturnKey, carrierPayload);
      sessionStorage.setItem(shipBlueprintKey, payload);
      location.assign('./spaceship-lab.html?shipBlueprint=1&returnToShipLab=1');
    } catch (error) {
      el('file-status').textContent = `Could not board this craft: ${error instanceof Error ? error.message : String(error)} The freighter design remains unchanged.`;
    }
    return;
  }
  const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('[data-launch]') : null;
  if (!target) return;
  try { design = launchCraft(design, target.dataset.launch!); el('file-status').textContent = 'Craft launched; its hangar berth is available.'; render(); }
  catch (error) { el('file-status').textContent = error instanceof Error ? error.message : String(error); }
});
el<HTMLButtonElement>('walk-blueprint').addEventListener('click', () => {
  try {
    shipDesignToWalkableLayout(design);
    const payload = serializeShipDesign(design);
    if (new TextEncoder().encode(payload).byteLength > 64 * 1024) throw new Error('Blueprint exceeds the 64 KiB walk-through handoff limit.');
    sessionStorage.setItem(shipBlueprintKey, payload);
    location.assign('./spaceship-lab.html?shipBlueprint=1');
  } catch (error) {
    el('file-status').textContent = `Could not open this blueprint in SpaceshipLab: ${error instanceof Error ? error.message : String(error)} The current design remains unchanged.`;
  }
});
el<HTMLButtonElement>('export-design').addEventListener('click', () => {
  try {
    const blob = new Blob([serializeShipDesign(design)], { type: 'application/json' }), url = URL.createObjectURL(blob), anchor = document.createElement('a');
    anchor.href = url; anchor.download = `ship-blueprint-${design.seed.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48)}.json`; anchor.hidden = true; document.body.append(anchor);
    try { anchor.click(); el('file-status').textContent = 'Blueprint download requested. The browser has not confirmed where it was saved.'; } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 0); }
  } catch (error) { el('file-status').textContent = error instanceof Error ? error.message : String(error); }
});
el<HTMLInputElement>('import-design').addEventListener('change', async event => {
  const input = event.currentTarget as HTMLInputElement, file = input.files?.[0]; if (!file) return;
  const request = ++designImportRequest;
  if (file.size > 1024 * 1024) { el('file-status').textContent = 'Blueprint file exceeds the 1 MiB import limit. The current design remains unchanged.'; input.value = ''; return; }
  try {
    const serialized = await file.text();
    if (request !== designImportRequest) return;
    const parsed = parseShipDesign(JSON.parse(serialized)); design = parsed; template.value = parsed.template; seedInput.value = parsed.seed; nameInput.value = parsed.name;
    selectedId = null; placing = null; activeDeck = 0; resetApproach(); visibleDeckCount = Math.max(1, ...parsed.modules.map(item => item.deck + 1)); syncHullControls(); syncDeckControls(); render(); el('file-status').textContent = `Loaded ${parsed.name}; module, per-deck connection, vertical-shaft and docking checks passed.`;
  } catch (error) {
    if (request === designImportRequest) el('file-status').textContent = error instanceof Error ? `Blueprint was not applied: ${error.message} The current design remains unchanged.` : 'Blueprint was not applied. The current design remains unchanged.';
  } finally { if (request === designImportRequest) input.value = ''; }
});

syncHullControls(); syncDeckControls(); render();
syncCraftControls();
window.addEventListener('pagehide', () => { clearApproachInputs(); approachScene?.dispose(); approachScene = null; });
