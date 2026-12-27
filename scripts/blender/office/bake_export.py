"""Bake lightmaps (Cycles DIFFUSE direct+indirect, no albedo) for the SHELL / FURN / PROPS groups of
office.blend, render an equirect env map for real-time reflections, then export a GLB whose LM groups
carry their lightmap in the emissive slot on TEXCOORD_1 (the viewer moves it to material.lightMap).
  blender -b K:/office-lab/office.blend -P bake_export.py -- [--samples N] [--res-scale 1.0] [--skip-bake]
Round 5: the room is baked twice, by day and in the evening (STATES), on the same lightmap UVs. The lightmaps, the room
panorama and the light probes are files per state beside the GLB (lm_<state>_<GROUP>.webp, env_<state>.hdr,
probes/<state>_<id>.hdr), so the game reads only the state it opens in; the GLB itself carries none.
Outputs $OFFICE_LAB/export and office_baked.blend."""
import bpy, math, json, sys, os, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
SAMPLES = int(opt('--samples', '1024'))
RS = float(opt('--res-scale', '1.0'))
import os as _os; LAB = _os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
OUT = f'{LAB}/export-r5' # (the items stay in export/: build_items.py)
os.makedirs(OUT, exist_ok=True)
# Round 4: with the decimated Poly Haven set dressing joined in, Blender's island packer collapsed the
# whole PROPS lightmap to zero area and the group baked black (see the UV-area guard below); that set
# dressing is now unbaked (bake '') and lit by the probes.
GROUPS = {'SHELL': 3072, 'FURN': 3072, 'PROPS': 2048}
import subprocess
sc_clamp = 4.0

sc = bpy.context.scene
prefs = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try: prefs.compute_device_type = t; break
    except TypeError: pass
prefs.get_devices()
for dev in prefs.devices: dev.use = True
sc.cycles.device = 'GPU'
vl = bpy.context.view_layer

# ---- the two states of the light: name -> factor on the energy the build gave each lamp (by name prefix), the sky's
# energy and colour, the emissive strengths of the cove and the glow of the arena
STATES = {
    'day':     {'DL_': 0.42, 'DL_trophy': 0.8, 'DL_cred': 0.6, 'NicheLight': 0.85, 'WindowLight': 0.30, 'IceBounce': 0.30, 'Lamp_desk': 0.0, 'Sconce': 0.35, 'Lounge_pendant': 0.0,
                'SkyLight': (330, (0.90, 0.95, 1.0)), 'cove': 5.0, 'arena': 0.35, 'sky': ((0.78, 0.88, 1.0), 4.5)},
    'evening': {'DL_': 0.62, 'DL_trophy': 1.15, 'DL_cred': 1.0, 'NicheLight': 1.15, 'WindowLight': 1.0, 'IceBounce': 1.15, 'Lamp_desk': 1.3, 'Sconce': 1.4, 'Lounge_pendant': 1.7,
                'SkyLight': (9, (0.45, 0.58, 1.0)), 'cove': 11.0, 'arena': 1.0, 'sky': ((0.10, 0.15, 0.32), 0.5)},
}
ENERGY0 = {o.name: o.data.energy for o in sc.objects if o.type == 'LIGHT'}
def bsdf(m): return next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
MAT = {k: next((m for m in bpy.data.materials if m.name == k), None) for k in ('led_cove', 'ext_matte', 'arena_matte')}
def light_state(name):
    st = STATES[name]
    for o in sc.objects:
        if o.type != 'LIGHT': continue
        if o.name == 'SkyLight':
            o.data.energy, o.data.color = st['SkyLight']; continue
        keys = [k for k in st if o.name.startswith(k)]
        o.data.energy = ENERGY0[o.name] * (st[max(keys, key=len)] if keys else 1.0)
    bsdf(MAT['led_cove']).inputs['Emission Strength'].default_value = st['cove']
    bsdf(MAT['arena_matte']).inputs['Emission Strength'].default_value = st['arena']
    b = bsdf(MAT['ext_matte']); b.inputs['Emission Color'].default_value = (*st['sky'][0], 1); b.inputs['Emission Strength'].default_value = st['sky'][1]

