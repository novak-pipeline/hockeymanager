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
            build_fan(sex, build, top, hair, pose, R * u + U * vv, yaw_for[view])
print(f'figures modelled ({time.time() - T0:.1f} s)', flush=True)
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
