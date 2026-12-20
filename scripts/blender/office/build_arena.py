"""Arena backdrop for the office window. Builds a stylised NHL bowl (fictional club) and renders a
wide matte from the office eye. Run headless:
  blender -b --factory-startup -P build_arena.py -- [--samples N] [--preview]
Outputs K:/office-lab/gen/arena_matte.png (+ .exr) and arena_matte.json (camera params)."""
import bpy, bmesh, math, json, sys, random
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SAMPLES = int(argv[argv.index('--samples') + 1]) if '--samples' in argv else 256
PREVIEW = '--preview' in argv
import os as _os; LAB = _os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
GEN = f'{LAB}/gen'
FT = 0.3048
L, W, R = 200 * FT, 85 * FT, 28 * FT
NAVY, GOLD = (0.0070, 0.0152, 0.0467), (0.745, 0.376, 0.019)  # linear

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
rnd = random.Random(11)

def mat(name, col, rough=0.5, metal=0.0, emit=None, estr=1.0, alpha=None, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*emit, 1)
        b.inputs['Emission Strength'].default_value = estr
    if transmission:
        b.inputs['Transmission Weight'].default_value = transmission
    if alpha is not None:
        b.inputs['Alpha'].default_value = alpha
    return m

def obj_from(name, verts, faces, mats=None, mat_idx=None, uvs=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    if mats:
        for m in mats: me.materials.append(m)
        if mat_idx is not None:
            me.polygons.foreach_set('material_index', mat_idx)
    if uvs is not None:
        uvl = me.uv_layers.new(name='UVMap')
        loop_v = np.zeros(len(me.loops), dtype=np.int32)
        me.loops.foreach_get('vertex_index', loop_v)
        uvl.data.foreach_set('uv', np.asarray(uvs, dtype=np.float32)[loop_v].ravel())
    me.update()
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    return o

# ---- outline of the rink offset by d (same vertex count for every d) ----
NS, NA = 36, 20  # straight / arc segments
def outline(d):
    pts, nrm = [], []
    hx, hy = W / 2 - R, L / 2 - R  # arc centres
    corners = [(hx, hy, 0), (-hx, hy, 90), (-hx, -hy, 180), (hx, -hy, 270)]
    rr = R + d
    for ci, (cx, cy, a0) in enumerate(corners):
        for k in range(NA):
            a = math.radians(a0 + 90 * k / NA)
            pts.append((cx + math.cos(a) * rr, cy + math.sin(a) * rr)); nrm.append((math.cos(a), math.sin(a)))
        # straight from end of this arc to start of next arc
        a = math.radians(a0 + 90)
        sx, sy = cx + math.cos(a) * rr, cy + math.sin(a) * rr
        nx_, ny_, _ = corners[(ci + 1) % 4]
        ex, ey = nx_ + math.cos(a) * rr, ny_ + math.sin(a) * rr
        for k in range(NS):
            t = k / NS
            pts.append((sx + (ex - sx) * t, sy + (ey - sy) * t)); nrm.append((math.cos(a), math.sin(a)))
    return np.array(pts), np.array(nrm)

def perimeter_samples(d, spacing):
    p, n = outline(d)
    p2 = np.vstack([p, p[:1]])
    seg = np.linalg.norm(np.diff(p2, axis=0), axis=1)
    cum = np.concatenate([[0], np.cumsum(seg)])
    s = np.arange(spacing / 2, cum[-1], spacing)
    out_p, out_n = [], []
    for v in s:
        i = min(np.searchsorted(cum, v) - 1, len(p) - 1)
        t = (v - cum[i]) / max(seg[i], 1e-9)
        out_p.append(p2[i] + (p2[i + 1] - p2[i]) * t)
        nn = n[i] + (n[(i + 1) % len(n)] - n[i]) * t
        out_n.append(nn / np.linalg.norm(nn))
    return np.array(out_p), np.array(out_n)

def loft(name, profile, material):
    """profile: list of (d, z). Builds a closed loft of the outline through the profile."""
    rings = [outline(d)[0] for d, _ in profile]
    n = len(rings[0]); verts = []; faces = []
    for (d, z), ring in zip(profile, rings):
        verts += [(x, y, z) for x, y in ring]
    for j in range(len(profile) - 1):
        for i in range(n):
            a, b = j * n + i, j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    return obj_from(name, verts, faces, [material])

# ---------------- materials ----------------
img_ice = bpy.data.images.load(f'{GEN}/ice.png')
m_ice = mat('ice', (1, 1, 1), rough=0.12)
nt = m_ice.node_tree
tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img_ice
bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
bsdf.inputs['Coat Weight'].default_value = 0.6
bsdf.inputs['Coat Roughness'].default_value = 0.04
m_board = mat('boards', (0.85, 0.86, 0.88), 0.35)
m_kick = mat('kick', (0.75, 0.55, 0.02), 0.4)
m_rail = mat('rail', (0.02, 0.02, 0.025), 0.4)
m_glass = mat('glass', (0.9, 0.95, 1.0), 0.02, transmission=1.0)
m_concrete = mat('concrete', (0.05, 0.05, 0.055), 0.8)
m_floor = mat('rubber', (0.02, 0.02, 0.022), 0.9)
m_seat = mat('seat', (0.012, 0.022, 0.07), 0.5)
m_suite = mat('suite', (0.01, 0.01, 0.012), 0.2, emit=(1.0, 0.62, 0.32), estr=0.0)
m_roof = mat('roof', (0.006, 0.006, 0.008), 0.9)
m_net = mat('goalpost', (0.7, 0.03, 0.02), 0.3)

# ---------------- ice ----------------
p, _ = outline(0.0)
verts = [(x, y, 0.0) for x, y in p]
uvs = [((y + L / 2) / L, (x + W / 2) / W) for x, y in p]
ice = obj_from('Ice', verts, [tuple(range(len(verts)))], [m_ice], uvs=uvs)

# ---------------- boards + glass ----------------
loft('Kick', [(0, 0), (0, 0.22)], m_kick)
loft('Boards', [(0, 0.22), (0, 1.0)], m_board)
loft('Rail', [(0, 1.0), (0, 1.07), (0.12, 1.07), (0.12, 0)], m_rail)
loft('Glass', [(0.06, 1.07), (0.06, 2.6)], m_glass)
loft('Apron', [(0.12, 0.0), (1.6, 0.0)], m_floor)

# ---------------- seating bowl ----------------
lower = [(1.6 + i * 0.85, 1.1 + i * 0.42) for i in range(22)]
upper_d0, upper_z0 = 1.6 + 22 * 0.85 + 2.5, 1.1 + 22 * 0.42 + 5.0
upper = [(upper_d0 + i * 0.85, upper_z0 + i * 0.56) for i in range(19)]

def tiers(rows, depth=0.85):
    prof = []
    for (d, z) in rows:
        prof += [(d, z), (d + depth, z)]
    return prof

loft('LowerFront', [(1.6, 0), (1.6, 1.1)], m_concrete)
loft('LowerBowl', tiers(lower), m_concrete)
# suite level wall with lit windows
ld, lz = lower[-1][0] + 0.85, lower[-1][1]
loft('SuiteFloor', [(ld, lz), (ld + 0.6, lz)], m_concrete)
loft('SuiteWall', [(ld + 0.6, lz), (ld + 0.6, lz + 0.9)], m_concrete)
suites = loft('Suites', [(ld + 0.6, lz + 0.9), (ld + 0.6, lz + 3.1)], m_suite)
loft('RibbonBase', [(ld + 0.6, lz + 3.1), (ld + 0.6, upper_z0 - 0.9)], m_concrete)
loft('UpperFront', [(ld + 0.6, upper_z0 - 0.9), (upper_d0, upper_z0 - 0.9), (upper_d0, upper_z0)], m_concrete)
loft('UpperBowl', tiers(upper), m_concrete)
ud, uz = upper[-1][0] + 0.85, upper[-1][1]
loft('BackWall', [(ud, uz), (ud, uz + 6)], m_concrete)
loft('RoofEdge', [(ud, uz + 6), (ud, 40)], m_roof)
bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, 40)); bpy.context.object.data.materials.append(m_roof)

