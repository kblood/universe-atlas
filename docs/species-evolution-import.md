# Attached Species evolution context

The selected planet/moon's **Formation & life → Imported species association
timeline → Evolution proposal context** accepts Species Lab's
`species-planet-evolution-review.zip`. First import the five-entry association
review ZIP. Evolution attaches to that exact reviewed association and its exact
three original JSON source documents. It is memory only and does not upload or
persist source data.

The packet contains six fixed paths and 1–32 event documents:

| Path | Maximum size |
| --- | --- |
| `sources/species-bundle.json` | 4 MiB |
| `sources/atlas-envelope.json` | 1 MiB |
| `sources/civilization-observations.json` | 16 MiB |
| `planet-timeline-projection.json` | 32 MiB |
| `events/event-001.json` through the consecutive final event | 1 MiB each; 8 MiB total |
| `planet-evolution-overlay.json` | 32 MiB |
| `evolution-review.json` | 1 MiB |

The entire ZIP is capped at 96 MiB. Atlas accepts only the writer's canonical,
lexically ordered, stored single-disk ZIP with matching local/central headers,
sizes, CRC32 values and exact ASCII paths. It rejects comments, extras,
compression, encryption, ZIP64, overlapping or trailing sections, unexpected
entries and nonconsecutive event filenames. Every JSON entry must be nonempty,
fatal UTF-8, bounded and free of duplicate keys. Nothing is extracted.

## Independent source review

Atlas's reader lives in `src/species-evolution-import.ts`; it has no runtime
dependency on Species Lab. It compares all three original source byte arrays
with the current reviewed association, then independently reviews the Species
bundle, canonical Atlas envelope, Civ observations and full original projection
using Atlas's source/projection reviewers. Parsed projection equality includes
the complete association proposal and every derived field. The evolution ZIP
deliberately omits the original association proposal and receipt files: the
separate association import remains necessary to review those original bytes.

Atlas hashes every listed original document and independently checks:

- `species-evolution-event-proposal-1` closed declarations, evidence/source
  references, versioned algorithm, explicit environment and partial coverage;
  both Species individual samplers (`species-lab-discrete-uniform` and
  `species-lab-dependent-discrete`) are rejected as event algorithms;
- exact bundle digest, descendant revision and exact origin instant;
- equality of the event source set with the descendant's complete exact lineage
  parent set, and source applicability under half-open biological intervals;
- exact source and descendant facts, vocabulary version/property/unit, changed
  scalar values for replacements, and absence of matching source traits for
  additions;
- target, ancestor or descendant relevance through the exact revision graph;
  unrelated/sibling branch events are rejected;
- BigInt instant ordering, ID/revision tie ordering, unique event revisions,
  canonical event-file order and half-open association time classification;
- every field of `species-planet-evolution-overlay-1`, including original-byte
  source pins and fixed interpretation/false verification declarations;
- every field, source path/hash/length and review flag of
  `species-planet-evolution-packet-review-1`.

No neighboring event state is held, interpolated or extrapolated. Multiple
proposals at one exact instant are shown together. Related events before or at/
after the association interval remain inspectable as lineage context. The UI
shows selected partial changes and the actual source/descendant scalar facts.
Removals are not represented by this contract.

The panel retains all validated events and changes while rendering details for
one inspected event and at most 16 changes at a time. All event summaries and
exact-date matches remain visible; inspect controls and change-page controls
allow review of the complete retained data without moving the Atlas date.
An exact-date change opens inspection on the first event at that instant;
other same-instant proposals remain available through their inspect controls.

## Optional direct sources for the inspected event

Under **Inspect proposal details → Declared inputs, evidence and optional direct
bytes**, Atlas always shows the inspected event's declared source digests,
evidence claim kinds/descriptions and RFC 6901 pointers, plus the declared
environment input pointers. The empty pointer `""` means the entire byte stream.
These declarations remain visible without an attachment.
Each source declaration shows `Direct-source package bytes not checked` or
`Direct-source package bytes checked` for the optional attachment review. These
statuses are separate from the evolution packet's existing listed-byte checks.
Every evidence and environment input also shows its own RFC 6901 location status:
not checked before attachment, or addressed after successful attachment.
Statuses join the fresh independent receipt by source digest and exact pointer;
scientific validation remains a separate unverified claim.

One optional Species Lab direct event source ZIP can be attached to that one
inspected event. This is separate from evolution packet v1; no sibling runtime
code is imported. Atlas owns `src/species-evolution-source-bytes.ts`,
`src/species-evolution-source-import.ts` and
`src/species-evolution-source-panel.ts`.

| Exact source-package path | Maximum size |
| --- | --- |
| `sources/species-bundle.json` | 4 MiB |
| `evolution-event.json` | 1 MiB |
| `evolution-source-review.json` | 512 KiB |
| `artifacts/<lowercase SHA-256>.bin` | 16 MiB each; 64 MiB aggregate |

