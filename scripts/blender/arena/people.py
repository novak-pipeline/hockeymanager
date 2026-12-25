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
# (measures of a man of 5.9 ft: upper arm 1.06, forearm .86, hand .62 by .28; round the upper arm 1.05, the wrist .56; shoulders 1.6 over the muscle)
UP, FO, TH, SH = 1.06, 0.86, 1.42, 1.32
J = {'pelvis': V(0, .03, 3.2), 'chest': V(0, .02, 3.95), 'neck': V(0, .05, 4.98), 'head': V(0, 0, 5.24)}
FINGERS = ((.103, .29), (.035, .325), (-.033, .305), (-.097, .24))
DROP = .165  # the head sits this much lower on its neck when posed
for s, n in ((1, 'L'), (-1, 'R')):
    m = V(s, 1, 1)
    J['upperarm_' + n] = V(.53, .04, 4.645) * m
    J['forearm_' + n] = J['upperarm_' + n] + ARM * m * UP
    J['hand_' + n] = J['forearm_' + n] + ARM * m * FO
    # each finger has a knuckle and a middle joint, the thumb one: (across, length)
    for i, (b, l) in enumerate(FINGERS):
        J[f'fa{i}_' + n] = (J['hand_L'] + ARM * .3 + V(0, -b, 0)) * m if s > 0 else J[f'fa{i}_L'] * m
        J[f'fb{i}_' + n] = (J['hand_L'] + ARM * (.3 + .44 * l) + V(0, -b * 1.05, 0)) * m if s > 0 else J[f'fb{i}_L'] * m
    J['th_' + n] = (J['hand_L'] + ARM * .08 + V(0, -.1, 0)) * m
    J['thigh_' + n] = V(.27, .03, 3.06) * m
    J['shin_' + n] = V(.29, .0, 1.64) * m
    J['foot_' + n] = V(.3, .05, .32) * m
BONES = list(J)
J0 = {k: v.copy() for k, v in J.items()}
def shoulders(P):
    """The arms hang from where his own shoulders are: further out on a broad man, closer in on a slight one."""
    d = .53 * .65 * (P['wide'] - 1)
    for b in J:
        if b[:-2] in ('upperarm', 'forearm', 'hand', 'th') or b[:2] in ('fa', 'fb'): J[b] = J0[b] + V(d if b[-1] == 'L' else -d, 0, 0)
PARENT = {'pelvis': None, 'chest': 'pelvis', 'neck': 'chest', 'head': 'neck'}
for n in 'LR':
    PARENT.update({'upperarm_' + n: 'chest', 'forearm_' + n: 'upperarm_' + n, 'hand_' + n: 'forearm_' + n, 'th_' + n: 'hand_' + n, **{f'fa{i}_' + n: 'hand_' + n for i in range(4)}, **{f'fb{i}_' + n: f'fa{i}_' + n for i in range(4)},
                   'thigh_' + n: 'pelvis', 'shin_' + n: 'thigh_' + n, 'foot_' + n: 'shin_' + n})

# ── poses: root (pelvis position), trunk lean, head pitch / yaw / roll, wrist targets, elbow poles, knees and ankles, finger curl ──
SITP = V(0, .52, 1.9)
def sit(lean=-6, head=(4, 0, 0), wl=None, wr=None, pl=(1, .5, -.6), pr=(-1, .5, -.6), curl=(35, 35), knees=.42, feet=-.72, root=SITP, **k):
    return dict(root=root, lean=lean, head=head, wl=wl if wl is not None else (.34, -.42, 2.32), wr=wr if wr is not None else (-.36, -.3, 2.3), pl=pl, pr=pr, curl=curl, sit=True, knees=knees, feet=feet, **k)
def stand(lean=3, head=(2, 0, 0), root=V(0, .1, 3.16), wl=(.7, -.12, 2.79), wr=(-.7, -.12, 2.79), pl=(.35, 1, 0), pr=(-.35, 1, 0), curl=(30, 30), **k):
    return dict(root=root, lean=lean, head=head, wl=wl, wr=wr, pl=pl, pr=pr, curl=curl, sit=False, **k)
STAIR = (1.4, .625)  # one tread: how deep, how high (arenaFit.ts buildAisles)
def climb(way, i, h=1):
    # (h: he is made that much smaller afterwards, the stairs are not)
    run, rise = STAIR[0] / h, STAIR[1] / h; k = rise / run * (1 if way == 'up' else -1); left = i < 2; both = i % 2 == 0
    # (d ft in front of him the tread is d * k higher; pitch: + = toes down)
    at = lambda x, d, lift=0, pitch=0: ((x, -d, .32 + d * k + lift), pitch)
    if both: front, back = (at(.2, run / 2), at(.24, -run / 2, .2, 24)) if way == 'up' else (at(.2, run / 2, .1, 14), at(.24, -run / 2, .14, 18))
    else: front, back = at(.2, 0), at(.27, .12, .62 if way == 'up' else .34, 16)
    # (which foot leads: the left in A and B)
    l, r = (front, back) if left else (back, front); m = lambda q: ((-q[0][0], *q[0][1:]), q[1]); a = (.5 if both else .1) * (-1 if left else 1)
    return stand(lean=15 if way == 'up' else 3, head=(4 if way == 'up' else 16, 0, 0), wl=(.68, -.1 - a, 2.84 + abs(a) * .2), wr=(-.68, -.1 + a, 2.84 + abs(a) * .2), pl=(.35, 1, 0), pr=(-.35, 1, 0),
                 root=V(0, .1 if way == 'up' else .02, (2.93 if both else 3.06) - (1 / h - 1) * .5), footl=l, footr=m(r), twist=a * 9)
