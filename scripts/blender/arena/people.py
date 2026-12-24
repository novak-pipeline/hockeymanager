"""The arena's people, modelled from nothing (no third-party art): src/render3d/assets/people.bin.

  blender -b --factory-startup -P people.py -- --out <people.bin> [--only m1,f1] [--poses sit,cheer] [--preview dir]
  bash people.sh <people.bin> runs one Blender a person, a few at a time, and packs them (people_pack.py)

Each person is built from lofted limbs on one skeleton; the sweater / hoodie / coat is a loose shell that Blender's cloth
solver drops onto him in every pose, so the folds are real ones. What is stored: one low mesh a person (constant topology),
his rest position (the renderer paints stripes, crest, face and zip from it), and per pose the positions, normals and how
much sky each vertex sees. Blender: Z up, facing -Y, feet; the file: Y up, facing +Z.
"""
import bpy, bmesh, sys, os, json, math, struct, time
import numpy as np
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
opt = lambda k, d: argv[argv.index(k) + 1] if k in argv else d
OUT, ONLY, PREVIEW = opt('--out', 'people.bin'), opt('--only', ''), opt('--preview', '')
V = lambda *a: np.array(a, dtype=float)

# ── skeleton (A-pose, 5.9 ft) ────────────────────────────────────────────────────────────────
A = math.radians(38)
ARM = V(math.sin(A), 0, -math.cos(A))
UP, FO, TH, SH = 0.98, 0.86, 1.42, 1.32
J = {'pelvis': V(0, .03, 3.2), 'chest': V(0, .02, 3.95), 'neck': V(0, .05, 4.98), 'head': V(0, 0, 5.24)}
DROP = .07  # the head sits this much lower on its neck when posed
for s, n in ((1, 'L'), (-1, 'R')):
    m = V(s, 1, 1)
    J['upperarm_' + n] = V(.56, .03, 4.8) * m
    J['forearm_' + n] = J['upperarm_' + n] + ARM * m * UP
    J['hand_' + n] = J['forearm_' + n] + ARM * m * FO
    J['fingers_' + n] = J['hand_' + n] + ARM * m * .33
    J['thigh_' + n] = V(.27, .03, 3.06) * m
    J['shin_' + n] = V(.29, .0, 1.64) * m
    J['foot_' + n] = V(.3, .05, .32) * m
BONES = list(J)
PARENT = {'pelvis': None, 'chest': 'pelvis', 'neck': 'chest', 'head': 'neck'}
for n in 'LR':
    PARENT.update({'upperarm_' + n: 'chest', 'forearm_' + n: 'upperarm_' + n, 'hand_' + n: 'forearm_' + n, 'fingers_' + n: 'hand_' + n,
                   'thigh_' + n: 'pelvis', 'shin_' + n: 'thigh_' + n, 'foot_' + n: 'shin_' + n})

# ── poses: root (pelvis position), trunk lean, head pitch / yaw / roll, wrist targets, elbow poles, knees and ankles, finger curl ──
SITP = V(0, .52, 1.9)
def sit(lean=-6, head=(4, 0, 0), wl=None, wr=None, pl=(1, .5, -.6), pr=(-1, .5, -.6), curl=(35, 35), knees=.42, feet=-.72, **k):
    return dict(root=SITP, lean=lean, head=head, wl=wl if wl is not None else (.34, -.42, 2.32), wr=wr if wr is not None else (-.36, -.3, 2.3), pl=pl, pr=pr, curl=curl, sit=True, knees=knees, feet=feet, **k)
def stand(lean=3, head=(2, 0, 0), wl=(.72, -.08, 2.98), wr=(-.72, -.08, 2.98), pl=(1, .8, 0), pr=(-1, .8, 0), curl=(30, 30), **k):
    return dict(root=V(0, .1, 3.16), lean=lean, head=head, wl=wl, wr=wr, pl=pl, pr=pr, curl=curl, sit=False, **k)
POSES = {
    'sit': sit(),
    'cross': sit(lean=-4, head=(2, 14, 3), wl=(-.08, -.04, 2.96), wr=(.08, -.17, 2.86), pl=(1, 0, -.8), pr=(-1, 0, -.8), curl=(45, 45), hdir=(-.7, .5, -.55), palm=(0, 1, 0), feet=-.62),
    'lean': sit(lean=30, head=(-14, -8, 0), wl=(.12, -.92, 2.42), wr=(-.1, -.98, 2.5), pl=(1, 0, -.9), pr=(-1, 0, -.9), curl=(60, 60), knees=.5, feet=-.6),
    'phone': sit(lean=6, head=(26, 4, 0), wl=(.1, -.42, 2.72), wr=(-.34, -.4, 2.34), pl=(1, .2, -.8), curl=(55, 30)),
    'clapA': sit(lean=8, wl=(.36, -.42, 3.12), wr=(-.36, -.42, 3.12), curl=(8, 8), hdir=(-.1, -.75, .65)),
    'clapB': sit(lean=8, wl=(.09, -.5, 3.2), wr=(-.09, -.5, 3.2), curl=(8, 8), hdir=(-.1, -.75, .65)),
    'glum': sit(lean=22, head=(16, 0, 0), wl=(.2, -.62, 3.12), wr=(-.2, -.62, 3.12), pl=(.8, -.2, -1), pr=(-.8, -.2, -1), curl=(55, 55), knees=.5),
    'stand': stand(),
    'sclapA': stand(lean=5, wl=(.4, -.86, 4.62), wr=(-.4, -.86, 4.62), pl=(1, .2, -1), pr=(-1, .2, -1), curl=(8, 8), hdir=(-.1, -.45, .9)),
    'sclapB': stand(lean=5, wl=(.09, -.94, 4.72), wr=(-.09, -.94, 4.72), pl=(1, .2, -1), pr=(-1, .2, -1), curl=(8, 8), hdir=(-.1, -.45, .9)),
    'cheer': stand(lean=-5, head=(-8, 0, 0), wl=(.82, -.22, 6.42), wr=(-.74, -.3, 6.5), pl=(1, 0, .2), pr=(-1, 0, .2), curl=(8, 8)),
    'fist': stand(lean=2, head=(-2, -12, 0), wl=(.5, -.72, 4.02), wr=(-.68, -.38, 6.38), pl=(1, .5, -.6), pr=(-1, .1, .2), curl=(95, 95)),
    'dismay': stand(lean=4, head=(6, 0, 0), wl=(.33, .02, 5.86), wr=(-.33, .02, 5.86), pl=(1, -.2, .1), pr=(-1, -.2, .1), curl=(45, 45)),
    # (a cup, a phone and a sign are there only in the poses that hold them: see place_props)
    'drink': sit(lean=-4, head=(-12, 0, 0), wr=(-.17, -.3, 3.84), pr=(-1, -.3, -.7), curl=(35, 55), palm=(1, 0, 0)),
    'cup': sit(lean=2, head=(0, 6, 0), wr=(-.2, -.62, 2.86), pr=(-1, .2, -.8), curl=(35, 55), palm=(1, 0, 0)),
    'edge': sit(lean=36, head=(-24, 0, 0), wl=(.07, -1.02, 3.2), wr=(-.07, -1.0, 3.26), pl=(.7, 0, -1), pr=(-.7, 0, -1), curl=(70, 70), knees=.52, feet=-.55),
    'hold': sit(lean=2, head=(4, 0, 0), wl=(.32, .3, 4.52), wr=(-.32, .3, 4.52), pl=(1, -.2, .1), pr=(-1, -.2, .1), curl=(45, 45)),
    'bangA': stand(lean=9, head=(2, 0, 0), wl=(.72, -1.4, 5.05), wr=(-.6, -1.05, 5.3), pl=(1, .1, -.6), pr=(-1, .1, -.6), curl=(6, 6), hdir=(0, -.12, 1), palm=(0, -1, 0)),
    'bangB': stand(lean=9, head=(2, 0, 0), wl=(.72, -1.05, 5.3), wr=(-.6, -1.4, 5.05), pl=(1, .1, -.6), pr=(-1, .1, -.6), curl=(6, 6), hdir=(0, -.12, 1), palm=(0, -1, 0)),
    'flinch': stand(lean=-13, head=(10, 24, 6), wl=(.32, -.72, 5.0), wr=(-.26, -.66, 4.86), pl=(1, .1, -.8), pr=(-1, .1, -.8), curl=(18, 18), hdir=(-.2, -.1, 1), palm=(0, -1, 0)),
    'sign': stand(lean=-2, head=(-4, 0, 0), wl=(.86, -.42, 6.0), wr=(-.86, -.42, 6.0), pl=(1, 0, .1), pr=(-1, 0, .1), curl=(75, 75), palm=(0, -1, 0)),
    'cheer2': stand(lean=-3, head=(-8, 10, 0), wl=(.62, -.42, 6.45), wr=(-.42, -.82, 4.2), pl=(1, 0, .2), pr=(-1, .2, -.9), curl=(8, 55), palmr=(1, 0, 0)),
    'xstand': stand(lean=-2, head=(3, 8, 2), wl=(-.08, -.5, 4.2), wr=(.08, -.63, 4.1), pl=(1, 0, -.8), pr=(-1, 0, -.8), curl=(45, 45), hdir=(-.7, .5, -.55), palm=(0, 1, 0)),
    'shout': stand(lean=10, head=(-6, 0, 0), wl=(.16, -.98, 5.02), wr=(-.45, -1.75, 4.75), pl=(1, 0, -.6), pr=(-1, .1, -.5), curl=(40, 12), hdir=None),
    'walkA': stand(lean=9, head=(4, 0, 0), wl=(.62, .3, 3.05), wr=(-.62, -.55, 3.2), step=1),
    'walkB': stand(lean=9, head=(4, 0, 0), wl=(.62, -.55, 3.2), wr=(-.62, .3, 3.05), step=-1),
    'film': stand(lean=0, head=(-2, 6, 0), wl=(.14, -.98, 5.2), wr=(-.13, -.98, 5.2), pl=(1, 0, -1), pr=(-1, 0, -1), curl=(60, 60), hdir=(-.35, -.4, .85)),
}
for q in POSES.values():
    if 'hdir' in q and q['hdir'] is None: del q['hdir']
