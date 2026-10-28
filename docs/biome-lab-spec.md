# Biome system and first lab

Implementation specification, 2026-09-14. Follows
[planet validation labs](planet-validation-labs-2026-09-14.md).

Follow-up: [procedural biospheres and generator labs](procedural-biospheres-next-plan-2026-09-14.md)
specifies the next generation of this lab: procedural species morphology,
planet-specific species pools and habitat ranges shared across biomes. The
fixed recipes documented below remain the implemented baseline.

The companion [Biosphere Lab](../biosphere-lab.html) adds procedural morphology,
generated species pools, habitat membership and a dated lineage inspector.
See its [implementation contract and validation](biosphere-lab-implementation-spec.md).

## Scope and acceptance

Create a reusable deterministic biome/palette/placement module and an actual
Three.js biome lab at `biome-lab.html`. The first lab compares ecological
assemblages on controlled 128 m square terrain, including an ecotone between
two biomes. It is a generator/representation test bench, not evidence that
planet-wide vegetation has already been integrated or that the sample meshes
are production-quality photorealistic assets. Animals are declared future
habitat members and explicitly labelled as unimplemented; do not draw fake
animals or count them as visible content.

The existing universe remains the runtime authority. The new pure module is
camera-independent and usable by future planetary cells. A separate planet
integration must supply real climate/substrate/slope/wetness fields and spherical
cell ownership before the lab becomes a planetary ecosystem implementation.

## Shared TypeScript contract

`src/biome-ecology.ts` exports:

```ts
type BiomeId = 'woodland' | 'conifer' | 'grassland' | 'dry-scrub' |
  'wetland' | 'coast' | 'alpine' | 'volcanic' | 'regolith';
type ElementKind = 'tree' | 'shrub' | 'grass' | 'rock';
type ElementRecipe = {
  id: string; name: string; kind: ElementKind; form: string;
  color: string; minSizeM: number; maxSizeM: number;
};
type BiomeDefinition = {
  id: BiomeId; name: string; description: string; groundColor: string;
  elements: {recipeId: string; densityPerHa: number}[];
  fauna: {name: string; role: string; status: 'planned'}[];
};
type BiomePatchConfig = {
  seed: string; biome: BiomeId; blendBiome?: BiomeId;
  sizeM?: number; originX?: number; originZ?: number;
};
type BiomePlacement = {
  id: string; recipeId: string; kind: ElementKind;
  x: number; z: number; sizeM: number; rotation: number; color: string;
};
type BiomePatch = {
  version: string; config: BiomePatchConfig; placements: BiomePlacement[];
  counts: Record<ElementKind,number>; recipeCounts: Record<string,number>;
  areaHa: number; canopyCoverEstimate: number; groundCoverEstimate: number;
  rejected: {competition:number}; digest: string;
};
const BIOME_DEFINITIONS: readonly BiomeDefinition[];
const ELEMENT_RECIPES: readonly ElementRecipe[];
function generateBiomePatch(config: BiomePatchConfig): BiomePatch;
function biomeBlendAt(config: BiomePatchConfig,x:number,z:number): number;
function recipeFootprintM(recipe: ElementRecipe,sizeM:number): number;
```

Coordinates are absolute X/Z metres in the lab's canonical flat domain. Default
size 128 m; accepted sizes 32–256 m, finite origins and bounded seed length.
Reject malformed inputs. Biome blend uses a stable global boundary at X=0,
with a smooth noisy transition, never the current camera or patch edge. A
single-biome patch has weight zero for the optional second biome.

The blend-coordinate validation envelope includes one full 8 m candidate cell
beyond the maximum origin, patch size and competition halo. Candidate-cell
indices include the final halo cell, whose seeded sample may fall past the
nominal halo edge; this overscan keeps every generated sample inside the
validated domain without changing candidate positions or interior digests.

Use globally addressed candidates with separate recipe/hash channels. Resolve
competition with deterministic priorities and sufficient neighbour halo; a
patch requested separately must agree with the overlap of a larger request.
Constrain candidate counts and work before allocation. Stable IDs belong to
canonical positions/recipe domains, not the requested patch extent or render
order. Include the generator version in digests and exports. These constraints
are more important than fine art quality in the first lab.

