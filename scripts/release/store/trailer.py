"""
The store trailer: every cut lands on a beat of the song, 1080p at 60 frames a second.

  python scripts/release/store/trailer.py <cut.json> <song.wav> <out.mp4> <folder with clips> [more folders] [--draft]

cut.json: {"length": s, "beats": [s, ...], "shots": [{"name", "to": the number of the beat it ends on (null = the end), "clip": file, "from": s,
  "view": [[s, cx, cy, width], ...], "line": words, "goes_on": 1 (the same words as the shot before: they stay), "top": 1 (the words at the top), "title": "short" | "end", "pic": the cover's picture, "lay": where it is cut and where the name stands}]}
  "ui": 1 = a screen of the app: it fills the top 800 lines and fades into the night, and the words have the dark band below to themselves. "focus": [[[s, x0, y0, x1, y1, on], ...], ...]
  = parts of the clip that stay sharp and bright (one row of times each, `on` from 0 to 1) while the rest falls out of focus and dark. "speed": 1.5 plays the clip faster.
  `view` moves the frame over the clip: at s seconds into the shot its middle is at (cx, cy) and it is `width` wide, all as parts of the clip's picture. A view is
  never closer than the clip's own pixels, so film the app at 3840 x 2160 for a move in to half. `see`, `faces` and `arms` are notes for the person who films.
Writes <out>, <out>-small.mp4 (under 30 MB), <out>-sheet.jpg (a picture every half second) and <out>-shots.txt (the shot list with its times).
--draft: a missing clip becomes a slate with its name, a 30-frame clip or a short one is let through, and only a quick small file is made.
"""
import json
import os
import subprocess
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from capsules import FONT  # noqa: E402
from scene import card, dress  # noqa: E402

W, H, FPS = 1920, 1080, 60
NIGHT, ICE, AMBER = (10, 15, 24), (233, 242, 248), (255, 182, 72)      # the app's own colours
draft = "--draft" in sys.argv
cutfile, song, out, *dirs = [a for a in sys.argv[1:] if a != "--draft"]
cut = json.load(open(cutfile, encoding="utf-8"))
base = os.path.splitext(out)[0]


def find(name):
    return next((p for p in (os.path.join(d, name) for d in dirs) if os.path.exists(p)), None)


STAGE, FADE = 800, 56      # a screen of the app: this many lines, then into the night


def track(keys, t):
    """The row of numbers at t seconds: eased from one key to the next, still before the first and after the last."""
    if t <= keys[0][0]:
        return keys[0][1:]
    for a, b in zip(keys, keys[1:]):
        if t < b[0]:
            e = ease((t - a[0]) / (b[0] - a[0]))
            return [p + (q - p) * e for p, q in zip(a[1:], b[1:])]
    return keys[-1][1:]


