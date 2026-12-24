"""Contact sheets and the finished face pack, for scripts/faces/make-pool.py.

Export writes what the game reads: faces/<id>.a<age>.webp at 256 px, the shirt mask beside it, and faces.json. A man goes
in only when all four ages passed the mask check, and his skin tone is measured off the picture, not taken from the prompt.
"""
import importlib.util
import json
import os
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import cast

SIZE = 256
QUALITY = 86
# src/domain/skinTone.ts SKIN_TONES
TONES = (0xF2CAB1, 0xE9B99E, 0xDFAA8D, 0xD59B7B, 0xC68B68, 0xAB7151, 0x895339, 0x633B2B)

_spec = importlib.util.spec_from_file_location("shirt_mask", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dev", "faces", "shirt-mask.py"))
masks = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(masks)


def lightness(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = c @ np.array([0.2126, 0.7152, 0.0722])
    return 116 * np.cbrt(y) - 16


def skin(rgb):
    """The colour of his forehead and cheeks: the median of the skin in the middle of the face, away from hair, eyes and shade."""
    h, w = rgb.shape[:2]
    a = rgb[int(h * .20):int(h * .52), int(w * .36):int(w * .64)].reshape(-1, 3).astype(float)
    a = a[(a[:, 0] > a[:, 2] + 12) & (a[:, 0] >= a[:, 1])]
    if len(a) < 500:
        return None
    lum = a.sum(axis=1)
    return np.median(a[lum > np.percentile(lum, 45)], axis=0)


# The studio light is not the game's flat swatch light: this lines the two scales up (see tone_of).
LIGHT_SHIFT = 0.0


def tone_of(rgb):
    s = skin(rgb)
    if s is None:
        return None
    here = lightness(s) + LIGHT_SHIFT
    steps = [lightness([(t >> 16) & 255, (t >> 8) & 255, t & 255]) for t in TONES]
    return int(np.argmin([abs(here - x) for x in steps]))


def look(path):
    """One original: picture, mask layers and what is wrong with it."""
    im = Image.open(path).convert("RGB")
    rgb = np.asarray(im)
    m, collar, shoulder = masks.shirt_mask(rgb)
    wrong = []
    if not 0.12 <= m.mean() <= 0.40:
        wrong.append(f"shirt {m.mean():.0%}")
    if collar.sum() < rgb.shape[0] * rgb.shape[1] * 0.0015:
        wrong.append("no collar")
    return im, (m, collar, shoulder), wrong


def export(args, men, orig, out):
    faces = f"{out}/faces"
    os.makedirs(faces, exist_ok=True)
    index = {}
    held = []
    for m in men:
        paths = {a: f"{orig}/{m['id']}.a{a}.png" for a in cast.STAGES}
        if not all(os.path.exists(p) for p in paths.values()):
            continue
        seen = {a: look(p) for a, p in paths.items()}
        wrong = [f"{a}: {', '.join(w)}" for a, (_, _, w) in seen.items() if w]
        if wrong:
            held.append(f"{m['id']} ({'; '.join(wrong)})")
            continue
        for a, (im, layers, _) in seen.items():
            stem = f"{faces}/{m['id']}.a{a}"
            k = im.height / 512
            soft = [masks.soft(b, r * k) for b, r in zip(layers, (1.2, 1.0, 2.0))]
            Image.merge("RGB", soft).resize((SIZE, SIZE), Image.LANCZOS).save(stem + ".mask.png", optimize=True)
            im.resize((SIZE, SIZE), Image.LANCZOS).save(stem + ".webp", "WEBP", quality=QUALITY, method=6)
        index[m["id"]] = {"tone": tone_of(np.asarray(seen[28][0])), "hair": "none" if "shaved head" in m["hair"]["28"] else m["hair_class"], "stages": list(cast.STAGES)}
    # the index says what ships: anything else left in the folder is from an older cast
    for name in os.listdir(faces):
        if name.split(".")[0] not in index:
            os.remove(f"{faces}/{name}")
    with open(f"{out}/faces.json.tmp", "w", encoding="utf-8") as f:
        json.dump({"version": 1, "faces": index}, f, separators=(",", ":"))
    shutil.move(f"{out}/faces.json.tmp", f"{out}/faces.json")
    size = sum(e.stat().st_size for e in os.scandir(faces))
    print(f"{len(index)} men exported, {size / 1e6:.1f} MB ({size / max(1, len(index)) / 1024:.0f} KB a man); held back by the mask check: {len(held)}")
    for line in held:
        print("  " + line)
    print("tones 0 to 7:", [sum(1 for f in index.values() if f["tone"] == t) for t in range(8)])


def sheet(args, men, orig, _out, ages=(20, 28, 36, 55), cell=250, rows=6, across=2):
    os.makedirs(args.out, exist_ok=True)
    font = ImageFont.truetype("arial.ttf", 15)
    men = [m for m in men if os.path.exists(f"{orig}/{m['id']}.a28.png")]
    per = rows * across
    for page in range(0, len(men), per):
        some = men[page:page + per]
        w = across * (len(ages) * cell + 14)
        im = Image.new("RGB", (w, ((len(some) + across - 1) // across) * (cell + 22)), (18, 21, 29))
        d = ImageDraw.Draw(im)
        for i, m in enumerate(some):
            x0, y = (i % across) * (len(ages) * cell + 14), (i // across) * (cell + 22)
            for j, a in enumerate(ages):
                p = f"{orig}/{m['id']}.a{a}.png"
                if os.path.exists(p):
                    im.paste(Image.open(p).convert("RGB").resize((cell, cell), Image.LANCZOS), (x0 + j * cell, y))
            d.text((x0 + 4, y + cell + 2), f"{m['id']}  tone {m['wanted_tone']}  {m['origin']}", fill=(200, 206, 218), font=font)
        name = f"{args.out}/sheet-{page // per + 1:02d}.jpg"
        im.save(name, quality=88)
        print(name)
