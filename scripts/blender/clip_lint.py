"""
Clip lint: measure every action on a game-skeleton armature, frame by frame,
for the things that read as a bad stick hold. Looking at a clip is not a test;
this is. It reads pose bones only (no posekit state), so it runs the same on
the default build, on an owner import and in a live Blender session.

  blender -b <file.blend> --python scripts/blender/clip_lint.py -- [--arm NAME]
          [--grip skater_grip.json] [--stick 5.0] [--out report.json] [--only a,b] [--frames]

  # live (MCP):  import clip_lint; rep = clip_lint.lint(arm, grip=..., stick_len=5.0)

All lengths in feet, renderer axes in the report (y up, z front, x the player's
left). The stick bone's origin is the blade's heel and the shaft runs up its
rest +Y; the DRAWN stick is `stick_len` long whatever length the clip was
solved for (stickMesh.ts STICK_LEN_FT), so a hand past `stick_len` is a hand
holding air above the knob.

Per frame:
  heelY     heel height over the ice (< 0 = the blade is buried)
  elbowL/R  elbow angle, 180 = straight
  offL/R    palm to shaft line (how far the glove is from the stick)
  tL/tR     where along the shaft the palm sits, from the heel
  gap       tR - tL (hands apart along the shaft)
  knobHead  drawn knob to the head's centre
  torso     shaft (heel..knob) to the spine line (hips..neck)
  handUpR   top hand above its shoulder (+ = above)

A hand counts as ON the stick when its palm is within ON_FT of the shaft; the
hold checks only apply to those frames (a celly with one hand in the air is not
a bad grip).
"""

import json
import math
import sys

import bpy
from mathutils import Vector

ON_FT = 0.45          # palm this close to the shaft = that hand is holding it
LIMITS = dict(
    heelY=-0.05,      # heel below this = buried
    off=0.15,         # a holding palm further than this from the shaft = floating grip
    elbowMin=62.0,    # folded elbow on a holding arm
    elbowMax=174.0,   # locked-straight holding arm
    past=0.02,        # palm this far past the drawn knob
    gapMin=0.7, gapMax=3.3,
    knobHead=0.55,    # knob inside the helmet
    torso=0.28,       # shaft through the body
)


def b2r(v):
    return Vector((v.x, v.z, -v.y))


def r2b(v):
    return Vector((v[0], -v[2], v[1]))


def _seg_dist(p1, q1, p2, q2):
    """Shortest distance between two segments."""
    d1, d2, r = q1 - p1, q2 - p2, p1 - p2
    a, e, f = d1.dot(d1), d2.dot(d2), d2.dot(r)
    if a <= 1e-9 and e <= 1e-9:
        return r.length
    if a <= 1e-9:
        s, t = 0.0, max(0.0, min(1.0, f / e))
    else:
        c = d1.dot(r)
        if e <= 1e-9:
            t, s = 0.0, max(0.0, min(1.0, -c / a))
        else:
            b = d1.dot(d2)
            den = a * e - b * b
            s = max(0.0, min(1.0, (b * f - c * e) / den)) if den > 1e-9 else 0.0
            t = (b * s + f) / e
            if t < 0:
                t, s = 0.0, max(0.0, min(1.0, -c / a))
            elif t > 1:
                t, s = 1.0, max(0.0, min(1.0, (b - c) / a))
    return ((p1 + d1 * s) - (p2 + d2 * t)).length


def _angle(a, b, c):
    u, v = a - b, c - b
    if u.length < 1e-6 or v.length < 1e-6:
        return 180.0
    return math.degrees(math.acos(max(-1.0, min(1.0, u.normalized().dot(v.normalized())))))


def measure(arm, grip=None, stick_len=5.0):
    """One frame, from the armature's current pose (depsgraph already evaluated)."""
    pb = arm.pose.bones
    M = arm.matrix_world
    head = lambda n: M @ pb[n].head  # noqa: E731
    delta = lambda n: M @ pb[n].matrix @ pb[n].bone.matrix_local.inverted()  # noqa: E731  rest → posed
    ds = delta('stick')
    heel = M @ pb['stick'].head
    shaft = (ds.to_3x3() @ Vector((0, 0, 1))).normalized()   # rest shaft = renderer +Y = Blender +Z
    knob = heel + shaft * stick_len
    out = {'heelY': heel.z}
    t = {}
    for L in ('L', 'R'):
        hand = pb['hand_' + L]
        palm_l = (grip or {}).get(L)
        p = delta('hand_' + L) @ (hand.bone.head_local + (r2b(palm_l['palm']) if palm_l else Vector()))
        along = (p - heel).dot(shaft)
        off = ((p - heel) - shaft * along).length
        t[L] = along
        out['off' + L] = off
        out['t' + L] = along
        out['elbow' + L] = _angle(head('upperarm_' + L), head('forearm_' + L), head('hand_' + L))
        out['on' + L] = off <= ON_FT and -0.3 <= along <= stick_len + 1.2
    out['gap'] = t['R'] - t['L']
    hc = head('head')
    out['knobHead'] = (knob - hc).length
    out['torso'] = _seg_dist(heel, knob, head('hips'), head('neck'))
    out['handUpR'] = head('hand_R').z - head('upperarm_R').z
    return out


def _use(arm, act):
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = act
    slots = getattr(act, 'slots', None)
    if slots is not None and getattr(ad, 'action_slot', None) is None and len(slots):
        ad.action_slot = slots[0]


