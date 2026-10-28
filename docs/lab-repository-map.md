# Lab repositories and ownership

Audited 2026-10-23 against the local working files, not a deployed build.
This map separates Git ownership, application boundaries and delivery paths.
“Standalone” in a Lab Center description means a separate tool or scenario;
it does not establish a separate Git repository.

**Current-state summary · Pass 786 inventory, 2026-10-26:** The read-only
`node scripts/lab-inventory.mjs --summary` reports Atlas at `13b6937` with one
worktree and 5,371 non-ignored changed paths at inventory time; the Atlas index has zero gitlinks.
Lab Center has 18 cards: 17 local delivery paths and one external Civilization
Lab link. The Animal Lab receipt verifies all 17 public text artifacts using
the build producer's CRLF-to-LF hash normalization. The benchmark source is
pinned as `apps/creature-lab/benchmark.html`, but no `../creature-kit` source
checkout is configured or present in this workspace.

Ship Lab is an independent sibling Git checkout at `../ship-lab`, separate from
the two Atlas-delivered pages; the local inventory reports one dirty worktree,
162 changed paths, and no configured `origin`. Of the 23 files in its extraction
snapshot, 8 are identical and 15 differ; 14 files are outside that manifest
(8 source files and 6 focused tests), and the Atlas-to-sibling handoff remains
`review-required`. This is
evidence that both trees need per-file review before any handoff; the delivered
Atlas pages are not auto-synchronized.
Civilization Lab remains an independent repo at `350d327`, with 68 changed
paths in its current non-shallow checkout; its normalized origin matches the
external Lab Center link.

The original AICC machine's latest retained metadata says it is online, but session
c0385eaa-2974-4dd2-a09d-1bb1e49007d2 is offline and cannot resume. Its Civ
checkout was recorded clean at the same tip; three ignored original-only files
were diagnostic scripts whose report inputs/output are already present here.
The unresolved preservation risk is Atlas and Creature Kit: 114 and 9
unreachable commit candidates respectively were absent from inspected local
databases, and their contents/uniqueness remain unknown. Keep ownership
reorganization paused until those original-machine worktrees and objects are
preserved and compared; see the evidence sections below.

Historical Pass 647 counts describe their dated inspection and are not current
checkout counts.

## Read-only local-state refresh · 2026-10-25 · Pass 441

At pass start, Atlas was on `main` at
`13b6937db15416ddfdb37d366707abc6edf59aa1` with one registered worktree and
zero Git links. `git status --porcelain=v1 --untracked-files=all` reported
4,101 paths: 478 modified and 3,623 untracked. After preserving this pass's
three-file documentation snapshot, the local count is 4,104 paths (478
modified and 3,626 untracked); default `git status --short` prints 1,457
entries because it collapses untracked directories. These are different
counts of the same local worktree, not a test selection.
The final `node scripts/lab-inventory.mjs --summary` reports 18 Lab Center cards (17
local, one external), `ok:true`, zero gitlinks and 17/17 verified Animal Lab
receipt artifacts, with zero errors or warnings. All 17 receipt-listed artifacts
verify after the producer's CRLF-to-LF normalization. This refresh describes
local checkout state only; it does not establish deployment or remote
availability.

The immediate sibling Civilization Lab checkout is at `350d327360664777fe8682571248a74f14ac1a7f`
on `main`, with one registered worktree and 60 non-ignored changed paths (17
modified and 43 untracked). The `origin` match and worktree state come from the
local inventory; this refresh made no remote query. These counts are local
checkout evidence, not deployment or canonical-ownership evidence.

## Earlier read-only local-state refresh · 2026-10-23

The current local refresh reports Atlas at **1,603 `git status --short
--untracked-files=all` paths (464 modified and 1,139 untracked)**, one registered
worktree and zero gitlinks. `node scripts/lab-inventory.mjs` reports `ok:true`
with 17 Lab Center rows: 16 local delivery paths, all inside the Atlas Git
root, and one external Civilization Lab link. The three Animal Lab public
artifacts are receipt-listed Creature Kit deliveries inside the Atlas checkout;
they are not submodules. Its worktree record now reports `workingTreeStatus`
(`clean`, `dirty` or `unavailable`) and the count of non-ignored changed paths
for each registered checkout. It does not list changed filenames or inspect
ignored content. Parent IWSDK and Civilization counts below were rechecked at
the same time; original-machine counts remain those from its read-only AICC
inventory. Porcelain status entries with `--untracked-files=all` count files,
not the affected-test runner's changed-file selection.

An earlier schema-2 Git inventory was run for the Devstuff IWSDK root, the clean
`C:/LLM/IWSDK/` checkout, Atlas and the sibling Civilization Lab checkout.
At that earlier audit, status counts were 58 (24 modified and 34 untracked) for Devstuff
IWSDK, 0 for `C:/LLM/IWSDK/`, 1033 (459 modified and 574 untracked) for Atlas,
and 37 (17 modified and 20 untracked) for Civilization Lab. Each had one
registered worktree. Atlas has no submodule entries; its dirty work, including
SpaceshipLab files and preservation snapshots, must remain intact.

`node scripts/lab-inventory.mjs` returned `ok:true` with 17 current Lab Center
rows: 12 Atlas Vite entries, 3 Creature Kit-delivered Animal Lab artifacts, one
external Civilization Lab project link and one same-page archive reference.
This classifies current wiring only; it does not settle authoring ownership.
The later read-only AICC Git inventory confirms six independent roots on the
original machine and resolves Civilization provenance: that checkout was clean
on the same `350d327` commit as this machine's checkout at the time. Eleven
ancestor commits existed on the original machine's local `main` and
`origin/main` refs but were absent from the then-shallow clone. This was missing
history, not a different current file snapshot or uncommitted original-machine
Civ work. The configured remote was not queried during that inventory; its
current tip was subsequently verified and the history recovered below.

## Git topology snapshot · 2026-10-23

The following table records the state observed at the initial audit. Later
current-host changes and recovery actions are appended below.

