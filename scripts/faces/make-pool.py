"""Makes the built-in face pool with the local Qwen models (docs/FACES-AND-CRESTS.md). Unattended; stops and continues.

    PY=K:/facegen-lab/ComfyUI_windows_portable/python_embeded/python.exe
    $PY -s scripts/faces/make-pool.py run --count 120            # men 1..120, every age; skips what is there
    $PY -s scripts/faces/make-pool.py run --count 2400 --hours 8 # a night's worth, then stops; run it again to go on
    $PY -s scripts/faces/make-pool.py status --count 2400        # done, left, seconds per picture, disk
    $PY -s scripts/faces/make-pool.py sheet --count 120          # contact sheets, one row a man
    $PY -s scripts/faces/make-pool.py reject 17 "waxy"           # man 17 is recast on the next run
    $PY -s scripts/faces/make-pool.py reject 17:55 "other man"   # only that age is made again
    $PY -s scripts/faces/make-pool.py fronts --who 17,17:55      # flat front, three-quarter and side view of man 17
    $PY -s scripts/faces/make-pool.py export --count 120         # -> $FACE_LAB/export, what the game and the package read

Everything lives in $FACE_LAB/pool (default K:/facegen-lab/pool), outside the public repo: orig/ the full-size
pictures, meta/ the prompt, seed and settings of each. To stop early: Ctrl-C, or create pool/STOP; the picture being
made is finished first. It starts its own ComfyUI on 127.0.0.1:8231 at low priority and stops only that one. It waits
while other programs use more than 60 % of the GPU, while another ComfyUI runs, or while memory is short.

--models <dir> reads the model files from another disk (the lab is on a slow USB drive: copy them to an SSD first, or
every start takes several minutes).
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cast  # noqa: E402

LAB = os.environ.get("FACE_LAB", "K:/facegen-lab").replace("\\", "/")
POOL = f"{LAB}/pool"
ORIG, META, EXPORT = f"{POOL}/orig", f"{POOL}/meta", f"{LAB}/export"
PORTABLE = f"{LAB}/ComfyUI_windows_portable"
PORT = 8231
HOST = f"http://127.0.0.1:{PORT}"
SIZE = 1024
STEPS = {"t2i": 24, "edit": 20}
CFG = 4.0
# how each age is made: from which picture, with the man at 28 beside it as a second reference
STEPS_OF_AGE = ((20, 28), (36, 28), (46, 36), (55, 46))
CHUNK = 24


def write_json(path, value):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(value, f, indent=1, ensure_ascii=False)
    os.replace(tmp, path)


def read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


# ─── sharing the machine ───

def quiet(cmd):
    return subprocess.run(cmd, capture_output=True, text=True, creationflags=subprocess.CREATE_NO_WINDOW).stdout


def others_gpu(mine):
    """GPU use of everything but our own process, in percent."""
    total = 0
    for line in quiet(["nvidia-smi", "pmon", "-c", "1"]).splitlines():
        p = line.split()
        if len(p) > 3 and p[0] == "0" and p[1].isdigit() and int(p[1]) != mine and p[3].isdigit():
            total += int(p[3])
    return total


def other_comfy(mine):
    out = quiet(["powershell", "-NoProfile", "-Command",
                 "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -match 'ComfyUI.main\\.py' } | ForEach-Object { $_.ProcessId }"])
    return [int(x) for x in out.split() if x.isdigit() and int(x) != mine]


def free_ram_gb():
    import ctypes

    class Status(ctypes.Structure):
        _fields_ = [("length", ctypes.c_ulong), ("load", ctypes.c_ulong)] + [(n, ctypes.c_ulonglong) for n in ("total", "avail", "ptotal", "pavail", "vtotal", "vavail", "x")]
    s = Status()
    s.length = ctypes.sizeof(s)
    ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(s))
    return min(s.avail, s.pavail) / 2**30


def wait_for_room(mine, need_ram):
    said = False
    while not os.path.exists(f"{POOL}/STOP"):
        gpu, comfy, ram = others_gpu(mine), other_comfy(mine), free_ram_gb()
        if gpu <= 60 and not comfy and ram >= need_ram:
            return
        if not said:
            print(f"waiting: others use {gpu} % of the GPU, other ComfyUI {comfy or 'none'}, {ram:.0f} GB memory free", flush=True)
            said = True
        time.sleep(20)


# ─── ComfyUI ───

def stop_leftover():
    """A run that was killed outright leaves its ComfyUI behind: end that one, by its PID and only if it is on our port."""
    try:
        with open(f"{POOL}/comfy.pid") as f:
            pid = int(f.read())
    except (OSError, ValueError):
        return
    line = quiet(["powershell", "-NoProfile", "-Command", f"(Get-CimInstance Win32_Process -Filter 'ProcessId={pid}').CommandLine"])
    if "main.py" in line and f"--port {PORT}" in line:
        quiet(["taskkill", "/F", "/PID", str(pid)])


class Server:
    def __init__(self, models):
        self.proc = None
        self.models = models

    def start(self):
        for d in ("comfy-out", "comfy-tmp", "comfy-user", "logs"):
            os.makedirs(f"{POOL}/{d}", exist_ok=True)
        paths = f"{POOL}/models.yaml"
        with open(paths, "w", encoding="utf-8") as f:
            f.write(f"pool:\n    base_path: {self.models}\n    diffusion_models: .\n    text_encoders: .\n    vae: .\n    is_default: true\n")
        stop_leftover()
        wait_for_room(-1, 14)
        log = open(f"{POOL}/logs/comfy.log", "w", encoding="utf-8")
        self.proc = subprocess.Popen(
            [f"{PORTABLE}/python_embeded/python.exe", "-s", "ComfyUI/main.py", "--listen", "127.0.0.1", "--port", str(PORT), "--disable-auto-launch", "--offline", "--disable-metadata",
             "--reserve-vram", "2", "--disable-pinned-memory", "--fast-disk", "--cache-classic", "--extra-model-paths-config", paths,
             "--output-directory", f"{POOL}/comfy-out", "--temp-directory", f"{POOL}/comfy-tmp", "--user-directory", f"{POOL}/comfy-user", "--database-url", f"sqlite:///{POOL}/comfy.db"],
            cwd=PORTABLE, stdout=log, stderr=log, creationflags=subprocess.BELOW_NORMAL_PRIORITY_CLASS | subprocess.CREATE_NO_WINDOW)
        with open(f"{POOL}/comfy.pid", "w") as f:
            f.write(str(self.proc.pid))
        for _ in range(300):
            if self.proc.poll() is not None:
                raise RuntimeError(f"ComfyUI stopped while starting, see {POOL}/logs/comfy.log")
            try:
                get("/queue")
                return
            except (urllib.error.URLError, OSError):
                time.sleep(2)
        raise RuntimeError("ComfyUI did not answer in 10 minutes")

    def stop(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(30)


def post(path, payload):
    req = urllib.request.Request(HOST + path, data=json.dumps(payload).encode(), headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())


def get(path):
    return json.loads(urllib.request.urlopen(HOST + path, timeout=60).read())


def upload(path):
    mark = uuid.uuid4().hex
    with open(path, "rb") as f:
        data = f.read()
    body = (f'--{mark}\r\nContent-Disposition: form-data; name="image"; filename="{os.path.basename(path)}"\r\nContent-Type: image/png\r\n\r\n').encode() + data + \
        f'\r\n--{mark}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{mark}--\r\n'.encode()
    req = urllib.request.Request(HOST + "/upload/image", data=body, headers={"Content-Type": f"multipart/form-data; boundary={mark}"})
    return json.loads(urllib.request.urlopen(req, timeout=60).read())["name"]


def graph(job):
    edit = bool(job["refs"])
    unet = "qwen_image_edit_2511_fp8mixed.safetensors" if edit else "qwen_image_2512_fp8_e4m3fn.safetensors"
    g = {
        "unet": {"class_type": "UNETLoader", "inputs": {"unet_name": unet, "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_2.5_vl_7b_fp8_scaled.safetensors", "type": "qwen_image", "device": "default"}},
        "vae": {"class_type": "VAELoader", "inputs": {"vae_name": "qwen_image_vae.safetensors"}},
        "msa": {"class_type": "ModelSamplingAuraFlow", "inputs": {"model": ["unet", 0], "shift": 3.1}},
        "lat": {"class_type": "EmptySD3LatentImage", "inputs": {"width": job["size"], "height": job["size"], "batch_size": 1}},
        "ks": {"class_type": "KSampler", "inputs": {"model": ["msa", 0], "positive": ["pos", 0], "negative": ["neg", 0], "latent_image": ["lat", 0], "seed": job["seed"], "steps": job["steps"], "cfg": job["cfg"],
                                                     "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": "pool"}},
    }
    for node, text in (("pos", job["prompt"]), ("neg", job["negative"])):
        if edit:
            g[node] = {"class_type": "TextEncodeQwenImageEditPlus", "inputs": {"clip": ["clip", 0], "prompt": text, "vae": ["vae", 0], **{f"image{i + 1}": [f"ref{i}", 0] for i in range(len(job["refs"]))}}}
        else:
            g[node] = {"class_type": "CLIPTextEncode", "inputs": {"clip": ["clip", 0], "text": text}}
    for i, ref in enumerate(job["refs"]):
        g[f"ref{i}"] = {"class_type": "LoadImage", "inputs": {"image": upload(ref)}}
    return g


def make(job, dst):
    """Run one picture and put it at dst. Returns the seconds it took."""
    pid = post("/prompt", {"prompt": graph(job), "client_id": "pool"})["prompt_id"]
    t0 = time.time()
    while True:
        h = get("/history/" + pid)
        if pid in h:
            st = h[pid].get("status", {})
            if st.get("status_str") == "error":
                raise RuntimeError(json.dumps(st)[:1500])
            outs = [im for node in h[pid]["outputs"].values() for im in node.get("images", [])]
            if outs:
                src = os.path.join(POOL, "comfy-out", outs[0].get("subfolder", ""), outs[0]["filename"])
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.move(src, dst + ".part")
                os.replace(dst + ".part", dst)
                return time.time() - t0
        if time.time() - t0 > 1800:
            raise RuntimeError("no picture after 30 minutes")
        time.sleep(0.5)


# ─── the pool ───

def rejects():
    return read_json(f"{POOL}/rejects.json", {})


def the_man(n):
    return cast.man(n, rejects().get(str(n), {}).get("take", 0))


def orig(m, age):
    return f"{ORIG}/{m['id']}.a{age}.png"


def age_job(m, age, source):
    redo = rejects().get(str(m["n"]), {}).get("redo", {}).get(str(age), 0)
    refs = [orig(m, source)] + ([orig(m, 28)] if source != 28 else [])
    lead = "Picture 1 and Picture 2 are the same man, at two ages; start from Picture 1. " if len(refs) > 1 else ""
    return {"prompt": lead + cast.age_prompt(m, age), "negative": cast.NEG, "refs": refs, "seed": m["seed"] + age + redo * 1000, "steps": STEPS["edit"], "cfg": CFG, "size": SIZE}


def master_job(m):
    return {"prompt": cast.master_prompt(m), "negative": cast.NEG, "refs": [], "seed": m["seed"], "steps": STEPS["t2i"], "cfg": CFG, "size": SIZE}


def plan(men):
    """The pictures still to make for these men, in an order that swaps the big model as little as possible."""
    out = []
    for at in range(0, len(men), CHUNK):
        some = men[at:at + CHUNK]
        out += [(m, 28, None) for m in some if not os.path.exists(orig(m, 28))]
        out += [(m, age, source) for m in some for age, source in STEPS_OF_AGE if not os.path.exists(orig(m, age))]
    return out


def run(args):
    men = [the_man(n) for n in range(args.start, args.count + 1)]
    todo = plan(men)
    if not todo:
        print("nothing left to make")
        return
    print(f"{len(todo)} pictures to make for {len(men)} men", flush=True)
    if os.path.exists(f"{POOL}/STOP"):
        os.remove(f"{POOL}/STOP")
    end = time.time() + args.hours * 3600
    server = Server(args.models or f"{LAB}/models")
    done = fails = 0
    try:
        server.start()
        for m, age, source in todo:
            if time.time() > end or os.path.exists(f"{POOL}/STOP"):
                print("stopping here; run it again to go on")
                break
            if done % 6 == 0:
                wait_for_room(server.proc.pid, 3)
            job = master_job(m) if source is None else age_job(m, age, source)
            try:
                took = make(job, orig(m, age))
            except (RuntimeError, OSError) as e:  # one bad picture never ends the night; three in a row do
                fails += 1
                print(f"{m['id']} at {age} failed: {str(e)[:300]}", flush=True)
                if fails >= 3:
                    raise
                if server.proc.poll() is not None:
                    server.start()
                continue
            fails = 0
            done += 1
            meta_file = f"{META}/{m['id']}.json"
            os.makedirs(META, exist_ok=True)
            meta = read_json(meta_file, {})
            meta.update({"man": m})
            meta.setdefault("pictures", {})[str(age)] = {**job, "refs": [os.path.basename(r) for r in job["refs"]], "model": "Qwen-Image-Edit-2511 fp8" if job["refs"] else "Qwen-Image-2512 fp8",
                                                         "sampler": "euler/simple, shift 3.1", "seconds": round(took, 1), "made": time.strftime("%Y-%m-%d %H:%M")}
            write_json(meta_file, meta)
            print(f"{m['id']} at {age}: {took:.0f} s ({done}/{len(todo)})", flush=True)
    finally:
        server.stop()


def fronts(args):
    """Flat views of the same man for the face of his 3D player, made from his own portraits: --who 1,2,3 or 1:20,1:55."""
    out = f"{LAB}/out/front-tests"
    jobs = []
    for who in args.who.split(","):
        n, _, ages = who.partition(":")
        m = the_man(int(n))
        age = int(ages or 28)
        for view in args.views.split(","):
            dst = f"{out}/{m['id']}.a{age}.{view}.png"
            if os.path.exists(orig(m, age)) and not os.path.exists(dst):
                jobs.append((m, age, view, dst))
    if not jobs:
        print("nothing to make")
        return
    server = Server(args.models or f"{LAB}/models")
    try:
        server.start()
        for i, (m, age, view, dst) in enumerate(jobs):
            if os.path.exists(f"{POOL}/STOP"):
                break
            if i % 6 == 0:
                wait_for_room(server.proc.pid, 3)
            job = {"prompt": cast.VIEWS[view], "negative": cast.NEG.replace("tilted head", "tilted head, smile, open mouth"), "refs": [orig(m, age)], "seed": m["seed"] + 7000 + age, "steps": STEPS["edit"], "cfg": CFG, "size": SIZE}
            took = make(job, dst)
            write_json(dst[:-4] + ".json", {**job, "refs": [os.path.basename(r) for r in job["refs"]], "seconds": round(took, 1)})
            print(f"{m['id']} at {age}, {view}: {took:.0f} s", flush=True)
    finally:
        server.stop()


def reject(args):
    n, _, age = args.who.partition(":")
    r = rejects()
    entry = r.setdefault(n, {"take": 0})
    m = the_man(int(n))
    # an age that is redone takes the older ones made from it along
    gone = [a for a in (20, 28, 36, 46, 55)] if not age else {20: [20], 28: [20, 28, 36, 46, 55], 36: [36, 46, 55], 46: [46, 55], 55: [46, 55]}[int(age)]
    if age:
        for a in gone:
            entry.setdefault("redo", {})[str(a)] = entry.get("redo", {}).get(str(a), 0) + 1
    else:
        entry["take"] += 1
        entry.pop("redo", None)
    entry.setdefault("why", []).append(f"{age or 'all'}: {args.why}")
    write_json(f"{POOL}/rejects.json", r)
    os.makedirs(f"{POOL}/rejected", exist_ok=True)
    for a in gone:
        if os.path.exists(orig(m, a)):
            shutil.move(orig(m, a), f"{POOL}/rejected/{m['id']}.{len(entry['why'])}.a{a}.png")
    print(f"{m['id']}: {', '.join(map(str, gone))} will be made again")


def status(args):
    men = [the_man(n) for n in range(1, args.count + 1)]
    full = [m for m in men if all(os.path.exists(orig(m, a)) for a in cast.STAGES)]
    secs = {"master": [], "age": []}
    for m in men:
        for a, p in read_json(f"{META}/{m['id']}.json", {}).get("pictures", {}).items():
            secs["master" if a == "28" else "age"].append(p["seconds"])
    left = plan(men)
    med = {k: sorted(v)[len(v) // 2] if v else 0 for k, v in secs.items()}
    need = sum(med["master"] if s is None else med["age"] for _, _, s in left)
    print(f"{len(full)} of {len(men)} men complete, {len(left)} pictures left; about {med['master']:.0f} s a first picture, {med['age']:.0f} s an age; {need / 3600:.1f} hours to go")
    r = rejects()
    print(f"rejects so far: {sum(len(e.get('why', [])) for e in r.values())}")
    if os.path.isdir(f"{EXPORT}/faces"):
        size = sum(e.stat().st_size for e in os.scandir(f"{EXPORT}/faces"))
        print(f"exported: {size / 1e6:.1f} MB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="do", required=True)
    for name in ("run", "status", "sheet", "export"):
        p = sub.add_parser(name)
        p.add_argument("--count", type=int, required=True)
        p.add_argument("--start", type=int, default=1)
        if name == "run":
            p.add_argument("--hours", type=float, default=1000)
            p.add_argument("--models")
        if name == "sheet":
            p.add_argument("--out", default=f"{POOL}/sheets")
    p = sub.add_parser("fronts")
    p.add_argument("--who", required=True)
    p.add_argument("--views", default="front,three,side")
    p.add_argument("--models")
    p = sub.add_parser("reject")
    p.add_argument("who")
    p.add_argument("why")
    args = ap.parse_args()
    if args.do == "run":
        run(args)
    elif args.do == "status":
        status(args)
    elif args.do == "fronts":
        fronts(args)
    elif args.do == "reject":
        reject(args)
    else:
        import pack
        (pack.sheet if args.do == "sheet" else pack.export)(args, [the_man(n) for n in range(args.start, args.count + 1)], ORIG, EXPORT)


if __name__ == "__main__":
    main()
