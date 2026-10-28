# Selected-planet Species association timeline

The selected planet/moon's **Formation & life** panel has a separate **Imported
species association timeline** file workflow. It accepts one existing Species
Lab association review ZIP and independently derives its exact species timeline.
The composition importer/cards and independent Civ imports keep their separate
workflows. Matching a body/year never joins these sources or grants authority.

Atlas owns the reader, contextual checks, projection and UI. It imports no
Species Lab or Civ Lab runtime/editor modules. Shared Atlas Species/Civ source
declaration reviewers are reused; the association ZIP reader, proposal/receipt
review, projection and panel have their own boundary. No provider registration,
population write, accepted membership, surface pin, settlement, PlanetRenderer
change or asset generation is introduced. Optional evolution context attaches
through its own independently reviewed packet, documented below. An optional
authored presentation sidecar selects an existing representation at one exact
supplied sample; occurrence and population remain unknown.

## Accepted versions and original bytes

The only ZIP entries are these exact five paths, in lexical writer order:

- `sources/species-bundle.json`: `species-authoring-bundle-1`.
- `sources/atlas-envelope.json`: `atlas-civilization-authoring-envelope-1`.
- `sources/civilization-observations.json`:
  `civ-lab-annual-body-observations-2` or
  `civ-lab-annual-body-observation-bundle-1`.
- `association-proposal.json`: `species-civilization-association-proposal-1`.
- `association-review.json`:
  `species-civilization-association-packet-review-1`, embedding
  `species-civilization-association-review-1`.

The generated projection is `species-planet-timeline-projection-1`. It is
recomputed locally from the supplied documents; the ZIP contains no projection
entry and this workflow does not accept standalone projection JSON.

The strict ZIP_STORED boundary checks fixed zero metadata, exact paths and entry
count/order, local/central headers, all lengths, CRC32 and complete nonoverlapping
section spans. Compression, encryption, descriptors, ZIP64, multiple disks,
comments, extra records and undeclared/trailing data are rejected. It never
extracts files or follows referenced paths. Original ZIP, all sources, original
proposal and original receipt bytes are retained in memory.

The ZIP cap is 55 MiB. Species, envelope and entire Civ document caps are
4/1/16 MiB; proposal and receipt caps are 1/32 MiB. Strict UTF-8 decoding and
duplicate-key rejection precede validation. Species/envelope/proposal allow
depth 64 and 200,000 JSON values each; Civ allows depth 32 and 500,000 values;
the association receipt allows depth 64 and **1,000,000** values. Arrays have a
50,000-element outer safety cap, individual strings 65,536 UTF-16 units and
aggregate string values 16 Mi units; additional contract-specific array/text
bounds apply. Finite numeric values and negative-zero rejection match the
association source-clone boundary. Combined three-source context and derived
projection separately satisfy the Species clone budget of 500,000 values and
depth 64. The formatted derived projection must also fit 32 MiB. Limits reject
over-budget input/output without truncating the accepted projection.

All three original source SHA-256 values and byte lengths are recomputed.
The exact original proposal SHA-256 is recomputed too. Association receipts
contain `proposalSha256` and deliberately have **no `proposalByteLength`**.
Every imported receipt field is compared with the fresh contextual result,
including source identities, proposal value, observations and all flags. Extra,
missing or changed fields fail; record key order is irrelevant and array order
is exact. Embedded review/verification assertions are never evidence.

## Context and independent derivation

The complete Species bundle is reviewed, including exact revisions, biological
lineage/parent applicability, facts/evidence, individuals, representations and
subject closure. Every Civ bundle member is reviewed, including sample ordering,
source ticks, event scopes/references/prefixes, statuses, arc identity and
population/era sums. Only the envelope-bound body is projected; the complete
multi-body source remains pinned by its original hash. Current Civ event-digest
and inspection-not-replayed declarations are required.

Atlas's canonical address parser and existing authoring-envelope reviewer check
the exact planet/moon address, envelope evidence binding, Lab system/fixture
selection and body-prefix expansion, decade-aligned configured window and
universe-time bounds. Current Atlas seed/address must equal that binding. Civ
domain/body/configured years and all copied source provenance must agree with
the original envelope and proposal. Atlas universe seed and Civ scenario seed
are distinct values and are never substituted for each other.

