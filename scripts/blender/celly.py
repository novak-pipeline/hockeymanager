"""
Goal celebrations, authored as CHANNELS and solved on every frame.

clips.py keys whole poses and lets Blender turn each joint from one key to the next: an
arm then swings through whatever lies between, and a stick held in one hand leaves the
glove between keys (both are the "mangled arms" of the old celebrations). Here a pose is a
few plain numbers (where the hips, skates and fists are, how the trunk turns, where he
looks), each on its own curve with its own timing, and the body is solved from them at
30 fps: skates and the knee stay on the ice, an elbow is a hinge, the stick lies along the
glove that holds it.

Root space, feet (posekit.py): +Z his front, +X his left. Left shots: the stick is in the
RIGHT hand, the left arm is free. The game mirrors the pose for a right shot. The root
moves at his real speed (goalGlide.ts): what is on the ice here slides with him.

Channels (frame: value). Hands are in the CHEST's frame, from the shoulder joint, in arm
lengths: (out to his own side, up, ahead). Elbow poles the same way, direction only.
"""

import math
from mathutils import Vector, Quaternion, Matrix

import rig
import posekit
from posekit import Fk, arm_frames, solve_two_bone, stick_frame, blade_frame, clamp
from rig import RIG, q_three

UP = Vector((0, 1, 0))
KNEE_Y = 0.30        # the knee joint's height with the pad on the ice
KNOB = 0.28          # the palm, from the butt end
DEV_MAX = math.radians(38.0)    # how far a wrist may cock the stick off the forearm
LOOPS = {'celly_huddle', 'mate_hug', 'mate_cheer'}
TWIST_MAX = math.radians(95.0)  # how far a forearm turns over


def curve(keys):
    """A spline through (frame, value) keys: flat at the peaks (a pose is reached, not shot
    past unless keyed), smooth through the rest."""
    ks = sorted(keys.items())
    n = len(ks)
    if n == 1:
        return lambda f: ks[0][1]
    d = [(ks[i + 1][1] - ks[i][1]) / (ks[i + 1][0] - ks[i][0]) for i in range(n - 1)]
    m = [0.0] * n
    for i in range(1, n - 1):
        if d[i - 1] * d[i] > 0:
            h0, h1 = ks[i][0] - ks[i - 1][0], ks[i + 1][0] - ks[i][0]
            a, b = 2 * h1 + h0, h1 + 2 * h0
            m[i] = (a + b) / (a / d[i - 1] + b / d[i])

    def at(f):
        if f <= ks[0][0]:
            return ks[0][1]
        if f >= ks[-1][0]:
            return ks[-1][1]
        i = next(i for i in range(n - 1) if f <= ks[i + 1][0])
        h = ks[i + 1][0] - ks[i][0]
        t = (f - ks[i][0]) / h
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ks[i][1] + (t3 - 2 * t2 + t) * h * m[i]
                + (3 * t2 - 2 * t3) * ks[i + 1][1] + (t3 - t2) * h * m[i + 1])
    return at


