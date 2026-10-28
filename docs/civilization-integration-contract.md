# Civilization Lab integration contract

`src/civilization-query.ts` provides an Atlas identity and time adapter for the
existing sibling [Civilization Lab](../../civilization-lab/README.md). It does
not generate a second civilization model. No provider is connected to Atlas's
renderer or main application yet. Calling without a provider returns
`not-modelled`, with the exact request available for inspection.
The bridge schema is `atlas-civilization-bridge-4`; its required per-arc annual
states, explicit annual outcome, event semantics and scope are part of that
version, which also participates in the derived seed. Earlier snapshots without
per-arc states or with only an outcome string do not satisfy this contract.

The lab already owns origins, technological development, collapse, recovery,
polities, voyages, colonization, extinction, deterministic ledgers and digests.
Its E0–E7 labels are preserved verbatim from `src/views.mjs`: Forager,
Sedentary, Agrarian state, Industrial, Atomic and information, Interplanetary,
Interstellar, Stellar engineering. The adapter never derives a current era
from a whole-run maximum. Multiple civilizations on one body can have different
development levels at the same date; the per-arc states retain that distinction.

## Binding and query

An explicit `CivilizationBinding` records universe seed, canonical Atlas planet
or moon address, compiled lab domain ID, lab body identity, absolute `originNs` for lab year zero, and
the compiled `[fromYear, untilYear)` window. Addresses include unbounded cluster
and group coordinates. The derived lab seed includes bridge version, universe
seed and domain ID; requested time is excluded. Every body in a compiled domain
shares that seed, so voyages and colonies refer to the same history. The
environment exporter must give distinct Atlas domains distinct stable IDs;
body identities are explicit within each domain. Keep canonical Atlas scope in
`address`: Atlas system addresses contain commas, but Lab IDs are restricted to
1–128 ASCII characters from `[A-Za-z0-9_./:-]`. `domainId` and `labBody` must be
explicit Lab identities rather than copied canonical addresses. The adapter
validates this grammar, including the Lab's reserved `arc:`/`lin:` domain
prefixes and `:lin:` body delimiter.

Object-form `BodyAddress` inputs must supply a dense, three-entry BigInt
`sectorCell` matching the sector derived by parsing their formatted `genCell`
address. Missing, malformed, sparse or contradictory sector vectors are rejected
before any provider call, even for dates outside the declared history window.
Text addresses still use the parser-derived sector; valid planet/moon objects
and unbounded cluster/group coordinates retain their existing interpretation.

```ts
const result = civilizationAt({
  universeSeed: 'LETHRA-001',
  address: 'G001/C2128,0,1/0/planet/0',
  domainId: 'atlas-domain:LETHRA-001:system-01', // explicit Lab ID for this scope
  labBody: 'atlas:homeworld', // explicitly assigned by the environment exporter
  originNs: authoredLabOriginNs,
  fromYear: 0,
  untilYear: 400_000,
}, absoluteAtlasDateNs, civilizationLabProvider);
```

All absolute dates remain BigInt nanoseconds since the Big Bang. Only the
bounded local year becomes a Number. Requests carry local year, decade tick
and exact within-year remainder. Successful results expose the annual sample's
`[sampleFromNs, sampleUntilNs)` interval, while retaining the exact requested
date. Every result also exposes `declaredWindow: {fromNs, untilNs}`, the
binding's half-open compiled coverage interval. This identifies where the
history could be queried even when the request is outside the interval or no
provider is connected; it does not assert that any civilization or history
exists in that window. A provider must use the lab's annual projection when
answering an annual query; a decade start or final run state is insufficient.

The current adapter supports decade-aligned windows within the lab's declared
2 Myr domain bound. Outside a compiled window it returns `outside-model-range`,
including Atlas's far future. Unknown coverage is never labelled extinction.
Provider `uninhabited` and `not-modelled` outcomes remain explicit.
For a non-`known` provider reply, the adapter captures `status` once and, after
accepting that status, `reason` once; validation and output use those captured
values. Reasons remain arbitrary strings, including empty strings.

When adapting the Lab's annual body observation export, preserve its
observation limits instead of translating every zero into an Atlas snapshot.
Map both `not-inspected` and `no-active-arc-observed` to unknown coverage
(`not-modelled`) when using this export alone; neither means population zero.
`no-active-arc-observed` means only that the supplied inspection contains no
stepped arc for that body; it does not establish an uninhabited body or an
extinction. A `known` zero-population snapshot or `uninhabited` status requires
a separate authored coverage contract that proves the queried body and
interval are complete. Even an `observed` export row is not by itself a
provider snapshot: the exporter must establish that coverage, restore decimal
population strings to BigInts, bind the body and absolute origin, and keep its
domain-wide events labelled as domain-wide rather than body events.

Each known snapshot also requires the annual export's explicit
`annualOutcome: {status: 'not-modelled', reason: string}`. This is a closed
two-field record: the adapter checks the status and requires a nonempty,
well-formed reason, preserving the source reason without rewriting it. Missing
annual outcomes, string-valued annual outcomes and unsupported outcome statuses
are rejected; a legacy `outcome` string alone cannot satisfy the contract.
The detached snapshot clones this record with the rest of the provider reply;
`serializeCivilizationQuery` retains it alongside decimal-encoded BigInts.
A `known` snapshot can establish population and era while its annual lineage
outcome remains unknown. Neither a known population nor a known development
level makes that outcome known. Do not substitute a final whole-run outcome,
infer extinction from zero population, or add a known annual outcome without a
future authoritative source contract and bridge revision. This field does not
relax the coverage, binding, provenance or provider requirements above.

Each known snapshot requires `arcs: readonly CivilizationArcSnapshot[]`, matching
the annual body export's per-arc records: `id`, `lineageId`, BigInt `population`
and `era` (E0–E7 or null). These are the queried body's arc states at the same
annual sample as the snapshot. Preserve separate records even when they share a
lineage or era, and retain supplied zero-population arc observations. Arc IDs
must be unique. The adapter checks the Lab-generated construction
`arc:<snapshot.body>:<lineageId>:<episode>`, with a canonical nonnegative decimal
episode, and `lineageId = lin:<originBody>`. Origin body IDs use the same Lab
1–128 character ASCII grammar and reserved `:lin:` delimiter rule as `labBody`.
The complete composed arc and lineage IDs can exceed 128 characters.

