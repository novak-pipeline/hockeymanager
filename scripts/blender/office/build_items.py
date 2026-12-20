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
    'mask_accent': mat('item_mask_accent', (0.75, 0.45, 0.05), 0.3, coat=0.7),
    'cage_chrome': mat('item_cage_chrome', (0.85, 0.86, 0.88), 0.18, 1.0),
    'leather_navy': mat('item_leather_navy', (0.010, 0.016, 0.042), 0.55, coat=0.2),
    'cage': mat('item_cage', (0.03, 0.03, 0.035), 0.3, 0.9),
    'stick_shaft': mat('item_stick_shaft', (0.016, 0.017, 0.02), 0.32, coat=0.5),
    'tape': mat('item_tape_white', (0.5, 0.5, 0.49), 0.92),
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
    """A 1950s desk rotary phone: a rounded body lofted from a broad base to a sloped dial face, a
    ten-hole dial with a nickel finger stop, two cradle horns, a curved handset resting in them, and a
    coiled cord to the side. Front (the dial) toward +X."""
    r = root(name)
    secs = []
    for i in range(9):
        t = i / 8
        z = 0.095 * t
        depth = 0.22 - 0.09 * t ** 1.4      # the front slopes back as it rises
        width = 0.2 - 0.04 * t ** 2
        xo = -0.045 * t ** 1.4
        rad = 0.03 + 0.02 * t
        secs.append([(xo + px, py, z) for px, py in rrect(depth, width, r=rad, k=4)])
    rings = [[Vector(p) for p in sec] for sec in secs]
    loft(f'{name}.body', rings, M['phone_black'], r, caps=(True, True), smooth_angle=55)
    # the dial on the sloped front: a dark disc with ten finger holes round a cream label, a nickel stop
    slope = math.radians(38)
    dc = Vector((0.052, 0, 0.058))
    R = Matrix.Translation(dc) @ Matrix.Rotation(math.radians(90) - slope, 4, 'Y')
    disc = lathe(f'{name}.dial', [(0, 0), (0.042, 0), (0.042, 0.006), (0.038, 0.008), (0, 0.008)], M['nickel'], r, segs=48); disc.data.transform(R)
    lab = lathe(f'{name}.label', [(0, 0.008), (0.014, 0.008), (0.014, 0.0095), (0, 0.0095)], M['paper'], r, segs=32); lab.data.transform(R)
    for k in range(10):
        a = math.radians(60 + k * 25)
        hole = lathe(f'{name}.hole{k}', [(0, 0.0081), (0.0055, 0.0081), (0.0055, 0.0088), (0, 0.0088)], M['phone_black'], r, segs=16)
        hole.data.transform(R @ Matrix.Translation((0.028 * math.cos(a), 0.028 * math.sin(a), 0)))
    tube(f'{name}.stop', [tuple(R @ Vector((0.03, -0.03, 0.009))), tuple(R @ Vector((0.042, -0.042, 0.012)))], 0.002, M['nickel'], r, segs=8)
    # cradle horns on the top
    for sgn in (-1, 1):
        tube(f'{name}.horn{sgn}', [(-0.04, sgn * 0.06, 0.092), (-0.04, sgn * 0.066, 0.118), (-0.04, sgn * 0.072, 0.126)], 0.009, M['phone_black'], r, segs=12)
    # the handset: a gently bowed grip with a bulb at each end (ear and mouth), lying in the horns
    hz = 0.13
    grip = [(-0.04, -0.1 + 0.2 * i / 12, hz + 0.012 * math.sin(math.pi * i / 12)) for i in range(13)]
    tube(f'{name}.handset', grip, 0.012, M['phone_black'], r, segs=14)
    for sgn in (-1, 1):
        cup = lathe(f'{name}.cup{sgn}', [(0, 0), (0.024, 0), (0.027, 0.016), (0.02, 0.026), (0, 0.028)], M['phone_black'], r, segs=32)
        cup.data.transform(Matrix.Translation((-0.04, sgn * 0.102, hz + 0.004)) @ Matrix.Rotation(math.radians(180), 4, 'X'))
    # a coiled cord from the mouthpiece end down to the body's side
    coil = []
    for i in range(121):
        t = i / 120
        c = Vector((-0.02 - 0.03 * t, -0.11 - 0.02 * math.sin(math.pi * t), 0.11 - 0.1 * t))
        coil.append(tuple(c + Vector((0.006 * math.cos(t * 60), 0.006 * math.sin(t * 60), 0))))
    tube(f'{name}.cord', coil, 0.0022, M['phone_black'], r, segs=6)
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
    box(f'{name}.riser', (rd, W - 0.006, rz), (-D + 0.018 + rd / 2, 0, 0.012 + rz / 2 - 0.0005), M['leather_navy'], r, bevel=0.003)
    box(f'{name}.riser_top', (rd - 0.006, W - 0.012, 0.004), (-D + 0.018 + rd / 2, 0, 0.012 + rz + 0.0015), M['felt'], r)
    # a low step for the front row
    box(f'{name}.step', (0.15, W - 0.006, 0.06), (-0.192 + 0.075 + 0.002, 0, 0.012 + 0.03 - 0.0005), M['leather_navy'], r, bevel=0.003)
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

