"""One man's 3D head from his own portraits (docs/FACES-AND-CRESTS.md): Google GNM's shape differences, carried onto the skater's head.

    python scripts/faces/shape.py <owner folder> <gnm folder> <pictures> <points> <out> <who>...

<pictures>: <who>.a28.front.png and <who>.a28.side.png, his prime, and <who>.a20.front.png and so on for his other ages (optional).
<points>: landmarks.py's <picture>.points.json for every front, read_gnm.py's <picture>.gnm.json for all of them.
Writes <who>.a28.head.bin (the shape, the same at every age), and <who>.a<age>.head.png and .json (his colouring), for pack.py.

GNM (Apache License 2.0; the notice is in scripts/release/notices.mjs) only ever sees our invented men. The skater's head is bent
here by our own arithmetic and goes into no model. What is written is measured on it: git-ignored folders only, shipped sealed.
"""
import json
import os
import sys

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # (beside other work on the PC its threads wait for each other: ten times slower)
import cv2  # noqa: E402
import numpy as np  # noqa: E402

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import cast  # noqa: E402
from fit import SWATCH, Head, beard, bend, colour, cut, ease, even, hair_colour, hairline, iris, lin, marks, norm, side_colour, srgb  # noqa: E402
from tone import tone_for  # noqa: E402

LENS = 2.4  # the studio's lens, in picture heights


class Gnm:
    def __init__(self, folder):
        z = np.load(f"{folder}/models/gnm_head.npz")
        self.T, self.who, tongue = z["template_vertex_positions"].astype(float), z["vertex_identity_basis"].astype(float), ["tongue" in str(n) for n in z["expression_names"]]
        self.face = z["expression_basis"].astype(float)[~np.array(tongue)]; self.tri = z["triangles"]
        group = {str(n): z["vertex_groups"][i] > .5 for i, n in enumerate(z["vertex_group_names"])}; self.skin = np.where(group["skin_exterior"] & ~group["eye_sockets"] & ~group["mouth_sock"])[0]

    def normals(self, P):
        n = np.zeros_like(P); f = P[self.tri]; k = np.cross(f[:, 1] - f[:, 0], f[:, 2] - f[:, 0])
        for i in range(3): np.add.at(n, self.tri[:, i], k)
        return norm(n)


def turn(v):
    a = np.linalg.norm(v)
    if a < 1e-9: return np.eye(3)
    k = v / a; K = np.array([[0, -k[2], k[1]], [k[2], 0, -k[0]], [-k[1], k[0], 0]]); return np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K