Every arc population must be a nonnegative BigInt; its era is null exactly when
its population is zero. The snapshot population must equal the sum of its arc
populations, and `snapshot.era` must equal the maximum non-null arc era (null
when none exists). `snapshot.era` and the query's `eraName` therefore describe
the **highest contemporaneous observed level**, not a universal development
level for the body, every inhabitant, or the universe. An empty arc array with
zero population and null aggregate era is structurally valid only under the
separate complete-coverage contract described above; the adapter's consistency
checks do not establish that coverage.

Per-arc states remain attached to the dated body snapshot when that query is
used alongside a planet or universe timeline. They do not establish an arc's
history between annual samples, and no transitions or timeline milestones are
inferred from an aggregate era. Existing event dates, causal IDs and declared
event scope remain authoritative: a body's arc array does not narrow a
domain-wide event stream to that body or make it a universe-wide history. This
contract prepares those distinctions for a future provider. The separate
memory-only imported display below does not connect such a provider.

Successful snapshots must match the request's seed, lab body and year, and
include model version plus manifest, recipe, result and input-bundle SHA-256
digests. Populations remain BigInt. Event date, phase, owner, kind rank and
intent order follow the lab; IDs and causal event references are retained.
The current event identity scheme is
`ownerId|kind|tick|intentKey`, where `tick = BigInt(dateYear) / 10n` is the
decade tick derived from the nonnegative local event year. `ownerId` and `kind`
must not contain `|`; `intentKey` may contain it and is compared intact.
The adapter rejects provider IDs that do not exactly match this scheme and
rejects duplicate IDs. It does not rewrite identities or require causal event
references to appear within the supplied event list.

Every event also retains the Lab's `precision` (`year` or `decade`),
`resolution` (`accepted` or `pre-empted`), nullable `reason`, and nullable
`data.stage` and `data.outcome`. These fields are required and validated;
non-null text must be nonempty and well-formed. They are copied unchanged into
the timeline. An accepted event can carry a reason, and an accepted
`COLONY_FOUNDED` event can describe a rejected arrival: `resolution` alone
does not establish a successful colony. Consumers must retain its outcome and
stage when deciding which milestones occurred. The absolute `dateNs` mapping
does not upgrade the source's declared date precision.

Atlas validates the fields in its event projection and the event identity;
this is not full Lab `CivEvent` validation. The causal projection requires only
nonempty `eventId` references. It does not validate the Lab's causal edge types,
weights, sorted uniqueness, or the remaining full event schema. The provider
must establish full event validity using the authoritative Lab validator.

Known snapshots and query results require `eventScope`. The Lab annual export
uses `domain-wide-compiled-events-through-last-requested-year`, which must be
preserved when its domain event list is supplied. A provider can declare
`body-and-relevant-contacts` only after explicitly establishing that subset;
the adapter does not infer it from the queried body. Filtering events by date
preserves their source scope and does not turn domain events into body events.
The returned timeline includes events through the exact requested date and
maps their local years back to absolute dates. Source events remain available
on the copied snapshot. `serializeCivilizationQuery` encodes BigInts as decimal
strings without losing precision.

## Selected planet's imported observations and domain-event track

`src/civilization-observation-panel.ts` displays a locally selected authoring
envelope and original annual-body observation export in the selected Atlas
planet's panel. Both files remain in this tab's memory. The envelope's declared
universe seed and canonical body address must match the current selection;
domain/body IDs and configured/compiled bounds must agree with the export.
This checks declarations, not source authentication or complete coverage.
Up to sixteen completed planet imports are retained in a local registry for the
current universe seed, with at most 32 MiB aggregate source bytes (the envelope
and observation file bytes, not decoded memory). Projected `File.size` budgets
are checked before reading, and actual buffer sizes before committing a decoded,
bound entry. Body and parent-scope navigation preserve completed registry entries.
The active import remains the source for the existing planet and Universe
domain-event/seek controls; selecting another body clears that active selection,
not other registered planets. Replacement, including a failed replacement,
removes only that body's prior entry. Explicit current clear removes the active
body's entry. Seed changes and clear-all remove the entire registry and invalidate
pending reads. Partial selections and pending reads do
not survive departure: navigation invalidates the request before asynchronous
scene preparation, so returning to the original planet cannot revive it.
Clear, replacement and failed imports retire both views' event pagination.

The panel has a separate **domain-wide imported event track** alongside the
dated observations. It includes only supplied events whose declared mapped
date `originNs + BigInt(dateYear) * YEAR_NS` is at or before the current exact
Atlas planet date, in the export's source order. Pages display at most 25
events. Date filtering uses exact BigInt arithmetic and does not restrict
owners to this body. Changing the visible event set resets its page; page
indices are clamped. Each event exposes its original `dateYear`, `precision`,
`resolution`, ID, owner, kind, nullable reason, `data.stage` and `data.outcome`,
plus the complete imported record. Imported text is escaped for HTML and raw
record JSON encodes any BigInts as decimal strings. A seek button uses the
existing Atlas time callback to select the declared mapped date, after
rechecking the current seed/body and loaded import. Mapping a decade-precision
event to an absolute date does not make its source precision finer.

The same event renderer also appears in every Universe panel branch: early
cosmic history, alternate future, far future and the ordinary neighbourhood.
It identifies the retained import's declared planet address, universe seed,
domain and Lab body. Its date filter always uses the selected simultaneous
Atlas date, including observed-sky mode; galaxy light-emission dates are not
used. Universe and planet event pages are independent and reset separately
when their visible event count changes. Universe pagination and seek handlers
capture and recheck the loaded import and binding. The Universe seek wrapper
also rechecks the active view and seed and rejects dates outside
`[0, alternateFuture()?.endDateNs ?? UNIVERSE_END_NS]` before invoking the
clamping time controller. Refresh and seek preserve panel scroll, open
details and relevant focus. The active import's current per-arc level sample is
shown beside its event track. A separate Universe registry section remains
available without an active import and compares the other registered planets;
it omits the active card to avoid duplicating that sample while still counting
its source bytes and entry. Each entry has independent 25-arc pages, removal
and an explicit action to open that retained import's Universe timeline without
rereading its files. Activation retires pending reads and resets active sample
drafts and pagination, while preserving every registry entry and its source-byte
count. It refreshes and explicitly opens the timeline, then focuses its summary
with the declared planet address. Atlas date, location, seed, body and simulation
state do not change; only the active local event/seek import changes.
Clear-all also retires pending reads. Reloading the tab loses all imports; no
browser storage or upload is used.

