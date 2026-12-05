# Universe Atlas Lab Center

Open [Lab Center](../lab-center.html) for links and short descriptions of the
hosted labs. Atlas's Lab Center button and every field-guide chapter link here.

See the [lab repository and ownership map](lab-repository-map.md) for Git roots,
Creature Kit delivery, tree authoring and the proposed project boundaries.

Each Lab Center card labels its source: **Universe Atlas source** means the
current Atlas checkout, **Creature Kit source · built copy in Atlas** means a
delivered artifact rather than a Kit checkout, and **Separate repository** links
to the external Civilization Lab project. The reference-only card is not a
hosted lab. Every card must include a `data-repo-owner` source label so it can
be found through the source-project filter; Lab Inventory rejects a card that
omits the metadata. “Standalone” describes a tool or scenario; it does not
promise a separate repository.

Creature Kit cards append the version and abbreviated commit from
`vendor/creature-kit/VENDOR.json`; the full pinned commit is available on the
label. This identifies the declared source revision and does not perform a
runtime receipt check or imply that the source checkout is present.

Ship Lab and SpaceshipLab have a separate sibling Git checkout at `../ship-lab`,
but Lab Center links to the copies delivered from this Atlas checkout. Those
copies are not synchronized with the sibling checkout, and the source-project
filter correctly continues to classify the linked pages as Atlas deliveries.
Lab Inventory reports the sibling checkout and the two Atlas delivery paths
separately; this does not establish canonical ownership or synchronization.

The center groups current and reference world tools, temporal navigation,
development tools for trees and lighting, standalone research, and historical
animal interfaces. A development tool is not a certification of the full
planetary renderer. Local tree files remain in the browser; these tools do not
upload them.

Search links use one optional `q` query parameter, one optional `category`
parameter (`worlds`, `rendering`, `research` or `archive`), and one optional
`repo` source-project parameter (`atlas`, `creature-kit`, `civilization-lab` or
`reference`). Text, category and source filters apply together. The source filter
uses the source labels shown on the cards; it does not claim that a delivered
copy lives in its authoring repository. **Clear search** clears only the text,
retaining the category and source. **Show all labs** clears the text and restores
All categories and All source projects, then focuses the search input without
scrolling. It is available when the raw search text is nonempty, including
whitespace, or either filter is selected.

Enter in **Search labs** focuses the first currently visible card in existing
section/card order, using its applied `hidden` state, without activating the link.
With no visible result, focus stays in the input. Composition, held-key repeats,
modified Enter and already-handled events are ignored. Tab navigation, filters,
card order, result count, URL and history remain unchanged.

At viewport widths up to 680 px, the search input, category/source selects,
search buttons and header brand/navigation links have a minimum 44 px height for
easier touch use. The narrow viewport target sizes are browser-tested; they have
not been visually checked on a physical device.

Search input, category/source changes and both actions replace the current URL without
adding history entries, preserving unrelated query segments and their encoding,
the hash and history state. Blank or whitespace-only searches remove `q`, and All
categories or All source projects remove their parameters. All three filters
restore on initial load, history navigation, hash changes and page restoration.
Duplicate `q` parameters reset the search; duplicate or unknown categories and
source-project values reset to their All options. These invalid values, an
explicit `category=all` and `repo=all` are removed when URL replacement is available.
Filtering and both actions remain usable if the browser rejects URL replacement.
The visible category and source-project select options define which URL values
are accepted, so URL restoration and the controls share one allowlist.

## Hosted tools

### Read-only delivery inventory

Run `npm run lab:inventory` from the repository root to print JSON rows in source
card order: section/category, title, href, delivery kind, local source path,
nearest local-source Git root, Git-root lookup status, repository boundary and
wiring status. Add `-- --summary` for repository and handoff detail without the
full card list, or `-- --brief` for concise checkout, worktree and status counts
without file-level differences; all modes are read-only.
The Git root identifies the checkout containing the delivered file; it is not a
claim of canonical lab ownership (for example, a vendored delivery can live in
Atlas while its source project is separate). `repositoryBoundary` distinguishes
`atlas-checkout`, `gitlink-submodule`, `nested-repository-not-gitlinked`, and an
unverified nested root when the Atlas index cannot be read. The topology section
lists the Atlas index's Gitlink paths separately from nearest checkout roots, so
a nested Git directory is not mistaken for a registered submodule. The command
reads Lab Center HTML, the bounded static Vite Rollup input map and
`vendor/creature-kit/LAB.json`; for external repository links it may also check
the same-named immediate workspace sibling's Git root and `origin`, then read
registered worktree metadata and dirty-path counts only after the origin matches.
It never imports Vite, executes config expressions, writes generated files or
fetches external links.
The configured Ship Lab sibling is listed separately from its Atlas delivery
entries. Inventory reports whether `../ship-lab` resolves to an independent Git
root, its local worktree state and whether it has an `origin`, alongside the
Atlas `ship-lab.html` and `spaceship-lab.html` source paths. This is local
topology evidence; it does not mean those Atlas copies are synchronized, a
submodule, or a canonical ownership declaration.
When the sibling and its read-only verifier are available, Inventory also
summarizes each copied file against the extraction manifest: identical, changed
in Atlas, changed in Ship Lab, changed in both, or unavailable. This is a drift
report against the recorded extraction snapshot, not a source-of-truth choice;
the detailed and summary inventory modes list each differing path with its
direction (`atlas-source-changed`, `ship-lab-copy-changed`, `both-changed`, or
`unavailable`). `node scripts/verify-ship-lab-snapshot.mjs` retains the per-file
hashes. Drift does not make the structural inventory fail and does not copy
files.
Literal Vite entries and the existing literal guide-chapter expansion are the
only supported input-map grammar; unsupported structure fails explicitly.
Atlas entries require an existing repository-contained file and an exact Vite
input path. Animal Lab entries require a contained `public/animal-lab` file and
a matching receipt path. The inventory hashes each receipt-listed HTML, JS and
CSS artifact after normalizing CRLF line endings to LF, matching the Creature
Kit build producer. It reports verified, mismatched and unavailable files,
including paths in summary mode. Receipt mismatches are warnings separate from
`ok`, which reports card wiring and inventory structure. Matching normalized
hashes verify the delivered text against the vendored receipt; they do not prove
kit ownership or identify an available Creature Kit source checkout.
Before rebuilding that delivery, `scripts/creature-kit-lab.mjs` requires the
Kit Lab source directory to have no tracked or untracked changes, both before
and after the build. The check explicitly includes untracked files even when
Git's `status.showUntrackedFiles` preference hides them, so every source that
can enter the build is represented by the committed source manifest.
Same-page links require Lab Center and a unique existing anchor. Missing cards,
titles, hrefs, wiring or malformed receipt/config data produce `ok:false` and
exit status 1. HTTP(S) links are `not-checked`. Successful local wiring checks
do not establish deployment, runtime, canonical ownership or external
availability. HTTP(S) rows have no local Git root and use
`localSourceGitRootStatus: "not-applicable"`; a failed local lookup remains
visible as `unavailable` without changing source-wiring status.

### Read-only build verification

Run `node scripts/verify-lab-build.mjs --directory <existing-atlas-build>` to
check an already built Atlas output. For the separate Ship Lab Vite output, run
`node scripts/verify-lab-build.mjs --profile ship-lab-standalone --directory
<existing-ship-lab-build>`. The standalone profile checks only
`ship-lab.html`, `spaceship-lab.html`, their direct local module/preload/style
references, and the three spacecraft assets against their validated source and
public copies. Both profiles recursively check literal static and dynamic
JavaScript imports and re-exports in emitted local modules. The command never
builds, deletes or publishes output. It does not check bare or external module
resolution, computed imports, external URL availability, runtime behavior or
deployment. Standalone Ship Lab source freshness is compared with the
independent `../ship-lab` Git root; its spacecraft assets are cross-checked
against the validated Atlas copies.

For Atlas Vite output, the report also reads `build-info.json` and compares its
commit to the current `HEAD`. A different commit fails the check. When either
the built worktree or the current worktree is dirty, it reports
`dirty-source-unverified`: the metadata contains a dirty flag, not hashes of the
exact local changes. Missing metadata is reported as unavailable; the page and
asset checks still run independently. A green result therefore checks recorded
commit identity and delivered literal module dependencies, but does not certify
that a dirty build contains every current edit.

For an external GitHub-style project link, the inventory also checks only the
immediate sibling directory named after the linked repository. It reports that
directory as an `externalLocalCheckout` only when it is itself a Git root and
its normalized `origin` URL exactly matches the card URL. The external card and
the local checkout remain separate facts; the optional match does not establish
canonical ownership, deployment or remote availability. Worktree status exposes
only HEAD, branch/lock/prune state and a count of non-ignored changes, not paths.

- Animal Lab: `animal-lab/`, the current creature-kit Composer editor. Its visual
  editor previews full, middle (4,500 target) and far (1,000 target) LODs,
  including same-specimen comparison and actual triangle counts.
- Animal Population Benchmark: `animal-lab/benchmark.html`, repeated or mixed
  animal populations at different distances, live rendering options, CPU/frame
  and optional GPU measurements, paired instancing comparisons and JSON export.
  Uses Atlas's shared instancing code; excludes full planetary rendering. Its
  visible comparison rows do not identify the optimization variant, so use the
  JSON settings when distinguishing partial/full-upload and optimization runs.
- Surface Flora Lab: `surface-flora-lab.html`, samples the active Atlas
  `terrainSampler`, `biomeClassifier`, `floraAt` and `buildFloraGeometryData`
  implementations. Atlas replay imports a planet bookmark, exact date and
  body-fixed direction, then inspects a bounded patch of canonical 2 m or 24 m
  candidates with production terrain slopes, dated species gating and packed
  habitat values. Select a candidate to compare its shared geometry seed and
  individual scale across all three LODs; copy a replay link or open its body
  in Atlas. Planet inspectors link directly to the lab. The former global map,
  manual slope and manual stage remain in synthetic experiment mode. See
  [Surface Flora replay](surface-flora-replay.md) for the renderer boundaries.
- Civilization Lab guide: `civilization-lab.html`, current scenario and run guide for
  the separate deterministic Node workbench; informational only, not connected to Atlas planet data.
- Biome Lab: `biome-lab.html`, flat reference composition and recipe counts.
  At viewport widths up to 850 px, buttons, inputs, selects and navigation links
  have 44 px minimum touch targets; the scrollable mobile layout remains active.
  The new target size has not been visually checked on a device. No horizontal
  overflow was measured at test widths from 320 to 850 px. Footer feedback wraps
  renderer and generation diagnostics without horizontal overflow at widths from
  320 to 1280 px.
  Planned fauna is not rendered. Discard draft settings restores seed, primary
  biome and ecotone to the displayed patch's applied settings without rebuilding,
  and refreshes the primary/ecotone choice constraints at the same time. Copying
  pinned reference settings refreshes those constraints while keeping them as
  drafts until regeneration.
  Patch JSON export status retains the failed patch digest and error for retry.
  Regenerating a different patch updates the status to identify the previous
  failed request and the current patch; recovering from an unavailable patch
  likewise reports the regenerated patch as ready to export. Any earlier
  successful download request remains identified while a later attempt fails.
  It is available only while a complete patch is ready and those settings differ.
  A pinned patch comparison can be exported separately with both complete patch
  identities and unrounded current-minus-reference counts and footprint changes
  in percentage points; different seeds, biomes and areas are not normalized.
  Changed recipes only filters comparison recipe rows whose counts differ,
  treating missing recipes as zero; the visible count reports how many remain.
  Summary metrics and comparison JSON retain all recipes. This tab preference
  does not affect the summary's counts of recipe IDs with current counts higher,
  lower or equal to reference. Those counts cover the full sorted recipe-ID union
  with missing counts zero, include zero direction counts and total the union
  size. They describe recipe-count changes and render only with both patches
  ready; inspection and vegetation visibility filters do not affect them.
  Comparison export contracts are unchanged. The Changed recipes only preference
  survives pinning, replacing, clearing and regeneration, and resets on reload.
  Comparison recipe order defaults to Recipe ID; Largest absolute count change
  sorts the derived visible rows after filtering by descending absolute current
  minus reference count, with missing recipes zero and exact lexical Recipe ID
  ties. The visible-count sentence identifies the active order. This ranks count
  differences, not ecological importance; grass values are patches. The selector
  is enabled only with both complete snapshots. Its tab-local preference survives
  pinning, replacing, clearing and regeneration, and resets on reload. Summary
  counts, JSON/export ordering and guarded current-recipe inspection are unchanged.
  Comparison count direction offers Any (default), Higher and Lower, filtering
  current-minus-reference accepted placement counts with missing counts zero
  before visible-row ordering. Higher/Lower exclude equal counts; Changed recipes
  only matters in Any and retains its preference. Grass counts are patches, and
  direction does not establish ecological importance. The visible count names
  the direction and empty results explain it. Enabled only with both complete
  snapshots, the tab-local preference survives pin/replace/clear/regeneration and
  resets on reload. Full-union totals, export union/order, inspection guards,
  scene and applied filters are unchanged.