Recipes should include distinct broadleaf/conifer trees, bushes/reeds, grasses
and at least angular/slab/rounded rock forms. Density values are controllable
engineering fixtures, not claims about Earth ecological measurements. Coverage
estimates use an explicit deterministic sample grid with documented projected
footprint rules; they are not GPU-visible coverage or ecological truth. Report
actual counts and overlap-aware estimated coverage rather than adding crown
areas blindly. Do not count tree branches as separate organisms.

`densityPerHa` is a candidate intensity before competition, not a guaranteed
accepted population density. Crown cover and understory ground cover are
separate estimates: a tree crown must not count as grass under that tree.
Preserve plausible layer coexistence rather than letting every grass tuft
exclude a tree crown. The sterile control presets have no planned wild fauna.
Grass placement records represent patches of blades, not individual organisms.
`recipeFootprintM` shares the projected envelope with the renderer. The initial
grassland fixture requires at least 20% sampled patch-envelope coverage; this
is an authored composition target, not measured foliage/pixel coverage or a
claim that the resulting scene is lush. Visible-density evaluation remains a
separate visual acceptance step and future diagnostic-mask measurement.

## Lab view

`biome-lab.html` loads `src/biome-lab.ts` and `src/biome-lab.css`. It provides:

- Seed, primary biome, optional second biome and regenerate controls.
- Draft settings show a notice while their effective seed, primary biome or
  ecotone differs from the applied settings. When a complete applied patch is
  ready, Discard draft settings restores exactly those three controls to its
  settings without regeneration. It leaves the applied configuration/patch,
  URL/replay, camera, visibility, recipe inspection, pinned reference, exports,
  renderer/preview freshness and generation error unchanged. The action is
  confirmed in the existing status with "Draft inputs restored. The applied
  patch is unchanged."
  It is hidden and disabled when no settings differ or `labReady` is false. A
  rejected seed draft that preserves the last ready patch can still be
  discarded; a failed rebuild that invalidates readiness cannot.
- Orbit/rotate, pan and zoom through Three OrbitControls; ground inspection
  and overhead preset buttons; clear scale and navigation hints.
- Instanced representations of recipes with distinct forms and size ranges.
- Show **Filters include X of Y placements** beside recipe inspection, counting
  committed patch placements with the same recipe/vegetation predicate used for
  mesh visibility. This reports filter-enabled placements, independent of the
  camera and WebGL preview; grass placements are patches. Zero matches explicitly
  reports that no placements are enabled; an empty applied patch has its own
  message. Refresh on recipe selection, vegetation changes and rebuild completion
  or failure, including replay recipe resolution. The count is unavailable while
  `labReady` is false, remains available during WebGL loss, and retains the current
  applied-patch count when seed pre-validation rejects a draft without invalidating
  readiness. Draft inputs and pinned reference metrics do not supply the count.
  Do not update this readout from the animation loop.
- Accepted placement counts by recipe (grass records count patches, not
  individual organisms), patch area in hectares, estimated canopy/ground
  coverage, accounted buffers in KiB (1 KiB = 1,024 bytes), render calls and a
  stable digest; list fauna separately as planned. Each recipe row reports
  accepted placements per hectare as its complete patch count divided by the
  committed patch area, rounded to at most two decimal places. Grass rows
  explicitly label these placements as grass patches.
- List the sorted union of recipes declared by the applied primary and distinct
  secondary biomes and recorded placement-count keys, with shared recipes listed
  once. An absent count displays zero accepted density and **0 · No accepted
  placements** as plain text; this does not identify why no placement was accepted.
  Only positive-count rows are inspection buttons, and the inspection selector
  continues to include only recipes with accepted placements.
- Recipe rows also show authored candidate intensity per hectare before
  competition, taken from the committed primary biome definition. Ecotones
  show primary and secondary endpoint intensities separately, including zero
  when a recipe is absent from an endpoint. These values are neither averaged
  over the patch nor a promised accepted density: spatial blend weights and
  competition determine the generated placements. Counts, area and intensities
  describe the applied patch, regardless of unapplied settings or visibility
  and recipe inspection filters. Area is displayed to at most four decimal
  places; density calculations use the unrounded `patch.areaHa` value.
