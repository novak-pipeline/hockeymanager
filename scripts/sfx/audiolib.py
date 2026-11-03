"""Shared DSP for the SFX build (decode, loudness, onsets, encode). numpy + PyAV only.

Loudness follows ITU-R BS.1770-4: K-weighting (the two biquads at 48 kHz), 400 ms blocks with
75 % overlap, absolute gate -70 LUFS and relative gate -10 LU for integrated loudness; momentary
loudness is the same block measure without gating. True peak is estimated by 4x oversampling.
"""
import io
import numpy as np
import av

SR = 48000


def decode(path, sr=SR):
    """-> float32 array (channels, n) at `sr`."""
    with av.open(path) as f:
        st = f.streams.audio[0]
        ch = st.codec_context.channels or 1
        layout = 'stereo' if ch >= 2 else 'mono'
        rs = av.AudioResampler(format='flt', layout=layout, rate=sr)
        chunks = []
        for fr in f.decode(st):
            for o in rs.resample(fr):
                chunks.append(o.to_ndarray().reshape(-1, 2 if layout == 'stereo' else 1).T if o.format.is_packed else o.to_ndarray())
        for o in rs.resample(None):
            chunks.append(o.to_ndarray().reshape(-1, 2 if layout == 'stereo' else 1).T if o.format.is_packed else o.to_ndarray())
    x = np.concatenate(chunks, axis=1).astype(np.float32)
    return x


def mono(x):
    return x.mean(axis=0) if x.ndim == 2 else x


def lfilter(b, a, x, sr=SR):
    """Biquad applied in the frequency domain (zero-padded by 0.5 s so the tail does not wrap):
    the same response as the recursive filter for these stable, fast-decaying sections."""
    x = np.asarray(x, dtype=np.float64)
    n = len(x)
    pad = int(0.5 * sr)
    nfft = 1 << int(np.ceil(np.log2(n + pad)))
    X = np.fft.rfft(x, nfft)
    z = np.exp(-1j * np.pi * np.arange(len(X)) / (len(X) - 1))
    H = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
    return np.fft.irfft(X * H, nfft)[:n]


K_STAGE1 = ((1.53512485958697, -2.69169618940638, 1.19839281085285), (1.0, -1.69065929318241, 0.73248077421585))
K_STAGE2 = ((1.0, -2.0, 1.0), (1.0, -1.99004745483398, 0.99007225036621))


def kweight(x):
    """x: (ch, n) at 48 kHz -> K-weighted float64 (ch, n)."""
    out = []
    for c in np.atleast_2d(x):
        out.append(lfilter(*K_STAGE2, lfilter(*K_STAGE1, c)))
    return np.array(out)


def _block_power(kw, sr=SR, win=0.4, hop=0.1):
    n = kw.shape[1]
    w, h = int(win * sr), int(hop * sr)
    if n < w:  # short one-shot: one block over the padded signal
        pad = np.zeros((kw.shape[0], w))
        pad[:, :n] = kw
        kw, n = pad, w
    cs = np.concatenate([np.zeros((kw.shape[0], 1)), np.cumsum(kw ** 2, axis=1)], axis=1)
    starts = np.arange(0, n - w + 1, h)
    p = (cs[:, starts + w] - cs[:, starts]) / w
    return p.sum(axis=0)  # channel weights 1.0 (L, R)


def loudness(x, sr=SR):
    """-> (integrated LUFS, max momentary LUFS)."""
    kw = kweight(x)
    p = _block_power(kw, sr)
    lk = -0.691 + 10 * np.log10(np.maximum(p, 1e-12))
    mmax = float(lk.max())
    g = p[lk > -70]
    if len(g) == 0:
        return -70.0, mmax
    rel = -0.691 + 10 * np.log10(g.mean()) - 10
    g2 = p[(lk > -70) & (lk > rel)]
    integ = -0.691 + 10 * np.log10(g2.mean()) if len(g2) else -70.0
    return float(integ), mmax


