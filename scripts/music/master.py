"""Pick, master, measure and list the soundtrack. See docs/SOUNDTRACK.md.

    python -I scripts/music/master.py [--only id,id] [--pick id=stem,...] [--no-manifest]

For each track in scripts/music/tracks.json:
  1. PICK one of generate.py's candidates in $MUSIC_LAB/out/raw/<id>/ by measurement (nobody has
     listened): no singing heard by the model's own listener, tempo closest to the brief, no
     dead air in the middle. --pick overrides it once somebody HAS listened.
  2. MASTER it: trim silence at both ends, a 15 ms fade-in, a fade-out when the song does not
     end on its own, loudness to -14 LUFS by one static gain, with a limiter at -1.8 dBTP only when the gain needs it, Ogg Vorbis q6.
  3. MEASURE the encoded file (length, loudness, true peak, clipped samples, silence at the
     ends, tempo) and refuse to list a track that fails a gate.
Writes $MUSIC_LAB/export/<id>.ogg + stats.json, and the tracked track list
src/renderer/lib/soundtrackManifest.json (unless --no-manifest).

Needs ffmpeg/ffprobe on PATH and numpy. Reads audio only through ffmpeg.
"""
import argparse
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
LAB = Path(os.environ.get("MUSIC_LAB", "K:/music-lab"))
RAW = LAB / "out" / "raw"
EXPORT = LAB / "export"
MANIFEST = REPO / "src" / "renderer" / "lib" / "soundtrackManifest.json"

TARGET_LUFS = -14.0
TARGET_TP = -1.5
SILENCE_DB = -50.0
ANALYSIS_SR = 22050

# gates on the encoded file
GATE_LUFS_TOL = 1.0        # LU either side of the target
GATE_TP_MAX = -0.3         # dBTP after the lossy encode
GATE_EDGE_SILENCE = 0.35   # s of silence allowed at either end
GATE_MIN_S, GATE_MAX_S = 110.0, 215.0


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, **kw)


def decode(path, sr, channels):
    """-> float32 (n, channels) through ffmpeg."""
    p = run(["ffmpeg", "-v", "error", "-i", str(path), "-ac", str(channels), "-ar", str(sr), "-f", "f32le", "-"])
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf-8", "replace")[:300])
    return np.frombuffer(p.stdout, dtype=np.float32).reshape(-1, channels)


def db(x):
    return 20.0 * np.log10(max(float(x), 1e-10))


def frame_rms(mono, sr, win_s=0.05):
    n = max(1, int(sr * win_s))
    k = len(mono) // n
    if k == 0:
        return np.zeros(1)
    return np.sqrt(np.mean(mono[: k * n].reshape(k, n) ** 2, axis=1))


def edges(mono, sr):
    """Seconds of silence at the start and the end, and the longest silent gap in between."""
    win = 0.05
    r = frame_rms(mono, sr, win)
    loud = np.nonzero(20 * np.log10(np.maximum(r, 1e-10)) > SILENCE_DB)[0]
    if len(loud) == 0:
        return len(mono) / sr, len(mono) / sr, len(mono) / sr
    lead, trail = loud[0] * win, (len(r) - 1 - loud[-1]) * win
    gaps = np.diff(loud) - 1
    return float(lead), float(trail), float(gaps.max() * win) if len(gaps) else 0.0


def tempo(mono, sr, lo=60.0, hi=230.0):
    """Tempo by autocorrelation of a spectral-flux onset envelope. -> (bpm, strength 0..1, curve fn)."""
    n_fft, hop = 1024, 128
    if len(mono) < n_fft * 8:
        return 0.0, 0.0, None
    win = np.hanning(n_fft).astype(np.float32)
    idx = np.arange(0, len(mono) - n_fft, hop)
    env = np.empty(len(idx), dtype=np.float32)
    prev = None
    for s in range(0, len(idx), 4096):  # in blocks, to bound memory
        fr = np.stack([mono[i:i + n_fft] for i in idx[s:s + 4096]]) * win
        mag = np.log1p(50.0 * np.abs(np.fft.rfft(fr, axis=1)))
        first = mag[:1] if prev is None else prev
        d = np.diff(np.concatenate([first, mag]), axis=0)
        env[s:s + len(d)] = np.maximum(d, 0).sum(axis=1)
        prev = mag[-1:]
    env = env - env.mean()
    f = np.fft.rfft(env, 2 * len(env))
    acf = np.fft.irfft(f * np.conj(f))[: len(env)]
    acf = acf / max(acf[0], 1e-9)
    rate = sr / hop

    def at(lag):
        i = int(np.floor(lag))
        if i + 1 >= len(acf):
            return 0.0
        return float(acf[i] + (acf[i + 1] - acf[i]) * (lag - i))

    def score(bpm):
        lag = rate * 60.0 / bpm
        return (at(lag) + at(2 * lag) + at(3 * lag) + at(4 * lag)) / 4.0

    grid = np.arange(lo, hi + 0.01, 0.25)
    sc = np.array([score(b) for b in grid])
    best = int(sc.argmax())
    return float(grid[best]), float(sc[best]), score


