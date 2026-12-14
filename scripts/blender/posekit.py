"""
Pose authoring in the RENDERER's own semantics (the same numbers athlete.ts
apply() uses), turned into Blender keyframes.

A pose is a dict; every key is optional (defaults = ready hockey stance):
  hip      (x, y, z) offset of the hips from their auto height; 'y' None = auto
           (auto = the lowest skate blade touches the ice, like legDrop())
  hipRot   (pitch, yaw, roll) of the whole upper+lower body about the hips
  lean, yaw, roll     torso pitch / twist / side bend (spine 80%, chest 20% …)
  look     (pitch, yaw) extra head aim (neck/head counter-rotate the lean by default)
  L, R     legs: dict(flex, abduct, knee, ankle, splay, turn)  (turn = thigh yaw)
  shrugL/R clavicle raise (rad)
  stick    dict(blade=(x, y, z) blade middle, top=(x, y, z) top-hand palm (default: off the right hip),
                yaw=blade heading (rad, 0 = +X; None = straight out from the top hand),
                gap=feet between the palms (or lowGrip, the old 0..1 share))
           The stick is rigid (see grounded_shaft): on the ice the blade is honoured and the
           hands follow; in the air the top hand is honoured and the stick points at the blade.
           or dict(hand='R'|'L', dir=(x, y, z)) = stick held in one hand
  handL/R  'stick' (grip the stick) or (x, y, z) free hand target (root space)
Arms are solved with the renderer's own two-bone IK (pose.ts solveTwoBone + aimBone).
Every skater is authored as a LEFT shot: right hand on the knob, left hand down
the shaft, blade on his left (+X). The game mirrors the pose for right shots.
"""

import math
from mathutils import Vector, Quaternion, Matrix

import rig
from rig import RIG, BONE_NAMES, PARENT, rest_offsets, q_three, q_from_to

UP = Vector((0, 1, 0))
DOWN = Vector((0, -1, 0))


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def leg(flex=0.52, abduct=0.13, knee=0.85, ankle=None, splay=0.0, turn=0.0):
    return dict(flex=flex, abduct=abduct, knee=knee, ankle=(knee - flex) if ankle is None else ankle, splay=splay, turn=turn)


# film study S1 / P1: 35-45° forward lean with the puck (was 0.49 rad ≈ 28°: the bottom hand couldn't reach its grip)
READY = dict(lean=0.66, yaw=0.0, roll=0.0, L=leg(), R=leg())
# A skater with both hands on a stick whose blade is on the ice sits deeper than
# READY: at READY's hip height the low hand cannot reach a 5 ft stick without a
# locked arm (measured, owner proportions). Used where a key leaves the legs alone.
HOLD_LEG = dict(flex=0.72, abduct=0.13, knee=1.18)


def solve_two_bone(root, target, a, b, pole):
    d = target - root
    dist = d.length
    dirv = d / dist if dist > 1e-6 else Vector((0, -1, 0))
    dist = clamp(dist, abs(a - b) + 1e-4, a + b - 1e-4)
    hand = root + dirv * dist
    cosA = clamp((a * a + dist * dist - b * b) / (2 * a * dist), -1, 1)
    along = a * cosA
    h = a * math.sqrt(max(0, 1 - cosA * cosA))
    pv = pole - root
    perp = pv - dirv * pv.dot(dirv)
    if perp.length < 1e-6:
        perp = Vector((-dirv.z, 0, dirv.x)) if abs(dirv.y) < 0.9 else Vector((1, 0, 0))
    perp.normalize()
    elbow = root + dirv * along + perp * h
    return elbow, hand


# Owner grips (import_owner_assets.py measures them from the owner's own idle):
# per hand, the shaft direction in the hand bone's frame ('axis') and the palm
# point where the shaft passes ('palm'), renderer space. None = wrist on the shaft.
GRIP = {'L': None, 'R': None}

