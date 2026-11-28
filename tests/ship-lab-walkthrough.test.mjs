import test from 'node:test';
import assert from 'node:assert/strict';
import { generateFreighterDesign, generateCustomDesign } from '../src/ship-lab/design.ts';
import { doorBetween, shipDesignToWalkableLayout } from '../src/spaceship-lab/blueprint.ts';
import { canWalk, deckOriginY, moveCrewWithCollision, roomAt, SHIP_DECK_STRUCTURAL_SPACING_M } from '../src/spaceship-lab/layout.ts';
import { canOccupyCrewPosition } from '../src/spaceship-lab/crew-collision.ts';
import { createShipState, stepShip, systemOutput } from '../src/spaceship-lab/simulation.ts';

test('Ship Lab freighter becomes a connected, powered walk-through simulation layout', () => {
  const source = generateFreighterDesign('WAYFARER-17');
  const { design, layout } = shipDesignToWalkableLayout(source);
  assert.notEqual(design, source, 'the imported blueprint is detached from the editor state');
  assert.equal(layout.rooms.length, source.modules.length);
  assert.equal(layout.width, source.hullWidthM);
  assert.equal(layout.length, source.hullLengthM);
  assert.equal(layout.deckHeightM, source.deckHeightM);
  assert.equal(layout.crewSpawn.roomId, 'bridge');
  for (const craft of layout.dockedCraft ?? []) {
    const sourceCraft = source.dockedCraft.find(candidate => candidate.id === craft.id);
    const berth = source.modules.find(module => module.id === sourceCraft?.bayModuleId);
    assert.ok(sourceCraft && berth, `converted craft ${craft.id} retains its authored hangar binding`);
    assert.equal(craft.deck, berth.deck, `converted craft ${craft.id} retains its hangar deck`);
  }
  assert.equal(layout.rooms.find(room => room.component === 'reactor')?.id, 'engineering');
  assert.equal(layout.rooms.find(room => room.component === 'life-support')?.id, 'life-support');
  assert.equal(layout.rooms.find(room => room.component === 'engines')?.id, 'aft-thrusters');
  assert.ok(layout.doors.length >= layout.rooms.length - 1, 'the module graph has enough bulkheads to remain connected');

  const open = new Map(layout.doors.map(door => [door.id, { open: true, health: 100 }]));
  for (const door of layout.doors) {
    const [a, b] = [layout.rooms.find(room => room.id === door.a), layout.rooms.find(room => room.id === door.b)];
    assert.ok(a && b);
    if (door.axis === 'x') {
      assert.ok(a.x < b.x, 'the room owning the opening has its positive-X wall at the hatch');
      assert.equal(canWalk(layout, open, door.x - 0.3, door.z), true);
      assert.equal(canWalk(layout, open, door.x + 0.3, door.z), true);
    } else {
      assert.ok(a.z < b.z, 'the room owning the opening has its positive-Z wall at the hatch');
      assert.equal(canWalk(layout, open, door.x, door.z - 0.3), true);
      assert.equal(canWalk(layout, open, door.x, door.z + 0.3), true);
    }
  }

  const state = createShipState(layout);
  assert.equal(systemOutput(layout, state, 'reactor'), 1);
  assert.equal(systemOutput(layout, state, 'life-support'), 1);
  assert.equal(systemOutput(layout, state, 'engines'), 1);
  state.throttle = 1;
  stepShip(layout, state, 0.05);
  assert.ok(state.speed > 0, 'the imported engineering and thruster rooms provide working propulsion');
});

test('custom ship blueprints use deterministic room and bulkhead identities', () => {
  const design = generateCustomDesign('CUSTOM-WALK-1');
  const a = shipDesignToWalkableLayout(design).layout;
  const b = shipDesignToWalkableLayout(design).layout;
  assert.deepEqual(b, a);
  assert.match(a.seed, /^SHIPLAB-[A-F0-9]{16}$/);
  assert.equal(new Set(a.rooms.map(room => room.id)).size, a.rooms.length);
  assert.equal(new Set(a.doors.map(door => door.id)).size, a.doors.length);
  const reordered = structuredClone(design);
  reordered.modules.reverse();
  const reorderedLayout = shipDesignToWalkableLayout(reordered).layout;
  assert.equal(reorderedLayout.seed, a.seed, 'semantic identity does not depend on JSON module array order');
  assert.deepEqual(reorderedLayout, a, 'layout, room and bulkhead order is canonical for checkpoint compatibility');
});

