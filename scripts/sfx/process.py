"""Cut, synthesise, loudness-normalise and encode the match soundscape (npm run build:sfx, 'process').

Reads the CC0 previews fetched into $SFX_LAB/src, writes Ogg/Opus files + manifest.json into
$SFX_LAB/export-r3. Every cut is deterministic (onset/segment detection on the recording, picked by
rank), so a rebuild gives the same set. Loudness targets (BS.1770, see audiolib):
  one-shots     max momentary -16 LUFS   (the runtime mix sets their relative levels)
  crowd one-offs max momentary -18 LUFS
  beds          integrated    -26 LUFS   (chant -24)
Every file is capped at -1 dBTP. Run with python -I.
"""
import json
import math
import os
import sys
import time

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # our own scripts dir only (never the download dir)
import numpy as np  # noqa: E402
import audiolib as A  # noqa: E402
import crowd as C  # noqa: E402
import arena as R  # noqa: E402

LAB = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
SRC = os.path.join(LAB, 'src')
RAW = os.path.join(LAB, 'raw')  # whole files the owner downloaded with their account (sources.json, "raw")
OUT = os.path.join(LAB, os.environ.get('SFX_EXPORT', 'export-r3'))  # export/ is the first set (2026-10-31), kept to compare with; export-r2 is the set before the real arenas
SR = A.SR
RNG = np.random.default_rng(1977)

_cache = {}
TARGET = A.TARGET
# True-peak ceiling before encoding. Decoders differ on sharp transients: Chromium's Opus decoder
# (what the game uses) returned stick cracks up to +1.8 dB over FFmpeg's, so the build leaves 3 dB.
CEIL = -3.0


def load(fid):
    if fid not in _cache:
        raw = os.path.join(RAW, f'fs{fid}.wav')
        _cache[fid] = A.decode(raw if os.path.exists(raw) else os.path.join(SRC, f'fs{fid}.mp3'))
    return _cache[fid]


def to_mono(x):
    return np.atleast_2d(A.mono(np.atleast_2d(x)))


def cut(x, a, b):
    return np.atleast_2d(x)[:, max(0, int(a * SR)):min(np.atleast_2d(x).shape[1], int(b * SR))]


def segments(x, rel_db=-30.0, min_gap=0.08, min_len=0.03):
    """Active regions: 5 ms envelope above (file peak + rel_db), gaps < min_gap merged."""
    env, h = A.envelope(A.mono(np.atleast_2d(x)), SR, 5)
    db = 20 * np.log10(env)
    on = db > db.max() + rel_db
    segs = []
    i = 0
    n = len(on)
    while i < n:
        if not on[i]:
            i += 1
            continue
        j = i
        while j < n and on[j]:
            j += 1
        segs.append([i, j])
        i = j
    merged = []
    for s in segs:
        if merged and (s[0] - merged[-1][1]) * h / SR < min_gap:
            merged[-1][1] = s[1]
        else:
            merged.append(s)
    out = []
    for a, b in merged:
        if (b - a) * h / SR >= min_len:
            out.append((a * h / SR, b * h / SR, float(db[a:b].max())))
    return out


def pick_segments(fid, n, rel_db=-30, min_gap=0.08, min_len=0.03, max_len=3.0, pre=0.005, post=0.08, tail=None):
    x = load(fid)
    segs = [s for s in segments(x, rel_db, min_gap, min_len) if s[1] - s[0] <= max_len]
    segs = sorted(sorted(segs, key=lambda s: -s[2])[:n])
    return [cut(x, a - pre, (a + tail) if tail else (b + post)) for a, b, _ in segs]


def pick_onsets(fid, n, win, pre=0.006, thresh_db=14, cen=(0, 1e9), times=None, skip=0, spacing=0.5):
    """The n strongest onsets (optionally within a centroid range), each cut [t-pre, t+win]."""
    x = load(fid)
    m = A.mono(x)
    hits = A.onsets(m, SR, min_gap=0.12, thresh_db=thresh_db)
    if times:
        hits = [h for h in hits if any(abs(h[0] - t) < 0.05 for t in times)]
    keep = []
    for t, db, _ in hits:
        seg = m[int(t * SR):int((t + 0.2) * SR)]
        if len(seg) < 512:
            continue
        c, _, _ = A.features(seg)
        if cen[0] <= c <= cen[1]:
            keep.append((t, db))
    keep.sort(key=lambda h: -h[1])
    chosen = []
    for t, db in keep[skip:]:
        if all(abs(t - u) > spacing for u in chosen):
            chosen.append(t)
        if len(chosen) >= n:
            break
    return [cut(x, t - pre, t + win) for t in sorted(chosen)]


def region(fid, a, b):
    return [cut(load(fid), a, b)]


def rink(t, win, pre=0.004):
    """One hit out of the game in the empty rink (542620), its room noise taken off, the echo left on."""
    x = to_mono(load(542620))
    n = R.denoise(cut(x, t - 0.05, t + win + 0.1), cut(x, t - 0.42, t - 0.06))
    n = n[:, int((0.05 - pre) * SR):int((0.05 + win) * SR)]
    # the microphone stood far off, so the hall is nearly as loud as the hit: bring the hit forward (the game adds a hall of its own)
    u = np.clip(np.arange(n.shape[1]) / SR - pre - 0.02, 0, None)
    return norm_peak(A.fade((n * (0.3 + 0.7 * np.exp(-u / 0.07))).astype(np.float32), 0.001, win * 0.5), -3)


