"""Constrained headless Blender operations used by assetctl.

This module is intentionally an allowlist, not an RPC Python console. Every
file path must be inside the repository or an explicitly approved ASSETCTL_ROOTS
directory. Mutating operations save to a fresh output path, preserving inputs.
"""
import argparse
import hashlib
import json
import math
import os
import re
import sys
import struct
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
DEFAULT_OUTPUT = ROOT / 'Assets' / '_assetctl'

def approved_roots():
    configured = [ROOT, DEFAULT_OUTPUT]
    for value in os.environ.get('ASSETCTL_ROOTS', '').split(';'):
        if value.strip(): configured.append(Path(value).resolve())
    return configured

def safe_path(value, write=False):
    path = Path(value).expanduser().resolve()
    if not any(path == root or root in path.parents for root in approved_roots()):
        raise ValueError(f'path is outside approved roots: {path}')
    if write: path.parent.mkdir(parents=True, exist_ok=True)
    return path

def emit(payload):
    print('ASSETCTL_RESULT=' + json.dumps(payload, separators=(',', ':'), sort_keys=True))

def scene_stats():
    meshes = list(bpy.data.meshes)
    objects = list(bpy.context.scene.objects)
    triangles = sum(sum(len(poly.vertices) - 2 for poly in mesh.polygons) for mesh in meshes)
    return {
        'blenderVersion': bpy.app.version_string,
        'objects': len(objects), 'meshes': len(meshes), 'materials': len(bpy.data.materials),
        'armatures': len(bpy.data.armatures), 'actions': len(bpy.data.actions), 'triangles': triangles,
        'objectNames': [obj.name for obj in objects],
    }

def load_scene(path):
    path = safe_path(path)
    if not path.exists(): raise ValueError(f'input does not exist: {path}')
    bpy.ops.wm.open_mainfile(filepath=str(path))

def load_render_asset(path):
    path = safe_path(path)
    if not path.exists(): raise ValueError(f'input does not exist: {path}')
    if path.suffix.lower() == '.blend':
        bpy.ops.wm.open_mainfile(filepath=str(path))
    elif path.suffix.lower() in {'.glb', '.gltf'}:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if bpy.app.version == (5, 1, 1):
            # Blender 5.1.1 imp/mesh.py appends custom-attribute buffers in
            # encounter order, then indexes them using an unordered set.
            # SCALAR + VEC3 attributes can therefore fail randomly on import.
            # This module has just two set() calls, both for that collection.
            # Ordered dict keys implement its membership/update/iteration uses.
            # Scope the workaround to this import and never patch installation
            # files, drop attributes, or rewrite a source GLB.
            from io_scene_gltf2.blender.imp import mesh as importer_mesh
            sentinel = object()
            previous = getattr(importer_mesh, 'set', sentinel)
            importer_mesh.set = dict.fromkeys
            try:
                bpy.ops.import_scene.gltf(filepath=str(path))
            finally:
                if previous is sentinel:
                    del importer_mesh.set
                else:
                    importer_mesh.set = previous
            bpy.context.scene['assetctlImportWorkaround'] = 'Blender 5.1.1 ordered custom attributes'
        else:
            bpy.ops.import_scene.gltf(filepath=str(path))
    elif path.suffix.lower() == '.stl':
        # build123d/CAD output arrives as STL. Blender 4.2+ exposes the fast Rust
        # importer as wm.stl_import; the legacy operator is the 3.x fallback.
        bpy.ops.wm.read_factory_settings(use_empty=True)
        if hasattr(bpy.ops.wm, 'stl_import'):
            bpy.ops.wm.stl_import(filepath=str(path))
        else:
            bpy.ops.import_mesh.stl(filepath=str(path))
    else:
        raise ValueError('render-sheet input must be .blend, .glb, .gltf, or .stl')
    return path

def save_scene(path):
    path = safe_path(path, write=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(path), check_existing=False)

def op_health(_args): emit({'ok': True, **scene_stats(), 'approvedRoots': [str(p) for p in approved_roots()]})

def op_inspect(args):
    load_scene(args.input)
    emit({'ok': True, 'input': str(safe_path(args.input)), **scene_stats()})

def op_render(args):
    load_scene(args.input)
    output = safe_path(args.output, write=True)
    scene = bpy.context.scene
    scene.render.filepath = str(output)
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    bpy.ops.render.render(write_still=True)
    emit({'ok': True, 'output': str(output), **scene_stats()})

def review_bounds():
    objects = [obj for obj in bpy.context.scene.objects if obj.type in {'MESH', 'CURVE', 'SURFACE', 'META', 'FONT'} and not obj.hide_render]
    if not objects: raise ValueError('scene has no renderable geometry')
    points = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
    minimum = Vector((min(point.x for point in points), min(point.y for point in points), min(point.z for point in points)))
    maximum = Vector((max(point.x for point in points), max(point.y for point in points), max(point.z for point in points)))
    center = (minimum + maximum) * 0.5
    dimensions = maximum - minimum
    return objects, minimum, maximum, center, dimensions

def point_camera(camera, center):
    camera.rotation_euler = (center - camera.location).to_track_quat('-Z', 'Y').to_euler()

def custom_attribute_audit(objects):
    records = []
    for obj in objects:
        if obj.type != 'MESH':
            continue
        for attribute in obj.data.attributes:
            if not attribute.name.startswith('_') or attribute.data_type not in {'FLOAT', 'FLOAT_VECTOR'}:
                continue
            values = [(item.value,) if attribute.data_type == 'FLOAT' else tuple(item.vector)
                      for item in attribute.data]
            if any(not math.isfinite(value) for row in values for value in row):
                raise ValueError('non-finite imported custom attribute')
            # Sorting makes this independent of the importer's vertex ordering.
            encoded = b''.join(struct.pack('<' + 'f' * len(row), *row) for row in sorted(values))
            records.append({'object': obj.name, 'name': attribute.name,
                            'type': attribute.data_type, 'domain': attribute.domain,
                            'count': len(values), 'sortedFloat32Sha256': hashlib.sha256(encoded).hexdigest()})
    return records

