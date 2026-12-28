"""One lit scene for a store cover: a figure (cover-cut.py) set in a drawn arena, everything under the same lamps, and the name as a solid thing in that light.
  python scripts/release/store/scene.py <cut-outs folder> <out folder>          the test: three makes of the name, two gradings
  python scripts/release/store/scene.py --scenes <layout.json> <pictures folder> <out folder> [steel|ice|forged]
layout.json: [{"name", "pic": file, "head": {"at": [cx, cy, width], "name": [x, y, width], "dark": 0-1}, "small": {the same}}]: `at` is the piece of the picture that is
used (its middle and width, in parts of the picture), `name` is where the letters stand, `dark` how far the light falls off behind them. For the whole idea: `rub` = [[x, y, w, h]] small
marks to paint out, `steel` = [[x, y, x1, y1]] places where orange trim turns ice white (both in the picture's own pixels).
Writes <name>-head.png (920x430), -small.png (462x174) and sheet.jpg (with 184 and 120 px, in colour and grey).
All light is worked out in linear light at twice the size. Seeded: the same figure gives the same picture. The colours are the game's own: night blue, ice, amber."""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

from logo import dynasty, word

NIGHT, ICE, AMBER = (.0032, .0065, .0145), (.80, .90, 1.0), (1.0, .46, .085)     # linear light
K = 2


def blur(a, s):
    return cv2.GaussianBlur(a, (0, 0), s) if s > .3 else a


def lin(a):
    return np.power(np.clip(a, 0, 1), 2.2).astype(np.float32)


def fbm(w, h, size, seed, n=5):
    """Drifting haze, 0 to 1."""
    r, out, tot = np.random.default_rng(seed), np.zeros((h, w), np.float32), 0
    for i in range(n):
        s = size / 2 ** i
        g = r.random((max(2, int(h / s) + 2), max(2, int(w / s * .6) + 2)), np.float32)
        out += cv2.resize(g, (w, h), interpolation=cv2.INTER_CUBIC) * .5 ** i
        tot += .5 ** i
    return np.clip((out / tot - .25) / .5, 0, 1)


def col(m, c):
    return m[..., None] * np.float32(c)


def dots(w, h, pts):
    """Soft discs: (x, y, radius, brightness)."""
    m = np.zeros((h, w), np.float32)
    for x, y, r, b in pts:
        t = np.zeros((int(2 * r) + 5,) * 2, np.float32)
        c = len(t) // 2
        cv2.circle(t, (c, c), max(1, int(r)), float(b), -1, cv2.LINE_AA) if r >= 1.5 else t.__setitem__((c, c), b)
        x0, y0 = int(x) - c, int(y) - c
        a, d, e, f = max(0, x0), max(0, y0), min(w, x0 + len(t)), min(h, y0 + len(t))
        if e > a and f > d:
            m[d:f, a:e] = np.maximum(m[d:f, a:e], t[d - y0:f - y0, a - x0:e - x0])
    return m


def lamps(w, h, cx):
    """Banks of arena lamps on two trusses that run away from us toward the middle: [(x, y, size, amber)]."""
    out = []
    for side in (-1, 1):
        for i in range(7):
            z = 1 + i * .62
            out.append((cx * w + side * w * .60 / z, h * (.36 - .47 / z), h * .042 / z ** .8, side < 0))
    return out