POSES = {
    'sit': sit(wl=(.5, -.62, 2.4), wr=(-.2, -.4, 2.36), curl=(16, 42)),
    'cross': sit(lean=-4, head=(2, 14, 3), wl=(-.16, -.1, 2.66), wr=(.16, -.4, 2.57), pl=(1.6, .5, -.8), pr=(-1.6, .5, -.8), curl=(45, 45), hdir=(-.7, .5, -.55), palm=(0, 1, 0), feet=-.62),
    'lean': sit(lean=30, head=(-14, -8, 0), wl=(.12, -.92, 2.42), wr=(-.1, -.98, 2.5), pl=(1, 0, -.9), pr=(-1, 0, -.9), curl=(60, 60), knees=.5, feet=-.6),
    'phone': sit(lean=6, head=(26, 4, 0), wl=(.1, -.42, 2.72), wr=(-.34, -.4, 2.34), pl=(1, .2, -.8), curl=(55, 30)),
    'clapA': sit(lean=8, wl=(.36, -.42, 3.12), wr=(-.36, -.42, 3.12), curl=(17, 17), hdir=(-.1, -.75, .65)),
    'clapB': sit(lean=8, wl=(.09, -.5, 3.2), wr=(-.09, -.5, 3.2), curl=(17, 17), hdir=(-.1, -.75, .65)),
    'glum': sit(lean=22, head=(16, 0, 0), wl=(.2, -.62, 3.12), wr=(-.2, -.62, 3.12), pl=(.8, -.2, -1), pr=(-.8, -.2, -1), curl=(55, 55), knees=.5),
    'stand': stand(),
    'sclapA': stand(lean=5, wl=(.4, -.86, 4.62), wr=(-.4, -.86, 4.62), pl=(1, .2, -1), pr=(-1, .2, -1), curl=(17, 17), hdir=(-.1, -.45, .9)),
    'sclapB': stand(lean=5, wl=(.09, -.94, 4.72), wr=(-.09, -.94, 4.72), pl=(1, .2, -1), pr=(-1, .2, -1), curl=(17, 17), hdir=(-.1, -.45, .9)),
    'cheer': stand(lean=-5, head=(-8, 0, 0), wl=(.82, -.22, 6.42), wr=(-.74, -.3, 6.5), pl=(1, 0, .2), pr=(-1, 0, .2), curl=(28, 95)),
    'fist': stand(lean=2, head=(-2, -12, 0), wl=(.5, -.72, 4.02), wr=(-.68, -.38, 6.38), pl=(1, .5, -.6), pr=(-1, .1, .2), curl=(95, 95)),
    'dismay': stand(lean=4, head=(6, 0, 0), wl=(.33, .02, 5.86), wr=(-.33, .02, 5.86), pl=(1, -.2, .1), pr=(-1, -.2, .1), curl=(45, 45)),
    # (a cup, a phone and a sign are there only in the poses that hold them: see place_props)
    'drink': sit(lean=-4, head=(-12, 0, 0), wr=(-.17, -.3, 3.84), pr=(-1, -.3, -.7), curl=(35, 55), palm=(1, 0, 0)),
    'cup': sit(lean=2, head=(0, 6, 0), wr=(-.2, -.62, 2.86), pr=(-1, .2, -.8), curl=(35, 55), palm=(1, 0, 0)),
    'edge': sit(lean=36, head=(-24, 0, 0), wl=(.07, -1.02, 3.2), wr=(-.07, -1.0, 3.26), pl=(.7, 0, -1), pr=(-.7, 0, -1), curl=(70, 70), knees=.52, feet=-.55),
    'hold': sit(lean=2, head=(4, 0, 0), wl=(.32, .3, 4.52), wr=(-.32, .3, 4.52), pl=(1, -.2, .1), pr=(-1, -.2, .1), curl=(45, 45)),
    'bangA': stand(lean=9, head=(2, 0, 0), wl=(.72, -1.4, 5.05), wr=(-.6, -1.05, 5.3), pl=(1, .1, -.6), pr=(-1, .1, -.6), curl=(14, 14), hdir=(0, -.12, 1), palm=(0, -1, 0)),
    'bangB': stand(lean=9, head=(2, 0, 0), wl=(.72, -1.05, 5.3), wr=(-.6, -1.4, 5.05), pl=(1, .1, -.6), pr=(-1, .1, -.6), curl=(14, 14), hdir=(0, -.12, 1), palm=(0, -1, 0)),
    'flinch': stand(lean=-13, head=(10, 24, 6), wl=(.32, -.72, 5.0), wr=(-.26, -.66, 4.86), pl=(1, .1, -.8), pr=(-1, .1, -.8), curl=(18, 18), hdir=(-.2, -.1, 1), palm=(0, -1, 0)),
    'sign': stand(lean=-2, head=(-4, 0, 0), wl=(.86, -.42, 6.0), wr=(-.86, -.42, 6.0), pl=(1, 0, .1), pr=(-1, 0, .1), curl=(75, 75), palm=(0, -1, 0)),
    'cheer2': stand(lean=-3, head=(-8, 10, 0), wl=(.62, -.42, 6.45), wr=(-.42, -.82, 4.2), pl=(1, 0, .2), pr=(-1, .2, -.9), curl=(95, 55), palmr=(1, 0, 0)),
    'xstand': stand(lean=-2, head=(3, 8, 2), wl=(-.16, -.48, 3.87), wr=(.16, -.74, 3.79), pl=(1.6, .4, -.8), pr=(-1.6, .4, -.8), curl=(45, 45), hdir=(-.7, .5, -.55), palm=(0, 1, 0)),
    'shout': stand(lean=10, head=(-6, 0, 0), wl=(.16, -.98, 5.02), wr=(-.45, -1.75, 4.75), pl=(1, 0, -.6), pr=(-1, .1, -.5), curl=(40, 12), hdir=None),
    'film': stand(lean=0, head=(-2, 6, 0), wl=(.14, -.98, 5.2), wr=(-.13, -.98, 5.2), pl=(1, 0, -1), pr=(-1, 0, -1), curl=(60, 60), hdir=(-.35, -.4, .85)),
    # more ways to sit: chin in hand, an arm round the one on his left, turned to him, an ankle on the knee, knee over knee, slid down with the hands in the pockets
    'chin': sit(lean=25, head=(-2, -8, 7), wl=(.13, -.66, 3.2), wr=(.12, -.84, 2.5), pl=(.9, -.4, -1), pr=(-1, .1, -.6), curl=(78, 45), hl=(-.15, .12, 1), pal=(0, 1, .1), knees=.46, feet=-.62),
    'arm': sit(lean=-9, twist=8, head=(4, -4, -4), wl=(1.36, .4, 3.46), wr=(-.34, -.5, 2.38), pl=(.2, 1, -.5), curl=(34, 40), hl=(.85, -.5, -.25), pal=(0, -.4, -1), knees=.5),
    'half': sit(lean=5, twist=30, head=(3, 26, -5), wl=(.66, -.36, 2.4), wr=(-.05, -.72, 2.95), pr=(-1, .3, -.8), curl=(30, 26), hr=(.55, -.8, .25), par=(.3, .2, 1), knees=.46, feet=-.6),
    'legs': sit(lean=-13, head=(7, 0, 0), wl=(.68, -.28, 2.62), wr=(-.12, -.82, 2.66), curl=(30, 50), feet=-.8, legr=((.34, -.84, 2.34), (-1, -.5, .5))),
    'legs2': sit(lean=-4, head=(4, 5, 2), wl=(.24, -.68, 2.66), wr=(.02, -.72, 2.78), curl=(35, 40), legl=((.14, -.72, .34), (.1, -1, 1.2)), legr=((.5, -1.32, .92), (.35, -.5, 1.4))),
    'slouch': sit(lean=-17, head=(14, 0, -3), root=V(0, .26, 1.86), wl=(.56, -.16, 2.3), wr=(-.56, -.16, 2.3), pl=(.3, 1, 0), pr=(-.3, 1, 0), curl=(60, 60), knees=.56, feet=-1.2),
    # the stairs, one foot a tread (STAIR): each foot stays where it was put while the man goes over it. A, C: both feet down; B, D: one passes
    **{f'{w}{c}': climb(w, i) for w in ('up', 'dn') for i, c in enumerate('ABCD')},
}
for q in POSES.values():
    if 'hdir' in q and q['hdir'] is None: del q['hdir']
only_p = opt('--poses', '')
if only_p: POSES = {k: v for k, v in POSES.items() if k in only_p.split(',')}

# ── the cast ─────────────────────────────────────────────────────────────────────────────────
# wide / deep: the trunk; belly; h: height; top: jersey | hoodie | coat | suit | tee; hair: short | long | pony | none; hat: cap | beanie; beard
# f: what makes the face his (own_face); nobody in particular, all invented
CAST = {
    'm1': dict(h=1.0, wide=1.0, belly=.0, top='jersey', hair='short', loose=.12, f=dict(jaw=1.04, chin=.012, nose=.004)),
    'm2': dict(h=.99, wide=1.13, belly=.16, top='jersey', hair='short', hat='cap', beard=True, mid=True, loose=.11, f=dict(wide=1.07, cheek=.028, nose=.012, nosew=1.25, brow=.01, neck=1.15)),
    'f1': dict(h=.93, wide=.88, belly=0, top='jersey', hair='long', fem=True, loose=.14, f=dict(long=1.02, eyes=.004)),
    'm3': dict(h=1.03, wide=.95, belly=0, top='hoodie', hair='short', hat='beanie', loose=.1, f=dict(wide=.96, long=1.05, nose=.018, hump=.01, chin=.01)),
    'f2': dict(h=.92, wide=.87, belly=0, top='coat', hair='pony', fem=True, loose=.1, f=dict(wide=1.04, jaw=1.06, long=.98, cheek=.008, nose=.006)),
    'm4': dict(h=.98, wide=1.07, belly=.1, top='coat', hair='bald', glasses=True, mid=True, loose=.09, f=dict(wide=1.03, fore=1.05, nose=.014, chin=-.012, cheek=.018, neck=1.1, ears=.01)),
    'f3': dict(h=.94, wide=.92, belly=.03, top='hoodie', hair='bob', hat='beanie', fem=True, loose=.1, part=-.02, f=dict(wide=1.03, cheek=.012, nosew=1.15, lips=.006, eyes=.004)),
    'm5': dict(h=1.02, wide=1.04, belly=.04, top='suit', hair='short', loose=.05, part=-.1, f=dict(long=1.05, jaw=1.08, chin=.022, chinw=.014, brow=.012, nose=.008)),
    'm6': dict(h=.96, wide=1.1, belly=.2, top='coat', hair='horseshoe', glasses=True, old=True, scarf=True, hat='flat', loose=.1, f=dict(wide=1.04, nose=.03, nosew=1.25, hump=.01, tip=-.012, cheek=.012, ears=.012)),
    'f4': dict(h=.9, wide=1.04, belly=.1, top='flannel', hair='bob', fem=True, old=True, glasses=True, loose=.12, f=dict(wide=1.06, jaw=1.1, cheek=.012, nose=.012)),
    'm7': dict(h=1.03, wide=1.24, belly=.26, top='tee', hair='short', hat='back', beard=True, mid=True, loose=.1, f=dict(wide=1.12, jaw=1.1, cheek=.04, nosew=1.3, nose=.004, neck=1.3, jowl=.02, brow=.008)),
    'm8': dict(h=1.01, wide=.93, belly=0, top='flannel', hair='messy', beard=True, loose=.09, f=dict(wide=.97, long=1.03, nose=.016, bones=.01, brow=.01)),
    'k1': dict(h=.75, wide=.86, belly=.02, top='jersey', hair='messy', fringe=True, kid=True, head=1.24, loose=.15),
    'f5': dict(h=.94, wide=.95, belly=.03, top='jersey', hair='long', hat='cap', scarf=True, fem=True, mid=True, part=-.07, loose=.12, f=dict(wide=1.02, long=1.03, nose=.01, jaw=1.05, lips=-.002)),
    'k2': dict(h=.7, wide=.84, belly=0, top='hoodie', hair='long', fem=True, kid=True, part=.03, head=1.26, loose=.1),
    'k3': dict(h=.82, wide=.84, belly=0, top='jersey', hair='short', hat='beanie', kid=True, head=1.17, loose=.14, f=dict(long=1.06, cheek=-.01, nose=.01)),
}
REG = {'shirt': 0, 'skin': 1, 'hair': 2, 'pants': 3, 'shoe': 4, 'hat': 5, 'face': 6, 'cup': 7, 'phone': 8, 'sign': 9, 'scarf': 10, 'specs': 11}
rng = np.random.default_rng(7)


