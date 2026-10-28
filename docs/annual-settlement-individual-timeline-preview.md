# Annual named-individual preview with a Species visual timeline

Atlas can optionally bind a `species-individual-visual-timeline-1` source to
the existing `atlas-settlement-individual-preview-2` annual named-individual
preview. The timeline is an additional original input; it does not replace the
arrangement-2, preview sidecar, biological ZIP, Building source or occupant
source.

## Fresh binding at the annual sample

The annual preview reader first reopens the exact plan, annual cohort and named
membership originals, arrangement-2, selected individual-source biological ZIP,
Building definition, occupant source package and preview sidecar. The timeline
reader then independently reopens the timeline JSON and same biological ZIP.
The complete declared artifact closure and original `bundle.json` digest must
match the timeline and membership pins.

The timeline's exact species and named individual revisions must match the
selected assignment. Atlas uses the preview sidecar's exact Big Bang nanosecond
sample. The timeline segment at that half-open instant must select a GLB, and
its representation ID/revision must equal the explicit representation already
selected in the preview sidecar. Only then can the ordinary explicit Show flow
present that same GLB in the body-fixed scene. The timeline does not alter the
preview pose or infer a different model.

`selected-recipe-reference`, `unassigned-gap` and `individual-inactive` are
non-displayable outcomes. Atlas does not hold the previous model, choose a
nearest interval, interpolate, or fall back to another representation. Without
an attached timeline, the existing preview-2 workflow remains unchanged.

The timeline JSON is capped at 1 MiB. Its original bytes are retained separately
under the unchanged shared 32 MiB source budget and can be downloaded or
removed. Replacing it retires the prepared/reviewed presentation and hides the
scene; fresh review and explicit Show are required. Timeline-bound reviews are
single-person only; staged-group controls remain unavailable while a timeline
source is attached.

The scene review carries a compact `atlas-annual-individual-timeline-review-1`
summary with the timeline digest/length, exact sample, selected segment and
representation. It does not embed or rewrite the Species sidecar. Rights,
biological-stage truth, aging, growth, residence, population, actor simulation,
physical placement and species-specific demographic effects remain unverified
or unchanged.

Implementation source: `src/atlas-settlement-annual-individual-timeline-preview.ts`
and the optional timeline input in
`src/atlas-settlement-annual-individual-preview-panel.ts`. Browser/runtime and
device behavior remain unverified.
