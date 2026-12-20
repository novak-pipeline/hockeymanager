"""Render the crowd impostor atlas, fully headless (Blender 5.1+, Cycles CPU).

  blender -b --factory-startup --disable-autoexec -P build_crowd.py -- [--samples 48] [--px-per-ft 28]

The fans are modelled here (no third-party art): skin-modifier mannequins built from a joint list,
one per (variant x pose), each drawn in three views (front, side, back). Everything sits in one
orthographic frame, one figure per atlas cell, so the whole atlas is ONE render per pass:

  mask   emission: shirt -> R, skin -> G, hair / headwear -> B, trousers + shoes -> black; A = coverage
  shade  white clay under a soft key + sky: the light, the folds, eyes (straight to grey)
  trim   emission: jersey stripes -> white, everything else black (occluding)

pack_atlas.py merges shade + trim into crowd_shade.png. The renderer tints each fan per instance
(shirt / skin / hair / trousers / jersey trim colours) and picks pose + view per frame, so one draw
call covers the whole bowl. Output: $ARENA_LAB/gen/crowd_{mask,shade_raw,trim}.png + crowd_layout.json.
"""
import json, math, os, sys, time
import bpy

T0 = time.time()
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: type(d)(argv[argv.index(k) + 1]) if k in argv else d
SAMPLES = opt('--samples', 48)
PX_PER_FT = opt('--px-per-ft', 28)
LAB = os.environ.get('ARENA_LAB', 'K:/arena-lab').replace('\\', '/')
GEN = f'{LAB}/gen'
os.makedirs(GEN, exist_ok=True)

# ── atlas geometry (ft). The impostor quad's anchor (the floor under the fan) sits ANCHOR_V up the cell.
CELL_W, CELL_H, ANCHOR_V = 3.4, 8.0, 0.8
ELEV_DEG = 20.0  # the views are drawn from 20 degrees above (the broadcast gantry sees the stands from above)
VIEWS = ['front', 'side', 'back']  # side = the fan faces screen-right
POSES = ['sit', 'clap', 'cheer', 'fist', 'dismay', 'lean']

# variant: sex, build (0 slim .. 1 stocky), top (tee | hoodie | coat | jersey), hair (short | long | pony | cap | beanie | bald)
VARIANTS = [
    ('m', 0.8, 'jersey', 'cap'),
    ('m', 0.5, 'hoodie', 'short'),
    ('f', 0.4, 'jersey', 'long'),
    ('m', 0.2, 'tee', 'short'),
    ('f', 0.2, 'coat', 'pony'),
    ('m', 0.5, 'jersey', 'bald'),
    ('f', 0.5, 'hoodie', 'beanie'),
    ('m', 1.0, 'coat', 'short'),
    ('f', 0.2, 'jersey', 'pony'),
    ('m', 0.5, 'tee', 'cap'),
    ('m', 0.3, 'jersey', 'beanie'),
    ('f', 0.5, 'tee', 'long'),
]


