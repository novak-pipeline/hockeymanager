"""The Office (GM's office, The Show) — procedural build + CC0 Poly Haven props.
  blender -b --factory-startup -P build_office.py
Saves K:/office-lab/office.blend and K:/office-lab/gen/office_cams.json.
Every object carries custom props:  bake = 'SHELL' | 'FURN' | 'PROPS' | ''  (lightmap group, '' = IBL only)
                                    hotspot = 'computer' | 'phone' | 'trophies' | 'door' (optional)."""
import bpy, bmesh, math, json, os
from mathutils import Vector, Matrix, Euler

A = 'K:/office-lab/assets'
G = 'K:/office-lab/gen'
FT = 0.3048
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.name = 'Office'
COL = scene.collection

# ------------------------------------------------------------------ helpers
def nodes_of(m):
    return m.node_tree.nodes, m.node_tree.links

def bsdf_of(m):
    return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')

MATS = {}
def flat(name, col, rough=0.5, metal=0.0, coat=0.0, spec=0.5):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = bsdf_of(m)
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    b.inputs['Specular IOR Level'].default_value = spec
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.08
    MATS[name] = m
    return m

def emissive(name, col, strength, image=None):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = bsdf_of(m)
    b.inputs['Base Color'].default_value = (0, 0, 0, 1)
    b.inputs['Roughness'].default_value = 0.25
    b.inputs['Emission Color'].default_value = (*col, 1)
    b.inputs['Emission Strength'].default_value = strength
    if image:
        nt, lk = nodes_of(m)
        t = nt.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(image)
        lk.new(t.outputs['Color'], b.inputs['Emission Color'])
    m['emissive'] = 1
    MATS[name] = m
    return m

def textured(name, diffuse, scale_m=1.0, nor=None, arm=None, rough=None, metal=0.0, coat=0.0, base_tint=None, nrm_strength=1.0):
    """PBR from image maps; UV0 is metric (1 UV unit = 1 m), so Mapping scale = 1/texture size."""
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt, lk = nodes_of(m); b = bsdf_of(m)
    uv = nt.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    mp = nt.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1 / scale_m, 1 / scale_m, 1)
    lk.new(uv.outputs['UV'], mp.inputs['Vector'])
    def img(path, non_color=False):
        t = nt.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
        if non_color: t.image.colorspace_settings.name = 'Non-Color'
        lk.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t
    d = img(diffuse)
    lk.new(d.outputs['Color'], b.inputs['Base Color'])
    if arm:
        a = img(arm, True)
        sep = nt.new('ShaderNodeSeparateColor')
        lk.new(a.outputs['Color'], sep.inputs['Color'])
        lk.new(sep.outputs['Green'], b.inputs['Roughness'])
        if metal: lk.new(sep.outputs['Blue'], b.inputs['Metallic'])
    if rough is not None and not arm:
        b.inputs['Roughness'].default_value = rough
    if nor:
        n = img(nor, True)
        nm = nt.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = nrm_strength
        lk.new(n.outputs['Color'], nm.inputs['Color'])
        lk.new(nm.outputs['Normal'], b.inputs['Normal'])
    if coat:
        b.inputs['Coat Weight'].default_value = coat
        b.inputs['Coat Roughness'].default_value = 0.12
    MATS[name] = m
    return m

def image_mat(name, path, rough=0.5, metal=0.0, coat=0.0):
    """Base colour from a 0-1 UV'd image (photos, pennant, plaques)."""
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt, lk = nodes_of(m); b = bsdf_of(m)
    t = nt.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(path, check_existing=True)
    uv = nt.new('ShaderNodeUVMap'); uv.uv_map = 'UVMap'
    lk.new(uv.outputs['UV'], t.inputs['Vector'])
    lk.new(t.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    MATS[name] = m
    return m

def tag(o, bake='', hotspot=None):
    o['bake'] = bake
    if hotspot: o['hotspot'] = hotspot
    return o

def link(o):
    COL.objects.link(o); return o

def box_uv(me, matrix=Matrix()):
    """metric tri-planar box projection in world space -> UVMap"""
    bm = bmesh.new(); bm.from_mesh(me)
    uvl = bm.loops.layers.uv.get('UVMap') or bm.loops.layers.uv.new('UVMap')
    rot = matrix.to_3x3()
    for f in bm.faces:
        n = rot @ f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        for l in f.loops:
            p = matrix @ l.vert.co
            if ax == 0: u, v = p.y * (1 if n.x > 0 else -1), p.z
            elif ax == 1: u, v = p.x * (-1 if n.y > 0 else 1), p.z
            else: u, v = p.x, p.y
            l[uvl].uv = (u, v)
    bm.to_mesh(me); bm.free()

def box(name, size, loc, mat, bake='SHELL', bevel=0.0, rot=(0, 0, 0), hotspot=None, segs=2):
    sx, sy, sz = size
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(bevel, min(size) * 0.45), segments=segs, profile=0.5, affect='EDGES')
    bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me))
    o.location = loc; o.rotation_euler = rot
    me.materials.append(mat)
    bpy.context.view_layer.update()
    box_uv(me, o.matrix_world)
    for p in me.polygons: p.use_smooth = bevel > 0
    if bevel > 0:
        me.shade_smooth_by_angle(angle=math.radians(35)) if hasattr(me, 'shade_smooth_by_angle') else None
    return tag(o, bake, hotspot)

def plane(name, w, h, loc, rot, mat, bake='', uv01=True, hotspot=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [], [(0, 1, 2, 3)])
    uvl = me.uv_layers.new(name='UVMap')
    for i, uv in enumerate([(0, 0), (1, 0), (1, 1), (0, 1)]):
        uvl.data[i].uv = uv
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    me.materials.append(mat)
    if not uv01:
        bpy.context.view_layer.update(); box_uv(me, o.matrix_world)
    return tag(o, bake, hotspot)

