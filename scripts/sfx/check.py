"""Audio check of the built export (npm run build:sfx, step 'check'). Nobody has to listen:

  * every file decodes, is not silent, and its true peak stays under -0.5 dBTP (no clipping);
  * loudness is on target: one-shots by their loudest 100 ms, crowd one-offs by max momentary, beds integrated,
    within +/-2 LU (Opus moves it a little); a sharp hit may sit lower only when the build's
    peak limiter + -2 dBTP cap held it down, and never more than 8 LU under;
  * every one-shot sound has >= 3 variants and no two variants of a sound are the same take
    (peak normalised cross-correlation of their first 0.5 s < 0.95);
  * the manifest names only files that exist.

Writes $SFX_LAB/export-r3/check.json; exits 1 on any failure. Run with python -I.
"""
import json
import os
import sys

sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import audiolib as A  # noqa: E402

LAB = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
OUT = os.path.join(LAB, os.environ.get('SFX_EXPORT', 'export-r3'))
TARGET = A.TARGET  # fallback when a manifest entry has no target of its own


def env_sig(x):
    """The first 0.5 s of the waveform at unit energy: two cuts of one take cross-correlate ~1."""
    m = A.mono(np.atleast_2d(x))[: A.SR // 2].astype(np.float64)
    return m / (np.sqrt((m ** 2).sum()) + 1e-12)


def main():
    man = json.load(open(os.path.join(OUT, 'manifest.json'), encoding='utf8'))
    fails, rows = [], []
    for key, s in man['sounds'].items():
        kind = s['kind']
        tgt = s.get('target', TARGET[kind])
        sigs = []
        # the crowd: no single voice leads (the old "wooo" was 33), and it has not turned into plain noise (0.76)
        if key.startswith(('crowd', 'bed')) and key not in ('crowd_clap', 'bed_room'):
            if s['tone'][0] > 14:
                fails.append(f'{key}: a single pitch stands {s["tone"][0]} dB out of the crowd')
            if kind == 'bed' and s['flutter'] < 0.95:
                fails.append(f'{key}: flutter {s["flutter"]}, reads as noise and not as people')
        if kind != 'bed' and len(s['files']) < 3:
            fails.append(f'{key}: only {len(s["files"])} variants')
        for f in s['files']:
            p = os.path.join(OUT, f['file'])
            if not os.path.exists(p):
                fails.append(f'{key}: missing {f["file"]}')
                continue
            x = A.decode(p)
            lv = A.level(x, kind)
            tp = A.true_peak_db(x)
            rms = 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
            row = {'key': key, 'file': f['file'], 'dur': round(x.shape[1] / A.SR, 2), 'lufs': round(lv, 1), 'target': tgt, 'truePeak': round(tp, 2)}
            rows.append(row)
            if rms < -55:
                fails.append(f'{f["file"]}: silent ({rms:.0f} dBFS)')
            if tp > -0.5:
                fails.append(f'{f["file"]}: clips (true peak {tp:.2f} dBTP)')
            # a sharp hit held down by the true-peak cap (after 9 dB of limiting) may sit under
            # target, but never by more than 8 LU (that would be a broken cut, not a crest factor)
            capped = bool(f.get('peakLimited'))
            row['limited'] = capped
            if lv > tgt + 2 or (lv < tgt - 2 and not capped) or lv < tgt - 8:
                fails.append(f'{f["file"]}: {lv:.1f} LUFS vs target {tgt}')
            sigs.append((f['file'], env_sig(x)))
        for i in range(len(sigs)):
            for j in range(i + 1, len(sigs)):
                a, b = sigs[i][1], sigs[j][1]
                n = 1 << int(np.ceil(np.log2(len(a) + len(b))))
                c = float(np.abs(np.fft.irfft(np.fft.rfft(a, n) * np.conj(np.fft.rfft(b, n)), n)).max())
                if c > 0.95:
                    fails.append(f'{key}: {sigs[i][0]} and {sigs[j][0]} look like the same take (xcorr {c:.3f})')
    json.dump({'files': rows, 'fails': fails}, open(os.path.join(OUT, 'check.json'), 'w'), indent=1)
    worst_tp = max(r['truePeak'] for r in rows)
    on = [r for r in rows if not r['limited']]
    off = max(abs(r['lufs'] - r['target']) for r in on) if on else 0.0
    lim = [r for r in rows if r['limited']]
    under = max((r['target'] - r['lufs'] for r in lim), default=0.0)
    print(f'ok checked {len(rows)} files in {len(man["sounds"])} sounds: worst true peak {worst_tp:.2f} dBTP; '
          f'{len(on)} on target (worst miss {off:.1f} LU); {len(lim)} peak-limited hits (up to {under:.1f} LU under)')
    for f in fails:
        print('Error', f)
    sys.exit(1 if fails else 0)


if __name__ == '__main__':
    main()