def solve(gnm, views, start, doubt=2., held=1.5):
    """GNM's identity, and an expression, turn and place for each view, that put its points where they were read (damped least squares, robust)."""
    n, ni, ne = len(views), len(gnm.who), len(gnm.face); idx = np.array(views[0]["index"]); ok = gnm.T[idx, 1] > .17; idx = idx[ok]
    X0, bi, be = gnm.T[idx], gnm.who[:, idx], gnm.face[:, idx]; who = np.zeros(ni); ex = [np.zeros(ne) for _ in views]; R = [turn(np.array([0, a, 0.])) for a in start]; t = []
    for v in views:
        p = np.array(v["points"])[ok]; w, h = v["size"]; s = np.ptp(p[:, 1]) / np.ptp(X0[:, 1]); c, m = X0.mean(0), p.mean(0); t.append(np.array([(m[0] - w / 2) / s - c[0], -(m[1] - h / 2) / s - c[1], -LENS * h / s - c[2]]))
    for it in range(25):
        size = ni + n * (ne + 6); A, b, err, own = np.zeros((size, size)), np.zeros(size), [], np.arange(ni)
        for q, v in enumerate(views):
            p = np.array(v["points"])[ok]; w, h = v["size"]; f = LENS * h; sig = np.sqrt(np.array(v["var"])[ok]) * doubt + .5
            x = X0 + np.tensordot(who, bi, 1) + (np.tensordot(ex[q], be, 1) if it > 3 else 0); y = x @ R[q].T; c = y + t[q]; Z = -c[:, 2]
            r = p - np.stack([w / 2 + f * c[:, 0] / Z, h / 2 - f * c[:, 1] / Z], 1); e = np.linalg.norm(r, axis=1); err.append(np.median(e)); W = np.sqrt(1 / (1 + (e / (6 * sig)) ** 2)) / sig
            J = np.zeros((len(p), 2, 3)); J[:, 0, 0] = f / Z; J[:, 0, 2] = f * c[:, 0] / Z ** 2; J[:, 1, 1] = -f / Z; J[:, 1, 2] = -f * c[:, 1] / Z ** 2
            M = np.concatenate([np.einsum("kni,ji->knj", bi, R[q]), np.einsum("kni,ji->knj", be, R[q]) if it > 3 else np.zeros_like(be), np.stack([np.cross(a, y) for a in np.eye(3)]), np.broadcast_to(np.eye(3)[:, None], (3, len(p), 3))])
            D = np.einsum("nij,knj->nik", J, M) * W[:, None, None]; D = D.reshape(-1, D.shape[2]); g = (r * W[:, None]).ravel(); o = ni + q * (ne + 6); cols = np.r_[own, np.arange(o, o + ne + 6)]; A[np.ix_(cols, cols)] += D.T @ D; b[cols] += D.T @ g
        A[own, own] += 4; b[own] -= 4 * who
        for q in range(n): o = ni + q * (ne + 6); a = np.arange(o, o + ne); A[a, a] += held ** 2 * 4; b[a] -= held ** 2 * 4 * ex[q]; a = np.arange(o + ne, o + ne + 6); A[a, a] += 1e-9
        s = np.linalg.solve(A, b); who += s[:ni]
        for q in range(n): o = ni + q * (ne + 6); ex[q] = ex[q] + s[o:o + ne]; k = s[o + ne:o + ne + 6]; R[q] = turn(k[:3]) @ R[q]; t[q] = t[q] + k[3:]
        if it > 7 and np.abs(s).max() < 1e-3: break
    own = np.tensordot(who, gnm.who, 1).astype("f4"); posed = ((gnm.T + np.tensordot(who, gnm.who, 1) + np.tensordot(ex[0], gnm.face, 1)) @ R[0].T + t[0]).astype("f4").astype(float)
    return own.astype(float), posed, err


def nearest(P, q, k):
    d, i = [], []
    for a in range(0, len(q), 500):
        e = ((q[a:a + 500, None] - P[None]) ** 2).sum(2); j = np.argpartition(e, k - 1, axis=1)[:, :k]; e = np.take_along_axis(e, j, 1); o = e.argsort(1); d.append(np.sqrt(np.take_along_axis(e, o, 1))); i.append(np.take_along_axis(j, o, 1))
    return np.concatenate(d), np.concatenate(i)


def shared(P, q, k, near):
    """Of the points q: the k of P round each, and how much each counts."""
    d, i = nearest(P, q, k); w = 1 / (d + near) ** 2; return i, w / w.sum(1, keepdims=True)


