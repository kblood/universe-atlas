# Exact-sample settlement plan declarations and presentation

The separate [authored comparison consumer](settlement-plan-occupant-assessment-context-1.md)
reopens supplied Building stationary-space results as static context only, without
establishing conditions at the Atlas sample or changing symbol intent.

The separate [selected occupant source inspection](settlement-plan-occupant-context.md)
can now reopen one explicit instance/profile's complete Building and Species
originals. The plan review and source states documented here retain their
original meanings. Selected-source inspection does not alter symbol Show intent.

Atlas can attach one original `settlement-plan-1` JSON to the currently retained
[authored settlement binding](settlement-binding.md), independently reopen its
complete supplied Civ source context, and optionally display instance symbols
through an explicit `atlas-settlement-plan-presentation-1` sidecar. This is a
bounded declaration consumer and illustrative presentation slice. It is not
Building/Species source acceptance, construction, habitation, a population
provider, a packing algorithm, terrain projection or a settlement simulator.

## Original-source review

Implementation is Atlas-owned and has no sibling runtime imports:

- `src/atlas-settlement-plan-declarations.ts` independently implements the
  documented Settlement v1 closed declaration semantics and bounded JSON reader.
- `src/atlas-settlement-plan.ts` reopens source context and owns mapping validation.
- `src/atlas-settlement-plan-panel.ts` owns controls and guarded show intent;
  source attachments live only on the existing observation registry entry.
- `src/atlas-settlement-marker.ts` batches point/tick symbols alongside the
  existing separately enabled authored settlement point.

`reviewAtlasSettlementPlan(planBytes, context)` requires exact original binding
and allocation bytes plus the current complete `AtlasSettlementBindingContext`.
Before hashing it copies source bytes and detaches relevant canonical source
context. It rebuilds the authoring envelope and annual-body source using their
existing Atlas readers, re-reviews the complete spatial source and canonical
annual pin, reopens the exact binding, replays complete allocation/cohort context
from original allocation bytes, and reviews the binding against those fresh
sources and current body/date/model versions. A cached wrapper or stored report
cannot substitute for any original input or establish its own currentness.

Both resident and cohort parents must be current in the complete supplied
histories, and the cohort's exact embedded resident must equal that resident.
The plan's original binding pin, decision identity, parent digests, complete
selected sample, destination tuple and copied universe/body/origin/sample
reference must match the freshly reopened binding. Every plan resident budget,
cohort assignment, species-unassigned amount, composition-bundle digest and
upstream arc/cell/notLocated residual declaration must equal the fresh selected
Civ source values. Exact field and array order equality applies to copied
source declarations. Matching names/counts alone cannot join different sources.

Independent Settlement declaration checks include all closed fields and bounds,
unique source/instance/artifact/profile/scenario/species IDs, exact profile
vocabulary/revision/artifact joins, one selected scenario per explicit instance,
and the selected scenario's single maximum against the sum of all species
assigned to that instance. A separate instance has its own authored bound even
when it reuses the same definition and scenario; maxima from alternative
scenarios are never added. Unknown-capacity instances reject positive
allocations. Exact species/profile/composition-bundle matching, BigInt demand and
residual conservation, the exact Civ/Atlas clock equality, shared digest-length
consistency, and context-only assessment joins are also required. Known per-species `buildingUnallocated`, destination `speciesUnassigned`
and upstream `arcUnassigned`, `cellUnallocated`, `notLocated` retain their
separate meanings. Counts are never converted to Number.

Successful status is exactly
`declarations-consistent-with-current-supplied-civ-context`, with admission
`not-integrated`. Source states are:

| Source | Meaning |
| --- | --- |
| Civilization | `current-supplied-declarations-only`: complete supplied parsed source/parent consistency, not verified history or an authoritative population provider. |
| Building | `not-reviewed`: only the plan's compact definition/profile/capacity/assessment declarations were checked; no original Building artifact was opened. |
| Species | `not-reviewed`: exact species revisions and bundle digests were compared by declaration; no biological bundle, profile bytes or biological applicability was reviewed. |