Each registry card declares its planet address and universe seed and maps the
exact current Atlas `dateNs` through the same annual-row logic as the planet
panel. Only a supplied row for that local year is displayed, without interpolation
or extrapolation; the compiled endpoint applies only at its exact instant.
Missing years and out-of-range dates stay explicitly unknown. Per-arc E0–E7
levels remain separate, including concurrent arcs; they do not establish a
planet-wide development level, absent population or full coverage. Registry
rendering and pagination do not switch the active event/seek import. Handlers
recheck connected roots, the current seed and entry identity.

Every displayed observed sample in the planet, active Universe and retained
registry contexts includes a compact level distribution calculated from all
arc records in that exact passed row, before its 25-arc page is selected. Only
present groups appear, in E0–E7 then null order. E0 and null remain distinct,
and separate arcs count separately even when they share a lineage. The counts
sum to the row's delivered arc-record total; they are not civilization counts,
population shares or whole-planet state/coverage. Missing samples,
not-inspected rows and no-active-arc-observed rows retain their unknown-state
copy without a zero distribution.

The active Universe sample and the planet panel's current and selected samples
each offer an independent accessible development-level selector: All levels,
exact E0–E7, or null (unknown/no observed era). Each filters only its own sample's
arc records before the existing 25-record pagination, preserving supplied order.
The matching record count is shown against all supplied records in that row.
The level distribution, population sum and highest observed level still describe
the full row. A nonempty supplied arc list with no filter matches has a distinct
message from an empty supplied list; a missing sample remains unknown and its
selector is disabled. Filters describe per-arc records in that sample and do not
produce a planet-wide development level. Each selector change resets only that
sample's arc page. Level selections survive Atlas date and selected-sample
navigation, whose existing arc-page resets still apply. Clear, replacement and
retained-import activation reset all three selectors to All. Their handlers
recheck the connected root, current binding and loaded import identity.
Registry cards, dated-sample lists, seeks, events and exports are unaffected;
filtering creates no coverage, provider or development claims. Planet and
Universe arc-history buttons retain the original source-row arc indices through
filtering and paging, so they still open the exact displayed arc and lineage
pair.

In the planet panel, selected/current arc records, and in the Universe panel's
current simultaneous sample, can open a paged dated history for that exact
`arc.id` and `lineageId` pair. It lists every supplied observation row in
chronological order. Population and level appear only when that exact pair is
present; `not-inspected`, `no-active-arc-observed`, and inspected rows without
the pair retain distinct status text and unknown arc state. Unsupplied dates
remain outside the list and unknown. Each supplied row can seek Atlas time
through the existing guarded callback bound to the same import and planet.
Opening this history moves keyboard focus to its close control; closing it
returns focus to the exact source arc action after the guarded panel refresh.
Observed level differences do not establish when a transition occurred or
create a planet milestone/Atlas event. Registry cards do not add arc-history
controls.

The track remains labelled
`domain-wide-compiled-events-through-last-requested-year`: it is neither a
planet milestone list nor an Atlas event stream. In particular, accepted
resolution does not imply a successful event outcome. Unknown observation
years, intervals between samples and dates outside the compiled observation
window stay unknown. Retaining earlier imported events after that window
does not extend coverage; an empty filtered event track does not prove the
absence of events. This bounded local comparison registry supplies no
authoritative universe-wide history, `CivilizationProvider` or known snapshot. All
verification/readiness flags stay false and Lab validation remains required.

## Sampled physical environment evidence

`src/civilization-environment-evidence.ts:exportCivilizationEnvironment` accepts
`{universeSeed, sys, bodyAddress, datesNs, sites}`. The caller supplies a resolved
Atlas `StarSystem`, a canonical planet/moon address (string or `BodyAddress`),
1–32 strictly ascending absolute BigInt dates, and 1–32 unique named sites
`{id, direction: [x, y, z]}`. Finite nonzero directions are normalized; at most
256 date/site pairs are accepted. The exporter resolves exactly one body from
the supplied system by canonical ID and resolves a moon's unique parent planet.
It rejects conflicting spatial identities. The caller remains responsible for
the provenance of the resolved system and its relationship to `universeSeed`;
the exporter records their seeds and versions without regenerating the system.

The versioned JSON-safe result labels its fidelity `procedural scenario` and
coverage `sampled-points-and-instants`. All BigInts, including absolute dates
and lifecycle boundaries, become decimal strings. Each date retains the
`planetSnapshotAt` lifecycle state, dated environment and ocean state, and
biosphere stage. Each explicit site retains its full-resolution S4 `placeAt`
answer, with `climate` renamed `catalogueClimate`: local annual climate,
biomes and geophysical air properties are conditioned on catalogue body
properties, including catalogue temperature, and are not a reconstructed dated
atmosphere or climate. The separate dated `environment.estimatedTemperatureK`
does not recalibrate these local fields. Atlas `airClass` does not establish
oxic/anoxic chemistry. An absent surface retains the query's absent result.
The result records address, time, catalogue, surface, biosphere, place model
versions and `HISTORY_VERSION` as the lifecycle aggregation version;
`stellar-evolution.ts` currently exposes no separate version constant.

This evidence is not a Civilization provider or a valid compiled Lab input
bundle. It makes no claim about intervals between samples, whole-body coverage,
population, or development era. Its explicit `unsupportedCivilizationInputs`
list retains the remaining authored work: Kbase, resources, domesticables,
civilization regions and adjacency, transport routes, atmospheric chemistry,
complete environment epochs, and domain/body/origin bindings. Named sites are
points rather than the Lab's region partition. A conversion policy and compiled
annual history are required before this evidence can answer `civilizationAt`.

## Authoring envelope

`src/civilization-authoring-envelope.ts` defines a versioned, reference-only
envelope for that future offline authoring step. It binds the canonical Atlas
planet/moon address and universe seed to explicit Lab domain, system and body
IDs, a decimal absolute `originNs`, and decade-aligned Lab year bounds. The
binding records both the Lab fixture's source body ID and the effective ID
after `expandDomain()` applies `bodyPrefix` to the suffix beginning at the last
colon.

The envelope references domain/system fixture JSON files relative to the
Civilization Lab repository and sampled evidence JSON relative to the Universe
Atlas repository. SHA-256 values refer to exact UTF-8 file bytes, not parsed or
canonicalized JSON; an importer must resolve paths under trusted repository
roots, enforce resolved containment (including symlinks), read and hash bytes,
and verify payload identity. Per-field JSON-pointer provenance and completeness
are explicit author declarations until an importer checks them against the
artifacts and official Lab contract. Template system fixtures may be reused
when their declared hashes agree.

