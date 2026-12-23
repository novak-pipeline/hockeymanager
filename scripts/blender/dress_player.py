"""Dresses the owner athletes in cloth that hangs like a hockey sweater instead of a second skin.

The bought sweater is a tight tube of 835 points. This takes it off him, cuts it like the real thing (straight and boxy
from the pads down, a longer hem, wide sleeves that reach over the glove cuffs), hangs it on him in Blender's cloth solver
in the pose he actually plays in (bent over, arms out in front), and turns the result back to his rest pose, so its folds
are right when the game bends him again. (--pics also shows it with the elbows bent, as a check.)

  blender -b --factory-startup -P scripts/blender/dress_player.py -- <skater.glb> <out folder> [--pics]

and copy <out folder>/skater_dress.bin into src/render3d/assets/owner/.

UVs are the model's own, so kits need nothing new. Everything written is derived from the owner's asset: it goes to
git-ignored folders only and is never committed. Only this script is.
Coordinates are the renderer's: feet, y up, +z ahead of him.
"""
import math
import os
import struct
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = argv[0], argv[1]
PICS = '--pics' in argv


def opt(k, d):
    return next((float(a.split('=')[1]) for a in argv if a.startswith(f'--{k}=')), d)


os.makedirs(OUT, exist_ok=True)

# How he stands when it hangs on him: local turns (x, y, z, w) from the rest pose, left side; the right mirrors it.
BODY = {'hips': (0.25, 0, 0, 0.97), 'spine': (0.02, 0, 0, 1), 'chest': (0.07, 0, 0, 1), 'neck': (0.06, 0, 0, 1),
        'thigh': (-0.46, 0.07, 0.04, 0.88), 'shin': (0.49, 0, 0, 0.87)}
OPEN = {'shoulder': (-0.01, -0.15, 0.08, 0.99), 'upperarm': (-0.36, 0, 0.11, 0.93), 'forearm': (-0.34, 0, 0.02, 0.94), 'foretwist': (0, 0.3, 0, 0.95)}
BENT = {'shoulder': (-0.02, -0.10, 0.15, 0.98), 'upperarm': (-0.04, -0.22, 0.23, 0.95), 'forearm': (-0.79, 0, 0.04, 0.61), 'uptwist': (0, 0.16, 0, 0.99),
        'foretwist': (0, -0.12, 0, 0.99)}
CUT = {'upperarm': (0, 0, math.sin(math.radians(20)), math.cos(math.radians(20)))}  # the pattern: sleeves 40 degrees out
PARENT = {'hips': 'root', 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'shoulder': 'chest', 'upperarm': 'shoulder',
          'forearm': 'upperarm', 'hand': 'forearm', 'thigh': 'hips', 'shin': 'thigh', 'foot': 'shin', 'uptwist': 'upperarm', 'foretwist': 'forearm'}
MIDDLE = ('hips', 'spine', 'chest', 'neck', 'head')

# load
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
scene = bpy.context.scene
rig = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.data.objects if o.type == 'MESH' and any(m and m.name == 'own:clothes' for m in o.data.materials))
rig.animation_data_clear()
rig.data.pose_position = 'REST'
bpy.context.view_layer.update()
BONES = [g.name for g in body.vertex_groups]
B = {n: i for i, n in enumerate(BONES)}


def yup(a):
    return np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1)


JOINT = {b.name: yup(np.array((rig.matrix_world @ b.head_local)[:])) for b in rig.data.bones}
CLOTHES = next(i for i, m in enumerate(body.data.materials) if m.name == 'own:clothes')


def weights(ob):
    W = np.zeros((len(ob.data.vertices), len(BONES)))
    names = [g.name for g in ob.vertex_groups]
    for v in ob.data.vertices:
        for g in v.groups:
            if names[g.group] in B:
                W[v.index, B[names[g.group]]] = g.weight
    return W / np.maximum(W.sum(1, keepdims=True), 1e-9)


