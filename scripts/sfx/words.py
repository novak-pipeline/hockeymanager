"""Speech check of the crowd (docs/SOUNDS.md): does anybody say a word that can be made out?

    python -I scripts/sfx/words.py --cuts            every take and stretch in arena.py, and a control
    python -I scripts/sfx/words.py --export [crowd]  every finished crowd sound in the export (or those that start so)
    python -I scripts/sfx/words.py <out.json> <file> [...]   what it hears in whole recordings, with times

faster-whisper small.en on the processor, two threads, from the local model cache (nothing is
downloaded). It gets a numpy array: its own file reader is broken with this PyAV.

It never stays silent: over a crowd, or plain noise, it writes "Thank you." or "We'll see you next
week.". So every cut is heard three times (as it is, later, and quieter and duller). Real words come
back; a dream is another one each time. A cut fails when a word outside its stock dreams comes back in
two of the three, or when it is sure of a line (logprob over -0.7) that is not one word over and over
(plain noise gives "AAAA" at -0.2). Lines under -1.4 do not count: it is as unsure as that over plain noise. "Oh" and "cheering" are the crowd.
"""
import json
import os
import sys

os.environ['HF_HUB_OFFLINE'] = '1'
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np  # noqa: E402
import audiolib as A  # noqa: E402

_model = None


def heard(m16):
    """mono float32 at 16 kHz -> [{a, b, text, nospeech, logprob}] of what it takes for speech."""
    global _model
    if _model is None:
        from faster_whisper import WhisperModel
        _model = WhisperModel('small.en', device='cpu', compute_type='int8', cpu_threads=2, num_workers=1)
    m16 = m16 / (np.abs(m16).max() + 1e-9) * 0.7
    segs, _ = _model.transcribe(m16.astype(np.float32), beam_size=3, temperature=0.0, condition_on_previous_text=False, vad_filter=False, word_timestamps=True, max_new_tokens=60)
    out = []
    for s in segs:
        w = [[round(q.start, 2), round(q.end, 2), q.word.strip(), round(q.probability, 2)] for q in s.words or []]
        out.append(dict(a=round(s.start, 1), b=round(s.end, 1), text=s.text.strip(), nospeech=round(s.no_speech_prob, 2), logprob=round(s.avg_logprob, 2), words=w))
    return out


CROWD = set('oh ooh ah aah woo whoa yeah hey cheering applause crowd noise and roaring screaming boo'.split())
STOCK = set("thank you very much so for watching we'll see next week bye the i and that's it this video a you're".split())


def loop(line):
    w = [q[2].lower().strip(' ,.!?-') for q in line['words']]
    return len(w) > 6 and max(w.count(v) for v in w) > 0.6 * len(w) or any(len(v) > 12 and len(set(v)) < 3 for v in w)


def verdict(m16):
    """-> (passes, the three hearings)."""
    slow = np.convolve(m16, np.ones(5) / 5, 'same')
    said, sure = [], False
    for v in (np.pad(m16, (4800, 4800)), np.pad(m16, (17600, 8000)), np.pad(slow, (9600, 4800)) * 0.3):
        lines = heard(v)
        said.append(' / '.join(f"{q['text'][:60]} ({q['logprob']})" for q in lines))
        words = {''.join(c for c in w[2].lower() if c.isalpha() or c == "'") for q in lines if q['logprob'] > -1.4 for w in q['words']} - {''}
        sure |= any(q['logprob'] > -0.7 and not loop(q) and bool(words - CROWD) for q in lines)
        verdict.words = [*verdict.words[-2:], words]
    w = verdict.words[-3:]
    back = ((w[0] & w[1]) | (w[0] & w[2]) | (w[1] & w[2])) - CROWD - STOCK
    return not back and not sure, said


verdict.words = []


def cuts():
    import arena as R
    lab = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
    r = np.random.default_rng(1)
    for i in range(3):
        n = np.convolve(r.standard_normal(16000 * 6), np.ones(8) / 8, 'same')
        yield f'control: plain noise {i + 1}', n.astype(np.float32)
    whole = {}
    for group, d in (('take', R.TAKES), ('bed', R.BEDS)):
        for k, l in d.items():
            for f, a, b in l:
                if f not in whole:
                    whole[f] = A.mono(A.decode(f'{lab}/raw/fs{f}.wav', 16000))
                yield f'{group} {k} {f} {a}-{b}', whole[f][int(a * 16000):int(b * 16000)]


def export():
    lab = os.environ.get('SFX_LAB', 'K:/sfx-lab').replace('\\', '/')
    out = os.path.join(lab, os.environ.get('SFX_EXPORT', 'export-r3'))
    for f in sorted(os.listdir(out)):
        if f.endswith('.ogg') and f.startswith(tuple(sys.argv[2:]) or ('crowd', 'bed')) and not f.startswith('crowd_clap'):
            m = A.mono(A.decode(os.path.join(out, f), 16000))
            for i in range(0, max(1, len(m) - 16000 * 4), 16000 * 14):  # a bed in pieces, the way the game plays it
                yield f'{f} {i // 16000} s', m[i:i + 16000 * 14]


if __name__ == '__main__':
    if sys.argv[1] in ('--cuts', '--export'):
        bad = 0
        for name, m in (cuts if sys.argv[1] == '--cuts' else export)():
            ok, said = verdict(m)
            bad += not ok and not name.startswith('control')
            print(f"{'ok   ' if ok else 'WORDS'} {name}: {said}", flush=True)
        sys.exit(1 if bad else 0)
    res = {}
    for f in sys.argv[2:]:
        res[os.path.basename(f)] = heard(A.mono(A.decode(f, 16000)))
        json.dump(res, open(sys.argv[1], 'w', encoding='utf8'), indent=1)
        print(f'ok {os.path.basename(f)}: {len(res[os.path.basename(f)])} lines')
