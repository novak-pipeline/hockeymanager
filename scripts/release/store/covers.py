"""The store covers, built in layers from the cut-out people (cover-cut.py), our own drawn graphics and our own logo (logo.py):
  python scripts/release/store/covers.py <cut-outs folder> <out folder> [picks.json]
picks.json: {"boss": "boss_32.png", ...}; without it the first try of each is used. Writes <idea>-head.png (920x430), <idea>-small.png (462x174) and sheet.jpg.
Every drawing is seeded, so the same people give the same cover."""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from logo import BONE, GOLD, HOT, INK, logo

K = 2   # drawn at twice the size


def ground(w, h, rgb):
    return Image.new("RGBA", (w, h), rgb + (255,))


def layer(im, mask, rgb, a=1.0):
    m = Image.fromarray((np.clip(mask, 0, 1) * 255 * a).astype(np.uint8))
    im.paste(Image.new("RGBA", im.size, rgb + (255,)), (0, 0), m)


def poly(w, h, pts):
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [np.round(np.array(pts) * (w, h)).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    return m.astype(np.float32) / 255


def burst(w, h, cx, cy, n, r, seed):
    """Wedges flying out of a point."""
    g = np.random.default_rng(seed)
    m = np.zeros((h, w), np.uint8)
    for i in range(n):
        t, d = 2 * np.pi * (i + g.uniform(-.3, .3)) / n, g.uniform(.25, .9) * np.pi / n
        far = 2 * w
        p = [(cx * w + r * h * np.cos(t), cy * h + r * h * np.sin(t))] + [(cx * w + far * np.cos(t + s * d), cy * h + far * np.sin(t + s * d)) for s in (-1, 1)]
        cv2.fillPoly(m, [np.round(p).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    return m.astype(np.float32) / 255


def noise(w, h, size, seed):
    g = np.random.default_rng(seed)
    return cv2.resize(g.random((max(2, int(h / size)), max(2, int(w / size)))).astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC)


def scratches(w, h, n, seed, a0=-.5, spread=.35):
    """Skate cuts: long shallow arcs, thin at the ends."""
    g = np.random.default_rng(seed)
    m = np.zeros((h, w), np.uint8)
    for _ in range(n):
        r, t0 = g.uniform(.8, 3) * w, a0 + g.normal(0, spread)
        x, y, L = g.uniform(0, w), g.uniform(0, h), g.uniform(.1, .5) * w
        s = np.linspace(-1, 1, 40)
        px, py = x + s * L / 2 * np.cos(t0), y + s * L / 2 * np.sin(t0) + (s * L / 2) ** 2 / r
        for i in range(39):
            cv2.line(m, (int(px[i]), int(py[i])), (int(px[i + 1]), int(py[i + 1])), int(110 + 145 * g.random()), max(1, int(2.6 * K * (1 - abs(s[i])) * g.uniform(.4, 1))), cv2.LINE_AA)
    return m.astype(np.float32) / 255


def spray(w, h, cx, cy, n, seed, ang=-1.2, fan=1.0):
    """Snow off a skate: many small streaks flying out of a point, a few lumps, and a haze where it is thickest."""
    g = np.random.default_rng(seed)
    m = np.zeros((h, w), np.uint8)
    for _ in range(n * 3):
        t, d = ang + g.normal(0, fan), g.gamma(2, .16) * h
        x, y, s = cx * w + d * np.cos(t), cy * h + d * np.sin(t), g.exponential(.0022) * h + .8
        L = s * g.uniform(1, 7)
        cv2.line(m, (int(x), int(y)), (int(x + L * np.cos(t)), int(y + L * np.sin(t))), int(g.uniform(120, 255)), max(1, int(s)), cv2.LINE_AA)
    m = m.astype(np.float32) / 255
    return np.clip(m + cv2.GaussianBlur(m, (0, 0), h * .02) * 1.1, 0, 1)


def tear(w, h, y, amp, seed, slope=0.0):
    """Where a torn paper edge runs: one height for every column."""
    x = np.linspace(0, 1, w)
    g = np.random.default_rng(seed)
    v = sum(np.interp(x, np.linspace(0, 1, n), g.uniform(-1, 1, n)) * a for n, a in ((5, .55), (17, .3), (70, .12), (260, .05)))
    return (y + slope * (x - .5) + v * amp) * h


def torn(im, top, seed, rgb, above):
    """Paper lying above (or below) the torn line, with its white fibre edge and a shadow on what is under it."""
    w, h = im.size
    Y = np.arange(h)[:, None]
    s = 1 if above else -1
    white = top + s * (.012 + .016 * np.abs(noise(w, 1, 14 * K, seed)[0])) * h
    paper, edge = np.clip(s * (top - Y), 0, 1), np.clip(s * (white - Y), 0, 1)
    layer(im, cv2.GaussianBlur(edge.astype(np.float32), (0, 0), 7 * K), (0, 0, 0), .65)
    layer(im, edge, (244, 238, 226))
    layer(im, paper, rgb)


def grain(im, seed, k=9):
    a = np.asarray(im.convert("RGB"), np.float32)
    n = np.random.default_rng(seed).normal(0, k, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a + n, 0, 255).astype(np.uint8)).convert("RGBA")


def grade(p, con=1.1, sat=.92, warm=1.0):
    """The people's own look: hard contrast, a little less colour, sharp."""
    a = np.asarray(p, np.float32) / 255
    c = a[..., :3]
    g = c.mean(-1, keepdims=True)
    c = g + (c - g) * sat
    c = np.clip((c - .45) * con + .47, 0, 1) * (1 + .03 * warm, 1, 1 - .05 * warm)
    q = Image.fromarray((np.clip(np.dstack([c, a[..., 3]]), 0, 1) * 255).astype(np.uint8))
    r = q.filter(ImageFilter.UnsharpMask(2, 35, 3))
    r.putalpha(q.getchannel("A"))
    return r


def halftone(p, dark, light, cell, angle=.4):
    """A figure printed in two inks."""
    a = np.asarray(p, np.float32) / 255
    L = cv2.createCLAHE(3, (8, 8)).apply((a[..., :3].mean(-1) * 255).astype(np.uint8)).astype(np.float32) / 255
    y, x = np.mgrid[:L.shape[0], :L.shape[1]].astype(np.float32)
    u, v = (x * np.cos(angle) + y * np.sin(angle)) / cell, (y * np.cos(angle) - x * np.sin(angle)) / cell
    dot = .5 + .25 * (np.cos(2 * np.pi * u) + np.cos(2 * np.pi * v))
    m = np.clip((cv2.GaussianBlur(L, (0, 0), cell / 5) * 1.15 - dot * .8) * cell * .55 + .5, 0, 1)[..., None]
    c = np.array(dark) * (1 - m) + np.array(light) * m
    return Image.fromarray(np.dstack([c, a[..., 3] * 255]).astype(np.uint8))


def box(p):
    """The figure alone, without the empty ground round it."""
    a = np.asarray(p.getchannel("A")) > 40
    x, y = np.where(a.any(0))[0], np.where(a.any(1))[0]
    return p.crop((x[0], y[0], x[-1] + 1, y[-1] + 1))


def stand(im, p, cx, top, height, edge=None, shadow=.6, flip=False):
    """Put a figure in: cx is its middle, top its head, height its size, all in parts of the picture."""
    w, h = im.size
    p = box(p)
    if flip:
        p = p.transpose(Image.FLIP_LEFT_RIGHT)
    k = height * h / p.height
    p = p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS)
    full = Image.new("RGBA", im.size)
    full.paste(p, (round(cx * w - p.width / 2), round(top * h)))
    a = np.asarray(full.getchannel("A"), np.float32) / 255
    if shadow:
        layer(im, cv2.GaussianBlur(a, (0, 0), 12 * K), (0, 0, 0), shadow)
    if edge:
        e = cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (edge[1] * 2 + 1,) * 2))
        layer(im, cv2.GaussianBlur(e, (0, 0), 1), edge[0])
    im.alpha_composite(full)


