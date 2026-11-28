"""Supplementary interior close-up review renders for the TARDIS GLBs.

STANDALONE SCRIPT - NOT part of the allowlisted assetctl bridge. It only
imports a GLB read-only and writes PNGs into a fresh output directory:

    blender -b --factory-startup --python-exit-code 1 \
        --python Assets/_assetctl/tardis-v1/review_closeups.py -- --glb <file.glb> --out <fresh-dir>

Camera positions are fixed and given in runtime Y-up metres (x, y, z).
"""

import bpy
import math
import os
import sys
from mathutils import Vector

VIEWS = {
    "interior": [
        ("closeup-console", (2.6, 2.0, 2.6), (0.0, 1.2, 0.0)),
        ("closeup-entrance-pov", (0.0, 1.7, -4.5), (0.0, 1.4, 0.0)),
        ("closeup-from-console", (0.0, 1.7, -1.8), (0.0, 1.6, 5.5)),
        ("closeup-overhead", (3.5, 6.5, 3.5), (0.0, 0.5, 0.0)),
        ("closeup-entrance-doors-inside", (1.2, 1.6, 2.6), (0.0, 1.3, 6.0)),
    ],
    "exterior": [
        ("closeup-doors", (0.9, 1.6, 2.4), (0.0, 1.3, 0.6)),
        ("closeup-roof", (1.6, 3.6, 1.6), (0.0, 2.6, 0.0)),
    ],
}


def yup_to_blender(p):
    x, y, z = p
    return Vector((x, -z, y))


def main():
    argv = sys.argv[sys.argv.index("--") + 1:]
    args = dict(zip(argv[0::2], argv[1::2]))
    glb, out = os.path.abspath(args["--glb"]), os.path.abspath(args["--out"])
    if os.path.exists(out):
        raise SystemExit("refusing existing output directory " + out)
    os.makedirs(out)
    kind = "interior" if "interior" in os.path.basename(glb) else "exterior"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x, scene.render.resolution_y = 960, 640
    scene.view_settings.view_transform = "AgX"
    world = bpy.data.worlds.new("review")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.05, 0.06, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 1.0
    scene.world = world
    for name, loc, energy in (("key", (3, -4, 6), 600.0), ("fill", (-4, 3, 4), 300.0), ("top", (0, 0, 4.5), 400.0)):
        ld = bpy.data.lights.new(name, "POINT")
        ld.energy = energy if kind == "interior" else energy / 6
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc if kind == "interior" else Vector(loc) * 0.6
        scene.collection.objects.link(lo)
    cam_data = bpy.data.cameras.new("cam")
    cam_data.lens = 24 if kind == "interior" else 35
    cam = bpy.data.objects.new("cam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    for name, eye, target in VIEWS[kind]:
        e, t = yup_to_blender(eye), yup_to_blender(target)
        cam.location = e
        cam.rotation_euler = (t - e).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = os.path.join(out, name + ".png")
        bpy.ops.render.render(write_still=True)
    print("REVIEW_OK", out)


main()