`reviewCivilizationAuthoringEnvelope()` checks only closed record shapes,
declared IDs, path syntax, evidence linkage, time bounds and the effective body
ID mapping. Its result is exactly `authored-inputs-present` with
`artifactBytesVerified: false` and `labValidation: 'required'`. This does not
mean completeness was proven, bytes were read, the Lab accepted the input, a
history was compiled, or a provider is ready. The Lab's own `validateStub`,
`expandDomain` and `validatePlanet` remain authoritative. The offline schema
executor below covers only fixture validation; no compiled-history importer or
snapshot provider is connected to Atlas.

`scripts/verify-civilization-evidence.mjs` adds a read-only, Node-side check for
the referenced Atlas evidence JSON. It reviews the envelope first, resolves
each evidence path under an explicit Atlas root (including symlinks), hashes
the exact file bytes, parses UTF-8 JSON, and compares both exporter version
fields, coverage, universe seed and canonical body address with the declaration.
It also checks the fixed `procedural scenario` fidelity, a canonical system
address belonging to the declared body, 1–32 unique nonempty site IDs with
finite nonzero three-coordinate directions, and 1–32 samples. Each `dateNs`
must be a canonical nonnegative decimal BigInt string (no sign, leading zeros
or fractional/exponent notation), strictly increasing within the closed
`[0, UNIVERSE_END_NS]` universe time range. At most 256 date/site pairs are
allowed; each sample must contain exactly one site record for every declared
site ID, with no unknown or repeated IDs. Directions need not be unit length
for these structural checks.

The CLI envelope is limited to 1 MiB and each evidence artifact to 64 MiB.
Both reads use a regular-file descriptor, read at most its initial size plus
one byte to reject growth, and close the descriptor on every path. The retained
artifact bytes feed both the exact SHA-256 and fatal UTF-8 JSON decoder; a
leading UTF-8 BOM is removed only for parsing. Artifact read failures stay in
declaration order as `read` errors; envelope read failures are CLI
`verification-error` results.

The report version is `atlas-civilization-evidence-verification-3`. Its
per-artifact `hashStatus` and `payloadStatus` retain the separate hash and
payload metadata results; `sampleStructureVerified` reports the bounded
structure checks independently, both per artifact and across all evidence.
`evidenceBytesVerified` requires matching hashes, matching metadata and passing
structure checks for every declared artifact. Structure may pass even when a
hash or metadata comparison fails; it does not establish artifact identity on
its own. Failed structure checks use the `structure` error stage.

Envelope and evidence JSON reject duplicate object keys after escape decoding;
artifact nesting is capped at 64 levels. Original bytes, including any UTF-8
BOM, remain the input to the declared SHA-256; BOM removal applies only when
parsing.

These checks do not validate physical values or truth, interval or whole-body
coverage, every nested exporter field, Lab fixture bytes, field provenance,
history or required-input completeness, or provider readiness. The broader
`artifactBytesVerified` and `labFixtureBytesVerified` remain false, as do
`fieldProvenanceVerified`, `completenessVerified`, `historyCompiled` and
`providerReady`; `labValidation` remains `required`. The local verifier assumes
its trusted repository tree is not being changed concurrently while paths are
read.

`scripts/verify-civilization-lab-fixtures.mjs` checks the referenced Lab fixture
files offline, with explicit arguments:

```powershell
node scripts/verify-civilization-lab-fixtures.mjs --lab-root <trusted-lab-directory> --envelope <envelope.json>
```

It reviews the envelope before reading fixtures, checks lexical and realpath
containment including symlinks, reads only regular files, hashes exact bytes,
and parses strict UTF-8 JSON. Files are limited to 64 MiB each; repeated template
paths are read once and reported separately for each declared system reference.
The supplied Lab root is data only: the verifier imports no code or schema from
it and never runs the Lab simulation.

The report separates byte hashes, JSON parsing, static schema markers and
top-level structure, identity checks, and declared RFC 6901 pointer resolution.
It checks the DomainStub ID/year window and exact system-reference triples
against the envelope, accepts planet or system fixtures, checks their body
identities and effective body ID uniqueness across every system reference, and
requires the bound source body to occur exactly once and expand
to `binding.labBody` using the Lab prefix rule. Every declared DomainStub origin
must name a planet body in that complete effective ID set after all SystemRef
`bodyPrefix` expansions. Empty `origins` is valid, and the Atlas-bound body need
not be an origin. The separate `originsSortedUnique` static structure check
requires strict ascending string order, rejecting duplicate or reversed IDs;
an empty list passes. Unknown IDs and unexpanded template IDs that are absent
from the effective set produce identity-stage errors. Pointer resolution uses actual
artifact values and own properties; array tokens must be canonical in-range
indexes. A resolved pointer establishes only that the declared field exists.
It does not establish the rationale's truth, evidence support, complete field
coverage, required-input completeness, or official Lab schema/semantic validity.
Availability digests, nested environment schemas, epoch coverage and routes
still need the official Lab validators.

The report version is `atlas-civilization-lab-fixture-verification-3`.
`fixtureChecksPassed` means only those bounded checks passed, including origin
membership and sorted uniqueness. `originBodyReferencesMatch` reports membership
independently of hashes, pointer resolution and the other identity checks; it establishes no
origin chronology, provenance or simulated outcome.
`labFixtureBytesVerified` refers only to the declared fixture byte hashes;
`declaredFieldPointersResolved` reports pointer presence separately.
`effectiveBodyIdentitiesUnique` rejects cross-system collisions after prefix
expansion, including reused templates with colliding prefixes; template reuse
with distinct effective body IDs remains valid. Evidence
bytes were not rechecked, so `evidenceBytesVerified` and the broader
`artifactBytesVerified` remain false. `fieldProvenanceVerified` and
`completenessVerified` remain false, `labValidation` remains `required`, and
`historyCompiled`/`providerReady` remain false. As with the evidence verifier,
use a trusted repository tree without concurrent filesystem changes.

Version 3 adds `offlinePreflight`, a bounded diagnostic inventory over the same
parsed fixture bytes. It reports terminal JSON Pointer paths for each artifact
declaration; only an exact pointer declaration marks a parsed terminal as
covered, and a container pointer does not cover descendant values. Duplicate
object keys cannot be distinguished after JSON parsing. The inventory is
independently capped across all declarations and reports truncation rather
than treating a partial scan as complete.

