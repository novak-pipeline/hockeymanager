"""Offline render + analysis of 60 s of a watched game (npm run build:sfx -- --demo).

Input: .cache/sfx-demo/plan.json from src/renderer/lib/sfxDemo.harness.test.ts — the resolved
mix the match viewer's own planner/soundscape/variant rules produced — and the built export.
This renders it the way MatchSfx's Web Audio graph does (per-hit rate, gain, distance lowpass,
equal-power pan, arena reverb send on the effects bus; the beds crossfaded by crowd intensity
and ducked; effects/crowd/master volumes; a fast hard compressor as the master limiter), then
measures it: loudness over time, true peak and clipping, how far each hit stands above the
crowd, the duck depth, the stereo spread. Writes demo-60s.wav, demo-60s.ogg, stems, a waveform
PNG, analysis.json and NOTES.md into .cache/sfx-demo/. Run with python -I.
"""
import json
import math
import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import audiolib as A  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
DEMO = os.path.join(ROOT, '.cache', 'sfx-demo')
LAB = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
EXP = os.path.join(LAB, 'export')
SR = A.SR
PREFS = {'master': 0.8, 'effects': 0.85, 'crowd': 0.75}  # matchAudio.ts DEFAULT_MATCH_AUDIO
MIX = {'makeup': 1.6, 'bedLevel': 0.6, 'reverbSend': 0.22, 'limiterThresholdDb': -3}  # overwritten by plan.json (sfx.ts MIX)
_buf = {}


def buf(name):
    if name not in _buf:
        x = A.decode(os.path.join(EXP, name))
        _buf[name] = x  # mono stays (1, n): panned per hit
    return _buf[name]


def resample(x, rate):
    if abs(rate - 1) < 1e-4:
        return x
    n = int(x.shape[1] / rate)
    src = np.arange(n) * rate
    return np.array([np.interp(src, np.arange(x.shape[1]), c) for c in x], dtype=np.float32)


def pan_mono(m, pan):
    a = (pan + 1) * math.pi / 4
    return np.array([m * math.cos(a), m * math.sin(a)], dtype=np.float32)


def pan_stereo(x, pan):
    # StereoPannerNode on a stereo input: pan>0 folds some L into R and vice versa
    L, R = x[0], x[1]
    if pan <= 0:
        a = (pan + 1) * math.pi / 2
        return np.array([L + R * math.cos(a), R * math.sin(a)], dtype=np.float32)
    a = pan * math.pi / 2
    return np.array([L * math.cos(a), R + L * math.sin(a)], dtype=np.float32)


def arena_ir(seconds=2.2, rt60=1.9, seed=11):
    # the same recipe as sfx.ts arenaImpulseData
    n = int(SR * seconds)
    pre = int(SR * 0.025)
    out = np.zeros((2, n), np.float32)
    s = seed
    for ch in range(2):
        lp = 0.0
        vals = np.empty(n - pre)
        for i in range(n - pre):
            s = (s * 16807) % 2147483647
            r = s / 2147483647 * 2 - 1
            t = i / SR
            a = min(0.92, 0.25 + t * 0.6)
            lp = lp * a + r * (1 - a)
            vals[i] = lp / math.sqrt(1 - a) * math.exp(-6.91 * t / rt60) * 0.5
        out[ch, pre:] = vals
    # ConvolverNode normalises its response (normalize = true): unit energy-ish
    return out / np.sqrt((out ** 2).sum() / 2)


def convolve(x, ir):
    n = x.shape[1] + ir.shape[1]
    nfft = 1 << int(np.ceil(np.log2(n)))
    return np.array([np.fft.irfft(np.fft.rfft(x[c], nfft) * np.fft.rfft(ir[c], nfft), nfft)[:x.shape[1]] for c in range(2)], dtype=np.float32)


def smooth_to(times, values, n, tau):
    """setTargetAtTime automation sampled per sample: piecewise targets, one-pole approach."""
    out = np.zeros(n, np.float32)
    cur = values[0] if len(values) else 0.0
    k = math.exp(-1 / (tau * SR))
    idx = 0
    tgt = cur
    step = 64
    for i in range(0, n, step):
        t = i / SR
        while idx < len(times) and times[idx] <= t:
            tgt = values[idx]
            idx += 1
        kk = k ** step
        cur = tgt + (cur - tgt) * kk
        out[i:i + step] = cur
    return out