class Laid:
    """GNM's mean head laid on the skater's: turned and sized by the hand-set marks, pulled to them, then to the surface in a few steps."""
    def __init__(self, gnm, head, ids, M):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gnm_marks.json")) as f: table = json.load(f)
        at = np.array([table[str(i)] for i in ids]); A = gnm.T[at]; ca, cm = A.mean(0), M.mean(0); u, s, v = np.linalg.svd((A - ca).T @ (M - cm)); r = (u @ v).T; k = s.sum() / ((A - ca) ** 2).sum(); self.lay = lambda p: (p - ca) @ r.T * k + cm
        self.gnm, self.head, self.skin = gnm, head, np.where(head.skin)[0]; F, none = gnm.skin, np.zeros((0, 3)); G = self.lay(gnm.T); G = G + bend(head, G[at], M - G[at], none, .004)(G); up = self.skin[head.P[self.skin, 1] > 5.33]
        for _ in range(4):
            n = gnm.normals(G)[F]; d, j = nearest(G[F], head.P[up], 1); d, j = d[:, 0], j[:, 0]; good = ((n[j] * head.N[up]).sum(1) > .6) & (d < .12); h = up[good][::3]; src = G[F][j[good][::3]]; off = ((head.P[h] - src) * head.N[h]).sum(1, keepdims=True) * head.N[h]
            G = G + bend(head, np.concatenate([src, G[at]]), np.concatenate([off, M - G[at]]), none, .05)(G)
        self.G, self.missed = G, float(np.median(np.abs(off))); self.six = shared(G[F], head.P, 6, .004); self.four = shared(G[F], head.P, 4, .003); self.marks = shared(head.P[self.skin], M, 3, .002); self.M, self.ids = M, ids
        dd = np.linalg.norm(head.P[:, None] - M[None], axis=2); self.pull = np.exp(-(dd / .07) ** 2) @ np.linalg.inv(np.exp(-(np.linalg.norm(M[:, None] - M[None], axis=2) / .07) ** 2) + np.eye(len(M)) * .15)

    def shape(self, own):
        """His neutral shape as it is; where his whole head sits and how big it is are not taken over."""
        head, G, F = self.head, self.G, self.gnm.skin; Y = self.lay(self.gnm.T + own); core = F[(G[F, 1] > 5.4) & (G[F, 1] < 6.05) & (G[F, 2] > 0)]; a, b = Y[core], G[core]; ka, kb = a.mean(0), b.mean(0); u, s, v = np.linalg.svd((a - ka).T @ (b - kb))
        Y = (Y - ka) @ (u @ v) * (s.sum() / ((a - ka) ** 2).sum()) + kb; j, w = self.six; move = ((Y - G)[F][j] * w[..., None]).sum(1)
        # his ears do not match point for point: there the head moves as one piece, smoothly from the cheek
        y = head.P[:, 1]; ear = ease(.20, .245, np.abs(head.P[:, 0] - .002)) * ease(5.55, 5.62, y) * ease(6.0, 5.93, y) * head.skin; E = np.concatenate([head.F[:, [0, 1]], head.F[:, [1, 2]], head.F[:, [2, 0]]]); E = np.concatenate([E, E[:, ::-1]]); deg = np.maximum(np.bincount(E[:, 0], minlength=len(y)), 1)[:, None]
        for i in range(160):
            a = np.zeros_like(move); np.add.at(a, E[:, 0], move[E[:, 1]]); k = (ear if i >= 2 else np.maximum(ear, .4))[:, None]; move = move * (1 - k * .9) + a / deg * k * .9
        P = head.P + move * (ease(5.30, 5.45, y) * head.skin)[:, None]
        for ball in head.balls: P[ball] = head.P[ball] + move[self.skin[np.argsort(np.linalg.norm(head.P[self.skin] - head.P[ball].mean(0), axis=1))[:60]]].mean(0) * [1, 1, .8]
        for ball in head.balls:  # (the lids keep their distance to the eye)
            c = head.P[ball].mean(0); go = P[ball[0]] - head.P[ball[0]]; near = np.where(head.skin & (np.linalg.norm(head.P - c, axis=1) < .085))[0]; a, b = head.P[near] - c, P[near] - (c + go); la, lb = np.linalg.norm(a, axis=1), np.linalg.norm(b, axis=1); P[near] = c + go + b * (1 + (la / lb - 1) * ease(.085, .06, la))[:, None]
        return P

    def places(self, posed, size, L):
        """Where each place of the head is in his picture: through GNM as it was fitted to it, then exactly at the marks."""
        w, h = size; f = LENS * h; uv = np.stack([w / 2 + f * posed[:, 0] / -posed[:, 2], h / 2 - f * posed[:, 1] / -posed[:, 2]], 1)[self.gnm.skin]; j, k = self.four; at = (uv[j] * k[..., None]).sum(1); j, k = self.marks
        return at + self.pull @ (L[self.ids, :2] - (at[self.skin][j] * k[..., None]).sum(1))


