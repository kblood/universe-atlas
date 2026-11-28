import test from 'node:test';
import assert from 'node:assert/strict';
import { dockedCraftBoardingAccess, hangarBoardingSafety } from '../src/spaceship-lab/boarding-access.ts';
import { canWalk, CREW_COLLISION_RADIUS_M } from '../src/spaceship-lab/layout.ts';
import { createShipState } from '../src/spaceship-lab/simulation.ts';

function hangarLayout({ rotated = false, small = false, width = 16, depth = 14 } = {}) {
  const placedWidth = small ? 2 : 6, placedLength = small ? 3 : depth - 2;
  return {
    version: 3, seed: 'BOARDING-ACCESS', width: 24, length: 24, deckHeightM: 6,
    rooms: [{ id: 'hangar', name: 'Vehicle hangar', component: 'storage', color: 0,
      x: 2, z: -2, width, depth, deck: 0 }],
    doors: [], crewSpawn: { roomId: 'hangar', x: 2, z: -2 },
    dockedCraft: [0, 1].map(slot => ({ id: `craft-${slot}`, name: `Craft ${slot}`,
      x: 2 - width / 2 + (slot + 0.5) * 8, z: -2,
      widthM: rotated ? placedLength : placedWidth,
      lengthM: rotated ? placedWidth : placedLength, heightM: 4, rotated })),
  };
}

for (const rotated of [false, true]) for (const small of [false, true]) {
  test(`boarding access is deterministic and capsule-clear for both slots (rotated=${rotated}, small=${small})`, () => {
    const layout = hangarLayout({ rotated, small }), before = structuredClone(layout);
    for (const slot of [0, 1]) {
      const craft = layout.dockedCraft[slot];
      const access = dockedCraftBoardingAccess(layout, craft.id);
      assert.ok(access);
      assert.equal(access.craftId, craft.id);
      assert.equal(access.roomId, 'hangar');
      assert.equal(access.deck, 0);
      assert.equal(access.slot, slot);
      assert.deepEqual(access, dockedCraftBoardingAccess(layout, craft.id));
      assert.deepEqual(access.points.map(point => point.side), ['-x', '+x', '-z', '+z']);
      const halfWidth = (rotated ? craft.lengthM : craft.widthM) / 2;
      const halfLength = (rotated ? craft.widthM : craft.lengthM) / 2;
      assert.deepEqual(access.footprint, { minX: craft.x - halfWidth, maxX: craft.x + halfWidth,
        minZ: craft.z - halfLength, maxZ: craft.z + halfLength });
      for (const point of access.points) {
        assert.ok(Number.isFinite(point.x) && Number.isFinite(point.z));
        assert.ok(canWalk(layout, new Map(), point.x, point.z), 'capsule clears closed hangar walls');
        const outsideX = Math.max(Math.abs(point.x - craft.x) - halfWidth, 0);
        const outsideZ = Math.max(Math.abs(point.z - craft.z) - halfLength, 0);
        assert.equal(Math.hypot(outsideX, outsideZ), 0.5, 'approach lies halfway into the reserved 1 m perimeter');
        for (const other of layout.dockedCraft) {
          const width = (other.rotated ? other.lengthM : other.widthM) / 2 + CREW_COLLISION_RADIUS_M;
          const length = (other.rotated ? other.widthM : other.lengthM) / 2 + CREW_COLLISION_RADIUS_M;
          assert.ok(Math.abs(point.x - other.x) >= width || Math.abs(point.z - other.z) >= length,
            'approach clears both craft footprints with the crew radius');
        }
      }
    }
    assert.deepEqual(layout, before, 'access resolution preserves the layout');
  });
}

test('boarding access supports a single berth and does not depend on room display names', () => {
  const layout = hangarLayout({ width: 8 });
  layout.dockedCraft.length = 1;
  layout.rooms[0].name = 'Localized room label';
  assert.equal(dockedCraftBoardingAccess(layout, 'craft-0')?.slot, 0);
});

test('boarding access rejects unavailable and duplicate craft IDs', () => {
  const layout = hangarLayout();
  assert.equal(dockedCraftBoardingAccess(layout, 'not-aboard'), undefined);
  assert.equal(dockedCraftBoardingAccess(layout, ''), undefined);
  assert.equal(dockedCraftBoardingAccess({ ...layout, dockedCraft: undefined }, 'craft-0'), undefined);
  layout.dockedCraft[1].id = 'craft-0';
  assert.equal(dockedCraftBoardingAccess(layout, 'craft-0'), undefined);
});

