# Biosphere generator lab implementation

## Current rendering direction — 2026-09-28

The [desktop realism plan](desktop-realism-implementation-plan-2026-09-27.md)
will reuse the existing dated species and lineage catalogue for plant recipes,
bounded structural variants and individual instance parameters. Binding canonical
planetary forest cells to those recipes is still planned. Lab specimen detail
does not imply that the planetary renderer already supports those assets.

Follow-up: [Creature Lab](creature-lab-implementation-spec.md) expands the
catalogue to `biosphere-lab-2`, with 12 plants and 12 animals. It adds separate
articulated anatomy, walk/run and full ancestor-chain displays. The original
Biosphere Lab still renders static community specimens and links to the archived
Creature Lab. That lab uses a separate generator address, so the link does not
preserve the selected animal's identity; the UI warns that specimen identity,
date, and growth stage do not carry over. The implementation and measurements
below describe the original v1 baseline unless explicitly updated.

This increment implements the procedural-biospheres research as an inspectable
lab, not full planetary climate, ecology or calibrated evolutionary simulation.
Preserve the existing biome lab and its deterministic fixtures. Link the new
`biosphere-lab.html` from it and from the main app. Both pages stay available.

## Shared contract

Own files: data agent `src/biosphere-model.ts`; phenotype agent
`src/biosphere-geometry.ts`; viewer agent `biosphere-lab.html`,
`src/biosphere-lab.ts`, `src/biosphere-lab.css`. Root owns tests, links, build and
documentation. New exports below are the integration boundary; communicate
changes before making them.

```ts
export type PlanetProfile = 'temperate' | 'arid' | 'cold' | 'airless';
export type SpeciesKind = 'tree' | 'shrub' | 'grass' | 'animal';
export type PlantFamily = 'branching' | 'spire' | 'bush' | 'blade';
export type Family = PlantFamily | 'quadruped';
export type Traits = {
  heightM:number; widthRatio:number; branchCount:number; branchAngle:number;
  leafLength:number; leafWidth:number; leafDensity:number; curvature:number;
  legRatio:number; bodyLength:number; headRatio:number; tailLength:number;
  color:string; woodColor:string;
};
export type Species = {
  id:string; name:string; lineageId:string; parentId:string|null;
  kind:SpeciesKind; family:Family; birthMyr:number; deathMyr:number|null;
  traits:Traits; niche:{minTempK:number;maxTempK:number;minMoisture:number;
    maxMoisture:number;maxSlope:number};
  diet:'producer'|'browser'|'grazer'; dispersal:'land';
};
export type Habitat = {
  id:string; name:string; temperatureK:number; moisture:number; slope:number;
  reachable:boolean; groundColor:string;
};
export type RockFamily = {
  id:string; name:string; form:'angular'|'layered'|'rounded'; color:string;
  scaleM:number; elongation:number; layers:number; roughness:number;
};
export type HistoryEvent = {id:string;dateMyr:number;kind:string;label:string;speciesId?:string};
export type BiosphereWorld = {
  version:string;seed:string;planetId:string;name:string;profile:PlanetProfile;
  formationMyr:number;surfaceMyr:number;microbialMyr:number|null;
  species:Species[];habitats:Habitat[];rocks:RockFamily[];
  events:HistoryEvent[];digest:string;
};
export type Membership = {speciesId:string;suitability:number;occupied:boolean;reasons:string[]};
export type DatedBiosphere = {
  dateMyr:number;dateNs:string;stage:'unformed'|'forming'|'sterile'|'microbial'|'complex';
  surfaceAvailable:boolean;species:Species[];digest:string;
};
export type Placement = {
  id:string;speciesId:string|null;rockId:string|null;variant:number;
  x:number;z:number;rotation:number;scale:number;
};
export function generateBiosphere(seed:string, profile:PlanetProfile):BiosphereWorld;
export function biosphereAt(world:BiosphereWorld,dateMyr:number):DatedBiosphere;
export function habitatMembership(world:BiosphereWorld,species:Species,habitat:Habitat,dateMyr:number):Membership;
export function communityPlacements(world:BiosphereWorld,habitatId:string,dateMyr:number):Placement[];
export function specimenTraits(species:Species,variant:number,stage?:'juvenile'|'adult'):Traits;
```

