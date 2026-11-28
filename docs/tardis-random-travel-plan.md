# TARDIS random travel — plan (draft)

Status: steps 1, 2, the page part of step 3 and the model display (step 4) are implemented.

## Implementation status (2026-11-28)

Implemented:
- `src/tardis.ts`: DOM-free module. Trip draw from hash(seed, tripNumber, system) with no Math.random; help priority (Civ settlement, then biosphere, then any mapped system); destination URL builder (seed, g, system, date plus version keys). Unchanged.
- `tardis-lab.html` and `src/tardis-lab.ts`: seed input, trip button, replay, target type and reason, travel link, return link, phone layout (16px gutter). Shows `/assets/tardis/tardis-exterior.glb` and `/assets/tardis/tardis-interior.glb` one at a time with an Exterior/Interior switch (the 12 m room and the 1.4 m box do not share a useful scale). The interior is viewed from inside, near the wall facing the rotor. three.js is imported lazily; the replaced view has its geometry, materials and textures disposed. A missing file keeps the placeholder note. Without WebGL (or on a load failure) the page shows a text note and keeps all links, with no render loop and no retry.
- Registered in `vite.config.ts` as `tardisLab`.
- `src/tardis-civ-bridge.ts`, `tests/tardis-civ-bridge.test.mjs`: Civ summary build/parse/validation (4096-entry cap), storage mirror, and a browser check of the Civ tier in `tests/tardis-lab.browser.mjs`.
- `tests/tardis.test.mjs` (in the test run) and `tests/tardis-lab.browser.mjs` (browser check, not in `npm test`; starts `vite preview` on a free port over `dist`, or uses `ATLAS_URL`).
- Models: `public/assets/tardis/tardis-exterior.glb` (7,466 triangles) and `tardis-interior.glb` (28,780 triangles), assetctl validate 0 errors, 0 warnings.

Verified (observed):
- `node --test tests/tardis.test.mjs`: 6 pass, 0 fail.
- Civ bridge (2026-11-28): `node --test tests/tardis.test.mjs tests/tardis-civ-bridge.test.mjs`: 13 pass, 0 fail; `npm run build` clean; `node tests/tardis-lab.browser.mjs` ok including a seeded Civ summary that makes the trip report the Civ tier and a malformed summary that is ignored.
- `npm run build`: `tsc --noEmit` clean, vite build succeeded, `dist/tardis-lab.html` emitted.
- `node tests/tardis-lab.browser.mjs` (Chromium, SwiftShader, after `npm run build`): no console or page errors; seed from the query and from the input (Enter) works; a trip shows a target and reason, and trip 2 increments; the travel link carries seed, g, system (matching the displayed destination), wv/mv/bv, and `date` when the departure Atlas referrer has one (omitted at the catalogue epoch, as designed); both GLBs return 200 (no 404) and the canvas appears; the exterior/interior switch works; no horizontal scroll at 390 px (scrollWidth 390); with WebGL disabled the note, trip, travel and return links work with no errors. Screenshots in `test-results/tardis/`.

Civ bundle bridge (implemented, uncommitted): imported Civ observations still live in the in-memory registry of `CivilizationObservationPanel`, whose key is `JSON.stringify([universeSeed, bodyAddress])`. An import is bound to one canonical planet or moon address, so its system is the address without the `/planet/N[/moon/M]` slot. `src/tardis-civ-bridge.ts` maps that to `civKey(galaxyId, systemId)` (default cluster/group only, matching the TARDIS pool) and mirrors a per-seed summary `{ version: 1, seed, systems, updatedAt }` to `localStorage` key `atlas-tardis-civ:<seed>`. The panel registry is a `CivRegistryMirrorMap` (a `Map` subclass), so every set, replace, delete and clear rewrites the summary, and an empty registry removes the entry; stale entries are purged when the panel is created, because the registry starts empty on each Atlas load. `src/tardis-lab.ts` reads the summary for the current seed on load, on seed change and on every trip, passes it as `civSystems`, and reports the count (or why none is available, including ignored malformed data) in `#civ-note`. Interpretation: an imported Civ observation for a body counts as a Civ settlement presence for that body's system; settlement bindings inside the import are not inspected.

