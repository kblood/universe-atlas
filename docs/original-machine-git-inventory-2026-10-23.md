# Original-machine Git inventory · 2026-10-23

## Scope and method

At the owner's request, AICC agent `c0385eaa-2974-4dd2-a09d-1bb1e49007d2`
ran a read-only Git inventory on `DESKTOP-N09QOSU`, from `C:\LLM\IWSDK`.
The coordinator observed the command sequence and the terminal's
`AICC-READONLY-INVENTORY-COMPLETE` marker. The retained coordinator rollout
`C:\Users\Caldor\.codex\sessions\2026\10\23\rollout-2026-10-23T06-08-34-01a166f2-3eb1-7130-a4f7-4ba2b0bbc28f.jsonl`
records selection of AICC source `src-192-168-50-131-5200`, the request to this
exact session ID, and a subsequent terminal read from that same session. The
captured terminal printed `COMPUTER=DESKTOP-N09QOSU` and `PWD=C:\LLM\IWSDK`,
then showed Civilization at `350d327` with `shallow=false`, clean status and
the inventory completion marker. This establishes historical source
provenance for this report; it is not a live inventory today. The inventory did not fetch, contact
remotes, change files or refs, copy file contents, or inspect ignored assets.
Configured remote names and sanitized URLs were read locally; no remote was
queried.

The six roots each have an independent Git common directory. All 78 registered
worktrees are non-shallow, with no locked or prunable entries. The original
Civilization worktree container has no `.git` markers or archive files. The
Creature Kit and Atlas containers' discovered `.git` markers all resolve to
their respective common directories; no additional independent Git root was
found there.

## Repository roots

| Original-machine checkout | HEAD / branch | Registered worktrees | Status |
|---|---|---:|---|
| `C:\LLM\IWSDK` | `2e6384db8a18ff160efd5020b13941c31e3e35ca` / `main` | 1 | 7 untracked files |
| `C:\LLM\IWSDK\civilization-lab` | `350d327360664777fe8682571248a74f14ac1a7f` / `main` | 1 | Clean |
| `C:\LLM\IWSDK\creature-kit` | `d4af13091a8f5aba2c6178680116b76c145c315b` / `main` | 24 | All clean |
| `C:\LLM\IWSDK\tree-kit` | `574bcd98502ad1e2ef3c3eb48f916d023dfcef18` / `main` | 1 | Clean |
| `C:\LLM\IWSDK\flora-kit` | `c0bbf304537a831da0a3a01af6385c7586f7da89` / `main` | 1 | Clean |
| `C:\LLM\IWSDK\universe-atlas` | `710e834cfb118b8a8ee028b0eece5a66d4c2d865` / `feat/runtime-kit-gate0-and-kit-roadmap` | 50 | Main checkout and 3 linked checkouts dirty |

The configured local remotes show separate GitHub repositories for Civilization,
Creature, Tree, Flora and Atlas. Creature Kit and Atlas also have a LAN remote.
These are local configuration only; current remote state was not checked.

## Civilization history is preserved on the original machine

The original Civilization checkout is clean, full-history, has no linked
worktrees or stashes, and `git fsck --full --no-reflogs --unreachable` returned
no unreachable objects. All eleven commits below exist there and are contained
by both `refs/heads/main` and `refs/remotes/origin/main`, whose tip is
`350d327360664777fe8682571248a74f14ac1a7f`:

```text
660f3d9b149434977b10d2e5eef7b1681f56d34b
787deec0d6dd1bd733ba324336447fc668db09dc
efeeb37a944589fdf6727d895a56a5eebbdf752e
2fcc5898131f6d779ebf22855fe43985315b8764
16fb3700bdf803abcdfb36211acd561d9a4ff96f
f034d7b3ddd8123d606433b6a875da2cdcb74461
e6b2fd67e57c59fc71744ada20114969329c895f
3dbbb4ee3153309b4849c0caefc45d23c234617d
e735dbd08740dadc4f1fa5a4e53709f5c5b19683
99527f443e660ef0e9920be3aa71d87a9b09853e
40c8bd2e0e2cf06f4ff5228a75d76f7be9375a59
```

All eleven commits are absent from the current machine's shallow Civilization
clone. The original `civilization-lab-wt` container contains no linked Civ
checkout. Therefore the original-machine evidence shows missing *history* in
the current clone, not uncommitted Civilization work on the original machine.
The current machine's 17 modified tracked files and 20 untracked files remain a
separate dirty state and must be preserved.

This does not prove that the configured remote currently serves those commits:
the remote was deliberately not contacted.

## Dirty checkouts that must be preserved

### Original-machine IWSDK root

`C:\LLM\IWSDK`, `main` at
`2e6384db8a18ff160efd5020b13941c31e3e35ca`:

```text
?? CLAUDE.md
?? docs/agent-collaboration-proposal-2026-10-03.md
?? docs/agent-round-prompts-2026-10-03.md
?? docs/astra-brief-2026-10-03.md
?? docs/astra-review-request-2026-10-03.md
?? docs/atlas-backlog-2026-10-04.md
?? docs/creature-kit-extraction-plan-2026-10-04.md
```

### Original-machine Universe Atlas

Primary checkout `C:\LLM\IWSDK\universe-atlas`, branch
`feat/runtime-kit-gate0-and-kit-roadmap`, HEAD
`710e834cfb118b8a8ee028b0eece5a66d4c2d865` (absent from the current machine's
Atlas object database):