class Take:
    """One clip: channels in, a solved skeleton per frame out."""

    DEF = dict(
        hx=0.0, hy=3.0, hz=0.0, hp=0.0, hyaw=0.0, hr=0.0,      # hips: place, pitch (+ = forward), yaw (+ = to his left), roll (+ = right side up)
        lean=0.35, twist=0.0, side=0.0,                         # trunk over the hips: forward, to his left, toward his left
        lookP=0.0, lookY=0.0, lookR=0.0,                        # the head in ROOT space (+ = down, to his left, tipped left)
        fLx=0.4, fLy=0.0, fLz=0.1, fLp=0.0, fLyaw=0.1, kL=0.15,  # left skate: ankle over its standing height, toe down +, heading, knee's heading
        fRx=-0.4, fRy=0.0, fRz=0.1, fRp=0.0, fRyaw=-0.1, kR=-0.15,
        Lx=0.25, Ly=-0.72, Lz=0.45, Lpx=0.7, Lpy=-0.5, Lpz=-0.7,  # left fist, left elbow's side
        Rx=0.25, Ry=-0.72, Rz=0.45, Rpx=0.7, Rpy=-0.5, Rpz=-0.7,
        Lf=0.0, Lt=0.0, Ls=0.0, Lfwd=0.0, Rs=0.0, Rfwd=0.0,    # left wrist flex / turn; shoulders up / ahead on top of what the arm asks
        sx=-0.3, sy=-0.6, sz=0.75,                              # the stick from the top hand toward the blade, root space
    )

    def __init__(self, name, frames, **ch):
        self.name, self.frames = name, frames
        bad = set(ch) - set(self.DEF)
        assert not bad, f'{name}: unknown channels {bad}'
        self.c = {k: ch[k] if callable(ch.get(k)) else curve(ch[k] if isinstance(ch.get(k), dict) else {0: ch.get(k, v)}) for k, v in self.DEF.items()}
        self.prev_twist = None
        self.smooth = None
        self.turns = []
        self.report = []

    def v(self, f):
        return {k: c(f) for k, c in self.c.items()}

    def leg(self, fk, S, p):
        side = 1 if S == 'L' else -1
        hip = fk.wpos['thigh_' + S]
        ank = Vector((p[f'f{S}x'], RIG['skate'] + p[f'f{S}y'], p[f'f{S}z']))
        a, b = RIG['thigh'], RIG['shin']
        yaw = p['k' + S]
        fwd = Vector((math.sin(yaw), 0.12, math.cos(yaw)))
        mid = (hip + ank) * 0.5
        knee, end = solve_two_bone(hip, ank, a, b, mid + fwd * 4)
        u, s = (knee - hip).normalized(), (end - knee).normalized()
        # a hinge: both bones turn about one line across the knee
        # (named outright: taken from the thigh and the knee's heading it flipped as a kneeling thigh passed level)
        x = Vector((math.cos(yaw), 0.0, -math.sin(yaw)))
        x = (x - u * x.dot(u)).normalized()
        wt = Matrix((x, -u, x.cross(-u))).transposed().to_quaternion()
        xs = (x - s * x.dot(s)).normalized()
        ws = Matrix((xs, -s, xs.cross(-s))).transposed().to_quaternion()
        wf = q_three(0, p[f'f{S}yaw'], 0) @ q_three(p[f'f{S}p'], 0, 0)
        fk.local['thigh_' + S] = fk.wrot['hips'].inverted() @ wt
        fk.local['shin_' + S] = wt.inverted() @ ws
        fk.local['foot_' + S] = ws.inverted() @ wf
        return (ank - end).length, math.degrees((hip - knee).angle(end - knee)), knee

    def arm(self, fk, S, p):
        side = 1 if S == 'L' else -1
        ln = RIG['upperArm'] + RIG['forearm']
        C = fk.wrot['chest']
        want = Vector((p[S + 'x'], p[S + 'y'], p[S + 'z']))
        # the collarbone goes with the arm: up as it lifts, ahead as it reaches across or out front
        up = p[S + 's'] + 0.38 * clamp((want.y + 0.25) / 0.95, 0.0, 1.0)
        ahead = p[S + 'fwd'] + 0.22 * clamp((want.z - 0.35) / 0.6, 0.0, 1.0) - 0.2 * clamp((-want.z - 0.1) / 0.5, 0.0, 1.0)
        fk.local['shoulder_' + S] = q_three(0, -side * ahead, side * up, 'YZX')
        fk.solve()
        sh = fk.wpos['upperarm_' + S]
        tgt = sh + C @ Vector((want.x * side, want.y, want.z)) * ln
        if (tgt - sh).length > 0.985 * ln:
            tgt = sh + (tgt - sh).normalized() * 0.985 * ln
        pole = sh + C @ Vector((p[S + 'px'] * side, p[S + 'py'], p[S + 'pz'])) * 3
        elbow, hand = solve_two_bone(sh, tgt, RIG['upperArm'], RIG['forearm'], pole)
        fk.aim_arm(S, sh, elbow, hand, pole)
        return sh, elbow, hand

    def frame(self, f):
        p = self.v(f)
        fk = Fk(False)
        fk.local['hips'] = q_three(p['hp'], p['hyaw'], p['hr'], 'YXZ')
        fk.pos_local['hips'] = Vector((p['hx'], p['hy'], p['hz']))
        # the trunk is a whip, not a post: the chest is two frames behind the small of the back, and goes further
        late = {k: self.c[k](max(0, f - 2)) for k in ('lean', 'twist', 'side')}
        fk.local['spine'] = q_three(p['lean'] * 0.5, p['twist'] * 0.45, -p['side'] * 0.5, 'YXZ')
        fk.local['chest'] = q_three(late['lean'] * 0.55, late['twist'] * 0.55, -late['side'] * 0.55, 'YXZ')
        fk.solve()
        # the head looks where it looks, whatever the trunk does under it: the neck takes 45%
        head = q_three(p['lookP'], p['lookY'], -p['lookR'], 'YXZ')
        rel = fk.wrot['chest'].inverted() @ head
        fk.local['neck'] = Quaternion().slerp(rel, 0.45)
        fk.local['head'] = fk.local['neck'].inverted() @ rel
        fk.solve()
        mL, aL, kL = self.leg(fk, 'L', p)
        mR, aR, kR = self.leg(fk, 'R', p)
        shL, elL, haL = self.arm(fk, 'L', p)
        fk.local['forearm_L'] = fk.local['forearm_L'] @ q_three(0, p['Lt'] * 0.5, 0)
        fk.local['hand_L'] = q_three(0, p['Lt'] * 0.5, 0) @ q_three(p['Lf'], 0, 0)
        shR, elR, haR = self.arm(fk, 'R', p)
        # the stick lies in the glove: the forearm turns over and the wrist cocks to point it,
        # as far as they go; the stick then follows the hand, never the other way round
        g = posekit.GRIP.get('R') or dict(palm=Vector((0, 0, 0)), axis=Vector((0, 0, -1)))
        out = -g['axis'].normalized()                                   # knob to blade, hand frame
        d = Vector((p['sx'], p['sy'], p['sz'])).normalized()
        W = fk.wrot['forearm_R']
        dl = W.inverted() @ d
        az = math.atan2(dl.x, dl.z) - math.atan2(out.x, out.z)
        if self.prev_twist is None:
            az = (az + math.pi) % (2 * math.pi) - math.pi
        else:
            while az - self.prev_twist > math.pi:
                az -= 2 * math.pi
            while az - self.prev_twist < -math.pi:
                az += 2 * math.pi
        self.prev_twist = az
        self.turns.append(az)
        if self.smooth:
            az = self.smooth[f]
        tw = clamp(az, -TWIST_MAX, TWIST_MAX)
        spun = q_three(0, tw, 0) @ out
        miss = spun.rotation_difference(dl)
        ang = miss.angle
        dev = Quaternion(miss.axis, min(ang, DEV_MAX)) if ang > 1e-4 else Quaternion()
        roll = q_three(0, tw * 0.5, 0)
        fk.local['forearm_R'] = fk.local['forearm_R'] @ roll
        fk.local['hand_R'] = roll.inverted() @ dev @ q_three(0, tw, 0)
        fk.solve()
        palm = fk.wpos['hand_R'] + fk.wrot['hand_R'] @ g['palm']
        shaft = (fk.wrot['hand_R'] @ g['axis']).normalized()            # blade to knob
        L = RIG['stickLen'] - KNOB
        heel = palm - shaft * L
        # the blade rides the ice, not under it; a soft floor, so it lands instead of stopping dead
        fy = 0.04 + 0.16 * math.log1p(math.exp(clamp((heel.y - 0.04) / 0.16, -30.0, 30.0)))
        if fy - heel.y > 1e-3 and palm.y - fy > 0.1:
            hor = Vector((-shaft.x, 0, -shaft.z))
            dy = palm.y - fy
            if hor.length > 1e-3 and L > dy:
                low = palm + hor.normalized() * math.sqrt(L * L - dy * dy)
                low.y = fy
                shaft = (palm - low).normalized()
                heel = low
        bd = Vector((d.z, 0.0, -d.x)) if abs(d.y) < 0.95 else Vector((1, 0, 0))
        bd = Vector((1, 0, 0.25)) if bd.length < 1e-3 else bd
        fk.local['stick'] = stick_frame(shaft, bd)
        fk.local['stick_blade'] = blade_frame(shaft, bd)
        fk.pos_local['stick'] = heel.copy()
        fk.pos_local['stick_blade'] = heel.copy()
        fk.solve()
        hd = fk.wpos['head'] + fk.wrot['head'] @ Vector((0, 0.3, 0.1))
        fist = lambda S: fk.wpos['hand_' + S] + fk.wrot['hand_' + S] @ Vector((0, -0.4, 0))  # noqa: E731
        self.report.append(dict(
            f=f, reachL=round(mL, 2), reachR=round(mR, 2), kneeL=round(aL), kneeR=round(aR), kneeLy=round(kL.y, 2), kneeRy=round(kR.y, 2),
            elbowL=round(math.degrees((shL - elL).angle(haL - elL))), elbowR=round(math.degrees((shR - elR).angle(haR - elR))),
            faceL=round((fist('L') - hd).length, 2), faceR=round((fist('R') - hd).length, 2),
            stickOff=round(math.degrees(max(0.0, ang - DEV_MAX))), twist=round(math.degrees(az)), heelY=round(heel.y, 2), heel=[round(c, 2) for c in heel]))
        return fk

    def solve(self):
        # twice: first to see how the stick wants the forearm turned, then with that turn evened out. Asked for frame by
        # frame it flicks over when the stick swings past the forearm's own line; a wrist rolls through, the stick follows.
        self.smooth = None
        for _ in range(2):
            self.prev_twist, self.report, self.turns = None, [], []
            out = [(f, self.frame(f)) for f in range(self.frames + 1)]
            t, n = self.turns, self.frames + 1
            g = [math.exp(-0.5 * (k / 2.2) ** 2) for k in range(-6, 7)]
            at = (lambda i: t[i % (n - 1)]) if self.name in LOOPS else (lambda i: t[clamp(i, 0, n - 1)])
            self.smooth = [sum(w * at(f + k - 6) for k, w in enumerate(g)) / sum(g) for f in range(n)]
        return out


def merge(*ds):
    out = {}
    for d in ds:
        for k, v in d.items():
            out[k] = v
    return out


def sway(keys, f0, f1, amp, period, phase=0.0):
    """Nobody holds still: a slow drift laid over a held stretch (keys every half period)."""
    at = curve(keys)
    out = dict(keys)
    f = f0
    i = 0
    while f <= f1:
        out[int(round(f))] = at(f) + amp * math.sin(phase + i * math.pi / 2)
        f += period / 4
        i += 1
    return out


