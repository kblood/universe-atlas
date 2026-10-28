# Exact-sample settlement cohort Species illustration

`atlas-settlement-species-presentation-1` is an Atlas-owned, closed sidecar for
an illustration of one explicitly selected authored cohort species or individual
at the exact settlement Species link sample. It lives beside the existing
[settlement Species link](settlement-species-link.md) in the Civilization
observation panel. The link itself still has `representationSelected: false`.
The separate association-bound
[planet presentation](species-planet-presentation-import.md) is unchanged.

The sidecar serializes an authored ID, positive revision and rationale; fixed
scope, meaning, admission and claims; separate original-byte source pins; and
an exact sample, representation ID/revision and complete subject. There is no
population count. Illustration establishes no inhabitant, resident, physical
presence, continuity, construction, suitability, rights or simulation claim.
The schema is `schemas/atlas-settlement-species-presentation-1.schema.json`;
`src/atlas-settlement-species-presentation.ts` adds the necessary contextual
original-source review beyond structural validation.

## Workflow and exact sources

1. Supply the original settlement binding, complete Civ annual/spatial/allocation
   sources, composition ZIP and original settlement Species link. The existing
   binding/link controls remain responsible for retaining those sources.
2. Import the exact complete biological ZIP in the cohort illustration panel.
3. Explicitly select one representation ID/revision and its complete subject.
   Alternatives are paged at sixteen per page. No first/latest/default is chosen.
4. Enter the sidecar ID, explicit positive revision and rationale, then author
   and review. Alternatively reopen the original saved sidecar JSON with all
   original sources supplied. Every reopen/re-review recomputes the full join.
5. Separately click **Preview reviewed illustration in isolated canvas**. Review
   never starts a preview. Export the original retained sidecar or download the
   original biological ZIP, Species link and composition ZIP; Clear removes the
   illustration's source and sidecar from the registry.

The review decodes the original link bytes with `decodeAtlasSettlementSpeciesLink`
and calls `reviewAtlasSettlementSpeciesLink` against the current supplied
`AtlasSettlementSpeciesLinkContext`. Only `current-supplied-context-only` can
proceed. Complete supplied parent history and current model/body/date context
are required; a stored status, count or receipt cannot substitute.

The composition ZIP is independently reopened, and the exact biological ZIP is
read by the existing `readBiologicalPackage(file,
new Set([link.sources.speciesBundle.sha256]))` boundary. That reader checks full
declared artifact closure and artifact hashes/lengths. Its original `bundle.json`
must additionally equal `sources/species-bundle.json` inside the composition ZIP
byte for byte. A reformatted equivalent bundle fails. The sidecar pins the
original link bytes, composition ZIP, Species bundle and biological ZIP with
separate SHA-256 and byte lengths. A ZIP pin never substitutes for a bundle pin.
The biological review receipt remains an untrusted author note.

The exact representation and complete subject must resolve from that closed
bundle. A species subject equals the linked exact species revision. An
individual subject resolves its own exact individual revision and references
that same exact species revision. Its declared half-open biological interval
is retained in the fresh review and shown as illustrative context; this does
not assert that it lived at the sample. Names, lineage, visual similarity and
newer revisions cannot substitute.

## Preview, bounds and lifecycle

Recipe references are inspect-only declarations. Imported and CharacterCreator
GLBs go through the existing `SpeciesSpecimenPreview.show` preflight and isolated
static inspector. Its bounded embedded-image/material subset, denied resource
URLs, serial parsing and resource disposal remain unchanged. No planet actor,
population allocation, animation or terrain placement is introduced.

The sidecar uses the existing strict Atlas JSON codec: 1 MiB, depth 32, 100,000
nodes, 10,000 array entries and bounded Unicode text, with duplicate keys and
nonfinite/negative-zero values rejected. The biological reader still allows
128 MiB/512 entries; the observation panel's **shared 32 MiB source registry**
is the tighter effective cap. The entire biological ZIP and original sidecar
are charged alongside all other retained sources. Entry views share the
original archive buffer, and the fresh review and attachment share one reopened
package. Original allocation/binding/link/composition sources already charged
by the host are not charged again. Capacity is checked before reading new
files and again before atomic publication. Oversize files are rejected whole;
no reader or registry limit is raised and no file is truncated.

Source/link/parent replacement attempts, body/sample/model/focus changes and
selection edits retire the accepted review and dispose the preview. New source
selection retires the previous biological package immediately; a failure cannot
restore it. Async request IDs, source identities, current context and connected
panel checks prevent stale completion from publishing. Preview resources are
also disposed on panel departure and pagehide. Re-rendering requires a new
Preview click. Returning to a sample never holds, interpolates or automatically
restores a preview. State stays in memory; no uploads, dependency downloads,
publishing or persistent storage are added.

This slice received static source/document inspection only. No tests, builds,
typechecks, schema validators, browser/device checks, Git, generated assets,
deployment or publishing were run. Runtime acceptance and visual behavior
remain unverified.
