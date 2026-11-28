import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { browserArgs } from './browser-options.mjs';
import { acquireGpuLock } from './helpers/gpu-lock.mjs';
import { generateShip } from '../src/spaceship-lab/layout.ts';
import { createShipState, stepShip } from '../src/spaceship-lab/simulation.ts';

const base = process.env.ATLAS_URL ?? 'http://127.0.0.1:5186/spaceship-lab.html';
const seed = 'checkpoint-roundtrip-identity-20261023';
const layout = generateShip(seed);
const state = createShipState(layout);
const cargo = layout.rooms.find(room => room.name === 'Cargo hold');
assert.ok(cargo, 'the deterministic generated layout includes its Cargo hold');

// Exposure can cross its ignition threshold before the same solver step vents
// away the oxygen needed to ignite. Derive that valid value on this ship.
const exposureState = createShipState(layout);
const exposureDoor = layout.doors.find(door => door.a === cargo.id || door.b === cargo.id);
assert.ok(exposureDoor, 'the generated Cargo hold has a neighboring donor compartment');
const donorId = exposureDoor.a === cargo.id ? exposureDoor.b : exposureDoor.a;
const exposureCargo = exposureState.rooms.get(cargo.id), donor = exposureState.rooms.get(donorId);
assert.ok(exposureCargo && donor);
for (const room of [exposureCargo, donor]) Object.assign(room, { pressure: 0.10001 / 0.21, oxygen: 0.10001 });
Object.assign(exposureCargo, { vent: true, spread: 6.99 });
donor.fire = 1;
exposureState.doors.get(exposureDoor.id).open = true;
exposureState.lifeSupportEnabled = false;
stepShip(layout, exposureState, 0.05);
assert.ok(exposureCargo.spread > 7, 'the actual solver retains exposure above the ignition threshold');
assert.ok(exposureCargo.oxygen < 0.1, 'venting removes ignition oxygen after exposure accumulates');
assert.equal(exposureCargo.fire, 0, 'the oxygen-starved Cargo hold does not ignite');
const retainedSpread = exposureCargo.spread;

const cargoState = state.rooms.get(cargo.id);
assert.ok(cargoState);
Object.assign(cargoState, {
  pressure: 0.4,
  oxygen: 0.08,
  fire: 0.25,
  fuel: 0.75,
  hull: 50,
  breach: true,
  vent: true,
  componentHealth: 40,
  spread: retainedSpread,
});
const [failedDoorSpec, damagedDoorSpec] = layout.doors;
assert.ok(failedDoorSpec && damagedDoorSpec);
const failedDoor = state.doors.get(failedDoorSpec.id), damagedDoor = state.doors.get(damagedDoorSpec.id);
assert.ok(failedDoor && damagedDoor);
Object.assign(failedDoor, { open: true, health: 0 });
Object.assign(damagedDoor, { open: false, health: 65 });
state.elapsed = 123.5;
state.throttle = 0.6;
state.speed = 10.5;
state.distance = 123456;
state.heading = 1.75;
state.turn = 0;
state.lifeSupportEnabled = false;

const checkpoint = {
  format: 'universe-atlas-spaceship-lab-checkpoint',
  formatVersion: 1,
  layout: { version: layout.version, seed },
  ship: {
    ...state,
    rooms: Array.from(state.rooms, ([id, room]) => {
      const { co2: _co2, ...legacyRoom } = room;
      return { id, ...legacyRoom };
    }),
    doors: Array.from(state.doors, ([id, door]) => ({ id, ...door })),
  },
  player: { x: layout.crewSpawn.x, z: layout.crewSpawn.z, yaw: 2.45, pitch: -0.2 },
  crewHealth: 72.5,
  selected: cargo.id,
};