# LED ribbon board texture (team colours)
ribbon_img = bpy.data.images.new('ribbon', 2048, 64)
px = np.zeros((64, 2048, 4), dtype=np.float32); px[..., 3] = 1
for x0 in range(0, 2048, 256):
    px[:, x0:x0 + 180, :3] = NAVY
    px[18:46, x0 + 20:x0 + 160, :3] = GOLD
    px[:, x0 + 180:x0 + 256, :3] = (0.9, 0.9, 0.95)
ribbon_img.pixels.foreach_set(px.ravel())
ribbon_img.pack()
m_ribbon = mat('ribbon', (0, 0, 0), 0.3)
rt = m_ribbon.node_tree
rtx = rt.nodes.new('ShaderNodeTexImage'); rtx.image = ribbon_img
rb = next(n for n in rt.nodes if n.type == 'BSDF_PRINCIPLED')
rt.links.new(rtx.outputs['Color'], rb.inputs['Emission Color'])
rb.inputs['Emission Strength'].default_value = 3.0
rib = loft('Ribbon', [(ld + 0.62, lz + 3.3), (ld + 0.62, lz + 4.2)], m_ribbon)
# UV the ribbon around the perimeter
me = rib.data; uvl = me.uv_layers.new(name='UVMap')
n = len(outline(0)[0])
for poly in me.polygons:
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index
        i, j = vi % n, vi // n
        uvl.data[li].uv = ((i / n) * 6.0, j)