def arena(w, h, cx, warm, seed=4):
    """Dark stands out of focus, lamp banks, their beams in the haze."""
    r = np.random.default_rng(seed)
    Y, X = np.mgrid[:h, :w].astype(np.float32)
    y, x = Y / h, X / w
    im = np.ones((h, w, 3), np.float32) * np.float32(NIGHT)
    # the crowd: rows of heads that shrink with distance, dim, a few phones lit
    pts, cold, phones = [], [], []
    for row in range(30):
        t = row / 29
        yy, size = h * (.80 - .52 * t), h * (.017 - .009 * t)
        for xx in np.arange(-size, w + size, size * 2.15):
            bend = h * .13 * ((xx / w - cx) * 1.3) ** 2
            (pts if r.random() < .5 else cold).append((xx + r.normal(0, size * .3), yy - bend + r.normal(0, size * .25), size, r.random() ** 2 * (.35 + .65 * t)))
        for _ in range(3):
            phones.append((r.random() * w, yy - r.random() * h * .03, h * .0045, 1))
    near = blur(dots(w, h, pts), h * .0032), blur(dots(w, h, cold), h * .0032)
    im += col(near[0], np.float32(AMBER) * .15 * warm + np.float32(ICE) * .03) + col(near[1], np.float32(ICE) * (.05, .10, .21)) + col(blur(dots(w, h, phones), 2 * K), np.float32(ICE) * .5)
    # two dark aisles and the rail, so it reads as a building
    rail = np.exp(-((y - .47 + .13 * ((x - cx) * 1.3) ** 2) / .006) ** 2)
    im = im * (1 - .7 * rail[..., None]) + col(blur(rail.astype(np.float32), 2), np.float32(ICE) * .012)
    haze = fbm(w, h, h * .55, seed)
    glow, core, beam = np.zeros_like(im), np.zeros_like(im), np.zeros_like(im)
    for lx, ly, s, amber in lamps(w, h, cx):
        c = np.float32(AMBER) * 1.15 * warm + np.float32(ICE) * .10 if amber else np.float32(ICE)
        bank = [(lx + (i - 1.5) * s * .95, ly + (j - .5) * s * .95, s * .36, 1) for i in range(4) for j in range(2)]
        d = blur(dots(w, h, bank), s * .07)
        core += col(d, (c * .5 + .5) * 7)
        glow += col(np.exp(-np.hypot(X - lx, Y - ly) / (s * 1.7)), c * .45) + col(np.exp(-np.hypot(X - lx, Y - ly) / (h * .16)), c * .018)
        # the beam opens down toward the ice at the middle
        ax, ay = cx * w + (lx - cx * w) * .15 - lx, h * 1.05 - ly
        L = np.hypot(ax, ay)
        along, off = ((X - lx) * ax + (Y - ly) * ay) / L, ((X - lx) * ay - (Y - ly) * ax) / L
        width = s * .9 + np.maximum(along, 0) * .11
        beam += col(np.exp(-(off / width) ** 2) * (along > -s) * np.exp(-np.maximum(along, 0) / (h * .60)), c * .030)
    im += glow + beam * (.15 + 1.5 * haze[..., None] ** 1.5)
    im += col(haze * np.exp(-((y - .72) / .33) ** 2), np.float32(ICE) * (.010, .017, .032) + np.float32(AMBER) * .006 * warm)
    return im + core


def card(w, h, make="forged", g="cold"):
    """The name alone in the dark arena: the trailer's title card."""
    warm = GRADES[g]["warm"]
    im = arena(w, h, .5, warm) + spray(w, h, 5, .5, 1.22) * .5
    return finish(name(im, make, .17, .34, .66, warm), GRADES[g])


def cutout(path):
    a = np.asarray(Image.open(path).convert("RGBA"), np.float32) / 255
    m = a[..., 3] > .15
    xs, ys = np.where(m.any(0))[0], np.where(m.any(1))[0]
    a = a[ys[0]:ys[-1] + 1, xs[0]:xs[-1] + 1].copy()
    # the raspberry of the first round's sweater becomes cold steel
    hsv = cv2.cvtColor(a[..., :3], cv2.COLOR_RGB2HSV)
    pink = blur((((hsv[..., 0] > 300) | (hsv[..., 0] < 14)) & (hsv[..., 1] > .55) & (np.mgrid[:a.shape[0], :a.shape[1]][0] > a.shape[0] * .66)).astype(np.float32), 1.5)[..., None]
    a[..., :3] = a[..., :3] * (1 - pink) + (hsv[..., 2:3] * np.float32((.40, .52, .66))) * pink
    return a


def place(a, w, h, cx, top, height, flip=False):
    """The figure on the whole frame."""
    if flip:
        a = a[:, ::-1]
    k = height * h / a.shape[0]
    M = np.float32([[k, 0, cx * w - a.shape[1] * k / 2], [0, k, top * h]])
    p = a.copy()
    p[..., :3] *= p[..., 3:]
    f = cv2.warpAffine(blur(p, .45 / k) if k < 1 else p, M, (w, h), flags=cv2.INTER_CUBIC)
    al = np.clip(f[..., 3:], 0, 1)
    return np.clip(f[..., :3] / np.maximum(al, .004), 0, 1), al[..., 0]