| Local path | Git owner / availability | Role |
|---|---|---|
| `C:/Devstuff/GameDev/IWSDK/` | Independent IWSDK repository; `main` at `c71d6720`, currently 58 dirty status paths (24 modified + 34 untracked), one worktree | Shared assetctl authoring tools, vendored EZ-Tree generator, research and release scripts |
| `C:/LLM/IWSDK/` | Separate local IWSDK Git root; `main` at `8de7a0be`, currently clean, one worktree | Another local workspace checkout, distinct from the Devstuff checkout |
| `C:/Devstuff/GameDev/IWSDK/universe-atlas/` | Independent Universe Atlas repository; `main` at `13b6937`, currently 1,581 dirty file status paths (464 modified + 1,117 untracked), one worktree | Game, Lab Center, 12 local lab entry pages, Animal Lab delivery artifacts and Creature Kit snapshot |
| `C:/Devstuff/GameDev/IWSDK/civilization-lab/` | Independent Civilization Lab repository; shallow checkout on `main` at `350d327`, 40 dirty status paths (17 modified + 23 untracked), one worktree | Node simulation/research project; its own `package.json`, source and tests |
| `C:/Devstuff/GameDev/IWSDK/creature-kit/` | Checkout absent | Default sibling location used by Atlas's sync script |
| `C:/LLM/IWSDK/creature-kit/` | Checkout absent | Historical authoritative location recorded by the owner decision, README and vendor note |
| `C:/Devstuff/GameDev/IWSDK/sprite-lab/` | Git root is the parent IWSDK repository | Sprite pipeline project directory; not a separate Git checkout |

The two IWSDK roots above were verified on the current machine and have different
HEAD commits and working-tree states. Neither contains a `creature-kit` checkout.
The local `C:/LLM/IWSDK/` path is not evidence about the owner's original
machine; its AICC agent and repository inventory are described below.

A focused current-machine path check confirms there is no separate
`tree-kit/`, `flora-kit/` or `creature-kit/` checkout beside Atlas under
`C:/Devstuff/GameDev/IWSDK/`; `sprite-lab/` is a directory in the parent IWSDK
repository. The original-machine AICC inventory separately recorded Tree Kit,
Flora Kit and Creature Kit as independent Git roots. These are two distinct
facts about two machines, not evidence that those original checkouts are
available locally now.

At the 2026-10-23 local audit, `C:/Devstuff/GameDev/IWSDK/` was one commit
ahead of its locally recorded `origin/main`: `c71d672064140677b835771817be1d13a6325959`
(`Add bounded Atlas spacecraft kit authoring`) over
`2e6384db8a18ff160efd5020b13941c31e3e35ca` (`Route agents across IWSDK
projects`). This is a local ref comparison only; no remote query was made, so
it does not establish whether that commit is absent from the server. Preserve
the commit and its dirty working files during the lab ownership audit.

A follow-up bounded depth-6 scan of `C:/Devstuff/GameDev/IWSDK/` and
`C:/LLM/IWSDK/` found four Git roots: those two IWSDK checkouts, Atlas and
Civilization Lab. It found no separate Tree Lab or Creature Kit checkout.
The Devstuff IWSDK root also has a local `feature/atlas-spaceship-kit` ref at
the same commit as `main`; this is a branch, not another worktree. This scan
describes only these two current-machine trees and cannot establish what exists
on the original machine.

The current Civilization Lab sibling checkout has 17 modified tracked files and
20 untracked files, on `main` at `350d327` (also the locally recorded
`origin/main`), with one worktree. Its Git history is shallow (`.git/shallow`
exists). The original-machine read-only inventory confirms that its separate
Civilization checkout is clean on that exact same commit. It reports eleven
ancestor commits present in both original-machine `main` and `origin/main` but
missing from this shallow clone. Because both checkouts share the same tip
commit, their committed current file snapshots match; the current machine's 17
tracked modifications and 20 untracked files are separate in-progress work and
must be preserved. The inventory did not contact the remote, so remote
availability of the missing history is unverified.

Follow-up local-only inventory on 2026-10-23 found no additional refs,
worktrees, stashes, reflog commits or unreachable objects in this Civilization
Lab checkout. The only reflog entries are the 2026-10-17 GitHub clone; the
shallow boundary is the visible `main` commit itself. `main` and `origin/main`
both point to `350d327360664777fe8682571248a74f14ac1a7f`. Its raw commit metadata
names parent `660f3d9b149434977b10d2e5eef7b1681f56d34b`, absent from this clone
but preserved in the original-machine repository history. The 17
tracked modifications total 308 insertions and 42 deletions. The 20 untracked
files include annual-body export code/docs plus 18 tests for annual arrival,
workers, policy checkpoints, history boundaries/cache/identity/phase,
refinement budgets and report filenames. This proves meaningful uncommitted
Civilization work exists here. The original machine has no corresponding dirty
working files; its clean checkout preserves the missing ancestor history. Do not
reset or clean the current checkout.

`civilization-lab/AGENTS.md` calls this a local-Git-only project and forbids
pushes, remotes being added, deployment and previews. The present checkout
nevertheless has an `origin` URL and an `origin/main` tracking ref because it
was cloned from GitHub; do not push, change that remote, or treat the clone as
proof of the original machine's canonical repository. The local dirty work is
not committed at this checkout. The completed original-machine inventory found
one Civilization worktree, no stashes and only `main`/`origin/main` at the same
tip. It did not query the remote or change either machine.

Atlas has zero Git submodules/gitlinks and one primary worktree on `main`.
Its `vendor/creature-kit/`, `vendor/creature-kit/package/`,
`public/animal-lab/`, `src/spaceship-lab/`, `assets/spaceship/` and
`public/assets/spaceship/` all resolve to the Atlas Git root. A directory named
`vendor`, `package` or `lab` does not make it a subrepository.
At this audit, the new SpaceshipLab page and source modules (`spaceship-lab.html`,
`src/spaceship-lab.ts` and `src/spaceship-lab/`) are untracked in Atlas, so they
are present in the working directory but absent from its committed Git history.
They must be explicitly preserved before any clean checkout or worktree change.

The earlier topology audit recorded 447 modified tracked files and 95 untracked
status entries. A previous refresh counted 459 modified tracked files and 574
untracked status paths; the latest refresh above counts 462 modified and 379
untracked status paths. Top-level `.codex-*before*` directories
are preservation snapshots, not lab projects. The large dirty checkout needs
explicit change grouping before integration or release. Do not delete snapshots
or remove the primary worktree as a substitute for that review.

## What the 18 Lab Center cards count

The count is **cards in `lab-center.html`**, including archived tools and a
reference-only card. It is not a count of independent projects or repositories.

| Delivery kind | Cards | Meaning |
|---|---:|---|
| Atlas Vite entry | 13 | 12 current/reference tools plus Archived Creature Lab; all built with Atlas |
| Creature Kit public artifact | 3 | Animal Lab, Animal Population Benchmark and Archived Planet Inspector |
| External repository link | 1 | Civilization Lab; no hosted simulation UI is implied |
| Same-page archive reference | 1 | Legacy Fauna LOD Experiment; not a shipped interactive lab |
| Total | 18 | Source card inventory |

The 13 Atlas entries are:

| Card | Entry source | Ownership / status |
|---|---|---|
| Biome Lab | `biome-lab.html` | Atlas reference scene |
| Biosphere Lab | `biosphere-lab.html` | Atlas species/history tool |
| Cloud Lab | `tests/cloud-comparison.html` | Atlas controlled rendering fixture |
| Temporal Transit | `time-machine-lab.html` | Atlas temporal navigation tool |
| Tree Asset Lab | `tree-asset-lab.html` | Atlas development tool |
| Tree Capture Comparison | `tree-impostor-lab.html` | Atlas development tool |
| Tree Reference Comparison | `tree-reference-lab.html` | Atlas reference tool |
| Existing Impostor Comparison | `tree-impostor-reference-lab.html` | Atlas reference tool |
| Thin-leaf Lighting | `leaf-transmission-lab.html` | Atlas lighting fixture |
| Ship Lab | `ship-lab.html` | Atlas standalone freighter and custom-ship blueprint tool |
| SpaceshipLab | `spaceship-lab.html` | Ship sandbox modules in `src/spaceship-lab/`; currently an Atlas build entry |
| Civilization Observation Review | `civilization-observation-lab.html` | Atlas local-JSON review tool; distinct from the simulation repository |
| Archived Creature Lab | `creature-lab.html` | Earlier Atlas-owned animal interface; distinct from current Animal Lab |

All 13 have explicit entries in `vite.config.ts`'s Rollup input map. The legacy
Fauna LOD card links to Lab Center's reference notes for
`tests/fauna-body-lod-lab.html` and `.mjs`; its historical data is not a hosted
interactive entry. Other developer fixtures and reports are outside this card
count. Lab Center itself, the game and guide chapters are also excluded.

## Animal Lab and Creature Kit

Creature Kit owns the current Animal Lab application (`apps/creature-lab` in
the Kit source tree) and shared creature library. Atlas ships its built Lab
files under `public/animal-lab/`. These are vendored artifacts, not the Kit
working repository. The archived `creature-lab.html` at Atlas root is a separate,
Atlas-owned interface despite its similar name.

The local `VENDOR.json`, `PACKAGE.json` and `LAB.json` receipts all declare
Creature Kit **0.11.1**, commit
`e79709e6b29e5dfd6b71c9b8789104ae6a27bd14`, license `UNLICENSED`:

- `vendor/creature-kit/VENDOR.json`: 89 source/fixture paths copied at their
  original Atlas paths, with LF-normalized hashes and Kit ownership.
- `vendor/creature-kit/PACKAGE.json`: 146 built-package files and 54 source
  records. Atlas's `#creature-kit/planet` import resolves to this local package's
  versioned `dist/planet-v1` entry.
- `vendor/creature-kit/LAB.json`: 17 Lab artifacts and 24 source records,
  including the three Lab Center destinations `index.html`, `benchmark.html`
  and `planet-skin.html`. The receipt also includes `creature-lab.html`; it is
  not an additional Lab Center card.

Matching receipt versions establish the declared pin, not current hash
integrity. An earlier read-only `npm run check:creature-kit` check reported 32
vendored-source drift entries against `VENDOR.json`. The latest check on
2026-10-23 reported 33 and changed no files; no Animal Lab receipt drift was
reported. Both documented/default Kit paths are absent, so a canonical Kit
checkout must be located or restored before reconciling these differences or
treating Atlas's copies as authoritative Kit work.
`CREATURE_KIT_DIR` or an explicit `--kit` argument can select another location.

The owner confirms that AICC agent
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2` is on the machine where the project
started. A later read-only AICC gateway query reached that source as
`DESKTOP-N09QOSU` (`src-192-168-50-131-5200`), with the session alive and idle
in `C:\LLM\IWSDK`. See the dated evidence below. The earlier conclusion that
this session had no AICC connector is superseded. A later read-only Git
inventory was completed by that source agent; its exact evidence and scope are
linked below. No Git remote was contacted, and no repository state was changed
on the source machine.
Before changing ownership, deleting worktrees or creating replacement repos,
preserve each checkout and review the recorded paths and refs. The inventory
captured, for each Git root:
`git rev-parse --show-toplevel`, `git rev-parse HEAD`,
`git rev-parse --is-shallow-repository`, `git remote -v`,
`git worktree list --porcelain`, `git for-each-ref --format="%(refname) %(objectname)"`,
`git status --porcelain=v1 -uall`, `git stash list`,
`git reflog show --all --date=iso-strict -30`, and
`git ls-files --others --exclude-standard`. Also identify ignored source/assets,
linked-worktree `.git` files and their common Git directories, and whether the
Creature Kit pin `e79709e6b29e5dfd6b71c9b8789104ae6a27bd14` exists there. The
Atlas drift check is not evidence that the 32 files are wrong: they may be
legitimate local work or a newer source snapshot. Preserve them until they can
be compared with the original-machine Kit checkout and Civilization Lab
inventory.

For a comparable local Git snapshot, run
`node scripts/git-repository-inventory.mjs --root <repository-path>` from an
Atlas checkout that contains this helper. Copy or merge the helper into the
original-machine checkout before using it there. It prints refs, remotes,
worktrees, shallow state, status paths, stashes, reflog/history summaries and
diff stats without contacting remotes or changing the checkout. Inventory
schema 2 adds a `worktreeInventories` entry for every listed worktree, including
its own path, branch/HEAD, linked git directory, tracked/untracked status, diff
stats and collapsed ignored directories. This makes local edits in M5-style
linked worktrees visible instead of reporting only the primary checkout.
Missing or prunable worktree paths are retained as unavailable entries. Shared
refs, remotes and stashes remain repository-common metadata. Ignored paths are
collapsed at directory boundaries, and the report records paths rather than
file contents. Inspect ignored source/assets separately and preserve
uncommitted, untracked or ignored files before reconciliation; this report is
inventory evidence, not a backup.

To check whether specific historical commits exist in that local object
database, repeat `--check-commit <hex>` for each ID. The JSON
`commitChecks` entries report the requested abbreviation, whether Git can
resolve it as a commit, and its full object ID when present. This is local
object lookup only; it does not fetch or alter refs. For the Civilization Lab
recovery leads, use:

```powershell
node scripts/git-repository-inventory.mjs --root <civilization-repo> `
  --check-commit f034d7b `
  --check-commit e6b2fd6 `
  --check-commit 660f3d9b149434977b10d2e5eef7b1681f56d34b
```

The parent workspace also contains `.pi/subagent-schedules/01a143bf-dcd8-739e-ab16-0701c31acabe.json` with two enabled weekly schedules: `oSM5GlBiHO` (“Weekly improvement cycle”) and `D5g8ZZTv0p` (“Correct nested repo loop”). The recorded runs were 2026-10-19 and next runs are 2026-10-26. Their prompts call for isolated worktrees; the second explicitly targets nested Atlas. This proves the schedules are configured, not that an agent or worktree is currently running. No scheduler setting was changed.