def smooth(x):
    x = np.clip(x, 0, 1); return x * x * (3 - 2 * x)


# ── mesh helpers: a part = verts (n,3), faces, bone weights (n, bones) ───────────────────────
def loft(path, radii, seg=16, power=2.0):
    """A closed tube through `path` (points) with radii (rx, ry) across; caps are fans. Frame: x stays near world x."""
    path = np.array(path, float); n = len(path); vs = []; fs = []
    for i in range(n):
        d = path[min(n - 1, i + 1)] - path[max(0, i - 1)]; d /= np.linalg.norm(d)
        x = V(1, 0, 0) - d * d[0] if abs(d[0]) < .97 else V(0, 1, 0) - d * d[1]; x /= np.linalg.norm(x); y = np.cross(d, x)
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


def decimate(v, f, target, fine=None):
    """`fine`: 0..1 a vertex, where the detail is wanted."""
    ob = make_obj('tmp', v, f)
    t = ob.modifiers.new('t', 'TRIANGULATE')
    tris = sum(len(q) - 2 for q in f)
    if tris > target:
        d = ob.modifiers.new('d', 'DECIMATE'); d.ratio = target / tris; d.use_collapse_triangulate = True
        if fine is not None:
            g = ob.vertex_groups.new(name='fine'); [g.add([i], float(1 - .9 * k), 'REPLACE') for i, k in enumerate(fine(v))]; d.vertex_group = 'fine'; d.vertex_group_factor = 1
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
    if kind == 'face':  # (the root of the neck stays in the collar when the head goes forward)
        w[:, BI['head']] = smooth((v[:, 2] - 4.78) / .3); w[:, BI['chest']] = 1 - w[:, BI['head']]; return w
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
        w[:, BI['upperarm_' + n]] = on * (1 - el); w[:, BI['forearm_' + n]] = on * el * (1 - wr); w[:, BI['hand_' + n]] = on * el * wr
        if kind == 'hand':
            on = (x * s > 0) * 1.0; q = p - J['hand_L']; al = q @ ARM; ac = -q[:, 1]
            th = np.clip((ac - .115 - .1 * np.clip(.3 - al, -1, .1)) / .035, 0, 1) * (al < .33) * smooth((al - .02) / .1)
            who = np.argmin(np.stack([np.abs(ac - b * (1 + .25 * np.clip(al - .28, 0, .25))) for b, _ in FINGERS]), 0)
            for i, (b, l) in enumerate(FINGERS):
                m1 = smooth((al - .255) / .09) * (who == i) * (1 - th); m2 = smooth((al - .3 - .44 * l + .035) / .07)
                w[:, BI[f'fa{i}_' + n]] = on * m1 * (1 - m2); w[:, BI[f'fb{i}_' + n]] = on * m1 * m2
            w[:, BI['th_' + n]] = on * th; w[:, BI['hand_' + n]] = on * np.clip(1 - th - smooth((al - .255) / .09) * (1 - th), 0, 1); w[:, BI['upperarm_' + n]] = w[:, BI['forearm_' + n]] = 0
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
    put('chest', rz(math.radians(P.get('twist', 0))) @ rx(ln), at('pelvis', J['chest']))
    hp, hy, hr = (math.radians(a) for a in P['head'])
    put('neck', rz(math.radians(P.get('twist', 0))) @ rx(ln * .6 + hp * .4), at('chest', J['neck']))
    put('head', rz(hy) @ rx(hp + ln * .25) @ ry(hr), at('neck', J['head'] - V(0, 0, DROP)))
    for s, n, wt, pl, cu in ((1, 'L', P['wl'], P['pl'], P['curl'][0]), (-1, 'R', P['wr'], P['pr'], P['curl'][1])):
        m = V(s, 1, 1); sh = at('chest', J['upperarm_' + n]); wt = np.array(wt, float)
        # the shoulder lifts with a raised arm
        if wt[2] > sh[2]: sh = sh + V(-.05 * s, 0, .13)
        pl = np.array(pl, float)
        if pl[2] < -.3: pl = pl * V(.42, 1, 1) + V(0, .12, -.25)
        el, wr = two_bone(sh, wt, UP, FO, pl)
        put('upperarm_' + n, aim(ARM * m, el - sh), sh)
        Rf = np.array(aim(ARM * m, wr - el))
        # palms: turn the hand about the forearm so the palms face each other / the thighs
        put('forearm_' + n, Rf, el)
        f = (wr - el) / np.linalg.norm(wr - el); Rh0 = Rf; hd = P.get('hl' if s > 0 else 'hr') or P.get('hdir')
        if hd: h = V(hd[0] * (s if 'hdir' in P else 1), *hd[1:]); h /= np.linalg.norm(h); Rh0 = np.array(aim(f, h)) @ Rf
        put('hand_' + n, Rf, wr)
        palm = Rf @ (V(-math.cos(A), 0, -math.sin(A)) * m)  # rest palm normal (faces the thigh)
        want = V(-s, -.15, 0) if not (P['sit'] and wt[2] < 2.5) else V(0, -.25, -1)
        if cu > 80: want = V(-s * .4, -1, 0)
        if wt[2] > 6: want = V(-s * .25, -1, 0)
        side = P.get('palm') if P.get('palm') is not None and (len(P['palm']) and (P['palm'][0] == 0 or s < 0)) else P.get('palmr') if s < 0 else None
        side = P.get('pal' if s > 0 else 'par') or side
        if side is not None: want = V(*side)
        a = palm - f * (palm @ f); b = want - f * (want @ f)
        if np.linalg.norm(b) > .1:
            a /= np.linalg.norm(a); b /= np.linalg.norm(b)
            ang = math.atan2(np.cross(a, b) @ f, a @ b)
            tw = lambda k: np.array(Quaternion(Vector(f), ang * k).to_matrix())
            put('forearm_' + n, tw(.35) @ Rf, el)
            if hd:
                f = h; palm = Rh0 @ (V(-math.cos(A), 0, -math.sin(A)) * m); a = palm - f * (palm @ f); w2 = V(-s, 0, 0) if side is None else V(*side); b = w2 - f * (w2 @ f); a /= np.linalg.norm(a); b /= np.linalg.norm(b)
                ang = math.atan2(np.cross(a, b) @ f, a @ b); tw = lambda k: np.array(Quaternion(Vector(f), ang * k).to_matrix())
            put('hand_' + n, tw(1) @ Rh0, wr); palm = tw(1) @ palm
        ax = np.cross(f, palm); ax /= np.linalg.norm(ax); Rh = M['hand_' + n][:3, :3]; turn = lambda x, d: np.array(Quaternion(Vector(x), math.radians(d)).to_matrix())
        for i, k in enumerate((.8, 1, 1.1, 1.25)):
            # (an open hand is never a board: the fingers hang a little, each a little more than the last)
            c1, c2 = (78, 92) if cu > 80 else (cu * .55 * k, 8 + cu * .85 * k)
            put(f'fa{i}_' + n, turn(ax, c1) @ Rh, at('hand_' + n, J[f'fa{i}_' + n])); put(f'fb{i}_' + n, turn(ax, c1 + c2) @ Rh, at(f'fa{i}_' + n, J[f'fb{i}_' + n]))
        across = Rh @ V(0, -1, 0); put('th_' + n, turn(np.cross(across, palm), 14 + min(cu, 80) * .55) @ turn(ax, min(cu, 80) * .3) @ Rh, at('hand_' + n, J['th_' + n]))
        hip = at('pelvis', J['thigh_' + n])
        if P['sit']:
            kn, an = two_bone(hip, V(P['knees'] * s, P['feet'] - .1, .34), TH, SH, (0.1 * s, -1, 1.2))
        else: kn, an = two_bone(hip, V(.36 * s, .06, .32), TH, SH, (0, -1, 0))
        over = P.get('leg' + n.lower()); ft = P.get('foot' + n.lower())
        if over: kn, an = two_bone(hip, V(*over[0]), TH, SH, over[1])
        if ft: kn, an = two_bone(hip, V(*ft[0]), TH, SH, (.08 * s, -1, .1))
        put('thigh_' + n, aim(J['shin_' + n] - J['thigh_' + n], kn - hip), hip)
        put('shin_' + n, aim(J['foot_' + n] - J['shin_' + n], an - kn), kn)
        # (a leg laid over the other takes its foot along; on the stairs the toes find the tread)
        put('foot_' + n, M['shin_' + n][:3, :3] @ rx(math.radians(12)) if over and an[2] > .6 else rz(math.radians(9 * s)) @ rx(math.radians(ft[1] if ft else 0)), an)
    return np.stack([M[b] for b in BONES])


