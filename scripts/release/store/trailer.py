"""
The store trailer, cut from a list: film clips and real screens, a short line on some, the title at the end. No sound track at all.

  python scripts/release/store/trailer.py <cut.json> <out.mp4> <folder with clips and pictures> [more folders]

cut.json: [{"clip": file, "from": s, "secs": s, "crop": [x, y, w, h]?} | {"still": file, "secs": s, "to": [cx, cy, zoom]} | {"title": true, "secs": s}], each with an
optional "line". A still moves slowly from the whole screen to `to`. Beside the film it writes <out>-sheet.jpg, one picture a shot.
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

W, H, FPS = 1920, 1080, 30
INK, GOLD = (13, 15, 20), (246, 190, 84)
cut, out, dirs = json.load(open(sys.argv[1], encoding="utf-8")), sys.argv[2], sys.argv[3:]


def find(name):
    return next(p for p in (os.path.join(d, name) for d in dirs) if os.path.exists(p))


def line_layer(text):
    im = Image.new("RGBA", (W, H))
    d, f = ImageDraw.Draw(im), ImageFont.truetype(FONT, 76)
    w = d.textlength(text, font=f)
    y = H - 208
    d.rectangle([0, y, 120 + w + 56, y + 124], fill=INK + (235,))
    d.rectangle([0, y, 14, y + 124], fill=GOLD + (255,))
    d.text((120, y + 62), text, font=f, fill=(255, 255, 255, 255), anchor="lm")
    return np.asarray(im).astype(np.float32)


def title_frame():
    im = Image.new("RGB", (W, H), INK)
    d = ImageDraw.Draw(im)
    d.text((W / 2, 455), "DYNASTY", font=ImageFont.truetype(FONT, 300), fill=GOLD, anchor="mm")
    d.text((W / 2, 680), "HOCKEY MANAGER", font=ImageFont.truetype(FONT, 146), fill=(255, 255, 255), anchor="mm")
    return np.asarray(im)


def frames(s):
    n = round(s["secs"] * FPS)
    if s.get("title"):
        im = title_frame()
        yield from (im for _ in range(n))
    elif "still" in s:
        im = np.asarray(Image.open(find(s["still"])).convert("RGB"))
        assert im.shape == (H, W, 3), (s["still"], im.shape)
        cx, cy, z1 = s["to"]
        for i in range(n):
            t = i / max(1, n - 1)
            z = 1 + (z1 - 1) * t * t * (3 - 2 * t)
            # the window slides toward (cx, cy) as it closes, and never leaves the picture
            x, y = (W - W / z) * cx, (H - H / z) * cy
            yield cv2.warpAffine(im, np.float32([[z, 0, -x * z], [0, z, -y * z]]), (W, H), flags=cv2.INTER_CUBIC)
    else:
        x, y, w, h = s.get("crop", [0, 0, W, H])
        p = subprocess.Popen(["ffmpeg", "-v", "error", "-ss", str(s["from"]), "-i", find(s["clip"]), "-an", "-frames:v", str(n), "-vf",
                              f"crop={w}:{h}:{x}:{y},scale={W}:{H}:flags=lanczos,fps={FPS}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
        got = 0
        while got < n and len(b := p.stdout.read(W * H * 3)) == W * H * 3:
            got += 1
            yield np.frombuffer(b, np.uint8).reshape(H, W, 3)
        p.stdout.close()
        p.wait()
        assert got == n, f"{s['clip']} ran out: {got} of {n} frames"


enc = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-an", "-c:v", "libx264", "-threads", "6",
                        "-preset", "slow", "-crf", "16", "-maxrate", "24M", "-bufsize", "48M", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                        "-vf", "scale=out_color_matrix=bt709", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
stills = []
for k, s in enumerate(cut):
    n, layer = round(s["secs"] * FPS), line_layer(s["line"]) if s.get("line") else None
    for i, f in enumerate(frames(s)):
        if layer is not None:
            a = layer[..., 3:] / 255 * min(1, max(0, (i - 6) / 8))
            f = (f * (1 - a) + layer[..., :3] * a).astype(np.uint8)
        if k == len(cut) - 1:
            f = (f * min(1, i / 10)).astype(np.uint8)
        if i == int(n * 0.6):
            stills.append(Image.fromarray(f).resize((480, 270), Image.LANCZOS))
        enc.stdin.write(np.ascontiguousarray(f).tobytes())
enc.stdin.close()
assert enc.wait() == 0
sheet = Image.new("RGB", (480 * 4 + 15, 275 * -(-len(stills) // 4)), INK)
for i, im in enumerate(stills):
    sheet.paste(im, (i % 4 * 485, i // 4 * 275))
sheet.save(os.path.splitext(out)[0] + "-sheet.jpg", quality=90)
print(out, sum(round(s["secs"] * FPS) for s in cut) / FPS, "s")