A follow-up local Git audit found Civilization Lab still has exactly one worktree, no stashes, and only `main`, `origin/main` and `origin/HEAD` at `350d327`. Its reflog records only the clone on 2026-10-17. This shallow clone alone could not establish the original-machine state; the completed AICC Git inventory below supersedes that uncertainty and records the original checkout as clean at the same tip, with eleven missing ancestor commits.

Inventory schema 2 was also run against the present sibling checkout. It confirms
one available worktree (`main` at `350d327`), 37 dirty status paths, 20
untracked files, no stashes, and all three documented M5 recovery commits
absent from this shallow object database. The extra `worktreeInventories`
section records each worktree's independent status, diff stats, untracked files,
ignored directories and linked git directory; this checkout has no linked Civ
worktree. The original-machine inventory below shows that the original checkout
is clean at the same tip, so this dirty M5 state is local to the Devstuff
checkout.

The shallow checkout contains two useful historical recovery leads in
`civilization-lab/docs/m5-round3-2026-10-07.md`: branch
`m5/colony-2` in worktree `civilization-lab-wt/m5-colony-2` based on
`f034d7b`, and branch `m5/colony-2-semantics` in worktree
`civilization-lab-wt/colony-2-semantics` based on `e6b2fd6`. The evidence
report `civilization-lab/docs/evidence/m5-policy-panel-2026-10-13.md` records
source commit `660f3d9b149434977b10d2e5eef7b1681f56d34b`. These commit objects
are absent from this shallow checkout; the documents establish that the branch
and worktree names were used, not that they still exist. The completed
original-machine inventory found these commits within the eleven missing
ancestors. No commits or files were copied into the current checkout during
that audit.

A second read-only audit searched the Civilization Lab's local recovery notes for
additional branch and commit leads. The notes cite `m5/round-1` at `787deec`;
`m5/round-2` at `efeeb37` with follow-up commits `2fcc589` and `16fb370`;
`scenario/neighbours-doom` at `3dbbb4e`; `scenario/evacuation-doom` at
`e735dbd`; `hygiene/determinism` at `99527f4`; and
`scenario/doomed-ensemble` at `40c8bd2`. The M5 panel evidence names
`660f3d9b149434977b10d2e5eef7b1681f56d34b` as the parent of current commit
`350d327`. All cited objects are absent from this shallow checkout. The branch
names and commits are leads recorded in local documentation, not proof that
corresponding refs or worktrees survive on the original machine. The completed
inventory confirms the commit objects are preserved in original-machine
Civilization history. Preserve the Git common directory, every worktree, dirty
files, untracked files and relevant ignored source/assets before considering
recovery or migration.

### Original-machine AICC read-only inventory · 2026-10-23

