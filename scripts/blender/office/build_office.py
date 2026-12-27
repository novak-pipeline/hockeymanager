"""The Office (GM's office, The Show) — procedural build + CC0 Poly Haven props.
  blender -b --factory-startup -P build_office.py
Saves K:/office-lab/office.blend and K:/office-lab/gen/office_cams.json.
Every object carries custom props:  bake = 'SHELL' | 'FURN' | 'PROPS' | ''  (lightmap group, '' = IBL only)
                                    hotspot = 'computer' | 'phone' | 'trophies' | 'door' (optional)."""
import bpy, bmesh, math, json, os
from mathutils import Vector, Matrix, Euler

import os as _os; LAB = _os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
A = f'{LAB}/assets'
G = f'{LAB}/gen'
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
# Material pass (2026-10-29): warm walnut kept, but calmer beside the Clean Broadcast rink — eased
# diffuse contrast (make_textures.py), softer normals, a touch less lacquer.
# round 5: one even satin (the scanned roughness map is worn through in patches, which mirrored the window as white smears)
m_floor = textured('parquet', f'{G}/parquet_oak.jpg', 3.4,
                   nor=f'{T}/herringbone_parquet/herringbone_parquet_nor_gl_2k.jpg', rough=0.46, coat=0.12, nrm_strength=0.45)
m_wall = textured('wall_paint', f'{G}/wall_paint.jpg', 3.2, nor=f'{T}/plastered_wall_04/plastered_wall_04_nor_gl_2k.jpg', rough=0.88, nrm_strength=0.2)
# round 5: the lounge wall and the niche backs are painted in the club's colour by the game (officeViewer.ts tints
# these materials); the bake only needs a mid-dark neutral for the light they throw back
m_accent = textured('wall_accent', f'{G}/accent_paint.jpg', 3.2, nor=f'{T}/plastered_wall_04/plastered_wall_04_nor_gl_2k.jpg', rough=0.82, nrm_strength=0.25)
m_ceiling = flat('ceiling', (0.80, 0.78, 0.74), 0.9)
m_walnut = textured('walnut', f'{G}/walnut_dark.jpg', 1.8,
                    nor=f'{T}/walnut_veneer/walnut_veneer_nor_gl_2k.jpg', arm=f'{T}/walnut_veneer/walnut_veneer_arm_2k.jpg', coat=0.3, nrm_strength=0.6)
AC = f'{A}/ambientcg'
# round 4: a real plush navy rug (ambientCG Carpet012, CC0)
m_rug = textured('rug', f'{G}/rug_neutral.jpg', 0.8, nor=f'{AC}/Carpet012/Carpet012_2K-JPG_NormalGL.jpg', rough=0.97, nrm_strength=0.8)
m_leather = textured('desk_pad', f'{T}/fabric_leather_02/fabric_leather_02_Diffuse_1k.jpg', 0.4,
                     nor=f'{T}/fabric_leather_02/fabric_leather_02_nor_gl_1k.jpg', arm=f'{T}/fabric_leather_02/fabric_leather_02_arm_1k.jpg')
m_bronze = flat('dark_bronze', (0.035, 0.03, 0.026), 0.35, 1.0)
m_niche = flat('niche_back', (0.075, 0.08, 0.09), 0.85)
m_plinth = flat('plinth', (0.01, 0.01, 0.01), 0.6)
m_trim = flat('trim_paint', (0.72, 0.70, 0.66), 0.5)
m_silver = flat('silver', (0.78, 0.79, 0.8), 0.2, 1.0)
m_gold = flat('gold', (1.0, 0.74, 0.34), 0.18, 1.0)
m_brass = flat('brass', (0.78, 0.58, 0.3), 0.3, 1.0)
# brushed aluminium (ambientCG Metal009, CC0): the monitor, the keyboard, the downlight rims
m_alu = textured('aluminium', f'{AC}/Metal009/Metal009_2K-JPG_Color.jpg', 0.3, nor=f'{AC}/Metal009/Metal009_2K-JPG_NormalGL.jpg', rough=0.32, nrm_strength=0.4)
bsdf_of(m_alu).inputs['Metallic'].default_value = 1.0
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
m_tv = emissive('tv_screen', (0.35, 0.5, 0.8), 1.6)
m_led_red = emissive('led_red', (1.0, 0.05, 0.03), 12.0)
m_sidelight = emissive('sidelight_frost', (1.0, 0.78, 0.55), 0.35)