`dateMyr` is a finite integer million-year offset from the existing catalogue
reference date, limited to [-20000,20000]. It is an intentionally coarse lab
control, converted exactly to `atlas-time-1` decimal nanoseconds using YEAR_NS.
It is not elapsed planet age or age since the Big Bang. All dates and life events
use half-open existence intervals [birth, death). Unknown physics must not be
presented as a scientifically predicted world history.

Generate 4 plant lineages (branching tree, spire tree, bush, blade), each a founder
plus 2 descendant species, and one quadruped lineage with 3 species. Derive actual
traits from planet+lineage identity and inherit bounded changes at branching;
individual variants must preserve recognizable species structure. Include one
extinct founder and a budding parent that remains alive. Airless world has no
biological species/events. All worlds have 3 generated geological families.
Three living profiles and different seeds must produce different morphology,
habitat descriptors and names, not only IDs or placement colours. 5 habitat
descriptors: sheltered upland, river corridor, dry slope, cold ridge, isolated
island. Names and conditions generated per world. Island is suitable for some
species but unoccupied without a land dispersal route. Suitability is a bounded
heuristic, separated from occupancy, dates and resource eligibility. Generalist
fixture should occur in 2 habitats, specialist excluded from dry/cold extremes.

Community placement uses globally keyed stable candidate slots in a fixed 64 m
square test plot, capped at 700 total representations, 4 variants per species.
Do not sample population membership from camera state. Rock IDs persist through
dates; animals are morphology specimens, not animated population simulations.
Plants absent before origin, rocks absent before surface, all surface absent
before formation. No forced decorative plants on sterile or microbial controls.

## Geometry boundary

```ts
import type {BufferGeometry} from 'three';
import type {Species,RockFamily} from './biosphere-model.ts';
export function createSpeciesGeometry(species:Species,variant:number,stage?:'juvenile'|'adult'):BufferGeometry;
export function createRockGeometry(rock:RockFamily,variant:number):BufferGeometry;
```

Return metre-sized, Y-up, grounded meshes with position, normal and vertex colour.
Renderer uses a white vertex-colour standard material; do not multiply albedo
twice. Species geometry contains real procedural branching and leaf/blade
structure, not old single-blob crowns. Quadrupeds have 4 grounded legs, torso,
head and tail with inherited proportions; label as static morphology prototypes.
Rocks vary fracture silhouette/layering/rounding within a geological family.
Bound generated triangles and branch recursion, validate finite nondegenerate
geometry. Geometry is CPU-generated code with seeds/version provenance; no
external asset downloads. Cache bounded prototypes and dispose instance buffers
on every view change; old seed's resources must be released.

## Viewer and diagnostics