The preflight also lists each inspected effective body, declared availability
states, region IDs, and observed epoch interval unions, gaps and overlaps
against `[0, 2000)`. It preserves source-order and malformed-row diagnostics.
These are observations from parsed bytes, not accepted schema values: it does
not verify availability digests, validate nested field semantics, establish
evidence support, prove required-field completeness, or invoke the sibling
Lab. `offlinePreflight.truncated` and per-artifact/body/aggregate limits must be
reviewed before interpreting the inventory. Those budgets bound the added
diagnostic inventory, not JSON parsing or the verifier's existing checks. All
validation, provenance, completeness, history and provider flags retain their
pending values even when the observed intervals appear to cover the model
range.

## Detached Civilization input bundle

`scripts/verify-civilization-lab-fixtures.mjs` also exports
`captureCivilizationInputBundle(value, labRoot, pins)` and
`serializeCivilizationInputBundle(bundle, pins)` for bundle version
`atlas-civilization-input-bundle-1`. Capture reads each unique declared JSON
fixture once and retains those buffers. The existing fixture checks, SHA-256
records and Base64 payload all use those same bytes; capture does not accept a
separate verification report or reread a verified fixture afterward.

The closed bundle keeps the reviewed authoring envelope and maps the domain and
each system declaration to deduplicated fixture records. It also captures the
implicit `fixtures/planets/temperate.json` JSON dependency and
`docs/transition-table-v1.md` bytes. The caller must pin both dependency hashes
before capture. Stable JSON serialization sorts object keys and the envelope's
declaration lists; the transport digest covers the complete stable payload
except its own digest field. It is explicitly distinct from Civilization
Lab's `inputBundleDigest`, which remains null.

Capture bounds the bundle to 34 distinct JSON fixtures, 64 MiB per fixture,
64 MiB of total raw bytes, a 1 MiB envelope and a 96 MiB serialized bundle.
Over-budget inputs fail; they are never truncated. The serializer checks the
closed shape, exact declaration-to-fixture map, fixed dependency paths, hashes,
byte lengths, canonical Base64 and transport digest before returning JSON. The
serializer requires the caller to provide both fixed dependency SHA-256 pins
again and compares them with the bundle records. It also reparses the decoded
JSON buffers and reruns the existing static fixture, identity and declared-
pointer checks; the serialized `declaredFixtureChecksPassed` flag cannot pass
on its own. This still does not authenticate who produced a bundle: the
transport digest is unkeyed, so a consumer that needs an authenticated artifact
must pin or verify the expected transport digest through a separate trusted
channel. Evidence bytes, field provenance, completeness, official schema
validation, history compilation, compiler code identity and provider readiness
all remain unverified or pending at capture time. This artifact preserves input
data; it does not prove that a consumer authenticated or used these bytes. The
pinned offline consumer below validates fixture schemas and expands the domain
from retained bytes. A separate source-pinned compiler must consume these same
bytes before any compiled-history claim, with its source and dependency identity
bound to an independent trusted channel.

## Pinned offline fixture schema execution

`scripts/validate-civilization-input-bundle.mjs` exports
`validateCivilizationInputBundle(bundle, {labRoot, dataPins, sourcePins, expectedTransportSha256})` and a
read-only CLI. It executes the official Lab fixture validators over the retained
bundle data. Supply the same independent `dataPins` required by the serializer:
`{temperateSha256, transitionTableSha256}`. `sourcePins` is a closed JSON object
whose five keys are `src/environment.mjs`, `src/canonical.mjs`, `src/digest.mjs`,
`src/manifest.mjs` and `src/time.mjs`; every value is an independently trusted
lowercase SHA-256. Pins must come from a trusted channel. Copying claims out of
the bundle or hashing arbitrary local code and immediately trusting those hashes
does not authenticate an input or implementation. `expectedTransportSha256`
must independently identify the approved stable bundle payload through that
trusted channel; the bundle's own unkeyed digest supplies integrity only.
Execution requires both a valid transport digest and a match to this external
pin, before any asynchronous source reads. The caller must trust the source of
the data/source pins and the expected bundle identity; this tool cannot establish
that trust by inspecting the bundle itself.

```powershell
node --experimental-vm-modules scripts/validate-civilization-input-bundle.mjs --bundle captured-input.json --expected-transport-sha256 <trusted-bundle-hash> --lab-root ../civilization-lab --source-pins trusted-schema-source-pins.json --temperate-sha256 <trusted-hash> --transition-table-sha256 <trusted-hash>
```

Use a Node runtime with native TypeScript imports, `crypto.hash` and VM modules.
Unavailable VM module/crypto APIs cause an explicit unsupported-runtime error;
there is no ordinary dynamic-import fallback. The existing serializer first
rechecks the closed bundle, transport digest, independently pinned dependencies,
fixture bytes, declaration identities and pointers. The validator detaches that
serialized result and snapshots caller pins before its first asynchronous read.
Only the five source files are read under the explicit realpath-contained Lab
root, with a 1 MiB limit per regular file, fatal UTF-8 decoding and SHA-256 checks
over the exact retained source buffers. Use a stable trusted source tree without
concurrent filesystem changes; this is not a hostile-filesystem snapshot reader.

Those retained sources are evaluated through `vm.SourceTextModule` with an exact
allowlist of imports and no host resolver. A synthetic `node:fs` exposes only
`readFileSync(exactCapsuleURL, 'utf8')` for the captured fixture and transition
table bytes. Missing captured data throws; Lab data on disk is never consulted.
The synthetic crypto module exposes only `createHash` and `hash`. The trusted
source also receives `Buffer`, `URL` and `structuredClone`. This is an execution
capsule for independently pinned trusted code, **not a security sandbox for
arbitrary JavaScript**. Its synchronous evaluation timeout is 10 seconds.

JSON fixtures are parsed within the VM realm, preserving the official canonical
validator's plain-record semantics. The entry invokes `validateStub` with
`DomainStub` for the domain, `SystemStub` or `PlanetStub` for each declared system
fixture, and `PlanetStub` for the fixed temperate dependency. After a successful
stub check it invokes `validatePlanet` for standalone planets, every embedded
system body and the temperate dependency. UTF-8 BOM behavior follows the official
`readFileSync(..., 'utf8')`/`JSON.parse` path; original byte hashes are preserved.

The schema report has version `atlas-civilization-input-schema-report-2`.
The versioned report records transport, data and source hashes, byte lengths,
Node/V8/OpenSSL/platform/architecture identity and individual validation results.
`officialLabSchemaValidated:true` means exactly these fixture schema/planet
checks passed against the independently pinned source and captured data.
`transportPinMatched:true` records matching the independently supplied approved
bundle payload identity. `schemaSourcePinsMatched` records source matching,
not compiler authentication.
This step does not invoke `expandDomain`, prove field provenance, recheck Atlas
evidence, establish complete authored input coverage, compile history or expose
a provider. `domainExpanded`, `evidenceBytesVerified`, `artifactBytesVerified`,
`fieldProvenanceVerified`, `completenessVerified`, `historyCompiled`,
`compilerCodeIdentityVerified` and `providerReady` remain false;
`labValidation` remains `required` and `labInputBundleDigest` remains null.
Validation failures return a rejected report; load, pin, linker and runtime
failures reject execution. The CLI exits nonzero for either category.