def name(im, cx, cy, width, dark=True, bar=HOT):
    w, h = im.size
    l = logo(round(width * w), dark, bar=bar)
    im.alpha_composite(l, (max(0, round(cx * w - l.width / 2)), max(0, round(cy * h - l.height / 2))))


def arrow(im, pts, rgb, thick, dash=False):
    """A tactics-board arrow along a curve through three points."""
    w, h = im.size
    a, b, c = (np.array(p) * (w, h) for p in pts)
    t = np.linspace(0, 1, 90)[:, None]
    q = (1 - t) ** 2 * a + 2 * t * (1 - t) * b + t ** 2 * c
    m = np.zeros((h, w), np.uint8)
    for i in range(84):
        if not dash or i // 6 % 2 == 0:
            cv2.line(m, tuple(int(v) for v in q[i]), tuple(int(v) for v in q[i + 1]), 255, thick, cv2.LINE_AA)
    d = (q[-1] - q[-8]) / np.linalg.norm(q[-1] - q[-8])
    n = np.array([-d[1], d[0]])
    cv2.fillPoly(m, [np.round([q[-1] + d * thick * 1.5, q[-6] + n * thick * 2.1, q[-6] - n * thick * 2.1]).astype(np.int32)], 255, lineType=cv2.LINE_AA)
    layer(im, m.astype(np.float32) / 255, rgb)