Using the documented AICC gateway and already configured credentials, the
read-only source query identified agent
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2` on `DESKTOP-N09QOSU`, source
`src-192-168-50-131-5200`, under `C:\LLM\IWSDK`. A direct source session query
reported `alive:true`, `state:idle`; the gateway's cached session row had said
`alive:false`, so the direct source result is authoritative. No message was
sent to the agent.

The original filesystem exposes separate `civilization-lab`, `creature-kit`,
`tree-kit`, and `flora-kit` directories, plus `civilization-lab-wt`,
`creature-kit-wt` and `universe-atlas-wt` containers. `/api/git-files` returned
291 Civilization paths, all of which also exist by name in the current
Civilization checkout; there are zero original-only names in that listing.
`creature-kit` returned 209 names, `tree-kit` 69 and `flora-kit` 18. The
`civilization-lab-wt` directory showed no visible child directories; `/api/folders`
omits dot directories, so this is not proof of emptiness. The Kit/worktree
directory names establish locations only, not that each is a Git root or a
registered Git worktree.

These listings used authenticated GET requests to `/api/sessions`,
`/api/folders` and `/api/git-files`. The latter runs `git ls-files --cached
--others --exclude-standard`, merging tracked and nonignored untracked paths;
it omits ignored paths and does not expose file bytes, HEAD, refs, remotes,
status, stashes, reflogs or worktree registration. The current Civilization
checkout has 20 additional names, all untracked locally. Filename overlap does
not establish equal content, clean status or equal Git history. `/api/files`
denied browsing `C:\LLM\IWSDK` because it is outside configured file-share
roots; no files were downloaded. No remote commands, fetches, pushes or
Git/filesystem changes were made.

To resolve history and working-tree differences, the next safe step is an
explicitly authorized, read-only Git inventory on the original machine for
`civilization-lab`, the worktree container, `creature-kit`, `creature-kit-wt`,
`tree-kit` and `flora-kit`. Check each worktree's HEAD/status and registered
worktrees, plus the documented Civilization recovery commits `787deec`,
`efeeb37`, `2fcc589`, `16fb370`, `f034d7b`, `e6b2fd6`, `3dbbb4e`, `e735dbd`,
`99527f4`, `40c8bd2` and `660f3d9b149434977b10d2e5eef7b1681f56d34b`. Preserve
all dirty, untracked and ignored source/assets before any reconciliation.

The existing consumption contract is documented in
`docs/creature-kit-consumption.md`: edit and commit Kit-owned sources in Kit,
then sync into Atlas. `npm run update:creature-kit -- --kit <checkout>` uses
`scripts/sync-creature-kit.mjs --write`; it preflights committed source bytes,
builds the package and independent Lab, and updates the receipts and artifacts
together. `npm run check:creature-kit -- --kit <checkout>` checks drift without
requesting an update. The read-only check ran on 2026-10-23 and found the drift
described above; `--write` was not run.

## Tree tools: an existing project, but no separate local tree-lab repository

Tree creation already exists in the parent **IWSDK assetctl project**:
`tools/assetctl/tree-authoring.mjs` preflights authoring inputs, the named Blender
operations use `tools/assetctl/blender/tree_*.py`, and `tree-reference.mjs`,
`tree-reference-family*.mjs`, `tree-foliage-mips.mjs` and `tree-impostor*.mjs`
provide reference generation and processing. The Atlas tree lab pages inspect
and compare assets; they are not the entire authoring pipeline.

`C:/Devstuff/GameDev/IWSDK/tools/assetctl/vendor/ez-tree/` is an upstream source
snapshot, not its own checkout. Its `vendor-manifest.json` records the EZ-Tree
repository, MIT license and revision
`dcf309bd86bd521083d9c70f01f2de45fdc7c457`. Its Git root is IWSDK. This does
not establish that another machine or unrelated directory lacks an EZ-Tree
checkout.

No independent tree-lab Git root was found in the bounded scan of the two
workspace trees `C:/Devstuff/GameDev/IWSDK` and `C:/LLM/IWSDK` through six directory
levels, excluding dependencies, build/review output, assets and preservation
snapshots. This is a local workspace finding, not a full-disk search.

Atlas tree labs share source modules with the game: for example,
`tree-asset-lab.ts` imports `tree-asset.ts`, `tree-allometry.ts`, `render-profile.ts`
and `fauna-review-lighting.ts`; capture/reference pages also import foliage,
impostor and pinned Three.ez reference modules. Moving only their HTML or page
entry files to another repository would leave unresolved ownership/dependency
boundaries. The parent assetctl path and Atlas renderer are already different
Git ownership domains, connected by delivered assets.

## Build and release boundaries

Atlas's `npm run build` is `tsc --noEmit && vite build`. It builds the explicit
local entry pages and guide, and includes `public/animal-lab` static files in
the same `dist/` website. Its public Kit import is local to Atlas; the build
does not require a sibling Kit checkout. Markdown documentation is emitted only
when listed by the existing Vite publishing plugin.

The shared parent `release.ps1 universe-atlas` builds Atlas and publishes its
complete `dist/`; there is no per-card release unit in this flow. The parent
`release-site.ps1 -IndexOnly` updates the shared landing page separately.
Repository separation alone would not change this deployment boundary.
`guide/publishing.html` requires reviewed committed source and a clean working
tree before release, while the script itself does not enforce that condition.

Civilization Lab has its own Node package, scenario tooling and tests; its
`package.json` has no browser `build` script. Atlas's Observation Review imports
local JSON under the integration contract; that is not a connected simulation
provider. A Civilization Lab source change is not automatically incorporated
in Atlas or published by an Atlas release.

The annual body export now carries an `eventsDigest` declaration. Atlas accepts
both the original provenance shape and the new shape, retains the optional
digest, and keeps `provenanceVerified:false`; this is compatibility metadata,
not independent authentication of the Civilization Lab payload. The Observation
Review browser regression loads the new declaration through the page UI and
keeps the established replacement, clear and pagehide behavior covered.

## Recommended boundary and migration order

Recommendation from the observed dependencies: use **separate domain projects
with versioned delivery contracts** for Creature Kit, Civilization Lab and
SpaceshipLab. Keep Atlas's game integration, temporal navigation and renderer
comparison fixtures with Atlas. Keep tree asset production in assetctl while
its reusable tree contract is clarified; create a separate tree project only
for a deliberate authoring/library boundary, rather than one repository per
comparison page.

| Integration option | Consequence for this workspace | Assessment |
|---|---|---|
| Existing vendored, pinned delivery | Atlas builds from one checkout; updates explicitly carry source version, hashes and artifacts. Requires a reliable sync and ownership discipline. | Preserve for Creature Kit; use this model for other offline domain deliveries where appropriate. |
| Git submodule | Pins another repository commit under one directory, but does not build it, resolve page cross-imports, supply generated artifacts or deploy it. Fresh checkouts and release preparation gain a recursive checkout step. | Useful only for a chosen source dependency with an explicit build contract; no blanket conversion of lab pages. |
| Separate repos with package/artifact release integration | Each domain can work/release independently; Atlas adopts an explicit version and can continue to publish one coherent static site. Requires entrypoint/schema compatibility and receipts. | Target for independent domain systems; hosting can remain combined initially. |
| Direct sibling imports / local package links | Builds depend on local paths and sibling state; worktrees can resolve different files. | Conflicts with the existing self-contained Atlas consumption contract. |

Proposed sequence; no repository move has been performed:

1. Establish the current ownership map and review the accumulated dirty work by
   owner, including any Kit-owned files changed inside Atlas. Locate/restore the
   canonical Creature Kit checkout and reconcile those changes against its pin.
2. Keep Creature Kit's app/library release and Atlas's receipt update as explicit
   steps. Record which source commit and artifact version Atlas adopts.
3. Extract SpaceshipLab first when repo migration begins: its current modules
   already have no Atlas world/civilization/fauna imports. Give its ship state,
   deterministic generation, asset provenance and future Atlas adapter explicit
   contracts, then deliver a pinned package/browser build to Atlas. Its current
   separate sandbox has not yet become a separate repository.
4. Keep Civilization Lab as its existing repository and integrate through the
   declared observation/environment schemas. Distinguish authoring/simulation
   releases from Atlas's import/review and eventual runtime provider.
5. Define a shared tree package or asset manifest boundary before considering
   extraction of tree authoring or lab UI. Preserve the existing assetctl path,
   briefs, licenses, hashes and Atlas runtime acceptance gates through migration.
6. Add per-domain release records and an Atlas adoption step before changing the
   deployment topology. Each repository's bounded task worktrees should close
   after its work has been integrated and preserved; the primary checkout is not
   a disposable task worktree.

## Evidence and scope

Observed sources: `lab-center.html`; `scripts/lab-inventory.mjs`;
`vite.config.ts`; Atlas and Civilization Lab `package.json`; the three Creature
Kit receipts; `scripts/sync-creature-kit.mjs`, `creature-kit-package.mjs` and
`creature-kit-lab.mjs`; `docs/creature-kit-consumption.md`; Atlas README and
`guide/publishing.html`; parent `DEPLOYMENT.md` and assetctl tree sources.

`git rev-parse --show-toplevel` established the listed roots;
`git worktree list --porcelain`, `git submodule status` and the index gitlink
inventory established Atlas's local topology. `node scripts/lab-inventory.mjs`
returned `ok:true` with the 17 rows above: local source/Vite/receipt-path wiring
and nearest local-source Git-root lookup. The current Lab Center source paths
all resolve to the Atlas Git root. This identifies where the delivered files
currently live; it does not establish canonical ownership, so it does not turn
the vendored Creature Kit or Animal Lab deliveries into Atlas-owned source
projects. External availability, artifact hash integrity, build success,
runtime behavior and live deployment were not checked. No repository moves,
repo creation, commits, pushes or deployments were performed for this audit.

## Original-machine Git inventory · verified 2026-10-23

The owner approved a read-only AICC inventory on `DESKTOP-N09QOSU`. It confirms
separate Civilization Lab, Creature Kit, Tree Kit, Flora Kit and Universe Atlas
Git roots, plus the parent IWSDK root. Civilization's earlier commit history is
present on that machine, although the current shallow clone lacks it; the
source-machine Civilization worktree itself is clean. Creature Kit has 24
worktrees, Tree Kit and Flora Kit each have their own clean checkout, and Atlas
has 50 worktrees with four dirty checkouts. Creature Kit and Atlas also retain
unreachable and reflog-only commits. The original Atlas main/feature heads and
three dirty linked worktrees are missing from this machine's Atlas object
database. Exact roots, all reported dirty paths, SHAs and caveats are in
[`original-machine-git-inventory-2026-10-23.md`](original-machine-git-inventory-2026-10-23.md).

This inventory establishes repository topology and preservation candidates;
it does not establish current remote availability or canonical product
ownership. No files, assets, or Git state were changed on the source machine.

## Follow-up AICC identity and current-host audit · 2026-10-24

The retained coordinator rollout
`C:\Users\Caldor\.codex\sessions\2026\10\23\rollout-2026-10-23T06-08-34-01a166f2-3eb1-7130-a4f7-4ba2b0bbc28f.jsonl`
binds the read-only inventory to the requested AICC session
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2`: it records selecting the source
`src-192-168-50-131-5200`, sending that exact session the inventory task, then
peeking the same session's terminal. The captured terminal printed
`COMPUTER=DESKTOP-N09QOSU` and `PWD=C:\LLM\IWSDK`, and showed the Civilization
checkout at `350d327` with `shallow=false` and clean status before the
completion marker. Thus `DESKTOP-N09QOSU` is the historically observed AICC
source, while `DESKTOP-4CE4B1R` is the current local audit host. The identical
Windows path on two machines does not imply a shared filesystem. This is
historical evidence from 2026-10-23, not a live source-machine check.