# ── the stick is ONE rigid piece ───────────────────────────────────────────
# A stick is a shaft and a blade in one plane, meeting at the heel at a fixed
# lie. With the blade flat on the ice the shaft can only rise straight back
# from the toe at that lie, rocked a little toward the forehand face (closed,
# hands ahead of the puck) or away from it (open). The hands go where that puts
# the shaft and the body moves to reach them. Keys that asked for anything else
# (a blade heading across the shaft's ground line) used to be drawn anyway: a
# blade lying open on the ice in the hands of a man holding a pole.
LIE = (math.radians(126.0), math.radians(148.0))     # blade-to-shaft angle, inside what stickMesh.ts draws level (124-150)
TILT = (math.radians(-12.0), math.radians(28.0))     # face rock: open (-) .. closed (+)
DRAWN_LIE = (math.radians(124.0), math.radians(150.0))
GROUND_Y = 0.15      # authored blade below this = on the ice
ICE = 0.02
KNOB = 0.25          # the top palm sits this far below the butt end
GAP_MIN = 1.25       # hands never closer than this along the shaft
LEAN_MAX = 0.84      # how far the solver may bend him to reach (athlete.ts TORSO.maxLean)
# A hold reads right when the top arm is bent about square with its elbow out
# (the runtime carry and the owner's own slap contact both sit at 83-88) and the
# low arm is long but not locked. Outside these the solver pays, and turns him.
ELBOW_MIN = {'R': math.radians(80.0), 'L': math.radians(72.0)}
ELBOW_MAX = {'R': math.radians(135.0), 'L': math.radians(158.0)}


def hand_gap(s):
    """Feet between the palms along the shaft: `gap`, or from the old `lowGrip` share."""
    if s.get('gap') is not None:
        return s['gap']
    return max(GAP_MIN, (RIG['stickLen'] - 0.3) * (1.0 - s['lowGrip']) - 0.6)


def face_normal(b):
    """Forehand face of a left shot's blade heading `b` (toe to his left, +X: the face looks up ice, +Z)."""
    return Vector((-b.z, 0.0, b.x))


def grounded_shaft(heel, b, T):
    """Blade flat on the ice at `heel`, heading `b`: the shaft direction (heel to
    knob) nearest the wanted top-hand point T that a rigid stick allows."""
    d = T - heel
    n = face_normal(b)
    tau = clamp(math.atan2(d.dot(n), max(d.y, 1e-4)), TILT[0], TILT[1])
    u = UP * math.cos(tau) + n * math.sin(tau)
    lam = clamp(math.atan2(d.dot(u), d.dot(b)), LIE[0], LIE[1])
    return (b * math.cos(lam) + u * math.sin(lam)).normalized(), lam, tau


def _stick_axes(shaft, bdir):
    y = shaft.normalized()
    x = bdir - y * bdir.dot(y)
    if x.length < 1e-4:
        x = Vector((1, 0, 0)) - y * y.x
    x.normalize()
    return x, y, x.cross(y)


def stick_frame(shaft, bdir):
    """`stick` bone: +Y up the shaft, +X the blade's side of it. The game draws
    its own stick on this bone alone (stickMesh.ts), blade in the X-Y plane."""
    x, y, z = _stick_axes(shaft, bdir)
    return Matrix((x, y, z)).transposed().to_quaternion()


def blade_dir(shaft, bdir):
    """Where the game draws the blade for this stick frame (stickMesh.ts levelBladeLocal):
    level inside the stick's plane when the lie allows it, else the nearest lie."""
    x, y, _ = _stick_axes(shaft, bdir)
    bx, by = y.y, -x.y
    l = math.hypot(bx, by)
    if l < 1e-6 or y.y <= 0.05:
        ang = math.radians(135.0)
    else:
        ang = clamp(math.acos(clamp(by / l, -1.0, 1.0)), DRAWN_LIE[0], DRAWN_LIE[1])
    return (x * math.sin(ang) + y * math.cos(ang)).normalized()


def blade_frame(shaft, bdir):
    """`stick_blade` bone: the blade as the game draws it (+X heel to toe, +Z the
    stick plane's normal), so a body mesh's own blade shows the same stick in Blender."""
    x = blade_dir(shaft, bdir)
    z = _stick_axes(shaft, bdir)[2]
    return Matrix((x, z.cross(x), z)).transposed().to_quaternion()


def arm_frames(sh, elbow, hand, pole):
    """World frames of the upper arm and forearm as a HINGE: each bone's -Y runs
    along it, the elbow bends about the shared local X, and the forearm swings
    toward local +Z (the elbow crease faces +Z at rest). No shortest-arc twist:
    the elbow always bends in its own plane."""
    u = (elbow - sh).normalized()
    f = (hand - elbow).normalized()
    # the forearm's swing off the upper arm, plus a small steady share of the
    # pole's side: a nearly straight arm never flips its twist between keys
    pv = pole - sh
    z0 = -(pv - u * pv.dot(u))
    if z0.length < 1e-6:
        z0 = Vector((0, 0, 1)) - u * u.z
    z = (f - u * f.dot(u)) + z0.normalized() * 0.08
    if z.length < 1e-6:
        z = z0
    z.normalize()
    y = -u
    x = y.cross(z).normalized()
    Wu = Matrix((x, y, z)).transposed().to_quaternion()
    y2 = -f
    z2 = x.cross(y2).normalized()
    Wf = Matrix((x, y2, z2)).transposed().to_quaternion()
    return Wu, Wf