# ------------------------------------------------------------------ room shell (SHELL)
RX, RY, H = 3.5, 3.0, 3.1      # half extents, ceiling (coffer) height
SOFFIT = 2.85                  # perimeter soffit underside
TH = 0.15
box('Floor', (2 * RX, 2 * RY, 0.04), (0, 0, -0.02), m_floor)
# south wall, in the club's colour, with a wide window on the street over the sofa (round 5)
EX0, EX1, EZ0, EZ1 = 0.25, 3.05, 0.80, 2.45
box('Wall_S_w', (EX0 + RX + TH, TH, H + 0.1), ((EX0 - RX - TH) / 2, -RY - TH / 2, H / 2), m_accent)
box('Wall_S_e', (RX + TH - EX1, TH, H + 0.1), ((EX1 + RX + TH) / 2, -RY - TH / 2, H / 2), m_accent)
box('Wall_S_sill', (EX1 - EX0, TH, EZ0 + 0.05), ((EX0 + EX1) / 2, -RY - TH / 2, (EZ0 - 0.05) / 2), m_accent)
box('Wall_S_head', (EX1 - EX0, TH, H + 0.05 - EZ1), ((EX0 + EX1) / 2, -RY - TH / 2, (EZ1 + H + 0.05) / 2), m_accent)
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
# the street window: bronze frame, two mullions, a walnut sill board
for nm, sz, lc in [('Ext_l', (0.05, 0.1, EZ1 - EZ0), (EX0 + 0.025, -RY - 0.05, (EZ0 + EZ1) / 2)), ('Ext_r', (0.05, 0.1, EZ1 - EZ0), (EX1 - 0.025, -RY - 0.05, (EZ0 + EZ1) / 2)),
                   ('Ext_t', (EX1 - EX0, 0.1, 0.05), ((EX0 + EX1) / 2, -RY - 0.05, EZ1 - 0.025)), ('Ext_b', (EX1 - EX0, 0.1, 0.05), ((EX0 + EX1) / 2, -RY - 0.05, EZ0 + 0.025)),
                   ('Ext_m1', (0.035, 0.08, EZ1 - EZ0), (EX0 + (EX1 - EX0) / 3, -RY - 0.05, (EZ0 + EZ1) / 2)), ('Ext_m2', (0.035, 0.08, EZ1 - EZ0), (EX0 + (EX1 - EX0) * 2 / 3, -RY - 0.05, (EZ0 + EZ1) / 2))]:
    box(nm, sz, lc, m_bronze, bevel=0.003)
box('Ext_sill', (EX1 - EX0 + 0.12, 0.2, 0.035), ((EX0 + EX1) / 2, -RY + 0.0, EZ0 - 0.0175), m_walnut, bevel=0.005)
plane('Ext_glass', EX1 - EX0, EZ1 - EZ0, ((EX0 + EX1) / 2, -RY - 0.06, (EZ0 + EZ1) / 2), (math.radians(90), 0, 0), flat('glass_street', (1, 1, 1), 0.0))
bsdf_of(MATS['glass_street']).inputs['Transmission Weight'].default_value = 1.0
# what the bake and the panoramas see outside: a plain sky card, by state (bake_export.py sets it; the game draws the city)
m_sky = emissive('ext_matte', (0.75, 0.85, 1.0), 3.0)
sky = plane('ExtMatte', 9, 6, ((EX0 + EX1) / 2, -RY - 2.5, 2.4), (math.radians(90), 0, math.radians(180)), m_sky)
sky.visible_diffuse = False; sky.visible_shadow = False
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
# the street's sky through the south window (its strength and colour are the state's, bake_export.py)
sl_ = bpy.data.lights.new('SkyLight', 'AREA'); sl_.shape = 'RECTANGLE'; sl_.size = EX1 - EX0 - 0.1; sl_.size_y = EZ1 - EZ0 - 0.1; sl_.energy = 200; sl_.color = (0.86, 0.93, 1.0)
o = link(bpy.data.objects.new('SkyLight', sl_)); o.location = ((EX0 + EX1) / 2, -RY + 0.0, (EZ0 + EZ1) / 2); o.rotation_euler = (math.radians(90 - 14), 0, 0)
wl = bpy.data.lights.new('WindowLight', 'AREA'); wl.shape = 'RECTANGLE'; wl.size = 2 * WX; wl.size_y = SOFFIT
wl.energy = 120; wl.color = (0.88, 0.92, 1.0)
o = link(bpy.data.objects.new('WindowLight', wl)); o.location = (0, RY - 0.05, SOFFIT / 2); o.rotation_euler = (math.radians(-90), 0, 0)

# the ice's glow from below the glass, lifting the ceiling by the window (motivated by the rink)
il = bpy.data.lights.new('IceBounce', 'AREA'); il.shape = 'RECTANGLE'; il.size = 2 * WX; il.size_y = 0.4
il.energy = 45; il.color = (0.86, 0.92, 1.0)
o = link(bpy.data.objects.new('IceBounce', il)); o.location = (0, RY - 0.15, 0.08); o.rotation_euler = (math.radians(-35), 0, 0)