def tempo_error(est, target):
    """Relative error against the brief, forgiving the estimator's octave errors (x2, /2, x1.5...)."""
    if est <= 0:
        return 1.0, 1.0
    best = min(((abs(est * m - target) / target), m) for m in (1.0, 2.0, 0.5, 1.5, 2.0 / 3.0, 4.0 / 3.0, 0.75))
    return float(best[0]), float(best[1])


def analyse(path):
    mono = decode(path, ANALYSIS_SR, 1)[:, 0]
    lead, trail, gap = edges(mono, ANALYSIS_SR)
    bpm, strength, score = tempo(mono, ANALYSIS_SR)
    tail = mono[-int(ANALYSIS_SR * 0.5):]
    return {
        "seconds": round(len(mono) / ANALYSIS_SR, 2),
        "lead_silence_s": round(lead, 2),
        "trail_silence_s": round(trail, 2),
        "longest_gap_s": round(gap, 2),
        "tempo_est": round(bpm, 1),
        "tempo_strength": round(strength, 3),
        "tail_rms_db": round(db(np.sqrt(np.mean(tail ** 2))) if len(tail) else -120.0, 1),
        "_score": score,
    }


def pick(track, forced):
    cands = []
    for side in sorted((RAW / track["id"]).glob("*.json")):
        flac = side.with_suffix(".flac")
        if not flac.exists():
            continue
        meta = json.loads(side.read_text(encoding="utf-8"))
        a = analyse(flac)
        target = float(track["bpm"])
        err, mult = tempo_error(a["tempo_est"], target)
        at_target = a.pop("_score")(target) if a.get("_score") else 0.0
        heard = meta.get("heard", {})
        sung = heard.get("ok") and not heard.get("heard_instrumental", True)
        penalty = (
            (10.0 if sung else 0.0)
            + (5.0 if a["longest_gap_s"] > 1.5 else 0.0)
            + (3.0 if abs(a["seconds"] - track["duration"]) > 20 else 0.0)
            + min(err, 0.2) * 10.0
            + (0.5 if mult != 1.0 else 0.0)
            - at_target
        )
        cands.append({"stem": flac.stem, "flac": flac, "meta": meta, "sung": bool(sung), "tempo_err": round(err, 3),
                      "tempo_mult": mult, "pulse_at_target": round(at_target, 3), "penalty": round(penalty, 3), **a})
    if not cands:
        return None, []
    if forced:
        chosen = next((c for c in cands if c["stem"] == forced), None)
        if chosen is None:
            sys.exit(f"--pick {track['id']}={forced}: no such candidate")
    else:
        chosen = min(cands, key=lambda c: c["penalty"])
    return chosen, cands


def loudnorm_pass1(path, pre):
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af",
             f"{pre},loudnorm=I={TARGET_LUFS}:TP={TARGET_TP}:LRA=11:print_format=json", "-f", "null", "-"])
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p.stderr.decode("utf-8", "replace"), re.S)
    if not m:
        raise RuntimeError("loudnorm pass 1 gave no measurement")
    return json.loads(m.group(0))