The separate session-list metadata artifact points to a Codex session created
2026-07-01 with folder `C:\LLM\IWSDK`; it contains no Git details and does not
override the later coordinator rollout and terminal capture. No current AICC
source tool was available for a fresh recheck.

The recorded original Civilization worktree was clean, full-history, and had
no other discovered Civ worktree, stash or unreachable object. The observed
gap was the current clone's missing ancestors, not confirmed uncommitted Civ
work on the source machine. The source inventory did not inspect ignored
`out` or `.agent-scratch` contents, so those remain outside that conclusion.

After the local history recovery, fresh observation on 2026-10-24: Atlas has
1,758 dirty status paths (466 modified, 1,292 untracked), Civilization Lab has
40 (17 modified, 23 untracked), and the parent IWSDK has 58 (24 modified, 34
untracked). Each has one worktree. Atlas has zero gitlinks. The local Civ
checkout is no longer shallow; its recorded parent
`660f3d9b149434977b10d2e5eef7b1681f56d34b` now exists in the object database.
The 40 current dirty Civ paths remain separate work and must be preserved.
The earlier source-machine inventory reports that parent and ten other
ancestors present in the clean original checkout. Treat this as a history gap
in the local shallow clone; it is not evidence that uncommitted source-machine
Civilization work was lost. Preserve the current 40 local status paths.

The ownership recommendation remains separate domain repositories with
versioned, commit-pinned package or asset deliveries into Atlas. Do not convert
the labs wholesale to submodules: zero current gitlinks and the existing
Creature Kit receipt/sync contract favor reproducible artifact adoption while
keeping a fresh Atlas build self-contained. No repository, worktree, ref,
remote or delivery was changed during this follow-up.

### Current-host structure and status refresh · 2026-10-24

A further local read-only scan finds exactly three Git roots beneath this
workspace: parent IWSDK (`c71d672`, 24 modified + 40 untracked paths), Atlas
(`13b6937`, 466 modified + 1,337 untracked paths) and Civilization Lab
(`350d327`, 17 modified + 23 untracked paths). All are full-history, have one
registered worktree and zero submodule gitlinks. `sprite-lab/` is part of the
parent IWSDK repository. No separate Creature Kit, Tree Kit or Flora Kit
checkout is present on this host. A different `C:\LLM\IWSDK` checkout also
exists on this host, but it is not the original machine's filesystem.

The original AICC machine still represents a separate preservation task: its
Atlas main and feature tips plus three dirty linked-worktree tips are absent
from this Atlas object database. Seven untracked parent-workspace documents
and dirty Atlas/Creature worktree paths were recorded there, but their contents
were not transferred by the inventory. No live AICC source session or current
filesystem access is available in this audit. Keep the existing
separate-project/versioned-delivery recommendation provisional until those
originals are preserved and their contents compared. This refresh changed no
files or Git state outside these notes.

### AICC candidate-object comparison · 2026-10-24

A subsequent read-only comparison checked every original-machine unreachable
candidate against all four accessible current-host Git databases (`C:\LLM\IWSDK`,
the parent IWSDK root, Atlas and Civilization Lab). All 114 Atlas commit IDs
and all 9 Creature Kit commit IDs are missing from every database; the
reflog-only IDs are subsets of those sets. No current Creature Kit, Tree Kit
or Flora Kit checkout is available here, so their original authoring trees
cannot be inspected. The historical inventory reports no unreachable or
reflog-only Civilization commits, and all eleven formerly absent Civ ancestors
are now present in its full local history. No remote was queried. The original
machine remains inaccessible, so the missing Atlas/Kit IDs remain recovery
candidates with unknown file contents and uniqueness. Preserve the source
machine worktrees and existing local dirt before moving repository ownership.

### Civilization shallow-history recovery · 2026-10-24

After this inventory, a read-only `git ls-remote origin HEAD refs/heads/main`
reported both remote refs at `350d327360664777fe8682571248a74f14ac1a7f`, the
same tip reported by the source-machine inventory and the local checkout. Ran
`git fetch --unshallow origin` to recover the recorded history. All eleven
source-inventory ancestor commits are now present locally and
`git rev-parse --is-shallow-repository` returns `false`. The Civ branch tip and
its 40 dirty working-tree paths remain unchanged. The previously noted gap was
truncated local history; no evidence indicates uncommitted Civilization work
was left only on the original machine.

This does not freshly inspect the original machine's other repositories or
identify the contents of its Atlas and Creature Kit unreachable commits.

### Original Civ ignored-file follow-up · 2026-10-24

The owner pointed out that the original-machine AICC session
`c0385eaa-2974-4dd2-a09d-1bb1e49007d2` might contain Civilization work omitted
from Git. A fresh read-only request confirmed the exact session was alive on
`DESKTOP-N09QOSU`, then inventoried the ignored `out/` and `.agent-scratch/`
paths in `C:\LLM\IWSDK\civilization-lab`. It reported 210 ignored files (187
under `out/`, 23 under `.agent-scratch/`) and 40 source/code-like files. The
source agent reports 37 of those code-like files match blobs in reachable
`HEAD` history. Three reported scripts do not:

| Original-machine path | Bytes | Source-agent-reported SHA-256 |
|---|---:|---|
| `out/m4c-docs.py` | 10,871 | `26659dc3cb569b6a5ab3b6d122f86eae1a55e4c3843a243c782a3f432928dfbe` |
| `out/m4d-render-doc.py` | 9,805 | `4f9a87f54eaed60dfec10c960191fbc68b83570a843b7fb60ec50abc491c0e95` |
| `out/refinement-mutation-proof.mjs` | 1,324 | `459f5a9c84e43dae39aabe333400e3df8c953a1049e5777d1660b8c0e26f097b` |