# ------------------------------------------------------------------ arena matte beyond the window
mj = json.load(open(f'{G}/arena_matte.json'))
EYE_O = Vector((0.0, -1.0, 1.5))
# matte-painting cheat: shown at a gentler pitch and a narrower angle than it was rendered (reads as further away)
pitch = math.radians(mj['display_pitch_deg']); hfov = math.radians(mj['display_hfov_deg'])
D = 70.0
fwd = Vector((0, math.cos(pitch), math.sin(pitch)))
mw = 2 * D * math.tan(hfov / 2); mh = mw / mj['aspect']
# Round 3: the live arena (src/render3d/office/officeWindow.ts) replaces the matte painting in the game;
# in the bake and the reflection panorama the window is a soft glow graded like that arena: dark
# rafters, a warm crowd band, the bright ice low in the glass.
m_matte = emissive('arena_matte', (1, 1, 1), 1.0)
_nt, _lk = nodes_of(m_matte)
_b = bsdf_of(m_matte)
_tc = _nt.new('ShaderNodeTexCoord'); _sep = _nt.new('ShaderNodeSeparateXYZ'); _cr = _nt.new('ShaderNodeValToRGB')
_lk.new(_tc.outputs['UV'], _sep.inputs['Vector']); _lk.new(_sep.outputs['Y'], _cr.inputs['Fac'])
_els = _cr.color_ramp.elements
_els[0].position = 0.0; _els[0].color = (1.35, 1.38, 1.42, 1)       # the ice
_els[1].position = 1.0; _els[1].color = (0.012, 0.014, 0.02, 1)      # the roof
for pos, col in ((0.3, (0.9, 0.92, 0.95, 1)), (0.38, (0.32, 0.27, 0.22, 1)), (0.62, (0.2, 0.17, 0.15, 1)), (0.72, (0.05, 0.05, 0.06, 1))):
    e = _cr.color_ramp.elements.new(pos); e.color = col
_lk.new(_cr.outputs['Color'], _b.inputs['Emission Color'])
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
# (round 4) Poly Haven notepads and stationery are placed with the set dressing below
cyl('Pen', 0.0045, 0.14, (DX + 0.29, DY - 0.2, DZ + 0.0125), m_graphite, rot=(math.radians(90), 0, math.radians(10)), bake='')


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
        al = bpy.data.lights.new(f'NicheLight_{r}_{k}', 'AREA'); al.shape = 'RECTANGLE'; al.size = 0.3; al.size_y = y1 - y0 - 0.06
        al.energy = 11.0 * span; al.color = (1.0, 0.78, 0.55)
        o = link(bpy.data.objects.new(al.name, al)); o.location = (UX0 + 0.12, (y0 + y1) / 2, z_top - 0.01)
        k += span

# One continuous LED strip under each shelf's front edge, the full width of the unit, standing a few
# millimetres proud of the dividers so it reads as one line (per-niche strips broke at every divider
# and aliased at grazing angles from the desk). A thin aluminium channel carries it.
for r in range(NR):
    z_top = row_z(r) + NH
    box(f'ShelfLED_{r}', (0.016, UY1 - UY0, 0.009), (UX0 + 0.004, (UY0 + UY1) / 2, z_top - 0.0045), m_led, bake='')
    box(f'ShelfLED_channel_{r}', (0.02, UY1 - UY0, 0.003), (UX0 + 0.004, (UY0 + UY1) / 2, z_top - 0.0005), m_alu, bake='')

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
# The wall is EMPTY in the bake (Phase 1): every trophy, puck and frame is a collectible the career
# earns, drawn at runtime into a slot and lit by that slot's baked light probe (bake_export.py).
# What IS baked: the built-in and its LEDs. No blank nameplates: a plaque only ever sits under an
# item the career put there (the viewer draws a niche's engraved plate once the niche is filled).

# ---- collectible slots + light probes (Blender coords, metres; yaw = direction the item faces, radians,
# 0 = +X). Exported in the manifest; items are not in the bake, by design.
SLOTS = []
PROBES = {}
FACE_W = math.pi        # trophy wall items face -X (into the room)
FACE_E = 0.0            # door-wall items face +X
def slot(sid, aff, pos, yaw, probe, size, mount='stand'):
    SLOTS.append({'id': sid, 'affinity': aff, 'pos': [round(v, 4) for v in pos], 'yaw': round(yaw, 4), 'probe': probe,
                  'size': [round(v, 4) for v in size], 'mount': mount})