# ── poses: joint positions, figure-local (Z up, the fan faces -Y, floor z = 0) ──────────────────
def pose_joints(pose, sex, build):
    sw = (0.74 if sex == 'm' else 0.64) + 0.08 * build  # half shoulder width
    hw = (0.36 if sex == 'm' else 0.42) + 0.05 * build  # half hip width
    J = {}
    seated = pose in ('sit', 'clap', 'lean')
    if seated:
        J['pelvis'] = (0, 0.35, 1.7)
        J['chest'] = (0, 0.42, 2.85)
        J['neck'] = (0, 0.38, 3.4)
        J['head'] = (0, 0.32, 3.85)
        for s in (-1, 1):
            J[f'hip{s}'] = (s * hw, 0.3, 1.65)
            J[f'knee{s}'] = (s * (hw + 0.04), -1.05, 1.68)
            J[f'ankle{s}'] = (s * (hw + 0.02), -1.15, 0.28)
            J[f'toe{s}'] = (s * (hw + 0.02), -1.5, 0.1)
            J[f'shoulder{s}'] = (s * sw, 0.42, 3.2)
        if pose == 'sit':
            for s in (-1, 1):
                J[f'elbow{s}'] = (s * (sw + 0.12), 0.2, 2.3)
                J[f'wrist{s}'] = (s * (hw + 0.05), -0.5, 1.95)
        elif pose == 'clap':
            for s in (-1, 1):
                J[f'elbow{s}'] = (s * (sw + 0.08), -0.15, 2.55)
                J[f'wrist{s}'] = (s * 0.13, -0.8, 2.95)
        else:  # lean: elbows on knees, hands at the chin
            J['chest'] = (0, -0.05, 2.75)
            J['neck'] = (0, -0.28, 3.22)
            J['head'] = (0, -0.42, 3.62)
            for s in (-1, 1):
                J[f'shoulder{s}'] = (s * sw * 0.97, -0.05, 3.05)
                J[f'elbow{s}'] = (s * (hw + 0.02), -0.95, 1.95)
                J[f'wrist{s}'] = (s * 0.16, -0.95, 3.1)
    else:
        J['pelvis'] = (0, 0.02, 3.1)
        J['chest'] = (0, 0.04, 4.3)
        J['neck'] = (0, 0.0, 4.88)
        J['head'] = (0, -0.03, 5.33)
        for s in (-1, 1):
            J[f'hip{s}'] = (s * hw, 0.02, 3.05)
            J[f'knee{s}'] = (s * (hw + 0.02), -0.08, 1.62)
            J[f'ankle{s}'] = (s * (hw + 0.02), 0.02, 0.28)
            J[f'toe{s}'] = (s * (hw + 0.02), -0.36, 0.1)
            J[f'shoulder{s}'] = (s * sw, 0.03, 4.65)
        if pose == 'cheer':
            for s in (-1, 1):
                J[f'elbow{s}'] = (s * (sw + 0.32), -0.1, 5.55)
                J[f'wrist{s}'] = (s * (sw + 0.22), -0.18, 6.55)
        elif pose == 'fist':
            J['elbow1'] = (sw + 0.25, -0.1, 5.55)
            J['wrist1'] = (sw + 0.05, -0.25, 6.55)
            J['elbow-1'] = (-(sw + 0.12), 0.0, 3.7)
            J['wrist-1'] = (-(sw - 0.05), -0.45, 3.45)
        else:  # dismay: both hands on top of the head
            for s in (-1, 1):
                J[f'elbow{s}'] = (s * (sw + 0.55), -0.08, 5.2)
                J[f'wrist{s}'] = (s * 0.32, -0.08, 5.72)
    return {k: Vector(v) for k, v in J.items()}


# ── materials: one per region; each pass rewires their node trees ─────────────────────────────
REGIONS = ['shirt', 'skin', 'hair', 'pants', 'trim', 'eye']
MASK = {'shirt': (1, 0, 0), 'skin': (0, 1, 0), 'hair': (0, 0, 1), 'pants': (0, 0, 0), 'trim': (1, 0, 0), 'eye': (0, 1, 0)}
TRIM = {r: ((1, 1, 1) if r == 'trim' else (0, 0, 0)) for r in REGIONS}
CLAY = {'shirt': 0.78, 'skin': 0.8, 'hair': 0.62, 'pants': 0.7, 'trim': 0.78, 'eye': 0.06}
mats = {}


def make_mats():
    for r in REGIONS:
        m = bpy.data.materials.new(f'crowd_{r}')
        m.use_nodes = True
        mats[r] = m


