# Atlas authored Building comparison context v1

`atlas-settlement-plan-occupant-assessment-context-1` is a separate Atlas consumer
of an existing Building Lab `building-occupant-assessment-1`. It displays a freshly
recomputed authored comparison alongside one explicitly selected current plan
instance, one actually assigned Species profile pin and one explicit Building
space. It does not modify `settlement-plan-1`, add `assessmentContext` references,
or change plan review, its independent Building/Species `not-reviewed` flags,
allocation counts, residual declarations, mapping or symbol Show intent.

The operating case has **no Atlas time pin**. This is authored static context
only; it does not establish conditions at the Atlas sample. A matching existing
plan reference does not supply that missing temporal meaning.

## Local workflow

Use the existing current Civ/binding and plan workflow. Explicitly select an
instance and an assigned profile. Supply the complete original Building JSON and
Species direct-source ZIP. The separate selected-source inspection can show the
Building spaces and exact source pins. Enter one explicit space ID; no space is
defaulted or inferred from geometry, the case or the saved assessment.

Attach the original operating case JSON and original saved Building assessment
JSON, then choose **Recompute and reopen supplied Building comparison**. File
attachment alone establishes no accepted comparison. All four whole originals
remain separately downloadable, including after a comparison is retired or
rejected. Detach comparison removes the case and saved assessment; detach selected
sources removes all four inputs and both derived results.

The panel shows the exact selected identities, source pins, context relation,
authored envelope/conditions/alignment/orientation and every comparison row with
its requirement, operating declaration, status, reason and explanation. It shows
the complete recomputed assessment, with all original false flags, separately
from Civ allocation counts. There is no aggregate pass count or overall verdict.

## Independent derivation and exact reopening

`src/atlas-settlement-plan-occupant-assessment.ts` imports Atlas modules only. Its
entry point is:

```ts
reviewAtlasSettlementPlanOccupantAssessment({
  planBytes, planContext, instanceId, profilePinId,
  buildingBytes, speciesSourceZipBytes,
  spaceId, operatingCaseBytes, assessmentBytes, isCurrent
})
```

It snapshots supplementary originals before awaiting and calls the existing
[fresh selected-source inspection](settlement-plan-occupant-context.md). That
boundary reopens original current plan/binding/Civ sources, complete Building
declarations and exact Species ZIP JSON/direct-source bytes and receipt. The
selected instance must contain the exact assigned profile/species row and match
its chosen alternative capacity scenario. The current Civ cohort Species bundle
pin must agree. A saved inspection cannot substitute for any of these inputs.

The closed `building-occupant-operating-case-1` shape is checked independently.
It requires the original Building ID/revision/SHA-256/length, original ZIP
SHA-256/length, selected profile pin ID and explicit existing space to agree.
Every declared leaf's unique evidence references must exist in the Building
root provenance table. Evidence existence establishes neither truth nor resolved
pointers. Authored applicability, conditions and orientation assertions remain
assertions. No measurements are derived from space bounds, portals or symbols.

The adapter derives the entire Building assessment: version/policy/scope,
Building/ZIP/profile/artifact pins, exact case hash/length, space declarations,
authored alignment, all comparison rows, unknown coverage and all false claims.
Every field of the supplied saved assessment must equal this fresh computation;
altered flags, conclusions, explanations, extra rows or omitted fields reject it.
Object key order and harmless JSON whitespace may differ. The untouched saved
assessment byte stream is retained, and its exact hash/length is used for plan
reference matching. Reformatting that file can therefore preserve semantic
reopening while preventing an old exact-byte reference from matching.

Only an **existing** plan `assessmentContext` row whose instance, profile pin,
assessment version/hash/length and full Building ID/revision/hash/length all
match is reported as `exact-existing-plan-context-reference`. Otherwise the
supplied comparison is `separate-unattached-context`, even if other reference
fields resemble it. No relation upgrades its scope or attaches anything to the
plan. The matching reference rows are included unchanged in the context result.

## Per-requirement semantics

