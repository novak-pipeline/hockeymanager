"""More room round the chosen cover picture, for the tall and the very wide Steam sizes: the picture itself stays pixel for pixel, only what lies outside its edges is painted new.
  python scripts/release/store/cover-extend.py <picture.png> <out folder> [seeds, e.g. 1,2] [tall,wide,hero]
Needs a local ComfyUI on port 8188 with Qwen-Image-Edit 2511. Writes <out>/<kind>_<seed>.png.
Seed 0 needs no ComfyUI: a stand-in with its edges smeared outward, to try the layouts on.
 Our own generated picture is the only input."""
import json
import os
import sys
import time
import urllib.request
import uuid

import cv2
import numpy as np

HOST = "http://127.0.0.1:8188"
SCENE = (" Same dark ice hockey arena, same cold white floodlights in haze, same faint amber glow on the right, same small silver and gold confetti in the air, same film grain. Seamless, one photograph. "
         "No other person near him, no text, no letters, no logos, no adverts.")
MAN = "The man's plain black hockey sweater goes on straight down to his hips, with one slate grey band edged by thin white lines near the hem, then plain black hockey pants. "
LOW = "the full stands carry on down to the bottom edge, rows of spectators in deep shadow, out of focus, darker and darker towards the bottom, almost black there. No ice, no rink boards, nothing white or bright low down."
# canvas size, how big the picture stands on it, where its top left corner is, and what is out there
KINDS = {
    "tall": dict(size=(960, 1520), scale=1, at=(-790, 300), say="Fill the flat grey areas above and below. Above: the dark arena roof, black air and haze with a little confetti. Below: " + MAN + "Behind him low down: " + LOW),
    "wide": dict(size=(1856, 1136), scale=1, at=(0, 150), say="Fill the flat grey areas above and below. Above: the dark arena roof, black air and haze with a little confetti. Below: " + MAN + "Behind him: " + LOW),
    "hero": dict(size=(2048, 664), scale=.317, at=(615, 231), say="Fill the flat grey area all round so that it becomes one very wide view of the arena, the man small in the middle. Left and right: the dark, full stands of the arena curve round, out of focus, floodlights "
                 "in the haze, confetti. The amber glow on the right spreads wide and faint along the whole right side and dies away softly. Above: the dark arena roof. Below: " + MAN + "Dark ice and rink glass low down."),
}


def send(path, data, kind):
    r = urllib.request.Request(HOST + path, data=data, headers={"Content-Type": kind})
    return json.loads(urllib.request.urlopen(r).read())