for (r, k, span, cy, w, z0) in niches:
    pid = f'niche_{r}{k}'
    PROBES[pid] = [NX - 0.02, cy, z0 + 0.2]
    inner = w - 0.08
    if r == 0:            # the puck rail: three stands per niche
        for i, dy in enumerate((-0.3, 0.0, 0.3)):
            slot(f'rail_{k}{i}', 'puck', (NX, cy + dy, z0), FACE_W, pid, (0.12, 0.12, 0.2))
    elif span == 2 and r == 1:
        slot('centre', 'centre', (NX - 0.02, cy, z0), FACE_W, pid, (0.6, inner, NH - 0.04))
    elif span == 2:
        slot('wide', 'wide', (UX1 - 0.115, cy, z0 + 0.0), FACE_W, pid, (0.08, inner, NH - 0.08), mount='lean')
    elif r == 1:
        for i, dy in enumerate((-0.24, 0.24)):
            slot(f'trophy_{k}{i}', 'trophy', (NX, cy + dy, z0), FACE_W, pid, (0.3, 0.4, NH - 0.06))
    else:
        for i, dy in enumerate((-0.24, 0.24)):
            slot(f'top_{k}{i}', 'top', (UX1 - 0.125, cy + dy, z0 + 0.0), FACE_W, pid, (0.06, 0.42, NH - 0.12), mount='lean')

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
# photo above the credenza (decor). The pennant row, the wall frames and the credenza-top items are
# collectible slots now (earned division titles, trade sheets, polaroids…), not baked props.
# (round 3) the whiteboard with the club's current lines hangs here, drawn at runtime (officeViewer.ts)
PROBES['whiteboard'] = [-RX + 0.3, 1.72, 1.62]
# small items on the credenza
# (round 5: the two empty stock photo frames went; an empty frame says nothing)
#sroot, snew = import_gltf(f'{A}/models/standing_picture_frame_02/standing_picture_frame_02.gltf', 'Cred_photo', (-RX + 0.3, 0.45, CTOP), rot_z=math.radians(-80))
book2, bnew2 = import_gltf(f'{A}/models/book_encyclopedia_set_01/book_encyclopedia_set_01.gltf', 'Cred_books', (-RX + 0.22, 1.7, CTOP), rot_z=math.radians(-90))
book2.scale = (0.75, 0.75, 0.75)
# west-wall slots: a pennant row high on the wall, two frames below it, three spots on the credenza top
PROBES['wall_w'] = [-RX + 0.35, 0.15, 1.75]
PROBES['credenza'] = [-RX + 0.32, 1.1, CTOP + 0.15]
for i, y in enumerate((-0.45, -0.05, 0.35, 0.75)):
    slot(f'pennant_{i}', 'pennant', (-RX + 0.012, y, 2.64), FACE_E, 'wall_w', (0.01, 0.3, 0.72), mount='hang')
for i, y in enumerate((0.02, 0.52)):
    slot(f'frame_{i}', 'frame', (-RX + 0.02, y, 1.42), FACE_E, 'wall_w', (0.02, 0.42, 0.52), mount='wall')
for i, y in enumerate((0.85, 1.12, 1.4)):
    slot(f'shelf_{i}', 'shelf', (-RX + 0.3, y, CTOP), FACE_E, 'credenza', (0.2, 0.24, 0.3))

# ------------------------------------------------------------------ chairs, rug, plants, desk photo
cr, cn = import_gltf(f'{A}/models/mid_century_lounge_chair/mid_century_lounge_chair.gltf', 'GM_chair', (DX - 0.25, DY - 0.88, 0), rot_z=math.radians(180 + 8))

pr, pn = import_gltf(f'{A}/models/potted_plant_01/potted_plant_01.gltf', 'Plant_NE', (2.82, 2.62, 0), rot_z=math.radians(40), bake='')
pr2, pn2 = import_gltf(f'{A}/models/potted_plant_02/potted_plant_02.gltf', 'Plant_SW', (-0.42, -2.70, 0), rot_z=math.radians(10), bake='')
#dr, dn = import_gltf(f'{A}/models/standing_picture_frame_01/standing_picture_frame_01.gltf', 'Desk_photo', (DX + 0.88, DY + 0.24, DZ), rot_z=math.radians(-90 - 30))
# ------------------------------------------------------------------ round 3: set dressing and warm practicals
m_lampshade = emissive('lampshade_warm', (1.0, 0.62, 0.32), 0.9)
m_linen = flat('linen_shade', (0.42, 0.35, 0.27), 0.9)
def bbox_world(objs):
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    bpy.context.view_layer.update()
    for o in objs:
        if o.type != 'MESH': continue
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            lo = Vector(map(min, lo, w)); hi = Vector(map(max, hi, w))
    return lo, hi
# the desk lamp, back left of the desk, its head toward the keyboard: a warm pool on the desk
lr, ln = import_gltf(f'{A}/models/desk_lamp_arm_01/desk_lamp_arm_01.gltf', 'Desk_lamp', (DX - 0.88, DY + 0.34, DZ), rot_z=math.radians(-30), scale=0.62, bake='')
# the CC0 lamp is workshop orange: refinish it in dark bronze to sit with the room's metals
for o in ln:
    if o.type == 'MESH':
        for sl in o.material_slots:
            if sl.material:
                b = bsdf_of(sl.material)
                for ln_ in list(b.inputs['Base Color'].links): sl.material.node_tree.links.remove(ln_)
                b.inputs['Base Color'].default_value = (0.03, 0.026, 0.022, 1); b.inputs['Metallic'].default_value = 0.85
                if not b.inputs['Roughness'].links: b.inputs['Roughness'].default_value = 0.38
