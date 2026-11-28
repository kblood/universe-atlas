"""Fixed original industrial spacecraft kit. No user scripts, assets or eval.

Runtime local axes are X right, Y up, Z front. Blender source uses Z up.
Twelve separately cloneable roots have floor/wall attachment origins. Grid
placement is catalogue presentation only; reset root translation on assembly.
"""
import hashlib
import json
import math
from pathlib import Path
import bpy

VERSION = 'atlas-spacecraft-author-1'


def author_spaceship(args, safe_path, emit):
    source_brief = safe_path(args.input)
    brief_bytes = source_brief.read_bytes()
    brief = json.loads(brief_bytes)
    if (brief.get('id') != 'atlas-spacecraft-interior-v1' or
            brief.get('provenance', {}).get('generator', {}).get('version') != VERSION or
            brief.get('provenance', {}).get('seed') != 182026):
        raise ValueError('spaceship-kit requires the fixed version-1 brief')
    output = safe_path(args.output, write=True)
    if output.exists():
        raise ValueError('spaceship-kit requires a fresh directory')
    output.mkdir()
    (output / 'asset-brief.json').write_bytes(brief_bytes)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    materials = {}
    palette = {
        'ceramic': ((.43, .49, .51), .2, .48, 0),
        'structure': ((.075, .10, .12), .7, .36, 0),
        'rubber': ((.012, .02, .024), .05, .77, 0),
        'alloy': ((.30, .36, .39), .85, .28, 0),
        'caution': ((.95, .43, .035), .25, .42, 0),
        'cyan': ((.04, .55, .64), .15, .25, 2),
        'red': ((.63, .025, .012), .2, .44, 0),
        'screen': ((.008, .065, .075), .15, .22, .3),
    }
    for key, (color, metallic, roughness, emission) in palette.items():
        material = bpy.data.materials.new('MAT_ship_' + key)
        material.diffuse_color = (*color, 1)
        material.use_nodes = True
        bsdf = material.node_tree.nodes.get('Principled BSDF')
        bsdf.inputs['Base Color'].default_value = (*color, 1)
        bsdf.inputs['Metallic'].default_value = metallic
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Emission Color'].default_value = (*color, 1)
        bsdf.inputs['Emission Strength'].default_value = emission
        materials[key] = material

    def xyz(p):
        return (p[0], -p[2], p[1])

    roots = []
    current = None
    parts = []
    colliders = []
    def module(name, system='structure', repairable=False, dimensions=None):
        nonlocal current, parts
        current = bpy.data.objects.new(name, None)
        scene.collection.objects.link(current)
        current['moduleType'] = name
        current['system'] = system
        current['repairable'] = repairable
        current['pivot'] = 'floor-center; wall-plane for architectural panels'
        if dimensions:
            current['nominalDimensions'] = dimensions
        roots.append(current)
        parts = []
        return current

    def finish():
        if not parts:
            return
        bpy.ops.object.select_all(action='DESELECT')
        for obj in parts:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = parts[0]
        bpy.ops.object.join()
        obj = bpy.context.object
        obj.name = current.name + '_surface'
        # Mesh stays editable while keeping node/draw overhead bounded.
        obj.parent = current
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    def box(name, p, size, mat='ceramic', bevel=.015):
        bpy.ops.mesh.primitive_cube_add(size=1, location=xyz(p))
        obj = bpy.context.object
        obj.name = current.name + '_' + name
        obj.scale = (size[0], size[2], size[1])
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.data.materials.append(materials[mat])
        if bevel:
            mod = obj.modifiers.new('Machined edge', 'BEVEL')
            mod.width = min(bevel, min(size) / 4)
            mod.segments = 1
            bpy.ops.object.modifier_apply(modifier=mod.name)
        parts.append(obj)
        return obj

    def cylinder(name, p, radius, height, mat='alloy', axis='y', vertices=16):
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=height, location=xyz(p))
        obj = bpy.context.object
        obj.name = current.name + '_' + name
        if axis == 'z':
            obj.rotation_euler.x = math.pi / 2
        elif axis == 'x':
            obj.rotation_euler.y = math.pi / 2
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        obj.data.materials.append(materials[mat])
        parts.append(obj)
        return obj

    def bolts(width, height, depth, ybase=0):
        for x in [-width / 2 + .10, width / 2 - .10]:
            for y in [ybase + .12, ybase + height - .12]:
                cylinder('fastener', (x, y, depth), .025, .015, 'alloy', 'z', 8)

    def grille(p, width=.6, height=.32):
        box('vent-recess', p, (width, height, .035), 'rubber', .008)
        for i in range(6):
            box('vent-fin', (p[0], p[1] - height * .4 + i * height * .16, p[2] + .024), (width * .9, .015, .018), 'alloy', .002)

    def indicator(x, y, z, mat='cyan'):
        box('status', (x, y, z), (.045, .025, .012), mat, .003)

    module('deck_panel_2m', dimensions=[2, .16, 2])
    box('substrate', (0, -.09, 0), (2, .16, 2), 'structure')
    for x in [-.49, .49]:
        box('traction-plate', (x, -.012, 0), (.95, .024, 1.9), 'alloy', .007)
        for z in [-.76, -.38, 0, .38, .76]:
            box('traction-insert', (x, .002, z), (.76, .006, .025), 'rubber', 0)
    for x in [-.94, .94]:
        box('edge-marking', (x, .002, 0), (.035, .006, 1.85), 'caution', 0)
    finish()

    module('wall_panel_2m', dimensions=[2, 2.8, .2])
    box('frame', (0, 1.4, -.07), (2, 2.8, .14), 'structure')
    for x in [-.48, .48]:
        box('removable-plate', (x, 1.46, .015), (.91, 2.42, .10))
    for x in [-.96, .96]:
        box('stiffener', (x, 1.4, .05), (.07, 2.8, .18), 'alloy')
    box('kickplate', (0, .15, .09), (1.85, .22, .06), 'alloy')
    grille((.48, .55, .08), .65, .4)
    box('service-strip', (-.48, 2.46, .08), (.67, .025, .018), 'cyan', .002)
    bolts(1.8, 2.6, .08, .1)
    finish()

    module('ceiling_panel_2m', dimensions=[2, .15, 2])
    box('ceiling', (0, .07, 0), (2, .14, 2), 'structure')
    for x in [-.55, .55]:
        box('light-diffuser', (x, -.012, 0), (.16, .025, 1.6), 'cyan', .004)
    for z in [-.8, .8]:
        box('crossbeam', (0, -.05, z), (2, .10, .10), 'alloy')
    finish()

    module('hatch_frame', 'pressure', dimensions=[2.1, 2.65, .28])
    for x in [-.91, .91]:
        box('jamb', (x, 1.325, 0), (.28, 2.65, .28), 'structure')
        box('seal', (x * .82, 1.1, .07), (.045, 2.2, .045), 'rubber', .005)
        box('warning-edge', (x, 1.35, .15), (.045, 2.30, .012), 'caution', .002)
    box('lintel', (0, 2.43, 0), (1.55, .44, .28), 'ceramic')
    box('threshold', (0, .025, 0), (1.55, .05, .28), 'alloy', .008)
    box('pressure-display', (0, 2.43, .15), (.5, .14, .035), 'screen')
    for x in [-.14, 0, .14]:
        indicator(x, 2.43, .18)
    finish()

    module('hatch_leaf', 'pressure', True, [1.4, 2.1, .15])
    box('sealed-door', (0, 1.05, 0), (1.4, 2.1, .15), 'alloy', .035)
    box('inner-inset', (0, 1.05, .09), (1.14, 1.78, .04), 'ceramic', .025)
    box('vision-port', (0, 1.60, .12), (.48, .24, .025), 'screen', .02)
    for x in [-.56, .56]:
        box('retract-guide', (x, 1.0, .12), (.035, 1.55, .035), 'structure', .005)
    cylinder('lock-hub', (.35, .86, .15), .105, .055, 'structure', 'z')
    box('lock-handle', (.35, .86, .21), (.07, .34, .05), 'caution')
    bolts(1.32, 2.0, .13, .04)
    finish()

    module('oxygen_rack', 'oxygen', True, [1.15, 1.95, .62])
    box('rack-base', (0, .08, 0), (1.15, .16, .62), 'structure')
    box('rack-back', (0, .96, -.24), (1.12, 1.85, .08), 'structure')
    for x in [-.32, .32]:
        cylinder('pressure-vessel', (x, .91, 0), .21, 1.42, 'ceramic')
        for y in [.4, 1.38]:
            cylinder('tank-band', (x, y, 0), .218, .075, 'alloy')
        cylinder('bottle-neck', (x, 1.69, 0), .075, .15, 'alloy')
        box('valve', (x, 1.8, 0), (.22, .055, .07), 'cyan')
        cylinder('pressure-gauge', (x, 1.54, .23), .075, .035, 'screen', 'z')
    box('manifold', (0, 1.88, 0), (1, .065, .065), 'alloy')
    finish()

    module('power_cabinet', 'power', True, [1.0, 1.9, .55])
    box('cabinet', (0, .95, -.05), (1, 1.9, .55), 'structure')
    box('service-cover', (0, 1.0, .245), (.88, 1.72, .05), 'ceramic')
    grille((0, .42, .28), .73, .3)
    box('breaker-panel', (0, 1.30, .28), (.68, .48, .035), 'rubber')
    for x in [-.23, 0, .23]:
        for y in [1.18, 1.36]:
            box('breaker', (x, y, .315), (.105, .08, .04), 'caution')
        indicator(x, 1.62, .29)
    bolts(.88, 1.72, .29, .14)
    finish()

    module('coolant_pump', 'coolant', True, [1.15, .9, .75])
    box('skid', (0, .08, 0), (1.15, .16, .75), 'structure')
    cylinder('motor', (-.20, .40, 0), .28, .62, 'alloy', 'x')
    cylinder('pump-housing', (.25, .40, 0), .32, .22, 'ceramic', 'x')
    for x in [-.45, -.30, -.15, 0]:
        cylinder('cooling-fin', (x, .4, 0), .295, .025, 'structure', 'x')
    for x in [-.30, .35]:
        cylinder('pipe-riser', (x, .66, -.10), .055, .38, 'cyan')
        cylinder('flange', (x, .83, -.1), .10, .06, 'alloy')
    finish()

    module('navigation_console', 'navigation', True, [1.3, 1.25, .68])
    box('pedestal', (0, .43, -.1), (.75, .86, .48), 'structure')
    box('desk', (0, .91, 0), (1.30, .16, .68), 'alloy')
    box('monitor', (0, 1.18, -.22), (1.17, .46, .09), 'structure')
    box('display', (0, 1.18, -.16), (1.03, .34, .025), 'screen')
    for i in range(5):
        box('telemetry-line', (-.29 + i * .145, 1.13, -.143), (.05, .06 + i * .033, .005), 'cyan', 0)
    for x in [-.39, -.13, .13, .39]:
        box('keypad', (x, 1.003, .17), (.15, .012, .12), 'rubber', .003)
        indicator(x, 1.015, .27)
    finish()

    module('cargo_case', 'cargo', False, [1.05, .72, .68])
    box('case', (0, .36, 0), (1.05, .72, .68), 'ceramic', .04)
    for x in [-.42, .42]:
        box('strap', (x, .36, 0), (.08, .75, .71), 'structure')
        box('latch', (x, .51, .365), (.11, .13, .05), 'caution')
    box('handle', (0, .53, .37), (.28, .065, .05), 'alloy')
    finish()

    module('breach_panel', 'hull', True, [2, 2.8, .20])
    # Opening is intentional geometry; separate leaf can visually seal it.
    box('left', (-.72, 1.4, 0), (.56, 2.8, .14), 'structure')
    box('right', (.72, 1.4, 0), (.56, 2.8, .14), 'structure')
    box('upper', (0, 2.47, 0), (.88, .66, .14), 'alloy')
    box('lower', (0, .39, 0), (.88, .78, .14), 'alloy')
    for x in [-.46, .46]:
        box('rupture-edge', (x, 1.46, .09), (.055, 1.30, .06), 'caution')
    finish()

    module('repair_station', 'repair', False, [1.1, 1.5, .38])
    box('wall-case', (0, .75, 0), (1.1, 1.5, .30), 'structure')
    box('tool-board', (0, .80, .17), (.98, 1.24, .06), 'ceramic')
    for x in [-.32, 0, .32]:
        box('tool-handle', (x, .80, .23), (.07, .45, .06), 'caution')
        box('tool-head', (x, 1.04, .23), (.17, .12, .065), 'alloy')
    box('supply-drawer', (0, .25, .22), (.90, .20, .18), 'red')
    finish()

    modules = []
    for index, root in enumerate(roots):
        root.location = ((index % 4) * 3.4, (index // 4) * 3.6, 0)
        modules.append({'name': root.name, 'system': root['system'], 'repairable': bool(root['repairable']),
                        'catalogueTranslation': [root.location.x, 0, -root.location.y],
                        'nominalDimensions': list(root['nominalDimensions']),
                        'pivot': root['pivot'], 'front': '+Z', 'collision': 'runtime primitive bounds; hollow frame requires three boxes'})
    source = output / 'spacecraft-kit.blend'
    runtime = output / 'spacecraft-kit.glb'
    bpy.ops.wm.save_as_mainfile(filepath=str(source), check_existing=False)
    bpy.ops.export_scene.gltf(filepath=str(runtime), export_format='GLB', export_apply=True,
                             export_extras=True, export_yup=True, export_texcoords=True,
                             export_normals=True, export_materials='EXPORT')
    triangles = sum(len(p.vertices) - 2 for mesh in bpy.data.meshes for p in mesh.polygons)
    manifest = {'schemaVersion': 1, 'operation': VERSION, 'status': 'candidate-awaiting-device-review',
                'blenderVersion': bpy.app.version_string, 'seed': 182026,
                'source': source.name, 'runtime': runtime.name, 'modules': modules,
                'triangles': triangles, 'materials': len(materials), 'textures': 0,
                'coordinateSystem': 'right-handed-y-up', 'metersPerUnit': 1,
                'briefSha256': hashlib.sha256(brief_bytes).hexdigest(),
                'generatorSha256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                'runtimeSha256': hashlib.sha256(runtime.read_bytes()).hexdigest(),
                'provenance': brief['provenance'],
                'acceptancePending': ['On-device performance', 'In-headset visual review', 'Runtime collision and LOD acceptance']}
    manifest_path = output / 'spacecraft-kit.modules.json'
    manifest_path.write_text(json.dumps(manifest, indent=2) + '\n', encoding='utf8')
    emit({'ok': True, 'operation': VERSION, 'source': str(source), 'runtime': str(runtime),
          'manifest': str(manifest_path), 'triangles': triangles, 'modules': len(modules)})