- Biosphere Lab: `biosphere-lab.html`, species, habitats, growth and dated
  histories. Its lineage scope status counts living, extinct and unborn species
  records at the applied date; these are modeled records, not organisms or
  global biodiversity. Its specimen geometry is a simplified reference
  representation.
  Regeneration builds and validates the candidate biosphere before clearing the
  applied view. If the seed or model generation is rejected, the prior world,
  date, preview and recovery controls stay intact, with the rejection shown in
  the seed draft status. A failure while rebuilding the view after a valid model
  is generated still follows the existing unavailable-preview recovery path.
  Scenario Myr dates are integer offsets in millions of years from the catalogue
  reference date: zero is the reference, negative is earlier and positive is
  later. They are not connected to the Universe Atlas clock or a catalogue
  planet's age. These generated scenario dates are not elapsed planet age; the
  lineage chart uses the same reference offsets.
  At viewport widths up to 850 px, buttons, selects, seed/date fields and range
  controls have a minimum 44 px touch height; checkboxes retain their compact
  native size. Renderer, validation, generation and export status messages wrap
  long diagnostic text without widening the page from 320 to 1024 px.
  Previous/Next event date navigates relative to the applied date. Primary left
  pointer activation of an enabled button replaces an unapplied date draft
  without first committing it through blur. Enter or leaving the date field,
  including keyboard navigation to a button, keeps the normal draft commit.
  Pointer-activating an applied-date event's Inspect action also preserves the
  unapplied draft until the linked species has been selected.
  Pointer-activating a gallery or ancestry species card preserves the pending
  navigation while its rebuild applies the edited date.
  Rebuilding invalidates renderer measurements; a failed rebuild leaves calls,
  rendered triangles and renderer memory unavailable/null until a successfully
  committed ready view renders with a live WebGL context. WebGL recovery can
  finish while no valid world is ready. A rejected date input that changes
  neither the applied date nor the scene may retain prior valid preview
  measurements; it cannot establish a new measurement while readiness is false.
  Source geometry, species and world diagnostics remain inspectable, and JSON
  export retains its existing applied-date/readiness requirement. During
  regeneration, an earlier JSON download is labeled separately from the
  current world; a failed generation keeps export unavailable until a valid
  world is generated again.
  In Community, Previous/Next representation focuses the selected species' current
  placement records in generated order and reports Representation n of N. It
  stops at either endpoint; Focus species returns to the current record. Every
  view rebuild starts at the first record. Navigation requires a ready applied
  community and foreground live preview, and changes only the local cursor and
  camera. Replay links and JSON do not store the cursor.
- Cloud Lab: `tests/cloud-comparison.html`, controlled cloud comparisons with
  replay links for representation, viewpoint, coverage, requested captured-scene
  antialiasing and world date. The `sceneSamples` replay value accepts exactly
  `0`, `2` or `4` and defaults to `0`; unsupported values are ignored with a
  replay notice. The preference is retained outside volumetric mode. The Lab
  Center return link has a 44 px touch target through the 760 px mobile layout.
  Existing diagnostics report the effective sample count, which depends on renderer
  support and resource limits. Diagnostic sample-limit reasons retain disabled,
  XR and no-supported-candidate format precedence. Budget means the selected
  count is below the best supported candidate, including combined format/budget
  constraints. Format also covers selecting the best supported candidate when it
  is below the requested count; otherwise the reason is none. This classification
  does not change sample selection, allocation or rendering.
  After a successful volumetric preview, a readout
  beside the scene antialiasing control shows requested and effective captured-scene
  samples, with zero shown as Off. It hides while the preview is stale, outside
  volumetric mode, or when diagnostic counts are unavailable. Cloud raymarch
  quality remains separate. A readout beside Volumetric quality shows actual scene
  capture and cloud integration dimensions as intermediate target pixels after a
  successful volumetric preview with exactly one eye and one valid target of each
  kind. It hides when diagnostics become stale or those conditions are unavailable.
  These dimensions describe neither the final preview/PNG size nor measured quality.
  Beside Save preview PNG, a readout shows the last successfully rendered canvas
  width and height in pixels in every representation. PNG uses these canvas pixels
  and excludes controls and caption; the dimensions are distinct from intermediate
  targets and CSS display size. The readout hides when diagnostics become stale or
  canvas dimensions are invalid, and returns after a successful rendered snapshot.
  All live statuses, including playback, date, seed, renderer and export feedback,
  wrap long diagnostic tokens without overflowing at mobile and desktop widths.
  Unapplied seed/date drafts retain the current frame's dimensions.
  Weather seed is configurable: draft edits take
  effect only when applied, and replay links and diagnostics use the applied
  weather seed. Seeds are trimmed of surrounding whitespace, then must contain
  1–80 well-formed UTF-16 code units and no C0 (U+0000–U+001F) or DEL (U+007F)
  control characters; ordinary Unicode and internal spaces are allowed. Invalid replay
  seeds retain the default and show the replay notice; invalid manual drafts
  retain the applied seed and weather state and show validation help. Body
  identity remains fixed by the fixture. Replay copy captures the applied URL
  and falls back to manual copying without moving focus if clipboard
  confirmation is missing after 15 seconds. Request-owned cleanup clears the
  timer on settlement, replacement, URL changes, WebGL loss/restoration and
  pagehide; pagehide also invalidates the request. Late results cannot change
  feedback or fallback fields. The underlying browser write is not cancelled;
  existing exact-URL/context guards and replay semantics are retained.
  Date playback moves the retained applied date forward or backward by one
  10-second grid step every 250 ms (40 sampled date seconds per wall second),
  without catch-up after delayed ticks. This navigates sampled dated cloud
  states; backward playback does not reverse a physical simulation. Direction
  defaults to Forward and can change only while paused. Playback clamps and
  stops at 21600 seconds forward or 0 seconds backward. Manual date edits and
  Replay selected date pause playback, including invalid exact-date drafts.
  Copy replay link, preview PNG and diagnostics JSON actions pause before
  capturing their snapshot. Page hiding/departure, WebGL loss and preview-frame
  failures also pause; recovery requires a manual Play date action. Hiding the
  page cancels a pending PNG encoding with retry feedback, and ignores its late
  callback. Already requested downloads are left alone. Playback
  keeps the date slider, exact input and readout synchronized through the
  existing applied-date/render path and does not add replay URL fields. Replay
  links retain the applied date; they do not store direction or start playback.
  Pointer activation of Save preview PNG preserves focus on a focused exact-date
  field, so the PNG uses the last rendered date and does not apply the draft;
  Enter, Replay selected date or ordinary field blur applies a valid date.
  **Previous 10 seconds** and **Next 10 seconds** pause playback and step once
  from the applied slider date, replacing any exact-date draft and clearing its
  validation through the normal applied-date/render/replay path. Pointer activation
  replaces a focused draft without committing it first; ordinary field blur,
  including keyboard navigation, commits the draft. They retain the
  chosen playback direction and navigate sampled dated cloud states without
  wrapping. Each disables at its endpoint; both disable while the preview is
  unavailable or hidden. They can be used during playback to pause and step.
  **Remember applied date** pauses playback and stores the slider's applied date,
  not an uncommitted exact-date draft, in a tab-local bookmark with explicit seconds.
  **Return to remembered date** pauses playback and uses the existing date-change
  path, replacing the exact-date draft and updating normal render/export/replay
  invalidation. Only the date is stored; current settings determine appearance.
  **Clear remembered date** removes only the bookmark. Controls require a visible,
  available preview and valid slider-bound dates. The bookmark survives fixture
  reset, clears only explicitly within the loaded page, and resets on reload.
  It adds no replay/export fields and never starts playback on return or page
  restoration. These are sampled dated cloud states, not a saved rendered scene.
  Reset fixture defaults stops playback and restores seed `LETHRA-CLOUD-LAB`,
  shell representation, orbit viewpoint, coverage `1`, High volumetric quality,
  requested scene antialiasing `0` and date `3700` seconds with Forward playback
  direction. It replaces invalid or unapplied seed/date drafts and clears their
  validation feedback, invalidates
  a pending PNG export with cancellation feedback, and updates the replay URL while retaining
  unrelated query parameters, its hash and the existing browser history state.
  The render-only preference is retained;
  an unavailable preview still waits for its existing recovery path.
  At viewport widths up to 760 px, buttons, selects, the weather-seed and exact-date
  fields, and both date/coverage sliders have a 44 px minimum touch height.
- Temporal Transit: `time-machine-lab.html`, exact Big Bang-relative destination
  dates, coordinate locking and a bounded Atlas catalogue search. A selected
  system may not exist at every date. Validation and transit status text wraps
  long diagnostic tokens without horizontal overflow at mobile and tablet widths.
  Previous era and Next era select the nearest
  strictly earlier or later checkpoint from the entered time, including custom
  dates, within the departure scenario's inclusive boundary. Their labels name
  the target era; invalid drafts, unavailable targets and pending transit disable
  navigation. Each available adjacent target has an accessible, wrapping exact
  date preview in years after the Big Bang, formatted directly from that same
  checkpoint's BigInt input via `dateYears(checkpoint.tNs)`. Previews also show
  the positive interval earlier/later than the entered destination,
  using BigInt subtraction and `dateYears` without Number conversion. This
  interval is relative to the entered destination, not the departure time.
  Previews clear and
  hide for invalid drafts, unavailable or out-of-boundary targets and pending
  transit. Reading these checkpoint inputs changes no destination time, lever
  state, seed, selection or URL. Choosing an era resets the coordinate lock before transit.
  Choosing Custom destination time instead focuses the manual date field and
  synchronizes checkpoint context from its unchanged entered date. An exact date
  retains its checkpoint explanation. This shortcut preserves date text, lever
  sequence, validation, seeds and URL; pending transit still blocks selection.
  Custom destination dates between exact checkpoints show separate, non-live
  Destination checkpoint context: the latest baseline Atlas checkpoint at or
  before the entered destination and its existing representation, selected by
  BigInt comparison across `ERA_CHECKPOINTS`. This is navigation context, not
  verified body conditions. Inherited Big Rip or Big Crunch scenarios retain
  their own boundary and uncertainty; this context remains explicitly baseline
  context. Exact eligible Atlas or scenario checkpoints retain their existing
  description without duplicate context. Invalid drafts, out-of-boundary dates
  and pending transit clear and hide it. It refreshes through checkpoint/date
  synchronization, pending/recovery changes and page restoration, without
  changing the date, lever sequence, seed, selection, adjacent previews or URLs.
  An inherited Big Rip or Big Crunch scenario also shows the exact interval from
  the entered destination to its chosen illustrative end, using BigInt date
  arithmetic. The inclusive endpoint shows zero years. Invalid drafts or dates
  beyond that boundary replace the interval with unavailable feedback; baseline
  visits hide it. It refreshes with destination edits, checkpoint selection,
  departure-time restoration and page restoration through the existing date
  summary lifecycle. The end is a chosen scenario input, not a prediction or
  countdown.
  At viewport widths up to 850 px, Return to departure point and Lab Center are
  padded to a 44 px minimum touch target.
  - 2026-10-21: An accepted Atlas departure with a normalized seed and system/body
    address offers Open departure body at selected date. It requests that body
    in the departure universe, preserving its URL view and preferences while
    writing the selected date and current version metadata. Invalid dates,
    dates beyond the scenario boundary and pending transit disable the action.
    The body may not exist or be habitable at every date.
  Atlas and Transit share canonical seed cleanup: remove C0/DEL controls and
  unpaired UTF-16 surrogates, trim, cap at 80 UTF-16 units without splitting a
  valid pair, then trim again. Ordinary Unicode/internal spaces are preserved.
  Candidates that become empty fall through: Atlas uses URL, stored seed, then
  `LETHRA-001`; Transit uses URL, Atlas departure, stored seed, then that default.
  The console displays the exact resolved Transit destination seed, preserving
  internal spaces and isolating mixed-direction Unicode. The return link may
  retain a different seed from the accepted Atlas departure. A restored Transit
  return record or destination draft keeps its saved departure URL and seed
  separate from the current destination seed, including after a cold reload.
  A local destination-seed draft takes effect through Apply destination seed
  or Enter in its draft field. Enter ignores composition and held-key repeats;
  it applies the seed without pulling a lever or navigating. Apply uses the
  same canonical cleanup and rejects an empty result
  without a fallback. Changing the applied seed resets the coordinate sequence;
  existing destination-time drafts and validation remain visible. The seed
  controls are disabled during transit, and each transit search and arrival
  address use the seed captured for that attempt. Discard destination seed draft
  restores the applied seed and clears only seed validation, preserving the
  lever sequence, destination time and its validation. Discard is available only
  when the raw draft differs from the applied seed, including surrounding
  whitespace, and transit is not pending. Discard changes no applied seed,
  departure links, saved seed, URL or trip counter. Applying a seed changes no
  departure links, saved seed, URL or trip counter. Reloading resolves the seed
  again through the existing URL/departure/storage/default order.
  After a completed trip, editing and reloading the destination draft preserves
  that seed's completed-trip counter in browser history state. This lets the
  deterministic destination sequence continue when session storage is denied;
  legacy drafts without a counter remain valid, and a counter is never reused
  for a different seed.
  Legacy URLs use the canonical seed, so raw seeds changed by cleanup identify
  the canonical universe. Trip-selection suffixes, times and address formats
  are unchanged.
