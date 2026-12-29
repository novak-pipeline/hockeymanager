"""One face in both (docs/FACES-AND-CRESTS.md): bends the skater's own head to an invented man's portrait and lays his colouring on it.

    python scripts/faces/fit.py <owner folder> <points folder> <views folder> <out folder> <who>...  [--flat: no colour]

Reads whole_skater.bin and face_marks.json (the places of the landmarks on that head, set BY HAND: no AI tool ever sees it) from the
git-ignored owner folder, and for each man <who>.front.points.json (landmarks.py) with its picture. Writes <who>.head.bin (how far
each corner of the head moves, and its new normal) and <who>.head.png (his colouring without light, alpha = how much of it counts).
Everything written is made on the bought head's own shape: git-ignored folders only, never to any generator.
"""
import json
import os
import struct
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cast  # noqa: E402
from tone import tone_for  # noqa: E402

SIZE = 512
RECT = (.32, .40, .68, .78)  # the part of the head's unwrap his picture covers (u0, v0, u1, v1; v down)
CORNERS = 6279  # the head is the first of the gear's corners
lin = lambda a: np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
srgb = lambda a: np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 0) ** (1 / 2.4) - .055)
ease = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
norm = lambda a: a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-9)


class Head:
    def __init__(self, folder):
        b = open(f"{folder}/whole_skater.bin", "rb").read(); n = struct.unpack("<I", b[:4])[0]; h = json.loads(b[4:4 + n]); u, c = h["unique"], h["count"]; o = 4 + n
        a = np.frombuffer(b, "<f4", u * 14, o).astype(float); P, N, U = a[:u * 3].reshape(-1, 3), a[u * 3:u * 6].reshape(-1, 3), a[u * 6:u * 8].reshape(-1, 2)
        start = next(g["start"] for g in h["groups"] if g["group"] == "gear"); I = np.frombuffer(b, "<u4", c, o + u * 56)[start:start + CORNERS]
        P, N, U = P[I], N[I], np.stack([U[I, 0] * 2, (1 - U[I, 1]) * 2], 1); self.uv = U  # per corner; v down
        _, first, self.at = np.unique(np.round(P * 4000).astype(int), axis=0, return_index=True, return_inverse=True); self.at = self.at.ravel()
        self.P, self.F, self.cornerN = P[first], self.at.reshape(-1, 3), N
        # what hangs together: the two eyeballs are islands of their own
        par = np.arange(len(self.P))
        def root(i):
            while par[i] != i: par[i] = par[par[i]]; i = par[i]
            return i
        for t in self.F: a = root(t[0]); par[root(t[1])] = a; par[root(t[2])] = a
        r = np.array([root(i) for i in range(len(par))]); sizes = {k: (r == k).sum() for k in np.unique(r)}; self.skin = r == max(sizes, key=sizes.get)
        rest = [np.where(r == k)[0] for k in sizes if sizes[k] == 46]; self.balls = sorted(rest, key=lambda q: self.P[q, 0].mean())  # his right, his left
        assert len(self.balls) == 2, sizes
        self.N = self.normals(self.P)

    def normals(self, P):
        n = np.zeros_like(P); f = P[self.F]; k = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
        for i in range(3): np.add.at(n, self.F[:, i], k)
        return norm(n)


def raster(T, w, h):
    """Which triangle covers each pixel of a w x h picture, and where in it. T: triangles in pixels with a depth (n, 3, 3), nearest wins."""
    Z, I, B = np.full((h, w), -1e9), np.full((h, w), -1), np.zeros((h, w, 3)); X, Y = T[..., 0], T[..., 1]
    A = (X[:, 1] - X[:, 0]) * (Y[:, 2] - Y[:, 0]) - (X[:, 2] - X[:, 0]) * (Y[:, 1] - Y[:, 0])
    for t in np.where(np.abs(A) > 1e-9)[0]:
        a, b = X[t], Y[t]; u0, u1, v0, v1 = max(int(a.min() - 1), 0), min(int(a.max()) + 2, w), max(int(b.min() - 1), 0), min(int(b.max()) + 2, h)
        if u0 >= u1 or v0 >= v1: continue
        px, py = np.meshgrid(np.arange(u0, u1) + .5, np.arange(v0, v1) + .5)
        b1 = ((px - a[0]) * (b[2] - b[0]) - (a[2] - a[0]) * (py - b[0])) / A[t]; b2 = ((a[1] - a[0]) * (py - b[0]) - (px - a[0]) * (b[1] - b[0])) / A[t]; b0 = 1 - b1 - b2
        z = b0 * T[t, 0, 2] + b1 * T[t, 1, 2] + b2 * T[t, 2, 2]; s = Z[v0:v1, u0:u1]; ok = (b0 >= -1e-5) & (b1 >= -1e-5) & (b2 >= -1e-5) & (z > s)
        s[ok] = z[ok]; I[v0:v1, u0:u1][ok] = t; B[v0:v1, u0:u1][ok] = np.stack([b0, b1, b2], -1)[ok]
    return I, B, Z


