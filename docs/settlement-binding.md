# Atlas settlement binding

`atlas-settlement-binding-1` is the first Atlas-owned contract for linking one
explicit Civilization settlement destination to one authored point on one
Atlas planet or moon at one exact sample date. Its implementation lives in:

- `src/atlas-settlement-binding.ts`
- `src/atlas-settlement-binding-json.ts`
- `src/atlas-settlement-surface-evidence.ts`

This is a data contract and pure consistency reviewer. The Civilization
observation panel now supports authoring an explicit settlement point, reopening
and re-reviewing its JSON, and downloading the retained original bytes. This is
not connected to a live surface query, navigation, planet rendering, a
population provider, a settlement simulation, or physical construction. A
`current-supplied-context-only` review means the retained declarations agree
with the supplied inputs; it does not authenticate their authors, original
files, or simulation.

## Identity and scope

A binding names one current resident allocation record, an optional current
species-cohort record, and one settlement destination. The destination is
identified by the exact Civ region, cell, logical site, and explicit
`settlement:` ID. A `cell-residual` is not a settlement and cannot be bound.
Zero-resident settlements remain eligible when the parent allocation
explicitly contains them.

The binding copies the exact boundary-threshold context for review, but neither
its opaque placement token nor its threshold town ID supplies a physical
position or settlement identity. The authored point is a finite unit direction
in `atlas-body-fixed-y-up-spherical-1`, with +Y as the polar axis, ground-surface
vertical reference, and zero height offset. The direction is explicit; the
reviewer never derives or normalizes it from Civ site IDs or placement tokens.

The sample date must equal `originNs + year * YEAR_NS` using BigInt arithmetic.
Only canonical Atlas planet and moon addresses are accepted. A different Atlas
date makes the binding inactive for that view without changing its saved
artifact.

The panel's [discrete settlement sample view](settlement-sample-timeline.md)
can retain several independent original binding files. Each is pinned to its
own exact sample and reviewed there; selecting a retained file changes no date
or point. Every distinct original counts toward the shared 32 MiB source
registry. Switching bindings clears dependent Species/plan/illustration sources,
and date changes clear coordinate drafts and retire display intents. No point
or representation is carried to another sample.

## Source and parent review

The binding stores parsed-artifact pins for the authoring envelope, complete
annual-body source, complete spatial source, and allocation document. It also
stores the allocation attachment's original SHA-256 and byte length. These
values identify the supplied bytes or parsed values for consistency checks;
they do not prove who authored them or that a simulation ran.

The reviewer receives already reviewed authoring, spatial, and allocation
attachments plus the complete canonical annual-body JSON. It recomputes source
pins, checks the spatial-to-annual projection, finds the exact resident and
optional cohort parent records, checks active-parent status, and compares the
exact settlement destination and copied threshold context. A replaced or
missing parent, changed allocation bytes, changed source projection, or
different body/origin/date prevents a current review. Cohort species and counts
remain in their source record; the binding adds no population values.

## Surface evidence

Surface evidence is optional for a bare authored point. When present, it is a
closed one-point, one-instant projection of an Atlas S4 query, including the
canonical body address, resolved system/body/host/parent identities, world and
place versions, body radius, and a closed present/absent place result. The
finite-number codec uses sorted object keys, array order, JSON's finite number
spelling, and rejects negative zero, non-finite numbers, duplicate JSON keys,
non-plain objects, malformed Unicode, and over-budget input.

An embedded evidence snapshot is not allowed to verify itself. Review requires
an independently supplied query snapshot and compares the entire closed
projection and its canonical pin. A differing date, direction, resolved source,
model version, radius, or place result leaves the binding not current. A matching
place result is still physical evidence only; it does not assess occupant
suitability or establish a settlement at that location.

## Statuses and limits

`reviewAtlasSettlementBinding()` returns separate checks for source pins,
parents, destination, threshold context, Atlas identity, exact date, model
versions, and optional surface evidence. The combined result is
`current-supplied-context-only` only when all required checks match. Its provider,
population, construction, and suitability flags remain false.

`decodeAtlasSettlementBinding()` preserves exact input bytes and their SHA-256
separately from the canonical parsed-value pin. The canonical finite JSON input
is limited to 1 MiB; source allocations retain their existing 32 MiB limits.
No browser storage or file write is performed by these modules.

## Panel workflow and next integration work

Panel authoring requires an active resident parent, an explicit destination,
and its exact sample date. An optional current cohort parent can be included,
but this only pins the cohort record; no Species-specific settlement link is
established. The author supplies Atlas spherical latitude/longitude. No
surface query or fresh physical evidence capture is performed. A later surface
capture must use an independent exact-date query and retire on source, parent,
destination, body, date, or request-generation changes. A later navigation
action can use the explicit point only when its required surface evidence is
current; date seeking and landing remain separate actions.

The Atlas-owned reviewed link from one exact Species revision to one positive
assignment in a current Civ cohort at this exact settlement and sample is
specified in [`settlement-species-link.md`](settlement-species-link.md). It
recomputes the cohort count from its parent, preserves the distinct
arc/cell/destination/species residuals, and avoids creating another population
authority or turning an illustrative model into an individual resident. The
settlement panel now supports explicit Species choice, link creation, reopen,
fresh review and download, while keeping the original composition ZIP and other
source bytes local in memory. The link has its own status and is cleared when a
binding or allocation parent is replaced. Species definitions, biology,
lineage, evolution, visual representations and their licensing/provenance
remain owned by Species Lab.

Building Lab should own building definitions and occupant assessments against
exact Species occupant profiles. Settlement Lab should own settlement layouts,
capacities and explicit unallocated demand against supplied Civ budgets. Both
can consume the exact site and identity link without deriving Atlas coordinates
from logical IDs or asserting suitability, construction or simulation effects.