def skin(v, w, mats):
    h = np.concatenate([v, np.ones((len(v), 1))], 1)
    return np.einsum('vb,bij,vj->vi', w, mats, h)[:, :3]


# ── one person ───────────────────────────────────────────────────────────────────────────────
def trunk(P, grow):
    wd, be = P['wide'], P['belly']; f = P.get('fem')
    # (from the neck the shoulders fall away; they are no shelf)
    rows = [(2.86, .46, .32, .05), (3.05, .53, .39, .06), (3.3, .55, .41, .04), (3.62, .49, .37, .02), (3.95, .48, .37, .0), (4.25, .52, .405, -.01), (4.44, .535, .375, .02), (4.58, .52, .32, .04), (4.71, .43, .255, .055), (4.84, .3, .215, .065), (5.05, .2, .2, .05)]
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
    ts = [-.05, .1, .35, .7, UP, UP + .2, UP + .52, end]
    rs = [.115, .158, .172, .155, .135, .142, .115, .088]
    pts = [J['upperarm_L'] * V(s, 1, 1) + ARM * V(s, 1, 1) * t for t in ts]
    return loft(pts, [r * k + grow * (1 if t > .1 else .75) + cuff * (t / end) for r, t in zip(rs, ts)], 16)


def leg(P, s, grow):
    k = .6 + .4 * P['wide']
    rows = [(3.18, .29, .33), (2.9, .3, .34), (2.4, .265, .295), (1.95, .225, .245), (1.64, .195, .215), (1.2, .19, .21), (.7, .165, .18), (.28, .17, .185), (.14, .18, .2)]
    pts = [(s * (.25 + .05 * min(1, (3.18 - z) / 1.5)), .03 - .03 * math.sin((3.18 - z)) + (.05 if z < 1.3 else 0), z) for z, _, _ in rows]
    return loft(pts, [(a * k + grow, b * k + grow) for _, a, b in rows], 18)


# ── heads: one plain head with everything a face has; what makes each his own is a smooth change of it (own_face) ─────────────
def bump(v, c, r): return np.exp(-(((v - V(*c)) / V(*r)) ** 2).sum(1))


def both(v, c, r): return bump(v * V(1, 1, 1), c, r) + bump(v * V(-1, 1, 1), c, r)


def skull_parts():
    return [ball((0, .06, 5.612), (.25, .325, .288), 24, 16), ball((0, -.085, 5.5), (.212, .212, .27), 20, 14), ball((0, -.1, 5.36), (.172, .165, .15)),
            loft([(0, .1, 4.8), (0, .085, 5.0), (0, .06, 5.2), (0, .05, 5.45)], [(.21, .2), (.178, .182), (.17, .18), (.18, .2)], 18)]


_plain = None
def plain_head():
    global _plain
    if _plain is not None: return _plain
    two = lambda fn: [fn(1), fn(-1)]
    parts = skull_parts() + [
        ball((0, -.232, 5.222), (.07, .062, .052)), ball((0, -.225, 5.322), (.092, .072, .075)),
        *two(lambda s: loft([(s * .195, .03, 5.44), (s * .166, -.0, 5.315), (s * .1, -.14, 5.235), (s * .03, -.225, 5.212)], [.045, .055, .052, .05], 10)),
        *two(lambda s: ball((s * .135, -.17, 5.452), (.076, .072, .055))), *two(lambda s: ball((s * .115, -.13, 5.36), (.078, .1, .1))),
        *two(lambda s: loft([(s * .012, -.262, 5.596), (s * .09, -.262, 5.612), (s * .165, -.2, 5.6)], [.03, .034, .026], 10)),
        loft([(0, -.262, 5.59), (0, -.292, 5.53), (0, -.326, 5.47), (0, -.348, 5.428), (0, -.31, 5.4)], [(.026, .03), (.024, .032), (.032, .036), (.036, .034), (.03, .018)], 12),
        *two(lambda s: ball((s * .036, -.292, 5.422), (.024, .032, .024), 12, 8)),
        # the ear: a round rim from the temple over the top and down to the lobe, close to the head at the top, a shallow bowl in it
        *two(lambda s: loft([(s * .238, .012, 5.525), (s * .25, .035, 5.572), (s * .26, .075, 5.585), (s * .27, .11, 5.555), (s * .272, .115, 5.505), (s * .264, .09, 5.455), (s * .254, .055, 5.415), (s * .243, .03, 5.4)], [.016, .019, .02, .021, .021, .02, .022, .016], 8)),
        *two(lambda s: ball((s * .247, .062, 5.495), (.017, .05, .08), 12, 8)),
    ]
    v, f = remesh(parts, .0155, 3, .5)
    front = v[:, 1] < -.08
    # the sockets, then the eyeballs with their lids in them
    v[:, 1] += .04 * both(v, (.094, -.25, 5.532), (.058, .09, .03)) * front
    # under the lip, the groove over it, the corners of the mouth, the wings of the nose
    v[:, 1] += (.012 * bump(v, (0, -.28, 5.268), (.06, .08, .016)) + .014 * both(v, (.082, -.24, 5.32), (.02, .08, .022)) + .014 * both(v, (.06, -.28, 5.425), (.012, .06, .024))) * front
    v, f = remesh([(v, f)] + two(lambda s: ball((s * .098, -.196, 5.528), (.056, .054, .044), 18, 12))
                  + two(lambda s: loft([(s * .046, -.236, 5.536), (s * .095, -.256, 5.556), (s * .148, -.222, 5.542)], [(.012, .01), (.014, .013), (.012, .01)], 8))
                  + [loft([(-.068, -.268, 5.32), (-.03, -.298, 5.332), (0, -.3, 5.327), (.03, -.298, 5.332), (.068, -.268, 5.32)], [.007, .014, .014, .014, .007], 8),
                     loft([(-.06, -.266, 5.31), (0, -.293, 5.3), (.06, -.266, 5.31)], [.008, .018, .008], 8)], .0135, 2, .5)
    _plain = (v, f); return _plain


def head_detail(v):
    """Where a head keeps its triangles: the face, and the ears."""
    return np.maximum(smooth((-.02 - v[:, 1]) / .12) * smooth((v[:, 2] - 5.14) / .06) * smooth((5.74 - v[:, 2]) / .08), .8 * smooth((np.abs(v[:, 0]) - .238) / .012) * smooth((v[:, 1] + .02) / .03) * smooth((v[:, 2] - 5.36) / .03))


