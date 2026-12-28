"""Every picture Steam asks for, from the cover Max chose (the captain lifts the Cup): each size has its own layout.
  python scripts/release/store/store-set.py <picture.png> <folder with tall/wide/hero from cover-extend.py> <out folder> [forged|steel] [tall,wide,hero seeds, 3,3,3 when left out]
Sizes and rules: partner.steamgames.com/doc/store/assets (standard, libraryassets, community), read 28 December 2026. Writes the files, checks them and makes overview.jpg."""
import os
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capsules import FONT  # noqa: E402
from scene import GRADES, K, blur, dress, lin, name  # noqa: E402

# file: size, which picture, the piece of it (middle and width), where the name stands, how dark behind it, light and colour
CAPSULES = {
    "header_capsule_920x430.png": ((920, 430), "wide", dict(at=[.5, .475, 1], name=[.035, .36, .46], dark=.55)),
    "small_capsule_462x174.png": ((462, 174), "wide", dict(at=[.5, .43, .985], name=[.022, .14, .515], dark=.55)),
    "main_capsule_1232x706.png": ((1232, 706), "wide", dict(at=[.55, .436, .93], name=[.032, .40, .425], dark=.55)),
    "vertical_capsule_748x896.png": ((748, 896), "tall", dict(at=[.5, .485, 1], name=[.06, .70, .88], dark=.75)),
    "library_capsule_600x900.png": ((600, 900), "tall", dict(at=[.5, .52, 1], name=[.05, .705, .90], dark=.75, floor=.72)),
    "library_header_920x430.png": ((920, 430), "wide", dict(at=[.5, .475, 1], name=[.035, .36, .46], dark=.55)),
}


def logo_png(make, width=1280):
    """The name alone. Lit once over black and once over white: the difference is how much shows through."""
    w, h = width * 2, round(width * 2 * .50)
    a, b = (name(np.full((h, w, 3), v, np.float32), make, .03, .08, .94, GRADES["cold"]["warm"]) for v in (0, 1))
    al = np.clip(1 - (b - a).mean(-1), 0, 1)
    c = np.power(np.clip(a / np.maximum(al, 1e-3)[..., None], 0, 1), 1 / 2.2)
    al = 1 - np.power(1 - al, 1 / 2.2)
    al[al < .004] = 0
    im = Image.fromarray((np.dstack([c, al]) * 255).round().astype(np.uint8), "RGBA")
    im = im.crop(im.getchannel("A").point(lambda v: 255 * (v > 8)).getbbox())
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)


def lift(a, up, sat):
    """The same light and colour as on the capsules, for the pictures without the name."""
    im = lin(a)
    g = (im * np.float32((.25, .65, .10))).sum(-1, keepdims=True)
    im = np.clip(g + (im - g) * sat, 0, None) * up
    im = im * (1 + im / 6.25) / (1 + im * .62) * np.float32((.95, 1, 1.1))
    return np.power(np.clip(im, 0, 1), 1 / 2.2)


def rgb(path):
    return np.asarray(Image.open(path).convert("RGB"), np.float32) / 255