def one_knee():
    """Down on the left knee at speed, the right skate out in front; one long swing of the left
    arm from the ice to over his head and back down, a second short one, then up and on."""
    return Take('celly_knee', 92,
        hx={0: 0.0, 8: 0.08, 15: -0.02, 19: 0.06, 27: -0.12, 36: 0.08, 46: -0.10, 56: 0.04, 66: -0.05, 78: 0.0, 92: 0.0},
        hy={0: 2.92, 5: 2.72, 11: 2.12, 15: 1.66, 18: 1.60, 24: 1.74, 31: 1.68, 38: 1.74, 47: 1.69, 58: 1.74, 63: 1.80, 70: 2.45, 77: 2.98, 92: 2.95},
        hz={0: 0.0, 8: -0.05, 15: 0.0, 19: 0.10, 27: -0.12, 36: 0.08, 46: -0.06, 56: 0.04, 62: 0.02, 70: 0.22, 80: 0.05, 92: 0.0},
        hp={0: 0.15, 8: 0.28, 15: 0.22, 19: 0.28, 27: -0.16, 36: 0.16, 46: -0.06, 54: 0.10, 62: 0.12, 69: 0.34, 80: 0.10, 92: 0.12},
        hyaw={0: 0.0, 8: -0.12, 15: -0.22, 26: -0.10, 35: -0.26, 46: -0.12, 60: -0.14, 72: 0.06, 92: 0.0},
        hr={0: 0.0, 15: 0.06, 30: 0.03, 60: 0.05, 72: -0.05, 92: 0.0},
        lean={0: 0.34, 7: 0.50, 14: 0.70, 19: 0.84, 27: -0.36, 30: -0.34, 36: 0.62, 42: 0.20, 47: 0.36, 51: 0.04, 57: -0.08, 66: 0.36, 77: 0.02, 92: 0.22},
        twist={0: 0.0, 8: 0.20, 18: 0.46, 26: -0.26, 30: -0.22, 36: 0.40, 43: -0.14, 48: 0.30, 56: -0.22, 68: 0.16, 80: -0.12, 92: 0.0},
        side={0: 0.0, 14: 0.14, 19: 0.22, 27: -0.20, 36: 0.22, 43: 0.02, 48: 0.14, 57: -0.10, 70: 0.04, 92: 0.0},
        lookP={0: 0.12, 8: 0.24, 17: 0.50, 21: 0.20, 27: -0.42, 31: -0.36, 37: 0.10, 46: 0.02, 55: -0.22, 68: 0.08, 80: -0.04, 92: 0.0},
        lookY={0: 0.0, 14: -0.05, 24: 0.10, 34: 0.05, 44: 0.20, 55: 0.62, 66: 0.50, 78: 0.22, 92: 0.0},
        lookR={0: 0.0, 20: 0.08, 28: -0.12, 38: 0.08, 56: -0.08, 72: 0.0},
        # right skate steps through and takes him; it runs flat on the ice in front from then on
        fRx={0: -0.42, 8: -0.40, 15: -0.46, 60: -0.46, 72: -0.40, 92: -0.42},
        fRz={0: 0.12, 4: 0.2, 10: 0.95, 15: 1.36, 22: 1.40, 60: 1.36, 70: 0.80, 78: 0.22, 92: 0.12},
        fRy={0: 0.0, 3: 0.06, 8: 0.16, 13: 0.0, 92: 0.0},
        fRp={0: 0.0, 8: -0.16, 13: 0.0},
        fRyaw={0: -0.1, 15: -0.16, 60: -0.16, 92: -0.1}, kR={0: -0.15, 15: -0.22, 60: -0.2, 92: -0.15},
        # left knee to the ice, shin trailing, the toe dragging
        fLx={0: 0.42, 8: 0.46, 15: 0.50, 60: 0.50, 68: 0.60, 74: 0.52, 82: 0.42},
        fLz={0: 0.1, 5: -0.25, 10: -0.95, 15: -1.12, 18: -1.16, 26: -1.12, 60: -1.14, 66: -1.0, 72: -0.35, 79: 0.22, 92: 0.1},
        fLy={0: 0.0, 5: 0.04, 11: -0.02, 15: -0.16, 18: -0.18, 60: -0.16, 66: 0.02, 71: 0.22, 78: 0.04, 81: 0.0},
        fLp={0: 0.0, 5: 0.35, 10: 1.35, 15: 1.95, 18: 2.02, 60: 1.98, 66: 1.35, 72: 0.6, 79: 0.0},
        fLyaw={0: 0.1, 15: 0.16, 60: 0.16, 92: 0.1}, kL={0: 0.15, 15: 0.1, 60: 0.12, 92: 0.15},
        # the left arm: off the stick, loaded low behind the knee, an uppercut that stops beside the helmet with the
        # elbow bent and the back of the glove outward (a straight arm with the palm out is a wave), torn down past
        # the hip, one short low pull, then open to the others
        Lx={0: -0.10, 6: 0.16, 12: 0.30, 18: 0.30, 22: 0.60, 26: 0.66, 30: 0.62, 33: 0.56, 36: 0.40, 39: 0.36, 43: 0.22, 48: 0.36, 53: 0.36, 60: 0.46, 67: 0.50, 75: 0.80, 83: 0.66, 92: 0.40},
        Ly={0: -0.55, 6: -0.70, 12: -0.84, 18: -0.88, 22: -0.34, 26: 0.10, 30: 0.15, 33: -0.10, 36: -0.66, 39: -0.80, 43: -0.42, 48: -0.66, 53: -0.70, 60: -0.66, 67: -0.66, 75: -0.34, 83: -0.50, 92: -0.64},
        Lz={0: 0.62, 6: 0.30, 12: -0.16, 18: -0.34, 22: 0.46, 26: 0.50, 30: 0.46, 33: 0.46, 36: 0.10, 39: -0.26, 43: 0.46, 48: -0.22, 53: -0.10, 60: 0.24, 67: 0.30, 75: 0.08, 83: 0.20, 92: 0.50},
        Lpx={0: 0.8, 18: 0.6, 24: 0.6, 30: 0.6, 36: 0.6, 48: 0.5, 60: 0.8, 92: 0.8},
        Lpy={0: -0.5, 18: 0.1, 23: -0.8, 30: -0.9, 36: -0.2, 43: -0.5, 48: 0.0, 60: -0.7, 75: -0.9, 92: -0.6},
        Lpz={0: -0.6, 18: -1.0, 23: -0.2, 30: 0.2, 36: -0.9, 48: -1.0, 60: -0.6, 92: -0.6},
        Lf={0: 0.0, 18: 0.10, 24: 0.16, 31: 0.20, 37: 0.0, 60: 0.0},
        Lt={0: 0.0, 16: 0.3, 23: 1.45, 31: 1.5, 38: 0.3, 43: 0.7, 49: 0.3, 64: 0.2, 78: 0.6, 92: 0.2},
        # the right hand keeps the stick low beside the raised knee, blade skimming out front and across
        Rx={0: 0.12, 8: 0.22, 15: 0.34, 26: 0.38, 36: 0.34, 60: 0.34, 72: 0.26, 92: 0.16},
        Ry={0: -0.72, 8: -0.74, 15: -0.70, 20: -0.66, 27: -0.80, 36: -0.70, 60: -0.76, 72: -0.74, 92: -0.72},
        Rz={0: 0.40, 8: 0.42, 15: 0.46, 27: 0.30, 36: 0.44, 60: 0.36, 72: 0.34, 92: 0.42},
        Rpx={0: 0.9}, Rpy={0: -0.1}, Rpz={0: -0.8},
        sx={0: 0.45, 10: 0.30, 18: 0.42, 28: 0.10, 37: 0.50, 47: 0.26, 60: 0.42, 72: 0.34, 92: 0.42},
        sy={0: -0.62, 10: -0.50, 16: -0.40, 28: -0.34, 38: -0.38, 60: -0.36, 70: -0.5, 80: -0.60, 92: -0.62},
        sz={0: 0.62, 10: 0.85, 28: 0.92, 60: 0.92, 92: 0.65},
    )



