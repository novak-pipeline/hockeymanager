"""Cuts the trailer's music out of a longer song on the beat times in the list, without playing it: python scripts/release/store/trailer-song.py <song.json> <folder with the song> <out.wav>
Writes the .wav and beside it .parts.json: where each part starts in the edit, for the picture to be cut on. The song itself never goes in the repo."""
import json
import os
import subprocess
import sys

import numpy as np

SR = 48000
job, folder, out = json.load(open(sys.argv[1], encoding="utf-8")), sys.argv[2], sys.argv[3]
y = np.frombuffer(subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(folder, job["song"]), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout, np.float32).reshape(-1, 2)
X = int(.006 * SR)      # the splice: 6 ms, just before the hit
mix, at, starts = np.zeros((0, 2), np.float32), 0, []
for a, b, gain, about in job["parts"]:
    s, e = max(0, a - .003), min(b - .003, len(y) / SR)       # the hit itself belongs to the part it opens
    p = y[max(0, int(s * SR) - X):int(e * SR)].copy() * 10 ** (gain / 20)
    r = np.linspace(0, 1, X, dtype=np.float32)[:, None]
    if len(mix) and s > 0:
        # equal power: the end of the old part under the start of the new one
        mix[-X:] = mix[-X:] * np.cos(r * np.pi / 2) + p[:X] * np.sin(r * np.pi / 2)
        p = p[X:]
    starts.append({"at": round(len(mix) / SR, 4), "from": round(s, 3), "to": round(e, 3), "about": about})
    mix = np.vstack([mix, p])
n = int(job["fade"] * SR)
mix[-n:] *= np.cos(np.linspace(0, np.pi / 2, n, dtype=np.float32))[:, None]


def loud(path, extra=""):
    t = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", path, "-af", extra + "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr.split("Summary:")[1]
    g = lambda k: float(t.split(k)[1].split()[0])
    return g("I:"), g("Peak:"), g("LRA:")


raw = out + ".raw.wav"
write = lambda a, p, f="": subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", *(["-af", f] if f else []), "-c:a", "pcm_s24le", "-ar", str(SR), p], input=a.astype(np.float32).tobytes(), check=True)
write(mix * .5, raw)
lv = loud(raw)[0]
g = job["lufs"] - lv + 20 * np.log10(.5)
for _ in range(4):        # the limiter takes a little off, so come back to it
    write(mix * 10 ** (g / 20), out, "aresample=192000,alimiter=limit=0.84:attack=2:release=60:level=false,aresample=48000")
    i, tp, lra = loud(out)
    if abs(i - job["lufs"]) < .1:
        break
    g += job["lufs"] - i
os.remove(raw)
print(json.dumps({"seconds": round(len(mix) / SR, 3), "LUFS": i, "true peak": tp, "range": lra, "parts": starts}, indent=1))
json.dump({"seconds": len(mix) / SR, "parts": starts}, open(out[:-4] + ".parts.json", "w"), indent=1)
