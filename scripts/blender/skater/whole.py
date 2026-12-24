"""
Packs the bought skater WHOLE for the game: his own mesh, uv, skin weights, bones and maps, as they came (docs/SKATER-REWORK.md).
src/render3d/follow.ts turns his bones after ours. Only the kit is ours: his clothes get a second place on the club's sheet,
and his club's colours are divided out of his pictures, which leaves seams, mesh holes and wrinkles round 1.
  python whole.py <GODOT RIG.glb> <sheet.npz (bought.py --sheet)> <out folder> [--mesh]
Writes whole_skater.bin and whole_*.png. All of it is the bought model: git-ignored folders only, never to any generator.
"""
import io
import json
import os
import struct
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sleeve
from shop import Shop  # noqa: E402
from shopgear import K, glove, normals, pads, skate_frame  # noqa: E402
from rig import BONES, J  # noqa: E402

GLB, SHEET, OUT = sys.argv[1:4]
opt = lambda k, d: next((float(a.split("=")[1]) for a in sys.argv if a.startswith(f"--{k}=")), d)
HEAD = .9  # (he came with a head 7.2 to his height; a real one is near 8)
DZ = .06  # (bought.py: where he stands over our skeleton)
shop, sheet = Shop(GLB), np.load(SHEET); NAMES = shop.names; NB = len(NAMES)
norm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)
PARTS = []


def part(group, P, N, U, W, F, kit=None):
    """Corners: points (ft), normals, his uv (v down), weights over his bones, and the place on the kit sheet (v down)."""
    T = F.ravel(); PARTS.append((group, P[T], norm(N[T]), U[T], W[T], U[T] if kit is None else kit.reshape(-1, 2)))


def cover(uv, size, more=9):
    a = np.zeros((size, size), "u1")
    for t in np.round(uv.reshape(-1, 3, 2) * size).astype(np.int32): cv2.fillConvexPoly(a, t, 1)
    return cv2.dilate(a, np.ones((more, more))) > 0


# ── gear, as it came ──
_, _, u_, _, f_ = shop.mesh("GLOVE"); far = cv2.distanceTransform((~cover(u_[f_], 1024, 1)).astype("u1"), cv2.DIST_L2, 5)[8:-8, 8:-8]; DARK = (np.array(np.unravel_index(far.argmax(), far.shape))[::-1] + 8.5) / 2048 + [0, .5]; print("DARK spot", DARK.round(3), far.max())
for name, group in (("BODY", "gear"), ("HELMET", "gear"), ("GLOVE", "gear"), ("SHOE", "gear"), ("HELMET", "visor")):
    P, N, U, W, F = shop.mesh(name, 1 if group == "visor" else 0); at = {"BODY": (0, 0), "HELMET": (.5, 0), "GLOVE": (0, .5), "SHOE": (.5, .5)}[name]
    if name == "SHOE": W[:] = np.eye(NB)[[NAMES.index("LeftFoot" if x > 0 else "RightFoot") for x in P[:, 0]]]  # (a boot is stiff: its cuff goes with his foot, not his shin)
    rim = None
    if group == "visor":  # how far up from the visor's lower rim (0 to 1 over .09 ft), where the shader thins it out
        y, a = P[:, 1] * K, np.arctan2(P[:, 0], P[:, 2] - .02); low = np.array([y[abs(a - q) < .22].min() for q in a]); rim = np.stack([np.zeros(len(P)), 1 - np.clip((y - low) / .09, 0, 1)], 1)[F.ravel()]
    if name == "GLOVE": P, W = pads(P, W, F)
    if name == "BODY":  # the foot of his neck is under the sweater: drawn in, or it comes through when he bows his head
        t = np.clip((5.17 - P[:, 1] * K) / .16, 0, 1); t = t * t * (3 - 2 * t) * .34; P = P.copy(); mid = np.array([0, (-.1 - DZ) / K]); P[:, [0, 2]] += (mid - P[:, [0, 2]]) * t[:, None]
    P = P * K + [0, 0, DZ]
    if name in ("BODY", "HELMET"):  # his head as big as a real man's: measured on players standing up in broadcast frames
        q = shop.at[NAMES.index("Head")][:3, 3] * K + [0, 0, DZ]; by = 1 - (1 - HEAD) * (W[:, NAMES.index("Head")] + .5 * W[:, NAMES.index("Neck")])
        P = q + (P - q) * by[:, None]
    part(group, P, N, U * .5 + at, W, F, rim)  # (a quarter of the gear's sheet each: face, helmet; glove, skate)

