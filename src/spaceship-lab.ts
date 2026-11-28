import { compartmentRoute, deckOriginY, generateShip, moveCrewWithCollision, roomAt } from './spaceship-lab/layout.ts';
import { canOccupyCrewPosition, supportsDeckTraversal, verticalHatchLanding } from './spaceship-lab/crew-collision.ts';
import { serializeDeckPlan } from './spaceship-lab/deck-plan.ts';
import { advanceCrewHealth, breathable, BREATHABLE_THRESHOLDS, canIgniteFire, cloneShipState, CO2_AMBIENT_PARTIAL_PRESSURE, createShipState, FIRE_IGNITION_THRESHOLDS, FIRE_MAINTENANCE_THRESHOLDS, FIRE_SPREAD_IGNITION_THRESHOLD, hasFireSupply, oxygenPercent, repairComponent, repairHull, SHIP_FIXED_STEP_SECONDS, stepShip, systemOutput } from './spaceship-lab/simulation.ts';
import { createShipView, ShipKitInstallationError, type ShipView } from './spaceship-lab/scene.ts';
import { containmentDrillDepressurized, containmentDrillObjectives, createContainmentDrill, type ContainmentDrill } from './spaceship-lab/drill.ts';
import { dockedCraftToWalkableDesign, shipDesignToWalkableLayout } from './spaceship-lab/blueprint.ts';
import { dockedCraftBoardingAccess, hangarBoardingSafety } from './spaceship-lab/boarding-access.ts';
import { serializeShipDesign } from './ship-lab/design.ts';

const FIRE_SUPPLY_REQUIREMENT_LABELS = [
  `O₂ partial pressure > ${(FIRE_MAINTENANCE_THRESHOLDS.oxygen * 101.3).toFixed(3)} kPa`,
  `total pressure > ${(FIRE_MAINTENANCE_THRESHOLDS.pressure * 101.3).toFixed(3)} kPa`,
] as const;
const FIRE_SUPPLY_THRESHOLDS_TEXT = `Existing-fire requirements: ${FIRE_SUPPLY_REQUIREMENT_LABELS.join('; ')}; combustible room material > 0. Checks use unrounded state; nearby meters are rounded.`;
const ATMOSPHERE_REQUIREMENT_LABELS = [
  `Total pressure > ${(BREATHABLE_THRESHOLDS.pressure * 101.3).toFixed(3)} kPa`,
  `O₂ partial pressure > ${(BREATHABLE_THRESHOLDS.oxygen * 101.3).toFixed(3)} kPa`,
  `CO₂ partial pressure < ${(BREATHABLE_THRESHOLDS.co2 * 760).toFixed(1)} mmHg (instantaneous simulator threshold)`,
] as const;

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const query = new URLSearchParams(location.search);
const CHECKPOINT_FORMAT = 'universe-atlas-spaceship-lab-checkpoint', CHECKPOINT_MAX_BYTES = 1024 * 1024;
const SHIP_BLUEPRINT_KEY = 'universe-atlas-ship-lab-blueprint-v1';
const CARRIER_VISIT_KEY = 'universe-atlas-spaceship-lab-carrier-visit-v1';
const CARRIER_VISIT_FORMAT = 'universe-atlas-spaceship-lab-carrier-visit', CARRIER_VISIT_MAX_BYTES = 3 * 1024 * 1024;
const CRAFT_STATES_KEY = 'universe-atlas-spaceship-lab-craft-states-v1';
const CRAFT_STATES_FORMAT = 'universe-atlas-spaceship-lab-craft-states', CRAFT_STATES_MAX_BYTES = 2 * 1024 * 1024, CRAFT_STATES_MAX_ENTRIES = 32;
type CraftStateRecord = { carrierBlueprint: string; craftId: string; layoutVersion: number; layoutSeed: string; liveCheckpoint: string; savedCheckpoint: string | null };
type CraftStates = { format: typeof CRAFT_STATES_FORMAT; version: 1; entries: CraftStateRecord[] };
type CarrierVisit = { format: typeof CARRIER_VISIT_FORMAT; version: 1; visitId: string; carrierBlueprint: string; craftId: string; liveCheckpoint: string; savedCheckpoint: string | null };
let carrierVisit: CarrierVisit | undefined;
let carrierVisitPayload: string | undefined;
let returningToCarrier = false;
let boardingNavigationPending = false;
let childSaveFailed = false;
if (query.get('returnToShipLab') === '1') {
  const back = document.querySelector<HTMLAnchorElement>('header a.back');
  if (back) { back.href = './ship-lab.html?restoreCarrier=1'; back.textContent = '← Return to freighter design'; }
}
function truncateSeed(value: string, maxCodeUnits: number) {
  const truncated = value.slice(0, maxCodeUnits);
  const last = truncated.charCodeAt(truncated.length - 1), next = value.charCodeAt(maxCodeUnits);
  return last >= 0xd800 && last <= 0xdbff && next >= 0xdc00 && next <= 0xdfff ? truncated.slice(0, -1) : truncated;
}
function canonicalizeSeed(value: string) {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, '')
    // Keep valid surrogate pairs; discard lone units before URL serialization.
    .replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, units => units.length === 2 ? units : '').trim();
  return truncateSeed(cleaned, 60).trim() || 'KESTREL-07';
}
const requestedSeed = canonicalizeSeed(query.get('seed') ?? '');
let importedBlueprint: ReturnType<typeof shipDesignToWalkableLayout> | undefined;
let blueprintLoadMessage = '';
if (query.get('boardDockedCraft') === '1' || query.get('returnToCarrier') === '1') {
  try {
    if (query.get('boardDockedCraft') === '1' && query.get('returnToCarrier') === '1') throw new Error('Choose either boarding or returning to the carrier.');
    const serialized = sessionStorage.getItem(CARRIER_VISIT_KEY);
    if (!serialized) throw new Error('Carrier visit is missing or expired.');
    if (new TextEncoder().encode(serialized).byteLength > CARRIER_VISIT_MAX_BYTES) throw new Error('Carrier visit exceeds the 3 MiB limit.');
    const value: unknown = JSON.parse(serialized);
    const fields = ['format', 'version', 'visitId', 'carrierBlueprint', 'craftId', 'liveCheckpoint', 'savedCheckpoint'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key))) throw new Error('Carrier visit has missing or unsupported fields.');
    const visit = value as CarrierVisit;
    if (visit.format !== CARRIER_VISIT_FORMAT || visit.version !== 1 || typeof visit.carrierBlueprint !== 'string' || typeof visit.craftId !== 'string' || typeof visit.liveCheckpoint !== 'string' || !(visit.savedCheckpoint === null || typeof visit.savedCheckpoint === 'string')) throw new Error('Carrier visit has unsupported field types or version.');
    if (typeof visit.visitId !== 'string' || !/^[0-9a-f]{32}$/.test(visit.visitId) || query.get('carrierVisit') !== visit.visitId) throw new Error('This boarding link belongs to an older carrier visit. Open the current freighter again.');
    if (new TextEncoder().encode(visit.carrierBlueprint).byteLength > 64 * 1024 || new TextEncoder().encode(visit.liveCheckpoint).byteLength > CHECKPOINT_MAX_BYTES || (visit.savedCheckpoint !== null && new TextEncoder().encode(visit.savedCheckpoint).byteLength > CHECKPOINT_MAX_BYTES)) throw new Error('Carrier blueprint or checkpoint exceeds its handoff limit.');
    const carrier = shipDesignToWalkableLayout(JSON.parse(visit.carrierBlueprint));
    const interior = dockedCraftToWalkableDesign(carrier.design, visit.craftId);
    const opening = query.get('returnToCarrier') === '1' ? carrier : shipDesignToWalkableLayout(interior);
    carrierVisit = visit;
    carrierVisitPayload = serialized;
    returningToCarrier = query.get('returnToCarrier') === '1';
    importedBlueprint = opening;
    if (!returningToCarrier) {
      const back = document.querySelector<HTMLAnchorElement>('header a.back');
      if (back) {
        // Returning must pass through confirmed child-state persistence. A copied
        // or middle-clicked link must not bypass that transaction.
        back.href = '#return-to-carrier'; back.textContent = '← Save craft and return to freighter';
        back.addEventListener('click', event => { event.preventDefault(); returnFromDockedCraft(); });
        back.addEventListener('auxclick', event => { if (event.button === 1) { event.preventDefault(); returnFromDockedCraft(); } });
      }
    }
  } catch (error) {
    blueprintLoadMessage = `Carrier visit could not be opened: ${error instanceof Error ? error.message : String(error)} Stored carrier state was retained; a generated ship was opened instead.`;
  }
} else if (query.get('shipBlueprint') === '1') {
  try {
    const serialized = sessionStorage.getItem(SHIP_BLUEPRINT_KEY);
    if (!serialized) throw new Error('The Ship Lab handoff is missing or expired. Return to Ship Lab and open the blueprint again.');
    sessionStorage.removeItem(SHIP_BLUEPRINT_KEY);
    if (new TextEncoder().encode(serialized).byteLength > 64 * 1024) throw new Error('Blueprint exceeds the 64 KiB walk-through handoff limit.');
    importedBlueprint = shipDesignToWalkableLayout(JSON.parse(serialized));
  } catch (error) {
    try { sessionStorage.removeItem(SHIP_BLUEPRINT_KEY); } catch { /* Storage can be unavailable in restricted contexts. */ }
    blueprintLoadMessage = `Ship blueprint could not be opened: ${error instanceof Error ? error.message : String(error)} A generated ship was opened instead.`;
  }
}
const layout = importedBlueprint?.layout ?? generateShip(requestedSeed);
const seed = importedBlueprint ? importedBlueprint.layout.seed : requestedSeed;
const deckCount = Math.max(1, ...layout.rooms.map(room => (room.deck ?? 0) + 1));
const walkingSupported = supportsDeckTraversal(layout);
const roomSpecsById = new Map<string, (typeof layout.rooms)[number]>();
for (const spec of layout.rooms) if (!roomSpecsById.has(spec.id)) roomSpecsById.set(spec.id, spec);
let state = createShipState(layout), selected = layout.crewSpawn.roomId, routeDestinationId: string | null = null, walking = false, paused = carrierVisit !== undefined || !walkingSupported, crewHealth = 100,hazardInspectionHold=false;
let avoidHazardousIntermediateRooms = false;
let containmentDrill: ContainmentDrill | undefined;
let copyLayoutGeneration = 0, noticeRevision = 0, pointerLockGeneration = 0;
let cancelLayoutCopy: (() => void) | undefined;
const player = { x: layout.crewSpawn.x, z: layout.crewSpawn.z, deck: layout.crewSpawn.deck ?? layout.rooms.find(room => room.id === layout.crewSpawn.roomId)?.deck ?? 0, yaw: Math.PI, pitch: 0 };
type ShipCheckpoint = { ship: ReturnType<typeof createShipState>; player: typeof player; crewHealth: number; selected: string };
let checkpoint: ShipCheckpoint | undefined;
let checkpointLoadGeneration = 0;
let checkpointReadPending = false;
function cancelCheckpointRead() {
  checkpointLoadGeneration++;
  if (checkpointReadPending) el('checkpoint-file-status').textContent = 'Checkpoint file load cancelled. The saved checkpoint is unchanged.';
  checkpointReadPending = false;
}
const keys = new Set<string>();
const buttonInputs = new Map<number, { pointers: Set<number>; codes: Set<string> }>([
  [-1, { pointers: new Set(), codes: new Set() }],
  [1, { pointers: new Set(), codes: new Set() }],
]);
function canOccupyPlayerPosition(x: number, z: number, doors = state.doors, occupancyLayout = layout, deck = player.deck) {
  return canOccupyCrewPosition(occupancyLayout, doors, x, z, deck);
}
function refreshTurn() {
  let buttonTurn = 0;
  for (const [direction, input] of buttonInputs) {
    if (input.pointers.size || input.codes.size) buttonTurn += direction;
  }
  state.turn = keys.has('ArrowLeft') || keys.has('ArrowRight')
    ? Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
    : buttonTurn;
}
function cancelKeyboardInput() { keys.clear(); refreshTurn(); }
function cancelAllInput() {
  for (const input of buttonInputs.values()) { input.pointers.clear(); input.codes.clear(); }
  cancelKeyboardInput();
}
let view: ShipView | undefined;
let previewState: 'ready' | 'lost' | 'recovering' = 'ready';
const notice = (text: string) => { noticeRevision++; el('notice').textContent = text; };
function previewStatus(text: string) {
  const status = el('renderer-status'); status.hidden = false; status.textContent = text;
}
function previewBlocked() { return previewState !== 'ready'; }
function syncCheckpointSummary() {
  if (!checkpoint) {
    el('checkpoint-summary').textContent = 'No saved checkpoint to inspect.';
    return;
  }
  let roomsWithFire = 0, roomsWithUnsafeAtmosphere = 0, roomsWithOpenVents = 0, roomsWithHullBreaches = 0;
  let damagedComponents = 0, roomsWithHullDamage = 0;
  for (const room of checkpoint.ship.rooms.values()) {
    if (room.fire > 0) roomsWithFire++;
    if (!breathable(room)) roomsWithUnsafeAtmosphere++;
    if (room.vent) roomsWithOpenVents++;
    if (room.breach) roomsWithHullBreaches++;
    if (room.componentHealth < 100) damagedComponents++;
    if (room.hull < 100) roomsWithHullDamage++;
  }
  let failedOpenBulkheads = 0, damagedBulkheads = 0;
  for (const door of checkpoint.ship.doors.values()) {
    if (door.health === 0) failedOpenBulkheads++;
    if (door.health < 100) damagedBulkheads++;
  }
  const savedCrewLocation = roomAt(layout, checkpoint.player.x, checkpoint.player.z)?.name ?? 'Outside known compartments';
  el('checkpoint-summary').textContent = `Saved elapsed time: ${checkpoint.ship.elapsed.toFixed(2)} s · Saved crew health: ${checkpoint.crewHealth.toFixed(1)}% · Saved selected compartment: ${roomSpecsById.get(checkpoint.selected)!.name} · Saved crew location: ${savedCrewLocation} · Saved rooms with fire: ${roomsWithFire} · Saved rooms with unsafe atmosphere: ${roomsWithUnsafeAtmosphere} · Saved rooms with open vents: ${roomsWithOpenVents} · Saved rooms with hull breaches: ${roomsWithHullBreaches} · Saved failed-open bulkheads: ${failedOpenBulkheads} · Saved damaged components: ${damagedComponents} · Saved rooms with hull damage: ${roomsWithHullDamage} · Saved damaged bulkheads: ${damagedBulkheads} · Saved life-support switch: ${checkpoint.ship.lifeSupportEnabled ? 'ON' : 'OFF'} · Saved throttle setting: ${Math.round(checkpoint.ship.throttle * 100)}% · Saved speed: ${checkpoint.ship.speed.toFixed(2)} m/s · Saved heading: ${String(Math.round(checkpoint.ship.heading * 180 / Math.PI) % 360).padStart(3, '0')}° · Saved accumulated distance: ${Math.round(checkpoint.ship.distance).toLocaleString()} m. Counts may overlap and describe saved checkpoint conditions; they are not a complete safety assessment.`;
}
function syncCheckpointControls() {
  const available = paused && !walking && !previewBlocked();
  const saveButton = el<HTMLButtonElement>('save-checkpoint'), saveDisabled = !available;
  if (saveButton.disabled !== saveDisabled) saveButton.disabled = saveDisabled;
  const restoreButton = el<HTMLButtonElement>('restore-checkpoint'), restoreDisabled = !available || !checkpoint;
  if (restoreButton.disabled !== restoreDisabled) restoreButton.disabled = restoreDisabled;
  const downloadButton = el<HTMLButtonElement>('download-checkpoint'), downloadDisabled = !checkpoint;
  if (downloadButton.disabled !== downloadDisabled) downloadButton.disabled = downloadDisabled;
  const clearButton = el<HTMLButtonElement>('clear-checkpoint'), clearDisabled = !checkpoint;
  if (clearButton.disabled !== clearDisabled) clearButton.disabled = clearDisabled;
  const help = el('checkpoint-help');
  const helpText = previewBlocked()
    ? 'Wait for the 3D view to recover before saving or restoring a checkpoint.'
    : walking
      ? 'Return to cutaway and pause to save or restore a checkpoint.'
      : !paused
        ? 'Pause in cutaway to save or restore a checkpoint.'
        : checkpoint
          ? 'Save replaces the checkpoint. Restore returns ship systems and crew to it, staying paused in cutaway.'
          : 'Save ship systems and crew in this tab. A saved checkpoint is required to restore.';
  if (help.textContent !== helpText) help.textContent = helpText;
}
function syncAdvanceSecond() {
  const disabled = !paused || walking || previewBlocked();
  for (const id of ['advance-step', 'advance-second']) {
    const button = el<HTMLButtonElement>(id);
    if (button.disabled !== disabled) button.disabled = disabled;
  }
  const help = el('advance-second-help');
  const helpText = previewBlocked()
    ? 'Wait for the 3D view to recover before advancing ship systems.'
    : walking
      ? 'Return to cutaway and pause the simulation to advance ship systems by 50 ms or one second.'
      : paused
        ? 'Advance ship systems by one 50 ms step or twenty steps (one second) and stay paused. Crew exposure does not advance in cutaway mode.'
        : 'Pause the simulation in cutaway mode to advance ship systems by 50 ms or one second.';
  if (help.textContent !== helpText) help.textContent = helpText;
  syncCheckpointControls();
}
el<HTMLInputElement>('seed').value = seed;
el('ship-name').textContent = importedBlueprint?.design.name ?? seed;
el('layout-summary').textContent = `METRES / Y-UP / ${deckCount} DECKS · ${layout.rooms.length} COMPARTMENTS · ${layout.doors.length} BULKHEADS · ${layout.dockedCraft?.length ?? 0} LANDED CRAFT${walkingSupported ? '' : ' · SYSTEMS CUTAWAY ONLY'}`;
el('layout-summary').dataset.dockedCraftCount = String(layout.dockedCraft?.length ?? 0);
el('layout-summary').dataset.deckCount = String(deckCount);
if (!walkingSupported) el<HTMLButtonElement>('pause').textContent = 'Resume simulation';
if (importedBlueprint) {
  el<HTMLButtonElement>('copy-layout-link').disabled = true;
  el('layout-link-help').textContent = 'This imported blueprint is available for this session only. Copying a seed link would generate a different ship; export a Ship Lab blueprint to keep this layout.';
}
try { view = createShipView(el('viewport'), layout); view.setWalking(false); }
catch (error) { const panel = el('render-error'); panel.hidden = false; panel.textContent = `The 3D view could not start: ${error instanceof Error ? error.message : String(error)}. Deck-plan controls and the systems simulation remain available.`; }
el<HTMLButtonElement>('walk').disabled = !walkingSupported || !view;
el('mode-help').textContent = walkingSupported
  ? 'Drag to orbit · Right-drag to pan · Scroll to zoom · Tab to scene: Arrows pan · Shift+Arrows orbit · PageUp/PageDown zoom · F walk aboard · Click a compartment to inspect'
  : 'Drag to orbit or select any deck-labeled compartment. Multi-deck walking needs a valid vertical-hatch path from the crew start deck to every populated deck. Open or failed-open hatches transfer atmosphere and fire.';
