# SpaceshipLab multi-deck contract

Status · 2026-10-25: connected multi-deck walking is implemented in Atlas and
the standalone Ship Lab checkout. Every populated deck must connect to the
crew-start deck through valid hatches between adjacent decks. Otherwise the
design remains in cutaway mode and crew walking is unavailable.

## Layout and connector rules

- A ship deck is an integer from 0 through 7. Rooms remain connected within
  their own deck; horizontal doors never connect coincident rooms on separate
  decks.
- An optional schema-1 `verticalConnectors` entry names its stable ID, adjacent
  lower/upper decks, endpoint rooms and shared 2 m × 2 m footprint. Import
  validates endpoint existence, containment, deck adjacency, alignment and
  overlap before replacing the current design.
- SpaceshipLab converts each connector to one linked vertical `DoorSpec`.
  Every populated deck needs a valid connector route to the deck containing the
  crew spawn. Unpopulated decks do not need a route.
- Seeded procedural layouts remain v2. Single-deck handoffs remain v3 with
  explicit deck 0. Stacked layouts use v4 and retain room, door and craft deck
  identities. The single-deck SVG plan export does not flatten a stack.

## Crew movement and safety

- E toggles the hatch for the connector at the crew's current location. Space
  transfers the crew through an open or failed-open hatch to a collision-safe
  landing in the named room on the other deck. Closed hatches block movement.
- Atmosphere and fire use the same hatch state: closed isolates the endpoint
  rooms; open and failed-open connect their pressure, tracked gases and fire
  exposure.
- Closing or repairing a hatch is held while the crew occupies its shaft.
- Active-deck identity is used for room lookup, walkability, collision,
  exposure, camera height, repairs, boarding and diagnostics. The renderer
  stacks decks at the established structural spacing; floor height remains
  the room's clear `deckHeightM`.
- Checkpoint schema v3 retains the active deck. Versions 1 and 2 remain
  loadable and place the crew on the crew-start deck. Diagnostics use schema
  v4 and include deck identity.
- Multi-deck simulation and walking are permitted only when the connector
  graph is valid. Invalid imports are rejected atomically; disconnected
  authored plans can still be inspected as cutaways.

## Scope boundary

Ship Lab custom craft interiors are still single-deck plans. Expanded interior
mode changes the bounded room-plan envelope relative to the exterior craft,
but does not add multi-deck child ships, nested craft or vertical connectors
inside the carried craft blueprint. Freighter multi-deck walking is independent
of the custom child-interior limit.

The freighter does not move during hangar approach rehearsal. Multi-deck
traversal does not imply flight, orbital physics or seamless walking between
the carrier and a docked craft; boarding is a validated page handoff.

## Verification record

Pass 644 ran `npm run test:pkg -- tests/spaceship-walking-collision.test.mjs`
in Atlas (10/10), Atlas `npx tsc --noEmit`, standalone Ship Lab
`npx tsc --noEmit` and `npm run build`. The standalone build passed with its
existing Vite advisory for the large Three.js bundle. No browser walkthrough,
deployment, repository synchronization or push was performed in that pass.
