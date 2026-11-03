"""Cut, synthesise, loudness-normalise and encode the match soundscape (npm run build:sfx, 'process').

Reads the CC0 previews fetched into $SFX_LAB/src, writes Ogg/Opus files + manifest.json into
$SFX_LAB/export. Every cut is deterministic (onset/segment detection on the recording, picked by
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

LAB = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
SRC = os.path.join(LAB, 'src')
OUT = os.path.join(LAB, 'export')
SR = A.SR
RNG = np.random.default_rng(1977)

_cache = {}
TARGET = A.TARGET
# True-peak ceiling before encoding. Decoders differ on sharp transients: Chromium's Opus decoder
# (what the game uses) returned stick cracks up to +1.8 dB over FFmpeg's, so the build leaves 3 dB.
CEIL = -3.0


def load(fid):
    if fid not in _cache:
        _cache[fid] = A.decode(os.path.join(SRC, f'fs{fid}.mp3'))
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
    add('shot_slap', 'oneshot', pick_onsets(416981, 5, 0.7, cen=(1800, 1e9), spacing=3.0), hp=80)
    # saves
    add('save_pad', 'oneshot', [load(614064)[:, :int(0.5 * SR)]] + pick_segments(519262, 2, rel_db=-20, tail=0.3) + pick_onsets(481921, 1, 0.3, times=[1.105]), lp=2600, hp=60)
    add('save_glove', 'oneshot', pick_onsets(432502, 3, 0.22, spacing=0.5) + pick_segments(164499, 1, rel_db=-20, min_len=0.004, tail=0.22) + pick_segments(816984, 1, rel_db=-20, min_len=0.004, tail=0.22), hp=120)
    add('save_blocker', 'oneshot', pick_onsets(481921, 3, 0.22, cen=(3000, 1e9), spacing=0.3) + pick_segments(813394, 1, rel_db=-18, min_len=0.004, tail=0.22) + pick_onsets(432502, 1, 0.22, skip=3), hp=150)
    # iron
    irons = pick_segments(406490, 1, rel_db=-24, tail=1.0) + pick_segments(336000, 1, rel_db=-30, tail=0.45) + pick_segments(734237, 1, rel_db=-30, tail=1.2)
    add('post', 'oneshot', irons + [resample(irons[0], 1.12), resample(irons[2], 1.19)], hp=300)
    # boards and glass (puck)
    add('boards_puck', 'oneshot', pick_onsets(450719, 4, 0.55, spacing=1.0) + pick_onsets(521010, 1, 0.3, times=[8.35]), hp=70)
    add('glass_puck', 'oneshot', pick_onsets(446253, 3, 0.3, times=[2.145, 6.1, 10.13, 17.85], spacing=0.6) + pick_segments(406261, 1, rel_db=-24, tail=0.5) + pick_onsets(483499, 1, 0.3, times=[1.685]), hp=150)
    # bodies
    thuds = [load(614064)[:, :int(0.45 * SR)]] + pick_segments(519262, 3, rel_db=-20, tail=0.35) + pick_onsets(481921, 1, 0.35, times=[1.105])
    woods = pick_onsets(521010, 5, 0.45, spacing=0.6)
    s161 = segments(load(161996), rel_db=-6, min_gap=0.05)
    big = cut(load(161996), s161[0][0] - 0.01, s161[0][0] + 1.0) if s161 else woods[0]
    add('boards_body', 'oneshot', [big] + [mix(norm_peak(woods[i % len(woods)], -3), norm_peak(A.lowpass(thuds[i % len(thuds)], 1500), -2)) for i in range(4)], hp=40)
    glass_k = pick_onsets(446253, 3, 0.4, times=[14.31, 10.6, 10.865], spacing=0.2)
    add('glass_body', 'oneshot', [mix(norm_peak(glass_k[i % len(glass_k)], -4), norm_peak(A.lowpass(thuds[(i + 1) % len(thuds)], 1600), -1), norm_peak(woods[(i + 2) % len(woods)], -8)) for i in range(4)], hp=40)
    add('check', 'oneshot', [A.lowpass(t, 2200) for t in thuds], hp=40)
    add('fight_punch', 'oneshot', pick_onsets(816107, 5, 0.22, spacing=0.8) + pick_segments(348241, 1, rel_db=-20, tail=0.3), hp=90)
    rustle = load(427211)
    add('fight_scuffle', 'oneshot', [cut(rustle, a, a + 1.6) for a in (loudest_window(427211, 1.6), 20.0, 55.0)], hp=200)
    # officials
    add('whistle', 'oneshot', pick_segments(218318, 1, rel_db=-30, max_len=3.4, post=0.25) + pick_segments(568995, 3, rel_db=-26, min_gap=0.2, max_len=2.5, post=0.25) + pick_segments(538422, 1, rel_db=-30, post=0.25), hp=900)
    add('puck_drop', 'oneshot', pick_onsets(154778, 4, 0.1, skip=5, spacing=0.3), hp=500)
    # horns
    fog = load(507471)
    fs = segments(fog, rel_db=-14, min_gap=0.3)
    fog_body = cut(fog, fs[0][0], fs[0][0] + 4.0) if fs else cut(fog, 0, 4)
    goal = []
    for i, (chord, ratio) in enumerate([((116.5, 174.6), 1.0), ((103.8, 155.6, 207.6), 0.92), ((123.5, 185.0), 1.06)]):
        tone = horn_tone(chord, 3.6, seed=i)
        body = norm_peak(resample(to_mono(fog_body), ratio)[:, :tone.shape[1]], -9)
        goal.append(reverb(mix(norm_peak(tone, -3), body), 0.3))
    add('horn_goal', 'oneshot', goal, target=-14, synth='tonal layer synthesised; body = CC0 PVC foghorn 507471')
    add('horn_period', 'oneshot', [reverb(horn_tone((146.8, 220.0), 2.4, attack=0.05, bright=3200, seed=5), 0.3),
                                   reverb(horn_tone((138.6, 207.7), 2.6, attack=0.05, bright=3000, seed=6), 0.3),
                                   reverb(horn_tone((155.6, 233.1), 2.5, attack=0.05, bright=3400, seed=8), 0.3)], target=-15, synth='synthesised')
    add('organ', 'oneshot', organ_stings(), target=-18, synth='synthesised (original phrases)')
    # crowd one-offs
    def crowd_cut(fid, lens, n=1):
        x = load(fid)
        t0 = loudest_window(fid, lens)
        return [cut(x, max(0, t0 - 1.0), t0 + lens)]
    add('crowd_roar', 'crowd', crowd_cut(480765, 7) + region(480765, 0, 7.5) + crowd_cut(678541, 7) + crowd_cut(763829, 7), target=-18, fin=0.25, fout=1.6)
    swell = load(264499)
    add('crowd_swell', 'crowd', [cut(swell, max(0, a - 0.6), a + 3.0) for a in top_windows(264499, 2.4, 4, spacing=3.6)], target=-19, fin=0.15, fout=0.9)
    add('crowd_groan', 'crowd', [cut(load(764215), max(0, a - 0.3), a + 3.2) for a in top_windows(764215, 2.4, 3, spacing=3.0)] + region(619007, 0, 3.0), target=-19, fin=0.08, fout=0.8)
    add('crowd_boo', 'crowd', region(678539, 2.0, 7.5) + region(678539, 12.0, 17.0) + region(678538, 0, 5.0) + crowd_cut(764142, 5), target=-19, fin=0.3, fout=1.2)
    # beds (stereo loops)
    a = steadiest_window(506454, 32)
    add('bed_calm', 'bed', [make_loop(cut(load(506454), a, a + 32))], target=-26)
    add('bed_murmur', 'bed', [make_loop(cut(load(260123), 0, 22.0), 1.0)], target=-26)
    a = steadiest_window(480725, 30)
    add('bed_hot', 'bed', [make_loop(cut(load(480725), a, a + 30))], target=-26)
    a = steadiest_window(148175, 30)
    add('bed_room', 'bed', [make_loop(cut(load(148175), a, a + 30))], target=-30)
    add('bed_chant', 'bed', [make_loop(cut(load(678542), 0, 21.8), 0.8), make_loop(cut(load(764124), 0, 9.0), 0.8)], target=-24)
    return S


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
    for f in os.listdir(OUT):
        if f.endswith('.ogg') or f == 'manifest.json':
            os.remove(os.path.join(OUT, f))
    S = build_set()
    want = set(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'keys.json'), encoding='utf8'))['keys'])
    if set(S) != want:
        raise SystemExit(f'Error sound set differs from keys.json: missing {sorted(want - set(S))}, extra {sorted(set(S) - want)}')
    manifest = {'version': 1, 'sampleRate': SR, 'built': time.strftime('%Y-%m-%d'), 'sounds': {}}
    total = 0
    for key, spec in S.items():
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
        if spec.get('synth'):
            entry['synth'] = spec['synth']
        manifest['sounds'][key] = entry
        print(f"built {key}: {len(files)} variants")
    json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
    print(f'ok export {total / 1e6:.2f} MB, {sum(len(v["files"]) for v in manifest["sounds"].values())} files in {time.time() - t0:.0f} s')


if __name__ == '__main__':
    main()