- Tree Asset Lab: `tree-asset-lab.html`, local GLB LOD pairs, populations,
  wind, an explicit asset-bounds camera fit for the selected population, and
  full-resolution preview PNGs with the captured wind date and manual framing.
  Fit population retains the current viewing direction and up axis. Fit front
  (+Z), Fit side (+X) and Fit top (+Y) use the same population bounds, FOV/aspect
  framing and clipping. Top uses Z up; front and side restore Y up. Fit buttons
  require loaded assets and an idle, visible, working preview. Camera changes
  invalidate measurements and pending PNG captures; scene settings are retained.
  At viewport widths up to 600 px, buttons, inputs and selects have a 44 px
  minimum height for touch use. Renderer, asset-load and PNG/diagnostics
  download errors wrap long unbroken text inside the status panel. The narrow
  layout has not been visually checked.
  GLB input is limited to 64 MiB for the complete LOD pair, checked against
  selected file sizes before either file read and against programmatic buffer
  lengths before copies, parsing or hashing. Original and owned GLB input buffers
  therefore total at most 128 MiB before decoding; this excludes decoded assets
  and renderer resources. Geometry parsing has a separate 128 MiB allocation
  budget across the LOD pair, checked before GLTFLoader parsing. It includes
  bufferView copies for referenced vertex/index and sparse accessors, plus arrays
  for bufferless accessors (including valid implicit-zero attributes). Shared
  accessor and bufferView references count once per LOD. This bounds geometry
  parse staging, not total decoded texture, object or GPU memory. Oversized pairs
  preserve the applied family, preview and source identifiers.
  Population choices include one centred specimen, the default three scale
  specimens, and 64 or 192 trees. The single specimen defaults to a 16 m skeleton
  height; its integer height control uses the family envelope (4–24 m), is enabled
  only with one specimen and a ready visible preview, and retains its preference
  across populations and asset loads. Invalid entries preserve the applied scene.
  Escape in the enabled height input discards its draft, restores the currently
  applied height and clears invalid feedback, with an announcement of that height.
  It does not undo a committed edit, call the height setter, regenerate geometry,
  move the camera, clear measurements or invalidate PNG captures. Composition,
  repeats, modified Escape and already-handled events are ignored; Enter and
  change still commit edits.
  Accepted changes update both LODs, clear prior fit and measurement history, and
  invalidate PNG captures without moving the camera; use a fit button to reframe.
  The single specimen retains the centre tree's
  orientation and wind phase from the three-specimen view at the same date and
  LOD. Camera fits and shadow bounds include the selected population.
  Escape in the date field discards its draft by restoring the retained applied
  BigInt date directly and clearing only date validation. Dedicated accessible
  feedback states that playback is unchanged: animation can continue and the
  applied date may advance afterward. Unmodified, non-repeating, non-composing
  Escape is handled only when not already prevented. No date setter, animation
  setter, render or measurement/PNG invalidation runs. A matching subsequent
  change/blur commit is ignored using the exact restored-value marker; new user
  input and explicit Apply/Enter clear that marker. Date-specific shared errors
  clear only while still matching the flagged validation message, preserving newer
  loading/error feedback. Discard works before asset loading and during preview
  loss, and does not undo a committed date. Enter and Apply retain their existing
  commit-and-pause behavior.
  A non-live applied wind-date cycle offset readout uses the retained BigInt
  date modulo the shared seven-second wind period, with Euclidean remainder for
  negative dates and exact quotient/remainder seconds formatting. It initializes
  at zero and refreshes after successful date application, including animation;
  drafts and failed applications retain the prior readout. It remains available
  before asset loading and during preview loss. This is the shared cycle before
  per-instance phase offsets, not measured leaf orientation or confirmation of a
  rendered frame. It adds no diagnostics or export fields.
  Independent Wood and Foliage checkboxes default to visible and retain their
  selection across LOD/population changes and successful or failed asset loads.
  Both can be hidden; accessible feedback identifies the ground/grid-only view.
  These preview controls remain usable during loading and WebGL recovery, with
  their state applied when drawing resumes. Each change clears profile history,
  invalidates renderer measurements and cancels a pending PNG request. Diagnostics
  and PNG view snapshots identify both visibility flags; completed PNG feedback
  names the captured parts. Source triangle counts and camera/shadow fit bounds
  continue to describe the complete asset, including hidden parts.
  Each completed PNG request owns idempotent anchor/URL/timer cleanup on failure,
  after the one-second download grace or pagehide. Encoding cleanup and request
  invalidation remain separate; late callbacks cannot update request feedback.
  A per-tree source geometry table compares wood, foliage and total triangles
  for both LODs and highlights the selected endpoint LOD. Separate rows report
  signed LOD1 minus LOD0 triangle differences for wood, foliage and total, plus
  percentages using each column's own LOD0 count. A zero LOD0 denominator makes
  that percentage unavailable; all differences are unavailable before a valid
  pair commits. Pending or failed replacements retain the applied pair's values.
  These retained source counts also appear in diagnostics;
  they are independent of population, shadows, coverage and measured rendering
  performance, and remain visible if the WebGL preview loses its context.
  A separate read-only source texture summary describes the applied LOD pair:
  the count of unique loaded texture objects in the family's texture Set;
  embedded PNG payload bytes summed once from LOD0, whose image bytes are
  validated identical to LOD1; and an estimated RGBA8 mip byte count over those
  loaded textures. The estimate uses explicit mip dimensions when supplied,
  otherwise base-image dimensions and the texture's mip-generation setting.
  A read-only loaded-texture table lists each unique texture Set entry in
  insertion order, with a 1-based loaded texture number and nonempty name,
  validated base-image width × height, explicit mip entry count and the boolean
  generateMipmaps setting. Missing or invalid fields show Unavailable; base-image
  dimensions require positive safe integers and never fall back to mip dimensions.
  These are loaded-object configuration values, not source PNG metadata, GPU
  allocation or confirmation of generated mip levels. Rows update only on a
  successful family commit and remain through pending/failed replacements and
  context loss. Before the first applied family, the table has no texture rows.
  The table keeps a 480 px minimum width inside a keyboard-focusable horizontal
  scroll region; narrow viewports can inspect full texture labels without making
  the page itself scroll sideways.
  PNG payload bytes exclude the rest of the GLB containers; they are neither
  total GLB file size nor GPU allocation. RGBA8 mip bytes are an estimate,
  not measured GPU allocation, actual driver storage or whole-game memory.
  Each displayed value requires a nonnegative safe integer and independently
  falls back to Unavailable if invalid or unreadable. Before the first successful
  load, the summary explicitly reports no applied pair. It updates only when a
  new family commits, including when later old-resource cleanup fails, and
  survives failed or oversized replacements, pending file reads, camera, LOD,
  population, visibility, wind and WebGL-context changes. Its availability does
  not depend on errors, renderer measurement freshness or a visible preview;
  diagnostics JSON and its existing download gates are unchanged.
  Skeleton heights are physical metres. Leaf-card scale follows family
  allometry, the selected LOD factor and optional distance compensation.
  Diagnostics expose base allometry factors for 10/16/22 m skeletons at unit
  crown/trunk ratios, before LOD/distance compensation, alongside LOD1 and
  selected LOD factors and distance compensation enabled/maxScale settings.
  Those three reference heights are distinct from the active single-specimen
  skeleton height and its base allometry factor in diagnostics. Diagnostics also
  record the retained height preference; PNG view snapshots include the applied
  single-specimen height. The control changes skeleton height, not a measured
  canopy height or coverage result, and provides no asset-acceptance or whole-game
  performance certification. Shadow bounds retain the full family envelope.
  These factors do not report the final rendered or screen-space scale.
  Diagnostics downloads capture one applied snapshot and its wind date for
  JSON, filename and independent accessible feedback. Retryable preparation or
  activation failures do not invalidate assets or measurements; success says
  Download requested. Each JSON request owns idempotent anchor/URL/timer cleanup
  on failure, after the one-second download grace or pagehide, independently of
  PNG resources. Existing freshness/visibility/loading/context gates, report
  fields and profiling/whole-game acceptance limitations remain in force.
  Clear performance history explicitly starts a new measurement window for the
  applied preview. It requires a loaded, idle, visible preview with a live WebGL
  context and fresh diagnostics. It clears retained CPU/GPU/frame samples, hitch
  counters and pending GPU queries, immediately shows empty/pending diagnostics,
  and withholds JSON downloads until the next successful draw. The first interval
  after clearing is excluded; subsequent frames collect new samples and GPU
  results arrive asynchronously. Accessible feedback reports waiting and resumed
  collection. The action preserves assets, camera, wind, scene settings and
  pending PNG captures; it does not certify performance or asset acceptance.