The coordinator independently hashed all 336 files in the current Civ checkout
(tracked, untracked and ignored) and all 544 blobs reachable from its 47-commit
HEAD. None matched the three reported hashes, and none of the three paths
exists there. This establishes original-only files by path/hash comparison,
not that they are finished features or should be merged. The source agent
reported no `.git` markers, scan errors, or additional Civ refs, commits,
stashes, reflog-only or unreachable objects. The full metadata transcription
had two malformed hashes among unrelated artifacts; keep its file-level hashes
provisional until the three source scripts are directly revalidated.

The source session was asked for a read-only description of the three scripts'
purpose, dependencies and references. No file contents were transferred or
run, and no Git state, worktree or remote was changed. The two Python scripts
are one-off generators for the report `docs/m4-plausibility.md`; all four JSON
inputs and that Markdown output exist in the current Civ checkout with matching
sizes and SHA-256 hashes. The mutation harness's `out/refine-cell.original.mjs`
backup is among the code-like files reported to match reachable Git history.
Thus the inspected outputs/evidence are already present; the only unmatched
files are the three diagnostic scripts. The mutation harness has source-writing
side effects, and its recorded backup size differs from current
`src/refine-cell.mjs`; do not run or adopt it without repair and review. Preserve
the original checkout and defer ownership changes until this review is complete.

### Repository-boundary decision refresh · 2026-10-24

The SOL structure audit and a fresh local inventory resolve the earlier
ownership question. `civilization-lab` is an independent sibling Git repository,
not nested in Atlas or the parent IWSDK Git history. Its current `main` and
`origin/main` are `350d327`; the checkout is full-history with 47 reachable
commits, and all eleven previously missing ancestor commits are present. The
former gap was shallow local history, not a missing Civilization feature branch.

Current local working state is substantial and must be preserved: Atlas has
1,979 changed paths, Civilization Lab has 17 modified tracked files and 30
untracked paths, and parent IWSDK has 64 changed paths. In particular, the Civ
changes include uncommitted implementation, tests, and an annual-body export;
they are separate from Atlas work. The three unmatched original-machine Civ
scripts remain extra ignored diagnostics, not a missing simulation branch. Their
inputs and report output are present locally. Do not run the mutation harness;
its source-writing behavior and backup mismatch are documented above.

The current Atlas Lab Center inventory has 18 entries: 17 local paths resolve
inside the single Atlas checkout and one Civilization Lab link is external.
Atlas has zero submodule gitlinks. This is a count of Lab Center entries, not a
claim that every entry is an independent product. The original machine also
has independent Creature Kit, Tree Kit, and Flora Kit repositories; none of
those checkouts exists on this host. Atlas's tree asset, capture, and reference
comparison pages remain Atlas-owned tools until Tree Kit's delivery boundary is
defined. SpaceshipLab is also Atlas-local today.

Decision: keep independent domain projects in separate Git repositories, then
consume released, commit-pinned packages or asset artifacts through explicit
receipts and sync steps. Treat “sub-repo” as an ownership boundary, not an
automatic Git submodule. Use a submodule only if a specific source dependency
needs to live inside Atlas and has a documented build and delivery contract;
it would not by itself solve artifact generation, integration, or deployment.
No repository migration or Git-state change was performed in this audit.

After creating the preservation snapshot for this structure audit, the Atlas
working tree contains 1,980 changed paths. The 1,979 count above was measured at
the beginning of the audit before that additional snapshot path was created.

### Live current-host topology refresh · 2026-10-24 · Pass 227

Read-only refresh from `C:\Devstuff\GameDev\IWSDK` and its two sibling
projects, before this pass's preservation snapshot:

| Git root | Branch / HEAD | Working-tree paths | Worktrees | Boundary |
|---|---|---:|---:|---|
| IWSDK | `main` / `c71d672064140677b835771817be1d13a6325959` | 64 | 1 | Parent tools and shared assets; no gitlinks |
| Universe Atlas | `main` / `13b6937db15416ddfdb37d366707abc6edf59aa1` | 2,206 (474 modified, 1,732 untracked) | 1 | Atlas-owned checkout; no gitlinks |
| Civilization Lab | `main` / `350d327360664777fe8682571248a74f14ac1a7f` | 47 (17 modified, 30 untracked) | 1 | Independent sibling repo; full history, not shallow |

`node scripts/lab-inventory.mjs` returned `ok:true`: 17 Lab Center entries,
including 12 Atlas Vite inputs, three receipt-listed public artifacts, one
same-page archive link and one external Civilization Lab link. Sixteen local
paths resolve to the Atlas checkout. There are no Atlas gitlinks, and the
inventory found one local checkout. These numbers describe navigation and
delivery wiring; they do not mean that the 16 paths are separate lab repos.
The parent IWSDK checkout likewise has one registered worktree and no gitlinks.

The old-machine AICC inventory remains a distinct evidence source: it recorded
independent Creature Kit, Tree Kit and Flora Kit roots on that machine. The
current-host top-level checkout has no sibling `creature-kit`, `tree-kit` or
`flora-kit` directories; `sprite-lab` remains within the parent IWSDK Git root.
This refresh neither accesses the old machine nor recovers any of its Git
objects. See [the original-machine inventory](original-machine-git-inventory-2026-10-23.md)
and the AICC session follow-up above for the reported source-machine state.

The repository-boundary recommendation is unchanged: keep each domain project
independently versioned and deliver reviewed, pinned artifacts or packages into
Atlas with receipts. A submodule is an option only for a demonstrated source
checkout dependency, not a way to make an existing Atlas page independently
owned. This pass only updates this map and the improvement-loop handoff; it does
not migrate repositories, create submodules, or change Git refs. Snapshot of
both handoff files before editing: `.codex-lab-topology-status-before-20261024-pass227/`.

### AICC source availability recheck · 2026-10-24

The original AICC machine is online, but the recorded Codex session is offline
and cannot be resumed. Read-only gateway metadata confirms the project roots
and worktree-container directories still exist; it does not expose Git heads,
refs, dirty-file contents, ignored files, or object databases. The Civ
nonignored path-name list is fully represented by the current Civ checkout,
while the historical Civ-only ignored scripts remain diagnostics whose inputs
and output already match locally. The unresolved preservation risk is Atlas
and Creature Kit: historical inventories identify dirty worktrees and 114/9
unreachable commit candidates, but current contents and uniqueness are not
verified. See the [source-machine inventory](original-machine-git-inventory-2026-10-23.md).

Keep repository restructuring paused until those Atlas/Creature worktrees and
Git objects have been preserved and compared. Current topology still shows
Atlas with 0 gitlinks and 17 of 18 Lab Center entries resolving inside the
Atlas checkout. Separate domain repositories with pinned package/artifact
delivery remain the recommended boundary; submodules are only appropriate for
a specific source dependency with a defined integration contract.