The closed proposal references one exact species ID/revision and bundle hash,
one exact lineage and sorted unique selected arc IDs. Its finite half-open
`[fromNs, untilNs)` interval must fit both the exact species applicability and
the envelope authoring window. Every selected arc must be witnessed in an
original observed row of the exact lineage inside that interval. New definition
revisions never retarget this reference. Biological applicability establishes
neither planet presence nor membership.

Absolute samples use `BigInt(originNs) + BigInt(year) * 31557600000000000n`.
Nanoseconds and population counts never pass through Number. Only original
in-interval supplied samples become projection points. Every derived field,
including species name/applicability, association, interpretation, fixed false
verification flags, sample status/selected arcs/outcomes and neighboring open
gaps, is compared with fresh contextual derivation. The complete original
sources retain omitted samples and unselected bodies.

## Exact selection, unknown states and lifecycle

Current selection requires exact BigInt sample equality. Every other instant
has no point: between samples, before the first, after the last, and outside
the authored interval. Previous/next references navigate the entire original
sample series and never supply held population or era. Exact sample actions
reuse Atlas's guarded imported-date seek, which rejects dates beyond the active
scenario ceiling rather than seeking a clamped substitute.

The panel preserves these distinct sample interpretations:

| Supplied observation | Meaning |
| --- | --- |
| `not-inspected` | Population and era unknown. |
| `no-active-arc-observed` | No supplied active stepped Civ arc; biological absence unknown. |
| `observed`, no selected arc | Other arcs observed; selected exact arc not observed; species absence unknown. |
| `observed`, selected arcs | Each arc's supplied Civ total and era shown separately. |

Every arc is labelled **Civ arc total; species allocation unknown**, even when
zero. No totals are summed into species population and no species development
level is inferred from Civ era. Annual outcomes keep `not-modelled` and their
original reason. Every neighboring gap excludes both endpoints and stays
unknown. There is no holding, interpolation, extrapolation or continuity claim.

Samples and adjacent open gaps are paginated at 50 per page to bound DOM cost.
The entire validated projection is retained. Exact sample seeks reveal that
sample's page; current exact selection and previous/next remain available across
the full series. Page navigation changes no date or accepted source data.

Replacement clears the accepted packet before any async read, and failure
leaves no earlier accepted snapshot. Seed/body replacement, navigation, clear,
pagehide, detached panel elements and newer requests retire state. Request,
packet, connected-control and current-context guards prevent stale completions
or old seek controls from restoring/using retired data. Normal synchronous
history refreshes rebind the current panel. No local storage, upload, external
sync, provider, simulation, download of dependencies or publishing occurs.

## Claims that remain unverified

Byte/declaration consistency establishes no authorship, actual species presence,
membership, biological truth, source authenticity, rights, provider identity,
simulation replay, external artifact closure, population allocation or
continuity. Envelope fixtures/evidence and Species model/evidence bytes are
outside this five-JSON closure and are never fetched. Civ declared model/root
digests are not authenticated against absent simulation artifacts. This is not
full Civ event/schema validation or a device/runtime acceptance result.

Species review/projection flags remain serialized false, including
`sourceBytesVerified` and `atlasCanonicalAddressVerified`, even though Atlas
separately verifies the listed original bytes and canonical selected context.
The packet's fresh `listedJsonBytesVerified: true` describes that bounded byte
check only. Integration remains `not-integrated`, provider `unavailable`,
allocation `unknown`, continuity `not-claimed`.

No tests, browser or device checks were run for this milestone. TypeScript
checking and the coordinator's production build are reported separately; no
deployment, publishing, synchronization or commit is part of this work.

## Optional attached evolution context

After reviewing an association, its nested Evolution proposal context accepts
the source-complete Species evolution ZIP. It checks the same original source
bytes and source-derived projection, then independently reviews events, facts,
lineage, overlay and receipt. See [the evolution import contract](species-evolution-import.md).

## Optional authored exact-sample presentation

An association can also attach the original Species presentation sidecar,
original pinned projection JSON and complete biological ZIP. Atlas hashes every
source pin, checks complete association/projection equality and exact original
bundle bytes, and resolves one exact representation and subject. Its isolated
GLB preview is available only at the authored exact supplied sample; recipe
references remain inspectable without execution. Planetary occurrence and
species population stay unknown. See [the presentation workflow and
limits](species-planet-presentation-import.md).