def own_face(P):
    """The plain head made his: a smooth change of space, so his hair, hat and glasses go with it."""
    fem, old, kid = P.get('fem'), P.get('old'), P.get('kid')
    q = dict(wide=1, jaw=1, long=1, chin=0, chinw=0, nose=0, nosew=1, hump=0, tip=0, brow=0, eyes=0, cheek=.012, bones=0, lips=0, fore=1, neck=1, ears=0, back=0, jowl=0, full=.012, eyeb=1, dome=0, mouth=1)
    # (a woman's: no ridge over the eyes, a round forehead, a small short nose, full lips and cheeks, a narrow jaw to a small chin, larger eyes)
    if fem: q.update(jaw=.84, brow=-.014, dome=.012, nose=-.017, nosew=.74, tip=.01, lips=.007, neck=.74, wide=.97, long=.94, chin=-.004, chinw=-.014, bones=.012, cheek=.012, full=.014, eyeb=1.13, mouth=.93)
    if P.get('mid'): q['jowl'] += .012; q['cheek'] += .006
    if old: q['jowl'] += .024; q['ears'] += .01; q['lips'] -= .007
    if kid: q.update(jaw=.86, long=.84, chin=-.022, chinw=-.012, nose=-.034, nosew=.78, tip=.018, brow=-.016, dome=.018, cheek=.024, full=.018, neck=.68, fore=1.05, eyes=.004, wide=1.04, lips=.0, eyeb=1.17, mouth=.88)
    for k, x in P.get('f', {}).items(): q[k] = q[k] * x if k in ('wide', 'jaw', 'long', 'nosew', 'fore', 'neck', 'eyeb', 'mouth') else q[k] + x
    hk = P.get('head', 1.05)
    def own(v0):
        v = v0.copy(); x, y, z = v[:, 0], v[:, 1], v[:, 2]; s = np.sign(x)
        front = smooth((.02 - y) / .16); head = smooth((z - 5.0) / .2)
        dx = x * ((q['wide'] - 1) * head + (q['jaw'] - 1) * smooth((5.47 - z) / .16) * head + (q['neck'] - 1) * (1 - head))
        dx = dx + s * (q['cheek'] * both(v, (.17, -.13, 5.38), (.11, .19, .12)) + q['bones'] * both(v, (.17, -.15, 5.46), (.07, .12, .05)) + q['jowl'] * both(v, (.17, -.06, 5.26), (.08, .14, .06)) + q['ears'] * both(v, (.29, .07, 5.5), (.04, .09, .13)))
        dx = dx + s * q['eyes'] * both(v, (.1, -.24, 5.54), (.07, .12, .06)) + x * (q['nosew'] - 1) * bump(v, (0, -.33, 5.44), (.09, .09, .1)) + s * q['chinw'] * both(v, (.06, -.22, 5.22), (.05, .1, .05))
        # the hollow between cheekbone and jaw filled: nobody is starved
        dx = dx + s * q['full'] * both(v, (.16, -.1, 5.31), (.12, .22, .13)) + x * (q['mouth'] - 1) * bump(v, (0, -.28, 5.318), (.1, .1, .04))
        eye = both(v, (.098, -.22, 5.53), (.062, .1, .045)); dx = dx + s * (np.abs(x) - .098) * (q['eyeb'] - 1) * eye
        nose = bump(v, (0, -.35, 5.46), (.07, .09, .075))
        dy = -q['nose'] * nose - q['hump'] * bump(v, (0, -.31, 5.51), (.04, .08, .035)) - q['full'] * .5 * both(v, (.13, -.18, 5.33), (.09, .18, .12)) - q['dome'] * bump(v, (0, -.26, 5.7), (.2, .14, .1)) - q['chin'] * bump(v, (0, -.24, 5.215), (.11, .12, .07)) - q['brow'] * bump(v, (0, -.26, 5.61), (.19, .1, .045))
        dy = dy - q['cheek'] * .45 * both(v, (.12, -.18, 5.39), (.09, .17, .1)) - q['lips'] * bump(v, (0, -.29, 5.318), (.07, .06, .03)) + (q['neck'] - 1) * (y - .06) * (1 - head) + q['back'] * smooth((y - .1) / .25) * head
        low = smooth((5.0 - z) / -.16)
        dz = (q['long'] - 1) * np.minimum(z - 5.5, 0) * low + (q['fore'] - 1) * np.maximum(z - 5.6, 0) + q['tip'] * nose + (z - 5.53) * (q['eyeb'] - 1) * 1.3 * eye + q['lips'] * .5 * np.sign(z - 5.318) * bump(v, (0, -.28, 5.318), (.07, .08, .03)) - q['jowl'] * .7 * both(v, (.15, -.1, 5.27), (.08, .14, .06))
        v = v + np.stack([dx, dy, dz], 1)
        return J['head'] + (v - J['head']) * (1 + (hk - 1) * smooth((v0[:, 2] - 4.9) / .25))[:, None]
    return own


def hand(s):
    """Bones and flesh of an open hand at rest: a cupped palm, fingers that lie a little apart, a thumb out of the ball of it."""
    m = V(s, 1, 1); o = J['hand_L']; ax = ARM; ac = V(0, -1, 0); th = V(math.cos(A), 0, math.sin(A))  # along, across (thumb side), back of the hand
    P = lambda a, b, c: tuple((o + ax * a + ac * b + th * c) * m)
    parts = [loft([P(-.12, 0, 0), P(.0, 0, 0), P(.1, .0, 0), P(.22, .0, .004), P(.32, -.002, .0)], [(.062, .082), (.058, .084), (.052, .118), (.045, .135), (.032, .124)], 14),
             ball(P(.12, .085, -.035), (.046, .064, .08), 12, 8), ball(P(.12, -.08, -.018), (.042, .052, .085), 12, 8)]
    for b, l in FINGERS:
        parts.append(loft([P(.25, b * .95, .004), P(.3, b, .004), P(.3 + l * .44, b * 1.05, .0), P(.3 + l * .74, b * 1.06, -.008), P(.3 + l, b * 1.06, -.02)], [.031, .0325, .03, .027, .018], 9))
    parts.append(loft([P(.06, .09, -.02), P(.15, .16, -.035), P(.25, .2, -.045), P(.34, .22, -.06)], [.044, .037, .031, .02], 9))
    return parts


# ── hair: it starts at a hairline, nothing thick there, and lies over the skull ─────────────────────────────────────
#   round the head from the forehead (0) to the nape (180): how low it comes. people.ts PAINT has the same line (hairline)
LINE = ((0, 16, 34, 47, 60, 70, 82, 90, 104, 122, 142, 180), (5.79, 5.80, 5.775, 5.71, 5.61, 5.49, 5.49, 5.6, 5.62, 5.5, 5.33, 5.29))
def over_line(v): return v[:, 2] - np.interp(np.degrees(np.arctan2(np.abs(v[:, 0]), .05 - v[:, 1])), *LINE)


def hair_mesh(P, kind):
    c = V(0, .05, 5.56); sv, sf = remesh(skull_parts(), .03, 3); bvh = BVHTree.FromPolygons([Vector(p) for p in sv], [tuple(q) for q in sf])
    U, W = 60, 40; rows = []
    for i in range(W + 1):
        t = math.radians(152) * i / W
        for k in range(U): a = 2 * math.pi * k / U; rows.append((math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)))
    d = np.array(rows); r = np.array([(bvh.ray_cast(Vector(c), Vector(q))[3] or .3) for q in d]); p = c + d * r[:, None]
    t = over_line(p); x, y, z = p.T; top = smooth((z - 5.68) / .16); fr = smooth((.1 - y) / .3)
    side = P.get('part', .09)  # the parting: x of it
    flow = np.sin(np.arctan2(x - side, .35 - y) * 34 + 5 * z) * .5 + np.sin(np.arctan2(x - side, .4 - y) * 61 + 9 * z + 1.3) * .5
    thick = {'short': .022 + .05 * top + .022 * top * fr, 'crop': .012 + .022 * top, 'messy': .05 + .06 * top + .02 * fr * top, 'horseshoe': np.full(len(p), .026),
             'long': .014 + .012 * top, 'bob': .014 + .012 * top, 'pony': .018 + .02 * top}[kind]
    thick = thick + flow * {'short': .007, 'crop': .002, 'messy': .02, 'horseshoe': .004, 'long': .007, 'bob': .007, 'pony': .005}[kind]
    if kind == 'messy': thick = thick + .022 * np.sin(x * 23 + 1) * np.sin(y * 19 + z * 8)
    if P.get('kid'): thick = thick * .7
    if kind in ('short', 'long', 'bob'): thick = thick - .034 * np.exp(-((x - side) / .02) ** 2) * top * smooth((.16 - y) / .1)
    if P.get('fringe'): t = np.where((y < 0) & (np.abs(x) < .19), z - 5.665 - .012 * np.sin(x * 70), t)
    thick = np.where(t > 0, -.004 + (thick + .004) * np.sqrt(np.clip(t / .075, 0, 1)), -.03)
    v = c + d * (r + thick)[:, None]
    f = [(i * U + k, (i + 1) * U + k, (i + 1) * U + (k + 1) % U, i * U + (k + 1) % U) for i in range(W) for k in range(U)]
    bad = t < -.05
    if kind == 'horseshoe': bad |= (z > 5.7) | (np.abs(x) < .15) & (y < .1)
    v, f = drop_faces(v, f, bad)
    return v, f