Not verified / open:
- Software rendering only (SwiftShader). Not tested on a real GPU, in a headset or on a Quest; no frame-time or memory measurement of the 28,780-triangle interior.
- Model URLs are root-absolute (`/assets/tardis/...`); a deployment under a sub-path would show the placeholder. Not tested.
- Dispose-on-switch is implemented but leak-free behaviour was not measured.
- Lever-sequence reuse is not done. The arrival note is shown on the TARDIS page before travel, not on the Atlas page.
- The return path goes to the departure Atlas (same-origin referrer) or `./index.html`; it does not use the `tm*` return parameters.
- Not added to `lab-center.html`, lab inventory tests or a changelog.
- Civ bridge not tested against a real Civ import in the Atlas UI (only the mirror map, the TARDIS page and seeded storage). Two Atlas tabs share one storage entry per seed and the later write wins; opening a new Atlas page purges all summaries. Systems outside the default cluster/group are not mapped.
## Findings

- No TARDIS model, interior, or GLB exists in the workspace. Searched
  `C:\Devstuff\GameDev` and `C:\LLM` by filename and content, excluding
  `.codex*` snapshots and `node_modules`. The only TARDIS-named hits are review
  notes and a Ship Lab test that uses a freighter called `TARDIS-FREIGHTER`.
- The closest existing pieces are:
  - `time-machine-lab.html` / `src/time-machine-lab.ts`: the temporal transit
    console. It picks a date and navigates to the Atlas with `date`, `seed`,
    `g` and `system` parameters.
  - `src/time-machine.ts` `chooseDestination`: a deterministic, seed-based pick
    of one system from the galaxy list.
  - Ship Lab / SpaceshipLab: an interior editor and walkable interior viewer for
    freighters. It is separate from the TARDIS and is not reusable as-is.
- Blender is installed at `C:\tools\Blender\blender.exe` (5.2.2 LTS). It is not
  on the default path that `tools/assetctl` expects, so set
  `ASSETCTL_BLENDER=C:\tools\Blender\blender.exe`. `blender smoke` passes with it.
- The catalogue (`src/catalog.ts`, `atlas-2.0.0`) generates galaxies, systems,
  and bodies. I have not verified whether it contains any civilization data.
  Civilization content arrives as imported Civ/Settlement bundles, which are
  optional and not present by default.

## Proposed behaviour (v1)

1. **Random destination.** Each TARDIS trip draws a destination from
   `hash(seed, tripNumber)`. The draw is deterministic, so a given seed and trip
   number always give the same place, and it is never a hidden random roll.
2. **Bias toward help.** Candidates are systems with a "helpful" target, in
   priority order:
   1. A system with an imported Civ settlement, if a Civ bundle is loaded.
   2. A system with a habitable or living planet (existing biosphere data).
   3. Any mapped system (fallback).
   The priority rule is documented on the page, so the player knows why they
   landed there.
3. **Arrival.** The TARDIS lands the player at the chosen system with a short
   on-screen note: the target type and why it was chosen. The return trip
   reuses the existing `tm*` return parameters.
4. **Interior.** Interior is a separate page or overlay: a console room with
   the lever sequence already in the Time Machine Lab. It is not a walkable
   Ship Lab interior.

## Model (blocked on Blender)

- Model and interior are a 3D asset task. Plan: Opus writes a Blender brief
  (`assetctl` brief schema), builds the exterior and interior, renders a review
  sheet, and exports GLB with validation.
- Blender is available (see Findings), so the model is built in Blender.

## Decisions

- Placement: a new `tardis-lab.html` page.
- Help targets: imported Civ settlements first, then planets with biosphere
  data, then any mapped system.

## Open questions

- None blocking. Whether the Civ bundle can be read from the TARDIS page is
  being checked during implementation; if not, the fallback order applies and
  this is reported.

## Implementation steps (once decided)

1. Destination picker with a deterministic trip-number seed, plus tests.
2. Help-target scoring (imported Civ first, then biosphere, then fallback).
3. Arrival note and return flow, with browser tests.
4. Interior page and model (Opus, Blender or fallback), then visual review.
5. Docs and changelog entry.
