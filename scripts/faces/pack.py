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

_spec = importlib.util.spec_from_file_location("shirt_mask", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dev", "faces", "shirt-mask.py"))
masks = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(masks)


def lightness(rgb):
    c = np.asarray(rgb, float) / 255
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    y = c @ np.array([0.2126, 0.7152, 0.0722])
    return 116 * np.cbrt(y) - 16


def skin_lightness(rgb):
    """How light his skin is (CIE L*): forehead and cheeks, without hair, beard, eyes, shade or shine."""
    rgb = np.asarray(Image.fromarray(rgb).resize((512, 512), Image.LANCZOS))
    a = rgb[102:256, 184:328].reshape(-1, 3).astype(float)
    a = a[(a[:, 0] > a[:, 2] + 12) & (a[:, 0] >= a[:, 1])]
    if len(a) < 2000:
        return None
    light = lightness(a)
    # the dark heap (hair, brows, beard, shade) and the light one (skin): Otsu's cut between them
    n, edge = np.histogram(light, 64, (0, 100))
    mid = (edge[:-1] + edge[1:]) / 2
    below, total = np.cumsum(n), np.cumsum(n * mid)
    with np.errstate(divide="ignore", invalid="ignore"):
        gap = below * (below[-1] - below) * (total / below - (total[-1] - total) / (below[-1] - below)) ** 2
    lit = light[light > edge[int(np.nanargmax(gap)) + 1]]
    # under the middle of the skin: dark skin shines, and the shine is what made it read too light
    return float(np.percentile(lit, 35))


# Where one tone ends and the next begins, in the studio light of these portraits, which is brighter than the flat
# swatches. Set by eye on the 16 portraits there were on 2026-12-23, which covered tones 0 to 6; the last step is a
# guess until a man of tone 7 has been made. Check against the first batch.
STEPS = (73.9, 69.2, 65.0, 61.5, 58.5, 50.0, 38.0)


def tone_of(rgb):
    light = skin_lightness(rgb)
    return None if light is None else sum(light < s for s in STEPS)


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
    held, off = [], []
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
        tone = tone_of(np.asarray(seen[28][0]))
        if tone is None:
            held.append(f"{m['id']} (no skin found)")
            continue
        if abs(tone - m["wanted_tone"]) > 1:
            off.append(f"{m['id']}: cast as {m['wanted_tone']}, measured {tone}")
        index[m["id"]] = {"tone": tone, "hair": "none" if "shaved head" in m["hair"]["28"] else m["hair_class"], "stages": list(cast.STAGES)}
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
    if off:
        print(f"look at these {len(off)}, the picture is more than one tone from the cast (the measured one is used):")
        for line in off:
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