def finer(p, nn, w, u, kit, what, where):
    """Every edge whose middle is in `where` gets a new point on the curve its normals make. Both sides of an edge agree, so nothing opens."""
    e = [(0, 1), (1, 2), (2, 0)]; mids = []
    for a, b in e:
        m = (p[:, a] + p[:, b]) / 2; f = lambda i: m - ((m - p[:, i]) * nn[:, i]).sum(1, keepdims=True) * nn[:, i]
        mids.append((m * .4 + (f(a) + f(b)) * .3, norm(nn[:, a] + nn[:, b]), (w[:, a] + w[:, b]) / 2, (u[:, a] + u[:, b]) / 2, None if kit is None else (kit[:, a] + kit[:, b]) / 2))
    cut = where(np.stack([(p[:, a] + p[:, b]) / 2 for a, b in e], 1)); code = (cut * [1, 2, 4]).sum(1); all_ = [p, nn, w, u] + ([] if kit is None else [kit]); out = [[] for _ in all_]; kind = []
    # corners 0 1 2, middles 3 (0-1) 4 (1-2) 5 (2-0)
    T = {0: [(0, 1, 2)], 1: [(0, 3, 2), (3, 1, 2)], 2: [(0, 1, 4), (0, 4, 2)], 4: [(0, 1, 5), (5, 1, 2)], 3: [(3, 1, 4), (0, 3, 4), (0, 4, 2)], 6: [(5, 4, 2), (0, 1, 4), (0, 4, 5)], 5: [(0, 3, 5), (3, 1, 2), (3, 2, 5)], 7: [(0, 3, 5), (3, 1, 4), (5, 4, 2), (3, 4, 5)]}
    for c, tris in T.items():
        k = code == c
        if not k.any(): continue
        for t in tris:
            for q, (a, o) in enumerate(zip(all_, out)): o.append(np.stack([a[k, i] if i < 3 else mids[i - 3][q][k] for i in t], 1))
            kind.append(what[k])
    r = [np.concatenate(o) for o in out]; return (*r[:4], None if kit is None else r[4], np.concatenate(kind))


def level(p, kit, what):
    """The sheet's bottom edge laid along his hem, by height over it, so a hem stripe goes level round him and ends with the cloth."""
    kit = kit.copy(); body = (what[:, None] != 3) & (abs(kit[..., 0] - .5) < .19) & (p[..., 1] < 4.6); q = p[body]; way = np.arctan2(q[:, 0], q[:, 2] - .06); at = np.linspace(-np.pi, np.pi, 73)
    near = lambda a: abs((way - a + np.pi) % (2 * np.pi) - np.pi) < .07; hem = np.array([q[near(a), 1].min() for a in at]); hem = np.convolve(np.pad(hem[:-1], 3, "wrap"), np.ones(7) / 7, "valid"); hem = np.r_[hem, hem[0]]
    h = np.maximum(q[:, 1] - np.interp(way, at, hem), 0); f = np.where(kit[..., 1][body] > .5, 1, -1); t = np.clip((1.0 - h) / .65, 0, 1); t = t * t * (3 - 2 * t)
    v = kit[body, 1]; kit[body, 1] = v + (np.where(f > 0, .816, .179) - f * h * .17 - v) * t; return kit