def loudest_window(fid, length, hop=0.25):
    x = load(fid)
    m = A.mono(x)
    w = int(length * SR)
    cs = np.concatenate([[0], np.cumsum(m.astype(np.float64) ** 2)])
    best, bt = -1, 0
    for s in range(0, max(1, len(m) - w), int(hop * SR)):
        e = cs[s + w] - cs[s]
        if e > best:
            best, bt = e, s
    return bt / SR


def top_windows(fid, length, n, spacing=None, hop=0.25):
    """Start times of the n loudest windows, at least `spacing` apart."""
    x = load(fid)
    m = A.mono(x)
    w = int(length * SR)
    cs = np.concatenate([[0], np.cumsum(m.astype(np.float64) ** 2)])
    cand = sorted(((cs[s + w] - cs[s], s / SR) for s in range(0, max(1, len(m) - w), int(hop * SR))), reverse=True)
    out = []
    for _, t in cand:
        if all(abs(t - u) >= (spacing or length) for u in out):
            out.append(t)
        if len(out) >= n:
            break
    return sorted(out)


def steadiest_window(fid, length, hop=0.5):
    """The window whose 400 ms energy varies least (a bed without a standout event)."""
    x = load(fid)
    m = A.mono(x)
    env, h = A.envelope(m, SR, 400)
    db = 20 * np.log10(env)
    k = max(1, int(length / 0.4))
    best, bt = 1e9, 0
    for i in range(0, max(1, len(db) - k), max(1, int(hop / 0.4))):
        v = float(db[i:i + k].std() + 0.15 * (db[i:i + k].max() - np.median(db[i:i + k])))
        if v < best:
            best, bt = v, i
    return bt * 0.4


def make_loop(x, xfade=1.5):
    """Seamless loop: the tail crossfades (equal power) into the head."""
    x = np.atleast_2d(x)
    f = int(xfade * SR)
    head, body, tail = x[:, :f], x[:, f:-f] if x.shape[1] > 2 * f else x[:, f:], x[:, -f:]
    t = np.linspace(0, 1, f)
    mixed = tail * np.cos(t * math.pi / 2) + head * np.sin(t * math.pi / 2)
    return np.concatenate([body, mixed], axis=1)


def resample(x, ratio):
    """Pitch/time by `ratio` (>1 = higher, shorter) — linear interpolation, fine for these shifts."""
    x = np.atleast_2d(x)
    n = int(x.shape[1] / ratio)
    src = np.arange(n) * ratio
    return np.array([np.interp(src, np.arange(c.shape[0]), c) for c in x], dtype=np.float32)


def mix(*parts):
    parts = [np.atleast_2d(p) for p in parts]
    ch = max(p.shape[0] for p in parts)
    n = max(p.shape[1] for p in parts)
    out = np.zeros((ch, n), np.float32)
    for p in parts:
        if p.shape[0] < ch:
            p = np.repeat(p, ch, axis=0)
        out[:, :p.shape[1]] += p
    return out


def norm_peak(x, db=-6.0):
    pk = np.abs(x).max() + 1e-9
    return x * (10 ** (db / 20) / pk)


# ── Synthesis (the sounds with no fetchable CC0 recording) ──────────────────────────────────

def arena_ir(rt60=2.2, pre=0.025, seconds=2.6, seed=7):
    """A stereo arena impulse response: exponentially decaying noise that darkens over time."""
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    t = np.arange(n) / SR
    decay = np.exp(-6.91 * t / rt60)
    ir = r.standard_normal((2, n)) * decay
    # darken: blend in a lowpassed copy as time goes on
    lp = A.lowpass(ir.astype(np.float32), 2500)
    w = np.clip(t / 0.8, 0, 1)
    ir = ir * (1 - w) + lp * w
    ir[:, :int(pre * SR)] = 0
    return (ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True))).astype(np.float32)


IR = None


def reverb(x, wet=0.3):
    global IR
    if IR is None:
        IR = arena_ir()
    x = np.atleast_2d(x)
    if x.shape[0] == 1:
        x = np.repeat(x, 2, axis=0)
    n = x.shape[1] + IR.shape[1]
    nfft = 1 << int(np.ceil(np.log2(n)))
    y = np.array([np.fft.irfft(np.fft.rfft(x[c], nfft) * np.fft.rfft(IR[c], nfft), nfft)[:n] for c in range(2)])
    dry = np.concatenate([x, np.zeros((2, IR.shape[1]))], axis=1)
    y = y / (np.abs(y).max() + 1e-9) * np.abs(x).max()
    return ((1 - wet) * dry + wet * y).astype(np.float32)


def horn_tone(freqs, dur, attack=0.07, release=0.5, vib=0.004, bright=2200, seed=0):
    """A reed/diaphone horn: band-limited saw stacks with a little vibrato and breath noise."""
    r = np.random.default_rng(seed)
    n = int((dur + release) * SR)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for f0 in freqs:
        ph = 2 * math.pi * np.cumsum(f0 * (1 + vib * np.sin(2 * math.pi * 5.1 * t + r.uniform(0, 6)) + 0.0015 * r.standard_normal(n).cumsum() / np.sqrt(n))) / SR
        for k in range(1, 40):
            if f0 * k > 9000:
                break
            amp = (1 / k) * (1.0 if k % 2 else 0.75) / (1 + (f0 * k / bright) ** 2)
            sig += amp * np.sin(k * ph)
    breath = A.lowpass(A.highpass(r.standard_normal((1, n)).astype(np.float32), 300), 3000)[0] * 0.03
    sig = sig / np.abs(sig).max() + breath
    env = np.ones(n)
    a = int(attack * SR)
    env[:a] = np.linspace(0, 1, a) ** 1.5
    rs = int(dur * SR)
    env[rs:] = np.exp(-np.arange(n - rs) / SR / (release / 4))
    # the slight pitch sag + swell of a compressed-air horn
    sig = sig * env * (1 + 0.08 * np.sin(math.pi * np.clip(t / dur, 0, 1)))
    return np.atleast_2d(np.tanh(1.6 * sig) * 0.6).astype(np.float32)