def wire(pass_name):
    for r, m in mats.items():
        nt = m.node_tree
        for n in list(nt.nodes):
            nt.nodes.remove(n)
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        if pass_name == 'shade':
            sh = nt.nodes.new('ShaderNodeBsdfDiffuse')
            v = CLAY[r]
            sh.inputs['Color'].default_value = (v, v, v, 1)
            nt.links.new(sh.outputs[0], out.inputs['Surface'])
        else:
            c = (MASK if pass_name == 'mask' else TRIM)[r]
            em = nt.nodes.new('ShaderNodeEmission')
            em.inputs['Color'].default_value = (*c, 1)
            em.inputs['Strength'].default_value = 1.0
            nt.links.new(em.outputs[0], out.inputs['Surface'])


# ── geometry accumulators: every figure goes into a handful of meshes (one per region and kind),
# built through the data API — thousands of bpy.ops calls would make the scene build O(n^2).
import bmesh
from mathutils import Matrix

SKIN = {r: {'v': [], 'e': [], 'r': [], 'root': []} for r in REGIONS}
SOLID = {r: {'v': [], 'f': []} for r in REGIONS}
_fig = Matrix.Identity(4)
# skin + subsurf shrinks the hull to ~3/4 of the given radius: authored radii are body radii
SKIN_GAIN = 1.35


def _template(make):
    bm = bmesh.new()
    make(bm)
    out = ([v.co.copy() for v in bm.verts], [[v.index for v in f.verts] for f in bm.faces])
    bm.free()
    return out


# unit primitives, transformed per use (bmesh.ops on one growing mesh is O(n) per call)
SPHERE = _template(lambda bm: bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0))
CYL = _template(lambda bm: bmesh.ops.create_cone(bm, cap_ends=True, segments=14, radius1=1.0, radius2=1.0, depth=1.0))


def _emit(tpl, m, region):
    s = SOLID[region]
    o = len(s['v'])
    s['v'] += [m @ v for v in tpl[0]]
    s['f'] += [[i + o for i in f] for f in tpl[1]]


def skin_graph(verts, edges, radii, region):
    g = SKIN[region]
    o = len(g['v'])
    g['v'] += [_fig @ v for v in verts]
    g['e'] += [(a + o, b + o) for a, b in edges]
    g['r'] += [r if isinstance(r, tuple) else (r, r) for r in radii]
    g['root'].append(o)


def ellipsoid(center, size, region, rot=None):
    m = _fig @ Matrix.Translation(center) @ (rot or Matrix.Identity(4)) @ Matrix.Diagonal((*size, 1))
    _emit(SPHERE, m, region)


def ring(a, b, t0, t1, radius, region, squash=1.0):
    """A stripe band around the limb segment a->b between fractions t0..t1 (jersey trim)."""
    d = b - a
    c = a + d * ((t0 + t1) / 2)
    L = max(0.02, d.length * (t1 - t0))
    q = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    m = _fig @ Matrix.Translation(c) @ q @ Matrix.Diagonal((radius, radius * squash, L, 1))
    _emit(CYL, m, region)