def glide_pump():
    """Upright on the right skate: he sinks and winds up, the left knee and the left fist come up
    together with the head back, he tears the fist down as the leg drops, shakes it once more and
    rides on with his arms open."""
    return Take('celly_pump', 84,
        hx={0: 0.0, 7: -0.14, 15: -0.26, 23: -0.18, 31: -0.02, 40: -0.10, 50: 0.10, 62: -0.06, 84: 0.0},
        hy={0: 2.94, 7: 2.60, 12: 2.82, 16: 3.20, 20: 3.24, 25: 3.02, 30: 2.74, 37: 2.90, 45: 2.76, 53: 2.90, 62: 2.80, 72: 2.92, 84: 2.95},
        hz={0: 0.0, 7: -0.12, 16: 0.06, 22: 0.06, 30: -0.06, 44: 0.0, 84: 0.0},
        hp={0: 0.15, 7: 0.44, 14: -0.02, 18: -0.22, 23: -0.12, 30: 0.40, 38: 0.12, 44: 0.22, 54: 0.0, 64: 0.10, 84: 0.12},
        hyaw={0: 0.0, 7: 0.20, 16: -0.24, 22: -0.20, 30: 0.12, 40: -0.16, 54: -0.36, 68: -0.12, 84: 0.0},
        hr={0: 0.0, 8: -0.05, 16: -0.13, 22: -0.12, 31: 0.02, 46: 0.09, 57: -0.05, 68: 0.04, 84: 0.0},
        lean={0: 0.34, 8: 0.74, 13: 0.14, 18: -0.40, 22: -0.36, 29: 0.66, 35: 0.20, 41: 0.40, 47: 0.06, 54: -0.14, 64: 0.10, 84: 0.22},
        twist={0: 0.0, 8: 0.46, 16: -0.24, 21: -0.24, 29: 0.38, 36: -0.12, 41: 0.28, 54: -0.28, 70: 0.06, 84: 0.0},
        side={0: 0.0, 8: 0.16, 17: -0.22, 22: -0.18, 30: 0.22, 37: -0.02, 42: 0.12, 55: -0.12, 84: 0.0},
        lookP={0: 0.12, 7: 0.46, 14: -0.10, 19: -0.48, 24: -0.36, 31: 0.12, 40: 0.0, 52: -0.20, 84: 0.0},
        lookY={0: 0.0, 8: 0.05, 20: 0.14, 32: 0.05, 42: 0.25, 54: 0.62, 68: 0.36, 84: 0.0},
        lookR={0: 0.0, 18: -0.10, 32: 0.06, 56: -0.06, 84: 0.0},
        fRx={0: -0.42, 8: -0.34, 20: -0.30, 34: -0.38, 84: -0.42}, fRz={0: 0.12, 8: 0.02, 18: 0.16, 32: 0.30, 42: 0.36, 54: 0.52, 64: 0.44, 84: 0.12},
        fRyaw={0: -0.08, 20: -0.02, 40: -0.16, 84: -0.1},
        fLx={0: 0.42, 7: 0.50, 15: 0.34, 21: 0.36, 28: 0.52, 34: 0.66, 48: 0.56, 84: 0.42},
        fLy={0: 0.0, 5: 0.05, 11: 0.72, 16: 1.42, 20: 1.46, 25: 0.82, 30: 0.12, 33: 0.0},
        fLz={0: 0.1, 6: -0.42, 11: 0.10, 16: 0.72, 20: 0.80, 25: 0.50, 30: -0.12, 36: -0.40, 46: -0.46, 56: -0.62, 66: -0.36, 84: 0.1},
        fLp={0: 0.0, 6: 0.35, 12: 0.55, 17: 0.22, 22: 0.12, 28: 0.16, 33: 0.0},
        fLyaw={0: 0.1, 20: 0.15, 36: 0.28, 60: 0.1}, kL={0: 0.15, 18: 0.12, 36: 0.3, 60: 0.15},
        Lx={0: -0.10, 5: 0.14, 9: 0.28, 13: 0.60, 17: 0.66, 22: 0.62, 25: 0.56, 29: 0.40, 32: 0.36, 36: 0.22, 41: 0.36, 46: 0.36, 54: 0.62, 62: 0.80, 71: 0.62, 84: 0.30},
        Ly={0: -0.55, 5: -0.76, 9: -0.78, 13: -0.10, 17: 0.10, 22: 0.15, 25: -0.08, 29: -0.66, 32: -0.80, 36: -0.42, 41: -0.64, 46: -0.70, 54: -0.50, 62: -0.34, 71: -0.52, 84: -0.64},
        Lz={0: 0.62, 5: 0.10, 9: -0.30, 13: 0.48, 17: 0.50, 22: 0.46, 25: 0.46, 29: 0.10, 32: -0.28, 36: 0.46, 41: -0.24, 46: -0.08, 54: 0.06, 62: 0.08, 71: 0.26, 84: 0.52},
        Lpx={0: 0.8, 13: 0.6, 22: 0.6, 29: 0.6, 41: 0.5, 54: 0.8, 84: 0.8},
        Lpy={0: -0.5, 8: 0.1, 13: -0.8, 22: -0.9, 29: -0.2, 36: -0.5, 41: 0.0, 54: -0.8, 84: -0.8},
        Lpz={0: -0.6, 8: -1.0, 13: -0.2, 22: 0.2, 29: -0.9, 41: -1.0, 54: -0.6, 84: -0.6},
        Lf={0: 0.0, 9: 0.10, 15: 0.16, 23: 0.20, 30: 0.0, 60: 0.0},
        Lt={0: 0.0, 8: 0.3, 14: 1.45, 23: 1.5, 31: 0.3, 36: 0.7, 42: 0.3, 62: 0.6, 84: 0.2},
        Rx={0: 0.12, 8: 0.22, 17: 0.55, 30: 0.36, 44: 0.42, 56: 0.62, 68: 0.56, 84: 0.16},
        Ry={0: -0.72, 8: -0.70, 17: -0.58, 30: -0.70, 44: -0.66, 56: -0.50, 68: -0.56, 84: -0.72},
        Rz={0: 0.40, 8: 0.48, 17: 0.20, 30: 0.40, 44: 0.30, 56: 0.14, 68: 0.22, 84: 0.42},
        Rpx={0: 0.9}, Rpy={0: -0.1}, Rpz={0: -0.8},
        sx={0: 0.45, 8: 0.42, 18: 0.50, 31: 0.30, 46: 0.0, 60: -0.18, 84: 0.40},
        sy={0: -0.62, 8: -0.55, 18: -0.42, 31: -0.60, 46: -0.55, 58: -0.50, 84: -0.62},
        sz={0: 0.62, 8: 0.70, 18: 0.82, 31: 0.75, 58: 0.72, 84: 0.65},
    )


