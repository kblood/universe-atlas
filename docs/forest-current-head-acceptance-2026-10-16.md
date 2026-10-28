# Current-HEAD forest visual check — 2026-10-16

## Result

A desktop visual smoke passed on base commit `13b6937`, using the normal
`trees=1` packaged path. It confirmed that near, middle and far forest
representations are present at one site and that both packaged families' far
atlases are adopted. This is **not** final asset/publication acceptance: the
captures are discrete views, not a continuous threshold sweep, and no Quest/XR
review was performed.

The current visual review is mixed-positive. At ground level the branching
crowns and spire pines are legible, with trunks, ground cover and a continuous
forest behind them. The aerial captures show forest coverage at 50, 160 and
500 m without a large empty band. The trees still read somewhat narrow and
regular from above, and the ground view has strong dark shadow bands and
prominent low plants. Keep the earlier note that a thin Pine can read as a
column; this run does not close that design issue.

## Run and diagnostics

- Script: `tests/forest-current-head-visual.browser.mjs`
- Raw report: `test-results/forest-current-head-visual-run2-2026-10-16/report.json`
  (SHA-256 `6094c694db15ce96ab124932b7457174a6d859e19ee4b75fe2244c239e499a3d`)
- World: `G001/C2128,0,1/0/planet/1`, seed `LETHRA-001`, viewport 1440×1000.
- Renderer: NVIDIA GeForce RTX 3080 Ti / ANGLE D3D11.
- Result: `ok: true`, no page or console errors; terrain pending count was 0
  and `surfaceReady` true in every captured view.
- Forest asset source manifest SHA-256:
  `21925ae3e5d5a38aefdde2df0901c1325ed80aae18640254eb62ba39e23545da`.
  The manifest and source bytes are checked by
  `tests/forest-asset-package.test.mjs`.

| View | Clearance | Visible forest | Near | Detailed LOD0/LOD1 | Family submissions (LOD0/LOD1) |
|---|---:|---:|---:|---:|---|
| Approach | 78.4 m | 1,252 | 23 | 23 / 1,229 | branching 0/178; spire 3/271 |
| Ground | 1.6 m | 1,271 | 76 | 76 / 1,195 | branching 8/173; spire 14/265 |
| 50 m | 54.3 m | 1,260 | 53 | 53 / 1,207 | branching 0/171; spire 1/264 |
| 160 m | 165.9 m | 1,050 | 0 | 0 / 1,050 | branching 0/70; spire 0/127 |
| 500 m | 499.8 m | 543 | 0 | 0 / 543 | branching 0/0; spire 0/0 |

At 500 m the detailed family batches submit no instances, while the captured
view visibly contains the distant canopy; at 160 m LOD1 and far canopy coexist.
Both `branching` and `spire` atlases report `ready`, with 81 views and 8 members
per family. This confirms representation availability, not a pixel-matched
handoff: the run did not sweep the 110 m and 550 m boundaries or measure
coverage/brightness deltas.

## Review images

- [Ground, 1.6 m](../test-results/forest-current-head-visual-run2-2026-10-16/ground.png)
- [50 m](../test-results/forest-current-head-visual-run2-2026-10-16/alt-50m.png)
- [160 m](../test-results/forest-current-head-visual-run2-2026-10-16/alt-160m.png)
- [500 m](../test-results/forest-current-head-visual-run2-2026-10-16/alt-500m.png)
- [Approach, 78 m](../test-results/forest-current-head-visual-run2-2026-10-16/approach.png)

## Limits and follow-up

The existing `tree-families-visual.browser.mjs` found a forest pose but its
saved `?walk=` reload timed out while `contactReadiness` remained
`missing-leaf`; that cold bookmark path was not part of this successful
same-page UI landing/launch run. Investigate it separately before relying on
saved-pose near/far comparisons.

The package test records family model licenses as `NOASSERTION`. Visual
acceptance does not resolve asset rights, so do not treat this as permission to
publish or redistribute the family GLBs. Finish source/license review, then run
a matched continuous near/far image comparison and a physical target-device
review before calling the forest accepted for release.