def hit_loudness(x, sr=SR):
    """One-shot loudness: the loudest 100 ms K-weighted window (LUFS scale). BS.1770's 400 ms
    momentary block averages a 30 ms stick tap with 370 ms of nothing, so for one-shots - most of
    them shorter than a block - the game levels them on a 100 ms window instead."""
    p = _block_power(kweight(x), sr, win=0.1, hop=0.01)
    return float((-0.691 + 10 * np.log10(np.maximum(p, 1e-12))).max())


# Default loudness targets per kind (a sound can override its own in process.py):
#   oneshot - loudest 100 ms window; crowd one-offs - max momentary (400 ms); beds - integrated.
TARGET = {'oneshot': -16.0, 'crowd': -18.0, 'bed': -26.0}


def level(x, kind):
    if kind == 'oneshot':
        return hit_loudness(x)
    integ, mmax = loudness(x)
    return integ if kind == 'bed' else mmax


def true_peak_db(x):
    x = np.atleast_2d(x)
    n = x.shape[1]
    peak = 0.0
    for c in x:
        spec = np.fft.rfft(c, n * 1)
        up = np.fft.irfft(np.concatenate([spec, np.zeros(len(spec) * 3 - 3)]), n * 4) * 4
        peak = max(peak, float(np.abs(up).max()), float(np.abs(c).max()))
    return 20 * np.log10(max(peak, 1e-9))


def envelope(m, sr=SR, ms=5):
    h = int(sr * ms / 1000)
    n = len(m) // h
    return np.sqrt((m[: n * h].reshape(n, h) ** 2).mean(axis=1) + 1e-12), h


def onsets(m, sr=SR, min_gap=0.25, thresh_db=12, floor_db=-45):
    """Transient onsets: the 5 ms envelope jumps `thresh_db` above its 60 ms median floor."""
    env, h = envelope(m, sr)
    db = 20 * np.log10(env)
    k = int(0.06 * sr / h)
    floor = np.array([np.median(db[max(0, i - k):i]) if i > 0 else db[0] for i in range(len(db))])
    hits = []
    last = -1e9
    for i in range(1, len(db)):
        if db[i] > floor[i] + thresh_db and db[i] > floor_db and db[i] - db[i - 1] > 4 and (i * h / sr) - last > min_gap:
            hits.append((i * h / sr, float(db[i]), float(floor[i])))
            last = i * h / sr
    return hits


def features(seg, sr=SR):
    """spectral centroid (Hz), flatness (0 tonal .. 1 noise), decay time to -20 dB (s)."""
    m = mono(seg) if seg.ndim == 2 else seg
    spec = np.abs(np.fft.rfft(m * np.hanning(len(m)))) + 1e-12
    f = np.fft.rfftfreq(len(m), 1 / sr)
    cen = float((spec * f).sum() / spec.sum())
    flat = float(np.exp(np.log(spec).mean()) / spec.mean())
    env, h = envelope(m, sr, 5)
    pk = int(env.argmax())
    after = np.where(env[pk:] < env[pk] * 0.1)[0]
    decay = float(after[0] * h / sr) if len(after) else len(env[pk:]) * h / sr
    return cen, flat, decay