def marks(folder, head):
    """The hand-set places: [landmark on his left, on his right (or null), x, y]; the depth is read off the head."""
    out = []
    F = head.F[head.skin[head.F[:, 0]]]; T = head.P[F]; front = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])[:, 2] > 0; F, T = F[front], T[front]
    def depth(x, y):
        d = T[..., :2] - [x, y]; c = lambda a, b: a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]; w = np.stack([c(d[:, 1], d[:, 2]), c(d[:, 2], d[:, 0]), c(d[:, 0], d[:, 1])], 1); s = w.sum(1); w = w / np.where(abs(s) < 1e-12, 1, s)[:, None]
        z = (w * T[..., 2]).sum(1)[(w >= -1e-4).all(1) & (abs(s) > 1e-12)]
        if len(z): return z.max()
        k = np.argmin(np.hypot(*(head.P[head.skin][:, :2] - [x, y]).T)); return head.P[head.skin][k, 2]  # (just off the edge)
    m = json.load(open(f"{folder}/face_marks.json"))
    for left, right, x, y in m["marks"]:
        out.append((left, [x, y, depth(x, y)]))
        if right is not None: q = 2 * m["middle"] - x; out.append((right, [q, y, depth(q, y)]))
    return np.array([i for i, _ in out]), np.array([p for _, p in out], float), m


def similar(a, b):
    """The turn, size and shift that lay points a on b (2D)."""
    ca, cb = a.mean(0), b.mean(0); q, w = a - ca, b - cb; u, s, v = np.linalg.svd(q.T @ w); d = np.diag([1, np.sign(np.linalg.det(u @ v))]); r = (u @ d @ v).T; k = (s * np.diag(d)).sum() / (q ** 2).sum()
    return lambda p: (np.asarray(p) - ca) @ r.T * k + cb, lambda p: (np.asarray(p) - cb) @ r / k + ca, k


def bend(head, at, move, held, soft):
    """A smooth field through the marks' moves that is nothing at the held points."""
    C = np.concatenate([at, held]); D = np.concatenate([move, np.zeros_like(held)]); K = np.linalg.norm(C[:, None] - C[None], axis=2); n = len(C)
    A = np.zeros((n + 4, n + 4)); A[:n, :n] = K - np.diag(np.r_[np.full(len(at), soft), np.full(len(held), soft)]); A[:n, n] = A[n, :n] = 1; A[:n, n + 1:] = C; A[n + 1:, :n] = C.T
    w = np.linalg.solve(A, np.r_[D, np.zeros((4, 3))]); return lambda p: np.linalg.norm(p[:, None] - C[None], axis=2) @ w[:n] + w[n] + p @ w[n + 1:]


def field(head, M, D, m):
    held = head.P[head.skin]; held = held[(held[:, 1] > 6.02) | (held[:, 2] < m.get("held_back", -.01)) | (held[:, 1] < 5.35)]
    pick = [0]; d = np.linalg.norm(held - held[0], axis=1)
    while len(pick) < 90: k = int(d.argmax()); pick.append(k); d = np.minimum(d, np.linalg.norm(held - held[k], axis=1))
    f = bend(head, M, D, held[pick], .012); P = head.P.copy(); s = head.skin
    P[s] += f(head.P[s]) * (ease(-.03, .06, head.P[s, 2]) * ease(5.30, 5.42, head.P[s, 1]) * ease(6.08, 5.98, head.P[s, 1]))[:, None]
    for ball, side in zip(head.balls, (-1, 1)):  # an eyeball goes with its lids, whole; the lids keep their distance to it
        c = head.P[ball].mean(0); near = np.where(s & (np.linalg.norm(head.P - c, axis=1) < .085))[0]; mids = np.array([[m["middle"] + side * .108, 5.792, head.P[ball, 2].max()]]); go = f(mids)[0]; go[2] *= .7
        P[ball] = head.P[ball] + go; a, b = head.P[near] - c, P[near] - (c + go); la, lb = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1); k = ease(.085, .06, la); P[near] = c + go + b * (1 + (la / lb - 1) * k)[:, None]
    return P


def profile(ids, text):
    """How far his nose stands out: one picture from the front does not show it, but what he was made from says it (cast.py NOSE)."""
    has = lambda *w: any(q in text for q in w); tip = .013 * has("big", "long", "large", "hooked", "aquiline", "prominent") - .015 * has("short", "small", "snub", "button", "flat", "upturned", "broad", "wide")
    hump = .010 * has("hooked", "aquiline", "bump", "high-bridged", "roman") - .006 * has("snub", "button", "flat", "upturned", "low")
    z = {1: 1, 4: 1, 5: .9, 195: .7, 2: .45, 358: .35, 129: .35, 327: .35, 98: .35, 197: .35}; h = {6: .6, 197: 1, 195: .8, 168: .3}
    return np.array([z.get(i, 0) * tip + h.get(i, 0) * hump for i in ids])


def beard(head, P, rgb, alpha, skin, thick):
    """A full beard stands off the jaw: outwards by as much as his picture is hair there."""
    if not thick: return P
    u0, v0, u1, v1 = RECT; dark = np.clip(1 - (rgb @ [.2126, .7152, .0722]) / (skin @ [.2126, .7152, .0722]) / .55, 0, 1) * alpha
    # (a grey one is as bright as his skin: it is told by its lack of colour)
    dark = np.maximum(dark, np.clip(1.5 - 2.2 * (rgb[..., 0] / np.maximum(rgb[..., 2], 1e-3)) / (skin[0] / skin[2]), 0, 1) * alpha); dark = cv2.GaussianBlur(dark, (0, 0), 14); q = (head.uv - [u0, v0]) / [u1 - u0, v1 - v0] * SIZE; ok = ((q > 0) & (q < SIZE - 1)).all(1); d = np.zeros(CORNERS); d[ok] = dark[q[ok, 1].astype(int), q[ok, 0].astype(int)]
    v = np.zeros(len(P)); np.maximum.at(v, head.at, d); lips = np.hypot((P[:, 0] - .002) / .1, (P[:, 1] - 5.565) / .035); v *= head.skin * ease(5.66, 5.60, P[:, 1]) * ease(.9, 1.6, lips) * ease(.02, .12, P[:, 2]); v = ease(.1, .5, v)
    for _ in range(3): a = np.zeros(len(P)); k = np.zeros(len(P)); [(np.add.at(a, head.F[:, i], v[head.F[:, j]]), np.add.at(k, head.F[:, i], 1)) for i in range(3) for j in range(3)]; v = a / np.maximum(k, 1)
    return P + (head.normals(P) + [0, -.35, 0]) * (v * thick)[:, None]


