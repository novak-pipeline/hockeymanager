"""The game's name as a logo, drawn here letter by letter (no font in it): python scripts/release/store/logo.py <out.png> [ink|bone]

DYNASTY swells at the middle like a banner on a wire, the hole in the A is a retired number's banner, and one skate has cut through the word. HOCKEY MANAGER stands on a bar
below, as wide as the word. logo(width, dark) gives it to other scripts: dark=True for a dark ground (bone letters), False for a bright one (black letters).
"""
import math
import sys

import cairo
import cv2
import numpy as np
from PIL import Image, ImageFilter

INK, BONE, GOLD, HOT = (14, 13, 17), (250, 244, 230), (247, 186, 66), (238, 16, 104)
# every letter on a field 100 high: outlines first, then holes
G = {
    "D": ([[(0, 0), (44, 0), (62, 18), (62, 82), (44, 100), (0, 100)]], [[(22, 21), (35, 21), (40, 26), (40, 74), (35, 79), (22, 79)]]),
    "Y": ([[(0, 0), (24, 0), (34, 36), (44, 0), (68, 0), (45, 60), (45, 100), (23, 100), (23, 60)]], []),
    "N": ([[(0, 0), (22, 0), (44, 52), (44, 0), (66, 0), (66, 100), (44, 100), (22, 48), (22, 100), (0, 100)]], []),
    "A": ([[(18, 0), (52, 0), (70, 100), (47, 100), (44.5, 84), (25.5, 84), (23, 100), (0, 100)]], [[(29, 24), (41, 24), (41, 54), (35, 46), (29, 54)]]),
    "S": ([[(14, 0), (60, 0), (60, 22), (22, 22), (22, 39), (48, 39), (62, 53), (62, 86), (48, 100), (2, 100), (2, 78), (40, 78), (40, 61), (14, 61), (0, 47), (0, 14)]], []),
    "T": ([[(0, 0), (60, 0), (60, 22), (41, 22), (41, 100), (19, 100), (19, 22), (0, 22)]], []),
    "H": ([[(0, 0), (22, 0), (22, 38), (42, 38), (42, 0), (64, 0), (64, 100), (42, 100), (42, 60), (22, 60), (22, 100), (0, 100)]], []),
    "O": ([[(14, 0), (50, 0), (64, 14), (64, 86), (50, 100), (14, 100), (0, 86), (0, 14)]], [[(22, 22), (42, 22), (42, 78), (22, 78)]]),
    "C": ([[(14, 0), (48, 0), (62, 14), (62, 36), (40, 36), (40, 22), (22, 22), (22, 78), (40, 78), (40, 64), (62, 64), (62, 86), (48, 100), (14, 100), (0, 86), (0, 14)]], []),
    "K": ([[(0, 0), (22, 0), (22, 37), (40, 0), (65, 0), (42, 46), (67, 100), (42, 100), (27, 67), (22, 76), (22, 100), (0, 100)]], []),
    "E": ([[(0, 0), (54, 0), (54, 21), (22, 21), (22, 39), (48, 39), (48, 60), (22, 60), (22, 79), (54, 79), (54, 100), (0, 100)]], []),
    "M": ([[(0, 0), (26, 0), (41, 46), (56, 0), (82, 0), (82, 100), (61, 100), (61, 44), (49, 82), (33, 82), (21, 44), (21, 100), (0, 100)]], []),
    "G": ([[(14, 0), (48, 0), (62, 14), (62, 32), (40, 32), (40, 22), (22, 22), (22, 78), (40, 78), (40, 62), (32, 62), (32, 44), (62, 44), (62, 86), (48, 100), (14, 100), (0, 86), (0, 14)]], []),
    "R": ([[(0, 0), (48, 0), (62, 14), (62, 46), (52, 56), (64, 100), (41, 100), (32, 62), (22, 62), (22, 100), (0, 100)]], [[(22, 20), (40, 20), (40, 43), (22, 43)]]),
}
TIGHT = {"NA": -7, "AS": -5, "ST": 3, "TY": -9, "DY": -2, "YN": 3, "EY": 1, "KE": 3, "CK": 6}