def co(ob):
    a = np.zeros(len(ob.data.vertices) * 3)
    ob.data.vertices.foreach_get('co', a)
    return a.reshape(-1, 3)


def put(ob, P):
    ob.data.vertices.foreach_set('co', np.asarray(P, float).ravel())
    ob.data.update()


def part(name, face_ok, island_ok=None):
    """The chosen faces as their own welded mesh in our coordinates, weights and UVs kept."""
    me = body.data.copy()
    ob = bpy.data.objects.new(name, me)
    if not ob.vertex_groups:
        for n in BONES:
            ob.vertex_groups.new(name=n)
    scene.collection.objects.link(ob)
    put(ob, yup(np.array([(body.matrix_world @ v.co)[:] for v in me.vertices])))
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not face_ok(f)], context='FACES')
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    if island_ok:
        seen, kill = set(), []
        for v0 in bm.verts:
            if v0 in seen:
                continue
            isle, stack = [], [v0]
            seen.add(v0)
            while stack:
                v = stack.pop()
                isle.append(v)
                for e in v.link_edges:
                    w = e.other_vert(v)
                    if w not in seen:
                        seen.add(w)
                        stack.append(w)
            if not island_ok(np.array([v.co[:] for v in isle])):
                kill += isle
        bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.update()
    return ob


def apply(ob, mod):
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier=mod.name)