if (blueprintLoadMessage) notice(blueprintLoadMessage);
else if (importedBlueprint) {
  const craftCount = importedBlueprint.design.dockedCraft.length;
  const craftLabel = `${craftCount} docked craft model${craftCount === 1 ? '' : 's'}`;
  const boarded = query.get('returnToShipLab') === '1' || (carrierVisit !== undefined && !returningToCarrier);
  notice(boarded
    ? view ? `Boarding ${importedBlueprint.design.name}. Walk the small-craft compartments and operate its systems; ${carrierVisit ? 'return to the saved freighter walk-through' : 'return to the freighter design'} from the header.`
      : `Boarded ${importedBlueprint.design.name}, but the 3D preview is unavailable. Use the header link to return to the ${carrierVisit ? 'saved freighter walk-through' : 'freighter design'}.`
    : view
      ? walkingSupported
        ? `Loaded ${importedBlueprint.design.name} from Ship Lab. ${craftLabel} ${craftCount === 1 ? 'is' : 'are'} visible in the Vehicle hangar.`
        : `Loaded ${importedBlueprint.design.name} from Ship Lab across ${deckCount} decks. Walk mode needs connected vertical hatches between the crew start deck and every populated deck; select a deck-labeled compartment to inspect systems and operate hatch bulkheads.`
      : `Loaded ${importedBlueprint.design.name} from Ship Lab. ${craftCount} docked craft ${craftCount === 1 ? 'is' : 'are'} included, but the 3D preview is unavailable.`);
}

const boardingButtons = new Map<string, { button: HTMLButtonElement; help: HTMLElement }>();
const BOARDING_INTERACTION_RADIUS_M = 0.9;
if (importedBlueprint?.design.dockedCraft.length) {
  el('docked-craft-boarding').hidden = false;
  for (const craft of importedBlueprint.design.dockedCraft) {
    const button = document.createElement('button');
    button.type = 'button'; button.textContent = `Board ${craft.name}`;
    button.dataset.boardCraft = craft.id;
    const help = document.createElement('p'); help.className = 'hint'; help.id = `boarding-help-${boardingButtons.size}`;
    button.setAttribute('aria-describedby', `docked-craft-help ${help.id} docked-craft-status`);
    button.addEventListener('click', () => boardDockedCraft(craft.id));
    el('docked-craft-actions').append(button, help); boardingButtons.set(craft.id, { button, help });
  }
}
function boardingUnavailable(craftId: string): string | null {
  const craft = importedBlueprint?.design.dockedCraft.find(item => item.id === craftId);
  if (!craft) return 'This craft is not aboard the imported carrier.';
  if (boardingNavigationPending) return 'A boarding request is already opening.';
  if (document.hidden) return 'Return to the visible freighter before boarding.';
  if (!view || previewBlocked()) return 'Wait for a working 3D preview before boarding.';
  if (containmentDrill) return 'Reset systems to end the containment drill before boarding a craft.';
  if (crewHealth <= 0) return 'Recover the crew at the bridge before boarding.';
  const access = dockedCraftBoardingAccess(layout, craftId);
  if (!access || access.roomId !== craft.bayModuleId) return 'No validated boarding point is available for this craft.';
  const safety = hangarBoardingSafety(layout, state, access.roomId);
  if (safety) return safety;
  if (roomAt(layout, player.x, player.z, player.deck)?.id !== access.roomId) return 'Walk into this craft’s hangar before boarding.';
  const reachable = access.points.filter(point => canOccupyPlayerPosition(point.x, point.z));
  if (!reachable.length) return 'The marked boarding points are blocked; clear the hangar aisle before boarding.';
  if (Math.min(...reachable.map(point => Math.hypot(player.x - point.x, player.z - point.z))) > BOARDING_INTERACTION_RADIUS_M)
    return 'Walk to a cyan BOARD marker beside this craft before boarding.';
  return null;
}
function nearbyBoardingCraft() {
  if (!importedBlueprint || !walking || crewHealth <= 0) return undefined;
  return importedBlueprint.design.dockedCraft
    .filter(craft => boardingUnavailable(craft.id) === null)
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)[0];
}
function syncBoardingControls() {
  for (const [craftId, { button, help }] of boardingButtons) {
    const reason = boardingUnavailable(craftId);
    button.disabled = reason !== null;
    button.title = reason ?? 'Board this craft and retain the current freighter state for return.';
    const text = reason ?? 'Ready to board from the cyan marker beside this craft.';
    if (help.textContent !== text) help.textContent = text;
  }
}
function boardDockedCraft(craftId: string) {
  const status = el('docked-craft-status'), unavailable = boardingUnavailable(craftId);
  if (unavailable) { status.textContent = unavailable; return; }
  let previous: string | null = null, written = false;
  try {
    const carrierBlueprint = serializeShipDesign(importedBlueprint!.design);
    if (new TextEncoder().encode(carrierBlueprint).byteLength > 64 * 1024) throw new Error('Carrier blueprint exceeds the 64 KiB handoff limit.');
    // Validate the authored/generated interior before committing any return data.
    shipDesignToWalkableLayout(dockedCraftToWalkableDesign(importedBlueprint!.design, craftId));
    const craftStates = readCraftStates();
    if (craftStates.value.entries.length >= CRAFT_STATES_MAX_ENTRIES
      && !craftStates.value.entries.some(entry => entry.carrierBlueprint === carrierBlueprint && entry.craftId === craftId)) throw new Error('Craft-state storage is full (32 craft bindings); existing records were retained.');
    const live = { ship: cloneShipState(state), player: { ...player }, crewHealth, selected };
    live.ship.turn = 0; // Held controls do not survive a trip to another ship.
    const visitId = Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('');
    const visit: CarrierVisit = { format: CARRIER_VISIT_FORMAT, version: 1, visitId, carrierBlueprint, craftId,
      liveCheckpoint: encodeCheckpoint(live), savedCheckpoint: checkpoint ? encodeCheckpoint(checkpoint) : null };
    const serialized = JSON.stringify(visit);
    if (new TextEncoder().encode(serialized).byteLength > CARRIER_VISIT_MAX_BYTES) throw new Error('Carrier visit exceeds the 3 MiB handoff limit.');
    previous = sessionStorage.getItem(CARRIER_VISIT_KEY);
    sessionStorage.setItem(CARRIER_VISIT_KEY, serialized); written = true;
    if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== serialized) throw new Error('Carrier return data could not be confirmed.');
    location.assign(`./spaceship-lab.html?boardDockedCraft=1&carrierVisit=${visitId}`);
  } catch (error) {
    let recovery = '';
    if (written) {
      try {
        if (previous === null) sessionStorage.removeItem(CARRIER_VISIT_KEY);
        else sessionStorage.setItem(CARRIER_VISIT_KEY, previous);
      } catch { recovery = ' The earlier return handoff could not be restored; the current freighter is still open.'; }
    }
    status.textContent = `Could not board: ${error instanceof Error ? error.message : String(error)} Current systems, crew and saved checkpoint are retained.${recovery}`;
    return;
  }
  boardingNavigationPending = true;
  paused = true; cancelAllInput();
  el('pause').textContent = 'Resume simulation';
  status.textContent = 'Boarding requested. Freighter systems and crew are saved for a paused return.';
  syncBoardingControls();
}