def even(img, L):
    """The studio's lamp stands on one side. What it does to the other half is not him: broad differences between the halves are shared out, features stay as they are."""
    h, wd = img.shape[:2]; w = np.linalg.norm(L[33, :2] - L[263, :2]); a = (L[33, :2] + L[263, :2]) / 2; down = L[152, :2] - a; down = down / np.linalg.norm(down); n = np.array([down[1], -down[0]]); c = 2 * n * (a @ n)
    m = np.float32([[1 - 2 * n[0] ** 2, -2 * n[0] * n[1], c[0]], [-2 * n[0] * n[1], 1 - 2 * n[1] ** 2, c[1]]]); y = np.log(np.maximum(lin(img / 255.), 2e-3)).astype("f4"); s = w * .16; y = cv2.GaussianBlur(y, (0, 0), s)
    off = cv2.warpAffine(y, m, (wd, h), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE) - y
    return (srgb(np.clip(lin(img / 255.) * np.exp(np.clip(off, -1.6, 1.6) / 2), 0, 1)) * 255).round().astype("u1")


def side_colour(img, L, crown, skin):
    """The hair over his ears, which goes grey first: None where it is as on top (or his skin shows there)."""
    w = np.linalg.norm(L[33, :2] - L[263, :2]); got = []
    for t, out in ((L[162, :2], -1), (L[389, :2], 1)):
        x0, x1 = sorted((t[0] + out * .005 * w, t[0] + out * .055 * w)); p = lin(img[int(t[1] - .25 * w):int(t[1]), int(x0):int(x1), ::-1] / 255.).reshape(-1, 3); got.append(np.median(p, 0))
    c = np.mean(got, 0); warm = lambda q: q[0] / max(q[2], 1e-3)
    return c if warm(c) < .62 * warm(crown) and c.sum() < .7 * skin.sum() else None


def hair_colour(img, L, k, thin, share=18):
    """Between his forehead and the top of his head."""
    x, y = L[10, :2]; w = np.linalg.norm(L[33, :2] - L[263, :2]); a = lin(img[max(0, int(y - .9 * w)):int(y - .12 * w), int(x - .35 * w):int(x + .35 * w), ::-1] / 255.).reshape(-1, 3); g = a @ [.2126, .7152, .0722]; back = lin(img[4:24, 4:60, ::-1] / 255.).mean((0, 1)); hair = a[np.linalg.norm(a - back, axis=1) > .03]
    if len(hair) < 50: return np.array([.02, .014, .01])
    # (what is not backdrop, without the shine; the darkest of it when his scalp shows through)
    g = hair @ [.2126, .7152, .0722]; return np.clip(np.median(hair[g <= np.percentile(g, share if thin else 60)], 0) * min(k, 1.2), .006, .4)


# what each word of cast.py's COLOURS looks like (linear): only to choose between the places his picture shows hair
WORDS = {"pale blond": (.42, .30, .16), "sandy blond": (.30, .19, .09), "red": (.19, .065, .022), "auburn": (.10, .035, .015), "light brown": (.12, .068, .034), "brown": (.06, .032, .017), "dark brown": (.022, .013, .008), "black": (.009, .008, .008), "very dark brown": (.013, .009, .007)}


def sides(img, L, k, skin):
    """The hair over his ears and at his temples, which even a bald man has. None when there is none to see."""
    pic = lin(img[..., ::-1] / 255.); h, wd = pic.shape[:2]; w = np.linalg.norm(L[33, :2] - L[263, :2]); drop = np.median(pic[int(.02 * h):int(.10 * h), int(.02 * wd):int(.10 * wd)].reshape(-1, 3), 0); got = []
    for t, out in ((L[21, :2], -1), (L[251, :2], 1)):
        x0, x1 = sorted((t[0] + out * .02 * w, t[0] + out * .16 * w)); p = pic[max(int(t[1] - .22 * w), 0):int(t[1] + .10 * w), max(int(x0), 0):int(x1)].reshape(-1, 3)
        far = lambda q: np.abs(np.log(np.maximum(p, 2e-3)) - np.log(np.maximum(q, 2e-3))).sum(1); p = p[(far(drop) > .5) & (far(skin) > .45)]; got.append(p)
    p = np.concatenate(got); return None if len(p) < 150 else np.clip(np.median(p, 0) * min(k, 1.2), .006, .4)