# ------------------------------------------------------------------ round 2 (docs/OFFICE-10X-PLAN.md §11): loft-built models
def loft(name, rings, material, parent, caps=(True, True), uv=False, smooth_angle=50):
    """Skin a list of rings (each the same count of points) into a tube; optional end caps.
    With `uv`, each ring repeats its first point so u runs 0..1 around and v 0..1 along."""
    n = len(rings[0])
    m = len(rings)
    verts, faces, uvs = [], [], []
    ring_n = n + 1 if uv else n
    for j, ring in enumerate(rings):
        pts = list(ring) + ([ring[0]] if uv else [])
        for i, p in enumerate(pts):
            verts.append(tuple(p))
            uvs.append((i / n, j / (m - 1)))
    for j in range(m - 1):
        for i in range(n):
            a = j * ring_n + i
            b = j * ring_n + (i + 1) % ring_n if not uv else j * ring_n + i + 1
            faces.append((a, b, b + ring_n, a + ring_n))
    for cap, j, flip in ((caps[0], 0, True), (caps[1], m - 1, False)):
        if not cap: continue
        c = sum((Vector(p) for p in rings[j]), Vector()) / n
        ci = len(verts); verts.append(tuple(c)); uvs.append((0.5, j / (m - 1)))
        for i in range(n):
            a, b = j * ring_n + i, j * ring_n + (i + 1) % n
            faces.append((ci, b, a) if flip else (ci, a, b))
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if uv:
        uvl = me.uv_layers.new(name='UVMap')
        for poly in me.polygons:
            for li in poly.loop_indices:
                uvl.data[li].uv = uvs[me.loops[li].vertex_index]
    me.materials.append(material)
    bm = bmesh.new(); bm.from_mesh(me)
    if not uv: bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-7)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.smooth = True
    lim = math.radians(smooth_angle)
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.link_faces[0].normal.angle(e.link_faces[1].normal, 0) > lim: e.smooth = False
    bm.to_mesh(me); bm.free()
    return link(bpy.data.objects.new(name, me), parent)

def rrect(tx, hz, r=None, k=3):
    """Rounded-rectangle cross-section (x half = tx/2, up half = hz/2), starting at the back (-x) centre."""
    r = min(tx, hz) * 0.45 if r is None else r
    hx, hz2 = tx / 2 - r, hz / 2 - r
    pts = []
    for cx, cz, a0 in ((-hx, -hz2, math.pi), (hx, -hz2, 1.5 * math.pi), (hx, hz2, 0.0), (-hx, hz2, 0.5 * math.pi)):
        for i in range(k + 1):
            a = a0 + (math.pi / 2) * i / k
            pts.append((cx + r * math.cos(a), cz + r * math.sin(a)))
    # rotate the list so it starts at the back centre (-x, 0)
    i0 = min(range(len(pts)), key=lambda i: (pts[i][0] + 1) ** 2 + pts[i][1] ** 2 * 50)
    return pts[i0:] + pts[:i0]