```text
?? 2026-10-08-215142-this-session-is-being-continued-from-a-previous-c.txt
```

Linked worktree `C:\LLM\IWSDK\universe-atlas-wt\_strata-probe-rockoff`,
detached at `5b13750147df6edc991d52e1c730010fa8d4eb1f`:

```text
 M src/mountain-rock-detail.ts
```

Linked worktree `C:\LLM\IWSDK\universe-atlas-wt\animal-verify`, branch
`harness/animal-verify`, HEAD `23cc672cf98a2347dec8bf7aeeaaf6243072e9bd`:

```text
 M src/fauna-field-renderer.ts
 M src/fauna-skinned-batch.ts
?? src/fauna-body-coat-atlas.ts
?? src/fauna-body-coat-material.ts
?? src/fauna-coverage.ts
?? src/fauna-packed-worker-adapter.ts
?? src/fauna-planet-crisp-batch.ts
?? src/fauna-planet-crisp-packed.ts
?? src/fauna-planet-crisp.ts
```

That worktree also has untracked test logs, which remain in place:

```text
test-build.log, test-candidate-data.log, test-candidate-data2.log,
test-coat-data.log, test-coat-gallery.log, test-cold-lod.log,
test-corpus-worlds.log, test-corpus.log, test-crisp-data.log,
test-crisp-distance.log, test-crisp-gallery.log, test-crisp-probe.log,
test-distance-coverage.log, test-distance-gallery.log,
test-distance-summary.log, test-forest-memory.log, test-forest-revisit.log,
test-forest-summary.log, test-gallery-summary.log, test-gallery.log,
test-gallery1-framed-summary.log, test-gallery1-framed.log,
test-gallery2-summary.log, test-gallery2.log, test-gpu-final-summary.log,
test-gpu-final128.log, test-gpu128-summary.log, test-gpu128.log,
test-kit-identity.log, test-kit-lab.log, test-kit-route-summary.log,
test-kit-route.log, test-life-memory.log, test-release-lab.log,
test-release-route.log, test-release-summary.log, test-render-summary.log,
test-render.log, test-summary.log, test-surface-data-final.log,
test-surface-data.log, test-surface-gallery.log, test-surface-summary.log,
test-warmup.log
```

Linked worktree `C:\LLM\IWSDK\universe-atlas-wt\planet-warmup`, branch
`perf/planet-warmup`, HEAD `ec9fab6085799f517bbce996d669ef845ba96b68`:

```text
?? test-build.log
```

The other 46 Atlas worktrees and all 24 Creature Kit worktrees were clean.

## Other preserved Git metadata

All stash lists were empty. The source inventory reported:

| Repository | Refs | Reflog entries | Unreachable-object lines from fsck |
|---|---:|---:|---:|
| IWSDK | 2 | 89 | 20 |
| Civilization Lab | 2 | 72 | 0 |
| Creature Kit | 41 (24 heads, 15 tags, 2 remote refs) | 294 | 21 |
| Tree Kit | 2 | 29 | 0 |
| Flora Kit | 2 | 3 | 0 |
| Universe Atlas | 80 (64 heads, 10 tags, 6 remote refs) | 1,499 | 474 |

The first report did not include the names/SHA values of non-checked-out refs or
the unreachable-object IDs. Ignored paths were counted, not listed or inspected:
IWSDK 51; Civilization 2 (`out`, `.agent-scratch`); Creature Kit 66 across 24
worktrees; Tree Kit 2 (`dist`, `node_modules`); Flora Kit 1 (`node_modules`);
Atlas 813 across 48 of 50 worktrees. No files under ignored directories were
read. Three archives under each project's `_archive\\20261011` were included
in the path scan; no `.zip`, `.7z`, `.rar`, `.tar` or `.gz` archive was found
in the scanned containers.

Treat this as a read-only inventory, not as a backup or complete archive
manifest. Before reconciling repositories, preserve each dirty worktree and its
Git common directory, including ignored files and assets. Do not infer that
branch names or local `origin/*` refs reflect current remote state.

## Current-workspace recheck · 2026-10-24

The current workspace's `C:\Devstuff\GameDev\IWSDK\civilization-lab` was
rechecked read-only on 2026-10-24. It is no longer shallow: `git rev-list
--count HEAD` reports 47, HEAD remains
`350d327360664777fe8682571248a74f14ac1a7f`, and the first parent
`660f3d9b149434977b10d2e5eef7b1681f56d34b` is present. All eleven commits
listed above are ancestors of HEAD. `git stash list` is empty and
`git fsck --full --no-reflogs --unreachable` reported no unreachable objects.
The checkout still has its existing dirty files; this recheck did not modify
them, query a remote, or establish when/how the missing history became
available in this workspace.

The original-machine checkout `C:\LLM\IWSDK\civilization-lab` is not mounted
on the current host. Its ignored `out` and `.agent-scratch` contents remain
unknown because the AICC inventory counted but did not read them. The current
workspace's ignored `civilization-lab/out/test-report-0` through
`test-report-2` contain generated Markdown/SVG test reports; these are not
evidence about the original machine's ignored files and are not committed
source. No unique source file or commit is currently evidenced as missing from
the current Civ checkout; that conclusion does not rule out uninspected
original-machine ignored outputs.

## Supplemental ref and recovery-object inventory

A second read-only request returned exact ref and recovery-object metadata.
The source agent reported exit 0 with no diagnostics. Its underlying Git output
was collapsed by the terminal; the coordinator checked the captured counts and
SHA lengths, but did not independently query the original machine.