# suite windows: dark glass, warm lit boxes with mullions
suite_img = bpy.data.images.new('suites', 4096, 64)
spx2 = np.zeros((64, 4096, 4), dtype=np.float32); spx2[..., 3] = 1
spx2[..., :3] = (0.01, 0.01, 0.012)
for x0 in range(0, 4096, 64):
    warm = rnd.uniform(0.15, 0.9)
    spx2[10:54, x0 + 4:x0 + 60, :3] = (warm, warm * 0.55, warm * 0.25)
    spx2[10:54, x0 + 30:x0 + 32, :3] = 0.01
suite_img.pixels.foreach_set(spx2.ravel()); suite_img.pack()
st = m_suite.node_tree
sb = next(nn for nn in st.nodes if nn.type == 'BSDF_PRINCIPLED')
stx = st.nodes.new('ShaderNodeTexImage'); stx.image = suite_img
st.links.new(stx.outputs['Color'], sb.inputs['Emission Color'])
sb.inputs['Emission Strength'].default_value = 1.2
me = suites.data; uvl = me.uv_layers.new(name='UVMap')
for poly in me.polygons:
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index
        i, j = vi % n, vi // n
        uvl.data[li].uv = ((i / n) * 3.0, j)

# players at a centre-ice faceoff
m_home = mat('home', NAVY, 0.6); m_away = mat('away', (0.85, 0.85, 0.87), 0.6)
m_helm = mat('helmet', (0.02, 0.02, 0.02), 0.3); m_ref = mat('ref', (0.6, 0.6, 0.6), 0.6)
spots = [(0, -0.6, m_home), (0, 0.6, m_away), (-6.5, -1.8, m_home), (6.5, -1.8, m_home), (-6.5, 1.8, m_away), (6.5, 1.8, m_away),
         (-3, -7, m_home), (3, -7, m_home), (-3, 7, m_away), (3, 7, m_away), (0, -26, m_home), (0, 26, m_away), (1.2, 0, m_ref), (-11, 4, m_ref)]
for (x, y, m) in spots:
    bpy.ops.mesh.primitive_cylinder_add(radius=0.17, depth=0.62, location=(x, y, 0.31)); bpy.context.object.data.materials.append(m_helm)
    bpy.ops.mesh.primitive_cone_add(radius1=0.24, radius2=0.3, depth=0.62, location=(x, y + 0.08, 0.9), rotation=(math.radians(-18), 0, 0), vertices=12)
    bpy.context.object.data.materials.append(m)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.13, location=(x, y + 0.2, 1.32)); bpy.context.object.data.materials.append(m_helm)