def paint(head, P, man, age, img, L, places):
    tone = tone_for(img[..., ::-1], man["wanted_tone"]); seen, img = img, even(img, L); s = lin(np.array([SWATCH[tone] >> 16, SWATCH[tone] >> 8 & 255, SWATCH[tone] & 255]) / 255.); fuzz, hair = man["fuzz"][str(age)], man["hair"][str(age)] if str(age) in man["hair"] else cast.hair_late(man, age)
    rgb, alpha, skin, more, k = colour(head, P, img, None, L, float(s @ [.2126, .7152, .0722]), "clean" in fuzz, places, "clean" not in fuzz and "light" not in fuzz); P = beard(head, P, rgb, alpha, skin, .034 if "full" in fuzz or "playoff" in fuzz else .024 if "boxed" in fuzz else .014 if "beard" in fuzz or "heavy" in fuzz or "goatee" in fuzz else 0)
    q, w = L[10, :2], np.linalg.norm(L[33, :2] - L[263, :2]); brow = np.median(lin(img[int(q[1] + .12 * w):int(q[1] + .3 * w), int(q[0] - .2 * w):int(q[0] + .2 * w), ::-1] / 255.).reshape(-1, 3), 0); thin = "reced" in hair
    long = 0 if "shaved" in hair or "bald" in hair else .15 if "buzz" in hair else .35 if "fade" in hair or "crew" in hair else 1.15 if "medium" in hair or "curly" in hair else .7
    look = {"colour": hair_colour(seen, L, k, thin or cut(hair) == "buzz", 18 if thin else 40).round(4).tolist(), "long": long, "back": .8 if thin else .25, "kind": cut(hair), "line": hairline(head, places, img, brow, hair_colour(img, L, 1., thin), cut(hair) == "buzz").round(3).tolist()}
    # (light taken out of a deep shade leaves it orange: round his eyes and nose no place is much warmer than his skin)
    warm = rgb[..., 0] / np.maximum(rgb[..., 2], 1e-3) / (skin[0] / skin[2]); over = np.clip(1 - 1.15 / np.maximum(warm, 1e-3), 0, 1) * ease(250, 215, np.arange(len(rgb)) * 512 / len(rgb))[:, None]; g = rgb @ [.2126, .7152, .0722]; rgb = rgb + (g[..., None] * skin / (skin @ [.2126, .7152, .0722]) - rgb) * over[..., None] ** .5
    if age > 45:  # the lines of his years: the sheet is half as fine as his picture, and lamps wash them out
        y = np.log(np.maximum(rgb @ [.2126, .7152, .0722], 1e-3)); fine = cv2.GaussianBlur(y, (0, 0), .8) - cv2.GaussianBlur(y, (0, 0), 6); rgb = rgb * np.exp(np.clip(fine, -.5, .15) * .9 * cv2.GaussianBlur((alpha > .9) * 1., (0, 0), 6))[..., None]
    side = side_colour(seen, L, np.array(look["colour"]), brow)
    if side is not None and look["long"]: look["side"] = side.round(4).tolist()
    return P, np.concatenate([srgb(np.clip(rgb[..., ::-1], 0, 1)), alpha[..., None]], 2), more | {"hair": look, "tone": tone, "skin": skin.round(4).tolist(), "iris": iris(img, L).round(4).tolist()}


def main():
    owner, folder, pics, pts, out, *who = sys.argv[1:]; os.makedirs(out, exist_ok=True); head = Head(owner); ids, M, _ = marks(owner, head); gnm = Gnm(folder); laid = Laid(gnm, head, ids, M); print("GNM's head laid on ours, to", round(laid.missed, 4), "ft")
    read = lambda f, kind: json.load(open(f"{pts}/{f}.{kind}.json"))
    for w in who:
        if not all(os.path.exists(f"{pts}/{w}.a28.{v}.gnm.json") for v in ("front", "side")): print(w, "has no front and side view: left out"); continue
        man = cast.PILOT[int(w[6:]) - 1] if w.startswith("pilot-") else cast.man(int(w[4:])); front, side = read(f"{w}.a28.front", "gnm"), read(f"{w}.a28.side", "gnm")
        own, posed, err = min((solve(gnm, [front, side], [0, -1.4 * s]) for s in (1, -1)), key=lambda r: sum(r[2])); P0 = laid.shape(own)
        for age in cast.STAGES:
            f = f"{w}.a{age}.front"
            if not os.path.exists(f"{pts}/{f}.points.json"): continue
            view = front if age == 28 else read(f, "gnm"); seen = posed if age == 28 else solve(gnm, [view], [0])[1]; img = cv2.imread(f"{pics}/{f}.png"); L = np.array(read(f, "points")["points"], float)
            P, sheet, info = paint(head, P0, man, age, img, L, laid.places(seen, view["size"], L)); base = f"{out}/{w}.a{age}.head"; cv2.imwrite(base + ".png", (sheet * 255).round().astype("u1"))
            with open(base + ".json", "w") as o: json.dump(info, o)
            if age == 28:  # the head's own fine normals, turned as far as the surface under them has turned
                a, b = head.N[head.at], head.normals(P)[head.at]; v = np.cross(a, b); c = (a * b).sum(1, keepdims=True); N = norm(head.cornerN + np.cross(v, head.cornerN) + np.cross(v, np.cross(v, head.cornerN)) / (1 + c)); np.concatenate([(P - head.P)[head.at], N - head.cornerN], 1).astype("<f2").tofile(base + ".bin")
            print(w, age, info["hair"]["kind"], "read to", np.round(err, 1), "px", flush=True)


if __name__ == "__main__": main()