Source authenticity, Building capacity validity, physiology, population,
construction, historical residence, physical placement and simulation effects
remain false. Existing Atlas and source contract claims keep their separate
meanings. This review does not admit the plan to Settlement/Building/Species
runtime consumers or authenticate its author.

## Explicit presentation sidecar

The new closed sidecar has `version`, nonempty `id`, positive safe `revision`,
`integrationStatus:'proposal-only'`, `admission:'not-integrated'`, `sources`,
`context`, `mapping` and fixed false `claims`. It retains no source report or
population count. `sources.plan` and `sources.binding` each pin SHA-256 and byte
length of the **exact original JSON bytes**, independently of canonical parsed
identity. Whitespace changes therefore require new pins, not silent retargeting.

`context` requires the exact current universe seed, canonical planet/moon body
address, sample nanoseconds and every current WorldVersions field:
`time`, `space`, `cosmology`, `catalog`, `history`, `surface`, `terrain`,
`biosphere`, `galaxyHistory`. The current binding must already match that context
through fresh review. Another date/body/seed/model cannot reuse a mapping.

`mapping.kind` is `reference-sphere-local-metres-1` and the author supplies all
three vectors `xAxisBodyFixed`, `yAxisBodyFixed`, `zAxisBodyFixed`. The columns are
the explicit local-to-body basis B. Every axis must already have unit norm;
all pairwise dot products must be zero; `cross(X,Y)` must equal Z, making the
basis right-handed. Each comparison uses absolute tolerance **10^-12**. The
Euclidean distance from authored Y to the binding's authored direction must
also be at most 10^-12. Rejection never normalizes, infers a tangent, chooses a
north direction, flips an axis or supplies an orientation default. Coordinate
component signed zero is rejected by the finite-JSON boundary.

The [schema](../schemas/atlas-settlement-plan-presentation-1.schema.json) describes
the closed transport. Runtime additionally checks original byte caps, JSON safety,
finite numbers, canonical body/date, exact original pins and current model context,
unit/orthogonal/right-handed basis and binding-direction correspondence. Schema
validation alone cannot establish these relationships. There is no remote schema
fetch. `validateAtlasSettlementPlanPresentation()` is structural review;
`atlasSettlementPlanPresentationMatches()` expects a fresh source review and
checks context/pins/+Y. Neither function authorizes a display by itself. The UI
always recomputes source context before enabling Show.

## Local controls and storage accounting

Use the existing Civilization observation panel on a selected planet/moon:

1. Retain complete annual/spatial/allocation sources and a current exact-sample
   binding with a cohort parent. Original allocation bytes are mandatory; the
   existing Species-link input can restore the exact already pinned attachment
   bytes if needed. Binding authoring/reopening and its point marker remain
   separate existing controls.
2. Attach an original plan JSON. Closed declaration review happens on import;
   current-Civ review is an explicit separate action. Invalid sources do not
   become accepted because an old receipt claimed success.
3. Request review against fresh current Civ and binding sources. Inspect exact
   demand/residual declarations and paged instances. Select an explicit instance
   for declaration inspection and fixed-size color highlighting.
4. Author all mapping components, ID and revision explicitly, then choose
   **Author and review**, or import an original sidecar and explicitly re-review.
   A missing/mismatching mapping shows no planet symbols.
5. Choose **Show authored instance symbols**. Review never creates show intent.
   Hide is explicit; source/context changes cannot automatically re-enable Show.
6. Download the exact retained original plan and mapping JSON separately. These
   downloads are declarations, not accepted source packages or installations.