# ---------------- crowd (vectorised boxes) ----------------
def boxes(centers, sizes):
    c = np.asarray(centers); s = np.asarray(sizes) / 2
    corners = np.array([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]])
    V = (c[:, None, :] + corners[None] * s[:, None, :]).reshape(-1, 3)
    F0 = np.array([[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])
    F = (F0[None] + 8 * np.arange(len(c))[:, None, None]).reshape(-1, 4)
    return V, F

shirt_palette = [NAVY] * 6 + [GOLD] * 3 + [(0.8, 0.8, 0.82)] * 3 + [(0.03, 0.03, 0.03)] * 3 + [(0.25, 0.02, 0.02), (0.05, 0.12, 0.25), (0.35, 0.33, 0.3), (0.12, 0.12, 0.13)]
skin = [(0.55, 0.38, 0.28), (0.42, 0.26, 0.17), (0.25, 0.14, 0.09), (0.62, 0.46, 0.36), (0.3, 0.2, 0.12)]
crowd_mats = [mat(f'shirt{i}', tuple(v * 0.55 for v in c), 0.8) for i, c in enumerate(shirt_palette)]
skin_mats = [mat(f'skin{i}', c, 0.6) for i, c in enumerate(skin)]
allm = crowd_mats + skin_mats + [m_seat]
Vs, Fs, Ms = [], [], []
nv = 0
for rows in (lower, upper):
    for (d, z) in rows:
        P, N = perimeter_samples(d + 0.42, 0.53)
        for (x, y), (nx, ny) in zip(P, N):
            # skip the near end (under the office) to save time
            yaw = math.atan2(ny, nx)
            seat_back = (x + nx * 0.3, y + ny * 0.3, z + 0.45)
            sv, sf = boxes([seat_back], [[0.48, 0.48, 0.08]] if False else [[0.42, 0.1, 0.42]])
            if rnd.random() < 0.92:
                c = np.array([[x + nx * 0.05, y + ny * 0.05, z + 0.62 + rnd.uniform(-0.04, 0.06)], [x + nx * 0.02, y + ny * 0.02, z + 1.02 + rnd.uniform(-0.03, 0.05)]])
                s = np.array([[0.36, 0.3, 0.5], [0.17, 0.17, 0.2]])
                pv, pf = boxes(c, s)
                Vs.append(pv); Fs.append(pf + nv); nv += len(pv)
                Ms += [rnd.randrange(len(crowd_mats))] * 6 + [len(crowd_mats) + rnd.randrange(len(skin_mats))] * 6
            else:
                Vs.append(sv); Fs.append(sf + nv); nv += len(sv); Ms += [len(allm) - 1] * 6
crowd = obj_from('Crowd', np.vstack(Vs).tolist(), np.vstack(Fs).tolist(), allm, np.array(Ms, dtype=np.int32))
print('crowd faces', len(Ms))

# ---------------- goals, benches ----------------
for s in (-1, 1):
    gy = s * (L / 2 - 11 * FT)
    for gx in (-0.915, 0.915):
        bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=1.22, location=(gx, gy, 0.61))
        bpy.context.object.data.materials.append(m_net)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.03, depth=1.83, location=(0, gy, 1.22), rotation=(0, math.pi / 2, 0))
    bpy.context.object.data.materials.append(m_net)

# ---------------- centre-hung scoreboard ----------------
from_font = 'C:/Windows/Fonts/arialbd.ttf'
sb_img = bpy.data.images.new('scoreboard', 1024, 640)
spx = np.zeros((640, 1024, 4), dtype=np.float32); spx[..., 3] = 1
spx[:, :, :3] = (0.004, 0.006, 0.012)
spx[40:600, 40:984, :3] = NAVY
spx[470:600, 40:984, :3] = GOLD
spx[120:420, 380:644, :3] = (0.9, 0.9, 0.92)
sb_img.pixels.foreach_set(spx.ravel()); sb_img.pack()
m_sb = mat('scoreboard', (0, 0, 0), 0.3)
sbt = m_sb.node_tree; sbx = sbt.nodes.new('ShaderNodeTexImage'); sbx.image = sb_img
sbb = next(n for n in sbt.nodes if n.type == 'BSDF_PRINCIPLED')
sbt.links.new(sbx.outputs['Color'], sbb.inputs['Emission Color']); sbb.inputs['Emission Strength'].default_value = 2.5
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 21))
board = bpy.context.object; board.scale = (7, 9, 4.5); board.data.materials.append(m_sb)
bpy.ops.object.transform_apply(scale=True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.cube_project(cube_size=1.0); bpy.ops.object.mode_set(mode='OBJECT')
bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 24.6))
top = bpy.context.object; top.scale = (7.4, 9.4, 1.4); top.data.materials.append(m_rail)

