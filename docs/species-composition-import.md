# Selected-planet Species composition review

Before packaging a raw GLB, the standalone local
[Species GLB Preflight](species-glb-preflight-report.md) can produce an unsigned,
exact-byte structural diagnostic report. This report does not replace the
package or preview checks described here or establish authenticated admission.

The selected planet/moon's **Formation & life** panel can independently review
Species Lab `species-civilization-composition-proposal-1` packets. This is a
dated proposal card, with no surface pin, settlement, actor or PlanetRenderer
change. The contract contains no site/anchor from which physical placement
could be derived. The card never supplies a population provider or accepted
species membership.

Choose one to four competing packets together, at most 55 MiB each and 96 MiB
total. Each remains a separate authored proposal. An optional complete Civ decision
ledger can annotate its own explicit choice for one exact observation; this
creates no population or simulation authority. A replacement selection clears the old accepted display before
reading. A failed batch leaves no previous composition. Body/seed changes,
departure/navigation, clear and newer requests invalidate pending work. Nothing
is stored, uploaded, published, synchronized or automatically handed elsewhere.

## Independent byte and source review

Atlas owns the importer implementation; it imports no Species/Civ editor code
across repositories. The fixed deterministic ZIP_STORED reader accepts exactly:

- `sources/species-bundle.json`
- `sources/atlas-envelope.json`
- `sources/civilization-observations.json`
- `composition-proposal.json`
- `composition-review.json`

Lexical entry order, fixed zero metadata, local/central headers, all sizes,
section boundaries and CRC32 must agree. Compression, descriptors, encryption,
ZIP64, comments, extra/overlapping/trailing data and other paths are rejected.
Caps match Species Lab: 4/1/16 MiB sources and 1/32 MiB proposal/review. Every
document uses strict UTF-8 and duplicate-key rejection. Species/Atlas/proposal
allow depth 64 and 200,000 values; Civ depth 32 and 500,000 values; receipt depth
64 and 500,000 values. Additional finite scalar/text/array bounds apply.

The source reviewer checks the complete Species bundle's closed definitions,
individuals, representations, fact/evidence references, biological lineage and
exact subject closure. All current Civ single/multibody members are reviewed,
including event scopes/references, statuses, source ticks, years, arc/body
population sums and annual outcomes. Original model/evidence bytes remain
outside the five-entry closure. Atlas's existing authoring-envelope reviewer
also validates its canonical planet/moon address and universe-time bounds.

Original source and proposal bytes are SHA-256 hashed and their lengths retained.
The closed composition must match exact envelope/Civ identities, one supplied
observed row and exact lineage/arc, source tick/year and absolute instant
`originNs + sampleYear * 31557600000000000n`. No decade alignment is imposed on
the sampled year. The exact arc population is the budget. Assignments are
lexically sorted and unique by biological species ID, reference exact revisions
from one bundle, and satisfy each definition's half-open applicability at that
instant. Canonical 4096-digit counts use BigInt and conserve assignments plus
explicit residual exactly. No new definition revision retargets counts.

The entire receipt is independently recomputed and compared, including original
source/proposal hashes and lengths, proposal value, observed budget/annual
outcome and every review flag. Embedded verification claims are never trusted.
The recomputed Species result retains its serialized false flags; Atlas's own
canonical-address review does not rewrite those declarations. Listed-byte
consistency and arithmetic establish no source authenticity, actual composition,
provider validity, Civ replay, external closure or population authority.

## Exact dates and isolation

The current seed and canonical selected body address must match the packet
before acceptance and again when displaying/seeking it. A card is current only
when `dateNs === effectiveNs`. At every other date it remains historical proposal
context; no previous state is held, interpolated or extrapolated. The guarded
seek action requires the same retained packet, seed/body and connected current
control. Existing timeline seeking rejects dates outside the active scenario
ceiling rather than silently substituting a clamped date.

These cards are self-contained and explicitly **not joined** to the independent
Civilization observation imports in the same panel. Body/year equality does not
prove shared source hashes. A future joined presentation must require exact
Species/envelope/entire-Civ source identities. The residual means unattributed by
that proposal, not unknown species or absence. Annual outcome remains
`not-modelled`. No continuity, authority, settlement placement or resident
allocation is introduced.

The work is local source only; runtime/browser/device verification and publishing
require their own evidence. No tests were requested for this implementation.


## Optional Civ scenario decision ledger

After loading composition packets, choose one complete
`civ-species-composition-adoption-ledger-1` JSON in the nested **Civ authored
scenario decision ledger** section. Its `civ-species-composition-adoption-1`
records are authored scenario annotations. The reader does not author decisions,
authenticate authors, find omitted records, merge ledgers, or change any
simulation, population, renderer, historical membership or continuity state.
The supplied ledger is the complete scope of its conflict/replacement claims.