- Tree Capture Comparison: `tree-impostor-lab.html` limits the Atlas LOD0/LOD1
  GLB pair to 64 MiB of combined source buffers,
  including exactly 64 MiB. Both selected file sizes must be nonnegative safe
  integers and are checked before either GLB is read. Public buffer loads check
  both byte lengths before loader state changes, preview/silhouette invalidation,
  copies, hashing, parsing or staged replacement. Oversize rejection retains the
  applied scene and permits retry with a smaller pair. UI load attempts cancel
  pending PNG work and clear the silhouette comparison before this preflight.
  The browser-selected `capture-manifest.json` has a separate proposed 8 MiB
  text file limit, including exactly 8 MiB, with room for many capture hashes.
  Its file size must be a nonnegative safe integer; both GLB sizes and the
  manifest size pass preflight before any of these three reads begin. This limit
  covers browser `File.text()` reading only; programmatic manifest object loads
  are excluded. Required capture attachment declarations must match their channel
  dimensions; the browser checks each attachment file individually against its
  validated channel byte length before reading it. The separate
  `source-foliage-mips.rgba8` payload cap is 5,592,404 bytes, including exactly
  that maximum; shorter valid mip chains are accepted. Its browser file size
  must be a nonnegative safe integer and passes this cap before reading.
  Programmatic reader results pass the same cap before payload copies or hashes.
  `source-mip-manifest.json` separately has a proposed 1 MiB lab input limit,
  including exactly 1 MiB. Its browser file size must be a nonnegative safe
  integer and passes this limit before reading; returned programmatic metadata
  buffers pass it before copies, hashing or parsing. This comparison-lab limit
  does not change the foliage decoder contract.
  These policies cover the GLB pair, browser manifest text, individual capture
  attachments, source foliage payload and source mip metadata; they do not impose
  a total-memory cap. Allocations made by programmatic metadata or payload
  readers, decoded assets and GPU memory remain outside these limits. Captures exceeding
  the live device's texture-array
  layer limit are rejected before attachment reads; the limit is rechecked after
  loading and while drawing. The comparison provides meshes and captured impostors,
  with numerical silhouette measurements and a grayscale absolute coverage
  difference preview plus a cyan capture-excess / magenta capture-deficit map
  from the same centered orthographic probe readbacks. Summary and JSON report
  mean excess/deficit alpha over every output pixel, source/capture alpha-weighted
  image centroids and capture-minus-source image coverage displacement. Centroids
  use pixel centers normalized by image width/height, bottom-left origin, +X right
  and +Y up. A centroid is null/unavailable for zero alpha coverage; displacement
  is null/unavailable when either image has zero alpha coverage. These synthetic
  image diagnostics are not world movement, canopy coverage, perspective output,
  or pass/fail.
  The existing alpha loop also accumulates weighted intersection and union from
  the same reduced output pixels: sum(min(source alpha, capture alpha) / 255)
  and sum(max(source alpha, capture alpha) / 255). Their ratio is synthetic
  alpha-weighted silhouette IoU on a 0–1 scale, shown to four decimals in the
  summary and added to silhouette JSON as `alphaWeightedIntersectionOverUnion`
  with explicit status/reason. Empty union returns null with
  `unavailable-empty-union`; no zero or one score is assigned. This adds no
  probes, thresholds or pass/fail assessment and measures no physical coverage.
  Download absolute difference PNG and Download signed difference PNG save the
  requested displayed map at its intrinsic pixel dimensions, retaining its
  colours, top-down rows and opaque alpha. Each PNG contains the map only;
  silhouette JSON supplies comparison context and metrics. Each action requires
  its own current successful map, so either remains available if only the other
  map fails. The two map actions share one encoding slot and are both disabled
  while it is busy. Pending encoding cancels when the comparison changes or the
  page is left, and permits retry after a 15-second encoding timeout. Preview PNG,
  difference map PNG and silhouette JSON downloads each own independent anchor, URL
  and timer cleanup on failure, after the one-second download grace or pagehide.
  Cleanup preserves the loaded capture and stored comparison report; pending
  PNG encoding cancellation remains separate from completed download cleanup.
  **Download source alpha visualization PNG** and **Download captured alpha
  visualization PNG** save their existing displayed alpha canvases without new
  pixels or probes. Grayscale RGB encodes measured alpha; PNG alpha is 255
  (opaque). The files are labelled visualizations, not transparent cutouts or raw
  capture files. Each image has independent availability, including valid zero
  coverage and when another canvas fails. These actions share the same single
  encoding slot, freshness checks, 15-second timeout, interruption/retry behavior
  and URL/timer/pagehide cleanup with both difference-map downloads; all four
  controls are disabled during encoding. Existing difference filenames and
  semantics are unchanged; silhouette JSON supplies comparison context.
  The accessible Verified source-pair identity section beside load status shows
  both declared source-pair names, byte lengths, verified SHA-256 values and the
  active source LOD. It reads only the private committed comparison context
  snapshot, with safe parsing and independently checked display fields; names
  and hashes wrap and all values use text content. Successful UI or buffer API
  loads publish the panel after replacement commits, without extra reads or
  hashing. Pending or failed replacements, camera/view, silhouette and settings
  changes, and WebGL loss retain the committed identity. Disposal clears it
  with the committed context. SHA-256 values identify the verified source GLB
  bytes only; they do not fingerprint capture attachments or establish license
  provenance. File-selector drafts and mutable exported capture manifests do
  not supply the panel; the silhouette JSON context schema remains unchanged.
  Leaving the page during asynchronous capture preparation aborts the active
  attempt, keeps the last committed comparison, and releases its logical busy
  state so a retry can start on return. Attachment reads race the abort signal;
  late results are ignored, and an older preparation cannot release or replace
  a newer attempt.
  Source pixels per view and Source angular grid in the same panel describe
  committed source capture sampling, separate from silhouette output and render
  resolution. The angular grid describes capture directions. Per-view dimensions
  must form a two-element square of positive safe integers; the grid must be an
  odd integer from 3 through 33. Each field independently shows Unavailable if
  invalid. Both read only the same private snapshot, publish at the identity
  commit point, retain values through pending/failed loads and camera/context
  changes, and clear on disposal.
  Captured skeleton height, Capture center (x, y, z), and Capture bound radius
  also read only that private committed snapshot and share its visibility and
  retention behavior. Values use meters with three decimal places. Each field
  independently shows Unavailable when invalid: height must be finite and within
  10–22 m; center must contain exactly three finite coordinates with absolute
  value at most 100 m; radius must be finite, greater than 0 m and at most 100 m.
  The radius
  describes the capture bounding sphere; it is not a crown radius or canopy
  dimension. At viewport widths up to 600 px, its file selectors, selects and
  buttons have a 44 px minimum touch height.
- Tree Reference Comparison: `tree-reference-lab.html`, for comparing Atlas
  and EZ-Tree. Its buttons, file inputs, selects and Lab Center return link use 44 px minimum
  targets through the 850 px responsive breakpoint. At widths checked from 320
  through 850 px, the panel stays within the viewport without horizontal overflow.
  Renderer, load, measurement and export status text wraps long diagnostic tokens
  inside the panel at widths from 320 to 1,024 px.
  It has a 64 MiB combined source-buffer limit for the Atlas LOD0/LOD1 GLB pair,
  including exactly 64 MiB. The browser-selected `reference-manifest.json`
  text file has a separate 1 MiB byte limit, including exactly 1 MiB. All three
  file sizes must be nonnegative safe integers and are checked before any of
  their reads begin. Public Atlas buffer loads check both byte lengths before
  copies, hashing, parsing or staged replacement. Rejection retains the current
  family and pin and permits retry; the UI load attempt clears the current
  measurement. The manifest cap covers browser `File.text()` reading only;
  programmatic manifest object loads are excluded. These caps exclude reference
  LOD JSON resources, decoded assets, scene and GPU memory. Existing reference
  resource size and expected-byte checks still apply. Replacing a prepared
  comparison attempts every owned old-resource cleanup independently and detaches
  its groups. A cleanup failure still loads the new comparison; scene status
  records `previousComparisonCleanup.status` as `failed` and its first error,
  while measurement feedback warns that some old resources may remain. The
  status persists across scene-setting changes until the next successful load.
  The comparison provides
  an Atlas LOD0/LOD1 selector (default LOD0) that retains the current population
  and camera. The selected Atlas LOD persists across tree changes and pair
  reloads. Scene status and measurement JSON distinguish the retained selection
  (`selectedAtlasLod`) from the active `atlasLod`, which is null in reference mode. Fit includes
  both Atlas LODs with their rendered leaf-card scale.
  Scene status exposes `atlasBaseCardAllometryScale` from the loaded family's
  allometry at the current height and identity crown/trunk ratios, plus
  `atlasSelectedLodScale` for the active Atlas LOD. These are card-offset factors,
  not physical or screen-space dimensions, and are null in reference mode.
  `atlasAllometryReferenceStatus` identifies a missing family reference, whose
  base factor falls back to 1 (authored offsets). Distance compensation is disabled.
  **Download preview PNG** explicitly renders the current camera and scene before
  encoding the canvas at its intrinsic dimensions. It requires a loaded comparison,
  an available foreground WebGL preview and idle loading/measurement. Scene,
  camera and measurement controls are held during encoding; public scene and
  measurement methods also reject competing work. The separate accessible status
  reports the captured representation/settings, population, height and dimensions
  as Download requested, which does not confirm a saved file. Errors and the
  15-second encoding deadline permit retry. Viewport/camera changes, hiding or
  leaving the page and WebGL loss retire pending work; late callbacks cannot
  download or alter newer feedback. Each PNG request owns independent temporary
  anchor, URL and timer cleanup. PNG export preserves scene settings and retained
  current/pinned reports; normal viewport/context invalidation still applies.
  A measurement control offers 10, 60 or 180 measured frames (default 60), each
  after 20 warm-up frames. These are frame counts, not an elapsed duration; CPU
  submission and optional GPU elapsed time are reported separately. Results
  describe the standalone fixture, not the full renderer. Measurement JSON
  download uses the stored report bytes without rerunning measurement. Its
  accessible status reports retryable download failures or Download requested;
  valid reports, input fingerprints and timing aggregates are retained.
  Temporary anchors are removed on success/failure, and each request owns
  independent idempotent URL/timer cleanup on failure, deferred success cleanup
  and pagehide. Existing measurement/export availability gates remain in force.
  The pinned/current comparison table also shows **Canvas backing pixels**,
  **Renderer pixel ratio** and **Device pixel ratio** from each retained run's
  snapshot only. Backing pixels are image-buffer dimensions, not CSS size.
  Dimensions require positive safe integers and ratios finite positive numbers;
  missing or invalid values show Unavailable. Ratio strings retain raw recorded
  numeric precision. Pinned values remain visible without a current run. These
  display rows do not change workload matching, measurements, restoration or JSON.
  When both retained snapshots are available, a collapsed **Recorded camera
  settings · pinned and current** disclosure shows Setting / Pinned / Current
  rows for position (x/y/z), quaternion (x/y/z/w), up (x/y/z), orbit target
  (x/y/z), vertical FOV in degrees, aspect, zoom, near and far. It reads only
  those snapshots, preserves full numeric strings and shows Unavailable for
  invalid or missing values. It remains available when workloads mismatch;
  mismatch decisions and timing/difference gates are unchanged. These recorded
  settings do not establish visual equivalence or render success when matching.
  Restore pinned view applies the saved camera; measure again afterward.
  Restore pinned view restores the pinned camera and OrbitControls target only
  when canvas width/height, renderer/device pixel ratios and camera aspect match.
  A viewport mismatch reports the pinned and current values. The action is
  unavailable without a pin, during loading/preparation or measurement, and
  while WebGL is unavailable. It preserves the pin, representation, Atlas LOD,
  reference detail/normals, population and requested frame count, and clears the
  current measurement/export so a fresh run is required. Camera comparison stays
  exact; other comparison mismatches must still be resolved separately.
  **Use pinned population and frame count** applies only those two settings,
  retaining the camera, representation, Atlas LOD, reference detail/normals and
  pin. It requires the same loaded asset fingerprints and reference identity,
  idle loading/measurement and an available foreground preview. Changed settings
  clear the current measurement and exports; select Measure current scene for a
  fresh run. Already matching settings retain valid results. Any valid pinned
  count from 10–180 is supported, including API-created runs: a count outside
  the standard 10/60/180 choices appears as a temporary restored count option,
  removed when another count is selected. This label describes its restoration,
  and does not claim that it still belongs to the current pin.
  Export comparison JSON saves a separate versioned report with the pinned and
  current immutable measurement summaries, workload match/mismatch diagnostics,
  and unrounded current-minus-pinned CPU/GPU timing and submitted draw/triangle
  differences. The on-page Run/Pinned/Current table also shows each run's CPU
  submission and GPU elapsed median/p95 in milliseconds to three decimal places.
  These endpoints describe individual runs and remain visible when workloads
  differ; pinned endpoints remain visible without a current measurement.
  Incomplete or invalid channels show Unavailable with their collection reason.
  The table also shows Submitted draws and Submitted triangles from each retained
  run's recorded `render.calls` and `render.triangles`, independently of workload
  matching or timing availability. Pinned counts remain visible without a current
  measurement. Valid zero counts display as 0; missing, non-finite or negative
  counts show Unavailable. These are each run's renderer submission counts, not
  unique geometry or totals across measured frames. Counts alone do not establish
  performance.
  CPU/GPU timing differences still require matched workloads and complete timing for both runs.
  The on-page comparison uses the same difference builder and adds signed CPU/GPU
  median/p95 percentage changes relative to pinned, to one decimal place, computed
  as `100 * (current - pinned) / pinned` from the unrounded timing endpoints.
  A zero pinned endpoint or non-finite result makes its relative change unavailable;
  the absolute millisecond difference remains visible. These descriptive percentages
  are shown only on the page; exported raw endpoints and millisecond differences
  retain their existing format. They describe this fixture and make no whole-game
  performance claim. Workload
  matching includes reference preset and source revision. Workload mismatches
  suppress every difference; incomplete timing suppresses only its
  channel, and missing counts are unavailable rather than zero. Representation
  settings may differ. These summaries describe this standalone fixture, not raw
  measurement reports or full renderer performance. Export captures the two
  stored summaries without rendering or measuring and requires both summaries,
  idle loading/measurement and an available WebGL preview. Clearing the pin or
  invalidating the current run disables comparison export. Its separate status
  reports download requests and retryable failures; every request owns its
  temporary anchor, URL and timer cleanup, including pagehide cleanup.
  Exported `cpuSampleCount` and `gpuSampleCount` count finite, nonnegative
  timings, including zero. `cpuTiming` and `gpuTimer` report collection status,
  invalid sample counts and reasons independently. An invalid timing suppresses
  its channel's aggregate; GPU timeouts also suppress GPU aggregates. GPU
  allocation failures alone retain partial timing statistics, with allocated,
  failed-allocation and pending-query counts in `gpuTimer`. Single-run JSON also
  includes detached `timingSamplesMs.cpuSubmission` and
  `timingSamplesMs.gpuElapsed` arrays of valid samples only, in each channel's
  collection order, excluding the 20 warm-up frames. These channel arrays do
  not identify paired frames. `timingSampleSemantics` records those limits and
  the existing aggregate convention: sort a copy ascending, then use zero-based
  indices `floor(n * 0.5)` for median and `min(n - 1, floor(n * 0.95))` for p95,
  without interpolation. Valid samples remain inspectable when an invalid
  sample or GPU timeout suppresses the channel aggregate. Pinned comparison
  summaries retain their existing fields and do not include the sample arrays.
  At viewport widths up to 850 px, buttons, selects, non-checkbox inputs,
  the file-picker action and Lab Center navigation have 44 px minimum touch
  targets. The panel fits without horizontal overflow at tested widths from 320
  through 850 px. Narrow rendering has not been visually checked on a device.