only_p = opt('--poses', '')
if only_p: POSES = {k: v for k, v in POSES.items() if k in only_p.split(',')}

# ── the cast ─────────────────────────────────────────────────────────────────────────────────
# wide / deep: the trunk; belly; h: height; top: jersey | hoodie | coat | suit | tee; hair: short | long | pony | none; hat: cap | beanie; beard
CAST = {
    'm1': dict(h=1.0, wide=1.0, belly=.0, top='jersey', hair='short', loose=.13),
    'm2': dict(h=.99, wide=1.13, belly=.16, top='jersey', hair='short', hat='cap', beard=True, loose=.12),
    'f1': dict(h=.93, wide=.88, belly=0, top='jersey', hair='long', fem=True, loose=.17),
    'm3': dict(h=1.03, wide=.95, belly=0, top='hoodie', hair='short', hat='beanie', loose=.1),
    'f2': dict(h=.92, wide=.87, belly=0, top='coat', hair='pony', fem=True, loose=.1),
    'm4': dict(h=.98, wide=1.07, belly=.1, top='coat', hair='bald', glasses=True, loose=.09),
    'f3': dict(h=.94, wide=.92, belly=.03, top='hoodie', hair='long', hat='beanie', fem=True, loose=.1),
    'm5': dict(h=1.02, wide=1.04, belly=.04, top='suit', hair='short', loose=.05),
    'm6': dict(h=.96, wide=1.1, belly=.2, top='coat', hair='horseshoe', glasses=True, old=True, scarf=True, hat='flat', loose=.1, face=(1.04, 1.03, 1.25, 1.1)),
    'f4': dict(h=.9, wide=1.04, belly=.1, top='flannel', hair='bob', fem=True, old=True, glasses=True, loose=.12, face=(1.05, .97, 1.05, 1.15)),
    'm7': dict(h=1.03, wide=1.24, belly=.26, top='tee', hair='short', hat='back', beard=True, loose=.1, face=(1.14, .98, 1.1, 1.2)),
    'm8': dict(h=1.01, wide=.93, belly=0, top='flannel', hair='messy', beard=True, loose=.09, face=(.96, 1.05, 1.1, .9)),
    'k1': dict(h=.75, wide=.86, belly=.02, top='jersey', hair='messy', kid=True, head=1.24, loose=.16, face=(.94, .92, .75, 1.12)),
    'f5': dict(h=.94, wide=.95, belly=.03, top='jersey', hair='long', hat='cap', scarf=True, fem=True, loose=.13, face=(1.0, 1.02, .95, 1.05)),
}
REG = {'shirt': 0, 'skin': 1, 'hair': 2, 'pants': 3, 'shoe': 4, 'hat': 5, 'face': 6, 'cup': 7, 'phone': 8, 'sign': 9, 'scarf': 10}
rng = np.random.default_rng(7)