def shape(c, al, size):
    """A guess at the body's form, good enough to light: swollen from its outline, with the folds from its own shading."""
    d = cv2.distanceTransform((al > .5).astype(np.uint8), cv2.DIST_L2, 5)
    body = np.sqrt(np.clip(d / size, 0, 1) * (2 - np.clip(d / size, 0, 1))) * size
    fold = blur(c.mean(-1), 1.2 * K) * size * .55
    z = blur(body.astype(np.float32), 3 * K) + fold
    gx, gy = cv2.Sobel(z, cv2.CV_32F, 1, 0, scale=1 / 8), cv2.Sobel(z, cv2.CV_32F, 0, 1, scale=1 / 8)
    n = np.dstack([-gx, -gy, np.ones_like(gx)])
    return n / np.linalg.norm(n, axis=-1, keepdims=True), d


def light(c, al, bg, warm, face, h):
    """The studio picture under the arena's lamps: front light down, amber behind his right shoulder, ice white behind his left, and the room wrapped round his edges."""
    n, d = shape(c, al, h * .10)
    Y, X = np.mgrid[:h, :c.shape[1]].astype(np.float32)
    base = lin(c)
    g = base.mean(-1, keepdims=True)
    base = g + (base - g) * .80
    fx, fy, fr = face
    key = np.exp(-(((X - fx) / (fr * 1.15)) ** 2 + ((Y - fy) / (fr * 1.35)) ** 2) ** 1.4)
    amb = np.float32((.30, .38, .52))
    out = base * (amb * .62 + key[..., None] * np.float32((1.02, .98, .95)) * .95)
    out *= np.clip(1.12 - (Y / h)[..., None] * .55, .3, 1)
    edge = np.exp(-d / (h * .016)) * (al > .02)
    wide = np.exp(-d / (h * .055))
    alb = .10 + base * .9
    for lx, ly, lc, p in ((-.86, -.42, np.float32(AMBER) * warm * 1.25 + np.float32(ICE) * .08, 2.6), (.84, -.46, np.float32(ICE), 2.4), (0, -1, np.float32(ICE) * .55, 2.0)):
        f = np.clip(n[..., 0] * lx + n[..., 1] * ly, 0, 1)
        out += col(f ** 1.5 * edge * p, lc) * (alb * .75 + .25) + col(f ** 2 * wide * p * .34, lc) * alb
    wrap = blur(bg, h * .035)
    return out + wrap * (np.exp(-d / (h * .012)) * .55)[..., None]


def over(im, c, al):
    return im * (1 - al[..., None]) + c * al[..., None]


def spray(w, h, seed, cx, cy=1.12):
    """Ice thrown up at the lens from below him: grains drawn out along their flight, powder low down, a few big soft ones near us. Cold on the right, amber on the left."""
    r = np.random.default_rng(seed)
    m = np.zeros((h, w), np.float32)
    for n, size, soft, power, far in ((1500, .0010, .5, 2.4, .62), (420, .0022, 1.1, 1.5, .70), (60, .0065, 4, .30, .85), (14, .014, 9, .10, .9)):
        t = np.zeros((h, w), np.float32)
        for _ in range(n):
            a, u = r.normal(-np.pi / 2, .85), r.random() ** 1.6
            x, y = cx * w + np.cos(a) * h * (.12 + far * 1.5 * u), cy * h + np.sin(a) * h * (.10 + far * u)
            L, th = h * size * r.uniform(2, 11), max(1, round(h * size * r.uniform(.6, 1.6)))
            cv2.line(t, (round(x), round(y)), (round(x + np.cos(a) * L), round(y + np.sin(a) * L)), float(r.random() ** 1.6 * power), th, cv2.LINE_AA)
        m += blur(t, soft * K * h / 860)
    Y, X = np.mgrid[:h, :w].astype(np.float32)
    puff = fbm(w, h, h * .34, seed + 1, 6) ** 2 * np.clip((Y / h - .66) / .34, 0, 1) ** 1.5 * np.exp(-((X / w - cx) / .30) ** 2)
    m += puff * .42
    t = np.clip((X / w - cx) / .30 + .5, 0, 1)[..., None]
    return m[..., None] * (np.float32(AMBER) * .9 * (1 - t) + np.float32(ICE) * t + .06)


