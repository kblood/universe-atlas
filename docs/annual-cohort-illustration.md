# Authored annual cohort illustration

Atlas can show one explicitly authored marker for one positive species assignment
in its independently reviewed annual settlement cohort transport. The marker is
labelled **Authored cohort illustration** and shows the exact species ID,
revision and authored count. It supplies an immediate planet-level illustration
of a selected Civ partition. Counts remain declarations; no person, building,
resident, settlement existence, species occurrence or population actor is created.

This Atlas-owned proposal needs neither Building/profile originals nor
Settlement plan-2. It uses the separate annual transport identity and never
manufactures a legacy settlement binding or binding digest. Species, Civ,
Building and Settlement repositories and producer contracts are unchanged.

## Author and inspect

1. Import the planet/moon's exact annual observation/envelope and spatial
   original, then the separately reviewed annual settlement species transport
   described in [annual cohort import](annual-settlement-species-import.md).
2. On the focused desktop planet at the transport record's **full exact sample
   instant**, select the desired record, explicitly click a destination button,
   and choose one positive species assignment. A default browsed destination
   does not constitute an explicit marker selection. Cell residual assignments
   remain labelled cell residuals; they are not relabelled settlements.
   When the same exact annual refinement and Species bundle pin are also loaded,
   Atlas offers a link from the selected assignment to that sample's Annual
   Species specimen review. That route filters representation choices to the
   exact selected species ID/revision. The user still reviews/chooses a
   representation separately; it is not automatically attached to the cohort
   marker. Opening the specimen panel by another route leaves its choices
   unfiltered.
3. Under **Authored cohort illustration**, enter all three body-fixed X/Y/Z
   components and a rationale. Direction inputs start empty. Supply a finite
   unit vector with length 1 within `1e-12`; the authoring path does not normalize
   it. For example `[1, 0, 0]` names body-fixed +X; it does not pick a known site.
4. Choose **Create proposal & Show illustration**. Atlas creates bounded canonical
   JSON, shows its complete exact text, UTF-8 byte length and SHA-256, and charges
   the proposal bytes to the same retained-source registry as the annual import.
5. Download the exact proposal bytes if desired. No proposal is persisted or
   automatically adopted. **Hide & discard local proposal** removes the marker
   and releases those bytes. The download URL remains available for 30 seconds.

To reopen a saved proposal, import the current annual cohort transport and
spatial originals, focus the same planet at the same full sample instant, and
select **Reopen a saved proposal against the current annual and spatial sources**.
Atlas restores the record, destination, species assignment, direction and
rationale only after rebuilding the canonical proposal from current sources and
requiring byte-for-byte equality. That rechecks the exact annual transport pin,
active parent/history status, selected record and assignment, planet seed/body,
WorldVersions, sample instant, and all false claims. Changed JSON whitespace,
edited fields, stale parents, another sample/body/version, or a proposal for a
different assignment is rejected. Reopening does not persist or adopt the
proposal; it only restores the local illustration and allows downloading the
same exact canonical bytes again.

The specimen-review link appears only when the cohort and annual Species
attachments agree on the exact refinement SHA-256, Species bundle SHA-256 and
sample year/tick/full instant, and both contain the selected positive exact
species revision, while the annual Species specimen workspace is not busy. The
link opens that annual sample's existing Species GLB
reviewer, shows the active cohort filter, and constrains its representation
dropdown to the selected species revision. Choose another cohort assignment to
change the filter. **Clear cohort species choice and filter** removes the local
cohort marker/proposal while preserving the reviewed Species ZIP originals.
Atlas also rechecks the same exact filter when a choice is made and before
review/preview. If none of its representations qualifies, the reviewer says so
instead of offering another species' GLB. A selected specimen remains a
separate visual review and is not resident, count, location or presence
evidence.

This annual settlement cohort route is distinct from Species Lab's
`species-planet-presentation-proposal-1`, which starts from a Species-to-Civ arc
association and a source-derived planet-timeline sample. Matching species,
bundle or sample declarations do not connect the two contracts or transfer
occurrence claims. Each route reopens and reviews its own original sources.

The presentation layer reuses the existing overlay projection and planet
occlusion. This annual marker always projects its explicitly authored direction
on the reference sphere with only the renderer's small visual lift. It never
calls terrain-height sampling, snaps to terrain or derives coordinates from
region/cell/site/settlement identifiers. A label may be hidden on the far side,
outside the viewport, behind UI panels or when its complete text cannot fit.
The ordinary orbit camera is unchanged.

Clicking the visible marker opens and focuses the exact selected annual cohort
card. It rechecks the show token, transport and record identity, then the card's
destination and species selection before focusing. It does not seek time or
choose a different record/species. Annual and legacy overlay instances retain
their separate identities and Show intent.

## Versioned proposal

The sidecar is `atlas-annual-cohort-illustration-1`, documented by
[its JSON Schema](../schemas/atlas-annual-cohort-illustration-1.schema.json).
It contains:

- The exact original annual transport SHA-256 and byte length.
- The Atlas seed, canonical body address, complete WorldVersions and full sample
  instant, separately from the transport identity.
- The exact selected child record, three observation keys, refinement digest,
  both parent record digests and complete year/tick/full-instant sample.
- The destination index and exact logical identity, exact species revision and
  positive authored count, authored unit direction and rationale.
- Explicit false claims for residents, settlement existence, presence,
  population actors, terrain contact and provider readiness.

Canonical downloadable bytes use `atlas-finite-json-utf8-no-newline-1`, with
sorted keys, ordinary finite JSON number spelling and no trailing newline. The
existing finite-JSON encoder bounds the proposal to 1 MiB and rejects malformed
Unicode, non-finite values and negative zero. The shown digest hashes those
exact bytes, not a legacy binding or a substituted transport. Schema shape does
not establish source/currentness joins or unit-vector arithmetic.

## Currentness, bytes and lifecycle

Only a record independently reviewed as `current-supplied-sources-only` at the
current exact timestamp is eligible. Stale parents, competing composition
anchors, stale refinements/source context, replaced child records, unknown/gap
rows and other dates cannot show a marker. The annual reviewer already reopens
the complete supplied source histories and recomputes their joins and arithmetic;
this presentation never upgrades that supplied-source status to verified history.

Each frame checks the exact retained import, registry entry, annual attachment,
spatial object/original bytes, authoring/observation/body pin, record,
destination, species assignment, context, direction draft and rationale. The
asynchronous hashing path repeats these guards before committing. It uses a
generation token and live context, so its own UI refresh cannot invalidate a
valid request and detached/replaced source contexts cannot restore one.

Date/body/seed/version/focus changes, source replacement/removal, record,
destination or species selection, direction/rationale edits, Clear, Hide,
pagehide, hidden documents, XR entry and renderer replacement retire the Show
intent. Returning to a former date cannot revive it. Proposal download controls
also require the current exact request and selection; their object URL is revoked
after 30 seconds.

Only one proposal's original bytes are retained, and only while that request is
shown. They are charged/released in the existing **32 imports / 32 MiB total
retained source bytes** registry; the annual transport continues to be charged
once through its own attachment. Canonical size and shared capacity are checked
before retaining generated bytes. This is source accounting, not a bound on all
decoded browser memory.

## Evidence

Source implementation and static reading only. No tests, builds, typechecks,
browser/device runs, simulations, assets, commits, deployment, push or repository
synchronization were performed for this slice. Runtime layout, typing and
interaction remain unverified.