class Fk:
    """Forward kinematics over the renderer skeleton (root space, root at origin)."""

    def __init__(self, goalie):
        self.goalie = goalie
        self.off = {n: Vector(o) for n, o in rest_offsets(goalie).items()}
        self.local = {n: Quaternion() for n in BONE_NAMES}
        self.pos_local = {n: Vector(self.off[n]) for n in BONE_NAMES}
        self.wrot = {}
        self.wpos = {}
        self.report = {}

    def solve(self):
        for n in BONE_NAMES:
            p = PARENT[n]
            if p is None:
                self.wrot[n] = self.local[n].copy()
                self.wpos[n] = self.pos_local[n].copy()
            else:
                self.wrot[n] = self.wrot[p] @ self.local[n]
                self.wpos[n] = self.wpos[p] + self.wrot[p] @ self.pos_local[n]

    def aim(self, name, dir_root):
        """Point bone −Y along a root-space direction (athlete.ts aimBone)."""
        self.solve()
        parent = self.wrot[PARENT[name]]
        desired = q_from_to(DOWN, dir_root)
        self.local[name] = parent.inverted() @ desired

    def aim_arm(self, L, sh, elbow, hand, pole):
        self.solve()
        Wu, Wf = arm_frames(sh, elbow, hand, pole)
        self.local['upperarm_' + L] = self.wrot['shoulder_' + L].inverted() @ Wu
        self.local['forearm_' + L] = Wu.inverted() @ Wf
        self.local['hand_' + L] = Quaternion()
        self.solve()


def blade_points(fk, foot):
    """World (root-space) points on the steel runner under a foot bone."""
    r = fk.wrot[foot]
    p = fk.wpos[foot]
    return [p + r @ Vector((0, -RIG['skate'] + 0.035, z)) for z in (-0.34, 0.16, 0.68)]


def pose_torso(fk, P, d=(0.0, 0.0, 0.0)):
    """Spine, chest, neck and head from the pose's lean / yaw / roll (+ the solver's reach deltas)."""
    lean = P.get('lean', READY['lean']) + d[0]
    yaw = P.get('yaw', 0.0) + d[1]
    roll = P.get('roll', 0.0) + d[2]
    look = P.get('look', (0.0, 0.0))
    fk.local['spine'] = q_three(lean * 0.8, yaw * 0.6, -roll)
    fk.local['chest'] = q_three(lean * 0.2, yaw * 0.4, 0)
    fk.local['neck'] = q_three(-lean * 0.45 + look[0] * 0.5, -yaw * 0.4 + look[1] * 0.5, 0)
    fk.local['head'] = q_three(-lean * 0.35 + look[0] * 0.5, -yaw * 0.3 + look[1] * 0.5, 0)


def build(pose, goalie=False):
    """Pose dict → Fk with every bone's local rotation (+ hips / stick positions) solved."""
    P = dict(READY)
    P.update(pose)
    st = P.get('stick', 'carry')
    if not goalie and (st == 'carry' or (isinstance(st, dict) and 'blade' in st)):
        for L in ('L', 'R'):
            if P[L] == READY[L]:
                P[L] = leg(**HOLD_LEG)
    fk = Fk(goalie)
    hr = P.get('hipRot', (0.0, 0.0, 0.0))
    fk.local['hips'] = q_three(hr[0], hr[1], hr[2], 'YXZ')
    pose_torso(fk, P)
    fk.local['shoulder_L'] = q_three(0, 0, P.get('shrugL', 0.0))
    fk.local['shoulder_R'] = q_three(0, 0, -P.get('shrugR', 0.0))
    for L, side in (('L', 1), ('R', -1)):
        lg = P.get(L, leg())
        fk.local['thigh_' + L] = q_three(-lg['flex'], side * lg.get('turn', 0.0), side * lg['abduct'], 'ZXY')
        fk.local['shin_' + L] = q_three(lg['knee'], -side * lg.get('splay', 0.0), 0, 'YXZ')
        fk.local['foot_' + L] = q_three(-lg['ankle'], 0, 0)

    # hips height: auto so the lowest blade point sits on the ice
    hip = P.get('hip', (0.0, None, 0.0))
    fk.pos_local['hips'] = Vector((hip[0], rig.H, hip[2]))
    fk.solve()
    if hip[1] is None:
        low = min(pt.y for f in ('foot_L', 'foot_R') for pt in blade_points(fk, f))
        fk.pos_local['hips'].y = rig.H - low
    else:
        fk.pos_local['hips'].y = hip[1]
    fk.solve()
    return solve_stick_arms(fk, P, adapt=not goalie)


