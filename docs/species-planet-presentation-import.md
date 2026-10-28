# Authored exact-sample Species presentation

## Atlas placement coordinates

The placement controls use the same body-fixed convention as Atlas's annual
event and lineage presentation mappings. Longitude 0° at the equator points
along +X, longitude +90° along +Z, and latitude +90° toward +Y. Heading 0°
points east along the local tangent; positive heading turns from east toward
north. Offset is an outward radial distance from the procedural reference
sphere, not a terrain height. These authored coordinates do not establish
surface contact or planetary occurrence.

After reviewing a Species association ZIP in the selected planet/moon's
**Formation & life** panel, open **Authored exact-sample presentation**. Choose
the Species-owned `species-planet-presentation-handoff-1` ZIP and press
**Review presentation attachment**. It contains the original
`species-planet-presentation-proposal-1` sidecar, the exact original projection
whose bytes the sidecar pins, and the complete Species biological ZIP. Atlas
validates this transport wrapper, then runs the same independent review of all
three originals. The manifest and ZIP receipt do not establish authenticity or
replace Atlas source and artifact review.

The Atlas-owned reader imports no sibling Species or Civ runtime modules.
It attaches to one retained, independently reviewed association packet. It
compares the complete embedded association against both that packet's proposal
and original proposal JSON, and the complete supplied projection against the
packet's source-derived projection. Object key order is irrelevant; all values,
fields and array order must agree. Atlas also repeats the projection's contextual
review from the packet's original Species, envelope and entire Civ document.

All four sidecar source pins are checked against actual original bytes: the
supplied projection and the association packet's three retained sources. Both
SHA-256 and byte length must agree. Source digest pins must also agree with the
exact association. The original sidecar and projection bytes are retained and
the sidecar's own original-byte hash is displayed. Reformatting a pinned source
does not qualify, even if parsed JSON would be equivalent.