The ref list has 129 entries total, as summarized above. The checked-out branch
tips are already recorded in the root table. The following non-default heads,
remote-tracking refs, and tags were reported:

### Creature Kit non-default refs

```text
refs/heads/animal-quality-astra 9402f975b6e9e8286d69d573007549547bbdda50
refs/heads/composer-realism-astra 0259149b666ccb41b6337cdf260cf30e89c8eacd
refs/heads/feature/animal-optimizations 4df6b0013fcc842c900d8465b5bf6647c94447ff
refs/heads/feature/lab-entry-cleanup e9c8e0325779f5cf916fc3b59caf18d9604a28fa
refs/heads/feature/lab-quality-release 38215a7eff3d31c637b3e6534fce5672a3693cb1
refs/heads/feature/planet-coat-api-04 40dc4b31776b0fe9f021ed5c53ff89987d6ee21c
refs/heads/feature/planet-composer-core ec1f9909c70ca3497123c62149ce7a3460cef66e
refs/heads/feature/planet-composer-core-refinements 88d18d5ac712d84cd09fa0440c2a8335d7ebeaaa
refs/heads/feature/planet-composer-integration 12ba0b156dc74355c7abbea3fed49593c9999c42
refs/heads/feature/planet-composer-lab ecf545717578ebf28b89f1a4ed22206609588252
refs/heads/feature/planet-composer-lod-anatomy 5da3f742ed2407184a2e0c801d4f62d3c86c72fa
refs/heads/feature/planet-composer-pose 24a2974c57b3d8d50e107e15d461f29b3385b563
refs/heads/feature/planet-lab-ui c22b38dc6dfeee82c196dde5de4bd2b593922fec
refs/heads/feature/planet-pose-api-05 4a5630fab9b0027ea1825fae18f5afb2cb305928
refs/heads/fix/composer-terrain-reach f5c4a2f34b366d1966102f6b1cc646aa1765cb6e
refs/heads/fix/lod-attachment-preservation 9b04d5d85be87d20607f945daedc02fd276359dd
refs/heads/fix/lod-volume-preservation 4fd56a6171ae65a3de50b45707fe7d561d07a8b4
refs/heads/kit/lod-quality-constraints 712f6771ed6092547e4e3f2b7a78099d53220600
refs/heads/kit/planet-coat-sampler d0b87bf6b023ccfd202d7c528c41338872207d2b
refs/heads/kit/planet-core bf82a9f53a377c41e788b0b8476dc711875048ff
refs/heads/perf/planet-pose-workspace f5709f8392731dd1310f874374fbf14d1f46884f
refs/heads/release/composer-primary-20261011 8f2550ceed1ea0787594fdd7c55f279b302300c6
refs/heads/review/planet-composer-contact [DISPUTED: see below]
refs/remotes/lan/main 9a94c8d0d0cdf61e4a1350007c8bb141f40431d2
refs/tags/archive/composer-skin5-before-realism-20261011 6239139e9ba781ef5428171402e4ba6c727f97e7
refs/tags/archive/quadruped-lab-kit06-20261011 9e7dd47fffa9759c177aba043d0262d410a0a4b3
refs/tags/v0.10.0 39696c644fcf9b49a729308edc4aeef672f9e9cc
refs/tags/v0.10.1 3e925affb08cec5bb74fb07ffcc56de089c56d3c
refs/tags/v0.11.0 c34b9f4889435ae6f239a8224c53a718db3e5142
refs/tags/v0.11.1 80de5cadc93365f9ca0ef8de981be3f877b7dc25
refs/tags/v0.7.0 1214414f4f89790b9b13479762269b1072113853
refs/tags/v0.8.0 42028aab91d85ddc76c605f10e59dc26c54fa842
refs/tags/v0.8.1 aad742f331c958f194563fadca6e9f1deaeca59a
refs/tags/v0.8.2 69463e67c1c37eee40cadc9bee2b81a3988a28f9
refs/tags/v0.8.3 23828a5d2e6677df4c4c0e033b71536bb226bee6
refs/tags/v0.8.4 d1049675a236afc6e424ebe3dff1cfa6c7760b0d
refs/tags/v0.8.5 cf82f4523b85de200dd6a098a78a5401e6f3896d
refs/tags/v0.8.6 3779189e6e14c1bfbbf4e100b5a89a6c78411d12
refs/tags/v0.9.0 1c142e6288164cb208d3bcce84e6afb1ccc6a5ae
```

Two captured SHA values conflict for
`refs/heads/review/planet-composer-contact`: the first inventory's worktree
record reported `269a3dd2d32377767c4be316ee8bd2e29e884948`; the supplemental ref
list reported `269a3dd2d323ccfd202d7c528c41338872207d2b`. Neither value is
treated as verified here. No third request was made.

### Universe Atlas non-default refs

