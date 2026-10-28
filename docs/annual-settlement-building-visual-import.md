# Annual Settlement Building visual import

Atlas has an independent reader and an explicit Show/Hide preview for the
proposal-only `building-visual-binding-1` sidecar. No Building Lab runtime is
imported. The reader returns reviewed sources and an explicit transform; the
scene controller freshly reopens those sources before mounting the selected
mesh in the current planet view.

`reviewAtlasAnnualSettlementBuildingVisual` in
`src/atlas-settlement-building-visual.ts` reopens the exact annual
`settlement-plan-2`, Civilization annual transport, symbol mapping, selected
Building original, binding sidecar and GLB bytes. The supplied body, date,
universe and version context must match the freshly reviewed plan and symbols.
The chosen plan instance must occur in the current symbol/development-level
selection. Its exact Building ID, revision, digest and byte length must match
both plan-2 and the binding. The selected geometry artifact ID, geometry role,
GLB media type, digest and length must match the complete Building declaration
and original GLB bytes.

The reader accepts bounded originals only: plan 16 MiB, annual transport
32 MiB, Building JSON 4 MiB, binding JSON 64 KiB, GLB 32 MiB and GLB JSON
2 MiB. The reader validates the GLB v2 container and selected scene's reachable
node and mesh references. The Show controller then reopens the exact review and
runs Atlas's full GLB preview profile before loading. Neither stage asserts
construction, collision, occupancy, suitability, rights or Atlas admission;
the reader's `claims` keep those states explicitly false.

To show it, attach the complete annual plan, current Civ transport, current
symbol sidecar, exact Building original, binding and pinned GLB in the annual
plan workspace. Choose a plan instance and press **Freshly review exact
Building scene and instance**, then **Show selected Building scene**. These
original bytes are charged to the existing shared 32 MiB retained-source
registry. Show retires any other Atlas individual preview first, waits for its
parse/disposal lifecycle, reserves the selected scene against terrain memory,
then mounts the reviewed transforms. Hide, source/context replacement,
navigation, focus loss, detached UI, renderer replacement and pagehide retire
the preview and release its resources.

The shared Species GLB loader now accepts the binding's explicit scene index.
Its stricter profile admits at most 16 scenes and 512 total nodes. Each node
must belong to exactly one scene; scene graphs must be disjoint and mesh
references must be in bounds. Existing primitive, accessor, image, animation
and 16 MiB preview estimate limits apply across the complete GLB, including
unselected scenes. The previous one-scene Species case still selects its
declared default scene. Unsupported scene graphs are rejected before image
decoding. A valid binding can still fail this stricter Atlas preview profile or
the device's available terrain headroom.

The returned body mapping comes from the freshly reviewed symbol declaration;
instance translation and yaw come from the exact plan instance; scene-root
translation, XYZW rotation and positive scale come from the binding. The
renderer composes those declared transforms without inferring a fit from
wireframe envelopes. Wireframes remain visible as authored envelope
declarations alongside the mesh.

The mesh is an illustrative visual only. Atlas's preview profile does not
establish construction, collision, occupancy, suitability, rights or physical
placement. The complete file's node, GLTF resource and memory limits apply even
though only one scene is mounted. Existing wireframe envelopes remain authored
declaration previews and do not supply mesh placement offsets.

See also the [annual Settlement presentation](annual-settlement-plan-presentation.md)
and the [Building Lab binding contract](../../building-lab/docs/building-visual-binding.md).