def review_material_audit(objects):
    records = []
    for obj in objects:
        if obj.type != 'MESH':
            continue
        attributes = []
        for attribute in obj.data.color_attributes:
            values = [tuple(item.color) for item in attribute.data]
            finite = all(math.isfinite(value) for rgba in values for value in rgba)
            attributes.append({'name': attribute.name, 'type': attribute.data_type,
                               'domain': attribute.domain, 'count': len(values), 'finite': finite,
                               'linearMeanRgba': [sum(row[i] for row in values) / len(values) for i in range(4)] if values and finite else None})
        materials = []
        for material in obj.data.materials:
            if material is None:
                continue
            row = {'name': material.name, 'useNodes': material.use_nodes, 'imageNodes': [], 'vertexColourNodes': [], 'links': []}
            if material.use_nodes and material.node_tree:
                for node in material.node_tree.nodes:
                    if node.type == 'TEX_IMAGE':
                        row['imageNodes'].append({'node': node.name, 'image': node.image.name if node.image else None,
                            'colourSpace': node.image.colorspace_settings.name if node.image else None,
                            'size': list(node.image.size) if node.image else None,
                            'linkedOutputs': [output.name for output in node.outputs if output.is_linked]})
                    elif node.type == 'VERTEX_COLOR':
                        row['vertexColourNodes'].append({'node': node.name, 'requestedLayer': node.layer_name,
                            'linkedOutputs': [output.name for output in node.outputs if output.is_linked]})
                row['links'] = [{'fromNode': link.from_node.name, 'fromSocket': link.from_socket.name,
                                 'toNode': link.to_node.name, 'toSocket': link.to_socket.name}
                                for link in material.node_tree.links]
            materials.append(row)
        records.append({'object': obj.name, 'renderColourIndex': obj.data.color_attributes.render_color_index,
                        'colourAttributes': attributes, 'materials': materials})
    return records