const mapButtons = new Map<string, HTMLButtonElement>();
for (const room of layout.rooms) {
  const deck = room.deck ?? 0;
  const button = document.createElement('button'); button.type = 'button'; button.textContent = deckCount > 1 ? `D${String(deck + 1).padStart(2, '0')} · ${room.name}` : room.name;
  if (deckCount > 1) button.setAttribute('aria-label', `Deck ${deck + 1}: ${room.name}`);
  button.addEventListener('click', () => { selected = room.id; updateDoors(); updateUI(); });
  el('deck-map').append(button); mapButtons.set(room.id, button);
}
let doorRoom = '';
const doorControls = new Map<string, {button:HTMLButtonElement; damageButton:HTMLButtonElement; repairButton:HTMLButtonElement; telemetry:HTMLElement; destinationRoomId:string}>();
function updateDoors() {
  if (selected !== doorRoom) {
    const adjacent = layout.doors.filter(door => door.a === selected || door.b === selected);
    el('doors').replaceChildren(); doorControls.clear();
    for (const door of adjacent) {
      const line = document.createElement('div'); line.className = 'door-row';
      const sourceRoomId = selected;
      const doorId = door.id;
      const destinationRoomId = door.a === selected ? door.b : door.a;
      const destinationName = roomSpecsById.get(destinationRoomId)!.name;
      const sourceName = roomSpecsById.get(selected)!.name;
      const label = document.createElement('span'); label.textContent = destinationName;
      const telemetry = document.createElement('small'); telemetry.className = 'door-telemetry'; label.append(telemetry);
      const actions = document.createElement('div'); actions.className = 'door-actions';
      const button = document.createElement('button'); button.type = 'button'; button.dataset.destination = destinationName;
      button.addEventListener('click', () => toggleDoor(door.id));
      const damageButton = document.createElement('button'); damageButton.type = 'button'; damageButton.className = 'danger'; damageButton.textContent = 'Damage −35 pp';
      damageButton.setAttribute('aria-label', `Damage bulkhead between ${sourceName} and ${destinationName} (${door.id}) by 35 percentage points`);
      damageButton.addEventListener('click', () => damageDoor(door.id));
      const repairButton = document.createElement('button'); repairButton.type = 'button'; repairButton.textContent = 'Repair';
      repairButton.setAttribute('aria-label', `Repair bulkhead between ${sourceName} and ${destinationName} (${door.id}) to 100 percent integrity`);
      repairButton.addEventListener('click', () => repairDoor(door.id));
      const inspectButton = document.createElement('button'); inspectButton.type = 'button'; inspectButton.textContent = `Inspect ${destinationName}`;
      inspectButton.setAttribute('aria-label', `Inspect ${destinationName} across bulkhead between ${sourceName} and ${destinationName} (${door.id})`);
      inspectButton.title = 'Remotely inspect the other compartment, even through a sealed or failed bulkhead. Crew position and bulkhead state are unchanged.';
      inspectButton.addEventListener('click', () => inspectAcrossBulkhead(sourceRoomId, destinationRoomId, doorId, inspectButton));
      actions.append(button, damageButton, repairButton, inspectButton); line.append(label, actions); el('doors').append(line);
      doorControls.set(door.id, {button,damageButton,repairButton,telemetry,destinationRoomId});
    }
    doorRoom = selected;
  }
  const sourcePressureKPa = state.rooms.get(selected)!.pressure * 101.3;
  for (const [id, control] of doorControls) {
    const {button,damageButton,repairButton,telemetry,destinationRoomId} = control;
    const status = state.doors.get(id)!;
    const integrityPercent = status.health === 0 ? 0 : Math.max(1, Math.round(status.health));
    const destination = state.rooms.get(destinationRoomId)!;
    const destinationHazards: string[] = [];
    if (destination.fire > 0) destinationHazards.push('Fire active');
    if (destination.vent) destinationHazards.push('Vent open');
    if (destination.breach) destinationHazards.push('Hull breach');
    const destinationHazardText = destinationHazards.length ? `; Other-side hazards: ${destinationHazards.join(', ')}` : '';
    const destinationPressureKPa = destination.pressure * 101.3;
    const destinationAtmosphere = breathable(destination) ? 'Breathable' : 'UNSAFE ATMOSPHERE';
    const destinationOxygenPartialPressureKPa = destination.oxygen * 101.3;
    const pressureDifferenceKPa = Math.abs(sourcePressureKPa - destinationPressureKPa);
    const destinationCo2MmHg = destination.co2 * 760;
    const telemetryText = `Bulkhead integrity: ${integrityPercent}% · Other side: ${destinationPressureKPa.toFixed(1)} kPa · O₂ ${oxygenPercent(destination).toFixed(1)}% · CO₂ ${destinationCo2MmHg.toFixed(2)} mmHg · ${destinationAtmosphere} · O₂ partial pressure ${destinationOxygenPartialPressureKPa.toFixed(1)} kPa · ΔP ${pressureDifferenceKPa.toFixed(1)} kPa${destinationHazardText}${status.health === 0 ? ' · Failed open; use Repair for this bulkhead or Repair doors for all connected bulkheads.' : ''}`;
    if (telemetry.textContent !== telemetryText) telemetry.textContent = telemetryText;
    const buttonCaption = status.health === 0 ? 'FAILED' : status.open ? 'OPEN' : 'SEALED';
    if (button.textContent !== buttonCaption) button.textContent = buttonCaption;
    const actionLabel = status.health === 0 ? 'repair required' : `activate to ${status.open ? 'close' : 'open'}`;
    const ariaLabel = `${button.dataset.destination} bulkhead ${status.health === 0 ? 'failed open' : status.open ? 'open' : 'sealed'}; bulkhead integrity ${integrityPercent} percent; ${actionLabel}; other side ${destinationPressureKPa.toFixed(1)} kPa, oxygen ${oxygenPercent(destination).toFixed(1)} percent, carbon dioxide ${destinationCo2MmHg.toFixed(2)} millimeters of mercury, ${destinationAtmosphere}, oxygen partial pressure ${destinationOxygenPartialPressureKPa.toFixed(1)} kPa, pressure difference ${pressureDifferenceKPa.toFixed(1)} kPa${destinationHazardText}`;
    if (button.getAttribute('aria-label') !== ariaLabel) button.setAttribute('aria-label', ariaLabel);
    const buttonTitle = status.health === 0
      ? '0% integrity. Failed open. Use Repair for this bulkhead or Repair doors for all connected bulkheads.'
      : `${integrityPercent}% integrity. Click to ${status.open ? 'close' : 'open'}.`;
    if (button.title !== buttonTitle) button.title = buttonTitle;
    const buttonDisabled = status.health === 0;
    if (button.disabled !== buttonDisabled) button.disabled = buttonDisabled;
    const damageDisabled = status.health === 0;
    if (damageButton.disabled !== damageDisabled) damageButton.disabled = damageDisabled;
    const damageTitle = status.health === 0
      ? 'Already failed open at 0% integrity. Use Repair for this bulkhead or Repair doors for all connected bulkheads.'
      : 'Remote sandbox action: reduce this bulkhead’s integrity by 35 percentage points, capped at zero. Its open/closed command is retained.';
    if (damageButton.title !== damageTitle) damageButton.title = damageTitle;
    const repairDisabled = !(status.health < 100);
    if (repairButton.disabled !== repairDisabled) repairButton.disabled = repairDisabled;
    const repairTitle = status.health < 100
      ? 'Remote sandbox action: repair only this bulkhead to 100% integrity and preserve its open/closed command. Step clear if repair would close the doorway around the crew.'
      : 'Already intact at 100% integrity.';
    if (repairButton.title !== repairTitle) repairButton.title = repairTitle;
  }
}
function inspectAcrossBulkhead(sourceRoomId: string, destinationRoomId: string, doorId: string, trigger: HTMLButtonElement) {
  const door = layout.doors.find(candidate => candidate.id === doorId);
  const source = layout.rooms.find(room => room.id === sourceRoomId);
  const destination = layout.rooms.find(room => room.id === destinationRoomId);
  if (!trigger.isConnected || selected !== sourceRoomId || !source || !destination || !state.rooms.has(sourceRoomId) || !state.rooms.has(destinationRoomId)
    || !door || !state.doors.has(doorId) || !((door.a === sourceRoomId && door.b === destinationRoomId) || (door.b === sourceRoomId && door.a === destinationRoomId))) {
    updateUI();
    notice('This connected-bulkhead inspection is no longer current. The controls have been refreshed; choose a current compartment to inspect.');
    return;
  }
  const heldFocus = document.activeElement === trigger;
  selected = destinationRoomId;
  hazardInspectionHold = walking && !!view && document.pointerLockElement === view.renderer.domElement;
  updateDoors(); updateUI();
  notice(`Inspecting ${destination.name} across the ${source.name} ↔ ${destination.name} bulkhead (${doorId}). Inspection does not move the crew or change the bulkhead.`);
  if (heldFocus) el('room-name').focus({ preventScroll: true });
}
function damageDoor(id: string) {
  const door = state.doors.get(id)!;
  const spec = layout.doors.find(candidate => candidate.id === id)!;
  const roomNames = [spec.a, spec.b].map(roomId => layout.rooms.find(room => room.id === roomId)!.name).join(' ↔ ');
  door.health = Math.max(0, door.health - 35);
  updateUI();
  notice(`${roomNames} bulkhead (${id}): integrity ${door.health === 0 ? 0 : Math.max(1, Math.round(door.health))}%. The ${door.open ? 'open' : 'closed'} command is retained.${door.health === 0 ? ' Failed open: atmosphere and fire can pass when systems run. Use Repair doors to restore operation with the retained command; step clear of the doorway if repair is blocked.' : ' Remote sandbox damage applied without advancing systems.'}`);
}
function doorTransitionKeepsCrewClear(id: string, nextOpen: boolean, nextHealth: number) {
  const door = state.doors.get(id)!;
  if (!(door.open || door.health === 0) || nextOpen || nextHealth === 0) return true;
  const spec = layout.doors.find(candidate => candidate.id === id);
  if (spec?.axis === 'vertical' && Math.hypot(player.x - spec.x, player.z - spec.z) < 1.2) return false;
  const previousOpen = door.open, previousHealth = door.health;
  try {
    door.open = nextOpen; door.health = nextHealth;
    return canOccupyPlayerPosition(player.x, player.z, state.doors, layout, player.deck);
  } finally {
    door.open = previousOpen; door.health = previousHealth;
  }
}
function repairDoor(id: string) {
  const spec = layout.doors.find(candidate => candidate.id === id);
  const door = state.doors.get(id);
  const roomNames = spec ? [spec.a, spec.b].map(roomId => layout.rooms.find(room => room.id === roomId)!.name).join(' ↔ ') : 'Unknown rooms';
  const label = `${roomNames} bulkhead (${id})`;
  if (!spec || !door || (spec.a !== selected && spec.b !== selected)) {
    notice(`${label}: repair unavailable because this bulkhead is not connected to the currently inspected compartment.`); return;
  }
  if (!(door.health < 100)) { notice(`${label}: already intact at 100% integrity.`); return; }
  if (!doorTransitionKeepsCrewClear(id, door.open, 100)) {
    notice(`${label}: repair blocked by the crew position. Step clear of the doorway before repairing it.`); return;
  }
  door.health = 100;
  updateUI();
  notice(`${label}: repaired to 100% integrity. Its ${door.open ? 'open' : 'closed'} command is preserved. Remote sandbox repair applied without advancing systems.`);
}
function toggleDoor(id: string) {
  const door = state.doors.get(id);
  if (!door) { notice('Bulkhead state unavailable.'); return; }
  if (door.health === 0) { notice('Bulkhead failed open. Repair this room’s doors to restore containment.'); return; }
  if (!doorTransitionKeepsCrewClear(id, !door.open, door.health)) { notice('Bulkhead closure blocked by the crew position. Step clear of the doorway before closing it.'); return; }
  door.open = !door.open; updateUI(); notice(door.open ? 'Bulkhead open. Atmosphere and fire can pass between rooms.' : 'Bulkhead closed. This doorway blocks atmosphere and fire transfer. Other connections may remain open; use Isolate room before venting.');
}
function repairNearestDoor() {
  const spec = nearestDoor();
  if (!spec) { notice('No bulkhead within repair reach. Move within 1.9 m of a bulkhead.'); return; }
  const door = state.doors.get(spec.id);
  if (!door) { notice('Nearest bulkhead state unavailable.'); return; }
  if (door.health === 100) { notice('Nearest bulkhead is already intact at 100% integrity.'); return; }
  if (!doorTransitionKeepsCrewClear(spec.id, door.open, 100)) { notice('Bulkhead repair blocked by the crew position. Step clear of the doorway before repairing it.'); return; }
  door.health = 100;
  updateUI();
  notice(`Nearest bulkhead repaired to 100% integrity. Its ${door.open ? 'open' : 'closed'} command is preserved.`);
}
function setWalking(value: boolean) {
  if (value && !walkingSupported) { notice('Walk mode needs a connected vertical hatch path from the crew start deck to every populated deck. Add and validate a shaft between each adjacent deck.'); return; }
  if (!view) { notice('Walking requires a working WebGL view.'); return; }
  if (value && previewBlocked()) return;
  pointerLockGeneration++;
  walking = value;hazardInspectionHold=false;cancelAllInput();
  try { view.setWalking(value); }
  finally {
    if (previewBlocked()) view.controls.enabled = false;
    el('walk').classList.toggle('active', value); el('overview').classList.toggle('active', !value);
    el('walk').setAttribute('aria-pressed', String(value)); el('overview').setAttribute('aria-pressed', String(!value));
    el('crosshair').hidden = !value; el('walk-prompt').hidden = !value;
    el('mode-help').textContent = value ? 'Click scene to capture mouse · WASD move · Shift run · E nearest door · Space use nearby open vertical hatch · Shift+E repair nearest door · X extinguish occupied room · V toggle occupied room vent · R repair current component · Shift+R repair current hull · F board a nearby marked craft or return to cutaway · Esc release mouse' : walkingSupported ? 'Drag to orbit · Right-drag to pan · Scroll to zoom · Tab to scene: Arrows pan · Shift+Arrows orbit · PageUp/PageDown zoom · F walk aboard · Click a compartment to inspect' : 'Drag to orbit or select any deck-labeled compartment. Multi-deck walking requires a connected path of vertical hatches from the crew start deck.';
    if (!value && document.pointerLockElement) document.exitPointerLock();
    if (value) { selected = roomAt(layout, player.x, player.z, player.deck)?.id || selected; updateDoors(); syncCamera(); }
    syncAdvanceSecond();
  }
}
function syncCamera() {
  if (!view) return;
  view.camera.position.set(player.x, deckOriginY(layout, player.deck) + 1.7, player.z); view.camera.rotation.order = 'YXZ'; view.camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');
}
function nearestDoor() {
  let nearest: typeof layout.doors[number] | undefined, nearestDistance = 1.9;
  const roomId = roomAt(layout, player.x, player.z, player.deck)?.id;
  if (!roomId) return undefined;
  for (const door of layout.doors) {
    if (door.a !== roomId && door.b !== roomId) continue;
    const distance = Math.hypot(player.x - door.x, player.z - door.z);
    if (distance < nearestDistance) {nearest = door; nearestDistance = distance;}
  }
  return nearest;
}
function useNearestVerticalHatch() {
  const door = nearestDoor();
  if (!door || door.axis !== 'vertical' || Math.hypot(player.x - door.x, player.z - door.z) > 1.9) {
    notice('No vertical hatch within reach. Move to a marked shaft before using it.'); return;
  }
  const landing = verticalHatchLanding(layout, state.doors, door.id, player.deck);
  if (!landing) {
    const status = state.doors.get(door.id);
    notice(status && !status.open && status.health > 0
      ? 'Vertical hatch is closed. Open it with E before moving between decks.'
      : 'Hatch landing is blocked or its deck connection is invalid. Clear the destination and check the shaft endpoints.');
    return;
  }
  player.x = landing.x; player.z = landing.z; player.deck = landing.deck;
  selected = landing.roomId; hazardInspectionHold = false;
  updateDoors(); updateUI(); syncCamera();
  notice(`Used open hatch to Deck ${landing.deck + 1} · ${roomSpecsById.get(landing.roomId)?.name}. Atmosphere and fire systems continue to use the hatch state.`);
}
function repairRoomById(roomId: string, target: 'component' | 'hull') {
  const room = state.rooms.get(roomId)!, wasBreached = room.breach;
  const roomName = layout.rooms.find(spec => spec.id === roomId)!.name;
  const fireGuidance = room.fire > 0 ? ' Fire remains active; contain it to prevent further damage.' : '';
  const changed = target === 'component' ? repairComponent(room) : repairHull(room);
  // Hull repair can seal a breach at 75%; evaluate recovery advice from the
  // resulting state so a newly sealed but vacuumed room is not left unaided.
  const atmosphereGuidance = target === 'hull' && !room.breach
    ? room.vent ? ' Close the vent and restore life support if the room needs repressurizing.'
      : !breathable(room) ? ' Restore life support if the room needs repressurizing or CO₂ scrubbing.' : ''
    : '';
  if (!changed) {
    const alreadyFull = target === 'component' ? 'Component is already at 100%.' : 'Hull is already at 100%.';
    const remaining = target === 'component'
      ? ` Hull remains ${Math.round(room.hull)}%.${room.hull < 100 ? ' Use Repair hull for the remaining damage.' : ''}`
      : ` Component remains ${Math.round(room.componentHealth)}%.${room.componentHealth < 100 ? ' Use Repair component for the remaining damage.' : ''}`;
    notice(`${roomName}: ${alreadyFull}${remaining}${fireGuidance}${atmosphereGuidance}`);
    return;
  }
  updateUI();
  const result = target === 'component'
    ? `${roomName}: component repaired to ${Math.round(room.componentHealth)}%.${room.componentHealth < 100 ? ' Use Repair component again for remaining component damage.' : ''} Hull remains ${Math.round(room.hull)}%.${room.breach ? ' Hull breach remains; use Repair hull to reach at least 75% integrity.' : ''}`
    : `${roomName}: hull repaired to ${Math.round(room.hull)}%.${room.breach ? ' Hull breach remains; use Repair hull to reach at least 75% integrity.' : wasBreached ? ' Hull breach sealed.' : ''}${room.hull < 100 ? ' Use Repair hull again for remaining hull damage.' : ''} Component remains ${Math.round(room.componentHealth)}%.${room.componentHealth < 100 ? ' Use Repair component for component damage.' : ''}`;
  notice(`${result}${fireGuidance}${atmosphereGuidance}`);
}
function extinguishRoomById(roomId: string) {
  const r = state.rooms.get(roomId)!, hadFire = r.fire > 0;
  r.fire = Math.max(0, r.fire - 0.45); r.spread = 0;
  const roomName = layout.rooms.find(room => room.id === roomId)!.name;
  const result = r.fire > 0
    ? `Fire remains at ${r.fire < 0.01 ? 'less than 1' : Math.round(r.fire * 100)}%; use the extinguisher again or isolate and vent the room.`
    : hadFire ? 'Fire extinguished.' : 'No active fire was present.';
  notice(`${roomName}: extinguisher discharged. ${result} Residual fire-spread exposure cleared. Open doors can admit heat from neighbouring fires.`);
}
function toggleRoomVentById(roomId: string) {
  const r = state.rooms.get(roomId)!, roomName = roomSpecsById.get(roomId)!.name;
  if (!r.vent) {
    const openConnections = layout.doors.filter(spec => (spec.a === roomId || spec.b === roomId)
      && (state.doors.get(spec.id)?.open || state.doors.get(spec.id)?.health === 0));
    if (openConnections.length) {
      const labels = openConnections.map(spec => `${roomSpecsById.get(spec.a)?.name ?? spec.a} ↔ ${roomSpecsById.get(spec.b)?.name ?? spec.b} (${spec.id})`);
      notice(`${roomName}: vent not opened; connected bulkheads still pass atmosphere: ${labels.join('; ')}. Use Isolate room, repair failed bulkheads and step clear of crew-blocked doorways first.`);
      return;
    }
  }
  r.vent = !r.vent;
  const support = state.lifeSupportEnabled ? systemOutput(layout, state, 'life-support') * systemOutput(layout, state, 'reactor') : 0;
  updateUI();
  notice(`${roomName}: ${r.vent ? 'Controlled vent OPEN. Connected bulkheads are sealed; pressure, oxygen and carbon dioxide escape.'
    : r.breach ? 'Vent valve CLOSED. Repair the hull breach before life support can replenish this room’s pressure and oxygen or scrub CO₂.'
    : support > 0 ? 'Vent valve CLOSED. Powered life support can now replenish pressure and oxygen and scrub CO₂.'
    : 'Vent valve CLOSED. Life support is unavailable; enable it and restore reactor and life-support components to replenish pressure, oxygen and CO₂ scrubbing.'}`);
}
el('walk').addEventListener('click', () => setWalking(true)); el('overview').addEventListener('click', () => setWalking(false));
el('generate').addEventListener('submit', event => {
  event.preventDefault();
  const field = el<HTMLInputElement>('seed'), nextSeed = canonicalizeSeed(field.value);
  field.value = nextSeed;
  const next = new URL(location.href); next.searchParams.set('seed', nextSeed);
  for (const key of ['shipBlueprint', 'boardDockedCraft', 'returnToCarrier', 'carrierVisit']) next.searchParams.delete(key);
  location.href = next.href;
});
el('copy-layout-link').addEventListener('click', event => {
  cancelLayoutCopy?.();
  const request = ++copyLayoutGeneration, noticeAtStart = noticeRevision;
  const copyButton = event.currentTarget as HTMLButtonElement;
  const focusAtStart = document.activeElement;
  const mayReport = () => request === copyLayoutGeneration && noticeRevision === noticeAtStart;
  const next = new URL(location.href); next.searchParams.set('seed', seed);
  for (const key of ['shipBlueprint', 'boardDockedCraft', 'returnToCarrier', 'carrierVisit']) next.searchParams.delete(key);
  const link = next.href, field = el<HTMLInputElement>('layout-link'), label = el<HTMLLabelElement>('layout-link-label');
  let settled = false, deadline: number | undefined;
  const cancel = () => {
    settled = true;
    if (deadline !== undefined) window.clearTimeout(deadline);
    deadline = undefined;
    if (cancelLayoutCopy === cancel) cancelLayoutCopy = undefined;
  };
  const finish = (outcome: 'copied' | 'unavailable' | 'timeout') => {
    if (settled) return;
    cancel();
    if (!mayReport()) return;
    if (outcome === 'copied') {
      field.hidden = true; label.hidden = true;
      notice('Layout link copied. Opening it starts fresh ship systems.');
      return;
    }
    const feedback = outcome === 'timeout' ? 'Clipboard confirmation did not arrive within 15 seconds. The write may still complete.' : 'Clipboard unavailable.';
    field.value = link; field.hidden = false; label.hidden = false;
    if (focusAtStart === copyButton && document.activeElement === copyButton) {
      field.focus(); field.select();
      notice(`${feedback} The layout link is selected so you can copy it.`);
    } else {
      notice(`${feedback} Copy the layout link from the field above.`);
    }
  };
  cancelLayoutCopy = cancel;
  try {
    if (!navigator.clipboard?.writeText) { finish('unavailable'); return; }
    deadline = window.setTimeout(() => finish('timeout'), 15_000);
    Promise.resolve(navigator.clipboard.writeText(link)).then(() => finish('copied'), () => finish('unavailable'));
  } catch {
    finish('unavailable');
  }
});
window.addEventListener('pagehide', () => {
  copyLayoutGeneration++;
  cancelLayoutCopy?.();
});
el('export-systems').addEventListener('click',exportSystemsSnapshot);
el('set-route-destination').addEventListener('click', () => { routeDestinationId = selected; updateUI(); notice(`${layout.rooms.find(room => room.id === selected)!.name} set as the pinned route destination.`); });
el('inspect-route-destination').addEventListener('click', () => {
  const destination = routeDestinationId ? roomSpecsById.get(routeDestinationId) : undefined;
  if (!destination || !state.rooms.has(destination.id)) {
    updateUI(); notice('Route destination unavailable. Pin a current compartment before inspecting it.'); return;
  }
  if (destination.id === selected) {
    updateUI(); notice(`Already inspecting route destination: ${destination.name}. Crew position and doors are unchanged.`); return;
  }
  selected = destination.id;
  hazardInspectionHold = walking && !!view && document.pointerLockElement === view.renderer.domElement;
  updateDoors(); updateUI();
  notice(`Inspecting route destination: ${destination.name}. Inspection does not move the crew or open doors.`);
});
el('clear-route-destination').addEventListener('click', () => { routeDestinationId = null; updateUI(); notice('Compartment route cleared.'); });
el<HTMLInputElement>('avoid-hazardous-route-rooms').addEventListener('change', event => {
  avoidHazardousIntermediateRooms = (event.currentTarget as HTMLInputElement).checked;
  updateUI();
});
el('inspect-next-hazard').addEventListener('click',()=>inspectHazard(1));
el('inspect-previous-hazard').addEventListener('click',()=>inspectHazard(-1));
el('inspect-next-maintenance').addEventListener('click',()=>inspectMaintenance(1));
el('inspect-previous-maintenance').addEventListener('click',()=>inspectMaintenance(-1));
el('seal-all').addEventListener('click', () => {
  let blocked = 0;
  for (const [id, door] of state.doors) {
    if (doorTransitionKeepsCrewClear(id, false, door.health)) door.open = false;
    else blocked++;
  }
  updateDoors(); updateUI();
  notice(blocked ? `Safe bulkheads sealed; ${blocked} crew-blocked bulkhead${blocked === 1 ? '' : 's'} left open. Step clear and seal again. Failed doors still need repair.` : 'All functioning bulkheads sealed. Crew-blocked bulkheads: 0. Failed doors still need repair.');
});
el('open-all').addEventListener('click', () => { for (const door of state.doors.values()) door.open = true; updateDoors(); updateUI(); notice('All bulkheads opened. Compartments now share atmosphere and fire exposure.'); });
el('close-all-vents').addEventListener('click', () => {
  let closed = 0;
  for (const room of state.rooms.values()) {
    if (!room.vent) continue;
    room.vent = false; closed++;
  }
  updateUI();
  notice(closed
    ? `Closed ${closed} open vent valve${closed === 1 ? '' : 's'}. This also ends intentional venting for fire suppression. Fire and atmosphere are unchanged; hull breaches still leak. Repair breaches, restore powered life support and advance systems to repressurize.`
    : 'Closed 0 vent valves: none are open.');
});
el('isolate').addEventListener('click', () => {
  const failedBulkheads: string[] = [], blockedBulkheads: string[] = [];
  for (const spec of layout.doors) {
    if (spec.a !== selected && spec.b !== selected) continue;
    const door = state.doors.get(spec.id)!;
    if (doorTransitionKeepsCrewClear(spec.id, false, door.health)) door.open = false;
    else blockedBulkheads.push(`${layout.rooms.find(room => room.id === spec.a)?.name ?? spec.a} ↔ ${layout.rooms.find(room => room.id === spec.b)?.name ?? spec.b} (${spec.id})`);
    if (door.health === 0) failedBulkheads.push(`${layout.rooms.find(room => room.id === spec.a)?.name ?? spec.a} ↔ ${layout.rooms.find(room => room.id === spec.b)?.name ?? spec.b} (${spec.id})`);
  }
  updateDoors();
  notice(failedBulkheads.length || blockedBulkheads.length
    ? `Isolation incomplete. Failed bulkheads that still leak: ${failedBulkheads.length ? failedBulkheads.join('; ') : 'none'}. Crew-blocked bulkheads left open: ${blockedBulkheads.length ? blockedBulkheads.join('; ') : 'none'}. Repair failed doors and step clear of blocked doorways before venting.`
    : 'Connected bulkheads sealed. You can now open this room’s vent valve to remove oxygen and suppress fire.');
});
el('pause').addEventListener('click', () => { if (previewBlocked()) return; paused = !paused; cancelAllInput(); last = performance.now(); el('pause').textContent = paused ? 'Resume simulation' : 'Pause simulation'; updateUI(); notice(paused ? 'Simulation paused. Inspection and controls remain available.' : 'Simulation resumed.'); });
el('start-drill').addEventListener('click', () => {
  const preset = createContainmentDrill(layout);
  cancelCheckpointRead();
  state = preset.state; containmentDrill = { roomId: preset.roomId, depressurized: false };
  paused = true; hazardInspectionHold = false; crewHealth = 100;
  Object.assign(player, { x: layout.crewSpawn.x, z: layout.crewSpawn.z, deck: layout.crewSpawn.deck ?? roomSpecsById.get(layout.crewSpawn.roomId)?.deck ?? 0, yaw: Math.PI, pitch: 0 });
  selected = containmentDrill.roomId; routeDestinationId = selected;
  pointerLockGeneration++; cancelAllInput();
  accumulator = 0; uiElapsed = 0; last = performance.now();
  el<HTMLInputElement>('throttle').value = '0';
  el('pause').textContent = 'Resume simulation';
  if (view) {
    try { setWalking(false); } catch { blockFailedDraw(); }
  } else walking = false;
  updateUI();
  notice(`Containment drill started in Cargo hold. Live ship systems replaced; saved checkpoint preserved. Crew at bridge, simulation paused in cutaway.${previewBlocked() ? ' Wait for the 3D preview to recover before advancing systems.' : ' Isolate the room, open its vent and advance systems to demonstrate depressurization.'}`);
});
el('inspect-drill-compartment').addEventListener('click', () => {
  const destination = containmentDrill ? roomSpecsById.get(containmentDrill.roomId) : undefined;
  if (!destination || !state.rooms.has(destination.id)) {
    updateUI(); notice('Drill compartment unavailable. Start a containment drill before inspecting it.'); return;
  }
  if (destination.id === selected) {
    updateUI(); notice(`Already inspecting drill compartment: ${destination.name}. Crew position and doors are unchanged.`); return;
  }
  selected = destination.id;
  hazardInspectionHold = walking && !!view && document.pointerLockElement === view.renderer.domElement;
  updateDoors(); updateUI();
  notice(`Inspecting drill compartment: ${destination.name}. Inspection does not move the crew or change the pinned route.`);
});
function advanceShipStep() {
  stepShip(layout, state, SHIP_FIXED_STEP_SECONDS, roomAt(layout, player.x, player.z, player.deck)?.id);
  // Record every solver step, including the twenty steps behind Advance 1 s.
  if (containmentDrill) containmentDrill.depressurized = containmentDrillDepressurized(state, containmentDrill);
}
el('advance-step').addEventListener('click', () => {
  if (!paused || walking || previewBlocked()) return;
  cancelAllInput();
  advanceShipStep();
  last = performance.now();
  updateUI();
  notice('Ship systems advanced +50 ms. Simulation remains paused.');
});
el('advance-second').addEventListener('click', () => {
  if (!paused || walking || previewBlocked()) return;
  cancelAllInput();
  for (let step = 0; step < 20; step++) advanceShipStep();
  last = performance.now();
  updateUI();
  notice('Ship systems advanced by one second. Simulation remains paused.');
});
el('save-checkpoint').addEventListener('click', () => {
  if (!paused || walking || previewBlocked()) return;
  cancelCheckpointRead();
  checkpoint = { ship: cloneShipState(state), player: { ...player }, crewHealth, selected };
  syncCheckpointSummary();
  el('checkpoint-file-status').textContent = 'Saved checkpoint ready to download. Earlier pending file reads have been cancelled.';
  el('checkpoint-status').textContent = `Checkpoint saved at ${state.elapsed.toFixed(2)} s. One slot in this tab; Reset systems preserves it. Building or reloading clears it.`;
  updateUI();
  notice('Systems checkpoint saved, including crew position, health and selected compartment.');
});
el('restore-checkpoint').addEventListener('click', () => {
  if (!paused || walking || previewBlocked() || !checkpoint) return;
  state = cloneShipState(checkpoint.ship);
  if (containmentDrill) routeDestinationId = null;
  containmentDrill = undefined;
  Object.assign(player, checkpoint.player);
  crewHealth = checkpoint.crewHealth;
  selected = checkpoint.selected;
  paused = true;
  hazardInspectionHold = false;
  cancelAllInput();
  accumulator = 0;
  uiElapsed = 0;
  last = performance.now();
  el<HTMLInputElement>('throttle').value = String(state.throttle * 100);
  el('pause').textContent = 'Resume simulation';
  el('checkpoint-status').textContent = `Checkpoint restored at ${state.elapsed.toFixed(2)} s. Saved checkpoint remains available in this tab.`;
  updateUI();
  notice('Systems and crew checkpoint restored. Simulation remains paused in cutaway.');
});
el('clear-checkpoint').addEventListener('click', () => {
  if (!checkpoint) return;
  cancelCheckpointRead();
  checkpoint = undefined;
  syncCheckpointSummary();
  el<HTMLInputElement>('load-checkpoint-file').value = '';
  el('checkpoint-status').textContent = 'Checkpoint cleared. No checkpoint saved in this tab.';
  el('checkpoint-file-status').textContent = 'Saved checkpoint cleared and pending file loads cancelled. Save a new checkpoint or load a compatible file. Previously requested downloads are unaffected.';
  syncCheckpointControls();
});
function decodeCheckpoint(text: string, checkpointLayout = layout): ShipCheckpoint {
  const fail = (message: string): never => { throw new Error(message); };
  const record = (value: unknown, keys: string[], label: string): Record<string, unknown> => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return fail(`${label} must be an object.`);
    const row = value as Record<string, unknown>;
    if (Object.keys(row).length !== keys.length || keys.some(key => !Object.hasOwn(row, key))) return fail(`${label} has missing or unsupported fields.`);
    return row;
  };
  const number = (value: unknown, label: string, min = 0, max = Number.MAX_SAFE_INTEGER): number => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return fail(`${label} is outside its supported numeric range.`);
    return value;
  };
  const boolean = (value: unknown, label: string): boolean => {
    if (typeof value !== 'boolean') return fail(`${label} must be boolean.`);
    return value;
  };
  const root = record(JSON.parse(text), ['format', 'formatVersion', 'layout', 'ship', 'player', 'crewHealth', 'selected'], 'Checkpoint');
  if (root.format !== CHECKPOINT_FORMAT || (root.formatVersion !== 1 && root.formatVersion !== 2 && root.formatVersion !== 3)) return fail('Unsupported checkpoint format or version. Diagnostic JSON cannot be loaded as a checkpoint.');
  const formatVersion = root.formatVersion;
  const binding = record(root.layout, ['version', 'seed'], 'Layout binding');
  if (binding.version !== checkpointLayout.version || binding.seed !== checkpointLayout.seed) return fail('Checkpoint seed and layout version must match the currently loaded ship.');
  const saved = record(root.ship, ['rooms', 'doors', 'elapsed', 'throttle', 'speed', 'distance', 'heading', 'turn', 'lifeSupportEnabled'], 'Ship state');
  const ship = createShipState(checkpointLayout);
  const doorDegree = new Map(checkpointLayout.rooms.map(room => [room.id, 0]));
  for (const door of checkpointLayout.doors) {
    doorDegree.set(door.a, (doorDegree.get(door.a) ?? 0) + 1);
    doorDegree.set(door.b, (doorDegree.get(door.b) ?? 0) + 1);
  }
  const entries = (value: unknown, expectedIds: string[], keys: string[], label: string) => {
    if (!Array.isArray(value) || value.length !== expectedIds.length) return fail(`${label} must contain every current layout ID exactly once.`);
    const remaining = new Set(expectedIds);
    return value.map(item => {
      const row = record(item, ['id', ...keys], label);
      if (typeof row.id !== 'string' || !remaining.delete(row.id)) return fail(`${label} contains a foreign or duplicate ID.`);
      return { id: row.id, row };
    });
  };
  const roomFields = formatVersion === 1
    ? ['pressure', 'oxygen', 'fire', 'fuel', 'hull', 'breach', 'vent', 'componentHealth', 'spread']
    : ['pressure', 'oxygen', 'co2', 'fire', 'fuel', 'hull', 'breach', 'vent', 'componentHealth', 'spread'];
  for (const {id, row} of entries(saved.rooms, checkpointLayout.rooms.map(room => room.id), roomFields, 'Room')) {
    const pressure = number(row.pressure, 'Room pressure', 0, 1);
    const oxygen = number(row.oxygen, 'Room oxygen', 0, pressure);
    const co2 = formatVersion === 1
      ? Math.min(CO2_AMBIENT_PARTIAL_PRESSURE, Math.max(0, pressure - oxygen))
      : number(row.co2, 'Room carbon dioxide', 0, pressure);
    if (oxygen + co2 > pressure + 1e-12) return fail('Room oxygen and carbon dioxide exceed total pressure.');
    // Life support starts/refills at 21% oxygen; transport mixes, crew consumes it and fire only consumes it.
    // Allow floating-point roundoff without accepting an oxygen-enriched room.
    if (oxygen > pressure * 0.21 + 1e-12) return fail('Room oxygen exceeds the supported atmosphere composition.');
    const hull = number(row.hull, 'Room hull', 0, 100), breach = boolean(row.breach, 'Room breach');
    if (hull === 0 && !breach) return fail('A zero-integrity hull must be breached.');
    if (hull >= 75 && breach) return fail('A hull repaired to at least 75% must have its breach sealed.');
    const maxFireSpread = FIRE_SPREAD_IGNITION_THRESHOLD + (doorDegree.get(id) ?? 0) * SHIP_FIXED_STEP_SECONDS + 1e-12;
    ship.rooms.set(id, { pressure, oxygen, co2,
      fire: number(row.fire, 'Room fire', 0, 1), fuel: number(row.fuel, 'Room fuel', 0, 1),
      hull, breach, vent: boolean(row.vent, 'Room vent'),
      componentHealth: number(row.componentHealth, 'Component health', 0, 100), spread: number(row.spread, 'Fire spread exposure', 0, maxFireSpread) });
  }
  for (const {id, row} of entries(saved.doors, checkpointLayout.doors.map(door => door.id), ['open', 'health'], 'Door')) {
    ship.doors.set(id, { open: boolean(row.open, 'Door open'), health: number(row.health, 'Door health', 0, 100) });
  }
  ship.elapsed = number(saved.elapsed, 'Elapsed seconds'); ship.throttle = number(saved.throttle, 'Throttle', 0, 1);
  ship.speed = number(saved.speed, 'Speed', 0, 5 / 0.045 + 1e-9); ship.distance = number(saved.distance, 'Distance');
  ship.heading = number(saved.heading, 'Heading', 0, Math.PI * 2);
  if (ship.heading === Math.PI * 2) return fail('Heading must be less than 2π.');
  ship.turn = number(saved.turn, 'Turn input', -1, 1);
  if (!Number.isInteger(ship.turn)) return fail('Turn input must be -1, 0 or 1.');
  ship.lifeSupportEnabled = boolean(saved.lifeSupportEnabled, 'Life support');
  const pose = record(root.player, formatVersion === 3 ? ['x', 'z', 'deck', 'yaw', 'pitch'] : ['x', 'z', 'yaw', 'pitch'], 'Player pose');
  const savedPlayer = { x: number(pose.x, 'Player x', -checkpointLayout.width / 2, checkpointLayout.width / 2),
    z: number(pose.z, 'Player z', -checkpointLayout.length / 2, checkpointLayout.length / 2),
    deck: formatVersion === 3 ? number(pose.deck, 'Player deck', 0, 7) : checkpointLayout.crewSpawn.deck ?? checkpointLayout.rooms.find(room => room.id === checkpointLayout.crewSpawn.roomId)?.deck ?? 0,
    yaw: number(pose.yaw, 'Player yaw', -Number.MAX_SAFE_INTEGER), pitch: number(pose.pitch, 'Player pitch', -1.35, 1.35) };
  if (!Number.isSafeInteger(savedPlayer.deck) || !canOccupyPlayerPosition(savedPlayer.x, savedPlayer.z, ship.doors, checkpointLayout, savedPlayer.deck)) return fail('Player position is blocked on the saved deck.');
  if (typeof root.selected !== 'string' || !ship.rooms.has(root.selected)) return fail('Selected compartment must belong to the current layout.');
  return { ship, player: savedPlayer, crewHealth: number(root.crewHealth, 'Crew health', 0, 100), selected: root.selected };
}
function encodeCheckpoint(saved: ShipCheckpoint): string {
  const output = { format: CHECKPOINT_FORMAT, formatVersion: 3, layout: { version: layout.version, seed: layout.seed },
    ship: { ...saved.ship, rooms: Array.from(saved.ship.rooms, ([id, room]) => ({ id, ...room })), doors: Array.from(saved.ship.doors, ([id, door]) => ({ id, ...door })) },
    player: { ...saved.player }, crewHealth: saved.crewHealth, selected: saved.selected };
  const text = JSON.stringify(output, null, 2);
  if (new TextEncoder().encode(text).byteLength > CHECKPOINT_MAX_BYTES) throw new Error('Checkpoint exceeds the 1 MiB limit.');
  decodeCheckpoint(text); // File downloads and carrier visits share the same layout-bound validation.
  return text;
}
function readCraftStates(): { serialized: string | null; value: CraftStates } {
  const serialized = sessionStorage.getItem(CRAFT_STATES_KEY);
  if (serialized === null) return { serialized, value: { format: CRAFT_STATES_FORMAT, version: 1, entries: [] } };
  if (new TextEncoder().encode(serialized).byteLength > CRAFT_STATES_MAX_BYTES) throw new Error('Craft-state storage exceeds the 2 MiB limit.');
  const value: unknown = JSON.parse(serialized);
  const exactFields = (input: unknown, fields: string[]) => input !== null && typeof input === 'object' && !Array.isArray(input)
    && Object.keys(input).length === fields.length && fields.every(field => Object.hasOwn(input, field));
  if (!exactFields(value, ['format', 'version', 'entries'])) throw new Error('Craft-state storage has missing or unsupported fields.');
  const store = value as CraftStates;
  if (store.format !== CRAFT_STATES_FORMAT || store.version !== 1 || !Array.isArray(store.entries) || store.entries.length > CRAFT_STATES_MAX_ENTRIES) throw new Error('Craft-state storage has an unsupported format, version or record count.');
  const identities = new Set<string>();
  for (const entry of store.entries) {
    if (!exactFields(entry, ['carrierBlueprint', 'craftId', 'layoutVersion', 'layoutSeed', 'liveCheckpoint', 'savedCheckpoint'])
      || typeof entry.carrierBlueprint !== 'string' || typeof entry.craftId !== 'string' || typeof entry.layoutVersion !== 'number'
      || typeof entry.layoutSeed !== 'string' || typeof entry.liveCheckpoint !== 'string'
      || !(entry.savedCheckpoint === null || typeof entry.savedCheckpoint === 'string')) throw new Error('A craft-state record has unsupported fields or types.');
    if (new TextEncoder().encode(entry.carrierBlueprint).byteLength > 64 * 1024
      || new TextEncoder().encode(entry.liveCheckpoint).byteLength > CHECKPOINT_MAX_BYTES
      || (entry.savedCheckpoint !== null && new TextEncoder().encode(entry.savedCheckpoint).byteLength > CHECKPOINT_MAX_BYTES)) throw new Error('A craft-state record exceeds its blueprint or checkpoint limit.');
    const carrier = shipDesignToWalkableLayout(JSON.parse(entry.carrierBlueprint));
    if (serializeShipDesign(carrier.design) !== entry.carrierBlueprint) throw new Error('A craft-state carrier blueprint is not canonical.');
    const child = shipDesignToWalkableLayout(dockedCraftToWalkableDesign(carrier.design, entry.craftId));
    if (child.layout.version !== entry.layoutVersion || child.layout.seed !== entry.layoutSeed) throw new Error('A craft-state record belongs to a different child layout.');
    const identity = JSON.stringify([entry.carrierBlueprint, entry.craftId]);
    if (identities.has(identity)) throw new Error('Craft-state storage contains a duplicate craft binding.');
    identities.add(identity);
    decodeCheckpoint(entry.liveCheckpoint, child.layout);
    if (entry.savedCheckpoint !== null) decodeCheckpoint(entry.savedCheckpoint, child.layout);
  }
  return { serialized, value: store };
}
function returnFromDockedCraft() {
  if (!carrierVisit || returningToCarrier || boardingNavigationPending) return;
  hideCraftReturnRecovery();
  const status = el('docked-craft-status');
  let previous: string | null = null, writtenPayload: string | undefined;
  try {
    if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== carrierVisitPayload) throw new Error('Carrier return data changed during this craft visit.');
    const stored = readCraftStates(); previous = stored.serialized;
    const carrierBlueprint = serializeShipDesign(shipDesignToWalkableLayout(JSON.parse(carrierVisit.carrierBlueprint)).design);
    const child = shipDesignToWalkableLayout(dockedCraftToWalkableDesign(JSON.parse(carrierBlueprint), carrierVisit.craftId));
    if (child.layout.version !== layout.version || child.layout.seed !== layout.seed) throw new Error('The current craft no longer matches this carrier visit.');
    const live = { ship: cloneShipState(state), player: { ...player }, crewHealth, selected };
    live.ship.turn = 0;
    const entry: CraftStateRecord = { carrierBlueprint, craftId: carrierVisit.craftId, layoutVersion: layout.version, layoutSeed: layout.seed,
      liveCheckpoint: encodeCheckpoint(live), savedCheckpoint: checkpoint ? encodeCheckpoint(checkpoint) : null };
    const entries = stored.value.entries.filter(item => item.carrierBlueprint !== carrierBlueprint || item.craftId !== carrierVisit!.craftId);
    if (entries.length >= CRAFT_STATES_MAX_ENTRIES) throw new Error('Craft-state storage is full (32 craft bindings); existing records were retained.');
    const payload = JSON.stringify({ format: CRAFT_STATES_FORMAT, version: 1, entries: [...entries, entry] });
    if (new TextEncoder().encode(payload).byteLength > CRAFT_STATES_MAX_BYTES) throw new Error('Saving this craft would exceed the 2 MiB craft-state limit.');
    if (sessionStorage.getItem(CRAFT_STATES_KEY) !== previous) throw new Error('Craft-state storage changed before saving.');
    sessionStorage.setItem(CRAFT_STATES_KEY, payload); writtenPayload = payload;
    if (sessionStorage.getItem(CRAFT_STATES_KEY) !== payload) throw new Error('Craft-state persistence could not be confirmed.');
    if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== carrierVisitPayload) throw new Error('Carrier return data changed before navigation.');
    location.assign(`./spaceship-lab.html?returnToCarrier=1&carrierVisit=${carrierVisit.visitId}`);
  } catch (error) {
    let rollback = '';
    if (writtenPayload !== undefined) {
      try {
        // Do not overwrite a record changed by another page while navigation failed.
        if (sessionStorage.getItem(CRAFT_STATES_KEY) === writtenPayload) {
          if (previous === null) sessionStorage.removeItem(CRAFT_STATES_KEY);
          else sessionStorage.setItem(CRAFT_STATES_KEY, previous);
        }
      } catch { rollback = ' The earlier craft-state store could not be restored.'; }
    }
    status.textContent = `Could not return to freighter: ${error instanceof Error ? error.message : String(error)} This craft remains open with its live systems and saved checkpoint.${rollback}`;
    status.hidden = false;
    notice(status.textContent);
    childSaveFailed = true;
    try {
      validateCarrierReturnForRecovery();
      el('craft-return-recovery').hidden = false;
      el<HTMLButtonElement>('return-without-saving').disabled = false;
      el('craft-return-recovery-status').textContent = 'The saved freighter return is valid. You may explicitly return without retaining this visit’s craft changes.';
      notice(`${status.textContent} Return without saving craft changes is available below the ship controls.`);
    } catch (recoveryError) {
      hideCraftReturnRecovery();
      notice(`${status.textContent} Return without saving is unavailable: ${recoveryError instanceof Error ? recoveryError.message : String(recoveryError)}`);
    }
    return;
  }
  boardingNavigationPending = true; paused = true; cancelCheckpointRead(); cancelAllInput();
  el('pause').textContent = 'Resume simulation';
  notice('Craft systems and crew saved. Returning to the freighter, paused.');
}
function hideCraftReturnRecovery() {
  childSaveFailed = false;
  el('craft-return-recovery').hidden = true;
  el<HTMLButtonElement>('return-without-saving').disabled = true;
  el('craft-return-recovery-status').textContent = '';
}
function validateCarrierReturnForRecovery(): CarrierVisit {
  if (!carrierVisit || returningToCarrier || boardingNavigationPending) throw new Error('There is no active child craft visit.');
  const serialized = sessionStorage.getItem(CARRIER_VISIT_KEY);
  if (!serialized || serialized !== carrierVisitPayload || new TextEncoder().encode(serialized).byteLength > CARRIER_VISIT_MAX_BYTES) throw new Error('The saved carrier visit is missing, changed or oversized.');
  const value: unknown = JSON.parse(serialized);
  const fields = ['format', 'version', 'visitId', 'carrierBlueprint', 'craftId', 'liveCheckpoint', 'savedCheckpoint'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== fields.length || fields.some(key => !Object.hasOwn(value, key))) throw new Error('Carrier visit has missing or unsupported fields.');
  const visit = value as CarrierVisit;
  if (visit.format !== CARRIER_VISIT_FORMAT || visit.version !== 1 || typeof visit.visitId !== 'string' || !/^[0-9a-f]{32}$/.test(visit.visitId)
    || visit.visitId !== carrierVisit.visitId || query.get('carrierVisit') !== visit.visitId
    || typeof visit.carrierBlueprint !== 'string' || typeof visit.craftId !== 'string' || visit.craftId !== carrierVisit.craftId
    || typeof visit.liveCheckpoint !== 'string' || !(visit.savedCheckpoint === null || typeof visit.savedCheckpoint === 'string')) throw new Error('Carrier visit identity or field types are invalid.');
  if (new TextEncoder().encode(visit.carrierBlueprint).byteLength > 64 * 1024
    || new TextEncoder().encode(visit.liveCheckpoint).byteLength > CHECKPOINT_MAX_BYTES
    || (visit.savedCheckpoint !== null && new TextEncoder().encode(visit.savedCheckpoint).byteLength > CHECKPOINT_MAX_BYTES)) throw new Error('Carrier blueprint or checkpoint exceeds its handoff limit.');
  const carrier = shipDesignToWalkableLayout(JSON.parse(visit.carrierBlueprint));
  if (serializeShipDesign(carrier.design) !== visit.carrierBlueprint) throw new Error('The saved carrier blueprint is not canonical.');
  const child = shipDesignToWalkableLayout(dockedCraftToWalkableDesign(carrier.design, visit.craftId));
  if (child.layout.version !== layout.version || child.layout.seed !== layout.seed) throw new Error('This craft does not match the saved carrier visit.');
  decodeCheckpoint(visit.liveCheckpoint, carrier.layout);
  if (visit.savedCheckpoint !== null) decodeCheckpoint(visit.savedCheckpoint, carrier.layout);
  if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== serialized) throw new Error('Carrier visit changed during validation.');
  return visit;
}
el('return-without-saving').addEventListener('click', () => {
  if (!childSaveFailed) return;
  try {
    // This recovery path never reads, clears or writes the craft-state registry.
    const visit = validateCarrierReturnForRecovery();
    location.assign(`./spaceship-lab.html?returnToCarrier=1&carrierVisit=${visit.visitId}`);
  } catch (error) {
    hideCraftReturnRecovery();
    notice(`Could not return without saving: ${error instanceof Error ? error.message : String(error)} The craft remains open; its current systems and saved checkpoint are unchanged.`);
    return;
  }
  hideCraftReturnRecovery();
  boardingNavigationPending = true; paused = true; cancelCheckpointRead(); cancelAllInput();
  el('pause').textContent = 'Resume simulation';
  notice('Returning to the saved freighter without saving this visit’s craft changes. Existing craft records were left unchanged.');
});
const checkpointFile = el<HTMLInputElement>('load-checkpoint-file');
checkpointFile.addEventListener('click', cancelCheckpointRead);
checkpointFile.addEventListener('change', async () => {
  cancelCheckpointRead();
  const request = checkpointLoadGeneration, file = checkpointFile.files?.[0];
  checkpointFile.value = '';
  if (!file) return;
  checkpointReadPending = true;
  const status = el('checkpoint-file-status');
  status.textContent = 'Reading checkpoint file…';
  try {
    if (file.size > CHECKPOINT_MAX_BYTES) throw new Error('Checkpoint file exceeds the 1 MiB limit.');
    const text = await file.text();
    if (request !== checkpointLoadGeneration) return;
    checkpointReadPending = false;
    if (new TextEncoder().encode(text).byteLength > CHECKPOINT_MAX_BYTES) throw new Error('Decoded checkpoint exceeds the 1 MiB limit.');
    const loaded = decodeCheckpoint(text);
    // Complete validation owns fresh maps/records; only the saved slot changes.
    checkpoint = { ...loaded, ship: cloneShipState(loaded.ship), player: { ...loaded.player } };
    syncCheckpointSummary();
    el('checkpoint-status').textContent = `File checkpoint loaded at ${loaded.ship.elapsed.toFixed(2)} s. Choose Restore checkpoint in paused cutaway to apply it.`;
    status.textContent = 'Checkpoint file loaded into the saved slot. Current ship and crew are unchanged.';
    syncCheckpointControls();
  } catch (error) {
    if (request !== checkpointLoadGeneration) return;
    checkpointReadPending = false;
    status.textContent = `Checkpoint file rejected: ${error instanceof Error ? error.message : String(error)} Existing ship and saved checkpoint are unchanged.`;
  }
});
const pendingCheckpointDownloadCleanups = new Set<() => void>();
window.addEventListener('pagehide', () => {
  cancelCheckpointRead();
  for (const cleanup of pendingCheckpointDownloadCleanups) { try { cleanup(); } catch { /* Release other downloads too. */ } }
});
el('download-checkpoint').addEventListener('click', () => {
  if (!checkpoint) return;
  const status = el('checkpoint-file-status'), saved = checkpoint;
  let url: string | undefined, timer: number | undefined, released = false;
  const cleanup = () => {
    if (released) return;
    released = true; pendingCheckpointDownloadCleanups.delete(cleanup);
    try { if (timer !== undefined) window.clearTimeout(timer); }
    finally { if (url !== undefined) URL.revokeObjectURL(url); }
  };
  try {
    const text = encodeCheckpoint(saved);
    const blob = new Blob([text], { type: 'application/json' });
    if (blob.size > CHECKPOINT_MAX_BYTES) throw new Error('Checkpoint exceeds the 1 MiB limit.');
    url = URL.createObjectURL(blob); pendingCheckpointDownloadCleanups.add(cleanup);
    const link = document.createElement('a'); link.href = url;
    link.download = `spaceship-${seed.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'ship'}-checkpoint.json`;
    timer = window.setTimeout(cleanup, 1000); link.click();
    status.textContent = `Checkpoint download requested at ${saved.ship.elapsed.toFixed(2)} s. The browser was asked to save the file.`;
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the download failure. */ }
    status.textContent = `Checkpoint download failed: ${error instanceof Error ? error.message : String(error)} Try downloading again.`;
  }
});
el('reset').addEventListener('click', () => {
  cancelCheckpointRead();
  state = createShipState(layout);
  if (containmentDrill) routeDestinationId = null;
  containmentDrill = undefined;
  cancelAllInput();
  const relocated = !canOccupyPlayerPosition(player.x, player.z, state.doors, layout, player.deck);
  if (relocated) {
    player.x = layout.crewSpawn.x; player.z = layout.crewSpawn.z; player.deck = layout.crewSpawn.deck ?? roomSpecsById.get(layout.crewSpawn.roomId)?.deck ?? 0;
    if (walking && view && !previewBlocked() && !view.renderer.getContext().isContextLost()) syncCamera();
  }
  crewHealth = 100;
  accumulator = 0;
  uiElapsed = 0;
  last = performance.now();
  el<HTMLInputElement>('throttle').value = '0';
  updateUI();
  notice(`All ship systems and crew health restored. The containment drill ended; seed, layout and saved checkpoint are preserved. The simulation remains ${paused ? 'paused' : 'running'}.${relocated ? ' The restored ship blocked the retained crew position; crew relocated to the bridge.' : ''}`);
});
el('ignite').addEventListener('click', () => { const r = state.rooms.get(selected)!; if (canIgniteFire(r)) { r.fire = Math.max(r.fire, 0.35); notice('Fire started. Isolate this room, then vent or use its extinguisher.'); } else { const causes:string[]=[];if(!(r.oxygen>FIRE_IGNITION_THRESHOLDS.oxygen))causes.push(`oxygen partial pressure > ${(FIRE_IGNITION_THRESHOLDS.oxygen*101.3).toFixed(3)} kPa`);if(!(r.fuel>FIRE_IGNITION_THRESHOLDS.fuel))causes.push('combustible room material > 0');notice(`Ignition failed: insufficient ${causes.join(' and ')}.`); } });
el('extinguish').addEventListener('click', () => extinguishRoomById(selected));
el('vent').addEventListener('click', () => toggleRoomVentById(selected));
el('breach').addEventListener('click', () => { const r = state.rooms.get(selected)!; r.breach = true; r.hull = Math.min(r.hull, 25); notice('Hull breached. Isolate the compartment and repair the hull to at least 75%.'); });
el('repair-component').addEventListener('click', () => repairRoomById(selected, 'component'));
el('repair-hull').addEventListener('click', () => repairRoomById(selected, 'hull'));
el('damage').addEventListener('click', () => { const r = state.rooms.get(selected)!; r.componentHealth = Math.max(0, r.componentHealth - 35); notice('Component damaged by 35 points. Reactor, engines and life-support performance follows component health.'); });
el('repair-door').addEventListener('click', () => {
  let repaired = 0, deferred = 0, connected = 0;
  for (const spec of layout.doors) {
    if (spec.a !== selected && spec.b !== selected) continue;
    connected++;
    const door = state.doors.get(spec.id)!;
    if (door.health >= 100) continue;
    if (doorTransitionKeepsCrewClear(spec.id, door.open, 100)) { door.health = 100; repaired++; }
    else deferred++;
  }
  updateDoors();
  updateUI();
  const roomName = roomSpecsById.get(selected)?.name ?? 'Selected compartment';
  if (connected === 0) { notice(`${roomName}: no connected bulkheads are available to repair.`); return; }
  if (repaired === 0 && deferred === 0) { notice(`${roomName}: connected bulkheads are already intact at 100% integrity.`); return; }
  const repairedSummary = repaired > 0
    ? `${repaired} connected bulkhead mechanism${repaired === 1 ? '' : 's'} repaired to 100% integrity`
    : 'No connected bulkheads repaired';
  const deferredSummary = deferred > 0
    ? `; ${deferred} repair${deferred === 1 ? '' : 's'} deferred to avoid closing around the crew. Step clear of the doorway and use Repair doors again`
    : '';
  notice(`${roomName}: ${repairedSummary}${deferredSummary}. Open/closed settings are preserved.`);
});
el('life-support').addEventListener('click', () => { state.lifeSupportEnabled = !state.lifeSupportEnabled; notice(state.lifeSupportEnabled ? 'Life support enabled. Reactor and oxygen-rack health determine pressure recovery, oxygen replenishment and CO₂ scrubbing.' : 'Life support shut down. Pressure losses, oxygen consumption and CO₂ buildup continue.'); });
el<HTMLInputElement>('throttle').addEventListener('input', event => { state.throttle = Number((event.target as HTMLInputElement).value) / 100; });
for (const [id, direction] of [['turn-left', -1], ['turn-right', 1]] as const) {
  const button = el<HTMLButtonElement>(id), input = buttonInputs.get(direction)!;
  const releasePointer = (e: PointerEvent) => { input.pointers.delete(e.pointerId); refreshTurn(); };
  button.addEventListener('pointerdown', e => { if (e.button !== 0 || previewBlocked()) return; button.setPointerCapture(e.pointerId); input.pointers.add(e.pointerId); refreshTurn(); });
  button.addEventListener('pointerup', releasePointer); button.addEventListener('pointercancel', releasePointer);
  button.addEventListener('lostpointercapture', releasePointer);
  button.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || previewBlocked()) return;
    if (e.code === 'Space' || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) { input.codes.add(e.code); refreshTurn(); }
    }
  });
  button.addEventListener('keyup', e => { if (input.codes.delete(e.code)) refreshTurn(); });
  button.addEventListener('blur', () => { input.pointers.clear(); input.codes.clear(); refreshTurn(); });
}
el('rescue').addEventListener('click', () => { player.x = layout.crewSpawn.x; player.z = layout.crewSpawn.z; player.deck = layout.crewSpawn.deck ?? roomSpecsById.get(layout.crewSpawn.roomId)?.deck ?? 0; crewHealth = 100; setWalking(false); notice('Crew recovered at bridge. The ship’s hazards remain active.'); });
el('inspect-crew-compartment').addEventListener('click', () => {
  const occupied = roomAt(layout, player.x, player.z, player.deck);
  if (!occupied) { updateUI(); notice('Crew compartment unavailable: the retained crew position is outside known compartments.'); return; }
  selected = occupied.id; hazardInspectionHold = false;
  updateDoors(); updateUI();
  notice(`Inspecting crew compartment: ${occupied.name}.`);
});

function keyboardControlTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  return target.closest('input,textarea,select,button,a[href],summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[role="textbox"],[role="combobox"],[role="slider"],[role="spinbutton"],[role="listbox"],[role="menuitem"]');
}
document.addEventListener('focusin', e => {
  // UI focus releases global keys; explicit steering-button inputs remain active.
  if (keyboardControlTarget(e.target) || (!walking && view && e.target === view.renderer.domElement)) cancelKeyboardInput();
});
window.addEventListener('keydown', e => {
  const control = keyboardControlTarget(e.target);
  if (control && !(control.matches('button') && walking && e.code === 'KeyF')) return;
  if (view && !walking && !previewBlocked() && view.controls.enabled && !view.renderer.getContext().isContextLost()
    && e.target === view.renderer.domElement && document.activeElement === view.renderer.domElement
    && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown'].includes(e.code)) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (previewBlocked() || (e.repeat && !keys.has(e.code))) return;
  if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyX', 'KeyV', 'KeyR', 'KeyF', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.repeat) return;
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') refreshTurn();
  if (e.code === 'KeyF') {
    const craft = nearbyBoardingCraft();
    if (craft) boardDockedCraft(craft.id);
    else setWalking(!walking);
  }
  if (walking && crewHealth > 0 && e.code === 'KeyE') {
    if (e.shiftKey) repairNearestDoor();
    else { const d = nearestDoor(); if (d) toggleDoor(d.id); }
  }
  if (walking && crewHealth > 0 && e.code === 'Space') useNearestVerticalHatch();
  if (walking && crewHealth > 0 && e.code === 'KeyX') {
    const occupied = roomAt(layout, player.x, player.z, player.deck);
    if (occupied) extinguishRoomById(occupied.id);
    else notice('Extinguisher unavailable: crew position is outside known compartments.');
  }
  if (walking && crewHealth > 0 && e.code === 'KeyV') {
    const occupied = roomAt(layout, player.x, player.z, player.deck);
    if (occupied) toggleRoomVentById(occupied.id);
    else notice('Vent control unavailable: crew position is outside known compartments.');
  }
  if (walking && crewHealth > 0 && e.code === 'KeyR') {
    const occupied = roomAt(layout, player.x, player.z, player.deck);
    if (occupied) repairRoomById(occupied.id, e.shiftKey ? 'hull' : 'component');
    else notice('Repair unavailable: crew position is outside known compartments.');
  }
});
window.addEventListener('keyup', e => {
  if (keys.delete(e.code) && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) refreshTurn();
});
window.addEventListener('blur', () => { pointerLockGeneration++; cancelAllInput(); });
document.addEventListener('pointerlockchange', () => {
  pointerLockGeneration++; cancelAllInput();
  if ((!walking || previewBlocked()) && view && document.pointerLockElement === view.renderer.domElement) document.exitPointerLock();
  if(!previewBlocked()&&walking&&view&&document.pointerLockElement===view.renderer.domElement){hazardInspectionHold=false;const occupied=roomAt(layout,player.x,player.z,player.deck)?.id;if(occupied){selected=occupied;updateDoors();updateUI();}}
});
document.addEventListener('mousemove', e => {
  if (previewBlocked() || !walking || document.pointerLockElement !== view?.renderer.domElement) return;
  player.yaw -= e.movementX * 0.002; player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - e.movementY * 0.002)); syncCamera();
});
if (view) {
  const activeView = view;
  const canvas = activeView.renderer.domElement;
  canvas.addEventListener('keydown', event => {
    if (event.code !== 'PageUp' && event.code !== 'PageDown') return;
    if (!view || walking || previewBlocked() || !view.controls.enabled || view.renderer.getContext().isContextLost()
      || event.target !== canvas || document.activeElement !== canvas || event.ctrlKey || event.metaKey || event.altKey) return;
    const scale = event.code === 'PageUp' ? 0.9 : 1 / 0.9;
    view.camera.position.sub(view.controls.target).multiplyScalar(scale).add(view.controls.target);
    view.controls.update();
    event.preventDefault();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    previewState = 'lost'; paused = true; accumulator = 0; last = performance.now();
    setWalking(false); cancelAllInput(); activeView.controls.enabled = false;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    el<HTMLButtonElement>('walk').disabled = true;
    el<HTMLButtonElement>('pause').disabled = true;
    el('pause').textContent = 'Resume simulation';
    const message = '3D view unavailable: WebGL context lost. Simulation and crew exposure are paused. Deck-plan inspection, repairs and JSON export remain available.';
    const panel = el('render-error'); panel.hidden = false; panel.textContent = message;
    previewStatus(message); updateUI();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    pointerLockGeneration++;
    previewState = 'recovering'; paused = true; accumulator = 0; last = performance.now();
    cancelAllInput(); activeView.controls.enabled = false;
    el<HTMLButtonElement>('walk').disabled = true;
    el<HTMLButtonElement>('pause').disabled = true;
    const message = 'Restoring the 3D view. Waiting for a successful frame; simulation and crew exposure remain paused.';
    el('render-error').hidden = false; el('render-error').textContent = message;
    previewStatus(message); updateUI();
  });
  let downX = 0, downY = 0;
  activeView.renderer.domElement.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
  activeView.renderer.domElement.addEventListener('click', e => {
    if (previewBlocked()) return;
    if (walking) {
      if (crewHealth > 0) {
        const request = ++pointerLockGeneration, noticeAtStart = noticeRevision;
        void canvas.requestPointerLock()?.catch(() => {
          if (request !== pointerLockGeneration || !walking || previewBlocked()
            || document.pointerLockElement === canvas || noticeRevision !== noticeAtStart) return;
          notice('Mouse capture was declined. Click the scene again to walk.');
        });
      }
    }
    else if (Math.hypot(e.clientX - downX, e.clientY - downY) < 5) { const id = activeView.pick(e.clientX, e.clientY); if (id) { selected = id; updateDoors(); } }
  });
  new ResizeObserver(() => activeView.resize()).observe(el('viewport'));
  const kitURL = query.get('kit') || new URL('./assets/spaceship/spacecraft-kit.glb', location.href).href;
  if (query.get('kit') !== 'off') void activeView.loadKit(kitURL).then(count => { el('kit-status').textContent = count ? `Blender kit / ${count} modules` : 'Procedural kit / no matching art modules'; }).catch(error => { el('kit-status').textContent = error instanceof ShipKitInstallationError ? `Blender kit / ${error.message}` : 'Procedural kit / optional GLB unavailable'; });
}