- Existing Impostor Comparison: `tree-impostor-reference-lab.html`, the pinned
  Three.ez reference, with fitted oblique, side, top and below-centre views.
  Capture view grids are selectable as 8 × 8, 16 × 16 (default) or 32 × 32,
  alongside the 1024, 2048 (default) or 4096 pixel square atlas resolution.
  Larger grids capture more angular views but give each view fewer pixels at
  a fixed atlas resolution and increase capture work. The grid is captured
  before file reads and locked with the other capture inputs. Diagnostics and
  silhouette metadata record `grid`, `textureSize` and `viewPixels`
  (`textureSize / grid`). The buffer API retains the same bounded settings and
  atlas divisibility validation; unsupported WebGL sizes are rejected before
  capture. Reload to change the grid after the one capture.
  A readable **Captured atlas metadata** panel appears beside capture feedback
  only after capture and its final setup succeed. It shows the committed atlas
  dimensions, angular view grid, pixels per view and estimated RGBA8 atlas mip
  bytes, including settings supplied through the buffer API. Each field is
  validated independently: dimensions, grid and per-view pixels must be positive
  safe integers; estimated bytes must be a nonnegative safe integer, including
  zero. Missing or invalid fields show Unavailable. The estimate covers both
  RGBA8 atlases with mipmaps; it is not measured GPU allocation. These historical
  capture values survive camera, representation and performance-history changes.
  They remain explicitly labeled as metadata after context loss or disposal and
  do not indicate a currently usable atlas. Failed captures never reveal the
  panel. Diagnostics and silhouette report JSON retain their existing fields.
  Its reconstruction `alphaClamp` is selectable before capture: a finite number
  from 0 to 1, default 0.4. It controls the pinned reconstruction's coverage
  threshold and view-weight branch selection. It is captured before file reads,
  locked with the other capture inputs, and recorded in `proxyMaterial.alphaClamp`
  in diagnostics and silhouette report metadata. The buffer API accepts the same
  `alphaClamp` option and validates it before hashing or loading. Reload to change
  it after the one capture.
  Current preview measurements show CPU submission and delayed GPU elapsed time
  for the standalone tree-reference pass, excluding presentation wait; they do
  not report overall frame rate or full GPU completion. Captured geometry
  triangles per tree show stored source counts for Full mesh, Middle mesh and
  Impostor proxy, independently of the active preview. The last frame draw calls
  and triangles describe the active rendered frame. Source counts do not measure
  pixel cost, elapsed time or performance savings. Missing or invalid counts show
  Unavailable; valid zero counts remain visible. The GPU query readout
  shows the current pending count against its limit. Skipped attempts, discarded
  disjoint queries, expired queries and invalid results accumulate since the last
  measurement history clear. Skipped attempts are not necessarily errors.
  **Clear performance history** starts a fresh measurement window for the current
  preview, clearing retained timing samples, pending GPU queries and accumulated
  query counters. Accessible feedback confirms the clear while the readout waits
  for newly rendered frames; the next frame interval is excluded from timing
  history. The action requires a captured, visible, active page with a live WebGL
  preview, outside capture preparation, capture, silhouette comparison and preview
  retry. It becomes available again after a successful retry frame or return to
  an otherwise ready preview. Camera pose, capture metadata, silhouette reports,
  difference previews and downloads are preserved.
  GLB input is limited to 64 MiB for the complete Near/Middle pair, including
  exactly 64 MiB. Both selected file sizes are checked before either file is
  read, and public buffer loads are checked before capture preparation, copies,
  hashing or parsing. Sizes must be nonnegative safe integers. Original plus
  owned GLB buffers total at most 128 MiB before decoding; decoded assets and
  GPU resources are outside the cap. Rejected inputs leave capture reusable
  with an error and allow a smaller pair to be selected and retried.
  Its paired silhouette diagnostic compares a Full mesh baseline with a Middle
  mesh or Three.ez impostor target (default impostor). It offers 8–256 pixel
  square outputs and Native 1× or Supersampled 2× sampling (default 128 pixels / 2×). Both representations
  share the settings; native sampling exposes small-image behavior while 2×
  smooths edges by averaging. Output and render resolutions accompany the
  measurements. Version 2 silhouette JSON identifies baseline and target
  representations and their covered fractions. The additive Version 2 metric
  `alphaWeightedIntersectionOverUnion` divides the sum of per-pixel minimum
  baseline/target alpha by the sum of per-pixel maximum alpha, using the same
  reduced output samples. It measures synthetic alpha-weighted silhouette overlap
  on a 0–1 scale. An empty union returns null with status
  `unavailable-empty-union` and an explicit reason; it is not assigned an overlap
  score. A committed summary identifies
  the target and shows the committed baseline covered fraction, target covered
  fraction, mean absolute alpha disagreement and alpha-weighted intersection
  over union to four decimal places on a
  0–1 scale. Non-finite or out-of-range values display as Unavailable; display
  formatting does not change the report JSON. Empty union displays as
  Unavailable (empty union). **Covered fraction difference · target minus baseline**
  subtracts the raw finite baseline share from the raw finite target share only
  when both are in [0,1]. It displays a signed difference to four decimals and
  normalizes rounded negative zero to `0.0000`; otherwise it shows Unavailable.
  Positive means greater total synthetic image share, not better reconstruction;
  equal shares do not establish local silhouette agreement. This display adds
  no version-2 JSON fields or pass/fail result and measures no physical coverage.
  Additive Version 2 fields `baselineAlphaWeightedCentroidNormalized`,
  `targetAlphaWeightedCentroidNormalized` and
  `targetMinusBaselineCentroidNormalized` describe alpha-weighted image centroids
  and their target-minus-baseline displacement. They use the same reduced output
  samples, normalized pixel centers, bottom-left origin, +X right and +Y up.
  A zero-alpha endpoint centroid is null; displacement is null if either endpoint
  has zero alpha. Three summary rows show (X, Y) to four decimals, with signed
  displacement components and rounded zero normalized to `0.0000`. Empty endpoints
  show Unavailable (zero alpha); displacement without both endpoints shows
  Unavailable (missing endpoint). These are diagnostic image-space measurements,
  not physical movement or acceptance. `centroidMeaning` records this context in JSON.
  The summary clears with the
  comparison and remains available when only the difference preview fails.
  Two labelled endpoint figures show Full mesh baseline alpha and the selected
  Middle mesh / Three.ez impostor target alpha from those same validated reduced
  readbacks, without extra probes or retaining the source arrays. Grayscale RGB
  brightness is measured alpha (black zero, white full, gray fractional); display
  alpha is opaque. Captions identify the committed target and output resolution.
  Rows use the same bottom-up to top-down flip as the difference map. Valid
  zero-alpha images remain visible; each 2D canvas failure is isolated from other
  previews, numerical measurements and JSON. Both figures clear with comparison
  invalidation. These are synthetic image alpha visualizations, not physical or
  canopy coverage, transparent cutouts or pass/fail. The below-centre hemisphere
  limitation applies only to the Three.ez impostor target, not Full or Middle mesh.
  A signed alpha difference
  preview reuses those same reduced samples: cyan means the target has more
  alpha than the Full mesh baseline, magenta means less, and black means equal.
  Brightness is the rounded absolute alpha difference (0–255); rows are flipped
  from WebGL readback to top-down display. **Download signed difference PNG**
  encodes this displayed 2D map at its intrinsic output resolution, preserving
  its row direction, signed colours and opaque alpha, without another GPU probe.
  The image requires a current report and map with matching camera, target and
  sampling settings and an available foreground preview. Its separate accessible
  feedback reports retryable encoding/download failures or Download requested,
  which does not confirm a saved file. Encoding times out after 15 seconds;
  comparison replacement, view/settings changes, WebGL loss, disposal, hiding
  the tab and page departure retire pending PNG work. Late callbacks cannot change newer feedback
  or request a stale download. Temporary anchors and URLs have separate cleanup
  from JSON exports. The silhouette JSON supplies comparison context and metrics.
  Preview failures leave valid numerical
  measurements and JSON downloads available. Changing the camera, target,
  output size or sampling clears the previous report and preview. The below-centre
  hemisphere limitation applies to the impostor target; it does not apply to
  the Middle mesh target.
  These synthetic image measurements have no pass/fail result. Probe cleanup
  restores scene and representation state even after WebGL loss, independently
  attempts each usable renderer restoration, and always disposes its temporary
  target. A restoration failure makes the comparison unavailable; an earlier
  probe failure remains the primary error. Initial atlas capture also restores
  the renderer interception first, independently attempts each usable renderer
  restoration, and restores every source material and hook even after failure.
  Temporary override materials are tracked at attachment and independently
  disposed, including overrides never submitted for rendering. A capture
  failure remains primary; cleanup failure alone prevents a successful report
  and requires reload under the existing one-capture policy.
  Below-centre views are labeled outside the upstream hemisphere support; this
  fixture has no wind or shadow acceptance.