def lathe(name, profile, mat, loc, segs=48, bake=''):
    """profile: [(r, z), ...] from bottom outer to top; spun around Z."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, angle=math.tau, steps=segs, axis=(0, 0, 1), cent=(0, 0, 0))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    me.uv_layers.new(name='UVMap')
    o = link(bpy.data.objects.new(name, me)); o.location = loc
    me.materials.append(mat)
    if hasattr(me, 'shade_smooth_by_angle'): me.shade_smooth_by_angle(angle=math.radians(50))
    return tag(o, bake)

def cyl(name, r, h, loc, mat, rot=(0, 0, 0), bake='', verts=32, bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=verts, radius1=r, radius2=r, depth=h)
    if bevel:
        bmesh.ops.bevel(bm, geom=[e for e in bm.edges if len(e.link_faces) == 2 and abs(e.link_faces[0].normal.z) > 0.9 or abs(e.link_faces[-1].normal.z) > 0.9], offset=bevel, segments=2, affect='EDGES')
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = abs(p.normal.z) < 0.9
    o = link(bpy.data.objects.new(name, me)); o.location = loc; o.rotation_euler = rot
    me.materials.append(mat)
    bpy.context.view_layer.update(); box_uv(me, o.matrix_world)
    return tag(o, bake)

def import_gltf(path, name, loc, rot_z=0.0, scale=1.0, bake='PROPS'):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    root = bpy.data.objects.new(name, None); link(root)
    for o in new:
        if o.parent is None: o.parent = root
        if o.type == 'MESH':
            tag(o, bake)
            for uv in o.data.uv_layers:
                if uv.name != 'UVMap' and len(o.data.uv_layers) == 1: uv.name = 'UVMap'
    root.location = loc; root.rotation_euler = (0, 0, rot_z); root.scale = (scale,) * 3
    return root, new

def append_blend(path, name, loc, rot_z=0.0, pick=None, bake='PROPS'):
    with bpy.data.libraries.load(path) as (src, dst):
        dst.objects = [n for n in src.objects if pick is None or pick(n)]
    root = bpy.data.objects.new(name, None); link(root)
    for o in dst.objects:
        if o is None: continue
        link(o)
        if o.parent is None or o.parent.name not in COL.objects: o.parent = root
        if o.type == 'MESH': tag(o, bake)
    root.location = loc; root.rotation_euler = (0, 0, rot_z)
    return root, [o for o in dst.objects if o]

# ------------------------------------------------------------------ materials
T = f'{A}/textures'
m_floor = textured('parquet', f'{T}/herringbone_parquet/herringbone_parquet_Diffuse_2k.jpg', 3.4,
                   nor=f'{T}/herringbone_parquet/herringbone_parquet_nor_gl_2k.jpg', arm=f'{T}/herringbone_parquet/herringbone_parquet_arm_2k.jpg', coat=0.25)
m_wall = textured('wall_paint', f'{G}/wall_paint.jpg', 3.2, nor=f'{T}/plastered_wall_04/plastered_wall_04_nor_gl_2k.jpg', rough=0.85, nrm_strength=0.35)
m_ceiling = flat('ceiling', (0.80, 0.78, 0.74), 0.9)
m_walnut = textured('walnut', f'{G}/walnut_dark.jpg', 1.8,
                    nor=f'{T}/walnut_veneer/walnut_veneer_nor_gl_2k.jpg', arm=f'{T}/walnut_veneer/walnut_veneer_arm_2k.jpg', coat=0.35)
m_rug = textured('rug', f'{G}/rug_navy.jpg', 0.6, nor=f'{T}/wool_boucle/wool_boucle_nor_gl_1k.jpg', rough=0.95)
m_leather = textured('desk_pad', f'{T}/brown_leather/brown_leather_Diffuse_1k.jpg', 0.4,
                     nor=f'{T}/brown_leather/brown_leather_nor_gl_1k.jpg', arm=f'{T}/brown_leather/brown_leather_arm_1k.jpg')
m_bronze = flat('dark_bronze', (0.035, 0.03, 0.026), 0.35, 1.0)
m_niche = flat('niche_back', (0.018, 0.022, 0.032), 0.9)
m_plinth = flat('plinth', (0.01, 0.01, 0.01), 0.6)
m_trim = flat('trim_paint', (0.72, 0.70, 0.66), 0.5)
m_silver = flat('silver', (0.78, 0.79, 0.8), 0.2, 1.0)
m_gold = flat('gold', (1.0, 0.74, 0.34), 0.18, 1.0)
m_brass = flat('brass', (0.78, 0.58, 0.3), 0.3, 1.0)
m_alu = flat('aluminium', (0.8, 0.81, 0.83), 0.3, 1.0)
m_graphite = flat('graphite', (0.025, 0.026, 0.03), 0.45)
m_keys = flat('keys', (0.05, 0.05, 0.055), 0.5)
m_phone_keys = flat('phone_keys', (0.09, 0.09, 0.1), 0.45)
m_rubber = flat('puck_rubber', (0.012, 0.012, 0.012), 0.55)
m_acrylic = flat('glass_acrylic', (1, 1, 1), 0.02); bsdf_of(m_acrylic).inputs['Transmission Weight'].default_value = 1.0
m_glass = flat('glass_window', (1, 1, 1), 0.0); bsdf_of(m_glass).inputs['Transmission Weight'].default_value = 1.0
m_mat_board = flat('frame_mat', (0.86, 0.85, 0.82), 0.8)
m_black_frame = flat('frame_black', (0.015, 0.015, 0.016), 0.4)
m_navy = flat('team_navy', (0.0070, 0.0152, 0.0467), 0.5)
m_gold_paint = flat('team_gold', (0.745, 0.376, 0.019), 0.45)
m_ceramic = flat('mug_ceramic', (0.0090, 0.018, 0.05), 0.25, coat=0.6)
m_paper = flat('paper', (0.85, 0.84, 0.8), 0.8)
m_led = emissive('led_warm', (1.0, 0.72, 0.45), 6.0)
m_led_cove = emissive('led_cove', (1.0, 0.64, 0.36), 16.0)
m_downlight = emissive('downlight', (1.0, 0.85, 0.7), 25.0)
m_screen = emissive('screen', (1, 1, 1), 1.4, f'{G}/screen_ui.png')
m_phone_screen = emissive('phone_screen', (1, 1, 1), 1.2, f'{G}/phone_ui.png')
m_led_red = emissive('led_red', (1.0, 0.05, 0.03), 12.0)
m_sidelight = emissive('sidelight_frost', (1.0, 0.78, 0.55), 0.35)

# ------------------------------------------------------------------ room shell (SHELL)
RX, RY, H = 3.5, 3.0, 3.1      # half extents, ceiling (coffer) height
SOFFIT = 2.85                  # perimeter soffit underside
TH = 0.15
box('Floor', (2 * RX, 2 * RY, 0.04), (0, 0, -0.02), m_floor)
box('Wall_S', (2 * RX + 2 * TH, TH, H + 0.1), (0, -RY - TH / 2, H / 2), m_wall)
box('Wall_E', (TH, 2 * RY, H + 0.1), (RX + TH / 2, 0, H / 2), m_wall)
# west wall with door opening y[-1.75,-0.75] z[0,2.3] and frosted sidelight y[-2.1,-1.85]
DOOR_Y0, DOOR_Y1, DOOR_H = -1.75, -0.75, 2.3
SL_Y0, SL_Y1 = -2.12, -1.86
box('Wall_W_a', (TH, DOOR_Y1 - (-RY) - (DOOR_Y1 - SL_Y0), H + 0.1), (-RX - TH / 2, (-RY + SL_Y0) / 2, H / 2), m_wall)
box('Wall_W_mid', (TH, DOOR_Y0 - SL_Y1, DOOR_H), (-RX - TH / 2, (SL_Y1 + DOOR_Y0) / 2, DOOR_H / 2), m_wall)
box('Wall_W_b', (TH, RY - DOOR_Y1, H + 0.1), (-RX - TH / 2, (DOOR_Y1 + RY) / 2, H / 2), m_wall)
box('Wall_W_head', (TH, DOOR_Y1 - SL_Y0, H - DOOR_H + 0.1), (-RX - TH / 2, (SL_Y0 + DOOR_Y1) / 2, (DOOR_H + H) / 2 + 0.05), m_wall)
# north: glazing x[-3.1,3.1], piers + header + curb
WX = 3.1
box('Wall_N_pierW', (RX - WX, TH, H + 0.1), (-(RX + WX) / 2, RY + TH / 2, H / 2), m_wall)
box('Wall_N_pierE', (RX - WX, TH, H + 0.1), ((RX + WX) / 2, RY + TH / 2, H / 2), m_wall)
box('Wall_N_header', (2 * WX, TH, H - SOFFIT + 0.1), (0, RY + TH / 2, (SOFFIT + H) / 2 + 0.05), m_wall)
box('Window_curb', (2 * WX, 0.16, 0.06), (0, RY - 0.02, 0.03), m_bronze, bevel=0.004)
for i, x in enumerate((-WX, -WX / 2, 0, WX / 2, WX)):
    box(f'Mullion_{i}', (0.06, 0.12, SOFFIT - 0.06), (x, RY, 0.06 + (SOFFIT - 0.06) / 2), m_bronze, bevel=0.004)
box('Window_head', (2 * WX, 0.12, 0.05), (0, RY, SOFFIT - 0.025), m_bronze, bevel=0.004)
g = plane('Glass', 2 * WX, SOFFIT, (0, RY + 0.01, SOFFIT / 2), (math.radians(90), 0, 0), m_glass)
# ceiling: perimeter soffit band (0.7 wide) at 2.85, raised coffer at 3.1 with LED cove
SB = 0.7
box('Ceiling_coffer', (2 * RX, 2 * RY, 0.05), (0, 0, H + 0.025), m_ceiling)
for nm, sz, lc in [('Soffit_N', (2 * RX, SB, H - SOFFIT), (0, RY - SB / 2, (SOFFIT + H) / 2)),
                   ('Soffit_S', (2 * RX, SB, H - SOFFIT), (0, -RY + SB / 2, (SOFFIT + H) / 2)),
                   ('Soffit_E', (SB, 2 * RY - 2 * SB, H - SOFFIT), (RX - SB / 2, 0, (SOFFIT + H) / 2)),
                   ('Soffit_W', (SB, 2 * RY - 2 * SB, H - SOFFIT), (-RX + SB / 2, 0, (SOFFIT + H) / 2))]:
    box(nm, sz, lc, m_ceiling)
# cove ledge + LED strip (inner edge of the soffit), faces up
IX, IY = RX - SB, RY - SB
for nm, sz, lc in [('Cove_N', (2 * IX, 0.12, 0.02), (0, IY - 0.06, 2.96)), ('Cove_S', (2 * IX, 0.12, 0.02), (0, -IY + 0.06, 2.96)),
                   ('Cove_E', (0.12, 2 * IY, 0.02), (IX - 0.06, 0, 2.96)), ('Cove_W', (0.12, 2 * IY, 0.02), (-IX + 0.06, 0, 2.96))]:
    box(nm, sz, lc, m_ceiling)
for nm, sz, lc in [('CoveLip_N', (2 * IX, 0.015, 0.06), (0, IY - 0.12, 2.98)), ('CoveLip_S', (2 * IX, 0.015, 0.06), (0, -IY + 0.12, 2.98)),
                   ('CoveLip_E', (0.015, 2 * IY, 0.06), (IX - 0.12, 0, 2.98)), ('CoveLip_W', (0.015, 2 * IY, 0.06), (-IX + 0.12, 0, 2.98))]:
    box(nm, sz, lc, m_ceiling)
for nm, sz, lc in [('CoveLED_N', (2 * IX - 0.1, 0.02, 0.01), (0, IY - 0.04, 2.975)), ('CoveLED_S', (2 * IX - 0.1, 0.02, 0.01), (0, -IY + 0.04, 2.975)),
                   ('CoveLED_E', (0.02, 2 * IY - 0.1, 0.01), (IX - 0.04, 0, 2.975)), ('CoveLED_W', (0.02, 2 * IY - 0.1, 0.01), (-IX + 0.04, 0, 2.975))]:
    box(nm, sz, lc, m_led_cove, bake='')
# baseboards
for nm, sz, lc in [('Base_S', (2 * RX, 0.015, 0.09), (0, -RY + 0.0075, 0.045)), ('Base_E', (0.015, 2 * RY, 0.09), (RX - 0.0075, 0, 0.045)),
                   ('Base_W1', (0.015, RY + SL_Y0, 0.09), (-RX + 0.0075, (-RY + SL_Y0) / 2, 0.045)),
                   ('Base_W2', (0.015, RY - DOOR_Y1, 0.09), (-RX + 0.0075, (DOOR_Y1 + RY) / 2, 0.045))]:
    box(nm, sz, lc, m_trim)

# ------------------------------------------------------------------ downlights (emissive discs + spots)
def downlight(name, x, y, z, energy, aim=None, size=60, blend=0.55):
    cyl(name + '_disc', 0.045, 0.006, (x, y, z - 0.002), m_downlight, bake='')
    cyl(name + '_ring', 0.06, 0.004, (x, y, z - 0.001), m_alu, bake='')
    ld = bpy.data.lights.new(name, 'SPOT'); ld.energy = energy * 1.35; ld.spot_size = math.radians(size); ld.spot_blend = blend
    ld.shadow_soft_size = 0.04; ld.color = (1.0, 0.80, 0.60)
    o = link(bpy.data.objects.new(name, ld)); o.location = (x, y, z - 0.01)
    tgt = Vector(aim) if aim else Vector((x, y, 0))
    o.rotation_euler = (tgt - o.location).to_track_quat('-Z', 'Y').to_euler()
    return o
downlight('DL_desk', 0.0, 1.45, H, 90, size=70)
downlight('DL_chair', -0.3, 0.2, H, 35, size=80)
for i, y in enumerate((-1.45, 0.05, 1.55)):
    downlight(f'DL_trophy{i}', 2.95, y, SOFFIT, 45, aim=(3.5, y, 1.2), size=55)
for i, y in enumerate((0.35, 1.75)):
    downlight(f'DL_cred{i}', -2.95, y, SOFFIT, 40, aim=(-3.5, y, 1.0), size=60)
downlight('DL_door', -2.95, -1.25, SOFFIT, 30, aim=(-3.5, -1.25, 1.0), size=60)
downlight('DL_south', 0.0, -2.65, SOFFIT, 30, aim=(0, -3.0, 1.0), size=70)
downlight('DL_window_w', -1.6, 2.65, SOFFIT, 14, size=60)
downlight('DL_window_e', 1.6, 2.65, SOFFIT, 14, size=60)

# window: arena light coming in (cool), and the cove glow helper
wl = bpy.data.lights.new('WindowLight', 'AREA'); wl.shape = 'RECTANGLE'; wl.size = 2 * WX; wl.size_y = SOFFIT
wl.energy = 90; wl.color = (0.82, 0.88, 1.0)
o = link(bpy.data.objects.new('WindowLight', wl)); o.location = (0, RY - 0.05, SOFFIT / 2); o.rotation_euler = (math.radians(-90), 0, 0)

# ------------------------------------------------------------------ arena matte beyond the window
mj = json.load(open(f'{G}/arena_matte.json'))
EYE_O = Vector((0.0, -1.0, 1.5))
# matte-painting cheat: shown at a gentler pitch and a narrower angle than it was rendered (reads as further away)
pitch = math.radians(mj['display_pitch_deg']); hfov = math.radians(mj['display_hfov_deg'])
D = 70.0
fwd = Vector((0, math.cos(pitch), math.sin(pitch)))
mw = 2 * D * math.tan(hfov / 2); mh = mw / mj['aspect']
m_matte = emissive('arena_matte', (1, 1, 1), 1.05, f'{G}/arena_matte_soft.jpg')
matte = plane('ArenaMatte', mw, mh, EYE_O + fwd * D, (math.radians(90) + pitch, 0, 0), m_matte)
matte.visible_diffuse = False; matte.visible_shadow = False
matte['matte'] = 1

# ------------------------------------------------------------------ desk (FURN) — waterfall walnut
DX, DY, DZ = 0.0, 1.55, 0.76
box('Desk_top', (2.1, 0.92, 0.05), (DX, DY, DZ - 0.025), m_walnut, bake='FURN', bevel=0.006, hotspot='computer')
box('Desk_side_L', (0.05, 0.92, DZ - 0.05), (DX - 1.025, DY, (DZ - 0.05) / 2), m_walnut, bake='FURN', bevel=0.006)
box('Desk_side_R', (0.05, 0.92, DZ - 0.05), (DX + 1.025, DY, (DZ - 0.05) / 2), m_walnut, bake='FURN', bevel=0.006)
box('Desk_modesty', (2.0, 0.03, 0.42), (DX, DY + 0.38, DZ - 0.26), m_walnut, bake='FURN', bevel=0.004)
box('Desk_pedestal', (0.5, 0.7, 0.6), (DX + 0.72, DY + 0.0, 0.32), m_walnut, bake='FURN', bevel=0.005)
for i, z in enumerate((0.16, 0.36, 0.53)):
    box(f'Desk_drawer_gap{i}', (0.46, 0.004, 0.006), (DX + 0.72, DY - 0.351, z), m_plinth, bake='FURN')
box('Desk_pedestal_plinth', (0.46, 0.66, 0.02), (DX + 0.72, DY, 0.01), m_plinth, bake='FURN')
box('Desk_pad', (0.95, 0.46, 0.004), (DX - 0.3, DY - 0.12, DZ + 0.002), m_leather, bake='FURN', bevel=0.0015)

# monitor (PROPS) facing the chair (-Y), slightly toed in
MON = Vector((DX - 0.42, DY + 0.2, DZ))
mon_rot = math.radians(12)
def at(local, base=MON, rz=mon_rot):
    return tuple(base + Matrix.Rotation(rz, 3, 'Z') @ Vector(local))
box('Mon_base', (0.24, 0.19, 0.008), at((0, 0.03, 0.004)), m_alu, bake='PROPS', bevel=0.003, rot=(0, 0, mon_rot))
box('Mon_neck', (0.05, 0.02, 0.28), at((0, 0.08, 0.15)), m_alu, bake='PROPS', bevel=0.004, rot=(math.radians(-8), 0, mon_rot))
box('Mon_back', (0.64, 0.03, 0.39), at((0, 0.045, 0.4)), m_alu, bake='PROPS', bevel=0.008, rot=(math.radians(-5), 0, mon_rot))
box('Mon_bezel', (0.646, 0.008, 0.392), at((0, 0.026, 0.4)), m_graphite, bake='PROPS', bevel=0.003, rot=(math.radians(-5), 0, mon_rot))
plane('Mon_screen', 0.63, 0.355, at((0, 0.0205, 0.405)), (math.radians(90 - 5), 0, mon_rot), m_screen, hotspot='computer')
# keyboard + mouse
KB = Vector((DX - 0.38, DY - 0.16, DZ + 0.004))
box('Keyboard', (0.42, 0.13, 0.01), tuple(KB + Vector((0, 0, 0.005))), m_alu, bake='PROPS', bevel=0.003, rot=(0, 0, math.radians(4)))
kr = Matrix.Rotation(math.radians(4), 3, 'Z')
for r in range(5):
    for c in range(15):
        p = KB + kr @ Vector((-0.19 + c * 0.0272, -0.05 + r * 0.025, 0.0115))
        box(f'Key_{r}_{c}', (0.022, 0.02, 0.004), tuple(p), m_keys, bake='', rot=(0, 0, math.radians(4)))
box('Mouse', (0.06, 0.1, 0.03), (DX - 0.02, DY - 0.15, DZ + 0.019), m_graphite, bake='PROPS', bevel=0.014, segs=4, rot=(0, 0, math.radians(-6)))

# desk phone (PROPS) — wedge base, display, keypad, handset, missed-call LED
PH = Vector((DX + 0.55, DY - 0.05, DZ))
ph_rz = math.radians(-22)
pm = Matrix.Translation(PH) @ Matrix.Rotation(ph_rz, 4, 'Z')
bm = bmesh.new()
pw, pd, hb, hf = 0.24, 0.2, 0.075, 0.03
pts = [(-pw / 2, -pd / 2, 0), (pw / 2, -pd / 2, 0), (pw / 2, pd / 2, 0), (-pw / 2, pd / 2, 0),
       (-pw / 2, -pd / 2, hf), (pw / 2, -pd / 2, hf), (pw / 2, pd / 2, hb), (-pw / 2, pd / 2, hb)]
vv = [bm.verts.new(p) for p in pts]
for f in [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]:
    bm.faces.new([vv[i] for i in f])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.008, segments=3, affect='EDGES')
me = bpy.data.meshes.new('Phone_base'); bm.to_mesh(me); bm.free()
ob = link(bpy.data.objects.new('Phone_base', me)); ob.matrix_world = pm; me.materials.append(m_graphite)
for p in me.polygons: p.use_smooth = True
if hasattr(me, 'shade_smooth_by_angle'): me.shade_smooth_by_angle(angle=math.radians(35))
bpy.context.view_layer.update(); box_uv(me, ob.matrix_world); tag(ob, 'PROPS', 'phone')
slope = math.atan2(hb - hf, pd)
def on_slope(u, v, lift=0.0):
    # u across (x), v along depth (-pd/2..pd/2) on the top face
    z = hf + (v + pd / 2) / pd * (hb - hf) + lift
    return pm @ Vector((u, v, z))
plane('Phone_screen', 0.11, 0.055, on_slope(0.045, 0.045, 0.0015), (slope, 0, ph_rz), m_phone_screen, hotspot='phone')
for r in range(4):
    for c in range(3):
        p = on_slope(0.012 + c * 0.024, -0.02 - r * 0.018, 0.003)
        box(f'Phone_key_{r}{c}', (0.016, 0.01, 0.003), tuple(p), m_phone_keys, bake='', rot=(slope, 0, ph_rz))
# handset resting on the left of the base
hs_loc = on_slope(-0.075, 0.0, 0.014)
box('Phone_handset', (0.045, 0.2, 0.026), tuple(hs_loc), m_graphite, bake='PROPS', bevel=0.016, segs=4, rot=(slope, 0, ph_rz), hotspot='phone')
led = on_slope(0.1, 0.08, 0.004)
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.005, location=led)
ledo = bpy.context.object; ledo.name = 'Phone_led'; ledo.data.materials.append(m_led_red); tag(ledo, '', 'phone')

# mug, notepad, puck on the desk
lathe('Mug', [(0.0, 0.0), (0.04, 0.0), (0.042, 0.004), (0.042, 0.095), (0.039, 0.096), (0.037, 0.01), (0.0, 0.01)], m_ceramic, (DX + 0.22, DY + 0.25, DZ), bake='')
bpy.ops.mesh.primitive_torus_add(major_radius=0.025, minor_radius=0.006, location=(DX + 0.265, DY + 0.25, DZ + 0.05), rotation=(math.radians(90), 0, 0))
t = bpy.context.object; t.name = 'Mug_handle'; t.data.materials.append(m_ceramic); tag(t, '')
box('Notepad', (0.15, 0.21, 0.008), (DX + 0.2, DY - 0.2, DZ + 0.004), m_paper, bake='PROPS', bevel=0.001, rot=(0, 0, math.radians(-8)))
cyl('Pen', 0.0045, 0.14, (DX + 0.29, DY - 0.2, DZ + 0.0125), m_graphite, rot=(math.radians(90), 0, math.radians(10)), bake='')
cyl('Desk_puck', 0.038, 0.0254, (DX + 0.8, DY + 0.28, DZ + 0.0127), m_rubber, bake='PROPS')

# ------------------------------------------------------------------ trophy wall built-in (FURN) on the east wall
UX0, UX1 = 3.1, 3.5                # front face, back
UY0, UY1 = -2.2, 2.3
NC, NR = 4, 3
PT = 0.04                          # panel thickness
CW = (UY1 - UY0 - (NC + 1) * PT) / NC
CNT = 0.84                         # counter top
NH = 0.583
def col_y(k): return UY0 + PT + CW / 2 + k * (CW + PT)
def row_z(r): return CNT + PT + r * (NH + PT)   # niche bottom
box('Unit_base', (UX1 - UX0 + 0.02, UY1 - UY0, 0.08), ((UX0 + UX1) / 2 + 0.03, (UY0 + UY1) / 2, 0.04), m_plinth, bake='FURN')
box('Unit_cabinet', (UX1 - UX0 - 0.02, UY1 - UY0, CNT - 0.08), ((UX0 + UX1) / 2 + 0.01, (UY0 + UY1) / 2, 0.08 + (CNT - 0.08) / 2), m_walnut, bake='FURN')
for k in range(NC * 2):
    w = (UY1 - UY0) / (NC * 2)
    box(f'Unit_door{k}', (0.02, w - 0.004, CNT - 0.1), (UX0 - 0.0, UY0 + w / 2 + k * w, 0.09 + (CNT - 0.1) / 2), m_walnut, bake='FURN', bevel=0.002)
box('Unit_counter', (UX1 - UX0 + 0.04, UY1 - UY0 + 0.02, PT), ((UX0 + UX1) / 2 - 0.02, (UY0 + UY1) / 2, CNT + PT / 2), m_walnut, bake='FURN', bevel=0.004)
box('Unit_back', (0.02, UY1 - UY0, SOFFIT - CNT), (UX1 - 0.01, (UY0 + UY1) / 2, (CNT + SOFFIT) / 2), m_niche, bake='FURN')
merged = {(2, 1), (1, 1)}        # (row, col) whose RIGHT divider is removed (col 1-2 merged)
for k in range(NC + 1):
    y = UY0 + PT / 2 + k * (CW + PT)
    for r in range(NR):
        if (r, k - 1) in merged: continue
        z0 = row_z(r)
        box(f'Unit_div{k}_{r}', (UX1 - UX0 - 0.02, PT, NH + 0.002), ((UX0 + UX1) / 2 - 0.01, y, z0 + NH / 2), m_walnut, bake='FURN', bevel=0.003)
for r in range(NR + 1):
    z = CNT + PT + r * (NH + PT) - PT / 2 + (PT if r == 0 else 0)
    if r == 0: continue
    box(f'Unit_shelf{r}', (UX1 - UX0 - 0.02, UY1 - UY0, PT), ((UX0 + UX1) / 2 - 0.01, (UY0 + UY1) / 2, z), m_walnut, bake='FURN', bevel=0.003)
top_z = row_z(NR) - PT
box('Unit_fascia', (0.03, UY1 - UY0 + 0.02, SOFFIT - top_z), (UX0 - 0.0, (UY0 + UY1) / 2, (top_z + SOFFIT) / 2), m_walnut, bake='FURN')
box('Unit_end_N', (UX1 - UX0 + 0.04, PT, SOFFIT), ((UX0 + UX1) / 2 - 0.02, UY1 + PT / 2, SOFFIT / 2), m_walnut, bake='FURN', bevel=0.003)
box('Unit_end_S', (UX1 - UX0 + 0.04, PT, SOFFIT), ((UX0 + UX1) / 2 - 0.02, UY0 - PT / 2, SOFFIT / 2), m_walnut, bake='FURN', bevel=0.003)
# niche LEDs + small area lights
niches = []
for r in range(NR):
    k = 0
    while k < NC:
        span = 2 if (r, k) in merged else 1
        y0 = col_y(k) - CW / 2; y1 = col_y(k + span - 1) + CW / 2
        z_top = row_z(r) + NH
        niches.append((r, k, span, (y0 + y1) / 2, y1 - y0, row_z(r)))
        box(f'NicheLED_{r}_{k}', (0.012, y1 - y0 - 0.04, 0.006), (UX0 + 0.03, (y0 + y1) / 2, z_top - 0.004), m_led, bake='')
        al = bpy.data.lights.new(f'NicheLight_{r}_{k}', 'AREA'); al.shape = 'RECTANGLE'; al.size = 0.3; al.size_y = y1 - y0 - 0.06
        al.energy = 5.0 * span; al.color = (1.0, 0.78, 0.55)
        o = link(bpy.data.objects.new(al.name, al)); o.location = (UX0 + 0.12, (y0 + y1) / 2, z_top - 0.01)
        k += span

def niche(r, k):
    return next(n for n in niches if n[0] == r and n[1] == k)

def frame(name, w, h, img, loc, rot, depth=0.025, border=0.028, mat_border=0.06, frame_mat=None, bake='PROPS'):
    """picture frame in local XY (faces +Z), placed by loc/rot."""
    fm = frame_mat or m_black_frame
    parts = []
    M = Matrix.Translation(Vector(loc)) @ Euler(rot).to_matrix().to_4x4()
    for nm, sz, c in [('t', (w, border, depth), (0, h / 2 - border / 2, 0)), ('b', (w, border, depth), (0, -h / 2 + border / 2, 0)),
                      ('l', (border, h - 2 * border, depth), (-w / 2 + border / 2, 0, 0)), ('r', (border, h - 2 * border, depth), (w / 2 - border / 2, 0, 0))]:
        o = box(f'{name}_frame_{nm}', sz, (0, 0, 0), fm, bake=bake, bevel=0.003)
        o.matrix_world = M @ Matrix.Translation(Vector(c)); parts.append(o)
    mb = plane(f'{name}_mat', w - 2 * border + 0.002, h - 2 * border + 0.002, (0, 0, 0), (0, 0, 0), m_mat_board, bake=bake)
    mb.matrix_world = M @ Matrix.Translation(Vector((0, 0, -depth / 2 + 0.006)))
    pm_ = image_mat(f'photo_{os.path.basename(img)}', img, rough=0.35)
    ph = plane(f'{name}_photo', w - 2 * border - 2 * mat_border, h - 2 * border - 2 * mat_border, (0, 0, 0), (0, 0, 0), pm_, bake=bake)
    ph.matrix_world = M @ Matrix.Translation(Vector((0, 0, -depth / 2 + 0.007)))
    for o in [mb, ph]:
        bpy.context.view_layer.update()
    return parts

NX = (UX0 + UX1) / 2 - 0.02  # niche depth centre
face_w = (0, math.radians(90), math.radians(180))   # +Z faces -X (into the room)
# r0c0: two pucks on stands + plaque
def puck_stand(name, y, z, plaque=None):
    box(f'{name}_base', (0.11, 0.11, 0.03), (NX, y, z + 0.015), m_walnut, bake='PROPS', bevel=0.004)
    cyl(f'{name}_puck', 0.038, 0.0254, (NX, y, z + 0.03 + 0.045), m_rubber, rot=(0, math.radians(90), 0), bake='')
    cyl(f'{name}_peg', 0.006, 0.03, (NX, y, z + 0.03 + 0.012), m_acrylic, bake='')
    box(f'{name}_cube', (0.1, 0.1, 0.1), (NX, y, z + 0.03 + 0.05), m_acrylic, bake='', bevel=0.004)
    if plaque:
        pl = plane(f'{name}_plaque', 0.08, 0.02, (NX - 0.0565, y, z + 0.015), (math.radians(90), 0, math.radians(-90)), image_mat('plaque_goal', f'{G}/plaque_goal.png', 0.3, 0.8), bake='')
n = niche(0, 0)
puck_stand('Puck1', n[3] - 0.18, n[5], plaque=True)
puck_stand('Puck2', n[3] + 0.18, n[5])
# r0c1: framed photo leaning
n = niche(0, 1)
frame('Photo_ci', 0.42, 0.32, f'{G}/photo_centre_ice.png', (UX1 - 0.08, n[3], n[5] + 0.17), (math.radians(82), 0, math.radians(-90)))
# r0c3: books + empty nameplate on r0c2
n = niche(0, 3)
# r1c0: gold loving cup
n = niche(1, 0)
gcup = lathe('Trophy_gold', [(0.0, 0.0), (0.075, 0.0), (0.075, 0.06), (0.06, 0.065), (0.06, 0.07), (0.035, 0.08), (0.018, 0.12), (0.016, 0.17), (0.03, 0.19),
                             (0.07, 0.22), (0.095, 0.28), (0.1, 0.32), (0.104, 0.33), (0.096, 0.33), (0.09, 0.3), (0.0, 0.25)], m_gold, (NX, n[3], n[5]))
for s in (-1, 1):
    bpy.ops.mesh.primitive_torus_add(major_radius=0.045, minor_radius=0.007, location=(NX, n[3] + s * 0.1, n[5] + 0.26), rotation=(0, 0, 0))
    t = bpy.context.object; t.rotation_euler = (0, math.radians(90), 0); t.name = f'Trophy_gold_handle{s}'
    t.data.materials.append(m_gold); tag(t, '')
box('Trophy_gold_plinth', (0.17, 0.17, 0.05), (NX, n[3], n[5] + 0.025), m_plinth, bake='PROPS', bevel=0.004)
gcup.location.z += 0.05
for o in bpy.data.objects:
    if o.name.startswith('Trophy_gold_handle'): o.location.z += 0.05
# r1c1-2: the Cup replica (silver), centre piece
n = niche(1, 1)
cup_prof = [(0.0, 0.0), (0.15, 0.0), (0.15, 0.05), (0.142, 0.052), (0.142, 0.1), (0.134, 0.102), (0.134, 0.15), (0.126, 0.152), (0.126, 0.2),
            (0.118, 0.202), (0.118, 0.25), (0.1, 0.255), (0.06, 0.27), (0.045, 0.3), (0.045, 0.34), (0.07, 0.35), (0.08, 0.37), (0.11, 0.39),
            (0.125, 0.42), (0.128, 0.44), (0.12, 0.44), (0.11, 0.42), (0.0, 0.41)]
lathe('Trophy_cup', cup_prof, m_silver, (NX - 0.02, n[3], n[5]), segs=64)
plane('Trophy_cup_plate', 0.16, 0.035, (UX0 + 0.0, n[3], n[5] + 0.04), (math.radians(90), 0, math.radians(-90)), image_mat('plaque_goal', f'{G}/plaque_goal.png', 0.3, 0.8), bake='')
# r2c0: framed b/w photo standing
n = niche(2, 0)
frame('Photo_bw', 0.4, 0.3, f'{G}/photo_faceoff_bw.png', (UX1 - 0.07, n[3], n[5] + 0.16), (math.radians(82), 0, math.radians(-90)), frame_mat=m_walnut)
# r2c1-2: signed stick on acrylic pegs
n = niche(2, 1)
stick_y0 = n[3] - 0.78; SL = 1.5
sz_ = n[5] + 0.2
sm = image_mat('stick_sig', f'{G}/stick_sig.png', 0.35, coat=0.5)
sh = box('Stick_shaft', (0.025, SL, 0.031), (NX - 0.02, stick_y0 + SL / 2, sz_), sm, bake='', bevel=0.004)
# UV the shaft along its length so the signature reads
me = sh.data
uvl = me.uv_layers['UVMap']
for poly in me.polygons:
    for li in poly.loop_indices:
        co = me.vertices[me.loops[li].vertex_index].co
        uvl.data[li].uv = (1.0 - (co.y + SL / 2) / SL, (co.z + 0.0155) / 0.031 * 0.6 + 0.2 if abs(poly.normal.x) > 0.5 else 0.02)
bl = box('Stick_blade', (0.012, 0.3, 0.075), (NX - 0.02, stick_y0 + SL + 0.13, sz_ - 0.03), m_graphite, bake='', bevel=0.004, rot=(math.radians(-12), 0, 0))
box('Stick_tape', (0.028, 0.18, 0.034), (NX - 0.02, stick_y0 + SL + 0.0, sz_), m_graphite, bake='', bevel=0.004)
box('Stick_knob', (0.028, 0.12, 0.034), (NX - 0.02, stick_y0 + 0.06, sz_), flat('tape_white', (0.85, 0.85, 0.82), 0.8), bake='', bevel=0.005)
for y in (stick_y0 + 0.35, stick_y0 + SL - 0.25):
    cyl(f'Stick_peg_{y:.2f}', 0.008, 0.06, (NX - 0.02, y, sz_ - 0.035), m_acrylic, bake='')
    box(f'Stick_pegbase_{y:.2f}', (0.06, 0.04, 0.012), (NX - 0.02, y, n[5] + 0.006 + 0.23), m_acrylic, bake='', bevel=0.002)
# nameplates in the empty niches — the wall fills up over a career
for (r, k) in [(0, 2), (1, 3), (2, 3)]:
    n = niche(r, k)
    box(f'Nameplate_empty_{r}{k}', (0.004, 0.12, 0.028), (UX0 + 0.01, n[3], n[5] + 0.05), m_brass, bake='', bevel=0.001)
    box(f'Nameplate_stand_{r}{k}', (0.06, 0.13, 0.012), (UX0 + 0.04, n[3], n[5] + 0.006), m_walnut, bake='PROPS', bevel=0.002)

# books in r0c3 (Poly Haven encyclopedia set)
n = niche(0, 3)
broot, bnew = import_gltf(f'{A}/models/book_encyclopedia_set_01/book_encyclopedia_set_01.gltf', 'Books_enc', (NX + 0.02, n[3] - 0.45, n[5]), rot_z=math.radians(90))
broot.scale = (0.82, 0.82, 0.82)

# ------------------------------------------------------------------ west wall: door, sidelight, plaque, credenza, pennant, photo
DOOR_C = (DOOR_Y0 + DOOR_Y1) / 2
box('Door', (0.045, DOOR_Y1 - DOOR_Y0 - 0.01, DOOR_H - 0.012), (-RX - 0.05, DOOR_C, (DOOR_H - 0.012) / 2 + 0.006), m_walnut, bake='FURN', bevel=0.003, hotspot='door')
box('Door_jamb_head', (TH, DOOR_Y1 - SL_Y0, 0.02), (-RX - TH / 2, (DOOR_Y1 + SL_Y0) / 2, DOOR_H + 0.01), m_bronze, bake='FURN')
for nm, y in [('Door_jamb_R', DOOR_Y1 - 0.01), ('Door_jamb_L', DOOR_Y0 + 0.0)]:
    box(nm, (TH, 0.02, DOOR_H), (-RX - TH / 2, y, DOOR_H / 2), m_bronze, bake='FURN')
for nm, sz, lc in [('Door_casing_top', (0.012, DOOR_Y1 - SL_Y0 + 0.08, 0.04), (-RX + 0.006, (DOOR_Y1 + SL_Y0) / 2, DOOR_H + 0.02)),
                   ('Door_casing_R', (0.012, 0.04, DOOR_H), (-RX + 0.006, DOOR_Y1 + 0.02, DOOR_H / 2)),
                   ('Door_casing_L', (0.012, 0.04, DOOR_H), (-RX + 0.006, SL_Y0 - 0.02, DOOR_H / 2)),
                   ('Door_casing_mid', (0.012, 0.04, DOOR_H), (-RX + 0.006, (SL_Y1 + DOOR_Y0) / 2, DOOR_H / 2))]:
    box(nm, sz, lc, m_bronze, bake='FURN', bevel=0.002)
plane('Door_sidelight', SL_Y1 - SL_Y0, DOOR_H - 0.04, (-RX - 0.08, (SL_Y0 + SL_Y1) / 2, DOOR_H / 2), (math.radians(90), 0, math.radians(90)), m_sidelight, hotspot='door')
# pull bar (brass) on the room side, latch edge at DOOR_Y1
pull_y = DOOR_Y1 - 0.1
cyl('Door_pull', 0.013, 0.7, (-RX - 0.0, pull_y, 1.05), m_brass, bake='')
for z in (0.75, 1.35):
    cyl(f'Door_pull_post{z}', 0.008, 0.05, (-RX - 0.015, pull_y, z), m_brass, rot=(0, math.radians(90), 0), bake='')
plane('Door_plaque', 0.3, 0.075, (-RX + 0.004, DOOR_Y1 + 0.3, 1.5), (math.radians(90), 0, math.radians(90)), image_mat('plaque_meeting', f'{G}/plaque_meeting.png', 0.3, 0.85), bake='', hotspot='door')
# credenza (Poly Haven modern_wooden_cabinet), front facing +X
croot, cnew = import_gltf(f'{A}/models/modern_wooden_cabinet/modern_wooden_cabinet.gltf', 'Credenza', (-RX + 0.27, 1.15, 0), rot_z=math.radians(90), bake='PROPS')
CTOP = 0.68
# photo + pennant above
frame('Wall_photo', 1.2, 0.8, f'{G}/photo_bowl.png', (-RX + 0.02, 1.72, 1.62), (math.radians(90), 0, math.radians(90)), depth=0.03, border=0.03, mat_border=0.07)
pen_me = bpy.data.meshes.new('Pennant')
PL, PHh = 1.05, 0.33
pen_me.from_pydata([(0, -PHh / 2, 0), (PL, 0, 0), (0, PHh / 2, 0)], [], [(0, 1, 2)])
uvl = pen_me.uv_layers.new(name='UVMap')
for i, uv in enumerate([(0, 0), (1, 0.5), (0, 1)]): uvl.data[i].uv = uv
pen = link(bpy.data.objects.new('Pennant', pen_me)); pen_me.materials.append(image_mat('pennant', f'{G}/pennant.png', 0.95))
pen.location = (-RX + 0.006, -0.3, 1.66); pen.rotation_euler = (math.radians(90), 0, math.radians(90))
tag(pen, 'FURN')
# small items on the credenza
sroot, snew = import_gltf(f'{A}/models/standing_picture_frame_02/standing_picture_frame_02.gltf', 'Cred_photo', (-RX + 0.3, 0.45, CTOP), rot_z=math.radians(-80))
book2, bnew2 = import_gltf(f'{A}/models/book_encyclopedia_set_01/book_encyclopedia_set_01.gltf', 'Cred_books', (-RX + 0.22, 1.7, CTOP), rot_z=math.radians(-90))
book2.scale = (0.75, 0.75, 0.75)
lathe('Cred_puck_trophy_base', [(0, 0), (0.06, 0), (0.06, 0.02), (0.04, 0.03), (0.0, 0.03)], m_walnut, (-RX + 0.3, 1.0, CTOP), bake='PROPS')
cyl('Cred_puck', 0.038, 0.0254, (-RX + 0.3, 1.0, CTOP + 0.075), m_rubber, rot=(0, math.radians(90), math.radians(10)), bake='')
cyl('Cred_puck_peg', 0.006, 0.03, (-RX + 0.3, 1.0, CTOP + 0.045), m_acrylic, bake='')

# ------------------------------------------------------------------ chairs, rug, plants, desk photo
cr, cn = import_gltf(f'{A}/models/mid_century_lounge_chair/mid_century_lounge_chair.gltf', 'GM_chair', (DX - 0.25, DY - 0.88, 0), rot_z=math.radians(180 + 8))
gr, gn = import_gltf(f'{A}/models/modern_arm_chair_01/modern_arm_chair_01.gltf', 'Guest_chair', (2.25, -1.55, 0), rot_z=math.radians(-125))
pr, pn = import_gltf(f'{A}/models/potted_plant_01/potted_plant_01.gltf', 'Plant_NE', (2.82, 2.62, 0), rot_z=math.radians(40), bake='')
pr2, pn2 = import_gltf(f'{A}/models/potted_plant_02/potted_plant_02.gltf', 'Plant_SW', (-3.05, -2.6, 0), rot_z=math.radians(10), bake='')
dr, dn = import_gltf(f'{A}/models/standing_picture_frame_01/standing_picture_frame_01.gltf', 'Desk_photo', (DX + 0.88, DY + 0.24, DZ), rot_z=math.radians(-90 - 30))
# rug
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
for v in bm.verts: v.co = Vector((v.co.x * 3.6, v.co.y * 2.7, v.co.z * 0.012))
bmesh.ops.bevel(bm, geom=[e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co).z) > 0.001], offset=0.25, segments=8, affect='EDGES')
me = bpy.data.meshes.new('Rug'); bm.to_mesh(me); bm.free()
rug = link(bpy.data.objects.new('Rug', me)); rug.location = (DX - 0.1, DY - 0.6, 0.006); me.materials.append(m_rug)
bpy.context.view_layer.update(); box_uv(me, rug.matrix_world); tag(rug, 'FURN')

# ------------------------------------------------------------------ world + render settings
world = bpy.data.worlds.new('office_world'); scene.world = world
world.use_nodes = True
bg = next(nn for nn in world.node_tree.nodes if nn.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.012, 0.012, 0.014, 1); bg.inputs['Strength'].default_value = 1.0
try:
    scene.render.engine = 'CYCLES'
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
scene.cycles.samples = 256; scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = 1920, 1080
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'None'
scene.view_settings.exposure = 0.0

# ------------------------------------------------------------------ composed cameras (also exported for three.js)
CAMS = {
    'hero':     {'pos': (-1.85, -2.66, 1.62), 'target': (-0.2, 2.3, 1.1), 'fov': 64},
    'computer': {'pos': (DX - 0.3, DY - 0.78, 1.22), 'target': (MON.x + 0.03, MON.y + 0.02, 1.15), 'fov': 46},
    'phone':    {'pos': (PH.x - 0.42, PH.y - 0.62, 1.2), 'target': (PH.x + 0.04, PH.y + 0.05, DZ + 0.03), 'fov': 42},
    'trophies': {'pos': (-0.35, -0.25, 1.62), 'target': (3.4, 0.05, 1.5), 'fov': 62},
    'door':     {'pos': (0.55, -0.2, 1.62), 'target': (-3.5, -0.35, 1.3), 'fov': 62},
}
for nm, c in CAMS.items():
    cd = bpy.data.cameras.new(f'CAM_{nm}'); cd.lens_unit = 'FOV'; cd.sensor_fit = 'VERTICAL'
    cd.angle = math.radians(c['fov'] * 9 / 16 * 16 / 9)  # vertical fov handled below
    cd.sensor_fit = 'HORIZONTAL'; cd.angle = math.radians(c['fov'] * 1.0)
    cd.clip_start = 0.03; cd.clip_end = 300
    co = link(bpy.data.objects.new(f'CAM_{nm}', cd)); co.location = c['pos']
    co.rotation_euler = (Vector(c['target']) - Vector(c['pos'])).to_track_quat('-Z', 'Y').to_euler()
scene.camera = bpy.data.objects['CAM_hero']
HOTSPOTS = {
    'computer': {'center': (MON.x, MON.y, 1.0), 'size': (0.8, 0.45, 0.6)},
    'phone':    {'center': (PH.x, PH.y, DZ + 0.05), 'size': (0.36, 0.32, 0.16)},
    'trophies': {'center': (3.3, 0.05, 1.8), 'size': (0.45, 4.5, 2.0)},
    'door':     {'center': (-3.5, -1.45, 1.15), 'size': (0.3, 1.5, 2.3)},
}
json.dump({'cams': CAMS, 'hotspots': HOTSPOTS}, open(f'{G}/office_cams.json', 'w'), indent=1)

bpy.ops.wm.save_as_mainfile(filepath='K:/office-lab/office.blend')
print('built', len(bpy.data.objects), 'objects')