The ZIP is limited to 72 MiB and 258 entries (three fixed documents and at most
255 artifacts). Atlas requires lexical ASCII paths and stored ZIP metadata,
matching local/central headers, lengths and CRC32, one disk, contiguous sections
and no comments, extras, encryption, compression, ZIP64, duplicates or trailing
data. No filesystem extraction occurs. Every non-bundle digest in the event's
source declarations must have exactly one artifact, with no extras.

Atlas compares the original bundle and event byte arrays with the retained
`sources/species-bundle.json` and canonical `events/event-###.json` entry for the
inspected event. It independently hashes them and checks their retained
SHA-256/length pins, reparses the complete bundle and event, and reruns Atlas's
existing exact bundle/event reviewer. Matching JSON values alone is insufficient.

Only each artifact's explicit `json` or `opaque` interpretation is supplied by
the imported receipt. Atlas hashes every artifact and independently rebuilds the
entire receipt, including its source records, sorted artifacts, deduplicated
locations and declaration review. The complete imported receipt must match.
Fatal UTF-8 JSON parsing rejects BOMs, duplicate keys, nonfinite values and depth
above 64; the original bundle, event and JSON artifacts share a 200,000-node
budget checked before materializing parsed JSON. The receipt has its own bounded
node budget and a separate 512 KiB byte cap. The original bundle, event and
explicit JSON artifacts together are capped at 16 MiB, matching the producer;
the receipt does not consume that source JSON budget. Opaque artifacts are
never decoded or guessed from their extension.

Every evidence/environment location is resolved from independently parsed source
JSON using RFC 6901 token decoding and own properties only. Array indexes must
be canonical nonnegative decimal indexes within the array. An empty pointer
addresses the whole stream, including an empty opaque artifact; a nonempty
pointer requires explicit JSON and an existing location. Values are never
executed, fetched, rendered or interpreted as external resources.

The panel can clear the attachment and download the exact original source ZIP,
original receipt and individual original artifacts. Download names are fixed or
digest-derived and use download-only object URLs, retired after a bounded
one-second download handoff delay or immediately on clear/reset.
Only one direct-source attachment is retained. Replacement immediately retires
the prior one, even if replacement fails. Changing the inspected event (including
a date change that selects another event), evolution packet, association,
body/seed, pagehide, or removal of the direct-source/evolution/association panel
retires the attachment and invalidates pending publication. Ordinary date
navigation and change paging preserve it when the same event remains inspected.

Successful direct-source review establishes byte identity and addressability
only. Evidence truth, source authenticity, rights, scientific validation,
algorithm replay, causation, inheritance and planetary effects remain unverified.
The complete Species bundle artifact closure is not included. Existing evolution
overlay false verification flags and integration/provider declarations retain
their original meanings and values.

## Optional explicit visual comparison for the inspected event

The inspected event also exposes **Explicit illustrative source / descendant
comparison**. Select one `species-evolution-visual-comparison-proposal-1` JSON
sidecar (at most 1 MiB) and the complete original biological ZIP (at most
128 MiB), then choose **Review exact comparison**. The finalized Species-owned
contract is consumed independently by
`src/species-evolution-visual-comparison.ts`; Atlas imports no sibling runtime.
The biological reader's 128 MiB cap is narrower than the producer contract's
256 MiB ZIP pin bound. There is no new packet or schema version.

Atlas obtains the exact inspected original event from the retained
`SpeciesEvolutionPacket.originalEntries` canonical `events/event-###.json` path.
It snapshots and hashes that entry and the original
`sources/species-bundle.json`, checks their original lengths and retained packet
pins, and joins the packet's source bytes to the currently reviewed association.
The current body/seed association context must still apply. It reparses the
original event and bundle, reruns the exact bundle/event reviewer, and compares
the fresh declarations with the retained packet. Event ID, revision and the
complete nanosecond instant are checked as part of full sidecar recomputation.

The existing bounded biological reader independently reopens the supplied ZIP,
reviews its complete declared artifact closure and every artifact hash/length,
and hashes the complete original ZIP byte stream. Its original `bundle.json`
must match the retained original bundle byte for byte; equivalent parsed JSON
does not qualify. Every original sidecar pin, including complete ZIP digest and
length, must equal the newly computed evidence. Atlas preserves and separately
hashes the exact original sidecar bytes. JSON decoding rejects duplicate keys,
BOMs, malformed UTF-8, nonfinite/negative-zero numbers, unsupported declarations
and excessive byte/depth/node/text budgets. No receipt supplies review authority.