- Thin-leaf Lighting: `leaf-transmission-lab.html`, a calibration fixture with
  an adjustable 0–1 transmission factor and front, back and adapter-disabled
  baseline comparisons.
  An accessible summary sampling-context sentence shows target dimensions,
  center-window dimensions/sample count and inclusive bounds from the same
  measurement context as the committed report envelope. Single probes reuse that
  stable context source; partial comparisons retain it when their summary is
  available. It clears with the summary. This describes the sampling procedure,
  not completion of every row or whole-leaf coverage. Results remain synthetic
  linear-light values, not physical transmittance or pass/fail measurements.
  Three 0–1 linear RGB transmission multipliers control the synthetic transmission
  contribution; they are not an sRGB color picker
  or a measured physical leaf color. Each comparison captures the tuple once,
  uses it for every measurement and restored view, and reports the applied
  values in each measurement's `effective.tint`. Baseline retains the channel
  preferences; Reset fixture defaults restores all three to 1. Range inputs
  update readouts while dragging and run a fresh selected probe on release.
  Draft edits to normal strength, factor, tint channels or angle announce that
  retained rendered results, comparison and any downloadable report still refer
  to the prior capture. When no current report is available, the status says
  there is no captured report to download. These input-only notices preserve
  disposal/context-loss messages and do not change the retained report, summary,
  download availability or render-on-change behavior.
  At viewport widths up to 850 px, buttons, selects, non-checkbox inputs
  (including range controls) and the Lab Center return link have 44 px minimum
  targets. The content fits without horizontal overflow at tested widths from
  320 to 850 px.
  Fixture-link, comparison, download and detailed-report status text wraps long
  diagnostic tokens without overflowing at widths from 320 to 1,024 px.
  The primary adapter-pair summary shows Adapter off and Adapter on absolute
  mean center RGB endpoints, followed by On minus off signed differences under
  R/G/B headings. Endpoints are detached from the report readbacks and use the
  existing lifecycle guard independently: each requires finite flag true, WebGL error
  0 and exactly three finite center channels. Each valid endpoint stays visible
  if the other fails; missing or invalid endpoints show Unavailable and incomplete.
  The difference retains the existing complete-pair gate and requires three finite differences. These synthetic
  linear-light values are not physical transmittance, a linearity test or pass/fail.
  The leaf-face summary shows detached Front face and Back face absolute mean
  center RGB endpoints, followed by Back-face minus front-face signed differences
  under R/G/B headings. Each detached endpoint is independently complete only with
  no disposal/context error, finite flag true, WebGL error 0 and exactly three
  finite center channels. A valid endpoint remains visible if the other fails;
  invalid or missing endpoints show Unavailable and incomplete. The difference
  retains the existing complete-pair gate and requires three finite differences.
  Fixture interpretation and separate view restoration errors remain in the report.
  The readable summary adds no probes or downloadable report fields.
  A three-rotation comparison captures adapter off/on
  pairs at −45°, 0° and +45° with shared settings. Its five-column summary shows
  three rows per rotation: Adapter off and Adapter on detached absolute mean
  center RGB endpoints, then signed On minus off differences under R/G/B headings.
  Each endpoint is retained independently when its readback is lifecycle-valid
  with three finite center channels. The signed difference requires both valid
  endpoints and three finite differences; only unavailable endpoint or delta
  rows show Unavailable. Earlier completed pairs remain available if a later
  pair fails. Signed zero is
  preserved, and positive differences have a + prefix. It restores the selected
  view; incomplete readbacks and separate restoration errors remain in the
  downloadable report. Leaf rotations are not calibrated physical incidence
  angles. This summary adds no probes or downloadable report fields.
  A user-triggered five-factor series
  captures one adapter-off baseline, then adapter-on factors 0, .25, .5, .75 and 1
  serially with shared fixture, tint, rotation, normal-map strength and supported
  shadow settings. It uses the front camera with direct fixtures behind the leaf;
  fixed illumination stays fixed. The series stops at the first invalid or
  incomplete measurement and identifies failed, incomplete and unrun rows without
  pixel buffers. It restores the captured UI settings and selected view, reports
  restoration failures separately, and stores the series report after restoration.
  Its readable summary shows one shared Adapter off absolute mean center RGB
  baseline, then Adapter on and signed On minus shared baseline rows for each
  factor under R/G/B headings. The summary carries detached endpoint and delta
  triples, with no new probes or downloadable report fields. Baseline availability
  independently requires its complete status and three finite channels; each
  factor endpoint/delta independently requires that row to be complete with
  three finite channels. Invalid readouts show Unavailable; a valid baseline and
  earlier completed factors remain available if a later factor fails. Positive
  differences have a + prefix, and negative zero is preserved. Separate view
  restoration failures do not invalidate completed measurements. The summary
  clears on report replacement, new probes, context loss and disposal.
  Compare black-base specular isolation uses the selected directional, point,
  spot, rectangular area or generated environment fixture and is disabled for
  ambient, hemisphere and SH LightProbe, context loss and lab disposal. It runs
  adapter off at factor 0, adapter on at factor 0, then adapter on at factor 1,
  with black base colour, specular intensity 1, roughness .8, neutral tint,
  zero rotation, no normal map and no shadows. The front camera and front direct
  light (or fixed environment) stay fixed. The first pair isolates the adapter
  setting; the second independently varies transmission with diffuse colour
  suppressed. It reports detached mean center RGB readbacks and validity,
  identifies incomplete and unrun probes, restores the selected UI view and
  retains the comparison report after restoration with any restoration error
  separate. The action changes no defaults or fixture-link fields.
  Results are synthetic linear-light center RGB differences, not physical
  transmittance, a linearity test or pass/fail. Every LightProbe measurement captures
  its intensity and signed RGB coefficients in Three.js SphericalHarmonics3
  coefficient index order 0–8. These fixed synthetic SH illumination inputs are
  not physical transmittance. Downloads use the exact stored report
  bytes without rerunning a probe or changing raw diagnostics, unavailable
  deltas or view-restoration errors. Separate accessible download feedback
  reports retryable failures or Download requested, which does not confirm a
  saved file. Each request removes its temporary anchor and owns independent
  idempotent URL/timer cleanup on failure, after the one-second download grace,
  pagehide and lab disposal. Existing report/disposal/context gates apply;
  failed downloads retain the report for retry.
  Copy fixture link captures the current UI light, lighting mode, factor,
  linear RGB multipliers, normal-map toggle and strength, shadow-blocker
  preference and leaf rotation, including preferences inactive in the selected
  mode. The complete `leafFixture.*` URL group has version 1; loading requires
  every field exactly once, supported enums and literal true/false toggles,
  and finite numbers within the UI ranges and step grids. Unknown grouped
  fields, missing/duplicate fields and unsupported versions reject the whole
  fixture and retain all defaults; no fixture group also uses defaults.
  Unrelated URL parameters are preserved. Each copy captures its exact URL and
  owns an idempotent cleanup for its 15-second deadline and focus/input listeners.
  Missing clipboard support, synchronous errors, rejection or unconfirmed
  clipboard completion after 15 seconds reveal that captured URL for manual
  copying. Timeout does not cancel the browser write, which may still complete.
  Fallback receives focus only if the user has not left the initiating control;
  the button's own disabling blur may restore focus from body, while subsequent
  focus, pointer, Tab or window departure relinquishes that ownership.
  Settlement, replacement, pagehide, disposal and context loss retire the
  request; late results cannot change feedback, fallback, focus or a newer
  request's button state. Pagehide reports an interrupted copy with unknown
  clipboard outcome, and pageshow allows retry under the existing disposal and
  context gates. Copy changes neither the current URL nor report. Opening a
  valid link runs a fresh selected-mode probe; comparisons, report contents and programmatic
  probe overrides are not replayed, and exact pixels across devices, browsers
  or Three.js versions are not guaranteed. Startup failure, context loss and
  disposal retain the existing control gates.

## Standalone research

- Ship Lab: `ship-lab.html`, a local seeded freighter/custom-ship blueprint
  editor. Custom hulls can resize their rectangular envelope, choose each
  compartment's width and length on the 2 m design grid, and edit up to eight
  independently connected deck plans inside the same hull. The current
  hangar selector assigns each small craft to a specific bay and deck.
  The Compact craft starter creates a 4 × 14 m, one-deck interior with bridge,
  life support, engineering and thrusters; its 3.6 m clear height fits inside
  the default freighter berth. Resize or add connected rooms, export that
  blueprint JSON, then import it as a custom craft interior before landing it
  in the hangar.
  Stock shuttle, interceptor and hauler profiles can be supplemented with a
  custom craft assembled from straight or swept wings, one to four engine
  modules, and up to four cargo pods. Those choices persist in blueprint JSON
  and are carried into the hangar walkthrough. A custom one-deck Ship Lab JSON
  blueprint can also be imported as the craft's authored interior; an
  expanded-interior option separates its walkable room plan from the small
  craft's exterior berth envelope, within documented area, axis and height
  bounds. The freighter preserves its rooms and system modules and caps carried
  interiors at 20 KiB total. Nested docked craft, multiple interior decks and
  vertical shafts are rejected. A
  Board action opens an authored interior when present, otherwise a compact
  dimension-derived interior, in SpaceshipLab, then returns to the saved
  freighter blueprint. For imported carriers, the matching docked craft can be
  boarded from its occupied hangar; SpaceshipLab preserves the carrier's live
  systems and crew checkpoint during the visit and restores it paused on return.
  Save craft and return also retains that child's live systems, crew pose and
  health, selected room and saved checkpoint in the tab's session. Reboarding
  restores it paused; each ship is frozen while visiting the other. Child state
  is bound to the exact canonical carrier blueprint, craft ID and derived child
  layout, with strict checkpoint validation. The shared store caps at 32 craft
  bindings and 2 MiB; save errors preserve existing records and keep the child
  open. After a failed save, an explicit Return without saving craft changes
  action is offered only when the carrier visit, canonical blueprint and both
  carrier checkpoints validate. It warns that unsaved child changes will be
  lost and that an attempted snapshot may remain after a rollback failure. It
  revalidates on activation and returns without touching the craft-state
  registry. Invalid carrier data keeps the fallback hidden.
  The existing carrier-v1 visit and
  one-shot carrier return remain compatible. Editor-only Board still opens a
  fresh interior; persistent repeat visits use the live freighter walkthrough.
  This is a page handoff with preserved state, not in-world traversal between
  separate ship models.
  The editor can mark aligned 2 m × 2 m vertical shafts between named rooms on
  adjacent decks and preserves them in optional schema-1 blueprint JSON.
  SpaceshipLab stacks upper-deck rooms, equipment, doors and docked craft with
  deck-labeled selection. When every populated deck is connected to the crew
  start deck by authored hatches, E opens/closes a hatch and Space moves the
  crew through it to a collision-checked landing. Closed hatches isolate
  atmosphere and fire; open or failed-open hatches transfer both. Closing or
  repairing a hatch waits until the crew leaves its shaft. Walking, room lookup,
  collision, exposure, camera, repairs and boarding use the active deck.
  Checkpoint v3 stores deck identity; v1/v2 checkpoints load on the crew-start
  deck. Unconnected or invalid multi-deck designs remain cutaway-only.
  Hulls and craft are procedural blueprint/rendered models, not
  Blender-authored 3D hulls. Hangar placement is not flight or landing physics.
  Adding a deck explains that each populated deck needs an authored hatch path
  back to the crew start before multi-deck walking is available.
  Ship Lab now includes a local piloted 3D cutaway: hold thrust, reverse, brake,
  strafe and yaw controls (or use W/S/X/A/D/Q/E) to steer a procedural craft
  through a stationary freighter hangar. Landing requires range and lateral
  offset within 0.5 m, absolute forward and lateral speed at or below 0.25 m/s,
  and heading within 5°. The berth still validates craft width, length, height,
  mass and occupancy; custom cargo pods are visible in the cutaway. This is a
  local approach rehearsal, not orbital flight or landing forces: the carrier
  does not move, the craft has no vertical descent, and Blender-authored
  exterior hulls are still future work.
  At viewport widths up to 900 px, editor buttons, selects, non-checkbox inputs
  (including the file-picker button) and Lab Center navigation have 44 px minimum
  touch targets. The layout fits without horizontal overflow at tested widths
  from 320 through 900 px.
- SpaceshipLab: `spaceship-lab.html`, a procedural desktop ship sandbox with
  walkable compartments, helm controls, pressure and oxygen management,
  bulkheads, fire, component damage and repairs. It remains a separate page and
  simulation from Universe Atlas; Ship Lab supplies blueprint and boarding
  handoffs. Helm readouts separate reactor output,
  engine capacity and throttle-commanded propulsion; zero throttle still allows
  coasting, and pause retains the displayed command without advancing motion.
  At viewport widths up to 850 px, panel buttons, non-checkbox inputs, selects
  and the Lab Center return link have 44 px minimum touch targets; checkboxes
  remain compact. The canvas and panels fit without horizontal overflow at tested
  widths from 320 to 850 px.
  URL loading and Build use the same seed
  normalization: remove C0 (U+0000–U+001F) and DEL (U+007F) controls and
  unpaired surrogates, trim surrounding whitespace, limit to 60 UTF-16 code
  units without splitting a surrogate pair, then trim again; empty results use
  `KESTREL-07`. Ordinary Unicode and internal spaces are preserved. The loaded input, ship heading,
  generated layout, copied layout link and diagnostic export share that seed.
  Build and opening a layout link start fresh systems; diagnostic exports do
  not provide import or exact replay. Ship-wide hazards count open controlled
  vents, and Inspect next hazard finds them even in breathable rooms. An open
  valve can be intentional while venting; gas escapes while the simulation
  runs, and the valve should be closed when venting is complete.
  Fire-supply feedback reports when an active fire can grow or is decaying
  because oxygen, pressure or combustible material fell below a maintenance
  threshold. Pausing holds the intensity; venting lowers pressure and oxygen
  over time rather than extinguishing immediately. Connected fires can still
  add spread exposure, and no extinction time or safety is inferred.
  On Ship Lab blueprint import, SpaceshipLab keeps a clear bridge spawn: it
  preserves the center when free or searches nearby on a deterministic 0.25 m
  grid using the same fixture, bulkhead and docked-craft collision checks as
  walking and checkpoint validation.
