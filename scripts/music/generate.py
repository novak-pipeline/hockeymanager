"""Generate the soundtrack's raw candidates with ACE-Step 1.5 (local, GPU). See docs/SOUNDTRACK.md.

Run with the ACE-Step checkout's own interpreter, isolated, from any folder:

    K:/music-lab/ACE-Step-1.5/.venv/Scripts/python.exe -I scripts/music/generate.py [--only id,id] [--candidates N] [--force]

Reads scripts/music/tracks.json (prompts, tempo, key, length, model settings) and writes, per
track, N candidates as FLAC plus a JSON sidecar to $MUSIC_LAB/out/raw/<id>/ (default
K:/music-lab). Each candidate is then passed back through the model's own listener
(audio -> codes -> text), which reports whether it hears singing and what tempo it hears:
master.py uses that, with its own measurements, to pick one candidate per track.

Nothing here downloads anything: scripts/music/download_models.py fetched the weights at pinned
revisions first.
"""
import argparse
import json
import os
import shutil
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
LAB = Path(os.environ.get("MUSIC_LAB", "K:/music-lab"))
ACE = LAB / "ACE-Step-1.5"
RAW = LAB / "out" / "raw"

ap = argparse.ArgumentParser()
ap.add_argument("--only", default="", help="comma-separated track ids")
ap.add_argument("--candidates", type=int, default=0, help="override the candidates per track")
ap.add_argument("--force", action="store_true", help="regenerate candidates that already exist")
ap.add_argument("--plain", action="store_true", help='use the bare "[Instrumental]" lyric instead of the section tags')
ap.add_argument("--seed-offset", type=int, default=0, help="shift every seed (a second round of candidates)")
ap.add_argument("--lm-backend", default="pt", choices=["vllm", "pt"], help="vllm is not available on Windows")
ap.add_argument("--no-lm", action="store_true", help="skip the planner LM (no thinking, no listener pass)")
ap.add_argument("--dit", default="", help="override the DiT, e.g. acestep-v15-turbo")
args = ap.parse_args()

spec = json.loads((HERE / "tracks.json").read_text(encoding="utf-8"))
model = spec["model"]
only = {s for s in args.only.split(",") if s}
tracks = [t for t in spec["tracks"] if not only or t["id"] in only]
n_cand = args.candidates or int(model["candidates"])

from acestep.handler import AceStepHandler  # noqa: E402
from acestep.inference import GenerationConfig, GenerationParams, generate_music, understand_music  # noqa: E402
from acestep.llm_inference import LLMHandler  # noqa: E402

# The small planner LM first: if it is going to crash, it does so before the 19 GB DiT loads.
llm = LLMHandler()
USE_LM = not args.no_lm
if USE_LM:
    t0 = time.time()
    msg, ok = llm.initialize(checkpoint_dir=str(ACE / "checkpoints"), lm_model_path=model["lm"], backend=args.lm_backend, device="cuda", offload_to_cpu=False)
    if not ok:
        sys.exit(f"LM init failed: {msg}")
    print(f"[generate] LM {model['lm']} ready in {time.time() - t0:.0f}s", flush=True)

t0 = time.time()
dit = AceStepHandler()
msg, ok = dit.initialize_service(project_root=str(ACE), config_path=args.dit or model["dit"], device="cuda", offload_to_cpu=False)
if not ok:
    sys.exit(f"DiT init failed: {msg}")
print(f"[generate] DiT {args.dit or model['dit']} ready in {time.time() - t0:.0f}s", flush=True)


def listen(path: Path) -> dict:
    """What the model itself hears in a file: singing or not, tempo, key, a caption."""
    if not USE_LM:
        return {"ok": False, "error": "no LM in this run"}
    codes = dit.convert_src_audio_to_codes(str(path))
    if not isinstance(codes, str) or not codes.startswith("<|audio_code_"):
        return {"ok": False, "error": str(codes)[:200]}
    r = understand_music(llm, codes, temperature=0.3)
    if not r.success:
        return {"ok": False, "error": str(r.error)[:200]}
    lyrics = (r.lyrics or "").strip()
    words = [w for line in lyrics.splitlines() if not line.strip().startswith("[") for w in line.split()]
    return {
        "ok": True,
        "heard_bpm": r.bpm,
        "heard_key": r.keyscale,
        "heard_language": r.language,
        "heard_caption": r.caption,
        "heard_lyric_words": len(words),
        "heard_instrumental": len(words) == 0,
    }


for track in tracks:
    out_dir = RAW / track["id"]
    out_dir.mkdir(parents=True, exist_ok=True)
    lyrics = "[Instrumental]" if args.plain else track["structure"]
    for k in range(n_cand):
        seed = int(model["base_seed"]) + args.seed_offset + 100 * spec["tracks"].index(track) + k
        stem = f"{track['id']}-s{seed}{'p' if args.plain else ''}"
        flac, side = out_dir / f"{stem}.flac", out_dir / f"{stem}.json"
        if flac.exists() and side.exists() and not args.force:
            print(f"[generate] {stem}: exists, skipped", flush=True)
            continue
        params = GenerationParams(
            task_type="text2music",
            caption=track["caption"],
            lyrics=lyrics,
            instrumental=True,
            vocal_language="unknown",
            bpm=int(track["bpm"]),
            keyscale=track["keyscale"],
            timesignature="4",
            duration=float(track["duration"]),
            inference_steps=int(model["inference_steps"]),
            guidance_scale=float(model["guidance_scale"]),
            shift=float(model["shift"]),
            seed=seed,
            thinking=bool(model["thinking"]) and USE_LM,
            # the prompt is the brief: the LM plans the audio, it does not rewrite the caption
            use_cot_caption=False,
            use_cot_language=False,
            use_cot_metas=False,
        )
        config = GenerationConfig(batch_size=1, use_random_seed=False, seeds=[seed], audio_format="flac")
        tmp = out_dir / "_tmp"
        tmp.mkdir(exist_ok=True)
        t0 = time.time()
        result = generate_music(dit, llm, params, config, save_dir=str(tmp))
        took = time.time() - t0
        if not result.success or not result.audios:
            print(f"[generate] {stem}: FAILED {result.error or result.status_message}", flush=True)
            continue
        shutil.move(result.audios[0]["path"], flac)
        shutil.rmtree(tmp, ignore_errors=True)
        heard = listen(flac)
        side.write_text(json.dumps({
            "id": track["id"], "seed": seed, "plain_lyric": args.plain, "seconds_to_generate": round(took, 1),
            "model": {k2: model[k2] for k2 in ("dit", "lm", "inference_steps", "guidance_scale", "shift", "thinking")},
            "caption": track["caption"], "lyrics": lyrics, "bpm": track["bpm"], "keyscale": track["keyscale"],
            "duration": track["duration"], "heard": heard,
        }, indent=2), encoding="utf-8")
        print(f"[generate] {stem}: {took:.0f}s, heard {heard}", flush=True)

print("[generate] done", flush=True)