```text
refs/heads/biome-round/W2-C-FOREST-C2-held 5f49777ad0a5dff4d455c8a7c04d6baf2816d2b0
refs/heads/docs/animal-release-state 111b5209adb6f61ac445d2e78bd3f8b9b20034f8
refs/heads/docs/animal-system-convergence 4ce473c2287641d28b792faf50c790fe5d9fa079
refs/heads/docs/mountains-handoff 8a1ad40e12284827fd5d20b149b218442dceb7d0
refs/heads/feature/animal-benchmark 44eda5992ba37416673719c0e6e31db5afeab48d
refs/heads/feature/animal-lab-lod ee2fcff506837a5ca85c0e38252a5b1c12fcad2f
refs/heads/feature/animal-lab-quality-release 9fcc523349d66c51dd633f4f7547430a5a067bd8
refs/heads/feature/animal-loaded-source 94504dc68362b60d8017b391579edfdff6cfbf3c
refs/heads/feature/animal-optimizations a4bc21e1ba0c084349e7f69b4ea8f3809658a1a8
refs/heads/feature/composer-active-index f4e4a6b605e1bb3cd0748249160438b96da5a28b
refs/heads/feature/composer-arena-axis-skip 15afedbb550c0bd7bdf4d5f35ee8bdf111b36e32
refs/heads/feature/composer-variable-active-index 37577f762ce786ecb7e567aeb7228a273eeab771
refs/heads/feature/composer-worker-phases f4d9497aa5f18584cf00c8895647f7f9b025e696
refs/heads/feature/fauna-production-integration 12f2b91636d6a38ba0bd57ec8cc84e0b4253a286
refs/heads/feature/kit04-crisp-integration c87e3b8f28042649810064a7c1363379c84b8f81
refs/heads/feature/lab-center 78b236ccd193a50c44695237ae8d6ca2860db99e
refs/heads/feature/planet-composer-capacity 14c4c976aab22b95c8e2b4d6ff580b48d652744f
refs/heads/feature/planet-composer-integration 37577f762ce786ecb7e567aeb7228a273eeab771
refs/heads/feature/planet-composer-render 8922e5411c7c796e90177a3f28a1d55ed00caf40
refs/heads/feature/planet-composer-terrain 347eaf6516a72025c4105e526b617ace265cddc9
refs/heads/fix/composer-arena-fragmentation 2fdc376f57e88fe0ab9a06e10d1fb96ba75d454c
refs/heads/fix/composer-gpu-allocation-check 2197309e256dc79d4c8e53d1fc6569f712cfc15a
refs/heads/fix/composer-roaming-lifecycle f34dab6186266ad41a78507b654447a2259160c3
refs/heads/fix/fauna-lazy-demand 41f2d2d7265ca5a882c2e03456788e177f2e339a
refs/heads/fix/forest-pass-submission 081118b29caf02a566244569e1633d00839d867c
refs/heads/harness/animal-production-verify f3f18a8dcc068b04d4ce7514c0882b5643b7be3f
refs/heads/harness/animal-verify 23cc672cf98a2347dec8bf7aeeaaf6243072e9bd
refs/heads/harness/planet-composer-anatomy-capacity 0b3bae1a55502ab6dad2f0926ccb8f63cc511ef9
refs/heads/harness/planet-composer-verify bc2f350f6f88565d2f4e2f5a3f9c98d0734a2d6c
refs/heads/infra/animal-test-registry fe97bf218fc16389d9bdbcef2d69f6c7378e6b1e
refs/heads/infra/kit-planet-core 2b58f1d577404b67d4db65e9f48d77d7176118fa
refs/heads/main 580197e013b96ace24dd3a5d3e47aa8485462b5d
refs/heads/mountains/assembly-1 6d48c45d0b34089d202a52d1e68220ad7fe0168f
refs/heads/mountains/baked-coarse 9b84a433a503b07f28833b69c5f6be2667d7adfe
refs/heads/mountains/m0 61124f925c5e57feebaf4c0de80a2307fce4910a
refs/heads/mountains/m0b e3f4f99b651dc78ce5bd032f24f476a4ed036805
refs/heads/mountains/m0c f62be0e6eab093205b853a7b3df7471268bee916
refs/heads/mountains/qa-protocol-record 1f41867e03d3c56186d4aa36945a2aca2cdc97df
refs/heads/mountains/strata-datum a88f2502f4fa78feb9713a788c00c2b44885a73a
refs/heads/mountains/t6-wiring 775a2e6a98246f0b1a9d07443476c6aedc29f37c
refs/heads/perf/fauna-atlas-ownership b87d616da53818b90a35ecb99eac0dfa032fb36e
refs/heads/perf/fauna-bone-fetch-reuse 963676e0d576eaa30a8042bea3a960d9c977ce0a
refs/heads/perf/fauna-lod-accounting 243b06902449ac8cd0f614188526637117ff797a
refs/heads/perf/fauna-lod-hotspots e8b9ceadafaf3ef36187bb8bcf37841c63a6023e
refs/heads/perf/fauna-plain-float 426d92170a63ba7788b6ed2f9c001b2a6dfa796d
refs/heads/perf/forest-bark-sharing 89e9a73560278efae3486f64080f79b7999e91dc
refs/heads/perf/forest-ineligible 5f94fd2731a28769a10c43fc83bd23c15907cc7b
refs/heads/prototype/fauna-lod-bark cfa7ec00eca1a1586d7a338f5e558c114d6caf01
refs/heads/prototype/fauna-lod-controller a7aa7512855f69c6c40e956a8f177f077be46948
refs/heads/prototype/fauna-lod-landmarks 30a763d205f437d3f59b217617c9b84534aa2b8f
refs/heads/prototype/fauna-lod-runtime ed0221112b8ecfd3c2ddde187df6f8acfc7f49cd
refs/heads/prototype/fauna-palette-streaming 754919cc54a476fa67c155ea5fab69dfc776cfbb
refs/heads/prototype/lod-coat-atlas 12a372b3a244fe4d88068df88c46879c16ca991a
refs/heads/prototype/lod-planet-crisp 6cd4617ae434c36cb0333cdeddb5811691baf601
refs/heads/prototype/lod-quality 4ca6c52adb1318ad1a57cdd8710ab428d66de792
refs/heads/prototype/lod-surface-refinement bdbc44e029dd51ef5958bc88a3f9fc6e16a49d7b
refs/heads/release/animal-kit-03 68cfab0cb9348da1c0a0a5b26e2a3fc9d06a5dfb
refs/heads/release/animal-motions 7d03bf68fd9f8437c7ad1a5873e48f90a00cf317
refs/heads/release/animal-run 13b6937db15416ddfdb37d366707abc6edf59aa1
refs/heads/release/composer-primary-20261011 f56fc9311bcd3c69c1341842a496a713584bee3f
refs/heads/round2/relief-present 0893ad29d3ee3abd28c1809e30666e66c9a8c961
refs/heads/verify/kit-integrated 48a8f030533a3f9b8f90872c72420a17b69bc25e
refs/remotes/lan/desktop-rendering-stage-c 81048c8ff22645e3c0e2d884fa5334d0c05672f2
refs/remotes/lan/main 13b6937db15416ddfdb37d366707abc6edf59aa1
refs/remotes/lan/opus55/render-submit-20260929 a8b98f35943faf9d7f77c367c945327c99f04585
refs/remotes/lan/verification/planet-composer-37577f7 bc2f350f6f88565d2f4e2f5a3f9c98d0734a2d6c
refs/remotes/origin/feat/runtime-kit-gate0-and-kit-roadmap 710e834cfb118b8a8ee028b0eece5a66d4c2d865
refs/remotes/origin/main 580197e013b96ace24dd3a5d3e47aa8485462b5d
refs/tags/animal-lab-kit07-20261011 1e108ddd0cc6191d9c0c7c505785f63f5dd22359
refs/tags/archive/quad-primary-lab-20261011 5719ffd8d1a6ee9a04296b2c669340bed16ba9e4
refs/tags/release/animal-benchmark-44eda59-20261012 fd9ee052507521218c98ac34e7355b17357d06f1
refs/tags/release/animal-lab-lod-ee2fcff-20261012 a719575095d7e49411a168930c6d8de4267f5a29
refs/tags/release/animal-motions-7d03bf6-20261012 80f2ceb943f27fb2981ae3e7e461a6d34c373bf5
refs/tags/release/animal-optimizations-a4bc21e-20261012 da31fb8dd090f64d10ff1f72df99a365c2900e45
refs/tags/release/animal-optimizations-f5aec4a-20261012 9f8401cbc9493ead3356fd8b047f0ff511d3acb9
refs/tags/release/animal-run-13b6937-20261012 2826ea6bac66adc39652899102f20560af8cdd79
refs/tags/release/lab-center-78b236c-20261012 f7f8f2d98da93d0e9934a3421b70ecd2b8b858dc
refs/tags/release/planet-composer-37577f7-20261011-kit085 fa0738136e2a90912577a51b484a8b1d7e705c30
```

