"""Cuts from the real buildings (used by process.py). numpy only.

The first two sets made a building out of 20 to 200 people close to a microphone, by laying copies over
each other (crowd.py). These recordings are the thing itself, so the work is the other way round: find
the seconds without music, horn, organ or announcer (TAKES and BEDS below, from spectrograms and words.py),
leave them alone as far as possible, and only take down what sat next to the microphone: a clap, a shout.
"""
import numpy as np
import audiolib as A
import crowd as C

SR = A.SR

# (recording, from, to) in seconds. No take leads two sounds: a chance and the groan after it are two
# different moments in the building, never the same one twice.
TAKES = {
    # the building sees it coming: rises over half a second or more, falls away
    'swell': [(268932, 176.05, 180.0), (398258, 1011.0, 1015.4), (398258, 1395.4, 1400.4), (268932, 18.6, 21.5)],
    # missed: up at once, gone in a second or two
    'groan': [(268932, 0.12, 3.4), (268932, 66.95, 70.0), (398258, 29.45, 33.6), (398258, 256.5, 259.0), (398258, 310.5, 313.0)],
    # up at once and held by applause
    'cheer': [(398258, 51.0, 55.1), (398258, 305.35, 310.0), (398258, 1020.45, 1024.7), (398258, 570.0, 574.6), (398258, 1073.3, 1077.0)],
    # goals, up to where the building's own horn, song or announcer comes in
    'roar': [(398258, 732.35, 735.3), (398258, 1496.6, 1500.1), (398258, 445.6, 448.25)],
}
# stretches for the beds
BEDS = {
    'calm': [(398258, 807.0, 816.0), (398258, 850.0, 865.5), (398258, 1328.0, 1338.0), (398258, 1539.0, 1556.0), (398258, 820.0, 832.0), (398258, 868.5, 882.0)],
    'murmur': [(268932, 74.0, 88.0), (268932, 88.0, 107.0), (268932, 111.0, 124.0), (268932, 198.5, 210.0)],
    'hot': [(398258, 1389.8, 1396.2), (398258, 1482.5, 1494.5), (398258, 1017.0, 1023.5), (398258, 600.0, 606.0), (398258, 557.2, 561.8)],
    'roar': [(398258, 733.0, 735.3), (398258, 1497.2, 1500.1), (398258, 1396.8, 1399.4), (398258, 306.0, 308.4), (398258, 51.4, 54.4), (398258, 570.2, 574.4), (398258, 1021.0, 1023.6)],
}


def wide(x):
    return np.repeat(np.atleast_2d(x), 2, axis=0) if np.atleast_2d(x).shape[0] == 1 else x