def old_hair(img, L, k, skin, deep=False):
    """(on top, over his ears) for a man past 40 who has hair on top: what lies above his forehead and is neither wall nor skin. Grey comes to the sides first, and is no reason to paint all of him grey. None when too little shows."""
    pic = lin(img[..., ::-1] / 255.); w = np.linalg.norm(L[33, :2] - L[263, :2]); x, y = L[10, :2]; out = wall(img, L) > 0; got = []
    for c in range(int(x - .22 * w), int(x + .22 * w), 2):  # (down from the upper edge of his head: there it can only be hair)
        rows = np.flatnonzero(~out[:int(y), c])
        if len(rows): got.append(pic[rows[0] + int(.01 * w):min(rows[0] + int(.10 * w), int(y - .08 * w)), c])
    p = np.concatenate(got) if got else np.zeros((0, 3))
    if len(p) < 200: return None
    warm = lambda q: q[0] / max(q[2], 1e-3); top = np.clip(np.median(p, 0) * min(k, 1.2), .006, .4); side = sides(img, L, k, skin)
    if deep and warm(top) > 2 and side is not None: top = side  # (a dark man's shaved crown: that was skin. Their hair reads about 1.2, 119 men at 55)
    return top, side if side is not None and (warm(side) < .8 * warm(top) or side.sum() > 1.5 * top.sum()) else None


def bare_top(img, L):
    """0 to 1: how much of his crown shows skin. Read at the upper edge of his head, not above his forehead: thin hair over a high forehead shows only there. Hair has a grain there of 3.5 times his forehead's and more, bare skin under 3.2; white hair can be as smooth but is cooler than skin, black hair is far darker (239 portraits at 55, sorted by eye)."""
    Y = [.2126, .7152, .0722]; pic = lin(img[..., ::-1] / 255.); w = np.linalg.norm(L[33, :2] - L[263, :2]); x, y = L[10, :2]; g = np.log(pic @ Y + 3e-3); fine = np.abs(g - cv2.GaussianBlur(g, (0, 0), w * .012))
    warm = np.log((pic[..., 0] + 2e-3) / (pic[..., 2] + 2e-3)); brow = (slice(int(y + .1 * w), int(y + .28 * w)), slice(int(x - .22 * w), int(x + .22 * w))); out = wall(img, L) > 0; got = []
    for c in range(int(x - .22 * w), int(x + .22 * w), 2):
        rows = np.flatnonzero(~out[:int(y), c])
        if len(rows): a = slice(rows[0] + int(.03 * w), rows[0] + int(.12 * w)); got.append((g[a, c].mean(), warm[a, c].mean(), fine[a, c].mean()))
    if len(got) < 20: return 0.
    dark, tint, hairs = np.median(got, 0); return float(ease(3.5, 3.15, hairs / fine[brow].mean()) * ease(-.02, .06, tint - np.median(warm[brow])) * (dark - np.median(g[brow]) > -2.1))


def smooth_line(y, fringe):
    """One clean curve through what was read: how high it is in the middle, how far back at the temples, a little lower on one side. Places where the reading ran off count for nothing."""
    x = LINE_X; plain = 6.035 - .05 * ease(.08, .2, np.abs(x)); ok = (y > 5.9305) & (y < 6.165)
    if not fringe: ok &= y > plain - .055
    if ok.sum() < 4: return plain
    A = np.stack([np.ones(9), (np.abs(x) / .2) ** 2, x / .2], 1); w = ok * 1.; keep = np.diag([.02, .5, 1.5]); c = np.linalg.solve((A * w[:, None]).T @ A + keep, (A * w[:, None]).T @ (y - plain)); return (plain + A @ c).clip(5.93, 6.13)


LINE_X = np.linspace(-.2, .2, 9)  # src/render3d/manHair.ts


def cut(hair):
    """Which of the game's six cuts his hair is (src/render3d/manHair.ts HAIR_KINDS), from the words he was made from."""
    has = lambda *w: any(q in hair for q in w)
    return ("shaved" if has("shaved", "bald head") else "buzz" if has("buzz", "very short", "cornrow", "bald on top") else "long" if has("shoulder", "mullet", "locs") else "curly" if has("curl", "afro", "twists")
            else "medium" if has("medium", "shaggy", "swept", "slicked") else "short")


def hairline(head, places, img, skin_at, hair, clipped=False):
    """How high his skin goes over the brow, at nine places across it (rest pose, ft): read from his picture through the places of the head's corners in it."""
    n = 240; F = head.F[head.skin[head.F[:, 0]]]; xy = lambda p: np.stack([(p[:, 0] + .24) / .48 * n, (6.22 - p[:, 1]) / .48 * n, p[:, 2]], 1); T = xy(head.P)[F]; I, B, _ = raster(T, n, n); on = I >= 0
    px = (places[F][np.maximum(I, 0)] * B[..., None]).sum(2).astype("f4"); got = cv2.remap(cv2.GaussianBlur(lin(img[..., ::-1] / 255.).astype("f4"), (0, 0), img.shape[0] / 400), px[..., 0], px[..., 1], cv2.INTER_LINEAR)
    # from his forehead's colour to his hair's: how far along is each place?
    a, b = np.log(np.maximum(skin_at, 1e-3)), np.log(np.maximum(hair, 1e-3)); d = b - a; t = ((np.log(np.maximum(got, 1e-3)) - a) @ d) / max(d @ d, 1e-3); out = []
    for x in LINE_X:
        c = int((x + .24) / .48 * n); k = slice(max(c - 5, 0), c + 6); col = np.where(on[:, k], t[:, k], np.nan); col = np.array([np.nanmedian(r) if np.isfinite(r).any() else 1. for r in col]); y = 5.88
        for j in range(int((6.22 - 5.90) / .48 * n), 0, -1):
            y = 6.22 - j * .48 / n
            if col[max(j - 4, 0):j + 1].min() > (np.interp(abs(x), [.05, .12], [.2, .45]) if clipped else .45): break  # (clipped hair lets his scalp through)
        out.append(y)
    out = np.array(out); return np.convolve(np.r_[out[0], out, out[-1]], [.2, .6, .2], "valid").clip(5.93, 6.17)


