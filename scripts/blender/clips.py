"""
The animation catalogue, authored as KEY POSES in the renderer's own pose
semantics (posekit.py) and keyed into Blender actions (Bezier, 30 fps).
Each action is pushed to a muted NLA track so the glTF exporter writes every
clip as its own animation, and so the owner can pick any clip in the Action
editor, tweak keys and re-export (see docs/graphics/BLENDER-PIPELINE.md).

Conventions (root space, feet): +Z = the player's front, +X = his LEFT. Every
skater shoots LEFT (blade on his left side, right hand on top of the stick).
The runtime metadata for each clip (layer mask, hands, loop, contact frame)
lives in src/render3d/animCatalog.ts; tests check both lists match.
"""

import json
import math
import os
import bpy
from mathutils import Vector

import rig
from posekit import build, key_pose, leg, clamp, READY

FPS = 30


def P(**kw):
    d = dict(READY)
    d['L'] = dict(READY['L'])
    d['R'] = dict(READY['R'])
    d.update(kw)
    return d


def mirror_leg(lg):
    return dict(lg)


# CLIP_REPORT=<file.json>: write the solver's report for every key of every clip authored.
REPORT = {} if os.environ.get('CLIP_REPORT') else None


def write_report():
    if REPORT is not None:
        with open(os.environ['CLIP_REPORT'], 'w', encoding='utf-8') as fh:
            json.dump(REPORT, fh, indent=1)


# Owner imports bake only the slots their own files don't fill (None = all).
ONLY = None
SKIP = set()


def author(arm, name, keys, goalie):
    """keys: [(frame, pose dict)] → a Blender action on its own muted NLA track."""
    if (ONLY is not None and name not in ONLY) or name in SKIP:
        return None
    fks = [(frame, build(pose, goalie)) for frame, pose in keys]
    if REPORT is not None:
        # what the solver did with each key (CLIP_REPORT=<file>): a key whose stick was
        # moved to the hands ('shift', feet) or whose torso was turned is not the pose authored
        r3 = lambda v: [round(c, 2) for c in v]  # noqa: E731
        REPORT[name] = [dict(f=frame, **(fk.report or dict(shift=0, lean=0, yaw=0, roll=0, gap=0, lie=None, tilt=None, miss={}, elbow={})), heel=r3(fk.pos_local['stick']), handR=r3(fk.wpos['hand_R']), handL=r3(fk.wpos['hand_L']),
                             elbowR=r3(fk.wpos['forearm_R']), shR=r3(fk.wpos['upperarm_R']), shL=r3(fk.wpos['upperarm_L'])) for frame, fk in fks]
    return author_fks(arm, name, fks)


def author_fks(arm, name, keys):
    """keys: [(frame, solved posekit.Fk)] → an action on its own muted NLA track."""
    if (ONLY is not None and name not in ONLY) or name in SKIP:
        return None
    ad = arm.animation_data or arm.animation_data_create()
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    ad.action = act
    prev = None
    for frame, fk in keys:
        prev = key_pose(arm, fk, frame, prev)
    # ease in/out on every key (Bezier auto-clamped is Blender's default)
    track = ad.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, int(keys[0][0]), act)
    strip.name = name
    track.mute = True
    ad.action = None
    return act


# ── helpers ────────────────────────────────────────────────────────────────

def stride_leg(phase_push):
    """A stride leg at the four canonical beats (0 = under body, 1 = full push, 2 = lift, 3 = recover forward)."""
    return [
        leg(flex=0.78, abduct=0.16, knee=1.18),                      # loaded under the hips
        leg(flex=0.22, abduct=0.58, knee=0.3, ankle=-0.02),          # full extension, toe flick
        leg(flex=0.62, abduct=0.3, knee=1.45, ankle=0.55),            # lifted, tucking back in
        leg(flex=1.0, abduct=0.05, knee=1.42, ankle=0.45),            # recovering forward
    ][phase_push]


def carry(sway=0.0, bz=3.0):
    # the neutral carry: blade out on the forehand side and a little ahead, hands a
    # forearm apart (the stick is not held straight out between the skates)
    return dict(blade=(2.6 + sway, 0.02, bz - 0.8), gap=1.2)


def stride_keys(extra=None):
    """Full-speed stride: 24 frames = one left push + one right push."""
    extra = extra or {}
    beats = [(0, 0, 3, 0.12), (6, 1, 3, 0.05), (9, 2, 0, -0.02), (12, 3, 0, -0.12), (18, 3, 1, -0.05), (21, 0, 2, 0.02), (24, 0, 3, 0.12)]
    keys = []
    for f, l_beat, r_beat, hx in beats:
        s = math.sin(f / 24 * 2 * math.pi)
        pose = P(lean=0.78, yaw=-0.13 * s, roll=0.04 * s, look=(0.0, 0.1 * s),
                 L=stride_leg(l_beat), R=stride_leg(r_beat), hip=(hx, None, 0.0),
                 hipRot=(0.0, 0.08 * s, 0.0), stick=carry(0.35 * s))
        pose.update(extra)
        keys.append((f, pose))
    return keys


# ── the catalogue ──────────────────────────────────────────────────────────

