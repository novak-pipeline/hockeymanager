"""The Office's item library (docs/OFFICE-10X-PLAN.md P2): every collectible model, built by script.

Headless:  blender -b --factory-startup -P build_items.py -- [--out DIR]
Writes $OFFICE_LAB/export/office_items.glb (+ office_items.blend next to it for inspection).

Conventions (the viewer relies on them, src/render3d/office/officeItems.ts):
  - one root Empty per model, named like the model ('trophy_mvp', 'puck_stand', 'case_bay', ...);
    its origin is the slot's base point (floor of the niche / shelf), the item faces +X, metres;
  - text lives on meshes named '<root>.plate' (an engraved brass plate) and '<root>.face' (a puck's
    printed face): each has UVs spanning 0..1 across its visible face, so the viewer can draw the
    career's own text onto it; every other mesh keeps the material it is exported with;
  - nothing floats: every part either sits on the part below it or is sunk a millimetre into it.
Every part is procedural (no outside assets), so the library is CC0 by construction.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
OUT = argv[argv.index('--out') + 1] if '--out' in argv else f'{LAB}/export'
os.makedirs(OUT, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
TAU = 2 * math.pi

# ------------------------------------------------------------------ materials
def mat(name, col, rough=0.5, metal=0.0, coat=0.0, alpha=None, emit=None, estr=1.0):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
        m.blend_method = 'BLEND' if hasattr(m, 'blend_method') else None
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = estr
    return m

M = {
    'walnut': mat('item_walnut', (0.085, 0.045, 0.024), 0.38, coat=0.4),
    'walnut_dark': mat('item_walnut_dark', (0.045, 0.024, 0.013), 0.42, coat=0.3),
    'ebony': mat('item_ebony', (0.012, 0.012, 0.013), 0.3, coat=0.5),
    'gold': mat('item_gold', (1.0, 0.71, 0.29), 0.17, 1.0),
    'gold_satin': mat('item_gold_satin', (0.95, 0.68, 0.30), 0.34, 1.0),
    'silver': mat('item_silver', (0.93, 0.93, 0.95), 0.12, 1.0),
    'silver_satin': mat('item_silver_satin', (0.86, 0.87, 0.89), 0.3, 1.0),
    'nickel': mat('item_nickel', (0.70, 0.70, 0.72), 0.25, 1.0),
    'brass': mat('item_brass', (0.80, 0.60, 0.33), 0.28, 1.0),
    'bronze': mat('item_bronze', (0.035, 0.03, 0.026), 0.35, 1.0),
    'rubber': mat('item_rubber', (0.010, 0.010, 0.011), 0.55),
    'rubber_knurl': mat('item_rubber_knurl', (0.014, 0.014, 0.015), 0.8),
    'felt': mat('item_felt_navy', (0.010, 0.014, 0.030), 0.95),
    'felt_black': mat('item_felt_black', (0.008, 0.008, 0.009), 0.95),
    'glass': mat('glass_item', (1, 1, 1), 0.02, alpha=0.12),
    'enamel': mat('item_enamel_white', (0.82, 0.81, 0.78), 0.22, coat=0.6),
    # the challenge mask's paint: the viewer recolours it in the club's colours
    'mask_paint': mat('item_mask_paint', (0.008, 0.016, 0.05), 0.25, coat=0.7),
    'mask_eyes': mat('item_mask_eyes', (0.004, 0.004, 0.005), 0.8),
    'cage': mat('item_cage', (0.03, 0.03, 0.035), 0.3, 0.9),
    'stick_shaft': mat('item_stick_shaft', (0.016, 0.017, 0.02), 0.32, coat=0.5),
    'tape': mat('item_tape_white', (0.78, 0.78, 0.76), 0.75),
    'velvet': mat('item_velvet', (0.018, 0.025, 0.07), 0.95),
    'phone_black': mat('item_bakelite', (0.012, 0.012, 0.012), 0.22, coat=0.8),
    'paper': mat('item_paper', (0.80, 0.78, 0.72), 0.85),
    'led': mat('item_led', (1, 0.75, 0.5), 0.5, emit=(1.0, 0.72, 0.45), estr=3.0),
    'plate': mat('item_plate', (0.80, 0.60, 0.33), 0.3, 1.0),
    'face': mat('item_puck_face', (0.010, 0.010, 0.011), 0.5),
}

# ------------------------------------------------------------------ helpers
ROOTS = []

def root(name):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    ROOTS.append(e)
    return e

def link(o, parent):
    scene.collection.objects.link(o)
    o.parent = parent
    return o

def finish(me, smooth_angle=35, recalc=True):
    """Smooth shading with hard edges above `smooth_angle` (the exporter splits them)."""
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    if recalc: bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    lim = math.radians(smooth_angle)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.link_faces[0].normal.angle(e.link_faces[1].normal, 0) > lim:
            e.smooth = False
    bm.to_mesh(me); bm.free()

def obj(name, verts, faces, material, parent, smooth_angle=35, uvs=None, recalc=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uvs is not None:
        uvl = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                uvl.data[li].uv = uvs[me.loops[li].vertex_index]
    me.materials.append(material)
    finish(me, smooth_angle, recalc)
    o = bpy.data.objects.new(name, me)
    return link(o, parent)

def lathe(name, prof, material, parent, segs=64, z0=0.0, smooth_angle=40, loc=(0, 0, 0)):
    """Revolve a (radius, z) profile about Z. A radius of 0 closes the end with a pole."""
    verts, faces, rings = [], [], []
    for r, z in prof:
        if r <= 1e-6:
            rings.append([len(verts)]); verts.append((loc[0], loc[1], loc[2] + z + z0))
        else:
            ring = []
            for i in range(segs):
                a = TAU * i / segs
                ring.append(len(verts)); verts.append((loc[0] + r * math.cos(a), loc[1] + r * math.sin(a), loc[2] + z + z0))
            rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1 and len(b) == 1: continue
        if len(a) == 1:
            for i in range(segs): faces.append((a[0], b[i], b[(i + 1) % segs]))
        elif len(b) == 1:
            for i in range(segs): faces.append((a[i], b[0], a[(i + 1) % segs]))
        else:
            for i in range(segs): faces.append((a[i], a[(i + 1) % segs], b[(i + 1) % segs], b[i]))
    return obj(name, verts, faces, material, parent, smooth_angle)

def box(name, size, loc, material, parent, bevel=0.0, segs=2, rot=None):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=segs, affect='EDGES', profile=0.5)
    if rot is not None:
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=rot)
    for v in bm.verts: v.co += Vector(loc)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    me.materials.append(material)
    finish(me)
    return link(bpy.data.objects.new(name, me), parent)

def plate(parent, w, h, loc, tilt=0.0, name='plate', thick=0.0015):
    """An engraved brass plate facing +X (tilted back by `tilt` rad), UV 0..1 across its front.
    The back sits on the surface at `loc`; the plate stands `thick` proud of it."""
    hw, hh = w / 2, h / 2
    # front face only carries the text; a thin brass edge so it reads as a plate, not a sticker
    R = Matrix.Rotation(-tilt, 3, 'Y')
    def P(x, y, z): return tuple(Vector(loc) + R @ Vector((x, y, z)))
    verts = [P(thick, -hw, -hh), P(thick, hw, -hh), P(thick, hw, hh), P(thick, -hw, hh)]
    # seen from +X (Z up) the viewer's right is +Y: u runs -Y -> +Y, v bottom -> top
    o = obj(f'{parent.name}.{name}', verts, [(0, 1, 2, 3)], M['plate'], parent, uvs=[(0, 0), (1, 0), (1, 1), (0, 1)], recalc=False)
    # the plate's body (the face above floats 0 mm off it): a bevelled slab under the face
    b = box(f'{parent.name}.{name}_body', (thick, w, h), (0, 0, 0), M['brass'], parent, bevel=min(0.0006, thick / 3))
    b.matrix_world = Matrix.Translation(Vector(P(thick / 2 - 0.0001, 0, 0))) @ Matrix.Rotation(-tilt, 4, 'Y')
    return o

def tube(name, pts, radius, material, parent, segs=12, closed=False):
    """A round tube through 3D points (handles, cage bars, brackets)."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*p, 1)
    sp.use_cyclic_u = closed
    cu.bevel_depth = radius; cu.bevel_resolution = max(2, segs // 4); cu.use_fill_caps = True
    co = bpy.data.objects.new(name + '_c', cu); scene.collection.objects.link(co)
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(co.evaluated_get(dg))
    bpy.data.objects.remove(co); bpy.data.curves.remove(cu)
    me.materials.clear(); me.materials.append(material)
    finish(me, 50)
    return link(bpy.data.objects.new(name, me), parent)

def arc(c, r, a0, a1, n=16, plane='XZ'):
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        if plane == 'YZ': out.append((c[0], c[1] + r * math.cos(a), c[2] + r * math.sin(a)))
        else: out.append((c[0] + r * math.cos(a), c[1], c[2] + r * math.sin(a)))
    return out

def plinth(parent, w, d, h, material=None, bevel=0.004):
    """A square base; returns its top z."""
    box(f'{parent.name}.base', (d, w, h), (0, 0, h / 2), material or M['ebony'], parent, bevel=bevel, segs=3)
    return h

def stepped_plinth(parent, w, d, h1, h2, inset=0.012):
    box(f'{parent.name}.base', (d, w, h1), (0, 0, h1 / 2), M['ebony'], parent, bevel=0.004, segs=3)
    box(f'{parent.name}.base2', (d - 2 * inset, w - 2 * inset, h2), (0, 0, h1 + h2 / 2 - 0.0005), M['ebony'], parent, bevel=0.003, segs=3)
    return h1 + h2 - 0.0005

# ------------------------------------------------------------------ pucks
PUCK_R, PUCK_T = 0.0381, 0.0254

def puck(parent, center, tilt, gold=False, name='puck', face=True, body_mat=None):
    """A regulation puck standing on its edge, face toward +X, leaned back by `tilt`; knurled band."""
    R = Matrix.Rotation(-tilt, 3, 'Y') @ Matrix.Rotation(math.pi / 2, 3, 'Y')  # axis Z -> X, then lean
    segs = 72
    verts, faces = [], []
    # profile along the axis: face edge chamfer, knurled band (alternating radius), chamfer
    prof = [(0, -PUCK_T / 2), (PUCK_R - 0.0015, -PUCK_T / 2), (PUCK_R, -PUCK_T / 2 + 0.0015), (PUCK_R, PUCK_T / 2 - 0.0015), (PUCK_R - 0.0015, PUCK_T / 2), (0, PUCK_T / 2)]
    rings = []
    for r, z in prof:
        if r == 0:
            rings.append([len(verts)]); verts.append((0, 0, z))
        else:
            ring = []
            for i in range(segs):
                a = TAU * i / segs
                rr = r - (0.0006 if (i % 2 and abs(z) < PUCK_T / 2 - 0.001) else 0)
                ring.append(len(verts)); verts.append((rr * math.cos(a), rr * math.sin(a), z))
            rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        if len(a) == 1:
            for i in range(segs): faces.append((a[0], b[i], b[(i + 1) % segs]))
        elif len(b) == 1:
            for i in range(segs): faces.append((a[i], b[0], a[(i + 1) % segs]))
        else:
            for i in range(segs): faces.append((a[i], a[(i + 1) % segs], b[(i + 1) % segs], b[i]))
    verts = [tuple(Vector(center) + R @ Vector(v)) for v in verts]
    obj(f'{parent.name}.{name}', verts, faces, body_mat or M['rubber'], parent, smooth_angle=30)
    if not face:
        return
    # the printed face (+X side), UV 0..1 over the disc
    fr = PUCK_R - 0.002
    fverts, fuvs, ffaces = [tuple(Vector(center) + R @ Vector((0, 0, PUCK_T / 2 + 0.0002)))], [(0.5, 0.5)], []
    for i in range(48):
        a = TAU * i / 48
        fverts.append(tuple(Vector(center) + R @ Vector((fr * math.cos(a), fr * math.sin(a), PUCK_T / 2 + 0.0002))))
        # seen from +X with Z up: local x (after the 90° Y turn) maps to -Z world... keep text upright:
        # local x runs world-down and local y world-right once the face turns to +X: keep the text upright
        fuvs.append((0.5 + 0.5 * math.sin(a), 0.5 - 0.5 * math.cos(a)))
    for i in range(48): ffaces.append((0, 1 + i, 1 + (i + 1) % 48))
    obj(f'{parent.name}.face', fverts, ffaces, M['face'], parent, uvs=fuvs, recalc=False)
    if gold:
        # a gold band round the edge: the historic tiers
        band = lathe(f'{parent.name}.band', [(PUCK_R + 0.0004, -0.004), (PUCK_R + 0.0009, -0.0035), (PUCK_R + 0.0009, 0.0035), (PUCK_R + 0.0004, 0.004)], M['gold'], parent, segs=72)
        band.data.transform(Matrix.Translation(Vector(center)) @ R.to_4x4())

def puck_stand(name, gold=False):
    """Small angled walnut stand, the puck upright in a shallow groove, a brass plate on the sloped front."""
    r = root(name)
    W, D, H = 0.096, 0.07, 0.026  # the case's stands are spaced 0.27 m: plenty of air between
    # the block: a wedge (front lower), bevelled
    bm = bmesh.new()
    pts = [(-D / 2, -W / 2, 0), (D / 2, -W / 2, 0), (D / 2, W / 2, 0), (-D / 2, W / 2, 0),
           (-D / 2, -W / 2, H), (D / 2, -W / 2, H * 0.55), (D / 2, W / 2, H * 0.55), (-D / 2, W / 2, H)]
    vv = [bm.verts.new(p) for p in pts]
    for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
        bm.faces.new([vv[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.0025, segments=3, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new(f'{name}.block'); bm.to_mesh(me); bm.free(); me.materials.append(M['walnut']); finish(me)
    link(bpy.data.objects.new(f'{name}.block', me), r)
    # puck: rests in the back half of the top, leaned back 12°, its lowest edge 4 mm into the groove
    tilt = math.radians(12)
    cz = H + PUCK_R * math.cos(tilt) - 0.004
    puck(r, (-0.012, 0, cz), tilt, gold)
    # plate on the sloped top, in front of the puck, its face square to the slope
    slope = math.atan2(H * 0.45, D)
    px = D / 2 - 0.016
    plate(r, 0.074, 0.012, (px, 0, H * 0.55 + (D / 2 - px) / D * H * 0.45), tilt=math.pi / 2 - slope, thick=0.001)
    return r

def puck_dome(name):
    """The game-7 puck under a glass dome on a round walnut base."""
    r = root(name)
    lathe(f'{name}.base', [(0, 0), (0.075, 0), (0.078, 0.004), (0.078, 0.022), (0.072, 0.03), (0.066, 0.032), (0, 0.032)], M['walnut'], r, segs=64)
    lathe(f'{name}.post', [(0, 0.031), (0.012, 0.031), (0.009, 0.05), (0.006, 0.055), (0, 0.055)], M['brass'], r, segs=32)
    puck(r, (0, 0, 0.055 + PUCK_R - 0.002), math.radians(6), True)
    dome = [(0.064, 0.031)] + [(0.064 * math.cos(a), 0.10 + 0.064 * math.sin(a)) for a in [i * math.pi / 2 / 10 for i in range(11)]]
    dome = [(0.064, 0.031), (0.064, 0.10)] + [(0.064 * math.cos(math.pi / 2 * i / 10), 0.10 + 0.064 * math.sin(math.pi / 2 * i / 10)) for i in range(1, 11)]
    d = lathe(f'{name}.dome', dome, M['glass'], r, segs=40, smooth_angle=80)
    plate(r, 0.06, 0.012, (0.0745, 0, 0.015), thick=0.0008)
    return r

# ------------------------------------------------------------------ trophies
def handles(parent, mat_, z0, z1, r_body0, r_body1, reach, y=0.0, n=2, thick=0.006):
    """Loop handles from the body at z1 out and down to the body at z0 (each end sunk into the body)."""
    for s in ([-1, 1] if n == 2 else [1]):
        pts = []
        for i in range(17):
            t = i / 16
            a = math.pi * t
            rr = (r_body1 * (1 - t) + r_body0 * t) - 0.002 + reach * math.sin(a)
            z = z1 + (z0 - z1) * (0.5 - 0.5 * math.cos(a))
            pts.append((0, s * rr, z))
        tube(f'{parent.name}.handle{s}', pts, thick, mat_, parent, segs=12)

def champion_cup(name):
    """The league's championship cup: a tiered barrel of bands, a collar, a shallow bowl on top."""
    r = root(name)
    top = stepped_plinth(r, 0.26, 0.26, 0.03, 0.02)
    prof = [(0, top), (0.118, top), (0.118, top + 0.006)]
    z = top + 0.006
    for i, (rad, h) in enumerate([(0.114, 0.055), (0.104, 0.05), (0.094, 0.045), (0.084, 0.04)]):
        prof += [(rad + 0.004, z), (rad + 0.004, z + 0.004), (rad, z + 0.006), (rad, z + h - 0.006), (rad + 0.004, z + h - 0.004), (rad + 0.004, z + h)]
        z += h
    prof += [(0.06, z + 0.004), (0.045, z + 0.02), (0.04, z + 0.05), (0.046, z + 0.056), (0.03, z + 0.062), (0.03, z + 0.07)]
    z += 0.07
    prof += [(0.05, z + 0.004), (0.085, z + 0.018), (0.104, z + 0.032), (0.11, z + 0.042), (0.106, z + 0.044), (0.098, z + 0.036), (0, z + 0.03)]
    lathe(f'{name}.body', prof, M['silver'], r, segs=32, smooth_angle=50)
    plate(r, 0.16, 0.026, (0.13, 0, 0.025), thick=0.0015)
    return r

def mvp_trophy(name):
    """MVP: a tall gold urn with two loop handles on a stepped black base."""
    r = root(name)
    top = stepped_plinth(r, 0.15, 0.15, 0.04, 0.03)
    prof = [(0, top), (0.048, top), (0.05, top + 0.004), (0.045, top + 0.012), (0.022, top + 0.03), (0.014, top + 0.06), (0.012, top + 0.09),
            (0.02, top + 0.1), (0.03, top + 0.104), (0.02, top + 0.11), (0.04, top + 0.135), (0.062, top + 0.175), (0.072, top + 0.215),
            (0.074, top + 0.245), (0.079, top + 0.25), (0.079, top + 0.256), (0.07, top + 0.256), (0.066, top + 0.24), (0, top + 0.21)]
    lathe(f'{name}.body', prof, M['gold'], r, segs=52)
    # finial lid
    handles(r, M['gold'], top + 0.15, top + 0.235, 0.058, 0.074, 0.04, thick=0.0055)
    plate(r, 0.11, 0.022, (0.075, 0, 0.02), thick=0.0012)
    return r

def scoring_trophy(name):
    """Scoring title: a fluted silver column carrying a silver puck on a ring."""
    r = root(name)
    top = stepped_plinth(r, 0.14, 0.14, 0.04, 0.025)
    lathe(f'{name}.col', [(0, top), (0.038, top), (0.038, top + 0.012), (0.03, top + 0.018), (0.024, top + 0.03), (0.022, top + 0.2), (0.03, top + 0.212),
                         (0.042, top + 0.218), (0.042, top + 0.226), (0, top + 0.226)], M['silver'], r, segs=24, smooth_angle=20)
    # a cradle ring and the puck standing on it, face front
    lathe(f'{name}.cup', [(0, top + 0.225), (0.03, top + 0.225), (0.034, top + 0.232), (0.026, top + 0.236), (0, top + 0.236)], M['silver'], r, segs=48)
    puck(r, (0, 0, top + 0.232 + PUCK_R - 0.003), 0.0, face=False, body_mat=M['silver_satin'])
    plate(r, 0.1, 0.02, (0.07, 0, 0.02), thick=0.0012)
    return r

def stick_mesh(parent, name, length, material, blade_mat, k=1.0):
    """A stick (shaft + a gently curved blade, sunk 2 cm into the shaft's end) along +Y, blade at +Y,
    the blade's flat face toward +X. `k` scales the cross-section and the blade (statuettes)."""
    sw, st = 0.03 * k, 0.02 * k
    box(f'{parent.name}.{name}', (st, length, sw), (0, 0, 0), material, parent, bevel=0.005 * k, segs=3)
    # blade: a curved slab swept from the heel, overlapping the shaft end by 2 cm
    n = 12
    verts, faces = [], []
    for i in range(n + 1):
        t = i / n
        y = length / 2 - 0.02 * k + t * 0.3 * k
        x = 0.025 * k * t * t
        h = 0.07 * k * (0.75 + 0.25 * math.sin(math.pi * min(1, t * 1.2)))
        z0 = -sw / 2 - 0.005 * k * t
        for dx, dz in [(-0.006 * k, z0), (0.006 * k, z0), (0.006 * k, z0 + h), (-0.006 * k, z0 + h)]:
            verts.append((x + dx, y, dz))
    for i in range(n):
        a, b = i * 4, (i + 1) * 4
        for k in range(4): faces.append((a + k, a + (k + 1) % 4, b + (k + 1) % 4, b + k))
    faces.append((0, 3, 2, 1)); last = n * 4; faces.append((last, last + 1, last + 2, last + 3))
    obj(f'{parent.name}.{name}_blade', verts, faces, blade_mat, parent, smooth_angle=50)

def goals_trophy(name):
    """Top goal scorer: two sticks crossed on a base, a gold puck where they meet."""
    r = root(name)
    top = stepped_plinth(r, 0.16, 0.1, 0.035, 0.02)
    g = bpy.data.objects.new(f'{name}.sticks', None); link(g, r)
    L, lean = 0.26, math.radians(26)
    cz = top + (L / 2) * math.cos(lean) - 0.002  # the butts rest on the base
    for s in (-1, 1):
        sub = bpy.data.objects.new(f'{name}.stick{s}', None); link(sub, g)
        stick_mesh(sub, f'st{s}', L, M['gold_satin'], M['gold_satin'], k=0.36)
        # upright (+Y -> +Z), leaned to either side: an X, blades up and out
        sub.matrix_basis = Matrix.Translation((0, 0, cz)) @ Matrix.Rotation(math.radians(90) + s * lean, 4, 'X')
    puck(r, (0.0128, 0, cz), 0.0, face=False, body_mat=M['gold'])
    plate(r, 0.1, 0.02, (0.05, 0, 0.0175), thick=0.0012)
    return r

def playmaker_trophy(name):
    """Best playmaker: a silver dish on a slender stem."""
    r = root(name)
    top = stepped_plinth(r, 0.14, 0.14, 0.04, 0.02)
    lathe(f'{name}.body', [(0, top), (0.045, top), (0.045, top + 0.008), (0.03, top + 0.016), (0.012, top + 0.04), (0.009, top + 0.15), (0.014, top + 0.16),
                          (0.02, top + 0.164), (0.08, top + 0.19), (0.115, top + 0.2), (0.118, top + 0.205), (0.112, top + 0.205), (0.078, top + 0.196), (0, top + 0.188)],
          M['silver'], r, segs=96)
    plate(r, 0.1, 0.02, (0.07, 0, 0.02), thick=0.0012)
    return r

def defence_trophy(name):
    """Best defenceman: a silver shield on a walnut upright."""
    r = root(name)
    top = plinth(r, 0.16, 0.1, 0.035, M['walnut'])
    box(f'{name}.upright', (0.03, 0.05, 0.08), (-0.01, 0, top + 0.04 - 0.001), M['walnut'], r, bevel=0.003)
    # heraldic shield outline in the YZ plane, extruded along X, bevelled
    bm = bmesh.new()
    w, h = 0.085, 0.2
    zs = top + 0.075
    vf = [bm.verts.new((0.012, y, zs + z)) for y, z in [(-w, h), (w, h), (w, 0.45 * h)] + [(w * math.cos(math.pi * i / 16), 0.45 * h - 0.55 * h * math.sin(math.pi * i / 16)) for i in range(1, 16)] + [(-w, 0.45 * h)]]
    face = bm.faces.new(vf)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.x -= 0.014
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=[e for e in bm.edges], offset=0.003, segments=2, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new(f'{name}.shield'); bm.to_mesh(me); bm.free(); me.materials.append(M['silver']); finish(me, 45)
    link(bpy.data.objects.new(f'{name}.shield', me), r)
    # a raised gold boss on the shield
    lathe(f'{name}.boss', [(0, 0), (0.03, 0), (0.026, 0.006), (0, 0.008)], M['gold'], r, segs=48).data.transform(
        Matrix.Translation((0.0115, 0, zs + 0.11)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    plate(r, 0.11, 0.02, (0.05, 0, 0.0175), thick=0.0012)
    return r

def goalie_trophy(name):
    """Best goaltender: a goalie mask in silver on a column."""
    r = root(name)
    top = stepped_plinth(r, 0.14, 0.14, 0.04, 0.02)
    lathe(f'{name}.col', [(0, top), (0.03, top), (0.026, top + 0.01), (0.016, top + 0.02), (0.014, top + 0.09), (0.02, top + 0.1), (0, top + 0.1)], M['silver'], r, segs=32)
    mask(r, (0.0, 0, top + 0.1 - 0.004), 0.7, M['silver'], M['gold'])
    plate(r, 0.1, 0.02, (0.07, 0, 0.02), thick=0.0012)
    return r

def mask(parent, base, s, shell_mat, cage_mat):
    """A goalie mask (front +X): an egg-shaped shell, open at the back, with a welded cage over the eyes."""
    # shell: half ellipsoid facing +X (x >= 0), semi-axes ax (depth), ay (width), az (height)
    ax, ay, az = 0.062 * s, 0.078 * s, 0.13 * s

    def P(u, v, k=1.0):
        x = ax * math.cos(v) * math.cos(u)
        y = ay * math.cos(v) * math.sin(u)
        z = az * math.sin(v)
        # a jaw, not an egg: the lower half narrows toward the chin
        if z < 0: y *= 1 - 0.38 * (-z / az)
        return (base[0] + k * x - 0.02 * s, base[1] + k * y, base[2] + az + k * z)

    def grid(name, u0, u1, v0, v1, nu, nv, k, material):
        verts, faces = [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                verts.append(P(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv, k))
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                faces.append((a, a + 1, a + nu + 2, a + nu + 1))
        return obj(name, verts, faces, material, parent, smooth_angle=70)
    o = grid(f'{parent.name}.mask', -math.pi / 2, math.pi / 2, -math.pi / 2, math.pi / 2, 24, 18, 1.0, shell_mat)
    # the dark eye opening behind the cage, following the shell (that is what reads as a goalie mask)
    ve = math.asin(-0.05)  # the cage's centre height on the shell
    grid(f'{parent.name}.eyes', -0.62, 0.62, ve - 0.3, ve + 0.42, 10, 6, 1.012, M['mask_eyes'])
    # cage: vertical bars and two horizontals following the face, 8 mm proud, welded to the shell edge
    cz = base[2] + az * 0.95
    for k in (-2, -1, 0, 1, 2):
        yy = k * 0.018 * s
        pts = []
        for t in range(9):
            zz = cz + (-0.055 + 0.11 * t / 8) * s
            xr = ax * math.sqrt(max(0.0, 1 - (yy / ay) ** 2 - ((zz - base[2] - az) / az) ** 2))
            pts.append((base[0] + xr - 0.02 * s + 0.008 * s, base[1] + yy, zz))
        tube(f'{parent.name}.bar{k}', pts, 0.0022 * s / 0.7, cage_mat, parent, segs=8)
    for zz in (cz - 0.03 * s, cz + 0.012 * s):
        pts = []
        for t in range(11):
            yy = (-0.045 + 0.09 * t / 10) * s
            xr = ax * math.sqrt(max(0.0, 1 - (yy / ay) ** 2 - ((zz - base[2] - az) / az) ** 2))
            pts.append((base[0] + xr - 0.02 * s + 0.0085 * s, base[1] + yy, zz))
        tube(f'{parent.name}.hbar{int(zz * 1000)}', pts, 0.0022 * s / 0.7, cage_mat, parent, segs=8)
    return o

def rookie_trophy(name, scale=1.0):
    """Rookie of the year: a slim silver cup on a tall stem (smaller than the MVP's)."""
    r = root(name)
    top = stepped_plinth(r, 0.12 * scale, 0.12 * scale, 0.035 * scale, 0.02 * scale)
    s = scale
    lathe(f'{name}.body', [(0, top), (0.036 * s, top), (0.036 * s, top + 0.006 * s), (0.02 * s, top + 0.02 * s), (0.008 * s, top + 0.05 * s), (0.007 * s, top + 0.12 * s),
                          (0.014 * s, top + 0.13 * s), (0.03 * s, top + 0.15 * s), (0.048 * s, top + 0.2 * s), (0.052 * s, top + 0.24 * s), (0.056 * s, top + 0.245 * s),
                          (0.05 * s, top + 0.245 * s), (0, top + 0.21 * s)], M['silver'], r, segs=64)
    plate(r, 0.085 * s, 0.018 * s, (0.06 * s, 0, 0.0175 * s), thick=0.001)
    return r

def shield_award(name):
    """Best regular-season record: a walnut shield on a foot, a silver medallion and a band of plates."""
    r = root(name)
    top = plinth(r, 0.2, 0.12, 0.03, M['ebony'])
    bm = bmesh.new()
    w, h = 0.14, 0.34
    zs = top - 0.004
    pts = [(-w, h), (w, h), (w, 0.42 * h)] + [(w * math.cos(math.pi * i / 18), 0.42 * h - 0.58 * h * math.sin(math.pi * i / 18)) for i in range(1, 18)] + [(-w, 0.42 * h)]
    # shift so the tip sits on the base
    tip = min(p[1] for p in pts)
    vf = [bm.verts.new((0.012, y, zs + z - tip)) for y, z in pts]
    face = bm.faces.new(vf)
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.x -= 0.024
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.005, segments=3, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new(f'{name}.board'); bm.to_mesh(me); bm.free(); me.materials.append(M['walnut']); finish(me, 45)
    sh = link(bpy.data.objects.new(f'{name}.board', me), r)
    sh.matrix_basis = Matrix.Translation((0, 0, top - 0.002)) @ Matrix.Rotation(math.radians(-8), 4, 'Y') @ Matrix.Translation((0, 0, -(top - 0.002)))
    # a support strut behind (so it does not lean on air)
    box(f'{name}.strut', (0.05, 0.02, 0.16), (-0.035, 0, top + 0.07), M['walnut_dark'], r, rot=Matrix.Rotation(math.radians(-30), 3, 'Y'))
    # medallion: raised silver disc with a rim and a star, proud of the board front
    med = lathe(f'{name}.medal', [(0, 0), (0.07, 0), (0.07, 0.006), (0.064, 0.008), (0.06, 0.006), (0, 0.006)], M['silver'], r, segs=72)
    med.data.transform(Matrix.Translation((0.0125, 0, top + h * 0.62 - tip * 0)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    med.matrix_basis = sh.matrix_basis
    plate(r, 0.15, 0.025, (0.06, 0, 0.0155), thick=0.0012)
    return r

# ------------------------------------------------------------------ the stick in a shadow box
def stick_case(name):
    """A signed team stick in a walnut shadow box (leans on the niche back): felt back, two brass brackets."""
    r = root(name)
    L, H, D = 1.6, 0.3, 0.075
    t = 0.022
    # origin at the bottom BACK edge centre (the slot sits 6 cm off the niche back); the box stands on
    # the shelf leaned back 4° about that edge, its front at +X
    g = bpy.data.objects.new(f'{name}.box', None); link(g, r)
    for nm, sz, c in [('top', (D, L, t), (D / 2, 0, H - t / 2)), ('bot', (D, L, t), (D / 2, 0, t / 2)),
                      ('l', (D, t, H - 2 * t), (D / 2, -L / 2 + t / 2, H / 2)), ('r', (D, t, H - 2 * t), (D / 2, L / 2 - t / 2, H / 2))]:
        box(f'{name}.frame_{nm}', sz, c, M['walnut'], g, bevel=0.003)
    box(f'{name}.back', (0.006, L - 2 * t + 0.002, H - 2 * t + 0.002), (0.003, 0, H / 2), M['felt_black'], g)
    for y in (-0.42, 0.42):
        tube(f'{name}.bracket{int(y * 100)}', [(0.004, y, H / 2 - 0.036), (0.034, y, H / 2 - 0.036), (0.05, y, H / 2 - 0.02)], 0.004, M['brass'], g, segs=10)
    st = bpy.data.objects.new(f'{name}.stickroot', None); link(st, g)
    stick_mesh(st, 'stick', 1.12, M['stick_shaft'], M['tape'])
    st.matrix_basis = Matrix.Translation((0.03, -0.12, H / 2 - 0.01))
    plate(g, 0.26, 0.016, (D, 0, t * 0.5), thick=0.0012)
    for o in g.children:
        if o.name.endswith('.plate'): o.name = f'{name}.plate'
    box(f'{name}.glass', (0.003, L - 2 * t, H - 2 * t), (D - 0.004, 0, H / 2), M['glass'], g)
    g.matrix_basis = Matrix.Rotation(math.radians(-4), 4, 'Y')
    return r

# ------------------------------------------------------------------ small things
def ring_box(name):
    r = root(name)
    box(f'{name}.box', (0.06, 0.06, 0.034), (0, 0, 0.017), M['velvet'], r, bevel=0.006, segs=4)
    # the lid, open: built closed on top of the box, then swung back 100° about the hinge (back-top edge)
    lid = box(f'{name}.lid', (0.06, 0.06, 0.016), (0, 0, 0.034 + 0.008), M['velvet'], r, bevel=0.006, segs=4)
    hinge = Vector((-0.027, 0, 0.037))  # inside the bevel: the lid's rounded edge stays on the box's
    lid.data.transform(Matrix.Translation(hinge) @ Matrix.Rotation(math.radians(-100), 4, 'Y') @ Matrix.Translation(-hinge))
    box(f'{name}.cushion', (0.044, 0.044, 0.006), (0, 0, 0.0345), M['felt_black'], r, bevel=0.003)
    ring = lathe(f'{name}.ring', [(0.011, -0.004), (0.0135, -0.0045), (0.015, 0), (0.0135, 0.0045), (0.011, 0.004), (0.011, -0.004)], M['gold'], r, segs=48, smooth_angle=80)
    ring.data.transform(Matrix.Translation((0.004, 0, 0.051)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    lathe(f'{name}.stone', [(0, 0.0), (0.006, 0.003), (0.004, 0.006), (0, 0.006)], M['silver'], r, segs=8, smooth_angle=10).data.transform(Matrix.Translation((0.004, 0, 0.0645)))
    return r

def vintage_phone(name):
    r = root(name)
    lathe(f'{name}.body', [(0, 0), (0.09, 0), (0.092, 0.006), (0.085, 0.04), (0.06, 0.07), (0.035, 0.08), (0, 0.08)], M['phone_black'], r, segs=48)
    dial = lathe(f'{name}.dial', [(0, 0), (0.038, 0), (0.038, 0.004), (0.03, 0.006), (0, 0.006)], M['nickel'], r, segs=40)
    dial.data.transform(Matrix.Translation((0.055, 0, 0.045)) @ Matrix.Rotation(math.radians(55), 4, 'Y'))
    for s in (-1, 1):
        box(f'{name}.cradle{s}', (0.03, 0.014, 0.03), (-0.005, s * 0.055, 0.085), M['phone_black'], r, bevel=0.004)
    hs = []
    for i in range(13):
        t = i / 12
        hs.append((-0.005, -0.095 + 0.19 * t, 0.112 - 0.02 * math.sin(math.pi * t)))
    tube(f'{name}.handset', hs, 0.014, M['phone_black'], r, segs=14)
    for s in (-1, 1):
        lathe(f'{name}.cup{s}', [(0, 0), (0.026, 0), (0.028, 0.02), (0, 0.024)], M['phone_black'], r, segs=32).data.transform(Matrix.Translation((-0.005, s * 0.095, 0.118)) @ Matrix.Rotation(math.radians(180), 4, 'X'))
    return r

def nameplates(name):
    r = root(name)
    box(f'{name}.block', (0.07, 0.3, 0.035), (0, 0, 0.0175), M['walnut'], r, bevel=0.004, segs=3)
    plate(r, 0.26, 0.022, (0.035, 0, 0.0175), thick=0.0012)
    return r

# ------------------------------------------------------------------ the puck case bay
def case_bay(name, W=1.075, H=0.583, D=0.4):
    """One bay of the puck case, filling a niche of the trophy wall (origin: front-bottom centre).
    A felt back, a felt floor, a felt-topped walnut riser for the back row, a slim bronze frame
    and a glass front, and a warm LED strip behind the top rail."""
    r = root(name)
    box(f'{name}.floor', (D - 0.01, W - 0.004, 0.012), (-D / 2 - 0.003, 0, 0.006), M['felt'], r)
    box(f'{name}.back', (0.012, W - 0.004, H - 0.004), (-D + 0.012, 0, H / 2), M['felt'], r)
    # riser for the back row: walnut front, felt top
    rz, rd = 0.25, 0.19
    box(f'{name}.riser', (rd, W - 0.006, rz), (-D + 0.018 + rd / 2, 0, 0.012 + rz / 2 - 0.0005), M['walnut'], r, bevel=0.003)
    box(f'{name}.riser_top', (rd - 0.006, W - 0.012, 0.004), (-D + 0.018 + rd / 2, 0, 0.012 + rz + 0.0015), M['felt'], r)
    # a low step for the front row
    box(f'{name}.step', (0.15, W - 0.006, 0.06), (-0.192 + 0.075 + 0.002, 0, 0.012 + 0.03 - 0.0005), M['walnut'], r, bevel=0.003)
    box(f'{name}.step_top', (0.144, W - 0.012, 0.004), (-0.192 + 0.075 + 0.002, 0, 0.012 + 0.06 + 0.0015), M['felt'], r)
    # bronze frame + glass front, 6 mm inside the niche opening
    f = 0.014
    for nm, sz, c in [('top', (0.02, W, f), (-0.012, 0, H - f / 2)), ('bot', (0.02, W, f), (-0.012, 0, f / 2)),
                      ('l', (0.02, f, H - 2 * f), (-0.012, -W / 2 + f / 2, H / 2)), ('r', (0.02, f, H - 2 * f), (-0.012, W / 2 - f / 2, H / 2))]:
        box(f'{name}.frame_{nm}', sz, c, M['bronze'], r, bevel=0.002)
    box(f'{name}.glass', (0.004, W - 2 * f + 0.002, H - 2 * f + 0.002), (-0.012, 0, H / 2), M['glass'], r)
    # a small brass knob, right side
    lathe(f'{name}.knob', [(0, 0), (0.006, 0), (0.007, 0.006), (0.004, 0.012), (0, 0.012)], M['brass'], r, segs=24).data.transform(
        Matrix.Translation((-0.002, W / 2 - f / 2, H / 2)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    # LED strip tucked behind the top rail, lighting the pucks from above
    box(f'{name}.led', (0.008, W - 0.06, 0.004), (-0.026, 0, H - f - 0.002), M['led'], r)
    return r

# ------------------------------------------------------------------ build all
puck_stand('puck_stand')
puck_stand('puck_stand_gold', gold=True)
puck_dome('puck_dome')
champion_cup('cup')
mvp_trophy('trophy_mvp')
scoring_trophy('trophy_scoring')
goals_trophy('trophy_goals')
playmaker_trophy('trophy_playmaker')
defence_trophy('trophy_defence')
goalie_trophy('trophy_goalie')
rookie_trophy('trophy_rookie')
rookie_trophy('mini_trophy', 0.78)
shield_award('shield')
stick_case('stick_case')
ring_box('ring_box')
vintage_phone('phone')
nameplates('nameplates')
m_root = root('mask')
box('mask.base', (0.1, 0.1, 0.03), (0, 0, 0.015), M['ebony'], m_root, bevel=0.004, segs=3)
lathe('mask.post', [(0, 0.029), (0.014, 0.029), (0.01, 0.05), (0.008, 0.07), (0, 0.07)], M['ebony'], m_root, segs=24)
mask(m_root, (0, 0, 0.066), 1.0, M['mask_paint'], M['silver_satin'])
plate(m_root, 0.08, 0.016, (0.05, 0, 0.015), thick=0.001)
case_bay('case_bay')

# lay them out in a row for inspection in the .blend (the exporter keeps each root's own transform;
# the viewer reads roots by name and resets their position)
for i, rt in enumerate(ROOTS):
    rt.location = (0, i * 0.4, 0)

# per-item audit: tri counts, parts below the base, loose parts
report = []
dg = bpy.context.evaluated_depsgraph_get()
for rt in ROOTS:
    tris, minz = 0, 1e9
    for o in rt.children_recursive:
        if o.type != 'MESH': continue
        me = o.data
        tris += sum(len(p.vertices) - 2 for p in me.polygons)
        mw = o.matrix_world
        for v in me.vertices:
            minz = min(minz, (mw @ v.co).z)
    # loose parts: every mesh must touch (bounding boxes within 1 mm) another mesh of the same item
    boxes = []
    for o in rt.children_recursive:
        if o.type != 'MESH': continue
        ws = [o.matrix_world @ v.co for v in o.data.vertices]
        boxes.append((o.name, Vector((min(p.x for p in ws), min(p.y for p in ws), min(p.z for p in ws))), Vector((max(p.x for p in ws), max(p.y for p in ws), max(p.z for p in ws)))))
    loose = []
    for n, lo, hi in boxes:
        touch = any(n2 != n and all(lo[i] <= hi2[i] + 0.001 and lo2[i] <= hi[i] + 0.001 for i in range(3)) for n2, lo2, hi2 in boxes)
        if not touch and len(boxes) > 1: loose.append(n)
    report.append(f'{rt.name:18s} tris {tris:6d}  lowest point {minz * 1000:+.1f} mm  parts {len(boxes):3d}  loose {", ".join(loose) or "none"}')
print('\n'.join(report))
with open(f'{OUT}/office_items_report.txt', 'w') as fh: fh.write('\n'.join(report))
for rt in ROOTS: rt.location = (0, 0, 0)

bpy.ops.wm.save_as_mainfile(filepath=f'{OUT}/office_items.blend')
bpy.ops.export_scene.gltf(filepath=f'{OUT}/office_items.glb', export_format='GLB', export_yup=True, export_apply=True,
                          export_vertex_color='NONE', export_materials='EXPORT')
print('exported', f'{OUT}/office_items.glb', os.path.getsize(f'{OUT}/office_items.glb'))