def grey_reference_statistics(pixels, width, height):
    """Measure actual scene-linear float pixels; never interpret PNG as linear."""
    import numpy as np
    if width < 32 or height < 32 or len(pixels) != width * height * 4:
        raise ValueError('grey reference requires a complete float RGBA frame of at least 32 pixels')
    frame = np.asarray(pixels, dtype=np.float64).reshape((height, width, 4))
    sample = frame[height//2-8:height//2+8, width//2-8:width//2+8].reshape((-1, 4))
    if not np.isfinite(sample).all() or np.any(sample[:, 3] < .999) or np.any(sample[:, :3] < -1e-6):
        raise ValueError('grey reference centre must be finite, opaque and nonnegative')
    return {'sampleWindow': [width//2-8, height//2-8, 16, 16], 'sampleCount': len(sample),
            'sceneLinearMeanRGB': sample[:, :3].mean(axis=0).tolist(),
            'sceneLinearMinRGB': sample[:, :3].min(axis=0).tolist(),
            'sceneLinearMaxRGB': sample[:, :3].max(axis=0).tolist()}


def grey_reference_comparison(lit, world):
    coefficients = (.2126, .7152, .0722)
    lit_rgb, world_rgb = lit['sceneLinearMeanRGB'], world['sceneLinearMeanRGB']
    if len(lit_rgb) != 3 or len(world_rgb) != 3 or not all(math.isfinite(v) for v in (*lit_rgb, *world_rgb)):
        raise ValueError('finite three-channel reference means required')
    lit_y = sum(a*b for a, b in zip(lit_rgb, coefficients))
    world_y = sum(a*b for a, b in zip(world_rgb, coefficients))
    direct_y = lit_y-world_y
    return {'referenceLinearReflectance': .18, 'independentTargetSceneLinearLuminance': .18,
            'litLuminance': lit_y, 'worldOnlyLuminance': world_y, 'directLightLuminance': direct_y,
            'suggestedDirectLightMultiplierToReference': (.18-world_y)/direct_y if direct_y > 1e-8 and world_y < .18 else None,
            'decision': 'Measurement only; no light power, exposure or asset material changed',
            'targetMeaning': 'A .18 Lambertian card under irradiance pi emits .18 scene-linear radiance; this is independent of asset albedo.'}


def review_light_parameters(radius, power, diameter_factor, calibrated):
    """Versioned photometry; ordinary historical review remains unchanged."""
    if not all(math.isfinite(v) and v > 0 for v in (radius, power, diameter_factor)):
        raise ValueError('finite positive review radius and emitter parameters required')
    factor = .08696614873763284 if calibrated else 1.
    result = {'energy': power * radius * radius * factor,
              'size': radius * diameter_factor if calibrated else max(radius * diameter_factor, .5),
              'powerMultiplier': factor}
    if not all(math.isfinite(v) and v > 0 for v in result.values()):
        raise ValueError('review emitter parameters overflowed')
    return result


def review_reference_settings(scene, camera, lights):
    """Actual read-back settings; no inferred light defaults in diagnostic evidence."""
    fields = ('energy', 'size', 'exposure', 'normalize', 'use_shadow',
              'use_custom_distance', 'cutoff_distance', 'shadow_filter_radius',
              'shadow_maximum_resolution', 'use_absolute_resolution', 'use_shadow_jitter')
    return {'engine': scene.render.engine, 'lightThreshold': scene.eevee.light_threshold,
            'renderSamples': getattr(scene.eevee, 'taa_render_samples', None),
            'sceneUnitScale': scene.unit_settings.scale_length,
            'camera': {'position': list(camera.location), 'clipStart': camera.data.clip_start,
                       'clipEnd': camera.data.clip_end, 'orthoScale': camera.data.ortho_scale},
            'lights': [{'name': light.name, 'position': list(light.location),
                        'hidden': light.hide_render,
                        **{key: getattr(light.data, key, None) for key in fields}} for light in lights]}


def reference_diagnostic_cases(original_threshold):
    if not math.isfinite(original_threshold) or original_threshold <= 0:
        raise ValueError('positive finite actual EEVEE light threshold required')
    return [{'name': f'{label}-{scale_label}-shadows-{int(shadows)}',
             'threshold': threshold, 'radiusScale': scale, 'shadows': shadows}
            for label, threshold in (('original', original_threshold), ('threshold001', .001))
            for scale_label, scale in (('normal', 1.), ('large', 100.))
            for shadows in (True, False)]


def measure_reference_diagnostic(output, center, radius, camera, lights):
    """Fixed eight-case matrix; no caller scene, powers, thresholds or scripts."""
    scene = bpy.context.scene
    old_threshold = scene.eevee.light_threshold
    before = [(light, light.location.copy(), light.data.energy, light.data.size,
               light.data.use_shadow) for light in lights]
    records = []
    try:
        for case in reference_diagnostic_cases(old_threshold):
            folder = output / case['name']; folder.mkdir()
            factor = case['radiusScale']
            scene.eevee.light_threshold = case['threshold']
            for light, position, power, diameter, _ in before:
                light.location = center + (position-center)*factor
                light.data.energy = power*factor*factor; light.data.size = diameter*factor
                light.data.use_shadow = case['shadows']; point_camera(light, center)
            measurement = measure_grey_reference(folder, center, radius*factor, camera, shadow_free=False)
            records.append({**case, 'measurement': measurement})
        return {'version': 'render-sheet-reference-diagnostic-1',
                'preset': 'calibrated-review-v3', 'originalThreshold': old_threshold,
                'referenceOnly': True, 'cases': records,
                'acceptance': 'Measurements only; thresholds and shadows restored; no preset qualification'}
    finally:
        scene.eevee.light_threshold = old_threshold
        for light, position, power, diameter, shadow in before:
            light.location = position; light.data.energy = power; light.data.size = diameter
            light.data.use_shadow = shadow; point_camera(light, center)


def measure_grey_reference(output, center, radius, camera, shadow_free=True):
    """Two fixed 128-square reference-only renders inside --calibrated review.

    Geometry is a declared .18 Lambertian plane at the light-rig centre. Asset
    surfaces are temporarily hidden to remove occlusion. Float EXR preserves
    scene-linear values; the PNG is a separate display-transformed visual aid.
    All scene changes are restored and this scene is never saved over input.
    """
    import numpy as np
    scene = bpy.context.scene
    geometry = [obj for obj in scene.objects if obj.type in {'MESH', 'CURVE', 'SURFACE', 'META', 'FONT'}]
    geometry_visibility = [(obj, obj.hide_render) for obj in geometry]
    lights = [obj for obj in scene.objects if obj.type == 'LIGHT']
    light_visibility = [(obj, obj.hide_render) for obj in lights]
    light_shadows = [(obj, obj.data.use_shadow) for obj in lights]
    render = scene.render; settings = render.image_settings
    old_render = (render.resolution_x, render.resolution_y, render.resolution_percentage, render.filepath,
                  settings.file_format, settings.color_mode, settings.color_depth)
    old_camera = (camera.location.copy(), camera.rotation_euler.copy(), camera.data.type, camera.data.ortho_scale,
                  camera.data.clip_start, camera.data.clip_end)
    plane = None; material = None
    try:
        for obj, _ in geometry_visibility:
            obj.hide_render = True
        if shadow_free:
            for obj, _ in light_shadows:
                obj.data.use_shadow = False
        normal = Vector((1, -1, 1)).normalized()
        side = radius * .5
        bpy.ops.mesh.primitive_plane_add(size=side, location=center)
        plane = bpy.context.object; plane.name = 'ASSETCTL_CalibrationLambertianPlane'
        plane.rotation_euler = normal.to_track_quat('Z', 'Y').to_euler()
        material = bpy.data.materials.new('ASSETCTL_CalibrationLambertian18'); material.use_nodes = True
        material.node_tree.nodes.clear()
        diffuse = material.node_tree.nodes.new('ShaderNodeBsdfDiffuse')
        diffuse.inputs['Color'].default_value = (.18, .18, .18, 1)
        diffuse.inputs['Roughness'].default_value = 0
        surface = material.node_tree.nodes.new('ShaderNodeOutputMaterial')
        material.node_tree.links.new(diffuse.outputs['BSDF'], surface.inputs['Surface'])
        plane.data.materials.append(material)
        camera.location = center + normal * radius * 3
        point_camera(camera, center); camera.data.type = 'ORTHO'; camera.data.ortho_scale = side * 1.5
        camera.data.clip_start = max(radius / 1000, 1e-6); camera.data.clip_end = max(radius * 20, 1.)
        render.resolution_x = 128; render.resolution_y = 128; render.resolution_percentage = 100
        settings.file_format = 'OPEN_EXR'; settings.color_mode = 'RGBA'; settings.color_depth = '32'
        measured = {}
        actual_settings = review_reference_settings(scene, camera, lights)
        for name in ('lit', 'world'):
            if name == 'world':
                for obj, _ in light_visibility:
                    obj.hide_render = True
            path = output / f'grey-reference-{name}.exr'
            if path.exists():
                raise ValueError('grey-reference output must be fresh')
            render.filepath = str(path)
            bpy.ops.render.render(write_still=True)
            image = bpy.data.images.load(str(path), check_existing=False)
            try:
                if not image.is_float or tuple(image.size) != (128, 128):
                    raise ValueError('reference measurement requires the actual 128-square float EXR')
                pixels = np.empty(128*128*4, dtype=np.float32); image.pixels.foreach_get(pixels)
                measured[name] = {**grey_reference_statistics(pixels, 128, 128), 'file': path.name,
                                  'sha256': hashlib.sha256(path.read_bytes()).hexdigest(),
                                  'loadedColourSpace': image.colorspace_settings.name, 'floatBuffer': image.is_float}
            finally:
                bpy.data.images.remove(image)
            if name == 'lit':
                settings.file_format = 'PNG'; settings.color_depth = '8'
                bpy.data.images['Render Result'].save_render(str(output / 'grey-reference.png'), scene=scene)
                settings.file_format = 'OPEN_EXR'; settings.color_depth = '32'
        report = {'version': 'render-sheet-grey-reference-1', 'normalWorld': list(normal),
                  'positionWorld': list(center), 'planeSideM': side, 'resolution': [128, 128],
                  'material': 'Diffuse BSDF, linear RGB .18, roughness0, no specular',
                  'assetOcclusion': False, 'measured': measured, 'actualSettings': actual_settings,
                  'shadowFreeRadiometry': shadow_free,
                  'shadowPolicy': 'Unoccluded Lambertian reference only; light shadow flags restored afterward' if shadow_free else 'Explicit shadow diagnostic; preserves requested shadow flags',
                  'comparison': grey_reference_comparison(measured['lit'], measured['world']),
                  'pngMeaning': 'Display-transformed aid only; numeric measurement uses retained float EXR'}
        (output / 'grey-reference.json').write_text(json.dumps(report, indent=2)+'\n', encoding='utf8')
        return report
    finally:
        for obj, hidden in geometry_visibility + light_visibility:
            obj.hide_render = hidden
        for obj, enabled in light_shadows:
            obj.data.use_shadow = enabled
        if plane is not None:
            mesh = plane.data; bpy.data.objects.remove(plane, do_unlink=True); bpy.data.meshes.remove(mesh)
        if material is not None:
            bpy.data.materials.remove(material)
        camera.location, camera.rotation_euler = old_camera[:2]
        camera.data.type, camera.data.ortho_scale, camera.data.clip_start, camera.data.clip_end = old_camera[2:]
        render.resolution_x, render.resolution_y, render.resolution_percentage, render.filepath = old_render[:4]
        settings.file_format, settings.color_mode, settings.color_depth = old_render[4:]


def measure_review_scale_references(output, center, radius, camera, lights):
    """Fixed small/large reference fixtures, never caller-supplied scene code."""
    before = [(light, light.location.copy(), light.data.energy, light.data.size) for light in lights]
    records = []
    try:
        for label, factor in (('small', .01), ('large', 100.)):
            folder = output / f'grey-reference-{label}'; folder.mkdir()
            for light, position, energy, diameter in before:
                light.location = center + (position-center) * factor
                light.data.energy = energy * factor * factor; light.data.size = diameter * factor
                point_camera(light, center)
            measurement = measure_grey_reference(folder, center, radius * factor, camera)
            records.append({'label': label, 'radiusScale': factor, 'radiusM': radius * factor,
                            'measurementFile': f'grey-reference-{label}/grey-reference.json',
                            'litLuminance': measurement['comparison']['litLuminance'],
                            'worldOnlyLuminance': measurement['comparison']['worldOnlyLuminance']})
    finally:
        for light, position, energy, diameter in before:
            light.location = position; light.data.energy = energy; light.data.size = diameter
            point_camera(light, center)
    return records


def op_render_sheet(args):
    if args.reference_diagnostic and not args.calibrated:
        raise ValueError('--reference-diagnostic requires --calibrated')
    source = load_render_asset(args.input)
    output = safe_path(args.output, write=True)
    output.mkdir(parents=True, exist_ok=True)
    known_outputs = {'hero.png', 'front.png', 'right.png', 'back.png', 'top.png', 'wire.png', 'render-sheet.png', 'render-sheet.json',
                     'grey-reference-lit.exr', 'grey-reference-world.exr', 'grey-reference.png', 'grey-reference.json',
                     'grey-reference-small', 'grey-reference-large'}
    if args.calibrated and any(output.iterdir()):
        raise ValueError('calibrated review output must be a fresh empty directory')
    unexpected = [path.name for path in output.iterdir() if path.name not in known_outputs]
    if unexpected: raise ValueError(f'render-sheet output contains unrelated files and will not be reused: {unexpected}')
    if args.width < 128 or args.width > 2048 or args.height < 128 or args.height > 2048:
        raise ValueError('render-sheet width and height must be between 128 and 2048')

    # glTF import may create mesh objects for viewport bone handles. They are
    # rig display aids, not asset surfaces; including them distorts framing and
    # the wire overlay. Identify actual pose-bone references, never object names.
    # This review scene is disposable and is never saved over the input.
    bone_shapes = {bone.custom_shape for obj in bpy.context.scene.objects
                   if obj.type == 'ARMATURE' for bone in obj.pose.bones
                   if bone.custom_shape is not None}
    for shape in bone_shapes:
        shape.hide_render = True
    objects, minimum, maximum, center, dimensions = review_bounds()
    render_geometry = {'objects': [obj.name for obj in objects],
                       'triangles': sum(len(poly.vertices) - 2 for obj in objects
                                        if obj.type == 'MESH' for poly in obj.data.polygons),
                       'excludedBoneShapes': sorted(shape.name for shape in bone_shapes)}
    asset_bounds = {'minimum': list(minimum), 'maximum': list(maximum), 'center': list(center), 'dimensions': list(dimensions)}
    reference = None
    if args.calibrated:
        # A fixed diffuse reflectance reference makes pale/dark material
        # judgements inspectable. It is review-only and never saved or exported.
        side = max(dimensions.z * .08, .05)
        bpy.ops.mesh.primitive_cube_add(size=side, location=(minimum.x - side, center.y, minimum.z + side * .5))
        reference = bpy.context.object
        reference.name = 'ASSETCTL_Linear18PercentGrey'
        grey = bpy.data.materials.new('ASSETCTL_GreyReference')
        grey.use_nodes = True
        bsdf = grey.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = (.18, .18, .18, 1)
        bsdf.inputs['Roughness'].default_value = 1
        bsdf.inputs['Specular IOR Level'].default_value = 0
        reference.data.materials.append(grey)
        _, _, _, center, dimensions = review_bounds()
    radius = max(dimensions.length * 0.5, 0.1)
    max_dimension = max(dimensions.x, dimensions.y, dimensions.z, 0.1)
    scene = bpy.context.scene
    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.film_transparent = False
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.image_settings.color_mode = 'RGBA'
    if args.calibrated:
        scene.view_settings.view_transform = 'AgX'
        scene.view_settings.look = 'None'
        scene.view_settings.exposure = 0
        scene.view_settings.gamma = 1
        scene.eevee.light_threshold = .001
    scene.world = scene.world or bpy.data.worlds.new('ASSETCTL_ReviewWorld')
    scene.world.color = (0.025, 0.03, 0.04)
    if args.calibrated:
        # Match the measured world contribution explicitly. Never inherit an
        # arbitrary .blend HDR/world graph in a calibrated disposable review.
        scene.world = bpy.data.worlds.new('ASSETCTL_CalibratedReviewWorldV2')
        scene.world.use_nodes = True; scene.world.node_tree.nodes.clear()
        background = scene.world.node_tree.nodes.new('ShaderNodeBackground')
        background.inputs['Color'].default_value = (.05, .05, .05, 1.)
        background.inputs['Strength'].default_value = 1.
        world_output = scene.world.node_tree.nodes.new('ShaderNodeOutputWorld')
        scene.world.node_tree.links.new(background.outputs['Background'], world_output.inputs['Surface'])

    for light in [obj for obj in scene.objects if obj.type == 'LIGHT']:
        light.hide_render = True

    bpy.ops.object.camera_add()
    camera = bpy.context.object
    camera.name = 'ASSETCTL_ReviewCamera'
    camera.data.lens = 52
    camera.data.clip_start = max(radius / 1000, 0.001)
    camera.data.clip_end = max(radius * 20, 100)
    scene.camera = camera

    light_records = []; review_lights = []
    light_specs = [
        ((1.8, -2.4, 2.7), 1100, 4.0),
        ((-2.2, -0.8, 1.4), 700, 3.0),
        ((0.4, 2.0, 2.8), 900, 3.0),
    ]
    for index, (direction, energy, size) in enumerate(light_specs):
        location = center + Vector(direction).normalized() * radius * 3.0
        bpy.ops.object.light_add(type='AREA', location=location)
        light = bpy.context.object
        light.name = f'ASSETCTL_ReviewLight_{index}'
        # Keep illuminance comparable for a hand prop and a metre-scale tree.
        # The distance and emitter area both scale with the review radius.
        parameters = review_light_parameters(radius, energy, size, args.calibrated)
        light.data.energy = parameters['energy']
        light.data.shape = 'DISK'
        light.data.size = parameters['size']
        if args.calibrated:
            light.data.normalize = True; light.data.exposure = 0.; light.data.color = (1., 1., 1.)
        point_camera(light, center)
        review_lights.append(light)
        light_records.append({'name': light.name, 'type': light.data.type,
                              'energy': light.data.energy, 'exposure': getattr(light.data, 'exposure', None),
                              'normalize': getattr(light.data, 'normalize', None), 'colour': list(light.data.color),
                              'useShadow': light.data.use_shadow,
                              'shape': light.data.shape, 'size': light.data.size,
                              'position': list(light.location), 'distanceToCentre': (light.location-center).length})

    if args.reference_diagnostic:
        source_hash = hashlib.sha256(source.read_bytes()).hexdigest()
        try:
            diagnostic = measure_reference_diagnostic(output, center, radius, camera, review_lights)
            diagnostic.update({'source': str(source), 'sourceSha256': source_hash,
                               'bridgeSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                               'blenderVersion': bpy.app.version_string})
            report_path = output / 'reference-diagnostic.json'
            report_path.write_text(json.dumps(diagnostic, indent=2)+'\n', encoding='utf8')
        finally:
            after_hash = hashlib.sha256(source.read_bytes()).hexdigest()
            preservation = {'sourceSha256': source_hash, 'afterSha256': after_hash,
                            'byteIdentical': source_hash == after_hash}
            (output / 'source-preservation.json').write_text(json.dumps(preservation, indent=2)+'\n', encoding='utf8')
            if source_hash != after_hash:
                raise ValueError('reference diagnostic source input changed')
        emit({'ok': True, 'referenceOnly': True, 'report': str(report_path),
              'sourcePreservation': preservation, 'caseCount': len(diagnostic['cases'])})
        return

    views = [
        ('hero', Vector((1.15, -1.45, 0.9)), False),
        ('front', Vector((0, -1, 0)), True),
        ('right', Vector((1, 0, 0)), True),
        ('back', Vector((0, 1, 0)), True),
        ('top', Vector((0, 0, 1)), True),
        ('wire', Vector((1.15, -1.45, 0.9)), False),
    ]
    artifacts = []
    for name, direction, orthographic in views:
        camera.location = center + direction.normalized() * radius * (3.2 if not orthographic else 3.0)
        point_camera(camera, center)
        camera.data.type = 'ORTHO' if orthographic else 'PERSP'
        if orthographic: camera.data.ortho_scale = max_dimension * 1.3
        scene.render.engine = 'BLENDER_EEVEE'
        wire_objects = []
        if name == 'wire':
            wire_material = bpy.data.materials.new('ASSETCTL_WireMaterial')
            wire_material.use_nodes = True
            wire_material.diffuse_color = (0.005, 0.01, 0.015, 1.0)
            wire_material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = wire_material.diffuse_color
            wire_material.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 1.0
            for obj in [candidate for candidate in objects if candidate.type == 'MESH']:
                duplicate = obj.copy()
                duplicate.data = obj.data.copy()
                duplicate.name = f'ASSETCTL_Wire_{obj.name}'
                duplicate.data.materials.clear()
                duplicate.data.materials.append(wire_material)
                bpy.context.scene.collection.objects.link(duplicate)
                modifier = duplicate.modifiers.new('ASSETCTL_Wireframe', 'WIREFRAME')
                modifier.thickness = max(max_dimension * 0.0008, 0.0001)
                modifier.offset = 1.0
                # Acute tapered branch triangles can make even-offset mitres
                # extend far beyond the asset. Constant offset keeps the review
                # overlay bounded; it never changes the source mesh.
                modifier.use_even_offset = False
                modifier.use_replace = True
                wire_objects.append(duplicate)
        path = output / f'{name}.png'
        scene.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        artifacts.append({'view': name, 'path': str(path)})
        for duplicate in wire_objects:
            mesh = duplicate.data
            bpy.data.objects.remove(duplicate, do_unlink=True)
            bpy.data.meshes.remove(mesh)
        if name == 'wire': bpy.data.materials.remove(wire_material)

    grey_measurement = measure_grey_reference(output, center, radius, camera) if args.calibrated else None
    scale_measurements = measure_review_scale_references(output, center, radius, camera, review_lights) if args.calibrated else []

    # Blender includes NumPy. Compose the six deterministic views without an
    # external image editor so this remains a single allowlisted operation.
    import numpy as np
    canvas = np.zeros((args.height * 2, args.width * 3, 4), dtype=np.float32)
    for index, artifact in enumerate(artifacts):
        image = bpy.data.images.load(artifact['path'], check_existing=False)
        pixels = np.empty(args.width * args.height * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        tile = pixels.reshape((args.height, args.width, 4))
        row, column = divmod(index, 3)
        y = (1 - row) * args.height
        x = column * args.width
        canvas[y:y + args.height, x:x + args.width, :] = tile
        bpy.data.images.remove(image)
    sheet_path = output / 'render-sheet.png'
    sheet = bpy.data.images.new('ASSETCTL_RenderSheet', width=args.width * 3, height=args.height * 2, alpha=True)
    sheet.pixels.foreach_set(canvas.reshape(-1))
    sheet.file_format = 'PNG'
    sheet.filepath_raw = str(sheet_path)
    sheet.save()

    manifest = {
        'schema': 'https://iwsdk.local/schemas/render-sheet/v1',
        'source': str(source),
        'sheet': str(sheet_path),
        'views': artifacts,
        'bounds': asset_bounds,
        'renderGeometry': render_geometry,
        'materialAudit': review_material_audit(objects),
        'lightingAudit': {'preset': 'calibrated-review-v3' if args.calibrated else 'legacy-1100-700-900-unmodified',
                          'radius': radius, 'lights': light_records,
                          'lightThreshold': scene.eevee.light_threshold,
                          'calibrationProvenance': {
                              'powerMultiplier': .08696614873763284,
                              'sourceReport': 'Assets/_assetctl/fauna-review-lighting-proposal/025-calibration-001/grey-reference.json',
                              'sourceReportSha256': '137b70da8020a72b1a9f50f818b036678a9fd55723545fc262a3e51b3c5f9d1b',
                              'sourceBridgeSha256': 'c8adb4fb05661f97d56d76864fac14fc8f30e15b55fe67e06ad1aa9da94201dd',
                              'baselineLitLuminance': 1.9757347106933594, 'baselineWorldLuminance': .0089569091796875,
                              'referenceTarget': .18, 'derivedFromAssetColour': False,
                              'emitterSizePolicy': 'diameter proportional to radius; no fixed minimum',
                              'thresholdPolicy': 'Calibrated only .001; normal target confirmed by diagnostic003',
                              'referenceShadowPolicy': 'Disabled for unoccluded radiometry only; asset shadows retained',
                              'shadowLimitation': 'Large-scale asset shadow quality not qualified; diagnostic003 exposed self-shadow artifact',
                              'acceptance': 'Actual grey measurements and cross-scale review required'} if args.calibrated else None,
                          'worldUsesNodes': scene.world.use_nodes, 'worldViewportColour': list(scene.world.color),
                          'worldBackgroundNodes': [{'name': node.name, 'colour': list(node.inputs['Color'].default_value),
                                                    'strength': node.inputs['Strength'].default_value,
                                                    'colourLinked': node.inputs['Color'].is_linked,
                                                    'strengthLinked': node.inputs['Strength'].is_linked}
                                                   for node in scene.world.node_tree.nodes if node.type == 'BACKGROUND']
                                                  if scene.world.use_nodes and scene.world.node_tree else []},
        'calibration': {'postReferenceLightShadowFlags': [light.data.use_shadow for light in review_lights],
                        'enabled': args.calibrated, 'referenceLinearReflectance': .18 if reference else None,
                        'measurement': grey_measurement,
                        'scaleMeasurements': scale_measurements,
                        'viewTransform': scene.view_settings.view_transform, 'look': scene.view_settings.look,
                        'exposure': scene.view_settings.exposure, 'gamma': scene.view_settings.gamma},
        'render': {'width': args.width, 'height': args.height, 'layout': '3x2', 'engine': 'Eevee with duplicate wireframe overlay'},
        'importWorkaround': scene.get('assetctlImportWorkaround'),
        'customAttributes': custom_attribute_audit(objects),
        'scene': scene_stats(),
    }
    manifest_path = output / 'render-sheet.json'
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf-8')
    emit({'ok': True, 'input': str(source), 'output': str(output), 'sheet': str(sheet_path), 'manifest': str(manifest_path), 'views': artifacts, **scene_stats()})

def op_export_glb(args):
    load_scene(args.input)
    output = safe_path(args.output, write=True)
    bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', export_apply=True)
    emit({'ok': True, 'output': str(output), **scene_stats()})

def op_clone(args):
    """Open a scene and write a copy; the source is never modified."""
    source = safe_path(args.input)
    requested_output = Path(args.output).expanduser()
    output = safe_path(requested_output)
    if output.suffix.lower() != '.blend':
        raise ValueError('clone output must end in .blend')

    def require_fresh_output():
        # lexists also rejects dangling links; existing hardlinks and aliases
        # are refused without needing to identify which file they reference.
        if output == source or os.path.lexists(requested_output) or os.path.lexists(output):
            raise ValueError('clone requires a fresh output path; inputs and existing outputs are preserved')

    require_fresh_output()  # Validate both paths before opening the scene.
    load_scene(source)
    output = safe_path(output, write=True)
    require_fresh_output()  # Loading may take time; refuse an intervening file.
    import tempfile
    descriptor, temporary_name = tempfile.mkstemp(prefix='.assetctl-clone-', suffix='.blend', dir=str(output.parent))
    temporary = Path(temporary_name)
    try:
        os.close(descriptor)
        # Save alongside the final file so relative asset paths remain valid.
        # The reserved empty temp must not produce a .blend1 backup.
        filepaths = bpy.context.preferences.filepaths
        save_version = filepaths.save_version
        try:
            filepaths.save_version = 0
            result = bpy.ops.wm.save_as_mainfile(filepath=str(temporary), check_existing=False, copy=True)
        finally:
            filepaths.save_version = save_version
        if 'FINISHED' not in result or not temporary.is_file() or temporary.stat().st_size == 0:
            raise ValueError('clone did not produce a complete temporary blend')
        if safe_path(output) != output or safe_path(temporary) != temporary:
            raise ValueError('clone paths were redirected during save')
        try:
            # Hard-link publication is atomic and refuses an existing name on
            # Windows and POSIX. Never fall back to an overwriting rename/save.
            os.link(temporary, output, follow_symlinks=False)
        except (OSError, NotImplementedError) as error:
            raise ValueError('clone could not publish exclusively; output exists or filesystem hard links are unsupported') from error
    finally:
        try:
            temporary.unlink(missing_ok=True)
        finally:
            # Blender can leave its staging file when saving is interrupted.
            Path(str(temporary) + '@').unlink(missing_ok=True)
    emit({'ok': True, 'input': str(source), 'output': str(output), **scene_stats()})

def op_smoke(_args):
    # Fresh, deterministic scene; never opens or overwrites a user .blend.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_cube_add(size=2, location=(0, 0, 1))
    cube = bpy.context.object
    cube.name = 'SM_SmokeCube'
    material = bpy.data.materials.new('MAT_Smoke')
    material.diffuse_color = (0.12, 0.42, 0.9, 1.0)
    material.use_nodes = True
    material.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value = material.diffuse_color
    cube.data.materials.append(material)
    bpy.ops.object.camera_add(location=(5, -5, 4), rotation=(1.109, 0, 0.785))
    camera = bpy.context.object
    bpy.context.scene.camera = camera
    bpy.ops.object.light_add(type='AREA', location=(4, -4, 6))
    bpy.context.object.data.energy = 1000
    bpy.context.object.data.shape = 'DISK'
    output = DEFAULT_OUTPUT
    output.mkdir(parents=True, exist_ok=True)
    blend = output / 'smoke.blend'
    png = output / 'smoke.png'
    glb = output / 'smoke.glb'
    # Blender 5.1 exposes the Eevee engine as BLENDER_EEVEE (not the older
    # BLENDER_EEVEE_NEXT enum used by some 4.x scripts).
    bpy.context.scene.render.engine = 'BLENDER_EEVEE'
    bpy.context.scene.render.resolution_x = 256
    bpy.context.scene.render.resolution_y = 256
    bpy.context.scene.render.resolution_percentage = 100
    bpy.context.scene.render.filepath = str(png)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend), check_existing=False)
    bpy.ops.render.render(write_still=True)
    bpy.ops.export_scene.gltf(filepath=str(glb), export_format='GLB', export_apply=True)
    # Reload validates that the exported artifact is readable by Blender.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(glb))
    emit({'ok': True, 'artifacts': {'blend': str(blend), 'thumbnail': str(png), 'glb': str(glb)}, **scene_stats()})

def op_tree_family(args):
    # Fixed module/operation, never caller-provided Python or command strings.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from tree_family import author_tree
    author_tree(args, safe_path, emit)


def op_color_calibration(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from color_calibration import run_calibration
    run_calibration(args, safe_path, emit)


def op_fauna_template(args):
    # Fixed, reviewed authoring code; the caller supplies only a brief and path.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from fauna_template import author_fauna
    author_fauna(args, safe_path, emit)


def op_spaceship_kit(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spaceship_kit import author_spaceship
    author_spaceship(args, safe_path, emit)


def op_spaceship_service_bay_v2(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2 import author_service_bay
    author_service_bay(args, safe_path, emit)


def op_spaceship_service_bay_v2_review(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_review import run_review
    run_review(args, emit)


def op_spaceship_service_bay_v2_candidate_004(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_candidate_004 import author_service_bay
    author_service_bay(args, safe_path, emit)


def op_spaceship_service_bay_v2_review_005(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_review_005 import run_review
    run_review(args, emit)


def op_spaceship_service_bay_v2_candidate_005(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_candidate_005 import author_service_bay
    author_service_bay(args, safe_path, emit)


def op_spaceship_service_bay_v2_review_006(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_review_006 import run_review
    run_review(args, emit)


def op_spaceship_service_bay_v2_candidate_006(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_candidate_006 import author_service_bay
    author_service_bay(args, safe_path, emit)


def op_spaceship_service_bay_v2_review_007(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from spacecraft_service_bay_v2_review_007 import run_review
    run_review(args, emit)


OPERATIONS = {'health': op_health, 'inspect': op_inspect, 'render': op_render, 'render-sheet': op_render_sheet, 'export-glb': op_export_glb, 'clone': op_clone, 'smoke': op_smoke, 'tree-family': op_tree_family, 'fauna-template': op_fauna_template, 'color-calibration': op_color_calibration, 'spaceship-kit': op_spaceship_kit, 'spaceship-service-bay-v2': op_spaceship_service_bay_v2, 'spaceship-service-bay-v2-review': op_spaceship_service_bay_v2_review, 'spaceship-service-bay-v2-candidate-004': op_spaceship_service_bay_v2_candidate_004, 'spaceship-service-bay-v2-candidate-005': op_spaceship_service_bay_v2_candidate_005, 'spaceship-service-bay-v2-candidate-006': op_spaceship_service_bay_v2_candidate_006, 'spaceship-service-bay-v2-review-005': op_spaceship_service_bay_v2_review_005, 'spaceship-service-bay-v2-review-006': op_spaceship_service_bay_v2_review_006, 'spaceship-service-bay-v2-review-007': op_spaceship_service_bay_v2_review_007}

def op_small_craft_kit(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from small_craft_kit import author_small_craft
    author_small_craft(args, safe_path, emit)


OPERATIONS['small-craft-kit'] = op_small_craft_kit


def op_small_craft_kit_v2(args):
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from small_craft_kit_v2 import author_small_craft_v2
    author_small_craft_v2(args, safe_path, emit)


OPERATIONS['small-craft-kit-v2'] = op_small_craft_kit_v2


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument('--operation', required=True, choices=OPERATIONS)
    parser.add_argument('--input')
    parser.add_argument('--output')
    parser.add_argument('--brief-sha256')
    parser.add_argument('--width', type=int, default=512)
    parser.add_argument('--height', type=int, default=512)
    parser.add_argument('--calibrated', action='store_true')
    parser.add_argument('--reference-diagnostic', action='store_true')
    args = parser.parse_args(argv)
    if args.operation in {'small-craft-kit', 'small-craft-kit-v2'} and (not args.input or not args.output):
        parser.error('small-craft-kit requires input and output')
    if args.operation in {'tree-family', 'spaceship-kit', 'small-craft-kit', 'small-craft-kit-v2'}:
        if not args.brief_sha256 or not re.fullmatch(r'[0-9a-f]{64}', args.brief_sha256):
            parser.error(args.operation + ' requires --brief-sha256 with 64 lowercase hex characters')
    elif args.brief_sha256 is not None:
        parser.error('--brief-sha256 is only accepted for tree-family and spaceship-kit')
    if args.reference_diagnostic and (args.operation != 'render-sheet' or not args.calibrated):
        parser.error('--reference-diagnostic requires render-sheet --calibrated')
    if args.operation == 'color-calibration' and args.input: parser.error('color-calibration does not accept --input')
    if args.operation in {'inspect', 'render', 'render-sheet', 'export-glb', 'clone', 'tree-family', 'fauna-template', 'spaceship-kit', 'spaceship-service-bay-v2', 'spaceship-service-bay-v2-review', 'spaceship-service-bay-v2-candidate-004', 'spaceship-service-bay-v2-candidate-005', 'spaceship-service-bay-v2-candidate-006', 'spaceship-service-bay-v2-review-005', 'spaceship-service-bay-v2-review-006', 'spaceship-service-bay-v2-review-007'} and not args.input: parser.error('--input is required')
    if args.operation in {'render', 'render-sheet', 'export-glb', 'clone', 'tree-family', 'fauna-template', 'color-calibration', 'spaceship-kit', 'spaceship-service-bay-v2', 'spaceship-service-bay-v2-review', 'spaceship-service-bay-v2-candidate-004', 'spaceship-service-bay-v2-candidate-005', 'spaceship-service-bay-v2-candidate-006', 'spaceship-service-bay-v2-review-005', 'spaceship-service-bay-v2-review-006', 'spaceship-service-bay-v2-review-007'} and not args.output: parser.error('--output is required')
    if args.operation in {'spaceship-service-bay-v2', 'spaceship-service-bay-v2-review', 'spaceship-service-bay-v2-candidate-004', 'spaceship-service-bay-v2-candidate-005', 'spaceship-service-bay-v2-candidate-006', 'spaceship-service-bay-v2-review-005', 'spaceship-service-bay-v2-review-006', 'spaceship-service-bay-v2-review-007'}:
        flags = argv[::2]
        if len(argv) != 6 or len(set(flags)) != 3 or set(flags) != {'--operation', '--input', '--output'}:
            parser.error(args.operation + ' accepts only operation, fixed input and fixed output')
    return args

try:
    args = parse_args()
    OPERATIONS[args.operation](args)
except Exception as error:
    print('ASSETCTL_RESULT=' + json.dumps({'ok': False, 'error': str(error)}, separators=(',', ':')), file=sys.stderr)
    sys.exit(2)
