# Civilization annual body export fixtures

## Same-run, multiple-planet colony levels

`annual-multiplanet-home-v2.json` and `annual-multiplanet-colony-v2.json` are
separate body exports from the same deterministic `COLONY_FOUNDED` source run.
The source was Civilization Lab `tests/civ-helpers.mjs` (`forced('COLONY_FOUNDED')`)
with `ticks = 2`, run through `createDomain` and `createAnnualBodyExport` at
years `[10, 19, 20, 29]`. The checkout was dirty when generated; its HEAD was
`350d327360664777fe8682571248a74f14ac1a7f`.

Both bodies share domain `standalone:s00`, seed `m2-reach:COLONY_FOUNDED`, and
lineage `lin:stub:s00:b0`. At year 10, the home-body arc
`arc:stub:s00:b0:lin:stub:s00:b0:0` has population 10,000 and era E0, while the
colony-body arc `arc:stub:s00:b1:lin:stub:s00:b0:0` has population 4,000 and
era E5. The result digest is
`d1c0a9e53c412dd0b45bca0a743a6da6e59f8fb3e8cad74a4d4c20040956f9d7`; the
event digest is
`ce6148793402ce4f7ecc3eb11106fd1d62397bc921eec5b72ec162e0026ebe7a`.
These are source declarations retained by Atlas, not Atlas-authenticated
provenance or claims of complete coverage.

`annual-multiplanet-bundle-v1.json` is the multi-body bundle generated from that
same run by Civilization Lab's `createAnnualBodyExportBundle`. It stores the
same two bodies and annual samples with the common event stream and provenance
once. Atlas selects one member using the envelope's declared `labBody` and
still validates that member as a standard v2 observation export. Each planet
requires its own authored binding envelope; importing one member does not
validate or register the other members.

## Era regression

`annual-era-regression-v2.json` is a verbatim canonical JSON export produced from the separate Civilization Lab checkout on 2026-10-26. Source branch/head: `main` / `350d327`; the source checkout was dirty, including the annual exporter and the simulation domain code. The export declares its own input, manifest, recipe, result and event digests; Atlas's offline importer retains these declarations but does not authenticate them.

Generation used the existing `tests/annual-body-arrival-era.test.mjs` scenario: `forced('TECH_LOSS')`, `fixtures/planets/home-system.json`, two ticks, initial population `1000000`, tiers `[4,0,0,0,4,0,0]`, body `stub:s00:b0`, and annual samples `[0,9,10,19]`. The observed body and its single arc retain eras `[4,4,0,0]`, positive population and `annualOutcome: not-modelled`. The stable arc ID is preserved across the regression. This fixture validates import behavior; it is not a calibrated history or complete coverage claim.
