"""Store capsules put together on this PC from the game's own renders (ice-stills.mjs) and type (docs/STEAM-PAGE.md). No generated pictures.
  python scripts/release/store/capsules.py <stills dir> <out dir> directions   three ideas side by side, each big and at the size of a search result
  python scripts/release/store/capsules.py <stills dir> <out dir> all          the chosen one ("The lift") in every size Steam asks for
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageChops

FONT = os.path.join(os.path.dirname(__file__), '..', '..', '..', 'src', 'renderer', 'assets', 'fonts', 'BarlowCondensed-ExtraBold.ttf')
GOLD = [(0, (255, 240, 190)), (.42, (246, 196, 84)), (.56, (196, 128, 28)), (1, (255, 214, 110))]
SS = 2  # everything is made at twice its size and brought down once

def arr(im): return np.asarray(im.convert('RGB'), np.float32) / 255
def img(a): return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
def cover(im, w, h, cx=.5, cy=.5):
    k = max(w / im.width, h / im.height); im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    x, y = round((im.width - w) * cx), round((im.height - h) * cy); return im.crop((x, y, x + w, y + h))

def grade(back, man, mask, glow, dark):
    """The house in gold and black, the man in his own colours: he stands out at any size."""
    h, w = back.shape[:2]
    lum = back @ np.array([.3, .59, .11], np.float32)
    lo, mid, hi = np.array([.012, .012, .022]), np.array([.62, .36, .09]), np.array([1, .86, .56])
    t = np.clip(lum * 1.25, 0, 1)[..., None]
    duo = np.where(t < .5, lo + (mid - lo) * t * 2, mid + (hi - mid) * (t - .5) * 2)
    b = duo * .86 + back * .14
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32); gx, gy, gr = glow[0] * w, glow[1] * h, glow[2] * h
    r = np.hypot(xx - gx, yy - gy) / gr
    b = b * (.34 + .8 * np.exp(-r * r * .9))[..., None] + np.array([1, .66, .22]) * (.5 * np.exp(-r * r * 2.6))[..., None]
    # rays from behind the Cup
    a = np.arctan2(yy - gy, xx - gx); ray = (np.sin(a * 11 + .6) * .5 + .5) ** 3 * .6 + (np.sin(a * 23 + 2) * .5 + .5) ** 4 * .4
    b += np.array([1, .72, .3]) * (ray * .16 * np.exp(-r * .55))[..., None]
    if dark: # the title's side
        x0, x1 = dark; f = np.clip((xx / w - x0) / (x1 - x0), 0, 1); f = f * f * (3 - 2 * f); b *= (.22 + .78 * f)[..., None]
    m = np.clip(man * 1.12 - .01, 0, 1) ** .94
    # light from behind on his edge
    soft = np.asarray(mask.filter(ImageFilter.GaussianBlur(h * .011)), np.float32) / 255
    k = np.asarray(mask.filter(ImageFilter.GaussianBlur(1.1)), np.float32) / 255
    rim = np.clip((1 - soft) * 2, 0, 1) * k
    m = m + np.array([1, .74, .32]) * (rim * .36)[..., None]
    return b * (1 - k[..., None]) + m * k[..., None]

def confetti(a, seed, n, keep):
    """Gold paper, some near and out of focus."""
    h, w = a.shape[:2]; rng = np.random.default_rng(seed); out = img(a)
    for far, blur in ((True, .8), (False, h * .006)):
        layer = Image.new('RGBA', (w, h)); d = ImageDraw.Draw(layer)
        for _ in range(n if far else n // 7):
            x, y = rng.uniform(0, w), rng.uniform(0, h); s = h * (rng.uniform(.006, .014) if far else rng.uniform(.02, .036)); q = rng.uniform(0, 3.14); f = rng.uniform(.25, 1)
            if any(x0 * w < x < x1 * w and y0 * h < y < y1 * h for x0, y0, x1, y1 in keep): continue
            c, sn = np.cos(q), np.sin(q); pts = [(x + c * u * s - sn * v * s * f, y + sn * u * s + c * v * s * f) for u, v in ((-1, -.6), (1, -.6), (1, .6), (-1, .6))]
            col = [(255, 206, 96), (255, 236, 180), (214, 146, 40)][rng.integers(3)]
            d.polygon(pts, fill=(*col, int(rng.uniform(130, 235) if far else rng.uniform(70, 130))))
        out.paste(layer.filter(ImageFilter.GaussianBlur(blur)), (0, 0), layer.filter(ImageFilter.GaussianBlur(blur)))
    return out

def line(text, width, track=0.0):
    """Text cut to a width exactly, as a mask with no air round it."""
    f = ImageFont.truetype(FONT, 400); gap = 400 * track; x = 0; W = int(sum(f.getlength(c) + gap for c in text)) + 80
    m = Image.new('L', (W, 560)); d = ImageDraw.Draw(m)
    for c in text: d.text((x + 20, 40), c, font=f, fill=255); x += f.getlength(c) + gap
    m = m.crop(m.getbbox()); return m.resize((round(width), max(1, round(m.height * width / m.width))), Image.LANCZOS)

def logo(width, gapk=.075):
    """DYNASTY in gold over HOCKEY MANAGER in white, one block, on nothing."""
    a = line('DYNASTY', width, -.004); rest = [line('HOCKEY MANAGER', width, .012)]
    pad = round(width * .035); g = round(a.height * gapk); H = a.height + sum(r.height + g for r in rest)
    out = Image.new('RGBA', (round(width) + 2 * pad, H + 2 * pad)); shape = Image.new('L', out.size)
    shape.paste(a, (pad, pad)); y = pad + a.height + g; whites = Image.new('L', out.size)
    for r in rest: shape.paste(r, (pad, y)); whites.paste(r, (pad, y)); y += r.height + g
    dark = shape.filter(ImageFilter.MaxFilter(2 * max(1, round(width * .0045)) + 1)).filter(ImageFilter.GaussianBlur(width * .0016))
    fall = shape.filter(ImageFilter.GaussianBlur(width * .018)).point(lambda v: int(min(255, v * 1.15)))
    under = ImageChops.lighter(dark, fall); out.paste((6, 5, 8, 255), (0, 0), under); out.putalpha(under)
    ramp = Image.new('RGB', (1, a.height)); 
    for i in range(a.height):
        t = i / a.height
        for (t0, c0), (t1, c1) in zip(GOLD, GOLD[1:]):
            if t0 <= t <= t1: k = (t - t0) / (t1 - t0); ramp.putpixel((0, i), tuple(round(c0[j] + (c1[j] - c0[j]) * k) for j in range(3))); break
    out.paste(ramp.resize(a.size), (pad, pad), a); out.paste((250, 247, 240), (0, 0), whites)
    al = ImageChops.lighter(out.getchannel('A'), shape); out.putalpha(al); return out, pad

def put(im, width, x, y, anchor='lm'):
    """The title `width` wide, its letters (not its shadow) at x, y in parts of the picture."""
    L, pad = logo(width * im.width); w, h = L.width - 2 * pad, L.height - 2 * pad
    px = x * im.width - (0 if anchor[0] == 'l' else w / 2); py = y * im.height - {'t': 0, 'm': h / 2, 'b': h}[anchor[1]]
    im = im.convert('RGBA'); im.alpha_composite(L, (max(0, round(px - pad)), max(0, round(py - pad))), (max(0, -round(px - pad)), max(0, -round(py - pad)))); return im.convert('RGB')

def lift(src, name, w, h, glow, dark, cx=.5, cy=.5, bits=90, keep=(), zoom=1.0):
    w, h = w * SS, h * SS
    a = Image.open(f'{src}/{name}.png').convert('RGB'); m = Image.open(f'{src}/{name}-cut.png').convert('L')
    if zoom != 1: # a closer cut of the same picture
        zw, zh = a.width / zoom, a.height / zoom; box = (round((a.width - zw) * cx), round((a.height - zh) * cy)); box = (*box, round(box[0] + zw), round(box[1] + zh)); a, m = a.crop(box), m.crop(box)
    a, m = cover(a, w, h, cx, cy), cover(m, w, h, cx, cy)
    return confetti(grade(arr(a), arr(a), m, glow, dark), 7, bits, keep)
def down(im): return im.resize((im.width // SS, im.height // SS), Image.LANCZOS)

def lift_header(src, w=920, h=430): return down(put(lift(src, 'header', w, h, (.735, .32, .62), (.3, .68), keep=[(.03, .15, .6, .85), (.6, .05, .86, .95)]), .565, .035, .5))
def lift_main(src, w=1232, h=706): return down(put(lift(src, 'main', w, h, (.73, .4, .55), (.28, .66), keep=[(.03, .2, .6, .8), (.6, .1, .9, .95)]), .565, .035, .52))
def lift_small(src, w=462, h=174): return down(put(lift(src, 'small', w, h, (.865, .42, .75), (.5, .82), bits=14, keep=[(0, 0, .8, 1), (.72, 0, 1, 1)]), .725, .02, .5))
def floor(im, k=.62):
    """Dark at the foot, where the title stands."""
    a = arr(im); h = a.shape[0]; y = np.linspace(0, 1, h, dtype=np.float32); f = np.clip((y - k) / (1 - k) * 1.7, 0, 1); f = f * f * (3 - 2 * f); return img(a * (1 - .93 * f)[:, None, None])

def tall(src, name, w, h):
    im = floor(lift(src, name, w, h, (.49, .2, .4), None, keep=[(.18, .02, .78, .75), (0, .66, 1, 1)]), .5); return down(put(im, .9, .5, .965, 'cb'))

def simple(src, name, w, h, cx, cy, width, x, y, shade, gain=1.5, zoom=1.0, anchor='lm'):
    im = Image.open(f'{src}/{name}.png').convert('RGB')
    if zoom != 1: zw, zh = im.width / zoom, im.height / zoom; l, t = (im.width - zw) * cx, (im.height - zh) * cy; im = im.crop((round(l), round(t), round(l + zw), round(t + zh)))
    a = np.clip(arr(cover(im, w * SS, h * SS, cx, cy)) * gain, 0, 1); hh, ww = a.shape[:2]; yy, xx = np.mgrid[0:hh, 0:ww].astype(np.float32); a *= shade(xx / ww, yy / hh)[..., None]
    return down(put(img(a), width, x, y, anchor))

def directions(src, out):
    s = lambda e0, e1, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - e0) / (e1 - e0), 0, 1))
    A = [lift_main(src), lift_header(src), lift_small(src)]
    foot = lambda x, y: 1 - .9 * s(.55, .95, y)
    left = lambda x, y: .15 + .85 * s(.35, .75, x)
    B = [simple(src, 'b2', 1232, 706, .5, .1, .62, .5, .955, foot, 1.7, 1.0, 'cb'), simple(src, 'b2', 920, 430, .08, .12, .56, .035, .5, left, 1.7, 1.5), simple(src, 'b2', 462, 174, 0, .13, .72, .02, .5, lambda x, y: .15 + .85 * s(.55, .8, x), 1.7, 1.75)]
    C = [simple(src, 'l2', 1232, 706, .5, .2, .62, .5, .05, lambda x, y: .1 + .9 * s(.05, .6, y), 1.15, 1.0, 'ct'), simple(src, 'l2', 920, 430, .5, .5, .58, .04, .5, left, 1.1, 1.3), simple(src, 'l2', 462, 174, .5, .4, .66, .03, .5, left, 1.1, 1.4)]
    F = lambda n: ImageFont.truetype(FONT, n)
    S = Image.new('RGB', (2100, 3 * 780 + 90), (20, 22, 28)); d = ImageDraw.Draw(S); d.text((40, 22), 'Capsule art: three directions (main, header, small, and the small one at the size of a search result)', font=F(40), fill='white')
    for i, (t, P) in enumerate((('1  THE LIFT', A), ('2  THE BANNER', B), ('3  THE LIGHTS', C))):
        y = 90 + i * 780; d.text((40, y + 6), t, font=F(40), fill=(246, 196, 84)); y += 58
        S.paste(P[0], (40, y)); S.paste(P[1].resize((760, 355), Image.LANCZOS), (1300, y)); S.paste(P[2], (1300, y + 375)); S.paste(P[2].resize((184, 69), Image.LANCZOS), (1790, y + 375)); S.paste(P[2].resize((120, 45), Image.LANCZOS), (1790, y + 465))
    S.save(f'{out}/capsule-directions.jpg', quality=92)

def every(src, out):
    os.makedirs(out, exist_ok=True); sv = lambda im, n, **k: (im.save(f'{out}/{n}', **k), print(n, im.size))
    h = lift_header(src); sv(h, 'header_capsule_920x430.png'); sv(h, 'library_header_920x430.png'); sv(lift_small(src), 'small_capsule_462x174.png'); sv(lift_main(src), 'main_capsule_1232x706.png')
    sv(tall(src, 'vertical', 748, 896), 'vertical_capsule_748x896.png'); sv(tall(src, 'library', 600, 900), 'library_capsule_600x900.png')
    hero = lift(src, 'hero', 3840 // SS, 1240 // SS, (.497, .3, .75), None, bits=150, keep=[(.4, 0, .6, 1)]); sv(hero, 'library_hero_3840x1240.png')
    L, _ = logo(1280 * .935); L = L.resize((1280, round(L.height * 1280 / L.width)), Image.LANCZOS); sv(L, f'library_logo_1280x{L.height}.png')
    bg = arr(lift(src, 'main', 1438, 810, (.73, .4, .55), None, bits=0)); bg = img(bg * .3).filter(ImageFilter.GaussianBlur(10)); sv(down(bg), 'page_background_1438x810.png')
    ic = icon(src); sv(ic.resize((256, 256), Image.LANCZOS), 'shortcut_icon_256x256.png'); sv(ic.resize((184, 184), Image.LANCZOS).convert('RGB'), 'app_icon_184x184.jpg', quality=95)
    ic.resize((256, 256), Image.LANCZOS).save(f'{out}/shortcut_icon.ico', sizes=[(256, 256), (64, 64), (48, 48), (32, 32), (24, 24), (16, 16)])

def icon(src):
    """The Cup alone, big, on black and gold: still a cup at 16 px."""
    a = Image.open(f'{src}/cup.png').convert('RGB'); m = Image.open(f'{src}/cup-cut.png').convert('L'); x0, y0, x1, y1 = m.getbbox(); s = round(max(x1 - x0, y1 - y0) * 1.16); cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
    box = (cx - s // 2, cy - s // 2, cx - s // 2 + s, cy - s // 2 + s); N = 1024; a, m = (q.crop(box).resize((N, N), Image.LANCZOS) for q in (a, m))
    yy, xx = np.mgrid[0:N, 0:N].astype(np.float32); r = np.hypot(xx - N / 2, yy - N * .42) / (N * .62); back = np.array([.05, .04, .05]) + np.array([.95, .6, .16]) * np.exp(-r * r * 2.2)[..., None] * .9
    k = np.asarray(m, np.float32)[..., None] / 255; return img(back * (1 - k) + np.clip(arr(a) * 1.35, 0, 1) * k)

if __name__ == '__main__':
    src, out, what = sys.argv[1:4]; os.makedirs(out, exist_ok=True); (directions if what == 'directions' else every)(src, out)
