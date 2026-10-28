# Raw Species GLB structural preflight report

Open `species-glb-preflight.html` through the local Atlas development server,
choose a raw GLB, and press **Inspect GLB**. The standalone page is a Vite build
entry and uses Atlas's existing `preflightSpecimenGlb()` implementation. It does
not copy the consumer's profile rules into Species Lab or import sibling lab
runtime modules. This source slice has not been built, browser checked or
deployed.

The page checks the `File.size` limit before reading. Inputs above
`SPECIMEN_GLB_LIMITS.bytes` (32 MiB) are not read or hashed and produce no report.
For a bounded input it reads exact bytes, checks the observed byte length, and
copies the bytes into a private snapshot before asynchronous SHA-256 and
structural preflight. Both a structural pass and a structural rejection produce
a report pinned to that snapshot's exact byte length and lowercase SHA-256.
The result has no timestamp, filename, source path or random identifier.
Rejection diagnostics are limited to 4,096 characters, with a final ellipsis
when truncated; the GLB itself is never truncated or rewritten.

**Download unsigned report JSON** downloads
`atlas-species-glb-preflight-<sha256>.json`. The closed
[JSON schema](../schemas/atlas-species-glb-preflight-report-1.schema.json)
specifies `format: "atlas.species-glb-preflight-report"`, integer `version: 1`,
the `glb` byte pin, the `profile` result and six fixed claims. The profile
version is `atlas-species-static-textured-preview-1`. A passed result has null
`rejection` and the nine declared metrics; a rejected result has a nonempty
`rejection` and null `metrics`. No other fields are emitted.

This is an unsigned, editable local diagnostic. A matching digest establishes
which bytes the report describes; it cannot establish that Atlas generated the
report or ran the claimed check. A receiving tool must compare both pin fields
against its currently retained raw GLB bytes before showing the report, keep it
separate from authenticated consumer acceptance, and retire it when the GLB
changes. Atlas's actual package/preview boundaries still run their own checks.
No report imports or package authority are added to those boundaries here.

The preflight inspects embedded PNG/baseline JPEG structures and bounded glTF
metadata. It does not decode images, create a renderer, evaluate coordinates,
review a biological package, authenticate licenses or provenance, run individual
previews, or evaluate a selected settlement group's budget. Accordingly the
report keeps `packageAdmission`, `standaloneImageDecoding`,
`individualPreviewRuntime`, `settlementGroupBudget`, and `coordinates` fixed
to `not-evaluated`; `provenanceAndLicenses` stays `not-authenticated`.

`estimatedPreviewBytes` is diagnostic. The 16 MiB selected settlement-group
budget is enforced separately and is not a universal specimen structural
preflight limit. See the [specimen consumer profile](species-composition-import.md#optional-illustrative-specimen-inspector)
for the actual structural limits. A structural pass does not prove image
decoding, render success, deformation quality, animation or device acceptance.

The page retains no persistent storage and sends no file or report to a server.
Changing the selection, clearing, or hiding the page retires the result and any
pending result callback. Reads, snapshots, hashes and structural preflight run
through one promise queue. Retired queued requests are skipped before reading;
an in-flight request may finish, and the next request waits for its complete
task before allocating another read. Download URLs are revoked after use and on retirement.
A restored page starts empty. Source review only: no tests, typecheck, build,
browser/device checks, assets, publication or deployment were performed for
this slice.