def default_top(fk):
    """Where the top of the stick rides when a key does not say. With a measured glove
    (GRIP) the shaft lies in the glove's hollow, a palm's length past the wrist, and
    both hands are overhand: the knob sits below the right hip, outside it and half a
    foot ahead, where the top wrist can come over the shaft without folding the elbow
    shut (searched on the owner profile: elbow 96, wrist bend 0.8 of 0.95). With
    no glove data the wrist itself is on the shaft, and the spot is just outside the
    right hip, a little above it: further in or ahead folds the top arm under the
    shoulder and leaves the low hand short of the shaft (measured on both profiles)."""
    if GRIP.get('R'):
        return Vector((fk.wpos['upperarm_R'].x * 1.3, fk.pos_local['hips'].y - 0.2, fk.wpos['hips'].z + 0.5))
    return Vector((fk.wpos['upperarm_R'].x * 1.1, fk.pos_local['hips'].y + 0.25, fk.wpos['hips'].z + 0.1))


def _angle(a, b, c):
    u, v = a - b, c - b
    if u.length < 1e-6 or v.length < 1e-6:
        return math.pi
    return math.acos(clamp(u.normalized().dot(v.normalized()), -1.0, 1.0))


# A wrist, not a ball joint: how far the hand may swing off the forearm's line, and how
# far it may turn about it (the forearm's own turn, drawn at the wrist), radians.
WRIST_BEND = 0.95
WRIST_TWIST = 1.5
# The turn is the forearm's (radius over ulna), not the wrist's. The skeleton has one
# forearm bone, so the turn is split: this share rolls the forearm bone, the rest stays
# at the wrist. All of it at the wrist wrung the glove cuff like a rag (116 deg across
# half a foot of skin); halved, neither the cuff nor the elbow shows it.
FOREARM_SHARE = 0.5
# The elbow is free to swing round the shoulder-wrist line (the upper arm turning in
# its socket). The key's pole says where it would like to be; the solver may move it
# this far (radians) when that saves the forearm a turn it cannot make.
SWIVEL = 0.9
# Where each palm sits round the shaft, in the STICK's frame (+X the shaft's top edge,
# the blade's side of it; +Z the forehand face): a grip belongs to the stick, it does
# not spin round it as the stick moves. Both hands are overhand, as a player holds one
# (Pexels 6848071, frames 56-60): wrist over the top edge, back of the glove forward,
# fingers down the forehand face and hooked under, thumb behind. The angle is how far
# the palm's middle sits from the top edge toward the forehand face. The arm may give
# a little either way (PALM_FACE_W); it may not choose another hold.
PALM_ROUND = {'L': math.radians(150.0), 'R': math.radians(25.0)}
PALM_FACE = {L: Vector((-math.cos(a), 0.0, -math.sin(a))) for L, a in PALM_ROUND.items()}
PALM_FACE_W = 0.5
PALM_GIVE = math.radians(50.0)


def _wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