# posing: linear blend skinning, as the renderer does it
def qmat(q):
    x, y, z, w = np.array(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def mix(a, b, t):
    out = {}
    for k in set(a) | set(b):
        p, q = np.array(a.get(k, (0, 0, 0, 1)), float), np.array(b.get(k, (0, 0, 0, 1)), float)
        p, q = p / np.linalg.norm(p), q / np.linalg.norm(q)
        out[k] = (1 - t) * p + t * (q if p @ q >= 0 else -q)
    return out


def matrices(pose):
    """Skin matrices (bones, 3, 4) of a pose given for the left side."""
    G = {'root': (np.eye(3), np.zeros(3))}
    for n, up in PARENT.items():
        for s in ([''] if n in MIDDLE else ['_L', '_R']):
            q = np.array(pose.get(n, (0, 0, 0, 1)), float)
            R, t = G[up if up in G else up + s]
            j = JOINT.get(n + s)
            if j is None:
                j = JOINT[up + s]
            q = qmat(q * [1, -1, -1, 1] if s == '_R' else q)
            G[n + s] = (R @ q, R @ j + t - R @ q @ j)
    M = np.zeros((len(BONES), 3, 4))
    for i, n in enumerate(BONES):
        M[i, :, :3], M[i, :, 3] = G.get(n, G['root'])
    return M


def skin(P, W, M):
    A = np.einsum('vb,bij->vij', W, M)
    return np.einsum('vij,vj->vi', A[:, :, :3], P) + A[:, :, 3]


def unskin(Q, W, M):
    """Back to the rest pose. (Where a joint folds, the blend flattens: a floor on it keeps the way back finite.)"""
    A = np.einsum('vb,bij->vij', W, M)
    U, S, Vt = np.linalg.svd(A[:, :, :3])
    inv = np.einsum('vji,vj,vkj->vik', Vt, 1 / np.maximum(S, 0.4), U)
    return np.einsum('vij,vj->vi', inv, Q - A[:, :, 3])


def ramp(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def group(W, *names):
    return W[:, [i for i, n in enumerate(BONES) if n.startswith(names)]].sum(1)


ARM = ('upperarm', 'uptwist', 'forearm', 'foretwist', 'hand')


def edges(ob):
    e = np.zeros(len(ob.data.edges) * 2, int)
    ob.data.edges.foreach_get('vertices', e)
    return e.reshape(-1, 2)


def smooth(X, E, n, k=0.5, w=None):
    X = X.copy()
    deg = np.bincount(E.ravel(), minlength=len(X)).astype(float)
    for _ in range(n):
        s = np.zeros_like(X)
        np.add.at(s, E[:, 0], X[E[:, 1]])
        np.add.at(s, E[:, 1], X[E[:, 0]])
        d = (s / deg[:, None] - X) * k
        X += d if w is None else d * w[:, None]
    return X


# the sweater, cut anew
sweater = part('Sweater', lambda f: f.material_index == CLOTHES, lambda c: c[:, 1].max() > 4.8)
bm = bmesh.new()
bm.from_mesh(sweater.data)
bmesh.ops.join_triangles(bm, faces=bm.faces, cmp_uvs=True, angle_face_threshold=math.radians(60), angle_shape_threshold=math.radians(60))
bm.to_mesh(sweater.data)
bm.free()
tight = sweater.copy()
tight.data = sweater.data.copy()
tight.name = 'Tight'
scene.collection.objects.link(tight)
for ob, n in ((sweater, int(opt('levels', 1))), (tight, 1)):
    sub = ob.modifiers.new('fine', 'SUBSURF')
    sub.levels = n
    sub.boundary_smooth = 'PRESERVE_CORNERS'
    sub.uv_smooth = 'PRESERVE_BOUNDARIES'
    apply(ob, sub)
P0, W = co(sweater), weights(sweater)
E = edges(sweater)
arm = group(W, *ARM)
side = np.sign(P0[:, 0])
rims = np.zeros(len(P0), bool)
bm = bmesh.new()
bm.from_mesh(sweater.data)
rims[[v.index for v in bm.verts if v.is_boundary]] = True
bm.free()
hemrim = rims & (arm < 0.3) & (P0[:, 1] < 4.2)
neckrim = rims & (P0[:, 1] > 4.9)
cuffrim = rims & ~hemrim & ~neckrim
print('SWEATER', len(P0), 'points, faces', len(sweater.data.polygons), 'rims: hem', hemrim.sum(), 'neck', neckrim.sum(), 'cuffs', cuffrim.sum())

HEM_FT, SLEEVE_FT, HEM_W, HEM_D = opt('hem', 0.3), opt('sleeve', 0.1), opt('hemw', 0.68), opt('hemd', 0.62)
G = P0.copy()
# the body: a straight box from the pads down, let out at the hem
trunk = 1 - ramp(0.2, 0.75, arm)
t = ramp(4.95, 3.36, P0[:, 1]) * trunk
cz = -0.05
ang = np.arctan2(P0[:, 2] - cz, P0[:, 0])
box = ((np.abs(np.cos(ang)) / HEM_W) ** 2.6 + (np.abs(np.sin(ang)) / HEM_D) ** 2.6) ** (-1 / 2.6)
r = np.hypot(P0[:, 0], P0[:, 2] - cz)
r2 = np.maximum(r + 0.015, r + (box - r) * ramp(0, 0.75, t))
G[:, 0], G[:, 2] = np.where(arm < 0.75, np.cos(ang) * r2, P0[:, 0]), np.where(arm < 0.75, cz + np.sin(ang) * r2, P0[:, 2])
# (let down to one level all round: the bought hem dips front and back)
rim = np.where(hemrim)[0][np.argsort(ang[hemrim])]
rim_y = np.interp(ang, np.r_[ang[rim[-1]] - 2 * np.pi, ang[rim], ang[rim[0]] + 2 * np.pi], np.r_[P0[rim[-1], 1], P0[rim, 1], P0[rim[0], 1]])
low = 4.7 - (4.7 - P0[:, 1]) * (4.7 - (3.4 - HEM_FT)) / (4.7 - rim_y)
G[:, 1] = np.where(P0[:, 1] < 4.7, P0[:, 1] + (low - P0[:, 1]) * trunk, P0[:, 1])
# the sleeves: wide all the way, longer
slv = ramp(0.3, 0.9, arm)
# (its end is tucked into the glove cuff, as bought, so the spare length has to bunch above it)
tuck = ramp(3.95, 3.72, P0[:, 1])
wide = 1 + opt('wide', 0.2) * ramp(5.0, 4.2, P0[:, 1]) * slv * (1 - tuck)
G[:, 0] = np.where(arm > 0.3, side * 0.56 + (G[:, 0] - side * 0.56) * wide, G[:, 0])
G[:, 2] = np.where(arm > 0.3, G[:, 2] * wide, G[:, 2])
G[:, 1] -= SLEEVE_FT * np.sin(np.pi * np.clip((4.9 - P0[:, 1]) / (4.9 - 3.75), 0, 1)) * slv
rimE = E[rims[E].all(1)]
for _ in range(8):
    G = smooth(G, E, 1, 0.5, (~rims).astype(float))
    d = np.zeros_like(G)
    np.add.at(d, rimE[:, 0], G[rimE[:, 1]] - G[rimE[:, 0]])
    np.add.at(d, rimE[:, 1], G[rimE[:, 0]] - G[rimE[:, 1]])
    G += 0.25 * d
# the collar: the bought neck hole is as wide as the shoulder pads; drawn in round the neck
nc = (G[neckrim].min(0) + G[neckrim].max(0)) / 2
near = np.array([math.sqrt(((G[neckrim] - p) ** 2).sum(1).min()) for p in G])
drawn = opt('collar', 0.16) * (1 - ramp(0, 0.4, near)) * (1 - ramp(0.2, 0.6, arm))
G[:, 0] += (nc[0] - G[:, 0]) * drawn
G[:, 2] += (nc[2] - G[:, 2]) * drawn * 0.6
# the hem goes with the thighs a little, or a knee drive goes through it
leg = opt('leg', 0.3) * ramp(3.95, 3.1, G[:, 1]) * (1 - ramp(0.1, 0.5, arm)) * (0.45 + 0.55 * ramp(-0.3, 0.3, G[:, 2]))
left = ramp(-0.35, 0.35, G[:, 0])
W2 = W * (1 - leg)[:, None]
W2[:, B['thigh_L']] += leg * left
W2[:, B['thigh_R']] += leg * (1 - left)
W2 = smooth(W2, E, 4, 0.5)
W2 = np.where(W2 >= np.sort(W2, 1)[:, -4][:, None], W2, 0)
W2 /= W2.sum(1, keepdims=True)


MOVE, SETTLE = int(opt('move', 30)), int(opt('settle', 20))
F0 = 6
F1 = F0 + MOVE
F2 = F1 + SETTLE
F3 = F2 + MOVE
F4 = F3 + SETTLE
PLAY_OPEN, PLAY_BENT = {**BODY, **OPEN}, {**BODY, **BENT}


def pose_at(f):
    a = mix(CUT, PLAY_OPEN, float(ramp(F0, F1, f)))
    return mix(a, PLAY_BENT, float(ramp(F2, F3, f))) if f > F2 else a


MATS = [matrices(pose_at(f)) for f in range(1, F4 + 1)]


def tris(ob):
    me = ob.data
    me.calc_loop_triangles()
    a = np.zeros(len(me.loop_triangles) * 3, int)
    me.loop_triangles.foreach_get('vertices', a)
    return a.reshape(-1, 3)


def bind(P, S, T):
    """Each point of P on the surface S: its triangle, its place on it, and how far it stands off it."""
    bvh = BVHTree.FromPolygons(S.tolist(), T.tolist())
    tri, bar, off = np.zeros(len(P), int), np.zeros((len(P), 3)), np.zeros(len(P))
    for i, p in enumerate(P):
        at, n, k, _ = bvh.find_nearest(Vector(p))
        a, b, c = S[T[k]]
        A = np.stack([b - a, c - a], 1)
        u = np.linalg.lstsq(A, np.array(at) - a, rcond=None)[0]
        tri[i], bar[i], off[i] = k, (1 - u.sum(), *u), (p - np.array(at)) @ np.array(n)
    return tri, bar, off


def ride(S, T, tri, bar, off):
    t = S[T[tri]]
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    return np.einsum('ik,ikj->ij', bar, t) + off[:, None] * n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


# The cloth that is simulated is a plain even weave over the same shape: the model's own rows are narrow at the hem and
# the collar, and crumple there. The sweater rides on it.
G0 = skin(G, W2, MATS[0])  # (laid out with the arms off the body, so no sleeve is mistaken for his side)
put(sweater, G0)
RT = tris(sweater)
cloth = sweater.copy()
cloth.data = sweater.data.copy()
cloth.name = 'Cloth'
scene.collection.objects.link(cloth)
bpy.ops.object.select_all(action='DESELECT')
cloth.select_set(True)
bpy.context.view_layer.objects.active = cloth
print('EVEN', bpy.ops.object.quadriflow_remesh(mode='FACES', target_faces=int(opt('faces', 4500)), use_preserve_boundary=True, use_preserve_sharp=False, use_mesh_symmetry=False, smooth_normals=False, seed=1))
cloth.vertex_groups.clear()
C0, CT = co(cloth), tris(cloth)
ct, cb, _ = bind(C0, G0, RT)
CW = np.einsum('ik,ikj->ij', cb, W2[RT[ct]])
rt, rb, ro = bind(G0, C0, CT)
C0 = unskin(C0, CW, MATS[0])
el = np.linalg.norm(np.diff(C0[edges(cloth)], axis=1)[:, 0], axis=1)
print('CLOTH', len(C0), 'points, edges ft', np.percentile(el, (2, 50, 98)).round(3), 'fits within ft', np.abs(ro).max().round(3))

# what it hangs on: the padded man, his breezers and gloves
Tp, Tw = co(tight), weights(tight)
ta = group(Tw, *ARM)
nrm = np.array([v.normal[:] for v in tight.data.vertices])
inset = 0.03 + 0.035 * ta + 0.05 * ramp(4.6, 5.0, Tp[:, 1]) * ramp(0.05, 0.5, ta) * (1 - ramp(0.5, 0.95, ta))
Tp = Tp - nrm * inset[:, None]
lower = part('Lower', lambda f: f.material_index == CLOTHES, lambda c: c[:, 1].max() <= 4.8)
hands = part('Hands', lambda f: f.material_index != CLOTHES, lambda c: 2.0 < c[:, 1].min() and c[:, 1].max() < 3.9 and len(c) > 300)
print('HANGS ON', len(Tp), len(lower.data.vertices), len(hands.data.vertices))

def follow(ob, P, Wt):
    """Moves through the poses frame by frame (a point cache the cloth solver can read)."""
    path = os.path.join(OUT, ob.name + '.pc2').replace(chr(92), '/')
    with open(path, 'wb') as fh:
        fh.write(struct.pack('<12siiffi', b'POINTCACHE2' + bytes(1), 1, len(P), 1.0, 1.0, F4))
        for M in MATS:
            fh.write(skin(P, Wt, M).astype('<f4').tobytes())
    put(ob, skin(P, Wt, MATS[0]))
    m = ob.modifiers.new('move', 'MESH_CACHE')
    m.cache_format, m.filepath, m.frame_start = 'PC2', path, 1
    m.forward_axis, m.up_axis = 'POS_Y', 'POS_Z'


for ob, P, Wt, thick in ((tight, Tp, Tw, 0.02), (lower, co(lower), weights(lower), 0.03), (hands, co(hands), weights(hands), 0.02)):
    follow(ob, P, Wt)
    ob.modifiers.new('hit', 'COLLISION')
    ob.collision.thickness_outer = thick
    ob.collision.thickness_inner = 0.1
    ob.collision.cloth_friction = 6
follow(cloth, C0, CW)
hold = cloth.vertex_groups.new(name='hold')
for i, p in enumerate(C0):
    d = math.sqrt(((G[neckrim] - p) ** 2).sum(1).min())
    w = 1.0 - float(ramp(0.22, opt('yoke', 0.65), d))
    d = math.sqrt(((G[cuffrim] - p) ** 2).sum(1).min())
    w = max(w, 1.0 - float(ramp(0.22, 0.4, d)))
    if w > 0:
        hold.add([i], w, 'REPLACE')

scene.frame_start, scene.frame_end = 1, F4
if '--nedo' in argv:
    # the same garment, man and poses through NeDO (isolated Blender profile; it works in metres, z up)
    import addon_utils
    addon_utils.enable('bl_ext.user_default.nedo_sim', default_set=False)
    pins = cloth.copy()
    pins.data = cloth.data.copy()
    pins.name = 'Pins'
    scene.collection.objects.link(pins)
    for m in list(cloth.modifiers):
        cloth.modifiers.remove(m)
    firm = cloth.vertex_groups.new(name='firm')
    firm.add([i for i, p in enumerate(C0) if math.sqrt(((G[neckrim | cuffrim] - p) ** 2).sum(1).min()) < 0.2], 1.0, 'REPLACE')
    for ob in (cloth, tight, lower, hands, pins):
        ob.matrix_world = Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Scale(0.3048, 4)
    bpy.context.view_layer.update()
    for ob in (tight, lower, hands):
        ob.nedo_obj.role = 'COLLIDER'
        for m in [m for m in ob.modifiers if m.type == 'COLLISION']:
            ob.modifiers.remove(m)
    o, n = cloth.nedo_obj, scene.nedo_scene
    o.role, o.pin_group, o.pin_target_object, o.pin_mode = 'CLOTH', 'firm', pins, 'HARD'
    o.cloth_preset = 'CUSTOM'
    o.density, o.tri_ke, o.tri_ka, o.edge_ke = opt('density', 0.22), opt('ke', 30), opt('ka', 40), opt('nedobend', 0.003)
    n.bake_start, n.bake_end, n.bake_mode, n.cache_dir = 1, F4, 'POINT_CACHE', OUT
    n.quality_preset = 'CUSTOM'
    n.substeps, n.iterations = int(opt('sub', 8)), int(opt('iter', 8))
    n.enable_self_collision = n.enable_dat = n.enable_joint_body_dat = True
    print('NEDO', bpy.ops.nedo.bake_timeline('EXEC_DEFAULT'), [m.type for m in cloth.modifiers])
else:
    scene.gravity = (0, -32.2, 0)
    cm = cloth.modifiers.new('cloth', 'CLOTH')
    s = cm.settings
    s.quality = int(opt('quality', 10))
    s.mass = 0.3
    s.tension_stiffness = opt('tension', 40)
    s.compression_stiffness = opt('compress', 25)
    s.shear_stiffness = opt('shear', 8)
    s.bending_model = 'ANGULAR'
    s.bending_stiffness = opt('bend', 6)
    s.tension_damping = s.compression_damping = 10
    s.shear_damping = 8
    s.bending_damping = 1
    s.air_damping = 3
    s.vertex_group_mass = 'hold'
    s.pin_stiffness = 2
    c = cm.collision_settings
    c.distance_min = 0.02
    c.collision_quality = 4
    c.use_self_collision = True
    c.self_distance_min = 0.02
    c.self_friction = 3
    cm.point_cache.frame_start, cm.point_cache.frame_end = 1, F4

got = {}
for f in range(1, F4 + 1):
    scene.frame_set(f)
    if f in (1, F2, F4):
        ev = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get())
        a = np.zeros(len(ev.data.vertices) * 3)
        ev.data.vertices.foreach_get('co', a)
        got[f] = a.reshape(-1, 3)
        print('FRAME', f, 'finite', np.isfinite(a).all(), 'most it left the pattern, ft', np.abs(got[f] - skin(C0, CW, MATS[f - 1])).max().round(2))
got = {f: ride(a, CT, rt, rb, ro) for f, a in got.items()}
np.savez(os.path.join(OUT, 'hung.npz'), G=G, W=W2, open=got[F2], bent=got[F4], cut=got[1], Mo=MATS[F2 - 1], Mb=MATS[F4 - 1], E=E, P0=P0, arm=arm,
         hem=hemrim, neck=neckrim, cuff=cuffrim, bones=BONES)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'hung.blend'))


