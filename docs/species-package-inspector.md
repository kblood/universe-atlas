# Standalone Species biological package inspector

Open [Species Package Inspector](../species-package-inspector.html) directly or
from Atlas Lab Center's Standalone research section. This is an Atlas-owned
consumer of an already authored Species biological ZIP. It needs no composition
packet, Civ observation, planet, binding or selected date. It does not author or
generate biology, models, recipes or licenses, and it copies no Species Lab,
CharacterCreator or Creature Kit implementation or assets.

## Input and exact identities

Choose one complete deterministic Species ZIP_STORED package containing the
original `bundle.json`, required bounded `review-receipt.json`, and every
declared evidence, recipe, GLB, sidecar and supplementary artifact. Ordinary
compressed ZIPs and detached bundle/GLB files are not accepted. Atlas reuses its
own biological package structural parser: lexical safe paths, exact ZIP metadata,
local/central headers, bounds, CRC32 and complete artifact closure must agree.
Every declared artifact length and SHA-256 is independently recomputed. Strict
JSON and closed Species declaration review resolve exact biological parents,
individual owners and representation subjects. A receipt stays an untrusted
author note; hashes do not authenticate authorship, biological truth or rights.

The page shows original archive and bundle SHA-256 values, actual byte lengths,
entry/artifact counts and declared identities. Species, individual and
representation revisions are separate collections, paginated at sixteen rows.
An individual retains its declared identity kind and exact owning species
revision. A representation retains its exact subject kind, ID and revision;
the exact owning species and individual definitions can be inspected. No newest
revision or first representation is selected as a substitute. Biological time
intervals are declarations, not evidence of historical presence.

For GLB representations, exporter, coordinate frame, credit references, artifact
descriptors and the claimed complete inventory remain inspectable declarations.
Asset provenance and licenses are paginated at sixteen entries. `declared` and
`unresolved` license statuses remain visible exactly as supplied; authenticity,
rights and inventory completeness are unverified. Source URIs are text, never
loaded resources. Recipe backend, format, artifact and derivation are inspectable
declarations without execution or preview.

## Limits and explicit preview

The existing Atlas limits remain unchanged: 128 MiB per archive, 512 entries,
4 MiB for `bundle.json`, 1 MiB for `review-receipt.json`, and 32 MiB per preview
GLB. The page compares selected file and accepted package sizes with these limits,
and every listed GLB reports its byte size against the preview cap. A larger GLB
can remain in a structurally accepted package within its archive budget, but its
preview action is disabled. Byte compatibility does not guarantee GLB profile
compatibility. There is no truncation, conversion, recompression or fallback.

Inspecting a representation does not preview it. **Preview this exact GLB** passes
only the selected representation's checked bytes and declared coordinates to
Atlas's existing `SpeciesSpecimenPreview`, which uses the existing
`preflightSpecimenGlb` and `atlas-species-static-textured-preview-1` profile.
Its existing bounded embedded-image/material subset, denied resource URLs,
serialized parsing, immutable byte snapshot and resource disposal are unchanged.
Unsupported content or failed texture decoding rejects the complete preview.
The display uses a separate orbitable canvas in the authored static pose, with
no animation playback or planet renderer. The complete existing profile is
documented in [composition import](species-composition-import.md#optional-illustrative-specimen-inspector).

## Context and lifecycle boundaries

The shared parser has explicit private `standalone` and `context-pinned` review
policies. The public `readStandaloneBiologicalPackage(file)` API establishes no
contextual join. The existing `readBiologicalPackage(file, expectedBundlePins)`
API still requires the SHA-256 of the original `bundle.json` to occur in the
provided exact pin set before the declaration/artifact review. Empty pin sets
still reject all packages. Existing contextual readers continue using that API;
their exact original-byte comparisons, subjects, dates and other guards are
unchanged. Standalone inspection cannot admit a package into those workflows.

One package remains in memory in this tab. Replacement clears the prior package
and preview before reading; failed imports leave no previous accepted package.
The file picker remains available to replace pending work. Request IDs and
connected controls reject stale completions. Package reviews are serialized;
superseded queued selections are skipped before reading bytes. Clear, pagehide and detached root
retire pending work and release retained state; browser reads already in flight
may finish. Selecting another identity/collection, navigating identity or asset
pages, closing preview, replacement and page departure release the preview.
Page restoration shows empty state. Nothing is stored, uploaded, synchronized,
published or automatically handed to another application.

This inspection creates no occurrence, population allocation, resident, settlement,
historical membership, timeline, simulation, provider or registry state. It
establishes supplied-byte consistency and displays authored declarations only.

This implementation received static source inspection only. No tests, typecheck,
build, browser/device checks, asset generation, Git commands, deployment,
publishing, push or sync were run. Runtime and visual behavior remain unverified.