def lint(arm, grip=None, stick_len=5.0, only=None, frames=False):
    """Every action that keys this armature → {clip: {worst-case numbers, flags, [frames]}}.
    Restores the armature's action and the scene frame."""
    sc = bpy.context.scene
    ad = arm.animation_data
    keep = (ad.action if ad else None, getattr(ad, 'action_slot', None) if ad else None, sc.frame_current)
    rep = {}
    try:
        for act in sorted(bpy.data.actions, key=lambda a: a.name):
            name = act.name.split('@')[0]
            if only and name not in only:
                continue
            f0, f1 = (int(round(v)) for v in act.frame_range)
            _use(arm, act)
            rows = []
            for f in range(f0, f1 + 1):
                sc.frame_set(f)
                m = measure(arm, grip, stick_len)
                m['f'] = f
                rows.append(m)
            two = [r for r in rows if r['onL'] and r['onR']]
            hold = lambda L: [r for r in rows if r['on' + L]]  # noqa: E731
            mn = lambda rs, k: round(min((r[k] for r in rs), default=float('nan')), 2)  # noqa: E731
            mx = lambda rs, k: round(max((r[k] for r in rs), default=float('nan')), 2)  # noqa: E731
            flags = {}

            def flag(key, rs):
                if rs:
                    flags[key] = [r['f'] for r in rs]

            flag('buried', [r for r in rows if r['heelY'] < LIMITS['heelY']])
            for L in ('L', 'R'):
                h = hold(L)
                flag('float' + L, [r for r in h if r['off' + L] > LIMITS['off']])
                flag('fold' + L, [r for r in h if r['elbow' + L] < LIMITS['elbowMin']])
                flag('lock' + L, [r for r in h if r['elbow' + L] > LIMITS['elbowMax']])
                flag('past' + L, [r for r in h if r['t' + L] > stick_len + LIMITS['past']])
            flag('gap', [r for r in two if not LIMITS['gapMin'] <= r['gap'] <= LIMITS['gapMax']])
            flag('knobHead', [r for r in rows if r['knobHead'] < LIMITS['knobHead']])
            flag('torso', [r for r in hold('R') if r['torso'] < LIMITS['torso']])
            e = {
                'frames': len(rows), 'twoHand': len(two),
                'heelMin': mn(rows, 'heelY'),
                'elbowL': [mn(hold('L'), 'elbowL'), mx(hold('L'), 'elbowL')],
                'elbowR': [mn(hold('R'), 'elbowR'), mx(hold('R'), 'elbowR')],
                'offMax': max(mx(hold('L'), 'offL'), mx(hold('R'), 'offR')) if (hold('L') and hold('R')) else (mx(hold('R'), 'offR') if hold('R') else mx(hold('L'), 'offL')),
                'tRmax': mx(hold('R'), 'tR'),
                'gap': [mn(two, 'gap'), mx(two, 'gap')],
                'knobHeadMin': mn(rows, 'knobHead'),
                'torsoMin': mn(hold('R'), 'torso'),
                'flags': flags,
                'bad': sum(len(v) for v in flags.values()),
            }
            if frames:
                e['rows'] = [{k: (round(v, 2) if isinstance(v, float) else v) for k, v in r.items()} for r in rows]
            rep[act.name] = e
    finally:
        if ad:
            ad.action = keep[0]
            if keep[1] is not None:
                try:
                    ad.action_slot = keep[1]
                except Exception:
                    pass
        sc.frame_set(keep[2])
    return rep


def table(rep):
    """Plain-text table, worst clips first."""
    head = '%-20s %4s %6s %9s %9s %5s %5s %9s %5s %5s  %s' % ('clip', 'fr', 'heel', 'elbowL', 'elbowR', 'off', 'tR', 'gap', 'knob', 'torso', 'flags (frames)')
    lines = [head]
    for name, e in sorted(rep.items(), key=lambda kv: -kv[1]['bad']):
        fl = ' '.join('%s:%d' % (k, len(v)) for k, v in e['flags'].items())
        lines.append('%-20s %4d %6.2f %4.0f-%-4.0f %4.0f-%-4.0f %5.2f %5.2f %4.1f-%-4.1f %5.2f %5.2f  %s' % (
            name[:20], e['frames'], e['heelMin'], e['elbowL'][0], e['elbowL'][1], e['elbowR'][0], e['elbowR'][1],
            e['offMax'], e['tRmax'], e['gap'][0], e['gap'][1], e['knobHeadMin'], e['torsoMin'], fl))
    return '\n'.join(lines)


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opt = lambda k, d=None: (argv[argv.index(k) + 1] if k in argv else d)  # noqa: E731
    arm = bpy.data.objects.get(opt('--arm', '')) or next(o for o in bpy.data.objects if o.type == 'ARMATURE' and 'stick' in o.pose.bones)
    grip = json.load(open(opt('--grip'), encoding='utf-8')) if opt('--grip') else None
    only = set(opt('--only').split(',')) if opt('--only') else None
    rep = lint(arm, grip, float(opt('--stick', 5.0)), only, '--frames' in argv)
    print(table(rep))
    print('LINT clips %d, with flags %d, flagged frames %d' % (len(rep), sum(1 for e in rep.values() if e['bad']), sum(e['bad'] for e in rep.values())))
    if opt('--out'):
        with open(opt('--out'), 'w', encoding='utf-8') as fh:
            json.dump(rep, fh, indent=1)


if __name__ == '__main__':
    main()