def harmonics(n):
    x, y, z = n[..., 0], n[..., 1], n[..., 2]; return np.stack([np.ones_like(x), x, y, z, x * y, y * z, x * z, x * x - y * y, 3 * z * z - 1], -1)


def wall(img, L):
    """Where the picture shows the studio wall and not him, with a margin: it was read as a grey beard at the corner of his jaw."""
    a = cv2.cvtColor(cv2.GaussianBlur(img, (0, 0), 2), cv2.COLOR_BGR2LAB); h, w = a.shape[:2]; m = np.zeros((h + 2, w + 2), "u1")
    for x in (2, w - 3):
        for y in (int(.03 * h), int(.3 * h), int(.5 * h)):
            if not m[y + 1, x + 1]: cv2.floodFill(a, m, (x, y), 0, (28, 5, 5), (22, 5, 5), 8 | cv2.FLOODFILL_MASK_ONLY | cv2.FLOODFILL_FIXED_RANGE | (1 << 8))
    r = int(.045 * np.linalg.norm(L[33, :2] - L[263, :2])); return cv2.dilate(m[1:-1, 1:-1], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))


def grain(img, L):
    """0 to 1: where hair grows. On very dark skin a hollow cheek is as dark as a beard, but smooth: hair has more than about .07 of its own brightness in fine light and dark, shade under .055."""
    e = np.linalg.norm(L[33, :2] - L[263, :2]); g = np.sqrt(lin(img[..., ::-1] / 255.) @ [.2126, .7152, .0722]); wide = lambda a, s: cv2.GaussianBlur(a, (0, 0), s * e)
    him = (wall(img, L) == 0) * 1. + 1e-4; near = lambda a: wide(a * him, .035) / wide(him, .035)  # (his outline against the wall is no hair)
    return ease(.055, .08, near(np.abs(g - wide(g, .012))) / (near(g) + .02)).astype("f4")


def chin_hair(img, L):
    """0 to 1: whether hair grows on his chin or under the corners of his mouth, by its grain."""
    g = grain(img, L); return float(max(g[int(y), int(x)] for x, y in (L[199, :2], L[149, :2] * .6 + L[61, :2] * .4, L[378, :2] * .6 + L[291, :2] * .4)))