def _grip_arm(fk, L, sh, pole, grip, shaft_w, gr):
    """One arm onto the shaft. The glove closes round the shaft along its grip line
    (GRIP: a point and a direction in the hand's frame), which leaves one freedom: how
    far round the shaft the hand sits. Every choice puts the wrist somewhere on a circle
    about the shaft; take the one the arm reaches with the least wrist bend. If even that
    asks more than a wrist gives, the wrist is limited and the palm stays on the grip
    point (the glove then sits a little across the shaft; _hold reports any miss)."""
    a = gr['axis'].normalized()
    palm = gr['palm']
    R0 = a.rotation_difference(shaft_w)
    ua, fa = RIG['upperArm'], RIG['forearm']
    # the palm's own normal in the hand frame (at rest the palms face the thighs)
    nh = Vector((-1.0 if L == 'L' else 1.0, 0.0, 0.0))
    nh = (nh - a * nh.dot(a)).normalized()
    want = PALM_FACE.get(L)
    if want is not None:
        want = fk.local['stick'] @ want
        want = want - shaft_w * want.dot(shaft_w)
        want = want.normalized() if want.length > 1e-3 else None

    side = 1.0 if L == 'L' else -1.0
    chest = fk.wpos['chest']

    def swung(W, psi):
        ax = W - sh
        return pole if abs(psi) < 1e-6 or ax.length < 1e-6 else sh + Quaternion(ax.normalized(), psi) @ (pole - sh)

    def at(phi, psi):
        Rh = Quaternion(shaft_w, phi) @ R0
        W = grip - Rh @ palm
        pl = swung(W, psi)
        elbow, hand = solve_two_bone(sh, W, ua, fa, pl)
        Wf = arm_frames(sh, elbow, hand, pl)[1]
        swing, twist = (Wf.inverted() @ Rh).to_swing_twist('Y')
        bend, twist = abs(_wrap(swing.angle)), _wrap(twist)
        e = _angle(sh, elbow, hand)
        # an elbow may come in to the ribs, not through them
        inside = max(0.0, 0.55 - Vector((elbow.x - chest.x, 0.0, elbow.z - chest.z)).length) if elbow.y < sh.y else 0.0
        c = ((hand - W).length * 8 + bend + abs(twist) * 0.35 + abs(psi) * 0.12 + inside * 4
             + max(0.0, bend - WRIST_BEND) * 3 + max(0.0, abs(twist) - WRIST_TWIST) * 3
             + max(0.0, ELBOW_MIN[L] - e) * 0.8 + max(0.0, e - ELBOW_MAX[L]) * 0.4)
        if want is not None:
            c += (Rh @ nh).angle(want) * PALM_FACE_W
        return c, elbow, hand, swing, twist, pl

    # With a hold to keep, the hand may sit only PALM_GIVE either side of it: a wrist
    # at its limit then leaves the glove a little across the shaft (reported as a miss)
    # instead of flipping to an underhand hold for a frame.
    n, m = 24, 4
    if want is not None:
        n0 = R0 @ nh
        phi0, span = math.atan2(shaft_w.dot(n0.cross(want)), n0.dot(want)), PALM_GIVE
        ks = range(-6, 7)
        dphi = span / 6
    else:
        phi0, span, ks, dphi = 0.0, math.pi, range(n), 2 * math.pi / n
    dpsi = SWIVEL / m
    phi, psi, best = phi0, 0.0, None
    for j in range(-m, m + 1):
        for k in ks:
            r = at(phi0 + k * dphi, j * dpsi)
            if best is None or r[0] < best[0]:
                phi, psi, best = phi0 + k * dphi, j * dpsi, r
    for _ in range(4):
        dphi /= 3
        dpsi /= 3
        for t, u in ((phi - dphi, psi), (phi + dphi, psi), (phi, psi - dpsi), (phi, psi + dpsi)):
            if abs(u) > SWIVEL or abs(_wrap(t - phi0)) > span + 1e-6:
                continue
            r = at(t, u)
            if r[0] < best[0]:
                phi, psi, best = t, u, r
    _, elbow, hand, swing, twist, pl = best
    bend = _wrap(swing.angle)
    if abs(bend) > WRIST_BEND:
        swing = Quaternion(swing.axis, math.copysign(WRIST_BEND, bend))
    twist = clamp(twist, -WRIST_TWIST, WRIST_TWIST)
    roll = Quaternion((0.0, 1.0, 0.0), twist * FOREARM_SHARE)
    local = roll.inverted() @ swing @ Quaternion((0.0, 1.0, 0.0), twist)

    def place(elbow, hand):
        fk.aim_arm(L, sh, elbow, hand, pl)
        fk.local['forearm_' + L] = fk.local['forearm_' + L] @ roll
        fk.local['hand_' + L] = local
        fk.solve()

    place(elbow, hand)
    for _ in range(4):
        # a limited wrist left the palm off the grip: walk the wrist until it is back on
        W = grip - fk.wrot['hand_' + L] @ palm
        if (W - fk.wpos['hand_' + L]).length < 1e-3:
            break
        place(*solve_two_bone(sh, W, ua, fa, pl))