| Status | Meaning within this authored boundary |
| --- | --- |
| `satisfied` | Available clearance is at least the corresponding Species minimum, or the entire operating interval is contained within the acceptable Species interval, including equal endpoints. |
| `violated` | Available clearance is below the minimum, or any of the operating interval lies outside the acceptable interval. Partial overlap is a violation. |
| `unknown` | Conditions alignment, needed orientation, requirement or operating declaration is unknown/missing; unlisted gas and locomotion-mode coverage also remain unknown. |
| `not-assessed` | Locomotion, routes, capacity, whole-building suitability and population remain outside this stationary-space comparison. |

Unknown conditions alignment takes precedence for all in-scope numeric rows.
Unknown orientation takes precedence for clearance rows; aligned environment
rows can still be compared. Every listed Species gas gets its own row. A missing
operating gas remains unknown, never zero or irrelevant. Explicit zero clearance
is a declared value. Units are exactly metres, Pa, K and m/s2 as required by each
leaf; no conversion, tolerance, rotation or point-value synthesis occurs. Gas
interactions, pressure consistency and chemical safety are outside scope.

## Versioned Atlas result

The result contains `inspection` (the separate fresh Atlas selected-source
report) and `comparison` with these v1 fields:

- `version:'atlas-settlement-plan-occupant-assessment-context-1'`,
  `status:'authored-static-comparison-recomputed'`, `admission:'not-integrated'`,
  `scope:'one-explicit-instance-assigned-profile-space-and-supplied-originals'`;
- exact `plan` and `binding` byte pins; explicit `instanceId`, `profilePinId`,
  `spaceId`; `assessmentSource:{sha256,byteLength}` and
  `operatingCaseSource:{id,revision,sha256,byteLength}`;
- `temporalMeaning:'authored-static-context-only-no-atlas-time-pin'` and
  `conditionsAtAtlasSampleEstablished:false`;
- `relation` using one of the two values above and `matchingPlanReferences`;
- `assessment`, the entire freshly recomputed Building v1 assessment;
- `constructionEstablished:false`, `historicalResidenceEstablished:false`,
  `physicalPlacementVerified:false`, `simulationStateChanged:false`.

No overall habitability/pass, safety, geometry, physiology, rights, capacity,
residents, construction, placement or simulation claim is established. This
consumer is one bounded Species pipeline increment, not pipeline completion or
runtime admission. Building/Species transitive artifact closure, evidence truth,
rights and source authenticity remain unresolved.

## Retention, retirement and bounds

Original case and saved assessment limits are 1 MiB and 4 MiB. The existing
Building 4 MiB/ZIP 72 MiB reader limits remain unchanged. All whole originals
are owned by the existing plan attachment on the observation registry entry;
`retainedPlanBytes` charges Building, ZIP, case and assessment once each, together
with plan/mapping bytes. The shared registry remains 32 imports and **32 MiB** of
total original source bytes. Complete file sizes are checked before reads and
again before atomic replacement. Reopening creates no second original store,
overflow allowance, partial file or duplicate charge.

The Atlas original-byte codec rejects malformed UTF-8/Unicode, duplicate decoded
keys, negative zero, unsafe numbers, nonzero underflow, excessive nesting (64)
and value count (200,000). Case magnitudes are bounded to 0..10^12. Saved
assessments and new Building-shaped results must fit the 4 MiB original decoder;
compact Atlas comparison contexts are bounded to 8 MiB.

Instance/profile/space/source/case/assessment changes retire comparison output
and its derived download. Rejected replacements or computations cannot retain a
previous accepted comparison. Current context/owner/binding/allocation changes
retire both inspection and comparison through the existing registry lifecycle.
Originals remain available until detached. Async generations guard selection,
all source-owner identities, current context and attachment identity after waits
and immediately before atomic publication; stale completions are discarded.
Supplementary case/assessment changes preserve independent source inspection;
selected-source work preserves plan review and symbol intent.

Static code/document review only. No tests, builds, typechecks, schema validation,
browser/device checks, Git operations, asset generation, deployment, publishing
or sync were run. Runtime behavior remains unverified.