def cross(im, x, y, r, rgb, thick):
    w, h = im.size
    m = np.zeros((h, w), np.uint8)
    for s in (-1, 1):
        cv2.line(m, (int(x * w - r), int(y * h - s * r)), (int(x * w + r), int(y * h + s * r)), 255, thick, cv2.LINE_AA)
    layer(im, m.astype(np.float32) / 255, rgb)


# ---- the ideas. `s` is True for the small capsule, which gets a bigger name and a tighter face.

def boss(w, h, P, s):
    im = ground(w, h, INK)
    layer(im, poly(w, h, [(.36, 0), (1, 0), (1, 1), (.24, 1)]), HOT)
    layer(im, burst(w, h, .74, .45, 26, .1, 4) * poly(w, h, [(.36, 0), (1, 0), (1, 1), (.24, 1)]), (205, 10, 66))
    stand(im, halftone(P["roar"], (92, 0, 38), (255, 128, 176), 4 * K), .885 if not s else .955, -.1, 1.75 if not s else 1.9, shadow=0)
    layer(im, scratches(w, h, 26, 7), BONE, .28)
    stand(im, grade(P["boss"]), .665 if not s else .755, .05, 1.25 if not s else 1.7, (BONE, 3 * K))
    name(im, .262 if not s else .305, .5, .48 if not s else .57)
    return im


def roar(w, h, P, s):
    im = ground(w, h, HOT)
    layer(im, burst(w, h, .68, .4, 30, .12, 2), GOLD)
    layer(im, scratches(w, h, 40, 3), BONE, .5)
    layer(im, poly(w, h, [(0, 0), (.3, 0), (.42, 1), (0, 1)]), INK)
    layer(im, spray(w, h, .68, .75, 900, 5), BONE)
    stand(im, grade(P["roar"]), .7 if not s else .75, .02, 1.2 if not s else 1.6, (INK, 3 * K))
    low = np.clip((np.arange(h)[:, None] / h - .66) / .3, 0, 1) ** 1.5      # thickest at the foot, gone before the face
    if not s:       # at capsule size it reads as a white beard
        layer(im, sum(spray(w, h, x, 1.1, 150, 6 + i, fan=.5) for i, x in enumerate((.52, .7, .9))) * low, (255, 255, 255))
    name(im, .27 if not s else .31, .52, .5 if not s else .58, bar=GOLD)
    return im


