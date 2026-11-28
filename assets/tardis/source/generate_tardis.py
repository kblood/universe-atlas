"""Deterministic procedural TARDIS generator (exterior police box + console room).

STANDALONE SCRIPT - NOT part of the allowlisted assetctl Blender bridge.
Run with Blender in background mode:

    blender -b --factory-startup --python-exit-code 1 \
        --python Assets/_assetctl/tardis-v1/generate_tardis.py -- --out <fresh-dir>

It writes into a fresh output directory only (refuses an existing one):
    tardis-exterior.blend / .glb, tardis-interior.blend / .glb, build-report.json

No random numbers, external files, downloads or third-party assets are used.
All geometry comes from the parameter tables below; text uses Blender's
built-in font. Blender coordinates are Z-up with the front (doors) facing -Y;
the glTF exporter converts to right-handed Y-up, where the front faces +Z.
"""

import bpy
import bmesh
import hashlib
import json
import math
import os
import sys
from mathutils import Matrix, Vector

GENERATOR_VERSION = "tardis-v1"
SEED = 0  # documented for provenance; no randomness is used
Z = Vector((0.0, 0.0, 1.0))

# --------------------------------------------------------------------------
# Parameters (metres)
# --------------------------------------------------------------------------
EXT = {
    "plinth_half": 0.70, "plinth_top": 0.10,
    "post_center": 0.62, "post_half": 0.075, "post_top": 2.42,
    "wall_outer": 0.56, "wall_thickness": 0.04, "wall_span_half": 0.56,
    "face_inner_half": 0.545, "outer_stile": 0.06, "center_stile_half": 0.045,
    "frame_front": 0.59, "panel_front": 0.572,
    "bottom_rail_top": 0.22, "top_rail_bottom": 2.14, "wall_top": 2.20, "rail": 0.05,
    "sign_top": 2.38, "sign_front": 0.63,
    "roof1_half": 0.72, "roof1_top": 2.45, "roof2_half": 0.66, "roof2_top": 2.51,
    "roof_peak_half": 0.15, "roof_peak_top": 2.61,
    "lamp_base_half": 0.12, "lamp_base_top": 2.65, "lamp_radius": 0.075,
    "lamp_glass_top": 2.82, "lamp_cap_top": 2.88, "finial_top": 2.91,
    "smooth_angle_deg": 35.0,
}
INT = {
    "room_radius": 6.0, "wall_thickness": 0.25, "wall_height": 4.2, "wall_segments": 12,
    "floor_radius": 6.3, "inlay_radius": 3.7,
    "dais_radius": 2.7, "dais_top": 0.30, "step_radius": 3.1, "step_top": 0.15,
    "rail_radius": 2.55, "rail_top": 1.25,
    "console_pedestal_r": 0.40, "console_radius": 1.20, "console_top_r": 0.45,
    "console_rim_top": 1.03, "console_panel_top": 1.28,
    "rotor_glass_r": 0.32, "rotor_glass_bottom": 1.34, "rotor_glass_top": 2.55,
    "hoop_radius": 2.9, "hoop_height": 4.8,
    "door_opening_half": 0.70, "door_height": 2.40, "rear_opening_height": 3.0,
    "station_angles_deg": [0.0, 180.0], "station_radius": 5.4,
    "smooth_angle_deg": 35.0,
}

# Linear-RGB PBR materials: name -> (base, metallic, roughness, emission, strength, alpha)
MATERIALS = {
    "TARDIS_BluePaint": ((0.004, 0.042, 0.16), 0.0, 0.55, None, 0.0, 1.0),
    "TARDIS_WhiteTrim": ((0.80, 0.80, 0.78), 0.0, 0.45, None, 0.0, 1.0),
    "TARDIS_WindowGlass": ((0.85, 0.88, 0.90), 0.0, 0.15, (1.0, 0.92, 0.75), 0.6, 1.0),
    "TARDIS_SignBlack": ((0.010, 0.012, 0.020), 0.0, 0.30, None, 0.0, 1.0),
    "TARDIS_SignText": ((0.90, 0.90, 0.90), 0.0, 0.40, (1.0, 1.0, 1.0), 1.5, 1.0),
    "TARDIS_LampGlass": ((0.90, 0.95, 1.00), 0.0, 0.10, (0.85, 0.92, 1.0), 4.0, 1.0),
    "TARDIS_Brass": ((0.75, 0.55, 0.25), 1.0, 0.30, None, 0.0, 1.0),
    "TARDIS_Floor": ((0.05, 0.055, 0.06), 0.6, 0.45, None, 0.0, 1.0),
    "TARDIS_FloorInlay": ((0.30, 0.25, 0.15), 0.8, 0.40, None, 0.0, 1.0),
    "TARDIS_Wall": ((0.40, 0.37, 0.32), 0.0, 0.60, None, 0.0, 1.0),
    "TARDIS_Roundel": ((0.90, 0.85, 0.70), 0.0, 0.50, (1.0, 0.85, 0.60), 1.5, 1.0),
    "TARDIS_Structure": ((0.20, 0.20, 0.22), 0.8, 0.40, None, 0.0, 1.0),
    "TARDIS_Rail": ((0.60, 0.60, 0.62), 1.0, 0.30, None, 0.0, 1.0),
    "TARDIS_ConsoleBody": ((0.35, 0.22, 0.10), 0.9, 0.35, None, 0.0, 1.0),
    "TARDIS_ConsolePanel": ((0.04, 0.12, 0.12), 0.3, 0.50, None, 0.0, 1.0),
    "TARDIS_Screen": ((0.05, 0.20, 0.10), 0.0, 0.20, (0.30, 1.0, 0.60), 1.5, 1.0),
    "TARDIS_ButtonRed": ((0.60, 0.05, 0.03), 0.0, 0.30, (1.0, 0.10, 0.05), 1.0, 1.0),
    "TARDIS_ButtonAmber": ((0.60, 0.35, 0.05), 0.0, 0.30, (1.0, 0.60, 0.10), 1.0, 1.0),
    "TARDIS_RotorGlass": ((0.60, 0.90, 1.00), 0.0, 0.05, (0.20, 0.70, 1.0), 0.6, 0.30),
    "TARDIS_RotorCore": ((0.30, 0.80, 1.00), 0.2, 0.30, (0.30, 0.90, 1.0), 3.0, 1.0),
}