def skater_clips(arm):
    A = lambda n, k: author(arm, n, k, False)
    hipY = rig.H - 0.5  # approx. hips height in the stance (for hand targets)

    # ── locomotion ──
    A('skate_stride', stride_keys())
    g0 = P(lean=0.6, L=leg(0.58, 0.2, 1.0), R=leg(0.58, 0.2, 1.0), stick=carry(0.0))
    g1 = P(lean=0.62, roll=0.03, hip=(0.05, None, 0), L=leg(0.62, 0.18, 1.06), R=leg(0.54, 0.22, 0.95), stick=carry(0.12))
    g2 = P(lean=0.62, roll=-0.03, hip=(-0.05, None, 0), L=leg(0.54, 0.22, 0.95), R=leg(0.62, 0.18, 1.06), stick=carry(-0.1))
    A('skate_glide', [(0, g0), (13, g1), (27, g2), (40, g0)])

    def cross(mirror):
        s = -1 if mirror else 1
        o, i = ('R', 'L') if not mirror else ('L', 'R')  # outside leg crosses over the inside leg
        def pose(outer, inner, yaw):
            d = P(lean=0.72, yaw=s * yaw, stick=carry(0.2 * s), look=(0.0, s * 0.25))
            d[o] = outer
            d[i] = inner
            return d
        k0 = pose(leg(0.3, 0.52, 0.5), leg(0.75, 0.1, 1.15), 0.12)
        k1 = pose(leg(0.95, -0.3, 1.35, ankle=0.4), leg(0.6, -0.15, 0.95), 0.18)
        k2 = pose(leg(0.62, -0.28, 1.1), leg(0.28, -0.48, 0.42), 0.22)
        k3 = pose(leg(0.72, 0.12, 1.15), leg(0.95, 0.18, 1.4, ankle=0.4), 0.14)
        return [(0, k0), (5, k1), (10, k2), (15, k3), (20, k0)]
    A('skate_crossover_L', cross(False))
    A('skate_crossover_R', cross(True))

    def back(f, lp, rp):
        return (f, P(lean=0.28, look=(-0.15, 0.0), L=lp, R=rp, stick=carry(0.0, 2.6)))
    cc_in = leg(0.72, 0.1, 1.35)
    cc_out = lambda: leg(0.5, 0.48, 0.85, turn=-0.35)
    cc_mid = leg(0.62, 0.3, 1.1, turn=-0.2)
    A('skate_back', [back(0, cc_in, cc_mid), back(6, cc_out(), cc_in), back(12, cc_mid, cc_in), back(18, cc_in, cc_out()), back(24, cc_in, cc_mid)])

    st0 = P(lean=0.7, stick=carry(0.0))
    st1 = P(lean=0.35, yaw=-1.0, hipRot=(-0.2, 1.1, 0.0), L=leg(0.95, 0.25, 1.45), R=leg(0.45, 0.5, 0.8), stick=dict(blade=(0.2, 0.02, 2.6)))
    st2 = P(lean=0.45, yaw=-0.95, hipRot=(-0.12, 1.1, 0.0), L=leg(0.85, 0.22, 1.3), R=leg(0.5, 0.42, 0.9), stick=dict(blade=(0.3, 0.02, 2.8)))
    A('hockey_stop', [(0, st0), (5, st1), (12, st2), (18, st0)])

    sh = lambda f, bx, yaw, byaw: (f, P(yaw=yaw, stick=dict(blade=(bx, 0.02, 2.9), yaw=byaw), look=(0.25, 0.0)))
    A('stickhandle', [sh(0, 1.7, 0.08, -0.35), sh(5, 1.0, 0.0, -0.1), sh(10, 0.3, -0.08, 0.3), sh(15, 1.0, 0.0, -0.1), sh(20, 1.7, 0.08, -0.35)])

    # ── shots & passes (upper body; the arms are solved onto the stick here and the renderer only locks the grips) ──
    top = lambda x, dy, z: (x, hipY + dy, z)
    # The carrier's hold (held pose, loops): the top hand back beside his hip and out, so a full-length stick
    # reaches a puck 2-3 ft ahead of him; the hands well apart as in the owner's pack. The renderer turns
    # this stick about the top hand onto the puck and works the blade either side of it (athlete.ts).
    # (2026-12-06, with the stick riding in the hands: the top hand at his belt line just ahead of the hip
    # joint, where the pack's own hold has it, so taking the puck does not move it; the torso at 43 degrees,
    # not 54; the blade's line to where a carried puck is drawn, 3 ft ahead on his forehand side)
    hc = P(lean=0.75, look=(0.1, -0.1), stick=dict(blade=(0.55, 0.02, 2.95), top=top(-1.15, 0.6, 0.2), gap=1.6))
    A('hold_carry', [(0, hc), (20, hc)])
    # Film study P3-P5 (docs/FILM-STUDY.md item 12): wrist / snap shots have a
    # SHORT blade path (2-3 ft, from beside the back foot to ahead of the front
    # foot) and a LOW finish at the target; only slap shots and one-timers load
    # the blade to shoulder height and finish above the head. Two variants per
    # type (animCatalog.shotClipFor picks one per player + shot).
    # Keyed from footage (Pexels 6848071 and 6847959, outside the repo), pose by pose:
    #   load     the blade a stick's reach out on the forehand side and BEHIND the feet,
    #            hands low in front of the hips and ahead of the puck, chest turned to
    #            the puck and bent over it, eyes on the target. Held for a beat.
    #   pull     the hands lead, the blade drags forward on the ice (slow out of the hold)
    #   release  the blade passes the hands beside the front foot: the last two frames
    #            cover most of the path (the snap)
    #   finish   the stick points at the target, low arm long, chest through and still
    #            over the front leg. Held, then let down into the carry.
    # The shot happens BESIDE him (a stick is five feet long: hands at the hips put the
    # blade three and a half feet away), not in front of his toes.
    # Each key says where the TOP HAND is and which way the blade lies from it (no blade
    # heading: the stick is rigid, so the blade lands a stick's reach out along that line).
    def wrist(load_f, hold_f, rel_f, fin_f, rest_f, end_f, back=0.0, yaw0=0.3):
        hold = lambda x, dy, z, bx, bz: dict(blade=(bx, 0.02, bz), top=top(x, dy, z), gap=1.25)  # noqa: E731
        load = dict(yaw=yaw0, lean=0.82, hipRot=(0.0, 0.12, 0.0), look=(0.1, -0.2), stick=hold(-0.7, -0.25, 0.25, 3.3, back))
        sunk = dict(yaw=yaw0 + 0.04, lean=0.84, hipRot=(0.0, 0.14, 0.0), look=(0.1, -0.22), stick=hold(-0.7, -0.3, 0.22, 3.3, back - 0.15))
        pull = dict(yaw=yaw0 - 0.2, lean=0.82, hipRot=(0.0, 0.08, 0.0), look=(0.1, -0.1), stick=hold(-0.72, -0.25, 0.45, 3.4, back + 1.0))
        rel = dict(yaw=-0.25, lean=0.78, hipRot=(0.0, -0.04, 0.0), look=(0.08, 0.1), stick=hold(-0.8, -0.18, 0.35, 2.9, 2.9))
        fin = dict(yaw=-0.42, lean=0.8, hipRot=(0.0, -0.14, 0.0), look=(0.05, 0.25),
                   stick=dict(blade=(1.2, 2.3, 6.0), top=top(-0.3, 0.38, 1.85), gap=1.15, yaw=-0.9))
        rest = dict(yaw=-0.38, lean=0.77, hipRot=(0.0, -0.12, 0.0), look=(0.05, 0.22),
                    stick=dict(blade=(1.25, 2.05, 6.0), top=top(-0.3, 0.33, 1.75), gap=1.15, yaw=-0.9))
        return [(0, P(stick=carry(0.0))), (load_f, P(**load)), (hold_f, P(**sunk)), (rel_f - 2, P(**pull)),
                (rel_f, P(**rel)), (fin_f, P(**fin)), (rest_f, P(**rest)), (end_f, P(stick=carry(0.0)))]
    A('shot_wrist', wrist(5, 7, 11, 14, 19, 27))
    # in-stride drag: a shorter load, the puck not as far back, off the front foot sooner
    A('shot_wrist_b', wrist(4, 5, 9, 12, 16, 23, back=0.6, yaw0=0.2))
    # snap: a short cock of the blade just off the ice, a punchy release, little follow-through
    A('shot_snap', [
        (0, P(stick=carry(0.0))),
        (3, P(yaw=0.22, lean=0.6, stick=dict(blade=(1.35, 0.35, 2.0), top=top(0.0, 0.55, 1.0), lowGrip=0.45, yaw=-0.15))),
        (5, P(yaw=-0.05, lean=0.58, stick=dict(blade=(1.0, 0.03, 2.9), top=top(-0.2, 0.45, 1.1), lowGrip=0.45, yaw=-0.4))),
        (8, P(yaw=-0.15, lean=0.58, stick=dict(blade=(0.7, 0.45, 3.5), top=top(-0.35, 0.5, 1.0), lowGrip=0.45, yaw=-0.5, open=0.2))),
        (14, P(stick=carry(0.0))),
    ])
    # snap from a set stance (on the dot): feet wide, the load a touch further back
    A('shot_snap_b', [
        (0, P(stick=carry(0.0))),
        (3, P(yaw=0.3, lean=0.55, L=leg(0.55, 0.3, 0.95), R=leg(0.55, 0.3, 0.95), stick=dict(blade=(1.6, 0.4, 1.7), top=top(0.05, 0.6, 0.95), lowGrip=0.45, yaw=-0.1))),
        (5, P(yaw=0.0, lean=0.55, L=leg(0.6, 0.3, 1.0), R=leg(0.5, 0.3, 0.9), stick=dict(blade=(1.1, 0.03, 2.6), top=top(-0.15, 0.45, 1.1), lowGrip=0.45, yaw=-0.35))),
        (8, P(yaw=-0.2, lean=0.55, stick=dict(blade=(0.8, 0.35, 3.2), top=top(-0.35, 0.5, 1.0), lowGrip=0.45, yaw=-0.5, open=0.2))),
        (13, P(stick=carry(0.0))),
    ])
    # Slap shot, keyed from footage (NHL Hardest Shot 2024, a side-on slow-motion replay; notes
    # outside the repo). He glides in on the bent front leg with the back leg trailing off the
    # ice; at the top of the wind-up the torso is nearly flat, the stick back and level at
    # shoulder height, the low hand a third of the way down; the hands drop first and the blade
    # meets the ice behind the puck; through contact the chest turns to the target and he RISES,
    # finishing nearly upright with the stick through at chest height. Contact stays on its
    # catalogue frame (the last three frames before it cover most of the swing: the snap).
    def slap(top_f, hit_f, fin_f, end_f, big=0.0):
        plant = leg(0.95, 0.12, 1.3)
        kick = leg(-0.5 - 0.15 * big, 0.25, 0.75)
        wind = dict(yaw=0.7 + 0.1 * big, lean=0.95, hipRot=(0.0, 0.25, 0.0), look=(0.35, -0.3), R=plant, L=kick,
                    stick=dict(blade=(2.6, 4.3 + 0.5 * big, -2.9), top=top(0.35, 0.3, 0.75), gap=1.9))
        # the stick goes back LOW and outside him before it rises (straight from the carry it swung past his face)
        back = dict(yaw=0.4, lean=0.85, hipRot=(0.0, 0.12, 0.0), look=(0.3, -0.25), R=leg(0.85, 0.12, 1.2), L=leg(-0.2, 0.25, 0.7),
                    stick=dict(blade=(3.4, 1.0, -1.4), top=top(0.0, -0.05, 0.7), gap=1.7))
        drop = dict(yaw=0.5, lean=0.98, hipRot=(0.0, 0.2, 0.0), look=(0.35, -0.3), R=plant, L=kick,
                    stick=dict(blade=(3.3, 1.5, -1.6), top=top(0.1, 0.0, 0.8), gap=1.9))
        ice = dict(yaw=0.25, lean=0.95, hipRot=(0.0, 0.1, 0.0), look=(0.3, -0.25), R=plant, L=leg(-0.4, 0.25, 0.7),
                   stick=dict(blade=(3.0, 0.02, 0.2), top=top(-0.3, -0.15, 0.75), gap=1.9))
        hit = dict(yaw=0.05, lean=0.9, hipRot=(0.0, 0.0, 0.0), look=(0.25, -0.1), R=plant, L=leg(-0.3, 0.25, 0.65),
                   stick=dict(blade=(2.7, 0.02, 1.5), top=top(-0.55, -0.1, 0.8), gap=1.9))
        thru = dict(yaw=-0.5, lean=0.62, hipRot=(0.0, -0.2, 0.0), look=(0.1, 0.2), R=leg(0.75, 0.15, 1.05), L=leg(0.0, 0.3, 0.6),
                    stick=dict(blade=(1.6, 1.7, 5.4), top=top(-0.65, 0.3, 1.25), gap=1.7))
        fin = dict(yaw=-0.8, lean=0.38, hipRot=(0.0, -0.3, 0.0), look=(0.0, 0.3), R=leg(0.5, 0.2, 0.75), L=leg(0.3, 0.35, 0.65),
                   stick=dict(blade=(0.3, 3.3, 5.8), top=top(-0.75, 0.75, 1.15), gap=1.5))
        rest = dict(yaw=-0.7, lean=0.42, hipRot=(0.0, -0.25, 0.0), look=(0.0, 0.25), R=leg(0.52, 0.2, 0.8), L=leg(0.35, 0.35, 0.7),
                    stick=dict(blade=(0.45, 2.9, 5.8), top=top(-0.75, 0.65, 1.15), gap=1.5))
        return [(0, P(stick=carry(0.0))), (top_f - 4, P(**back)), (top_f, P(**wind)), (top_f + 2, P(**wind)), (hit_f - 3, P(**drop)), (hit_f - 1, P(**ice)),
                (hit_f, P(**hit)), (hit_f + 3, P(**thru)), (fin_f, P(**fin)), (fin_f + 4, P(**rest)), (end_f, P(stick=carry(0.0)))]
    A('shot_slap', slap(9, 19, 25, 36))
    # from the point: a bigger wind-up, a longer hold at the top
    A('shot_slap_b', slap(9, 20, 26, 38, big=1.0))
    # One-timer: the slap shot's swing with no approach (same footage). He is already wound up
    # as the pass arrives, a shorter wind-up than the slap shot, and swings straight through.
    ot_plant = leg(0.85, 0.15, 1.15)
    A('shot_onetimer', [
        (0, P(yaw=0.6, lean=0.85, hipRot=(0.0, 0.2, 0.0), look=(0.35, -0.3), R=ot_plant, L=leg(-0.25, 0.3, 0.7),
              stick=dict(blade=(2.9, 3.2, -2.3), top=top(0.25, 0.2, 0.75), gap=1.8))),
        (4, P(yaw=0.45, lean=0.92, hipRot=(0.0, 0.15, 0.0), look=(0.35, -0.3), R=ot_plant, L=leg(-0.3, 0.3, 0.7),
              stick=dict(blade=(3.3, 1.1, -1.2), top=top(0.0, -0.05, 0.8), gap=1.8))),
        (6, P(yaw=0.25, lean=0.92, hipRot=(0.0, 0.08, 0.0), look=(0.3, -0.25), R=ot_plant, L=leg(-0.3, 0.28, 0.68),
              stick=dict(blade=(3.0, 0.02, 0.3), top=top(-0.3, -0.15, 0.75), gap=1.8))),
        (7, P(yaw=0.05, lean=0.88, look=(0.25, -0.1), R=ot_plant, L=leg(-0.25, 0.26, 0.65),
              stick=dict(blade=(2.7, 0.02, 1.5), top=top(-0.55, -0.1, 0.8), gap=1.8))),
        (10, P(yaw=-0.5, lean=0.62, hipRot=(0.0, -0.2, 0.0), look=(0.1, 0.2), R=leg(0.75, 0.15, 1.05), L=leg(0.0, 0.3, 0.6),
               stick=dict(blade=(1.6, 1.7, 5.4), top=top(-0.65, 0.3, 1.25), gap=1.7))),
        (13, P(yaw=-0.8, lean=0.4, hipRot=(0.0, -0.3, 0.0), look=(0.0, 0.3), R=leg(0.5, 0.2, 0.75), L=leg(0.3, 0.35, 0.65),
               stick=dict(blade=(0.3, 3.2, 5.8), top=top(-0.75, 0.72, 1.15), gap=1.5))),
        (17, P(yaw=-0.7, lean=0.44, hipRot=(0.0, -0.25, 0.0), look=(0.0, 0.25), R=leg(0.52, 0.2, 0.8), L=leg(0.35, 0.35, 0.7),
               stick=dict(blade=(0.45, 2.8, 5.8), top=top(-0.75, 0.62, 1.15), gap=1.5))),
        (24, P(stick=carry(0.0))),
    ])
    # the one-knee one-timer (film P6): back knee near the ice, hips ~1.5 ft down
    # A left shot plants the right skate and goes down on the LEFT knee. The swing is the standing
    # one-timer's (keyed from footage), the hands carried down with the hips.
    knee = lambda: dict(hip=(0.0, rig.H - 1.45, -0.2), R=leg(1.25, 0.25, 1.45), L=leg(-0.15, 0.3, 1.55, ankle=-0.6))  # noqa: E731
    A('shot_onetimer_knee', [
        (0, P(lean=0.6, stick=carry(0.0))),
        (4, P(yaw=0.6, lean=0.7, hipRot=(0.0, 0.2, 0.0), look=(0.35, -0.3), **knee(),
              stick=dict(blade=(2.9, 2.4, -2.0), top=top(0.25, -1.0, 0.7), gap=1.8))),
        (6, P(yaw=0.45, lean=0.75, hipRot=(0.0, 0.15, 0.0), look=(0.35, -0.3), **knee(),
              stick=dict(blade=(3.2, 0.9, -1.0), top=top(0.0, -1.2, 0.75), gap=1.8))),
        (7, P(yaw=0.25, lean=0.75, hipRot=(0.0, 0.08, 0.0), look=(0.3, -0.25), **knee(),
              stick=dict(blade=(3.0, 0.02, 0.3), top=top(-0.3, -1.3, 0.75), gap=1.8))),
        (8, P(yaw=0.05, lean=0.72, look=(0.25, -0.1), **knee(),
              stick=dict(blade=(2.7, 0.02, 1.5), top=top(-0.55, -1.25, 0.8), gap=1.8))),
        (11, P(yaw=-0.5, lean=0.55, hipRot=(0.0, -0.2, 0.0), look=(0.1, 0.2), **knee(),
               stick=dict(blade=(1.6, 1.4, 5.2), top=top(-0.65, -0.9, 1.2), gap=1.7))),
        (14, P(yaw=-0.8, lean=0.4, hipRot=(0.0, -0.3, 0.0), look=(0.0, 0.3), **knee(),
               stick=dict(blade=(0.3, 2.9, 5.6), top=top(-0.75, -0.5, 1.1), gap=1.5))),
        (18, P(yaw=-0.7, lean=0.44, hipRot=(0.0, -0.25, 0.0), look=(0.0, 0.25), **knee(),
               stick=dict(blade=(0.45, 2.6, 5.6), top=top(-0.75, -0.55, 1.1), gap=1.5))),
        (25, P(lean=0.6, stick=carry(0.0))),
    ])
    # backhand: the blade on the backhand side, pulled and LIFTED across the body
    A('shot_backhand', [
        (0, P(stick=carry(0.0))),
        (4, P(yaw=-0.45, lean=0.65, look=(0.2, -0.2), stick=dict(blade=(-1.3, 0.02, 1.3), top=top(-0.1, 0.55, 0.9), lowGrip=0.5, yaw=-1.25))),
        (8, P(yaw=-0.1, lean=0.6, stick=dict(blade=(-0.5, 0.3, 2.8), top=top(-0.3, 0.55, 1.0), lowGrip=0.5, yaw=-1.05, open=-0.3))),
        (12, P(yaw=0.2, lean=0.5, stick=dict(blade=(0.4, 1.6, 3.4), top=top(-0.1, 0.8, 0.9), lowGrip=0.5, yaw=-0.6, open=-0.4))),
        (18, P(stick=carry(0.0))),
    ])
    # tip / deflection: the stick held low in front of the net, a small quick redirect
    A('shot_tip', [
        (0, P(lean=0.6, stick=dict(blade=(0.9, 0.3, 3.2), top=top(-0.1, 0.3, 1.1), lowGrip=0.5, yaw=-0.15))),
        (2, P(lean=0.62, stick=dict(blade=(0.9, 0.35, 3.3), top=top(-0.1, 0.3, 1.1), lowGrip=0.5, yaw=-0.1))),
        (4, P(lean=0.62, yaw=-0.08, stick=dict(blade=(0.5, 0.1, 3.4), top=top(-0.2, 0.3, 1.1), lowGrip=0.5, yaw=-0.6))),
        (9, P(lean=0.6, stick=dict(blade=(0.6, 0.25, 3.2), top=top(-0.15, 0.35, 1.05), lowGrip=0.5, yaw=-0.4))),
        (14, P(stick=carry(0.0))),
    ])
    # a forehand pass is a small wrist shot: the puck drawn back a foot (the tell), swept
    # through beside him, the blade finishing low and pointing where the puck went, held
    # a beat. Keyed like the wrist shot: top hand at the hip, the blade's line from it.
    grip_at = lambda x, dy, z, bx, bz: dict(blade=(bx, 0.02, bz), top=top(x, dy, z), gap=1.25)  # noqa: E731
    A('pass', [
        (0, P(stick=carry(0.0))),
        (3, P(yaw=0.2, lean=0.78, look=(0.08, -0.15), stick=grip_at(-0.7, -0.25, 0.28, 3.3, 0.9))),
        (5, P(yaw=0.1, lean=0.8, look=(0.08, -0.1), stick=grip_at(-0.72, -0.27, 0.36, 3.35, 1.5))),
        (7, P(yaw=-0.25, lean=0.76, look=(0.06, 0.1), stick=grip_at(-0.8, -0.18, 0.35, 2.9, 2.9))),
        (10, P(yaw=-0.38, lean=0.76, look=(0.05, 0.2), stick=dict(blade=(1.5, 0.9, 5.6), top=top(-0.4, 0.1, 1.5), gap=1.2, yaw=-0.9))),
        (14, P(yaw=-0.34, lean=0.74, look=(0.05, 0.18), stick=dict(blade=(1.55, 0.7, 5.6), top=top(-0.4, 0.06, 1.42), gap=1.2, yaw=-0.9))),
        (20, P(stick=carry(0.0))),
    ])
    # poke check (film P2): one hand, the arm and stick at full extension toward
    # the puck, a lunge on the front leg; the free hand out for balance
    # The stick is the arm's reach made longer: from the hand it runs down to a blade ON
    # the ice (the old keys held it at a fixed slope, a foot off the ice at full reach).
    L_ = rig.RIG['stickLen'] - 0.4

    def poke_at(hand, grip, side=0.1):
        up = clamp((hand[1] - 0.05) / grip, 0.2, 0.95)
        flat = math.sqrt(1.0 - up * up)
        d = Vector((side, 0.0, -1.0)).normalized() * flat
        return dict(handR=hand, stick=dict(hand='R', dir=(d.x, up, d.z), grip=grip, yaw=-0.3))
    A('poke', [
        (0, P(stick=carry(0.0))),
        (3, P(lean=0.75, yaw=0.15, handL=(1.0, hipY + 0.6, 0.6), **poke_at((-0.35, hipY + 0.1, 1.5), L_ - 0.4))),
        (6, P(lean=0.95, yaw=-0.1, hip=(0.0, None, 0.45), L=leg(1.2, 0.2, 1.5), R=leg(0.1, 0.35, 0.3, ankle=-0.1),
              handL=(1.3, hipY + 0.9, 0.1), shrugR=0.15, **poke_at((-0.3, hipY - 0.75, 2.5), L_))),
        (10, P(lean=0.85, yaw=-0.05, hip=(0.0, None, 0.3), L=leg(1.0, 0.2, 1.35), R=leg(0.3, 0.3, 0.6),
               handL=(1.2, hipY + 0.8, 0.3), **poke_at((-0.35, hipY - 0.45, 2.1), L_))),
        (18, P(stick=carry(0.0))),
    ])
    # ── dekes (upper body) ──
    # Film-study targets: the puck comes in to ~1 ft under pressure, the shoulder
    # sells the move, the blade crosses the body in ~0.3 s.
    # Keyed the way the shots are (the owner, 2026-12-05: "all the deke animations the arms look
    # REALLY bad"): the TOP HAND and the blade's line from it, no blade yaw. The old keys gave only
    # the blade and a yaw; the solver moved them 1-2.5 ft, the top elbow rose out to the side
    # (a chicken wing) and the blade never crossed his body. The hands lead: to take the puck to the
    # backhand the top hand comes ACROSS in front of his belt, and the blade follows it over.
    dk = lambda f, tx, tdy, tz, bx, bz, yaw, lean=0.76, look=(0.2, -0.15), hip=0.0, gap=1.25: (  # noqa: E731
        f, P(yaw=yaw, lean=lean, look=look, hip=(hip, None, 0.0), stick=dict(blade=(bx, 0.02, bz), top=top(tx, tdy, tz), gap=gap)))
    # forehand -> backhand: show it wide on the forehand, pull it across the body, push it ahead
    A('deke_fb', [
        (0, P(stick=carry(0.0))),
        dk(4, -0.75, -0.25, 0.35, 2.4, 2.4, 0.25, look=(0.3, -0.15), hip=0.12),
        dk(9, 0.35, -0.05, 0.95, -1.3, 2.5, -0.3, lean=0.8, look=(-0.25, -0.15), hip=-0.15, gap=1.2),
        dk(13, 0.3, 0.0, 1.05, -1.5, 3.1, -0.25, lean=0.78, look=(-0.2, -0.1), hip=-0.12, gap=1.2),
        (19, P(stick=carry(0.0))),
    ])
    # toe drag: reach wide, draw the puck back in to his feet past the stick-check, push it out again
    A('deke_toedrag', [
        (0, P(stick=carry(0.0))),
        dk(5, -0.6, -0.2, 0.45, 2.7, 3.0, 0.3, lean=0.74, look=(0.4, -0.15), hip=0.14),
        dk(10, -0.75, 0.25, 0.2, 0.9, 1.4, 0.05, lean=0.8, look=(0.05, -0.3)),
        dk(15, -0.7, -0.2, 0.4, 1.4, 3.0, 0.1, lean=0.72),
        (21, P(stick=carry(0.0))),
    ])
    # shot fake: load like a wrist shot (the blade back beside the rear skate), then across to the backhand
    A('deke_fake', [
        (0, P(stick=carry(0.0))),
        dk(5, -0.7, -0.25, 0.3, 2.6, -0.4, 0.4, lean=0.7, look=(0.3, -0.2)),
        dk(10, 0.3, -0.05, 0.95, -1.1, 2.5, -0.3, lean=0.78, look=(-0.25, -0.15), hip=-0.12, gap=1.2),
        (16, P(stick=carry(0.0))),
    ])
    # wide: drop the shoulder, push the puck out wide on the forehand and lean around the man
    A('deke_wide', [
        (0, P(stick=carry(0.0))),
        dk(5, -0.8, -0.25, 0.4, 3.0, 2.2, 0.3, lean=0.82, look=(0.45, -0.1), hip=0.2),
        dk(11, -0.75, -0.25, 0.5, 2.8, 3.3, 0.2, lean=0.78, look=(0.3, -0.1), hip=0.14),
        (17, P(stick=carry(0.0))),
    ])
    fo = lambda f, bob: (f, P(lean=1.15, look=(-0.6, 0.0), hip=(0, None, -0.1), L=leg(0.95, 0.34, 1.55 + bob), R=leg(0.95, 0.34, 1.55 + bob),
                              stick=dict(blade=(0.35, 0.02, 2.3), top=top(-0.35, -0.2, 1.25), lowGrip=0.32, yaw=-0.25)))
    A('faceoff_crouch', [fo(0, 0.0), fo(15, 0.05), fo(30, 0.0)])
    A('faceoff_draw', [
        fo(0, 0.0),
        (4, P(lean=0.95, yaw=0.3, look=(-0.4, 0.0), L=leg(0.9, 0.34, 1.5), R=leg(0.9, 0.34, 1.5),
              stick=dict(blade=(0.9, 0.02, 1.0), top=top(-0.2, -0.1, 1.1), lowGrip=0.32, yaw=0.5))),
        (9, P(lean=0.8, yaw=0.45, L=leg(0.8, 0.3, 1.3), R=leg(0.8, 0.3, 1.3),
              stick=dict(blade=(1.5, 0.02, -0.2), top=top(0.05, 0.2, 0.8), lowGrip=0.35, yaw=0.9))),
        (16, P(stick=carry(0.0))),
    ])

    # faceoff battle: the sticks tie up and the centre leans his shoulder in
    A('faceoff_tieup', [
        fo(0, 0.0),
        (4, P(lean=0.9, yaw=0.35, roll=-0.12, look=(-0.4, 0.0), hip=(0, None, 0.25), shrugL=0.2, L=leg(0.9, 0.34, 1.45), R=leg(0.9, 0.34, 1.45),
              stick=dict(blade=(-0.3, 0.05, 2.1), top=top(-0.4, -0.1, 1.2), lowGrip=0.32, yaw=0.4))),
        (10, P(lean=0.92, yaw=0.45, roll=-0.15, look=(-0.4, 0.0), hip=(0, None, 0.3), shrugL=0.25, L=leg(0.92, 0.34, 1.5), R=leg(0.88, 0.34, 1.42),
               stick=dict(blade=(0.05, 0.05, 1.9), top=top(-0.35, -0.1, 1.2), lowGrip=0.32, yaw=0.55))),
        (16, P(lean=0.8, yaw=0.3, L=leg(0.8, 0.3, 1.3), R=leg(0.8, 0.3, 1.3), stick=carry(0.0, 2.4))),
    ])
    # wingers set on the hashes: a lighter crouch, stick on the ice
    wg = lambda f, bob: (f, P(lean=0.75, look=(-0.3, 0.0), L=leg(0.8, 0.3, 1.25 + bob), R=leg(0.8, 0.3, 1.25 + bob),  # noqa: E731
                              stick=dict(blade=(1.2, 0.02, 2.7), top=top(-0.2, 0.2, 1.1), lowGrip=0.45, yaw=-0.25)))
    A('faceoff_wing', [wg(0, 0.0), wg(20, 0.04), wg(40, 0.0)])

    # ── hitting ──
    # the hitter (film item 10, C1-C3): telegraphed low — knees deep, hips
    # down, stick on the ice — then a COMPACT drive: the lead (left) shoulder
    # turned in and raised into the man's chest, torso ~40° forward, the
    # trailing leg extended back as the push, the stick staying down; he rides
    # through upright-ish and recovers
    A('check', [
        (0, P(lean=0.72, stick=carry(0.0))),
        (4, P(lean=0.92, yaw=-0.4, L=leg(1.1, 0.25, 1.75), R=leg(0.95, 0.3, 1.6), shrugL=0.1,
              stick=dict(blade=(1.0, 0.02, 2.2), top=top(-0.1, 0.25, 1.0)))),
        (8, P(lean=0.8, yaw=-0.65, roll=-0.22, look=(-0.2, 0.25), hipRot=(0.0, -0.4, 0.0), hip=(0, None, 0.6),
              L=leg(1.15, 0.2, 1.65), R=leg(-0.5, 0.3, 0.35, ankle=-0.25),
              shrugL=0.38, stick=dict(blade=(1.1, 0.02, 2.3), top=top(-0.15, 0.2, 1.0)))),
        (11, P(lean=0.66, yaw=-0.5, roll=-0.1, hipRot=(0.0, -0.25, 0.0), hip=(0, None, 0.45), L=leg(0.9, 0.2, 1.3), R=leg(-0.1, 0.32, 0.5),
               shrugL=0.25, stick=dict(blade=(1.1, 0.02, 2.4), top=top(-0.1, 0.35, 1.0)))),
        (18, P(stick=carry(0.0))),
    ])
    pin_hands = dict(handL=(0.55, hipY + 1.85, 1.9), handR=(-0.45, hipY + 1.7, 1.85),
                     stick=dict(hand='R', dir=(0.25, 0.9, -0.3), grip=3.4))
    A('check_boards', [
        (0, P(lean=0.72, stick=carry(0.0))),
        (5, P(lean=0.95, yaw=-0.5, L=leg(1.05, 0.25, 1.65), R=leg(0.95, 0.28, 1.55), shrugL=0.2,
              stick=dict(blade=(1.0, 0.02, 2.0), top=top(-0.1, 0.3, 1.0)))),
        # drive: low into him, lead shoulder up, then (film C4) rising up the glass with him
        (8, P(lean=0.62, yaw=-0.3, roll=-0.15, hipRot=(0.0, -0.2, 0.0), hip=(0, None, 0.45), L=leg(0.95, 0.25, 1.35), R=leg(-0.4, 0.35, 0.4, ankle=-0.3), shrugL=0.3, **pin_hands)),
        (15, P(lean=0.5, yaw=-0.3, hip=(0, None, 0.3), L=leg(0.5, 0.3, 0.8), R=leg(0.72, 0.3, 1.05), **pin_hands)),
        (22, P(lean=0.48, yaw=-0.32, hip=(0, None, 0.32), L=leg(0.48, 0.3, 0.75), R=leg(0.7, 0.3, 1.0), **pin_hands)),
        (30, P(stick=carry(0.0))),
    ])
    A('hit_stagger', [
        (0, P(stick=carry(0.0))),
        (3, P(lean=0.05, roll=0.28, yaw=0.25, look=(-0.3, -0.3), stick=carry(0.4, 2.4))),
        (8, P(lean=0.85, roll=-0.12, yaw=-0.1, stick=carry(-0.2))),
        (18, P(stick=carry(0.0))),
    ])
    flail = dict(handL=(1.4, hipY + 1.2, 0.2), handR=(-1.4, hipY + 1.6, 0.4), stick=dict(hand='R', dir=(-0.3, -0.5, -0.8), grip=3.0))
    A('hit_stumble', [
        (0, P(stick=carry(0.0))),
        (4, P(lean=0.05, hipRot=(-0.28, 0.0, 0.1), hip=(0, None, -0.4), look=(-0.4, 0.0), L=leg(0.4, 0.3, 0.6), R=leg(0.6, 0.2, 0.9), **flail)),
        (10, P(lean=0.3, hipRot=(-0.15, 0.0, -0.1), hip=(0, None, -0.6), L=leg(1.0, 0.2, 1.5, ankle=0.6), R=leg(0.5, 0.45, 0.8), **flail)),
        (17, P(lean=0.95, L=leg(0.9, 0.35, 1.45), R=leg(0.85, 0.4, 1.4), stick=carry(0.0, 2.6))),
        (30, P(stick=carry(0.0))),
    ])
    down_arms = dict(handL=(1.6, 0.5, -0.4), handR=(-1.5, 0.6, -0.2), stick=dict(hand='R', dir=(-0.1, -0.15, 1.0), grip=3.2))
    A('hit_fall', [
        (0, P(stick=carry(0.0))),
        (4, P(lean=0.0, hipRot=(-0.45, 0.0, 0.15), hip=(0, None, -0.5), look=(-0.5, 0.0), L=leg(0.5, 0.3, 0.7), R=leg(0.8, 0.2, 1.2),
              handL=(1.5, hipY + 1.4, 0.3), handR=(-1.5, hipY + 1.6, 0.4), stick=dict(hand='R', dir=(-0.3, -0.5, -0.8), grip=3.0))),
        (10, P(lean=0.1, hipRot=(-1.0, 0.0, 0.2), hip=(0, 1.35, -1.1), look=(-0.2, 0.0), L=leg(1.1, 0.25, 1.2), R=leg(1.3, 0.2, 1.5),
               handL=(1.6, 1.4, -0.9), handR=(-1.6, 1.5, -0.8), stick=dict(hand='R', dir=(-0.2, -0.3, 1.0), grip=3.2))),
        (15, P(lean=0.15, hipRot=(-1.35, 0.0, 0.1), hip=(0, 0.75, -1.4), look=(0.35, 0.0), L=leg(0.9, 0.25, 0.9), R=leg(1.1, 0.2, 1.3), **down_arms)),
        (30, P(lean=0.1, hipRot=(-1.4, 0.0, 0.12), hip=(0, 0.7, -1.45), look=(0.45, 0.2), L=leg(0.6, 0.25, 0.5), R=leg(0.9, 0.2, 1.1), **down_arms)),
    ])
    A('getup', [
        (0, P(lean=0.1, hipRot=(-1.4, 0.0, 0.12), hip=(0, 0.7, -1.45), look=(0.45, 0.2), L=leg(0.6, 0.25, 0.5), R=leg(0.9, 0.2, 1.1), **down_arms)),
        (12, P(lean=1.0, hipRot=(-0.35, 0.0, 0.0), hip=(0, 0.85, -0.8), L=leg(1.5, 0.3, 2.1), R=leg(1.4, 0.25, 2.0),
               handL=(1.1, 0.15, 0.4), handR=(-1.0, 0.15, 0.6), stick=dict(hand='R', dir=(-0.05, 0.25, 0.97), grip=3.0))),
        (24, P(lean=0.35, hip=(0, 1.95, -0.2), L=leg(0.05, 0.15, 1.65), R=leg(0.1, 0.15, 1.7), look=(-0.2, 0.0),
               handL=(0.7, 1.6, 1.2), handR=(-0.8, 1.8, 1.1), stick=dict(hand='R', dir=(0.1, 0.2, 0.97), grip=3.0))),
        (32, P(lean=0.55, hip=(0, None, 0.0), L=leg(1.35, 0.15, 1.5), R=leg(0.1, 0.15, 1.65), stick=carry(0.0, 2.4))),
        (40, P(stick=carry(0.0))),
    ])
    # ── directional reactions (choreo picks by the direction of the impulse) ──
    # pushed from BEHIND: lurch forward, catch on the knees and gloves
    knees = dict(hip=(0, 1.75, 0.55), hipRot=(0.35, 0.0, 0.0), lean=0.55, look=(-0.5, 0.0),
                 L=leg(0.1, 0.2, 1.9, ankle=-0.3), R=leg(0.15, 0.22, 1.95, ankle=-0.3),
                 handL=(0.9, 0.45, 2.3), handR=(-0.9, 0.45, 2.2), stick=dict(hand='R', dir=(-0.2, 0.1, -0.97), grip=3.0))
    A('hit_stumble_fwd', [
        (0, P(stick=carry(0.0))),
        (4, P(lean=1.15, hip=(0, None, 0.5), look=(-0.5, 0.0), L=leg(1.1, 0.25, 1.6), R=leg(0.2, 0.3, 0.3, ankle=-0.2),
              handL=(1.0, hipY + 0.2, 2.0), handR=(-1.0, hipY + 0.4, 1.9), stick=dict(hand='R', dir=(-0.2, 0.2, -0.95), grip=3.2))),
        (11, P(lean=0.9, hip=(0, None, 0.3), L=leg(0.9, 0.25, 1.4), R=leg(0.8, 0.3, 1.3), stick=carry(0.0, 2.6))),
        (22, P(stick=carry(0.0))),
    ])
    A('hit_fall_fwd', [
        (0, P(stick=carry(0.0))),
        (4, P(lean=1.25, hip=(0, None, 0.6), look=(-0.6, 0.0), L=leg(1.2, 0.25, 1.7), R=leg(0.1, 0.3, 0.3, ankle=-0.3),
              handL=(1.0, hipY - 0.2, 2.3), handR=(-1.0, hipY - 0.1, 2.2), stick=dict(hand='R', dir=(-0.2, 0.15, -0.97), grip=3.2))),
        (10, P(**knees)),
        (16, P(**dict(knees, hip=(0, 1.55, 0.7), hipRot=(0.5, 0.0, 0.05), handL=(0.95, 0.35, 2.5), handR=(-0.95, 0.35, 2.4)))),
        (24, P(**dict(knees, hip=(0, 1.6, 0.65), hipRot=(0.45, 0.0, 0.0)))),
    ])
    A('getup_knees', [
        (0, P(**dict(knees, hip=(0, 1.6, 0.65), hipRot=(0.45, 0.0, 0.0)))),
        (10, P(lean=0.9, hip=(0, 2.1, 0.4), look=(-0.3, 0.0), L=leg(1.5, 0.2, 1.6), R=leg(0.2, 0.25, 1.9, ankle=-0.3),
               handL=(0.8, 1.2, 1.6), handR=(-0.8, 1.3, 1.5), stick=dict(hand='R', dir=(-0.1, 0.3, -0.95), grip=3.0))),
        (20, P(lean=0.6, L=leg(0.8, 0.2, 1.2), R=leg(0.6, 0.2, 1.0), stick=carry(0.0, 2.4))),
        (28, P(stick=carry(0.0))),
    ])
    # pushed SIDEWAYS: the near leg buckles, he goes down on his hip and rolls
    # onto his back (the getup's start), gloves out to break the fall
    down0 = dict(lean=0.1, hipRot=(-1.4, 0.0, 0.12), hip=(0, 0.7, -1.45), look=(0.45, 0.2), L=leg(0.6, 0.25, 0.5), R=leg(0.9, 0.2, 1.1), **down_arms)

    def side_fall(s):
        # s = +1: falls to HIS LEFT (+X; pushed from his right), -1: to his right
        o, i = ('L', 'R') if s > 0 else ('R', 'L')  # the leg on the falling side / the other
        k1 = P(lean=0.3, roll=s * 0.35, yaw=-s * 0.2, hipRot=(0.0, 0.0, s * 0.35), hip=(s * 0.5, None, 0.0), look=(-0.3, s * 0.3),
               handL=(1.6, hipY + 0.9, 0.4), handR=(-1.6, hipY + 1.0, 0.4), stick=dict(hand='R', dir=(-0.3, 0.35, -0.89), grip=3.0))
        k1[o] = leg(0.6, 0.05, 1.3)
        k1[i] = leg(0.2, 0.55, 0.3)
        k2 = P(lean=0.2, roll=s * 0.3, hipRot=(-0.3, 0.0, s * 1.0), hip=(s * 1.0, 1.25, -0.2), look=(0.0, s * 0.4),
               handL=(1.4 if s > 0 else 1.2, 0.5, 0.6), handR=(-1.2 if s > 0 else -1.4, 1.2, 0.4), stick=dict(hand='R', dir=(-0.2, -0.2, 0.95), grip=3.1))
        k2[o] = leg(0.9, 0.1, 1.2)
        k2[i] = leg(0.5, 0.35, 0.6)
        k3 = P(lean=0.15, hipRot=(-0.8, 0.0, s * 1.2), hip=(s * 1.2, 0.8, -0.6), look=(0.3, s * 0.3), **down_arms)
        k3[o] = leg(0.7, 0.2, 0.8)
        k3[i] = leg(0.8, 0.25, 1.0)
        return [(0, P(stick=carry(0.0))), (4, k1), (10, k2), (16, k3), (26, P(**down0))]
    A('hit_fall_side_L', side_fall(1))
    A('hit_fall_side_R', side_fall(-1))
    # (the free glove on the glass beside his head: any nearer and the forearm lies across his face)
    glass = dict(handL=(1.5, hipY + 1.95, 0.95), handR=(-0.95, hipY + 2.35, 1.15), stick=dict(hand='R', dir=(0.1, 0.95, 0.25), grip=3.6))
    A('pinned_boards', [
        (0, P(stick=carry(0.0))),
        (3, P(lean=-0.05, roll=0.1, look=(0.1, 0.9), L=leg(0.45, 0.2, 0.8), R=leg(0.45, 0.2, 0.8), hip=(0, None, 0.25), **glass)),
        (15, P(lean=0.0, roll=0.06, look=(0.15, 0.85), L=leg(0.5, 0.22, 0.9), R=leg(0.48, 0.2, 0.85), hip=(0, None, 0.3), **glass)),
        (22, P(lean=0.05, roll=0.08, look=(0.1, 0.8), L=leg(0.5, 0.22, 0.9), R=leg(0.5, 0.2, 0.9), hip=(0, None, 0.28), **glass)),
        (30, P(stick=carry(0.0))),
    ])

    # ── the linesman (a skater rig in stripes, no stick: rink3dRenderer hides it) ──
    # arms relaxed at his sides while he skates / waits; the drop: square up over
    # the dot, bend, the puck held out low in the right hand, release, straighten
    no_stick = dict(stick=dict(hand='R', dir=(0.0, 1.0, 0.0), grip=0.2))
    arms = lambda f, sw: (f, P(lean=0.35, look=(-0.1, 0.0), handL=(0.95 + sw, hipY + 0.55, 0.35), handR=(-0.95 + sw, hipY + 0.55, 0.35), **no_stick))  # noqa: E731
    A('official_arms', [arms(0, 0.0), arms(15, 0.04), arms(30, 0.0)])
    A('official_drop', [
        (0, P(lean=0.4, handL=(0.95, hipY + 0.55, 0.35), handR=(-0.95, hipY + 0.55, 0.35), **no_stick)),
        (6, P(lean=0.95, look=(-0.6, 0.0), L=leg(0.9, 0.3, 1.3), R=leg(0.9, 0.3, 1.3),
              handL=(0.7, hipY - 0.1, 0.9), handR=(-0.15, hipY - 0.3, 1.9), **no_stick)),
        (8, P(lean=1.0, look=(-0.65, 0.0), L=leg(0.95, 0.3, 1.35), R=leg(0.95, 0.3, 1.35),
              handL=(0.7, hipY - 0.1, 0.9), handR=(-0.1, hipY - 0.55, 2.0), **no_stick)),
        (14, P(lean=0.7, look=(-0.3, 0.0), L=leg(0.7, 0.3, 1.0), R=leg(0.7, 0.3, 1.0),
               handL=(0.9, hipY + 0.4, 0.4), handR=(-0.9, hipY + 0.3, 0.8), **no_stick)),
        (22, P(lean=0.35, handL=(0.95, hipY + 0.55, 0.35), handR=(-0.95, hipY + 0.55, 0.35), **no_stick)),
    ])
    # the linesmen part a fight: in between the two men, both arms out and pushing
    sep = lambda f, push: (f, P(lean=0.55 + push * 0.1, look=(-0.15, 0.0), handL=(0.75, hipY + 1.55, 1.7 + push * 0.3), handR=(-0.75, hipY + 1.5, 1.75 + push * 0.3), **no_stick))  # noqa: E731
    A('official_separate', [sep(0, 0.0), sep(10, 1.0), sep(20, 0.3), sep(30, 0.0)])

    # ── fights (upper body over the skating legs; gloves off, the renderer hides
    #    the stick and drops gloves + stick on the ice as props). Two men face to
    #    face ~2.6 ft apart (the sim's locked gap): his man's sweater is ~2 ft in
    #    front of him at chest height. Key poses: video mocap from Pexels boxing
    #    footage was tried and not usable (docs/MOCAP-PIPELINE.md, fights). ──
    guard = lambda f, sw, bob: (f, P(lean=0.3 + bob, yaw=-0.2, look=(-0.2, 0.1), shrugL=0.1, shrugR=0.1,  # noqa: E731
                                     handL=(0.35 + sw, hipY + 2.15, 1.25), handR=(-0.45 + sw, hipY + 2.0, 0.8), **no_stick))
    A('fight_stance', [guard(0, 0.0, 0.0), guard(12, 0.12, 0.05), guard(24, 0.0, 0.0), guard(36, -0.12, 0.05), guard(48, 0.0, 0.0)])
    A('fight_drop', [
        (0, P(stick=carry(0.0))),
        (5, P(lean=0.45, look=(-0.3, 0.0), handL=(1.25, hipY + 0.35, 0.7), handR=(-1.25, hipY + 0.3, 0.7), **no_stick)),
        (9, P(lean=0.4, look=(-0.2, 0.0), handL=(1.1, hipY + 0.55, 0.5), handR=(-1.1, hipY + 0.5, 0.5), **no_stick)),
        guard(18, 0.0, 0.0),
    ])
    # the grab: left fist full of his sweater, the right cocked by the ear
    grab = lambda f, pull, cock: (f, P(lean=0.32, yaw=-0.25 - cock * 0.1, roll=-0.04, look=(-0.15, 0.05),  # noqa: E731
                                       handL=(0.2, hipY + 1.7 - pull * 0.1, 1.95 - pull * 0.3), handR=(-0.75, hipY + 2.1 + cock * 0.1, 0.3 - cock * 0.15), **no_stick))
    A('fight_grab', [grab(0, 0.0, 0.0), grab(10, 0.7, 0.5), grab(20, 0.2, 0.2), grab(30, 0.0, 0.0)])
    # the overhand right: load back, drive the right shoulder through, over his grip arm
    A('fight_punch_R', [
        grab(0, 0.0, 0.0),
        (5, P(lean=0.3, yaw=-0.4, look=(-0.15, 0.1), handL=(0.2, hipY + 1.65, 1.8), handR=(-0.85, hipY + 2.3, -0.1), **no_stick)),
        (8, P(lean=0.5, yaw=0.35, roll=0.1, look=(-0.2, -0.1), shrugR=0.15, handL=(0.25, hipY + 1.6, 1.6), handR=(0.05, hipY + 2.3, 2.5), **no_stick)),
        (12, P(lean=0.48, yaw=0.25, roll=0.06, look=(-0.2, -0.05), handL=(0.25, hipY + 1.6, 1.65), handR=(0.1, hipY + 2.0, 2.2), **no_stick)),
        grab(21, 0.2, 0.0),
    ])
    # a short left: let go of the sweater, jab up the middle, grab on again
    A('fight_punch_L', [
        grab(0, 0.0, 0.0),
        (4, P(lean=0.32, yaw=0.05, look=(-0.15, 0.0), handL=(0.55, hipY + 2.05, 0.7), handR=(-0.75, hipY + 2.15, 0.3), **no_stick)),
        (7, P(lean=0.45, yaw=-0.35, roll=-0.06, look=(-0.2, 0.05), shrugL=0.15, handL=(0.0, hipY + 2.3, 2.45), handR=(-0.7, hipY + 2.1, 0.45), **no_stick)),
        (11, P(lean=0.4, yaw=-0.28, look=(-0.15, 0.0), handL=(0.15, hipY + 2.0, 2.1), handR=(-0.75, hipY + 2.1, 0.35), **no_stick)),
        grab(19, 0.0, 0.0),
    ])
    # hit: the head snaps back and away, the shoulders follow, he hangs on
    A('fight_hit_react', [
        grab(0, 0.0, 0.0),
        (4, P(lean=0.08, yaw=0.3, roll=0.15, look=(0.35, 0.35), handL=(0.3, hipY + 1.75, 1.75), handR=(-0.9, hipY + 1.9, 0.5), **no_stick)),
        (10, P(lean=0.18, yaw=0.12, roll=0.07, look=(0.12, 0.15), handL=(0.25, hipY + 1.7, 1.85), handR=(-0.8, hipY + 2.0, 0.4), **no_stick)),
        grab(18, 0.0, 0.0),
    ])
    # the clinch: tied up, heads down, both arms wrapped over his shoulders, swaying
    clinch = lambda f, sw: (f, P(lean=0.62, yaw=sw * 0.15, roll=sw * 0.06, look=(-0.45, 0.25),  # noqa: E731
                                 handL=(-0.05 + sw * 0.1, hipY + 2.0, 1.95), handR=(0.35 + sw * 0.1, hipY + 1.85, 1.85), **no_stick))
    A('fight_clinch', [clinch(0, 0.0), clinch(15, 1.0), clinch(30, 0.0), clinch(45, -1.0), clinch(60, 0.0)])

    # ── celebrations ──
    fist_stick = dict(hand='L', dir=(-0.3, 0.6, -0.74), grip=3.2)
    fist = lambda f, y, z, lift: (f, P(lean=0.4, look=(-0.2, 0.0), handR=(-0.75, hipY + y, z), handL=(0.9, hipY + 0.45, 1.3),
                                       stick=fist_stick, L=leg(0.55 + lift, 0.15, 0.9 + lift * 1.6), R=leg(0.5, 0.18, 0.85)))
    A('celly_fistpump', [
        (0, P(stick=carry(0.0))),
        fist(6, 1.9, 0.8, 0.0), fist(10, 0.45, 1.25, 0.55), fist(16, 1.8, 0.8, 0.1), fist(21, 0.5, 1.2, 0.5), fist(30, 1.2, 0.9, 0.0),
        (40, P(stick=carry(0.0))),
    ])
    up = lambda f, dy, sway: (f, P(lean=0.1, look=(-0.45, 0.0), hip=(0, rig.H - 0.35 + dy, 0), L=leg(0.3, 0.14, 0.55), R=leg(0.3, 0.14, 0.55),
                                   handR=(-0.55 + sway, hipY + 3.1, 0.5), handL=(0.8 + sway, hipY + 2.95, 0.45),
                                   stick=dict(hand='R', dir=(0.15 + sway * 0.3, -0.95, 0.2), grip=4.4)))
    A('celly_armsup', [(0, P(stick=carry(0.0))), up(8, 0.15, 0.0), up(16, 0.0, 0.15), up(26, 0.08, -0.12), up(38, 0.0, 0.0), (50, P(stick=carry(0.0)))])
    hug = lambda f, dy: (f, P(lean=0.45, look=(-0.1, 0.35), hip=(0, rig.H - 0.55 + dy, 0), L=leg(0.45, 0.2, 0.85), R=leg(0.45, 0.2, 0.85),
                              handL=(0.25, hipY + 1.95, 1.75), handR=(-0.3, hipY + 1.9, 1.8),
                              stick=dict(hand='R', dir=(0.05, -0.7, -0.7), grip=4.2)))
    A('celly_hug', [(0, P(stick=carry(0.0))), hug(8, 0.0), hug(16, 0.12), hug(24, 0.0), hug(32, 0.1), hug(44, 0.0), (60, P(stick=carry(0.0)))])

    # ── broadcast moments ──
    lap = []
    for f, pose in stride_keys():
        s = math.sin(f / 24 * 2 * math.pi)
        pose = dict(pose)
        pose['lean'] = 0.45
        pose['handL'] = (1.25 + 0.2 * s, hipY + 2.9, 0.4)
        pose['look'] = (-0.2, 0.7)
        pose['stick'] = dict(hand='R', dir=(-0.35, 0.5, -0.8), grip=3.4)
        pose['handR'] = (-0.7, hipY + 0.35, 1.2)
        lap.append((f, pose))
    A('rookie_lap', lap)
    sal = lambda f, sway, look: (f, P(lean=0.12, look=(-0.35, look), hip=(0, None, 0), L=leg(0.3, 0.15, 0.5), R=leg(0.3, 0.15, 0.5),
                                      handR=(-0.4 + sway, hipY + 3.0, 0.75), handL=(0.95, hipY + 0.2, 0.6),
                                      stick=dict(hand='R', dir=(0.1 + sway * 0.4, -0.97, 0.15), grip=4.5)))
    A('salute', [(0, P(stick=carry(0.0))), sal(12, 0.0, -0.4), sal(26, 0.2, 0.0), sal(40, -0.15, 0.4), sal(52, 0.0, 0.1), (60, sal(60, 0.0, 0.0)[1])])
    seat = dict(hip=(0, 1.95, -0.25), L=leg(1.45, 0.2, 1.45, ankle=0.0), R=leg(1.45, 0.2, 1.45, ankle=0.0),
                handR=(-0.1, 3.0, 1.3), handL=(0.15, 2.7, 1.3), stick=dict(hand='R', dir=(0.02, 0.97, -0.22), grip=3.1))
    A('bench_standup', [
        (0, P(lean=0.25, look=(-0.1, 0.0), **seat)),
        (10, P(lean=0.25, look=(-0.1, 0.0), **seat)),
        (22, P(lean=0.95, hip=(0, 2.35, 0.25), L=leg(1.25, 0.2, 1.6), R=leg(1.25, 0.2, 1.6),
               handR=(-0.2, 3.2, 1.6), handL=(0.2, 2.9, 1.7), stick=dict(hand='R', dir=(0.0, 0.97, -0.22), grip=3.1))),
        (32, P(lean=0.4, L=leg(0.4, 0.15, 0.6), R=leg(0.4, 0.15, 0.6), stick=carry(0.0, 2.4))),
        (40, P(stick=carry(0.0))),
    ])

    # ── the scorer's celebrations (celly.py: solved on every frame, not keyed pose to pose) ──
    import celly
    celly.author(arm, lambda n, keys: author_fks(arm, n, keys), lambda n: (ONLY is None or n in ONLY) and n not in SKIP, REPORT)

    # ── video mocap (scripts/blender/mocap/*.json, docs/MOCAP-PIPELINE.md) ──
    import mocap
    mocap.author_all(arm, lambda n, keys: author_fks(arm, n, keys), lambda n: (ONLY is None or n in ONLY) and n not in SKIP)