The other roots reported no refs beyond their `main` and matching
`origin/main`.

### Unreachable and reflog-only commits

The original-machine fsck reported these unreachable commits:

```text
Creature Kit:
b88033a49c93822d6cd2d7ee88487913038b6a14
c891de13d6001e987cf908c0de7913771e9c735d
4ba20b01b129521ddb7767a52b2a2d257dd8de31
1964da8922388ceac8c9f87f9d0e89b1bc24e070
a3e6c81a6836b155993aa97dff335ea158313981
ad4788364d1b41f2867a50c1d098570108e368bb
cb297480a8b2adfe760bf22a6ef547f3786768f5
4bacd493e87140391750e0654139a1377d8d500e
b9fd64e26b113e4066d7a662d337e5a69c8306e1

Universe Atlas:
1982c3f3abba773507d3ea6fb47c6b37dc522ad0
7304fdab50c57962cf15c7c2b27a4f24daa299e5
8c86adacb19ce8aa54812a127156e4669a79e149
7987d620a0b1acb939731df368e6c61da44cf197
9f0be40a83ce096fabe273546cbb162fe47ab99d
1d8c7c05c81ac2c0ff7e4ce3984303a012ff7645
570d9833bf69d9d16161fe584de1539233c7cbc9
ca8d2b04a2747d0c9695e595b6a36cb5c29ca656
938f525738044f58b7c3629a268783e060eb6ea8
22900f78f2761f874397d193521d13bdc74d114a
c5100af63a9a444fb1381c185b6f94f71ab54fa7
8f11c7130859bfa654c9e3f6fe247b5d68cf6f8a
36922ac46e871a2209797cbc1517bc039db57d34
6814835624f6dd281f5495db65d08ecd0f983ee7
e097a229521196cee6e982d84b25d42c53d3e6b7
2b19b62039f7ddf8fece026808e9b72215ee14b1
e99aa8e54446caa34a11990ec0c2567eb314a471
cd1d9d0addd090a79f9c06a1d7b32d73536a4f9a
131ef076b65703fcfcb32e2b0700eda9f4954eba
a39f56c3669028f55a5511144edde7eef7896e7d
cf20a1c087480a90d6e368cef4b6c727964d89f3
d8a151ff024b5a1e08203aeaf53058e708c49a39
1ea25448dceadf50a99ed2d5c66aa6340828aa53
2e223cd5c5a952bd43bb1c7b410eb93e1d593ce7
15a33790743b012e84505b065c0aab6fcd5a22ad
e7a45fec3c4a57469d7c9d5d3886c0c2f2642c7b
9325a5ac6a301602fba9df649fff8c7cc3c1d648
eca5477e79a3b608efcab1b3d8dccf019387b12d
f628ac2f73e2b33b518bff5e5604d88a36e36e51
b3a9ea6b5de933bc371320ee980231fe8b5a855c
502a563575fc4640ece05790ce0f75922de28b68
b6aa5dcf6e250144d33677be8c7e95d7480b59b5
baaa74d8e2559e91f01d295131f5ef34758fe2e2
a8ab21dd596f515c07ba2d0466a11dbb19d24bab
d82f6c079196e89c0872215664c0fc40d98f506e
18b0faf172fe34b42062b04e0a2eef9934cf88ba
0e331700b2150397ef8d308185853513eb78e4f3
fd33f7f6e8f4834daa1828a1a935b362faf3e5db
14b45d9e04e99870b670885fba288088f231b128
abb4dc2fd05e77a4103982ceef0c68fc670ab6bd
e43405a5f46f9d2aa68122a17fe3416e8d880c4b
a2b696de707ed7295f9bce9d9a45139dd94c699f
c5b6be7ddfc9e6581d9ceb001c4e1533c11fea00
8837b0793fb05264390ffb49b417a266f775eb90
a3b76afb683212154e67a283233e8ba25ce5ec0e
4c392e6e31db9932cb45cfe2c22bff266d4a483a
18ba92a477fd3d715c8ceb0d885d9c9e42df1624
1e3ba3fcebf8e6c13f4b97062785fc5921364efa
433b1aa1b20950db7f839b443cf4516ecb839199
593bcaab0f11256778ef913d715cea1f310bd3fe
53bcb1ba5990089b2f4989c86bf477f816b44b5d
57bc09988359a2922b411a5ec6cb1e6a9b795ad1
afbccd6674012fc7b6267805371f9b97c63b72ae
c23eb422cd030066c57782ae7f8372e0267547dc
0340cc62ca1d7f92b014a26ab7b1a569d6d63923
0cc0662fc8a1804863a183ab8e7489cfc137ed4d
fdc0fffeb57de4768c455d7c8c01b671b34a5039
e9c1a76841a667085f73559ab7b256ea9916e50d
f641eeb87ffc32f029bdf5895c1c0a1a8e75d5e6
56426768bdf719fa7f91ae35d3173713596ab760
60c25eab856605bad94b5b7cc7a29279d390904c
5b432edb3c259f4f0b9380e3ed763f01b7e19f1a
cdc38fccc9627ab757b681a95ab8cb4f751c995b
27c65d95f91d54122e0454b863a77d57a5c72078
4cc6c01997b17157628867839edf6578ded1dee3
e74821c7ebce2e35136c9bc8bc14f1a4d7885d8b
8dc940cb286cff34b6d7a475f734644e24564d20
294febb73c99fdaf296e44790eca8f73f7cc8ee0
9ecf921e747ee58e86fee894ee565a3148e6bf69
7e5398787fa271b506b75da6cbafc9243c7fb220
22547fd21e5d78f5d1e1ce5035632f41fe0f08be
a555e09d05b91cd76f1b59bca68aa78b78d34ff7
b8d5581a75766d3ba66eee93001138df046f9071
f156ff0b1df9979e264efb201b0f10a076f270fb
43d7e50b287ecc58c37bbae59f17fc23651a7aa9
d0582c69698469c5b170be27babc3ba1a221d362
575acc9a509205cd68fd8c35eb3e3be908ad032f
79dae9001e882529e4eb8908794e06bc00927fd8
835a56a31cf42e1c29816bd9fe26b9a321bedaac
0adb0c659c32e7ec92538f1b2ff68f2710f4be8b
be5bb3ac3ef91d14890f9873d0c2c77bdc42136b
41de29a28e3483a17c409e80b9d0bdb5bb642e81
72def3abddcedc734df974933fb1cfc7b4d2d74f
e9dfb36c5a541cc8646e00f73a340a476da1aeb8
d7e0bac19e73822b45400c1804667c45e922815a
eae073bdab6b6135d043c74549d2c75f3e7b03a9
fae1108b6a0dd1060413fcd22c97167c3d172f75
61634ca11514c0e36b96a46db41d57f126123229
25e6c8584d93449bcbf4d8e15fd29513603ca824
39e619cc9f30eca3154a7cda4cb17d74bbba52a1
0b6709d0b419d7560474b3afdd25512a2976f0b4
d4e979d76016cb4269a49aa7d8d2e5b9494a4365
726a28fa918f1d8965ebc83ed1cf30c96acfaace
aa6c90ecc2ea05b8478e0cd2173d989a42b31cc0
286e9ed406c829f765a469736484a5efd7a9361d
5370c15f852e59ba45c23ca31a555f4e2dbfaf63
3ef2dfed104152fd50f349dc843337b2cf12f779
5e7208a6d5f91fa893b5d4f208fd0c3c0c7ec2c2
7872644a0f5e3d40b8e9edaf4f6460d8ecbb91a3
71f380a7f1d4b8d9799351b36cd3b3e3f545bfd9
79f493ff4d4577a119224f648664aab13aac4063
c7f45c0a44455c6f6e5a8c60578f8c6b7df97c6e
2a75db0c20db5e3381384db557ab732f969a9b10
6975a37e91ebec576b9906da8a1363c752c74aa2
b6f65519d8ff1dbdde92ec2f30cee37adbcb953f
467852b0581a0fc5f372549f62e5a65441ec8c5b
6d7822557627fa5d436e28254c695eb62115b03f
16f9e2fd8f09d2d9c6fc7d1b1534b1f77c88dff5
bd792a2eddfc067d617c020ae0bf09dc3fb636a5
fd79917356e14db60c161e9c616b4fe54bebd612
9b7bb0c6690aa31f150549881020ffc9deb9c986
727c15420572972d8b8b4b2af4975524bb799c15
687f38f6885b37bbed01edb6c75c13bf4d2ad29c
d5ff8f0ad95fbcb05d97a9efdd89f7190b643d9b
```