def even(p, kit, what):
    """Under the crest, numbers and name the sheet lies as if he had no folds: a smooth surface through its places there, or a digit breaks at every crease."""
    kit = kit.copy(); src = kit.copy(); q = p.reshape(-1, 3); k = src.reshape(-1, 2); out = kit.reshape(-1, 2); live = np.repeat(what == 0, 3)
    for box in ((.671, .497, .705, .541), (.295, .497, .329, .541), (.5605, .487, .5905, .517), (.4095, .487, .4395, .517)):
        away = np.maximum(np.maximum(np.array(box[:2]) - k, k - np.array(box[2:])), 0); away = np.hypot(*away.T); near = live & (away < .05); arm = abs((box[0] + box[2]) / 2 - .5) > .15
        x, y, z = q[near].T
        if arm: c = q[live & (abs(abs(q[:, 0]) - abs(x).mean()) < .3) & (q[:, 0] * x.mean() > 0)]; y, z = y - (c[:, 1].max() + c[:, 1].min()) / 2, z - (c[:, 2].max() + c[:, 2].min()) / 2; a, b = x - x.mean(), np.arctan2(z, y)
        elif abs((box[0] + box[2]) / 2 - .5) > .05: a, b = x - x.mean(), z - z.mean()
        else: a, b = x - x.mean(), y - y.mean()
        n = 2 if abs((box[0] + box[2]) / 2 - .5) > .05 else 2; A = np.stack([a ** i * b ** j for i in range(n + 1) for j in range(n + 1 - i)], 1); w = 1 - np.clip((away[near] - .012) / .03, 0, 1); w = w * w * (3 - 2 * w)
        fit = A @ np.linalg.lstsq(A, k[near], rcond=None)[0]; print("   badge at", box, "moved", np.abs(fit - k[near])[away[near] < .01].max().round(3)); out[near] += (fit - k[near]) * w[:, None]
    return kit


BADGES = (((.44, .588, .56, .70), 7.7, .85), ((.45, .28, .55, .395), 8.5, .75))  # crest, number with name: their places on the sheet, ft per sheet both ways, how stiff


def sewn(p, w, kit, what):
    """Crest, number and name: laid on by the length of the cloth itself, the same across as down, centred on breastbone and spine; and stiff,
    so his back may turn under them without a circle going oval."""
    kit, w = kit.copy(), w.copy(); q = p.reshape(-1, 3); k = kit.reshape(-1, 2); W_ = w.reshape(-1, w.shape[-1]); live = np.repeat(what == 0, 3) & (abs(k[:, 0] - .5) < .17); src = k.copy()
    for box, ft, stiff in BADGES:
        away = np.maximum(np.maximum(np.array(box[:2]) - src, src - np.array(box[2:])), 0); away = np.hypot(*away.T); x, y, z = q.T; near = live & (away < .06); core = live & (away < 1e-6)
        y0, v0 = y[core].mean(), src[core, 1].mean(); A = lambda x, y: np.stack([np.ones_like(x), y, x ** 2, y ** 2, y ** 3], 1); c = np.linalg.lstsq(A(x[near], y[near] - y0), z[near], rcond=None)[0]; g = np.linspace(-1.2, 1.2, 241)
        run = lambda slope: (lambda a: np.concatenate([[0], np.cumsum((a[1:] + a[:-1]) / 2 * .01)]))(np.sqrt(1 + slope ** 2)); sx, sy = run(2 * c[2] * g), run(c[1] + 2 * c[3] * g + 3 * c[4] * g ** 2); sx, sy = sx - sx[120], sy - sy[120]
        up = 1 if v0 < .5 else -1; new = np.stack([.5 + np.interp(x[near], g, sx) / ft, v0 + up * np.interp(y[near] - y0, g, sy) / ft], 1)
        f = 1 - np.clip((away[near] - .008) / .05, 0, 1); f = (f * f * (3 - 2 * f))[:, None]; k[near] += (new - src[near]) * f; mean = W_[core].mean(0); f = f * np.clip(((src[near, 1] - .552) if up < 0 else (.43 - src[near, 1])) / (.055 if up < 0 else .035), 0, 1)[:, None]; W_[near] += (mean - W_[near]) * f * stiff  # (not up at the collar, which is sewn on)
        print("   sewn at", box, "moved", np.abs(new - src[near])[away[near] < .01].max().round(3), "stiff on", {shop.names[i] if i < len(shop.names) else i: mean[i].round(2) for i in np.argsort(-mean)[:4]})
    for box in ((.5605, .487, .5905, .517), (.4095, .487, .4395, .517)):  # the patches on his shoulders are stiff too, so a lifted arm folds the cloth beside them
        away = np.maximum(np.maximum(np.array(box[:2]) - src, src - np.array(box[2:])), 0); away = np.hypot(*away.T); near = np.repeat(what == 0, 3) & (away < .03); f = 1 - np.clip(away[near] / .03, 0, 1); mean = W_[np.repeat(what == 0, 3) & (away < 1e-6)].mean(0); W_[near] += (mean - W_[near]) * (f * f * (3 - 2 * f))[:, None] * .85
    return w, kit


