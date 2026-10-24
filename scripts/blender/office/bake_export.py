"""Bake lightmaps (Cycles DIFFUSE direct+indirect, no albedo) for the SHELL / FURN / PROPS groups of
office.blend, render an equirect env map for real-time reflections, then export a GLB whose LM groups
carry their lightmap in the emissive slot on TEXCOORD_1 (the viewer moves it to material.lightMap).
  blender -b K:/office-lab/office.blend -P bake_export.py -- [--samples N] [--res-scale 1.0] [--skip-bake]
Outputs K:/office-lab/export/{office.glb, office_env.hdr, lm_*.png, manifest.json} and office_baked.blend."""
import bpy, math, json, sys, os, time
import numpy as np
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d): return argv[argv.index(k) + 1] if k in argv else d
SAMPLES = int(opt('--samples', '1024'))
RS = float(opt('--res-scale', '1.0'))
OUT = 'K:/office-lab/export'
os.makedirs(OUT, exist_ok=True)
GROUPS = {'SHELL': 4096, 'FURN': 4096, 'PROPS': 4096}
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

def deselect():
    for o in sc.objects: o.select_set(False)

manifest = {'groups': {}, **json.load(open('K:/office-lab/gen/office_cams.json'))}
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
    # bake target
    img = bpy.data.images.new(f'lmf_{G}', res, res, alpha=False, float_buffer=True)
    for m in me.materials:
        nt = m.node_tree
        n = nt.nodes.new('ShaderNodeTexImage'); n.image = img; n.name = '__bake__'
        nt.nodes.active = n
    sc.cycles.samples = SAMPLES
    sc.cycles.sample_clamp_indirect = sc_clamp
    sc.cycles.use_denoising = False
    sc.render.bake.use_pass_direct = True; sc.render.bake.use_pass_indirect = True; sc.render.bake.use_pass_color = False
    sc.render.bake.margin = 12; sc.render.bake.margin_type = 'EXTEND'
    deselect(); ob.select_set(True); vl.objects.active = ob
    tb = time.time()
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=12, use_clear=True)
    print(f'baked {G} {res}px in {time.time() - tb:.0f}s', flush=True)
    img.filepath_raw = f'{OUT}/lm_{G}_raw.exr'; img.file_format = 'OPEN_EXR'; img.save()
    if '--no-denoise' not in argv:
        subprocess.run([bpy.app.binary_path, '-b', '--factory-startup', '-P', 'K:/office-lab/scripts/denoise_lm.py', '--',
                        f'{OUT}/lm_{G}_raw.exr', f'{OUT}/lm_{G}.exr'], check=True, capture_output=True)
        dn = bpy.data.images.load(f'{OUT}/lm_{G}.exr')
        px = np.empty(res * res * 4, dtype=np.float32); dn.pixels.foreach_get(px)
    else:
        px = np.empty(res * res * 4, dtype=np.float32); img.pixels.foreach_get(px)
    px = px.reshape(res, res, 4)
    rgb = px[..., :3]
    lum = rgb.max(axis=2)
    scale = float(max(np.percentile(lum[lum > 1e-5], 99.8), 1e-3)) if (lum > 1e-5).any() else 1.0
    v = np.clip(rgb / scale, 0, 1)
    srgb = np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)
    out = np.ones((res, res, 4), dtype=np.float32); out[..., :3] = srgb
    pimg = bpy.data.images.new(f'lm_{G}', res, res, alpha=False, float_buffer=False)
    pimg.colorspace_settings.name = 'sRGB'
    pimg.pixels.foreach_set(out.ravel())
    pimg.filepath_raw = f'{OUT}/lm_{G}.png'; pimg.file_format = 'PNG'; pimg.save()
    ob['lm_scale'] = scale
    manifest['groups'][G] = {'res': res, 'scale': scale, 'materials': len(me.materials), 'hotspots': sorted(hot)}
    for m in me.materials:
        nt = m.node_tree
        nt.nodes.remove(nt.nodes['__bake__'])
    print(f'{G}: scale {scale:.3f}', flush=True)

# ---- equirect env for reflections (before the emissive hook-up, so lightmaps don't add light)
cd = bpy.data.cameras.new('ENV'); cd.type = 'PANO'
try:
    cd.panorama_type = 'EQUIRECTANGULAR'
except Exception:
    sc.cycles.panorama_type = 'EQUIRECTANGULAR'
co = bpy.data.objects.new('ENV', cd); sc.collection.objects.link(co)
co.location = (0.0, 0.2, 1.45); co.rotation_euler = (math.radians(90), 0, math.radians(-90))
sc.camera = co
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 2048, 1024, 100
sc.cycles.samples = 256
sc.render.image_settings.file_format = 'HDR'
sc.render.filepath = f'{OUT}/office_env.hdr'
vs = sc.view_settings.view_transform
sc.view_settings.view_transform = 'Standard'
bpy.ops.render.render(write_still=True)
sc.view_settings.view_transform = vs
bpy.data.objects.remove(co)

# ---- hook lightmaps into the emissive slot on UV 'LM'
for G in manifest['groups']:
    ob = bpy.data.objects[f'LM_{G}']
    pimg = bpy.data.images[f'lm_{G}']
    for m in ob.data.materials:
        nt, lk = m.node_tree.nodes, m.node_tree.links
        b = next(n for n in nt if n.type == 'BSDF_PRINCIPLED')
        uv = nt.new('ShaderNodeUVMap'); uv.uv_map = 'LM'
        t = nt.new('ShaderNodeTexImage'); t.image = pimg; t.interpolation = 'Linear'
        lk.new(uv.outputs['UV'], t.inputs['Vector'])
        lk.new(t.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = 1.0
        m['lm'] = 1
# drop lights + cameras from the export, keep cams in the manifest
bpy.ops.wm.save_as_mainfile(filepath='K:/office-lab/office_baked.blend')
for o in list(sc.objects):
    if o.type in ('LIGHT', 'CAMERA'): bpy.data.objects.remove(o)
bpy.ops.export_scene.gltf(filepath=f'{OUT}/office.glb', export_format='GLB', export_extras=True, export_lights=False,
                          export_cameras=False, export_apply=True, export_yup=True, export_image_format='AUTO',
                          export_texcoords=True, export_normals=True, export_animations=False)
json.dump(manifest, open(f'{OUT}/manifest.json', 'w'), indent=1)
print(f'exported in {time.time() - t0:.0f}s', flush=True)