Historical current-host recheck · 2026-10-24: beneath
`C:\Devstuff\GameDev\IWSDK`, the separate Git roots were parent IWSDK
(`c71d67206414`), Atlas (`13b6937db154`) and Civilization Lab (`350d32736066`).
At that time Ship Lab existed only as an Atlas-delivered page. The sibling
`../ship-lab` Git root was created on 2026-10-25 and is inventoried separately
below. No sibling `creature-kit`, `tree-kit` or `flora-kit` checkout exists
here; `sprite-lab` belongs to the parent root. These local facts do not resolve
any original-machine dirty worktree or missing commit candidate.

### Ship Lab delivery boundary · 2026-10-25

Ship Lab is a deterministic freighter/custom-hull editor delivered by Atlas
and also has an independent sibling Git checkout at `../ship-lab`. The two
working trees are not automatically synchronized, and Atlas has no submodule
for Ship Lab. The local `node scripts/ship-lab.mjs build|dev|preview` target
builds Atlas's copy to `dist-ship-lab/`, separately from Atlas's main `dist/`.
It includes Ship Lab, the SpaceshipLab walkthrough, reachable runtime assets
and the spacecraft kit with provenance sidecars.

Freighters provide two internal berths. Small craft can be procedurally
customized and landed after a local hangar approach rehearsal. A custom plan
can be carried as a one-deck walkable interior; expanded mode keeps its room
dimensions independent of the outer craft envelope, within the documented
area, axis and height bounds. Child interiors still require life support and
thrusters and reject nested craft, multiple decks and vertical connectors.
Ship Lab and SpaceshipLab share the procedural craft model. The bundled
Blender spacecraft kit remains separate from these bounded procedural previews.

Multi-deck freighters are walkable when every populated deck connects to the
crew-start deck through validated adjacent-deck hatches. E opens or closes a
hatch; Space crosses an open hatch to a collision-checked landing. Closed
hatches isolate pressure/fire, open and failed-open hatches transfer them, and
closing or repairing a hatch is held while the crew occupies the shaft.
Active-deck room lookup, collision, exposure, camera, repairs, boarding and
checkpoint recovery use the crew's current deck. Legacy checkpoints still
load on the crew-start deck.

Custom craft can be imported from a Ship Lab JSON blueprint. The editor checks
its room graph, powered systems, hull envelope and freighter clearance before
adding it to a berth; the authored one-deck room plan is preserved in the
freighter blueprint. Board from Ship Lab opens that craft's authored interior
when present, then returns to the saved carrier design. A blueprint without a
child interior uses a generated compact layout when its dimensions allow.
Custom craft can also use procedural wing, engine and cargo-pod choices. The
hangar models are bounded procedural previews, not the separate Blender
spacecraft kit, which remains a review candidate rather than production art.
Ship Lab's approach scene and SpaceshipLab's docked-craft view both call
`src/ship-lab/craft-model.ts`, so the same saved craft keeps its hull, wing,
engine and cargo-pod geometry when the player boards it.

Hangar placement and launch update blueprint berth occupancy. Berths reserve a
1 m crew aisle along both sides and ends, and apply the same oriented fit and
placement in the editor and walk-through. Ship Lab now has a local 3D cutaway
approach scene with continuous keyboard and hold controls: reduce range, brake,
align lateral position and heading, then commit the landing only within 0.5 m
range and lateral offset, 0.25 m/s absolute forward and lateral speed, and 5°
heading error. The existing berth checks still apply oriented width, length,
height, mass and occupancy limits. This keeps the hangar entrance reachable
around parked craft; it does not simulate vertical descent, orbital flight,
thrust, a moving freighter, exterior hangar geometry, landing forces or a live
carrier/child-vessel connection. After opening a freighter
blueprint in SpaceshipLab, crew can board a parked craft from its occupied
hangar. A bounded session handoff preserves
the carrier's live systems, crew and saved checkpoint; returning restores the
carrier paused in cutaway. This is a page handoff, not seamless traversal
between two vessels. A craft's live systems, crew, selected compartment and
saved checkpoint are retained for later visits when the player uses Save craft
and return. Child craft cannot contain nested craft. The TARDIS reference in
this checkout is the temporal Time Machine Lab, not a separate spacecraft
project. No local TARDIS spacecraft source was found.

### Independent local Ship Lab snapshot · 2026-10-25

The sibling `C:\Devstuff\GameDev\IWSDK\ship-lab` directory is a separate
local Git root bootstrapped from the Atlas working tree. At this refresh it is
on `main` at `51ad65f5` with 27 changed paths and no configured remote. Its
`source-snapshot.json` records 23 copied source/configuration/runtime-asset
files, Atlas HEAD and dirty state, and SHA-256 hashes; all copied bytes matched
the Atlas source during extraction. The snapshot includes its own pinned npm
dependencies, lockfile and build output. No Atlas file was moved or rewritten:
Atlas continues to build its original copy into `dist-ship-lab/`. The new
repository has local bootstrap history; there is no automatic sync, Atlas
submodule, pinned build receipt or release artifact contract. Treat the two
source trees as independent until a reviewed revision and explicit artifact/
receipt contract are selected. The Atlas copy remains the page built and
delivered by Atlas; the sibling is a separate authoring checkout, not a runtime
dependency.

From the Atlas root, run `node scripts/verify-ship-lab-snapshot.mjs` to compare
the frozen extraction hashes with both current trees and to compare current
Atlas/sibling bytes for manifest-listed files. Its handoff report marks
matches, fast-forward candidates, Atlas-only edits and two-sided divergences;
it never copies files or chooses a canonical repo. At Pass 647 it reports 15
matching paths, one Atlas-only edit and seven paths requiring review because
both trees changed. The expanded-interior design contract is among the matches.

### Current Atlas Lab Center delivery and worktree refresh · 2026-10-25 · Pass 383

The read-only Lab Inventory reports 18 Lab Center entries: 17 local entries
whose nearest Git root is the single Universe Atlas checkout, plus one external
Civilization Lab link. The Atlas index has zero gitlinks, and the inventory
finds no nested lab repository roots. The 17 delivered Animal Lab text files
all match the vendored receipt after the producer's CRLF-to-LF normalization.
No inventory errors or warnings were reported. This describes where current
Lab Center paths are delivered; it does not turn those pages into independently
owned repositories or verify deployment/runtime state.

At pass start, Atlas was on `main` at `13b6937db15416ddfdb37d366707abc6edf59aa1`
with one registered worktree and 3,811 non-ignored changed paths. The pass
preservation snapshot contains three additional files, so that pre-snapshot
count is not the final dirty-path count. Exact post-snapshot inventory evidence
is recorded in the improvement changelog. This refresh is Atlas-local; it does
not re-probe the parent IWSDK or the external Civilization Lab checkout.