def match(pic, new, ins, d):
    """The new paint takes the picture's tone where they meet, and its own again further away: no step at the old edge."""
    def b(a, s):        # (a wide blur, made small: no kernel edge to be seen)
        h, w = a.shape[:2]
        k = max(1, int(s // 6))
        q = cv2.resize(a, (w // k, h // k), interpolation=cv2.INTER_AREA)
        return cv2.resize(cv2.GaussianBlur(q, (0, 0), s / k, borderType=cv2.BORDER_REPLICATE), (w, h), interpolation=cv2.INTER_LINEAR)
    out = cv2.distanceTransform((~ins).astype(np.uint8), cv2.DIST_L2, 5)
    # (the plain background only: the Cup's rim, the sweater's lines and the confetti would throw their light into it)
    plain = ((pic.max(-1) < 90) | ~ins) & ((new.max(-1) < 90) | ins)
    i, o = (ins & (d < 24) & plain).astype(np.float32), (~ins & (out < 24) & plain).astype(np.float32)
    a, z = (b(q * m[..., None], 45) / np.maximum(b(m, 45), 1e-3)[..., None] for q, m in ((pic, i), (new, o)))
    off = np.clip(a - z, -14, 14) * np.clip(np.minimum(b(i, 45), b(o, 45)) / .02, 0, 1)[..., None]
    m = (~ins & (out < 24)).astype(np.float32)
    far = b(off * m[..., None], 90) / np.maximum(b(m, 90), 1e-3)[..., None]         # carried outward from the edge
    return np.clip(new + far * (np.exp(-out / 140.) * np.clip(1 - d / 40, 0, 1))[..., None], 0, 255)


def upload(name, im):
    b = uuid.uuid4().hex
    body = (f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\nContent-Type: image/png\r\n\r\n').encode() + cv2.imencode(".png", im)[1].tobytes()
    body += f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'.encode()
    return send("/upload/image", body, f"multipart/form-data; boundary={b}")["name"]


def paint(canvas, mask, words, seed, no=""):
    g = {
        "unet": ("UNETLoader", dict(unet_name="qwen_image_edit_2511_fp8mixed.safetensors", weight_dtype="default")),
        "clip": ("CLIPLoader", dict(clip_name="qwen_2.5_vl_7b_fp8_scaled.safetensors", type="qwen_image", device="default")),
        "vae": ("VAELoader", dict(vae_name="qwen_image_vae.safetensors")),
        "msa": ("ModelSamplingAuraFlow", dict(model=["unet", 0], shift=3.1)),
        "dd": ("DifferentialDiffusion", dict(model=["msa", 0])),
        "im": ("LoadImage", dict(image=upload("cover_canvas.png", canvas))),
        "mk": ("LoadImageMask", dict(image=upload("cover_mask.png", cv2.cvtColor(mask, cv2.COLOR_GRAY2BGR)), channel="red")),
        "pos": ("TextEncodeQwenImageEditPlus", dict(clip=["clip", 0], prompt=words, vae=["vae", 0], image1=["im", 0])),
        "neg": ("TextEncodeQwenImageEditPlus", dict(clip=["clip", 0], prompt=no + "grey area, border, frame, text, letters, logo, second man, extra arms", vae=["vae", 0], image1=["im", 0])),
        "enc": ("VAEEncode", dict(pixels=["im", 0], vae=["vae", 0])),
        "lat": ("SetLatentNoiseMask", dict(samples=["enc", 0], mask=["mk", 0])),
        "ks": ("KSampler", dict(model=["dd", 0], positive=["pos", 0], negative=["neg", 0], latent_image=["lat", 0], seed=seed, steps=30, cfg=4.0, sampler_name="euler", scheduler="simple", denoise=1.0)),
        "dec": ("VAEDecode", dict(samples=["ks", 0], vae=["vae", 0])),
        "save": ("SaveImage", dict(images=["dec", 0], filename_prefix="cover_ext")),
    }
    pid = send("/prompt", json.dumps({"prompt": {k: {"class_type": c, "inputs": i} for k, (c, i) in g.items()}}).encode(), "application/json")["prompt_id"]
    while True:
        h = json.loads(urllib.request.urlopen(HOST + "/history/" + pid).read()).get(pid)
        if h and h["status"].get("status_str") == "error":
            raise RuntimeError(json.dumps(h["status"])[:1500])
        if h and h["outputs"]:
            f = h["outputs"]["save"]["images"][0]
            raw = urllib.request.urlopen(f"{HOST}/view?filename={f['filename']}&subfolder={f['subfolder']}&type=output").read()
            return cv2.imdecode(np.frombuffer(raw, np.uint8), 1)
        time.sleep(1)


if __name__ == "__main__":
    src, out = cv2.imread(sys.argv[1]), sys.argv[2]
    seeds = [int(x) for x in (sys.argv[3] if len(sys.argv) > 3 else "1").split(",")]
    os.makedirs(out, exist_ok=True)
    for seed in seeds:
        for kind in (sys.argv[4].split(",") if len(sys.argv) > 4 else KINDS):
            k, t0 = KINDS[kind], time.time()
            W, H = k["size"]
            m = np.float32([[k["scale"], 0, k["at"][0]], [0, k["scale"], k["at"][1]]])
            pic = cv2.warpAffine(src, m, (W, H), flags=cv2.INTER_AREA, borderValue=(128, 128, 128))
            inside = cv2.warpAffine(np.full(src.shape[:2], 255, np.uint8), m, (W, H), flags=cv2.INTER_NEAREST)
            # the new paint reaches a little into the picture, where it is melted into the old
            inside = cv2.copyMakeBorder(inside, 1, 1, 1, 1, cv2.BORDER_REPLICATE)
            d = cv2.distanceTransform(inside, cv2.DIST_L2, 5)[1:-1, 1:-1]
            edge = 28 if k["scale"] == 1 else 14
            if not seed:
                x0, y0 = np.maximum(np.int32(k["at"]), 0)
                x1, y1 = np.minimum(np.int32(k["at"]) + np.int32(np.float32(src.shape[1::-1]) * k["scale"]), (W, H))
                cv2.imwrite(f"{out}/{kind}_0.png", cv2.copyMakeBorder(pic[y0:y1, x0:x1], y0, H - y1, x0, W - x1, cv2.BORDER_REPLICATE))
                continue
            new = paint(pic, ((d < edge) * 255).astype(np.uint8), k["say"] + SCENE + " Keep the man, his face, his hands and the trophy exactly as they are.", seed, "" if kind == "hero" else "white ice, rink boards, bright floor, ")
            new = cv2.resize(new, (W, H)).astype(np.float32)
            cv2.imwrite(f"{out}/{kind}_{seed}_raw.png", new.astype(np.uint8))
            new = match(pic.astype(np.float32), new, inside[1:-1, 1:-1] > 0, d)
            keep = np.clip((d - 2) / (edge - 2), 0, 1)[..., None]
            keep = keep * keep * (3 - 2 * keep)
            cv2.imwrite(f"{out}/{kind}_{seed}.png", (pic * keep + new * (1 - keep)).round().clip(0, 255).astype(np.uint8))
            print(kind, seed, f"{time.time() - t0:.0f} s", flush=True)