def _solve_arms(fk, P, grips, one_hand):
    """Two-bone IK (hinge frames) for both arms, onto the stick grips or their free targets."""
    for L, side in (('L', 1), ('R', -1)):
        h = P.get('hand' + L, 'stick')
        on_stick = h == 'stick' or (one_hand is not None and one_hand[0] == L)
        if h == 'stick':
            if L not in grips:
                continue
            target = grips[L]
        else:
            target = Vector(h)
        fk.solve()
        sh = fk.wpos['upperarm_' + L]
        pole = Vector(P.get('pole' + L) or (sh + Vector((side * 1.6, -1.2, -0.8))))
        gr = GRIP.get(L) if on_stick else None
        shaft_w = (fk.wrot['stick'] @ UP).normalized()
        if gr:
            _grip_arm(fk, L, sh, pole, target, shaft_w, gr)
        else:
            elbow, hand = solve_two_bone(sh, target, RIG['upperArm'], RIG['forearm'], pole)
            fk.aim_arm(L, sh, elbow, hand, pole)
        if 'wrist' + L in P:
            w = P['wrist' + L]
            fk.local['hand_' + L] = q_three(w[0], w[1], w[2])
    fk.solve()


def _hold(fk, P, grips):
    """How the solved arms actually hold: per gripping hand, palm minus its grip point, and the elbow angle."""
    out = {}
    for L in grips:
        if P.get('hand' + L, 'stick') != 'stick':
            continue
        gr = GRIP.get(L)
        palm = fk.wpos['hand_' + L] + (fk.wrot['hand_' + L] @ gr['palm'] if gr else Vector())
        mv = palm - grips[L]
        out[L] = dict(mv=mv, miss=mv.length,
                      elbow=_angle(fk.wpos['upperarm_' + L], fk.wpos['forearm_' + L], fk.wpos['hand_' + L]))
    return out


