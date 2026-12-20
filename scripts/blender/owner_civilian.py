"""
A man in street clothes from the owner's own skater (coaches, fans), headless:

  blender -b build/owner-assets/skater.blend --python scripts/blender/owner_civilian.py -- [--preview]

Reads the imported skater (import_owner_assets.py leaves build/owner-assets/skater.blend:
one mesh on the renderer's skeleton, materials own:clothes / own:gear / own:visor) and
writes src/render3d/assets/owner/civilian.glb (git-ignored, same licence rule as the
skater): the same body and face with the helmet, visor, stick and skate steel gone, the
gloves down to bare hands in his skin, and a head of hair. The hair is drawn by the
'own:visor' material group, which the renderer gives a hair material (a civilian has no
visor). No clips: he plays the skater's.
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = '--preview' in argv
OUT = os.path.join(ROOT, 'src', 'render3d', 'assets', 'owner')
REP = os.path.join(ROOT, 'build', 'owner-assets')

HAND_SCALE = 0.62      # a hockey glove → a hand
BLADE_TOP_FT = 0.46    # skate steel + holder below this (boot kept as a shoe)
HAIR_FT = (0.012, 0.06)  # hair thickness at the hairline, on the crown


def quadrant(u, v):
    return (0 if u < 0.5 else 1) + (0 if v >= 0.5 else 2)


def main():
    me_ob = next(o for o in bpy.data.objects if o.type == 'MESH')
    arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    for a in list(bpy.data.actions):
        bpy.data.actions.remove(a)
    if arm.animation_data:
        arm.animation_data_clear()
    vg = {g.index: g.name for g in me_ob.vertex_groups}
    joint = {b.name: arm.matrix_world @ b.head_local for b in arm.data.bones}
    bm = bmesh.new()
    bm.from_mesh(me_ob.data)
    dl = bm.verts.layers.deform.verify()
    uvl = bm.loops.layers.uv.verify()

    def dom(v):
        w = v[dl]
        return vg[max(w.keys(), key=lambda k: w[k])] if len(w) else ''

    D = {v.index: dom(v) for v in bm.verts}
    kill, glove, head_f, skate = [], {'L': set(), 'R': set()}, [], []
    for f in bm.faces:
        if f.material_index == 2:
            kill.append(f)
            continue
        if f.material_index != 1:
            continue
        q = quadrant(*f.loops[0][uvl].uv)
        d = [D[v.index] for v in f.verts]
        if any(n.startswith('stick') for n in d):
            kill.append(f)
        elif q == 0 and any(n in ('head', 'neck') for n in d):
            kill.append(f)  # helmet, chin strap
        elif q == 0 and any(n.startswith(('hand', 'forearm')) for n in d):
            for v in f.verts:
                glove['L' if v.co.x > 0 else 'R'].add(v)
        elif q == 0 and any(n.startswith(('foot', 'shin', 'toe')) for n in d):
            skate.append(f)
        elif q == 1:
            head_f.append(f)
    # skates: the steel and its holder go (one piece with the boot, so cut by height); the boot stays as a shoe
    low = set()
    for f in skate:
        if max(v.co.z for v in f.verts) < BLADE_TOP_FT:
            kill.append(f)
        else:
            low.update(v for v in f.verts if v.co.z < BLADE_TOP_FT)
    for v in low:
        v.co.z = BLADE_TOP_FT
    bmesh.ops.delete(bm, geom=kill, context='FACES')

    # skin: the forehead's texel
    hv = {v for f in head_f if f.is_valid for v in f.verts}
    ztop = max(v.co.z for v in hv)
    zlo = min(v.co.z for v in hv)
    hh = ztop - zlo
    yfront = min(v.co.y for v in hv)
    brow = [l[uvl].uv.copy() for f in head_f if f.is_valid for l in f.loops
            if abs(l.vert.co.x) < 0.06 and ztop - 0.3 * hh < l.vert.co.z < ztop - 0.18 * hh and l.vert.co.y < yfront + 0.12]
    skin = sum(brow, Vector((0, 0))) / max(1, len(brow))
    for side, vs in glove.items():
        w = joint['hand_' + side]
        for v in vs:
            if v.is_valid:
                v.co = w + (v.co - w) * HAND_SCALE
                for l in v.link_loops:
                    l[uvl].uv = skin

    # hair: the scalp, lifted off the skull (thin at the hairline)
    cy = sum(v.co.y for v in hv) / len(hv)

    yback = max(x.co.y for x in hv)

    def hairline(v):
        # high on the forehead, down behind the ear to the nape; 0 at the line, 1 on the crown
        back = (v.co.y - yfront) / max(1e-6, yback - yfront)
        t = max(0.0, min(1.0, (back - 0.42) / 0.3))
        line = ztop - hh * (0.15 + 0.3 * t * t * (3 - 2 * t))
        return (v.co.z - line) / max(1e-6, ztop - line), ztop - line

    line_k = {v: hairline(v) for v in hv}
    scalp = [f for f in head_f if f.is_valid and any(line_k[v][0] > 0 for v in f.verts)]
    dup = bmesh.ops.duplicate(bm, geom=scalp)
    newf = [g for g in dup['geom'] if isinstance(g, bmesh.types.BMFace)]
    vmap = dup['vert_map']
    for old, new in list(vmap.items()):
        if not isinstance(old, bmesh.types.BMVert) or old not in line_k:
            continue
        k, span = line_k[old]
        co = old.co.copy()
        if k < 0:
            co.z -= k * span  # a fringe vertex: up to the hairline
        k = max(0.0, min(1.0, k))
        new.co = co + old.normal * (HAIR_FT[0] + (HAIR_FT[1] - HAIR_FT[0]) * math.sqrt(k))
    for f in newf:
        f.material_index = 2
    bm.normal_update()
    bm.to_mesh(me_ob.data)
    bm.free()
    me_ob.data.update()
    me_ob.name = 'Civilian'
    arm.name = 'CivilianRig'

    from build_athletes import export_glb
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, 'civilian.glb')
    export_glb(arm, me_ob, path)
    rep = {'triangles': sum(len(p.vertices) - 2 for p in me_ob.data.polygons), 'hairFaces': len(newf), 'skinUv': [round(skin.x, 4), round(skin.y, 4)],
           'gloveVerts': {k: len(v) for k, v in glove.items()}, 'glbBytes': os.path.getsize(path)}
    with open(os.path.join(REP, 'report-civilian.json'), 'w', encoding='utf-8') as fh:
        json.dump(rep, fh, indent=1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(REP, 'civilian.blend'))
    print('CIVILIAN OK', rep)
    if PREVIEW:
        preview(me_ob)


def preview(me):
    sc = bpy.context.scene
    next(o for o in bpy.data.objects if o.type == 'ARMATURE').data.pose_position = 'REST'
    sc.render.engine = 'BLENDER_WORKBENCH'
    sc.display.shading.light = 'STUDIO'
    sc.display.shading.color_type = 'MATERIAL'
    hair = bpy.data.materials.get('own:visor')
    if hair:
        hair.diffuse_color = (0.12, 0.08, 0.05, 1)
    sc.render.resolution_x, sc.render.resolution_y = 700, 1000
    cam = bpy.data.cameras.new('pc')
    co = bpy.data.objects.new('pc', cam)
    sc.collection.objects.link(co)
    sc.camera = co
    for name, d, tgt, dist, lens in (('front', (0.25, -1, 0.1), (0, 0, 3.2), 17, 50), ('head', (0.6, -1, 0.12), (0, 0, 5.75), 4.2, 80),
                                      ('back', (-0.6, 1, 0.2), (0, 0, 5.75), 4.2, 80), ('hand', (0.3, -1, 0.2), (1.2, 0, 3.2), 4.5, 80), ('feet', (0.6, -1, 0.3), (0, 0, 0.4), 5, 80)):
        t = Vector(tgt)
        cam.lens = lens
        co.location = t + Vector(d).normalized() * dist
        co.rotation_euler = (t - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(REP, f'civilian-{name}.png')
        bpy.ops.render.render(write_still=True)


main()
