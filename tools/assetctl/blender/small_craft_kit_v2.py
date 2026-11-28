"""Fixed original small-craft exterior. No caller recipe, code or asset imports."""
import hashlib
import json
import math
from pathlib import Path
import bpy
from mathutils import Vector

VERSION = 'ship-lab-small-craft-author-2'

def author_small_craft_v2(args, safe_path, emit):
    review_root = Path(__file__).resolve().parents[3] / 'Assets' / '_assetctl'
    source_brief = Path(args.input).resolve()
    output = Path(args.output).resolve()
    if any(review_root.resolve() not in p.parents for p in [source_brief, output]):
        raise ValueError('small-craft-kit-v2 paths must stay under Assets/_assetctl')
    brief_bytes = source_brief.read_bytes()
    if args.brief_sha256 != hashlib.sha256(brief_bytes).hexdigest():
        raise ValueError('small-craft-kit-v2 brief changed after validation')
    brief = json.loads(brief_bytes)
    if (brief.get('id') != 'ship-lab-small-craft-v2' or brief['provenance']['seed'] != 25102026 or
            brief['provenance']['generator']['version'] != VERSION):
        raise ValueError('small-craft-kit-v2 requires fixed version-2 brief')
    if output.exists():
        raise ValueError('small-craft-kit-v2 requires a fresh directory')
    output.mkdir(parents=True)
    (output/'asset-brief.json').write_bytes(brief_bytes)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1
    palette = {
        'ceramic': ((.56,.61,.62), .35,.38),
        'structure': ((.065,.083,.10), .65,.42),
        'alloy': ((.29,.34,.37), .85,.28),
        'glazing': ((.035,.22,.31), .2,.14),
        'safety': ((.94,.29,.045), .25,.4),
    }
    mats = {}
    for name,(color,metal,rough) in palette.items():
        mat=bpy.data.materials.new('MAT_craft_'+name)
        mat.diffuse_color=(*color,1)
        mat.use_nodes=True
        mat.use_backface_culling=True
        node=mat.node_tree.nodes.get('Principled BSDF')
        node.inputs['Base Color'].default_value=(*color,1)
        node.inputs['Metallic'].default_value=metal
        node.inputs['Roughness'].default_value=rough
        if name == 'glazing':
            node.inputs['Coat Weight'].default_value=.65
            node.inputs['Coat Roughness'].default_value=.12
        mats[name]=mat
    # Recipe longitudinal positions grow towards nose; exported runtime nose is -Z.
    def xyz(p): return (p[0],p[2],p[1])
    def runtime(p): return [p.x,p.z,-p.y]
    roots=[]
    parts=[]
    current=None
    records=[]
    def module(name,attachment,role):
        nonlocal current,parts
        current=bpy.data.objects.new(name,None)
        scene.collection.objects.link(current)
        current.location=xyz(attachment)
        current['moduleType']=role
        current['attachmentRuntime']=[attachment[0],attachment[1],-attachment[2]]
        current['pivot']='attachment origin; see modules manifest'
        current['repairable']=role in ['engine','landing-gear']
        roots.append(current)
        parts=[]
    def material(obj,name):
        obj.data.materials.append(mats[name]);parts.append(obj)
        return obj
    def box(p,size,mat='ceramic',bevel=.025):
        bpy.ops.mesh.primitive_cube_add(size=1,location=xyz(p))
        obj=bpy.context.object
        obj.scale=(size[0],size[2],size[1])
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        if bevel:
            mod=obj.modifiers.new('Machined edges','BEVEL');mod.width=min(bevel,min(size)*.2);mod.segments=1
            bpy.ops.object.modifier_apply(modifier=mod.name)
        return material(obj,mat)
    def cyl(p,r,depth,mat='alloy',axis='z',vertices=12):
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices,radius=r,depth=depth,location=xyz(p))
        obj=bpy.context.object
        if axis=='z':obj.rotation_euler.x=math.pi/2
        elif axis=='x':obj.rotation_euler.y=math.pi/2
        bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
        return material(obj,mat)
    def beam(start,end,r=.032,mat='structure'):
        start,end=Vector(xyz(start)),Vector(xyz(end))
        delta=end-start
        bpy.ops.mesh.primitive_cylinder_add(vertices=8,radius=r,depth=delta.length,location=(start+end)/2)
        obj=bpy.context.object
        obj.rotation_euler=delta.to_track_quat('Z','Y').to_euler()
        bpy.ops.object.transform_apply(location=False,rotation=True,scale=True)
        return material(obj,mat)
    def loft(sections,mat):
        # Four clipped corners per cross-section; all authored in runtime axes.
        verts=[]
        for z,w,bottom,top in sections:
            inset=min(.18,w*.2,(top-bottom)*.2)
            for x,y in [(-w+inset,bottom),(w-inset,bottom),(w,bottom+inset),(w,top-inset),(w-inset,top),(-w+inset,top),(-w,top-inset),(-w,bottom+inset)]:
                verts.append(xyz((x,y,z)))
        faces=[tuple(reversed(range(8)))]
        for ring in range(len(sections)-1):
            for j in range(8):faces.append((ring*8+j,ring*8+(j+1)%8,(ring+1)*8+(j+1)%8,(ring+1)*8+j))
        faces.append(tuple(range((len(sections)-1)*8,len(sections)*8)))
        mesh=bpy.data.meshes.new(current.name+'_loft');mesh.from_pydata(verts,[],faces);mesh.update()
        obj=bpy.data.objects.new(current.name+'_profile',mesh);scene.collection.objects.link(obj)
        return material(obj,mat)
    def finish():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in parts:obj.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]
        bpy.ops.object.join()
        obj=bpy.context.object;obj.name=current.name+'_surface'
        # Bake shape in world axes then shift mesh into its attachment frame.
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
        for vertex in obj.data.vertices:vertex.co-=current.location
        obj.parent=current;obj.location=(0,0,0)
        bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.normals_make_consistent(inside=False)
        bpy.ops.uv.smart_project(angle_limit=math.radians(66),island_margin=.025)
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.context.view_layer.update()
        points=[Vector(runtime(obj.matrix_world@Vector(c))) for c in obj.bound_box]
        low=[min(p[i] for p in points) for i in range(3)];high=[max(p[i] for p in points) for i in range(3)]
        records.append({'name':current.name,'role':current['moduleType'],'attachmentRuntime':list(current['attachmentRuntime']),
                        'pivot':'attachment origin','boundsRuntime':{'min':low,'max':high},
                        'collision':{'type':'box','center':[(low[i]+high[i])/2-current['attachmentRuntime'][i] for i in range(3)],'size':[high[i]-low[i] for i in range(3)]}})

    module('craft_hull',(0,1.4,0),'hull')
    profile=[(-3.65,1.1,1.0,2.3),(-2.7,1.4,.95,2.55),(1.8,1.4,1.0,2.55),(4.5,.6,1.35,1.9)]
    # A continuous recessed pressure shell is visible in real gaps between panels.
    # Recess end caps too, avoiding coincident core/panel caps at bow and stern.
    loft([(z+(.012 if i==0 else -.012 if i==len(profile)-1 else 0),w-.025,bottom+.025,top-.025)
          for i,(z,w,bottom,top) in enumerate(profile)],'structure')
    def section(z):
        for left,right in zip(profile,profile[1:]):
            if left[0]<=z<=right[0]:
                t=(z-left[0])/(right[0]-left[0])
                return (z,*(left[i]+(right[i]-left[i])*t for i in range(1,4)))
        raise ValueError('panel station outside fixed hull profile')
    for lo,hi in [(-3.65,-2.73),(-2.69,-1.65),(-1.61,-.5),(-.46,.65),(.69,1.80),(1.84,3.05),(3.09,4.5)]:
        stations=[section(lo)]+[p for p in profile if lo<p[0]<hi]+[section(hi)]
        loft(stations,'ceramic')
    for x in [-1.41,1.41]:
        box((x,1.65,-.55),(.06,.38,3.8),'structure',.01)
        for z in [-1.8,-.6,.6]:box((x*1.024,1.65,z),(.025,.26,.045),'alloy',0)
    for x in [-.72,.72]:
        for z in [-2.16,-1.02,.1]:
            box((x,2.56,z),(.75,.035,.78),'structure',.01)
            box((x,2.582,z),(.67,.025,.70),'alloy',.012)
            for dx in [-.27,.27]:
                for dz in [-.28,.28]:cyl((x+dx,2.604,z+dz),.025,.012,'structure','y',8)
        box((x,2.61,-2.16),(.075,.015,.42),'safety',.004)
    for sign in [-1,1]:
        for z in [-1.05,.1]:
            box((sign*1.408,2.18,z),(.035,.38,.73),'structure',.008)
            box((sign*1.433,2.18,z),(.025,.30,.65),'ceramic',.008)
            for y in [2.075,2.285]:
                for dz in [-.25,.25]:cyl((sign*1.455,y,z+dz),.022,.014,'alloy','x',8)
    finish()
    module('craft_cockpit',(0,2.35,1.35),'cockpit')
    # Exposed glass is the outer surface; only narrow beams cover its boundaries.
    canopy=[(.0,.85,2.52,2.65),(.65,.85,2.52,2.95),(1.6,.68,2.52,2.90),(2.9,.35,2.24,2.30)]
    loft(canopy,'glazing')
    rings=[]
    for z,w,bottom,top in canopy:
        inset=min(.18,w*.2,(top-bottom)*.2)
        points=[(-w+inset,bottom,z),(w-inset,bottom,z),(w,bottom+inset,z),(w,top-inset,z),(w-inset,top,z),(-w+inset,top,z),(-w,top-inset,z),(-w,bottom+inset,z)]
        rings.append(points)
        for a,b in zip(points,points[1:]+points[:1]):beam(a,b,.025)
    for left,right in zip(rings,rings[1:]):
        for corner in [0,1,3,4,5,6]:beam(left[corner],right[corner],.026)
    # Central windshield mullion is narrower than the outer frame.
    for left,right in zip(canopy,canopy[1:]):beam((0,left[3],left[0]),(0,right[3],right[0]),.018,'alloy')
    finish()
    for sign,label in [(-1,'port'),(1,'starboard')]:
        module('craft_wing_'+label,(sign*1.25,1.65,-.65),'wing')
        # Swept stub wing, clipped tip and structural root fairing.
        verts=[(sign*x,y,z) for y in [1.5,1.7] for x,z in [(1.1,.9),(2.95,-.6),(2.8,-2.2),(1.1,-1.7)]]
        mesh=bpy.data.meshes.new('wing_profile');mesh.from_pydata([xyz(p) for p in verts],[],[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]);mesh.update()
        obj=bpy.data.objects.new('wing',mesh);scene.collection.objects.link(obj);material(obj,'ceramic')
        box((sign*1.48,1.75,-.5),(.3,.22,2.1),'structure')
        box((sign*2.72,1.72,-1.3),(.12,.045,.8),'safety',.008)
        for z in [-.8,-1.05,-1.3,-1.55]:
            box((sign*2.12,1.715,z),(.57,.025,.034),'structure',.002)
        finish()
        module('craft_engine_'+label,(sign*1.7,1.55,-2.4),'engine')
        cyl((sign*1.7,1.55,-2.55),.5,2.25,'structure')
        cyl((sign*1.7,1.55,-2.4),.52,1.15,'ceramic')
        for z in [-1.88,-2.95]:cyl((sign*1.7,1.55,z),.545,.09,'alloy')
        # Open nozzle ring: separate inner dark disk sits visibly recessed.
        bpy.ops.mesh.primitive_torus_add(major_segments=16,minor_segments=6,location=xyz((sign*1.7,1.55,-3.715)),major_radius=.39,minor_radius=.095)
        obj=bpy.context.object;obj.rotation_euler.x=math.pi/2
        bpy.ops.object.transform_apply(location=False,rotation=True,scale=True);material(obj,'alloy')
        cyl((sign*1.7,1.55,-3.62),.32,.035,'structure')
        for offset in [-.28,.28]:box((sign*1.7+offset,2.03,-2.4),(.055,.06,.62),'alloy',.005)
        for z in [-3.05,-3.18,-3.31]:cyl((sign*1.7,1.55,z),.525,.045,'alloy')
        finish()
    module('craft_cargo_pod',(0,1.05,-.5),'cargo-pod')
    box((0,.85,-.5),(1.7,.65,2.7),'alloy',.06)
    for z in [-1.5,.5]:
        box((0,.85,z),(1.76,.69,.16),'structure')
        box((0,.51,z),(.45,.035,.18),'safety',.005)
    finish()
    for name,x,z in [('nose',0,2.5),('port',-1.1,-2.1),('starboard',1.1,-2.1)]:
        module('craft_gear_'+name,(x,1.05,z),'landing-gear')
        box((x,.1,z),(.62,.20,.85),'structure',.04)
        cyl((x,.48,z),.085,.8,'alloy','y')
        cyl((x,.84,z),.135,.42,'structure','y')
        box((x,1.05,z),(.38,.2,.40),'alloy')
        box((x,.23,z+.17),(.27,.06,.3),'safety',.008)
        finish()
    triangles=sum(len(p.vertices)-2 for obj in scene.objects if obj.type=='MESH' for p in obj.data.polygons)
    low=[min(m['boundsRuntime']['min'][i] for m in records) for i in range(3)]
    high=[max(m['boundsRuntime']['max'][i] for m in records) for i in range(3)]
    dimensions=[high[i]-low[i] for i in range(3)]
    if len(roots)!=10 or len(mats)>5 or triangles>12000 or any(dimensions[i]>[5.9,3,8.3][i]+.00001 for i in range(3)):
        raise ValueError('small-craft kit exceeds fixed budget/envelope')
    source=output/'craft-kit.blend';runtime_file=output/'craft-kit.glb'
    bpy.ops.wm.save_as_mainfile(filepath=str(source),check_existing=False)
    bpy.ops.export_scene.gltf(filepath=str(runtime_file),export_format='GLB',export_apply=True,export_extras=True,export_yup=True,export_texcoords=True,export_normals=True,export_materials='EXPORT')
    manifest={'schemaVersion':1,'status':'candidate-awaiting-runtime-and-device-review','operation':VERSION,'blenderVersion':bpy.app.version_string,
              'seed':25102026,'source':source.name,'runtime':runtime_file.name,'modules':records,'triangles':triangles,'materials':len(mats),'textures':0,
              'coordinateSystem':'right-handed-y-up','metersPerUnit':1,'front':'-Z','boundsRuntime':{'min':low,'max':high},'dimensionsM':dimensions,
              'briefSha256':hashlib.sha256(brief_bytes).hexdigest(),'generatorSha256':hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
              'runtimeSha256':hashlib.sha256(runtime_file.read_bytes()).hexdigest(),'provenance':brief['provenance'],
              'acceptancePending':['LOD acceptance','runtime module assembly and collision','Quest 3 frame cost','headset visual review']}
    manifest_path=output/'craft-kit.modules.json'
    manifest_path.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf8')
    emit({'ok':True,'operation':VERSION,'source':str(source),'runtime':str(runtime_file),'manifest':str(manifest_path),'triangles':triangles,'modules':len(records),'dimensionsM':dimensions})
