# Runtime kit roadmap

This roadmap tracks the next Universe Atlas extractions after Creature Kit and
Flora Kit. Complete each kit, its performance work, Atlas integration and
release validation before starting the next one.

**Consumption model.** Atlas keeps each kit **vendored**, not as a Git
submodule. For Creature Kit that means a sha-pinned copy of the kit's files at
their original paths plus a built package and Lab (`vendor/creature-kit/`,
receipts `VENDOR.json`, `PACKAGE.json`, `LAB.json`), written only by
`node scripts/sync-creature-kit.mjs --write --kit <dir>` from a committed kit
checkout. See `docs/creature-kit-consumption.md`. Kit-owned files are edited in
the kit repository and re-synced; an edit made inside Atlas is reported as drift
by `creature-kit-vendor`, `creature-kit-vendor-head` and `creature-kit-lab-drift`
(the 2026-12 re-sync moved all such edits upstream: the kit's
`docs/ATLAS_UPSTREAM_2026-12.md`). A new kit follows the same pattern: its own
public repository, a versioned API, and a receipt-checked vendored copy in Atlas.

## Gate 0: reliable validation

Gate 0 must be green before any further extraction starts.

- **Windows command length (fixed here).** `npm test` listed every test file on
  one command line and failed on Windows with "The command line is too long".
  The exact ordered list now lives in `tests/default-suite.json` and is expanded
  in Node (`tests/helpers/default-test-suite.cjs`, a `--require` preload) before
  test discovery. New tests are registered by appending to that JSON list.
- **Terrain budget acceptance (fixed here).** The pending-tile reservation now
  exceeds the largest installed tile measured in the stress fixture, budget
  pressure enters once and recovers, stationary water refresh settles without
  blocked refreshes, and the ocean continuity fixture reaches LOD 18 with an
  explicit camera frustum and test-only terrain budget. The leaf-loop cache is
  compared with an uncached control generated from current source.
- **Steady performance checks (fixed here).** The allocation audit judges its
  no-op control by the mean of two repeated runs instead of failing on one noisy
  sample, and the surface-worker cancellation test allows 30 s on a loaded host.
- **Open: CI.** `main` has no CI workflow; the earlier one was written for the
  submodule model. A vendored-model workflow is a follow-up: plain clone,
  `npm ci`, `tsc --noEmit`, `vite build`, `npm test`. Use `fetch-depth: 0`
  because the performance and drift checks read historical baselines.
- **Open: Linux case collision.** An earlier CI run reported that Vite/esbuild
  could not read `vendor/creature-kit/package.json`, which the uppercase
  generated receipt `vendor/creature-kit/PACKAGE.json` can collide with on a
  case-insensitive match. The proposed fix is to emit the receipt under a
  distinct name (for example `creature-kit-manifest.json`), remove the legacy
  file transactionally and add a regression test that bundles the generated
  package with esbuild. It touches the sync script and receipts, so it is left
  for its own change.
- **Known open TODOs** reported by the suite concern the BIOME2 site-ring
  baseline, the specified geophysics rank target, the PDD fell-colour band and a
  known pre-existing fauna near-drop case.

## Per-kit performance gate

Every kit performs a performance audit against fixed representative scenarios
before and after extraction: record CPU time, allocation and heap growth,
instance or tile counts, draw calls, GPU memory and visual coverage; profile
first; implement only optimizations the measurements justify; keep parity with
the current output (bounds, LOD coverage, deterministic hashes, rollback and
disposal safety); report before/after numbers in the kit's and Atlas's
validation. If measurements show no safe optimization, document the evidence and
the remaining bottleneck instead of making a speculative change.

Separate Node CPU evidence from browser and GPU evidence, sampler construction
from warm throughput, and tile CPU time from transfer bytes. Treat
combined-scene GPU figures as context, not as evidence about one subsystem.

## Per-kit release gate

Each kit must have an independently buildable public repository, a versioned
API, complete extraction provenance, focused tests and a useful Lab or review
surface. Integrate Atlas through the vendored, receipt-checked copy described
above, with no editable duplicate of kit-owned files. Verify a clean plain
`git clone` of Atlas: `npm ci`, `tsc --noEmit`, `vite build` and the full
`npm test`, plus the kit's own build and tests and runtime parity. Publish the
kit commit before advancing and publishing Atlas. Finish all gates for one kit
before beginning the next.

