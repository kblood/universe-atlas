# Settlement allocation ledger review

Atlas's existing Civilization observation panel can attach complete Civ
`civ-settlement-resident-allocation-ledger-1` histories after the exact annual
body-v2 import and optional spatial attachment have been reviewed. This is a
memory-only observation viewer. It creates no provider, planet placement,
settlements, individuals, species definitions or simulation population.

Choose the optional allocation JSON in the planet panel. A standalone resident
ledger needs exactly its original `{version, records}` object. Cohorts require
the following Atlas-owned transport envelope, with complete histories rather
than just the embedded parent snapshots:

```json
{
  "version": "atlas-settlement-cohort-review-input-1",
  "residentAllocationLedger": {"version": "civ-settlement-resident-allocation-ledger-1", "records": []},
  "speciesCompositionLedger": {"version": "civ-species-composition-adoption-ledger-1", "records": []},
  "compositionSource": {},
  "parents": {
    "speciesCompositionRecordSha256": "<explicit historical parent record digest>",
    "residentAllocationRecordSha256": "<explicit historical parent record digest>"
  },
  "ledger": {"version": "civ-settlement-species-allocation-ledger-1", "records": []}
}
```

This shows the closed transport shape; empty placeholder parents/source are
invalid. `compositionSource` is the complete single-body export or complete
multi-body bundle named by the composition parent. The complete spatial and
annual body sources come from the retained, independently reviewed import.
The reader keeps the supplied transport, complete histories, and explicit
parent selections. It does not select newer parents or species revisions.

The spatial reader now additionally retains its entire frozen validated
artifact and canonical pin. Its existing complete body projection/equality and
SHA-256/byte-length join are unchanged. Original file bytes and canonical parsed
JSON identities remain different. Resident review checks closed records,
provenance conflict keys, canonical record hashes, decision-ID uniqueness,
ordered explicit replacement chains, all cell budgets, exact settlement-ID
locations across historical records, threshold declarations, null left-censored
founding fields, and all fixed false verification/effect flags. It matches a
current resident snapshot and both complete source pins to the retained spatial
context; equal population or a matching year is insufficient.

Cohort review reuses the existing Atlas composition ledger/source readers. Both
complete parent histories are limited to 1,024 records. Every embedded parent
must equal its exact historical record. The explicitly selected pair must join
on full provenance, body, year, tick, interval, outcome and arc summary. Its
resident snapshot must match the retained complete sources; its composition
snapshot must match the complete supplied composition source. The complete
selected body projection of that source must equal the retained canonical
annual body, including every observation and event. Each source pin is computed
from its entire canonical parsed document. The existing Atlas annual/source
event checks remain the boundary; Atlas does not import Civ's full event schema,
run Civ creation APIs, authenticate original source bytes or replay witnesses.

Every child destination must exactly cover its resident parent's settlements
and explicit cell residuals, including zero budgets. BigInt arithmetic checks
each destination closure, each exact species/revision total plus `notLocated`,
the full arc total, and aggregate residual closure. Sparse assignments must be
positive, sorted, unique and reference exact adopted species revisions.
`unallocated` means not assigned to a settlement; `speciesUnassigned` means
destination residents not attributed to species; `notLocated` means adopted
known species counts not attributed to destinations. Arc proposal `unassigned`
also remains visible. These residuals do not establish absence or extra species.

The original explicitly selected `parents` remain unchanged. In addition, each
active child's exact embedded pair is independently reviewed against the same
complete sources at its own supplied observation. This is a derived per-sample
review, not automatic parent selection or replacement.

Active child records report `current-supplied-sources-only`, `stale-parent`,
`not-reviewed-other-observation` or `stale-source-context`. Parent replacement,
even rationale-only replacement, makes the old child stale. Historical records
remain selectable in supplied order and are labelled
`replaced-in-supplied-ledger`. A current status is a parsed scenario consistency
claim only. Supplied complete histories cannot reveal records the caller omitted.

The [discrete settlement sample review](settlement-sample-timeline.md) adds an
exact full-identity selector and up to 25 supplied dates per page. Each row
keeps missing/stale residents, cohorts and bindings unknown, and shows distinct
residuals. Its sample button seeks only the exact retained Atlas date.
Independent binding originals remain separate and require a fresh review for
the exact sample; points and representations never inherit another date.

The separate historical inspector shows one historical decision, one resident cell, one cohort destination
and one exact adopted species at a time. It displays source pins, parent record
digests and decision declarations. Counts require the exact Atlas sample instant
`originNs + sampleYear * YEAR_NS` and matching body/provenance/interval context.
The existing spatial annual display still uses its own local-year coverage;
allocation counts never inherit that coverage. Sparse years remain unknown.
Sample seeks use only rows retained in the parent annual import.

Replacing or clearing the allocation file immediately removes the old attachment
and byte charge, including failed or partial replacements. Replacing/clearing
the spatial or annual parent removes its allocation child. Navigation retires
pending reads. Publication checks request generation, exact owning parent,
spatial identity, seed/body context and registry identity after asynchronous
work. Completed attachments travel with their exact parent in the existing
registry. All retained original attachment bytes count toward the shared
32 imports/32 MiB source-byte limit; no extra capacity is reserved.

The entire transport and canonical JSON are capped at 32 MiB, depth 64 and one
million values. Arrays have at most 250,000 entries; text/key lengths are capped
at 65,536 UTF-16 units with 32 Mi units combined. The inherited composition byte
reader additionally limits string values to 16 Mi units. Resident and cohort
ledgers each have at most 1,024 records. Civ's per-decision limits of 256 regions,
4,096 cells/settlements, 8,192 destinations, 1,024 species and 65,536 positive
cohort rows remain enforced. Complete composition sources stay capped at 16 MiB.
Limits reject whole inputs without truncation. Byte accounting is not a decoded
memory measurement. This slice supplies no source-download, export, persistence,
allocation authoring or integration with the independent specimen panel.

The semantic review adaptations in `src/civ-allocation/` were derived from the
Civ-owned source files read on 2026-10-27:

| Source | Observed original file SHA-256 |
| --- | --- |
| `civilization-lab/src/settlement-resident-allocation.mjs` | `532972d9dc981f588b21450f03d8e2eb984e644334122d267170ed37a12f9129` |
| `civilization-lab/src/settlement-species-allocation.mjs` | `a1e92a5203eb30d5f7743cdd446c8785a2cd53fe84d0202d798dce2f83d5e4c7` |

Atlas removes creation APIs and Node dependencies, uses asynchronous WebCrypto
hashing and its existing canonical encoding, and owns the explicit source/context
join above. No code is loaded from a sibling repository at runtime. The source
contracts remain [resident allocation](../../civilization-lab/docs/settlement-resident-allocation.md)
and [partial species cohorts](../../civilization-lab/docs/settlement-species-allocation.md).
