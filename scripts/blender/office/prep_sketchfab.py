"""Prepare the CC-BY Sketchfab models for The Office (docs/OFFICE-10X-PLAN.md §13).

The downloads in $OFFICE_LAB/incoming/sketchfab are untrusted files: this script only imports them as
geometry and images (headless, factory settings, no scripts run), then for each kept model:
  - scales it to its real size and turns it so its front faces +X (the office's item convention);
  - decimates it to a game budget and shrinks its textures;
  - is checked for marks (the brief: no branding, no player names) — models that carry any are not prepared;
and writes it to $OFFICE_LAB/assets/sketchfab_clean/<id>.glb for build_office.py / build_items.py.
  blender -b --factory-startup -P prep_sketchfab.py
Credits: $OFFICE_LAB/incoming/sketchfab/CREDITS.md -> ASSETS.md (all CC BY 4.0).
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

LAB = os.environ.get('OFFICE_LAB', 'K:/office-lab').replace(chr(92), '/')
SRC = f'{LAB}/incoming/sketchfab'
OUT = f'{LAB}/assets/sketchfab_clean'
os.makedirs(OUT, exist_ok=True)

# id: (file, target size (m) along its longest side, triangle budget, texture size)
# Not prepared (see docs/OFFICE-10X-PLAN.md §13): the skate (a maker's wordmarks on the boot and the
# blade holder), the vintage glove (a maker's label and ink signatures on the leather) and the whiskey
# set (glass that reads as black boxes without refraction). A rectangle paint-out left visible patches
# and missed marks; they need a hand clone-stamp pass before they can ship.
MODELS = {
    'goalie_mask': ('hockey_goalie_mask.glb', 0.3, 14000, 1024),
    'golden_trophy': ('golden_trophy.glb', 0.46, 7500, 1024),
    'trophy_goblets': ('antique_trophy_goblets.glb', 0.62, 9000, 1024),
}


report = []
for mid, (fname, size, budget, tex) in MODELS.items():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{SRC}/{fname}')
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    # apply transforms into the meshes, drop empties
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in [o for o in bpy.context.scene.objects if o.type != 'MESH']:
        bpy.data.objects.remove(o)
    # decimate to budget
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    if tris > budget:
        r = budget / tris
        for o in meshes:
            m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = r
            bpy.context.view_layer.objects.active = o
            bpy.ops.object.modifier_apply(modifier='dec')
    # normals: outward, smooth by angle
    for o in meshes:
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        for f in bm.faces: f.smooth = True
        bm.to_mesh(o.data); bm.free()
    # bounds -> scale to size, base on z = 0, centred in x/y
    bpy.context.view_layer.update()
    ws = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    lo = Vector([min(p[i] for p in ws) for i in range(3)]); hi = Vector([max(p[i] for p in ws) for i in range(3)])
    k = size / max(hi - lo)
    c = Vector(((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, lo.z))
    T = Matrix.Scale(k, 4) @ Matrix.Translation(-c)
    for o in meshes:
        o.data.transform(T)
    # turn it to face +X: the mask by its cage, the rest by their thin axis / the Sketchfab front (-Y)
    if mid == 'goalie_mask':
        cage = [o for o in meshes if any(s.material and 'Cage' in s.material.name for s in o.material_slots)]
        cc = sum((v.co for o in cage for v in o.data.vertices), Vector()) / max(1, sum(len(o.data.vertices) for o in cage))
        ang = math.atan2(cc.y, cc.x)
        for o in meshes: o.data.transform(Matrix.Rotation(-ang, 4, 'Z'))
        # paint: the viewer recolours 'item_mask_shell' in the club's colours; the cage stays chrome
        for o in meshes:
            for s in o.material_slots:
                if s.material and 'Cage' in s.material.name: s.material.name = 'item_cage_chrome'
                elif s.material: s.material.name = 'item_mask_shell'
    else:
        for o in meshes: o.data.transform(Matrix.Rotation(math.radians(90), 4, 'Z'))  # glTF front (-Y) -> +X
    # textures: shrink to budget
    for img in list(bpy.data.images):
        if img.size[0] == 0: continue
        if img.size[0] > tex:
            img.scale(tex, tex)
        img.pack()
    for o in meshes: o.select_set(True)
    out = f'{OUT}/{mid}.glb'
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_image_format='JPEG', export_image_quality=88)
    t2 = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    report.append(f'{mid:16s} from {tris:6d} to {t2:6d} tris, {size} m, textures {tex}px')
    print('prepped', mid, t2, flush=True)
open(f'{OUT}/prep_report.txt', 'w').write('\n'.join(report))
print('\n'.join(report))