`rev-list --reflog --not --all` additionally returned one Creature Kit commit
and seven Atlas commits. The source report says these may include ancestors of
reflog entries, not just direct reflog tips:

```text
Creature Kit: b9fd64e26b113e4066d7a662d337e5a69c8306e1

Atlas:
131ef076b65703fcfcb32e2b0700eda9f4954eba
0cc0662fc8a1804863a183ab8e7489cfc137ed4d
f156ff0b1df9979e264efb201b0f10a076f270fb
a8ab21dd596f515c07ba2d0466a11dbb19d24bab
433b1aa1b20950db7f839b443cf4516ecb839199
e097a229521196cee6e982d84b25d42c53d3e6b7
aa6c90ecc2ea05b8478e0cd2173d989a42b31cc0
```

IWSDK, Civilization, Tree Kit and Flora Kit reported no unreachable commits or
reflog-only commits. The Creature Kit and Atlas unreachable commits and
reflog-only commits are recovery candidates; this metadata alone does not say
what files or changes they contain or whether another copy exists elsewhere.

## Current-host local-object follow-up · 2026-10-24

The current host has a `C:\LLM\IWSDK` checkout, but it is a separate current-
host Git database, not the original machine's mounted filesystem. A bounded,
read-only check compared the inventory's commit IDs against these four local
Git common directories, using `GIT_NO_LAZY_FETCH=1` and
`GIT_OPTIONAL_LOCKS=0`:

