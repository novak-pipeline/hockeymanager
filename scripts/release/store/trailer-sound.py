"""The trailer's sound without playing it: the whole song on top, the game's own crowd and ice recordings under it.

  python scripts/release/store/trailer-sound.py <cut.json> <song file> <folder with the game's sounds> <out.wav>

cut.json holds "sounds": [{"shot": name, "at": s into that shot, "file": name without its ending, "db": gain, "for": s (default: all of it), "in": s, "out": s}], and "lufs". "song_from": the second of the song the trailer starts on.
A sound may run past its shot: a roar falls away under the next one. The .wav carries no tags, so the song's own stay with the song."""
import glob
import json
import os
import re
import subprocess
import sys

import numpy as np

SR = 48000
cutfile, song, folder, out = sys.argv[1:]
cut = json.load(open(cutfile, encoding="utf-8"))
N = round(cut["length"] * SR)


def load(path):
    return np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2).copy()


def fit(y):
    return np.pad(y[:N], ((0, max(0, N - len(y))), (0, 0)))


def loud(path):
    t = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
    t = t[t.rindex("Summary"):]
    return float(re.search(r"I:\s+(-?[\d.]+)", t)[1]), float(re.search(r"Peak:\s+(-?[\d.]+)", t)[1])


def write(y, path, af):
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-map_metadata", "-1", "-fflags", "+bitexact", "-af", af, "-ar", str(SR), "-c:a", "pcm_s24le", path], input=y.astype(np.float32).tobytes(), check=True)


ends = [cut["length"] if s["to"] is None else cut["beats"][s["to"]] for s in cut["shots"]]
start = dict(zip((s["name"] for s in cut["shots"]), [0] + ends[:-1]))
music, under = fit(load(song)[round(cut.get("song_from", 0) * SR):]), np.zeros((N, 2), np.float32)
for s in cut["sounds"]:
    path = next(iter(sorted(glob.glob(os.path.join(folder, s["file"] + ".*")))), None)
    assert path, f"no sound {s['file']}"
    y = load(path)[:round(s.get("for", 1e3) * SR)] * 10 ** (s["db"] / 20)
    for k, side in (("in", 1), ("out", -1)):
        n = min(len(y), round(s.get(k, .005 if k == "in" else .05) * SR))
        y[::side][:n] *= np.sin(np.linspace(0, np.pi / 2, n, dtype=np.float32))[:, None]
    a = round((start[s["shot"]] + s.get("at", 0)) * SR)
    y = y[max(0, -a):][:N - max(0, a)]
    under[max(0, a):max(0, a) + len(y)] += y
mix = music + under
write(mix, out, "anull")
gain = cut["lufs"] - loud(out)[0]
# (the limiter works at four times the rate, so peaks between the samples are caught too)
write(mix, out, f"volume={gain:.2f}dB,aresample={SR * 4},alimiter=limit=0.8:attack=3:release=60:level=disabled,aresample={SR}")
rms = [[20 * np.log10(np.sqrt((x[i:i + SR] ** 2).mean()) + 1e-6) for i in range(0, N - SR // 2, SR)] for x in (music, under)]
print("song over the rest, dB each second:", " ".join(f"{a - b:.0f}" for a, b in zip(*rms)))
print("loudness %.1f LUFS, true peak %.1f dB" % loud(out))