test('minimum-size custom bridge resolves a clear deterministic spawn and remains walkable', () => {
  const design = {
    schemaVersion: 1, template: 'custom', name: 'Compact custom ship', seed: 'COMPACT-SPAWN',
    hullWidthM: 4, hullLengthM: 4, deckHeightM: 3.2,
    modules: [
      { id: 'bridge', kind: 'bridge', deck: 0, x: 0, z: 0, widthM: 2, lengthM: 2 },
      { id: 'life-support', kind: 'life-support', deck: 0, x: 2, z: 0, widthM: 2, lengthM: 2 },
      { id: 'engineering', kind: 'engineering', deck: 0, x: 0, z: 2, widthM: 2, lengthM: 2 },
      { id: 'thrusters', kind: 'thrusters', deck: 0, x: 2, z: 2, widthM: 2, lengthM: 2 },
    ],
    dockedCraft: [],
  };
  const { layout } = shipDesignToWalkableLayout(design);
  const state = createShipState(layout);
  assert.notDeepEqual({ x: layout.crewSpawn.x, z: layout.crewSpawn.z },
    { x: layout.rooms.find(room => room.id === 'bridge').x, z: layout.rooms.find(room => room.id === 'bridge').z },
    'a blocked bridge center moves to a nearby clear position');
  assert.equal(canOccupyCrewPosition(layout, state.doors, layout.crewSpawn.x, layout.crewSpawn.z), true,
    'the resolved spawn passes the exact fixture, craft and wall checks used at runtime');
  const moved = moveCrewWithCollision(layout, state.doors, layout.crewSpawn.x, layout.crewSpawn.z, 0, 0.5,
    (x, z) => canOccupyCrewPosition(layout, state.doors, x, z));
  assert.ok(moved.z > layout.crewSpawn.z, 'crew can take an ordinary short step away from the spawn');
  assert.deepEqual(shipDesignToWalkableLayout(design).layout.crewSpawn, layout.crewSpawn,
    'spawn resolution is deterministic for a saved custom blueprint');
});

test('multi-deck freighters preserve deck identity for stacked systems inspection', () => {
  const multiDeck = generateFreighterDesign();
  const upperDeck = multiDeck.modules.map(module => ({
    ...module,
    id: `upper-${module.id}`,
    kind: module.kind === 'bridge' || module.kind === 'engineering' ? 'corridor' : module.kind,
    deck: 1,
  }));
  multiDeck.modules.push(...upperDeck);
  const { layout } = shipDesignToWalkableLayout(multiDeck);
  assert.equal(layout.version, 4);
  assert.equal(layout.rooms.length, multiDeck.modules.length);
  assert.equal(layout.crewSpawn.deck, 0, 'crew spawn stays on the required bridge deck');
  assert.equal(deckOriginY(layout, 0), 0);
  assert.equal(deckOriginY(layout, 1), layout.deckHeightM + SHIP_DECK_STRUCTURAL_SPACING_M);
  const upperSample = layout.rooms.find(room => room.deck === 1);
  assert.ok(upperSample);
  assert.notEqual(roomAt(layout, upperSample.x, upperSample.z, 0)?.id, upperSample.id);
  assert.equal(roomAt(layout, upperSample.x, upperSample.z, 1)?.id, upperSample.id);
  for (const door of layout.doors) {
    assert.equal(layout.rooms.find(room => room.id === door.a).deck, layout.rooms.find(room => room.id === door.b).deck,
      'generated horizontal bulkheads stay on their endpoint deck');
    assert.equal(door.deck, layout.rooms.find(room => room.id === door.a).deck);
  }

  const bridgeMovedUp = structuredClone(multiDeck);
  bridgeMovedUp.modules.find(module => module.kind === 'bridge').deck = 1;
  for (const module of bridgeMovedUp.modules) if (module.id.startsWith('upper-')) module.deck = 2;
  assert.throws(() => shipDesignToWalkableLayout(bridgeMovedUp), /requires the bridge on Deck 1/);
});

test('the walk-through rejects unpowered designs instead of flattening them', () => {

  const noLifeSupport = generateCustomDesign();
  noLifeSupport.modules.find(module => module.kind === 'life-support').kind = 'cargo';
  assert.throws(() => shipDesignToWalkableLayout(noLifeSupport), /no life-support module/);

  const noThrusters = generateCustomDesign();
  noThrusters.modules.find(module => module.kind === 'thrusters').kind = 'cargo';
  assert.throws(() => shipDesignToWalkableLayout(noThrusters), /no thrusters module/);
});

test('horizontal hatch geometry never links modules across decks', () => {
  const design = generateCustomDesign('CROSS-DECK-HATCH-GUARD');
  const source = design.modules[0];
  assert.ok(source);
  const adjacent = { ...source, id: 'adjacent', x: source.x + source.widthM };
  assert.ok(doorBetween(source, adjacent), 'adjacent modules on one deck keep a horizontal hatch');
  assert.equal(doorBetween(source, { ...adjacent, deck: source.deck + 1 }), undefined,
    'X/Z adjacency across decks does not create a horizontal hatch');
  assert.equal(doorBetween(source, { ...source, id: 'above', deck: source.deck + 1 }), undefined,
    'vertically aligned modules across decks remain linked only by an authored vertical connector');
});
