# Atlas settlement to Species cohort link

`atlas-settlement-species-link-1` joins one exact Species revision to one
positive Species assignment in a current Civilization cohort at one exact
Atlas settlement binding and sample. Atlas owns this consumer contract; it does
not change Species Lab biology, Civ population decisions, or the settlement
binding's meaning.

The first implementation is a bounded data contract and contextual reviewer in
`src/atlas-settlement-species-link.ts`, with create/reopen/re-review/download
controls beside the retained settlement binding in the Civilization observation
panel. The controls require an explicit composition ZIP and never infer a
species choice. A current review means that the complete supplied authored
records agree at one sample. It does not establish that the species existed,
that the settlement existed, or that any person lived there.

## Exact source chain

The author/reviewer supplies the original Atlas settlement-binding bytes, the
complete Civ allocation/cohort review input bytes, and the original Species
composition packet ZIP. The binding, allocation histories, and composition
packet are reopened and reviewed from those bytes. Cached wrapper objects,
matching names, a copied count, or one embedded parent snapshot cannot replace
that review.

The current authoring envelope and canonical annual/spatial declarations come
from the supplied `AtlasSettlementBindingContext`. The reviewer reconstructs
and rechecks those canonical declarations against the supplied full sources
and retained pins; the API does not receive the authoring/spatial transport
files' original bytes. Their pins establish parsed-value consistency only, not
original-byte identity or authorship. The Species definition is read from the
composition ZIP's exact `sources/species-bundle.json` bytes. This link does not
read a separate biological artifact ZIP, so external GLB, texture, and license
closure remains outside its review.

The reviewer requires all of the following:

- The binding is current for the supplied authoring, annual-body, spatial,
  allocation, Atlas body, exact sample date, and model-version context.
- The binding names one active resident parent, one active cohort whose exact
  resident parent is the same record, and one explicit settlement tuple:
  region, cell, logical site, and `settlement:` ID.
- That cohort contains a positive assignment for the exact Species `{id,
  revision}`. An omitted or zero assignment cannot establish this link. The
  cohort count is derived from the freshly reviewed record and returned as
  `selectedCohortCount` only when every review check is current; stale results
  return `null`. It is never copied into the authored link.
- The cohort's exact composition-adoption record matches the freshly reopened
  Species composition packet, including its original proposal bytes and full
  proposal/observation. The complete Civ composition source and exact
  authoring/body context must also agree.
- The original Species bundle resolves the selected exact revision, and its
  half-open biological applicability interval contains the bound sample.
- The composition effective instant and binding sample both equal the exact
  BigInt conversion `originNs + year * YEAR_NS`.

The allocation input is capped at 32 MiB, the binding/evidence JSON codec at
1 MiB, and the composition ZIP at its existing 55 MiB reader limit. Inputs are
bounded and hashed in full; excess data is rejected, never truncated. Original
byte pins and canonical parsed-value pins stay distinct.
The panel's shared registry has a 32 MiB total source-byte ceiling, so the
effective ZIP size also depends on the bytes retained for its other source
attachments. Original binding/link bytes and composition ZIP bytes are retained
and charged separately. Original allocation bytes are already included once
with their attachment; if they are missing, the panel asks for the exact file
and requires its SHA-256 and length to match.

## Meaning and limits

The authored link stores identities and source pins, not another count,
coordinate, rendering choice, or simulation effect. Its result reports the
derived selected cohort count as review evidence only. It is not a population
provider and does not allocate people across buildings or settlements.

Keep these residual states separate: Civ arc `unassigned`, resident cell
`unallocated`, cohort destination `speciesUnassigned`, and Species
`notLocated`. A zero-resident settlement may retain an Atlas point binding but
cannot receive a positive Species link. A specimen or representation preview
remains illustrative and never stands for a counted resident.

The separate [exact-sample cohort illustration](settlement-species-presentation.md)
can select an explicit representation in its own Atlas-owned sidecar after a
fresh original-link and biological-package review. It serializes no cohort
count and leaves this link's `representationSelected: false` unchanged.

Biological lineage and evolution remain Species Lab data. Civilization
lineage/arc identity remains Civ data. No lineage, newer revision, common name,
individual, or visual similarity can substitute for the exact assigned
revision.

Changed original bytes, replaced parents (including rationale-only
replacements), a different binding, sample, body, or model version make the
saved link noncurrent. Review never silently refreshes a pin or retargets the
link. A changed Species bundle needs a new Species composition/adoption/cohort
decision chain before this link can be current again.

The relationship remains `not-integrated`. It makes no claim of verified
historical residence, migration, continuity, biological truth, suitability,
building existence, rights approval, simulation mutation, or device/runtime
acceptance. Atlas owns the authored physical point; future Building Lab owns
reusable building definitions and occupant assessments; future Settlement Lab
owns layouts, capacities, and explicit unallocated demand.