def limiter(x, thr_db=-3.0, ratio=20.0, attack=0.002, release=0.15):
    """DynamicsCompressorNode-like hard compressor, 1 ms control blocks."""
    blk = SR // 1000
    n = x.shape[1] // blk * blk
    pk = np.abs(x[:, :n]).max(axis=0).reshape(-1, blk).max(axis=1)
    lvl = 20 * np.log10(np.maximum(pk, 1e-9))
    over = np.maximum(0, lvl - thr_db)
    want = -over * (1 - 1 / ratio)
    g = np.zeros_like(want)
    ga = math.exp(-0.001 / attack)
    gr = math.exp(-0.001 / release)
    cur = 0.0
    for i, w in enumerate(want):
        cur = (ga if w < cur else gr) * cur + (1 - (ga if w < cur else gr)) * w
        g[i] = cur
    gain = np.repeat(10 ** (g / 20), blk)
    y = x.copy()
    y[:, :n] *= gain
    return y, float(max(0.0, -g.min()))


def short_term(x, win=3.0, hop=0.5):
    kw = A.kweight(x)
    w, h = int(win * SR), int(hop * SR)
    cs = np.concatenate([np.zeros((2, 1)), np.cumsum(kw ** 2, axis=1)], axis=1)
    st = np.arange(0, kw.shape[1] - w + 1, h)
    p = ((cs[:, st + w] - cs[:, st]) / w).sum(axis=0)
    return st / SR, -0.691 + 10 * np.log10(np.maximum(p, 1e-12))