def stick_path(L=1.15, bend_r=0.1, lie=math.radians(45), blade=0.30, step=0.02):
    """Samples along a stick lying along +Y (butt at y=0) whose blade turns down by `lie`:
    (centre, tangent, up, s, phase) with phase 'shaft' | 'bend' | 'blade' (blade s from the heel)."""
    out = []
    n = int(L / step)
    for i in range(n + 1):
        out.append((Vector((0, i * L / n, 0)), Vector((0, 1, 0)), Vector((0, 0, 1)), i * L / n, 'shaft'))
    c = Vector((0, L, -bend_r))
    nb = 8
    for i in range(1, nb + 1):
        a = lie * i / nb
        p = c + Vector((0, bend_r * math.sin(a), bend_r * math.cos(a)))
        t = Vector((0, math.cos(a), -math.sin(a)))
        out.append((p, t, Vector((0, -t.z, t.y)), a, 'bend'))
    p0, t = out[-1][0], out[-1][1]
    nbl = 24
    for i in range(1, nbl + 1):
        sb = blade * i / nbl
        out.append((p0 + t * sb, t, Vector((0, -t.z, t.y)), sb, 'blade'))
    return out

def stick_model(parent, name, L=1.15, k=1.0, shaft_mat=None, tape_mat=None, knob_mat=None, curve=0.025):
    """A real stick: rounded-rect shaft tapering at the hosel, a smooth bend into the blade (bottom edge
    continuous), a curved blade with a rounded toe, tape on the blade and a ridged knob at the butt.
    Lies along +Y (butt at y = 0), blade turning down toward +Y, its face toward +X."""
    blade_len = 0.30
    path = stick_path(L=L, blade=blade_len)
    sh_tx, sh_hz = 0.021, 0.030
    he_tx, he_hz = 0.018, 0.026
    bl_tx, bl_hz = 0.009, 0.072
    rings = []
    bottom = -sh_hz / 2
    for (c, t, u, s, ph) in path:
        if ph == 'shaft':
            f = max(0.0, (s - (L - 0.22)) / 0.22)
            tx, hz = sh_tx + (he_tx - sh_tx) * f, sh_hz + (he_hz - sh_hz) * f
            xo = 0.0
        elif ph == 'bend':
            f = s / math.radians(45)
            tx, hz = he_tx + (bl_tx - he_tx) * f, he_hz + (bl_hz - he_hz) * f
            xo = 0.0
        else:
            f = s / blade_len
            tx = bl_tx + (0.006 - bl_tx) * f
            hz = bl_hz + 0.008 * math.sin(math.pi * min(1.0, f * 1.4))
            # the rounded toe
            toe0 = blade_len - 0.05
            if s > toe0: hz = max(0.01, hz * math.sqrt(max(0.0, 1 - ((s - toe0) / 0.052) ** 2)))
            xo = curve * f * f
        # bottom-aligned: the shaft's bottom edge runs on into the blade's
        off = (bottom + hz / 2) if ph != 'shaft' else (-(sh_hz - hz) / 2 if ph == 'shaft' else 0)
        sec = rrect(tx * k, hz * k)
        ring = [(c + Vector((xo + px, 0, 0)) + u * (off + pz)) * 1.0 for px, pz in sec]
        rings.append([Vector((p.x, p.y * 1.0, p.z)) * k if False else p for p in ring])
    sh = loft(f'{parent.name}.{name}', rings, shaft_mat or M['stick_shaft'], parent, uv=True, smooth_angle=60)
    for v in sh.data.vertices: v.co *= 1.0
    # blade tape (heel to near the toe) with ridges every 12 mm
    tape = []
    for (c, t, u, s, ph) in path:
        # tape over the middle of the blade only: the heel and the toe stay bare carbon (reads as a taped blade)
        if ph != 'blade' or s < 0.07 or s > blade_len - 0.07: continue
        f = s / blade_len
        tx = bl_tx + (0.006 - bl_tx) * f + 0.0018 + (0.0006 if int(s / 0.012) % 2 else 0)
        hz = bl_hz + 0.008 * math.sin(math.pi * min(1.0, f * 1.4)) + 0.0018
        xo = curve * f * f
        tape.append([c + Vector((xo + px, 0, 0)) + u * (bottom + (hz - 0.0018) / 2 + pz) for px, pz in rrect(tx, hz)])
    loft(f'{parent.name}.{name}_tape', tape, tape_mat or M['tape'], parent, smooth_angle=40)
    # knob: ridged tape over the butt and a fat end knob
    kn = []
    for i in range(25):
        y = -0.012 + 0.152 * i / 24
        grow = 0.0035 + (0.0007 if i % 2 else 0) + (0.004 if y < 0.012 else 0)
        kn.append([Vector((px, y, pz)) for px, pz in rrect(sh_tx + grow, sh_hz + grow)])
    loft(f'{parent.name}.{name}_knob', kn, knob_mat or M['tape'], parent, smooth_angle=40)
    return sh