Plan originals are capped at **16 MiB**, presentation originals at **64 KiB**.
Both byte streams are charged to their existing owning Civilization observation
registry entry, within its unchanged **32 imports / 32 MiB total original source
bytes**. There is no second source store, reserved overflow space or registry
increase. Proposed whole attachments are checked before file reads and again
atomically before publication; an oversize replacement is rejected in full.
Repeated re-review replaces derived results without charging the same original
source twice. Clearing a mapping, plan, binding, allocation or source releases its
owned bytes and dependent attachments using the existing registry lifecycle.

The independent plan parser uses fatal UTF-8, duplicate decoded-key rejection,
64 levels, 200,000 JSON values, malformed-Unicode rejection, finite/safe numbers,
negative-zero and nonzero-underflow rejection. Original and compact parsed plan
must fit 16 MiB. Settlement v1 collection/count bounds remain: 256 Building
sources; 4,096 instances; 1,024 species; 65,536 aggregate allocations; counts up to
4,096 digits and selected Building capacities up to 128 digits. Source/model
JSON keeps its existing Atlas caps. Presentation decoding uses the existing
bounded finite-JSON codec, tightened to 64 KiB for both original and canonical
sidecar. Limits apply together; no truncation or silent repair is performed.

Instance lists, selected-instance allocations, source demand/residual lists and
Building/assessment summaries are paged in groups of twenty. Full original
files remain available for external inspection. No edited plan or allocation is
written back; Atlas does not author Settlement demand or building arrangements.

## Symbol mapping and rendering

Let d be the current binding direction, R the renderer's reference body radius
in metres, B the explicit authored orthonormal basis, and t an instance's authored
local translation in metres. Symbol centres are:

```text
body-fixed metres:       position = R*d + B*t
normalized body group:  position = d + B*t/R
orientation:            B * rightHandedYawAboutLocalY(yawDegrees)
```

The renderer batches one constant **six-pixel point** and one constant
**two-metre local +Z orientation tick** for each explicit instance, in two draw
objects shared by the plan. Positive local yaw maps local +Z to
`sin(yaw)*X + cos(yaw)*Z`. Selection changes point color only. No count enters
renderer data, changes symbol size, spawns actor instances or produces a GLB.
These ticks are symbols, not geometry bounds, parcel footprints or buildings.

This path never asks `renderedGroundHeightM` or any terrain/place/surface query
for instance symbols, adds no ground lift, and projects no point onto terrain.
The older authored point marker retains its separate existing visual-height
behavior. Normal depth testing may occlude reference-sphere symbols behind
rendered ground; there is no terrain-correcting fallback. Floating-point GPU
positions are illustrative, not survey precision or physical evidence. No
navigation, landing, occupant assessment, settlement construction or habitation
is triggered.

## Retirement and stale results

Each async request captures owning registry/loaded source identities, retained
plan/mapping, exact binding/allocation objects and context key. Guards are checked
after asynchronous work and again before the one registry publication step;
registry byte capacity is checked at that step too. Replacing files, failed
replacement/review attempts, changing parent sources, binding, sample, body,
seed or models retires pending work, clears previous review and removes show
intent. Every display frame checks current binding/source ownership and exact
review/mapping identity again. Returning to an earlier date cannot resurrect a
retired show request.

The renderer's existing marker cleanup retires plan display and review for
renderer replacement, detached/hidden body groups, loss of focused body, travel,
XR session start, pagehide or document visibility loss. Detached panel roots
cannot publish pending work or maintain a symbol presentation. Geometry and
materials are disposed with the existing marker. A later valid context requires
new review and explicit Show; there is no automatic continuation.

## Evidence and remaining boundary

Implementation received static source/document inspection only. No tests,
builds, typechecks, schema execution, browser/automation/device commands, assets,
Git, deployment, commits, pushes, publishing or synchronization were run.
Visual behavior, GPU precision/depth appearance and integration execution remain
unverified. This slice does not complete the larger settlement runtime goal or
claim that a proposed building, species or resident existed at the sample.