def _two_hand(fk, P, st, adapt):
    """Both hands on a rigid stick.
      blade on the ice, heading authored: the blade is honoured; the shaft takes
        the allowed direction nearest the top hand.
      blade on the ice, no heading (a carry): the top hand is honoured and the
        blade lies straight out from it, toward the authored spot.
      blade in the air: the top hand is honoured; the stick points at the blade.
    Then the torso turns and leans to reach (adapt), and only if he still cannot
    does the whole stick move to his hands (fk.report['shift'], feet)."""
    s = dict(blade=(2.6, 0.02, 2.2), top=None, yaw=None, lowGrip=0.55, gap=None)
    if isinstance(st, dict):
        s.update(st)
    fk.solve()
    T = Vector(s['top']) if s['top'] is not None else default_top(fk)
    g = RIG['stickLen'] - KNOB
    mid = Vector(s['blade'])
    grounded = mid.y < GROUND_Y
    lam = tau = None
    if s['yaw'] is None:
        b = Vector((mid.x - T.x, 0.0, mid.z - T.z))
        b = b.normalized() if b.length > 1e-3 else Vector((1.0, 0.0, 0.0))
    else:
        b = Vector((math.cos(s['yaw']), 0.0, -math.sin(s['yaw'])))
    heel = mid - b * 0.45
    if grounded:
        if s['yaw'] is None:
            dy = T.y - mid.y
            heel = Vector((T.x, mid.y, T.z)) + b * math.sqrt(max(g * g - dy * dy, 0.25))
        shaft, lam, tau = grounded_shaft(heel, b, T)
    else:
        dirv = heel - T
        dirv = dirv.normalized() if dirv.length > 1e-3 else Vector((0.0, -1.0, 0.0))
        heel = T + dirv * g
        if heel.y < ICE:
            dy = ICE - T.y
            hor = Vector((dirv.x, 0.0, dirv.z))
            if hor.length > 1e-3 and g > abs(dy):
                heel = T + hor.normalized() * math.sqrt(g * g - dy * dy)
            heel.y = ICE
        shaft = (T - heel).normalized()
    # Keep the blade edge up through horizontal. Projecting the backswing
    # direction onto the shaft normal otherwise rolls both gloves 180 degrees.
    if s.get('swing') and shaft.y < 0:
        b = -b
    S = dict(heel=heel, gap=hand_gap(s))
    two = s.get('oneHand') != 'R'

    def solve(delta):
        if adapt:
            pose_torso(fk, P, delta)
        fk.pos_local['stick'] = S['heel'].copy()
        fk.local['stick'] = stick_frame(shaft, b)
        fk.pos_local['stick_blade'] = S['heel'].copy()
        fk.local['stick_blade'] = blade_frame(shaft, b)
        grips = {'R': S['heel'] + shaft * g}
        if two:
            grips['L'] = S['heel'] + shaft * (g - S['gap'])
        _solve_arms(fk, P, grips, None)
        return _hold(fk, P, grips)

    def cost(h, delta):
        c = abs(delta[0]) * 0.15 + abs(delta[1]) * 0.05 + abs(delta[2]) * 0.08
        for L, v in h.items():
            c += v['miss'] + max(0.0, ELBOW_MIN[L] - v['elbow']) * 0.6 + max(0.0, v['elbow'] - ELBOW_MAX[L]) * 0.3
        return c

    delta = [0.0, 0.0, 0.0]
    h = solve(delta)
    c = cost(h, delta)
    if adapt and c > 0.02:
        lean0 = P.get('lean', READY['lean'])
        caps = ((-0.15, max(0.0, min(0.3, LEAN_MAX - lean0))), (-0.4, 0.4), (-0.2, 0.2))
        for _ in range(14):
            best = None
            for i, dv in ((0, 0.04), (0, -0.04), (1, 0.05), (1, -0.05), (2, 0.04), (2, -0.04)):
                t = list(delta)
                t[i] = clamp(t[i] + dv, caps[i][0], caps[i][1])
                if t == delta:
                    continue
                ct = cost(solve(t), t)
                if ct < c - 1e-3 and (best is None or ct < best[0]):
                    best = (ct, t)
            if best is None:
                break
            c, delta = best
            if c < 0.02:
                break
        h = solve(delta)

    # still out of reach, or a folded top arm: the stick comes to the hands (the blade leaves its key: reported)
    shift = Vector()
    ua, fa = RIG['upperArm'], RIG['forearm']
    for _ in range(6):
        if 'L' in h and h['L']['miss'] > 0.03 and S['gap'] > GAP_MIN + 1e-3 and ('R' not in h or h['R']['miss'] <= 0.03):
            S['gap'] = max(GAP_MIN, S['gap'] - h['L']['miss'] - 0.02)
            h = solve(delta)
            continue
        mv = Vector()
        for v in h.values():
            if v['miss'] > 0.03:
                mv += v['mv'] / len(h)
        if 'R' in h and h['R']['elbow'] < ELBOW_MIN['R'] - 0.02:
            sh, wr = fk.wpos['upperarm_R'], fk.wpos['hand_R']
            need = math.sqrt(ua * ua + fa * fa - 2 * ua * fa * math.cos(ELBOW_MIN['R'] + 0.05)) - (wr - sh).length
            out = Vector((wr.x - sh.x, 0.0, wr.z - sh.z))
            if need > 0 and out.length > 1e-3:
                mv += out.normalized() * need
        if grounded:
            mv.y = 0.0
        if mv.length < 0.02:
            break
        S['heel'] = S['heel'] + mv
        if S['heel'].y < ICE:
            S['heel'].y = ICE
        shift += mv
        h = solve(delta)
    fk.report = dict(
        shift=round(shift.length, 3), lean=round(delta[0], 3), yaw=round(delta[1], 3), roll=round(delta[2], 3),
        gap=round(S['gap'], 3), grounded=grounded,
        lie=None if lam is None else round(math.degrees(lam), 1), tilt=None if tau is None else round(math.degrees(tau), 1),
        miss={L: round(v['miss'], 3) for L, v in h.items()}, elbow={L: round(math.degrees(v['elbow'])) for L, v in h.items()})
    return fk


def solve_stick_arms(fk, P, adapt=False):
    """Place the stick (P['stick']) and solve both arms onto it / their free
    targets, on an Fk whose body (hips, spine, legs) is already posed. Shared by
    the key-pose clips (build, adapt=True: the torso may turn and lean to reach)
    and the mocap solver (mocap.py: the body is the footage's and is left alone)."""
    st = P.get('stick', 'carry')
    fk.report = {}
    if st == 'carry' or (isinstance(st, dict) and 'blade' in st):
        return _two_hand(fk, P, st, adapt)
    grips = {}
    one_hand = None
    if isinstance(st, dict) and 'hand' in st:
        # stick held in one hand: its shaft passes through that hand's target
        hand_t = Vector(P['hand' + st['hand']])
        shaft = Vector(st.get('dir', (0, -1, 0.3))).normalized()
        grip = st.get('grip', 3.6)
        heel = hand_t - shaft * grip
        grips[st['hand']] = hand_t
        yawb = st.get('yaw', 0.0)
        bdir = Vector((math.cos(yawb), 0, -math.sin(yawb)))
        one_hand = (st['hand'], shaft, grip)
        fk.pos_local['stick'] = heel
        fk.local['stick'] = stick_frame(shaft, bdir)
        fk.pos_local['stick_blade'] = heel
        fk.local['stick_blade'] = blade_frame(shaft, bdir)
    _solve_arms(fk, P, grips, one_hand)
    if one_hand is not None:
        # a one-handed stick follows the hand it is in (its target may be out of reach)
        L, shaft, grip = one_hand
        gr = GRIP.get(L)
        pw = fk.wpos['hand_' + L] + (fk.wrot['hand_' + L] @ gr['palm'] if gr else Vector())
        heel = pw - shaft * grip
        fk.pos_local['stick'] = heel
        fk.pos_local['stick_blade'] = heel
    fk.solve()
    return fk