# ---------------- banners in the rafters (far end) ----------------
m_ban = mat('banner', NAVY, 0.7)
m_ban2 = mat('banner_trim', GOLD, 0.5)
for i, bx in enumerate((-9, -5.4, -1.8, 1.8, 5.4, 9)):
    bpy.ops.mesh.primitive_plane_add(size=1, location=(bx, L / 2 + 6, 27), rotation=(math.pi / 2, 0, 0))
    b = bpy.context.object; b.scale = (2.6, 4.2, 1); b.data.materials.append(m_ban)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(bx, L / 2 + 5.98, 28.2), rotation=(math.pi / 2, 0, 0))
    t = bpy.context.object; t.scale = (2.0, 0.5, 1); t.data.materials.append(m_ban2)

# ---------------- lights ----------------
world = bpy.data.worlds.new('w'); scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.002, 0.002, 0.003, 1)
for ix in (-1, 0, 1):
    for iy in range(-3, 4):
        ld_ = bpy.data.lights.new(f'ice{ix}{iy}', 'AREA'); ld_.size = 5.0; ld_.energy = 5200
        ld_.color = (0.95, 0.97, 1.0)
        o = bpy.data.objects.new(ld_.name, ld_); o.location = (ix * 8, iy * 9.5, 30); scene.collection.objects.link(o)
for k in range(12):
    a = k / 12 * math.tau
    ld_ = bpy.data.lights.new(f'bowl{k}', 'AREA'); ld_.size = 6; ld_.energy = 210; ld_.color = (1.0, 0.93, 0.85)
    o = bpy.data.objects.new(ld_.name, ld_); o.location = (math.cos(a) * 18, math.sin(a) * 36, 34)
    o.rotation_euler = (Vector((math.cos(a) * 34, math.sin(a) * 60, 10)) - o.location).to_track_quat('-Z', 'Y').to_euler()
    scene.collection.objects.link(o)

# ---------------- camera: the office eye ----------------
EYE = Vector((0.0, -(L / 2 + 27.0), 26.0))
PITCH = -24.0
HFOV = 125.0
cam_d = bpy.data.cameras.new('matte'); cam_d.lens_unit = 'FOV'; cam_d.sensor_fit = 'HORIZONTAL'
cam_d.angle = math.radians(HFOV); cam_d.clip_end = 500
cam = bpy.data.objects.new('matte', cam_d); scene.collection.objects.link(cam)
cam.location = EYE; cam.rotation_euler = (math.radians(90 + PITCH), 0, 0)
scene.camera = cam

r = scene.render
try:
    r.engine = 'CYCLES'
except TypeError as e:
    print(e)
scene.cycles.device = 'GPU'
prefs = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try:
        prefs.compute_device_type = t; break
    except TypeError:
        pass
prefs.get_devices()
for dev in prefs.devices: dev.use = True
scene.cycles.samples = 64 if PREVIEW else SAMPLES
scene.cycles.use_denoising = True
r.resolution_x, r.resolution_y = (2048, 1024) if PREVIEW else (6144, 3072)
r.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = 0.0
r.image_settings.file_format = 'PNG'
r.filepath = f'{GEN}/arena_matte.png'
bpy.ops.render.render(write_still=True)
json.dump({'eye_arena': list(EYE), 'pitch_deg': PITCH, 'hfov_deg': HFOV, 'aspect': 2.0, 'display_pitch_deg': -6.0, 'display_hfov_deg': 100.0}, open(f'{GEN}/arena_matte.json', 'w'))
bpy.ops.wm.save_as_mainfile(filepath=f'{LAB}/arena.blend')
from_img = bpy.data.images.load(f'{GEN}/arena_matte.png')
print('done')