def deselect():
    for o in sc.objects: o.select_set(False)

manifest = {'groups': {}, 'states': {s: {'scale': {}} for s in STATES}, **json.load(open(f'{LAB}/gen/office_cams.json'))}
t0 = time.time()
for G, res in GROUPS.items():
    res = int(res * RS)
    objs = [o for o in sc.objects if o.type == 'MESH' and o.get('bake') == G]
    if not objs: continue
    # flatten parents, single-user data, per-group materials
    copies = {}
    for o in objs:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        if o.data.users > 1: o.data = o.data.copy()
        if 'UVMap' not in o.data.uv_layers:
            if len(o.data.uv_layers): o.data.uv_layers[0].name = 'UVMap'
            else: o.data.uv_layers.new(name='UVMap')
        for s in o.material_slots:
            if s.material is None: continue
            if s.material.name not in copies:
                copies[s.material.name] = s.material.copy(); copies[s.material.name].name = f'{s.material.name}@{G}'
            s.material = copies[s.material.name]
    hot = {o.get('hotspot') for o in objs if o.get('hotspot')}
    deselect()
    for o in objs: o.select_set(True)
    vl.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    ob = vl.objects.active; ob.name = f'LM_{G}'; ob.data.name = f'LM_{G}'
    ob['bake'] = G
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    # lightmap UVs
    me = ob.data
    for uv in list(me.uv_layers):
        if uv.name not in ('UVMap',): me.uv_layers.remove(uv)
    lm = me.uv_layers.new(name='LM')
    me.uv_layers.active = lm
    me.uv_layers['UVMap'].active_render = True
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0015, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    try:
        bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, margin_method='FRACTION', margin=0.0025, shape_method='CONCAVE')
    except TypeError:
        bpy.ops.uv.pack_islands(rotate=True, margin=0.0025)
    bpy.ops.object.mode_set(mode='OBJECT')
    # guard: a collapsed pack bakes a black lightmap without any error
    import bmesh as _bm
    _b = _bm.new(); _b.from_mesh(me); _uv = _b.loops.layers.uv['LM']; uv_area = 0.0
    for f in _b.faces:
        p = [l[_uv].uv for l in f.loops]
        for i in range(1, len(p) - 1): uv_area += abs((p[i] - p[0]).cross(p[i + 1] - p[0])) / 2
    _b.free()
    print(f'{G}: lightmap UV area {uv_area:.3f}', flush=True)
    if uv_area < 0.02:
        raise RuntimeError(f'{G}: lightmap UV pack collapsed (area {uv_area:.2e}); split the group')
    # bake target
    for m in me.materials:
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage'); n.name = '__bake__'
        nt.nodes.active = n
    sc.cycles.samples = SAMPLES
    sc.cycles.sample_clamp_indirect = sc_clamp
    sc.cycles.use_denoising = False
    sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
    sc.render.bake.margin = 12; sc.render.bake.margin_type = 'EXTEND'
    deselect(); ob.select_set(True); vl.objects.active = ob
    for ST in STATES:
        light_state(ST)
        # a fresh target each time: saving one turns it into a file image, which will not bake again once the file is gone
        img = bpy.data.images.new(f'lmf_{ST}_{G}', res, res, alpha=False, float_buffer=True)
        for m in me.materials: m.node_tree.nodes['__bake__'].image = img
        tb = time.time()
        bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=12, use_clear=True)
        print(f'baked {ST} {G} {res}px in {time.time() - tb:.0f}s', flush=True)
        img.filepath_raw = f'{OUT}/lm_{G}_raw.exr'; img.file_format = 'OPEN_EXR'; img.save()
        subprocess.run([bpy.app.binary_path, '-b', '--factory-startup', '-P', _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'denoise_lm.py'), '--',
                        f'{OUT}/lm_{G}_raw.exr', f'{OUT}/lm_{G}.exr'], check=True, capture_output=True)
        dn = bpy.data.images.load(f'{OUT}/lm_{G}.exr', check_existing=False)
        px = np.empty(res * res * 4, dtype=np.float32); dn.pixels.foreach_get(px)
        bpy.data.images.remove(dn)
        px = px.reshape(res, res, 4)
        rgb = px[..., :3]
        lum = rgb.max(axis=2)
        scale = float(max(np.percentile(lum[lum > 1e-5], 99.7), 1e-3)) if (lum > 1e-5).any() else 1.0
        v = np.clip(rgb / scale, 0, 1)
        srgb = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
        out = np.ones((res, res, 4), dtype=np.float32); out[..., :3] = srgb
        pimg = bpy.data.images.new(f'lm_{ST}_{G}', res, res, alpha=False, float_buffer=False)
        pimg.colorspace_settings.name = 'sRGB'
        pimg.pixels.foreach_set(out.ravel())
        pimg.filepath_raw = f'{OUT}/lm_{ST}_{G}.webp'; pimg.file_format = 'WEBP'; pimg.save(quality=92)
        bpy.data.images.remove(pimg)
        for f_ in (f'{OUT}/lm_{G}_raw.exr', f'{OUT}/lm_{G}.exr'): _os.remove(f_)
        manifest['states'][ST]['scale'][G] = scale
        for m in me.materials: m.node_tree.nodes['__bake__'].image = None
        bpy.data.images.remove(img)
        print(f'{ST} {G}: scale {scale:.3f}', flush=True)
    ob['lm_group'] = G
    manifest['groups'][G] = {'res': res, 'materials': len(me.materials), 'hotspots': sorted(hot)}
    for m in me.materials:
        nt = m.node_tree
        nt.nodes.remove(nt.nodes['__bake__'])