| Current checkout | HEAD | Expanded dirty paths | Atlas IDs present | Creature Kit IDs present |
|---|---|---:|---:|---:|
| `C:\LLM\IWSDK` | `8de7a0be…` | 0 | 0/114 | 0/9 |
| `C:\Devstuff\GameDev\IWSDK` | `c71d6720…` | 64 (24 modified, 40 untracked) | 0/114 | 0/9 |
| `C:\Devstuff\GameDev\IWSDK\universe-atlas` | `13b6937d…` | 1,883 (471 modified, 1,412 untracked) | 0/114 | 0/9 |
| `C:\Devstuff\GameDev\IWSDK\civilization-lab` | `350d3273…` | 47 (17 modified, 30 untracked) | 0/114 | 0/9 |

All four common directories are independent; none has an
`objects/info/alternates` file. All 114 historical Atlas unreachable commit
IDs and all 9 Creature Kit IDs returned `missing` from every database. The
seven Atlas reflog-only IDs and the one Creature Kit reflog-only ID are subsets
of those sets. Since no candidate object was found, these databases provide no
`git show`/file-stat evidence about their contents.

No independent current Creature Kit checkout was found at either documented
location or among the bounded current-host roots. The current-host `C:\LLM\IWSDK`
root has one registered worktree and no nested `.git` marker in 28 checked
nonignored directories; two ignored directories were skipped. Its presence
does not establish access to the original machine's filesystem. The original
Civilization repository was reported to have no unreachable or reflog-only
commits, and its eleven missing ancestors are now in the current full-history
Civ clone. No remote was queried, ignored files were not inspected, and no
worktree/ref/object was changed. These results leave Atlas and Creature Kit
recovery unresolved; missing local objects do not prove the changes are unique,
lost, or unavailable on the original machine or elsewhere.

## Original Civ ignored-file follow-up · 2026-10-24