function movePlayer(dt: number) {
  if (previewBlocked() || !walking || !view) return;
  if (crewHealth > 0 && document.pointerLockElement === view.renderer.domElement) {
    let forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS')), strafe = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const norm = Math.hypot(forward, strafe);
    if (norm) {
      forward /= norm; strafe /= norm;
      const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5.6 : 3.1;
      const sinYaw = Math.sin(player.yaw), cosYaw = Math.cos(player.yaw);
      const dx = (-sinYaw * forward + cosYaw * strafe) * speed * dt;
      const dz = (-cosYaw * forward - sinYaw * strafe) * speed * dt;
      const moved=moveCrewWithCollision(layout,state.doors,player.x,player.z,dx,dz,(x,z)=>canOccupyPlayerPosition(x,z,state.doors,layout,player.deck),player.deck);
      player.x=moved.x;player.z=moved.z;
    }
  }
  const id = roomAt(layout, player.x, player.z, player.deck)?.id;
  if (id && document.pointerLockElement === view.renderer.domElement&&!hazardInspectionHold) selected = id;
  const occupiedRoomId = id || selected;
  const room = state.rooms.get(occupiedRoomId)!;
  if (!paused) crewHealth = advanceCrewHealth(crewHealth, room, dt);
  const d = nearestDoor();
  const boardable = nearbyBoardingCraft();
  const inHangarWithCraft = importedBlueprint?.design.dockedCraft.some(craft => roomAt(layout, player.x, player.z, player.deck)?.id === craft.bayModuleId);
  const promptElement = el('walk-prompt');
  const doorState = d ? state.doors.get(d.id) : undefined;
  const repairPrompt = 'X extinguish occupied room · V toggle occupied room vent · R repair current component · Shift+R repair current hull';
  const doorRepairPrompt = 'Shift+E repair nearest bulkhead';
  const boardingPrompt = boardable ? `F · Board ${boardable.name}` : inHangarWithCraft ? 'Walk to a cyan BOARD marker beside the craft' : '';
  const hatchPrompt = d?.axis === 'vertical' ? `Space · Use hatch to Deck ${((roomSpecsById.get(d.a)?.deck ?? 0) === player.deck ? (roomSpecsById.get(d.b)?.deck ?? 0) : (roomSpecsById.get(d.a)?.deck ?? 0)) + 1}` : '';
  const prompt = crewHealth === 0 ? 'Crew incapacitated. Recover at bridge for immediate recovery. Gradual recovery can occur in breathable, low-fire air while Walk aboard mode is active and the simulation is running.'
    : document.pointerLockElement !== view.renderer.domElement ? `Click scene to capture mouse and walk · Esc releases mouse${boardable ? ` · F board ${boardable.name}` : ''}`
      : doorState?.health === 0 ? `Bulkhead failed open · ${hatchPrompt ? `${hatchPrompt} · ` : ''}${doorRepairPrompt} · ${repairPrompt}${boardingPrompt ? ` · ${boardingPrompt}` : ''}`
        : doorState ? `E · ${doorState.open ? 'Close' : 'Open'} nearest bulkhead · ${hatchPrompt ? `${hatchPrompt} · ` : ''}${doorRepairPrompt} · ${repairPrompt}${boardingPrompt ? ` · ${boardingPrompt}` : ''}`
          : d ? `Nearest bulkhead state unavailable · ${repairPrompt}${boardingPrompt ? ` · ${boardingPrompt}` : ''}`
      : `${roomSpecsById.get(occupiedRoomId)!.name} · ${hatchPrompt ? `${hatchPrompt} · ` : ''}${repairPrompt}${boardingPrompt ? ` · ${boardingPrompt}` : ' · F cutaway'}`;
  if (promptElement.textContent !== prompt) promptElement.textContent = prompt;
  syncBoardingControls();
  syncCamera();
}
function updateMeter(id: 'fire' | 'fuel' | 'hull' | 'component', value: number) {
  const progress = el<HTMLProgressElement>(id), belowOnePercent = value > 0 && value < 1;
  if (!progress.hasAttribute('value') || progress.value !== value) progress.value = value;
  if (belowOnePercent) {
    if (progress.getAttribute('aria-valuetext') !== 'Less than 1 percent') progress.setAttribute('aria-valuetext', 'Less than 1 percent');
  } else if (progress.hasAttribute('aria-valuetext')) progress.removeAttribute('aria-valuetext');
  const caption = el(`${id}-value`), text = belowOnePercent ? '<1%' : `${Math.round(value)}%`;
  if (caption.textContent !== text) caption.textContent = text;
}
let lastShipHazardSummary = '';
function roomHazardCategories(room:Parameters<typeof breathable>[0],roomId:string){
  const categories:string[]=[];
  if(room.fire>0)categories.push('fire');
  if(!breathable(room))categories.push('unsafe atmosphere');
  if(room.vent)categories.push('open vent');
  if(room.breach)categories.push('hull breach');
  if(room.componentHealth===0)categories.push('failed component');
  if(layout.doors.some(door=>(door.a===roomId||door.b===roomId)&&state.doors.get(door.id)?.health===0))categories.push('failed bulkhead');
  return categories;
}
function syncHazardButtons(){
  const disabled=!layout.rooms.some(spec=>{const room=state.rooms.get(spec.id);return room&&roomHazardCategories(room,spec.id).length>0;});
  for(const id of ['inspect-next-hazard','inspect-previous-hazard']){const button=el<HTMLButtonElement>(id);if(button.disabled!==disabled)button.disabled=disabled;}
}
function inspectHazard(direction:1|-1){
  const currentIndex=layout.rooms.findIndex(room=>room.id===selected);
  const startIndex=currentIndex<0?(direction===1?-1:0):currentIndex;
  for(let offset=1;offset<=layout.rooms.length;offset++){
    const spec=layout.rooms[((startIndex+direction*offset)%layout.rooms.length+layout.rooms.length)%layout.rooms.length];
    if(!spec)continue;
    const room=state.rooms.get(spec.id),categories=room?roomHazardCategories(room,spec.id):[];
    if(!room||!categories.length)continue;
    selected=spec.id;
    hazardInspectionHold=walking&&!!view&&document.pointerLockElement===view.renderer.domElement;
    updateDoors();updateUI();
    notice(`Inspecting ${spec.name}: ${categories.join(', ')}.${categories.includes('open vent')?' An open vent valve can be intentional while venting; gas escapes while the simulation runs. Close the valve when venting is complete.':''}${categories.includes('failed bulkhead')?' Use Repair doors to restore connected failed bulkheads.':''}${categories.includes('failed component')?' Use Repair component to restore this room’s failed component.':''}${categories.includes('hull breach')?' Use Repair hull to reach at least 75% hull integrity and seal the breach.':''} Crew position and walking mode are unchanged.`);
    return;
  }
  syncHazardButtons();notice('No ship hazards to inspect.');
}
function updateShipHazardSummary() {
  let fires=0,unsafeAtmospheres=0,openVents=0,hullBreaches=0,failedComponents=0;
  for(const spec of layout.rooms){
    const room=state.rooms.get(spec.id);
    if(!room)continue;
    if(room.fire>0)fires++;
    if(!breathable(room))unsafeAtmospheres++;
    if(room.vent)openVents++;
    if(room.breach)hullBreaches++;
    if(room.componentHealth===0)failedComponents++;
  }
  let failedBulkheads=0;
  for(const door of state.doors.values())if(door.health===0)failedBulkheads++;
  const summary=`Ship-wide hazards · Fires ${fires} · Unsafe atmospheres ${unsafeAtmospheres} · Open vents ${openVents} · Hull breaches ${hullBreaches} · Failed bulkheads ${failedBulkheads} · Failed components ${failedComponents}`;
  if(summary!==lastShipHazardSummary){el('ship-hazards').textContent=summary;lastShipHazardSummary=summary;}
  const closeVentsButton = el<HTMLButtonElement>('close-all-vents'), closeVentsDisabled = openVents === 0;
  if (closeVentsButton.disabled !== closeVentsDisabled) closeVentsButton.disabled = closeVentsDisabled;
  syncHazardButtons();
}
let lastShipMaintenanceSummary = '';
function roomMaintenanceCategories(room:Parameters<typeof breathable>[0],roomId:string){
  const categories:string[]=[];
  if(room.componentHealth<100)categories.push('damaged component');
  if(room.hull<100)categories.push('hull damage');
  if(layout.doors.some(door=>(door.a===roomId||door.b===roomId)&&(state.doors.get(door.id)?.health??100)<100))categories.push('damaged bulkhead');
  return categories;
}
function syncNextMaintenanceButton(){
  const disabled=!layout.rooms.some(spec=>{const room=state.rooms.get(spec.id);return room&&(room.componentHealth<100||room.hull<100||layout.doors.some(door=>(door.a===spec.id||door.b===spec.id)&&(state.doors.get(door.id)?.health??100)<100));});
  for(const id of ['inspect-next-maintenance','inspect-previous-maintenance']){const button=el<HTMLButtonElement>(id);if(button.disabled!==disabled)button.disabled=disabled;}
}
function inspectMaintenance(direction:1|-1){
  const currentIndex=layout.rooms.findIndex(room=>room.id===selected);
  const startIndex=currentIndex<0?(direction===1?-1:0):currentIndex;
  for(let offset=1;offset<=layout.rooms.length;offset++){
    const spec=layout.rooms[((startIndex+direction*offset)%layout.rooms.length+layout.rooms.length)%layout.rooms.length];
    if(!spec)continue;
    const room=state.rooms.get(spec.id),categories=room?roomMaintenanceCategories(room,spec.id):[];
    if(!room||!categories.length)continue;
    selected=spec.id;
    hazardInspectionHold=walking&&!!view&&document.pointerLockElement===view.renderer.domElement;
    updateDoors();updateUI();
    notice(`Inspecting maintenance in ${spec.name}: ${categories.join(', ')}.${categories.includes('damaged component')?' Use Repair component until component health reaches 100%.':''}${categories.includes('hull damage')?' Use Repair hull until hull integrity reaches 100%; sealing a breach at 75% still leaves hull damage.':''}${categories.includes('damaged bulkhead')?' Use Repair doors to restore connected damaged bulkheads.':''} Crew position and walking mode are unchanged.`);
    return;
  }
  syncNextMaintenanceButton();notice('No ship maintenance to inspect. Components, hull and bulkheads are fully repaired.');
}
function updateShipMaintenanceSummary(){
  let damagedComponents=0,hullDamagedRooms=0;
  for(const spec of layout.rooms){
    const room=state.rooms.get(spec.id);
    if(!room)continue;
    if(room.componentHealth<100)damagedComponents++;
    if(room.hull<100)hullDamagedRooms++;
  }
  let damagedBulkheads=0;
  for(const door of state.doors.values())if(door.health<100)damagedBulkheads++;
  const summary=`Ship-wide maintenance · Damaged components ${damagedComponents} · Hull-damaged rooms ${hullDamagedRooms} · Damaged bulkheads ${damagedBulkheads}`;
  if(summary!==lastShipMaintenanceSummary){el('ship-maintenance').textContent=summary;lastShipMaintenanceSummary=summary;}
  syncNextMaintenanceButton();
}
function reachableAtmosphereRooms(originId: string) {
  // Topology only: open paths permit transport, but do not imply equalized gas or safe passage.
  const reachable = new Set([originId]), pending = [originId];
  for (let index = 0; index < pending.length; index++) {
    const roomId = pending[index];
    for (const spec of layout.doors) {
      if (spec.a !== roomId && spec.b !== roomId) continue;
      const door = state.doors.get(spec.id)!;
      if (!(door.open || door.health === 0)) continue;
      const otherId = spec.a === roomId ? spec.b : spec.a;
      if (reachable.has(otherId)) continue;
      reachable.add(otherId); pending.push(otherId);
    }
  }
  return reachable;
}
function atmosphereSourceCategories(room: Parameters<typeof breathable>[0]) {
  const categories: string[] = [];
  if (room.vent) categories.push('open vent');
  if (room.breach) categories.push('hull breach');
  if (room.fire > 0) categories.push('fire');
  return categories;
}
function inspectAtmosphereSource(roomId: string, expectedCategories: string[]) {
  const spec = layout.rooms.find(room => room.id === roomId), room = state.rooms.get(roomId);
  const categories = room ? atmosphereSourceCategories(room) : [];
  if (!spec || !reachableAtmosphereRooms(selected).has(roomId) || !categories.length
    || categories.join('|') !== expectedCategories.join('|')) {
    updateUI();
    notice('This atmosphere-network source changed or is no longer connected. The source controls have been refreshed; choose a current source to inspect.');
    return;
  }
  selected = roomId;
  hazardInspectionHold = walking && !!view && document.pointerLockElement === view.renderer.domElement;
  updateDoors(); updateUI();
  notice(`Inspecting ${spec.name}: ${categories.join(', ')}.${categories.includes('open vent') ? ' An open vent valve can be intentional while venting; gas escapes while the simulation runs. Close the valve when venting is complete.' : ''} Crew position and walking mode are unchanged.`);
}
let atmosphereNetworkSourcesSignature = '';
let atmosphereNetworkMeasurementsSignature = '';
function updateAtmosphereNetwork() {
  const reachable = reachableAtmosphereRooms(selected);
  const rooms = layout.rooms.filter(spec => reachable.has(spec.id));
  const measurements = rooms.map(spec => {
    const room = state.rooms.get(spec.id)!;
    return { label: `${spec.id} (${spec.name})`, pressure: (room.pressure * 101.3).toFixed(1),
      oxygen: (room.oxygen * 101.3).toFixed(1), co2: (room.co2 * 760).toFixed(2), breathable: breathable(room) ? 'Meets criteria' : 'Does not meet criteria' };
  });
  const measurementsSignature = JSON.stringify(measurements);
  if (measurementsSignature !== atmosphereNetworkMeasurementsSignature) {
    atmosphereNetworkMeasurementsSignature = measurementsSignature;
    const rows = measurements.map(measurement => {
      const row = document.createElement('tr'), heading = document.createElement('th');
      heading.scope = 'row'; heading.textContent = measurement.label; row.append(heading);
      for (const text of [measurement.pressure, measurement.oxygen, measurement.co2, measurement.breathable]) {
        const cell = document.createElement('td'); cell.textContent = text; row.append(cell);
      }
      return row;
    });
    el('atmosphere-network-measurements').replaceChildren(...rows);
  }
  const roomLabels = rooms.map(spec => `${spec.id} (${spec.name})`);
  const connections = rooms.length === 1
    ? 'No open connection to other compartments.'
    : `${rooms.length} compartments reachable through open or failed-open bulkheads.`;
  const summary = `${connections} Reachable set, including the selected compartment: ${roomLabels.join('; ')}.`;
  const sourceRooms: { spec: (typeof layout.rooms)[number]; categories: string[] }[] = [];
  for (const spec of rooms) {
    const room = state.rooms.get(spec.id)!;
    const categories = atmosphereSourceCategories(room);
    if (categories.length) sourceRooms.push({ spec, categories });
  }
  const sources = sourceRooms.map(({ spec, categories }) => `${spec.id} (${spec.name}): ${categories.join(', ')}`);
  const sourceSummary = sources.length
    ? `Reachable vent, breach and fire sources: ${sources.join('; ')}.`
    : 'No active vents, hull breaches or fires in this reachable set.';
  for (const [id, text] of [['atmosphere-network-rooms', summary], ['atmosphere-network-sources', sourceSummary]]) {
    const target = el(id);
    if (target.textContent !== text) target.textContent = text;
  }
  const signature = JSON.stringify(sourceRooms.map(({ spec, categories }) => [spec.id, spec.name, categories]));
  if (signature !== atmosphereNetworkSourcesSignature) {
    atmosphereNetworkSourcesSignature = signature;
    const controls = el('atmosphere-network-inspect');
    controls.replaceChildren(...sourceRooms.map(({ spec, categories }) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = `Inspect ${spec.name} (${categories.join(', ')})`;
      button.addEventListener('click', () => inspectAtmosphereSource(spec.id, categories));
      return button;
    }));
  }
}
const pendingDeckPlanExportCleanups = new Set<() => void>();
window.addEventListener('pagehide', () => {
  for (const cleanup of pendingDeckPlanExportCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other layout exports. */ }
  }
});
el('download-deck-plan').addEventListener('click', () => {
  const status = el('deck-plan-download-status');
  let url: string | undefined, anchor: HTMLAnchorElement | undefined, timer: number | undefined, released = false;
  const cleanup = () => {
    if (released) return;
    released = true; pendingDeckPlanExportCleanups.delete(cleanup);
    try { anchor?.remove(); }
    finally {
      try { if (timer !== undefined) window.clearTimeout(timer); }
      finally { if (url !== undefined) URL.revokeObjectURL(url); }
    }
  };
  status.textContent = 'Preparing applied layout-only SVG…';
  try {
    const svg = serializeDeckPlan(layout);
    let hash = 2166136261;
    for (let i = 0; i < layout.seed.length; i++) hash = Math.imul(hash ^ layout.seed.charCodeAt(i), 16777619);
    const slug = layout.seed.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 40) || 'ship';
    const filename = `spaceship-deck-plan-v${layout.version}-${slug}-${(hash >>> 0).toString(16).padStart(8, '0')}.svg`;
    url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    pendingDeckPlanExportCleanups.add(cleanup);
    timer = window.setTimeout(cleanup, 1000);
    anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.hidden = true;
    document.body.append(anchor); anchor.click(); anchor.remove(); anchor = undefined;
    status.textContent = `Download requested: ${filename}. Applied layout only; no current systems, crew position or artwork.`;
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the export failure feedback. */ }
    status.textContent = `Deck plan download failed: ${error instanceof Error ? error.message : String(error)}. Retry the layout export.`;
  }
});
const pendingSystemsExportCleanups = new Set<() => void>();
window.addEventListener('pagehide', () => {
  for (const cleanup of pendingSystemsExportCleanups) {
    try { cleanup(); } catch { /* Continue releasing the other requests. */ }
  }
});
function exportSystemsSnapshot() {
  const exportSeed = layout.seed, exportElapsed = state.elapsed;
  const status = el('export-systems-status');
  let url: string | undefined, download: HTMLAnchorElement | undefined, revokeTimer: number | undefined, released = false;
  const cleanup = () => {
    if (released) return;
    released = true;
    pendingSystemsExportCleanups.delete(cleanup);
    try {
      download?.remove(); download = undefined;
    } finally {
      try {
        if (revokeTimer !== undefined) window.clearTimeout(revokeTimer);
      } finally {
        if (url !== undefined) URL.revokeObjectURL(url);
      }
    }
  };
  status.textContent = 'Preparing diagnostic snapshot…';
  try {
    const snapshot={
      format:'universe-atlas-spaceship-lab-diagnostic',formatVersion:4,snapshotKind:'diagnostic-only',
      layout:{version:layout.version,seed:exportSeed,widthM:layout.width,lengthM:layout.length,rooms:layout.rooms.map(room=>({...room})),doors:layout.doors.map(door=>({...door}))},
      simulation:{elapsedSeconds:exportElapsed,paused,rooms:layout.rooms.map(spec=>{const room=state.rooms.get(spec.id)!;return {id:spec.id,name:spec.name,component:spec.component,pressureNormalized:room.pressure,pressureKPa:room.pressure*101.3,oxygenPartialPressureNormalized:room.oxygen,oxygenPartialPressureKPa:room.oxygen*101.3,oxygenPercentDisplay:oxygenPercent(room),co2PartialPressureNormalized:room.co2,co2PartialPressureKPa:room.co2*101.3,co2PartialPressureMmHg:room.co2*760,fire:room.fire,fuel:room.fuel,hullPercent:room.hull,breach:room.breach,ventOpen:room.vent,componentHealthPercent:room.componentHealth,spread:room.spread};}),doors:layout.doors.map(spec=>{const door=state.doors.get(spec.id)!;return {id:spec.id,a:spec.a,b:spec.b,open:door.open,effectiveOpen:door.open||door.health===0,failed:door.health===0,healthPercent:door.health};})},
      helm:{throttleFraction:state.throttle,speedMps:state.speed,distanceM:state.distance,headingRadians:state.heading,turnInput:state.turn,lifeSupportEnabled:state.lifeSupportEnabled},
      crew:{healthPercent:crewHealth,walking,selectedRoomId:selected,occupiedRoomId:roomAt(layout,player.x,player.z,player.deck)?.id??null,pointerLocked:!!view&&document.pointerLockElement===view.renderer.domElement,player:{xM:player.x,zM:player.z,deck:player.deck,yawRadians:player.yaw,pitchRadians:player.pitch}},
      routeGuidance:{destinationRoomId:routeDestinationId,avoidHazardousIntermediateRooms},
      containmentDrill:containmentDrill?{roomId:containmentDrill.roomId,depressurizationRecorded:containmentDrill.depressurized,objectives:containmentDrillObjectives(layout,state,containmentDrill)}:null,
      units:{roomPressure:'pressureNormalized is relative to 101.3 kPa; pressureKPa is derived by multiplying by 101.3.',oxygen:'oxygenPartialPressureNormalized is oxygen partial pressure relative to 101.3 kPa; oxygenPartialPressureKPa is derived by multiplying by 101.3. oxygenPercentDisplay equals 100 * oxygen partial pressure / total room pressure only when pressureNormalized > 0.001; otherwise it is 0.',carbonDioxide:'co2PartialPressureNormalized is carbon-dioxide partial pressure relative to 101.3 kPa; co2PartialPressureKPa multiplies by 101.3 and co2PartialPressureMmHg multiplies by 760.',fireAndFuel:'fire and fuel are normalized 0–1 values.',hullAndComponentHealth:'percent, 0–100.',throttleAndTurn:'throttleFraction is 0–1; turnInput is -1–1.',distance:'metres.',speed:'metres per second.',headingAndPlayerAngles:'radians.',elapsedTime:'seconds.',spread:'internal fire-spread accumulator with no physical unit.'},
      limitations:['Diagnostic snapshot only; no import or exact replay is provided.','Optional Blender GLB and other visual assets are not embedded.'],
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    url = URL.createObjectURL(blob);
    pendingSystemsExportCleanups.add(cleanup);
    download = document.createElement('a');
    const safeSeed = exportSeed.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 60) || 'ship';
    download.href = url; download.download = `spaceship-${safeSeed}-systems.json`; download.hidden = true;
    revokeTimer = window.setTimeout(cleanup, 1000);
    document.body.append(download);
    try { download.click(); } finally { download?.remove(); download = undefined; }
    status.textContent = `Download requested · Diagnostic snapshot · ${exportSeed} · ${Math.floor(exportElapsed)} s elapsed.`;
  } catch (error) {
    try { cleanup(); } catch { /* Preserve the request failure in the visible status. */ }
    status.textContent = `Diagnostic snapshot request failed · ${exportSeed} · ${Math.floor(exportElapsed)} s elapsed: ${error instanceof Error ? error.message : String(error)}. Try exporting again.`;
  }
}
const drillChecklistRows = [
  ['isolated', 'Isolate Cargo hold: close all connected, functioning bulkheads.'],
  ['depressurized', 'Demonstrate controlled depressurization: reach ≤5.1 kPa with its vent open (recorded).'],
  ['extinguished', 'Extinguish the Cargo hold fire.'],
  ['atmosphereRecovered', 'Recover breathable air: vent closed and no hull breach.'],
  ['repaired', 'Repair its component, hull and connected bulkheads to 100%.'],
] as const;
const drillChecklistItems = drillChecklistRows.map(() => document.createElement('li'));
el('drill-checklist').replaceChildren(...drillChecklistItems);
function updateContainmentDrill() {
  const drillCaption = containmentDrill ? 'Restart containment drill' : 'Start containment drill';
  if (el('start-drill').textContent !== drillCaption) el('start-drill').textContent = drillCaption;
  const inspectDrillButton = el<HTMLButtonElement>('inspect-drill-compartment');
  const drillRoomId = containmentDrill?.roomId;
  const inspectDrillDisabled = !drillRoomId || !roomSpecsById.has(drillRoomId) || !state.rooms.has(drillRoomId) || drillRoomId === selected;
  if (inspectDrillButton.disabled !== inspectDrillDisabled) inspectDrillButton.disabled = inspectDrillDisabled;
  const checklist = el('drill-checklist'), checklistHidden = !containmentDrill;
  if (checklist.hidden !== checklistHidden) checklist.hidden = checklistHidden;
  let text = 'No active containment drill.';
  if (containmentDrill) {
    const objectives = containmentDrillObjectives(layout, state, containmentDrill);
    containmentDrill.depressurized = objectives.depressurized;
    let count = 0;
    drillChecklistRows.forEach(([key, label], index) => {
      const value = `${objectives[key] ? '✓ Met' : '○ Pending'} · ${label}`;
      if (drillChecklistItems[index]!.textContent !== value) drillChecklistItems[index]!.textContent = value;
      if (objectives[key]) count++;
    });
    text = objectives.complete ? 'Compartment recovered · Cargo hold. All five objectives are currently met.'
      : `Containment drill · Cargo hold · ${count}/5 objectives met. Recovery conditions update live; the vent-pressure demonstration stays recorded.`;
  }
  if (el('drill-status').textContent !== text) el('drill-status').textContent = text;
}
function updateUI() {
  syncBoardingControls();
  syncAdvanceSecond();
  updateContainmentDrill();
  const room = state.rooms.get(selected)!, spec = roomSpecsById.get(selected)!;
  updateShipHazardSummary();
  updateShipMaintenanceSummary();
  updateAtmosphereNetwork();
  if (el('room-name').textContent !== spec.name) el('room-name').textContent = spec.name;
  const roomSystemText = `${spec.component.replace('-', ' ').toUpperCase()} / SANDBOX REMOTE CONTROLS`;
  if (el('room-system').textContent !== roomSystemText) el('room-system').textContent = roomSystemText;
  const crewRoom = roomAt(layout, player.x, player.z, player.deck);
  const routeButton = el<HTMLButtonElement>('set-route-destination');
  const routeCaption = routeDestinationId === selected ? 'Route destination set' : 'Set as route destination';
  if (routeButton.textContent !== routeCaption) routeButton.textContent = routeCaption;
  const routeDisabled = routeDestinationId === selected;
  if (routeButton.disabled !== routeDisabled) routeButton.disabled = routeDisabled;
  const inspectRouteButton = el<HTMLButtonElement>('inspect-route-destination');
  const routeDestinationAvailable = !!routeDestinationId && roomSpecsById.has(routeDestinationId) && state.rooms.has(routeDestinationId);
  const inspectRouteDisabled = !routeDestinationAvailable || routeDestinationId === selected;
  if (inspectRouteButton.disabled !== inspectRouteDisabled) inspectRouteButton.disabled = inspectRouteDisabled;
  const clearRouteButton = el<HTMLButtonElement>('clear-route-destination'), clearRouteDisabled = routeDestinationId === null;
  if (clearRouteButton.disabled !== clearRouteDisabled) clearRouteButton.disabled = clearRouteDisabled;
  const routeStatus = el('compartment-route');
  let routeText = !routeDestinationId
    ? 'No compartment route destination set.'
    : !routeDestinationAvailable
      ? 'Pinned route destination unavailable. Pin a current compartment or clear the route.'
      : !crewRoom
      ? 'Crew location unavailable; route not calculated.'
      : (() => {
          let excludedRoomIds: Set<string> | undefined;
          if (avoidHazardousIntermediateRooms) {
            excludedRoomIds = new Set<string>();
            for (const [id, room] of state.rooms) if (room.fire > 0 || !breathable(room)) excludedRoomIds.add(id);
          }
          excludedRoomIds?.delete(crewRoom.id);
          excludedRoomIds?.delete(routeDestinationId);
          const path = compartmentRoute(layout, state.doors, crewRoom.id, routeDestinationId, excludedRoomIds);
          const hazards = (path ?? [...new Set([crewRoom.id, routeDestinationId])]).flatMap(id => {
            const room = state.rooms.get(id)!;
            const active: string[] = [];
            if (room.fire > 0) active.push('fire');
            if (!breathable(room)) active.push('unsafe atmosphere');
            return active.length ? [`${roomSpecsById.get(id)!.name}: ${active.join(', ')}`] : [];
          });
          if (!path) return `${avoidHazardousIntermediateRooms ? 'No open-bulkhead route meets the current hazard filter' : 'No open-bulkhead route'} from ${crewRoom.name} to ${roomSpecsById.get(routeDestinationId)?.name ?? 'destination'}.${hazards.length ? ` Current endpoint hazards: ${hazards.join('; ')}.` : ''} Doors are never opened automatically.`;
          const names = path.map(id => roomSpecsById.get(id)?.name ?? id);
          return `Compartment route (crew → destination): ${names.join(' → ')}.${avoidHazardousIntermediateRooms ? ' Hazardous intermediate rooms excluded; start and destination remain allowed.' : ''}${hazards.length ? ` Current hazards: ${hazards.join('; ')}.` : ' No current fire or unsafe atmosphere on this route.'} Route follows current bulkhead states and is not a geometric passage or safety guarantee.`;
        })();
  if (routeStatus.textContent !== routeText) routeStatus.textContent = routeText;
  const pressureHtml = `${(room.pressure * 101.3).toFixed(1)} <em>kPa</em>`;
  if (el('pressure').innerHTML !== pressureHtml) el('pressure').innerHTML = pressureHtml;
  const oxygenHtml = `${oxygenPercent(room).toFixed(1)} <em>%</em>`;
  if (el('oxygen').innerHTML !== oxygenHtml) el('oxygen').innerHTML = oxygenHtml;
  const co2Html = `${(room.co2 * 760).toFixed(2)} <em>mmHg</em>`;
  if (el('co2').innerHTML !== co2Html) el('co2').innerHTML = co2Html;
  const atmospherePressureText = `${ATMOSPHERE_REQUIREMENT_LABELS[0]}: ${room.pressure > BREATHABLE_THRESHOLDS.pressure ? 'PASS' : 'FAIL'}.`;
  if (el('atmosphere-pressure-check').textContent !== atmospherePressureText) el('atmosphere-pressure-check').textContent = atmospherePressureText;
  const atmosphereOxygenText = `${ATMOSPHERE_REQUIREMENT_LABELS[1]}: ${room.oxygen > BREATHABLE_THRESHOLDS.oxygen ? 'PASS' : 'FAIL'}.`;
  if (el('atmosphere-oxygen-check').textContent !== atmosphereOxygenText) el('atmosphere-oxygen-check').textContent = atmosphereOxygenText;
  const atmosphereCo2Text = `${ATMOSPHERE_REQUIREMENT_LABELS[2]}: ${room.co2 < BREATHABLE_THRESHOLDS.co2 ? 'PASS' : 'FAIL'}.`;
  if (el('atmosphere-co2-check').textContent !== atmosphereCo2Text) el('atmosphere-co2-check').textContent = atmosphereCo2Text;
  const power = systemOutput(layout, state, 'reactor');
  const lifeSupportOutput = systemOutput(layout, state, 'life-support');
  const lifeSupportBlockers: string[] = [];
  if (!state.lifeSupportEnabled) lifeSupportBlockers.push('life support switched off');
  if (power === 0) lifeSupportBlockers.push('reactor output zero');
  if (lifeSupportOutput === 0) lifeSupportBlockers.push('life-support component output zero');
  if (power > 0 && lifeSupportOutput > 0 && lifeSupportOutput * power === 0) lifeSupportBlockers.push('combined support output zero');
  if (room.vent) lifeSupportBlockers.push('selected compartment vent open');
  if (room.breach) lifeSupportBlockers.push('selected compartment hull breached');
  const lifeSupportEligibilityText = lifeSupportBlockers.length
    ? `Local life-support processing blocked: ${lifeSupportBlockers.join('; ')}.`
    : 'Inspected compartment is eligible for local life-support processing.';
  if (el('life-support-eligibility').textContent !== lifeSupportEligibilityText) el('life-support-eligibility').textContent = lifeSupportEligibilityText;
  updateMeter('fire', room.fire * 100); updateMeter('fuel', room.fuel * 100); updateMeter('hull', room.hull); updateMeter('component', room.componentHealth);
  const unmetSupplyRequirements: string[] = [];
  if (!(room.oxygen > FIRE_MAINTENANCE_THRESHOLDS.oxygen)) unmetSupplyRequirements.push(FIRE_SUPPLY_REQUIREMENT_LABELS[0]);
  if (!(room.pressure > FIRE_MAINTENANCE_THRESHOLDS.pressure)) unmetSupplyRequirements.push(FIRE_SUPPLY_REQUIREMENT_LABELS[1]);
  if (!(room.fuel > FIRE_MAINTENANCE_THRESHOLDS.fuel)) unmetSupplyRequirements.push('combustible room material > 0');
  const supplyAvailable = hasFireSupply(room);
  const fireTrend = room.fire <= 0 ? 'No active fire.' : supplyAvailable
    ? paused ? 'Active fire; intensity is held while paused.' : 'Active fire; intensity can grow while systems run.'
    : paused ? 'Fire supply is insufficient; intensity is held while paused and decays after resume.'
      : 'Fire supply is insufficient; intensity decays while systems run.';
  const fireSupplyText = `${paused ? 'Paused · ' : ''}${fireTrend} Current supply checks: ${supplyAvailable ? 'all met' : `unmet: ${unmetSupplyRequirements.join('; ')}`}.`;
  if (el('fire-supply-checks').textContent !== fireSupplyText) el('fire-supply-checks').textContent = fireSupplyText;
  if (el('fire-supply-thresholds').textContent !== FIRE_SUPPLY_THRESHOLDS_TEXT) el('fire-supply-thresholds').textContent = FIRE_SUPPLY_THRESHOLDS_TEXT;
  const spreadExposureLabel = room.spread === 0 ? '0' : room.spread < 0.01 ? '<0.01' : room.spread.toFixed(2);
  const exposureText = `Fire-spread exposure: ${spreadExposureLabel} sandbox units · ignition above ${FIRE_SPREAD_IGNITION_THRESHOLD} units`;
  if (el('fire-spread-exposure').textContent !== exposureText) el('fire-spread-exposure').textContent = exposureText;
  const conditionText = `${room.fire > 0 ? 'FIRE · ' : ''}${room.vent ? 'VENT OPEN · ' : ''}${room.breach ? 'HULL BREACH · ' : ''}${breathable(room) ? 'Breathable' : 'UNSAFE ATMOSPHERE'} · O₂ partial ${(room.oxygen * 101.3).toFixed(1)} kPa · CO₂ ${(room.co2 * 760).toFixed(2)} mmHg`;
  if (el('condition').textContent !== conditionText) el('condition').textContent = conditionText;
  const ventCaption = room.vent ? 'Close vent valve' : 'Open vent valve';
  if (el('vent').textContent !== ventCaption) el('vent').textContent = ventCaption;
  const engineCapacity = power * systemOutput(layout, state, 'engines');
  const commandedPropulsion = state.throttle * engineCapacity;
  const lifeSupportText = `Life support: ${state.lifeSupportEnabled ? 'ON' : 'OFF'} / ${Math.round(lifeSupportOutput * power * (state.lifeSupportEnabled ? 100 : 0))}%`;
  if (el('life-support').textContent !== lifeSupportText) el('life-support').textContent = lifeSupportText;
  for (const [id, button] of mapButtons) {
    const r = state.rooms.get(id)!;
    button.classList.toggle('selected', id === selected);
    button.classList.toggle('vacuum', !breathable(r));
    button.classList.toggle('hot', r.fire > 0);
    const pressed = String(id === selected);
    if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    const pressureText = `${(r.pressure * 101.3).toFixed(1)} kPa`;
    const oxygenText = `${oxygenPercent(r).toFixed(1)}% oxygen`;
    const co2Text = `${(r.co2 * 760).toFixed(2)} mmHg carbon dioxide`;
    const fireText = r.fire > 0 ? `fire active (${r.fire < 0.005 ? '<1' : Math.round(r.fire * 100)}%)` : 'no active fire';
    const title = `${Math.round(r.pressure * 101.3)} kPa / ${oxygenText} / ${co2Text} / ${fireText}`;
    if (button.title !== title) button.title = title;
    const accessibleStatus = `${deckCount > 1 ? `Deck ${(roomSpecsById.get(id)!.deck ?? 0) + 1}, ` : ''}${roomSpecsById.get(id)!.name} compartment, ${pressureText}, ${oxygenText}, ${co2Text}, ${breathable(r) ? 'breathable atmosphere' : 'unsafe atmosphere'}, ${fireText}`;
    if (button.getAttribute('aria-label') !== accessibleStatus) button.setAttribute('aria-label', accessibleStatus);
  }
  const throttleText = `${Math.round(state.throttle * 100)}%`;
  if (el('throttle-value').textContent !== throttleText) el('throttle-value').textContent = throttleText;
  const speedText = `${state.speed.toFixed(1)} m/s`;
  if (el('speed').textContent !== speedText) el('speed').textContent = speedText;
  const headingText = `${String(Math.round(state.heading * 180 / Math.PI) % 360).padStart(3, '0')}°`;
  if (el('heading').textContent !== headingText) el('heading').textContent = headingText;
  const distanceText = `${Math.round(state.distance).toLocaleString()} m`;
  if (el('distance').textContent !== distanceText) el('distance').textContent = distanceText;
  const powerText = `${Math.round(power * 100)}% / ${Math.round(engineCapacity * 100)}%`;
  if (el('power').textContent !== powerText) el('power').textContent = powerText;
  const commandedPropulsionText = `${Math.round(commandedPropulsion * 100)}%`;
  if (el('commanded-propulsion').textContent !== commandedPropulsionText) el('commanded-propulsion').textContent = commandedPropulsionText;
  const crewCompartment = roomAt(layout, player.x, player.z, player.deck);
  const inspectCrewButton = el<HTMLButtonElement>('inspect-crew-compartment'), inspectCrewDisabled = !crewCompartment;
  if (inspectCrewButton.disabled !== inspectCrewDisabled) inspectCrewButton.disabled = inspectCrewDisabled;
  const mouseReleased = walking && !!view && document.pointerLockElement !== view.renderer.domElement;
  const exposure = previewBlocked() ? 'Crew exposure paused · 3D preview unavailable'
    : !walking || !view ? `${view ? 'Cutaway inspection' : 'Systems-only inspection'} · Crew exposure inactive`
    : paused ? `Crew exposure paused${mouseReleased ? ' · Mouse released' : ''}`
    : `Atmospheric exposure active${mouseReleased ? ' · Mouse released; exposure continues' : ''}`;
  const healthText = `Crew health ${Math.ceil(crewHealth)}% · No suit · Crew location: ${crewCompartment?.name ?? 'Outside known compartments'} · ${exposure}`;
  if (el('health').textContent !== healthText) el('health').textContent = healthText;
  const rescue = el('rescue'), rescueHidden = crewHealth > 0;
  if (rescue.hidden !== rescueHidden) rescue.hidden = rescueHidden;
  const seconds = Math.floor(state.elapsed); const runtimeText = `${paused ? 'PAUSED' : 'SIM'} ${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  const runtime = el('runtime'); if (runtime.textContent !== runtimeText) runtime.textContent = runtimeText;
  updateDoors();
}
let last = performance.now(), accumulator = 0, uiElapsed = 0;
let pageHidden = false, resetFrameClock = true;
function pageSuspended() { return pageHidden || document.hidden; }
function resetPageFrameClock() {
  pointerLockGeneration++;
  cancelAllInput(); accumulator = 0; uiElapsed = 0;
  if (pageSuspended() && !paused) {
    paused = true;
    el<HTMLButtonElement>('pause').textContent = 'Resume simulation';
    updateUI();
  }
  last = performance.now(); resetFrameClock = true;
}
document.addEventListener('visibilitychange', resetPageFrameClock);
window.addEventListener('pagehide', () => { pageHidden = true; resetPageFrameClock(); });
window.addEventListener('pageshow', () => { pageHidden = false; boardingNavigationPending = false; resetPageFrameClock(); syncBoardingControls(); });
function blockFailedDraw() {
  // A context-loss/restoration handler may already have taken ownership during draw.
  if (!view || previewState !== 'ready') return;
  const contextLost = view.renderer.getContext().isContextLost();
  previewState = contextLost ? 'lost' : 'recovering';
  paused = true; accumulator = 0; uiElapsed = 0; last = performance.now();
  cancelAllInput(); view.controls.enabled = false;
  el<HTMLButtonElement>('walk').disabled = true;
  el<HTMLButtonElement>('pause').disabled = true;
  el('pause').textContent = 'Resume simulation';
  const message = contextLost
    ? '3D view unavailable: WebGL context lost. Simulation and crew exposure are paused. Deck-plan inspection, repairs and JSON export remain available.'
    : 'The 3D view could not draw. Simulation and crew exposure are paused; retrying in cutaway. Deck-plan inspection, repairs and JSON export remain available.';
  const panel = el('render-error'); panel.hidden = false; panel.textContent = message;
  previewStatus(message);
  try { setWalking(false); } catch { /* Logical cutaway and UI gates are applied even if view setup fails. */ }
  updateUI();
}
function frame(now: number) {
  try {
    // A hidden page may still receive RAF callbacks; do no simulation or drawing.
    if (pageSuspended()) { resetPageFrameClock(); return; }
    const dt = resetFrameClock ? 0 : Math.min(0.1, Math.max(0, (now - last) / 1000));
    resetFrameClock = false; last = now;
    if (!paused && !previewBlocked()) {
      refreshTurn();
      if (keys.has('ArrowUp') || keys.has('ArrowDown')) { state.throttle = Math.max(0, Math.min(1, state.throttle + dt * (Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))) * 0.3)); el<HTMLInputElement>('throttle').value = String(state.throttle * 100); }
      accumulator += dt;
      while (accumulator >= SHIP_FIXED_STEP_SECONDS) { advanceShipStep(); accumulator -= SHIP_FIXED_STEP_SECONDS; }
    }
    movePlayer(dt); uiElapsed += dt;
    if (uiElapsed > 0.12) { updateUI(); uiElapsed = 0; }
    if (view && previewState === 'ready') {
      try {
        view.draw(state, selected, now / 1000);
        if (view.renderer.getContext().isContextLost()) blockFailedDraw();
      } catch {
        blockFailedDraw();
      }
    } else if (view && previewState === 'recovering' && !view.renderer.getContext().isContextLost()) {
      try {
        view.draw(state, selected, now / 1000);
        // A second loss can arrive during drawing. It must win over recovery.
        if (previewState === 'recovering' && !view.renderer.getContext().isContextLost()) {
          previewState = 'ready'; paused = true; cancelAllInput(); accumulator = 0; last = performance.now();
          view.controls.enabled = true;
          el<HTMLButtonElement>('walk').disabled = !walkingSupported;
          el<HTMLButtonElement>('pause').disabled = false;
          el('render-error').hidden = true;
          previewStatus('3D view restored. Simulation remains paused. Choose Resume simulation when ready; use Walk aboard to re-enter at your retained crew position.');
          updateUI();
        }
      } catch {
        if (previewState === 'recovering') {
          const message = 'The restored 3D view could not draw yet. Simulation remains paused; retrying. Deck-plan inspection, repairs and JSON export remain available.';
          if (el('renderer-status').textContent !== message) { previewStatus(message); el('render-error').textContent = message; }
        }
      }
    }
  } finally {
    requestAnimationFrame(frame);
  }
}
if (carrierVisit && !returningToCarrier) {
  try {
    const carrierBlueprint = serializeShipDesign(shipDesignToWalkableLayout(JSON.parse(carrierVisit.carrierBlueprint)).design);
    const stored = readCraftStates();
    const entry = stored.value.entries.find(item => item.carrierBlueprint === carrierBlueprint && item.craftId === carrierVisit!.craftId);
    if (entry) {
      // The registry validates every record and both slots before any live state changes.
      if (entry.layoutVersion !== layout.version || entry.layoutSeed !== layout.seed) throw new Error('Saved craft state does not match the current child layout.');
      const live = decodeCheckpoint(entry.liveCheckpoint);
      const saved = entry.savedCheckpoint === null ? undefined : decodeCheckpoint(entry.savedCheckpoint);
      state = cloneShipState(live.ship); Object.assign(player, live.player);
      crewHealth = live.crewHealth; selected = live.selected; checkpoint = saved;
      paused = true; walking = false; hazardInspectionHold = false;
      cancelAllInput(); accumulator = 0; uiElapsed = 0; last = performance.now();
      el<HTMLInputElement>('throttle').value = String(state.throttle * 100);
      syncCheckpointSummary();
      el('checkpoint-status').textContent = saved ? `Craft checkpoint retained at ${saved.ship.elapsed.toFixed(2)} s.` : 'No checkpoint saved for this craft.';
      notice(`Reboarded ${importedBlueprint!.design.name}. Its systems, crew health, position, selected compartment and saved checkpoint restored, paused in cutaway. The craft did not advance while aboard the freighter. Save craft and return to freighter retains this visit's changes.`);
    } else {
      notice(`Boarded ${importedBlueprint!.design.name} for its first saved visit, paused in cutaway. Save craft and return to freighter retains its systems, crew and checkpoint for reboarding.`);
    }
  } catch (error) {
    paused = true;
    notice(`Craft state could not be restored: ${error instanceof Error ? error.message : String(error)} Stored records were retained. This is a fresh craft preview, paused in cutaway. Use Save craft and return to retry; if saving fails, a validated return without saving may be offered.`);
  }
  el('pause').textContent = 'Resume simulation';
}
if (returningToCarrier && carrierVisit) {
  try {
    // Decode both slots completely before changing any live state or the saved slot.
    const live = decodeCheckpoint(carrierVisit.liveCheckpoint);
    const saved = carrierVisit.savedCheckpoint === null ? undefined : decodeCheckpoint(carrierVisit.savedCheckpoint);
    const restoredShip = cloneShipState(live.ship);
    // A successful return is one-shot. Reload may open the design fresh, but must
    // never replay the old systems snapshot over subsequent work in this view.
    if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== carrierVisitPayload) throw new Error('Carrier return data changed before it could be consumed.');
    const previousBlueprint = sessionStorage.getItem(SHIP_BLUEPRINT_KEY);
    let blueprintWritten = false, visitRemoved = false;
    try {
      sessionStorage.setItem(SHIP_BLUEPRINT_KEY, carrierVisit.carrierBlueprint); blueprintWritten = true;
      if (sessionStorage.getItem(SHIP_BLUEPRINT_KEY) !== carrierVisit.carrierBlueprint) throw new Error('Carrier design reload handoff could not be confirmed.');
      sessionStorage.removeItem(CARRIER_VISIT_KEY); visitRemoved = true;
      if (sessionStorage.getItem(CARRIER_VISIT_KEY) !== null) throw new Error('Carrier visit could not be consumed.');
      const canonical = new URL('./spaceship-lab.html?shipBlueprint=1', location.href);
      history.replaceState(history.state, '', canonical.href);
    } catch (error) {
      let rollbackFailed = false;
      if (blueprintWritten) {
        try {
          if (previousBlueprint === null) sessionStorage.removeItem(SHIP_BLUEPRINT_KEY);
          else sessionStorage.setItem(SHIP_BLUEPRINT_KEY, previousBlueprint);
        } catch { rollbackFailed = true; }
      }
      // Release the staged blueprint's extra quota before restoring the larger visit.
      if (visitRemoved) {
        try { sessionStorage.setItem(CARRIER_VISIT_KEY, carrierVisitPayload!); } catch { rollbackFailed = true; }
      }
      throw new Error(`${error instanceof Error ? error.message : String(error)}${rollbackFailed ? ' Return handoff rollback could not be completed.' : ' Return handoff was retained for recovery.'}`);
    }
    state = restoredShip;
    Object.assign(player, live.player);
    crewHealth = live.crewHealth; selected = live.selected;
    checkpoint = saved;
    paused = true; walking = false; hazardInspectionHold = false;
    cancelAllInput(); accumulator = 0; uiElapsed = 0; last = performance.now();
    el<HTMLInputElement>('throttle').value = String(state.throttle * 100);
    el('pause').textContent = 'Resume simulation';
    syncCheckpointSummary();
    el('checkpoint-status').textContent = saved ? `Saved checkpoint retained at ${saved.ship.elapsed.toFixed(2)} s.` : 'No checkpoint saved in this tab.';
    carrierVisit = undefined; carrierVisitPayload = undefined; returningToCarrier = false;
    notice(`Returned to ${importedBlueprint!.design.name}. Freighter systems, crew health, position and selected compartment restored, paused in cutaway. Time aboard the craft did not advance the freighter; route selection cleared. Return snapshot consumed. Reload opens a fresh carrier design and does not replay this saved state.`);
  } catch (error) {
    paused = true;
    el('pause').textContent = 'Resume simulation';
    notice(`Carrier state could not be restored: ${error instanceof Error ? error.message : String(error)} This is a fresh carrier preview, paused in cutaway, not the saved systems state.`);
  }
}
updateUI(); requestAnimationFrame(frame);