def make_materials(names):
    out = {}
    for name in names:
        base, metal, rough, emis, strength, alpha = MATERIALS[name]
        m = bpy.data.materials.new(name)
        try:
            m.use_nodes = True
        except Exception:
            pass
        bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Base Color"].default_value = (*base, 1.0)
        bsdf.inputs["Metallic"].default_value = metal
        bsdf.inputs["Roughness"].default_value = rough
        if emis is not None:
            bsdf.inputs["Emission Color"].default_value = (*emis, 1.0)
            bsdf.inputs["Emission Strength"].default_value = strength
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            try:
                m.surface_render_method = "BLENDED"
            except Exception:
                pass
            m.use_backface_culling = False  # glTF doubleSided for the glass
        else:
            m.use_backface_culling = True  # glTF single-sided; geometry winding is checked
        m.diffuse_color = (*base, alpha)
        out[name] = m
    return out


# --------------------------------------------------------------------------
# Geometry builder
# --------------------------------------------------------------------------
def basis(x_axis, up_hint=Z):
    """Right-handed orthonormal (x, y, z) with z close to up_hint."""
    x = Vector(x_axis).normalized()
    y = Vector(up_hint).cross(x)
    if y.length < 1e-9:
        y = Vector((0, 1, 0)).cross(x)
    y.normalize()
    z = x.cross(y).normalized()
    return x, y, z


def frame_matrix(center, x, y, z, scale=(1, 1, 1)):
    x, y, z = Vector(x), Vector(y), Vector(z)
    if x.cross(y).dot(z) < 0:
        x = -x
    m = Matrix.Identity(4)
    for i in range(3):
        m[i][0] = x[i] * scale[0]
        m[i][1] = y[i] * scale[1]
        m[i][2] = z[i] * scale[2]
        m[i][3] = center[i]
    return m


class Builder:
    def __init__(self, mats):
        self.bm = bmesh.new()
        self.mats = list(mats)
        self.keep_orientation = set()  # open (flat) faces whose winding is set explicitly

    def _tag(self, verts, mat):
        idx = self.mats.index(mat)
        for f in {f for v in verts for f in v.link_faces}:
            f.material_index = idx

    def box_m(self, matrix, mat):
        r = bmesh.ops.create_cube(self.bm, size=1.0, matrix=matrix)
        self._tag(r["verts"], mat)

    def box(self, center, size, mat, rot_z=0.0):
        m = Matrix.Translation(Vector(center)) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Diagonal((*size, 1.0))
        self.box_m(m, mat)

    def obox(self, center, x, y, size, mat):
        z = Vector(x).cross(Vector(y))
        self.box_m(frame_matrix(center, x, y, z, size), mat)

    def cyl(self, center, r1, r2, depth, segs, mat, axis=Z, rot=0.0):
        axis = Vector(axis).normalized()
        q = axis.to_track_quat("Z", "Y").to_matrix().to_4x4()
        m = Matrix.Translation(Vector(center)) @ q @ Matrix.Rotation(rot, 4, "Z")
        r = bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segs,
                                  radius1=r1, radius2=r2, depth=depth, matrix=m)
        self._tag(r["verts"], mat)

    def zcyl(self, z0, z1, r1, r2, segs, mat, xy=(0.0, 0.0), rot=0.0):
        self.cyl((xy[0], xy[1], (z0 + z1) / 2), r1, r2, z1 - z0, segs, mat, rot=rot)

    def rod(self, p0, p1, r, segs, mat):
        p0, p1 = Vector(p0), Vector(p1)
        d = p1 - p0
        self.cyl((p0 + p1) / 2, r, r, d.length, segs, mat, axis=d)

    def beam(self, p0, p1, w, h, mat):
        p0, p1 = Vector(p0), Vector(p1)
        x, y, z = basis(p1 - p0)
        self.box_m(frame_matrix((p0 + p1) / 2, x, y, z, ((p1 - p0).length, w, h)), mat)

    def text(self, body, center, x, y, z, max_w, max_h, mat, depth=0.0):
        cu = bpy.data.curves.new("tmp_text", "FONT")
        cu.body = body
        cu.size = 1.0
        cu.extrude = depth
        cu.align_x = "CENTER"
        try:
            cu.fill_mode = "BOTH"
        except Exception:
            pass
        if cu.font is None:
            cu.font = bpy.data.fonts.load("<builtin>")
        ob = bpy.data.objects.new("tmp_text", cu)
        bpy.context.scene.collection.objects.link(ob)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
        bpy.data.objects.remove(ob)
        bpy.data.curves.remove(cu)
        xs = [v.co.x for v in me.vertices]
        ys = [v.co.y for v in me.vertices]
        cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
        s = min(max_w / (max(xs) - min(xs)), max_h / (max(ys) - min(ys)))
        x, y, z = Vector(x).normalized(), Vector(y).normalized(), Vector(z).normalized()
        c = Vector(center)
        vmap = []
        for v in me.vertices:
            p = c + x * ((v.co.x - cx) * s) + y * ((v.co.y - cy) * s) + z * v.co.z
            vmap.append(self.bm.verts.new(p))
        idx = self.mats.index(mat)
        new_faces = []
        for poly in me.polygons:
            try:
                f = self.bm.faces.new([vmap[i] for i in poly.vertices])
                f.material_index = idx
                new_faces.append(f)
            except ValueError:
                pass
        bpy.data.meshes.remove(me)
        # Flat, single-sided lettering: weld, then orient every face along +z (outward).
        bmesh.ops.remove_doubles(self.bm, verts=vmap, dist=1e-6)
        new_faces = [f for f in new_faces if f.is_valid]
        for f in new_faces:
            f.normal_update()
            if f.normal.dot(z) < 0:
                f.normal_flip()
        self.keep_orientation.update(new_faces)