def master(track, chosen, out):
    src = chosen["flac"]
    stereo = decode(src, 48000, 2)
    mono = stereo.mean(axis=1)
    lead, trail, _ = edges(mono, 48000)
    start = max(0.0, lead - 0.02)
    end = len(mono) / 48000 - max(0.0, trail - 0.05)
    length = end - start
    # does it end on its own? if the last half second before the trimmed end is still loud, fade it
    tail = mono[int((end - 0.5) * 48000): int(end * 48000)]
    ends_itself = db(np.sqrt(np.mean(tail ** 2))) < -32.0
    fade = 0.4 if ends_itself else 3.0
    pre = (f"atrim=start={start:.3f}:end={end:.3f},asetpts=PTS-STARTPTS,"
           f"afade=t=in:st=0:d=0.015,afade=t=out:st={length - fade:.3f}:d={fade:.3f}")
    m = loudnorm_pass1(src, pre)
    # One static gain to the target. If that would push peaks over the ceiling, a look-ahead
    # limiter catches them (a dB or two on a rock master); never a level-riding normaliser.
    gain = TARGET_LUFS - float(m["input_i"])
    over = float(m["input_tp"]) + gain - TARGET_TP
    limit = 10 ** ((TARGET_TP - 0.3) / 20)
    chain = f"volume={gain:.2f}dB" + (f",aresample=192000,alimiter=limit={limit:.4f}:attack=3:release=60:level=false" if over > 0 else "")
    af = f"{pre},{chain},aresample=48000,afade=t=out:st={length - 0.05:.3f}:d=0.05"
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-y", "-i", str(src), "-af", af, "-map_metadata", "-1",
             "-metadata", f"title={track['title']}", "-ac", "2", "-c:a", "libvorbis", "-q:a", "6", str(out)])
    if p.returncode != 0:
        raise RuntimeError(p.stderr.decode("utf-8", "replace")[-400:])
    return {
        "source_lufs": float(m["input_i"]), "source_true_peak_db": float(m["input_tp"]),
        "trimmed_lead_s": round(start, 2), "trimmed_trail_s": round(max(0.0, trail - 0.05), 2),
        "fade_out_s": fade, "ended_itself": bool(ends_itself),
        "gain_db": round(gain, 2), "limited_db": round(max(0.0, over), 2),
    }


def measure(path, track):
    probe = json.loads(run(["ffprobe", "-v", "error", "-show_entries", "format=duration,bit_rate,size", "-of", "json", str(path)]).stdout)["format"]
    p = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(path), "-af", "ebur128=peak=true", "-f", "null", "-"])
    summary = p.stderr.decode("utf-8", "replace").split("Summary:")[-1]
    num = lambda label: float(re.search(label + r":\s*(-?[\d.]+)", summary).group(1))
    stereo = decode(path, 48000, 2)
    mono = stereo.mean(axis=1)
    lead, trail, gap = edges(mono, 48000)
    bpm, strength, score = tempo(decode(path, ANALYSIS_SR, 1)[:, 0], ANALYSIS_SR)
    err, mult = tempo_error(bpm, float(track["bpm"]))
    return {
        "seconds": round(float(probe["duration"]), 2),
        "kbps": round(float(probe["bit_rate"]) / 1000),
        "bytes": int(probe["size"]),
        "lufs": num("I"),
        "lra": num("LRA"),
        "true_peak_db": num("Peak"),
        "sample_peak_db": round(db(np.abs(stereo).max()), 2),
        "rms_db": round(db(np.sqrt(np.mean(stereo ** 2))), 2),
        "clipped_samples": int((np.abs(stereo) >= 0.999).sum()),
        "lead_silence_s": round(lead, 2),
        "trail_silence_s": round(trail, 2),
        "longest_gap_s": round(gap, 2),
        "first_sample_db": round(db(abs(mono[0])), 1),
        "last_sample_db": round(db(abs(mono[-1])), 1),
        "tempo_target": track["bpm"],
        "tempo_est": round(bpm, 1),
        "tempo_reading": {1.0: "matches", 2.0: "reads half-time", 0.5: "reads double-time"}.get(mult, f"reads x{1 / mult:.2f}") if err <= 0.04 else "off the brief",
        "tempo_err": round(err, 3),
        "pulse_at_target": round(score(float(track["bpm"])), 3) if score else 0.0,
    }


