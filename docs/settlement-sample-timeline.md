# Discrete settlement sample review

Atlas's Civilization observation panel offers a memory-only view of one exact
Civ settlement identity across the supplied annual sample dates. This adds no
population ledger or file format. It derives rows from the retained complete
annual/spatial sources and resident/composition/cohort histories.

Choose a named identity or its numeric index; nearby named choices are bounded
to 25 entries. Its full identity includes the complete source pins, body,
provenance, interval, arc, lineage, region, cell, logical site and explicit
settlement ID. Equal settlement names or IDs in another context do not join.
Only identities appearing in active resident decisions enter this selector.
Replaced decisions remain inspectable with the separate complete-history
controls below it; an all-unknown series does not silently represent them.

The sample list is paged in groups of 25 exact supplied annual rows. Each row
shows its year and BigInt `originNs + year * YEAR_NS` instant, resident review
and count, current cohort review, positive exact species/revision assignments,
and four separate residuals: cell `unallocated`, destination
`speciesUnassigned`, species `notLocated`, and arc-proposal `unassigned`.
`notLocated` and arc unassigned remain arc context, not settlement counts.
Counts in a row apply only to that labeled sample. A missing active decision,
missing explicit settlement, stale parent/source, or missing cohort leaves the
corresponding count unknown. An omitted sparse assignment is not a species
absence. Zero is shown only when explicitly supplied by the reviewed source.

Each visible sample renders at most 25 positive assignment rows and 25 explicit
`notLocated` rows, with visible/total counts. These are disclosed slices; the
complete arrays are still retained and reviewed without truncation. Use the
existing cohort-history/destination/species-index inspector below the timeline
for every row outside the slice. Exact resident/cohort decision IDs and record
digests are shown beside each sample to identify the corresponding decision.

Every active cohort is separately joined to its exact embedded resident and
composition parents in the complete histories. Active-parent checks, complete
spatial/annual/composition pins, exact source snapshots and complete annual
body projection equality are repeated for that pair. This computes a review
view; it does not replace, select or rewrite the attachment's original
`parents`, original parsed document, or original bytes. Existing explicit
selected-parent validation remains required when importing the transport.

Selecting a sample changes only the shared Atlas date to that exact retained
annual row. It neither chooses a binding nor activates a point or preview.
Unlisted dates and gaps stay unknown: no interpolation, carry-forward,
migration, resident actors, historical residence or continuous habitation is
established. A recurring identity identifies separate authored samples.

## Independent binding originals

The existing settlement binding controls can retain several separate original
`atlas-settlement-binding-1` files. Each remains immutable and retains its own
exact sample, parents, destination, original bytes and original SHA-256. The
sample rows report whether a matching original is retained and whether it has
a fresh current review at the active exact Atlas date. A retained original
without a fresh matching review is labeled as requiring review, never current.

Use the explicit retained-binding chooser after seeking a sample. Binding
selection changes no date or point. The existing reviewer rechecks the binding
against that exact current date and complete retained source context. Show is
still a separate action. Original download preserves the selected file's bytes.
Clear removes the selected original; clearing/replacing allocation or its
annual/spatial parent removes every dependent binding original.

Switching bindings clears dependent Species-link sources, plan and illustration
attachments. Changes of date/body/model context retire point/plan/preview intents
and clear coordinate drafts. No original's point, representation or position is
copied to another sample. A visual marker or preview remains an authored point
or illustration only.

All distinct retained binding originals count against the unchanged shared
32 MiB source registry. Allocation bytes are retained and charged once, and
their parsed views add no duplicate original charge. Binding imports check
whole-file capacity before reading, and publication retains the existing
request, parent, context and registry ownership guards. A repeated byte-identical
binding is retained once. This byte limit is not a decoded-memory measurement.

Static source/document inspection only. Tests, builds, typechecks, browser/device
checks and runtime acceptance have not been run for this change.