def build_fan(sex, build, top, hair, pose, origin, yaw):
    global _fig
    _fig = Matrix.Translation(origin) @ Matrix.Rotation(yaw, 4, 'Z')
    J = pose_joints(pose, sex, build)
    bulk = {'tee': 0.0, 'jersey': 0.05, 'hoodie': 0.08, 'coat': 0.13}[top] + 0.06 * build
    fem = sex == 'f'
    # torso + arms (shirt): pelvis - chest - neck base, shoulders - elbows - wrists
    long_sleeve = top != 'tee'
    v = [J['pelvis'], J['chest'], J['neck'].lerp(J['chest'], 0.35)]
    rad = [(0.5 + bulk + (0.04 if fem else 0), 0.36 + bulk), (0.56 + bulk - (0.06 if fem else 0), 0.36 + bulk), (0.3 + bulk * 0.5, 0.24 + bulk * 0.5)]
    e = [(0, 1), (1, 2)]
    for s in (-1, 1):
        i0 = len(v)
        v += [J[f'shoulder{s}'], J[f'elbow{s}']]
        rad += [0.2 + bulk * 0.6, 0.15 + bulk * 0.5]
        e += [(1, i0), (i0, i0 + 1)]
        if long_sleeve:
            v.append(J[f'wrist{s}'].lerp(J[f'elbow{s}'], 0.02))
            rad.append(0.12 + bulk * 0.4)
            e.append((i0 + 1, i0 + 2))
    skin_graph(v, e, rad, 'shirt')
    # forearms (skin) on a tee; hands always
    for s in (-1, 1):
        el, wr = J[f'elbow{s}'], J[f'wrist{s}']
        if not long_sleeve:
            skin_graph([el, wr], [(0, 1)], [0.12, 0.1], 'skin')
        ellipsoid(wr + (wr - el).normalized() * 0.03, (0.14, 0.14, 0.17), 'skin')
    # legs (trousers) + shoes
    v = [J['pelvis']]
    rad = [(0.36 + 0.05 * build, 0.3)]
    e = []
    for s in (-1, 1):
        i0 = len(v)
        a = J[f'ankle{s}']
        v += [J[f'hip{s}'], J[f'knee{s}'], a, Vector((a.x, a.y, 0.12))]
        rad += [0.27 + 0.05 * build, 0.19 + 0.03 * build, 0.14, 0.13]
        e += [(0, i0), (i0, i0 + 1), (i0 + 1, i0 + 2), (i0 + 2, i0 + 3)]
    skin_graph(v, e, rad, 'pants')
    for s in (-1, 1):
        sh_c = J[f'ankle{s}'].lerp(J[f'toe{s}'], 0.4)
        ellipsoid(Vector((sh_c.x, sh_c.y, 0.15)), (0.17, 0.32, 0.15), 'pants')
    # neck + head + eyes
    head = J['head']
    skin_graph([J['neck'].lerp(J['chest'], 0.2), head], [(0, 1)], [0.13, 0.12], 'skin')
    hr = 0.34 if fem else 0.36
    ellipsoid(head, (hr * 0.86, hr * 0.92, hr * 1.08), 'skin')
    fwd = Vector((0, -1, -0.15)).normalized() if pose == 'lean' else Vector((0, -1, 0))
    for s in (-1, 1):
        ellipsoid(head + fwd * (hr * 0.82) + Vector((s * 0.12, 0, 0.06)), (0.05, 0.03, 0.05), 'eye')
    # hair / headwear
    top_c = head + Vector((0, 0.04, hr * 0.32))
    if hair == 'short':
        ellipsoid(head + Vector((0, 0.06, 0.1)), (hr * 0.92, hr * 0.96, hr * 0.98), 'hair')
    elif hair == 'long':
        ellipsoid(head + Vector((0, 0.07, 0.08)), (hr * 0.97, hr * 1.0, hr * 1.02), 'hair')
        ellipsoid(head + Vector((0, 0.18, -0.42)), (hr * 0.95, hr * 0.5, hr * 1.25), 'hair')
    elif hair == 'pony':
        ellipsoid(head + Vector((0, 0.06, 0.1)), (hr * 0.94, hr * 0.97, hr * 0.98), 'hair')
        ellipsoid(head + Vector((0, 0.42, -0.05)), (0.11, 0.13, 0.32), 'hair')
    elif hair == 'cap':
        ellipsoid(top_c, (hr * 0.98, hr * 1.0, hr * 0.62), 'hair')
        ellipsoid(head + fwd * (hr * 0.85) + Vector((0, 0, hr * 0.38)), (hr * 0.62, hr * 0.5, 0.035), 'hair')
    elif hair == 'beanie':
        ellipsoid(top_c + Vector((0, 0, 0.05)), (hr * 1.0, hr * 1.02, hr * 0.78), 'hair')
    # (bald: no hair; the head shows)
    if top == 'jersey':  # stripes near each cuff and a hem band
        for s in (-1, 1):
            ring(J[f'elbow{s}'], J[f'wrist{s}'], 0.45, 0.68, 0.17 + bulk * 0.5, 'trim')
        ring(J['pelvis'], J['chest'], 0.16, 0.3, 0.57 + bulk, 'trim', squash=0.72)
    if top == 'hoodie':  # a hood bunched behind the neck
        ellipsoid(J['neck'] + Vector((0, 0.3, -0.05)), (0.36, 0.2, 0.22), 'shirt')