def colour(head, P, img, back, L, tone_light, shaven, places=None, fuzzy=False, light_stubble=False):
    """His colouring on the head's unwrap: the front view taken through the bent head, the light in it worked out from the slopes and divided out."""
    u0, v0, u1, v1 = RECT; T = np.concatenate([(head.uv - [u0, v0]) / [u1 - u0, v1 - v0] * SIZE, np.zeros((CORNERS, 1))], 1).reshape(-1, 3, 3)
    T = T.copy(); T[~head.skin[head.F[:, 0]]] = -9; I, B, _ = raster(T, SIZE, SIZE); on = I >= 0; I = np.maximum(I, 0)
    N = head.normals(P); at = (P[head.F][I] * B[..., None]).sum(2); n = norm((N[head.F][I] * B[..., None]).sum(2)); px = back(at[..., :2]) if places is None else (places[head.F][I] * B[..., None]).sum(2)
    if places is None: px[..., 1] *= -1
    # a picture this much finer than the sheet is softened to it first
    pic = lin(img[..., ::-1] / 255.).astype("f4"); got = cv2.remap(cv2.GaussianBlur(pic, (0, 0), .6 * len(img) / 1024), px[..., 0].astype("f4") - .5, px[..., 1].astype("f4") - .5, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE).astype(float)
    # features and hair say nothing about the light
    mask = np.zeros(img.shape[:2], "u1"); poly = lambda ids, w: cv2.fillPoly(mask, [cv2.convexHull(L[ids, :2].astype(np.int32))], 1) is None or cv2.polylines(mask, [cv2.convexHull(L[ids, :2].astype(np.int32))], True, 1, w)
    w = int(np.linalg.norm(L[33, :2] - L[263, :2]) / 14)
    for ids in ([33, 133, 159, 145, 158, 153], [263, 362, 386, 374, 385, 380], [70, 63, 105, 66, 107, 55, 65, 52, 53, 46], [300, 293, 334, 296, 336, 285, 295, 282, 283, 276], [61, 291, 0, 17, 37, 267, 84, 314], [98, 327, 2, 1]): poly(ids, w)
    clear = cv2.remap(mask, px[..., 0].astype("f4"), px[..., 1].astype("f4"), cv2.INTER_NEAREST) == 0
    grey = got @ [.2126, .7152, .0722]; use = on & clear & (n[..., 2] > .35) & (at[..., 1] < 5.93) & (at[..., 1] > 5.44); H = harmonics(n); y = np.log(np.maximum(grey, .002)); A, b = H[use], y[use]; wgt = np.ones(len(b))
    # the light is what the brighter, bare skin agrees on: a beard is dark for its own reasons
    prior = np.diag([0, *[.03 * len(b)] * 3, *[.15 * len(b)] * 5])
    for _ in range(12):
        c = np.linalg.solve((A * wgt[:, None]).T @ A + prior, (A * wgt[:, None]).T @ b); r = b - A @ c; s = max(np.median(np.abs(r)) * 1.5, .03); wgt = np.where(r > 0, 1 / (1 + (r / (2 * s)) ** 2), 1 / (1 + (r / s) ** 2) ** 2)
    light = np.exp(H @ np.r_[0, c[1:]]); flat = got / np.clip(light, .3, 3)[..., None]
    bare = use & (np.abs(y - H @ c) < .12); skin = np.median(flat[bare], 0); k = tone_light / (skin @ [.2126, .7152, .0722]); flat, skin = flat * k, skin * k
    # what the picture really saw: not the turned-away sides, nor his neck, nor the hair at his temples (places on the head as it came)
    at0 = (head.P[head.F][I] * B[..., None]).sum(2); x0, y0, z0 = abs(at0[..., 0] - .002), at0[..., 1], at0[..., 2]; jaw = y0 - np.maximum(5.56 - z0, 5.43); low_ = ease(5.72, 5.62, y0) * fuzzy
    seen = on * ease(0, 1, (n[..., 2] - .28 + .16 * low_) / (.27 - .05 * low_)) * ease(-.004, .008, jaw) * (1 - ease(.16, .20, x0) * ease(5.82, 5.87, y0)) * ease(5.955, 5.915, y0)
    seen *= 1 - ease(5.80, 5.74, y0) * (cv2.remap(wall(img, L), px[..., 0].astype("f4"), px[..., 1].astype("f4"), cv2.INTER_NEAREST) > 0)
    # (the inside of his lips and nostrils faces away, but the line between his lips is what one sees there; not out to the corners, where it left a red fleck)
    seen = np.maximum(seen, on * ease(1.25, 1.0, np.hypot(x0 / .056, (y0 - 5.568) / .022)))
    # the rest of the studio's light: broad, slow changes of the bare skin are light, not him
    bare_ = (use & (np.abs(y - H @ c) < .45) & (seen > .5)) * 1.; wide = lambda a, s_: cv2.GaussianBlur(a, (0, 0), s_); lum = np.log(np.maximum(flat @ [.2126, .7152, .0722], 1e-3)); slow = wide(lum * bare_, 38) / np.maximum(wide(bare_, 38), 1e-3); slow = (slow + slow[:, ::-1]) / 2 * .5 + slow * .5
    flat = flat * np.exp(np.clip(np.log(skin @ [.2126, .7152, .0722]) - slow, -.8, .8) * .85 * np.clip(wide(bare_, 38) * 8, 0, 1))[..., None]
    # (a beard is mostly its own shade: with that taken out it is a smear. It keeps most of what his picture has)
    raw = got * (np.median(flat[bare] @ [.2126, .7152, .0722]) / np.median(got[bare] @ [.2126, .7152, .0722])); keep_ = low_ * (.8 - .4 * ease(.16, .06, tone_light)) * (1 - ease(1.5, 1.05, np.hypot(x0 / .1, (y0 - 5.568) / .04))); flat = flat ** (1 - keep_)[..., None] * np.maximum(raw, 1e-4) ** keep_[..., None]
    if fuzzy and tone_light < .25:  # a very dark man's beard ends where his picture's hair ends, and short hair lets the skin through
        low = ease(5.75, 5.68, y0) * (1 - ease(1.5, 1.05, np.hypot(x0 / .1, (y0 - 5.568) / .04))) * on; hair_ = cv2.remap(grain(img, L), px[..., 0].astype("f4"), px[..., 1].astype("f4"), cv2.INTER_LINEAR); S_ = skin @ [.2126, .7152, .0722]
        hair_ = cv2.GaussianBlur(hair_, (0, 0), 7); g_ = np.maximum(flat @ [.2126, .7152, .0722], 1e-4); broad = np.exp(wide(np.log(g_) * on, 7) / np.maximum(wide(on * 1., 7), 1e-3))  # (lifted as a whole, so that its hairs stay)
        k_ = np.maximum(S_ * (.72 * (1 - hair_) + .2 * hair_) / broad, 1) ** low; flat = flat * k_[..., None]; g_ = g_ * k_; own = low * (1 - 1 / k_); flat = flat + ((skin / S_ * (1 - .5 * hair_[..., None]) + np.array([1.12, 1., .82]) * .5 * hair_[..., None]) * g_[..., None] - flat) * own[..., None]
    if shaven or light_stubble:  # nothing grows on his jaw: what is dark there is the studio's shade
        low = ease(5.72, 5.62, y0) * (1 - ease(1.5, 1.05, np.hypot(x0 / .1, (y0 - 5.568) / .04))); w0 = on * (seen > .5) * low; lum = np.log(np.maximum(flat @ [.2126, .7152, .0722], 1e-3)); near = wide(lum * w0, 9) / np.maximum(wide(w0, 9), 1e-3); flat = flat * np.exp(np.clip(np.log(skin @ [.2126, .7152, .0722]) - .12 - near, 0, 1.4) * (.85 if shaven else .7) * low * np.clip(wide(w0, 9) * 3, 0, 1))[..., None]
        g_ = flat @ [.2126, .7152, .0722]; flat = flat + (skin * (g_ / (skin @ [.2126, .7152, .0722]))[..., None] - flat) * (low * (.9 if shaven else .5))[..., None]  # (deep shade has no true colour)
    # his forehead is one skin: the shade under his hair and the lamp's own spot on it are not colour (lines, which are fine, stay)
    top = ease(5.86, 5.90, y0) * on; w1 = on * (seen > .3) * (y0 > 5.85); lum = np.log(np.maximum(flat @ [.2126, .7152, .0722], 1e-3)); broad = wide(lum * w1, 11) / np.maximum(wide(w1 * 1., 11), 1e-3); flat = flat * np.exp(np.clip(np.log(skin @ [.2126, .7152, .0722]) - broad, -.6, .9) * .85 * top * np.clip(wide(w1 * 1., 11) * 3, 0, 1))[..., None]
    # beards come out redder under warm lamps than they are: hair keeps its darkness and gives up some colour
    g_ = flat @ [.2126, .7152, .0722]; dark = ease(.55, .2, g_ / (skin @ [.2126, .7152, .0722])) * ease(5.70, 5.64, y0) * (1 - ease(1.3, 1.0, np.hypot(x0 / .095, (y0 - 5.568) / .034)) * ease(.24, .42, g_ / (skin @ [.2126, .7152, .0722]))); flat = flat + (g_[..., None] * [1.12, 1., .82] - flat) * (dark * (0 if shaven else .6))[..., None]
    # (the studio's green wall shines into brows, grey hair and the shade under his chin; neither skin nor hair is greener or bluer than it is red)
    flat[..., 1] = np.minimum(flat[..., 1], .97 * flat[..., 0]); flat[..., 2] = np.minimum(flat[..., 2], .93 * flat[..., 0])
    # (skin in the studio's shade or its lamp's spot has lost its own colour: nowhere greener than his skin, hardly brighter; and what hangs over his forehead is hair, not skin)
    Y_ = np.array([.2126, .7152, .0722]); S_ = skin @ Y_
    if tone_light < .13 and skin[1] > .48 * skin[0]: was = skin; skin = np.array([skin[0], .48 * skin[0], min(skin[2], .26 * skin[0])]); skin = skin * S_ / (skin @ Y_); flat = flat * (skin / was)
    hairy_ = np.maximum(ease(5.72, 5.66, y0) * fuzzy * (1 - ease(.8, .3, cv2.remap(grain(img, L), px[..., 0].astype("f4"), px[..., 1].astype("f4"), cv2.INTER_LINEAR)) * (tone_light < .25)), (1 - ease(1.35, 1.6, np.hypot(x0 / .056, (y0 - 5.568) / .022))) * (1 - bool(shaven) * ease(.055, .07, x0))); g_ = np.maximum(flat @ Y_, 1e-4)
    brow_ = ease(.6, .4, g_ / S_) * ease(5.89, 5.86, y0) * ease(.17, .15, x0) * (1 - bool(shaven) * ease(5.70, 5.66, y0) * np.maximum(ease(.045, .06, x0), ease(5.55, 5.53, y0))); plain_ = (1 - hairy_) * (1 - brow_) * on; to = np.clip(g_, .72 * S_ * np.maximum(np.maximum(top, ease(.15, .17, x0) * ease(5.72, 5.76, y0)), 1.2 * ease(5.70, 5.66, y0) * bool(shaven)), 1.45 * S_); own = flat * (to / g_)[..., None]
    over = np.clip(own[..., 1] / np.maximum(own[..., 0], 1e-4) / (skin[1] / skin[0] * 1.08) - 1, 0, 1); hue = np.clip(over * 6, 0, 1); own = own + (skin / S_ * to[..., None] - own) * hue[..., None]; flat = flat + (own - flat) * plain_[..., None]
    flat[..., 1] = np.minimum(flat[..., 1], (.97 - .09 * ease(5.72, 5.76, y0)) * flat[..., 0])  # (brows)
    # past the edge of it his colours run on softly, with a grain like hair where it is beard
    fill, have = np.zeros_like(flat), np.zeros((SIZE, SIZE, 1)); hard = (seen > .6) * 1.
    for s_ in (5, 12, 30, 70): g = wide(hard, s_)[..., None]; f2 = wide(flat * hard[..., None], s_) / np.maximum(g, 1e-6); w_ = np.clip(g * 6, 0, 1) * (1 - have); fill += f2 * w_; have += w_
    fill = fill / np.maximum(have, 1e-6); hairy = np.clip((.62 - (fill @ [.2126, .7152, .0722]) / (skin @ [.2126, .7152, .0722])) * 2.2, 0, 1) * fuzzy; rnd = np.random.default_rng(7).normal(size=(SIZE, SIZE)); hairs = cv2.GaussianBlur(rnd, (0, 0), sigmaX=.9, sigmaY=3.5); fill = fill * np.exp(np.clip(hairs / hairs.std(), -2, 2) * .45 * hairy)[..., None]
    flat = flat * seen[..., None] + fill * (1 - seen[..., None])
    alpha = on * ease(-.035, -.004, jaw) * ease(-.02, .05, z0) * (1 - ease(.17, .21, x0) * ease(5.80, 5.86, y0)); e = np.minimum(np.arange(SIZE) + .5, SIZE - np.arange(SIZE) - .5) / SIZE; e = ease(0, .07, e); alpha *= e[None] * e[:, None] * ease(5.965, 5.925, y0)
    # (dark skin goes orange under the match's lamps and its picture grading: it gives up a little colour)
    calm = .22 * ease(.16, .05, skin[1]); flat, skin = (a + ((a @ [.2126, .7152, .0722])[..., None] - a) * calm for a in (flat, skin))
    # beyond what the picture saw, its colours run on, or the small copies would mix in black
    ok = (alpha > .02)[..., None] * 1.; fill, kk = flat * ok, ok
    for s in (3, 9, 27, 81): f2, k2 = cv2.GaussianBlur(flat * ok, (0, 0), s), cv2.GaussianBlur(ok[..., 0], (0, 0), s)[..., None]; fill = np.where(kk > 0, fill, np.where(k2 > .01, f2 / np.maximum(k2, 1e-6), 0)); kk = np.maximum(kk, k2 > .01)
    return np.where(kk > 0, fill, skin), alpha, skin, dict(light=c.round(3).tolist(), spread=float(np.std((H @ c)[use]))), k