# ---- equirect env for reflections (before the emissive hook-up, so lightmaps don't add light)
cd = bpy.data.cameras.new('ENV'); cd.type = 'PANO'
try:
    cd.panorama_type = 'EQUIRECTANGULAR'
except Exception:
    sc.cycles.panorama_type = 'EQUIRECTANGULAR'
co = bpy.data.objects.new('ENV', cd); sc.collection.objects.link(co)
co.location = (0.0, 0.2, 1.45); co.rotation_euler = (math.radians(90), 0, math.radians(-90))
sc.camera = co
sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'HDR'
sc.cycles.use_denoising = True
vs = sc.view_settings.view_transform
sc.view_settings.view_transform = 'Standard'
# per-slot light probes: collectibles are added after the bake, so each slot gets a small equirect of the baked room
# seen from where the item will stand (niche LEDs, the niche back, the window). The viewer PMREMs each one and uses it as
# that item's envMap, so a puck in a niche sits in the niche's light, not mid-room's.
os.makedirs(f'{OUT}/probes', exist_ok=True)
PR = int(opt('--probe-res', '128'))
home = tuple(co.location)
tp = time.time()
for ST in STATES:
    light_state(ST)
    co.location = home
    sc.render.resolution_x, sc.render.resolution_y = 1024, 512
    sc.cycles.samples = 512
    sc.render.filepath = f'{OUT}/env_{ST}.hdr'
    bpy.ops.render.render(write_still=True)
    sc.render.resolution_x, sc.render.resolution_y = PR, PR // 2
    sc.cycles.samples = int(opt('--probe-samples', '192'))
    for pid, p in manifest.get('probes', {}).items():
        co.location = tuple(p)
        sc.render.filepath = f'{OUT}/probes/{ST}_{pid}.hdr'
        bpy.ops.render.render(write_still=True)
print(f'probes: {len(manifest.get("probes", {}))} x {len(STATES)} in {time.time() - tp:.0f}s', flush=True)
sc.cycles.use_denoising = False
sc.view_settings.view_transform = vs
bpy.data.objects.remove(co)

# keep cams in the manifest; the GLB export (lights/cameras dropped, WebP) is export_glb.py
bpy.ops.wm.save_as_mainfile(filepath=f'{LAB}/office_baked.blend')
json.dump(manifest, open(f'{OUT}/manifest.json', 'w'), indent=1)
import runpy
sys.argv = [sys.argv[0], '--', '--webp-quality', opt('--webp-quality', '90')]
runpy.run_path(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'export_glb.py'), run_name='__main__')
print(f'baked + exported in {time.time() - t0:.0f}s', flush=True)
print('BAKE OK', flush=True)