# The pose every celebration ends in and the huddle starts from: an upright glide, the stick low in one hand.
REST = dict(hy=2.95, hp=0.12, lean=0.22, fLz=0.1, fRz=0.12, fLx=0.42, fRx=-0.42, Lx=0.40, Ly=-0.64, Lz=0.50, Lpx=0.8, Lpy=-0.6, Lpz=-0.6, Lt=0.2,
            Rx=0.16, Ry=-0.72, Rz=0.42, Rpx=0.9, Rpy=-0.1, Rpz=-0.8, sx=0.42, sy=-0.62, sz=0.65)


def ends(name, frames, **ch):
    """A one-shot: every channel not given rests, and every channel given comes back to rest at the end."""
    full = dict(REST)
    for k, v in ch.items():
        full[k] = {**v, frames: REST.get(k, Take.DEF[k])} if isinstance(v, dict) and frames not in v else v
    return Take(name, frames, **full)


def waves(frames, **ch):
    """A loop: channel = (middle, swing, turns a loop, phase), round and round without a seam."""
    f2 = lambda m, a, n=1, ph=0.0: (lambda f: m + a * math.sin(2 * math.pi * n * f / frames + ph))  # noqa: E731
    return {k: f2(*v) if isinstance(v, tuple) else v for k, v in ch.items()}


def one_knee_low():
    """The quiet knee: down on the left knee, three short pulls with the elbow going back past his ribs, the trunk
    rocking with each, chin coming up on the last one; then he opens his hand to the stands and gets up."""
    return ends('celly_knee_low', 92,
        hx={0: 0.0, 8: 0.06, 15: -0.02, 24: 0.08, 32: -0.06, 40: 0.08, 50: -0.06, 66: 0.0},
        hy={0: 2.92, 5: 2.70, 11: 2.10, 15: 1.66, 18: 1.60, 24: 1.68, 60: 1.74, 65: 1.84, 72: 2.48, 79: 2.98},
        hz={0: 0.0, 8: -0.05, 18: 0.08, 60: 0.0, 72: 0.22, 82: 0.05},
        hp={0: 0.15, 8: 0.28, 18: 0.26, 24: 0.10, 28: 0.22, 33: 0.08, 37: 0.20, 43: -0.08, 54: -0.06, 64: 0.16, 71: 0.34, 82: 0.10},
        hyaw={0: 0.0, 10: 0.12, 18: 0.22, 23: -0.04, 28: 0.18, 33: -0.06, 37: 0.18, 44: -0.14, 60: -0.20, 74: 0.04},
        hr={0: 0.0, 18: -0.05, 40: 0.05, 60: 0.02},
        lean={0: 0.34, 8: 0.50, 17: 0.78, 23: 0.40, 27: 0.70, 32: 0.36, 36: 0.66, 43: -0.16, 54: -0.14, 66: 0.36, 79: 0.04},
        twist={0: 0.0, 10: -0.16, 17: -0.34, 22: 0.40, 27: -0.26, 31: 0.40, 35: -0.22, 41: 0.34, 52: -0.24, 70: 0.12},
        side={0: 0.0, 17: -0.08, 22: 0.22, 27: 0.0, 31: 0.22, 35: 0.0, 42: 0.12, 54: -0.14, 70: 0.04},
        lookP={0: 0.12, 10: 0.36, 18: 0.48, 34: 0.40, 44: -0.30, 54: -0.24, 70: 0.08, 82: -0.04},
        lookY={0: 0.0, 34: 0.05, 46: 0.34, 56: 0.62, 70: 0.30},
        lookR={0: 0.0, 22: 0.08, 31: 0.08, 50: -0.10, 70: 0.0},
        fRx={0: -0.42, 8: -0.40, 15: -0.46, 62: -0.46, 74: -0.40},
        fRz={0: 0.12, 4: 0.2, 10: 0.95, 15: 1.36, 22: 1.40, 62: 1.36, 72: 0.80, 80: 0.22},
        fRy={0: 0.0, 3: 0.06, 8: 0.16, 13: 0.0}, fRp={0: 0.0, 8: -0.16, 13: 0.0},
        fRyaw={0: -0.1, 15: -0.16, 62: -0.16}, kR={0: -0.15, 15: -0.22, 62: -0.2},
        fLx={0: 0.42, 8: 0.46, 15: 0.50, 62: 0.50, 70: 0.60, 76: 0.52, 84: 0.42},
        fLz={0: 0.1, 5: -0.25, 10: -0.95, 15: -1.12, 18: -1.16, 62: -1.14, 68: -1.0, 74: -0.35, 81: 0.22},
        fLy={0: 0.0, 5: 0.04, 11: -0.02, 15: -0.16, 18: -0.18, 62: -0.16, 68: 0.02, 73: 0.22, 80: 0.04, 83: 0.0},
        fLp={0: 0.0, 5: 0.35, 10: 1.35, 15: 1.95, 18: 2.02, 62: 1.98, 68: 1.35, 74: 0.6, 81: 0.0},
        fLyaw={0: 0.1, 15: 0.16, 62: 0.16}, kL={0: 0.15, 15: 0.1, 62: 0.12},
        Lx={0: -0.10, 8: 0.10, 17: 0.06, 22: 0.40, 27: 0.10, 31: 0.42, 35: 0.12, 40: 0.44, 47: 0.60, 54: 0.72, 66: 0.50, 78: 0.74},
        Ly={0: -0.55, 8: -0.46, 17: -0.36, 22: -0.56, 27: -0.40, 31: -0.56, 35: -0.40, 40: -0.60, 47: -0.10, 54: 0.06, 66: -0.60, 78: -0.40},
        Lz={0: 0.62, 8: 0.66, 17: 0.74, 22: -0.24, 27: 0.68, 31: -0.26, 35: 0.66, 40: -0.26, 47: 0.36, 54: 0.36, 66: 0.30, 78: 0.14},
        Lpx={0: 0.8, 22: 0.6, 54: 0.7}, Lpy={0: -0.5, 17: -0.6, 22: 0.2, 27: -0.6, 31: 0.2, 35: -0.6, 40: 0.2, 50: -1.0}, Lpz={0: -0.6, 22: -1.0, 54: -0.4},
        Lf={0: 0.0, 50: -0.12, 66: 0.0}, Lt={0: 0.0, 17: 0.5, 40: 0.5, 50: 1.1, 58: 1.1, 70: 0.3},
        Rx={0: 0.12, 8: 0.22, 15: 0.34, 44: 0.40, 62: 0.34}, Ry={0: -0.72, 18: -0.66, 44: -0.78, 62: -0.76}, Rz={0: 0.40, 15: 0.46, 44: 0.28, 62: 0.36},
        sx={0: 0.45, 18: 0.42, 44: 0.12, 62: 0.40}, sy={0: -0.62, 10: -0.50, 16: -0.40, 62: -0.36}, sz={0: 0.62, 10: 0.85, 62: 0.92})


