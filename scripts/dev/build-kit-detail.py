"""Pack flat material pictures into src/render3d/assets/kit-detail.webp (src/render3d/kitDetail.ts).

Six tiles start as pictures made locally with Qwen-Image-2512 (Apache-2.0) from our own prompts (jobs mats1/mats2 in the
facegen lab); skin and twill are drawn here, because the generated ones came out as cracked hide and moire. Each becomes
one grey tile: uneven light taken out, edges blended so it repeats, contrast set per material. Order = KIT_LAYERS.
Usage: python scripts/dev/build-kit-detail.py <pictures dir> [--sheet out.png]
"""
import sys
import numpy as np
from PIL import Image, ImageFilter

SIZE = 512
# (picture or code-made, crop left, crop top, crop size as shares of the picture, contrast as a deviation in grey levels)
TILES = [("knit1", 0.3, 0.3, 0.5, 34), ("rib1", 0.1, 0.1, 0.7, 36), ("nylon1", 0.0, 0.0, 1.0, 26), ("leather2", 0.05, 0.3, 0.6, 24),
         ("plastic1", 0.25, 0.25, 0.5, 13), ("skin", 0, 0, 1, 12), ("twill", 0, 0, 1, 22), ("tape1", 0.0, 0.05, 0.6, 26)]
rng = np.random.default_rng(3)


def noise(cells):
    """Smooth noise that repeats, about `cells` features across."""
    n = 1024
    k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.fftfreq(n)[None]) * n
    a = np.real(np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * np.exp(-(k / cells) ** 2)))
    return a / a.std()


def drawn(name):
    y, x = np.mgrid[0:1024, 0:1024] / 1024
    if name == "skin":
        return np.minimum(np.abs(noise(60)), 1.2) + 0.3 * np.minimum(np.abs(noise(110)), 1.2)
    return np.sin(2 * np.pi * 50 * (x + y)) + 0.15 * noise(200)


def tile(src, name, left, top, share, sd):
    if name in ("skin", "twill"):
        a = drawn(name)
    else:
        im = Image.open(f"{src}/{name}.png").convert("L")
        w = int(im.width * share)
        x, y = int(im.width * left), int(im.height * top)
        im = im.crop((x, y, x + w, y + w))
        a = np.asarray(im).astype(float)
        a -= np.asarray(im.filter(ImageFilter.GaussianBlur(w / 14))).astype(float)
        # wrap: a strip along each edge cross-fades into the far side
        for ax in (0, 1):
            a = np.moveaxis(a, ax, 0)
            m = w // 7
            k = np.linspace(0, 1, m)[:, None]
            k = k * k * (3 - 2 * k)
            body = a[: w - m].copy()
            body[:m] = a[:m] * np.sqrt(k) + a[w - m:] * np.sqrt(1 - k)
            a = np.moveaxis(body, 0, ax)
    a = np.clip(a, *np.percentile(a, [0.5, 99.5]))
    a = np.clip(127.5 + (a - a.mean()) / a.std() * sd, 0, 255)
    return Image.fromarray(a.astype(np.uint8)).resize((SIZE, SIZE), Image.LANCZOS)


strip = Image.new("L", (SIZE * len(TILES), SIZE))
for i, t in enumerate(TILES):
    strip.paste(tile(sys.argv[1], *t), (i * SIZE, 0))
strip.save("src/render3d/assets/kit-detail.webp", quality=72, method=6)
if "--sheet" in sys.argv:
    s = Image.new("L", (SIZE * 4, SIZE * 2))
    for i in range(len(TILES)):
        t = strip.crop((i * SIZE, 0, (i + 1) * SIZE, SIZE))
        # shown shifted by half, so a bad seam would run through the middle
        r = Image.fromarray(np.roll(np.asarray(t), (SIZE // 2, SIZE // 2), (0, 1)))
        s.paste(r, ((i % 4) * SIZE, (i // 4) * SIZE))
    s.save(sys.argv[sys.argv.index("--sheet") + 1])