def iris(img, L):
    out = []
    for a, b in ((33, 133), (263, 362)):
        c = (L[a, :2] + L[b, :2]) / 2; w = np.linalg.norm(L[a, :2] - L[b, :2]); yy, xx = np.mgrid[0:img.shape[0], 0:img.shape[1]]
        # his pupil is the darkest spot near the middle of the opening
        g = cv2.GaussianBlur(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).astype("f4"), (0, 0), w * .06); near = np.hypot(xx - c[0], (yy - c[1]) * 1.6) < w * .2; p = np.unravel_index(np.where(near, g, 1e9).argmin(), g.shape); d = np.hypot(xx - p[1], yy - p[0]) / w
        out.append(lin(img[(d > .1) & (d < .165) & (abs(yy - p[0]) < w * .12)][:, ::-1] / 255.))
    return np.median(np.concatenate(out), 0)


SWATCH = (0xf2cab1, 0xe9b99e, 0xdfaa8d, 0xd59b7b, 0xc68b68, 0xab7151, 0x895339, 0x633b2b)  # domain/skinTone.ts


def main():
    owner, pts, views, out, *who = [a for a in sys.argv[1:] if not a.startswith("--")]; os.makedirs(out, exist_ok=True); head = Head(owner); ids, M, m = marks(owner, head); men = {}
    for w in who:
        j = json.load(open(f"{pts}/{w}.front.points.json")); L = np.array(j["points"], float); q = L * [1, -1, -1]; to, back, k = similar(q[ids, :2], M[:, :2]); men[w] = (L, to, back, q[ids, 2] * k)
        print(w, "eyes", np.round(k * np.linalg.norm(L[33, :2] - L[263, :2]), 3), "ft apart, on the head .309")
    deep = {w: z - z.mean() for w, (_, _, _, z) in men.items()}; mean = np.array(m["depth"]) if "depth" in m else np.mean(list(deep.values()), 0)
    for w, (L, to, back, _) in men.items():
        D = np.zeros_like(M); D[:, :2] = to((L * [1, -1, -1])[ids, :2]) - M[:, :2]; man = cast.PILOT[int(w[6:]) - 1] if w.startswith("pilot-") else cast.man(int(w[4:])); D[:, 2] = deep[w] - mean + profile(ids, man["nose"]); P = field(head, M, D, m); info = {}
        if "--flat" not in sys.argv:
            img = cv2.imread(next(f"{views}/{f}" for f in sorted(os.listdir(views)) if f.startswith(w + ".") and f.endswith("front.png"))); tone = tone_for(img[..., ::-1], man["wanted_tone"]); s = lin(np.array([SWATCH[tone] >> 16, SWATCH[tone] >> 8 & 255, SWATCH[tone] & 255]) / 255.)
            fuzz, hair = man["fuzz"]["28"], man["hair"]["28"]; thick = .034 if "full" in fuzz or "playoff" in fuzz else .014 if "beard" in fuzz or "goatee" in fuzz else 0
            rgb, alpha, skin, more, k = colour(head, P, img, back, L, float(s @ [.2126, .7152, .0722]), "clean" in fuzz); P = beard(head, P, rgb, alpha, skin, thick)
            long = 0 if "shaved" in hair or "bald" in hair else .15 if "buzz" in hair else .35 if "fade" in hair or "crew" in hair else 1.15 if "medium" in hair or "curly" in hair else .7
            more |= {"hair": {"colour": hair_colour(img, L, k, "reced" in hair).round(4).tolist(), "long": long, "back": .8 if "reced" in hair else .25, "kind": cut(hair)}}; info |= more | {"tone": tone, "skin": skin.round(4).tolist(), "iris": iris(img, L).round(4).tolist()}
            cv2.imwrite(f"{out}/{w}.head.png", (np.concatenate([srgb(np.clip(rgb[..., ::-1], 0, 1)), alpha[..., None]], 2) * 255).round().astype("u1"))
        # the head's own fine normals, turned as far as the surface under them has turned
        n0, n1 = head.N, head.normals(P); info["moved"] = float(np.linalg.norm(P - head.P, axis=1).max())
        a, b = n0[head.at], n1[head.at]; v = np.cross(a, b); c = (a * b).sum(1, keepdims=True); N = norm(head.cornerN + np.cross(v, head.cornerN) + np.cross(v, np.cross(v, head.cornerN)) / (1 + c))
        move = (P - head.P)[head.at]; open(f"{out}/{w}.head.bin", "wb").write(np.concatenate([move, N - head.cornerN], 1).astype("<f2").tobytes())
        json.dump(info, open(f"{out}/{w}.head.json", "w")); print(w, info); np.save(f"{out}/{w}.P.npy", P)


if __name__ == "__main__": main()