def main():
    plan = json.load(open(os.path.join(DEMO, 'plan.json'), encoding='utf8'))
    MIX.update(plan.get('mix') or {})
    dur = plan['dur']
    n = int((dur + 3) * SR)
    fx = np.zeros((2, n), np.float32)
    crowd1 = np.zeros((2, n), np.float32)
    send = np.zeros((2, n), np.float32)
    for h in plan['hits']:
        x = resample(buf(h['file']), h['rate'])
        if h['bus'] == 'fx' and h['lowpass'] < 18000:
            x = A.lowpass(x, h['lowpass'])
        x = x * h['gain']
        y = pan_mono(x[0], h['pan']) if x.shape[0] == 1 else pan_stereo(x, h['pan'])
        i = int(h['t'] * SR)
        if i >= n:
            continue
        m = min(n - i, y.shape[1])
        if h['bus'] == 'fx':
            fx[:, i:i + m] += y[:, :m]
            send[:, i:i + m] += y[:, :m] * MIX['reverbSend']
        else:
            crowd1[:, i:i + m] += y[:, :m]
    fx += convolve(send, arena_ir())

    # beds: bedMix(intensity) per bed, setTargetAtTime tau 0.7 (chant 1.2); duck 0.6 / back tau 0.4
    ct = [c['t'] for c in plan['crowd']]
    ci = [c['i'] for c in plan['crowd']]
    mixes = {'bed_room': lambda i: 0.5, 'bed_calm': lambda i: 0.75 * (1 - i) + 0.15, 'bed_murmur': lambda i: 0.45, 'bed_hot': lambda i: 0.1 + 0.9 * i * i}
    beds = np.zeros((2, n), np.float32)
    for key, f in mixes.items():
        name = f'{key}_1.ogg'
        if not os.path.exists(os.path.join(EXP, name)):
            continue
        b = buf(name)
        b = np.repeat(b, 2, axis=0) if b.shape[0] == 1 else b
        reps = int(np.ceil((n + SR * 7) / b.shape[1])) + 1
        loop = np.tile(b, (1, reps))
        off = int(SR * (7.3 * (sum(map(ord, key)) % 5) / 5))
        gain = smooth_to(ct, [f(v) * MIX['bedLevel'] for v in ci], n, 0.7)
        beds += loop[:, off:off + n] * gain
    chant_t, chant_v = [0.0], [0.0]
    for c in plan['chants']:
        i_at = ci[min(len(ci) - 1, int(np.searchsorted(ct, c['t'])))]
        chant_t += [c['t'], c['t'] + c['s']]
        chant_v += [0.35 + 0.6 * i_at, 0.0]
    if len(plan['chants']) and os.path.exists(os.path.join(EXP, 'bed_chant_1.ogg')):
        b = buf('bed_chant_1.ogg')
        loop = np.tile(b, (1, int(np.ceil(n / b.shape[1])) + 1))[:, :n]
        beds += loop * smooth_to(chant_t, chant_v, n, 1.2)
    dt, dv = [0.0], [1.0]
    for d in plan['ducks']:
        dt += [d['t'], d['t'] + d['s']]
        dv += [0.6, 1.0]
    duck_env = np.minimum(smooth_to(dt, dv, n, 0.03), smooth_to(dt, dv, n, 0.4))
    beds *= duck_env

    fx_bus = fx * PREFS['effects']
    crowd_bus = (beds + crowd1) * PREFS['crowd']
    pre = (fx_bus + crowd_bus) * PREFS['master'] * MIX['makeup']
    mix, max_gr = limiter(pre, MIX['limiterThresholdDb'])
    mix = mix[:, :dur * SR]
    os.makedirs(DEMO, exist_ok=True)
    A.write_wav(os.path.join(DEMO, 'demo-60s.wav'), mix)
    A.encode_opus(mix, os.path.join(DEMO, 'demo-60s.ogg'), kbps=128)
    A.write_wav(os.path.join(DEMO, 'stem-effects.wav'), (fx_bus * PREFS['master'] * MIX['makeup'])[:, :dur * SR])
    A.write_wav(os.path.join(DEMO, 'stem-crowd.wav'), (crowd_bus * PREFS['master'] * MIX['makeup'])[:, :dur * SR])

    # ── analysis ──
    integ, mmax = A.loudness(mix)
    tp = A.true_peak_db(mix)
    clipped = int((np.abs(mix) >= 0.999).sum())
    t_st, st = short_term(mix)
    _, st_crowd = short_term((crowd_bus * PREFS['master'] * MIX['makeup'])[:, :dur * SR])
    fxs = (fx_bus * PREFS['master'] * MIX['makeup'])[:, :dur * SR]
    cr = (crowd_bus * PREFS['master'] * MIX['makeup'])[:, :dur * SR]
    above = {}
    for h in plan['hits']:
        if h['bus'] != 'fx':
            continue
        i = int(h['t'] * SR)
        a, b = i, min(fxs.shape[1], i + int(0.1 * SR))
        if b - a < 1000:
            continue
        lf = A.hit_loudness(fxs[:, a:b])
        lc = A.hit_loudness(cr[:, a:b])
        above.setdefault(h['key'], []).append(lf - lc)
    above_s = {k: {'n': len(v), 'medianLU': round(float(np.median(v)), 1), 'minLU': round(float(np.min(v)), 1)} for k, v in sorted(above.items())}
    # duck depth: bed loudness 0.2-0.5 s after each whistle vs the 1 s before
    duck_db = []
    for d in plan['ducks']:
        i = int(d['t'] * SR)
        if i - SR < 0 or i + int(0.5 * SR) > beds.shape[1]:
            continue
        before = np.sqrt((beds[:, i - SR:i] ** 2).mean())
        during = np.sqrt((beds[:, i + int(0.2 * SR):i + int(0.5 * SR)] ** 2).mean())
        duck_db.append(round(float(20 * np.log10(during / max(before, 1e-9))), 1))
    side = (mix[0] - mix[1]) / 2
    mid = (mix[0] + mix[1]) / 2
    width_db = float(10 * np.log10((side ** 2).mean() / max((mid ** 2).mean(), 1e-12)))
    goal = plan.get('goalAt')
    goal_lufs = None
    play_lufs = float(np.median(st[(t_st + 1.5) < (goal or 1e9) - 3])) if goal else float(np.median(st))
    if goal is not None:
        g = (t_st >= goal - 0.5) & (t_st <= goal + 6)
        goal_lufs = float(st[g].max()) if g.any() else None
    counts = {}
    for h in plan['hits']:
        counts[h['key']] = counts.get(h['key'], 0) + 1
    ana = {
        'durationS': dur, 'integratedLUFS': round(integ, 1), 'maxMomentaryLUFS': round(mmax, 1), 'truePeakDbTP': round(tp, 2),
        'clippedSamples': clipped, 'limiterMaxGainReductionDb': round(max_gr, 2),
        'shortTermLUFS': {'min': round(float(st.min()), 1), 'median': round(float(np.median(st)), 1), 'max': round(float(st.max()), 1)},
        'crowdStemShortTermMedianLUFS': round(float(np.median(st_crowd)), 1),
        'playShortTermMedianLUFS': round(play_lufs, 1), 'goalShortTermMaxLUFS': round(goal_lufs, 1) if goal_lufs else None,
        'hitsAboveCrowd': above_s, 'duckDepthDb': duck_db, 'stereoSideToMidDb': round(width_db, 1), 'hits': counts, 'goalAtS': goal,
    }
    json.dump(ana, open(os.path.join(DEMO, 'analysis.json'), 'w'), indent=1)
    waveform_png(mix, t_st, st, plan, os.path.join(DEMO, 'waveform.png'))
    notes(ana, plan)
    print(f'ok demo {dur} s: {integ:.1f} LUFS integrated, true peak {tp:.2f} dBTP, {clipped} clipped samples -> {DEMO}')


