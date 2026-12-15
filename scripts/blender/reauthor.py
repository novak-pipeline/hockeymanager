"""
Re-author some clips on an imported owner skater without importing it all again (10 s, not 2 min).

  blender -b build/owner-assets/skater.blend --python scripts/blender/reauthor.py -- --only celly_knee,celly_pump \
      [--out <dir for skater.glb>] [--strip <dir>] [--frames 0,4,8] [--views 0,90]

  blender -b build/owner-assets/skater.blend --python scripts/blender/reauthor.py -- \
      --gem <private capture directory> --only mc_stride,mc_stride_loop,mc_shot

The second command reads marks.json and {shot,stride}_motion.npz. The dev harness
previews the default output with ?engine=agent&model=owner&style=arenaLights&mc=1.

The .blend is the importer's own output (git-ignored) and is never saved over. Writes skater.glb to
--out (default build/owner-assets/reauthor/) and, with --strip, one picture per frame and view.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
import rig            # noqa: E402
import posekit        # noqa: E402
import clips          # noqa: E402
import celly          # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def arg(k, d=None):
    return argv[argv.index(k) + 1] if k in argv else d


only = set(arg('--only', 'celly_knee').split(','))
out = os.path.abspath(arg('--out', os.path.join(ROOT, 'build/owner-assets/reauthor')))
OWN = os.path.join(ROOT, 'src/render3d/assets/owner')
os.makedirs(out, exist_ok=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
me = next(o for o in bpy.data.objects if o.type == 'MESH')

rep = json.load(open(os.path.join(ROOT, 'build/owner-assets/report-skater.json'), encoding='utf-8'))
j = {k: Vector(v) for k, v in rep['jointsFt'].items()}
# (the importer's own joints, unrounded, are the armature's rest heads)
for b in arm.data.bones:
    if b.name in j:
        j[b.name] = rig.b2r(arm.matrix_world @ b.head_local)
off = {t: tuple(j[t] - (j[rig.PARENT[t]] if rig.PARENT[t] else Vector())) for t in rig.BONE_NAMES}
ln = lambda b: Vector(off[b]).length  # noqa: E731
rig.set_profile(off, {'upperArm': ln('forearm_L'), 'forearm': ln('hand_L'), 'thigh': ln('shin_L'), 'shin': ln('foot_L'), 'skate': j['foot_L'].y, 'stickLen': rep['baked']['dims']['stickLen']})
grip = json.load(open(os.path.join(OWN, 'skater_grip.json'), encoding='utf-8'))
posekit.GRIP.update({k: dict(palm=Vector(v['palm']), axis=Vector(v['axis'])) for k, v in grip.items() if v})

ad = arm.animation_data
for tr in [t for t in ad.nla_tracks if t.name in only]:
    act = tr.strips[0].action
    ad.nla_tracks.remove(tr)
    bpy.data.actions.remove(act)
clips.ONLY = only
if '--gem' in argv:
    import gem_take
    gem_take.author(arg('--gem'), lambda n, k: clips.author_fks(arm, n, k), only, out)
report = {}
celly.author(arm, lambda n, k: clips.author_fks(arm, n, k), lambda n: n in only, report)
clips.ONLY = None
json.dump(report, open(os.path.join(out, 'celly-report.json'), 'w'), indent=0)

if '--strip' in argv:
    d = os.path.abspath(arg('--strip'))
    os.makedirs(d, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'MATERIAL'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x = sc.render.resolution_y = 420
    for m, c in (('own:clothes', (.75, .12, .12, 1)), ('own:gear', (.16, .17, .2, 1)), ('own:visor', (.5, .6, .7, 1))):
        if m in bpy.data.materials:
            bpy.data.materials[m].diffuse_color = c
    bpy.ops.mesh.primitive_plane_add(size=40)
    ice = bpy.context.object
    im = bpy.data.materials.new('ice'); im.diffuse_color = (.8, .88, .95, 1); ice.data.materials.append(im)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 78
    for n in only:
        act = bpy.data.actions[n]
        ad.action = act
        fr = [int(x) for x in arg('--frames').split(',')] if '--frames' in argv else list(range(0, int(act.frame_range[1]) + 1, int(arg('--step', '4'))))
        for f in fr:
            sc.frame_set(f)
            for az in [float(x) for x in arg('--views', '25,90').split(',')]:
                a = math.radians(az)
                t = Vector((0, 0, 2.7))
                cam.location = Vector((math.sin(a) * 15, -math.cos(a) * 15, 4.2))
                cam.rotation_euler = (t - cam.location).to_track_quat('-Z', 'Y').to_euler()
                sc.render.filepath = os.path.join(d, f'{n}-az{int(az):03d}-f{f:03d}.png')
                bpy.ops.render.render(write_still=True)
    ad.action = None
    bpy.data.objects.remove(ice)

if '--noglb' not in argv:
    from build_athletes import export_glb
    export_glb(arm, me, os.path.join(out, 'skater.glb'))
print('REAUTHOR OK', sorted(only))