The existing `readBiologicalPackage` boundary reviews the biological ZIP's full
declared artifact closure and recomputes every artifact length and SHA-256.
Its original `bundle.json` must match the association Species digest **and equal
the exact original Species bundle bytes**. The package's review receipt stays
an untrusted author note. See the [biological package and GLB preview
limits](species-composition-import.md#optional-illustrative-specimen-inspector).
This reuse does not attach the presentation to any composition packet.

## Exact representation and sample semantics

The sidecar explicitly selects one existing representation ID/revision. Atlas
resolves it from the association's exact closed bundle and compares the complete
subject. Species subjects must reference the exact association species revision.
Individual subjects must resolve the exact individual revision, whose species
reference must equal that exact association species revision. Shared IDs,
lineages, names, newer revisions and appended representations cannot substitute.

An individual is an illustrative subject. Its declared applicability is shown
as context; this workflow does not require the individual to have lived at the
sample and does not assert that it did. This follows presentation sidecar
semantics; composition specimen candidate applicability remains separate.

The authored `sampleNs` must equal one supplied association projection point.
It supplies no new evidence for a `not-inspected`, `no-active-arc-observed` or
unselected-arc sample. At that exact BigInt nanosecond, **Preview the authored
representation** can show its GLB through the existing isolated static specimen
inspector. It uses the same preflight, denied resource URLs, bounded embedded
PNG/baseline JPEG and core-material subset, serialized parsing and disposal
behavior under `atlas-species-static-textured-preview-1`. Image decoding uses inspected embedded bytes directly, without URL
exceptions; failure rejects the complete preview. Extra UV sets, texture
transforms, morph exports and unsupported image/material features remain
rejected. The [specimen profile](species-composition-import.md#optional-illustrative-specimen-inspector)
documents exact limits. No animation is run.
Closing the inspector or an ancestor panel releases the preview; reopening
can resume an explicitly requested preview at the same exact instant.

At every other instant, including another supplied point, open gaps and dates
outside the association interval, there is no active preview. The attachment
remains inspectable and offers **Seek the authored exact sample**. Seeks recheck
the current association, connected control and active Atlas ceiling; a sample
beyond that ceiling remains inspectable without selecting a substitute date.
Moving away retires the preview request, so returning requires an explicit
preview action. There is no holding, interpolation or extrapolation.

Recipe references remain inspectable declarations, with no preview, backend
invocation or execution. GLB exporter/coordinate/credit declarations and all
source/license inventory claims remain inspectable, with asset declarations
paginated at sixteen per page. Rights, provenance authenticity and inventory
completeness remain unverified. Planetary occurrence, whether an individual
lived at that date, species membership, population allocation and continuity
remain unknown or unclaimed. Civ totals retain their original Civ arc meaning.
No resident, surface placement, simulation, population provider or registry entry
is created. Every fixed sidecar interpretation and false verification flag is
required unchanged, including `atlasAdmissionVerified: false`.

## Atlas-owned planet display mapping

The Species handoff remains location-free. Atlas now defines the separate
`atlas-species-planet-presentation-mapping-1` contract in
[`schemas/atlas-species-planet-presentation-mapping-1.schema.json`](../schemas/atlas-species-planet-presentation-mapping-1.schema.json).
It pins the original presentation bytes, exact representation revision and GLB
path/hash/length, plus the exact seed, body and sample. Its anchor is an explicit
unit body-fixed direction, a complete orthonormal right-handed basis with +Y
aligned to that direction, and a nonnegative metre offset from the procedural
reference sphere. Validation rejects malformed axes instead of normalizing
them. The GLB origin remains authoritative.

The Atlas-side structural and correspondence reviewer is
`src/species-planet-presentation-mapping.ts`. At the exact sample, the
presentation panel accepts an explicit latitude, longitude, heading and
reference-sphere offset, authors this mapping and rebinds it to the retained
reviewed packet. Longitude defines the meridian at the poles. The Show action
also reopens and hashes the biological package and selected GLB before loading.
**Download mapping JSON** exports the Atlas-owned placement sidecar. A saved
mapping can be selected and independently reviewed against the current
association, original presentation, GLB and exact sample; **Show reviewed
mapping** remains a separate action. No placement is saved automatically or
restored after page navigation.
The model is mounted below the current `PlanetRenderer` body frame and shares
the existing single 16 MiB scene reservation with Settlement and Building
illustrations. **Focus planet display** uses the mounted model bounds and the
existing preview camera; it pauses Atlas time until focus is released. The
independent **Preview** action remains an isolated specimen inspector.

Show creates only a temporary Atlas illustration. It does not infer a location
from Civ cohort markers, query terrain, snap to a surface, or claim population,
residence, occurrence, suitability, rights, simulation or Atlas admission. Hide,
leaving the exact sample, closing the association/presentation details, changing
body, hiding the page or leaving the active body scene retires the Show token;
return requires another explicit Show. The scene route and UI are implemented,
but their visual/runtime behavior has not yet had browser/device review.

## Bounds and lifecycle

The outer handoff ZIP is capped at 162 MiB/four lexical entries; its closed
manifest is capped at 16 KiB. Atlas accepts the deterministic ZIP_STORED form
with CRC checking and no prefixes, gaps, compression, descriptors, metadata
extras or trailing data. The sidecar cap is 1 MiB, with depth 64 and 200,000
JSON values. The original projection cap is 32 MiB, depth 64 and 500,000 values.
Both reuse the association strict UTF-8, duplicate-key, numeric, array and string
budgets. The biological ZIP retains its existing 128 MiB/512-entry limits and
1 MiB receipt cap. Original association source
caps remain 4 MiB Species, 1 MiB envelope and 16 MiB entire Civ document; their
combined parsed source context retains the existing 500,000-value budget.
No accepted input is truncated. The association's exact five-entry 55 MiB ZIP
contract, optional evolution workflow, composition workflow and Civ registry
capacity are unchanged.

Changing the handoff file immediately retires the accepted attachment and
preview. Review replacement also retires state before reading; failure leaves
no earlier accepted attachment. Clear, parent association replacement/clear, body/seed
change, pagehide and detached panel reset state. Async request IDs, retained
packet identity and current connected context prevent stale completions or old
controls from restoring retired state. State stays in memory; no storage,
uploads, downloads of dependencies or publishing occurs.

This source slice used installed TypeScript no-emit and scoped source/whitespace
checks only. No tests, build, browser/device checks, generated assets, publishing,
commits, deployment, push or sync were run. Runtime visual fidelity remains
unverified.

The subsequent embedded-texture preview extension received static source review
only; no typecheck, tests, builds, browser/device checks or assets were run for
that extension. It changes the shared inspector's accepted display subset,
without changing exact source pins, representation selection, sample guards,
provenance declarations or any false admission/verification claim.