def word(text, height, gap, space=34):
    """One word as a mask, `height` high."""
    k, x, at = height / 100, 0, []
    for i, c in enumerate(text):
        if c == " ":
            x += space
            continue
        at.append((c, x))
        x += max(p[0] for p in G[c][0][0]) + gap + TIGHT.get(text[i:i + 2], 0)
    w = math.ceil((x - gap) * k)
    s = cairo.ImageSurface(cairo.FORMAT_A8, w, math.ceil(height))
    c = cairo.Context(s)
    for ch, x0 in at:
        for op, polys in ((cairo.OPERATOR_OVER, G[ch][0]), (cairo.OPERATOR_CLEAR, G[ch][1])):
            c.set_operator(op)
            for p in polys:
                for n, (a, b) in enumerate(p):
                    (c.line_to if n else c.move_to)((x0 + a) * k, b * k)
                c.close_path()
                c.fill()
    s.flush()
    return np.frombuffer(bytes(s.get_data()), np.uint8).reshape(s.get_height(), s.get_stride())[:, :w].astype(np.float32) / 255


def dynasty(width, swell):
    """The big word: its top edge rises by `swell` at the middle, its foot is straight; then the skate's cut."""
    m = word("DYNASTY", 1000, 7)
    m = cv2.resize(m, (width, round(m.shape[0] * width / m.shape[1] * 1.12)), interpolation=cv2.INTER_AREA)
    h, w = m.shape
    top = round(h * swell)
    H = h + top
    X, Y = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(H, dtype=np.float32))
    u = X / (w - 1) * 2 - 1
    lift = top * (1 - np.abs(u) ** 1.7)
    out = cv2.remap(m, X, (Y - (top - lift)) * h / (h + lift), cv2.INTER_LINEAR, borderValue=0)
    # the cut: a thin wedge, thicker to the right, with the part under it pushed a little along
    line = H * (.74 - .17 * (X / w))
    push = round(w * .006)
    low = np.roll(out, push, 1)
    out = np.where(Y > line, low, out)
    gap = H * (.006 + .016 * X / w)
    return out * np.clip(np.abs(Y - line) - gap, 0, 1)


def flat(mask, rgb):
    a = np.empty(mask.shape + (4,), np.uint8)
    a[..., :3], a[..., 3] = rgb, np.clip(mask * 255, 0, 255)
    return Image.fromarray(a)


def logo(width, dark=True, swell=.2, bar=HOT):
    W = 2400
    big = dynasty(W, swell)
    small = word("HOCKEY MANAGER", 1000, 13, 40)
    bh, pad = 300, 58
    sw = W - 2 * 90
    small = cv2.resize(small, (sw, bh - 2 * pad), interpolation=cv2.INTER_AREA)
    m = 60
    H = big.shape[0] + 40 + bh
    im = Image.new("RGBA", (W + 2 * m, H + 2 * m))
    solid = Image.new("L", im.size)
    solid.paste(Image.fromarray((big * 255).astype(np.uint8)), (m, m))
    slab = Image.new("L", im.size)
    pts = np.array([[m + 16, m + big.shape[0] + 40], [m + W, m + big.shape[0] + 40], [m + W - 16, m + H], [m, m + H]], np.int32)
    a = np.zeros((im.height, im.width), np.uint8)
    cv2.fillPoly(a, [pts], 255, lineType=cv2.LINE_AA)
    slab = Image.fromarray(a)
    whole = Image.fromarray(np.maximum(np.asarray(solid), a))
    # a hard edge round all of it, so it sits on any picture
    edge = whole.filter(ImageFilter.MaxFilter(25)).filter(ImageFilter.GaussianBlur(3))
    im.alpha_composite(flat(np.asarray(edge, np.float32) / 255, INK if dark else BONE))
    im.alpha_composite(flat(np.asarray(solid, np.float32) / 255, BONE if dark else INK))
    im.alpha_composite(flat(a.astype(np.float32) / 255, bar))
    im.alpha_composite(flat(small, BONE if bar != GOLD else INK), (m + 90, m + big.shape[0] + 40 + pad))
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)


if __name__ == "__main__":
    logo(2000, (sys.argv[2:] or ["bone"])[0] == "bone").save(sys.argv[1])