New lab default is nursery, with modes nursery/community/lineage; planet seed,
profile, global date input/preset eras, habitat and selected species controls.
Search species filters only Species / archive choices by trimmed case-insensitive
name or ID substring, retaining catalogue order and date-based archive labels.
Clear species search restores all choices. Matching/total counts exclude the
single `Selected · outside search` option retained when the selected species does
not match. Typing or clearing does not change species selection, date, scene,
camera, habitat, lineage scope or exports. The search survives date changes and
direct species inspection, resets on regeneration start and reload, and is absent
from replay links. Choices refresh after selection fallback and direct selection;
failed regeneration leaves no stale prior-world choices available. If generation
produced a world but view construction failed, a later successful `setDate()`
view rebuild republishes that retained world seed and refreshes species choices
and seed-draft feedback only after `buildView()` succeeds. The user seed draft
is preserved. A true generation failure has no generated world and still requires
regeneration; failed date/view recovery does not publish the seed. Generated
source arrays and export metadata remain unchanged.
Reapply retained date displays the current generated world's retained `dated.dateMyr`
and calls the existing `setDate(retainedDate)` path, including validation and view
rebuilding. It is enabled only after successful current-world generation, with a
valid retained date and a differing date draft or flagged date validation. It
updates after input, regeneration and date application, and stays disabled after
failed regeneration until successful retained-world date/view recovery. A view/rendering failure alone is not a date validation
error. This control neither directly sets readiness nor restores a prior rendered
scene; generation, seed, profile and ordinary date-application semantics remain.
Nursery shows 4 distinct individual variants of selected species at fixed metre
scale plus geological specimens (or rock-only nursery for sterile worlds).
Allow juvenile/adult and neutral-colour toggle to inspect structure independently
of colour. Show selected species traits, parent, dates and habitat range table.
The Selected species detail also displays the exact `Species ID` and
`Recorded parent ID` as text. A null parent ID reads `None (founder)`; a non-null
parent ID remains visible even when its parent record is missing. The existing
parent-name row continues to show the resolved name, `founder` or `unknown parent`.
These read-only identity fields do not change selection, date or lineage links.
The read-only `modeled duration` row, immediately after `life`, shows
`deathMyr - birthMyr` in Myr from modeled origin to extinction for a species with
a finite extinction date. A null `deathMyr` reads `Open-ended; no modeled
extinction date`, without deriving a duration from the selected date or claiming
an infinite duration. This species existence interval is not an individual
organism lifespan and remains inspectable for unborn and extinct archive species.
The read-only `modeled history` row shows the modeled species-history interval
relative to the applied `dated.dateMyr`: Myr until modeled origin for unborn
species, Myr since modeled origin for living species, or Myr since modeled
extinction for extinct species. Origin equality is living at 0 Myr; extinction
equality is extinct at 0 Myr, consistent with `[birthMyr, deathMyr)`. A null
`deathMyr` remains open-ended. Editing the date input does not change this row
until a date is applied. An empty species catalogue retains its existing
placeholder. This interval describes modeled species history rather than an
individual organism age.
The habitat range table exposes the selected species' exact temperature bounds
in K, moisture bounds as a 0–1 index, and `maxSlope`. Each habitat row also shows
its exact temperature, moisture, normalized slope fixture index (not degrees),
and reachable/unreachable state beside the existing rounded suitability,
occupancy and reasons. Niche bounds remain inspectable for archive species;
an empty species catalogue supplies no invented niche values.
Lineage mode displays an actual dated branching graph/timeline with ancestor
selection and readable extinct/unborn/living status. A future species may be
inspected as a labelled archive specimen but cannot populate an earlier
community. Formation/microbial views state why no plants are present.
The **Lineage scope** select defaults to **All species**, with **Selected
species + ancestors** and **Selected species + descendants** alternatives. It is
local to the current tab; neither replay-link format stores it. Ancestor scope
follows `parentId` through the complete world's ID map, stopping at a founder,
missing parent or repeated ID. Missing ancestor records and cycles are disclosed
without inventing links. Descendant scope builds a parent-to-children map from
recorded `parentId` relations, then iteratively visits the selected species and
all reachable children. A visited-ID set prevents cycles; repeated IDs are
skipped with an explicit cycle disclosure, while other branches are retained.
Rows retain `world.species` order and include extinct and unborn archive
relatives; a founder in ancestor scope or a leaf in descendant scope shows one
row. Date bounds still come from the entire catalogue, while row indices,
connectors, chart height and the applied-date marker's height use the visible
subset. A scope status reports visible and total species counts, followed by the
applied Myr date and living, extinct and unborn/archive counts among the shown
species. Each visible record is classified once with the same dated status as
its timeline row, so the three counts sum to the displayed species count.
These are modeled species records, not organism counts or global biodiversity;
missing ancestor records contribute no invented records. The chart's accessible
label and SVG export scope disclosure reuse this status. An empty world retains
the status `No species lineage is available.` The select
is unavailable without a ready world and valid selection, including empty
sterile catalogues. Choosing All species restores every species. Changing
selection recomputes the scope; keyboard row selection restores focus to its
replacement selected row. Changing scope only rerenders the panels; it does not
change the world, date, selection, community or nursery rendering.
**Reveal selected lineage row** sits beside the scope controls. It is available
only in a ready Lineage view with a successfully generated world, available
preview and connected rendered row for the current valid selected species. The
existing readiness and chart-render synchronization refreshes availability;
failed generation/date/view application and preview loss or recovery disable it.
Each click resolves the current replacement SVG row by comparing species IDs,
then scrolls only the chart horizontally and the lineage panel vertically by the
nearest amount needed to expose it. An oversized row already spanning the visible
area retains that axis's scroll position. It focuses that row with
`preventScroll:true`, preserving page and other panel scroll. It does not select
again, rebuild the view, or change the date, scope, camera, generation or export
schemas.
Lineage SVG export saves the displayed scope and labels it in its title,
description and visible footer; metadata records `scope`, `scopeDisclosure`,
`visibleSpeciesIds` and `totalWorldSpeciesCount`. Its scope value is
`all-species`, `selected-ancestry` or `selected-descendants` and the visible IDs
are read from the displayed SVG rows. Filtered charts are labelled with their
actual scope. JSON export retains the complete world and adds a `lineageView`
record with requested/effective scope, ordered visible species IDs and any
traversal issue; this records the selected chart view without filtering the
world data.
Community mode renders generated members, with requested counts and reasons for
absence; no claim of grass pixel coverage or validated real animal populations.
Its Community composition table groups the current successfully applied
`placements` by non-null `speciesId`, with exact generated representation counts
and a separate geological representation total. It describes the current
deterministic placement set for the applied date/habitat; these are neither
population estimates nor GPU draw counts. No-surface, sterile, microbial and
empty habitat states report zero biological placements and their reason, without
inventing individual microbe records. Only Community shows the table.
Inspect uses the shared species-selection/focus path at the same date, habitat
and preferred growth stage. Selecting an existing species in a ready, successfully
applied Community view refreshes membership/details, selection controls and the
inspection link without rebuilding placements, meshes, prototypes or materials;
buffer accounting and valid renderer measurements are retained. It resets the
representation cursor to the first record. Inspect still focuses the selected
species, invalidating measurements if its camera moves; the Community species
dropdown retains the camera. Other modes and unready/unapplied views use the
existing view rebuild. The replacement Inspect button keeps keyboard focus
after the panel refresh. Rebuild/regenerate start clears the old table and
actions immediately; a failed build leaves composition unavailable. A successful
initial build creates its rows while readiness is still pending, then enables
actions when the generated view becomes ready. Invalid date drafts, rejected date
commits and lost preview availability disable Community inspection actions;
counts still describe the last successfully applied placement set until a rebuild
invalidates it. Draft validity requires trimmed nonempty input that parses to a
finite integer within the inclusive Myr bounds, without requiring equality to the
applied date. Editing a draft only resynchronizes Community membership/Inspect and
representation actions: composition, placement details and cursor remain committed.
A valid draft restores those actions only when their existing readiness and
preview gates also pass; it does not restore readiness after a rejected commit.
Community also offers Previous/Next representation for the selected species,
with an accessible **Representation n of N** status. A tab-local zero-based
cursor follows the selected species' records in the current `placements` array
order. Each action focuses that record's existing variant, position, rotation
and scale through the normal species-bounds camera fit. Navigation stops at the
first and last records; Focus species reuses the current record. Every view
rebuild resets the cursor to the first record, including species/date/habitat,
presentation and mode changes. Buttons require a successfully applied Community
composition, a ready eligible selected species with current placements, and the
existing foreground/live-preview camera gate. Handlers recheck these conditions;
unavailable previews, invalid date drafts and rejected date commits disable
navigation, while recovery resynchronizes it. Navigation changes only the local
cursor and camera; species selection, dates, habitats, placement records and
geometry stay unchanged. The
cursor is excluded from replay links. Complete JSON export records its current
zero-based index and exact placement ID through `communityRepresentation`.
A read-only **Selected representation placement** panel uses that same current
record from the selected species' filtered placement list. It shows the exact
placement ID as text, the zero-based morphology variant (0–3), plot-local x and z
in metres, and the unitless scale multiplier. Coordinates and scale show three
decimal places; rotation is omitted. Long seed-derived placement IDs wrap within
the panel. These are applied placement parameters, not organism dimensions,
geographic coordinates, population estimates or proof of rendered pixels.
Details require a successfully applied Community composition, a generated world,
an eligible selected species and a valid current record. An absent or malformed
record hides the panel and clears its values; composition invalidation does the
same immediately. Invalid records include empty IDs, non-null rock IDs, variants
outside 0–3, non-finite transform values and non-positive scale. The details use
the committed CPU placement data independently of camera readiness: WebGL loss,
a hidden page or an invalid draft date keeps them readable while composition
remains applied. Synchronization updates only changed text and visibility.
The details do not change navigation status, camera actions, generated placements
or exports.
The viewer is a 64 m flat reference bed, not a terrain flight simulator.

