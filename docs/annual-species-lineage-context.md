# Direct-parent lineage context beside annual counts

`src/annual-species-lineage-context.ts` exports the isolated
`reviewAnnualSpeciesLineageContext(input, current?)` reader. The independent
`annual-species-lineage-context-panel.ts` workspace exposes it beside single-anchor
annual counts in both the planet panel and active Universe timeline. It does not
replace the existing annual biology or appearance-append readers.

Annual counts retain the exact Species bundle used by the Civ composition.
Species Lab can subsequently author a descendant in another complete package,
whose imported parent artifact paths are relocated. This reader independently
checks one such direct extension and one authored event, returning separate
lineage context. It supplies no counts or count reassignment.

## Inputs and ownership

The input has six required fields:

| Field | Meaning |
| --- | --- |
| `expectedCompositionBundleSha256` | Unchanged original Species bundle digest from the caller's annual/Civ context |
| `baseZipBytes` | Complete exact original Species biological ZIP containing that bundle |
| `extensionZipBytes` | Complete exact direct-parent-merge descendant ZIP |
| `assignedSpecies` | 1–1024 unique exact species references with positive assignments in the caller's freshly reviewed annual context |
| `descendant` | Explicit exact `{id, revision}` for the single added biological species |
| `eventBytes` | One exact original `species-evolution-event-proposal-1` JSON document |

The caller must freshly review the annual/Civ originals before supplying their
bundle pin and exact positive assigned species references. This low-level reader
accepts that explicit digest and checks it
against the reopened base ZIP; it does **not** independently establish that the
digest belongs to any annual refinement, active Civ decision, Atlas body or
supplied sample. It likewise does not authenticate the supplied assignment set
or prove its positive counts. Output fixes `annualOriginalsReviewed:false`. No
annual object, ledger or population rows are accepted or mutated.

All byte arrays, the assigned references, explicit descendant and expected pin are captured before
the first asynchronous operation. SharedArrayBuffer inputs are rejected. Base and
extension ZIPs must use separate backing buffers. The optional `current` callback
is checked before review and after asynchronous operations; integrating callers
must retire it when its owning source/context changes. Changing the
original input arrays after capture cannot change the captured review.

The producer boundaries are Species Lab's
`editor/src/parent-package-merge.js`,
`schemas/species-parent-package-provenance-v1.schema.json` and
`src/evolution-event.mjs`. Atlas imports no sibling source. Existing producer
output is consumed without a producer change or a new Species contract version.

## Exact package and relocation review

The existing Atlas biological reader reopens both full ZIPs. The base uses
`readBiologicalPackage` with the unchanged composition pin; the extension uses
`readStandaloneBiologicalPackage`. Both undergo the existing deterministic stored
ZIP/header/path/CRC/declaration-closure and SHA-256/length review. Root
`review-receipt.json` entries remain untrusted author notes.

Exactly one species revision may be added, with a species ID absent from the
base. Every original species revision must remain. The selected exact descendant
must be that added species. Its 1–32 direct parents must all be exact base species
revisions, and the existing bundle reviewer checks their half-open applicability
at the descendant's authored origin. A same-ID editorial revision is excluded.
Every supplied assignment must resolve to an exact original base species. Duplicate
assignment references reject. At least one child direct parent must intersect that
exact set. The result's `assignedParentSpecies` contains the complete intersection
in the child's authored parent order. Other authored parents remain distinct; no
count is moved, split or combined by this relationship. The panel obtains the
entire supplied set from freshly reviewed `anchor.population.assignments`,
filtering `BigInt(count) > 0n`; its user controls accept no assignment IDs.

For the actual original base ZIP digest `H`, the descendant must carry the
producer's exact source-bundle and package-provenance evidence/artifact IDs,
referenced by its lineage provenance. Their paths must be:

```text
parent-packages/H/source-bundle.json
parent-packages/H/provenance.json
```

The embedded source-bundle bytes must equal the base ZIP's original `bundle.json`
byte for byte. The closed `species-parent-package-provenance-1` artifact must
declare the actual original base ZIP and bundle digests. Its entries must be
unique by old path in lexical order and cover all original declared artifact
paths exactly, with no extras. Each mapping must preserve the original hash and
length and use the producer's destination:

```text
parent-packages/H/artifacts/ARTIFACT_SHA256.lowercase_original_extension
```

The original final filename suffix is used only when it has 1–16 ASCII letters
or digits; otherwise the suffix is `.bin`. The reader compares each complete
original artifact byte stream with its relocated counterpart. Multiple original
paths may map to one identical digest/extension path, as the producer permits.

For every original species, individual and representation, the reader clones the
original declaration and changes only the artifact descriptor paths prescribed
by that complete mapping. It then compares the whole record with the matching
exact extension record. All other fields, artifact IDs/media types, biological
facts, evidence, licensing declarations, references and nested array order must
match. Top-level record array order is not used as identity. Descriptor traversal
is limited to evidence, recipe, GLB, license-sidecar and supplementary artifacts;
arbitrary properties called `path` are never rewritten.

Added individuals must reference the new species exactly. Added representations
must reference that species directly or one of its added individuals. No added
appearance for an original base subject qualifies here. The full extension
artifact closure must be declared and present. The original root receipt is kept
in the separate original base ZIP; parent merge does not copy it as child evidence.
The context does not claim source authenticity or replay of the producer.

## One exact authored event