- Civilization Observation Review: `civilization-observation-lab.html` reads an
  original `civ-lab-annual-body-observations-1` or `-2` JSON file locally (at most
  16 MiB, fatal UTF-8 decoding). At viewport widths up to 680 px, the file
  input and its visible file-selection button have a 44 px minimum height for
  touch use. The Lab Center and All labs navigation links also have 44 px touch
  targets through 680 px. This CSS target has not been visually checked on a device. It
  displays supplied scenario years by index,
  without interpolation; preserves distinct observation statuses, exact BigInt
  population strings, zero-population arcs, contemporary per-arc development
  and the explicit unknown annual-outcome reason. The selected-sample context
  identifies a compiled-end boundary only when its supplied year equals
  `interval.compiledUntilYear`: the observation describes that endpoint and
  does not establish a following year's development level. Other samples
  describe only their supplied year; missing years are not interpolated.
  Near Separate arc observations,
  an accessible selected-year summary counts every committed supplied arc record
  and sums its population by level with BigInt before arc filters and pagination.
  Each group shows its record count and exact decimal supplied-population sum,
  including zero. Present E0–E7 groups appear in level order,
  followed by None · null era when supplied, using the existing level labels.
  E0 stays distinct from null, and shared-lineage arcs count as separate records.
  **Distinct supplied lineage IDs** counts unique `lineageId` values across the
  same full committed selected row before filters and pagination, including
  zero-population and null-era arcs. Shared IDs count once in this identifier
  total while their arc records remain separate in level counts and sums.
  These are supplied identifier counts, arc-record counts and population sums; complete body
  population and coverage remain unknown. Not-inspected years show unknown levels, while
  no-active-arc-observed years explain that no stepped arc records were supplied
  and give no level distribution. Normal arc rendering refreshes the summary on
  navigation and successful replacement; pending, failed or superseded imports
  retain the committed review. Clear review empties it.
  V2 exports with `civilisationEventScope` show a separate selected-year list of
  supplied event IDs associated with the body's observed civilisation arcs.
  Uninspected source decades remain unknown; older exports without this field
  state that the association list was not included. The domain-wide event
  catalog remains separate, and these associations do not establish causality
  or complete body-event coverage. The associated-event list follows the
  validated domain-event catalogue's chronological order; the ID union remains
  lexically sorted for deterministic validation.
  The in-Universe planet panel also shows these associations only when the
  current Atlas date maps through the declared origin to a supplied local-year
  sample; missing samples remain unknown. The envelope-declared address/time
  mapping is not independently verified, and imported entries do not become
  Atlas events. Domain-wide and planet-associated event tracks use separate
  stable control identities even when both tracks show the same imported event;
  this preserves each original-record disclosure and restores keyboard focus to
  the exact seek control after the Universe panel rebuilds.
  **Download supplied level summary JSON** is available only for a committed
  `observed` row. It captures that artifact and selected year synchronously and
  uses the visible summary's shared aggregation before filters and pagination.
  The derived local review exports total supplied arc records, distinct lineage-ID
  count and occupied E0–E7 groups followed by null, each with its record count and
  exact decimal-string BigInt population sum. Supplied zero-population/null-era
  groups remain present; absent levels are not synthesized. Declared source
  filename, schema version, scope, body, provenance, interval and observation/event
  scopes accompany explicit unverified flags: `providerReady:false`,
  `coverageVerified:false`, `provenanceVerified:false`, `labValidation:'not-performed'`.
  This is not an observation import or provider event and infers no complete body
  population, transition/date or timeline event. Downloading preserves selection,
  pins, filters, pages and import state. Separate accessible feedback clears on
  selected-year navigation, successful replacement and Clear review; failed imports
  retain it. Blob URLs use timed cleanup and are also revoked on pagehide.
  Near the artifact identity,
  **First supplied scenario year** and **Last supplied scenario year** read the
  first and last supplied observation rows, including year 0 and identical years
  for a single-row artifact. These rows may be not inspected; the endpoints do
  not establish that intermediate years were supplied or inspected. The readout
  updates only on successful import and stays fixed through navigation, filters
  and pagination. Pending, cancelled, failed and superseded imports retain it;
  Clear review removes it. Whole-artifact counts show total supplied observations
  and all three exact status buckets (`observed`, `not-inspected`, `no-active-arc-observed`), including
  zero counts. Each supplied observation row contributes once; missing years and
  unique source ticks are not counted. The counts are computed once on successful
  import and stay fixed through navigation, filters and pagination. Successful
  replacement updates them; failed or superseded imports retain the current
  artifact summary, and Clear review removes it. These counts do not verify
  coverage or infer population, extinction or an uninhabited body;
  `coverageVerified` remains false. **Distinct supplied arc IDs** and **Distinct
  supplied lineage IDs** in the artifact overview reuse the full-artifact ID sets,
  counting each exact ID once across all supplied arc records, including
  zero-population and null-era records and zero totals. Separate arc IDs sharing
  one lineage remain separate arc IDs. These identifier counts stay fixed across
  selected years, filters and pagination; they do not establish complete coverage,
  populations or living civilizations. Failed imports retain the committed counts,
  successful replacement refreshes them and Clear review empties both fields.
  **Previous inspected sample** and **Next inspected sample**
  select the nearest supplied row in that direction whose status is `observed` or
  `no-active-arc-observed`, skipping only `not-inspected` rows. They stop at the
  artifact boundaries and disable when no qualifying row exists. Their destination
  is resolved from the committed artifact and current index on each click; every
  sample navigation refreshes availability. They use the normal sample selection
  path, including its arc/event page reset and selected year's first history page.
  The slider and Previous/Next sample continue to navigate every supplied row.
  Pending, cancelled, failed and superseded imports retain navigation of the
  current review; successful replacement refreshes it and Clear review disables it.
  Arc/lineage history pages
  contain at most 50 entries, preserving supplied year and arc order, including
  one unknown entry for each year without a match. A year with many matching
  arcs can span pages; selecting an entry retains that page and exact button
  focus. Year controls and history selection open the selected year's first
  entry page. History ID search matches a trimmed, case-insensitive substring of
  displayed arc or lineage IDs, excluding the selector's internal type prefixes.
  It filters all choices before the 100-choice pages, retaining sorted order and
  separate optgroups, and reports matching and total choice counts. Editing the
  search resets only the choice page; current history, observation year, history
  page, level-difference page and pinned comparison survive, including zero matches.
  A disabled placeholder explicitly identifies a current history outside the filter.
  **Reveal current history choice** is available only when a valid selected history
  is outside the current filter or on another choices page. It retains a matching
  search, clears only a conflicting history ID search, opens the selected choice's
  page and focuses the selector. It preserves the selected history, observation
  year, history and recorded level differences pages, arc and event filters and
  pages, pinned comparison and exports. Choice rendering refreshes availability;
  successful imports retain their existing selection/search resets, failed or
  superseded imports retain the current review, and Clear review disables it.
  Inspect history and Inspect lineage in the current arc table clear a conflicting
  search and reveal that arc or shared lineage on its matching choice page.
  Inspect lineage opens the current year's first history entry page and resets
  the recorded level differences page, as with selector changes. Each matching
  arc stays separate; populations and levels are never combined. It preserves
  the artifact, selected observation/year, arc filters and page, event filters
  and page, pinned comparison and exports. Successful imports reset the search;
  failed or aborted imports preserve it. This search does not filter observations,
  populations, levels, events or imported data.
  **Clear arc filters** restores All levels, clears the raw Arc ID search,
  including whitespace-only drafts, and shows the selected observation's first
  arc page. It is available only with a loaded artifact and current observation
  when the level is filtered or the raw Arc ID search is nonempty, including
  zero matching arcs and supplied observations with no arc states. It preserves
  the artifact and selected observation/year, history selection, search and pages,
  recorded level differences, pinned comparison, event scope, filters and pages,
  imported data and exports. At default arc filters it is disabled. Failed or
  superseded imports preserve active arc filters; successful replacement and
  Clear review reset them.
  **Arc row order** defaults to Arc ID and optionally shows Highest supplied
  population first. It sorts only the derived filtered arc array before pagination,
  comparing BigInt populations directly with exact lexical Arc ID ties. The range
  status names the active order. Changing order resets only the arc page; year
  navigation, filter changes, Clear arc filters and failed or superseded imports
  retain it. Successful replacement and Clear review restore Arc ID. This ranks
  supplied arc records only, without implying full population coverage or combining
  shared lineages. Source arrays, aggregates, history, pinned comparisons and
  export ordering are unchanged.
  Recorded level differences compares successive supplied states for
  one selected arc and the same lineage, listing only pairs with different era
  labels. Each pair keeps both exact years, both recorded level labels and the
  count of intermediate observations without that same arc and lineage. A separate
  **Unlisted intermediate scenario years** column computes
  `toYear - fromYear - (toIndex - fromIndex)` from the immutable endpoint years
  and observation indices. It counts integer years absent from the artifact
  between endpoints, not missing arc rows, and does not infer expected coverage,
  arc absence or a transition date. The existing missing-state count is unchanged. E0,
  reversals and null remain distinct supplied labels. Intermediate values,
  change times, causes and transition counts remain unknown even with no missing
  intermediate observations; these pairs do not reconstruct development between
  samples. Fewer than two supplied states and no different recorded levels have
  distinct empty messages. Both year buttons open the exact supplied rows.
  Its 50-pair pages are independent of history pages and survive year navigation;
  selecting a history resets the differences page. Lineage histories are not
  combined into this view. Successful imports replace the view and failed imports
  preserve it. Pin arc sample keeps one exact arc state within the current artifact
  for comparison against the same arc at another supplied year. Both population
  strings and current-minus-pinned BigInt differences are exact; levels remain
  separate labels, preserving E0 and null. Uninspected years and missing matching
  arc states keep current population, level and population difference unknown,
  without inferred origin or extinction. The signed scenario-year difference is
  current minus pinned (positive, negative or zero), including when the current
  arc state is unknown. It describes the supplied years' separation only; it does
  not establish continuous inspection, an arc lifetime or a transition date.
  Pins survive navigation, filters and pagination; Clear comparison
  removes the pin. **Go to pinned year** opens its exact supplied observation
  in the same artifact, retaining the pin, filters and selected history while
  applying normal year-navigation pagination and focusing the year input. It is
  unavailable without a pin for the current artifact and an exact supplied row.
  A successful artifact replacement clears pins, while a failed import retains
  them. Events retain their domain-wide scope and source records. The default
  Through selected year scope preserves cumulative events; Recorded at selected
  year matches only the exact stored event year, without narrowing date precision.
  The supplied event resolution summary counts Accepted, Pre-empted and Total
  across all supplied domain-wide events in that year scope, displaying both
  resolution counts even when zero. **Distinct supplied event kinds** counts
  exact case-sensitive `event.kind` strings with a Set across the same scoped
  accepted and pre-empted events, including zero, without trimming or normalization.
  These are supplied domain-wide labels, without body-relevance or outcome claims.
  Counts precede event-kind, owner-ID, event-ID
  and resolution filtering and pagination; they do not imply a successful colony
  or a relationship to this body. The summary refreshes with supplied-year and
  scope changes, updates on successful artifact replacement, survives failed or
  superseded imports and is emptied by Clear review.
  **Supplied domain-wide event kinds** lists exact kind labels and their event
  counts across the same active year scope, including accepted and pre-empted
  records before all four event filters. Each on-page row shows Total, Accepted
  and Pre-empted counts, including zero;
  Accepted plus Pre-empted equals Total. The version-1 event-kind counts JSON
  retains its exact `{kind,count}` totals; the separate resolutions download
  offers the table's breakdown.
  **Event-kind order** defaults to Exact kind A–Z and optionally shows Total
  events highest first over the full active year-scope aggregate before slicing
  20-row pages. Total ties use exact lexical kind order. Live position feedback
  names the active order. Changing order resets only the kind page; the choice
  persists across year/scope changes and failed imports, and resets on successful
  replacement or Clear review. The selector requires a loaded review. Frequency
  counts supplied event records, not importance, body relevance or outcomes.
  Version-1 JSON remains lexical `{kind,count}` totals regardless of this choice.
  Labels retain case and whitespace and default to lexical order by their exact strings;
  the table uses text content and wraps
  long labels. Independent Previous/Next kinds controls show 20 kind/count rows
  per page with an X–Y of N position; an empty scope reports zero kinds. Changing
  the selected observation or year scope, successful replacement and Clear review
  reset this page. Event filters, event-record pagination and failed imports
  preserve it. Kind pagination preserves the event-record page and source order.
  These are supplied domain-wide labels and counts, without body-relevance or
  outcome claims.
  **Download event-kind counts JSON** captures the committed artifact, selected
  scenario year and active year scope synchronously. It exports all exact sorted
  `{kind,count}` pairs, scoped event total and distinct-kind count before event
  filters, independently of both table pages. Empty scopes can be downloaded.
  The derived local review includes declared source filename, schema version,
  scope, body, provenance, interval and observation/event scopes, plus
  `providerReady:false`, `coverageVerified:false`, `provenanceVerified:false` and
  `labValidation:'not-performed'`. It is not an observation import, provider event
  or timeline event and infers no body relevance or outcome. The control requires
  a committed row and preserves selections, filters and pages. Separate download
  status survives failed imports and clears on successful replacement or Clear
  review; Clear review also disables the control. Download URLs are revoked after
  a short timer and on pagehide.
  **Download event-kind resolutions JSON** uses the separate version-1 format
  `civ-observation-event-kind-resolutions-review`, exporting lexical
  `{kind,total,accepted,preEmpted}` rows across that same full active year scope
  before filters and pagination, including empty scopes. The table and both
  exports share exact-label aggregation. Selected year/scope, scoped totals,
  declared source metadata and explicit unverified flags accompany the rows.
  Accepted denotes a supplied resolution, not success or body relevance; this
  derived local diagnostic is not an observation import, provider or timeline
  event. Its independent status follows the counts export's replacement/clear
  lifecycle and shared timed/pagehide URL cleanup. Selections, pins, filters and
  import state remain unchanged.
  The selected year scope, event-kind filter, separate supplied owner-ID and
  event-ID searches, and supplied event resolution selector (All resolutions, Accepted or Pre-empted)
  apply together before 50-record pagination, preserving source order and full
  records. Owner search matches a trimmed, case-insensitive substring of the
  supplied `ownerId`; it does not infer an arc, lineage or body relationship.
  Resolution matches the supplied `resolution` exactly; Accepted does not establish
  a successful colony or a relationship to this body. Empty results describe the
  active kind, owner, event-ID and resolution filters within the year scope.
  Each visible event-kind row offers **Inspect exact kind**, matching the full raw
  `event.kind` string with strict equality, including case, whitespace, line breaks
  and long labels. Its separate state never round-trips through the 80-character
  single-line substring input. A text-only JSON-quoted status exposes the exact
  label safely; focus moves to the stable Clear exact kind inspection button after
  rerender. Selection clears only the kind substring search and resets only the
  event-record page. Owner/event-ID/resolution filters, year and scope, observation,
  history, pins and kind-table page/order remain. Clear exact kind inspection
  removes only that exact filter. Editing the kind substring search exits exact
  mode explicitly. Exact mode survives year/scope/order changes and failed,
  cancelled or superseded imports; successful replacement, Clear review and
  Clear event filters reset it. Source event order, aggregates and JSON exports
  remain unchanged, as do arc population ordering and pinned comparisons.
  **Clear event filters** clears exact kind inspection and the raw event-kind, owner-ID and event-ID
  searches, including whitespace-only drafts, and restores All resolutions.
  It shows the first event page within the existing year scope, retaining the
  loaded artifact, selected observation, history, arc filters and pages, recorded
  level differences and pinned comparison. The action is available only with a
  loaded observation and active exact kind inspection, a nonempty raw event search
  or a filtered resolution; it is unavailable when all filters are at defaults.
  Changing resolution resets only the event page, preserving the selected
  observation, history, other pagination and pinned comparison. It survives sample
  changes and failed imports, and resets to All resolutions on successful
  replacement or Clear review. The control becomes available after a successful import.
  Editing owner search resets only the event page, preserving the selected
  observation, history, other pagination and pinned comparison. The search survives
  sample changes and failed imports; successful replacement and Clear review clear it.
  Event ID search matches a trimmed, case-insensitive substring of the supplied
  event `id`, searching only supplied events within the active year scope. Causal
  references may point outside the supplied artifact or current year scope and
  may not resolve. Editing Event ID search resets only the event page, preserving
  the selected observation, history, other pagination and pinned comparison. It
  survives sample changes and failed imports; successful replacement and Clear
  review clear it. The control becomes available after a successful import.
  Changing scope resets only the event page, retaining
  the observation, history selection and pinned comparison. A successful import
  restores the default scope; a failed import preserves the current view. Catalog
  domain events remain visible at not-inspected years, with population and
  development level still unknown. Each event can open this body's listed year when an
  exact sample row exists at its recorded year; otherwise the action is disabled
  with an explicit missing-sample explanation. A not-inspected row remains
  navigable and explicitly keeps population and development level unknown. Navigation
  preserves event precision and domain-wide scope, never interpolates missing
  samples, and moves keyboard focus to the stable sample-year input. Raw event
  and declared provenance JSON panels are named regions that support keyboard
  focus and scrolling. The page
  permanently labels provider/coverage/provenance flags false and Lab validation
  not performed. **Clear review and cancel pending import** removes the loaded
  artifact, pin, generated rows and history indexes, resets filters and navigation,
  and hides the review. It retires pending import results before clearing state;
  the underlying browser file read may still finish, but cannot restore the review
  or replace its clear feedback. A later import starts fresh. Failed imports
  otherwise retain and identify the last good file; newer file requests retire
  older asynchronous reads. No uploads, browser storage,
  simulation, Atlas binding or provider connection are introduced.