llo, lhi = bbox_world(ln)
print('desk lamp bbox', tuple(round(v, 3) for v in llo), tuple(round(v, 3) for v in lhi), flush=True)
# the bulb: the model's own '_light' material glows warm, and the spot sits at its faces' centre
bulb = None
for o in ln:
    if o.type != 'MESH': continue
    for i, sl in enumerate(o.material_slots):
        if sl.material and sl.material.name.endswith('_light'):
            b = bsdf_of(sl.material)
            b.inputs['Emission Color'].default_value = (1.0, 0.72, 0.42, 1); b.inputs['Emission Strength'].default_value = 6.0
            ps = [o.matrix_world @ p.center for p in o.data.polygons if p.material_index == i]
            if ps: bulb = sum(ps, Vector()) / len(ps)
lamp = bpy.data.lights.new('Lamp_desk', 'SPOT'); lamp.energy = 32; lamp.color = (1.0, 0.72, 0.45); lamp.spot_size = math.radians(95); lamp.spot_blend = 0.85; lamp.shadow_soft_size = 0.03
lo_ = link(bpy.data.objects.new('Lamp_desk', lamp))
lo_.location = (bulb - Vector((0, 0, 0.02))) if bulb is not None else ((llo.x + lhi.x) / 2 + 0.05, (llo.y + lhi.y) / 2 - 0.05, lhi.z - 0.05)
print('desk lamp bulb at', tuple(round(v, 3) for v in lo_.location), flush=True)
lo_.rotation_euler = (Vector((DX - 0.45, DY - 0.05, DZ)) - lo_.location).to_track_quat('-Z', 'Y').to_euler()
# two linen-shade wall sconces on the door wall: by the door, and by the window end of the whiteboard
def sconce(name, y, z):
    # Poly Haven industrial wall sconce (CC0) on the door wall; its bulb glows warm, a point light in it
    root, new = import_gltf(f'{A}/models/industrial_wall_sconce/industrial_wall_sconce.gltf', name, (-RX + 0.0, y, z - 0.17), rot_z=math.radians(90), scale=1.15, bake='')
    for o in new:
        if o.type != 'MESH': continue
        for sl in o.material_slots:
            if sl.material and sl.material.name.endswith('_bulb'):
                b = bsdf_of(sl.material); b.inputs['Emission Color'].default_value = (1.0, 0.68, 0.38, 1); b.inputs['Emission Strength'].default_value = 5.0
    li = bpy.data.lights.new(name, 'POINT'); li.energy = 6; li.color = (1.0, 0.7, 0.44); li.shadow_soft_size = 0.04
    o = link(bpy.data.objects.new(name + '_light', li)); o.location = (-RX + 0.2, y, z)
sconce('Sconce_door', -2.42, 1.65)
sconce('Sconce_window', 2.58, 1.62)
# the scouting binder and a clipboard of notes on the desk; a succulent on the credenza; a clock over the door
#import_gltf(f'{A}/models/binder_notebook/binder_notebook.gltf', 'Desk_binder', (DX - 0.66, DY - 0.24, DZ), rot_z=math.radians(12))
import_gltf(f'{A}/models/clipboard/clipboard.gltf', 'Desk_clipboard', (DX + 0.02, DY - 0.3, DZ + 0.001), rot_z=math.radians(-6))
import_gltf(f'{A}/models/potted_plant_04/potted_plant_04.gltf', 'Cred_plant', (-RX + 0.3, 2.0, CTOP), rot_z=math.radians(30), bake='')
cr2, cn2 = import_gltf(f'{A}/models/wall_clock/wall_clock.gltf', 'Wall_clock', (-RX + 0.03, -1.25, 2.55), rot_z=math.radians(-90))