- Each recipe row shows **Authored size parameter** from the recipe's
  `minSizeM`–`maxSizeM` range and **Accepted size parameter** from the minimum
  and maximum `sizeM` among that recipe's accepted placements in the complete
  committed patch, regardless of visibility or recipe inspection filters.
  Display endpoints use at most two decimal places and metres; aggregation
  uses the original values. A single placement has equal endpoints. Missing
  recipe metadata makes the authored range unavailable; no accepted placements
  displays **Unavailable — no accepted placements** for the accepted range.
  These are generator size parameters, not measured canopy heights or geometry
  dimensions. Zero-count rows remain plain text and recipe sorting is unchanged.
- Pin a complete applied patch as a comparison reference, replace it with the
  current applied patch or clear it. The reference retains only its generator
  version, configuration, digest, area, count/recipe-count records, competition
  rejection count and footprint estimates in the current tab; it retains no
  placements, geometry or scene
  and is cleared on reload. Show reference/current seed, biomes and digest,
  then four count paragraphs in fixed order: trees, shrubs, grass patches and
  rocks. Each shows `Reference N · Current N · Difference ±N` from complete-patch
  accepted placement records; grass counts are patches, not individual
  organisms. Show separate canopy
  and ground patch footprint rows with `Reference N.N% · Current N.N% ·
  Difference ±N.N pp`, reference/current candidates rejected by competition and
  their signed current-minus-reference difference, and recipe counts over the
  sorted union of recipe IDs. Each recipe row shows `Reference N · Current N ·
  Difference ±N`, treating absent counts as zero, retaining its name/ID and
  labelling grass counts as grass patches and other counts as placements.
  The comparison summary also counts recipe IDs whose current counts are higher,
  lower or equal to reference across that full union, treating missing counts as
  zero and displaying zero direction counts. The three counts total the union
  size and describe recipe-count changes, not ecology. They render only with a
  pinned reference and ready current patch, independently of Changed recipes only,
  recipe inspection and vegetation visibility filters. Export contracts stay unchanged.
  Footprint endpoints and differences are rounded independently to one decimal;
  differences use the unrounded current-minus-reference estimates in percentage
  points (`pp`), without another area normalization. Retain the disclaimer that
  footprints are projected recipe envelopes, not visible pixel coverage or
  measured ecological cover. Count differences are current minus reference;
  zero is displayed as `0`. Refresh the
  current comparison only after
  a successful complete rebuild. A failed rebuild retains the reference but
  marks current unavailable while `labReady` is false; seed pre-validation
  that leaves the applied patch ready also leaves its comparison intact. Draft
  inputs, visibility/inspection filters and camera changes do not affect these
  complete-patch metrics. Replay URLs, generation and patch identity remain
  unchanged. The downloadable patch JSON keeps its existing payload fields and
  adds a version-1 artifact envelope so consumers can distinguish format
  version from generator version.
- In Any direction, **Changed recipes only** filters rendered comparison recipe rows where current
  and reference counts differ, treating missing counts as zero. Show **Showing X
  of Y recipes** and, when the enabled filter has no matches, **No recipe counts
  differ.** The checkbox stays outside the replaced comparison panel to preserve
  focus. Its initially unchecked preference survives pinning, replacing, clearing
  and regeneration in this tab, resets on reload, and remains retained while the
  control is disabled without a ready current patch and pinned reference. Patch
  identities, all summary metrics and complete comparison JSON remain unchanged.
- **Comparison count direction** offers Any (default), Higher and Lower outside
  the replaced comparison panel. It filters the derived visible recipe IDs before
  the existing order, using current-minus-reference accepted placement counts and
  missing counts zero. Higher/Lower exclude equal counts and ignore the retained
  Changed recipes only preference, which matters in Any. Grass counts are patches;
  directions do not rank ecological quality. The visible count names the direction
  and a zero-match direction says no recipe counts are higher/lower than reference.
  Enabled only with a complete current patch and pinned reference, its tab-local
  preference survives pinning, replacing, clearing and regeneration, resets on
  reload and is retained while disabled. Full-union summary totals, export union
  and ordering, stale inspection guards, scene and applied filters stay unchanged.