def goalie_clips(arm):
    A = lambda n, k: author(arm, n, k, True)
    hipY = rig.H - 0.55

    def G(**kw):
        d = dict(lean=0.45, L=leg(0.72, 0.3, 1.0), R=leg(0.72, 0.3, 1.0),
                 handL=(1.2, hipY + 0.75, 1.25), handR=(-1.0, hipY + 0.45, 1.25),
                 stick=dict(hand='R', dir=(-0.14, 0.5, -0.12), grip=2.0, yaw=0.05))
        d.update(kw)
        return d
    fly = lambda **kw: G(lean=0.14, hip=(0, 1.35, 0), L=leg(0.3, -0.1, 1.62, splay=1.15), R=leg(0.3, -0.1, 1.62, splay=1.15),
                         handL=(1.3, 2.3, 1.4), handR=(-1.1, 2.0, 1.4), stick=dict(hand='R', dir=(-0.1, 0.55, -0.35), grip=1.9, yaw=0.05), **kw)
    A('g_stance', [(0, G()), (30, G(lean=0.48, hip=(0.04, None, 0), handL=(1.22, hipY + 0.78, 1.25))), (60, G())])
    A('g_butterfly', [(0, G()), (4, fly()), (20, fly()), (30, G())])
    A('g_glove_save', [
        (0, G()),
        (4, G(roll=0.28, lean=0.35, look=(-0.25, 0.55), handL=(1.95, hipY + 2.1, 1.35), L=leg(0.55, 0.45, 0.8), R=leg(0.85, 0.2, 1.25))),
        (12, G(roll=0.22, lean=0.4, look=(-0.1, 0.5), handL=(1.6, hipY + 1.6, 1.2), L=leg(0.6, 0.4, 0.9), R=leg(0.8, 0.22, 1.2))),
        (24, G()),
    ])
    A('g_blocker_save', [
        (0, G()),
        (4, G(roll=-0.25, lean=0.4, look=(-0.2, -0.5), handR=(-1.95, hipY + 1.3, 1.2),
              stick=dict(hand='R', dir=(0.2, 0.4, -0.3), grip=1.9, yaw=0.1), R=leg(0.55, 0.45, 0.8), L=leg(0.85, 0.2, 1.25))),
        (11, G(roll=-0.18, lean=0.42, handR=(-1.6, hipY + 0.9, 1.25), R=leg(0.6, 0.4, 0.9), L=leg(0.8, 0.22, 1.2))),
        (20, G()),
    ])
    A('g_pad_save', [
        (0, G()),
        (4, G(roll=0.2, lean=0.3, hip=(0.25, None, 0), look=(0.2, -0.4), R=leg(0.15, 1.05, 0.08, ankle=0.2), L=leg(1.0, 0.25, 1.75, splay=0.6),
              handL=(1.4, 2.6, 1.3))),
        (12, G(roll=0.18, lean=0.32, hip=(0.25, None, 0), look=(0.25, -0.35), R=leg(0.15, 1.0, 0.1, ankle=0.2), L=leg(1.0, 0.25, 1.75, splay=0.6),
               handL=(1.4, 2.5, 1.3))),
        (24, G()),
    ])
    A('g_scramble', [
        (0, fly()),
        (8, G(hipRot=(0.1, 0.0, 0.7), hip=(-1.0, 1.1, 0.2), lean=0.3, roll=-0.2, look=(0.0, -0.6),
              L=leg(0.2, 0.9, 0.2), R=leg(0.5, -0.2, 1.3, splay=0.5), handR=(-2.2, 1.0, 1.6), handL=(0.6, 2.4, 1.2),
              stick=dict(hand='R', dir=(-0.2, 0.25, -0.95), grip=1.9, yaw=0.3))),
        (22, G(hipRot=(0.15, 0.0, 0.85), hip=(-1.2, 0.95, 0.3), lean=0.35, roll=-0.25, look=(0.1, -0.7),
               L=leg(0.15, 1.0, 0.15), R=leg(0.45, -0.2, 1.2, splay=0.5), handR=(-2.4, 0.5, 1.9), handL=(0.8, 2.6, 1.0),
               stick=dict(hand='R', dir=(-0.3, 0.1, -0.95), grip=1.9, yaw=0.35))),
        (32, fly()),
        (40, G()),
    ])
    sad = lambda look, dy=0.0: G(lean=0.2, look=look, hip=(0, rig.H - 0.4 + dy, 0), L=leg(0.2, 0.15, 0.35), R=leg(0.2, 0.15, 0.35),
                                 handR=(-0.75, hipY - 0.1, 1.0), handL=(0.8, hipY + 0.05, 0.9),
                                 stick=dict(hand='R', dir=(-0.1, 0.15, -0.98), grip=1.8, yaw=0.0))
    A('g_dejected', [(0, G()), (10, sad((0.75, 0.0))), (24, sad((0.8, 0.1), -0.03)), (38, sad((0.55, 0.65))), (50, sad((0.6, -0.5))), (60, sad((0.75, 0.0)))])


def author_all(arm, goalie):
    arm.animation_data_create()
    if goalie:
        goalie_clips(arm)
    else:
        skater_clips(arm)
        write_report()