def spotlight(f, s, t, now, w, h):
    """The one thing that matters stays sharp; the rest is blurred and dark. `now` is the view the picture was cut with."""
    cx, cy, k = now
    z = W / (k * w)
    mask, most = np.zeros(f.shape[:2], np.float32), 0
    for keys in s["focus"]:
        x0, y0, x1, y1, on = track(keys, t)
        if on < .01:
            continue
        most = max(most, on)
        a = [round(v) for v in ((x0 - cx) * w * z + W / 2, (y0 - cy) * h * z + STAGE / 2, (x1 - cx) * w * z + W / 2, (y1 - cy) * h * z + STAGE / 2)]
        one = np.zeros_like(mask)
        cv2.rectangle(one, (a[0] - 14, a[1] - 14), (a[2] + 14, a[3] + 14), float(on), -1)
        mask = np.maximum(mask, one)
    if most == 0:
        return f
    mask = cv2.GaussianBlur(mask, (0, 0), 9)[..., None]
    soft = cv2.resize(cv2.GaussianBlur(cv2.resize(f, (W // 4, STAGE // 4), interpolation=cv2.INTER_AREA), (0, 0), 2.2), (W, STAGE), interpolation=cv2.INTER_LINEAR)
    back = f * (1 - most) + soft * (most * .34)
    return np.clip(f * mask + back * (1 - mask), 0, 255).astype(np.uint8)


def ease(t):
    t = min(1, max(0, t))
    return t * t * t * (t * (6 * t - 15) + 10)


def caption(text):
    """One style for all: ice-white letters on night blue at the lower left, a thin amber edge."""
    f = ImageFont.truetype(FONT, 84)
    w = round(f.getlength(text))
    im = Image.new("RGBA", (w + 14 + 44 + 48, 128), NIGHT + (255,))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, 7, 128], fill=AMBER + (255,))
    d.text((58, 65), text, font=f, fill=ICE + (255,), anchor="lm")
    return np.asarray(im).astype(np.float32)


def put_caption(f, layer, i, top=False):
    """It comes out from its amber edge in a fifth of a second and leaves with the cut."""
    w = round(14 + (layer.shape[1] - 14) * ease(i / 13))
    x, y = 96, 96 if top else H - 96 - layer.shape[0]
    part, a = layer[:, :w, :3], layer[:, :w, 3:] / 255
    f = f.copy()
    f[y:y + layer.shape[0], x:x + w] = f[y:y + layer.shape[0], x:x + w] * (1 - a) + part * a
    return f


def title(s, n):
    """The lamps come on with the beat: the card starts bright and a little close, settles, then drifts in slowly. The last one stands still and ends on it.
    With a `pic` it is the store cover's own scene, laid out like a capsule (scene.py, dress): the empty arena first, the man and the Cup at the end."""
    end = s["title"] == "end"
    path = find(s["pic"]) if "pic" in s else None
    assert draft or path or "pic" not in s, f"no picture for {s['name']}"
    still = np.asarray(dress(path, round(W * 1.25), round(H * 1.25), s["lay"], "forged") if path else card(round(W * 1.25), round(H * 1.25)))
    for i in range(n):
        z = 1 + .10 * (1 - ease(i / 12)) + .03 * ease(i / max(1, n - (60 if end else 1)))
        k = z * W / still.shape[1]
        f = cv2.warpAffine(still, np.float32([[k, 0, W / 2 - k * still.shape[1] / 2], [0, k, H / 2 - k * still.shape[0] / 2]]), (W, H), flags=cv2.INTER_AREA if k < .85 else cv2.INTER_LINEAR)
        flash = 1 + 1.1 * (1 - ease(i / 14))
        if s.get("again") and i >= round(s["again"] * FPS):
            flash = max(flash, 1 + .6 * (1 - ease((i - s["again"] * FPS) / 24)))
        yield f if flash < 1.004 else np.clip(f * flash, 0, 255).astype(np.uint8)


def slate(s, n):
    im = Image.new("RGB", (W, H), (46, 48, 56))
    d = ImageDraw.Draw(im)
    d.text((W / 2, 420), s["name"].upper(), font=ImageFont.truetype(FONT, 150), fill=ICE, anchor="mm")
    words, lines = s.get("see", "").split(), [""]
    for w in words:
        lines = lines[:-1] + [lines[-1] + " " + w] if len(lines[-1]) < 60 else lines + [w]
    d.text((W / 2, 640), "\n".join(lines), font=ImageFont.truetype(FONT, 48), fill=(180, 180, 186), anchor="mm", align="center")
    im = np.asarray(im)
    yield from (im for _ in range(n))


def clip(s, n):
    path = find(s["clip"])
    if path is None:
        assert draft, f"no clip for {s['name']}: {s['clip']}"
        yield from slate(s, n)
        return
    v = cv2.VideoCapture(path)
    w, h, r = int(v.get(3)), int(v.get(4)), v.get(5)
    v.release()
    assert draft or abs(r - FPS) < .1, f"{s['clip']} has {r} frames a second"
    view = s.get("view", [[0, .5, .5, 1]])
    tall = STAGE if s.get("ui") else H
    for t, cx, cy, k in view:
        hk = k * w * tall / W / h
        assert k * w >= W - 1, f"{s['name']}: a view {k * w:.0f} pixels wide would be blown up"
        assert k / 2 <= cx + 1e-6 and cx <= 1 - k / 2 + 1e-6 and hk / 2 <= cy + 1e-6 and cy <= 1 - hk / 2 + 1e-6, f"{s['name']}: view {cx, cy, k} leaves the picture"
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", str(s.get("from", 0)), "-i", path, "-an", "-frames:v", str(n), "-vf", f"setpts=PTS/{s.get('speed', 1)},fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
    f = None
    for i in range(n):
        b = p.stdout.read(w * h * 3)
        if len(b) == w * h * 3:
            f = np.frombuffer(b, np.uint8).reshape(h, w, 3)
        else:
            assert draft and f is not None, f"{s['clip']} ran out: {i} of {n} frames"
        t = i / FPS
        cx, cy, k = now = track(view, t)
        if (w, h) == (W, H) and k == 1 and not s.get("ui"):
            yield f
            continue
        z = W / (k * w)
        # (shrinking: soften first by as much as it shrinks, or thin lines crawl)
        g = cv2.GaussianBlur(f, (0, 0), .42 * (1 / z - .6)) if z < .8 else f
        g = cv2.warpAffine(g, np.float32([[z, 0, W / 2 - cx * w * z], [0, z, tall / 2 - cy * h * z]]), (W, tall), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        if s.get("ui"):
            g = spotlight(g, s, t, now, w, h) if s.get("focus") else g
            full = np.full((H, W, 3), NIGHT, np.uint8)
            dark = np.clip((STAGE - np.arange(STAGE, dtype=np.float32)) / FADE, 0, 1)[:, None, None]
            full[:STAGE] = g * dark + np.float32(NIGHT) * (1 - dark)
            g = full
        yield g
    p.stdout.close()
    p.kill()
    p.wait()


ends = [round((cut["length"] if s["to"] is None else cut["beats"][s["to"]]) * FPS) for s in cut["shots"]]
starts = [0] + ends[:-1]
assert all(b > a for a, b in zip(starts, ends)), "a shot ends before it begins"
V = ["-map_metadata", "-1", "-c:v", "libx264", "-threads", "6", "-pix_fmt", "yuv420p", "-g", "120", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]
A = ["-c:a", "aac", "-ar", "48000", "-movflags", "+faststart"]
quality = ["-preset", "veryfast", "-crf", "24"] if draft else ["-preset", "slow", "-crf", "15", "-maxrate", "40M", "-bufsize", "60M"]
enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-i", song, "-map", "0:v", "-map", "1:a", "-map_metadata", "-1", "-map_chapters", "-1",
                        "-vf", "scale=out_color_matrix=bt709:out_range=tv", *V, *quality, *A, "-b:a", "320k", "-t", str(ends[-1] / FPS), out], stdin=subprocess.PIPE)
tiles, text = [], []
for s, a, b in zip(cut["shots"], starts, ends):
    n, layer = b - a, caption(s["line"]) if s.get("line") else None
    if layer is not None:
        assert layer.shape[1] < W - 192 and n / FPS >= 2 * len(s["line"].split()) / 4.5 or s.get("goes_on") or draft, f"too long to read twice: {s['line']}"
    notes = "; ".join(f"{k}: {s[k]}" for k in ("faces", "arms") if k in s)
    text.append(f"{a / FPS:6.2f}  {n / FPS:5.2f} s  {s['name']:<13} {s.get('line', ''):<32} {s.get('see', 'the logo')}{'  [' + notes + ']' if notes else ''}")
    for i, f in enumerate(title(s, n) if "title" in s else clip(s, n)):
        if layer is not None:
            f = put_caption(f, layer, i + (99 if s.get("goes_on") else 0), s.get("top", False))
        if (a + i) % (FPS // 2) == 0:
            tiles.append(Image.fromarray(f).resize((320, 180), Image.LANCZOS))
        enc.stdin.write(np.ascontiguousarray(f).tobytes())
enc.stdin.close()
assert enc.wait() == 0
sheet = Image.new("RGB", (8 * 324, 184 * -(-len(tiles) // 8)), NIGHT)
for i, im in enumerate(tiles):
    sheet.paste(im, (i % 8 * 324, i // 8 * 184))
sheet.save(base + "-sheet.jpg", quality=88)
open(base + "-shots.txt", "w", encoding="utf-8").write("\n".join(text) + "\n")
if not draft:
    # two passes to a size: 29 MB with 160k of sound
    rate = f"{int(28.5e6 * 8 / (ends[-1] / FPS) - 170e3)}"
    log = base + "-pass"
    for k, tail in ((1, ["-an", "-f", "null", "-"]), (2, [*A, "-b:a", "160k", base + "-small.mp4"])):
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", out, *V, "-preset", "slow", "-b:v", rate, "-maxrate", "9M", "-bufsize", "12M", "-pass", str(k), "-passlogfile", log, *tail], check=True)
    for e in ("-0.log", "-0.log.mbtree"):
        os.path.exists(log + e) and os.remove(log + e)
    assert os.path.getsize(base + "-small.mp4") < 30e6
print("\n".join(text))
print(out, f"{ends[-1] / FPS:.2f} s, {len(cut['shots'])} shots")