At the owner's request, the exact AICC source session
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2` was freshly queried. It was alive and
idle on `DESKTOP-N09QOSU`. A read-only request inspected metadata for ignored
files under `C:\LLM\IWSDK\civilization-lab\out` and `.agent-scratch` without
transferring or running them.

The source agent reported 210 ignored files: 187 under `out/` and 23 under
`.agent-scratch/`. Forty were classified by path/extension as source/code-like;
37 reportedly match blobs reachable from the current 47-commit `HEAD`. Three
scripts were reported not to match reachable `HEAD` objects:

| Original-machine path | Bytes | Source-agent-reported SHA-256 |
|---|---:|---|
| `out/m4c-docs.py` | 10,871 | `26659dc3cb569b6a5ab3b6d122f86eae1a55e4c3843a243c782a3f432928dfbe` |
| `out/m4d-render-doc.py` | 9,805 | `4f9a87f54eaed60dfec10c960191fbc68b83570a843b7fb60ec50abc491c0e95` |
| `out/refinement-mutation-proof.mjs` | 1,324 | `459f5a9c84e43dae39aabe333400e3df8c953a1049e5777d1660b8c0e26f097b` |

The coordinator independently hashed 336 current Civ checkout files, including
tracked, untracked and ignored files, plus all 544 blobs reachable from its
47-commit `HEAD`. None of the three reported hashes matched, and none of the
three paths exists locally. This establishes these files as original-only
relative to the inspected Civ checkout/history, not as completed or mergeable
features. The scan reported no nested Git markers or scan errors and reconfirmed
the original Civ checkout has one worktree, clean status, no stashes,
reflog-only commits or unreachable objects. Two hashes in the full artifact
metadata transcription were malformed; retain the three source-file hashes as
source-agent-reported until directly revalidated.

The exact session was asked for a read-only purpose/dependency/reference review
of those three scripts. No contents were transferred or executed, and no files,
Git metadata, worktrees or remotes were changed. This follow-up supersedes the
earlier statements above that ignored original Civ contents remained unknown
and that no live AICC session was available; those earlier statements accurately
describe the initial inventory time only.

The subsequent script-purpose review classified both `.py` files as one-off
generators for `docs/m4-plausibility.md`, using four JSON evidence inputs. The
original source agent reported these exact inputs and output hashes:

| Path | Bytes | Source-agent-reported SHA-256 |
|---|---:|---|
| `docs/evidence/m4b-plausibility-after.json` | 244,883 | `5c7dcb42bf7d977adc3c32fa3e6777c7d7aef1c5a5bcee237884bf86d2ff6d83` |
| `docs/evidence/m4-plausibility-before.json` | 230,152 | `eee3a092040f1cfcd29c7c306cdea8afb5976a267c47b3ca934335854e962058` |
| `docs/evidence/m4-plausibility-after.json` | 261,914 | `36555fd047b3b5b04394c7c266ff1a562806733f2c3a181ec2fde6e0cd5013e2` |
| `docs/evidence/m4c-plausibility-after.json` | 267,053 | `517198286909ed828e31e0a5f1f4e51035ff184af2c293ac4691a86c79e5e646` |
| `docs/m4-plausibility.md` | 13,975 | `1c93f67b4727ac25dcc6c2c69bd68d449cf3eaf84997408fe84a3eca8d6d6541` |

All five paths exist in the current Civ checkout; independently measured sizes
and SHA-256 values match the source report exactly. The mutation harness is an
authored diagnostic test that temporarily edits `src/refine-cell.mjs`; it uses
Node built-ins and attempts to restore source in `finally`. Its saved
`out/refine-cell.original.mjs` is reported to match reachable Git history, but
its size differs from current `src/refine-cell.mjs`, so the harness is unsafe to
run as-is. Within the inspected Civ checkout and reachable history, the unique
original-only items are the three scripts themselves; their documented output,
inputs, and source backup are already present locally. No scripts were copied
or run.

## AICC source availability and metadata recheck · 2026-10-24

A fresh gateway-only check using the already configured AICC credentials found
source `src-192-168-50-131-5200` (`DESKTOP-N09QOSU`) online. The exact session
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2` is listed in `C:\LLM\IWSDK`, but is
offline and cannot be resumed. No replacement session was started.

Documented metadata endpoints confirmed the source paths still exist: the
workspace lists `civilization-lab`, `creature-kit`, `tree-kit`, `flora-kit`,
`universe-atlas`, and their worktree containers. Visible directory counts were
48 under `universe-atlas-wt`, 21 under `creature-kit-wt`, and zero visible
children under `civilization-lab-wt`. These are directory-list counts, not Git
worktree counts; the API omits hidden directories. The Civ Git-path metadata
endpoint returned 291 tracked/untracked nonignored path names, all present by
path in the current Civ checkout. This checks names only, not bytes, ignored
files, HEADs, refs, status, or object availability.

The current remote metadata surface cannot establish whether the historically
recorded dirty Atlas/Creature worktrees or their recovery candidates still
exist. The earlier comparison found 114 Atlas and 9 Creature Kit unreachable
commit IDs absent from all four inspected local Git databases; their source
contents and uniqueness remain unknown. The source machine was not given shell
commands, no file contents were read or transferred, and no Git state changed.
Preserve and compare those source worktrees and Git objects before reorganizing
ownership. The existing recommendation remains independent domain repositories
with pinned package/artifact delivery into Atlas; the current evidence does
not justify converting Atlas pages wholesale into submodules.

## Civilization source-machine recheck · 2026-10-24 11:14 UTC

A fresh metadata-only AICC check found the original host `DESKTOP-N09QOSU` online, but the exact source session `c0385eaa-2974-4dd2-a09d-1bb1e49007d2` offline and not resumable. The endpoint returned 291 nonignored Civ Git path names and each path exists in the current-host checkout. It exposes names, not file bytes or Git state, so this does not verify source/current content equality or reveal ignored files, refs, worktrees, stashes, or unreachable objects.

The current-host Civilization checkout was independently checked at `350d327360664777fe8682571248a74f14ac1a7f`: full history (47 commits), one registered worktree, no stashes, no reported unreachable objects, 17 modified tracked paths, and 35 untracked paths. Those current-host changes were not modified. The historical exact-session inventory above reports the original Civ checkout clean at that same tip and identifies three original-only ignored diagnostic scripts. Their original source hashes were not revalidated by today's metadata-only request. Keep those artifacts and the current dirty checkout preserved until a fresh source-machine Git/content inventory and checksum manifest are available.

Snapshot of this inventory before appending the recheck: `.codex-original-civ-preservation-audit-before-20261024/original-machine-git-inventory-2026-10-23.md`.
