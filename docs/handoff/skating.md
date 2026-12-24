# Handoff: the skating core (team job 2)

Files: `src/render3d/motion/`. Switch: `Rink3dRenderer.skatingCore` (harness `?core=0|1`). Status is at the bottom.

## The choice

**What EA and the NHL show.** At the wide camera a skater reads by his legs and the line of his back. A driving man is low, one
leg straight out behind and to the side, the other folded under his chest, his weight on that one. Then the free leg comes
back low and he is on one skate again. A gliding man stands taller on two still skates. A stopping man sits back behind
skates turned across his path. Each of these is one whole-body shape, held long enough to see, and no two men are in it at once.

**Why ours cannot.** Nobody owns the pose. The stride is sampled, then the carriage, the lean, the brace, the torso settle, the
level hips, the foot lock, the skate turn, the ankle fit and a blend each re-solve part of it. Every one pulls toward a mean,
so a leg that should be straight ends at 60 degrees of knee and every trunk ends near 45. All ten men share the cycle.

**Three ways to rebuild.**
1. Blender clips on the old layers. Quick to start, but the same layers would average the new clips too, and a clip has one
   speed, one body size and one curve: feet slide everywhere else.
2. A large clip library with motion matching. Needs capture we do not have, looked bad on our rig (20 Dec), and the learned
   kind is patented.
3. **One authored movement in ice space, sampled for the whole body (chosen).** The key poses are written as what a coach
   sees: where each skate is on the ice, how straight the leg is, how high the hips, where the weight, how the back and
   shoulders lie. They are data (`moves.ts`), keyed like a clip. The rig is solved to them once, at the end, and nothing
   after it touches the body. The leg length is a key, so full extension IS full extension on a tall man and a short one, at any
   speed. The skate's direction is not a key: it is read from its real path over the ice, so it cannot skid. Lean is not a
   key either: it is the sim's acceleration. The officials' stride proved the method.

Pushes are events, not a cycle. A push starts when the man needs speed and keeps the size it started with, so nothing
fades to half a stride, and two men are never in step. Authored in code rather than Blender because feet, size and speed
have to be exact at run time. Whole-body actions (shots, celebrations) are still best made as Blender clips and plug in below.

## How an action plugs in

The core owns **hips, legs, skates, spine, chest, neck, head** of every skater in play. An action never writes those
bones itself. The arms and stick stay with the clip and the settled hold, as today. There are four ways in, smallest first.

**1. An upper-body clip** (`mask: 'upper'` in `animCatalog.ts`; most shots, passes, dekes). Nothing to change: play it with
`layer.play(name)` as now. The core keeps skating underneath and gives the clip the trunk by its fade weight. The trunk is
blended as directions in the skater's own frame, so the clip's chest ends up where you authored it whatever the hips do.
The clip's own hips turn (`hips` rotation) is taken as the pelvis turn, up to 60 degrees.

**2. The same, plus what the legs must do under it.** Add a row to `ACTION_PLUGS` (`src/render3d/motion/plugs.ts`):

```ts
shot_wrist: {
  legs: 'set',              // 'skate' keep striding | 'set' finish the push, then glide on two edges | 'clip' see 3
  ask: (t, contact, args) => ({ // clip seconds, its contact time, { strength 0..1, variant, aim }
    drop: 0.25,             // ft lower
    ahead: 0.2, side: -0.3, // weight moved, ft (+ahead = the way he faces, +side = his BLADE side)
    lean: 0.1, turn: 0.3,   // trunk pitch and turn added, rad (+turn = toward the blade side)
    hips: 0.5,              // the pelvis turned, apart from `turn`, rad
    width: 0.2,             // skates further apart, ft
    lead: -0.6,             // which skate leads: -1 the far one .. +1 the blade-side one
    kick: 0.5,              // a skate off the ice behind him (follow-through): +1 the blade-side one, -1 the far one
  }),
}
```
`args` is fixed when the clip starts: `layer.play(name, { args: { strength, variant, aim } })`. Every field is optional and is multiplied by the clip's fade weight. The core turns it into a pose with both skates still on
the ice and still running along their edges.