History event type filters the event list. Each type option shows its full
generated-timeline record count; All types shows the full event total, including
zero. Counts use every `world.events` record, with simultaneous records counted
separately rather than unique dates, independently of applied date, species,
habitat and lineage scope. Type values and first-occurrence order stay unchanged,
as do selection and empty-world behavior. The opt-in **Use selected type for
date navigation** checkbox also limits Previous/Next event dates to that type;
it defaults off, and All types always traverses every generated event type.
Matching events on one date share one stop, and each target's count includes
only the events used by that traversal. Stops remain within the lab's inclusive
Myr bounds. Empty and endpoint feedback describes the lack of matching dates
within those bounds, without claiming the world has no history.
Primary left pointer activation of an enabled Previous/Next date button prevents
the date field's blur commit, so navigation uses the applied date and replaces
any unapplied date draft. The click handler still rechecks adjacent event dates.
Ordinary date-field blur and Enter retain their existing draft commit behavior,
including blur when navigating to a button with the keyboard.
Toggling the preference only updates navigation controls; it does not apply a
date, rebuild the scene or select a species. Events at applied date still shows
all event types; Go to event and exports retain their existing behavior and
formats. The preference is local to the current tab and is excluded from replay
links. Regeneration still resets the selected type to All types. Navigation and
the checkbox follow the existing generated-world/applied-date readiness gates;
invalid applied dates, failed generation and unavailable initial WebGL disable
them. A lost preview context remains independent of generated date navigation.

