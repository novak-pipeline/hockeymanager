"""Contact sheets and the finished face pack, for scripts/faces/make-pool.py.

Export writes what the game reads: faces/<id>.a<age>.webp at 256 px with the shirt mask beside it, the same two again in
large/ for the cards and big portraits, and faces.json. A man goes
in only when all four ages passed the mask check, and his skin tone is measured off the picture, not taken from the prompt.
The countries he can come from (`from`) are how he was cast before he was drawn (cast.py), never a guess from the picture.
His 3D head goes beside them in heads/ (src/main/facesArt.ts) when it has been fitted: one shape, a colouring for each age.
"""
import gzip
import importlib.util
import json
import os
import shutil
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont

import cast
from tone import STEPS, skin_lightness, tone_of  # noqa: F401

SIZE = 256
QUALITY = 86
# a 330 px card shows him 620 px wide on a 2x screen; 768 looks the same there and is a third bigger
LARGE = 640
# (below 90 the dark cloth comes out in squares, and a light sweater painted over it shows them)
LARGE_QUALITY = 90
LARGE_MASK = 512

_spec = importlib.util.spec_from_file_location("shirt_mask", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "dev", "faces", "shirt-mask.py"))
masks = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(masks)


def faults(rgb, shirt):
    """What the generator now and then adds to a good portrait: a frame round the picture, white marks or letters at the hem."""
    grey = rgb @ [0.299, 0.587, 0.114]
    h, w = grey.shape
    n = max(2, w // 150)
    upper = grey[:h // 2]
    edges = [(upper[:, :n], upper[:, 4 * n:8 * n]), (upper[:, -n:], upper[:, -8 * n:-4 * n]), (grey[:n], grey[4 * n:8 * n])]
    wrong = ["frame"] if max(abs(np.median(a) - np.median(b)) for a, b in edges) > 20 else []
    at = int(h * 0.86)
    low, on = grey[at:], shirt[at:] > 0
    if on.any() and ((low > low[on].mean() + 90) & on).mean() > 4e-4:
        wrong.append("marks on the shirt")
    return wrong


def look(path):
    """One original: picture, mask layers and what is wrong with it. A shoulder read wrong is tried again with the line of the other one."""
    im, layers, wrong = _look(path, False)
    if "shoulder line" in wrong:
        again = _look(path, True)
        if not again[2]:
            return again
    return im, layers, wrong


def _look(path, twin):
    im = Image.open(path).convert("RGB")
    rgb = np.asarray(im)
    m, collar, shoulder = masks.shirt_mask(rgb, twin)
    wrong = faults(rgb, m)
    if not 0.12 <= m.mean() <= 0.40:
        wrong.append(f"shirt {m.mean():.0%}")
    if collar.sum() < rgb.shape[0] * rgb.shape[1] * 0.0145:
        wrong.append("collar not whole")
    # from the neck out a shoulder only falls: where the mask climbs, it took hair or backdrop for cloth
    line, on = np.argmax(m, axis=0).astype(int), np.nonzero(collar.any(axis=0))[0]
    sides = [line[:on[0]][::-1], line[on[-1] + 1:]] if len(on) else []
    climbs = [np.flatnonzero(np.maximum.accumulate(side) - side > rgb.shape[0] * 0.022) for side in sides]
    if any(len(c) for c in climbs):
        # (close to the neck it is hair on the cloth, or wall taken for it from there out: no other shoulder helps)
        wrong.append("shoulder line" if all(c[0] > rgb.shape[1] * 0.1 for c in climbs if len(c)) else "shoulder line by the neck")
    return im, (m, collar, shoulder), wrong


def check(args, men, orig, _out):
    """Lists the pictures with something wrong, to look at and reject. Not while a run is going: it may be using the file."""
    seen = bad = 0
    for m in men:
        prime = None
        for a in sorted(cast.STAGES, key=lambda s: s != 28):
            p = f"{orig}/{m['id']}.a{a}.png"
            if os.path.exists(p):
                seen += 1
                im, _, wrong = look(p)
                tone = tone_of(np.asarray(im))
                if a == 28:
                    prime = tone
                elif None not in (tone, prime) and abs(tone - prime) > 1:
                    wrong.append(f"skin tone {tone}, at 28 it is {prime}")
                if wrong:
                    bad += 1
                    print(f"{m['id'][4:].lstrip('0')}:{a}  {', '.join(wrong)}", flush=True)
    print(f"{bad} of {seen} pictures")


def all_ages(do, ages):
    """The four ages side by side: packing a picture small takes seconds, and one core of the PC."""
    with ThreadPoolExecutor(4) as four:
        return list(four.map(do, ages))


def write_head(fits, out, man):
    """One man's 3D head for the game, from fit.py's files (`fits`: age -> their common start). Nothing when the prime age is missing."""
    if 28 not in fits or not os.path.exists(fits[28] + ".head.bin"):
        return False
    os.makedirs(out, exist_ok=True)
    ages = {}
    for age, base in fits.items():
        with open(base + ".head.json", encoding="utf-8") as f:
            j = json.load(f)
        ages[str(age)] = {k: j[k] for k in ("tone", "skin", "iris", "hair") if k in j}
    # (exact: his skin stands under the see-through rim too, and the small copies read it)
    all_ages(lambda age: Image.open(fits[age] + ".head.png").resize((384, 384), Image.LANCZOS).save(f"{out}/{man}.a{age}.webp", "WEBP", quality=86, method=6, exact=True), fits)
    with open(fits[28] + ".head.bin", "rb") as f, open(f"{out}/{man}.shape.gz", "wb") as g:
        g.write(gzip.compress(f.read(), 9, mtime=0))
    # (only what is different at his other ages: a beard, a jaw filled out, lids. 16-bit numbers that run over, facesArt.ts shapeAt)
    base = np.fromfile(fits[28] + ".head.bin", "<u2")
    for age, start in fits.items():
        if age == 28:
            continue
        with open(f"{out}/{man}.a{age}.shape.gz", "wb") as g:
            g.write(gzip.compress((np.fromfile(start + ".head.bin", "<u2") - base).astype("<u2").tobytes(), 9, mtime=0))
    with open(f"{out}/{man}.json", "w", encoding="utf-8") as f:
        json.dump({"ages": ages}, f, separators=(",", ":"))
    return True


def levels(mask):
    """Sixteen steps are plenty for a soft edge, and pack to a third."""
    return mask.point(lambda v: round(v / 17) * 17)


def export(args, men, orig, out):
    faces, heads, large = f"{out}/faces", f"{out}/heads", f"{out}/large"
    fits = os.path.join(os.path.dirname(orig), "heads", "fits")  # make-pool.py heads
    with_head = set()
    limit = os.path.join(os.path.dirname(orig), "heads", "held.json")  # measure.py: heads too far from their portraits
    over = {}
    if os.path.exists(limit):
        with open(limit, encoding="utf-8") as f:
            over = json.load(f)
    os.makedirs(faces, exist_ok=True)
    os.makedirs(large, exist_ok=True)
    index = {}
    held, off = [], []
    for m in men:
        paths = {a: f"{orig}/{m['id']}.a{a}.png" for a in cast.STAGES}
        if not all(os.path.exists(p) for p in paths.values()):
            continue
        seen = dict(zip(paths, all_ages(look, paths.values())))
        wrong = [f"{a}: {', '.join(w)}" for a, (_, _, w) in seen.items() if w]
        if wrong:
            held.append(f"{m['id']} ({'; '.join(wrong)})")
            continue

        def small(a):
            im, layers, _ = seen[a]
            stem = f"{faces}/{m['id']}.a{a}"
            k = im.height / 512
            soft = [masks.soft(b, r * k) for b, r in zip(layers, (1.2, 1.0, 2.0))]
            mask = Image.merge("RGB", soft)
            levels(mask.resize((SIZE, SIZE), Image.LANCZOS)).save(stem + ".mask.png", optimize=True)
            im.resize((SIZE, SIZE), Image.LANCZOS).save(stem + ".webp", "WEBP", quality=QUALITY, method=6)
            stem = f"{large}/{m['id']}.a{a}"
            levels(mask.resize((LARGE_MASK, LARGE_MASK), Image.LANCZOS)).save(stem + ".mask.webp", "WEBP", lossless=True, quality=100, method=6)
            im.resize((LARGE, LARGE), Image.LANCZOS).save(stem + ".webp", "WEBP", quality=LARGE_QUALITY, method=6)

        all_ages(small, seen)
        tone = tone_of(np.asarray(seen[28][0]))
        if tone is None:
            held.append(f"{m['id']} (no skin found)")
            continue
        if abs(tone - m["wanted_tone"]) > 1:
            off.append(f"{m['id']}: cast as {m['wanted_tone']}, measured {tone}")
        if m["id"] not in over and write_head({a: f"{fits}/{m['id']}.a{a}" for a in cast.STAGES if os.path.exists(f"{fits}/{m['id']}.a{a}.head.png")}, heads, m["id"]):
            with_head.add(m["id"])
        index[m["id"]] = {"tone": tone, "hair": "none" if "shaved head" in m["hair"]["28"] else m["hair_class"], "stages": list(cast.STAGES), "from": cast.lands_of(m)}
    # the index says what ships: anything else left in the folder is from an older cast
    for folder in (faces, large):
        for name in os.listdir(folder):
            if name.split(".")[0] not in index and not name.startswith("nobody."):  # (nobody.py's silhouette)
                os.remove(f"{folder}/{name}")
    for name in os.listdir(heads) if os.path.isdir(heads) else []:
        if name.split(".")[0] not in with_head:
            os.remove(f"{heads}/{name}")
    with open(f"{out}/faces.json.tmp", "w", encoding="utf-8") as f:
        json.dump({"version": 1, "faces": index}, f, separators=(",", ":"))
    shutil.move(f"{out}/faces.json.tmp", f"{out}/faces.json")
    size = sum(e.stat().st_size for folder in (faces, large) for e in os.scandir(folder))
    print(f"{len(index)} men exported, {size / 1e6:.1f} MB ({size / max(1, len(index)) / 1024:.0f} KB a man); held back by the checks: {len(held)}; {len(with_head)} with a 3D head")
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