def eyes(w, h, P, s):
    im = ground(w, h, HOT)
    layer(im, burst(w, h, .5, .3, 30, .1, 4), (205, 10, 66))
    p = P["eyes"].copy()
    glare, other = (535, 150, 675, 322), (990, 150, 1130, 322)        # a square lamp in the visor looks like tape: skin from the other side of his forehead
    m = Image.new("L", (140, 172))
    ImageDraw.Draw(m).rectangle((14, 0, 126, 160), fill=255)
    p.paste(p.crop(other).transpose(Image.FLIP_LEFT_RIGHT), glare[:2], m.filter(ImageFilter.GaussianBlur(7)))
    p = grade(p, 1.15)
    k, at = (1.0 if not s else 1.12) * w / p.width, .29 if not s else .27          # the eyes are 40% down the picture
    p = p.resize((round(p.width * k), round(p.height * k)), Image.LANCZOS)
    full = Image.new("RGBA", im.size)
    full.paste(p, (round((w - p.width) / 2), round(h * at - p.height * .405)))
    im.alpha_composite(full)
    torn(im, tear(w, h, .07 if not s else .03, .04, 3, -.05), 3, INK, True)
    torn(im, tear(w, h, .5, .05, 8, .04), 8, INK, False)
    layer(im, scratches(w, h, 18, 9, 0) * (np.arange(h)[:, None] > h * .62), HOT, .5)
    name(im, .5, .735 if not s else .725, .56 if not s else .47)
    return im


def half(w, h, P, s):
    im = ground(w, h, INK)
    x = .69
    layer(im, poly(w, h, [(x + .05, 0), (1, 0), (1, 1), (x - .05, 1)]), HOT)
    a, b = ground(w, h, INK), im.copy()
    a.alpha_composite(Image.new("RGBA", (w, h), INK + (255,)))
    layer(a, poly(w, h, [(.4, 0), (1, 0), (1, 1), (.4, 1)]), (30, 28, 36))
    tall = 1.25 if not s else 1.7
    stand(a, grade(P["suit"], sat=.45), x, -.04, tall, shadow=0)
    stand(b, grade(P["captain"]), x, -.04, tall, shadow=0)
    cut_ = poly(w, h, [(x + .05, 0), (1, 0), (1, 1), (x - .05, 1)])
    im = Image.composite(b, a, Image.fromarray((cut_ * 255).astype(np.uint8)))
    layer(im, poly(w, h, [(x + .058, 0), (x + .046, 0), (x - .056, 1), (x - .044, 1)]), BONE)
    X = np.abs(np.arange(w)[None, :] / w - x)
    layer(im, spray(w, h, x, .5, 260, 4, fan=3) * (X > .13), BONE)
    name(im, .27 if not s else .31, .5, .5 if not s else .58)
    return im


def eras(w, h, P, s):
    im = ground(w, h, INK)
    for i, c in enumerate((GOLD, (205, 10, 66), HOT)):
        x = .43 + i * .19
        layer(im, poly(w, h, [(x, -.1), (x + .175, -.1), (x + .175, .92), (x + .0875, .8), (x, .92)]), c)
    layer(im, scratches(w, h, 24, 5), BONE, .3)
    k = 1.05 if not s else 1.35
    stand(im, grade(P["era70"], sat=.55), .53, .1, k)
    stand(im, grade(P["era90"], sat=.75), .9, .1, k)
    stand(im, grade(P["era26"]), .715, .03, k * 1.1, (BONE, 3 * K))
    name(im, .235 if not s else .3, .5, .45 if not s else .56)
    return im


