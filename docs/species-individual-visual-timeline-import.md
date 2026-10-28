# Species individual visual timeline import

Atlas has an independent consumer for Species Lab's
[`species-individual-visual-timeline-1`](../../species-lab/docs/individual-visual-timeline.md)
proposal in `src/species-individual-visual-timeline-import.ts`. It does not
import or execute the Species Lab package. The consumer reopens the original
timeline JSON and complete biological ZIP, then resolves the selected
representation against the exact bundle inside that ZIP.

`reviewAtlasIndividualVisualTimeline` requires the exact species and named
individual revisions, the expected original `bundle.json` SHA-256 and an exact
Big Bang nanosecond sample. Atlas independently checks the closed timeline,
ordered non-overlapping intervals, exact source pin, individual identity,
segment containment and every representation subject. `readBiologicalPackage`
checks the full declared artifact closure and original artifact bytes. The
timeline is capped at 1 MiB and the retained biological ZIP input at 32 MiB.
No bytes are truncated.

At the supplied sample, the result is one of:

- `selected-glb`: one exact segment resolves to a closed-package GLB candidate.
- `selected-recipe-reference`: a segment resolves to non-executable recipe data;
  no GLB candidate is returned.
- `unassigned-gap`: the individual is in interval but no authored segment covers
  the exact sample.
- `individual-inactive`: the exact sample is outside the individual interval.

Atlas does not choose a nearest segment, hold a previous representation,
interpolate geometry or update persistent state. This is a read-side contract;
it does not itself add the timeline to the annual named-individual editor or
mount its candidate in the planet scene. Rights, biological-stage truth, growth,
residence, population and simulation remain unverified or unchanged. An
optional `current` callback retires asynchronous work when the caller's source
or sample context changes.