# ── the owner's own man (optional): build/owner-assets/civilian.blend ─────────────────────────
# When the owner's athletes were imported (npm run import:owner-assets leaves the street-clothes
# body, scripts/blender/owner_civilian.py), the fans are THAT man: posed on his own skeleton, his
# face, hands and sweater folds, in the players' style (owner, 2026-12: fans are real modelled
# people in the same style as the players). Hats, long hair and hoods stay simple shapes on top.
# The atlas never enters git either way. --mannequin keeps the modelled mannequins.
REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
CIV_BLEND = opt('--figure', os.path.join(REPO, 'build', 'owner-assets', 'civilian.blend'))
CIV_KMAP = os.path.join(REPO, 'src', 'render3d', 'assets', 'owner', 'skater_clothes_k.png')
CIV_SCALE = 0.93  # he is drawn off his skates
CIV_TAGS = ['shirt', 'trim', 'cuff', 'cufftrim', 'pants', 'skin', 'eye', 'hair']
CIV = None


def load_civilian():
    if '--mannequin' in argv or not (os.path.exists(CIV_BLEND) and os.path.exists(CIV_KMAP)):
        return None
    import numpy as np
    with bpy.data.libraries.load(CIV_BLEND) as (src, dst):
        dst.objects = list(src.objects)
    arm = next(o for o in dst.objects if o and o.type == 'ARMATURE')
    ob = next(o for o in dst.objects if o and o.type == 'MESH')
    for o in (arm, ob):
        bpy.context.scene.collection.objects.link(o)
    arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.rotation_mode = 'QUATERNION'
        pb.matrix_basis = Matrix.Identity(4)
    img = bpy.data.images.load(CIV_KMAP)
    img.colorspace_settings.name = 'Non-Color'
    iw, ih = img.size
    px = np.empty(iw * ih * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    cls = np.rint(px.reshape(ih, iw, 4)[:, :, 0] * 255 / 40).astype(int)
    rep = os.path.join(os.path.dirname(CIV_BLEND), 'report-civilian.json')
    skin_uv = Vector(json.load(open(rep, encoding='utf-8'))['skinUv']) if os.path.exists(rep) else None
    me = ob.data
    vg = {g.index: g.name for g in ob.vertex_groups}
    dom = [vg[max(v.groups, key=lambda g: g.weight).group] if v.groups else '' for v in me.vertices]
    uv = me.uv_layers.active.data
    tag_i = {t: i for i, t in enumerate(CIV_TAGS)}
    tags = []
    for poly in me.polygons:
        us = [uv[li].uv for li in poly.loop_indices]
        u = sum(x[0] for x in us) / len(us)
        v = sum(x[1] for x in us) / len(us)
        fore = any(dom[i].startswith('forearm') for i in poly.vertices)
        if poly.material_index == 2:
            t = 'hair'
        elif poly.material_index == 1:
            if skin_uv is not None and all((Vector(x) - skin_uv).length < 1e-4 for x in us):
                t = 'skin'  # hands
            elif u >= 0.5 and v >= 0.5:
                t = 'skin'  # head
            elif u < 0.5 and v < 0.5:
                t = 'eye'
            else:
                t = 'pants'  # boots
        else:
            c = cls[min(ih - 1, max(0, int(v * ih))), min(iw - 1, max(0, int(u * iw)))]
            leg = any(dom[i].startswith(('thigh', 'shin', 'foot')) for i in poly.vertices)
            if c in (4, 5) or (leg and c in (2, 3)):  # (the sock stripes are trousers here)
                t = 'pants'
            elif c in (2, 3):
                t = 'cufftrim' if fore else 'trim'
            else:
                t = 'cuff' if fore else 'shirt'
        tags.append(tag_i[t])
    me.materials.clear()
    for t in CIV_TAGS:
        me.materials.append(bpy.data.materials.new('civ_' + t))
    me.polygons.foreach_set('material_index', tags)
    # a card is ~95 px wide: a quarter of his triangles is plenty
    dec = ob.modifiers.new('dec', 'DECIMATE')
    dec.ratio = 0.3
    ob.modifiers.move(len(ob.modifiers) - 1, 0)
    rest = {b.name: b.head_local.copy() for b in arm.data.bones}
    return {'arm': arm, 'ob': ob, 'rest': rest}


CIV_AIMS = [  # bone, rest child, J from, J to
    ('spine', 'chest', 'pelvis', 'chest'), ('chest', 'neck', 'pelvis', 'chest'), ('neck', 'head', 'neck', 'head'), ('head', None, 'neck', 'head'),
    ('upperarm_L', 'forearm_L', 'shoulder1', 'elbow1'), ('forearm_L', 'hand_L', 'elbow1', 'wrist1'),
    ('upperarm_R', 'forearm_R', 'shoulder-1', 'elbow-1'), ('forearm_R', 'hand_R', 'elbow-1', 'wrist-1'),
    ('thigh_L', 'shin_L', 'hip1', 'knee1'), ('shin_L', 'foot_L', 'knee1', 'ankle1'),
    ('thigh_R', 'shin_R', 'hip-1', 'knee-1'), ('shin_R', 'foot_R', 'knee-1', 'ankle-1'),
]


def build_fan_civ(sex, build, top, hair, pose, origin, yaw):
    arm, ob, rest = CIV['arm'], CIV['ob'], CIV['rest']
    J = pose_joints(pose, sex, build)
    fem = sex == 'f'
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()
    neck_dir = (rest['head'] - rest['neck']).normalized()
    for bone, child, a, b in CIV_AIMS:
        pb = arm.pose.bones[bone]
        d0 = (rest[child] - rest[bone]).normalized() if child else neck_dir
        d1 = (J[b] - J[a]).normalized()
        q = d0.rotation_difference(d1)
        rest_rot = arm.data.bones[bone].matrix_local.to_quaternion()
        pb.matrix = Matrix.Translation(pb.head) @ (q @ rest_rot).to_matrix().to_4x4()
        bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    mw = ev.matrix_world
    # his build: a touch wider for the stocky, narrower shoulders for the women
    sx = CIV_SCALE * (0.94 + 0.14 * build) * (0.9 if fem else 1.0)
    sz = CIV_SCALE * (0.95 if fem else 1.0)
    S = Matrix.Diagonal((sx, sx * 1.02, sz, 1))
    co = [S @ (mw @ v.co) for v in me.vertices]
    nrm = [(mw.to_3x3() @ v.normal).normalized() for v in me.vertices]
    bulk = {'tee': 0.0, 'jersey': 0.015, 'hoodie': 0.05, 'coat': 0.09}[top]
    region = {'shirt': 'shirt', 'trim': 'trim' if top == 'jersey' else 'shirt', 'cuff': 'skin' if top == 'tee' else 'shirt',
              'cufftrim': 'skin' if top == 'tee' else ('trim' if top == 'jersey' else 'shirt'), 'pants': 'pants', 'skin': 'skin', 'eye': 'eye', 'hair': 'hair'}
    shirt_v = set()
    head_v = []
    for poly in me.polygons:
        t = CIV_TAGS[poly.material_index]
        if t in ('shirt', 'trim') or (t in ('cuff', 'cufftrim') and top != 'tee'):
            shirt_v.update(poly.vertices)
        if t == 'hair':
            head_v.extend(poly.vertices)
    if bulk:
        for i in shirt_v:
            co[i] = co[i] + nrm[i] * bulk
    zmin = min(c.z for c in co)
    place = Matrix.Translation(origin) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Translation(Vector((0, J['pelvis'].y, -zmin)))
    co = [place @ c for c in co]
    drop_hair = hair == 'bald'
    remap = {r: {} for r in REGIONS}
    for poly in me.polygons:
        t = CIV_TAGS[poly.material_index]
        if t == 'hair' and drop_hair:
            continue
        r = region[t]
        s, m = SOLID[r], remap[r]
        f = []
        for i in poly.vertices:
            j = m.get(i)
            if j is None:
                j = m[i] = len(s['v'])
                s['v'].append(co[i])
            f.append(j)
        s['f'].append(f)
    # headwear / long hair / a hood: simple shapes about his posed head
    global _fig
    _fig = Matrix.Identity(4)
    if head_v:
        hs = [co[i] for i in set(head_v)]
        hc = sum(hs, Vector()) / len(hs)
        hr = max((h - hc).length for h in hs) * 0.98
        up = (place.to_3x3() @ (J['head'] - J['neck'])).normalized()
        fwd = (place.to_3x3() @ (Vector((0, -1, -0.15)) if pose == 'lean' else Vector((0, -1, 0)))).normalized()
        rot = Vector((0, 0, 1)).rotation_difference(up).to_matrix().to_4x4() @ Matrix.Rotation(yaw, 4, 'Z')
        if hair == 'long':
            ellipsoid(hc - up * (hr * 0.75) - fwd * (hr * 0.5), (hr * 0.95, hr * 0.55, hr * 1.25), 'hair', rot)
        elif hair == 'pony':
            ellipsoid(hc - fwd * (hr * 1.05) - up * (hr * 0.45), (0.1, 0.12, 0.3), 'hair', rot)
        elif hair == 'cap':
            ellipsoid(hc + up * (hr * 0.12), (hr * 1.04, hr * 1.06, hr * 0.8), 'hair', rot)
            ellipsoid(hc + fwd * (hr * 1.1) - up * (hr * 0.02), (hr * 0.62, hr * 0.55, 0.035), 'hair', rot)
        elif hair == 'beanie':
            ellipsoid(hc + up * (hr * 0.22), (hr * 1.06, hr * 1.08, hr * 0.95), 'hair', rot)
        if top == 'hoodie':
            ellipsoid(hc - up * (hr * 1.35) - fwd * (hr * 0.75), (0.36, 0.2, 0.22), 'shirt', rot)
    ev.to_mesh_clear()


def flush_geometry():
    for r in REGIONS:
        g = SKIN[r]
        if g['v']:
            me = bpy.data.meshes.new(f'skin_{r}')
            me.from_pydata([tuple(v) for v in g['v']], g['e'], [])
            ob = bpy.data.objects.new(f'skin_{r}', me)
            bpy.context.scene.collection.objects.link(ob)
            sk = ob.modifiers.new('skin', 'SKIN')
            sk.use_smooth_shade = True
            sk.branch_smoothing = 0.6
            data = me.skin_vertices[0].data
            for i, rr in enumerate(g['r']):
                data[i].radius = (rr[0] * SKIN_GAIN, rr[1] * SKIN_GAIN)
                data[i].use_root = False
            for i in g['root']:
                data[i].use_root = True
            sub = ob.modifiers.new('sub', 'SUBSURF')
            sub.levels = sub.render_levels = 1
            me.materials.append(mats[r])
        s = SOLID[r]
        if s['v']:
            me = bpy.data.meshes.new(f'solid_{r}')
            me.from_pydata([tuple(v) for v in s['v']], [], s['f'])
            me.shade_smooth()
            ob = bpy.data.objects.new(f'solid_{r}', me)
            bpy.context.scene.collection.objects.link(ob)
            me.materials.append(mats[r])


# ── scene ────────────────────────────────────────────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
make_mats()
CIV = load_civilian()
print('fans:', 'the owner\'s man (civilian.blend)' if CIV else 'modelled mannequins', flush=True)
e = math.radians(ELEV_DEG)
R = Vector((1, 0, 0))
U = Vector((0, math.sin(e), math.cos(e)))  # the camera's up in the world
D = Vector((0, math.cos(e), -math.sin(e)))  # the camera's view direction
cols = len(POSES) * len(VIEWS)
rows = len(VARIANTS)
W, H = cols * CELL_W, rows * CELL_H
yaw_for = {'front': 0.0, 'side': math.pi / 2, 'back': math.pi}
for vi, (sex, build, top, hair) in enumerate(VARIANTS):
    for pi, pose in enumerate(POSES):
        for wi, view in enumerate(VIEWS):
            c = pi * len(VIEWS) + wi
            u = -W / 2 + (c + 0.5) * CELL_W
            vv = H / 2 - (vi + 1) * CELL_H + ANCHOR_V
            # 'side' must face screen-right: the figure's -Y forward turned to +X
            (build_fan_civ if CIV else build_fan)(sex, build, top, hair, pose, R * u + U * vv, yaw_for[view])
print(f'figures modelled ({time.time() - T0:.1f} s)', flush=True)
if CIV:
    for o in (CIV['ob'], CIV['arm']):
        bpy.data.objects.remove(o)
flush_geometry()
print(f'geometry built ({time.time() - T0:.1f} s)', flush=True)
cam_data = bpy.data.cameras.new('cam')
cam_data.type = 'ORTHO'
cam_data.ortho_scale = max(W, H)
cam_data.clip_start = 1
cam_data.clip_end = 2000
cam = bpy.data.objects.new('cam', cam_data)
scene.collection.objects.link(cam)
cam.location = -D * 400
cam.rotation_euler = (math.pi / 2 - e, 0, 0)
scene.camera = cam
scene.render.resolution_x = int(round(W * PX_PER_FT))
scene.render.resolution_y = int(round(H * PX_PER_FT))
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.use_denoising = False
scene.cycles.filter_width = 1.0
scene.view_settings.view_transform = 'Standard'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
# light for the shade pass: a soft key from above the rink side + a dim sky
sun = bpy.data.lights.new('key', 'SUN')
sun.energy = 3.2
sun.angle = math.radians(25)
sun_ob = bpy.data.objects.new('key', sun)
scene.collection.objects.link(sun_ob)
sun_ob.rotation_euler = (math.radians(38), math.radians(-12), 0)  # from above, slightly in front
world = bpy.data.worlds.new('w')
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')


def render(pass_name, path, samples):
    wire(pass_name)
    sun.energy = 3.2 if pass_name == 'shade' else 0.0
    bg.inputs['Color'].default_value = (0.42, 0.44, 0.48, 1) if pass_name == 'shade' else (0, 0, 0, 1)
    bg.inputs['Strength'].default_value = 1.0 if pass_name == 'shade' else 0.0
    scene.cycles.samples = samples
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print(f'ok rendered {pass_name} -> {path} ({time.time() - T0:.0f} s)', flush=True)


render('mask', f'{GEN}/crowd_mask.png', max(8, SAMPLES // 3))
render('trim', f'{GEN}/crowd_trim.png', max(8, SAMPLES // 3))
render('shade', f'{GEN}/crowd_shade_raw.png', SAMPLES)
layout = {
    'cellW': CELL_W, 'cellH': CELL_H, 'anchorV': ANCHOR_V, 'elevDeg': ELEV_DEG,
    'cols': cols, 'rows': rows, 'poses': POSES, 'views': VIEWS,
    'width': scene.render.resolution_x, 'height': scene.render.resolution_y,
    'variants': [{'sex': s, 'top': t, 'hair': h, 'jersey': t == 'jersey', 'headwear': h in ('cap', 'beanie'), 'bald': h == 'bald'} for (s, b, t, h) in VARIANTS],
}
open(f'{GEN}/crowd_layout.json', 'w').write(json.dumps(layout, indent=1))
print(f'built crowd atlas {layout["width"]}x{layout["height"]} ({rows} variants x {len(POSES)} poses x {len(VIEWS)} views)', flush=True)