def organ_note(freq, dur, vel=1.0):
    """Tonewheel-style organ voice: drawbars 16' 8' 5 1/3' 4' 2 2/3' 2', a key click and Leslie wobble."""
    n = int((dur + 0.18) * SR)
    t = np.arange(n) / SR
    bars = [(0.5, 0.55), (1, 1.0), (1.5, 0.6), (2, 0.7), (3, 0.35), (4, 0.4), (6, 0.12), (8, 0.18)]
    leslie = 1 + 0.0025 * np.sin(2 * math.pi * 6.6 * t)
    sig = np.zeros(n)
    for mult, amp in bars:
        f = freq * mult
        if f > 12000:
            continue
        sig += amp * np.sin(2 * math.pi * np.cumsum(f * leslie) / SR)
    env = np.ones(n)
    a = int(0.006 * SR)
    env[:a] = np.linspace(0, 1, a)
    rs = int(dur * SR)
    env[rs:] = np.exp(-np.arange(n - rs) / SR / 0.04)
    click = np.zeros(n)
    c = int(0.004 * SR)
    click[:c] = np.random.default_rng(int(freq)).standard_normal(c) * np.linspace(1, 0, c) * 0.25
    am = 1 + 0.12 * np.sin(2 * math.pi * 6.6 * t + 1.3)
    return (sig / 4.4 * env * am + click) * vel


def midi(nn):
    return 440.0 * 2 ** ((nn - 69) / 12)


def organ_phrase(notes, bpm=150):
    """notes: (midi or list of midis, beats, velocity)."""
    beat = 60 / bpm
    total = sum(b for _, b, _ in notes) * beat + 0.4
    out = np.zeros(int(total * SR))
    pos = 0.0
    for nn, b, v in notes:
        chord = nn if isinstance(nn, (list, tuple)) else [nn]
        for k in chord:
            s = organ_note(midi(k), b * beat * 0.92, v / len(chord) ** 0.5)
            i = int(pos * SR)
            out[i:i + len(s)] += s[:len(out) - i]
        pos += b * beat
    return np.atleast_2d(out.astype(np.float32))


# Original stings, written for this game (not quotations of any tune or chant).
ORGAN = [
    [(60, 0.5, 0.9), (64, 0.5, 0.9), (67, 0.5, 0.95), (72, 1.5, 1.0)],
    [(55, 0.25, 0.8), (57, 0.25, 0.8), (59, 0.25, 0.85), (60, 0.25, 0.9), ([60, 64, 67], 1.25, 1.0)],
    [(74, 0.5, 0.9), (72, 0.25, 0.85), (69, 0.25, 0.85), (67, 0.5, 0.9), (64, 0.5, 0.85), ([55, 60, 64], 1.0, 1.0)],
    [([62, 65, 69], 0.5, 1.0), (None, 0.5, 0), ([62, 65, 69], 0.5, 1.0), ([64, 67, 71], 1.5, 1.0)],
    [(67, 0.125, 0.8), (69, 0.125, 0.8), (67, 0.125, 0.8), (69, 0.125, 0.8), (71, 0.25, 0.9), (74, 1.25, 1.0)],
]


def organ_stings():
    out = []
    for i, phrase in enumerate(ORGAN):
        notes = [(n, b, v) for n, b, v in phrase if n is not None] if all(n is not None for n, _, _ in phrase) else phrase
        clean = []
        for n, b, v in notes:
            clean.append((n if n is not None else 0, b, v if n is not None else 0.0))
        x = organ_phrase(clean, bpm=[150, 160, 140, 132, 170][i])
        out.append(reverb(x, 0.35))
    return out


def puck_ticks(k=4):
    """Backup puck-drop ticks (used only if the recorded ones are missing)."""
    out = []
    for i in range(k):
        n = int(0.12 * SR)
        r = np.random.default_rng(100 + i)
        x = r.standard_normal(n) * np.exp(-np.arange(n) / SR / 0.012)
        x = A.highpass(np.atleast_2d(x.astype(np.float32)), 1800)
        out.append(x)
    return out