def smooth(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


# ── mesh helpers: a part = verts (n,3), faces, bone weights (n, bones) ───────────────────────
def loft(path, radii, seg=16, power=2.0):
    """A closed tube through `path` (points) with radii (rx, ry) across; caps are fans. Frame: x stays near world x."""
    path = np.array(path, float); n = len(path); vs = []; fs = []
    for i in range(n):
        d = path[min(n - 1, i + 1)] - path[max(0, i - 1)]; d /= np.linalg.norm(d)
        x = V(1, 0, 0) - d * d[0]; x /= np.linalg.norm(x); y = np.cross(d, x)
        rx, ry = radii[i] if isinstance(radii[i], tuple) else (radii[i], radii[i])
        for k in range(seg):
            a = 2 * math.pi * k / seg; c, s = math.cos(a), math.sin(a)
            c2 = math.copysign(abs(c) ** (2 / power), c); s2 = math.copysign(abs(s) ** (2 / power), s)
            vs.append(path[i] + x * rx * c2 + y * ry * s2)
    for i in range(n - 1):
        for k in range(seg):
            a, b = i * seg + k, i * seg + (k + 1) % seg
            fs.append((a, b, b + seg, a + seg))
    vs += [path[0], path[-1]]; e0, e1 = n * seg, n * seg + 1
    for k in range(seg):
        fs.append((e0, (k + 1) % seg, k)); fs.append((e1, (n - 1) * seg + k, (n - 1) * seg + (k + 1) % seg))
    return np.array(vs), fs


def ball(c, r, u=16, v=10, rot=None):
    vs = []; fs = []
    for i in range(v + 1):
        t = math.pi * i / v
        for k in range(u):
            p = 2 * math.pi * k / u
            q = V(math.sin(t) * math.cos(p) * r[0], math.sin(t) * math.sin(p) * r[1], math.cos(t) * r[2])
            vs.append(q if rot is None else np.array(rot @ Vector(q)))
    for i in range(v):
        for k in range(u):
            a, b = i * u + k, i * u + (k + 1) % u
            fs.append((a, a + u, b + u, b))
    return np.array(vs) + np.array(c), fs


def join(parts):
    vs = []; fs = []; o = 0
    for v, f in parts:
        vs.append(v); fs += [tuple(i + o for i in q) for q in f]; o += len(v)
    return np.concatenate(vs), fs


def make_obj(name, v, f):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], [tuple(q) for q in f]); me.update()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); return ob


def evaluated(ob):
    dg = bpy.context.evaluated_depsgraph_get(); ev = ob.evaluated_get(dg); me = ev.to_mesh()
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v)
    f = [tuple(p.vertices) for p in me.polygons]; ev.to_mesh_clear()
    return v.reshape(-1, 3), f