Atlas owns `src/civ-species-adoption-import.ts`, with no sibling runtime import.
It independently checks closed record/proposal/observation/decision fields,
fixed false verification/effect fields, population meaning, exact clock and
source tick rules, provenance/binding declarations, explicit residual and BigInt
budget conservation. It reproduces Civ's canonical parsed JSON hashes: object
keys sort by UTF-16 lexical order, arrays retain order, strings use JSON escaping,
and safe integer numbers serialize as `String(number)`. Record SHA-256 excludes
only `recordSha256` itself. The observation conflict key hashes complete declared
Civ provenance, body, sample year, source tick, lineage and arc, excluding source
file hash/format. These hashes detect inconsistent content; they are not
signatures or proof of provenance/authorship.

The entire ordered choose/replace chain is replayed. Decision IDs must be unique.
A choose requires no current decision and `replaces: null`; replace must pin the
currently active decision ID and record hash for that exact conflict key. Stale,
cross-observation and absent replacements are rejected. Old records remain
inspectable in 20-record pages. Decision sequence order never means universe
chronology. Active means active only in this supplied ledger.

A record matches a reviewed packet only when its original proposal SHA-256 and
byte length equal the independently reviewed proposal bytes, its complete parsed
proposal equals that packet's proposal, and its full stored observation equals
the exact selected row/arc from the packet's original Civ source (including
source format/hash, provenance, interval, annual outcome and source tick).
Unavailable packets, other bodies and mismatched declarations stay unmatched.
Identical supplied packets can display the same annotation without creating
extra decisions. Replaced records can still show their own exact packet match.
The active card annotation retains its exact dated proposal context; it is
never carried to a different date or extrapolated to other observations.
The annotation displays the matched active `recordSha256`. This exposes the
exact adoption identity used by Atlas's annual species-anchor series, whose
`anchorId` must match that digest when selecting the corresponding composition
packet for an independent specimen preview. Opening the inspector from a
planet-local annual series also passes the anchor digest; a matching card is
highlighted only when the supplied active ledger and packet both match. No
representation or candidate is selected automatically. The hash is a content
identity, not an authenticated decision or a population/visual join.

All stored verification/effect flags remain false. Local exact-byte matches do
not authenticate the declared author, establish historical or biological truth,
replay Civ or accept a population provider. An unassigned residual remains
explicitly unattributed. No new species revision is selected automatically.

Ledger bytes are capped at 32 MiB, depth 64, 1,000,000 values, 10,000 records,
50,000 array entries, 65,536 UTF-16 units per string and 32 Mi UTF-16 units in
aggregate. UTF-8 errors,
duplicate keys, malformed Unicode, unsafe integers and negative zero are
rejected. Existing contract-specific limits also apply, including 1,024
assignments, 4,096-digit counts and 20,000 arc event IDs. No truncation occurs.

Ledger replacement clears its old decisions before reading; failure leaves no
old ledger. Packet replacement/clear also removes the ledger. Ledger clear,
seed/body changes, departure/navigation and newer async requests invalidate old
joins and pending attachment. State is memory-only. Load packets first, then
reload a ledger after any packet replacement.

## Optional illustrative specimen inspector

After reviewing composition packets, attach one Species biological ZIP in
**Illustrative specimen inspector**. The Atlas-owned
`species-biological-package.ts` reader imports no sibling editor code. It accepts
only the deterministic ZIP_STORED subset: exact local/central sizes and paths,
zero metadata, lexical order, CRC32, no compression, comments, ZIP64, descriptors,
overlap, extra data, unsafe paths or case/file-directory collisions. Limits are
128 MiB per archive, 512 entries, 4 MiB for `bundle.json`, and 1 MiB for the
required `review-receipt.json`. Original entry bytes remain in memory.

The SHA-256 of complete original `bundle.json` bytes must equal a retained
composition's `speciesBundle.sha256`. Parsed JSON equivalence or a receipt claim
cannot substitute for that exact byte pin. Atlas independently reuses its closed
Species declaration review, gathers every species/individual evidence artifact,
recipe artifact and GLB/sidecar/supplementary artifact, rejects conflicting
declarations, checks exact package closure, and recomputes every artifact's
declared byte length and SHA-256. The supplied receipt remains an untrusted author
note. Hashes establish supplied-byte consistency, not biological truth, exporter
validity, provenance authenticity or rights.

No representation is selected automatically. Choose an exact assignment and GLB
alternative, then press **Preview selected representation**. A species subject
must reference that exact assigned species revision. An individual subject must
reference an exact individual revision owned by that exact species revision;
its half-open biological interval must contain the packet's exact observation
nanosecond. Another individual revision or another date never substitutes.
Recipe references are unavailable. The card retains the proposal's dated context
when the selected timeline date differs; a specimen is never evidence of a
resident, population allocation, settlement, historical membership or physical
planet placement. The declared coordinate frame, exporter, credit references,
complete source inventory and license claims are inspectable and marked
declared/unverified, including unresolved license status.