# ── keyframing ─────────────────────────────────────────────────────────────

def sample_swing(keys):
    """Interpolate body and stick, then solve the gloves on every exported frame.
    Interpolating the arm rotations alone lets the wrists leave the shaft."""
    out = []
    for i, (start, a) in enumerate(keys[:-1]):
        end, b = keys[i + 1]
        prev, p = keys[max(0, i - 1)]
        nxt, n = keys[min(len(keys) - 1, i + 2)]
        for frame in range(start, end):
            t = (frame - start) / (end - start)

            def curve(get):
                x, y = get(a), get(b)
                u = (y - get(p)) / (end - prev) if start != prev else (y - x) * 0
                v = (get(n) - x) / (nxt - start) if end != nxt else (y - x) * 0
                return x + (y - x) * (t*t*(3 - 2*t)) + (u*(1 - t) - v*t) * ((end - start)*t*(1 - t))

            fk = Fk(False)
            for bone in fk.local:
                ref = a.local[bone]
                def rotation(k):
                    q = k.local[bone]
                    return Vector(q) * (-1 if ref.dot(q) < 0 else 1)
                fk.local[bone] = Quaternion(curve(rotation)).normalized()
            fk.pos_local['hips'] = curve(lambda k: k.pos_local['hips'])
            length = RIG['stickLen'] - KNOB
            knob = curve(lambda k: k.pos_local['stick'] + (k.local['stick'] @ UP) * length)
            shaft = fk.local['stick'] @ UP
            heel = knob - shaft * length
            heel.y = max(ICE, heel.y)
            fk.pos_local['stick'] = fk.pos_local['stick_blade'] = heel
            gap = curve(lambda k: k.report['gap'])
            _solve_arms(fk, {}, {'R': heel + shaft * length, 'L': heel + shaft * (length - gap)}, None)
            out.append((frame, fk))
    out.append(keys[-1])
    # The simple rig has no measured grip axis. Its thumb faces +Z, palms
    # face inward (-X left, +X right). Point thumbs to the knob and put
    # the left palm under the shaft, right palm over it. Owner gloves
    # already use the measured axes and PALM_ROUND in _grip_arm.
    grip = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0))).to_quaternion()
    for _, fk in out:
        for side in ('L', 'R'):
            if not GRIP.get(side):
                fk.local['hand_' + side] = fk.wrot['forearm_' + side].inverted() @ fk.local['stick'] @ grip
    return out


def key_pose(arm, fk, frame, prev=None, key=True):
    """Write an Fk onto the Blender armature as keyframes at `frame` (key=False: pose only, a preview)."""
    goalie = fk.goalie
    rest = rig.rest_positions(goalie)
    out = {}
    for n in BONE_NAMES:
        if n == 'root':
            continue
        pb = arm.pose.bones[n]
        R = pb.bone.matrix_local.to_3x3()
        qb = (rig.C @ fk.local[n].to_matrix() @ rig.Ci)
        basis = (R.inverted() @ qb @ R).to_quaternion()
        if prev is not None and n in prev and prev[n].dot(basis) < 0:
            basis.negate()
        out[n] = basis
        pb.rotation_quaternion = basis
        if key:
            pb.keyframe_insert('rotation_quaternion', frame=frame)
        if n in ('hips', 'stick', 'stick_blade'):
            # pose location lives in the bone's rest frame, relative to its rest head
            # (hips' parent root is never posed, so parent-space == root space)
            d = rig.C @ (fk.pos_local[n] - rest[n])
            pb.location = R.inverted() @ d
            if key:
                pb.keyframe_insert('location', frame=frame)
    return out