def remesh(parts, voxel, relax=3, k=.5):
    """Union of closed shells as one even skin."""
    v, f = join(parts) if isinstance(parts, list) else parts
    ob = make_obj('tmp', v, f)
    m = ob.modifiers.new('r', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel
    s = ob.modifiers.new('s', 'SMOOTH'); s.iterations = relax; s.factor = k
    r = evaluated(ob); bpy.data.objects.remove(ob); return r


def decimate(v, f, target, keep_open=True):
    ob = make_obj('tmp', v, f)
    t = ob.modifiers.new('t', 'TRIANGULATE')
    tris = sum(len(q) - 2 for q in f)
    if tris > target:
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = target / tris; d.use_collapse_triangulate = True
    r = evaluated(ob); bpy.data.objects.remove(ob); return r


def drop_faces(v, f, bad):
    f = [q for q in f if not any(bad[i] for i in q)]
    used = np.zeros(len(v), bool)
    for q in f: used[list(q)] = True
    ix = np.cumsum(used) - 1
    return v[used], [tuple(int(ix[i]) for i in q) for q in f]


# ── skin weights from the rest position ──────────────────────────────────────────────────────
BI = {b: i for i, b in enumerate(BONES)}


def weights(v, kind):
    w = np.zeros((len(v), len(BONES)))
    if kind == 'head': w[:, BI['head']] = 1; return w
    x, z = v[:, 0], v[:, 2]
    chest = smooth((z - 3.35) / .75)
    if kind == 'legs':
        for s, n in ((1, 'L'), (-1, 'R')):
            on = smooth(.5 + s * x / .16)
            hip = smooth((3.24 - z) / .36); knee = smooth((1.78 - z) / .3); ank = smooth((.4 - z) / .14)
            w[:, BI['thigh_' + n]] = on * hip * (1 - knee); w[:, BI['shin_' + n]] = on * hip * knee * (1 - ank); w[:, BI['foot_' + n]] = on * hip * knee * ank
        w[:, BI['pelvis']] = 1 - w.sum(1)
        return w
    # trunk and arms
    arm_total = np.zeros(len(v))
    for s, n in ((1, 'L'), (-1, 'R')):
        m = V(s, 1, 1); p = v * m; q = p - J['upperarm_L']; t = q @ ARM
        side = q @ V(math.cos(A), 0, math.sin(A))  # across the arm, outward and up
        on = smooth((t + .04) / .3) * (smooth((side + .5) / .2) if kind == 'trunk' else 1) * (p[:, 0] > .1)
        el = smooth((t - UP + .13) / .26); wr = smooth((t - UP - FO + .08) / .14)
        if kind == 'arm': on = 1.0 * (p[:, 0] > 0)
        if kind == 'hand':
            on = np.ones(len(v)) * (p[:, 0] > 0); el = on; wr = on
        fi = smooth((t - UP - FO - .27) / .12) if kind == 'hand' else 0
        w[:, BI['upperarm_' + n]] = on * (1 - el); w[:, BI['forearm_' + n]] = on * el * (1 - wr)
        w[:, BI['hand_' + n]] = on * el * wr * (1 - fi); w[:, BI['fingers_' + n]] = on * el * wr * fi
        arm_total += on
    rest = np.clip(1 - arm_total, 0, 1)
    w[:, BI['chest']] += rest * chest; w[:, BI['pelvis']] += rest * (1 - chest)
    return w


# ── posing ───────────────────────────────────────────────────────────────────────────────────
def aim(a, b): return Vector(a).rotation_difference(Vector(b)).to_matrix()


def two_bone(root, target, l1, l2, pole):
    d = target - root; L = np.linalg.norm(d); L2 = min(L, (l1 + l2) * .998); d = d / L
    c = (l1 * l1 + L2 * L2 - l2 * l2) / (2 * l1 * L2); a = math.acos(max(-1, min(1, c)))
    p = np.array(pole, float); p -= d * (p @ d); p /= np.linalg.norm(p)
    mid = root + (d * math.cos(a) + p * math.sin(a)) * l1
    return mid, root + d * L2


def pose_mats(P):
    """World matrix (4x4) per bone taking rest points to the pose."""
    M = {}
    def put(b, R, at): T = np.eye(4); R = np.array(R); T[:3, :3] = R; T[:3, 3] = at - R @ J[b]; M[b] = T
    at = lambda b, p: M[b][:3, :3] @ p + M[b][:3, 3]
    ln = math.radians(P['lean'])
    rx = lambda a: np.array(Matrix.Rotation(a, 3, 'X')); ry = lambda a: np.array(Matrix.Rotation(a, 3, 'Y')); rz = lambda a: np.array(Matrix.Rotation(a, 3, 'Z'))
    put('pelvis', rx(ln * .45 + (math.radians(-8) if P['sit'] else 0)), P['root'])
    put('chest', rx(ln), at('pelvis', J['chest']))
    hp, hy, hr = (math.radians(a) for a in P['head'])
    put('neck', rx(ln * .6 + hp * .4) , at('chest', J['neck']))
    put('head', rz(hy) @ rx(hp + ln * .25) @ ry(hr), at('neck', J['head'] - V(0, 0, DROP)))
    for s, n, wt, pl, cu in ((1, 'L', P['wl'], P['pl'], P['curl'][0]), (-1, 'R', P['wr'], P['pr'], P['curl'][1])):
        m = V(s, 1, 1); sh = at('chest', J['upperarm_' + n]); wt = np.array(wt, float)
        # the shoulder lifts with a raised arm
        if wt[2] > sh[2]: sh = sh + V(-.05 * s, 0, .13)
        el, wr = two_bone(sh, wt, UP, FO, pl)
        put('upperarm_' + n, aim(ARM * m, el - sh), sh)
        Rf = np.array(aim(ARM * m, wr - el))
        # palms: turn the hand about the forearm so the palms face each other / the thighs
        put('forearm_' + n, Rf, el)
        f = (wr - el) / np.linalg.norm(wr - el); Rh0 = Rf
        if 'hdir' in P: h = V(P['hdir'][0] * s, *P['hdir'][1:]); h /= np.linalg.norm(h); Rh0 = np.array(aim(f, h)) @ Rf
        put('hand_' + n, Rf, wr)
        palm = Rf @ (V(-math.cos(A), 0, -math.sin(A)) * m)  # rest palm normal (faces the thigh)
        want = V(-s, -.15, 0) if not (P['sit'] and wt[2] < 2.5) else V(0, -.25, -1)
        if P['curl'][0] > 80: want = V(-s * .4, -1, 0)
        if wt[2] > 6: want = V(-s * .25, -1, 0)
        side = P.get('palm') if P.get('palm') is not None and (len(P['palm']) and (P['palm'][0] == 0 or s < 0)) else P.get('palmr') if s < 0 else None
        if side is not None: want = V(*side)
        a = palm - f * (palm @ f); b = want - f * (want @ f)
        if np.linalg.norm(b) > .1:
            a /= np.linalg.norm(a); b /= np.linalg.norm(b)
            ang = math.atan2(np.cross(a, b) @ f, a @ b)
            tw = lambda k: np.array(Quaternion(Vector(f), ang * k).to_matrix())
            put('forearm_' + n, tw(.35) @ Rf, el)
            if 'hdir' in P:
                f = h; palm = Rh0 @ (V(-math.cos(A), 0, -math.sin(A)) * m); a = palm - f * (palm @ f); w2 = V(-s, 0, 0) if side is None else V(*side); b = w2 - f * (w2 @ f); a /= np.linalg.norm(a); b /= np.linalg.norm(b)
                ang = math.atan2(np.cross(a, b) @ f, a @ b); tw = lambda k: np.array(Quaternion(Vector(f), ang * k).to_matrix())
            put('hand_' + n, tw(1) @ Rh0, wr); palm = tw(1) @ palm
        ax = np.cross(f, palm); Rh = M['hand_' + n][:3, :3]
        put('fingers_' + n, np.array(Quaternion(Vector(ax), math.radians(cu)).to_matrix()) @ Rh, at('hand_' + n, J['fingers_' + n]))
        hip = at('pelvis', J['thigh_' + n])
        if P['sit']:
            kn, an = two_bone(hip, V(P['knees'] * s, P['feet'] - .1, .34), TH, SH, (0.1 * s, -1, 1.2))
        else:
            st = P.get('step', 0) * s
            kn, an = two_bone(hip, V(.36 * s, .06, .32) if not st else V(.3 * s, -.62, .95) if st > 0 else V(.3 * s, .5, .4), TH, SH, (0, -1, 0))
        put('thigh_' + n, aim(J['shin_' + n] - J['thigh_' + n], kn - hip), hip)
        put('shin_' + n, aim(J['foot_' + n] - J['shin_' + n], an - kn), kn)
        put('foot_' + n, rz(math.radians(9 * s)), an)
    return np.stack([M[b] for b in BONES])


def skin(v, w, mats):
    h = np.concatenate([v, np.ones((len(v), 1))], 1)
    return np.einsum('vb,bij,vj->vi', w, mats, h)[:, :3]


# ── one person ───────────────────────────────────────────────────────────────────────────────
def trunk(P, grow):
    wd, be = P['wide'], P['belly']; f = P.get('fem')
    rows = [(2.86, .46, .32, .05), (3.05, .53, .39, .06), (3.3, .55, .41, .04), (3.62, .49, .37, .02), (3.95, .485, .37, .0), (4.3, .54, .41, -.01), (4.58, .585, .39, .02), (4.78, .56, .32, .04), (4.92, .4, .25, .05), (5.05, .22, .21, .05)]
    pts = []; rad = []
    for z, hx, hy, cy in rows:
        b = be * math.exp(-((z - 3.62) / .42) ** 2)
        if f:
            hx *= 1.0 + .09 * math.exp(-((z - 3.15) / .3) ** 2) - .09 * math.exp(-((z - 3.8) / .25) ** 2)
            bust = .09 * math.exp(-((z - 4.3) / .2) ** 2)
        else: bust = 0
        pts.append((0, cy - b * .55 - bust * .5, z)); rad.append((hx * wd + b * .4 + grow, hy * (wd * .6 + .4) + b * .7 + bust * .6 + grow))
    return loft(pts, rad, 24, 2.35)


def arm(P, s, grow, end=UP + FO, cuff=0):
    k = .5 + .5 * P['wide'] - (.08 if P.get('fem') else 0)
    ts = [-.02, .12, .4, .75, .98, 1.15, 1.45, end]
    rs = [.225, .225, .2, .172, .155, .165, .14, .108]
    pts = [J['upperarm_L'] * V(s, 1, 1) + ARM * V(s, 1, 1) * t for t in ts]
    return loft(pts, [r * k + grow * (1 if t > .1 else .75) + cuff * (t / end) for r, t in zip(rs, ts)], 16)


def leg(P, s, grow):
    k = .6 + .4 * P['wide']
    rows = [(3.18, .29, .33), (2.9, .3, .34), (2.4, .265, .295), (1.95, .225, .245), (1.64, .195, .215), (1.2, .19, .21), (.7, .165, .18), (.28, .17, .185), (.14, .18, .2)]
    pts = [(s * (.25 + .05 * min(1, (3.18 - z) / 1.5)), .03 - .03 * math.sin((3.18 - z)) + (.05 if z < 1.3 else 0), z) for z, _, _ in rows]
    return loft(pts, [(a * k + grow, b * k + grow) for _, a, b in rows], 18)


def head_mesh(P):
    f = P.get('fem'); k = .95 if f else 1.0
    wide, tall, nose, cheek = P.get('face', (1, 1, 1, 1))
    jaw = (.9 if f else 1.0) * wide
    parts = [
        ball((0, .05, 5.6), (.255 * k, .325 * k, .29 * k)), ball((0, -.09, 5.5), (.222 * k, .215 * k, .27 * k)),
        ball((0, -.115, 5.36), (.185 * jaw, .185, .16)), ball((0, -.225, 5.245), (.085 * jaw, .075, .062)),
        ball((-.1 * wide, -.2, 5.42), (.085 * cheek, .08, .075 * cheek)), ball((.1 * wide, -.2, 5.42), (.085 * cheek, .08, .075 * cheek)),
        loft([(0, -.27, 5.575), (0, -.325, 5.5), (0, -.355, 5.435), (0, -.3, 5.405)], [(.026 * nose, .03 * nose), (.033 * nose, .036 * nose), (.052 * nose, .042 * nose), (.045 * nose, .02)], 10),
        ball((0, -.255, 5.615), (.165 * k, .055, .036)), ball((0, -.29, 5.325), (.068, .032, .032)),
        ball((-.262 * k, .04, 5.5), (.03, .062, .1), 10, 8), ball((.262 * k, .04, 5.5), (.03, .062, .1), 10, 8),
        loft([(0, .09, 4.86), (0, .07, 5.05), (0, .03, 5.3), (0, .02, 5.45)], [(.23, .22), (.188 * k, .195), (.178 * k, .19), (.17, .18)], 16),
    ]
    v, fa = remesh(parts, .021, 4, .5)
    # eye sockets
    for s in (-1, 1):
        d = np.linalg.norm((v - V(s * .098, -.285, 5.53)) / V(.07, .08, .042), axis=1)
        v[:, 1] += .03 * np.exp(-d * d) * (v[:, 1] < -.1)
    low = v[:, 2] < 5.5; v[low, 2] = 5.5 + (v[low, 2] - 5.5) * np.where(v[low, 2] > 5.0, tall, 1)
    return v, fa


def hand(s):
    m = V(s, 1, 1); o = J['hand_L']; ax = ARM; ac = V(0, -1, 0); th = V(math.cos(A), 0, math.sin(A))  # along, across (thumb side), back of the hand
    P = lambda a, b, c: tuple((o + ax * a + ac * b + th * c) * m)
    parts = [loft([P(-.1, 0, 0), P(.0, 0, 0), P(.12, .0, 0), P(.3, .0, 0), P(.36, 0, 0)], [(.085, .1), (.08, .1), (.062, .15), (.055, .165), (.03, .14)], 12)]
    for i, (b, l) in enumerate(((.115, .3), (.04, .34), (-.035, .32), (-.105, .25))):
        parts.append(loft([P(.28, b, 0), P(.33 + l * .5, b * 1.12, -.012), P(.33 + l, b * 1.16, -.045)], [.042, .038, .024], 8))
    parts.append(loft([P(.06, .1, -.02), P(.2, .22, -.05), P(.34, .27, -.08)], [.05, .042, .026], 8))
    return parts


def hair_mesh(P, kind):
    """Shells over the skull, cut away at the face."""
    def cut(v, f, front, low):
        # keep the back and top; a hairline over the brow and in front of the ears
        bad = (v[:, 1] < front + .5 * np.clip(5.72 - v[:, 2], 0, 1) + 0 * v[:, 0]) & (v[:, 2] < 5.73) | (v[:, 2] < low) & (v[:, 1] < .5)
        return drop_faces(v, f, bad)
    if kind in ('short', 'long', 'pony', 'horseshoe', 'bob', 'messy'):
        g = {'short': .032, 'long': .05, 'pony': .03, 'horseshoe': .022, 'bob': .055, 'messy': .062}[kind]
        parts = [ball((0, .055, 5.615), (.262 + g, .33 + g, .298 + g), 24, 16)]
        if kind == 'long':
            parts.append(loft([(0, .16, 5.6), (0, .24, 5.3), (0, .27, 5.0), (0, .25, 4.72), (0, .24, 4.55)], [(.3, .2), (.33, .17), (.36, .13), (.34, .1), (.2, .05)], 18))
            for s in (-1, 1): parts.append(loft([(s * .24, -.02, 5.62), (s * .285, -.03, 5.35), (s * .3, -.08, 5.05), (s * .27, -.16, 4.8)], [(.06, .12), (.06, .12), (.07, .11), (.04, .06)], 10))
        if kind == 'bob':
            parts.append(loft([(0, .12, 5.65), (0, .17, 5.4), (0, .17, 5.2), (0, .15, 5.1)], [(.31, .24), (.345, .24), (.35, .22), (.28, .16)], 18))
        if kind == 'pony':
            parts.append(loft([(0, .34, 5.75), (0, .47, 5.68), (0, .5, 5.4), (0, .44, 5.1), (0, .42, 5.0)], [.05, .085, .1, .07, .02], 12))
        v, f = remesh(parts, .03, 3)
        v = v + (rng.normal(size=(len(v), 1)) * .006) * V(1, 1, 1)
        nz = np.sin(v[:, 0] * 46) * np.cos(v[:, 2] * 9 + v[:, 1] * 12) * (.03 if kind == 'messy' else .012)
        if kind == 'messy': v[:, 2] += np.sin(v[:, 0] * 31 + v[:, 1] * 23) * .03 * (v[:, 2] > 5.6)
        if kind == 'horseshoe': v, f = drop_faces(v, f, v[:, 2] > 5.66); nz = np.zeros(len(v))
        v[:, 1] += nz; v[:, 0] += nz * .4
        return cut(v, f, -.2 if kind not in ('short', 'messy') else -.22, 4.4 if kind == 'long' else 5.0 if kind == 'bob' else 5.33)
    return None


def hat_mesh(kind):
    if kind == 'back':
        v, f = hat_mesh('cap'); c = V(0, .045, 0); return (v - c) * V(-1, -1, 1) + c, f
    if kind == 'flat':
        v, f = ball((0, .02, 5.74), (.31, .4, .16), 24, 12); v, f = drop_faces(v, f, v[:, 2] < 5.68)
        b, bf = loft([(0, -.2, 5.7), (0, -.36, 5.7), (0, -.46, 5.67)], [(.23, .03), (.21, .025), (.12, .014)], 14)
        return join([(v, f), (b, bf)])
    if kind == 'cap':
        v, f = ball((0, .045, 5.63), (.292, .355, .31), 24, 16)
        v, f = drop_faces(v, f, v[:, 2] < 5.66)
        b, bf = loft([(0, -.2, 5.7), (0, -.4, 5.7), (0, -.56, 5.665), (0, -.62, 5.64)], [(.24, .02), (.25, .018), (.2, .014), (.1, .01)], 16)
        return join([(v, f), (b, bf)])
    v, f = ball((0, .06, 5.63), (.298, .36, .345), 28, 18)
    v[:, 2] += .05 * smooth((v[:, 2] - 5.75) / .2)
    v, f = drop_faces(v, f, v[:, 2] < 5.62)
    parts = [(v, f), loft([(0, .055, 5.63), (0, .055, 5.665), (0, .055, 5.79), (0, .055, 5.81)], [(.305, .366), (.322, .383), (.318, .38), (.29, .35)], 28), ball((0, .08, 6.07), (.085, .085, .08), 12, 8)]
    return join(parts)


def tidy_edges(v, f, turns=14):
    """Cut edges (hem, cuffs, collar) run smooth instead of along the voxels' steps."""
    n = {}
    for q in f:
        for a, b in zip(q, q[1:] + q[:1]): n[(a, b)] = n.get((a, b), 0) + 1
    nb = {}
    for a, b in n:
        if (b, a) not in n: nb.setdefault(a, set()).add(b); nb.setdefault(b, set()).add(a)
    ring = [i for i in nb if len(nb[i]) == 2]; ij = np.array([list(nb[i]) for i in ring])
    for _ in range(turns): v[ring] = v[ring] * .4 + v[ij].mean(1) * .6
    return v, f


def garment(P):
    top, L = P['top'], P['loose']
    long = {'jersey': 2.72, 'hoodie': 2.95, 'coat': 2.55, 'suit': 2.62, 'tee': 2.85, 'flannel': 2.7}[top]
    cuff = {'jersey': .1, 'hoodie': .02, 'coat': .04, 'suit': .015, 'tee': .16, 'flannel': .02}[top]
    tv, tf = trunk(P, L)
    # the shell hangs straight from the chest, down past the hips
    low = tv[:, 2] < 4.2
    kx = np.interp(tv[:, 2], [2.8, 4.2], [1.05, 1.0]); tv[low, 0] *= kx[low]
    z0 = tv[:, 2].min(); tv[tv[:, 2] < 3.0, 2] -= 0
    ext = tv.copy()
    bot = tv[:, 2] < z0 + .02; ext[bot, 2] = long - .15
    arms = [arm(P, s, L * .62, UP + FO + .12, cuff) for s in (1, -1)]
    v, f = remesh([(ext, tf)] + arms, .072, 4)
    p = v * V(1, 1, 1); ax = np.abs(p) * V(1, 0, 0) + p * V(0, 1, 1)
    t = (ax - J['upperarm_L']) @ ARM; inarm = (ax[:, 0] > .75) & ((ax - J['upperarm_L']) @ V(math.cos(A), 0, math.sin(A)) > -.36)
    bad = (v[:, 2] < long) & ~inarm | (inarm & (t > (.72 if top == 'tee' else UP + FO + .0))) | ((v[:, 2] > 4.98) & (np.abs(v[:, 0]) < .34))
    return tidy_edges(*drop_faces(v, f, bad), 5)


def hood(P):
    v, f = remesh([ball((0, .3, 4.98), (.33, .17, .22)), ball((-.22, .12, 5.0), (.12, .2, .12)), ball((.22, .12, 5.0), (.12, .2, .12))], .05, 4)
    return v, f


def collar(P):
    h = {'coat': .24, 'suit': .1, 'flannel': .08}[P['top']]
    return loft([(0, .06, 4.9), (0, .05, 5.0), (0, .03, 5.0 + h)], [(.36, .32), (.29, .28), (.25, .27)], 18)


def scarf():
    ring = [(.29 * math.cos(a), .03 + .3 * math.sin(a), 5.02 + .03 * math.sin(2 * a)) for a in np.linspace(0, 2 * math.pi, 13)[:-1]]
    parts = [loft([ring[i], tuple((np.array(ring[i]) + ring[(i + 1) % 12]) / 2), ring[(i + 1) % 12]], [.1, .105, .1], 10) for i in range(12)]
    parts.append(loft([(.13, -.3, 5.02), (.16, -.47, 4.7), (.17, -.53, 4.3), (.18, -.53, 3.85)], [(.1, .05), (.15, .045), (.16, .04), (.16, .035)], 12))
    parts.append(loft([(-.02, -.32, 5.0), (-.05, -.5, 4.7), (-.07, -.56, 4.35)], [(.1, .05), (.15, .045), (.16, .035)], 12))
    return remesh(parts, .04, 2)


def props():
    """(region, verts about its own middle, faces) of what he may have in his hands."""
    cup, cf = loft([(0, 0, -.27), (0, 0, .27)], [.115, .16], 10)
    def box(x, y, z):
        v = np.array([(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)], float) / 2
        # (its own corners a side, so the flat faces stay flat)
        q = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        return np.concatenate([v[list(k)] for k in q]), [tuple(range(i * 4, i * 4 + 4)) for i in range(6)]
    return [('cup', cup, cf), ('phone', *box(.25, .035, .5)), ('sign', *box(2.2, .04, 1.35))]


def place_props(name, pose, P, mats):
    """Rotation and place of a prop in this pose, or None."""
    M = dict(zip(BONES, mats)); at = lambda b, p: M[b][:3, :3] @ p + M[b][:3, 3]
    mR, mL = V(-1, 1, 1), V(1, 1, 1)
    grip = lambda b, m: at(b, J[b] + ARM * m * .2 + V(-math.cos(A), 0, -math.sin(A)) * m * .17)
    rx = lambda a: np.array(Matrix.Rotation(math.radians(a), 3, 'X'))
    if name == 'cup' and pose in ('drink', 'cup', 'cheer2'): return rx(-38 if pose == 'drink' else 0), grip('hand_R', mR)
    if name == 'phone' and pose == 'phone': return rx(-52), grip('hand_L', mL)
    if name == 'phone' and pose == 'film': return rx(0) @ np.array(Matrix.Rotation(math.radians(90), 3, 'Y')), (grip('hand_L', mL) + grip('hand_R', mR)) / 2 + V(0, -.04, .1)
    if name == 'sign' and pose == 'sign': return rx(-6), (at('hand_L', J['hand_L']) + at('hand_R', J['hand_R'])) / 2 + V(0, -.2, .62)
    return None


def build(name, P):
    t0 = time.time()
    parts = []  # (region, low verts, low faces, weights, hi verts for normals or None)
    def add(region, v, f, kind, tris):
        lv, lf = decimate(v, f, tris)
        parts.append(dict(region=REG[region], v=lv, f=lf, w=weights(lv, kind), hi=(v, f, weights(v, kind))))
    hk = P.get('head', 1); big = lambda v: J['head'] + (v - J['head']) * hk
    hv, hf = head_mesh(P); add('face', big(hv), hf, 'head', 760)
    if P['top'] == 'tee':
        for s in (1, -1): v, f = arm(P, s, 0); add('skin', v, f, 'arm', 200)
    for s in (1, -1):
        v, f = remesh(hand(s), .024, 2); add('skin', v, f, 'hand', 230)
    legs = [leg(P, s, .045) for s in (1, -1)] + [ball((0, .05, 3.05), (.5 * P['wide'], .4, .3), 20, 12)]
    v, f = remesh(legs, .06, 3)
    # creases at the knee and over the shoe
    n = np.sin(v[:, 2] * 27 + 2.1 * np.sin(v[:, 0] * 9 + v[:, 1] * 7)); k = np.exp(-((v[:, 2] - 1.66) / .35) ** 2) + 1.2 * np.exp(-((v[:, 2] - .35) / .25) ** 2) + .25
    c = np.stack([np.sign(v[:, 0]) * .3, 0 * v[:, 0], v[:, 2]], 1); r = v - c; r[:, 2] = 0; r /= np.linalg.norm(r, axis=1)[:, None] + 1e-6
    v = v + r * (n * k * .016)[:, None]
    add('pants', v, f, 'legs', 620)
    for s in (1, -1):
        v, f = remesh([ball((s * .31, -.05, .15), (.15, .3, .13)), ball((s * .315, -.26, .11), (.145, .2, .1)), ball((s * .3, .12, .18), (.13, .15, .15)), loft([(s * .31, -.1, .02), (s * .31, -.1, .07)], [(.16, .42), (.16, .42)], 16)], .04, 2)
        add('shoe', v, f, 'legs', 110)
    if P['hair'] != 'bald':
        v, f = hair_mesh(P, P['hair'])
        if P.get('hat'): v, f = drop_faces(v, f, v[:, 2] > 5.71)
        add('hair', big(v), f, 'head', 420 if P['hair'] == 'long' else 260)
    if P.get('hat'): v, f = hat_mesh(P['hat']); add('hat', big(v), f, 'head', 260)
    chest_w = lambda v: np.eye(len(BONES))[np.full(len(v), BI['chest'])]
    if P['top'] in ('hoodie',): v, f = hood(P); add('shirt', v, f, 'trunk', 150); parts[-1]['w'] = chest_w(parts[-1]['v']); h = parts[-1]['hi']; parts[-1]['hi'] = (h[0], h[1], chest_w(h[0]))
    if P.get('scarf'): v, f = scarf(); add('scarf', v, f, 'trunk', 260); parts[-1]['w'] = chest_w(parts[-1]['v']); h = parts[-1]['hi']; parts[-1]['hi'] = (h[0], h[1], chest_w(h[0]))
    if P['top'] in ('jersey', 'tee', 'hoodie'):
        # the ribbed neck: without it one looks down inside the shirt
        ring = [(.27 * math.cos(a), .06 + .25 * math.sin(a), 4.95 + .07 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 21)[:-1]]
        v, f = remesh([loft([ring[i], ring[(i + 1) % 20]], [.055, .055], 8) for i in range(20)], .03, 1); add('shirt', v, f, 'trunk', 120)
        parts[-1]['w'] = chest_w(parts[-1]['v']); h = parts[-1]['hi']; parts[-1]['hi'] = (h[0], h[1], chest_w(h[0]))
    if P['top'] in ('coat', 'suit', 'flannel'): v, f = collar(P); add('shirt', v, f, 'trunk', 110); parts[-1]['w'] = chest_w(parts[-1]['v']); h = parts[-1]['hi']; parts[-1]['hi'] = (h[0], h[1], chest_w(h[0]))
    gv, gf = garment(P)
    lv, lf = decimate(gv, gf, 1500 if P['top'] == 'jersey' else 1300)
    parts.append(dict(region=REG['shirt'], v=lv, f=lf, w=None, cloth=(gv, gf)))
    for i, (pn, v, f) in enumerate(props()): parts.append(dict(region=REG[pn], v=v + V(3 + i, 0, 0), own=v, f=f, w=None, prop=pn))
    kd = KDTree(len(gv)); [kd.insert(p, i) for i, p in enumerate(gv)]; kd.balance()
    near = [kd.find_n(p, 4) for p in lv]

    # collider: trunk, arms, legs and hands as they are under the clothes
    tv, tf = trunk(P, .0); av, af = join([arm(P, s, 0) for s in (1, -1)])
    tw = np.zeros((len(tv), len(BONES))); c = smooth((tv[:, 2] - 3.35) / .75); tw[:, BI['chest']] = c; tw[:, BI['pelvis']] = 1 - c
    cv, cf = join([(tv, tf), (av, af)]); cw = np.concatenate([tw, weights(av, 'arm')])
    lgv, lgf = join([leg(P, s, .05) for s in (1, -1)]); lgw = weights(lgv, 'legs')
    off = len(cv); cv = np.concatenate([cv, lgv]); cf = cf + [tuple(i + off for i in q) for q in lgf]; cw = np.concatenate([cw, lgw])
    gw = weights(gv, 'trunk')
    poses = {}
    for pn, Pz in POSES.items():
        mats = pose_mats(Pz)
        sim = drape(P, gv, gf, gw, cv, cf, cw, mats)
        lows = []; nrms = []
        for q in parts:
            if 'prop' in q:
                where = place_props(q['prop'], pn, Pz, mats)
                if where is None: lows.append(np.tile(mats[BI['pelvis']][:3, :3] @ J['pelvis'] + mats[BI['pelvis']][:3, 3], (len(q['own']), 1))); nrms.append(np.tile(V(0, 0, 1), (len(q['own']), 1)))
                else: d = q['own'] @ where[0].T + where[1]; lows.append(d); nrms.append(normals(d, q['f']))
            elif 'cloth' in q:
                d = np.zeros_like(q['v'])
                hn = normals(sim, gf); ln = np.zeros_like(d)
                for i, nb in enumerate(near):
                    ws = np.array([1 / (b[2] + 1e-4) for b in nb]); ws /= ws.sum(); ids = [b[1] for b in nb]
                    # (the low vertex keeps its own offset from the skin points round it, turned by nothing: it is tiny)
                    d[i] = ws @ sim[ids]; ln[i] = ws @ hn[ids]
                lows.append(d); nrms.append(ln)
            else:
                lows.append(skin(q['v'], q['w'], mats))
                h = q['hi']; hp = skin(h[0], h[2], mats); hn = normals(hp, h[1])
                if 'nn' not in q:
                    k2 = KDTree(len(h[0])); [k2.insert(p, i) for i, p in enumerate(h[0])]; k2.balance(); q['nn'] = [k2.find(p)[1] for p in q['v']]
                nrms.append(hn[q['nn']])
        co = np.concatenate(lows); no = np.concatenate(nrms); no /= np.linalg.norm(no, axis=1)[:, None] + 1e-9
        # (a child sits on the front of the seat, not down in it)
        poses[pn] = (co * P['h'] + V(0, 0, .42 if P.get('kid') and Pz['sit'] else 0), no)
    v0 = np.concatenate([q['v'] for q in parts]); faces = []; reg = []; o = 0
    for q in parts:
        for t in q['f']: faces += [(t[0] + o, t[k] + o, t[k + 1] + o) for k in range(1, len(t) - 1)]
        reg += [q['region']] * len(q['v']); o += len(q['v'])
    for pn, (co, no) in list(poses.items()): poses[pn] = (co, no, sky(co, no, faces))
    print(f'{name}: {len(v0)} verts {len(faces)} tris, {time.time() - t0:.0f}s', flush=True)
    return dict(name=name, rest=v0, reg=np.array(reg), faces=np.array(faces), poses=poses, spec=P)


def normals(v, f):
    n = np.zeros_like(v); a = np.array([q[:3] for q in f]); e = np.cross(v[a[:, 1]] - v[a[:, 0]], v[a[:, 2]] - v[a[:, 0]])
    m = max(len(q) for q in f)
    for k in range(m):
        ix = np.array([q[k] if k < len(q) else -1 for q in f]); ok = ix >= 0; np.add.at(n, ix[ok], e[ok])
    return n / (np.linalg.norm(n, axis=1)[:, None] + 1e-9)


DIRS = np.array([(math.cos(i * 2.39996) * math.sqrt(1 - z * z), math.sin(i * 2.39996) * math.sqrt(1 - z * z), z) for i, z in ((i, 1 - (i + .5) / 20) for i in range(20))])
def sky(co, no, faces):
    """Share of the hemisphere above the skin a vertex sees past his own body."""
    bvh = BVHTree.FromPolygons([Vector(p) for p in co], [tuple(int(i) for i in t) for t in faces]); out = np.empty(len(co))
    for i in range(len(co)):
        n = no[i]; t = np.cross(n, V(.3, .5, .8)); t /= np.linalg.norm(t); b = np.cross(n, t); o = Vector(co[i] + n * .012); free = 0
        for d in DIRS:
            w = t * d[0] + b * d[1] + n * d[2]
            hit = bvh.ray_cast(o, Vector(w), 1.6)
            free += 1 if hit[0] is None else min(1, hit[3] / 1.6) ** 2
        out[i] = free / len(DIRS)
    return out


def drape(P, gv, gf, gw, cv, cf, cw, mats):
    """The garment hung on the posed body: it starts where plain skinning puts it, remembers the size it was cut to (the
    A-pose), and gravity, the body under it and the slack in it make the folds."""
    sc = bpy.context.scene; N = 14 if P['top'] == 'suit' else 26
    sc.frame_start = 1; sc.frame_end = N; sc.frame_set(1)
    col = make_obj('body', skin(cv, cw, mats), cf); cl = make_obj('cloth', gv, gf)
    cl.shape_key_add(name='Basis'); k = cl.shape_key_add(name='posed'); k.data.foreach_set('co', skin(gv, gw, mats).ravel()); k.value = 1
    col.modifiers.new('c', 'COLLISION'); col.collision.thickness_outer = .03; col.collision.cloth_friction = 8; col.collision.damping = .8; col.collision.use_culling = True
    g = cl.vertex_groups.new(name='pin')
    # held at the collar; the sleeves are only led along
    p = np.abs(gv) * V(1, 0, 0) + gv * V(0, 1, 1)
    d = np.linalg.norm(p - V(.2, .04, 4.96), axis=1); pin = np.clip(1.25 - d / .3, 0, 1)
    t = (p - J['upperarm_L']) @ ARM; pin = np.maximum(pin, np.where((t > UP + FO - .2) & (p[:, 0] > .8), .3, 0)); pin = np.maximum(pin, np.where((p[:, 0] > .62) & (t > .1), .06, 0))
    if P['top'] == 'suit': pin = np.maximum(pin, .35)
    for i in range(len(gv)):
        if pin[i] > 0: g.add([i], float(pin[i]), 'REPLACE')
    m = cl.modifiers.new('cl', 'CLOTH'); s = m.settings
    s.rest_shape_key = cl.data.shape_keys.key_blocks['Basis']
    s.quality = 6; s.mass = .25; s.vertex_group_mass = 'pin'; s.pin_stiffness = 6; s.air_damping = 2
    st = {'jersey': (14, .35), 'hoodie': (16, .9), 'coat': (20, 3.0), 'suit': (30, 4), 'tee': (14, .4), 'flannel': (18, 1.4)}[P['top']]
    s.tension_stiffness = s.compression_stiffness = st[0]; s.shear_stiffness = st[0] * .4; s.bending_stiffness = st[1]
    s.effector_weights.gravity = 3.0  # (feet for metres)
    m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .02; m.collision_settings.use_self_collision = False
    m.point_cache.frame_start = 1; m.point_cache.frame_end = N
    for f in range(1, N + 1): sc.frame_set(f)
    out, _ = evaluated(cl)
    if '--debug' in argv: DEBUG.append((out, gf)); DEBUG.append((skin(cv, cw, mats), cf))
    if (~np.isfinite(out).all(1) | (np.linalg.norm(np.nan_to_num(out), axis=1) > 12)).any(): print('  cloth blew up'); out = skin(gv, gw, mats)
    for ob in (col, cl): bpy.data.objects.remove(ob, do_unlink=True)
    for me in [x for x in bpy.data.meshes if not x.users]: bpy.data.meshes.remove(me)
    return out


def write(people):
    """'PPL1', header length, JSON, then per person: index u16, rest i16x4 (w = region), per pose position i16x3, normal i8x3 + sky u8."""
    yup = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    blob = b''; hdr = dict(version=2, scale=4096, poses=list(POSES), people=[])
    def put(a):
        nonlocal blob
        o = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return o
    for q in people:
        i16 = lambda v: np.clip(np.rint(v * 4096), -32767, 32767).astype('<i2')
        r = np.concatenate([i16(yup(q['rest'])), q['reg'][:, None].astype('<i2')], 1)
        e = dict(name=q['name'], verts=len(q['rest']), tris=len(q['faces']), index=put(q['faces'].astype('<u2')), rest=put(r), pos=0, nrm=0, spec={k: v for k, v in q['spec'].items()})
        e['pos'] = put(np.concatenate([i16(yup(q['poses'][p][0])) for p in POSES]))
        e['nrm'] = put(np.concatenate([np.concatenate([np.rint(yup(q['poses'][p][1]) * 127).astype('i1').view('u1'), np.rint(q['poses'][p][2][:, None] * 255).astype('u1')], 1) for p in POSES]))
        hdr['people'].append(e)
    h = json.dumps(hdr, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    open(OUT, 'wb').write(b'PPL1' + struct.pack('<I', len(h)) + h + blob)
    print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')


def preview(people, d):
    os.makedirs(d, exist_ok=True); sc = bpy.context.scene
    col = {0: (.03, .12, .45), 1: (.6, .36, .26), 2: (.07, .04, .025), 3: (.04, .05, .09), 4: (.03, .03, .03), 5: (.5, .35, .03), 6: (.6, .36, .26), 7: (.8, .8, .8), 8: (.02, .02, .02), 9: (.8, .78, .7), 10: (.5, .05, .05)}
    mats = []
    for r in range(11):
        m = bpy.data.materials.new(f'r{r}'); m.use_nodes = True; b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'); b.inputs['Base Color'].default_value = (*col[r], 1); b.inputs['Roughness'].default_value = .8; mats.append(m)
    x = 0; n = len(POSES)
    for k, q in enumerate(people):
        for i, p in enumerate(POSES):
            ob = make_obj('p', q['poses'][p][0], [tuple(int(a) for a in t) for t in q['faces']])
            for m in mats: ob.data.materials.append(m)
            ob.data.polygons.foreach_set('material_index', [int(q['reg'][t[0]]) for t in q['faces']]); ob.data.polygons.foreach_set('use_smooth', [True] * len(q['faces']))
            ob.location = (i * 2.5, k * 0, -k * 7.4); ob.rotation_euler = (0, 0, math.radians(float(opt('--turn', '25'))))
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; W, H = n * 2.5, len(people) * 7.4; cam.data.ortho_scale = max(W, H)
    cam.location = ((n - 1) * 1.25, -40, 3.4 - (len(people) - 1) * 3.7); cam.rotation_euler = (math.radians(90), 0, 0)
    for rot, e in (((40, 20, 0), 3.2), ((60, -50, 0), 1.0)):
        l = bpy.data.objects.new('l', bpy.data.lights.new('l', 'SUN')); l.data.energy = e; l.rotation_euler = [math.radians(a) for a in rot]; sc.collection.objects.link(l)
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND').inputs[0].default_value = (.25, .27, .3, 1)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.device = 'CPU'
    k = 150 / 2.5; sc.render.resolution_x = int(W * k); sc.render.resolution_y = int(H * k); sc.render.filepath = os.path.join(d, 'people.png'); bpy.ops.render.render(write_still=True)


DEBUG = []
bpy.ops.wm.read_factory_settings(use_empty=True)
cast = {k: v for k, v in CAST.items() if not ONLY or k in ONLY.split(',')}
done = [build(k, v) for k, v in cast.items()]
write(done)
if PREVIEW: preview(done, PREVIEW)
