"""Render the composed cameras of office.blend:  -- --samples N --out DIR [--cams a,b] [--res 1280x720] [--blend path]"""
import bpy, sys
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(k, d):
    return argv[argv.index(k) + 1] if k in argv else d
samples = int(opt('--samples', '64')); out = opt('--out', __import__('os').environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/') + '/renders/wip')
cams = opt('--cams', 'hero,computer,phone,trophies,door').split(',')
rx, ry = map(int, opt('--res', '1280x720').split('x'))
sc = bpy.context.scene
prefs = bpy.context.preferences.addons['cycles'].preferences
for t in ('OPTIX', 'CUDA'):
    try: prefs.compute_device_type = t; break
    except TypeError: pass
prefs.get_devices()
for dev in prefs.devices: dev.use = True
sc.cycles.device = 'GPU'
sc.cycles.samples = samples; sc.render.resolution_x, sc.render.resolution_y = rx, ry
for c in cams:
    sc.camera = bpy.data.objects['CAM_' + c]
    sc.render.filepath = f'{out}/blender_{c}.png'
    bpy.ops.render.render(write_still=True)
