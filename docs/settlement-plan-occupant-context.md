# Selected settlement-plan occupant source inspection

This separate Atlas consumer reopens one explicitly selected plan instance's
complete `building-definition-1` and one explicitly selected **assigned** profile
from a Species Lab direct-source artifact ZIP. It does not change the existing
plan review, its Building/Species `not-reviewed` states, allocations, residuals,
mapping or symbol Show intent. The source inspection performs no comparison.
A separate [versioned authored comparison consumer](settlement-plan-occupant-assessment-context-1.md)
can reopen an existing Building stationary-space assessment from original case
and assessment bytes, alongside the explicit instance/profile/space. It remains
static context and does not establish conditions at the Atlas sample.

## Local controls

In the Civilization observation panel, attach the original plan and current
complete Civ/binding sources using the existing workflow. Explicitly select an
instance, then one of that instance's assigned profile pins. There is no first,
latest or default selection. Supply the complete original Building JSON and the
Species **direct-source artifact ZIP**, then request **Recompute selected source
inspection**. Merely attaching files does not produce a source-backed result.

Inspect the exact selected pins and independently recomputed receipt, authored
Species applicability/conditions and every requirement/unknown reason, Building
spaces (twenty per page), the selected alternative capacity scenario, root and
artifact provenance/license/consent declarations, collision and environmental
declarations. Civ allocation counts are displayed separately. All original plan
residual categories retain their separate meanings and are included unchanged in
the scoped inspection download. Scenarios are alternatives; counts stay decimal
strings. No dimensions or ranges are compared with requirements or counts.

Download the original Building JSON, original Species ZIP and scoped inspection
JSON separately. Originals preserve formatting and ZIP metadata. A saved report
does not validate itself: there is no report-only import path, and a new result
always requires both originals and fresh current Civ/binding review.

Changing either selection or a source immediately retires the inspection.
Failed source replacements/recomputations leave no prior accepted inspection.
Originals can remain downloadable after retirement until explicitly detached.
Plan/binding/cohort/body/date/seed/model/registry-owner changes use the existing
registry retirement lifecycle. Generations and source identities are checked
after each await and immediately before atomic publication; returning to an
earlier date cannot resurrect a retired result. Selected-source work preserves
the separate existing plan review and authored symbol intent.

## Exact source boundary

`src/atlas-settlement-plan-occupant-context.ts` owns the independent implementation
and imports only Atlas modules. It neither copies nor imports sibling runtime
code. The existing Atlas complete Species bundle declaration reviewer is reused.
The contextual entry point is:

```ts
reviewAtlasSettlementPlanOccupantContext({
  planBytes, planContext, instanceId, profilePinId,
  buildingBytes, speciesSourceZipBytes, isCurrent
})
```

Before resolution it freshly calls `reviewAtlasSettlementPlan` against current
original binding/allocation bytes and complete current Civ sources. It requires
the exact instance, assigned profile/species row and selected scenario join.
The Building original receives complete independent closed declaration review
(including local references, provenance, parent cycles, topology, bounds and
scenario consistency), original-byte SHA-256 and exact ID/revision/length match.
Every plan-listed compact artifact, profile and scenario row must match its
full Building counterpart. Legitimate compact subsets remain valid; unrelated
Building artifact bytes and other profile originals remain outside closure.

The Species ZIP is independently decoded without extraction or fetching. It
accepts only sorted, contiguous ZIP_STORED files with ZIP 2.0, matching local and
central metadata/names/sizes/CRC, zero flags/timestamps/attributes, a single disk,
and an exact end record. Compression, encryption, extras, comments, descriptors,
ZIP64, absolute/unknown paths and prepended/trailing data are rejected. Paths:

- `sources/species-bundle.json`: 1 byte–4 MiB;
- `occupant-profile.json`: 1 byte–1 MiB;
- `occupant-source-review.json`: 1 byte–64 KiB;
- `artifacts/<lowercase sha256>.bin`: 0 bytes–16 MiB each.

Complete bundle and profile declarations are reviewed independently of receipt
claims. Original bundle/profile bytes and every directly declared source artifact
are hashed; direct closure rejects omissions, extras and mismatches. **Every**
receipt field must equal fresh computation. The simpler listed-JSON profile ZIP
uses another receipt path and is rejected. The exact selected Building artifact
hash/length, profile ID/revision, species ID/revision, bundle digest and vocabulary
must match. That bundle digest must equal the freshly reviewed current Civ
cohort's species bundle pin; the supplied bundle must contain the exact species.

JSON uses fatal UTF-8 with BOM rejection, duplicate decoded key rejection,
64 levels/200,000 values, well-formed Unicode, finite safe numbers and negative
zero/nonzero-underflow rejection. Building originals are at most 4 MiB; the ZIP
reader allows 72 MiB/258 entries, including at most 255 direct artifacts and
64 MiB direct artifact bytes. Compact derived inspection content is capped at
8 MiB; all bounds apply together. These are representation limits, not biological
or capacity rules.

Atlas retains whole Building/ZIP originals on the plan's existing owning
observation entry. `retainedPlanBytes` includes them with plan/mapping originals.
The shared registry remains **32 imports / 32 MiB total original source bytes**.
Both complete file sizes are checked against available space before reads and
again before atomic publication. A nominally valid 72 MiB ZIP cannot fit this
registry. No truncation, partial acceptance, reserved overflow or second source
store exists. Reinspection does not charge originals twice.

## Non-claims and evidence

The scoped result reports source-context recomputation only. Receipt true flags
refer only to listed JSON/direct-source byte closure, and species revision
existence means a row in the supplied bundle. Transitive bundle artifacts and
full Building artifact closure remain unverified. Evidence pointers, measurements,
biological truth, rights and consent validity remain unresolved.

Geometry/collision validity, physiology, capacity validity, suitability, safety,
construction, population, historical residence, placement, source authenticity
and simulation-change flags all remain false. No actor, building mesh, plan edit,
runtime admission or renderer feature is created by this inspection.

Implementation received static code/document inspection only. No tests, builds,
typechecks, schema validators, browser/device checks, Git operations, generated
assets, deployment or publishing were run. Runtime behavior remains unverified.
