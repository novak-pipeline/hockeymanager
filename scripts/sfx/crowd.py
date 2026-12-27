"""Turning small-crowd recordings into an arena (used by process.py). numpy only.

The raw recordings are 20 to 200 people close to a microphone. Every single voice sticks out: a
held "wooo", a whistle, an "ooh" that glides down. Two steps make a building of them:
  tame()   pulls single pitches back into the noise around them (a bin that stands more than a few
           dB over its neighbours is one voice or one whistle, never a crowd);
  stack()  lays many copies over each other, each from another place in the recording, at another
           pitch, from another seat: no voice and no event can be followed any more.
Too much of either and a crowd turns into surf, so two measures hold it from both sides (process.py
prints them, check.py has the limits): tonality(), how far single pitches stand out, and flutter(),
how much of the quick rise and fall of real syllables is left.
"""
import math
import numpy as np
import audiolib as A

SR = A.SR


def _smooth(db, k):
    pad = np.pad(db, ((k // 2, k // 2), (0, 0)), mode='edge')
    cs = np.cumsum(np.concatenate([np.zeros((1, pad.shape[1])), pad]), axis=0)
    return (cs[k:] - cs[:-k]) / k


def tame(x, over_db=11.0, n=4096, hop=1024, width=41):
    """Clamp every STFT bin to `over_db` above the mean level of the bins around it."""
    win = np.hanning(n + 1)[:n]
    out = []
    for c in np.atleast_2d(x):
        c = np.pad(c.astype(np.float64), (n, n))
        frames = 1 + (len(c) - n) // hop
        idx = np.arange(n)[None, :] + hop * np.arange(frames)[:, None]
        S = np.fft.rfft(c[idx] * win, axis=1).T
        db = 20 * np.log10(np.abs(S) + 1e-9)
        cut = np.minimum(0.0, _smooth(db, width) + over_db - db)
        cut[:3] = 0
        y = np.fft.irfft((S * 10 ** (cut / 20)).T, n, axis=1) * win
        o = np.zeros(len(c))
        w = np.zeros(len(c))
        for i in range(frames):
            o[i * hop:i * hop + n] += y[i]
            w[i * hop:i * hop + n] += win ** 2
        out.append((o / np.maximum(w, 1e-3))[n:-n])
    return np.array(out, dtype=np.float32)


def shift(m, rate, start, n):
    """n samples of the mono recording m from `start`, at `rate`, wrapped round (m is a loop)."""
    pos = (start + np.arange(n) * rate) % (len(m) - 1)
    i = pos.astype(np.int64)
    f = (pos - i).astype(np.float32)
    return m[i] * (1 - f) + m[i + 1] * f


def stack(sources, seconds, copies, semis=2.5, seed=0, aligned=False, scatter=0.25):
    """`copies` layers of the mono recordings over each other in stereo. aligned: every copy starts at
    its recording's beginning within `scatter` seconds (a reaction: everybody starts together);
    otherwise from anywhere (a bed)."""
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    out = np.zeros((2, n), np.float32)
    for i in range(copies):
        m = sources[i % len(sources)]
        m = m / (np.sqrt((m ** 2).mean()) + 1e-9)
        rate = 2 ** (r.uniform(-semis, semis) / 12)
        g = 10 ** (r.uniform(-12, 0) / 20)
        a = (r.uniform(-0.9, 0.9) + 1) * math.pi / 4
        if aligned:
            late = int(abs(r.normal(0, scatter)) * SR)
            k = min(n - late, int((len(m) - 2) / rate))
            c = np.zeros(n, np.float32)
            c[late:late + k] = shift(m, rate, 0, k)
        else:
            c = shift(m, rate, r.uniform(0, len(m)), n)
        # a seat further back is duller
        c = A.lowpass(c, r.uniform(3500, 11000))[0]
        out[0] += c * g * math.cos(a)
        out[1] += c * g * math.sin(a)
    return out / math.sqrt(copies)


def swell(x, up, hold, tau, dull=1400):
    """The shape of a reaction: up in `up` s, held, then away with time constant `tau`; the top end
    goes first, as fewer and fewer still shout."""
    n = x.shape[1]
    t = np.arange(n) / SR
    env = np.where(t < up, np.sin(np.clip(t / up, 0, 1) * math.pi / 2) ** 2, np.where(t < up + hold, 1.0, np.exp(-(t - up - hold) / tau)))
    k = np.clip((t - up - hold * 0.6) / (tau * 2.2), 0, 1)
    return ((x * (1 - k) + A.lowpass(x, dull) * k * 1.25) * env).astype(np.float32)


def tonality(x, n=8192, hop=24000):
    """How far single pitches stand over the noise around them, dB, half second by half second:
    (median, 90th percentile) for 250..4500 Hz. A sung note is 30+, a dense crowd 6..11."""
    m = A.mono(np.atleast_2d(x)).astype(np.float64)
    f = np.fft.rfftfreq(n, 1 / SR)
    b = (f > 250) & (f < 4500)
    win = np.hanning(n)
    out = []
    for i in range(0, max(1, len(m) - hop), hop):
        s = np.zeros(n // 2 + 1)
        for j in range(i, min(i + hop, len(m) - n), 4096):
            s += np.abs(np.fft.rfft(m[j:j + n] * win)) ** 2
        if s.max() < 1e-7:
            continue
        d = 10 * np.log10(s + 1e-15)[:, None]
        out.append(float((d - _smooth(d, 61))[b].max()))
    return (float(np.median(out)), float(np.percentile(out, 90))) if out else (0.0, 0.0)


def flutter(x):
    """The quick rise and fall of voices, 800..1600 Hz, 40 ms steps against their own second, dB.
    Plain noise 0.76, a recorded crowd 1.0 (a hundred thousand) .. 1.9 (a hall)."""
    m = A.mono(np.atleast_2d(x)).astype(np.float64)
    X = np.fft.rfft(m)
    f = np.fft.rfftfreq(len(m), 1 / SR)
    X[(f < 800) | (f > 1600)] = 0
    e, _ = A.envelope(np.fft.irfft(X, len(m)), SR, 40)
    d = 20 * np.log10(e + 1e-9)
    k = 25
    return float((d - np.convolve(d, np.ones(k) / k, 'same'))[k:-k].std())


def claps(seconds, beats, people=260, spread=0.045, seed=0):
    """A building clapping together: one short bright burst per pair of hands, everybody a little
    early or late. `beats` = (second, share of the building that is in by then)."""
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    out = np.zeros((2, n), np.float32)
    kinds = []
    for _ in range(24):
        k = int(0.05 * SR)
        c = r.standard_normal(k) * np.exp(-np.arange(k) / SR / r.uniform(0.004, 0.011))
        c = A.lowpass(A.highpass(c.astype(np.float32), r.uniform(500, 900)), r.uniform(1800, 4200))[0]
        kinds.append(c / np.abs(c).max())
    for at, share in beats:
        for _ in range(int(people * share)):
            i = int((at + r.normal(0, spread)) * SR)
            c = kinds[r.integers(len(kinds))]
            if i < 0 or i + len(c) >= n:
                continue
            a = r.uniform(0, math.pi / 2)
            g = r.uniform(0.2, 1)
            out[0, i:i + len(c)] += c * g * math.cos(a)
            out[1, i:i + len(c)] += c * g * math.sin(a)
    return out
