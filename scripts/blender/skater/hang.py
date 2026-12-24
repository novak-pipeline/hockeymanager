"""Hangs a garment on the padded man in the pose he plays in (Blender's cloth solver). Shared by sweater.py and pants.py."""
import math
import os
import struct

import bpy
import numpy as np

from rig import *  # noqa: F401,F403


def ball(c, r, e=2.0, nu=28, nv=18):
    a, b = np.meshgrid(np.linspace(0, 2 * np.pi, nu, endpoint=False), np.linspace(0, np.pi, nv))
    f = lambda t: np.sign(t) * np.abs(t) ** (2 / e)
    v = np.stack([f(np.sin(b)) * f(np.cos(a)), f(np.cos(b)), f(np.sin(b)) * f(np.sin(a))], -1).reshape(-1, 3) * r + c
    q = [[j * nu + i, j * nu + (i + 1) % nu, (j + 1) * nu + (i + 1) % nu, (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu)]
    return v, np.array(q)


# the man: pads and body as plain shapes (centre, radii, squareness), each on its bone
FORM = [("chest", (0, 4.78, -.04), (.55, .62, .43), 2.8), ("spine", (0, 3.95, -.03), (.50, .62, .40), 2.6), ("hips", (0, 3.42, -.03), (.56, .42, .46), 2.8),
        ("chest", (0, 5.24, -.06), (.42, .20, .27), 2.4)]
for n_, x in (("L", 1), ("R", -1)):
    FORM += [("shoulder_" + n_, (.50 * x, 5.17, -.03), (.31, .20, .28), 2.9), ("uptwist_" + n_, (.60 * x, 4.98, 0), (.215, .33, .24), 2.6),
             ("upperarm_" + n_, (.60 * x, 4.66, 0), (.175, .45, .185), 2.2), ("forearm_" + n_, (.60 * x, 4.14, -.03), (.185, .25, .20), 2.4),
             ("forearm_" + n_, (.595 * x, 3.80, 0), (.155, .46, .155), 2.3), ("thigh_" + n_, (.38 * x, 2.95, 0), (.27, .72, .37), 2.4)]


def hang(out, P, G, W, F, hold, start, end, opt, form=FORM, gravity=-32.2, pics=None, dry=False):
    """P: the garment laid out in pose `start`; G: the same at rest. Returns it hung in pose `end`, and that pose's matrices."""
    move, settle, f0 = int(opt("move", 30)), int(opt("settle", 25)), 6
    last = f0 + move + settle
    mats = [matrices(mix(start, end, float(ramp(f0, f0 + move, f)))) for f in range(1, last + 1)]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    def obj(name, V, Q):
        me = bpy.data.meshes.new(name); me.from_pydata(V.tolist(), [], [list(map(int, q)) for q in Q])
        o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
        for p in me.polygons: p.use_smooth = True
        return o

    def follow(o, V, Wt):
        path = f"{os.path.splitext(out)[0]}-{o.name}.pc2"
        with open(path, "wb") as fh:
            fh.write(struct.pack("<12siiffi", b"POINTCACHE2" + bytes(1), 1, len(V), 1.0, 1.0, last))
            for M in mats: fh.write(skin(V, Wt, M).astype("<f4").tobytes())
        m = o.modifiers.new("move", "MESH_CACHE")
        m.cache_format, m.filepath, m.frame_start, m.forward_axis, m.up_axis = "PC2", path, 1, "POS_Y", "POS_Z"

    man = []
    for i, (bone, c_, r, e) in enumerate(form):
        V, Q = ball(np.array(c_), np.array(r), e)
        Wt = np.zeros((len(V), len(BONES))); Wt[:, B[bone]] = 1
        o = obj(f"form{i}", skin(V, Wt, mats[0]), Q); follow(o, V, Wt); man.append(o)
        o.modifiers.new("hit", "COLLISION"); o.collision.thickness_outer = .02; o.collision.thickness_inner = .12; o.collision.cloth_friction = 6
    cloth = obj("Cloth", P, F)
    follow(cloth, G, W)
    grp = cloth.vertex_groups.new(name="hold")
    for i in np.nonzero(hold > 0)[0]: grp.add([int(i)], float(hold[i]), "REPLACE")
    scene.frame_start, scene.frame_end = 1, last
    scene.gravity = (0, gravity, 0)
    cm = cloth.modifiers.new("cloth", "CLOTH"); st = cm.settings
    st.quality, st.mass = int(opt("quality", 8)), .3
    st.tension_stiffness, st.compression_stiffness, st.shear_stiffness = opt("tension", 60), opt("compress", 40), opt("shear", 6)
    st.bending_model, st.bending_stiffness, st.bending_damping = "ANGULAR", opt("bend", 30), 1
    st.tension_damping = st.compression_damping = 10; st.shear_damping = 8; st.air_damping = 3
    st.vertex_group_mass, st.pin_stiffness = "hold", 2
    cc = cm.collision_settings
    cc.distance_min, cc.collision_quality, cc.use_self_collision, cc.self_distance_min, cc.self_friction = .02, 4, True, .02, 3
    cm.point_cache.frame_start, cm.point_cache.frame_end = 1, last
    if dry: H, M = P, mats[0]
    else:
        for f in range(1, last + 1): scene.frame_set(f)
        ev = cloth.evaluated_get(bpy.context.evaluated_depsgraph_get())
        H = np.zeros(len(P) * 3); ev.data.vertices.foreach_get("co", H); H, M = H.reshape(-1, 3), mats[-1]
    off = np.linalg.norm(H - skin(G, W, M), axis=1)
    print("HUNG finite", np.isfinite(H).all(), "left the pattern by ft (half, 99%, most)", np.percentile(off, (50, 99, 100)).round(2))
    if pics:
        from mathutils import Matrix
        r = scene.render; r.engine = "BLENDER_WORKBENCH"; r.resolution_x = r.resolution_y = 700
        sh = scene.display.shading; sh.light, sh.show_cavity, sh.show_shadows, sh.color_type = "STUDIO", True, True, "OBJECT"
        cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); cam.data.type, cam.data.ortho_scale = "ORTHO", 3.6
        scene.collection.objects.link(cam); scene.camera = cam
        for m in list(cloth.modifiers): cloth.modifiers.remove(m)
        cloth.data.vertices.foreach_set("co", H.ravel()); cloth.data.update()
        cloth.color = (.75, .75, .75, 1)
        for o in man: o.color = (.12, .13, .2, 1)
        if dry: scene.frame_set(1)
        for name, az in (("0front", .5), ("1side", 1.5), ("2back", 2.8)):
            z = np.array([math.sin(az), .15, math.cos(az)]); z /= np.linalg.norm(z)
            x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x); yy = np.cross(z, x)
            at = H.mean(0) + z * 8
            cam.matrix_world = Matrix([[*(x[i], yy[i], z[i], at[i])] for i in range(3)] + [[0, 0, 0, 1]])
            r.filepath = f"{pics}-{name}.png"; bpy.ops.render.render(write_still=True)
    return H, M