- Comparison recipe rows with known metadata and a positive current count offer
  an **Inspect current [recipe name]** button while a reference is pinned and
  `labReady` is true. Reference-only and zero-current rows remain text-only.
  The command uses the existing recipe inspection path, updating the selector,
  visibility, inspection status, recipe-row state and replay URL; Show vegetation
  still controls plants. It leaves the reference and complete-patch comparison
  metrics intact. On click, require the same applied patch and pinned reference
  objects captured when rendering the row, current readiness, a known recipe,
  a positive current count and an enabled button still connected inside the
  comparison panel. Stale or detached actions do nothing.
- Use reference settings replaces only the draft seed, primary biome and ecotone
  fields with the pinned reference configuration. It preserves an empty ecotone
  or one equal to the primary biome exactly, refreshes the draft notice and
  reports that Regenerate applies the copied settings in its own accessible
  status. The action requires a reference, rechecks it on click and remains
  available after a failed rebuild. It neither rebuilds nor changes the applied
  patch, pinned metrics, replay URL, renderer, camera, visibility or inspection.
- Export comparison JSON is a separate action available only with a pinned
  reference and a complete current patch; its handler rechecks both conditions.
  The version-1 `biome-patch-comparison` artifact snapshots reference and current
  identities separately: generator version, configuration, digest, areaHa,
  type/recipe counts, exact `rejected.competition` counts and canopy/ground
  projected footprint estimates. It records
  `differenceDirection: "current-minus-reference"`, unrounded
  `differences.areaHa` in hectares (not normalized), unrounded type counts,
  recipe-count differences over the sorted union of IDs (absent counts zero),
  numeric `differences.rejected.competition` (current minus reference), and
  numeric footprint differences in percentage points. These rejection fields
  extend the version-1 metric artifact additively. UI and export scope describe
  candidates rejected by competition, not ecological quality or coverage.
  Scope metadata states
  that these are complete applied patches independent of drafts, visibility and
  recipe filters or camera; both exported snapshots contain metrics only and
  omit placements. Each patch keeps its own seed, biomes and area. No normalization
  or claim of matching experimental conditions is made.
  One detached metric snapshot drives JSON, filename and download feedback.
  Dedicated accessible `comparison-export-status` reports preparation,
  synchronous failures and **Download requested**, which does not confirm a
  saved file. Failures are retryable and leave readiness and generation errors
  intact. Comparison URLs have their own tracked idempotent cleanup, independent
  of patch JSON/PNG exports, on failure, the one-second download grace period
  and `pagehide`. This action has not received new browser acceptance.
- Export the complete configuration, generator version, digest, metrics and
  placements to a typed `biome-patch` JSON artifact with `schemaVersion: 1`.
  The artifact schema version is independent of the `version` generator
  identifier and does not enter the deterministic patch digest; existing
  payload fields remain available.
  The existing `labReady` guard remains independent of WebGL preview and PNG
  availability. A request captures the applied patch/digest once for its JSON,
  filename and dedicated accessible `json-export-status`; unapplied settings
  and visibility/recipe filters do not change the complete patch contents.
  Preparation, synchronous snapshot/serialization/Blob/URL/DOM/activation
  failure and **Download requested** feedback use that export status without
  changing generation readiness, errors or renderer freshness. Download
  requested does not confirm a saved file. Each URL is tracked immediately
  after creation and owns idempotent cleanup for failure, the one-second
  download grace period and `pagehide`; repeated exports own independent
  timers/URLs and can be retried. Existing JSON payload fields and PNG lifecycle
  are retained. This change has not received new browser acceptance.
- Save the current canvas as a PNG at its backing pixel resolution, retaining
  the current camera, visible recipe/vegetation filters and inspection fog.
  Controls and diagnostics are excluded. Export requires a valid patch and an
  available WebGL preview; changes to the preview while encoding cancel the
  pending download. PNG encoding has a 15-second deadline: timeout reports a
  failure and enables another attempt when the preview is available. Preview
  changes, export completion and `pagehide` clear the timer; leaving the page
  also cancels pending PNG requests and releases the busy state. Late callbacks
  from cancelled or timed-out requests cannot change status or create a
  download, even if browser encoding continues. Each PNG URL owns idempotent
  cleanup for failure, its one-second download grace period and `pagehide`,
  independently of JSON and clipboard requests. Returning through the browser
  back/forward cache preserves the preview and permits another PNG attempt.
  This image export has not received new browser acceptance.