test('boarding access rejects nonfinite, invalid and overhanging craft geometry', () => {
  for (const [field, value] of [['x', NaN], ['z', Infinity], ['x', -Infinity], ['widthM', NaN],
    ['lengthM', Infinity], ['heightM', NaN], ['widthM', 0], ['lengthM', -1], ['heightM', 0],
    ['widthM', 6.01], ['lengthM', 12.01], ['rotated', 'yes'], ['x', -3], ['z', -1]]) {
    const layout = hangarLayout();
    layout.dockedCraft[0][field] = value;
    assert.equal(dockedCraftBoardingAccess(layout, 'craft-0'), undefined, `${field}=${value}`);
  }
  const rotated = hangarLayout({ rotated: true });
  rotated.dockedCraft[0].lengthM = 6.01;
  assert.equal(dockedCraftBoardingAccess(rotated, 'craft-0'), undefined, 'rotation cannot bypass side aisle limits');
});

test('boarding access rejects ambiguous rooms and malformed bounds', () => {
  const ambiguous = hangarLayout();
  ambiguous.rooms.push({ ...ambiguous.rooms[0], id: 'overlap' });
  assert.equal(dockedCraftBoardingAccess(ambiguous, 'craft-0'), undefined);
  for (const value of [NaN, Infinity, 0, 201]) {
    const layout = hangarLayout();
    layout.width = value;
    assert.equal(dockedCraftBoardingAccess(layout, 'craft-0'), undefined);
  }
  const invalidRoom = hangarLayout();
  invalidRoom.rooms[0].x = NaN;
  assert.equal(dockedCraftBoardingAccess(invalidRoom, 'craft-0'), undefined);
});

test('boarding safety allows a nominal hangar with sealed, healthy bulkheads', () => {
  const layout = hangarLayout();
  layout.rooms.push({ id: 'corridor', name: 'Corridor', component: 'storage', color: 0,
    x: 12, z: -2, width: 4, depth: 4, deck: 0 });
  layout.doors.push({ id: 'hangar-bulkhead', a: 'hangar', b: 'corridor', x: 10, z: -2, axis: 'x' });
  const state = createShipState(layout);
  assert.equal(hangarBoardingSafety(layout, state, 'hangar'), null);
});

test('boarding safety blocks fire, venting, hull breach and unsafe atmosphere', () => {
  for (const [field, value, expected] of [
    ['fire', 0.01, 'fire'], ['vent', true, 'vent'], ['breach', true, 'vent'],
    ['pressure', 0.55, 'pressure'], ['oxygen', 0.12, 'pressure'], ['co2', 3 / 760, 'pressure'],
  ]) {
    const layout = hangarLayout(), state = createShipState(layout);
    state.rooms.get('hangar')[field] = value;
    assert.match(hangarBoardingSafety(layout, state, 'hangar'), new RegExp(expected, 'i'), `${field}=${value}`);
  }
});

test('boarding safety blocks open, failed and missing hangar bulkhead state', () => {
  const layout = hangarLayout();
  layout.rooms.push({ id: 'corridor', name: 'Corridor', component: 'storage', color: 0,
    x: 12, z: -2, width: 4, depth: 4, deck: 0 });
  layout.doors.push({ id: 'hangar-bulkhead', a: 'hangar', b: 'corridor', x: 10, z: -2, axis: 'x' });
  for (const door of [{ open: true, health: 100 }, { open: false, health: 0 }, undefined]) {
    const state = createShipState(layout);
    if (door) state.doors.set('hangar-bulkhead', door);
    else state.doors.delete('hangar-bulkhead');
    assert.match(hangarBoardingSafety(layout, state, 'hangar'), /bulkhead/i);
  }
});

test('boarding safety fails closed for missing or malformed hangar state', () => {
  const layout = hangarLayout(), state = createShipState(layout);
  state.rooms.delete('hangar');
  assert.match(hangarBoardingSafety(layout, state, 'hangar'), /state is unavailable/i);
  state.rooms.set('hangar', { ...createShipState(layout).rooms.get('hangar'), oxygen: NaN });
  assert.match(hangarBoardingSafety(layout, state, 'hangar'), /state is unavailable/i);
});
