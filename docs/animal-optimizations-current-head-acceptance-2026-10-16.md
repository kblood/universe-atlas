# Animal Composer ordinary-world acceptance — 2026-10-16

## Scope and identity

This receipt exercises the current ordinary-world Composer path after the
`creature-kit` 0.11.1 update. Base repository commit: `13b6937`
(`Update to creature-kit 0.11.1 distinct running cycles`). At execution, the
only local source-control changes were test registration and its completeness
test; application runtime sources were unchanged from that commit.

The receipt is a functional desktop-browser acceptance, not a Quest or
release/deployment claim. The browser route is
`tests/animal-optimizations-world.browser.mjs` with its default two preserved
world scenarios, built `dist/`, Playwright Chromium 149, and the configured
ANGLE D3D11 launch flags.

## Gates run

- `npm ci --no-audit --no-fund` — dependencies installed from the lockfile.
- `npm run build` — TypeScript and Vite build passed. Vite emitted its existing
  warning about minified chunks above 800 kB.
- `npm run test:affected -- --base origin/main` — 7 selected test files,
  **18 passed, 0 failed**. This included the six newly registered Composer
  LOD/temporal/flight regression files and test-registry guard.
- `node tests/animal-optimizations-world.browser.mjs` — **2 worlds passed**;
  report `ok: true`, no browser/page errors.

## Browser observations

Evidence directory (ignored local artifacts):
`test-results/animal-optimizations-world/2026-10-16T10-15-00-043Z/`.
The report and two screenshots are `report.json`, `world-0.png`, and
`world-1.png`.

| Scenario | Visible animals, paused → animated | Exact near poses, paused → animated | Max near-pose error | Composer owned bytes, max observed / 80 MiB cap |
|---|---:|---:|---:|---:|
| `G001/C2456,274,-369/0/planet/1` | 29 → 44 | 6 → 11 | 0 | 37,017,558 / 83,886,080 |
| `G001/C-715,-331,-495/0/planet/1` | 33 → 37 | 1 → 4 | 0 | 44,256,030 / 83,886,080 |

Both ordinary Finder visits found habitat and produced camera-visible animals
while airborne. Both scenarios reported zero pose failures and temporal
samples/frames. Across both visits, **97 workers were created and all 97
terminated**. On leaving each planet, the Composer reported zero owned bytes,
actors, entries, ready items, running task, or attached render group. Canonical
IDs/genomes remained stable during the animated interval.

## Limits and next evidence

This passes the existing two-world functional route and exercises real
rendered views. It does not test a single A→B→A return sequence, claim sustained
frame-time performance, or establish physical Quest/headset behavior. The
report, progress file, and screenshots are local ignored output; preserve them
before cleanup if this receipt is needed for an external review.