## 1. Planet Surface Kit

Keep deterministic terrain, mountains, landforms, craters, geophysics, active
climate fields and active surface-biome fields in one repository initially,
with separate versioned terrain, climate and biome exports. These systems are
currently coupled (`terrain.ts` consumes surface climate and biomes, while the
climate grid shares terrain's continental-height assumptions). Atlas retains
catalogue and stellar state, world-time/lifecycle conversion, worker
scheduling, renderer residency, navigation/collision, scene integration and
river-region activation.

Measure terrain sample throughput, tile generation and transfer latency,
allocation/heap growth, active tile/LOD counts and frame cost on fixed planet
scenarios. Profile repeated deterministic noise/height queries, tile geometry,
parent morphing and material sampling. Implement evidenced improvements while
preserving fixed-seed height/sample/tile parity, climate agreement, seams,
morphing, water refresh and existing memory/frame budgets.

Use fixed dry, frozen, coastal and massif samples; build tiles at L0, L8,
carving-transition, L14 and L20/22; and run stationary, turning, low-flight,
contact and water-seek renderer scenarios. The existing leaf-loop cache and
climate allocation improvements are already implemented and must not be
recounted as new kit wins. Profile tile staging arrays/temporary lattice objects
and duplicated climate/biome work before trying typed-array construction,
invariant hoisting, or bounded tile-local reuse. Keep renderer worker
scheduling, caches and residency in Atlas.

## 2. Biosphere Kit

Extract dated species and lineage history, trait/growth evaluation, habitat
suitability and ecological assemblages. Inputs are resolved lifecycle,
climate and habitat samples; canonical animal genomes come from Creature Kit.
Outputs are deterministic species and habitat data for Flora and Creature
consumers. Atlas retains planet lifecycle and clock adapters, population
placement/streaming, navigation and scene rendering. Do not create a second
animal generator or turn the legacy reference Biome Lab into a runtime kit.

Start by measuring the live `biosphere-model.ts` generation and dated query,
then the Atlas `biosphereStateAt` and life-gate handoff separately. Cover cold
history creation, warm hits, same-date frames, adjacent dates, forward/reverse/
random seeks and representative sterile, mature and extinct states. Candidate
work includes memoizing the dated projection by history identity and integer
Myr, and reusing canonical species/archetype views at the Atlas fauna handoff;
measure retained memory and mutable-result compatibility before adopting either.
The compiled niche evaluator and ecological assemblage modules currently have
no production caller, so treat them as optional API scope until a real consumer
and end-to-end benefit are demonstrated. Keep Atlas-only population placement
and per-anchor herd selection outside the kit unless the versioned boundary
explicitly moves them.

Measure dated-query throughput, repeated habitat/species evaluation, cache hit
rates, allocation/heap growth and memory across seek-heavy and multi-planet
scenarios. Implement improvements only against measured costs; preserve
species, lineage, genome and dated-output parity, extinction/existence gates,
and visit-order/date-seek independence.

## Possible follow-up: Tree Kit

Not scheduled. The earlier proposal (superseded PR #1) extracted the Atlas
runtime tree presentation as a Tree Kit published as a Git submodule. That
extraction and its submodule wiring are **not** part of this roadmap. If it is
picked up later it must use the vendored model above and the per-kit gates.

Scope the earlier proposal considered: tree asset families, resolved species
recipe inputs, allometry and structural variants, instanced rendering, bark and
wind/leaf materials, LOD coverage and mip handling, captured far impostors and a
focused Tree Lab sharing the same implementation as Atlas, with `PlanetForest`
population identity, habitat/terrain/water eligibility, residency, world-time
conversion and planetary canopy integration staying in Atlas, across a versioned
API of resolved traits, instance rows, lighting and wind inputs. Its
measurement plan: record the fixed stationary, turn, walk and low-flight CPU
scenarios of `tests/forest-frame-benchmark.mjs`, then add same-view
browser/device captures for near/middle family meshes and far impostors (tree-only
draw calls, triangles, GPU pass time, upload bytes, cold/steady/dispose memory).
Candidate optimizations to verify, not assume: sharing bark payloads (an existing
estimate is about 19.6 MB for the current two families), foliage mip/cutoff
changes, family-load peak reduction and far-atlas residency. Preserve the
existing stationary zero-write result.

Water, atmosphere and civilization extraction are deferred unless later work
shows a clear reusable runtime boundary.