- Reopen an applied patch from a replay URL containing its seed, primary biome,
  optional ecotone, named camera preset, vegetation visibility and optional
  named recipe inspection. A recipe must be a known, nonempty ID; omission means
  no recipe selection. Unknown biome/view/recipe values and seeds longer than
  80 characters are ignored with a status message. Replay links reproduce the
  current generator output and named view; they do not store an arbitrary
  OrbitControls camera pose, and old links can change when the generator version
  changes.
- A link back to Universe Atlas and a visible statement that this is controlled
  lab terrain and not a completed planetary environment.

Keep cameras, renderer and geometry resident between regeneration where safe;
dispose replaced geometries/materials explicitly. Cap geometry/instances and
account typed-array buffers. Avoid per-frame generation, transparent blended
crowns and unbounded shadows. The controlled bed can be flat to isolate biome
composition; include metre scale cues and biome ground-colour transition.

Keep RAF active for OrbitControls damping and render recovery, but draw only
when the scene or camera is dirty or the preview is recovering. Existing counter
invalidation also requests a draw; only a successful render with a live context
clears it. Hidden/departed pages skip preview work, and visibility or BFCache
return requests a fresh draw. PNG saving still renders explicitly before encoding.

For automation expose read-only `window.__biomeLab` diagnostics with ready,
config, counts, recipeCounts, digest, coverage, renderer calls/triangles and
accounted bytes. Do not expose a second mutable generator implementation.

The detached `renderer` snapshot includes `fresh`, independent of patch
readiness and the `previewState` lifecycle. Regeneration, recipe/vegetation
visibility, camera movement, named views, fitting, resize and WebGL
loss/restoration invalidate the counters. While pending, `fresh` is false,
`calls`, `triangles`, `memory.geometries` and `memory.textures` are `null`, and
the displayed render-call count is cleared to a pending/unavailable label.
WebGL reporting context loss before its event also makes the snapshot stale.
Numeric zero is a valid fresh counter. A successful render followed by a
context-loss check makes all four counters numeric and immediately refreshes
the displayed count; later fresh frames retain the 300 ms display throttle.
PNG saving continues to use GPU availability and can render its own fresh
frame while measurements are pending. `accountedBytes` remains the independent
buffer estimate. This freshness change has not received new browser acceptance.

## Verification

Pure tests: same configuration repeatability; different seeds change output;
finite bounds; stable IDs; overlap/request-order independence; valid recipe
references; woodland/conifer/grassland differ; regolith/volcanic no living
elements; fauna explicitly planned; smooth blend values and both sides
represented; invalid/oversized requests rejected; coverage bounded 0–1.

Browser tests: load all biome presets, change seed and blend, regenerate,
inspect at ground/overhead views, verify counts/digests update, perform real
OrbitControls interaction, export JSON and inspect screenshots for coverage
and distinct silhouettes. No runtime exceptions, bounded draw/resource use,
repeat regeneration without resource growth. Include desktop and narrow layout.
Passing these tests establishes a functioning lab, not a natural-looking planet.

Targeted manual comparison checks (not run for this change): pin the initial
applied patch and confirm zero deltas; edit draft seed/biomes without applying,
then change filters/camera and confirm the comparison is unchanged; regenerate
a different single biome and an ecotone and inspect signed counts, percentage
points and added/removed recipe IDs; replace the reference and confirm zeros;
compare reference/current competition rejection counts against each applied
patch's `rejected.competition`, including the signed UI/JSON delta and exported
exact per-patch values; confirm draft/filter/camera changes leave them unchanged;
clear and re-pin. Exercise a rebuild failure and confirm reference retention,
current unavailable and disabled pin/replace; recover by successful regeneration.
Exercise invalid seed pre-validation while a complete patch is applied and
confirm its current comparison is retained. Reload and confirm no reference
persists. Inspect the controls and long seed/digest text at narrow width.

Publish the lab alongside the app, with a discoverable entry from its controls.
Document measured results and remaining work in this file. Keep source
references in the linked research documents and disclose recipe approximations.

## Review findings during construction