def stick_board(name):
    """The signed stick on a walnut board: a navy felt panel, two brass hooks, a brass plaque.
    Origin at the board's bottom BACK edge (the slot sits 6 cm off the niche back); leans back 6°."""
    r = root(name)
    W, H, T = 1.62, 0.42, 0.024
    g = bpy.data.objects.new(f'{name}.board', None); link(g, r)
    box(f'{name}.back', (T, W, H), (T / 2, 0, H / 2), M['walnut'], g, bevel=0.006, segs=3)
    box(f'{name}.panel', (0.004, W - 0.07, H - 0.07), (T + 0.0015, 0, H / 2), M['felt'], g)
    # a brass bead round the panel
    yy, zz = (W - 0.07) / 2, (H - 0.07) / 2
    tube(f'{name}.bead', [(T + 0.002, -yy, H / 2 - zz), (T + 0.002, yy, H / 2 - zz), (T + 0.002, yy, H / 2 + zz), (T + 0.002, -yy, H / 2 + zz), (T + 0.002, -yy, H / 2 - zz)], 0.0022, M['brass'], g, segs=8)
    # the stick: shaft 1.15 m, butt at the left (-y), blade right and down; resting on the hooks
    st = bpy.data.objects.new(f'{name}.stickroot', None); link(st, g)
    stick_model(st, 'stick', L=1.15)
    zc = 0.3
    st.matrix_basis = Matrix.Translation((T + 0.004 + 0.0105 + 0.006, -0.84, zc))
    for y in (-0.5, 0.12):
        yw = y + 0.84  # in stick coords
        hook_top = zc - 0.015
        tube(f'{name}.hook{int(y * 100)}', [(T + 0.001, y, hook_top - 0.02), (T + 0.036, y, hook_top - 0.02), (T + 0.04, y, hook_top + 0.004)], 0.0035, M['brass'], g, segs=10)
        lathe(f'{name}.hookbase{int(y * 100)}', [(0, 0), (0.008, 0), (0.007, 0.004), (0, 0.004)], M['brass'], g, segs=16).data.transform(
            Matrix.Translation((T + 0.0015, y, hook_top - 0.02)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    plate(g, 0.3, 0.046, (T + 0.0035, -0.28, 0.075), thick=0.0015)
    for o in g.children:
        if o.name.endswith('.plate'): o.name = f'{name}.plate'
    g.matrix_basis = Matrix.Rotation(math.radians(-6), 4, 'Y')
    return r

def emblem(parent, name, center, radius, face_mat, rim_mat, depth=0.006):
    """A medallion facing +X: a rim ring and a flat face named '<parent>.emblem' (UV 0..1 across the
    disc) that the viewer engraves (crossed sticks and a puck, the title, the season)."""
    rim = lathe(f'{parent.name}.{name}_rim', [(radius * 0.86, 0), (radius, 0), (radius, depth * 0.7), (radius * 0.96, depth), (radius * 0.88, depth), (radius * 0.86, depth * 0.6)],
                rim_mat, parent, segs=64, smooth_angle=35)
    rim.data.transform(Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    back = lathe(f'{parent.name}.{name}_back', [(0, 0), (radius * 0.87, 0), (radius * 0.87, depth * 0.6), (0, depth * 0.6)], rim_mat, parent, segs=64)
    back.data.transform(Matrix.Translation(Vector(center)) @ Matrix.Rotation(math.radians(90), 4, 'Y'))
    n = 48
    rr = radius * 0.865
    verts = [tuple(Vector(center) + Vector((depth * 0.6 + 0.0003, 0, 0)))]
    uvs = [(0.5, 0.5)]
    for i in range(n):
        a = TAU * i / n
        verts.append(tuple(Vector(center) + Vector((depth * 0.6 + 0.0003, rr * math.cos(a), rr * math.sin(a)))))
        uvs.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
    faces = [(0, 1 + i, 1 + (i + 1) % n) for i in range(n)]
    return obj(f'{parent.name}.emblem', verts, faces, face_mat, parent, uvs=uvs, recalc=False)

def shield_outline(w, h, n=18):
    return [(-w, h), (w, h), (w, 0.42 * h)] + [(w * math.cos(math.pi * i / n), 0.42 * h - 0.58 * h * math.sin(math.pi * i / n)) for i in range(1, n)] + [(-w, 0.42 * h)]

def extruded(name, pts2, x0, depth, z_lift, material, parent, bevel=0.004):
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new((x0, y, z + z_lift)) for y, z in pts2])
    ext = bmesh.ops.extrude_face_region(bm, geom=[face])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.x -= depth
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=3, affect='EDGES', profile=0.5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(material); finish(me, 45)
    return link(bpy.data.objects.new(name, me), parent)

def shield_award(name):
    """Best regular-season record: a walnut shield with a navy leather inset in a brass bead, a silver
    medallion engraved with crossed sticks, and the engraved plate under it."""
    r = root(name)
    top = plinth(r, 0.24, 0.13, 0.03, M['ebony'])
    w, h = 0.15, 0.36
    outer = shield_outline(w, h)
    tip = min(p[1] for p in outer)
    g = bpy.data.objects.new(f'{name}.face', None); link(g, r)
    lift = top - 0.004 - tip
    extruded(f'{name}.board', outer, 0.012, 0.026, lift, M['walnut'], g, bevel=0.006)
    inner = [(y * 0.84, (z - 0.42 * h) * 0.86 + 0.42 * h) for y, z in outer]
    extruded(f'{name}.inset', inner, 0.016, 0.005, lift, M['leather_navy'], g, bevel=0.002)
    bead = [(0.0165, y, z + lift) for y, z in [(y * 0.875, (z - 0.42 * h) * 0.9 + 0.42 * h) for y, z in outer]]
    tube(f'{name}.bead', bead + [bead[0]], 0.0022, M['brass'], g, segs=8)
    emblem(g, 'medal', (0.016, 0, lift + h * 0.66), 0.068, M['silver'], M['silver'])
    plate(g, 0.17, 0.034, (0.0165, 0, lift + h * 0.2), thick=0.0015)
    for o in g.children:
        if o.name.endswith('.plate'): o.name = f'{name}.plate'
    g.matrix_basis = Matrix.Translation((0, 0, top - 0.002)) @ Matrix.Rotation(math.radians(-8), 4, 'Y') @ Matrix.Translation((0, 0, -(top - 0.002)))
    box(f'{name}.strut', (0.05, 0.02, 0.17), (-0.04, 0, top + 0.075), M['walnut_dark'], r, rot=Matrix.Rotation(math.radians(-30), 3, 'Y'))
    return r

def defence_trophy(name):
    """Best defenceman: a polished silver shield on a walnut upright, a gold medallion engraved with
    crossed sticks, the plate on the base."""
    r = root(name)
    top = stepped_plinth(r, 0.18, 0.11, 0.035, 0.02)
    box(f'{name}.upright', (0.03, 0.05, 0.08), (-0.01, 0, top + 0.04 - 0.001), M['walnut'], r, bevel=0.003)
    w, h = 0.1, 0.24
    outer = shield_outline(w, h, 16)
    zs = top + 0.07
    extruded(f'{name}.shield', outer, 0.012, 0.012, zs - min(p[1] for p in outer) * 0.0 + 0.055, M['silver'], r, bevel=0.003)
    # a raised border line just inside the edge
    inner = [(0.0122, y * 0.88, (z - 0.42 * h) * 0.9 + 0.42 * h + zs + 0.055) for y, z in outer]
    tube(f'{name}.border', inner + [inner[0]], 0.0016, M['gold'], r, segs=6)
    emblem(r, 'medal', (0.012, 0, zs + 0.055 + h * 0.5), 0.045, M['gold'], M['gold'])
    plate(r, 0.13, 0.024, (0.055 + 0.0005, 0, 0.0175), thick=0.0012)
    return r

def mask2(parent, base, s=1.0, paint=None, accent=None, cage=None):
    """A modern goalie mask (front +X): a contoured shell (domed crown, full cheeks, a jutting chin),
    a dark eye opening under a cat-eye cage of chrome bars, a club-colour stripe over the crown.
    `base` = the point under the chin."""
    paint = paint or M['mask_paint']; accent = accent or M['mask_accent']; cage = cage or M['cage_chrome']
    ax, ay, az = 0.085 * s, 0.1 * s, 0.15 * s
    cx, cy, cz = base[0] - 0.035 * s, base[1], base[2] + az

    def P(u, v, k=1.0):
        # A helmet, not an egg: superellipse sections (near-vertical sides from the crown down past the
        # cheeks), a jaw that narrows only in its last third into a rounded, jutting chin.
        cu, su, cv, sv = math.cos(u), math.sin(u), math.cos(v), math.sin(v)
        acv = abs(cv) ** 0.5
        x = ax * abs(cv) ** 0.65 * (abs(cu) ** 0.6 if cu >= 0 else -abs(cu) ** 0.6)
        y = ay * acv * su
        z = az * (abs(sv) ** 0.9) * (1 if sv >= 0 else -1)
        if sv < 0:
            t = -sv
            y *= 1 - 0.38 * max(0.0, (t - 0.35) / 0.65) ** 1.3   # the jaw narrows low down
            x += 0.28 * ax * t ** 2 * max(0.0, cu) ** 2           # the chin juts
        return Vector((cx + k * x, cy + k * y, cz + k * z))

    def grid(name, u0, u1, v0, v1, nu, nv, k, material):
        verts, faces = [], []
        for j in range(nv + 1):
            for i in range(nu + 1):
                verts.append(tuple(P(u0 + (u1 - u0) * i / nu, v0 + (v1 - v0) * j / nv, k)))
        for j in range(nv):
            for i in range(nu):
                a = j * (nu + 1) + i
                faces.append((a, a + 1, a + nu + 2, a + nu + 1))
        return obj(name, verts, faces, material, parent, smooth_angle=70)
    U = 1.85  # the shell wraps past the ears
    grid(f'{parent.name}.mask', -U, U, -math.pi / 2, math.pi / 2, 30, 22, 1.0, paint)
    grid(f'{parent.name}.stripe', -0.16, 0.16, 0.2, math.pi / 2 - 0.02, 4, 12, 1.006, accent)
    # the eye opening: dark, following the shell, wide like a cat's eye
    v0, v1 = math.asin(-0.33), math.asin(0.3)
    grid(f'{parent.name}.eyes', -0.95, 0.95, v0, v1, 12, 6, 1.008, M['mask_eyes'])
    rad = 0.0026 * s
    off = 1.0 + 0.012 * s / ax  # bars stand ~12 mm proud of the shell
    # the cage's outline (a loop round the opening) and its bars
    loop = [P(-0.98 + 1.96 * i / 20, v1 + 0.02, off) for i in range(21)] + [P(0.98, v1 - (v1 - v0) * i / 6, off) for i in range(1, 7)] + \
           [P(0.98 - 1.96 * i / 20, v0 - 0.03, off) for i in range(1, 21)] + [P(-0.98, v0 + (v1 - v0) * i / 6, off) for i in range(1, 7)]
    tube(f'{parent.name}.cage_rim', [tuple(p) for p in loop], rad * 1.2, cage, parent, segs=8)
    # cat-eye bars: they fan out over the brow and gather toward the mouth
    for k_, u in enumerate((-0.56, -0.2, 0.2, 0.56)):
        tube(f'{parent.name}.cbar{k_}', [tuple(P(u * (0.72 + 0.28 * i / 8), v0 - 0.03 + (v1 - v0 + 0.05) * i / 8, off)) for i in range(9)], rad, cage, parent, segs=8)
    for k_, v in enumerate((v0 + (v1 - v0) * 0.35, v0 + (v1 - v0) * 0.7)):
        tube(f'{parent.name}.hbar{k_}', [tuple(P(-0.98 + 1.96 * i / 14, v, off * 1.004)) for i in range(15)], rad, cage, parent, segs=8)
    # posts where the cage is screwed to the shell (so it is visibly held, not floating)
    for u, v in ((-0.98, v1), (0.98, v1), (-0.98, v0), (0.98, v0)):
        a, b = P(u, v, 1.0), P(u, v, off)
        tube(f'{parent.name}.post{int(u * 10)}{int(v * 10)}', [tuple(a), tuple(b)], rad * 1.6, cage, parent, segs=8)
    return P

def goalie_mask_award(name, plinth_mat, brass_collar=True):
    """A goalie mask in the club's colours on a plinth, the plate on the plinth's front."""
    r = root(name)
    top = stepped_plinth(r, 0.2, 0.16, 0.04, 0.02) if plinth_mat is None else plinth(r, 0.2, 0.16, 0.045, plinth_mat)
    neck = lathe(f'{name}.neck', [(0, top - 0.001), (0.03, top - 0.001), (0.026, top + 0.01), (0.018, top + 0.02), (0.016, top + 0.05), (0, top + 0.05)],
                 M['brass'] if brass_collar else M['ebony'], r, segs=32)
    mask2(r, (0.035, 0, top + 0.045), 1.0)
    plate(r, 0.15, 0.028, (0.08, 0, (top - 0.02) / 2 + 0.005 if plinth_mat is None else top / 2), thick=0.0012)
    return r

# ------------------------------------------------------------------ round 4: CC-BY Sketchfab pieces (prep_sketchfab.py)
SKF = f'{LAB}/assets/sketchfab_clean'

def import_clean(name, parent, keep=None, z0=0.0, scale=1.0, x=0.0):
    """Bring a prepared Sketchfab model (base at z = 0, front +X) under `parent`, standing on z0."""
    path = f'{SKF}/{name}.glb'
    if not os.path.exists(path): return None
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    others = [o for o in new if o.type != 'MESH']
    for o in meshes:  # bake parents' transforms in before anything is removed
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    for o in others: bpy.data.objects.remove(o)
    for o in list(meshes):
        if keep and not keep(o):
            bpy.data.objects.remove(o); meshes.remove(o)
    bpy.context.view_layer.update()
    ws = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    lo = Vector([min(p[i] for p in ws) for i in range(3)]); hi = Vector([max(p[i] for p in ws) for i in range(3)])
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    T = Matrix.Translation((x, 0, z0)) @ Matrix.Scale(scale, 4) @ Matrix.Translation(-c)
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None
        o.data.transform(T @ mw); o.matrix_world = Matrix()
        o.name = f'{parent.name}.{o.name}'
        o.parent = parent
    return meshes, (hi - lo) * scale

def scanned_mask_award(name, plinth_mat=None):
    """The goalie award / the challenge mask: a modelled goalie mask (CC BY, Sketchfab) painted in the
    club's colours by the viewer, on a plinth with a short neck and the engraved plate."""
    r = root(name)
    top = stepped_plinth(r, 0.2, 0.16, 0.04, 0.02) if plinth_mat is None else plinth(r, 0.2, 0.16, 0.045, plinth_mat)
    lathe(f'{name}.neck', [(0, top - 0.001), (0.03, top - 0.001), (0.026, top + 0.01), (0.018, top + 0.02), (0.016, top + 0.05), (0, top + 0.05)],
          M['brass'] if plinth_mat is None else M['ebony'], r, segs=32)
    got = import_clean('goalie_mask', r, z0=top + 0.035, scale=1.0)
    if got is None:
        r.name = name + '_unused'
        return goalie_mask_award(name, plinth_mat, brass_collar=plinth_mat is None)
    plate(r, 0.15, 0.028, (0.08, 0, (top - 0.02) / 2 + 0.005 if plinth_mat is None else top / 2), thick=0.0012)
    return r

def scanned_trophy(name, src, keep=None, scale=1.0, plinth_h=None):
    """A modelled trophy (CC BY, Sketchfab) on our plinth with our engraved plate."""
    r = root(name)
    top = stepped_plinth(r, 0.15, 0.15, 0.035, 0.02) if plinth_h is None else 0.0
    got = import_clean(src, r, keep=keep, z0=top - 0.001, scale=scale)
    if got is None:
        r.name = name + '_unused'
        return None
    _, size = got
    if plinth_h is None:
        plate(r, 0.1, 0.02, (0.075, 0, 0.0175), thick=0.0012)
    else:
        # the trophy's own wooden base: our plate on its front face
        plate(r, min(0.12, size.y * 0.5), 0.026, (size.x / 2 + 0.0005, 0, plinth_h), thick=0.0012)
    return r

# ------------------------------------------------------------------ build all
puck_stand('puck_stand')
puck_stand('puck_stand_gold', gold=True)
puck_dome('puck_dome')
champion_cup('cup')
if scanned_trophy('trophy_mvp', 'golden_trophy', plinth_h=0.045) is None: mvp_trophy('trophy_mvp')
scoring_trophy('trophy_scoring')
goals_trophy('trophy_goals')
playmaker_trophy('trophy_playmaker')
defence_trophy('trophy_defence')
scanned_mask_award('trophy_goalie', None)
if scanned_trophy('trophy_rookie', 'trophy_goblets', keep=lambda o: any(s.material and 'Clean_Silver' in s.material.name for s in o.material_slots), scale=1.25) is None: rookie_trophy('trophy_rookie')
if scanned_trophy('mini_trophy', 'trophy_goblets', keep=lambda o: any(s.material and 'Worn_Silver' in s.material.name for s in o.material_slots), scale=1.0) is None: rookie_trophy('mini_trophy', 0.78)
shield_award('shield')
stick_board('stick_case')
ring_box('ring_box')
vintage_phone('phone')
nameplates('nameplates')
scanned_mask_award('mask', M['ebony'])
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