def fade(x, fin=0.002, fout=0.03, sr=SR):
    x = np.atleast_2d(x).copy()
    n = x.shape[1]
    a, b = min(n // 4, int(fin * sr)), min(n // 2, int(fout * sr))
    if a > 0:
        x[:, :a] *= np.linspace(0, 1, a)
    if b > 0:
        x[:, n - b:] *= np.linspace(1, 0, b) ** 2
    return x


def trim_silence(x, sr=SR, thresh_db=-50, pre=0.004, post=0.02):
    m = np.abs(mono(np.atleast_2d(x)))
    pk = m.max() + 1e-9
    idx = np.where(m > pk * 10 ** (thresh_db / 20))[0]
    if len(idx) == 0:
        return x
    a = max(0, idx[0] - int(pre * sr))
    b = min(m.shape[0], idx[-1] + int(post * sr))
    return np.atleast_2d(x)[:, a:b]


def highpass(x, hz, sr=SR):
    import math
    w = 2 * math.pi * hz / sr
    q = 0.707
    al = math.sin(w) / (2 * q)
    c = math.cos(w)
    b = ((1 + c) / 2, -(1 + c), (1 + c) / 2)
    a = (1 + al, -2 * c, 1 - al)
    b = tuple(v / a[0] for v in b)
    a = (1.0, a[1] / a[0], a[2] / a[0])
    return np.array([lfilter(b, a, ch) for ch in np.atleast_2d(x)], dtype=np.float32)


def lowpass(x, hz, sr=SR):
    import math
    w = 2 * math.pi * hz / sr
    q = 0.707
    al = math.sin(w) / (2 * q)
    c = math.cos(w)
    b = ((1 - c) / 2, 1 - c, (1 - c) / 2)
    a = (1 + al, -2 * c, 1 - al)
    b = tuple(v / a[0] for v in b)
    a = (1.0, a[1] / a[0], a[2] / a[0])
    return np.array([lfilter(b, a, ch) for ch in np.atleast_2d(x)], dtype=np.float32)


def encode_opus(x, path, sr=SR, kbps=None, lead=0.01):
    """(ch, n) float32 -> Ogg/Opus file. `lead` s of silence go first: decoders differ in how
    they treat the codec's pre-skip, and a transient in the first ~7 ms came back clipped from
    Chromium's decoder (measured: a stick crack at -1 dBTP decoded to +1 dBFS). 10 ms of lead
    is inaudible as latency and keeps every attack clear of it."""
    x = np.atleast_2d(np.clip(x, -1, 1)).astype(np.float32)
    if lead > 0:
        x = np.concatenate([np.zeros((x.shape[0], int(lead * sr)), np.float32), x], axis=1)
    ch = x.shape[0]
    layout = 'stereo' if ch == 2 else 'mono'
    with av.open(path, 'w', format='ogg') as out:
        st = out.add_stream('libopus', rate=sr)
        st.layout = layout
        st.bit_rate = (kbps or (64 if ch == 1 else 96)) * 1000
        frame_n = 960
        n = x.shape[1]
        pad = (-n) % frame_n
        xp = np.concatenate([x, np.zeros((ch, pad), np.float32)], axis=1)
        pts = 0
        for i in range(0, xp.shape[1], frame_n):
            fr = av.AudioFrame.from_ndarray(np.ascontiguousarray(xp[:, i:i + frame_n]), format='fltp', layout=layout)
            fr.sample_rate = sr
            fr.pts = pts
            pts += frame_n
            for p in st.encode(fr):
                out.mux(p)
        for p in st.encode(None):
            out.mux(p)


def write_wav(path, x, sr=SR):
    import wave
    x = np.atleast_2d(np.clip(x, -1, 1))
    pcm = (x.T * 32767).astype('<i2').tobytes()
    with wave.open(path, 'wb') as w:
        w.setnchannels(x.shape[0])
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm)


def limit(x, ceiling_db=-1.5, max_gr_db=6.0, look=0.004, sr=SR):
    """Peak limiter for one-shots: a gain curve that dips only where samples exceed the ceiling
    (min-filtered over `look` either side and box-smoothed, so a dip is ~8 ms wide and clickless),
    never more than max_gr_db. Brings an impact's crest factor down a few dB the way a mastering
    limiter would, so a sharp hit can reach its loudness target without clipping."""
    from numpy.lib.stride_tricks import sliding_window_view
    x = np.atleast_2d(x).astype(np.float32)
    ceil = 10 ** (ceiling_db / 20)
    pk = np.abs(x).max(axis=0)
    g = np.minimum(1.0, ceil / np.maximum(pk, 1e-9))
    g = np.maximum(g, 10 ** (-max_gr_db / 20))
    w = max(1, int(look * sr))
    gm = sliding_window_view(np.pad(g, (w, w), mode='edge'), 2 * w + 1).min(axis=1)
    k = np.ones(2 * w + 1) / (2 * w + 1)
    gs = np.convolve(np.pad(gm, (w, w), mode='edge'), k, mode='valid')
    return (x * gs[None, :x.shape[1]]).astype(np.float32)
