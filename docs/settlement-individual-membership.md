# Authored named settlement cohort members

The Civilization observation panel has a separate **Navngivne kohortemedlemmer**
attachment beside its exact settlement Species link. Import Civ's original
`individual-membership-review.json`, explicitly select a membership record by its
full SHA-256, then request review. No record, individual or visual representation
is selected automatically. An absent, unselected, replaced, mismatched or stale
membership stays unknown. A current authored record with an empty enumeration
means exactly zero named individuals plus its explicit full unnamed remainder.

The panel shows the exact settlement, species revision, sample, author decision,
named individual references/names and unnamed remainder. Names are paginated in
groups of 25. The four upstream residuals remain in a separate inspector; they
are never converted into unnamed membership. Original transport bytes can be
downloaded and share the existing 32 MiB observation source registry. Clearing or
replacing the link/composition source drops dependent membership. Date, source,
binding, allocation and owner changes retire reviews and pending requests.

## Independent reader boundary

`reviewAtlasSettlementIndividualMembership(transportBytes, originalLinkBytes,
context, {membershipRecordSha256}, isCurrent)` requires the original, separately
retained Species link, binding, allocation and composition ZIP/current context.
It independently reopens the link and all source joins. No Civilization or
Species runtime is imported and no saved review status is accepted.

The closed transport version is
`civ-settlement-individual-membership-review-input-1`, with exactly `version`,
`parents`, `parentHistories`, `originalSources`, `inputOriginalBytes` and `ledger`.
Its ledger and record discriminators remain Civ v1. The read-only Atlas semantic
adaptation checks closed record shapes, canonical digests, exact parent activity,
complete retained history prefixes, monotone contexts, choose/replace semantics,
source snapshots, temporal containment, BigInt conservation and simultaneous
individual-ID uniqueness across current claims irrespective of revision.

The four `originalSources` streams are reconstructed from closed
`{encoding: "utf8-json-text-parts", sha256, byteLength, parts}` declarations. Each
part is nonempty, scalar-safe Unicode and at most 32,768 UTF-16 units. Exact byte
length and SHA-256 must match both stream declarations and current input pins.
Sources reject BOM, invalid UTF-8, malformed Unicode, duplicate decoded keys,
noncanonical numeric tokens outside Species value paths and unsafe numbers
before use. The isolated membership codec permits finite fractional/exponent JSON
values only in original Species biology fact values and representation
`coordinates.metersPerUnit`, plus embedded membership `sourceEvidence` fact
values. All other paths retain canonical safe-integer tokens. Negative zero,
nonfinite values and unsafe integer-valued numbers reject everywhere.
Transport parsing has 32 MiB encoded/canonical and 32 Mi UTF-16 aggregate text
bounds, depth 64, one million nodes, 65,536-unit tokens and 250,000 array entries.
The linked Atlas bundle retains its existing stricter 4 MiB source limit.

The current complete parent histories must equal those in the independently
reviewed allocation. Original spatial/annual documents must equal the current
link context; original composition and Species streams must equal the separate
composition ZIP entries byte for byte. The complete Species bundle is reviewed
with Atlas's existing independent contract validator, including individual
definitions and representation declarations. The selected membership must be
active/current and match the exact link destination, species revision,
observation, cohort parent and positive cohort count.

Only four original streams are present. Input pins for request and parent
history files remain declarations without their original byte streams;
`inputOriginalBytes.ledger` identifies the **pre-append** ledger, not the output
membership ledger. Historical records with different original source pins retain
their declarations; their missing historical files are not claimed as reviewed.
The selected current record requires the current original source pins exactly.

## Meaning and evidence

This is an authored cohort-membership annotation at one exact sample. It does
not establish true identity, physical residence, complete census, biology,
continuity, migration, history or source authenticity. It creates no actors,
changes no simulation/population, loads no model and selects no representation.
The existing cohort illustration remains independently authored and reviewed.

Implementation evidence is source inspection only. No test, build, schema
validation, CLI, browser/device or deployment run was performed for this slice.

Membership canonical parsed pins and record hashes use sorted object keys,
original array order and `JSON.stringify` numeric spelling. Existing integer-only
records retain identical bytes and hashes. The isolated codec in
`src/civ-allocation/membership-json.mjs` does not broaden the generic Atlas/Civ
canonical APIs. Original Species byte spelling and whitespace remain preserved
and independently pinned; no additional quantization is applied. Structural
identity/revision/time/count validation remains integer-exact.