class Face:
    """Face-local frame: p = origin + t*x + n*d + Z*z (t is 'right' seen from outside)."""

    def __init__(self, n, origin=(0, 0, 0)):
        self.n = Vector(n).normalized()
        self.t = (-self.n).cross(Z).normalized()
        self.o = Vector(origin)

    def p(self, x, d, z):
        return self.o + self.t * x + self.n * d + Z * z

    def box(self, b, x0, x1, z0, z1, d0, d1, mat):
        c = self.p((x0 + x1) / 2, (d0 + d1) / 2, (z0 + z1) / 2)
        b.box_m(frame_matrix(c, self.t, -self.n, Z, (x1 - x0, d1 - d0, z1 - z0)), mat)


# --------------------------------------------------------------------------
# Object finalisation, checks and export
# --------------------------------------------------------------------------
def finalize(b, name, mats, smooth_deg, pivot=(0, 0, 0), parent=None):
    bm = b.bm
    keep = {f for f in b.keep_orientation if f.is_valid}
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f not in keep])
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method="BEAUTY", ngon_method="BEAUTY")
    bad = [f for f in bm.faces if f.calc_area() < 1e-10]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.normal_update()
    thresh = math.radians(smooth_deg)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = not (len(e.link_faces) == 2 and e.calc_face_angle(math.pi) > thresh)
    # Box-projected UVs, 1 UV unit per metre (deterministic).
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        u_i, v_i = [(1, 2), (0, 2), (0, 1)][ax]
        for loop in f.loops:
            co = loop.vert.co
            loop[uv].uv = (co[u_i], co[v_i])
    checks = shell_checks(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.transform(Matrix.Translation(-Vector(pivot)))
    for m in b.mats:
        me.materials.append(mats[m])
    ob = bpy.data.objects.new(name, me)
    ob.location = Vector(pivot)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    checks["triangles"] = len(me.polygons)
    checks["vertices"] = len(me.vertices)
    checks["materials"] = list(b.mats)
    checks["pivot_blender_zup"] = [round(c, 4) for c in pivot]
    return ob, checks


def shell_checks(bm):
    parent = list(range(len(bm.verts)))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    bm.verts.index_update()
    for e in bm.edges:
        a, c = find(e.verts[0].index), find(e.verts[1].index)
        if a != c:
            parent[a] = c
    vol = {}
    for f in bm.faces:
        v = [l.vert.co for l in f.loops]
        r = find(f.loops[0].vert.index)
        vol[r] = vol.get(r, 0.0) + v[0].dot(v[1].cross(v[2])) / 6.0
    open_roots = {find(e.verts[0].index) for e in bm.edges if len(e.link_faces) != 2}
    closed = {r: x for r, x in vol.items() if r not in open_roots}
    return {
        "shells": len(vol),
        "closed_shells": len(closed),
        "open_shells_flat_lettering": len(vol) - len(closed),
        "negative_volume_closed_shells": sum(1 for x in closed.values() if x < -1e-9),
        "non_manifold_edges": len([e for e in bm.edges if len(e.link_faces) != 2]),
    }


def new_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root = bpy.data.objects.new
    return root


def export(out_dir, stem, root_name):
    blend = os.path.join(out_dir, stem + ".blend")
    glb = os.path.join(out_dir, stem + ".glb")
    for p in (blend, glb):
        if os.path.exists(p):
            raise SystemExit("refusing to overwrite " + p)
    bpy.ops.wm.save_as_mainfile(filepath=blend, check_existing=False, compress=False)
    bpy.ops.export_scene.gltf(
        filepath=glb, export_format="GLB", use_selection=False, export_yup=True,
        export_apply=True, export_texcoords=True, export_normals=True,
        export_tangents=False, export_materials="EXPORT", export_cameras=False,
        export_lights=False, export_animations=False, export_extras=False,
    )
    return blend, glb


def scene_bounds_runtime():
    bpy.context.view_layer.update()
    lo = Vector((1e9, 1e9, 1e9))
    hi = -lo
    for ob in bpy.context.scene.objects:
        if ob.type != "MESH":
            continue
        for v in ob.data.vertices:
            w = ob.matrix_world @ v.co
            r = Vector((w.x, w.z, -w.y))  # Blender Z-up -> glTF Y-up
            lo = Vector(map(min, lo, r))
            hi = Vector(map(max, hi, r))
    return {"min": [round(c, 4) for c in lo], "max": [round(c, 4) for c in hi]}


# --------------------------------------------------------------------------
# Exterior
# --------------------------------------------------------------------------
def field_rows(P):
    lo, hi, rail = P["bottom_rail_top"], P["top_rail_bottom"], P["rail"]
    h = (hi - lo - 3 * rail) / 4
    return [(lo + r * (h + rail), lo + r * (h + rail) + h) for r in range(4)]


def window(b, F, x0, x1, z0, z1, d_wall, d_frame, d_glass, glass_mat="TARDIS_WindowGlass"):
    F.box(b, x0, x1, z0, z1, d_wall - 0.005, d_glass, glass_mat)
    bw, mw = 0.03, 0.018
    F.box(b, x0, x0 + bw, z0, z1, d_wall, d_frame, "TARDIS_WhiteTrim")
    F.box(b, x1 - bw, x1, z0, z1, d_wall, d_frame, "TARDIS_WhiteTrim")
    F.box(b, x0 + bw, x1 - bw, z0, z0 + bw, d_wall, d_frame, "TARDIS_WhiteTrim")
    F.box(b, x0 + bw, x1 - bw, z1 - bw, z1, d_wall, d_frame, "TARDIS_WhiteTrim")
    for k in (1, 2):
        xm = x0 + (x1 - x0) * k / 3
        F.box(b, xm - mw / 2, xm + mw / 2, z0 + bw, z1 - bw, d_wall, d_frame, "TARDIS_WhiteTrim")
    zm = (z0 + z1) / 2
    F.box(b, x0 + bw, x1 - bw, zm - mw / 2, zm + mw / 2, d_wall, d_frame, "TARDIS_WhiteTrim")


def panel_column(b, F, P, fx0, fx1, plaque=False, paint="TARDIS_BluePaint"):
    """Rails across [fx0, fx1], three raised panels and a six-pane window."""
    d0, d1 = P["wall_outer"], P["frame_front"]
    rows = field_rows(P)
    F.box(b, fx0, fx1, P["plinth_top"], P["bottom_rail_top"], d0, d1, paint)
    for r in range(3):
        F.box(b, fx0, fx1, rows[r][1], rows[r + 1][0], d0, d1, paint)
    ins = 0.035
    for r in range(3):
        z0, z1 = rows[r]
        if plaque and r == 2:
            F.box(b, fx0 + 0.03, fx1 - 0.03, z0 + 0.03, z1 - 0.03, d0, P["panel_front"], "TARDIS_WhiteTrim")
            xc = (fx0 + fx1) / 2
            b.text("POLICE TELEPHONE\nFREE\nFOR USE OF\nPUBLIC", F.p(xc, P["panel_front"] + 0.0016, (z0 + z1) / 2),
                   F.t, Z, F.n, (fx1 - fx0) - 0.12, (z1 - z0) - 0.14, "TARDIS_SignBlack")
        else:
            F.box(b, fx0 + ins, fx1 - ins, z0 + ins, z1 - ins, d0, P["panel_front"], paint)
    z0, z1 = rows[3]
    window(b, F, fx0, fx1, z0, z1, d0, d0 + 0.022, d0 + 0.006)


def sign(b, F, P):
    h = P["face_inner_half"]
    F.box(b, -h, h, P["wall_top"], P["sign_top"], P["wall_outer"], P["sign_front"], "TARDIS_BluePaint")
    s0, s1 = P["wall_top"] + 0.015, P["sign_top"] - 0.015
    F.box(b, -0.50, 0.50, s0, s1, P["sign_front"], P["sign_front"] + 0.006, "TARDIS_SignBlack")
    d = P["sign_front"] + 0.006 + 0.0016
    zc = (s0 + s1) / 2
    b.text("POLICE", F.p(-0.28, d, zc), F.t, Z, F.n, 0.36, 0.085, "TARDIS_SignText")
    b.text("PUBLIC\nCALL", F.p(0.0, d, zc), F.t, Z, F.n, 0.13, 0.095, "TARDIS_SignText")
    b.text("BOX", F.p(0.28, d, zc), F.t, Z, F.n, 0.30, 0.085, "TARDIS_SignText")


def door_leaf(P, side, mats):
    """side=-1 left door (hinge at -x), +1 right door. Front face normal is -Y."""
    F = Face((0, -1, 0))
    names = ["TARDIS_BluePaint", "TARDIS_WhiteTrim", "TARDIS_WindowGlass", "TARDIS_SignBlack", "TARDIS_Brass"]
    b = Builder(names)
    h, so, cs = P["face_inner_half"], P["outer_stile"], P["center_stile_half"]
    d0, d1 = P["wall_outer"], P["frame_front"]
    z0, z1 = P["plinth_top"], P["top_rail_bottom"]
    if side < 0:
        x_lo, x_hi = -h, 0.0
        fx0, fx1 = -h + so, -cs
    else:
        x_lo, x_hi = 0.0, h
        fx0, fx1 = cs, h - so
    F.box(b, x_lo, x_hi, z0, z1, d0 - P["wall_thickness"], d0, "TARDIS_BluePaint")
    # stiles
    if side < 0:
        F.box(b, -h, -h + so, z0, z1, d0, d1, "TARDIS_BluePaint")
        F.box(b, -cs, 0.0, z0, z1, d0, d1, "TARDIS_BluePaint")
    else:
        F.box(b, 0.0, cs, z0, z1, d0, d1, "TARDIS_BluePaint")
        F.box(b, h - so, h, z0, z1, d0, d1, "TARDIS_BluePaint")
        # meeting astragal covering the joint, and a brass lock
        F.box(b, -0.02, 0.02, z0, z1, d1, d1 + 0.01, "TARDIS_BluePaint")
        lock = F.p(0.07, d1, 1.10)
        b.cyl(lock + F.n * 0.008, 0.018, 0.018, 0.016, 16, "TARDIS_Brass", axis=F.n)
    panel_column(b, F, P, fx0, fx1, plaque=(side < 0))
    hinge_x = -h if side < 0 else h
    pivot = F.p(hinge_x, d0 - P["wall_thickness"], z0)
    return b, pivot


def build_exterior(out_dir):
    new_scene()
    P = EXT
    names = ["TARDIS_BluePaint", "TARDIS_WhiteTrim", "TARDIS_WindowGlass", "TARDIS_SignBlack",
             "TARDIS_SignText", "TARDIS_LampGlass", "TARDIS_Brass"]
    mats = make_materials(names)
    root = bpy.data.objects.new("TARDIS_Exterior", None)
    bpy.context.scene.collection.objects.link(root)

    body = Builder(["TARDIS_BluePaint", "TARDIS_WhiteTrim", "TARDIS_WindowGlass", "TARDIS_SignBlack", "TARDIS_SignText"])
    ph = P["plinth_half"]
    body.box((0, 0, P["plinth_top"] / 2), (2 * ph, 2 * ph, P["plinth_top"]), "TARDIS_BluePaint")
    pc, phalf = P["post_center"], P["post_half"]
    for sx in (-1, 1):
        for sy in (-1, 1):
            zc = (P["plinth_top"] + P["post_top"]) / 2
            body.box((sx * pc, sy * pc, zc), (2 * phalf, 2 * phalf, P["post_top"] - P["plinth_top"]), "TARDIS_BluePaint")
    h, so, cs = P["face_inner_half"], P["outer_stile"], P["center_stile_half"]
    normals = [(0, -1, 0), (1, 0, 0), (0, 1, 0), (-1, 0, 0)]
    for k, n in enumerate(normals):
        F = Face(n)
        d0, d1 = P["wall_outer"], P["frame_front"]
        z0 = P["plinth_top"]
        if k != 0:  # front is filled by the separate door leaves
            w = P["wall_span_half"]
            F.box(body, -w, w, z0, P["wall_top"], d0 - P["wall_thickness"], d0, "TARDIS_BluePaint")
            F.box(body, -h, -h + so, z0, P["top_rail_bottom"], d0, d1, "TARDIS_BluePaint")
            F.box(body, h - so, h, z0, P["top_rail_bottom"], d0, d1, "TARDIS_BluePaint")
            F.box(body, -cs, cs, z0, P["top_rail_bottom"], d0, d1, "TARDIS_BluePaint")
            panel_column(body, F, P, -h + so, -cs)
            panel_column(body, F, P, cs, h - so)
        else:
            # lintel strip above the doors, backed by a thin wall
            F.box(body, -h, h, P["top_rail_bottom"], P["wall_top"], d0 - P["wall_thickness"], d0, "TARDIS_BluePaint")
        F.box(body, -h, h, P["top_rail_bottom"], P["wall_top"], d0, d1, "TARDIS_BluePaint")
        sign(body, F, P)
    # inner ceiling closing the box below the roof
    body.box((0, 0, P["wall_top"] - 0.02), (2 * P["wall_span_half"], 2 * P["wall_span_half"], 0.04), "TARDIS_BluePaint")
    # stepped roof
    r1, r2 = P["roof1_half"], P["roof2_half"]
    body.box((0, 0, (P["sign_top"] + P["roof1_top"]) / 2), (2 * r1, 2 * r1, P["roof1_top"] - P["sign_top"]), "TARDIS_BluePaint")
    body.box((0, 0, (P["roof1_top"] + P["roof2_top"]) / 2), (2 * r2, 2 * r2, P["roof2_top"] - P["roof1_top"]), "TARDIS_BluePaint")
    sq2 = math.sqrt(2.0)
    body.zcyl(P["roof2_top"], P["roof_peak_top"], (r2 - 0.04) * sq2, P["roof_peak_half"] * sq2, 4,
              "TARDIS_BluePaint", rot=math.radians(45))
    lb = P["lamp_base_half"]
    body.box((0, 0, (P["roof_peak_top"] + P["lamp_base_top"]) / 2), (2 * lb, 2 * lb, P["lamp_base_top"] - P["roof_peak_top"]),
             "TARDIS_BluePaint")
    smooth = P["smooth_angle_deg"]
    report = {"objects": {}}
    _, report["objects"]["SM_TARDIS_Exterior"] = finalize(body, "SM_TARDIS_Exterior", mats, smooth, parent=root)

    lamp = Builder(["TARDIS_BluePaint", "TARDIS_LampGlass"])
    lr = P["lamp_radius"]
    lamp.zcyl(P["lamp_base_top"], P["lamp_glass_top"], lr, lr, 24, "TARDIS_LampGlass")
    for sx in (-1, 1):
        for sy in (-1, 1):
            lamp.box((sx * 0.062, sy * 0.062, (P["lamp_base_top"] + P["lamp_glass_top"]) / 2),
                     (0.02, 0.02, P["lamp_glass_top"] - P["lamp_base_top"]), "TARDIS_BluePaint")
    lamp.zcyl(P["lamp_glass_top"], P["lamp_cap_top"], 0.11, 0.03, 24, "TARDIS_BluePaint")
    lamp.zcyl(P["lamp_cap_top"], P["finial_top"], 0.02, 0.012, 12, "TARDIS_BluePaint")
    pivot = (0, 0, (P["lamp_base_top"] + P["lamp_glass_top"]) / 2)
    _, report["objects"]["SM_TARDIS_Exterior_Lamp"] = finalize(lamp, "SM_TARDIS_Exterior_Lamp", mats, smooth, pivot, root)

    for side, nm in ((-1, "SM_TARDIS_Exterior_DoorLeft"), (1, "SM_TARDIS_Exterior_DoorRight")):
        b, pv = door_leaf(P, side, mats)
        _, report["objects"][nm] = finalize(b, nm, mats, smooth, tuple(pv), root)

    report["bounds_runtime_yup"] = scene_bounds_runtime()
    blend, glb = export(out_dir, "tardis-exterior", "TARDIS_Exterior")
    report["blend"], report["glb"] = os.path.basename(blend), os.path.basename(glb)
    report["triangles_total"] = sum(o["triangles"] for o in report["objects"].values())
    report["parameters"] = P
    return report


# --------------------------------------------------------------------------
# Interior
# --------------------------------------------------------------------------
def interior_door(P, side, wall_u):
    names = ["TARDIS_BluePaint", "TARDIS_WhiteTrim", "TARDIS_WindowGlass", "TARDIS_Brass"]
    b = Builder(names)
    R = P["room_radius"]
    F = Face(-wall_u, origin=wall_u * (R + 0.08))  # n points into the room; d=0 is the inner door face
    oh, dh = P["door_opening_half"], P["door_height"]
    x_lo, x_hi = (-oh, 0.0) if side < 0 else (0.0, oh)
    # Face.t points to the viewer's right when looking at the face from the room.
    F.box(b, x_lo, x_hi, 0.0, dh, -0.06, 0.0, "TARDIS_BluePaint")
    fx0, fx1 = x_lo + 0.07, x_hi - 0.05 if side < 0 else x_hi - 0.07
    if side > 0:
        fx0 = x_lo + 0.05
    rail = 0.06
    h = (dh - 0.20 - 0.08 - 3 * rail) / 4
    rows = [(0.20 + r * (h + rail), 0.20 + r * (h + rail) + h) for r in range(4)]
    for r in range(3):
        z0, z1 = rows[r]
        F.box(b, fx0 + 0.03, fx1 - 0.03, z0 + 0.03, z1 - 0.03, 0.0, 0.015, "TARDIS_BluePaint")
    z0, z1 = rows[3]
    window(b, F, fx0, fx1, z0, z1, 0.0, 0.022, 0.006)
    handle_x = -0.12 if side < 0 else 0.12
    b.rod(F.p(handle_x, 0.06, 1.0), F.p(handle_x, 0.06, 1.25), 0.012, 12, "TARDIS_Brass")
    b.beam(F.p(handle_x, 0.0, 1.0), F.p(handle_x, 0.065, 1.0), 0.02, 0.02, "TARDIS_Brass")
    b.beam(F.p(handle_x, 0.0, 1.25), F.p(handle_x, 0.065, 1.25), 0.02, 0.02, "TARDIS_Brass")
    hinge_x = x_lo if side < 0 else x_hi
    return b, F.p(hinge_x, -0.03, 0.0)


def build_interior(out_dir):
    new_scene()
    P = INT
    names = ["TARDIS_Floor", "TARDIS_FloorInlay", "TARDIS_Wall", "TARDIS_Roundel", "TARDIS_Structure",
             "TARDIS_Rail", "TARDIS_ConsoleBody", "TARDIS_Brass", "TARDIS_ConsolePanel", "TARDIS_Screen",
             "TARDIS_ButtonRed", "TARDIS_ButtonAmber", "TARDIS_RotorGlass", "TARDIS_RotorCore",
             "TARDIS_BluePaint", "TARDIS_WhiteTrim", "TARDIS_WindowGlass"]
    mats = make_materials(names)
    root = bpy.data.objects.new("TARDIS_Interior", None)
    bpy.context.scene.collection.objects.link(root)
    smooth = P["smooth_angle_deg"]
    report = {"objects": {}}
    R, th, H = P["room_radius"], P["wall_thickness"], P["wall_height"]

    room = Builder(["TARDIS_Floor", "TARDIS_FloorInlay", "TARDIS_Wall", "TARDIS_Roundel", "TARDIS_Structure",
                    "TARDIS_Rail", "TARDIS_ConsolePanel", "TARDIS_Screen", "TARDIS_ButtonRed", "TARDIS_ButtonAmber",
                    "TARDIS_Brass"])
    room.zcyl(-0.10, 0.0, P["floor_radius"], P["floor_radius"], 48, "TARDIS_Floor")
    room.zcyl(0.0, 0.01, P["inlay_radius"], P["inlay_radius"], 48, "TARDIS_FloorInlay")
    nseg = P["wall_segments"]
    for i in range(nseg):
        a = math.radians(-90 + 360.0 / nseg * (i + 0.5))
        u = Vector((math.cos(a), math.sin(a), 0))
        room.beam(u * P["inlay_radius"] + Z * 0.004, u * (R - 0.05) + Z * 0.004, 0.08, 0.008, "TARDIS_FloorInlay")
    half_ang = math.pi / nseg
    W = 2 * (R + th) * math.tan(half_ang)
    for i in range(nseg):
        a = math.radians(-90 + 360.0 / nseg * i)
        u = Vector((math.cos(a), math.sin(a), 0))
        F = Face(-u, origin=u * R)  # n points into the room; d=0 is the wall's inner face
        if i == 0:  # entrance wall with door opening
            oh, dh = P["door_opening_half"], P["door_height"]
            F.box(room, -W / 2, -oh, 0, H, -th, 0, "TARDIS_Wall")
            F.box(room, oh, W / 2, 0, H, -th, 0, "TARDIS_Wall")
            F.box(room, -oh, oh, dh, H, -th, 0, "TARDIS_Wall")
            F.box(room, -oh - 0.12, -oh, 0, dh + 0.12, -0.02, 0.06, "TARDIS_Brass")
            F.box(room, oh, oh + 0.12, 0, dh + 0.12, -0.02, 0.06, "TARDIS_Brass")
            F.box(room, -oh, oh, dh, dh + 0.12, -0.02, 0.06, "TARDIS_Brass")
        elif i == nseg // 2:  # rear opening (corridor arch)
            rh = P["rear_opening_height"]
            F.box(room, -W / 2, -W / 2 + 0.6, 0, H, -th, 0, "TARDIS_Wall")
            F.box(room, W / 2 - 0.6, W / 2, 0, H, -th, 0, "TARDIS_Wall")
            F.box(room, -W / 2 + 0.6, W / 2 - 0.6, rh, H, -th, 0, "TARDIS_Wall")
            F.box(room, -W / 2 + 0.5, -W / 2 + 0.6, 0, rh, -0.02, 0.08, "TARDIS_Structure")
            F.box(room, W / 2 - 0.6, W / 2 - 0.5, 0, rh, -0.02, 0.08, "TARDIS_Structure")
        else:
            F.box(room, -W / 2, W / 2, 0, H, -th, 0, "TARDIS_Wall")
            for zc in (1.0, 2.05, 3.1):
                for xc in (-0.95, 0.0, 0.95):
                    room.cyl(F.p(xc, 0.0, zc), 0.38, 0.38, 0.04, 32, "TARDIS_Structure", axis=F.n)
                    room.cyl(F.p(xc, 0.02, zc), 0.31, 0.31, 0.04, 32, "TARDIS_Roundel", axis=F.n)
        # skirting and top cap
        F.box(room, -W / 2, W / 2, 0, 0.12, 0.0, 0.03, "TARDIS_Structure") if i not in (0, nseg // 2) else None
        F.box(room, -W / 2, W / 2, H, H + 0.12, -th - 0.03, 0.05, "TARDIS_Structure")
    # dais, step, rails
    room.zcyl(0.0, P["step_top"], P["step_radius"], P["step_radius"], 6, "TARDIS_Structure")
    room.zcyl(0.0, P["dais_top"], P["dais_radius"], P["dais_radius"], 6, "TARDIS_Floor")
    rr, dt = P["rail_radius"], P["dais_top"]
    verts = [Vector((rr * math.cos(math.radians(60 * j)), rr * math.sin(math.radians(60 * j)), 0)) for j in range(6)]
    for j in range(6):
        if j in (1, 4):  # edges facing +Y (rear) and -Y (entrance) stay open
            continue
        a, c = verts[j], verts[(j + 1) % 6]
        for k in range(3):
            p = a.lerp(c, k / 2)
            room.zcyl(dt, P["rail_top"], 0.03, 0.03, 12, "TARDIS_Rail", xy=(p.x, p.y))
        room.rod(a + Z * P["rail_top"], c + Z * P["rail_top"], 0.03, 12, "TARDIS_Rail")
        room.rod(a + Z * (dt + 0.5), c + Z * (dt + 0.5), 0.018, 12, "TARDIS_Rail")
    # overhead hoop, spokes and centre column
    hr, hz = P["hoop_radius"], P["hoop_height"]
    n_hoop = 32
    for k in range(n_hoop):
        a0, a1 = 2 * math.pi * k / n_hoop, 2 * math.pi * (k + 1) / n_hoop
        p0 = Vector((hr * math.cos(a0), hr * math.sin(a0), hz))
        p1 = Vector((hr * math.cos(a1), hr * math.sin(a1), hz))
        d = (p1 - p0).normalized() * 0.04
        room.beam(p0 - d, p1 + d, 0.18, 0.18, "TARDIS_Structure")
    for k in range(6):
        a = math.radians(30 + 60 * k)
        u = Vector((math.cos(a), math.sin(a), 0))
        room.beam(u * hr + Z * hz, u * (R + th / 2) + Z * (H + 0.06), 0.14, 0.14, "TARDIS_Structure")
        room.beam(u * 0.3 + Z * (hz + 0.05), u * hr + Z * hz, 0.12, 0.12, "TARDIS_Structure")
    room.zcyl(P["rotor_glass_top"] + 0.20, hz + 0.15, 0.12, 0.12, 16, "TARDIS_Structure")
    room.zcyl(hz - 0.1, hz + 0.15, 0.35, 0.35, 16, "TARDIS_Structure")
    # side control stations
    for ang in P["station_angles_deg"]:
        a = math.radians(ang)
        u = Vector((math.cos(a), math.sin(a), 0))
        t = Z.cross(u).normalized()
        c = u * P["station_radius"]
        room.obox(c + Z * 0.42, t, -u, (1.0, 0.5, 0.84), "TARDIS_Structure")
        tilt = math.radians(25)
        y_axis = (u * math.cos(tilt) + Z * math.sin(tilt)).normalized()
        n = t.cross(y_axis)
        if n.dot(Z) < 0:
            n = -n
        pc = c + Z * 0.88
        room.obox(pc, t, y_axis, (1.05, 0.62, 0.05), "TARDIS_ConsolePanel")
        room.obox(pc + n * 0.03 + y_axis * 0.12, t, y_axis, (0.55, 0.26, 0.012), "TARDIS_Screen")
        for k in range(5):
            mat = "TARDIS_ButtonRed" if k % 2 == 0 else "TARDIS_ButtonAmber"
            room.cyl(pc + n * 0.035 - y_axis * 0.16 + t * (-0.32 + 0.16 * k), 0.03, 0.03, 0.02, 12, mat, axis=n)
    _, report["objects"]["SM_TARDIS_Interior_Room"] = finalize(room, "SM_TARDIS_Interior_Room", mats, smooth, parent=root)

    # console
    con = Builder(["TARDIS_ConsoleBody", "TARDIS_Brass", "TARDIS_ConsolePanel", "TARDIS_Screen",
                   "TARDIS_ButtonRed", "TARDIS_ButtonAmber", "TARDIS_Rail"])
    rp, rc, rt = P["console_pedestal_r"], P["console_radius"], P["console_top_r"]
    rim_top, pan_top = P["console_rim_top"], P["console_panel_top"]
    con.zcyl(dt, 0.80, rp, rp, 6, "TARDIS_ConsoleBody")
    con.zcyl(dt, dt + 0.06, rp + 0.12, rp + 0.12, 6, "TARDIS_Brass")
    con.zcyl(0.80, 0.95, rp, rc, 6, "TARDIS_ConsoleBody")
    con.zcyl(0.95, rim_top, rc + 0.05, rc + 0.05, 6, "TARDIS_Brass")
    con.zcyl(rim_top, pan_top, rc, rt, 6, "TARDIS_ConsolePanel")
    con.zcyl(pan_top, P["rotor_glass_bottom"], 0.40, 0.40, 24, "TARDIS_Brass")
    con.zcyl(P["rotor_glass_top"], P["rotor_glass_top"] + 0.07, 0.40, 0.40, 24, "TARDIS_Brass")
    con.zcyl(P["rotor_glass_top"] + 0.07, P["rotor_glass_top"] + 0.20, 0.40, 0.14, 24, "TARDIS_Brass")
    c30 = math.cos(math.radians(30))
    a_lo, a_hi = rc * c30, rt * c30
    run, rise = a_lo - a_hi, pan_top - rim_top
    phi = math.atan2(rise, run)
    for j in range(6):
        th_ = math.radians(30 + 60 * j)
        u = Vector((math.cos(th_), math.sin(th_), 0))
        w = Z.cross(u).normalized()
        s = (-u * math.cos(phi) + Z * math.sin(phi)).normalized()
        n = (u * math.sin(phi) + Z * math.cos(phi)).normalized()
        c = u * ((a_lo + a_hi) / 2) + Z * ((rim_top + pan_top) / 2)

        def q(a, bb, h=0.0):
            return c + w * a + s * bb + n * h

        con.obox(q(0.0, 0.13, 0.006), w, s, (0.30, 0.16, 0.012), "TARDIS_Screen")
        for k in range(4):
            mat = "TARDIS_ButtonRed" if (k + j) % 2 == 0 else "TARDIS_ButtonAmber"
            con.cyl(q(-0.21 + 0.14 * k, -0.15, 0.01), 0.025, 0.025, 0.02, 12, mat, axis=n)
        con.cyl(q(-0.26, 0.0, 0.012), 0.055, 0.055, 0.024, 20, "TARDIS_Brass", axis=n)
        con.obox(q(0.26, -0.02, 0.012), w, s, (0.07, 0.10, 0.024), "TARDIS_Rail")
        tip = q(0.26, 0.04 if j % 2 else -0.08, 0.15)
        con.rod(q(0.26, -0.02, 0.02), tip, 0.010, 10, "TARDIS_Rail")
        con.cyl(tip, 0.025, 0.025, 0.04, 12, "TARDIS_ButtonRed" if j % 2 else "TARDIS_ButtonAmber", axis=n)
    _, report["objects"]["SM_TARDIS_Interior_Console"] = finalize(con, "SM_TARDIS_Interior_Console", mats, smooth, parent=root)

    # rotor glass (separate, alpha-blended)
    gl = Builder(["TARDIS_RotorGlass"])
    gl.zcyl(P["rotor_glass_bottom"], P["rotor_glass_top"], P["rotor_glass_r"], P["rotor_glass_r"], 32, "TARDIS_RotorGlass")
    _, report["objects"]["SM_TARDIS_Interior_RotorGlass"] = finalize(gl, "SM_TARDIS_Interior_RotorGlass", mats, smooth, parent=root)

    # time rotor core (separate node for animation, pivot on axis)
    rot = Builder(["TARDIS_RotorCore", "TARDIS_Rail"])
    g0, g1 = P["rotor_glass_bottom"] + 0.02, P["rotor_glass_top"] - 0.02
    rot.zcyl(g0, g1, 0.03, 0.03, 12, "TARDIS_Rail")
    for k, zc in enumerate((1.55, 1.80, 2.05, 2.30)):
        if k % 2 == 0:
            rot.zcyl(zc - 0.02, zc + 0.02, 0.22, 0.22, 6, "TARDIS_RotorCore", rot=math.radians(15 * k))
        else:
            rot.zcyl(zc - 0.06, zc + 0.06, 0.08, 0.16, 12, "TARDIS_RotorCore")
    for k in range(4):
        a = math.radians(45 + 90 * k)
        rot.zcyl(g0 + 0.05, g1 - 0.05, 0.012, 0.012, 8, "TARDIS_Rail", xy=(0.18 * math.cos(a), 0.18 * math.sin(a)))
    pivot = (0, 0, (g0 + g1) / 2)
    _, report["objects"]["SM_TARDIS_Interior_TimeRotor"] = finalize(rot, "SM_TARDIS_Interior_TimeRotor", mats, smooth, pivot, root)

    u_front = Vector((0, -1, 0))
    for side, nm in ((-1, "SM_TARDIS_Interior_DoorLeft"), (1, "SM_TARDIS_Interior_DoorRight")):
        b, pv = interior_door(P, side, u_front)
        _, report["objects"][nm] = finalize(b, nm, mats, smooth, tuple(pv), root)

    report["bounds_runtime_yup"] = scene_bounds_runtime()
    blend, glb = export(out_dir, "tardis-interior", "TARDIS_Interior")
    report["blend"], report["glb"] = os.path.basename(blend), os.path.basename(glb)
    report["triangles_total"] = sum(o["triangles"] for o in report["objects"].values())
    report["parameters"] = P
    return report


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(argv) != 2 or argv[0] != "--out":
        raise SystemExit("usage: -- --out <fresh-directory>")
    out = os.path.abspath(argv[1])
    if os.path.exists(out):
        raise SystemExit("refusing existing output directory " + out)
    os.makedirs(out)
    script = os.path.abspath(__file__)
    with open(script, "rb") as fh:
        script_sha = hashlib.sha256(fh.read()).hexdigest()
    report = {
        "generator": GENERATOR_VERSION,
        "script": script,
        "script_sha256": script_sha,
        "seed": SEED,
        "blender_version": bpy.app.version_string,
        "gltf_exporter": None,
        "exterior": build_exterior(out),
        "interior": build_interior(out),
    }
    try:
        import addon_utils
        for mod in addon_utils.modules():
            if mod.__name__ == "io_scene_gltf2":
                report["gltf_exporter"] = ".".join(str(x) for x in mod.bl_info.get("version", ()))
    except Exception:
        pass
    with open(os.path.join(out, "build-report.json"), "w", encoding="utf-8", newline="\n") as fh:
        json.dump(report, fh, indent=2, sort_keys=True)
        fh.write("\n")
    print("TARDIS_BUILD_OK", out)


if __name__ == "__main__":
    main()