# ------------------------------------------------------------------ round 4: the lounge, the mini bar, the south wall
def place(aid, name, rot=0.0, scale=1.0, bake='', **at):
    """Import a CC0 model and move it so its world bounds meet `at` (cx, cy, xmin…zmax).
    Round-4 set dressing is not lightmapped (bake ''): it is lit by the room's probes in the viewer and
    still casts its shadows into the room's bake. Lightmapped, its decimated meshes split into thousands
    of micro UV islands and the cabinet baked black."""
    g = f'{A}/models/{aid}/{aid}.gltf'
    if os.path.exists(g):
        root, new = import_gltf(g, name, (0, 0, 0), rot_z=math.radians(rot), scale=scale, bake=bake)
    else:  # some Poly Haven models only come as .blend
        root, new = append_blend(f'{A}/models/{aid}/{aid}.blend', name, (0, 0, 0), rot_z=math.radians(rot), pick=lambda n: True, bake=bake)
        root.scale = (scale,) * 3
    budget = at.pop('budget', 8000)
    tris = sum(sum(len(p_.vertices) - 2 for p_ in o.data.polygons) for o in new if o.type == 'MESH')
    if tris > budget:
        for o in new:
            if o.type != 'MESH': continue
            o.data = o.data.copy()
            m_ = o.modifiers.new('dec', 'DECIMATE'); m_.ratio = budget / tris
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='dec')
    for o in new:
        if o.type != 'MESH': continue
        for sl in o.material_slots:
            if not sl.material or not sl.material.use_nodes: continue
            for n_ in sl.material.node_tree.nodes:
                if n_.type == 'TEX_IMAGE' and n_.image and n_.image.size[0] > 1024:
                    n_.image.scale(1024, max(1, n_.image.size[1] * 1024 // n_.image.size[0]))
    lo, hi = bbox_world(new)
    d = Vector((0, 0, 0))
    for k, v in at.items():
        if k[0] == 'c':
            ax = 'xyz'.index(k[1]); cur = (lo[ax] + hi[ax]) / 2
        else:
            ax = 'xyz'.index(k[0]); cur = (lo if k.endswith('min') else hi)[ax]
        d[ax] = v - cur
    root.location = Vector(root.location) + d
    bpy.context.view_layer.update()
    return root, new
SW = -RY + 0.01   # the south wall's face
# round 5: the television on the club wall over a long low walnut console (the dark period furniture, the bar and the
# bookcase that stood here belonged to another room)
TVX = -1.62
box('TV_body', (1.46, 0.035, 0.84), (TVX, SW + 0.035, 1.5), m_graphite, bake='PROPS', bevel=0.006)
plane('TV_screen', 1.42, 0.79875, (TVX, SW + 0.0535, 1.5), (math.radians(90), 0, math.radians(180)), m_tv, hotspot='tv')
box('Media_body', (1.9, 0.4, 0.34), (TVX, SW + 0.2, 0.31), m_walnut, bake='FURN', bevel=0.005)
box('Media_plinth', (1.7, 0.3, 0.14), (TVX, SW + 0.17, 0.07), m_plinth, bake='FURN')
for i in range(1, 4):
    box(f'Media_gap{i}', (0.005, 0.004, 0.3), (TVX - 0.95 + i * 0.475, SW + 0.401, 0.31), m_plinth, bake='FURN')
box('TV_soundbar', (0.8, 0.07, 0.055), (TVX, SW + 0.2, 0.508), m_graphite, bake='PROPS', bevel=0.012)
import_gltf(f'{A}/models/book_encyclopedia_set_01/book_encyclopedia_set_01.gltf', 'Media_books', (TVX - 0.68, SW + 0.17, 0.48), rot_z=math.radians(180), bake='')
place('potted_plant_04', 'Media_plant', rot=70, cx=TVX + 0.76, cy=SW + 0.2, zmin=0.48)
# the lounge: the sofa on the south wall, a coffee table and an ottoman, prints over the sofa, a pendant
place('sofa_02', 'Lounge_sofa', rot=180, scale=1.05, cx=1.85, ymin=SW + 0.02, zmin=0)
slo, shi = bbox_world([o for o in bpy.data.objects['Lounge_sofa'].children_recursive])
place('modern_coffee_table_01', 'Lounge_table', rot=90, cx=1.85, cy=shi.y + 0.55, zmin=0)
# the CC0 table is concrete and orange: refinish it in Poly Haven dark wood to sit with the sofa and cabinet
m_darkwood = textured('dark_wood', f'{T}/dark_wood/dark_wood_Diffuse_2k.jpg', 1.2, nor=f'{T}/dark_wood/dark_wood_nor_gl_2k.jpg', arm=f'{T}/dark_wood/dark_wood_arm_2k.jpg', coat=0.35, nrm_strength=0.5)
for o in bpy.data.objects['Lounge_table'].children_recursive:
    if o.type == 'MESH':
        for sl in o.material_slots: sl.material = m_darkwood
        bpy.context.view_layer.update(); box_uv(o.data, o.matrix_world)
tlo, thi = bbox_world([o for o in bpy.data.objects['Lounge_table'].children_recursive])
# only out the summer of a Cup (the game shows these two roots then, officeViewer.ts setSummer)
place('wine_bottles_01', 'Cup_wine', rot=160, scale=0.75, cx=2.2, cy=(tlo.y + thi.y) / 2 - 0.05, zmin=thi.z)
place('brass_goblets', 'Cup_goblets', rot=200, scale=0.6, cx=1.95, cy=(tlo.y + thi.y) / 2 + 0.16, zmin=thi.z)
print('coffee table', tuple(round(v, 3) for v in tlo), tuple(round(v, 3) for v in thi), flush=True)
# (round 5: the ottoman stood in the middle of the first view, on the crest)
#place('Ottoman_01', 'Lounge_ottoman', rot=20, scale=0.9, cx=0.55, cy=(tlo.y + thi.y) / 2 + 0.1, zmin=0)
place('modern_ceiling_lamp_01', 'Lounge_pendant', rot=0, cx=1.85, cy=(tlo.y + thi.y) / 2, zmax=H, bake='')
pend = bpy.data.lights.new('Lounge_pendant_light', 'POINT'); pend.energy = 18; pend.color = (1.0, 0.76, 0.5); pend.shadow_soft_size = 0.08
plo, phi = bbox_world([o for o in bpy.data.objects['Lounge_pendant'].children_recursive])
link(bpy.data.objects.new('Lounge_pendant_light', pend)).location = (1.85, (tlo.y + thi.y) / 2, plo.z + 0.08)
for o in bpy.data.objects['Lounge_pendant'].children_recursive:
    if o.type == 'MESH':
        for sl in o.material_slots:
            if sl.material and 'globe' in sl.material.name:
                b = bsdf_of(sl.material); b.inputs['Emission Color'].default_value = (1.0, 0.8, 0.58, 1); b.inputs['Emission Strength'].default_value = 1.1
# (a folded herringbone throw was tried on the sofa: as a bevelled box it read as a grey slab; cut)
# desk: notepads and stationery
place('office_notepads', 'Desk_notepads', rot=-8, scale=0.34, cx=DX + 0.2, cy=DY - 0.22, zmin=DZ + 0.001)
# (stationery_supplies was tried by the monitor: splayed pencils read as clutter in the phone shot; cut)
# velvet drapes at both ends of the window: pleated panels hung from a bronze rod under the soffit
# navy velvet: the tint lives in the image (make_textures.py), since glTF carries one colour map
m_drape = textured('drape_velvet', f'{G}/velvet_neutral.jpg', 0.5, nor=f'{T}/velour_velvet/velour_velvet_nor_gl_1k.jpg', rough=0.85)
def drape(name, x0, x1):
    nx, nz, top, bot = 36, 20, SOFFIT - 0.04, 0.02
    yb = RY - 0.12
    verts, faces = [], []
    for j in range(nz + 1):
        z = bot + (top - bot) * j / nz
        for i in range(nx + 1):
            t = i / nx
            x = x0 + (x1 - x0) * t
            depth = 0.045 * (0.5 + 0.5 * math.sin(t * math.pi * 2 * 7)) * (0.8 + 0.2 * (1 - j / nz))
            verts.append((x, yb - depth, z))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append((a, a + 1, a + nx + 2, a + nx + 1))
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.materials.append(m_drape)
    o = link(bpy.data.objects.new(name, me))
    mod = o.modifiers.new('t', 'SOLIDIFY'); mod.thickness = 0.006
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='t'); o.select_set(False)
    for p_ in me.polygons: p_.use_smooth = True
    bpy.context.view_layer.update(); box_uv(me, o.matrix_world); tag(o, 'FURN')
    cyl(name + '_rod', 0.012, x1 - x0 + 0.12, ((x0 + x1) / 2, yb - 0.02, top + 0.02), m_bronze, rot=(0, math.radians(90), 0), bake='')
drape('Drape_W', -3.1, -2.55)
drape('Drape_E', 2.55, 3.1)

# rug
bm = bmesh.new()
bmesh.ops.create_cube(bm, size=1.0)
for v in bm.verts: v.co = Vector((v.co.x * 3.6, v.co.y * 2.7, v.co.z * 0.012))
# (square corners: the rounding this had came out as notches)
me = bpy.data.meshes.new('Rug'); bm.to_mesh(me); bm.free()
rug = link(bpy.data.objects.new('Rug', me)); rug.location = (DX - 0.1, DY - 0.6, 0.006); me.materials.append(m_rug)
bpy.context.view_layer.update(); box_uv(me, rug.matrix_world); tag(rug, 'FURN')

# round 5: a round rug with the club's crest, on the way in from the door (the game paints the crest on it)
bm = bmesh.new()
bmesh.ops.create_cone(bm, cap_ends=True, segments=96, radius1=0.82, radius2=0.815, depth=0.012)
me = bpy.data.meshes.new('Crest_rug'); bm.to_mesh(me); bm.free()
uvl = me.uv_layers.new(name='UVMap')
for p_ in me.polygons:
    for li in p_.loop_indices:
        c = me.vertices[me.loops[li].vertex_index].co
        uvl.data[li].uv = (0.5 + c.x / 1.64, 0.5 + c.y / 1.64)
crug = link(bpy.data.objects.new('Crest_rug', me)); crug.location = (-0.34, -1.28, 0.006); crug.rotation_euler = (0, 0, math.radians(-46))
me.materials.append(image_mat('crest_rug', f'{G}/crest_rug.png', rough=0.95)); tag(crug, 'FURN')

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
    # round 5: you come in through the door: the desk against the ice, the trophy wall down the right, the crest at your feet
    'hero':     {'pos': (-2.80, -2.50, 1.66), 'target': (0.50, 0.86, 0.84), 'fov': 80},
    'computer': {'pos': (DX - 0.3, DY - 0.78, 1.22), 'target': (MON.x + 0.03, MON.y + 0.02, 1.15), 'fov': 46},
    'phone':    {'pos': (PH.x - 0.42, PH.y - 0.62, 1.2), 'target': (PH.x + 0.04, PH.y + 0.05, DZ + 0.03), 'fov': 42},
    'trophies': {'pos': (-0.42, 0.05, 1.74), 'target': (3.4, 0.05, 1.70), 'fov': 66},
    'door':     {'pos': (0.55, -0.95, 1.6), 'target': (-3.5, -0.72, 1.34), 'fov': 58},
    'board':    {'pos': (-1.30, 1.60, 1.62), 'target': (-3.5, 1.62, 1.56), 'fov': 50},
    'tv':       {'pos': (-1.62, -0.55, 1.42), 'target': (-1.62, -3.0, 1.40), 'fov': 48},
    # round 3: stand at the glass beside the desk and look down at the ice
    'window':   {'pos': (-0.78, 2.32, 1.66), 'target': (-0.4, 8.0, 0.72), 'fov': 70},
    'lounge':   {'pos': (0.75, 0.55, 1.58), 'target': (0.42, -3.0, 1.12), 'fov': 82},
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
    'lounge':   {'center': (1.65, -2.2, 0.9), 'size': (3.0, 1.6, 1.8)},
    'tv':       {'center': (TVX, SW + 0.1, 1.5), 'size': (1.5, 0.2, 0.9)},
    'board':    {'center': (-3.47, 1.72, 1.62), 'size': (0.12, 1.3, 0.95)},
    'window':   {'center': (0.0, RY - 0.05, 1.45), 'size': (2 * WX, 0.12, 2.7)},
    'computer': {'center': (MON.x, MON.y, 1.0), 'size': (0.8, 0.45, 0.6)},
    'phone':    {'center': (PH.x, PH.y, DZ + 0.05), 'size': (0.36, 0.32, 0.16)},
    'trophies': {'center': (3.3, 0.05, 1.8), 'size': (0.45, 4.5, 2.0)},
    'door':     {'center': (-3.5, -1.45, 1.15), 'size': (0.3, 1.5, 2.3)},
}
# desk: where new arrivals land (ring box, the owner's letter, a lineup card) — clear of the monitor,
# keyboard, phone, mug and notepad. Floor: the day-one moving boxes (visible from the hero shot).
PROBES['desk'] = [DX - 0.2, DY + 0.1, DZ + 0.18]
slot('desk_0', 'desk', (DX - 0.86, DY + 0.18, DZ), 0.5 * math.pi + math.radians(-160), 'desk', (0.22, 0.3, 0.12), mount='flat')
slot('desk_1', 'desk', (DX + 0.44, DY + 0.33, DZ), -0.5 * math.pi, 'desk', (0.16, 0.16, 0.1), mount='flat')
PROBES['wall_s'] = [-0.25, SW + 0.35, 1.6]
PROBES['table'] = [1.6, -1.6, 0.7]
PROBES['floor_e'] = [2.55, 0.65, 0.35]
PROBES['floor_n'] = [1.3, 2.4, 0.35]
slot('floor_0', 'floor', (2.62, 0.95, 0.0), FACE_W, 'floor_e', (0.5, 0.6, 0.45), mount='floor')
slot('floor_1', 'floor', (2.6, 0.35, 0.0), FACE_W + 0.25, 'floor_e', (0.45, 0.5, 0.35), mount='floor')
slot('floor_2', 'floor', (1.35, 2.45, 0.0), -0.5 * math.pi + 0.3, 'floor_n', (0.55, 0.45, 0.4), mount='floor')
# the meeting-room door's sidelight glows from the viewer when someone is waiting
PROBES['door'] = [-RX + 0.4, -1.25, 1.2]
json.dump({'cams': CAMS, 'hotspots': HOTSPOTS, 'slots': SLOTS, 'probes': PROBES}, open(f'{G}/office_cams.json', 'w'), indent=1)

bpy.ops.wm.save_as_mainfile(filepath=f'{LAB}/office.blend')
print('built', len(bpy.data.objects), 'objects')
