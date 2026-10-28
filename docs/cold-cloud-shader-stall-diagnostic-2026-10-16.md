# Cold shader-stall diagnostic — 2026-10-16

## Identity and evidence

Base commit: `13b6937` (`creature-kit` 0.11.1). App runtime sources matched
that commit; the working tree contained the test-registry changes from this
work. The built distribution reports `dirty: true`, `builtAt:
2026-10-16T10:13:59.230Z`.

A first run of `tests/planet-warmup.browser.mjs` reproduced long synchronous
`getProgramInfoLog` calls. That script was given `dist` twice and reused one
browser process, so its second pass was cache-warmed, not an independent
baseline/candidate. Its summary also **failed** the Anitar population-parity
check (12 vs 20 captured IDs). Treat that run as diagnostic only.

For isolation, added and ran
`tests/planet-warmup-isolation.browser.mjs`. It used the same Anitar body and
pose in a fresh Chromium process for each condition, with
`--disable-gpu-shader-disk-cache`. The cloud-disabled switch is applied as
`window.__atlas` is defined, before `boot()` and the first planet render. The
fixture comes from `tests/fixtures/planet-composer-migration-scenarios.json`
(SHA-256 `202f1eb3358c6523b75bc4b5a65ffd9faa8cc9fa8deab6a96f5ff38696a543fd`).

## Finding: clouds contribute, but are not the only source

Largest synchronous `getProgramInfoLog` calls by phase:

| Cloud scene capture | Pre-descent | Shadow entry | Cold habitat | Warm habitat |
|---|---:|---:|---:|---:|
| Enabled | 3,498 ms | 3,353 ms | 1,073 ms | none >20 ms |
| Suppressed before boot | 68 ms | 5,661 ms | 1,024 ms | none >20 ms |

With clouds enabled, captured call stacks place 6/8 slow calls in pre-descent,
5/5 at shadow entry, and 6/10 in cold habitat under the
`volumetric-clouds` render path. With clouds suppressed from boot, no slow call
stack entered that path. **However**, the separate main renderer still had a
5,661 ms `getProgramInfoLog` call at shadow entry and a 1,024 ms call at cold
habitat. Cloud capture is therefore a confirmed contributor, not a complete
explanation or a fix by itself. There were no browser/page errors; shader-error
checking remained enabled.

This points to a first candidate for a follow-up: warm the cloud-capture
program families before the transition, while separately identifying the
remaining main-renderer/shadow-entry variant. Do not disable shader diagnostics
or assume that the existing shadow-only `ShadowProgramWarmup` covers cloud
capture variants. No production warm-up change was made in this diagnostic.

## Limits and next gate

This is a single-world desktop diagnostic. Long waits varied between fresh
browser processes; disabling the cloud path did not reliably remove stalls.
The remaining main-renderer call is not yet attributed to a specific material
or program family. It is not a frame-rate acceptance, a before/after savings
claim, or physical Quest evidence. Before implementing prewarming, identify
the remaining program family and rerun a matched cloud-on/off comparison with
program-family counts and stable population readiness.

Raw evidence is ignored local output:

- Initial instrumented route: `test-results/planet-warmup-current-head-2026-10-16/`
- Fresh-process cloud control: `test-results/planet-warmup-isolation-stacks-2026-10-16/report.json`
  (SHA-256 `1c50df0b5d4359e2547d0e4c964f77da8eb6a8144dcfb43bebc420481e036285`)