def arms_wide():
    """One long glide on the right edge: he sinks, then opens up, chest out and both arms away from him, the free one
    higher, the stick hanging from the other; the whole body tips into the curve and keeps turning."""
    return ends('celly_wide', 84,
        hx={0: 0.0, 8: 0.06, 20: 0.34, 36: 0.46, 50: 0.36, 64: 0.14}, hy={0: 2.92, 8: 2.58, 18: 3.06, 30: 2.96, 46: 3.02, 64: 2.92},
        hz={0: 0.0, 8: -0.08, 24: 0.04}, hp={0: 0.15, 8: 0.36, 19: -0.08, 34: -0.02, 50: -0.06, 66: 0.10},
        hyaw={0: 0.0, 8: -0.16, 22: 0.10, 40: 0.24, 56: 0.12}, hr={0: 0.0, 8: 0.04, 22: 0.20, 38: 0.26, 52: 0.18, 68: 0.04},
        lean={0: 0.34, 8: 0.62, 18: -0.16, 26: -0.22, 40: -0.10, 52: -0.18, 66: 0.12}, twist={0: 0.0, 8: -0.24, 20: 0.16, 32: 0.04, 46: 0.26, 58: 0.0},
        side={0: 0.0, 8: -0.06, 22: 0.10, 38: 0.02, 52: 0.10}, lookP={0: 0.12, 8: 0.36, 19: -0.28, 34: -0.16, 48: -0.26, 66: 0.0},
        lookY={0: 0.0, 18: 0.06, 32: 0.40, 46: 0.74, 58: 0.50, 72: 0.1}, lookR={0: 0.0, 24: -0.12, 46: 0.06, 64: 0.0},
        fRx={0: -0.42, 14: -0.30, 50: -0.28}, fRz={0: 0.12, 20: 0.20, 50: 0.24}, fRyaw={0: -0.1, 24: 0.02, 50: 0.02},
        fLx={0: 0.42, 10: 0.60, 22: 1.16, 38: 1.26, 52: 1.10, 66: 0.50}, fLz={0: 0.1, 10: -0.16, 24: -0.64, 40: -0.80, 54: -0.60, 68: 0.06},
        fLy={0: 0.0, 10: 0.02, 22: 0.20, 38: 0.34, 52: 0.20, 64: 0.02, 68: 0.0}, fLp={0: 0.0, 22: 0.30, 40: 0.42, 62: 0.0}, fLyaw={0: 0.1, 26: 0.42, 60: 0.2}, kL={0: 0.15, 26: 0.40, 62: 0.2},
        Lx={0: -0.10, 7: 0.20, 13: 0.66, 20: 0.80, 28: 0.84, 40: 0.78, 52: 0.84, 62: 0.66}, Ly={0: -0.55, 7: -0.66, 13: -0.30, 20: 0.34, 28: 0.26, 40: 0.40, 52: 0.20, 62: -0.40},
        Lz={0: 0.62, 7: 0.34, 13: 0.36, 20: 0.10, 28: 0.16, 40: 0.02, 52: 0.18, 62: 0.30}, Lpy={0: -0.5, 20: -1.0, 60: -0.8}, Lpz={0: -0.6, 20: -0.5}, Lf={0: 0.0, 24: -0.18, 56: -0.10}, Lt={0: 0.0, 20: 0.5, 52: 0.7},
        Rx={0: 0.12, 8: 0.24, 15: 0.62, 23: 0.82, 34: 0.78, 46: 0.84, 58: 0.60}, Ry={0: -0.72, 8: -0.72, 15: -0.44, 23: -0.10, 34: -0.20, 46: -0.04, 58: -0.42},
        Rz={0: 0.40, 15: 0.40, 23: 0.20, 46: 0.14, 58: 0.34}, Rpy={0: -0.1, 23: -0.9, 60: -0.4}, Rpz={0: -0.8, 23: -0.5},
        sx={0: 0.45, 10: 0.20, 23: -0.45, 46: -0.40, 62: 0.10}, sy={0: -0.62, 23: -0.72, 62: -0.60}, sz={0: 0.62, 23: 0.55, 62: 0.7})


def stick_up():
    """Curling for the bench: the stick goes up in one hand, arm nearly straight and off the shoulder, while the free
    fist works low at his side; he rocks from edge to edge and looks for his bench, then lets the stick down."""
    return ends('celly_stick', 84,
        hx={0: 0.0, 8: 0.10, 20: -0.16, 34: 0.10, 48: -0.10, 62: 0.04}, hy={0: 2.92, 8: 2.60, 18: 3.06, 26: 2.94, 34: 3.04, 43: 2.90, 52: 3.02, 64: 2.92},
        hp={0: 0.15, 8: 0.34, 18: -0.06, 34: 0.02, 50: -0.04, 64: 0.10}, hyaw={0: 0.0, 8: 0.12, 22: -0.22, 38: 0.06, 54: -0.14}, hr={0: 0.0, 8: 0.04, 22: -0.12, 36: 0.06, 50: -0.08},
        lean={0: 0.34, 8: 0.58, 18: -0.10, 25: 0.10, 32: -0.10, 40: 0.10, 50: -0.08, 66: 0.14}, twist={0: 0.0, 8: 0.28, 18: -0.30, 26: 0.0, 33: -0.22, 42: 0.04, 54: -0.16},
        side={0: 0.0, 8: -0.08, 20: 0.14, 34: 0.04, 48: 0.12}, lookP={0: 0.12, 8: 0.32, 19: -0.26, 34: -0.12, 50: -0.20, 66: 0.0}, lookY={0: 0.0, 18: -0.10, 34: -0.46, 50: -0.60, 64: -0.2}, lookR={0: 0.0, 24: 0.08, 48: -0.06, 64: 0.0},
        fRz={0: 0.12, 10: 0.0, 24: 0.50, 40: 0.06, 54: 0.46, 70: 0.16}, fRx={0: -0.42, 24: -0.36, 40: -0.46},
        fLz={0: 0.1, 10: 0.30, 24: -0.46, 40: 0.30, 54: -0.36, 70: 0.06}, fLx={0: 0.42, 24: 0.56, 40: 0.40, 54: 0.54}, fLy={0: 0.0, 18: 0.02, 25: 0.12, 33: 0.0}, fLp={0: 0.0, 25: 0.2, 33: 0.0},
        Lx={0: -0.10, 8: 0.30, 16: 0.40, 21: 0.36, 27: 0.34, 31: 0.38, 38: 0.34, 43: 0.40, 56: 0.60}, Ly={0: -0.55, 8: -0.80, 16: -0.34, 21: -0.22, 27: -0.64, 31: -0.34, 38: -0.66, 43: -0.60, 56: -0.50},
        Lz={0: 0.62, 8: -0.14, 16: 0.56, 21: 0.56, 27: -0.06, 31: 0.50, 38: -0.12, 43: 0.0, 56: 0.16}, Lt={0: 0.0, 8: 0.3, 18: 1.2, 27: 0.5, 32: 1.1, 40: 0.4}, Lpy={0: -0.5, 8: 0.1, 18: -0.8, 27: 0.0, 32: -0.7, 40: 0.0, 56: -0.7}, Lpz={0: -0.6, 8: -1.0},
        Rx={0: 0.12, 8: 0.20, 14: 0.44, 20: 0.46, 34: 0.38, 48: 0.48, 60: 0.40}, Ry={0: -0.72, 8: -0.76, 14: -0.10, 20: 0.60, 34: 0.68, 48: 0.58, 60: -0.14},
        Rz={0: 0.40, 8: 0.46, 14: 0.66, 20: 0.50, 34: 0.36, 48: 0.50, 60: 0.64}, Rpx={0: 0.9}, Rpy={0: -0.1, 14: -0.9, 60: -0.7}, Rpz={0: -0.8, 14: -0.2, 60: -0.6},
        sx={0: 0.45, 10: 0.20, 20: -0.10, 34: 0.14, 48: -0.12, 62: 0.15}, sy={0: -0.62, 8: -0.40, 14: 0.35, 21: 0.80, 48: 0.82, 58: 0.45, 66: -0.30}, sz={0: 0.62, 8: 0.85, 14: 0.95, 21: 0.62, 48: 0.60, 58: 0.90, 66: 0.9})