def hero(src, wide, scale=.317 * 1.875, at=(615 * 1.875, 231 * 1.875)):
    """No words. The painted hall is soft and twice enlarged; the man and the Cup come from the chosen picture itself, sharp, in the middle that Steam never cuts."""
    W, H = 3840, 1240
    base = cv2.resize(rgb(wide), (W, round(664 * 1.875)), interpolation=cv2.INTER_CUBIC)[2:2 + H]
    a = rgb(src)
    m = np.float32([[scale, 0, at[0]], [0, scale, at[1] - 2]])
    top = cv2.warpAffine(blur(a, .45 / scale), m, (W, H), flags=cv2.INTER_CUBIC)
    d = cv2.warpAffine(cv2.distanceTransform(cv2.copyMakeBorder(np.full(a.shape[:2], 255, np.uint8), 1, 1, 1, 1, cv2.BORDER_CONSTANT), cv2.DIST_L2, 5)[1:-1, 1:-1], m, (W, H))
    # (the Cup's rim is close to the picture's upper edge: only a thin seam there)
    keep = np.clip((d - 3) / 42, 0, 1)[..., None]
    im = lift(np.clip(base * (1 - keep) + top * keep, 0, 1), 1.2, 1.35)
    # a pale patch the painter left over the Cup's rim: the dark air on both sides of it, drawn across (it belongs to hero_3)
    y0, y1, x0, x1 = 380, 446, 1840, 2000
    p, t = im[y0:y1, x0:x1], np.linspace(0, 1, x1 - x0, dtype=np.float32)[None, :, None]
    sky = blur(p[:, :14].mean(1, keepdims=True), 1.5) * (1 - t) + blur(p[:, -14:].mean(1, keepdims=True), 1.5) * t
    yy, xx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    rim = 432.5 + ((xx - 1915) / 47) ** 2 * 7.5
    m = np.clip((rim - 1 - yy) / 2, 0, 1) * np.clip((yy - y0) / 12, 0, 1) * np.clip(np.minimum(xx - x0, x1 - xx) / 14, 0, 1)
    im[y0:y1, x0:x1] = p * (1 - m[..., None]) + sky * m[..., None]
    # the amber is one accent, not a fire: less of it the further right it goes
    r = np.clip(np.linspace(-1, 1, W, dtype=np.float32) * 1.6 - .12, 0, 1)[None, :, None]
    warm = np.clip((im[..., :1] - im[..., 2:]) * 3, 0, 1) * r
    grey = im.mean(-1, keepdims=True)
    im = im * (1 - warm) + grey * np.float32((.62, .43, .27)) * warm
    X = np.abs(np.linspace(-1, 1, W, dtype=np.float32))
    return Image.fromarray(((im * (1 - .45 * np.clip(X - .35, 0, 1) ** 1.2)[None, :, None]).clip(0, 1) * 255).round().astype(np.uint8))


def background(src):
    """Quiet, behind the page's text: the stands and the confetti, soft and dark, darkest in the middle where the page lies."""
    W, H = 1438, 810
    a = rgb(src)[:, :925]
    im = cv2.resize(a, (W, round(a.shape[0] * W / a.shape[1])), interpolation=cv2.INTER_CUBIC)
    im = blur(lift(im[-H:], 1.0, 1.35), 2.2)
    X, Y = np.meshgrid(np.linspace(-1, 1, W, dtype=np.float32), np.linspace(0, 1, H, dtype=np.float32))
    im = im * (.30 + .50 * np.abs(X) ** 1.6)[..., None] * (1 - .55 * Y ** 2)[..., None]
    n = np.random.default_rng(1).normal(0, .006, (H, W, 1)).astype(np.float32)
    return Image.fromarray(((im + n).clip(0, 1) * 255).round().astype(np.uint8))


def icon(path, size, at):
    """The Cup and the hands on it, nothing else: it has to read at 32 pixels."""
    x, y, s = at
    a = rgb(path)[y:y + s, x:x + s]
    im = lift(a, 1.7, 1.6)
    Y, X = np.mgrid[-1:1:s * 1j, -1:1:s * 1j].astype(np.float32)
    im = im * (1 - .5 * np.clip(np.hypot(X, Y) - .55, 0, 1))[..., None]
    return Image.fromarray((im.clip(0, 1) * 255).round().astype(np.uint8)).resize((size, size), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, 60, 2))