# the finished sweater: turned back to the rest pose, its rims rolled under so the cloth has an edge and an inside
def around(P, F):
    """Smooth normals of the mesh (area weighted)."""
    f = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])
    n = np.zeros_like(P)
    for k in range(3):
        np.add.at(n, F[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


me = sweater.data
me.calc_loop_triangles()
LT = np.zeros(len(me.loop_triangles) * 3, int)
me.loop_triangles.foreach_get('loops', LT)
UV = np.zeros(len(me.loops) * 2)
me.uv_layers[0].data.foreach_get('uv', UV)
UV = UV.reshape(-1, 2)[LT]
idx = RT.ravel()
# directed rim edges, as their triangle runs them
seen = {(a, b) for t in RT for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
corner = {}
for i, t in enumerate(RT):
    for k in range(3):
        corner[(t[k], t[(k + 1) % 3])] = (i * 3 + k, i * 3 + (k + 1) % 3)
RIM = [(a, b, *corner[(a, b)]) for a, b in seen if (b, a) not in seen]
nb = {}
for a, b in E:
    nb.setdefault(a, []).append(b)
    nb.setdefault(b, []).append(a)
LIP = ((0.006, 0.004), (0.016, 0.004), (0.022, -0.02), (0.03, -0.24))  # (in from the cloth, out past the edge) ft


def finish(Q, M):
    Q = smooth(Q, E, int(opt('soften', 2)), 0.4, (~rims).astype(float))
    # (the hem keeps only its broad waves: a crumple there reads as a torn edge)
    calm = (1 - ramp(3.15, 3.75, G[:, 1])) * (1 - ramp(0.2, 0.5, arm))
    hemE = E[hemrim[E].all(1)]
    for _ in range(int(opt('calm', 10))):
        Q = smooth(Q, E, 1, 0.5, calm * ~rims)
        d = np.zeros_like(Q)
        np.add.at(d, hemE[:, 0], Q[hemE[:, 1]] - Q[hemE[:, 0]])
        np.add.at(d, hemE[:, 1], Q[hemE[:, 0]] - Q[hemE[:, 1]])
        Q += 0.25 * d
    A = np.einsum('vb,bij->vij', W2, M)
    n = around(Q, RT)
    turn = lambda v, x: np.linalg.lstsq(A[v][:, :3], x, rcond=0.1)[0]
    P, N = unskin(Q, W2, M), np.stack([turn(v, x) for v, x in enumerate(n)])
    # (hung bent over only, the hem's corners would stand off like fins when he is upright: part of the way back to the cut)
    P += (G - P) * (opt('rest', 0.6) * calm)[:, None]
    pos, nor, uv, vid = [P[idx]], [N[idx]], [UV], [idx]
    into = {}
    for a in {r[0] for r in RIM} | {r[1] for r in RIM}:
        d = sum((P[b] - P[a] for b in nb[a] if not rims[b]), np.zeros(3))
        u = N[a] / np.linalg.norm(N[a])
        d = d - u * (d @ u)
        into[a] = d / max(np.linalg.norm(d), 1e-9)
    # (evened out along the rim: one crooked corner would swing its whole fold out of the hem like a fin)
    for _ in range(6):
        mean = {a: into[a] * 2 + sum(into[b] for b in nb[a] if b in into) for a in into}
        into = {a: d / max(np.linalg.norm(d), 1e-9) for a, d in mean.items()}
    # (the neck's own rim is painted dark on the sheet: its fold takes a small patch of the collar's colour, piece by piece)
    uv_of = lambda c, v, i, j: np.array([0.498 + 0.004 * j, 1 - 0.462 + 0.002 * i]) if neckrim[v] else UV[c]
    for a, b, ca, cb_ in RIM:
        rings = [[P[v] for v in (a, b)]] + [[P[v] - N[v] / np.linalg.norm(N[v]) * i - into[v] * (o if neckrim[v] else max(o, -0.09)) for v in (a, b)] for i, o in LIP]
        flat = [[N[a], N[b]]] + [[-into[v] * k - N[v] * (1 - k) for v in (a, b)] for k in (0.8, 0.8, 0.0, 0.0)]
        for r in range(len(LIP)):
            q = [(r, 0), (r + 1, 0), (r + 1, 1), (r, 0), (r + 1, 1), (r, 1)]
            pos.append(np.array([rings[i][j] for i, j in q]))
            nor.append(np.array([flat[i][j] for i, j in q]))
            uv.append(np.array([uv_of((ca, cb_)[j], (a, b)[j], i, j) for i, j in q]))
            vid.append(np.array([(a, b)[j] for _, j in q]))
    nor = np.concatenate(nor)
    return np.concatenate(pos), nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-9), np.concatenate(uv), np.concatenate(vid)


Po, No, Uo, vid = finish(got[F2], MATS[F2 - 1])
top4 = np.argsort(-W2, 1)[:, :4]
wt = np.take_along_axis(W2, top4, 1)
wt /= wt.sum(1, keepdims=True)
print('FINISHED', len(Po) // 3, 'triangles, rim', len(RIM), 'off the pattern ft', np.abs(Po[:len(idx)] - G[idx]).max().round(2))
import json
head = json.dumps({'count': len(Po), 'bones': BONES, 'arrays': ['position', 'normal', 'uv', 'weight', 'joint'], 'levels': int(opt('levels', 1))}).encode()
head += b' ' * (-(len(head) + 4) % 4)
with open(os.path.join(OUT, 'skater_dress.bin'), 'wb') as fh:
    fh.write(struct.pack('<I', len(head)) + head)
    for a in (Po, No, Uo, wt[vid]):
        fh.write(np.asarray(a, '<f4').tobytes())
    fh.write(top4[vid].astype('u1').tobytes())

if PICS:
    r = scene.render
    r.engine = 'BLENDER_WORKBENCH'
    r.resolution_x = r.resolution_y = 700
    sh = scene.display.shading
    sh.light, sh.show_cavity, sh.show_shadows, sh.color_type = 'STUDIO', True, True, 'OBJECT'
    for ob in bpy.data.objects:
        ob.hide_render = ob not in (sweater, lower, hands)
    lower.color, hands.color, sweater.color = (0.1, 0.12, 0.2, 1), (0.1, 0.1, 0.1, 1), (0.75, 0.75, 0.75, 1)
    for p in sweater.data.polygons:
        p.use_smooth = True
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type, cam.data.ortho_scale = 'ORTHO', 3.4
    scene.collection.objects.link(cam)
    scene.camera = cam
    for m in list(sweater.modifiers):
        sweater.modifiers.remove(m)
    for ob in (lower, hands):
        ob.matrix_world = Matrix()
    for f in (1, F2, F4):
        scene.frame_set(f)
        put(sweater, got[f])
        for name, a in (('0front', 0.5), ('1side', 1.5), ('2back', 2.8)):
            z = Vector((math.sin(a), 0.15, math.cos(a))).normalized()
            x = Vector((0, 1, 0)).cross(z).normalized()
            y = z.cross(x)
            at = Vector((0, 4.1, 0.6 if f > 1 else 0)) + z * 8
            cam.matrix_world = Matrix(((x[0], y[0], z[0], at[0]), (x[1], y[1], z[1], at[1]), (x[2], y[2], z[2], at[2]), (0, 0, 0, 1)))
            r.filepath = os.path.join(OUT, f'{f:03d}-{name}.png')
            bpy.ops.render.render(write_still=True)
print('HUNG OK')
