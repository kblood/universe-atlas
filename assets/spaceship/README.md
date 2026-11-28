# Spacecraft interior kit v1

An original, fixed procedural Blender kit for the standalone SpaceshipLab. Twelve editable modules use restrained industrial materials, pressure seals, service fasteners, vents, visible valves and machine housings. No imported assets, image generation, checkpoints, downloads, uploads or publishing were used.

## Files and integration

- `v1/spacecraft-kit.blend`: editable Blender 5.2.2 LTS source.
- `v1/spaceship_kit.py`: exact generation-source snapshot, matching the generator hash recorded in the module manifest. Execution goes through the named assetctl operation, never a caller script.
- `v1/asset-brief.json`: byte-preserved validated generation brief.
- `v1/spacecraft-kit.glb`: preserved original export.
- `../../public/assets/spaceship/spacecraft-kit.glb`: browser runtime copy at `/assets/spaceship/spacecraft-kit.glb`.
- `../../public/assets/spaceship/spacecraft-kit.glb.asset.json`: schema-valid assetctl package with hashes, original provenance and technical validation.
- `../../../Assets/_assetctl/spacecraft-kit-v1-review/`: six rendered views, sheet and review manifest; review outputs stay outside source assets.

Load the GLB once. Find each root by name, clone it, and reset its translation before placing it in the ship. Source roots are spaced on a catalogue grid. Roots have identity rotation/scale, meters as units, Y up, +Z front. Each root has one child mesh with material groups; cloned material changes must clone materials to avoid changing every copy.

| Root | Nominal width × height × depth (m) | Use |
| --- | --- | --- |
| deck_panel_2m | 2 × .16 × 2 | Deck surface y=0, structural thickness below |
| wall_panel_2m | 2 × 2.8 × .2 | Wall attachment plane z=0 |
| ceiling_panel_2m | 2 × .15 × 2 | Attach at ceiling, lights face downward |
| hatch_frame | 2.1 × 2.65 × .28 | Hollow pressure frame; opening about 1.5 × 2.2 |
| hatch_leaf | 1.4 × 2.1 × .15 | Separate sliding door root |
| oxygen_rack | 1.15 × 1.95 × .62 | Pressure vessels, manifold, valves and gauges |
| power_cabinet | 1 × 1.9 × .55 | Breakers, vent, status strip |
| coolant_pump | 1.15 × .9 × .75 | Finned motor, pump housing, pipe flanges |
| navigation_console | 1.3 × 1.41 × .68 | Display, telemetry bars, controls |
| cargo_case | 1.05 × .75 × .71 | Straps, latches and handle |
| breach_panel | 2 × 2.8 × .2 | Open breach geometry; seal with a separate repair plate |
| repair_station | 1.1 × 1.5 × .4 | Tool board and supply drawer |

Dimensions are nominal design envelopes; the component geometry may extend slightly for trim/handles. Use actual loaded bounds for collision. The hatch frame needs separate jamb/lintel colliders, never a solid box across its opening. Room collision, compartment pressure, damage, fire and repair state belong to SpaceshipLab; the exported component roots expose `moduleType`, `system` and `repairable` metadata.

## Generation and observed validation

From the IWSDK workspace root, after installing the locked assetctl dependencies:

```powershell
$env:ASSETCTL_BLENDER='C:\tools\Blender\blender.exe'
node tools/assetctl/assetctl.mjs contract validate asset-brief universe-atlas/assets/spaceship/asset-brief.json
node tools/assetctl/assetctl.mjs blender spaceship-kit --input universe-atlas/assets/spaceship/asset-brief.json --output universe-atlas/assets/spaceship/new-candidate
node tools/assetctl/assetctl.mjs validate universe-atlas/assets/spaceship/new-candidate/spacecraft-kit.glb
node tools/assetctl/assetctl.mjs blender render-sheet --input universe-atlas/assets/spaceship/new-candidate/spacecraft-kit.blend --output Assets/_assetctl/spacecraft-new-review --width 768 --height 768
```

Every generation needs a fresh output directory. The operation accepts only the fixed v1 brief identity, provider, version and seed, and guards canonical input/output paths. It accepts no Python, shell, external assets or free-form geometry instructions.

The shipped candidate's brief passed schema validation. GLB validation reported **6,112 triangles, 12 meshes, 56 material primitives, 8 shared materials, 460,640 bytes, no textures**, zero Khronos errors/warnings, zero nonfinite accessors and zero degenerate triangles. UV0 and normals are exported. SHA-256: `70c0a46b75d8f160d69765e2cb6615aaf5778f57f35210c0349bdc183482734d`.

The authoring module manifest reports 11,696 triangles because its initial in-memory inventory includes orphan mesh datablocks left by joining components. The saved Blender source and exported GLB contain **6,112** rendered triangles; the standardized render-sheet report and package manifest record that runtime count. The original generation record is preserved unchanged.

Hero review was inspected: all twelve modules are visible and distinct, with readable panels, piping and service details. Broad catalogue framing limits assessment of small fasteners. The material palette is untextured and clean; worn surface detail is not authored. No LODs or baked collision are claimed. The focused `tools/assetctl/test/spaceship-kit.test.mjs` smoke test is supplied but was not run during this task. Device performance, headset visual acceptance, collision acceptance and final shipping approval remain open.