### Authored terminal coverage diagnostic

Schema and expansion reports include `authoredTerminalCoverage`, version
`atlas-civilization-authored-terminal-coverage-1`. It comes from
`serializeCivilizationInputBundleWithCoverage(bundle, pins)`, which returns
`{serializedBundle, authoredTerminalCoverage}`. The existing
`serializeCivilizationInputBundle(bundle, pins)` API still returns the same stable
transport JSON string and applies the same acceptance rules. The additional
diagnostic reuses the fixture inventories computed during serializer checks over
the retained, hash-verified JSON bytes. The consumer exposes it only after the
independent expected transport pin matches; it does not read more fixtures or
accept a caller-supplied inventory.

Each declaration has its own row identified by `kind` (`domain` or `system`) and
`id`, with fixture path and observed SHA-256. Reusing one fixture for several
system IDs does not merge their declarations or coverage. Exact terminal pointers
cover primitive/null values and empty arrays/objects. Declaring a nonempty
container covers none of its descendants. Rows report observed covered/uncovered
terminal counts, declaration pointer counts, resolved/unresolved pointer counts,
and the count of declarations that resolve only to nonterminal containers.
Counts in a truncated scan describe only the terminals observed before the cap.
The fixed temperate dependency is excluded unless it is itself a declared input;
the transition table is excluded.

A row is `complete` only when its inventory finished, no observed terminal is
uncovered, and every declaration pointer resolves. A finished scan with uncovered
terminals or unresolved pointers is `incomplete`. Any unavailable or truncated
scan is `indeterminate`, even if it already observed an uncovered terminal.
The aggregate is `complete` only when every row is complete; any indeterminate
row makes the aggregate indeterminate, otherwise an incomplete row makes it
incomplete. Unresolved pointers still reject serializer acceptance as before, so
successful detached-consumer reports ordinarily have zero unresolved pointers.

The diagnostic is bounded to 33 declarations and 4096 pointers per declaration,
with inventory caps of 32768 nodes, 8192 terminals, 4096 UTF-16 units per observed
pointer and 2 Mi UTF-16 pointer units per declaration. Aggregate inventory caps
are 65536 nodes, 16384 terminals and 4 Mi UTF-16 pointer units, shared across
declarations in stable domain-then-system-ID order. The report retains counts,
inventory status and truncation reasons, without emitting terminal path lists.
These are diagnostic limits, not a claim that all inputs fit the caps.

`complete` means exact coverage of terminals present in these declared fixture
bytes. It does not establish that all required simulation fields exist, that
field evidence is correct, or that the input is complete for Atlas. Coverage
diagnostics do not change official schema/domain success or CLI exit behavior.
`coverageVerified`, `fieldProvenanceVerified`, `completenessVerified` and
`providerReady` remain false in both consumer modes.

### Captured domain expansion

`expandCivilizationInputBundle(bundle, options)` adds official `expandDomain`
execution after those same fixture checks. The CLI selects it with
`--expand-domain`; all six required CLI values and independent data/transport
pins still apply. Its source pin object must contain exactly the paths exported
as `CIVILIZATION_EXPANSION_SOURCE_PATHS`: `src/domain.mjs`, `src/canonical.mjs`,
`src/environment.mjs`, `src/civ-input.mjs`, `src/planet.mjs`,
`src/state-witness.mjs`, `src/delta-witness.mjs`, `src/witness.mjs`,
`src/digest.mjs`, `src/time.mjs`, `src/rng.mjs`, `src/hazard.mjs`,
`src/events.mjs`, `src/polities.mjs`, `src/tech.mjs`, `src/m2b.mjs`,
`src/catalogue.mjs`, `src/manifest.mjs`, `src/fixed.mjs`, `src/chains.mjs`,
`src/provenance.mjs` and `src/catalogue-data.json`. Each source/data file has
the same realpath containment, regular-file, byte-size, UTF-8 and independent
SHA-256 requirements as schema execution.

The linker allows only the enumerated static dependency edges in that closure.
Only `catalogue.mjs` may import `./catalogue-data.json`, and it must supply
exactly `{type:'json'}`. The retained JSON is parsed in the VM realm and exposed
through a synthetic module. Import attributes elsewhere, other static edges,
dynamic imports and host resolution are rejected. Fixtures and the transition
table still come exclusively from the retained bundle bytes. The entry passes
the captured domain fixture path string to `expandDomain`, letting the official
Lab reader parse the retained domain bytes inside the VM realm.

An expansion report has version `atlas-civilization-input-expansion-report-2`.
It preserves the individual fixture checks and includes `expansion` with a
success result or rejection message. Successful expansion returns only domain
identity/year bounds/origins, system/body identities, planet identities, route
endpoint/kind identities and counts. Summary arrays are limited to 4096 entries,
identity strings to 1024 UTF-16 units, and the serialized summary to 1,048,576
UTF-16 units. The report sets `domainExpanded:true` only when official expansion
returns and the summary meets these limits. A schema or expansion rejection
causes a nonzero CLI exit; source/load/link/runtime errors reject execution.

Expansion validates authored domain relationships and routes. It does not run
simulation or compile history, establish Atlas evidence/field provenance or
complete coverage, or establish compiler/provider readiness.
`expansionSourcePinsMatched` records the larger closure matching independent
pins; `coverageVerified`, `evidenceBytesVerified`, `artifactBytesVerified`,
`fieldProvenanceVerified`, `completenessVerified`, `historyCompiled`,
`compilerCodeIdentityVerified` and `providerReady` remain false.
`labValidation` remains `required` and `labInputBundleDigest` remains null.

### Standalone primitive field-binding diagnostic

`scripts/review-civilization-field-bindings.mjs` reviews an optional, separate
sidecar without changing the closed authoring envelope or input bundle, their
serializer, or the schema/expansion capsule reports. Run it with:

```powershell
node scripts/review-civilization-field-bindings.mjs --bundle <bundle.json> --sidecar <bindings.json> --atlas-root <atlas-data-root> --temperate-sha256 <independent-hash> --transition-table-sha256 <independent-hash> --expected-transport-sha256 <independent-hash>
```