Fresh contextual recomputation checks every sidecar field, its fixed semantics,
one explicitly chosen exact event source revision, the event's exact descendant,
both exact existing representations and both complete resolved subjects. An
individual subject must resolve in the same bundle to its side's exact species
revision. Multiple parents remain distinct: the comparison shows only the
explicitly selected source lineage and does not aggregate parents or establish
an exclusive ancestor or an appearance cause. Individual selection does not
establish that the individual lived at the event instant.

At the exact event instant only, the reviewed selection exposes **Preview
selected source** and **Preview descendant**. Each click freshly reopens and
recomputes the sidecar, original event/bundle and complete biological package
before calling the existing `SpeciesSpecimenPreview`. One canvas holds one
explicitly chosen side; switching retires the previous renderer and pending
parse before asynchronous review begins. The shared loader retains its existing
static GLB, embedded-resource, budget and no-animation restrictions. Recipe
references remain inspectable declarations and cannot be previewed or executed.
No representation is selected by source order, latest revision or name.

Outside the event instant, the reviewed declarations remain inspectable and the
event's existing exact seek control is the date navigation authority. No preview
is held, interpolated or extrapolated. Any date change retires the canvas and
invalidates pending comparison/preview work. Selecting another sidecar or ZIP
immediately retires the prior reviewed comparison, including when replacement
review fails. Changing the inspected event, packet, association, body/seed,
removing a containing panel or pagehide clears the comparison and selected
sources. Ordinary rerenders also retire the canvas; preview always needs an
explicit new click. The preview's asynchronous loader additionally checks the
current owner and exact date before publishing resources.

Atlas reports its separate byte and closure evidence without rewriting any
sidecar verification flag. Appearance causation, inheritance, rights, geometry,
scientific truth, planetary occurrence, population, continuity and Atlas
admission remain unverified. Integration remains `not-integrated`, provider
`unavailable`. This isolated inspector creates no residents or planet placement
and does not interpret biological changes as a visual transformation. External
environment/evidence source attachments retain their separate review boundary.

This consumer slice was implemented with source reading only. No tests, checks,
build, typecheck, schema execution, browser/runtime/device work, assets, commits,
deployment, repository synchronization or publishing were run.

## Lifecycle and date seeks

A replacement immediately retires the previous evolution packet and is accepted
as a whole or rejected as a whole. Association replacement/clear, body/seed
change, page navigation and detached association/evolution panels discard the
overlay and invalidate pending reads. Detached controls and old asynchronous
results cannot update a replacement packet. Normal date refreshes preserve the
current reviewed association/overlay and select exact event instants with
BigInt comparisons.

An event later than Atlas's active time ceiling remains visible with its facts
and an explicit unavailable-seek explanation. Its seek control is disabled; the
click handler also rechecks the current ceiling, and Atlas's shared exact-import
seek refuses dates beyond that ceiling before calling its clamping date API.
The UI never substitutes a different date for the authored event instant.

## Meaning and remaining work

The panel presents authored evolution proposal context with partial coverage.
Original listed bytes and declaration consistency are reviewed; biological
causation, inheritance, evidence truth, algorithm replay, rights,
planetary occurrence, population effects, continuity and providers remain
unverified. Serialized false verification flags remain false. Integration stays
`not-integrated`; provider stays `unavailable`. The base association's Civ samples
and population semantics are unchanged. This does not render people, surface
settlements, buildings or species evolution on a planet.

No assets, tests, browser/device checks, commits or publishing are part of this
milestone. The earlier evolution packet implementation was checked with
`npx tsc --noEmit` (exit 0); coordinator build/review evidence is reported
separately. The optional direct-source attachment slice received static source
inspection only; no tests, build, typecheck, browser or network was run.

## Atlas-authored planet presentation contract

`src/annual-species-evolution-planet-presentation.ts` defines the separate,
versioned `atlas-annual-species-evolution-planet-presentation-1` mapping in
[`schemas/atlas-annual-species-evolution-planet-presentation-1.schema.json`](../schemas/atlas-annual-species-evolution-planet-presentation-1.schema.json).
It records an explicit source/descendant visual choice and body-fixed pose for
one reviewed annual evolution event. Its coordinates use the reference-sphere
frame and metre offset; they do not establish terrain contact or occurrence.

The author and reviewer reopen the exact annual, biology, event and comparison
originals, bind the mapping to the exact event instant and selected representation,
and pin the original GLB bytes. Fixed claims keep occurrence, population,
residency, causation, inheritance, rights, simulation and Atlas admission
unverified. This contract does not change annual counts or retarget Civ pins.

This is currently a data contract and source-level author/review API. It is not
wired into a panel, export/import controls or the planet scene, and has no
browser/runtime acceptance evidence. The existing species/lineage presentation
routes remain separate. No tests, builds, typechecks or runtime checks were run
for this contract.