def gates(s):
    bad = []
    if abs(s["lufs"] - TARGET_LUFS) > GATE_LUFS_TOL: bad.append(f"loudness {s['lufs']} LUFS")
    if s["true_peak_db"] > GATE_TP_MAX: bad.append(f"true peak {s['true_peak_db']} dBTP")
    if s["clipped_samples"] > 0: bad.append(f"{s['clipped_samples']} clipped samples")
    if s["lead_silence_s"] > GATE_EDGE_SILENCE: bad.append(f"{s['lead_silence_s']} s silent at the start")
    if s["trail_silence_s"] > GATE_EDGE_SILENCE: bad.append(f"{s['trail_silence_s']} s silent at the end")
    if s["longest_gap_s"] > 1.5: bad.append(f"{s['longest_gap_s']} s of dead air mid-song")
    if not (GATE_MIN_S <= s["seconds"] <= GATE_MAX_S): bad.append(f"length {s['seconds']} s")
    if s["last_sample_db"] > -40: bad.append("does not end at silence")
    return bad


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    ap.add_argument("--pick", default="", help="id=candidate-stem,... overrides the measured pick (and tracks.json \"pick\")")
    ap.add_argument("--listened", action="store_true", help="the --pick choices were made by ear (recorded in stats.json)")
    ap.add_argument("--no-manifest", action="store_true")
    args = ap.parse_args()
    spec = json.loads((HERE / "tracks.json").read_text(encoding="utf-8"))
    only = {s for s in args.only.split(",") if s}
    by_ear = dict(kv.split("=", 1) for kv in args.pick.split(",") if "=" in kv)
    # tracks.json may pin a candidate ("pick") or keep a track out of the game ("hold": why)
    forced = {t["id"]: t["pick"] for t in spec["tracks"] if t.get("pick")}
    forced.update(by_ear)
    EXPORT.mkdir(parents=True, exist_ok=True)
    stats_path = EXPORT / "stats.json"
    stats = json.loads(stats_path.read_text(encoding="utf-8")) if stats_path.exists() else {}

    for track in spec["tracks"]:
        if only and track["id"] not in only:
            continue
        if track.get("hold"):
            print(f"[master] {track['id']}: held out ({track['hold']})", flush=True)
            (EXPORT / f"{track['id']}.ogg").unlink(missing_ok=True)
            stats.pop(track["id"], None)
            continue
        chosen, cands = pick(track, forced.get(track["id"]))
        if chosen is None:
            print(f"[master] {track['id']}: no candidates, skipped", flush=True)
            continue
        out = EXPORT / f"{track['id']}.ogg"
        how = master(track, chosen, out)
        s = measure(out, track)
        bad = gates(s)
        stats[track["id"]] = {
            "title": track["title"], "picked": chosen["stem"], "seed": chosen["meta"].get("seed"),
            "picked_by": ("a listener" if args.listened else "--pick, not by ear") if track["id"] in by_ear
                         else (track.get("pick_why") or "tracks.json pick") if track["id"] in forced else "measurement",
            "heard_by_model": chosen["meta"].get("heard", {}),
            "candidates": [{k: c[k] for k in ("stem", "sung", "tempo_est", "tempo_err", "pulse_at_target", "longest_gap_s", "seconds", "penalty")} for c in cands],
            "mastering": how, "measured": s, "gates_failed": bad,
        }
        print(f"[master] {track['id']}: {chosen['stem']} -> {s['seconds']} s, {s['lufs']} LUFS, {s['true_peak_db']} dBTP, "
              f"tempo {s['tempo_est']} ({s['tempo_reading']}), {'OK' if not bad else 'FAILED: ' + '; '.join(bad)}", flush=True)
        if bad:
            out.unlink(missing_ok=True)

    stats_path.write_text(json.dumps(stats, indent=2), encoding="utf-8")
    if not args.no_manifest:
        listed = [
            {"id": t["id"], "title": t["title"], "file": f"{t['id']}.ogg", "seconds": round(stats[t["id"]]["measured"]["seconds"]),
             "bpm": t["bpm"], "mood": t["mood"]}
            for t in spec["tracks"]
            if t["id"] in stats and not stats[t["id"]]["gates_failed"] and (EXPORT / f"{t['id']}.ogg").exists()
        ]
        MANIFEST.write_text(json.dumps({
            "note": "Written by scripts/music/master.py. The audio is not in git: see docs/SOUNDTRACK.md.",
            "tracks": listed,
        }, indent=2) + "\n", encoding="utf-8")
        print(f"[master] manifest: {len(listed)} tracks -> {MANIFEST}", flush=True)


if __name__ == "__main__":
    main()