# ── clothes: his triangles, the sweater's in four on the curve his own normals make, so stripes run clean round a bent sleeve ──
PLACE = {"sweater": ("JERSEY", (0, 0, 2 / 3, 1)), "pants": ("SHORTS", (2 / 3, 0, 1, .5)), "socks": ("LEGS", (2 / 3, .5, 1, 1))}  # (u0, v0, u1, v1 on the clothes' own sheet)
for n, (mesh, (u0, v0, u1, v1)) in PLACE.items():
    P, N, U, W, F = shop.mesh(mesh); X = P * K + [0, 0, DZ]; Q, QF, QU = sheet[n + "_P"], sheet[n + "_F"], sheet[n + "_U"].copy(); QU[..., 1] = 1 - QU[..., 1]
    # Blender welded the points and may have turned a triangle's corners: each corner finds its own again
    order = np.lexsort(X.round(3).T); T = QF.ravel(); q = Q[T]; uv = QU.reshape(-1, 2); src = np.empty(len(T), int); at = {}
    for i in order: at.setdefault(tuple(np.round(X[i] * 200).astype(int)), []).append(i)
    for c in range(len(T)):
        k = np.round(q[c] * 200).astype(int); near = [i for a in (-1, 0, 1) for b in (-1, 0, 1) for d in (-1, 0, 1) for i in at.get((k[0] + a, k[1] + b, k[2] + d), ())]; near = np.array(near)
        src[c] = near[(((X[near] - q[c]) ** 2).sum(1) * 100 + ((U[near] - uv[c]) ** 2).sum(1)).argmin()]
    print(n, len(QF), "triangles, corners off by", np.abs(X[src] - q).max().round(4), "ft, uv", np.abs(U[src] - uv).max().round(4))
    p, nn, w = X[src].reshape(-1, 3, 3), norm(N[src]).reshape(-1, 3, 3), W[src].reshape(-1, 3, NB); u = uv.reshape(-1, 3, 2); kit = sheet[n + "_kit"]
    what = np.zeros(len(QF), int)
    if n == "sweater":
        what = sheet["sweater_kind"][:len(p)]
        p, nn, w, u, _, what = finer(p, nn, w, u, None, what, lambda m: np.ones(m.shape[:2], bool)); assert (what == sheet["sweater_kind"]).all()
        his = [sleeve.width(p, what == 0, a) for a in (1.2, 1.75, 2.05)]; p, w, mid = sleeve.plain(p, w, what == 0); kit = sleeve.lay(p, kit, what == 0, mid); kit = even(p, kit, what); w, kit = sewn(p, w, kit, what)
        # bent sleeves, shoulders and the hem show their outline: once more there
        p, nn, w, u, kit, what = finer(p, nn, w, u, kit, what, lambda m: (abs(m[..., 0]) > .68) | (m[..., 1] < 3.75))
        p, nn = sleeve.folds(p, nn, what == 0, mid); kit = level(p, kit, what); print('   sleeve wide (upper arm, forearm, by the cuff), his', his, 'now', [sleeve.width(p, what == 0, a) for a in (1.2, 1.75, 2.05)])
        print("   sweater now", len(p), "triangles")
        # points that share a place share their bones, or the seam between collar and sweater opens
        q = p.reshape(-1, 3); _, at = np.unique(np.round(q * 2000).astype(int), axis=0, return_inverse=True); at = at.ravel(); W1 = w.reshape(-1, NB); mean = np.zeros((at.max() + 1, NB)); np.add.at(mean, at, W1); w = (mean / np.bincount(at)[:, None])[at].reshape(w.shape)
    if n == "socks":  # what is inside his pants is drawn in, or it comes through them when the knee bends
        for side in (1, -1):
            m = p[..., 0] * side > 0; y = p[..., 1]; t = np.clip((y - 1.98) / .3, 0, 1); t = t * t * (3 - 2 * t) * .3; at = p[m & (y > 1.9)][:, [0, 2]]; c = (at.min(0) + at.max(0)) / 2
            for a, k in ((0, 0), (2, 1)): p[..., a] = np.where(m, p[..., a] + (c[k] - p[..., a]) * t, p[..., a])
    inside = what == 3  # (his undershirt: it is gear, so no club paints it)
    if inside.any():  # (what of it is under the sweater is drawn in, or it comes through above the crest when he bends)
        q = p[inside]; print("   undershirt from", q[..., 1].min().round(2), "to", q[..., 1].max().round(2)); t = np.clip((5.04 - q[..., 1]) / .14, 0, 1); t = t * t * (3 - 2 * t) * .3
        q[..., 0] *= 1 - t; q[..., 2] += (-.05 - q[..., 2]) * t; p = p.copy(); p[inside] = q
    for g, m in (("clothes", ~inside), ("shirt", inside)):
        if g == "shirt" and m.any(): part(g, p[m].reshape(-1, 3), nn[m].reshape(-1, 3), np.tile(DARK, (m.sum() * 3, 1)), w[m].reshape(-1, NB), np.arange(m.sum() * 3).reshape(-1, 3))
        elif m.any(): i = np.arange(m.sum() * 3).reshape(-1, 3); part(g, p[m].reshape(-1, 3), nn[m].reshape(-1, 3), u[m].reshape(-1, 2) * [u1 - u0, v1 - v0] + [u0, v0], w[m].reshape(-1, NB), i, kit[m])