def call(w, h, P, s):
    im = ground(w, h, GOLD)
    layer(im, burst(w, h, .68, .42, 12, .05, 9), (255, 214, 120))
    g = np.random.default_rng(12)
    for _ in range(26):    # trade slips in the air
        x, y, t, q = g.uniform(.38, 1), g.uniform(0, 1), g.uniform(0, 3), g.uniform(.05, .11)
        d = np.array([np.cos(t) * h / w, np.sin(t)]) * q
        n = np.array([-np.sin(t) * h / w, np.cos(t)]) * q * .6
        c = np.array([x, y])
        layer(im, poly(w, h, [c - d - n, c + d - n, c + d + n, c - d + n]), BONE if g.random() < .7 else HOT)
        for r in (-.4, 0, .4):
            layer(im, poly(w, h, [c - d * .7 + n * r, c + d * .5 + n * r, c + d * .5 + n * (r + .14), c - d * .7 + n * (r + .14)]), INK, .55)
    layer(im, poly(w, h, [(0, 0), (.34, 0), (.42, 1), (0, 1)]), INK)
    stand(im, grade(P["call"]), .7 if not s else .75, .02, 1.2 if not s else 1.6, (INK, 3 * K))
    name(im, .27 if not s else .31, .5, .5 if not s else .58)
    return im


def you(w, h, P, s):
    im = ground(w, h, HOT)
    m = np.zeros((h, w), np.uint8)    # the rink we are standing on, as a drawing
    for r in (.62, .6):
        cv2.circle(m, (int(.7 * w), int(.5 * h)), int(r * h), 255, 3 * K, cv2.LINE_AA)
    cv2.line(m, (int(.7 * w), 0), (int(.7 * w), h), 255, 9 * K, cv2.LINE_AA)
    layer(im, m.astype(np.float32) / 255, INK, .55)
    for x, y in ((.5, .16), (.94, .22), (.47, .86)):
        cross(im, x, y, 13 * K, INK, 6 * K)
    arrow(im, ((.98, .95), (.9, .3), (.55, .1)), GOLD, 8 * K, True)
    layer(im, poly(w, h, [(0, 0), (.33, 0), (.4, 1), (0, 1)]), INK)
    stand(im, grade(P["you"]), .69 if not s else .75, .02, 1.2 if not s else 1.6, (BONE, 3 * K))
    name(im, .27 if not s else .31, .5, .5 if not s else .58)
    return im


IDEAS = {"boss": (boss, ("boss", "roar")), "roar": (roar, ("roar",)), "eyes": (eyes, ("eyes",)), "half": (half, ("suit", "captain")),
         "eras": (eras, ("era70", "era90", "era26")), "call": (call, ("call",)), "you": (you, ("you",))}


if __name__ == "__main__":
    src, out = sys.argv[1:3]
    picks = json.load(open(sys.argv[3], encoding="utf-8")) if len(sys.argv) > 3 else {}
    os.makedirs(out, exist_ok=True)
    rows = []
    for key, (draw, need) in IDEAS.items():
        files = {n: os.path.join(src, picks.get(n, f"{n}_31.png")) for n in need}
        if not all(map(os.path.exists, files.values())):
            print(key, "waits for", [n for n, f in files.items() if not os.path.exists(f)])
            continue
        P = {n: Image.open(f).convert("RGBA") for n, f in files.items()}
        pair = []
        for tag, w, h in (("head", 920, 430), ("small", 462, 174)):
            im = grain(draw(w * K, h * K, P, tag == "small"), 1).convert("RGB").resize((w, h), Image.LANCZOS)
            im.save(os.path.join(out, f"{key}-{tag}.png"))
            pair.append(im)
        rows.append(pair)
    S = Image.new("RGB", (1500, 20 + 450 * len(rows)), (27, 40, 56))
    for i, (a, b) in enumerate(rows):
        y = 20 + i * 450
        S.paste(a, (20, y))
        S.paste(b, (970, y))
        for x, ww, hh in ((970, 184, 69), (1174, 120, 45)):
            q = b.resize((ww, hh), Image.LANCZOS)
            S.paste(q, (x, y + 194))
            S.paste(q.convert("L").convert("RGB"), (x, y + 280))
    S.save(os.path.join(out, "sheet.jpg"), quality=93)
    print(len(rows), "covers")