def air_horn(chord, blasts, body, seed=0):
    """An arena's goal horn: one reed horn per note, each opening a hair after the last and climbing
    onto its pitch as the air comes, over the recorded foghorn pitched to the lowest."""
    r = np.random.default_rng(300 + seed)
    total = max(a + d for a, d in blasts) + 0.7
    out = np.zeros(int(total * SR), np.float32)
    for at, dur in blasts:
        for j, f0 in enumerate(chord):
            for det in (1.0, 1 + r.uniform(0.002, 0.005)):
                n = int((dur + 0.35) * SR)
                t = np.arange(n) / SR
                bend = 1 - 0.055 * np.exp(-t / 0.045) - 0.05 * np.clip((t - dur) / 0.25, 0, 1)
                wob = np.interp(np.arange(n), np.arange(0, n + 2400, 2400), r.normal(0, 0.0012, n // 2400 + 2)[:len(np.arange(0, n + 2400, 2400))])
                ph = 2 * math.pi * np.cumsum(f0 * det * bend * (1 + wob)) / SR + r.uniform(0, 6)
                sig = np.zeros(n)
                for k in range(1, 34):
                    f = f0 * k
                    if f > 7500:
                        break
                    # a brass bell: strong up to the 6th partial, a bump round 900 and 1900 Hz
                    amp = k ** -0.75 / (1 + (f / 2600) ** 2) * (1 + 0.9 * math.exp(-((f - 900) / 350) ** 2) + 0.5 * math.exp(-((f - 1900) / 500) ** 2))
                    sig += amp * np.sin(k * ph + r.uniform(0, 6))
                env = np.clip(t / (0.05 + 0.02 * j), 0, 1) ** 1.3 * np.where(t > dur, np.exp(-(t - dur) / 0.07), 1)
                env *= 1 + 0.06 * np.sin(2 * math.pi * (17 + 3 * j) * t)  # the reed's rattle
                i = int((at + 0.02 * j) * SR)
                k = min(n, len(out) - i)
                out[i:i + k] += (sig * env)[:k].astype(np.float32) * (1.0, 0.8, 0.6)[j]
    out = np.tanh(1.5 * out / np.abs(out).max())
    deep = np.zeros(len(out), np.float32)
    for at, dur in blasts:
        b = body[0][int(0.2 * SR):int((0.2 + min(dur, 3.2)) * SR)]
        b = A.fade(b, 0.05, 0.25)[0] / (np.abs(b).max() + 1e-9)
        i = int(at * SR)
        k = min(len(b), len(deep) - i)
        deep[i:i + k] += b[:k]
    return np.atleast_2d(out * 0.7 + deep * 0.4).astype(np.float32)


def chime(notes, seconds):
    n = int(seconds * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for at, f, v in notes:
        u = np.clip(t - at, 0, None)
        on = (t >= at) * np.clip(u / 0.004, 0, 1)
        out += v * on * (np.sin(2 * math.pi * f * u) * np.exp(-u / 0.11) + 0.25 * np.sin(2 * math.pi * f * 2.76 * u) * np.exp(-u / 0.04))
    return np.atleast_2d(out.astype(np.float32))


def phone_ring(v):
    """A desk phone in the next room: two soft bells struck fast, twice."""
    n = int(1.5 * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for start in (0.0, 0.62):
        for k in range(9):
            at = start + k * 0.048
            u = np.clip(t - at, 0, None)
            f = (740, 880, 660)[v] * (1 if k % 2 else 1.189)
            out += (t >= at) * np.clip(u / 0.002, 0, 1) * np.exp(-u / 0.12) * (np.sin(2 * math.pi * f * u) + 0.35 * np.sin(2 * math.pi * f * 2.4 * u) * np.exp(-u / 0.05))
    return A.lowpass(np.atleast_2d(out.astype(np.float32)), 4200)


def thunk(f, seed=0):
    """A bank of arena lights going off: the breaker's clack and the hall's low thump after it."""
    r = np.random.default_rng(500 + seed)
    n = int(1.2 * SR)
    t = np.arange(n) / SR
    clack = A.lowpass(A.highpass(np.atleast_2d((r.standard_normal(n) * np.exp(-t / 0.012)).astype(np.float32)), 700), 5000)[0]
    low = np.sin(2 * math.pi * np.cumsum(f * (1 + 0.8 * np.exp(-t / 0.03))) / SR) * np.exp(-t / 0.22)
    return np.atleast_2d((0.8 * low + 0.7 * clack).astype(np.float32))


def drum_air(seed):
    """The blower of the lottery machine with the balls knocking about in it (6 s)."""
    r = np.random.default_rng(600 + seed)
    n = int(6 * SR)
    t = np.arange(n) / SR
    x = A.lowpass(A.highpass(np.atleast_2d(r.standard_normal(n).astype(np.float32)), 180), 1400)[0] * 0.5
    x *= 1 + 0.15 * np.sin(2 * math.pi * 3.1 * t)
    for at in np.sort(r.uniform(0.2, 5.8, 95)):
        p = pop(r.uniform(500, 1100), int(at * 1000))[0]
        i = int(at * SR)
        k = min(len(p), n - i)
        x[i:i + k] += p[:k] * r.uniform(0.15, 0.7)
    env = np.clip(t / 0.7, 0, 1) * np.clip((6 - t) / 1.4, 0, 1)
    return np.atleast_2d((x * env).astype(np.float32))


def pop(f, seed):
    """A light hollow ball knocking on plastic."""
    r = np.random.default_rng(700 + seed)
    n = int(0.16 * SR)
    t = np.arange(n) / SR
    x = np.sin(2 * math.pi * f * t) * np.exp(-t / 0.018) + 0.5 * np.sin(2 * math.pi * f * 2.3 * t) * np.exp(-t / 0.009) + 0.25 * r.standard_normal(n) * np.exp(-t / 0.003)
    return np.atleast_2d(x.astype(np.float32))


def foil_tear(seed):
    """A foil wrapper torn along its top: a run of tiny crackles that gets denser and brighter."""
    r = np.random.default_rng(800 + seed)
    n = int(0.62 * SR)
    x = np.zeros(n)
    for at in 0.55 * np.sqrt(r.uniform(0, 1, 420)):
        k = int(r.uniform(0.0006, 0.004) * SR)
        i = int(at * SR)
        if i + k < n:
            x[i:i + k] += r.standard_normal(k) * np.hanning(k) * r.uniform(0.15, 1) ** 2
    hiss = r.standard_normal(n) * np.clip(np.arange(n) / SR / 0.5, 0, 1) ** 1.5 * 0.16
    x = (x + hiss) * np.clip((n - np.arange(n)) / SR / 0.05, 0, 1)
    return A.highpass(np.atleast_2d(x.astype(np.float32)), 1400)


def card_flip(seed):
    """Stiff card turned over and laid down: a short brush of air, then the slap."""
    r = np.random.default_rng(900 + seed)
    n = int(0.2 * SR)
    t = np.arange(n) / SR
    at = 0.07 + 0.01 * seed
    brush = A.highpass(np.atleast_2d(r.standard_normal(n).astype(np.float32)), 1800)[0] * np.exp(-((t - at * 0.6) / 0.022) ** 2) * 0.3
    u = np.clip(t - at, 0, None)
    slap = (t >= at) * (r.standard_normal(n) * np.exp(-u / 0.006) + 0.8 * np.sin(2 * math.pi * 210 * u) * np.exp(-u / 0.014))
    return A.lowpass(np.atleast_2d((brush + slap).astype(np.float32)), 6500)


def pat(seed):
    """A cap landing on ice: soft and short."""
    r = np.random.default_rng(1000 + seed)
    n = int(0.12 * SR)
    t = np.arange(n) / SR
    x = r.standard_normal(n) * np.exp(-t / r.uniform(0.012, 0.022)) * np.clip(t / 0.003, 0, 1)
    return A.lowpass(np.atleast_2d(x.astype(np.float32)), r.uniform(900, 1600))


# ── The sound set ─────────────────────────────────────────────────────────────────────────

def build_set():
    S = {}

    def add(key, kind, clips, **kw):
        S[key] = dict(kind=kind, clips=clips, **kw)

    # skates
    add('skate_stride', 'oneshot', [c for c in (
        pick_onsets(655958, 3, 0.32) + pick_onsets(379329, 2, 0.32) + pick_segments(450717, 1, rel_db=-14, tail=0.4))], hp=180)
    add('skate_stop', 'oneshot', pick_onsets(249833, 4, 0.65, cen=(3500, 1e9), spacing=0.7) + pick_segments(593623, 1, rel_db=-18, tail=0.7), hp=250)
    add('skate_cross', 'oneshot', pick_onsets(249833, 5, 0.26, cen=(4500, 1e9), skip=4, spacing=0.3), hp=250)
    # sticks
    add('stick_handle', 'oneshot', pick_onsets(655873, 6, 0.11, spacing=0.25), hp=300)
    add('stick_pass', 'oneshot', pick_onsets(707784, 5, 0.24, thresh_db=16, cen=(2500, 1e9), spacing=0.4), hp=150)
    add('stick_receive', 'oneshot', pick_onsets(154778, 5, 0.14, spacing=0.3), hp=200, lp=6000)
    # shots
    add('shot_wrist', 'oneshot', pick_onsets(422610, 5, 0.38, spacing=2.0), hp=150)
    # a real slap shot in an empty rink, from behind the net, with that rink's own echo; a stick close by
    # (the practice recording) for the crack the far microphone lost
    near_slap = pick_onsets(416981, 5, 0.7, cen=(1800, 1e9), spacing=3.0)
    add('shot_slap', 'oneshot', [mix(rink(t, w), norm_peak(A.fade(near_slap[i][:, :int(0.3 * SR)], 0.001, 0.2), -6)) for i, (t, w) in enumerate(((158.74, 0.95), (112.27, 0.34), (61.27, 0.95), (189.27, 0.95), (11.15, 0.95)))], hp=70)
    # saves
    add('save_pad', 'oneshot', [load(614064)[:, :int(0.5 * SR)]] + pick_segments(519262, 2, rel_db=-20, tail=0.3) + pick_onsets(481921, 1, 0.3, times=[1.105]), lp=2600, hp=60)
    add('save_glove', 'oneshot', pick_onsets(432502, 3, 0.22, spacing=0.5) + pick_segments(164499, 1, rel_db=-20, min_len=0.004, tail=0.22) + pick_segments(816984, 1, rel_db=-20, min_len=0.004, tail=0.22), hp=120)
    add('save_blocker', 'oneshot', pick_onsets(481921, 3, 0.22, cen=(3000, 1e9), spacing=0.3) + pick_segments(813394, 1, rel_db=-18, min_len=0.004, tail=0.22) + pick_onsets(432502, 1, 0.22, skip=3), hp=150)
    # iron
    irons = pick_segments(406490, 1, rel_db=-24, tail=1.0) + pick_segments(336000, 1, rel_db=-30, tail=0.45) + pick_segments(734237, 1, rel_db=-30, tail=1.2)
    add('post', 'oneshot', irons + [resample(irons[0], 1.12), resample(irons[2], 1.19)], hp=300)
    # boards and glass (puck)
    add('boards_puck', 'oneshot', [rink(t, w) for t, w in ((47.38, 1.0), (64.45, 1.0), (166.66, 1.0), (63.55, 0.9))] + pick_onsets(450719, 2, 0.55, spacing=1.0), hp=60)
    add('glass_puck', 'oneshot', pick_onsets(446253, 3, 0.3, times=[2.145, 6.1, 10.13, 17.85], spacing=0.6) + pick_segments(406261, 1, rel_db=-24, tail=0.5) + pick_onsets(483499, 1, 0.3, times=[1.685]), hp=150)
    # bodies
    thuds = [load(614064)[:, :int(0.45 * SR)]] + pick_segments(519262, 3, rel_db=-20, tail=0.35) + pick_onsets(481921, 1, 0.35, times=[1.105])
    woods = pick_onsets(521010, 5, 0.45, spacing=0.6)
    s161 = segments(load(161996), rel_db=-6, min_gap=0.05)
    big = cut(load(161996), s161[0][0] - 0.01, s161[0][0] + 1.0) if s161 else woods[0]
    # the wall of a real rink giving way (the puck's boom off it, an octave part down: a man is heavier), the body on top
    wall = [A.lowpass(resample(rink(t, 1.0), r), 2600) for t, r in ((47.38, 0.72), (166.66, 0.68), (64.45, 0.75), (101.47, 0.8))]
    add('boards_body', 'oneshot', [mix(norm_peak(A.fade(big, 0.001, 0.6), -2), norm_peak(wall[1], -6))] + [mix(norm_peak(wall[i], -3), norm_peak(A.lowpass(thuds[i % len(thuds)], 1500), -2), norm_peak(woods[i % len(woods)], -10)) for i in range(4)], hp=40)
    glass_k = pick_onsets(446253, 3, 0.4, times=[14.31, 10.6, 10.865], spacing=0.2)
    add('glass_body', 'oneshot', [mix(norm_peak(glass_k[i % len(glass_k)], -4), norm_peak(A.lowpass(thuds[(i + 1) % len(thuds)], 1600), -1), norm_peak(woods[(i + 2) % len(woods)], -8)) for i in range(4)], hp=40)
    add('check', 'oneshot', [A.lowpass(t, 2200) for t in thuds], hp=40)
    add('fight_punch', 'oneshot', pick_onsets(816107, 5, 0.22, spacing=0.8) + pick_segments(348241, 1, rel_db=-20, tail=0.3), hp=90)
    rustle = load(427211)
    add('fight_scuffle', 'oneshot', [cut(rustle, a, a + 1.6) for a in (loudest_window(427211, 1.6), 20.0, 55.0)], hp=200)
    # officials
    add('whistle', 'oneshot', pick_segments(218318, 1, rel_db=-30, max_len=3.4, post=0.25) + pick_segments(568995, 3, rel_db=-26, min_gap=0.2, max_len=2.5, post=0.25) + pick_segments(538422, 1, rel_db=-30, post=0.25), hp=900)
    add('puck_drop', 'oneshot', pick_onsets(154778, 4, 0.1, skip=5, spacing=0.3), hp=500)
    # horns: three air horns bolted together (each its own pitch, a breath apart), the recorded foghorn as the body
    fog = load(507471)
    fs = segments(fog, rel_db=-14, min_gap=0.3)
    fog_body = to_mono(cut(fog, fs[0][0], fs[0][0] + 4.0) if fs else cut(fog, 0, 4))
    goal = []
    for i, (chord, blasts) in enumerate([
        ((155.6, 233.1, 311.1), [(0.0, 4.6)]),
        ((138.6, 207.7, 277.2), [(0.0, 1.1), (1.45, 1.1), (2.9, 2.6)]),
        ((146.8, 220.0, 293.7), [(0.0, 3.0), (3.4, 1.6)]),
    ]):
        goal.append(reverb(A.lowpass(air_horn(chord, blasts, fog_body, seed=i), 6500), 0.34))
    add('horn_goal', 'oneshot', goal, target=-14, synth='three synthesised air horns; body = CC0 PVC foghorn 507471')
    add('horn_period', 'oneshot', [reverb(horn_tone((146.8, 220.0), 2.4, attack=0.05, bright=3200, seed=5), 0.3),
                                   reverb(horn_tone((138.6, 207.7), 2.6, attack=0.05, bright=3000, seed=6), 0.3),
                                   reverb(horn_tone((155.6, 233.1), 2.5, attack=0.05, bright=3400, seed=8), 0.3)], target=-15, synth='synthesised')
    add('organ', 'oneshot', organ_stings(), target=-18, synth='synthesised (original phrases)')

    # ── the building (crowd.py) ──
    # Clamp far enough that no single voice leads, not so far that people turn into surf: process.py prints and
    # check.py holds both ends (tone: single pitches; flutter: the syllables of real voices; plain noise is 4.7 / 0.76).
    def mono_of(fid, a, b, db=11):
        return C.tame(to_mono(cut(load(fid), a, b)), db)[0]

    def seamless(fid, a, b, db=11):
        return make_loop(C.tame(to_mono(cut(load(fid), a, b)), db), 1.0)[0]
    hall = lambda x, wet: reverb(A.highpass(x, 90), wet)[:, :x.shape[1]]  # noqa: E731
    wrap = lambda x, wet=0.2: make_loop(hall(x, wet)[:, SR:], 2.0)  # noqa: E731
    near = [seamless(763829, 1.5, 12.5), seamless(678541, 1.0, 26.0)]
    far = [seamless(480765, 1.0, 26.0)]
    shout = [mono_of(763829, 0.85, 13.0), mono_of(678541, 0.3, 13.0)]
    buzz = [seamless(480725, 2.0, 40.0), seamless(480725, 38.0, 75.0)]
    boos = [seamless(764142, 1.2, 11.8), seamless(678539, 1.0, 25.0), seamless(678538, 0.0, 10.0)]
    sigh = [mono_of(764215, max(0, t - 0.3), t + 3.0) for t in top_windows(764215, 2.4, 3, spacing=3.0)] + [mono_of(619007, 0.1, 1.7)]

    def yell(secs, copies, seed, scatter):
        """Voices up front, the mass of a very large crowd behind them."""
        return C.stack(shout, secs, copies, 1.6, seed=seed, aligned=True, scatter=scatter) + 0.55 * C.stack(far, secs, 3, 1.5, seed=seed + 7)

    # ── two full buildings (arena.py): as they were, not built up ──
    def real(name, over=13.0):
        # (the biggest goal has one held note in it from its second second on: held down harder)
        return [R.clean(cut(load(f), a, b), 220 if name == 'roar' else 140, 6.0 if a == 445.6 else over) for f, a, b in R.TAKES[name]]

    def stretch(name, layers, over=12.0, xf=1.2):
        return R.bed([R.clean(cut(load(f), a, b), 220 if name == 'roar' else 140, over) for f, a, b in R.BEDS[name]], layers, xf=xf)
    house = R.wide(stretch('roar', 3, xf=0.7))
    # a goal: the real thing leads, the roar of the same building holds it and lets it down
    add('crowd_roar', 'crowd', lambda: [R.reaction(t, house, 12.0, i, up=0.35, hold=3.6 + 0.3 * i, tau=2.7, under_db=-3.5, away=2.2, dull=3200) for i, t in enumerate(real('roar'))], target=-18, fin=0.02, fout=2.5)
    add('crowd_cheer', 'crowd', lambda: [R.reaction(t, house, 5.0, i, up=0.4, hold=0.8, tau=1.2, under_db=-9) for i, t in enumerate(real('cheer'))], target=-19, fin=0.02, fout=1.2)
    # a chance: everybody sees it. Rises, and lets go
    add('crowd_swell', 'crowd', lambda: [R.reaction(t, house, min(4.4, t.shape[1] / SR), i, up=0.8, hold=0.4, tau=0.7, under_db=-12) for i, t in enumerate(real('swell'))], target=-20, fin=0.08, fout=1.0)
    # missed, or it is in the wrong net: the 'oh' of a full building
    add('crowd_groan', 'crowd', lambda: [R.reaction(t, house, 3.6, i, up=0.25, hold=0.3, tau=0.7, under_db=-14) for i, t in enumerate(real('groan'))], target=-19, fin=0.03, fout=0.9)
    add('crowd_boo', 'crowd', lambda: [C.swell(hall(C.stack(boos, 6.0, 7, 2.5, seed=80 + i), 0.2), 0.7, 2.4, 1.5, dull=900) for i in range(4)], target=-19, fin=0.1, fout=1.2)
    # the visitors' few hundred, high up on the far side: few voices, far away
    add('crowd_away', 'crowd', lambda: [C.swell(A.lowpass(hall(C.stack(shout, 5.0, 3, 1.5, seed=90 + i, aligned=True, scatter=0.3), 0.5), 3200), 0.4, 1.3, 1.2) for i in range(3)], target=-20, fin=0.03, fout=1.2)
    # the board asks, the building claps (original patterns)
    beat = 60 / 118
    ask = [
        [(i * beat, min(1, 0.35 + 0.12 * i)) for i in range(12)],
        [((bar * 4 + b) * beat, min(1, 0.45 + 0.2 * bar)) for bar in range(3) for b in (0, 1, 2, 2.5, 3)],
        [(sum(1 / (1.6 + 0.33 * k) for k in range(i)), min(1, 0.3 + 0.05 * i)) for i in range(17)],
    ]
    add('crowd_clap', 'crowd', lambda: [reverb(C.claps(7.0, p, seed=i), 0.3)[:, :int(8 * SR)] for i, p in enumerate(ask)], target=-20, fin=0.01, fout=1.0, synth='synthesised')
    # beds (stereo). The game never loops them end to end: it plays overlapping stretches from anywhere in them.
    add('bed_calm', 'bed', lambda: [stretch('calm', 2)], target=-26)
    add('bed_murmur', 'bed', lambda: [stretch('murmur', 2)], target=-26)
    add('bed_hot', 'bed', lambda: [stretch('hot', 3)], target=-26)
    # the held roar: the arenas' own, over the packed crowd of the last set, which has the length they lack
    add('bed_roar', 'bed', lambda: [bed_roar(house, wrap(C.stack(near, 36, 6, 1.6, seed=4) + 0.5 * C.stack(far, 36, 2, 1.5, seed=11)))], target=-26)
    add('bed_boo', 'bed', lambda: [wrap(C.stack(boos, 30, 6, 2.5, seed=5))], target=-26)
    # the empty rink between two plays has five clean seconds: their sound (fans, ice plant, hall), drawn out to half a minute
    add('bed_room', 'bed', lambda: [R.air([cut(load(542620), a, b) for a, b in ((148.3, 150.4), (150.7, 151.8), (152.9, 153.8))], 30, seed=3)], target=-30)
    add('bed_chant', 'bed', lambda: [wrap(C.stack([seamless(678542, 0, 21.8)], 30, 5, 1.5, seed=6))], target=-26)

    # ── away from the ice, and the shows (synthesised) ──
    add('phone_ring', 'oneshot', [phone_ring(p) for p in (0, 1, 2)], target=-22, synth='synthesised')
    add('phone_text', 'oneshot', [chime([(0, 880, 0.5), (0.09, 1318.5, 0.7)], 0.45), chime([(0, 987.8, 0.5), (0.09, 1480, 0.7)], 0.45), chime([(0, 784, 0.5), (0.09, 1174.7, 0.7)], 0.45)], target=-24, synth='synthesised')
    add('lights_out', 'oneshot', [reverb(thunk(f, seed=i), 0.35) for i, f in enumerate((52, 47, 58))], target=-16, synth='synthesised')
    add('drum_air', 'oneshot', [drum_air(i) for i in range(3)], target=-26, synth='synthesised')
    add('ball_pop', 'oneshot', [pop(f, i) for i, f in enumerate((420, 470, 380))], target=-19, synth='synthesised')
    add('reveal', 'oneshot', [reverb(organ_phrase(p, bpm=132), 0.4) for p in (
        [(55, 0.25, 0.7), (60, 0.25, 0.8), ([60, 64, 67, 72], 2.0, 1.0)],
        [(57, 0.25, 0.7), (62, 0.25, 0.8), ([62, 66, 69, 74], 2.0, 1.0)],
        [(53, 0.25, 0.7), (58, 0.25, 0.8), ([58, 62, 65, 70], 2.0, 1.0)])], target=-20, synth='synthesised (original phrases)')
    add('pack_tear', 'oneshot', [foil_tear(i) for i in range(3)], target=-20, synth='synthesised')
    add('card_flip', 'oneshot', [card_flip(i) for i in range(4)], target=-22, synth='synthesised')
    add('hat_land', 'oneshot', [pat(i) for i in range(5)], target=-22, synth='synthesised')
    return S


def bed_roar(house, mass):
    n = mass.shape[1]
    h = np.take(house, np.arange(n), axis=1, mode='wrap')
    u = lambda x: x / np.sqrt((x ** 2).mean())  # noqa: E731
    f = int(1.5 * SR)  # house does not end where mass ends: cross its end into its beginning
    k = np.linspace(0, 1, f) * np.pi / 2
    h[:, -f:] = h[:, -f:] * np.cos(k) + np.take(house, np.arange(-f, 0), axis=1, mode='wrap') * np.sin(k)
    return u(h) + 0.6 * u(mass)


def finish(key, spec, clip):
    kind = spec['kind']
    x = np.atleast_2d(clip).astype(np.float32)
    if kind != 'bed':
        x = to_mono(x) if kind == 'oneshot' and not spec.get('synth') else x
    if spec.get('hp'):
        x = A.highpass(x, spec['hp'])
    if spec.get('lp'):
        x = A.lowpass(x, spec['lp'])
    if kind == 'oneshot':
        x = A.trim_silence(x, thresh_db=-48, pre=0.003, post=0.03)
        x = A.fade(x, 0.002, min(0.08, x.shape[1] / SR / 3))
    elif kind == 'crowd':
        x = A.fade(x, spec.get('fin', 0.2), spec.get('fout', 1.0))
    target = spec.get('target', TARGET[kind])
    x = x * 10 ** ((target - A.level(x, kind)) / 20)
    limited = False
    # a sharp hit: peak limiting (crest factor), then the loudness is re-aimed - two passes of
    # at most 9 dB each, which only ever touch the first millisecond or two of a stick crack
    for _ in range(2):
        if kind == 'bed' or A.true_peak_db(x) <= CEIL:
            break
        x = A.limit(x, CEIL - 0.3, 9.0)
        x = x * 10 ** ((target - A.level(x, kind)) / 20)
        limited = True
    tp = A.true_peak_db(x)
    if tp > CEIL:  # cap: never clip, even if that leaves it under target (see CEIL)
        x = x * 10 ** ((CEIL - tp) / 20)
        limited = True
    return x, limited


def main():
    t0 = time.time()
    os.makedirs(OUT, exist_ok=True)
    # SFX_ONLY=crowd,bed re-makes only the sounds that start so (the rest stay as they are)
    only = tuple(k for k in os.environ.get('SFX_ONLY', '').split(',') if k)
    old = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf8'))['sounds'] if only else {}
    for f in os.listdir(OUT):
        if f.startswith(only) and f.endswith('.ogg') if only else f.endswith('.ogg') or f == 'manifest.json':
            os.remove(os.path.join(OUT, f))
    S = build_set()
    want = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'keys.json'), encoding='utf8'))['keys'])
    if set(S) != want:
        raise SystemExit(f'Error sound set differs from keys.json: missing {sorted(want - set(S))}, extra {sorted(set(S) - want)}')
    manifest = {'version': 1, 'sampleRate': SR, 'built': time.strftime('%Y-%m-%d'), 'sounds': {}}
    total = 0
    for key, spec in S.items():
        if only and not key.startswith(only):
            manifest['sounds'][key] = old[key]
            continue
        if callable(spec['clips']):
            spec['clips'] = spec['clips']()
        files = []
        for i, clip in enumerate(spec['clips']):
            if clip is None or np.atleast_2d(clip).shape[1] < int(0.02 * SR):
                continue
            x, limited = finish(key, spec, clip)
            name = f'{key}_{i + 1}.ogg'
            path = os.path.join(OUT, name)
            kb = 96 if (x.shape[0] == 1) else (96 if spec['kind'] == 'bed' else 80)
            A.encode_opus(x, path, kbps=kb)
            files.append({'file': name, 'dur': round(x.shape[1] / SR, 3), 'ch': int(x.shape[0]),
                          'lufs': round(A.level(x, spec['kind']), 1), 'peakDb': round(A.true_peak_db(x), 2), 'peakLimited': limited})
            total += os.path.getsize(path)
        entry = {'kind': spec['kind'], 'target': spec.get('target', TARGET[spec['kind']]), 'files': files}
        if key.startswith(('crowd', 'bed')):
            entry['tone'] = [round(v, 1) for v in C.tonality(np.concatenate([np.atleast_2d(c)[:1] for c in spec['clips']], axis=1))]
            entry['flutter'] = round(C.flutter(np.concatenate([np.atleast_2d(c)[:1, :3 * SR] if spec['kind'] == 'crowd' else np.atleast_2d(c)[:1] for c in spec['clips']], axis=1)), 2)
        if spec.get('synth'):
            entry['synth'] = spec['synth']
        manifest['sounds'][key] = entry
        print(f"built {key}: {len(files)} variants, {files[0]['dur']} s{', tone ' + str(entry['tone']) + ' flutter ' + str(entry['flutter']) if 'tone' in entry else ''}")
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    print(f'ok export {total / 1e6:.2f} MB, {sum(len(v["files"]) for v in manifest["sounds"].values())} files in {time.time() - t0:.0f} s')


if __name__ == '__main__':
    main()