- [Civilization Lab](https://github.com/kblood/civilization-lab): an external
  Node.js research repository, not a hosted browser lab. Atlas has an exact-time
  adapter contract, but no connected history provider.

The selected planet's Atlas panel also accepts a local authoring envelope and
observation export in tab memory, checking their declared seed/body/time
binding. Alongside dated arc observations, a separate imported domain-event
track shows at most 25 source events per page through the exact current planet
date, mapped with `originNs + BigInt(dateYear) * YEAR_NS`. It retains original
date precision, resolution, owner/ID/kind, reason and stage/outcome, with raw
records available. Each event can seek the existing Atlas time control to its
declared mapped date. The track keeps the export's domain-wide scope and does
not identify planet milestones or establish successful outcomes. Unknown
years, intervening intervals and uncompiled dates remain unknown; retaining
earlier events does not extend coverage. A local registry retains up to sixteen
completed planet imports in the current universe seed, with at most 32 MiB
aggregate source bytes (envelope plus observation bytes, not decoded memory).
Projected file sizes are checked before reads and actual bytes before commit.
Body and parent-scope navigation preserve completed entries. Every Universe
panel branch displays that planet-bound domain-event track through the
selected simultaneous Atlas date, including observed-sky mode; emission dates
are not used. Planet and Universe event pages are independent. Event seeks
recheck the view, seed and import, reject dates outside the active scenario
range, and preserve relevant panel state. The active import supplies the existing
event/seek track and current per-arc sample. A separate Universe registry section
compares other registered planets even without an active import; the active
sample is not duplicated, but remains in the total entry/byte counts. Each planet
uses the exact current Atlas date and existing annual-row mapping, with separate
25-arc pages. Each displayed observed sample also counts all its delivered arc
records by level before pagination, showing only present E0–E7/null groups in
that order. E0 and null stay separate; shared lineages do not merge arc records.
The counts total that row's delivered records, not civilizations, population
shares or whole-planet state/coverage. Unknown, not-inspected and no-active-arc
states do not receive a zero distribution. E0–E7 levels remain per arc; missing
years and out-of-range dates stay unknown, no interpolation or extrapolation is
performed, and the compiled
endpoint applies only at its exact instant. No planet-wide level, absent
population or complete coverage is inferred.

The active Universe sample and the planet panel's current and selected samples
each have an independent accessible **development-level** selector for All
levels, E0–E7 or null (unknown/no observed era). Each filters only its sample's
arc list before its 25-record pages, preserving supplied order, and shows matching
records against all supplied records. The full-row level distribution,
population sum and highest observed level remain unfiltered. These are per-arc
filters within a sample; they do not assign a planet-wide development level.
Zero filter matches in a nonempty list, an empty supplied list and an unknown
sample remain distinct; a missing sample disables its selector. Changing a
selector resets only that sample's arc page. Level selections survive Atlas
date and selected-sample navigation while existing arc-page resets still apply;
clearing, replacing or activating a retained import restores All levels.
Planet arc-history buttons preserve source-row indices through filtering and
paging and open the exact displayed arc/lineage pair. Registry cards and the
dated-sample list retain their existing contents.

Selecting another body clears the active selection, not the completed registry.
Replacement or failed replacement removes only that body's old entry. Current
clear removes that active body's entry; registry cards also offer individual
removal and an explicit action to open a retained import's Universe timeline
without rereading its files. Activation retires pending reads and resets active
drafts and pagination, preserves the register and byte counts, and opens and
focuses the selected timeline's planet-labelled summary. It changes the active
local import without changing Atlas date, location, seed, body or simulation.
Changing seed or clear-all clears every entry and invalidates pending
reads. Departure invalidates pending file reads even if the original planet is
revisited. Everything remains in tab memory and is lost on reload. The registry
is a bounded local comparison, not an authoritative universe-wide history,
provider or Atlas/global event source; imported events remain domain-wide.
Verification/readiness flags remain false. See the
[integration contract](civilization-integration-contract.md#selected-planets-imported-observations-and-domain-event-track).

## Archive

`creature-lab.html` is the archived Atlas interface. `animal-lab/planet-skin.html`
is the archived planet quadruped inspector. Both retain links to current Animal
Lab. Their source and historical assets are preserved.

The archived Creature Lab's Gallery and Ancestry fits retain their existing
camera/target framing and expand orbit maximum distance from the actual fitted
camera-to-target distance when needed. Far clipping expands to include that
distance and the fit bounds before OrbitControls updates, preventing the 180 m
default limit from clamping aspect-dependent fits in narrow viewports. Other
modes use their own fit paths.

Composer body and head fits likewise expand orbit maximum distance from their
projected fit distance and expand far clipping to include that allowable
distance plus the fit bounds before OrbitControls updates. This keeps narrow
viewport fits from being clamped to the default 180 m limit. The eye close-up
and Skin fit paths retain their existing limits; framing, near planes,
generation and measurement semantics are unchanged.

Archived Composer links with repeated identity, time or lighting parameters,
or an unknown generator or motion, are rejected before the initial preview
build. The validation notice remains visible instead of being cleared by that
build; a later explicit Composer generation action can start a valid preview.

The archived Creature Lab keeps renderer measurement freshness separate from
specimen readiness and WebGL preview state. Calls, rendered triangles, renderer
memory, CPU and FPS are unavailable in the UI and null in JSON/`__creatureLab`
while awaiting a successful render of the ready specimen after startup,
rebuild, view changes, backgrounding or context restoration. Composer herds must
finish building before measurements become fresh. FPS starts a new 500 ms
window at the first successful frame, excluding loading and background time.
An ordinary render exception with a live WebGL context enters a retrying preview
recovery state: renderer measurements, preview export and camera input stay
unavailable until a frame succeeds. Context loss continues to use the separate
unavailable state and waits for browser restoration.
Specimen/source diagnostics and valid-specimen JSON export remain available
while renderer measurements are pending. `renderer.measurementFresh` exposes
this state without describing a pending measurement as a lost WebGL context.
Archived specimen-link copying pauses playback and captures the existing
versioned specimen URL. An unresolved clipboard write falls back to manual
copy after 15 seconds, without claiming the browser write was cancelled.
Success, rejection, timeout, replacement, specimen-share retirement and
pagehide release request timers and blur listeners; late results cannot change
UI or focus. Existing request/rebuild/readiness/error/exact-URL guards and
strict focus ownership remain in force. This applies to the archived source;
the pinned/current Animal Lab bundle is unchanged.

The archived Planet animal inspection panel offers **Reframe current view** to
fit the existing specimen or comparison using the selected View and Frame after
manual camera movement. It changes only the camera framing, preserving the
specimen, pose time and playback. It requires a ready, valid skin specimen and
an available foreground WebGL preview; loading, errors, empty scenes and context
recovery disable it. Reframing makes renderer measurements pending until the
next successful specimen frame.

The archived Creature Lab's procedural skin comparison offers **Swap individuals**
to exchange both individual and growth selections in one rebuild and camera refit.
It requires an available foreground WebGL preview and two ready, error-free
procedural rigs with different individual/growth pairs. Loading, invalid or empty
scenes, identical pairs and Blender reference comparisons disable the action.
The first specimen's details and definition export
then describe the newly selected first individual. This applies to the archived
source interface; the current Animal Lab bundle is unchanged.

## Local forest field benchmark

`tests/forest-impostor-field-lab.mjs` is the local fixture used by
`tests/forest-impostor-field.browser.mjs`; it is not a hosted Lab Center page.
One `fieldLab.benchmark()` owns the configured scene throughout its 10 warm-up
frames and 40 measured samples, including GPU-query polling. Competing public
`benchmark()` and `show()` calls reject immediately before changing camera or
representation; requests are not queued. Ownership releases in `finally` after
success or error, retaining existing query cleanup and report fields. Outside
an active benchmark, `show()` keeps its normal setup-and-render behavior.
Direct mutation of the exposed renderer, scene, camera or meshes remains
outside this API ownership boundary. Timing remains an isolated fixture result,
not a whole-game frame-time claim.

## Local fauna LOD reference

The historical fixture lives at `tests/fauna-body-lod-lab.html` with its renderer
in `tests/fauna-body-lod-lab.mjs`. It uses the previous fauna renderer and expects
historical data at `test-results/body-lod-assets/data.json` (or a `data` query
parameter). It is not included as a hosted interactive page because that data is
not part of the current release. Current animal LOD preview work should use the
shared creature-kit Composer reducer and the actual planet detail-level policy.
The Lab Center card uses a fragment-only link so opening these notes retains the
current search, category, repository filters and unrelated query parameters.

## Maintaining the center

`lab-center.html` is the link directory. Hosted HTML entries are registered in
`vite.config.ts`; the reference notes are emitted alongside the build. Keep
current, development and archive labels explicit, and verify the links against
the production build when changing entries.