def ribbon(pts, wid, out):
    """A lock: a strip along pts, bowed outward across, three corners wide; it ends in a point."""
    pts = np.array(pts, float); n = len(pts); tan = np.gradient(pts, axis=0); v = []
    for i in range(n):
        t = tan[i] / (np.linalg.norm(tan[i]) + 1e-9); o = np.array(out[i], float); o -= t * (o @ t); o /= np.linalg.norm(o) + 1e-9; b = np.cross(t, o)
        v += [pts[i] - b * wid[i] - o * wid[i] * .35, pts[i] + o * .004, pts[i] + b * wid[i] - o * wid[i] * .35]
    f = [(i * 3 + k, i * 3 + k + 1, i * 3 + k + 4, i * 3 + k + 3) for i in range(n - 1) for k in (0, 1)]; v = np.array(v)
    a, b, _, d = (v[j] for j in f[n - 1]); up = np.cross(b - a, d - a) @ np.array(out[(n - 1) // 2], float)
    return v, f if up > 0 else [q[::-1] for q in f]


def locks_mesh(P, kind):
    """Long hair as locks: each leaves the parting, lies over the skull and falls by itself, over the shoulder in front and down the
    back; two layers, no two the same width or length. (The head turns; below the neck they lie on the chest: see weights.)"""
    c = V(0, .05, 5.56); sv, sf = remesh(skull_parts(), .03, 3); bvh = BVHTree.FromPolygons([Vector(p) for p in sv], [tuple(q) for q in sf])
    g = np.random.default_rng(sum(map(ord, kind)) + int(P['h'] * 100)); side = P.get('part', .09); kid = P.get('kid'); L = P['loose']; parts = []
    def on(d, up): d = d / np.linalg.norm(d); return c + d * ((bvh.ray_cast(Vector(c), Vector(d))[3] or .3) + up)
    if kind == 'pony':
        for k in range(9):
            a = 2 * math.pi * k / 9 + .2; x, y = math.cos(a), math.sin(a); e = 4.86 + g.uniform(-.12, .1)
            q = [(x * .025, .35 + y * .02, 5.70), (x * .06, .425 + y * .04, 5.71), (x * .095, .45 + y * .06, 5.56), (x * .105 + .01, .45 + y * .065, 5.36), (x * .1 + .02, .44 + y * .06, 5.12), (x * .08 + .03 + g.uniform(-.03, .03), .45 + y * .05, e)]
            parts.append(ribbon(q, [.026, .045, .066, .068, .056, .006], [(x, y, .3)] * 6))
        parts.append(loft([(0, .335, 5.705), (0, .385, 5.725)], [.05, .05], 10))
        return join(parts)
    long = kind == 'long'
    for layer, (n, up, w0) in enumerate(((8, .034, .07), (9, .058, .058))):
        for s in (-1, 1):
            for k in range(n):
                u = (k + (.5 if layer else .25) + g.uniform(-.2, .2)) / n; az = math.radians(66 + 112 * u)  # from the temple to the nape
                d1 = V(s * math.sin(az), -math.cos(az), -.02); y0 = -.19 + .4 * u  # where on the parting it starts
                d0 = V(side + s * .012, y0 - .05, .345); d0 /= np.linalg.norm(d0); d1 /= np.linalg.norm(d1); q = []; o = []
                for t in (0, .35, .7, 1): d = d0 * (1 - t) + d1 * t; d /= np.linalg.norm(d); q.append(on(d, up * (.45 + .55 * t) + g.uniform(-.005, .007))); o.append(d)
                R = math.hypot(q[-1][0], q[-1][1] - .05); wave = g.uniform(0, 6.3); amp = g.uniform(.006, .02); front = u < .3; h = V(s * math.sin(az), -math.cos(az), 0)
                if long:
                    end = (4.36 if front else 4.42) + g.uniform(-.14, .16) + (.18 if kid else 0) + (.14 if u < .08 else 0); zs = [5.36, 5.14, 4.96, 4.78, (4.78 + end) / 2, end]
                else: end = 5.13 + g.uniform(-.055, .06) + .05 * (u < .15); zs = [5.38, 5.25, end]
                for z in zs:
                    r = R + .012 + amp * math.sin(z * 11 + wave); p = V(s * r * math.sin(az), .05 - r * math.cos(az), z)
                    if long:
                        # onto the shoulder and the chest, or down between the shoulder blades
                        m = float(smooth((5.2 - z) / .36)); lie = V(s * (.17 + .32 * u + .02 * layer) , -(.375 + L + .02 * layer + .10 * float(smooth((4.86 - z) / .4)) + (.12 if P.get('scarf') else 0)), z) if front else V(s * (.36 * (1 - u) / .7 + .02), .33 + L + .02 * layer + .06 * float(smooth((4.9 - z) / .4)), z)
                        p = p * (1 - m) + lie * m; oo = h * (1 - m) + V(0, -1 if front else 1, .15) * m
                    else: p[:2] = V(0, .05, 0)[:2] + (p[:2] - V(0, .05, 0)[:2]) * (1 - .16 * float(smooth((5.3 - z) / .18))); oo = h
                    q.append(p); o.append(oo)
                w = w0 * g.uniform(.75, 1.25); m = len(q)
                parts.append(ribbon(q, [w * .35, w * .8] + [w] * (m - 4) + [w * .72, w * .06], o))
    return join(parts)


def specs():
    """Frames of wire and horn: two rims, a bridge, the arms to the ears."""
    parts = []
    for s in (-1, 1):
        n = 16; ring = [V(s * .1 + .064 * math.copysign(abs(math.cos(a)) ** .75, math.cos(a)), -.275 - .012 * (1 - abs(math.cos(a))) + .4 * max(0, abs(s * .1 + .064 * math.cos(a)) - .1) ** 1.0 * .5, 5.522 + .046 * math.copysign(abs(math.sin(a)) ** .8, math.sin(a))) for a in np.linspace(0, 2 * math.pi, n + 1)[:-1]]
        vs = []; fs = []
        for i, p in enumerate(ring):
            o = p - V(s * .1, p[1], 5.522); o /= np.linalg.norm(o)
            vs += [p + o * .0075, p + V(0, -.009, 0), p - o * .0045]
        for i in range(n):
            a, b = i * 3, (i + 1) % n * 3
            fs += [(a + k, b + k, b + (k + 1) % 3, a + (k + 1) % 3) for k in range(3)]
        parts.append((np.array(vs), fs))
        parts.append(loft([(s * .165, -.252, 5.54), (s * .235, -.16, 5.545), (s * .272, .03, 5.55), (s * .28, .1, 5.52)], [(.007, .009)] * 4, 5))
    parts.append(loft([(-.038, -.292, 5.535), (0, -.31, 5.542), (.038, -.292, 5.535)], [.0065] * 3, 5))
    return join(parts)


def hat_mesh(kind):
    if kind == 'back':
        v, f = hat_mesh('cap'); c = V(0, .045, 0); return (v - c) * V(-1, -1, 1) + c, f
    if kind == 'flat':
        v, f = ball((0, .02, 5.74), (.31, .4, .16), 24, 12); v, f = drop_faces(v, f, v[:, 2] < 5.68)
        b, bf = loft([(0, -.2, 5.7), (0, -.36, 5.7), (0, -.46, 5.67)], [(.23, .03), (.21, .025), (.12, .014)], 14)
        return join([(v, f), (b, bf)])
    if kind == 'cap':
        v, f = ball((0, .045, 5.63), (.284, .352, .318), 24, 16)
        v, f = drop_faces(v, f, v[:, 2] < 5.66)
        b, bf = loft([(0, -.2, 5.7), (0, -.4, 5.7), (0, -.56, 5.665), (0, -.62, 5.64)], [(.24, .02), (.25, .018), (.2, .014), (.1, .01)], 16); b[:, 2] -= .5 * b[:, 0] ** 2
        return join([(v, f), (b, bf)])
    # a wool hat: knitted over the skull he has, a little loose at the crown, its cuff turned up; down over the top of the ears
    c = V(0, .05, 5.56); sv, sf = remesh(skull_parts(), .03, 3); bvh = BVHTree.FromPolygons([Vector(p) for p in sv], [tuple(q) for q in sf])
    U = 24; hem = lambda y: 5.645 - .115 * smooth((y + .22) / .5)
    def ring(pol, out, z=None):
        o = []
        for k in range(U):
            a = 2 * math.pi * k / U; d = Vector((math.sin(pol) * math.cos(a), math.sin(pol) * math.sin(a), math.cos(pol)))
            q = V(*(bvh.ray_cast(Vector(c), d)[0] or Vector(c) + d * .3)); n = V(d[0], d[1], d[2])
            if z is not None:  # at a height over the hem instead: walk down the side of the head
                h = V(d[0], d[1], 0) / math.hypot(d[0], d[1]); y = c[1] + .33 * h[1]; zz = hem(y) + z
                q = V(*(bvh.ray_cast(Vector((c[0], c[1], max(zz, 5.52))), Vector(h))[0])); q[2] = zz; n = h
            o.append(q + n * out)
        return o
    rows = [ring(math.radians(82), t, z) for t, z in ((.012, .0), (.05, -.006), (.064, .03), (.064, .1), (.05, .135), (.036, .13))]
    rows += [ring(math.radians(g), o) for g, o in ((56, .06), (45, .088), (34, .1), (22, .092), (11, .078))]
    v = np.array([p for q in rows for p in q] + [c + V(0, .02, .415)]); f = [(i * U + k, i * U + (k + 1) % U, (i + 1) * U + (k + 1) % U, (i + 1) * U + k) for i in range(len(rows) - 1) for k in range(U)]
    top = (len(rows) - 1) * U; f += [(top + k, top + (k + 1) % U, len(v) - 1) for k in range(U)]
    return join([(v, f), ball((0, .08, float(v[-1][2]) + .05), (.1, .1, .085), 12, 8)])


def under_hat(P, v, f):
    """His hair with a hat on it: none where the hat is, pressed flat where it goes in."""
    wool = P['hat'] == 'beanie'; top = 5.70 - (.115 * smooth((v[:, 1] + .22) / .5) if wool else 0)
    long = P['hair'] in ('long', 'bob', 'pony'); k = 1 - (.13 if long else .0) * smooth((v[:, 2] - top + .2) / .16)
    v = np.stack([v[:, 0] * k, .05 + (v[:, 1] - .05) * k, v[:, 2]], 1)
    return drop_faces(v, f, v[:, 2] > top + (.03 if long or not wool else .05))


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
    cuff = {'jersey': .03, 'hoodie': .0, 'coat': .03, 'suit': .015, 'tee': .16, 'flannel': .02}[top]
    tv, tf = trunk(P, L)
    # the shell hangs straight from the chest, down past the hips
    low = tv[:, 2] < 4.2
    kx = np.interp(tv[:, 2], [2.8, 4.2], [1.05, 1.0]); tv[low, 0] *= kx[low]
    z0 = tv[:, 2].min(); tv[tv[:, 2] < 3.0, 2] -= 0
    ext = tv.copy()
    bot = tv[:, 2] < z0 + .02; ext[bot, 2] = long - .15
    # (a sleeve is cut to the arm in it: a hand's breadth of room in a coat, less in a shirt)
    room = {'jersey': .075, 'hoodie': .052, 'coat': .078, 'suit': .042, 'tee': .055, 'flannel': .045}[top]
    arms = [arm(P, s, room, UP + FO + .12, cuff) for s in (1, -1)]
    v, f = remesh([(ext, tf)] + arms, .072, 4)
    p = v * V(1, 1, 1); ax = np.abs(p) * V(1, 0, 0) + p * V(0, 1, 1)
    t = (ax - J['upperarm_L']) @ ARM; zs = np.linspace(2.4, 5, 27); hw = np.array([np.abs(ext[np.abs(ext[:, 2] - z) < .16, 0]).max(initial=.4) for z in zs])
    inarm = (ax[:, 0] > np.interp(ax[:, 2], zs, hw) + .015) & ((ax - J['upperarm_L']) @ V(math.cos(A), 0, math.sin(A)) > -.36)
    bad = (v[:, 2] < long) & ~inarm | (inarm & (t > (.72 if top == 'tee' else UP + FO + .0))) | ((v[:, 2] > 4.98) & (np.abs(v[:, 0]) < .34))
    return tidy_edges(*drop_faces(v, f, bad), 5)


def hood(P):
    v, f = remesh([ball((0, .3, 4.98), (.33, .17, .22)), ball((-.22, .12, 5.0), (.12, .2, .12)), ball((.22, .12, 5.0), (.12, .2, .12))], .05, 4)
    return v, f


def collar(P):
    h = {'coat': .16, 'suit': .08, 'flannel': .08}[P['top']]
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
    grip = lambda b, m: at(b, J[b] + ARM * m * .2 + V(-math.cos(A), 0, -math.sin(A)) * m * .15)
    rx = lambda a: np.array(Matrix.Rotation(math.radians(a), 3, 'X'))
    if name == 'cup' and pose in ('drink', 'cup'): return rx(-38 if pose == 'drink' else 0), grip('hand_R', mR)
    if name == 'phone' and pose == 'phone': return rx(-52), grip('hand_L', mL)
    if name == 'phone' and pose == 'film': return rx(0) @ np.array(Matrix.Rotation(math.radians(90), 3, 'Y')), (grip('hand_L', mL) + grip('hand_R', mR)) / 2 + V(0, -.04, .1)
    if name == 'sign' and pose == 'sign': return rx(-6), (at('hand_L', J['hand_L']) + at('hand_R', J['hand_R'])) / 2 + V(0, -.2, .62)
    return None


def round_him(w, P, Pz):
    """A wrist goes round his own belly and past his own hips (the poses are written for a man of middling build)."""
    x, y, z = w; up = z - Pz['root'][2]
    if up > 1.5 or up < -.5: return w
    if abs(x) > .59: return (x + math.copysign(.55 * max(P['wide'] - 1, -.06) + .25 * P['belly'], x), y, z)
    return (x, y - (1.15 * P['belly'] + .25 * max(P['wide'] - 1, 0)) * (1 if y > -.6 else .3), z)


def build(name, P):
    t0 = time.time(); shoulders(P)
    parts = []  # (region, low verts, low faces, weights, hi verts for normals or None)
    # (what is painted on a head is laid out on the plain one: that is what `rest` keeps; `own` makes it his)
    def add(region, v, f, kind, tris, own=lambda v: v, fine=None):
        lv, lf = decimate(v, f, tris, fine)
        parts.append(dict(region=REG[region], rest=lv, v=own(lv), f=lf, w=weights(lv, kind), hi=(own(v), f, weights(v, kind))))
    big = own_face(P)
    hv, hf = plain_head(); add('face', hv, hf, 'face', 1080, big, head_detail)
    if P['top'] == 'tee':
        for s in (1, -1): v, f = arm(P, s, 0); v, f = drop_faces(v, f, (np.abs(v) * V(1, 0, 0) + v * V(0, 1, 1) - J['upperarm_L']) @ ARM < .1); add('skin', v, f, 'arm', 210)  # (from inside the sleeve down)
    for s in (1, -1):
        v, f = remesh(hand(s), .017, 2); add('skin', v, f, 'hand', 330)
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
        if P.get('hat'): v, f = under_hat(P, v, f)
        add('hair', v, f, 'head', 460, big)
        if P['hair'] in ('long', 'bob', 'pony'):
            v, f = locks_mesh(P, P['hair'])
            if P.get('hat'): v, f = under_hat(P, v, f)
            add('hair', v, f, 'face', 1240, big); parts[-1]['locks'] = True
    if P.get('hat'): v, f = hat_mesh(P['hat']); add('hat', v, f, 'head', 300, big)
    if P.get('glasses'): v, f = specs(); add('specs', v, f, 'head', 260, big)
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
        if pn[:-1] in ('up', 'dn'): Pz = climb(pn[:-1], 'ABCD'.index(pn[-1]), P['h'])
        Pz = {**Pz, 'wl': round_him(Pz['wl'], P, Pz), 'wr': round_him(Pz['wr'], P, Pz)}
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
        for i, q in enumerate(parts):
            if 'locks' in q: lows[i] = over_clothes(q, lows[i], mats[BI['chest']][:3, :3], (sim, gf), [(lows[j], c['f']) for j, c in enumerate(parts) if c['region'] in (REG['shirt'], REG['scarf']) and 'cloth' not in c])
        co = np.concatenate(lows); no = np.concatenate(nrms); no /= np.linalg.norm(no, axis=1)[:, None] + 1e-9
        # (a child sits on the front of the seat, not down in it)
        poses[pn] = (co * P['h'] + V(0, 0, .42 if P.get('kid') and Pz['sit'] else 0), no)
    v0 = np.concatenate([q.get('rest', q['v']) for q in parts]); faces = []; reg = []; o = 0
    for q in parts:
        for t in q['f']: faces += [(t[0] + o, t[k] + o, t[k + 1] + o) for k in range(1, len(t) - 1)]
        reg += [q['region']] * len(q['v']); o += len(q['v'])
    for pn, (co, no) in list(poses.items()): poses[pn] = (co, no, sky(co, no, faces))
    print(f'{name}: {len(v0)} verts {len(faces)} tris, {time.time() - t0:.0f}s', flush=True)
    return dict(name=name, rest=v0, reg=np.array(reg), faces=np.array(faces), poses=poses, spec=P)


def over_clothes(q, v, R, cloth, collars):
    """Long hair lies on what he wears: a lock that ends up inside the shirt or the collar comes out through it, forward or back."""
    c = BVHTree.FromPolygons([Vector(p) for p in cloth[0]], [tuple(t) for t in cloth[1]]); v = v.copy(); r = q['rest']
    k = BVHTree.FromPolygons(*[[Vector(p) for p in w] if not i else [tuple(t) for t in w] for i, w in enumerate(join(collars))]) if collars else None
    out = np.zeros(len(v)); dirs = np.zeros_like(v)
    for i in np.nonzero(r[:, 2] < 5.34)[0]:
        d = R @ V(.5 * r[i, 0], -1 if r[i, 1] < .06 else 1, .1); d /= np.linalg.norm(d); dirs[i] = d; best = 0
        for tree, reach in ((c, .4), (k, .22)):
            at = 0
            for _ in range(4):
                if tree is None: break
                h = tree.ray_cast(Vector(v[i] + d * (at + 1e-4)), Vector(d), reach - at)
                if h[0] is None: break
                at += h[3] + 1e-3
                if np.array(h[1]) @ d > 0: best = max(best, at)
                elif tree is c: break
        if best: out[i] = best + .035 + .02 * (i % 2)
    # (the hair round a spot that was lifted is lifted with it, or the cloth shows between two corners of a lock)
    lifted = np.nonzero(out)[0]; far = out.copy()
    for i in np.nonzero(r[:, 2] < 5.34)[0]:
        if len(lifted): far[i] = max(out[i], (out[lifted] * (1 - np.linalg.norm(r[lifted] - r[i], axis=1) / .3) * ((r[lifted, 1] < .06) == (r[i, 1] < .06))).max())
    return v + dirs * far[:, None]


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
    sc = bpy.context.scene; N = 14 if P['top'] == 'suit' else 32
    sc.frame_start = 1; sc.frame_end = N; sc.frame_set(1)
    col = make_obj('body', skin(cv, cw, mats), cf); cl = make_obj('cloth', gv, gf)
    cl.shape_key_add(name='Basis'); k = cl.shape_key_add(name='posed'); k.data.foreach_set('co', skin(gv, gw, mats).ravel()); k.value = 1
    col.modifiers.new('c', 'COLLISION'); col.collision.thickness_outer = .03; col.collision.cloth_friction = 8; col.collision.damping = .8; col.collision.use_culling = True
    g = cl.vertex_groups.new(name='pin')
    # held at the collar; the sleeves are only led along
    p = np.abs(gv) * V(1, 0, 0) + gv * V(0, 1, 1)
    d = np.linalg.norm(p - V(.2, .04, 4.94), axis=1); pin = np.clip(1.25 - d / .3, 0, 1)
    t = (p - J['upperarm_L']) @ ARM; pin = np.maximum(pin, np.where((t > UP + FO - .2) & (p[:, 0] > J['upperarm_L'][0] + .21), .3, 0)); pin = np.maximum(pin, np.where((p[:, 0] > J['upperarm_L'][0] + .03) & (t > .1), .5 * smooth((t - .1) / .45) if P['top'] == 'tee' else .06, 0))
    if P['top'] == 'suit': pin = np.maximum(pin, .35)
    for i in range(len(gv)):
        if pin[i] > 0: g.add([i], float(pin[i]), 'REPLACE')
    m = cl.modifiers.new('cl', 'CLOTH'); s = m.settings
    s.rest_shape_key = cl.data.shape_keys.key_blocks['Basis']
    s.quality = 6; s.mass = .25; s.vertex_group_mass = 'pin'; s.pin_stiffness = 6; s.air_damping = 2
    st = {'jersey': (12, .12), 'hoodie': (13, .35), 'coat': (16, 1.4), 'suit': (30, 4), 'tee': (14, .5), 'flannel': (14, .4)}[P['top']]
    s.tension_stiffness = s.compression_stiffness = st[0]; s.shear_stiffness = st[0] * .4; s.bending_stiffness = st[1]
    s.effector_weights.gravity = 3.0  # (feet for metres)
    m.collision_settings.collision_quality = 3; m.collision_settings.distance_min = .02; m.collision_settings.use_self_collision = False
    m.point_cache.frame_start = 1; m.point_cache.frame_end = N
    for f in range(1, N + 1): sc.frame_set(f)
    out, _ = evaluated(cl)
    if '--debug' in argv: DEBUG.append((out, gf)); DEBUG.append((skin(cv, cw, mats), cf))
    if (~np.isfinite(out).all(1) | (np.linalg.norm(np.nan_to_num(out), axis=1) > 12)).any(): print('  cloth blew up'); out = skin(gv, gw, mats)
    # a shoulder is round: where skinning folds the sleeve down it leaves an edge, and cloth lies over a muscle, not over an edge
    e = np.array([(q[k], q[(k + 1) % len(q)]) for q in gf for k in range(len(q))]); on = np.exp(-(np.linalg.norm(p - J['upperarm_L'] - V(.06, 0, .06), axis=1) / .3) ** 4)[:, None] * .6
    for _ in range(14):
        a = np.zeros_like(out); c = np.zeros(len(out)); np.add.at(a, e[:, 0], out[e[:, 1]]); np.add.at(a, e[:, 1], out[e[:, 0]]); np.add.at(c, e[:, 0], 1); np.add.at(c, e[:, 1], 1)
        out = out + on * (a / np.maximum(c, 1)[:, None] - out)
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
    col = {0: (.03, .12, .45), 1: (.6, .36, .26), 2: (.07, .04, .025), 3: (.04, .05, .09), 4: (.03, .03, .03), 5: (.5, .35, .03), 6: (.6, .36, .26), 7: (.8, .8, .8), 8: (.02, .02, .02), 9: (.8, .78, .7), 10: (.5, .05, .05), 11: (.02, .02, .02)}
    mats = []
    for r in range(12):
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
    k = float(opt('--px', '150')) / 2.5; sc.render.resolution_x = int(W * k); sc.render.resolution_y = int(H * k); sc.render.filepath = os.path.join(d, 'people.png'); bpy.ops.render.render(write_still=True)


DEBUG = []
bpy.ops.wm.read_factory_settings(use_empty=True)
cast = {k: v for k, v in CAST.items() if not ONLY or k in ONLY.split(',')}
done = [build(k, v) for k, v in cast.items()]
write(done)
if PREVIEW: preview(done, PREVIEW)