Atlas's existing `reviewAtlasEvolutionEvent` reviews the event against the
extension's full original bundle and freshly computed bundle digest. The event
must name the explicitly selected descendant. Its complete source set must equal
the descendant's exact direct parents, and its nanosecond instant must equal the
descendant's `validFromNs`. The existing reviewer also checks source activity,
evidence references, explicit environment, partial trait additions/replacements,
exact vocabulary/property/unit joins and the actual source/descendant scalar
facts. It does not execute the declared algorithm.

The returned event contains exact identities, instant, parents and resolved
partial changes. It has its own original-byte hash/length. External event
provenance artifacts and their RFC 6901 locations are not reviewed by this slice;
`directEventEvidenceBytesReviewed` remains false even if some bytes happen to
exist in a biological package. Biological inheritance, causation, scientific
truth, rights, occurrence, continuity, population effects and runtime admission
are not established.

## Bounds and output

The two complete ZIP originals plus event must fit **32 MiB combined**, checked
before copying. The existing biological reader additionally caps each ZIP at
128 MiB, 512 entries and a 4 MiB bundle; the combined cap is stricter here. The
event and parent provenance are each at most 1 MiB; at most 510 relocation rows
are accepted. After the existing ZIP reader reopens and validates each
biological package, the slice reparses its bundle JSON with fatal UTF-8,
BOM/duplicate-key rejection, depth 64 and a 200,000-value budget. Provenance and
event JSON receive those limits before their own parsed objects are used.
The slice rejects malformed Unicode, nonfinite numbers, negative zero, unsafe
integers and excessive text/array budgets. The existing ZIP reader has already
materialized each package bundle under its own broader bounds; the second parse
does not reduce those initial allocations.

The combined cap bounds captured source payload, not total browser memory. ZIP
readers, parsed records, comparison clones, hashing and Blob captures need
additional transient storage. The panel reserves the combined original ZIP/event
length in the existing shared 32 MiB registry before its first file read and
rechecks the owner and registry allowance before and after each read and after
review. There is no cap increase. Failed replacements and canceled reads release
their reservation; completed original bytes remain charged until cleared.

The result is detached, recursively frozen JSON described by
`schemas/atlas-annual-species-lineage-context-1.schema.json`. It contains separate
base/extension package and bundle pins, original event and provenance pins, the
unchanged composition bundle pin, exact descendant/event context, record counts,
exact direct-parent/assigned-species intersection and fixed limited claims. It
returns no mutable package maps or source buffers.
The caller must preserve its original artifacts separately. Schema conformance
alone does not reproduce byte review and is not an authority to import a saved
context without reopening originals.

## Local panel and lifecycle

The panel labels **Original count source** and **Later authored lineage context**
separately. It accepts one base ZIP, one direct-parent extension ZIP, one event
JSON and the explicit descendant ID/revision. Every review first reopens the
retained four annual originals against the exact envelope/annual source context.
Only that fresh refinement supplies `speciesSource.bundleSha256` and positive
anchor assignments to the isolated reader. The low-level result still reports
`annualOriginalsReviewed:false`; the enclosing panel performs that separate join.

The completed view shows exact original package/bundle/event/provenance pins,
the direct-parent intersection, preserved/added records and paged resolved fact
differences. All three exact originals are downloadable. Seeking the event's
nanosecond instant requires an explicit button. Current Atlas date and event date
are labeled independently; completed context remains inspectable when the date
changes. No count, biology pin, annual event attachment or planet-map visual is
changed.

When the extension adds a GLB representation directly for the exact descendant
species or an exact individual explicitly marked `identity.kind='representative'`
and linked to that descendant revision, the panel lists its explicit ID/revision
choices; it never selects one automatically. Named `identity.kind='individual'`
subjects are excluded. The descendant's half-open `[validFromNs, validUntilNs)`
interval must contain the event instant; for an individual subject, its own
half-open interval must also contain it. The shared exact-instant eligibility
helper takes only the reviewed package, exact species references and a `bigint`
instant; the lineage path supplies the single descendant after event review,
without constructing an annual row or assignment. The annual-sample path retains
its existing assignment selection semantics, including zero-count assignments.
The picker and selected-subject disclosure show the exact subject revision and,
for a representative, its name, `sampleKey`, derivation algorithm/version and
seed as authored metadata. After selection, the panel also shows the exact GLB
artifact pin, exporter ID/version, credits-evidence reference and aggregate
declared/unresolved license counts. These remain unverified source claims; the
extension ZIP download exposes the complete per-asset inventory. Choice metadata
stays outside the versioned v1 context result and is detached and recursively
frozen.

**Preview** is enabled only while Atlas is at the event's exact
nanosecond instant. Every preview reopens the annual originals, both lineage
packages and event, then checks the chosen representation again. The extracted
GLB bytes count against the same shared 32 MiB registry while the isolated
static preview is retained. Date change, replacement, Clear, pagehide or panel
detachment disposes its graphics resources and releases that charge. The preview
shows one authored species or representative illustration in isolation; a
representative is not individually counted or inferred to be a resident. The
preview is not a planet marker, cohort count or evidence of occurrence,
inheritance or cause.

Only one original ZIP/event download URL is held at a time; the next download
or panel retirement revokes it, otherwise its 30-second timeout does. Owner
checks include the loaded annual identity, exact annual attachment and
envelope/annual source buffers plus universe/body/lab binding. Selected count rows,
optional biology and optional evolution attachments are excluded. Date changes
retire pending reads. Annual parent replacement/drop, body/import reset, pagehide
and detached panels clear context and original bytes. Releasing a charge debits
the captured original registry entry even after navigation or registry removal.
Replacing any input invalidates the previous result before another review.

This increment received static source inspection only. No tests, schema
execution, typecheck, build, browser/device review or asset generation were run.
Runtime and device acceptance remain open.