def calm():
    """Job done: he straightens, knocks a small fist at chest height, nods, points out the man who set him up, and
    lets the arm fall."""
    return ends('celly_calm', 72,
        hx={0: 0.0, 14: -0.08, 32: 0.06, 50: -0.04}, hy={0: 2.92, 8: 2.86, 18: 3.00, 32: 2.94, 48: 3.0}, hp={0: 0.15, 10: 0.18, 24: 0.04, 50: 0.08},
        hyaw={0: 0.0, 14: 0.08, 34: 0.18, 54: 0.0}, hr={0: 0.0, 16: -0.05, 36: 0.05}, lean={0: 0.34, 10: 0.36, 18: 0.06, 24: 0.14, 40: 0.02, 56: 0.12}, twist={0: 0.0, 10: 0.10, 16: -0.10, 32: 0.18, 50: 0.06}, side={0: 0.0, 16: 0.06, 36: -0.04},
        lookP={0: 0.12, 10: 0.22, 17: -0.06, 22: 0.20, 27: -0.06, 32: 0.06, 46: -0.08}, lookY={0: 0.0, 22: 0.06, 32: 0.52, 48: 0.46, 60: 0.1}, lookR={0: 0.0, 20: 0.06, 40: -0.06, 56: 0.0},
        fRz={0: 0.12, 24: 0.36, 50: 0.22}, fLz={0: 0.1, 24: -0.22, 50: 0.0},
        Lx={0: -0.10, 8: 0.26, 13: 0.22, 17: 0.26, 22: 0.28, 31: 0.46, 45: 0.50, 56: 0.44}, Ly={0: -0.55, 8: -0.50, 13: -0.20, 17: -0.44, 22: -0.48, 31: 0.02, 45: -0.04, 56: -0.60},
        Lz={0: 0.62, 8: 0.40, 13: 0.56, 17: 0.34, 22: 0.38, 31: 0.82, 45: 0.78, 56: 0.42}, Lt={0: 0.0, 13: 1.2, 22: 0.8, 31: -0.2, 45: -0.2, 60: 0.2}, Lpy={0: -0.5, 13: -0.9}, Lpz={0: -0.6, 13: -0.4})


GLASS_HIT = 35   # the frame his chest meets the glass (goalGlide.ts has him there then)


def glass_jump():
    """Two hard strides at the boards, down, up off both feet into the glass with his arms over the top of it, and
    back down on his skates, banging it once more with a fist."""
    return ends('celly_glass', 100,
        hx={0: 0.0, 5: 0.14, 12: -0.16, 20: 0.06, 30: 0.0},
        hy={0: 2.80, 5: 2.64, 12: 2.66, 19: 2.72, 25: 2.36, 30: 3.05, 35: 4.15, 40: 4.30, 46: 3.90, 53: 2.94, 57: 2.46, 64: 2.82, 72: 2.96},
        hz={0: 0.0, 25: -0.20, 35: 0.12, 46: 0.10, 57: -0.28, 70: -0.1}, hp={0: 0.24, 5: 0.34, 19: 0.32, 25: 0.46, 33: 0.04, 40: -0.08, 50: 0.06, 57: 0.40, 68: 0.10},
        hyaw={0: 0.0, 5: 0.10, 12: -0.10, 22: 0.0, 35: 0.24, 46: 0.20, 60: 0.0}, hr={0: 0.0, 5: -0.06, 12: 0.06, 20: 0.0, 38: -0.08, 56: 0.0},
        lean={0: 0.50, 12: 0.52, 25: 0.70, 32: 0.06, 36: -0.06, 41: 0.16, 50: 0.10, 57: 0.46, 66: 0.02, 76: 0.10}, twist={0: 0.0, 5: 0.16, 12: -0.18, 24: 0.0, 36: -0.24, 46: -0.12, 60: 0.06},
        side={0: 0.0, 36: 0.10, 57: 0.0}, lookP={0: 0.10, 25: 0.0, 35: -0.30, 48: -0.26, 57: 0.0, 66: -0.24, 84: -0.1}, lookY={0: 0.0, 36: 0.14, 50: -0.10, 70: 0.26, 86: 0.4}, lookR={0: 0.0, 38: 0.10, 60: 0.0},
        fRx={0: -0.42, 5: -0.95, 9: -0.60, 14: -0.34, 24: -0.46}, fRz={0: 0.12, 5: -0.66, 9: -0.40, 14: 0.34, 20: 0.10, 25: 0.02, 35: -0.50, 42: -0.56, 52: 0.0, 57: 0.12},
        fRy={0: 0.0, 4: 0.0, 8: 0.36, 13: 0.02, 26: 0.0, 29: 0.06, 35: 1.00, 41: 1.14, 47: 0.74, 53: 0.0}, fRp={0: 0.0, 6: 0.5, 12: 0.0, 27: 0.1, 33: 0.9, 42: 0.7, 51: 0.1, 53: 0.0}, fRyaw={0: -0.1, 5: -0.6, 13: -0.1},
        fLx={0: 0.42, 8: 0.36, 12: 0.95, 17: 0.60, 22: 0.44}, fLz={0: 0.1, 6: 0.30, 12: -0.66, 17: -0.36, 22: 0.06, 25: 0.06, 35: -0.80, 42: -0.90, 52: 0.10, 57: 0.16},
        fLy={0: 0.0, 3: 0.20, 6: 0.02, 11: 0.0, 16: 0.34, 22: 0.0, 26: 0.0, 29: 0.08, 35: 1.26, 41: 1.46, 47: 0.80, 53: 0.0}, fLp={0: 0.0, 13: 0.5, 21: 0.0, 27: 0.1, 33: 1.1, 42: 1.0, 51: 0.1, 53: 0.0}, fLyaw={0: 0.1, 12: 0.6, 20: 0.1},
        Lx={0: 0.10, 6: 0.36, 13: 0.10, 20: 0.36, 26: 0.40, 33: 0.40, 42: 0.44, 50: 0.46, 58: 0.40, 64: 0.40, 69: 0.36, 74: 0.40, 84: 0.44}, Ly={0: -0.60, 6: -0.60, 13: -0.50, 20: -0.70, 26: -0.80, 33: 0.50, 42: 0.60, 50: 0.36, 58: -0.10, 64: 0.28, 69: 0.06, 74: 0.22, 84: -0.40},
        Lz={0: 0.50, 6: -0.20, 13: 0.60, 20: 0.0, 26: -0.30, 33: 0.56, 42: 0.44, 50: 0.60, 58: 0.60, 64: 0.66, 69: 0.50, 74: 0.70, 84: 0.50}, Lpy={0: -0.5, 26: 0.0, 33: -0.8}, Lpz={0: -0.6, 33: -0.2, 84: -0.6}, Lf={0: 0.0, 33: -0.2, 50: -0.1, 62: 0.0}, Lt={0: 0.2, 33: -0.5, 50: -0.3, 62: 0.9, 84: 0.3},
        Rx={0: 0.20, 6: 0.20, 13: 0.40, 26: 0.44, 34: 0.46, 42: 0.50, 52: 0.50, 62: 0.40}, Ry={0: -0.70, 26: -0.74, 34: 0.36, 42: 0.46, 52: 0.06, 62: -0.60}, Rz={0: 0.42, 6: 0.56, 13: 0.0, 20: 0.30, 26: 0.04, 34: 0.56, 42: 0.50, 52: 0.56, 62: 0.40}, Rpy={0: -0.1, 34: -0.8, 60: -0.2}, Rpz={0: -0.8, 34: -0.2, 60: -0.8},
        sx={0: 0.45, 26: 0.0, 34: -0.75, 46: -0.80, 60: 0.0}, sy={0: -0.5, 26: -0.4, 34: 0.35, 46: 0.30, 60: -0.50}, sz={0: 0.75, 26: 0.9, 34: 0.15, 46: 0.15, 60: 0.8})