def soften(x, over_db=6.0, slow=0.3):
    """Take down what sat next to the microphone: 5 ms steps that stand more than over_db out of their
    own 0.3 s come back to it (one pair of hands, one bark). The mass of the crowd never does that."""
    e, h = A.envelope(A.mono(x), SR, 5)
    db = 20 * np.log10(e + 1e-9)
    k = int(slow / 0.005) | 1
    pad = np.pad(db, k // 2, mode='edge')
    floor = np.median(np.lib.stride_tricks.sliding_window_view(pad, k), axis=1)
    cut = np.minimum(0, floor + over_db - db)
    cut = np.lib.stride_tricks.sliding_window_view(np.pad(cut, 1, mode='edge'), 3).min(axis=1)
    g = np.interp(np.arange(x.shape[1]), (np.arange(len(cut)) + 0.5) * h, 10 ** (cut / 20))
    return (x * g).astype(np.float32)


def ride(x, secs=2.5, depth=0.7):
    """Hold the slow level of a bed even (the game moves it, not the recording): no pumping, because
    nothing quicker than `secs` is touched."""
    p = (A.mono(x).astype(np.float64)) ** 2
    k = int(secs * SR)
    cs = np.concatenate([[0], np.cumsum(np.pad(p, k // 2, mode='reflect'))])
    lv = 10 * np.log10(np.maximum((cs[k:] - cs[:-k])[:x.shape[1]] / k, 1e-12))
    g = 10 ** (-(lv - np.median(lv)) * depth / 20)
    return (x * g).astype(np.float32)


def clean(x, hp=140.0, over=13.0):
    return soften(C.tame(A.highpass(wide(x), hp), over))


def join(parts, xf=1.2):
    """Stretches of one building in a row, each crossing into the next with equal power, the last into
    the first (so the whole is a loop). Their levels are matched first."""
    f = int(xf * SR)
    up = np.sin(np.linspace(0, 1, f) * np.pi / 2)
    parts = [p / (np.sqrt((p ** 2).mean()) + 1e-9) for p in parts]
    n = sum(p.shape[1] - f for p in parts)
    out = np.zeros((2, n + f), np.float32)
    at = 0
    for p in parts:
        q = p.copy()
        q[:, :f] *= up
        q[:, -f:] *= up[::-1]
        out[:, at:at + q.shape[1]] += q
        at += q.shape[1] - f
    out[:, :f] += out[:, n:n + f]
    return out[:, :n]


def bed(parts, layers=2, level=-9.0, xf=1.2):
    """One long loop, ridden even, with itself from half way round under it (other ear, a few dB down):
    twice the people, and whoever stands out in one layer is covered by the other."""
    a = ride(join(parts, xf))
    out = a.copy()
    for i in range(1, layers):
        k = int(a.shape[1] * i / layers)
        out += np.roll(a, k, axis=1)[::-1] * 10 ** (level / 20)
    return ride(out)


def air(parts, seconds, seed=0, n=8192):
    """The steady sound of a room out of a few seconds of it: noise with the room's own spectrum (the
    median over time, so a tick or a voice does not count). Made in one turn of an FFT, so it has no seam."""
    win = np.hanning(n)
    fr = [np.abs(np.fft.rfft(c[i:i + n] * win)) ** 2 for p in parts for c in wide(p) for i in range(0, p.shape[1] - n, n // 4)]
    amp = np.sqrt(np.median(np.array(fr), axis=0))
    ln = int(seconds * SR)
    r = np.random.default_rng(seed)
    f = np.fft.rfftfreq(ln, 1 / SR)
    curve = np.interp(f, np.fft.rfftfreq(n, 1 / SR), amp)
    curve[f < 35] = 0
    x = np.array([np.fft.irfft(np.fft.rfft(r.standard_normal(ln)) * curve, ln) for _ in range(2)])
    return (x / np.sqrt((x ** 2).mean()) * 0.05).astype(np.float32)


def reaction(take, under, seconds, seed, up=0.0, hold=1.0, tau=1.2, under_db=-9.0, away=0.9, dull=1800):
    """A real reaction, first to last as it happened, over a little of the same building's roar that
    carries it past the end of the cut. `under` is a loop; its shape is up / hold / tau."""
    r = np.random.default_rng(seed)
    n = int(seconds * SR)
    out = np.zeros((2, n), np.float32)
    t = take[:, :n].copy()
    k = min(int(away * SR), int(t.shape[1] * 0.6))
    t[:, -k:] *= np.cos(np.linspace(0, 1, k) * np.pi / 2)
    if seed % 2:
        t = t[::-1]
    pk = np.sqrt((A.envelope(A.mono(t), SR, 400)[0] ** 2).max())
    out[:, :t.shape[1]] += t / pk
    s = int(r.uniform(0, under.shape[1]))
    u = np.take(under, np.arange(s, s + n), axis=1, mode='wrap')
    u = u / np.sqrt((A.mono(u) ** 2).mean())
    return out + C.swell(u, max(0.05, up), hold, tau, dull=dull) * 10 ** (under_db / 20)


def denoise(x, noise, floor_db=-20.0, over=1.6, n=1024, hop=256):
    """A hit out of a noisy room: spectral subtraction with the moment before the hit as the noise."""
    win = np.hanning(n + 1)[:n]

    def spec(c):
        c = np.pad(c.astype(np.float64), (n, n))
        fr = 1 + (len(c) - n) // hop
        return np.fft.rfft(c[np.arange(n)[None] + hop * np.arange(fr)[:, None]] * win, axis=1), len(c)
    out = []
    for c, z in zip(np.atleast_2d(x), np.atleast_2d(noise)):
        N = (np.abs(spec(z)[0][4:-4]) ** 2).mean(axis=0)
        S, ln = spec(c)
        P = np.abs(S) ** 2
        P = C._smooth(P.T, 3).T
        g = np.maximum(1 - over * N / (P + 1e-12), 0) ** 0.5
        g = np.maximum(g, 10 ** (floor_db / 20))
        y = np.fft.irfft(S * g, n, axis=1) * win
        o = np.zeros(ln)
        w = np.zeros(ln)
        for i in range(len(y)):
            o[i * hop:i * hop + n] += y[i]
            w[i * hop:i * hop + n] += win ** 2
        out.append((o / np.maximum(w, 1e-3))[n:-n])
    return np.array(out, np.float32)
