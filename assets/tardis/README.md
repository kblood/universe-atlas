# TARDIS asset sources

Versioned copies of the TARDIS model sources. The originals were built in
`IWSDK/Assets/_assetctl/tardis-v1/`, which is git-ignored scratch space; the
GLB manifests in `public/assets/tardis/` still name that original path.

- `source/generate_tardis.py`: standalone, deterministic Blender generator
  (Blender 5.2.2 LTS, background mode). Not part of the allowlisted assetctl
  bridge. sha256 `be579c0d4203cc5fdd9e4f5b6707da4e22d26ce7561507f286002b4e569064f0`,
  byte-identical to the copy used for build-006.
- `source/review_closeups.py`: close-up review renderer.
- `source/tardis-*.brief.json`: asset briefs (pass `contract validate`).
- `review/*-render-sheet.png`: build-006 review sheets.

Licence is `NOASSERTION`. The police-box design is a BBC trade mark; clear it
before any public release.
