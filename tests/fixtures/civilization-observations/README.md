# Civilization observation contract fixture

`colony-arrival-v1.json` is an actual serialized output of Civilization Lab's
`createAnnualBodyExport` for `forced('COLONY_FOUNDED')`, two compiled ticks,
body `stub:s00:b1`, and requested years 10, 11, 19 and 20. The Atlas contract
test decodes these exact bytes through its offline review importer.

`provenance.json` binds the artifact to the observed producer commit, dirty
worktree state, exporter and test hashes, 31 captured input-file hashes, and
the artifact SHA-256. The Civilization checkout was dirty when this fixture was
captured. This is evidence of wire-format compatibility for that captured
source state, not an official Civilization release, an authenticated source,
or a claim that Atlas has adopted a Civilization provider. Refresh the fixture
only from a deliberate, recorded producer snapshot.