Provide orbit/pan/zoom, ground/overhead, species focus, JSON download of complete
world/date/memberships/placements/digests/metrics, old lab and main app links.
Desktop and narrow viewport must retain controls. Expose `window.__biosphereLab`
read-only getters: `ready`, `error`, `world`, `dated`, `mode`, `selectedSpeciesId`,
`habitatId`, `placements`, `memberships`, `renderer` (previewState/calls/triangles/memory),
`accountedBytes`, `camera` and `geometryValidation` ({checked,failures}). Values
are copies. Use selector IDs biosphere-seed, planet-profile, lab-mode, date-myr,
habitat-select, species-select, regenerate, export-json, ground-view, overhead-view,
growth-stage, neutral-material. UI changes apply immediately except text seed
which uses regenerate/Enter. Show busy/error state truthfully.

**Discard seed draft** restores only the seed input to the last successfully
generated seed. It is enabled when that seed exists and the raw field differs,
including whitespace-only edits; its handler rechecks the same condition.
The existing seed-draft notice and button synchronize on seed input and on
regeneration start, success and failure. Starting regeneration clears the last
generated seed and disables discard until generation succeeds. Invalid date
drafts, rejected date commits and unavailable previews do not block discard.
The action reports through its dedicated accessible `seed-discard-status` and
does not regenerate, apply a date or rebuild a view. World/date data and errors,
species, habitat, representation cursor, mode, growth preference, materials,
camera, replay links and export state are preserved.

World/date and inspection replay-link copies use independent request channels.
Each captures its applied versioned URL at the click and retains existing
readiness, generation-counter and current-URL checks. Clipboard success,
rejection and unavailable access retain immediate feedback; an unresolved write
falls back to manual copy after 15 seconds. Focus may move to the fallback only
when it began on the copy button, never left it and is still there. Settlement,
timeout, replacement and existing identity invalidation clear the request's
timer and blur listener. A replacement or invalidation cancels that channel's
UI completion only; `pagehide` invalidates and cancels both channels. On
`pageshow`, only an unchanged pending-copy label from that suspension becomes
honest check-clipboard/retry guidance. Settled, invalidated or newer feedback is
retained, and focus does not move. Late fulfillment/rejection is handled without
UI or focus changes. The browser clipboard write itself cannot be cancelled;
replay content and restoration semantics are unchanged.