The sidecar has this closed shape; every binding, target and source record is
also closed:

```json
{
  "version": "atlas-civilization-primitive-bindings-1",
  "transportSha256": "<bundle SHA-256>",
  "bindings": [
    {
      "target": {"kind": "system", "id": "<declared system ID>", "pointer": "/<authored field>"},
      "source": {"evidenceId": "<declared evidence ID>", "pointer": "/<source field>"},
      "relation": "same-json-primitive"
    }
  ]
}
```

`target.kind` is `domain` or `system`. A domain uses the envelope binding's
`domainId`; a system uses its declaration ID, including when several systems
share a fixture path. Each target must identify exactly one declaration and
exactly one of its authored field pointers. That field must declare
`source:'atlas-evidence'` and include the source evidence ID in `evidenceIds`.
Duplicate target identities are rejected. Parent pointers cannot authorize a
binding for a child field.

The bundle first passes the existing transport serializer and independent
dependency/transport pins. The diagnostic decodes fixture bytes retained in
that validated transport, rather than opening Lab fixtures. The additive
`captureVerifiedCivilizationEvidence()` API retains source buffers only when
their exact bytes pass the existing evidence hash, identity and bounded sample
structure checks. The diagnostic parses those same buffers; it never reopens a
source after verification. Its Atlas root is a data root and supplies no code.
Ordinary `verifyCivilizationEvidenceArtifacts()` output and behavior are
unchanged.

Pointers use RFC 6901 escaping, own properties and canonical decimal array
indices. The empty source pointer selects the root, which is unsupported when
it is a container; missing properties remain distinct from explicit JSON null.
`same-json-primitive` means type-sensitive equality of parsed finite JSON
numbers, strings, booleans or null. It does not compare decimal lexemes:
numeric spellings such as `1` and `1.0` compare equally, JSON numbers have
JavaScript number precision, and `-0` equals `0`. Containers and nonfinite
numbers are unsupported. No transforms, units, tolerances or interpolation
are inferred.

The report version is `atlas-civilization-field-binding-review-1`. Each binding
reports `matched`, `mismatched`, `source-unavailable`, `source-pointer-missing`
or `unsupported-value`. Source verification failures, including exhausted
aggregate read budget, produce unavailable sources. Reports contain binding
identities, pointers, counts and evidence failure stages, with no payload value
excerpts. The sidecar is limited to 1 MiB and 4096 bindings; each pointer to
4096 UTF-16 units and all pointers together to 1 Mi UTF-16 units. Evidence
capture has a shared 64 MiB budget across attempted artifact reads, in
addition to the existing per-artifact limit.

A well-formed diagnostic exits zero even for mismatches or unavailable sources;
invalid input, digest disagreement and execution errors exit nonzero. A match
does not establish provenance, physical truth, required-field completeness or
coverage. `fieldProvenanceVerified`, `completenessVerified`, `coverageVerified`,
`providerReady` and `historyCompiled` remain false. This command does not run
official Lab validation or compile a history.

## Remaining integration work

Source inspection of the sibling repository found these concrete boundaries:

- `src/planet.mjs:createPlanet` and `src/domain.mjs:createDomain` are Node
  simulation APIs. Their dependency `src/environment.mjs` reads fixtures and
  the transition contract through `node:fs`; digest code uses Node facilities.
  They are not a browser package that Atlas can directly import.
- A future trusted compiler capsule must include the transitive source and data
  dependencies, including `src/catalogue.mjs`'s JSON import of
  `src/catalogue-data.json`, as well as the runtime identity. Hashing files
  alone records observed bytes; the expected capsule digest must come from a
  trusted source. Ordinary dynamic import of the sibling modules would bypass
  any detached fixture resolver.
- Compilation may stop before its configured end when all lineages are
  terminal. A future execution report must separate the declared endpoint, the
  actual configured tick endpoint, and the returned `result.state.tick`; it
  must derive inspected ticks from returned ledgers rather than requested
  sample ticks.
- `createDomainDefinition`/`expandDomain` consume authored stub fixture schemas;
  the lab README explicitly says Atlas is not integrated. There is no Atlas
  environment provider or stable browser snapshot export in the inspected API.
- The lab environment requires lifecycle, sorted region partition, resources,
  carrying capacity, environment epochs and routes with explicit provenance.
  Atlas's `stellar-evolution.ts` and `world-surface.ts` provide useful physical
  history, but cannot supply that entire civilizational input contract alone.
  Mapping a planet to the temperate fixture would misrepresent fixture output
  as that planet's actual history.
- `inspection.mjs:inspectionTicks`, `refine-year.mjs` and `views.mjs` provide
  projection/view ingredients. A provider/exporter must select the queried
  body's current state and annual projection, retain lab causal IDs, and bind
  the compiled result to the explicit Atlas address and environment bundle.
  It must not use global `firstEras` or `maxEra` as a planet's dated state.