# ── the men round him ───────────────────────────────────────────────────────
# Upright, knees soft, a stick in one hand and the other arm open. The renderer (goalMates.ts) brings them in, puts the
# free glove on his shoulders or his helmet and turns their eyes on him.

def mate_open():
    """Gliding in: he comes up out of his stride, the free arm opens wide and then in, the stick held off to the side."""
    return Take('mate_open', 60, **{**REST,
        'hy': {0: 2.84, 10: 3.10, 24: 3.04, 40: 3.12, 60: 3.08}, 'hx': {0: 0.0, 16: -0.12, 36: 0.08, 60: 0.0}, 'hp': {0: 0.20, 12: 0.02, 60: 0.05}, 'hr': {0: 0.0, 18: -0.07, 40: 0.05, 60: 0.0}, 'hyaw': {0: 0.0, 20: -0.10, 44: 0.06, 60: 0.0},
        'lean': {0: 0.40, 12: 0.02, 30: 0.06, 46: 0.0, 60: 0.10}, 'twist': {0: 0.0, 16: -0.16, 38: 0.08, 60: 0.0}, 'side': {0: 0.0, 18: 0.10, 42: -0.04, 60: 0.0}, 'lookP': {0: 0.05, 14: -0.10, 60: 0.0}, 'lookR': {0: 0.0, 24: -0.07, 48: 0.05, 60: 0.0},
        'fRz': {0: 0.12, 18: 0.42, 44: 0.30, 60: 0.30}, 'fLz': {0: 0.1, 18: -0.50, 34: -0.34, 60: -0.10}, 'fLx': {0: 0.42, 18: 0.62, 60: 0.44}, 'fLy': {0: 0.0, 8: 0.06, 20: 0.20, 34: 0.04, 42: 0.0}, 'fLp': {0: 0.0, 20: 0.35, 40: 0.0},
        'Lx': {0: 0.30, 10: 0.70, 22: 0.84, 40: 0.80, 60: 0.64}, 'Ly': {0: -0.60, 10: -0.10, 22: 0.10, 40: -0.02, 60: 0.06}, 'Lz': {0: 0.50, 10: 0.36, 22: 0.24, 40: 0.36, 60: 0.56}, 'Lt': {0: 0.2, 16: 0.7, 60: 0.4}, 'Lpy': -1.0, 'Lpz': -0.5,
        'Rx': {0: 0.16, 12: 0.46, 34: 0.50, 60: 0.32}, 'Ry': {0: -0.72, 12: -0.60, 34: -0.56, 60: -0.69}, 'Rz': {0: 0.42, 12: 0.36, 60: 0.40},
        'sx': {0: 0.42, 14: 0.15, 60: 0.22}, 'sy': {0: -0.62, 14: -0.55, 60: -0.60}, 'sz': {0: 0.65, 14: 0.80, 60: 0.75}})


def mate_hug():
    """Beside him, an arm round his shoulders, rocking with him."""
    return Take('mate_hug', 60, **{**REST, **waves(60, hx=(0.0, 0.07), hy=(3.10, 0.05, 2), hp=(0.04, 0.04, 1, 0.8), hr=(0.0, 0.05, 1, 0.4), hyaw=(0.0, 0.06, 1, 1.2), lean=(0.10, 0.07, 1, 0.5), twist=(0.06, 0.08, 1, 1.5), side=(0.10, 0.05, 1, 0.9),
        lookP=(0.02, 0.09, 2, 0.4), lookR=(0.04, 0.06, 1, 1.0), fRz=(0.26, 0.06, 1), fLz=(-0.06, 0.07, 1, 1.0), Lx=(0.60, 0.04, 1), Ly=(0.06, 0.04, 2), Lz=(0.60, 0.04, 1, 1.0), Rx=(0.30, 0.04, 1, 0.6), Ry=(-0.70, 0.03, 1), Rz=(0.40, 0.04, 1, 1.2), sx=(0.22, 0.06, 1), sy=(-0.60, 0.02, 1, 1.0), sz=(0.75, 0.0)),
        'Lpy': -0.8, 'Lpz': -0.4, 'Lt': 0.3})


def mate_cheer():
    """A step off the group: gliding with it, a fist shaken by his shoulder, bobbing."""
    return Take('mate_cheer', 48, **{**REST, **waves(48, hx=(0.0, 0.09), hy=(3.10, 0.06, 2), hp=(0.03, 0.05, 1, 0.6), hr=(0.0, 0.06, 1, 0.5), hyaw=(-0.04, 0.10, 1, 1.0), lean=(0.04, 0.10, 2, 0.6), twist=(0.0, 0.14, 1, 1.3), side=(0.04, 0.07, 1, 0.8),
        lookP=(-0.06, 0.08, 2), lookR=(0.0, 0.06, 1, 1.0), fRz=(0.24, 0.12, 1), fLz=(-0.02, 0.12, 1, 3.1), Lx=(0.46, 0.05, 2), Ly=(0.02, 0.16, 2, 0.4), Lz=(0.56, 0.08, 2, 1.0), Lt=(1.1, 0.1, 2), Rx=(0.30, 0.04, 1, 0.6), Ry=(-0.70, 0.03, 1), Rz=(0.40, 0.04, 1, 1.2), sx=(0.22, 0.06, 1), sy=(-0.60, 0.02, 1, 1.0), sz=(0.75, 0.0)),
        'Lpy': -0.9, 'Lpz': -0.2})


def huddle():
    """The scorer with his team-mates on him: still gliding, rocked by them, the free arm round the nearest."""
    return Take('celly_huddle', 60, **{**REST, **waves(60, hx=(0.0, 0.08, 1, 2.0), hy=(3.06, 0.05, 2, 1.0), hp=(0.06, 0.05, 1, 2.0), hr=(0.0, 0.05, 1, 2.4), hyaw=(0.0, 0.10, 1, 2.8), lean=(0.12, 0.08, 1, 2.2), twist=(0.0, 0.12, 1, 3.0), side=(0.0, 0.07, 1, 2.6),
        lookP=(0.02, 0.10, 2, 1.0), lookR=(0.0, 0.06, 1, 2.0), fRz=(0.20, 0.07, 1, 1.0), fLz=(0.0, 0.08, 1, 2.6), Lx=(0.62, 0.05, 1, 1.0), Ly=(-0.14, 0.05, 2), Lz=(0.50, 0.05, 1), Rx=(0.30, 0.05, 1), Ry=(-0.68, 0.03, 1), Rz=(0.40, 0.05, 1, 1.0), sx=(0.20, 0.08, 1), sy=(-0.60, 0.02, 1), sz=(0.75, 0.0)),
        'Lpy': -0.8, 'Lpz': -0.5, 'Lt': 0.4})


ALL = [one_knee, one_knee_low, glide_pump, arms_wide, stick_up, calm, glass_jump, huddle, mate_open, mate_hug, mate_cheer]


def author(arm, put, wanted, report=None):
    """put(name, keys): clips.author_fks. wanted(name): whether this import bakes it."""
    for make in ALL:
        t = make()
        if not wanted(t.name):
            continue
        put(t.name, t.solve())
        if report is not None:
            report[t.name] = t.report