**3. A whole-body clip** (`mask: 'full'`; one-knee shots, celebrations, falls, get-ups). `legs: 'clip'` (the default for a full
clip). The core steps aside over the clip's fade in and takes the man back over its fade out from the pose he is in. Author the
feet on the ice at y = 0 and in the man's own frame; the old foot lock still runs under these.

**4. A whole body keyed in code** (`swingPose.ts` + `keyRig`). `pose.swingW` counts like a full clip's fade: the core keeps
`1 - swingW` of him, `keyRig` writes last, and nothing re-solves him after it. Keep `swingW` continuous.

Rules that hold for all four: author **left-handed** (blade on his left, +X); right shots are mirrored after. Mark the contact
frame in the catalogue. Do not add your own lean for speed or turning, because the core has already done it. To try a clip:
`?core=1` in the harness, and `scripts/dev/render3d-harness/skate-lab.mjs --play=<clip>` puts one man on a path and plays it.

Read-only, for timing your action to his feet: `core.read(rig)` gives `{ support: 'L'|'R'|'both', push: 0..1, need: 0..1, move }`.

## Status (2026-12-24, end of round 1)

**The core is behind a switch: `?core=1` (`skatingCore` in rink3dRenderer.ts), off by default.** It wins to the eye. It is still
jerkier than the old layers by the jank meter, and forearms cut into the chest more often; those two hold the switch.

Code: `src/render3d/motion/` (`core.ts` the solver, `moves.ts` key poses and pushes, `style.ts` body styles, `plugs.ts` how clips
plug in, `motion.test.ts`). The renderer's side is `coreFor()`. In `athlete.ts` the stick follows him through `coreSeat`,
`coreHip` and `coreTurn`, and comes across when he leans so the low hand keeps the shaft (not while he has the puck).

Widened for the wide camera (coordinator's notes): taller glide, lower hips and longer leg on a drive, recovery skate tucked, the
whole man carried onto his glide leg (`weaveFt`), shoulders against hips about his own spine (`counter`, scaled by `arms`: little
on the puck, full with one hand off), three short first steps, deeper stop, feet shifted when he stands (`idleS`).

Seed 3 unless said:

| | old | core |
|---|---|---|
| two men apart, joint angles, median, 79-89 s | 30.4 deg | 38.3 deg |
| same leg on the same beat (pure chance) | 2.6 (2.0) % | 22.8 (25.2) % |
| jank score, 3 x 20 s | 6.7 | 50.1 (34.1 before widening, 175.9 the first version) |
| of it, head spikes a skater-minute | 5.2 | 31.8 |
| forearm through torso (separate runs) | 0.14 % | 2.5 % (8 % of puck-carrying frames) |
| longest on two still feet, 3 x 20 s | 8.4 s | 2.3 s (22 spells over 1 s, old 14) |
| free arm at over 20 ft/s | 19 % | 23 % |

(The old legs barely move, so their low beat number is not a virtue.)

Tools: `ten-men.mjs` (old and new side by side, plus numbers; `--black=1` = black shapes on white), `core-trace.mjs` (worst jerks
in real play, with the core's state), `skate-lab.mjs` (one man on a path).

Next, in this order:
1. Forearms through the torso, on the puck first.
2. Jerks: head and blade. Hard sim braking (4107-4125 s) and men stepping over the boards (`arriving`).
3. Black shapes: the difference is plain while men drive; in a loose glide or a crowd it is still small.
4. Standing: the shift of feet to come under a second. Near a standstill 76 % of frames slide over 0.5 ft/s, old 26 %.
5. Look again at the lab strips (blade in a stop, carve), right shots, the second model; job 5's closer wide camera when it lands.
6. Then the switch, then the officials (`docs/handoff/officials.md`).

Known limit: every body in the renderer is one size, so "tall and short skate differently" is written (`styleFor(id, tall)`) but
cannot show yet. The float meter's "skate in the ice" reads ankle height and counts a boot tipped on its edge; the blade itself
is checked in `motion.test.ts`.