- The [`annualHierarchy(t)` exporter](../../civilization-lab/src/annual-inspection.mjs#L5)
  carries each arc's current `industrialEra` beside its population at the root
  start/end states. `refineYear()` propagates those authoritative decade
  boundary states into annual samples, including regressions. The Lab now also
  has a versioned, scenario-labelled observation export in
  [`annual-body-export.mjs`](../../civilization-lab/src/annual-body-export.mjs)
  with sparse-inspection and provenance checks. It deliberately does not infer
  an Atlas address, environment binding, annual outcome or provider identity.
  Its `arcs` records supply contemporary per-arc populations and eras, which a
  provider must preserve in bridge-4 snapshots rather than replacing them with
  one body's maximum. Its domain-wide source events are not relabelled as body
  events.
- Every observation's `annualOutcome` remains explicitly `not-modelled`: annual
  population/era refinement does not derive annual lineage outcomes. Bridge-4
  preserves that status and source reason even in a known population/era
  snapshot. An authoritative dated outcome source is still required before a
  future bridge can expose a known annual outcome; a final whole-run outcome
  must not be substituted for the requested year's outcome.

The next implementation should extend offline consumption of the captured
authoring inputs: verify field provenance and complete coverage, execute the
remaining official domain expansion checks, then compile a dated history in a
separately pinned compiler capsule, retaining the explicit unknown annual outcome.
Only after that can a versioned snapshot provider connect the compiled output
to Atlas through this contract. An offline artifact or worker/server boundary
avoids importing Node filesystem dependencies into the browser. The sibling
Lab has a separate scenario observation export, but no Atlas provider is
connected.

## Status

The adapter, Atlas sampled physical evidence exporter, reference-only authoring
envelope, read-only Atlas evidence and Lab fixture verifiers, detached input
bundle producer, pinned offline fixture schema executor, and Lab-side observation
export are present. The producer can
capture a reviewed envelope and pinned fixture bytes; it does not establish a
complete authored Lab input, browser-capable provider or compiled-history
application wiring. The selected planet's memory-only imported observation
and domain-event display, including its bounded local comparison registry, is
available as described above; it establishes no authoritative universe-wide or
verified history. No compiled history or simulation
verification is claimed. A trusted
offline importer must consume the captured bytes, establish provenance and
complete coverage, finish the official domain checks and compilation before
annual snapshots can reach a provider. Their annual outcomes remain explicitly
unknown until an authoritative dated outcome source and a future bridge
contract exist.

The selected planet's offline observation panel accepts both a single-body v2
export and the Civilization Lab multi-body annual bundle. For a bundle, the
authored envelope's `labBody` selects one member; Atlas validates and registers
that selected member under the envelope's planet address. Reuse the same bundle
with a separate envelope to review another planet. Other members are not
registered automatically, and bundle digests remain declared source metadata,
not authenticated provenance or coverage.

## Optional annual spatial observation attachment

The existing Civilization observation panel can attach Civilization Lab's exact
`civ-lab-annual-spatial-observations-1` JSON to an already loaded annual body-v2
import. Select the optional regional file in the planet panel. Its “Regional
population observations” section is also available when that retained import is
opened in the universe view. The attachment does not create an Atlas provider,
modify population or the planet renderer, or establish geography.

`civilization-observation-import.ts` retains the complete Civ canonical JSON of
the source body document, or the explicitly selected bundle member, before the
display decoder converts decimal population strings to BigInt. `Loaded` retains
its SHA-256 and UTF-8 byte length using
`civ-canonical-json-utf8-no-newline`. This identity covers the entire document:
provenance, actual/configured interval, exact requested years, all arc summaries,
events, annual outcomes and observation/event scopes. A bundle's original file
bytes and its selected single-body member are different identities. Neither
canonical identity authenticates original file bytes or simulation witnesses.

The Atlas-owned spatial reader rejects duplicate JSON keys, malformed UTF-8 or
Unicode, unsafe/fractional numbers and negative zero. It checks closed records,
fixed policies/scopes, sorted and parent-qualified region/cell/site identities,
exactly sixteen cells per region, opaque tokens in 0..1023, inherited categorical
cell state, arc sampled/summary eras, and exact BigInt cell → region → arc → body
conservation. It removes only the declared spatial fields to reconstruct the
complete body-v2 artifact, requires exact canonical equality with the loaded
parent, runs the existing body importer on that projection, and independently
requires the projection's SHA-256 and byte length to equal `annualBodyPin` and
the loaded parent's pin. A year/seed/population subset match is insufficient.
The existing body importer's event checks remain the validation boundary; this
does not run the complete Civ event schema or replay event semantics.

Source tick and offset follow the actual compiled final boundary: intermediate
decade boundaries use the new decade, while only the actual final boundary uses
the preceding decade at offset ten. Boundary threshold evidence uses the start
boundary at offsets zero through nine and the endpoint at ten. Its population
and status are checked against 1000, independently of annual cell population.
History/onset ticks must fit the available interval and boundary. Active
left-censored episodes require unknown onset with null `foundingTick`/`townId`;
non-censored episodes require the exact Civ canonical `[siteId, foundingTick]`
hash. Supplied history continuity and threshold history are not replayed.

The UI shows one supplied annual sample, one selected arc and one region's
sixteen cells at a time. It uses the existing
`civilizationObservationIndexAt`/`civilizationObservationNeighborsAt` helpers:
a supplied annual row covers its local year, sparse years stay unknown, and
the compiled end is a single instant. Sample buttons use the existing guarded
Atlas date seek with `originNs + year * YEAR_NS`; no threshold event dates,
interpolation or extrapolation are added. Annual population and boundary
threshold population are labelled separately. Logical sites and opaque tokens
create no surface markers, positions, settlements or residents. Left-censored
episode onset stays unknown. Categories remain annual hierarchy staircase
samples, and annual lineage outcomes remain `not-modelled`.

The separate Civ resident and partial species cohort ledgers can now be attached
through the [allocation review boundary](settlement-allocation-import.md).
Spatial threshold sites alone still supply no settlement residents. No species
membership, settlement founding, occupancy, capacity, continuity or Atlas
placement is inferred from spatial observations. Refer to Civ's
[`annual-spatial-export.md`](../../civilization-lab/docs/annual-spatial-export.md)
and [`settlement-resident-allocation.md`](../../civilization-lab/docs/settlement-resident-allocation.md)
for the source-owned contracts.

The spatial reader limits source and canonical JSON to 32 MiB, nesting to 64,
parsed values to one million nodes, arrays to 50,000 entries, individual text to
65,536 UTF-16 units and total key/value text to 32 Mi units. It accepts at most
10,000 observations, 4096 arcs per observation, 4096 regions per arc and 250,000
total emitted cell rows, with decimal populations bounded to 4096 digits.
Threshold hash checks use batches of at most 128 WebCrypto jobs. The inherited
annual importer additionally limits the full projected body document to 16 MiB,
500,000 nodes, depth 32 and years 0..2,000,000; this slice does not broaden that
existing Atlas date/import boundary. Oversized inputs reject the entire
attachment without truncation. The current registry's shared **32 imports /
32 MiB source bytes** includes envelope bytes, complete original annual file or
bundle bytes and spatial attachment bytes. The attachment maximum does not
reserve additional registry space, and source-byte accounting is not a decoded
memory measurement.

Attachments belong to a specific `Loaded` object. Parent file selection drops
the prior attachment before reading, including partial or failed replacements;
successful parent replacement starts without an attachment. Replacing or
clearing a spatial attachment removes its previous source-byte charge. Clear,
seed changes, registry removal/clear and parent replacement invalidate pending
reads. Navigation invalidates unfinished attachment reads, including leaving and
returning to the same planet before completion. Completed attachments can travel
with their parent in the existing memory-only registry. Every asynchronous
publication checks request generation, owning parent, seed/body context and
registry entry again, and capacity is checked before reading and before retaining.

The next Atlas-owned boundary is the [exact-sample settlement binding](settlement-binding.md).
It links an explicit settlement destination to an authored body-fixed point and
can review one-point surface evidence, but currently remains a contract/reviewer
without panel authoring, navigation or rendering integration.