def name(im, make, x, y, width, warm):
    """The name as a solid thing in the scene: `steel` brushed and bevelled, `ice` cut from a block the lamps shine through, `forged` ice-white with amber on its lit edges."""
    h, w = im.shape[:2]
    W = round(width * w)
    big = dynasty(W, .2)
    sw = round(W * .965)
    small = word("HOCKEY MANAGER", 1000, 26, 46)
    small = cv2.resize(small, (sw, round(W * .092)), interpolation=cv2.INTER_AREA)
    H = big.shape[0] + round(W * .035) + small.shape[0]
    x0, y0 = round(x * w), min(round(y * h), h - H - round(h * .035))
    m = np.zeros((h, w), np.float32)
    m[y0:y0 + big.shape[0], x0:x0 + W] = big
    y1 = y0 + H - small.shape[0]
    m[y1:y0 + H, x0 + (W - sw) // 2:x0 + (W - sw) // 2 + sw] = small
    d = cv2.distanceTransform((m > .5).astype(np.uint8), cv2.DIST_L2, 5)
    bev = W * (.0085 if make != "ice" else .013)
    z = blur(np.minimum(d, bev).astype(np.float32), .8)
    nx, ny = -cv2.Sobel(z, cv2.CV_32F, 1, 0, scale=1 / 8), -cv2.Sobel(z, cv2.CV_32F, 0, 1, scale=1 / 8)
    Y = np.clip((np.mgrid[:h, :w][0].astype(np.float32) - y0) / H, 0, 1)
    X = np.clip((np.mgrid[:h, :w][1].astype(np.float32) - x0) / W, 0, 1)
    top, left, right, low = np.clip(-ny, 0, 1), np.clip(-nx, 0, 1), np.clip(nx, 0, 1), np.clip(ny, 0, 1)
    r = np.random.default_rng(2)
    brush = blur(cv2.resize(r.random((h, w // 40), np.float32), (w, h), interpolation=cv2.INTER_LINEAR), .7) - .5
    amber, ice = np.float32(AMBER) * warm, np.float32(ICE)
    if make == "steel":
        # what brushed steel sees: dark hall, a band of lamps, dark ice
        band = .20 + .62 * np.exp(-((Y - .30 - .06 * X) / .17) ** 2) + .30 * np.exp(-((Y - .92) / .10) ** 2) + .16 * brush
        face = col(np.clip(band, .05, 1), ice * (.78, .88, 1))
        face += col(top * 1.5, ice) + col(right * .8, ice) + col(left * 1.3, amber) - col(low * .16, (1, 1, 1))
    elif make == "ice":
        # the room bent through it, white where it is thin, cracks and frost inside
        k = W * .035
        gy, gx = np.mgrid[:h, :w].astype(np.float32)
        fog = fbm(w, h, W * .10, 9, 6)
        seen = cv2.remap(blur(im, 3 * K), gx + nx * k + (fog - .5) * k, gy + ny * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        crack = np.clip(1 - np.abs(fbm(w, h, W * .16, 12, 5) - .5) * 26, 0, 1)
        face = seen * 1.1 + col(.33 + .30 * fog + .28 * crack + .22 * (1 - Y), ice * (.62, .84, 1.0)) + col(top * 1.6 + right * .9, ice) + col(left * 1.1, amber * .9 + ice * .2) + col(low * .30, ice * (.2, .5, 1))
    else:
        worn = fbm(w, h, W * .05, 21, 5)
        face = col(.98 - .20 * Y + .10 * (worn - .5), ice * (1, .99, .97)) + col(left * 1.0 + low * .55, amber) - col(low * .35 + left * .15, ice) + col(top * .5, ice)
    # a body behind the face, a dark ground under it, and the lamps' glow round it
    side = np.zeros_like(m)
    for i in range(1, round(W * .010) + 1):
        side = np.maximum(side, np.roll(m, (i, round(-i * .35)), (0, 1)))
    im = im * (1 - .62 * np.clip(blur(m, W * .035) * 1.5, 0, 1))[..., None]
    im = over(im, np.ones_like(im) * np.float32(NIGHT) * .8 + col(blur(side, 2) * .02, ice), np.clip(blur(side, .7), 0, 1))
    return over(im, np.maximum(face, 0), m)


GRADES = {"cold": dict(warm=.34, lift=(.0, .002, .006), gain=(.93, 1.0, 1.10)), "amber": dict(warm=1.0, lift=(.001, .002, .005), gain=(1.03, 1.0, .98))}


def dress(path, w, h, lay, make):
    """A whole painted scene (cover-prompts.py) cut to the frame, with the name standing in it."""
    raw = np.asarray(Image.open(path).convert("RGB")).copy()
    for x, y, rw, rh in lay.get("rub", []):
        m = np.zeros(raw.shape[:2], np.uint8)
        cv2.ellipse(m, (x + rw // 2, y + rh // 2), (rw // 2, rh // 2), 0, 0, 360, 255, -1)
        raw = cv2.inpaint(raw, m, 5, cv2.INPAINT_TELEA)
    a = raw.astype(np.float32) / 255
    for x, y, x1, y1 in lay.get("steel", []):
        p = a[y:y1, x:x1]
        hsv = cv2.cvtColor(p, cv2.COLOR_RGB2HSV)
        m = blur(((hsv[..., 0] > 8) & (hsv[..., 0] < 50) & (hsv[..., 1] > .5) & (hsv[..., 2] > .16)).astype(np.float32), 1.2)[..., None]
        a[y:y1, x:x1] = p * (1 - m) + np.clip(hsv[..., 2:] * np.float32((1.0, 1.06, 1.12)), 0, 1) * m
    H0, W0 = a.shape[:2]
    cx, cy, k = lay["at"]
    cw, ch = k * W0, k * W0 * h / w
    assert cw < W0 + 1 and ch < H0 + 9, f"{path}: the frame is bigger than the picture"
    x0, y0 = np.clip(cx * W0 - cw / 2, 0, max(0, W0 - cw)), np.clip(cy * H0 - ch / 2, 0, max(0, H0 - ch))     # it stops at the picture's edge
    s = w / cw
    im = lin(cv2.warpAffine(a, np.float32([[s, 0, -x0 * s], [0, s, -y0 * s]]), (w, h), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE))
    # more light and more colour, most of all in the small picture: beside other games a dark grey one is not seen
    up, sat = (1.75, 1.75) if h < 400 else (1.25, 1.4)
    g = (im * np.float32((.25, .65, .10))).sum(-1, keepdims=True)
    im = np.clip(g + (im - g) * sat, 0, None) * up
    im = im * (1 + im / 6.25) / (1 + im * .62)      # (the lamps don't burn out)
    im = im * np.float32((.95, 1.0, 1.10))
    nx, ny, nw = lay["name"]
    Y, X = np.mgrid[:h, :w].astype(np.float32)
    ex, ey = (X / w - nx - nw / 2) / (nw * .62), (Y / h - ny - nw * .19 * w / h) / (nw * .34 * w / h)
    im = im * (1 - lay.get("dark", .45) * np.exp(-(ex ** 2 + ey ** 2) ** 1.5))[..., None]
    if "floor" in lay:      # the picture goes down into the dark from here (a part of the height) to the lower edge
        im = im * (1 - .94 * np.clip((Y / h - lay["floor"]) / (.985 - lay["floor"]), 0, 1) ** .8)[..., None]
    im = name(im, make, nx, ny, nw, GRADES["cold"]["warm"])
    hot = np.clip(im - .75, 0, 1)
    im = np.clip(im + blur(hot, h * .012) * .25 + blur(hot, h * .05) * .12, 0, 1)
    n = blur(np.random.default_rng(1).normal(0, 1, (h, w)).astype(np.float32), .8)[..., None]
    return Image.fromarray((np.clip(np.power(im, 1 / 2.2) + n * .010, 0, 1) * 255).astype(np.uint8))


def finish(im, g, seed=1):
    """The lens and the print: bloom, a soft shoulder, dark corners, grain."""
    h, w = im.shape[:2]
    hot = np.clip(im - .9, 0, 6)
    im = im + blur(hot, h * .012) * .30 + blur(hot, h * .05) * .22 + blur(hot, h * .16) * .12
    Y, X = np.mgrid[-1:1:h * 1j, -1:1:w * 1j].astype(np.float32)
    im = im * (1 - .42 * np.clip((X * X * .75 + Y * Y * .55), 0, 1) ** 1.3)[..., None]
    im = (im + np.float32(g["lift"])) * np.float32(g["gain"]) * 1.35
    im = np.clip(im * (2.51 * im + .03) / (im * (2.43 * im + .59) + .14), 0, 1)     # the film curve
    im = np.power(im, 1 / 2.2)
    n = blur(np.random.default_rng(seed).normal(0, 1, (h, w)).astype(np.float32), .8)[..., None]
    return Image.fromarray((np.clip(im + n * .016, 0, 1) * 255).astype(np.uint8))


def roar(w, h, fig, make, g):
    """The captain roars in the lit rink, one of his own behind him out of focus."""
    wide = w / h > 2.4
    cx = .765 if not wide else .79
    warm = GRADES[g]["warm"]
    im = arena(w, h, cx - .10, warm)
    for x, t, s, f, soft in ((cx + .215, .16, 1.02, True, 5.0),):
        c, al = place(fig, w, h, x, t, s, f)
        lit = light(c, al, im, warm, (x * w, (t + .2) * h, h * .1), h) * .55
        im = over(im, blur(lit * al[..., None], soft * K) / np.maximum(blur(al, soft * K), .02)[..., None], blur(al, soft * K) * .97)
    im += col(fbm(w, h, h * .5, 8) * np.clip(np.mgrid[:h, :w][0] / h - .15, 0, 1), np.float32(ICE) * (.010, .018, .034) + np.float32(AMBER) * .005 * warm).astype(np.float32)
    top, hh = (.035, 1.42) if not wide else (.03, 1.62)
    c, al = place(fig, w, h, cx, top, hh)
    a = fig.shape
    face = (cx * w + (.505 - .5) * a[1] * hh * h / a[0], (top + .335 * hh) * h, .17 * hh * h)
    im = over(im, light(c, al, im, warm, face, h), al)
    # (no ice on his face: a white grain under the nose reads as something else)
    Y, X = np.mgrid[:h, :w].astype(np.float32)
    clear = np.exp(-(((X - face[0]) / (face[2] * 1.05)) ** 2 + ((Y - face[1] - face[2] * .35) / (face[2] * 1.45)) ** 2) ** 3)
    im += spray(w, h, 5, cx) * (1 - clear)[..., None] * (.7 if wide else 1)
    im = name(im, make, .03, .30 if not wide else .21, .485 if not wide else .53, warm)
    return finish(im, GRADES[g])


def sheet(rows, out):
    S = Image.new("RGB", (2 * 940 + 20, -(-len(rows) // 2) * 640 + 20), (27, 40, 56))
    for i, (head, small) in enumerate(rows):
        x, y = 20 + i % 2 * 940, 20 + i // 2 * 640
        S.paste(head, (x, y))
        S.paste(small, (x, y + 440))
        for j, s in enumerate(((184, 69), (120, 45))):
            t = small.resize(s, Image.LANCZOS)
            S.paste(t, (x + 472 + j * 194, y + 440))
            S.paste(t.convert("L").convert("RGB"), (x + 472 + j * 194, y + 519))
    S.save(f"{out}/sheet.jpg", quality=93)


def pair(make):
    """One idea at both sizes; make(w, h, "head" | "small") draws it."""
    return [make(w * K, h * K, k).resize((w, h), Image.LANCZOS) for k, w, h in (("head", 920, 430), ("small", 462, 174))]


if __name__ == "__main__":
    scenes = sys.argv[1] == "--scenes"
    out = sys.argv[4 if scenes else 2]
    os.makedirs(out, exist_ok=True)
    todo = []
    if scenes:
        make = (sys.argv[5:] or ["forged"])[0]
        for s in json.load(open(sys.argv[2])):
            todo.append((s["name"], lambda w, h, k, s=s: dress(os.path.join(sys.argv[3], s["pic"]), w, h, {**s, **s[k]}, make)))
    else:
        fig = cutout(os.path.join(sys.argv[1], "roar_31.png"))
        todo = [(f"{m}-{g}", lambda w, h, k, m=m, g=g: roar(w, h, fig, m, g)) for m in ("steel", "ice", "forged") for g in GRADES]
    rows = []
    for n, f in todo:
        rows.append(pair(f))
        for im, k in zip(rows[-1], ("head", "small")):
            im.save(f"{out}/{n}-{k}.png")
    sheet(rows, out)