def waveform_png(mix, t_st, st, plan, path):
    from PIL import Image, ImageDraw
    W, H = 1600, 420
    im = Image.new('RGB', (W, H), (18, 20, 26))
    d = ImageDraw.Draw(im)
    m = np.abs(mix).max(axis=0)
    per = max(1, len(m) // W)
    cols = m[: per * W].reshape(W, per).max(axis=1)
    mid = 150
    for x, v in enumerate(cols):
        h = int(v * 130)
        d.line([(x, mid - h), (x, mid + h)], fill=(110, 170, 255))
    # short-term loudness, -40..-5 LUFS
    pts = [(int(t / plan['dur'] * W), int(400 - (min(-5, max(-40, v)) + 40) / 35 * 110)) for t, v in zip(t_st + 1.5, st)]
    d.line(pts, fill=(255, 190, 80), width=2)
    for h in plan['hits']:
        if h['key'] in ('whistle', 'horn_goal', 'horn_period', 'shot_slap', 'shot_wrist', 'post', 'crowd_roar', 'crowd_boo', 'organ'):
            x = int(h['t'] / plan['dur'] * W)
            d.line([(x, 285), (x, 295)], fill=(240, 90, 90))
            d.text((x + 2, 296 + 10 * (sum(map(ord, h['key'])) % 3)), h['key'].split('_')[-1], fill=(220, 220, 220))
    d.text((6, 4), 'demo-60s: peak waveform (blue), short-term loudness -40..-5 LUFS (orange), key cues (red)', fill=(230, 230, 230))
    im.save(path)


def notes(a, plan):
    ab = a['hitsAboveCrowd']
    weak = [k for k, v in ab.items() if v['medianLU'] < 3]
    lines = [
        '# SFX demo: listening notes (from measurement, not ears)', '',
        f"60 s of a watched game from {plan['start']:.0f} s, rendered offline through the game's own sound plan,",
        'soundscape and variant/jitter rules (see scripts/sfx/demo.py). Files: demo-60s.wav / .ogg, stem-effects.wav,',
        'stem-crowd.wav, waveform.png, analysis.json.', '',
        f"- Overall: {a['integratedLUFS']} LUFS integrated, true peak {a['truePeakDbTP']} dBTP, {a['clippedSamples']} clipped samples; "
        f"the master limiter's deepest gain reduction was {a['limiterMaxGainReductionDb']} dB.",
        f"- Short-term loudness ran {a['shortTermLUFS']['min']} .. {a['shortTermLUFS']['max']} LUFS (median {a['shortTermLUFS']['median']}); "
        f"the crowd stem alone sits around {a['crowdStemShortTermMedianLUFS']} LUFS.",
    ]
    if a['goalShortTermMaxLUFS'] is not None:
        lines.append(f"- The home goal at +{a['goalAtS']:.0f} s lifts the mix to {a['goalShortTermMaxLUFS']} LUFS short-term against "
                     f"{a['playShortTermMedianLUFS']} in open play: {a['goalShortTermMaxLUFS'] - a['playShortTermMedianLUFS']:.1f} LU of horn and roar.")
    if a['duckDepthDb']:
        lines.append(f"- Ducking: the crowd beds dip {', '.join(str(x) for x in a['duckDepthDb'])} dB under whistles and horns.")
    lines.append(f"- Stereo: side/mid energy {a['stereoSideToMidDb']} dB (hits are panned from their rink position).")
    lines.append('- How far each kind of hit stands above the crowd in its first 100 ms (median / weakest, LU):')
    for k, v in ab.items():
        lines.append(f"  - {k}: {v['medianLU']} / {v['minLU']} over {v['n']} hits")
    if weak:
        lines.append(f"- Watch: {', '.join(weak)} sit less than 3 LU over the crowd at the median, so they read as texture rather than events.")
    lines.append(f"- Hits fired: {', '.join(f'{k} {v}' for k, v in sorted(a['hits'].items(), key=lambda kv: -kv[1]))}.")
    open(os.path.join(DEMO, 'NOTES.md'), 'w', encoding='utf8').write('\n'.join(lines) + '\n')


if __name__ == '__main__':
    main()