const gpuLock = await acquireGpuLock({ owner: 'spaceship checkpoint roundtrip browser test', capture: false });
let browser;
try {
  browser = await chromium.launch({ headless: true, args: browserArgs });
  const page = await browser.newPage();
  const url = new URL(base);
  url.searchParams.set('seed', seed);
  await page.goto(url.href, { waitUntil: 'networkidle' });
  await page.locator('#pause').click();
  await page.waitForFunction(() => document.querySelector('#save-checkpoint')?.disabled === false);

  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'spaceship-roundtrip.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(checkpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  assert.match(await page.locator('#health').innerText(), /Crew health 100%/, 'loading a file changes the saved slot but does not apply its crew state');

  const [checkpointDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#download-checkpoint').click(),
  ]);
  const checkpointPath = await checkpointDownload.path();
  assert.ok(checkpointPath, 'the browser exposes the downloaded checkpoint for the round-trip assertion');
  assert.equal(checkpointDownload.suggestedFilename(), `spaceship-${seed}-checkpoint.json`);
  const downloaded = JSON.parse(readFileSync(checkpointPath, 'utf8'));
  const migratedCheckpoint = {
    ...checkpoint,
    formatVersion: 2,
    ship: { ...checkpoint.ship, rooms: checkpoint.ship.rooms.map(room => ({
      ...room,
      co2: Math.min(0.6 / 760, Math.max(0, room.pressure - room.oxygen)),
    })) },
  };
  assert.equal(downloaded.formatVersion, 3, 'legacy imports are saved in the current checkpoint version');
  assert.deepEqual(downloaded.layout, { version: layout.version, seed }, 'the checkpoint remains bound to the generated layout version and seed');
  assert.deepEqual(downloaded.ship.rooms, migratedCheckpoint.ship.rooms, 'all room state survives v1 migration with bounded ambient CO₂');
  assert.deepEqual(downloaded.ship.doors, checkpoint.ship.doors, 'all generated door IDs, commands and damage survive export');
  assert.deepEqual(downloaded.ship, migratedCheckpoint.ship, 'ship movement, elapsed time and life-support state survive export');
  assert.deepEqual(downloaded.player, { ...checkpoint.player, deck: 0 }, 'crew position, deck and look pose survive export');
  assert.equal(downloaded.crewHealth, checkpoint.crewHealth);
  assert.equal(downloaded.selected, cargo.id);

  await page.locator('#load-checkpoint-file').setInputFiles({
    name: checkpointDownload.suggestedFilename(),
    mimeType: 'application/json',
    buffer: readFileSync(checkpointPath),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();
  await page.waitForFunction(() => document.querySelector('#runtime')?.textContent.includes('02:03'));

  // The restored live state must also survive Save checkpoint's independent
  // clone, download validation, a second file import and another restore.
  await page.locator('#save-checkpoint').click();
  assert.match(await page.locator('#checkpoint-status').innerText(), /Checkpoint saved at 123\.50 s/);
  const [savedLiveDownload] = await Promise.all([
    page.waitForEvent('download'), page.locator('#download-checkpoint').click(),
  ]);
  const savedLivePath = await savedLiveDownload.path();
  assert.ok(savedLivePath, 'the live saved checkpoint with above-threshold exposure is downloadable');
  const savedLive = JSON.parse(readFileSync(savedLivePath, 'utf8'));
  assert.equal(savedLive.formatVersion, 3, 'new checkpoints include the player deck as well as the CO₂-aware schema');
  const savedLiveAsV1 = structuredClone(savedLive);
  savedLiveAsV1.formatVersion = 1;
  delete savedLiveAsV1.player.deck;
  for (const room of savedLiveAsV1.ship.rooms) delete room.co2;
  assert.deepEqual(savedLiveAsV1, checkpoint, 'v1 checkpoints migrate without changing their legacy fields');
  for (const room of savedLive.ship.rooms) {
    assert.ok(Number.isFinite(room.co2) && room.co2 >= 0 && room.oxygen + room.co2 <= room.pressure + 1e-12,
      `v2 checkpoint room ${room.id} retains a bounded CO₂ partial pressure`);
  }
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: savedLiveDownload.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(savedLivePath),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();
  assert.match(await page.locator('#checkpoint-status').innerText(), /Checkpoint restored at 123\.50 s/);

  const highCo2Checkpoint = {
    ...savedLive,
    ship: { ...savedLive.ship, rooms: savedLive.ship.rooms.map(room => room.id === cargo.id
      ? { ...room, co2: 4 / 760 } : room) },
  };
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'high-co2-checkpoint.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(highCo2Checkpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();
  assert.match(await page.locator('#co2').innerText(), /^4\.00 mmHg$/, 'the selected-room meter exposes elevated CO₂');
  assert.match(await page.locator('#atmosphere-co2-check').innerText(), /FAIL/, 'the instantaneous CO₂ atmosphere check fails above 3 mmHg');
  assert.match(await page.locator('#condition').innerText(), /UNSAFE ATMOSPHERE/, 'the high-CO₂ room is visibly unsafe');
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: savedLiveDownload.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(savedLivePath),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  await page.locator('#restore-checkpoint').click();

  const [diagnosticsDownload] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#export-systems').click(),
  ]);
  const diagnosticsPath = await diagnosticsDownload.path();
  assert.ok(diagnosticsPath, 'the restored live ship produces a diagnostic snapshot');
  const diagnostics = JSON.parse(readFileSync(diagnosticsPath, 'utf8'));
  assert.equal(diagnostics.formatVersion, 4, 'diagnostic export version includes current player deck identity');
  assert.deepEqual(diagnostics.layout.rooms.map(room => room.id), layout.rooms.map(room => room.id), 'restoration retains exact generated room IDs and order');
  assert.deepEqual(diagnostics.layout.doors.map(door => door.id), layout.doors.map(door => door.id), 'restoration retains exact generated door IDs and order');

  const restoredCargo = diagnostics.simulation.rooms.find(room => room.id === cargo.id);
  assert.ok(restoredCargo);
  for (const [field, expected] of Object.entries({ pressureNormalized: 0.4, oxygenPartialPressureNormalized: 0.08, co2PartialPressureNormalized: 0.6 / 760, co2PartialPressureMmHg: 0.6, fire: 0.25, fuel: 0.75, hullPercent: 50, breach: true, ventOpen: true, componentHealthPercent: 40, spread: retainedSpread })) {
    assert.equal(restoredCargo[field], expected, `restored Cargo hold ${field} matches the downloaded checkpoint`);
  }
  const restoredFailedDoor = diagnostics.simulation.doors.find(door => door.id === failedDoorSpec.id);
  const restoredDamagedDoor = diagnostics.simulation.doors.find(door => door.id === damagedDoorSpec.id);
  assert.deepEqual(
    { id: restoredFailedDoor?.id, open: restoredFailedDoor?.open, effectiveOpen: restoredFailedDoor?.effectiveOpen, failed: restoredFailedDoor?.failed, healthPercent: restoredFailedDoor?.healthPercent },
    { id: failedDoorSpec.id, open: true, effectiveOpen: true, failed: true, healthPercent: 0 },
    'failed-open door identity, retained command and zero integrity survive round trip',
  );
  assert.deepEqual(
    { id: restoredDamagedDoor?.id, open: restoredDamagedDoor?.open, effectiveOpen: restoredDamagedDoor?.effectiveOpen, failed: restoredDamagedDoor?.failed, healthPercent: restoredDamagedDoor?.healthPercent },
    { id: damagedDoorSpec.id, open: false, effectiveOpen: false, failed: false, healthPercent: 65 },
    'damaged closed door identity and integrity survive round trip',
  );
  assert.deepEqual(diagnostics.helm, {
    throttleFraction: 0.6,
    speedMps: 10.5,
    distanceM: 123456,
    headingRadians: 1.75,
    turnInput: 0,
    lifeSupportEnabled: false,
  });
  assert.equal(diagnostics.simulation.elapsedSeconds, 123.5);
  assert.equal(diagnostics.crew.healthPercent, 72.5);
  assert.equal(diagnostics.crew.selectedRoomId, cargo.id);
  assert.equal(diagnostics.crew.occupiedRoomId, layout.crewSpawn.roomId);
  assert.equal(diagnostics.crew.player.yawRadians, 2.45);
  assert.equal(diagnostics.crew.player.pitchRadians, -0.2);

  const validCheckpointText = JSON.stringify(checkpoint);
  const importCheckpoint = async name => {
    await page.locator('#load-checkpoint-file').setInputFiles({
      name, mimeType: 'application/json', buffer: Buffer.from(validCheckpointText),
    });
    await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file loaded into the saved slot'));
  };
  const assertLiveShipUnchanged = async label => {
    const [download] = await Promise.all([
      page.waitForEvent('download'), page.locator('#export-systems').click(),
    ]);
    const path = await download.path();
    assert.ok(path, `${label}: live ship diagnostic download is available`);
    const current = JSON.parse(readFileSync(path, 'utf8'));
    for (const field of ['layout', 'simulation', 'helm', 'crew']) {
      assert.deepEqual(current[field], diagnostics[field], `${label}: current ship ${field} is unchanged`);
    }
  };
  const assertClearedSlot = async (clearedStatus, label) => {
    assert.equal(await page.locator('#checkpoint-summary').innerText(), 'No saved checkpoint to inspect.', `${label}: the cleared slot stays empty`);
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), clearedStatus, `${label}: clear feedback survives stale settlement`);
    assert.equal(await page.locator('#checkpoint-status').innerText(), 'Checkpoint cleared. No checkpoint saved in this tab.', `${label}: the saved-slot status stays cleared`);
    for (const id of ['restore-checkpoint', 'download-checkpoint', 'clear-checkpoint']) {
      assert.equal(await page.locator(`#${id}`).isDisabled(), true, `${label}: ${id} stays disabled`);
    }
    await assertLiveShipUnchanged(label);
  };

  const savedSummaryBeforeRejectedReplacement = await page.locator('#checkpoint-summary').innerText();
  const savedStatusBeforeRejectedReplacement = await page.locator('#checkpoint-status').innerText();
  const incompatibleCheckpoint = { ...checkpoint, layout: { ...checkpoint.layout, seed: `${seed}-other-layout` } };
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'incompatible-seed-checkpoint.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(incompatibleCheckpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file rejected: Checkpoint seed and layout version must match'));
  assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeRejectedReplacement,
    'a checkpoint for another generated layout cannot replace the saved slot');
  assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforeRejectedReplacement,
    'rejected replacement preserves the last valid checkpoint status');
  for (const id of ['restore-checkpoint', 'download-checkpoint', 'clear-checkpoint']) {
    assert.equal(await page.locator(`#${id}`).isDisabled(), false, `rejected replacement keeps ${id} available`);
  }
  await assertLiveShipUnchanged('incompatible checkpoint replacement');

  const incompatibleVersionCheckpoint = {
    ...checkpoint,
    layout: { ...checkpoint.layout, version: checkpoint.layout.version + 1 },
  };
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'incompatible-layout-version-checkpoint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(incompatibleVersionCheckpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file rejected: Checkpoint seed and layout version must match'));
  assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeRejectedReplacement,
    'a checkpoint for another layout version cannot replace the saved slot');
  assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforeRejectedReplacement,
    'layout-version rejection preserves the last valid checkpoint status');
  for (const id of ['restore-checkpoint', 'download-checkpoint', 'clear-checkpoint']) {
    assert.equal(await page.locator(`#${id}`).isDisabled(), false, `layout-version rejection keeps ${id} available`);
  }
  await assertLiveShipUnchanged('incompatible layout-version checkpoint replacement');

  const impossibleSpreadCheckpoint = {
    ...checkpoint,
    ship: { ...checkpoint.ship, rooms: checkpoint.ship.rooms.map(room => room.id === cargo.id
      ? { ...room, spread: Number.MAX_SAFE_INTEGER } : room) },
  };
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'impossible-fire-spread-checkpoint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(impossibleSpreadCheckpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file rejected: Fire spread exposure is outside its supported numeric range'));
  assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeRejectedReplacement,
    'an impossible fire-spread accumulator cannot replace the saved checkpoint');
  assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforeRejectedReplacement,
    'rejecting impossible spread leaves the applied checkpoint status unchanged');
  await assertLiveShipUnchanged('impossible fire-spread checkpoint replacement');

  const impossibleGasCompositionCheckpoint = {
    ...savedLive,
    ship: { ...savedLive.ship, rooms: savedLive.ship.rooms.map(room => room.id === cargo.id
      ? { ...room, co2: room.pressure - room.oxygen + 0.001 } : room) },
  };
  await page.locator('#load-checkpoint-file').setInputFiles({
    name: 'impossible-gas-composition-checkpoint.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(impossibleGasCompositionCheckpoint)),
  });
  await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent.includes('Checkpoint file rejected: Room oxygen and carbon dioxide exceed total pressure'));
  assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeRejectedReplacement,
    'a v2 room cannot claim more oxygen and carbon dioxide than its total pressure');
  assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforeRejectedReplacement,
    'rejecting an impossible v2 gas mixture preserves the saved slot');
  await assertLiveShipUnchanged('impossible v2 gas composition replacement');

  await page.evaluate(validText => {
    const original = File.prototype.text;
    const gates = [];
    const control = {
      active: undefined,
      arm(name, text = validText) {
        let resolveRead, rejectRead, finish;
        const read = new Promise((resolve, reject) => { resolveRead = resolve; rejectRead = reject; });
        const done = new Promise(resolve => { finish = resolve; });
        // This observer is registered before the application's await. Its
        // queued microtask runs after that await's success/catch continuation.
        read.then(() => queueMicrotask(finish), () => queueMicrotask(finish));
        const gate = { name, text, started: false, read, done, release(reject = false) {
          if (reject) rejectRead(new Error('deliberate stale checkpoint read failure'));
          else resolveRead(text);
        } };
        gates.push(gate);
        control.active = gate;
      },
      async settle(reject) {
        const gate = control.active;
        gate.release(reject);
        await gate.done;
      },
      async cleanup() {
        File.prototype.text = original;
        for (const gate of gates) gate.release();
        await Promise.all(gates.map(gate => gate.done));
        delete window.__checkpointReadGate;
      },
    };
    File.prototype.text = function () {
      const gate = control.active;
      if (!gate || gate.name !== this.name || gate.started) return original.call(this);
      gate.started = true;
      return gate.read;
    };
    window.__checkpointReadGate = control;
  }, validCheckpointText);
  try {
    for (const reject of [false, true]) {
      const label = reject ? 'stale rejected read after Clear' : 'stale successful read after Clear';
      if (reject) await importCheckpoint('checkpoint-before-stale-rejection.json');
      assert.equal(await page.locator('#clear-checkpoint').isDisabled(), false, `${label}: a saved checkpoint exists before reading`);
      const name = reject ? 'checkpoint-deferred-rejection.json' : 'checkpoint-deferred-success.json';
      await page.evaluate(name => window.__checkpointReadGate.arm(name), name);
      await page.locator('#load-checkpoint-file').setInputFiles({
        name, mimeType: 'application/json', buffer: Buffer.from(validCheckpointText),
      });
      await page.waitForFunction(() => window.__checkpointReadGate.active.started);
      assert.equal(await page.locator('#checkpoint-file-status').innerText(), 'Reading checkpoint file…', `${label}: the file is still pending`);
      await page.locator('#clear-checkpoint').click();
      const clearedStatus = await page.locator('#checkpoint-file-status').innerText();
      assert.match(clearedStatus, /^Saved checkpoint cleared and pending file loads cancelled\./);
      await page.evaluate(reject => window.__checkpointReadGate.settle(reject), reject);
      await assertClearedSlot(clearedStatus, label);
    }
    for (const [index, reject] of [false, true].entries()) {
      const elapsed = index === 0 ? 234.5 : 345.5;
      const crewHealth = index === 0 ? 64.25 : 58.75;
      const newerCheckpoint = {...checkpoint,
        ship:{...checkpoint.ship,elapsed},crewHealth};
      const newerText = JSON.stringify(newerCheckpoint);
      const label = reject ? 'late rejected read after newer valid import' : 'late successful read after newer valid import';
      const staleName = `checkpoint-superseded-${index}.json`;
      await page.evaluate(name => window.__checkpointReadGate.arm(name), staleName);
      await page.locator('#load-checkpoint-file').setInputFiles({
        name:staleName,mimeType:'application/json',buffer:Buffer.from(validCheckpointText),
      });
      await page.waitForFunction(() => window.__checkpointReadGate.active.started);
      assert.equal(await page.locator('#checkpoint-file-status').innerText(),'Reading checkpoint file…',`${label}: the older read is pending`);

      await page.locator('#load-checkpoint-file').setInputFiles({
        name:`newer-valid-${index}.json`,mimeType:'application/json',buffer:Buffer.from(newerText),
      });
      await page.waitForFunction(() => document.querySelector('#checkpoint-file-status')?.textContent
        .includes('Checkpoint file loaded into the saved slot'));
      const newerSummary = await page.locator('#checkpoint-summary').innerText();
      const newerStatus = await page.locator('#checkpoint-file-status').innerText();
      assert.match(newerSummary,new RegExp(`Saved elapsed time: ${elapsed.toFixed(2)} s`),`${label}: the newer checkpoint is applied first`);

      await page.evaluate(rejected => window.__checkpointReadGate.settle(rejected),reject);
      assert.equal(await page.locator('#checkpoint-summary').innerText(),newerSummary,
        `${label}: late settlement cannot replace the newer saved checkpoint`);
      assert.equal(await page.locator('#checkpoint-file-status').innerText(),newerStatus,
        `${label}: late settlement cannot overwrite the newer import feedback`);
      for (const id of ['restore-checkpoint','download-checkpoint','clear-checkpoint']) {
        assert.equal(await page.locator(`#${id}`).isDisabled(),false,`${label}: ${id} remains available`);
      }
      const [latestDownload] = await Promise.all([
        page.waitForEvent('download'),page.locator('#download-checkpoint').click(),
      ]);
      const latestPath = await latestDownload.path();
      assert.ok(latestPath,`${label}: the newer saved checkpoint can still be downloaded`);
      const latestSaved = JSON.parse(readFileSync(latestPath,'utf8'));
      assert.equal(latestSaved.ship.elapsed,elapsed,`${label}: saved slot still contains the newer elapsed time`);
      assert.equal(latestSaved.crewHealth,crewHealth,`${label}: saved slot still contains the newer crew state`);
      await assertLiveShipUnchanged(label);
    }
    await importCheckpoint('checkpoint-after-stale-reads.json');
    assert.match(await page.locator('#checkpoint-summary').innerText(), /Saved elapsed time: 123\.50 s/);
    for (const id of ['restore-checkpoint', 'download-checkpoint', 'clear-checkpoint']) {
      assert.equal(await page.locator(`#${id}`).isDisabled(), false, `fresh import re-enables ${id}`);
    }
    await assertLiveShipUnchanged('fresh import recovery');

    const savedSummaryBeforePagehide = await page.locator('#checkpoint-summary').innerText();
    const savedStatusBeforePagehide = await page.locator('#checkpoint-status').innerText();
    for (const reject of [false, true]) {
      const label = reject ? 'late rejected read after BFCache return' : 'late successful read after BFCache return';
      const name = `checkpoint-pagehide-${reject ? 'rejected' : 'resolved'}.json`;
      await page.evaluate(name => window.__checkpointReadGate.arm(name), name);
      await page.locator('#load-checkpoint-file').setInputFiles({
        name, mimeType: 'application/json', buffer: Buffer.from(validCheckpointText),
      });
      await page.waitForFunction(() => window.__checkpointReadGate.active.started);
      assert.equal(await page.locator('#checkpoint-file-status').innerText(), 'Reading checkpoint file…',
        `${label}: the replacement read is pending before pagehide`);

      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
      const cancelledStatus = 'Checkpoint file load cancelled. The saved checkpoint is unchanged.';
      assert.equal(await page.locator('#checkpoint-file-status').innerText(), cancelledStatus,
        `${label}: pagehide reports the pending file read was cancelled`);
      await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
      assert.equal(await page.locator('#checkpoint-file-status').innerText(), cancelledStatus,
        `${label}: BFCache return preserves the cancellation feedback`);

      await page.evaluate(rejected => window.__checkpointReadGate.settle(rejected), reject);
      assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforePagehide,
        `${label}: late completion cannot replace the saved checkpoint after BFCache return`);
      assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforePagehide,
        `${label}: late completion cannot rewrite the applied-slot status`);
      assert.equal(await page.locator('#checkpoint-file-status').innerText(), cancelledStatus,
        `${label}: late completion cannot overwrite the cancellation feedback`);
      for (const id of ['restore-checkpoint', 'download-checkpoint', 'clear-checkpoint']) {
        assert.equal(await page.locator(`#${id}`).isDisabled(), false, `${label}: ${id} remains available`);
      }
      const [retainedDownload] = await Promise.all([
        page.waitForEvent('download'), page.locator('#download-checkpoint').click(),
      ]);
      const retainedPath = await retainedDownload.path();
      assert.ok(retainedPath, `${label}: the retained checkpoint remains downloadable`);
      const retained = JSON.parse(readFileSync(retainedPath, 'utf8'));
      assert.equal(retained.ship.elapsed, 123.5, `${label}: the saved slot retains its applied elapsed time`);
      assert.equal(retained.crewHealth, 72.5, `${label}: the saved slot retains its applied crew health`);
      await assertLiveShipUnchanged(label);
    }

    const savedSummaryBeforeReset = await page.locator('#checkpoint-summary').innerText();
    const savedStatusBeforeReset = await page.locator('#checkpoint-status').innerText();
    const resetReplacement = JSON.stringify({
      ...checkpoint, ship: { ...checkpoint.ship, elapsed: 987.5 }, crewHealth: 11.25,
    });
    const resetReadName = 'checkpoint-pending-during-reset.json';
    await page.evaluate(([name, text]) => window.__checkpointReadGate.arm(name, text), [resetReadName, resetReplacement]);
    await page.locator('#load-checkpoint-file').setInputFiles({
      name: resetReadName, mimeType: 'application/json', buffer: Buffer.from(resetReplacement),
    });
    await page.waitForFunction(() => window.__checkpointReadGate.active.started);
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), 'Reading checkpoint file…',
      'checkpoint import is pending before resetting the live ship');
    await page.locator('#reset').click();
    const resetCancelledStatus = 'Checkpoint file load cancelled. The saved checkpoint is unchanged.';
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), resetCancelledStatus,
      'reset cancels the pending checkpoint import and keeps its saved slot');
    await page.evaluate(() => window.__checkpointReadGate.settle(false));
    assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeReset,
      'a late successful file read cannot replace the saved checkpoint after reset');
    assert.equal(await page.locator('#checkpoint-status').innerText(), savedStatusBeforeReset,
      'reset and stale import preserve the existing saved-slot status');
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), resetCancelledStatus,
      'a late completion cannot overwrite reset cancellation feedback');
    const [resetDownload] = await Promise.all([
      page.waitForEvent('download'), page.locator('#export-systems').click(),
    ]);
    const resetPath = await resetDownload.path();
    assert.ok(resetPath, 'reset leaves live systems available for diagnostics');
    const resetDiagnostics = JSON.parse(readFileSync(resetPath, 'utf8'));
    assert.equal(resetDiagnostics.simulation.elapsedSeconds, 0, 'reset leaves the live ship at its initial time');
    assert.equal(resetDiagnostics.crew.healthPercent, 100, 'reset restores crew health independently of the saved checkpoint');
    assert.ok(resetDiagnostics.simulation.rooms.every(room => room.fire === 0 && !room.ventOpen && !room.breach),
      'reset leaves fire, vent valves and hull breaches cleared');

    const saveDuringReadText = JSON.stringify({
      ...checkpoint, ship: { ...checkpoint.ship, elapsed: 987.5 }, crewHealth: 11.25,
    });
    const saveDuringReadName = 'checkpoint-pending-during-save.json';
    await page.evaluate(([name, text]) => window.__checkpointReadGate.arm(name, text), [saveDuringReadName, saveDuringReadText]);
    await page.locator('#load-checkpoint-file').setInputFiles({
      name: saveDuringReadName, mimeType: 'application/json', buffer: Buffer.from(saveDuringReadText),
    });
    await page.waitForFunction(() => window.__checkpointReadGate.active.started);
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), 'Reading checkpoint file…',
      'file import is pending before saving the live ship');
    await page.locator('#save-checkpoint').click();
    const saveCancelledStatus = 'Saved checkpoint ready to download. Earlier pending file reads have been cancelled.';
    const saveSummary = await page.locator('#checkpoint-summary').innerText();
    const saveStatus = await page.locator('#checkpoint-status').innerText();
    assert.match(saveSummary, /Saved elapsed time: 0\.00 s/,
      'Save checkpoint replaces the pending file with the current live ship');
    assert.match(saveStatus, /Checkpoint saved at 0\.00 s/);
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), saveCancelledStatus,
      'saving reports that the in-flight file import was cancelled');
    await page.evaluate(() => window.__checkpointReadGate.settle(false));
    assert.equal(await page.locator('#checkpoint-summary').innerText(), saveSummary,
      'a late successful import cannot replace the newer live checkpoint');
    assert.equal(await page.locator('#checkpoint-status').innerText(), saveStatus,
      'a late successful import cannot rewrite the saved checkpoint status');
    assert.equal(await page.locator('#checkpoint-file-status').innerText(), saveCancelledStatus,
      'a late successful import cannot overwrite the save cancellation feedback');
    const [saveDuringReadDownload] = await Promise.all([
      page.waitForEvent('download'), page.locator('#download-checkpoint').click(),
    ]);
    const saveDuringReadPath = await saveDuringReadDownload.path();
    assert.ok(saveDuringReadPath, 'the checkpoint saved during an import remains downloadable');
    const savedDuringRead = JSON.parse(readFileSync(saveDuringReadPath, 'utf8'));
    assert.equal(savedDuringRead.ship.elapsed, 0, 'the downloaded slot contains the live reset state, not the stale file');
    assert.equal(savedDuringRead.crewHealth, 100, 'the downloaded slot retains the live crew state');

    await importCheckpoint('checkpoint-after-save-cancel.json');

    const savedSummaryBeforeDrillRestore = await page.locator('#checkpoint-summary').innerText();
    await page.locator('#start-drill').click();
    await page.waitForFunction(() => document.querySelector('#drill-checklist')?.hidden === false);
    assert.match(await page.locator('#drill-status').innerText(), /Containment drill · Cargo hold/,
      'the drill is active before the checkpoint is restored');
    await page.locator('#restore-checkpoint').click();
    assert.equal(await page.locator('#drill-checklist').isHidden(), true,
      'restoring a checkpoint ends the active containment drill');
    assert.equal(await page.locator('#drill-status').innerText(), 'No active containment drill.');
    assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeDrillRestore,
      'ending the drill preserves the saved checkpoint slot');
    assert.match(await page.locator('#checkpoint-status').innerText(), /Checkpoint restored at 123\.50 s/);
    assert.match(await page.locator('#notice').innerText(), /Systems and crew checkpoint restored/i);
    const [afterDrillRestoreDownload] = await Promise.all([
      page.waitForEvent('download'), page.locator('#export-systems').click(),
    ]);
    const afterDrillRestorePath = await afterDrillRestoreDownload.path();
    assert.ok(afterDrillRestorePath, 'the restored ship exposes its route state');
    const afterDrillRestore = JSON.parse(readFileSync(afterDrillRestorePath, 'utf8'));
    assert.equal(afterDrillRestore.routeGuidance.destinationRoomId, null,
      'restoring during the drill clears the drill-owned route destination');

    const savedSummaryBeforeRepair = await page.locator('#checkpoint-summary').innerText();
    await page.locator('#restore-checkpoint').click();
    assert.match(await page.locator('#checkpoint-status').innerText(), /Checkpoint restored at 123\.50 s/);
    assert.equal(await page.locator('#pause').innerText(), 'Resume simulation', 'checkpoint restore keeps the repaired ship paused');
    await page.locator('#repair-hull').click();
    assert.match(await page.locator('#notice').innerText(), /hull repaired to 75%.*Hull breach sealed/i,
      'the restored 50% hull becomes sealed at the exact 75% repair threshold');
    await page.locator('#repair-component').click();
    assert.match(await page.locator('#notice').innerText(), /component repaired to 65%/i,
      'the restored component accepts a repair independently from the hull');
    assert.equal(await page.locator('#checkpoint-summary').innerText(), savedSummaryBeforeRepair,
      'live repairs do not rewrite the separate saved checkpoint summary');

    const [repairedDownload] = await Promise.all([
      page.waitForEvent('download'), page.locator('#export-systems').click(),
    ]);
    const repairedPath = await repairedDownload.path();
    assert.ok(repairedPath, 'repairs after restore remain available in the systems diagnostic');
    const repairedDiagnostics = JSON.parse(readFileSync(repairedPath, 'utf8'));
    const repairedCargo = repairedDiagnostics.simulation.rooms.find(room => room.id === cargo.id);
    assert.equal(repairedCargo?.hullPercent, 75, 'live hull repair changes the restored Cargo hold to 75%');
    assert.equal(repairedCargo?.breach, false, 'live hull repair seals the restored Cargo hold breach');
    assert.equal(repairedCargo?.componentHealthPercent, 65, 'component repair changes only the restored Cargo hold component health');
    assert.equal(repairedCargo?.spread, retainedSpread, 'above-threshold exposure survives both checkpoint round trips, stale reads, reset/restore and live repairs');
  } finally {
    await page.evaluate(() => window.__checkpointReadGate?.cleanup());
  }
  console.log(JSON.stringify({ ok: true, seed, rooms: layout.rooms.length, doors: layout.doors.length, roomIds: 'preserved', retainedSpread, impossibleSpreadCheckpointRejected: true, liveSaveDownloadImportRestore: 'preserved', doorIdsAndDamage: 'preserved', helm: 'preserved', crew: 'preserved', rejectedReplacementPreservedSavedSlot: true, rejectedLayoutVersionPreservedSavedSlot: true, staleCheckpointReads: 'cleared slot and newer valid replacement preserved after success and rejection', pagehideCancelsPendingCheckpointRead: true, bfcacheLateReadCannotReplaceSavedOrLiveState: true, freshImport: 'recovered', restoreDuringDrillEndsDrill: true, restoreDuringDrillClearsDrillRoute: true, restoreDuringDrillPreservesSavedCheckpoint: true, restoredDamageRepairable: true, liveRepairKeepsSavedCheckpoint: true }));
} finally {
  try { await browser?.close(); }
  finally { await gpuLock.release(); }
}
