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
        self.c = {k: curve(ch[k] if isinstance(ch.get(k), dict) else {0: ch.get(k, v)}) for k, v in self.DEF.items()}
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
            self.smooth = [sum(w * t[clamp(f + k - 6, 0, n - 1)] for k, w in enumerate(g)) / sum(g) for f in range(n)]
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


ALL = [one_knee, glide_pump]


def author(arm, put, wanted, report=None):
    """put(name, keys): clips.author_fks. wanted(name): whether this import bakes it."""
    for make in ALL:
        t = make()
        if not wanted(t.name):
            continue
        put(t.name, t.solve())
        if report is not None:
            report[t.name] = t.report