JSON export identifies the complete snapshot as artifact
`biosphere-lab-snapshot`, schema version 1. This envelope version is separate
from `world.version`, which identifies the generated model. Existing output
fields and the `ready` guard are retained. Each request captures the applied
world/date and one synchronous lineage-view snapshot for serialization,
filename and its dedicated accessible `export-json-status`. The additive
`lineageView` records the requested scope,
effective scope, ordered visible IDs, their count and traversal issue; `world`
continues to contain the complete species list. The additive
`communityRepresentation` is null outside a successfully applied Community view.
Within that view it records `representationCount` for the selected species,
`selectedIndex` (zero-based in that species' generated placement order), and
`selectedPlacementId` (the exact placement record ID). One synchronous call to
`selectedCommunityPlacements()` supplies the count and selection. If that record
is absent, the index and ID are null while the actual count is retained,
including zero for an unrepresented species. This metadata describes placement
records, not visible rendered pixels or camera replay; the existing complete
`placements` array remains available. Unapplied seed/date drafts are excluded.
The export status reports preparation,
retryable synchronous snapshot/serialization/Blob/URL/DOM/activation failures,
or **Download requested**, which does not confirm a saved file. It tracks the
last requested snapshot's world/date, history-event selection and lab-view
revision. Changes to the selected lineage, habitat, community representation,
view, camera, presentation settings, viewport or preview availability mark the
prior download as stale; export again to capture the current state. Export
feedback does not change world readiness, generation status or renderer
freshness.
The renderer freshness flag and preview state are also tracked when a successful
render establishes fresh metrics or completes WebGL preview recovery. This
prevents a snapshot taken between those render phases from retaining current
download feedback after its `metrics.renderer` values change.
Each Blob URL is tracked immediately after creation. Request-owned idempotent
cleanup clears its timer and revokes its URL on failure, after the ordinary
one-second download grace period or on `pagehide`; repeated exports own
independent resources. Export remains available under the existing readiness
rule, including preview loss.

The renderer getter and JSON export's `metrics.renderer` use the same detached
diagnostics snapshot. `previewState` is `available`, `unavailable`, `rebuilding`
or `restored`. `calls`, `triangles`, `memory.geometries` and `memory.textures`
are numbers while the preview is available or restored, and `null` while it is
unavailable or rebuilding. A lost WebGL context is detected even before its
loss event arrives. Numeric GPU metrics resume only after the restored preview
successfully renders; changing the date or regenerating the world during loss
does not restore them. World data, CPU buffer accounting, export availability
and model readiness remain independent of preview availability.

The static preview draws on demand. Its animation-frame loop still updates
OrbitControls for damping; the existing camera change event and view signature
define the visible movement threshold, so floating point drift below that
threshold does not keep submitting GPU frames. Scene rebuilds, material or bed
changes, camera presets and zoom, and renderer size/projection changes mark the
preview dirty through the existing measurement invalidation hook. A clean,
unchanged preview skips `renderer.render` and retains its measured counters.

Redraw demand is independent of measurement freshness and model readiness.
`pageshow` and return to visibility request a draw without changing otherwise
valid metrics. Hidden or departed pages retain pending demand until they return.
Only a successful frame with a healthy WebGL context clears demand; failed
control updates or renders leave it pending for retry. Context recovery forces
the successful frames that advance `rebuilding` to `restored` to `available`,
including when a rejected date or failed build leaves `ready` false. Such frames
do not establish fresh measurements unless the existing readiness rule allows
it. Community selection resource reuse, replay-copy and export lifetimes, CPU
accounting, and the renderer diagnostics contract remain unchanged.

## Acceptance

Pure tests cover replay, inherited traits and variation, different-world structure,
formation/origin/extinction exact boundaries, shared species IDs across compatible
habitats, island exclusion, sterile worlds, bounded placement, invalid inputs and
lossless coarse dates. Geometry tests inspect actual arrays/bounds/triangles for
all families and variants, shape differences without colours, ground placement
and repeatability. Browser tests use real controls across modes/dates/profiles,
select ancestors, export JSON, verify empty early communities, repeated seed
switch memory bounds, mobile layout, screenshots and console errors. Retain old
biome and universe tests. Visual review is separate from numeric validity.

Through 850 px, the Atlas and Lab Center header links and the dated-event Inspect,
Previous and Next buttons retain 44 px minimum touch targets. The mobile header
must not overlap either its return links or the event panel; event controls must
remain inside the viewport without horizontal page overflow.

This lab does not install species on planets, implement a climate simulator,
enable formation-gated main-app flight, animate fauna or certify photorealism.
Those remain explicit next stages in the research plan.

## Implemented model and limitations

The model generates 15 biological species for each living-profile fixture: four
plant lineages and one quadruped lineage, with a founder and two descendants
each. One founder becomes extinct; other ancestors persist after budding.
Three geological families and five habitat descriptors accompany each world.
Airless fixtures have physical habitats and rocks but no biological species.
The reference date has 14 extant species; habitat/resource/dispersal rules can
exclude many of them from a particular plot. Every planet is a fictional lab
fixture, not a generated catalogue body with calibrated climatic or life dates.

The global date is an integer Myr offset converted to the existing exact time
format. A finite event ledger records formation, surface availability, microbial
origin, lineage births and an extinction. This is direct evaluation of a small
history fixture; it does not yet implement population checkpoints, selection,
gene flow, civilizational histories or a full evolution simulation.

Plant geometry is generated from connected stems/branches and explicit leaves
or curved blades. Species and individual traits drive these structures; neutral
material inspection separates shape from colour. The quadruped family generates
static four-legged specimens with inherited proportions. It has no rigged gait,
behaviour, reproduction or collision acceptance. Geological meshes use angular,
layered and rounded forms, still simplified process-inspired specimens.

The fixed 64 m community plot is a bounded placement fixture. It does not yet
solve inter-organism spacing, canopy competition, geographic migration or a
continuous planetary biome field. It uses five generated habitat descriptors
and a deliberately unreachable island control. Resource checks count eligible
producer species and diet compatibility; they do not compute food biomass or
actual carrying capacity. Formation and life exclusion apply inside this lab;
the main universe's clock still changes orbital positions only.

The review corrected raw-hash X/Z correlation, cross-profile identity aliasing,
food eligibility that ignored lethal environmental limits, missing sterile-world
habitats, mismatched specimen traits and geometry, a foliage-density range error,
accumulating grass-segment coordinates, and instance-buffer disposal/accounting.
Those faults illustrate why a successful deterministic hash test alone cannot
validate an ecosystem or a procedural asset.

## Review workflow

1. Open `biosphere-lab.html`. In Nursery, choose each species family and compare
   the four individual variants, then switch juvenile/adult and neutral material.
   Orbit and zoom to inspect branch connections, silhouettes and leg proportions.
2. Keep the seed and change the planet profile. Compare inherited dimensions and
   generated habitat conditions; changing only colour is not sufficient evidence
   of structural variation. Export JSON to preserve the exact case.
3. In Community, compare sheltered upland, river corridor, dry slope and cold
   ridge. Read the selected species' habitat reasons. The isolated island is a
   dispersal exclusion control even when environmental conditions are suitable.
4. In Lineage, select ancestors and descendants. Change the global date to a
   species' birth and death boundaries, then return to the reference date. The
   same date/seed must reproduce the same community regardless of visit order.
5. Use Formation and Microbial, and the Airless profile, to verify intentional
   absence. A missing tree here is correct; a missing eligible tree in a complex
   community is a defect to investigate with the exported membership record.

The prototype crowns remain sparse and animal anatomy deliberately simple. The
lab makes those shortcomings reproducible and inspectable; its existence does
not mean these organisms meet the intended realistic planet art target.

## Validation record — 2026-09-14

- `npm test`: 133 tests pass, including 14 new biosphere model/geometry tests.
- `npm run build`: TypeScript and production multi-page build pass. Vite retains
  the existing large shared-chunk warning; this is not a claim of optimized
  startup delivery or Quest performance.
- `npm run test:biosphere`: real browser controls across all five organism
  families, three modes, four profile cases, formation/microbial dates, exact
  lineage boundaries, keyboard ancestor selection, JSON export, repeated seed
  changes and narrow layouts. No console or page errors in the recorded pass.
- Default community: 287 representations, 63 draw calls, 378,745 triangles and
  19,632,104 accounted buffer bytes. Seven nursery seed changes retain nine
  geometries and one texture; accounted buffers vary with generated structure.
  Accounting includes geometry and instance buffers on CPU/GPU, not total
  browser, driver, framebuffer or JavaScript memory.
- Existing `test:biomes` passes all nine fixture presets. Existing `test:browser`
  passes universe/galaxy/system/planet navigation and narrow layout, with
  66 retained geometries, two textures and no requests or console failures.

Browser evidence was collected with Chromium on NVIDIA RTX 5090 via ANGLE
Direct3D11. Screenshots and JSON reports are local review artifacts under
`test-results/biosphere-review`, `biosphere-old-biome-regression` and
`biosphere-universe-regression`. This is desktop validation, not headset or
low-end device acceptance. Visual review exposed and corrected double colour
conversion, excessive lab fog, hidden nursery specimens and clipped/non-clickable
lineage rows. Sparse crowns, simplified fauna and overlapping community
placements remain documented prototype limits.

## Research and provenance

Design follows the [biospheres plan](procedural-biospheres-next-plan-2026-09-14.md)
and its four cited Terra research reports. The current compiler uses bounded
parametric structural rules, not a claimed full implementation of space
colonization, self-organizing tree growth, genetic simulation or scientific
mechanical weathering. Source code, seeds, exact date, generation versions,
traits, event records and diagnostics are available in the lab's JSON export.
No external assets, textures, checkpoints or model providers were used.