# ── his joints, and what is held fast to our hands and feet ──
j = {n: shop.at[i][:3, 3] * K + [0, 0, DZ] for i, n in enumerate(NAMES)}
fast = {}
hand = glove(shop, frames=True); m = np.diag([-1., 1, 1])
back = np.eye(4); back[:3] = np.c_[np.eye(3) / K, [0, 0, -DZ / K]]  # (rest feet to his metres)
for n, (A, t) in hand.items():
    A_, t_ = A @ back[:3, :3], A @ back[:3, 3] + t; fast[n] = ("hand_L", A_, t_); fast["Right" + n[4:]] = ("hand_R", m @ A_ @ m, m @ t_)
A, t = skate_frame(shop)
for n in ("Foot", "Toes"):
    A_, t_ = A @ back[:3, :3], A @ back[:3, 3] + t - J["foot_L"]; fast["Left" + n] = ("foot_L", A_, t_); fast["Right" + n] = ("foot_R", m @ A_ @ m, m @ t_)
for n in ("LeftHand", "LeftFoot"): print(n, "on our bone at", (fast[n][1] @ j[n] + fast[n][2]).round(3))


def write(path):
    order = {"clothes": 0, "gear": 1, "shirt": 1, "visor": 2}; parts = sorted(PARTS, key=lambda q: order[q[0]]); groups = []; n = 0; out = []
    def marks(p, bone): p = np.array(p, float); return ("gear", p, np.tile([0, 1., 0], (3, 1)), np.zeros((3, 2)), bone, np.zeros((3, 2)))
    parts = [q for q in parts if order[q[0]] < 2] + [marks([(0, .49, 0), (.01, 5.627, 0), (-.01, 5.627, 0)], NB), marks([(.530, 0, -.0103), (.550, 0, -.0103), (.5390, .02, -.0101)], NB + 1)] + [q for q in parts if order[q[0]] == 2]
    for g, P, N, U, W, kit in parts:
        g = "gear" if g == "shirt" else g; k = len(P)
        if isinstance(W, int): I, V = np.full((k, 4), 0), np.tile([1., 0, 0, 0], (k, 1)); I[:, 0] = W
        else: I = np.argsort(-W, 1)[:, :4]; V = np.take_along_axis(W, I, 1); V /= V.sum(1, keepdims=True)
        if groups and groups[-1]["group"] == g: groups[-1]["count"] += k
        else: groups.append({"group": g, "start": n, "count": k})
        n += k; out.append((P, N, U, kit, V, I))
    head = json.dumps({"whole": 1, "count": n, "groups": groups, "stickLen": 5.627, "bones": NAMES, "parents": shop.parent, "joints": np.array([j[b] for b in NAMES]).round(5).tolist(),
                       "fast": {b: [o, np.c_[a, t_].round(6).ravel().tolist()] for b, (o, a, t_) in fast.items()}}).encode(); head += b" " * (-(len(head) + 4) % 4)
    up = lambda a: a * [1, -1] + [0, 1]; out = [(P, N, up(U), up(kit), V, I) for P, N, U, kit, V, I in out]  # (v up, as our sheets are)
    cat = lambda i, t: np.concatenate([q[i] for q in out]).astype(t).tobytes()
    open(path, "wb").write(struct.pack("<I", len(head)) + head + b"".join(cat(i, "<f4") for i in range(5)) + cat(5, "u1")); print("PACKED", n // 3, "triangles", {g["group"]: g["count"] // 3 for g in groups})
    subprocess.run(["node", os.path.join(os.path.dirname(os.path.abspath(__file__)), "lighter.mjs"), path, path], check=True)  # his points once each, and two lighter versions


os.makedirs(OUT, exist_ok=True); write(os.path.join(OUT, "whole_skater.bin"))
if "--mesh" in sys.argv: sys.exit()

# ── his pictures ──
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
def picture(name, size=None):
    im = next(q for q in shop.j["images"] if q["name"] == name); v = shop.j["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0)
    a = cv2.imdecode(np.frombuffer(shop.b[o:o + v["byteLength"]], "u1"), cv2.IMREAD_COLOR)[..., ::-1]
    return (a if size in (None, a.shape[0]) else cv2.resize(a, (size, size), interpolation=cv2.INTER_AREA)) / 255.
def save(name, a):
    """AVIF at full colour detail: a fifth of the PNG, and off by one step in 255 (relief two)."""
    f = os.path.join(OUT, name + ".avif"); Image.fromarray(np.round(np.clip(a, 0, 1) * 255).astype("u1")).save(f, quality=95 if name.endswith("_n") else 90, subsampling="4:4:4", speed=4); print("SAVED", name, a.shape, round(os.path.getsize(f) / 1e6, 2), "MB")
soft = lambda a, s: cv2.GaussianBlur(a.astype("f4"), (0, 0), s)
def spread(a, ok, s):
    """Blurred over the places that count only."""
    k = soft(ok * 1., s); return soft(np.where(ok, a, 0), s) / np.maximum(k, 1e-4), k


def shade_of(rgb, where):
    """His cloth with the club taken out: how much lighter or darker each spot is than its own colour, the edges between colours mended."""
    c = lin(rgb); mx, mn = c.max(-1), c.min(-1); sat = (mx - mn) / np.maximum(mx, .01); hue = c.argmax(-1); sets = [(sat < .35) & (mx > .10), (sat >= .35) & (hue == 0), (sat >= .35) & (hue == 2)]; out = np.ones(mx.shape); fine = out.copy(); ok = np.zeros(mx.shape, bool)
    for q, ch in zip(sets, (None, 0, 2)):
        v = c.mean(-1) if ch is None else c[..., ch]; core = cv2.erode((q & where).astype("u1"), np.ones((len(mx) // 200 | 1,) * 2)) > 0
        if core.sum() < 500: continue
        flat = np.median(v[core]); out[core] = (v / flat)[core]; near, _ = spread(v, core, len(mx) / 160); fine[core] = (v / np.maximum(near, flat * .05))[core]; ok |= core; print("   its colour", c[core].mean(0).round(3), "share", (core.sum() / where.sum()).round(2))
    fill, k = spread(out, ok, 6); far, k2 = spread(out, ok, 40); out = np.where(ok, out, np.where(k > .02, fill, np.where(k2 > .001, far, 1))); return np.clip(out, .05, 2), fine  # (fine: each colour against itself, or the edge of his old stripe stays in the cloth)


big = 2048; own = np.ones((2 * big, 3 * big, 3)); own[...] = .5; relief = np.zeros((2 * big, big, 3)); relief[:] = [.5, .5, 1]
for n, (mesh, (u0, v0, u1, v1)) in PLACE.items():
    base, rough = {"sweater": ("JERSEY BASE", "JERSEY_BASE_Detailed_Roughness_2048"), "pants": ("SHORT BASE", "SHORTS  METAL-SHORTS  ROUGH.jpg"), "socks": ("LEG BASE", "LEG_BASE_Detailed_Roughness_2048")}[n]
    size = 2 * big if n == "sweater" else big; uv = sheet[n + "_U"].copy(); uv[..., 1] = 1 - uv[..., 1]; print(n); s, fine = shade_of(picture(base, size), cover(uv, size))
    wide, _ = spread(s, cover(uv, size), size / 60)  # what is broad is light painted on (it goes to the shade), what is fine is the cloth itself
    y, x = int(v0 * 2 * big), int(round(u0 * 3)) * big; b = picture(rough, size); b = np.maximum(b, .74) if n == 'pants' else .84 + b * .16  # (his pants are leather, ours nylon; knit is dull)
    own[y:y + size, x:x + size] = np.stack([np.clip(fine, 0, 1.12) / 2, b[..., 1], np.clip(wide, 0, 2) / 2], -1); print("   fine", np.percentile(fine[cover(uv, size)], [2, 50, 98]).round(2), "broad", np.percentile(wide[cover(uv, size)], [2, 50, 98]).round(2), "metal", np.median(b[..., 2]).round(2))
    if n == "pants": own[y:y + size, x:x + size, 2] = np.maximum(own[y:y + size, x:x + size, 2], .4)  # (the seat's painted shade read as a hole)
    if n != "sweater": relief[y:y + size] = picture({"pants": "leather_jacket_pants_basecolor_2048", "socks": "LEG_BASE_Detailed_Normal_2048"}[n], size)
relief[:, :8] = [.5, .5, 1]; save("whole_cloth", own); save("whole_cloth_n", relief)  # R fine (x2), G rough, B broad (x2); relief of pants and socks

four = lambda a, b, c, d: np.concatenate([np.concatenate([a, b], 1), np.concatenate([c, d], 1)], 0)
grey = lambda a: a @ [.2126, .7152, .0722]
def club(rgb, much=.6):
    """What his club coloured, as a mask, and the picture with that turned to a grey of .8 with its own light and dark."""
    c = lin(rgb); mx, mn = c.max(-1), c.min(-1); q = ((mx - mn) / np.maximum(mx, .004) > much) & (c[..., 2] > c[..., 0] * 1.5) & (c[..., 2] > .012); n, l, st, _ = cv2.connectedComponentsWithStats((~q).astype('u1')); speck = (st[:, 4] < 900)[l] & ~q; q = q | speck; k = soft(q * 1., .7); flat = np.median(c[q][:, 2]); lit = np.where(cv2.dilate(speck.astype('u1'), np.ones((5, 5))) > 0, 1, np.clip(c[..., 2] / flat, 0, 1.3)) * .8
    print("   club's", q.mean().round(2), "flat blue", c[q].mean(0).round(3)); return srgb(np.clip(k * lit + (1 - k) * grey(c), 0, 1)), k, q
face = picture("FACE BASE", big); hb, hk, hq = club(picture("HELMET BASE", big)); gb, gk, _ = club(picture("GLOVE BASE", big), .5); sb, sk, _ = club(picture("SHOE BASE", big), .5)
hn = picture("HELMET NORMAL", big); vv, uu = np.mgrid[0:big, 0:big] / big; mark = (uu < .09) & (vv > .66) & (vv < .74); hb[mark] = srgb(np.array(.8)); hk[mark] = 1; hn[mark] = [.5, .5, 1]  # (a maker's mark)
y, x = ((DARK - [0, .5]) * 2 * big).astype(int)[::-1]; gb[y - 9:y + 9, x - 9:x + 9] = srgb(np.array(.012)); gk[y - 12:y + 12, x - 12:x + 12] = 0
rgb3 = lambda a: np.repeat(a[..., None], 3, -1)
save("whole_gear_d", four(face, rgb3(hb), rgb3(gb), rgb3(sb)))
save("whole_gear_n", four(picture("FACE NORMAL", big), hn, picture("GLOVE_BASE_Detailed_Normal_2048", big), .5 + (picture("SHOE_BASE_Detailed_Normal_2048", big) - .5) * [1.81, 1.81, 1]))
save("whole_gear_r", four(*(picture(n, big) * [0, 1, 1 if m_ else 0] for n, m_ in (("FACE METAL-FACE ROUGH", 1), ("HELMET METAL.jpg-HELMET ROUGH", 1), ("GLOVE_BASE_Detailed_Roughness_2048", 0), ("SHOE_BASE_Detailed_Roughness_2048", 0)))))
skin = np.zeros((big, big)); z0 = 0 * skin; mk = lambda r, g, b: np.stack([r, g, b], -1)
save("whole_gear_m", cv2.resize(four(mk(z0, z0, z0 + 1), mk(hk, z0, z0), mk(gk, z0, z0), mk(z0, sk, z0)), (big, big), interpolation=cv2.INTER_AREA))  # R what the club colours, G its accent, B his face