`species-glb-preflight.ts` checks the exact GLB before an isolated
`species-specimen-preview.ts` loader sees it. The profile requires GLB 2, one
bounded JSON chunk and one embedded BIN chunk, one scene, embedded bufferViews,
bounded aligned accessors and a reachable tree of nodes. Input URI fields are
forbidden, including external, data and blob URLs. The dedicated LoadingManager
also rejects every resource URL. Only installed core `KHR_materials_unlit` and
`KHR_mesh_quantization` are allowed, with empty extension payloads; other required
or optional extensions are rejected. No decoder or fetch provider is configured.

The exported consumer profile identifier is
`atlas-species-static-textured-preview-1` (`SPECIMEN_STATIC_TEXTURED_PREVIEW_VERSION`,
also exported by the preflight module). Preflight returns this version with its
bounded image/texture manifest, and the inspector displays it. This consumer
profile is independent of Species representation revisions and package formats;
it is not an admission or provenance approval.

The texture subset accepts only BIN-bufferView images with an exact PNG or JPEG
MIME declaration. `species-glb-images.ts` checks image signatures and bounded
complete structure before native decoding: PNG requires CRC-valid chunks,
noninterlaced 8-bit RGB/RGBA, terminal IEND and only fixed-size sRGB/gAMA/cHRM/pHYs
metadata (including nonzero gAMA). JPEG requires a single 8-bit baseline frame
with at most ten sampling units per MCU and a sequential scan, bounded
quantization/Huffman tables and references, optional JFIF metadata, and terminal
EOI. Animated/progressive/multiscan images, palettes, compressed
metadata, ICC/Exif, other image formats and trailing payloads are rejected.
Encoded integrity checks are not a complete image codec or a rights review.

There are at most 16 images, 16 textures and 16 samplers. Images are at most
2,048 pixels per dimension; aggregate encoded images are at most 16 MiB.
Both decoded image pixels and texture-upload pixels (counting image reuse
across texture entries) are independently capped at eight million. Each image
has at most 4,096 structural chunks/segments. Only core base-color,
metallic/roughness, normal, occlusion and emissive texture slots are supported,
with validated core samplers, material factors and `TEXCOORD_0`. Extra UV sets,
texture transforms, unknown material fields, and one texture shared between
color and data slots are rejected. Unlit materials cannot silently ignore
declared lighting textures.

The inspector snapshots the exact GLB once, inspects that snapshot, then decodes
every declared image sequentially using `createImageBitmap` directly on checked
embedded slices. There is no object URL or resource-loader exception. Decoded
dimensions must equal inspected dimensions. An Atlas texture plugin supplies
the resulting tracked textures; the native loader image/texture path is denied
to avoid its error-to-null fallback. Any decode failure rejects the entire
preview, including a failed unused declared image; no untextured substitute is
displayed. Browsers without `createImageBitmap` reject textured previews. A
device texture-size limit below the inspected dimensions also rejects instead
of resizing. This enables compatible baked static CharacterCreator exports;
morph exports remain unsupported. Exact representation/subject selection,
original GLB hashes, provenance/license declarations and false admission claims
retain their existing meanings.

The profile still rejects morph/sparse accessors, cameras and non-triangle
primitives. Other caps include a
32 MiB GLB, 2 MiB JSON, 32 MiB aggregate copied bufferViews, 32 MiB decoded
accessor/interleaved spans, 32 MiB animation channel copies counting reuse,
512 nodes, 128 meshes,
512 primitives, 128 materials, 2,048 accessors/bufferViews, 128 joints per skin,
one million scene vertices and two million triangle elements including mesh
reuse. Tree depth is at most 32. Up to 16 bounded animation declarations may be
present, but there is no animation mixer or playback: the authored static pose
is shown with orbit controls. Declared coordinates are converted for the private
inspector and the camera fits the specimen; no planet renderer is involved.

One renderer is active at a time. Parsing is serialized; request IDs and connected
host checks prevent stale callbacks from mounting a preview. Dependency tracking
disposes successful geometry/material/skin/texture resources even if another
dependency fails, closes each decoded bitmap once (including unused images),
and retires late resources immediately. Detachment is observed during decode
and parse as well as after mounting. Replacement, clear, context
departure, inspector closure and detached DOM release the canvas, controls,
observers, GPU resources and private graphics context. Page hide clears retained
imports and pending work; a restored page refreshes the empty display. Nothing
is stored, uploaded, published or sent to another app.

The original texture-free source slice used installed TypeScript no-emit and
scoped whitespace review. The embedded-texture extension received static source
review only; no tests, typecheck, builds, simulations, browser/device checks,
generated assets, commits, sync, pushes or deployments were run for this slice.
Runtime visual fidelity remains unverified.