def overview(out):
    S = Image.new("RGB", (2400, 2560), (27, 40, 56))
    d, f = ImageDraw.Draw(S), ImageFont.truetype(FONT, 30)

    def put(name_, x, y, w):
        im = Image.open(os.path.join(out, name_))
        size = im.size
        if im.mode == "RGBA":
            g = Image.new("RGBA", im.size, (58, 74, 96, 255))
            g.alpha_composite(im)
            im = g
        im = im.convert("RGB").resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        d.text((x, y), f"{name_.rsplit('_', 1)[0].replace('_', ' ')}  {size[0]} x {size[1]}", font=f, fill=(233, 242, 248))
        S.paste(im, (x, y + 40))
        return im
    put("main_capsule_1232x706.png", 30, 24, 1232)
    put("header_capsule_920x430.png", 1290, 24, 920)
    s = put("small_capsule_462x174.png", 1290, 540, 462)
    d.text((1780, 540), "as small as Steam shows it, colour and grey", font=f, fill=(233, 242, 248))
    for i, z in enumerate(((184, 69), (120, 45))):
        t = s.resize(z, Image.LANCZOS)
        S.paste(t, (1780 + i * 200, 580))
        S.paste(t.convert("L").convert("RGB"), (1780 + i * 200, 664))
    put("vertical_capsule_748x896.png", 30, 800, 700)
    put("library_capsule_600x900.png", 760, 800, 560)
    put("library_logo_1280.png", 1350, 800, 640)
    put("page_background_1438x810.png", 1350, 1150, 860)
    d.text((2030, 1100), "app icon  184 x 184: the same Cup", font=ImageFont.truetype(FONT, 22), fill=(233, 242, 248))
    put("shortcut_icon_256x256.png", 2030, 800, 256)
    k = Image.open(os.path.join(out, "app_icon_184x184.jpg"))
    for i, z in enumerate((64, 32, 24)):
        S.paste(k.resize((z, z), Image.LANCZOS), (2300, 840 + i * 74))
    put("library_hero_3840x1240.png", 30, 1730, 2340)
    # what Steam always shows of the hero
    q = 2340 / 3840
    d.rectangle([30 + 1490 * q, 1770 + 430 * q, 30 + 2350 * q, 1770 + 810 * q], outline=(255, 182, 72), width=2)
    d.text((30 + 1490 * q + 10, 1770 + 430 * q - 30), "never cut by Steam (this frame is not in the file)", font=ImageFont.truetype(FONT, 22), fill=(255, 182, 72))
    S.save(os.path.join(out, "..", "overview-store-set.jpg"), quality=92)


if __name__ == "__main__":
    src, ext, out = sys.argv[1:4]
    make = (sys.argv[4:] or ["forged"])[0]
    pics = {k: f"{ext}/{k}_{s}.png" for k, s in zip(("tall", "wide", "hero"), (sys.argv[5] if len(sys.argv) > 5 else "3,3,3").split(","))}
    os.makedirs(out, exist_ok=True)
    for f, ((w, h), pic, lay) in CAPSULES.items():
        dress(pics[pic], w * K, h * K, lay, make).resize((w, h), Image.LANCZOS).save(f"{out}/{f}")
    logo_png(make).save(f"{out}/library_logo_1280.png")
    hero(src, pics["hero"]).save(f"{out}/library_hero_3840x1240.png")
    background(src).save(f"{out}/page_background_1438x810.png")
    cup = (1278 - 221, 121, 442)
    icon(pics["wide"], 256, cup).save(f"{out}/shortcut_icon_256x256.png")
    icon(pics["wide"], 184, cup).save(f"{out}/app_icon_184x184.jpg", quality=95, subsampling=0)
    for f in sorted(os.listdir(out)):
        im = Image.open(os.path.join(out, f))
        want = f.rsplit("_", 1)[1].rsplit(".", 1)[0]
        assert f"{im.width}x{im.height}" == want or want == "1280" == str(im.width), (f, im.size)
        assert im.format == ("JPEG" if f.endswith("jpg") else "PNG") and (im.mode == "RGBA") == ("logo" in f), (f, im.format, im.mode)
        print(f"{f:<34} {im.size[0]} x {im.size[1]}  {im.format} {im.mode}  {os.path.getsize(os.path.join(out, f)) / 1e6:.2f} MB")
    overview(out)