The initial implementation draft exposed deficiencies that passing basic
repeatability/count tests would miss. Grass density could be numerically nonzero
but visually negligible. Piecewise random blend offsets could jump at grid
boundaries. Greedy competition against previously accepted candidates could
propagate dependencies beyond a fixed halo. Those are acceptance failures,
not intended biome properties. Coverage, blend continuity and overlapping
requests therefore receive dedicated checks before release.

The viewer must also share the blend field, use actual metre dimensions, put
its patch on the displayed bed and dispose instance buffers on regeneration.
Its simple specimen meshes demonstrate assemblage differences; their botanical
and geological realism remains a separate nursery/art review task.

## Implemented first lab and validation

The lab is implemented at `biome-lab.html` with nine biome presets, 19 element
recipes, repeatable seeds, optional two-biome transitions, ground/overhead views,
OrbitControls and JSON exports. Universe Atlas has a Biome lab link beside its
view controls. No ecosystem is installed on a planet by opening this lab.

Replay links use `seed`, `primary`, optional `blend`, and `view` query
parameters. The address bar tracks only the successfully generated
configuration and the last named view preset; manual camera orbit is not
serialized. Invalid replay parameters fall back to the default or remaining
valid values and are reported in the status line. The `Copy replay link` button
copies the normalized current URL when clipboard access is available.

The final unit suite passes 119 tests, including eight new ecology cases.
Those exercise repeatability, multiple overlapping patch requests, finite
coordinate bounds, explicit recipe membership, smooth blend boundaries,
sterile controls and independent shrub/grass footprint sampling. The browser
lab test visits every preset, regenerates seeds/blends, changes camera pose
through actual controls, exports and checks JSON, repeats regeneration and
checks a narrow viewport. All 19 recipe geometries are checked for finite
positions/normals, valid triangles and nondegenerate faces. Type checking and
the production build pass. The pre-existing large Rapier chunk advisory remains.

The normal universe browser regression also passes galaxy, system and planet
navigation plus its mobile layout. The lab runs on the desktop browser; no new
physical-headset acceptance or native performance benchmark is claimed.

Representative `LETHRA-BIOME-01`, 128 m square results:

| Preset | Trees | Grass patches | Rocks | Estimated canopy footprint | Estimated ground patch footprint |
|---|---:|---:|---:|---:|---:|
| Woodland | 95 | 239 | 26 | 9.2% | 17.4% |
| Conifer forest | 109 | 102 | 26 | 14.7% | 7.3% |
| Grassland | 0 | 405 | 37 | 0% | 27.6% |
| Wetland | 42 | 550 | 13 | 2.4% | 67.0% |
| Volcanic | 0 | 0 | 376 | 0% | 0% |
| Regolith | 0 | 0 | 245 | 0% | 0% |

These numbers describe the authored fixtures, not real-world census data.
Shrubs are counted separately in the UI/export. A grass record is one patch
of blades, not one organism. Footprints are unions of sampled projected
envelopes and can be much larger than actual visible leaf/blade coverage.

The all-preset browser run uses 4–7 draws for individual presets and 10 for
the woodland/scrub transition. After warming all recipes it retains 21 Three.js
geometries and two textures; the transition accounts 632,750 bytes of geometry,
instance and ground-texture buffers. This estimate includes CPU/GPU copies and
the mipmapped ground map, not all JavaScript/driver/framebuffer memory. Repeated
regeneration does not increase those measured resource counts. Captures and
reports are preserved under ignored `test-results/biome-lab-accepted`.

Visual review rejected an earlier malformed grass primitive and a broadleaf
trunk/crown gap; both were corrected before release. The accepted compositions
still use simple specimen meshes, sparse visible blades and flat reference
ground. They are suitable for examining recipe membership, placement and
transitions, not for certifying realistic forests. The next stages are visible
coverage masks and density controls, improved specimen families, planetary
habitat queries and continuous flight through those generated habitats.

Run `npm test`, `npm run build`, then serve the build and run
`npm run test:biomes`. Set `ATLAS_HARDWARE=1` to request hardware rendering;
`ATLAS_URL` may specify the complete biome-lab URL and `ATLAS_RESULTS` the
artifact directory. Serialize browser/GPU runs and keep builds outside them.
