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
The core is on in the harness too, and `scripts/dev/render3d-harness/skate-lab.mjs --play=<clip>` puts one man on a path and plays it.

Read-only, for timing your action to his feet: `core.read(rig)` gives `{ support: 'L'|'R'|'both', push: 0..1, need: 0..1, move }`.

## Status (2026-12-24, round 2)

**The core is on by default** (`skatingCore = true` in rink3dRenderer.ts). `?core=0` in the harness gives the old layers back.

Code: `src/render3d/motion/`: `core.ts` the solver, `moves.ts` key poses and pushes, `style.ts` body styles, `plugs.ts` how clips
plug in, `lastWord.ts` the last pass, `motion.test.ts`. The renderer's side is `coreFor()`.

**The last word (`lastWord.ts`).** Arms, stick and head were put right early and then moved again by later passes (the blend between
holds, sticks off the boards, goal gestures). `LastWord.step` now runs after all of them, for every man the core has: gloves and
elbows out of the chest with room for the loose sleeve, then stick, palms and head eased. Ordinary motion passes through untouched;
only a jump is spread over a few frames (`Eased`). A new pass that moves arms or stick must run BEFORE it.
- The core's own springs have caps too (`EASE` in core.ts), and a boot's tilt is eased.
- The blend between holds (`LiveBlend`) is skipped for men the core has; it lagged the arms behind the chest.
- `stickOffBoards` looks 0.14 s ahead and turns the stick round in good time, instead of whipping it.

**Stick carries (`skaterHabits.ts`).** `bladeAim`: off the puck every man lays his blade his own way, from in front to well out at
his side, turned a little toward the puck; working or near the puck it comes in front. The high carry comes down when he bends
(`coreLean`). A defender backing up in front of the carrier takes a hand off and holds the stick out at him (`guard`).
**Not done on purpose:** one hand with the stick trailing in a glide. Max's rule is both hands on, one off only in a full sprint or a
poke check, and `skaterHabits.test.ts` holds it. His call.

Seed 3 unless said, same base for both:

| | old | core |
|---|---|---|
| jank score, 3 x 20 s (hands, feet, head) | 8.61 | 5.51 |
| the same, seed 5 (never tuned on) | 4.62 | 8.65 |
| forearm in the chest, all / puck carriers (chest-probe) | 0.82 / 3.24 % | 0.79 / 0.17 % |
| forearm through torso (clip-through) | 0.14 % | 0.46 % |
| two men apart, joint angles, median (most alike 5 %), 79-89 s | 37.3 (18.7) deg | 38.4 (16.0) deg |
| the same, open play, 237-247 s | 32.5 (12.1) deg | 40.1 (18.1) deg |
| standing over 1 s on two still feet, 3 x 20 s | 0 | 0 |
| blade to puck at the shot, median / 90 % | 0.49 / 0.57 ft | 0.49 / 0.63 ft |
| blade past the boards round shots | 0.07 % | 0.36 % |
| skate skids over 3 ft/s / still skate slides | not remeasured / 8.65 % | 19.2 / 39.7 % |

Weak points, in this order:
1. Skates slide: `still-skate slide` is far above the old layers. "No foot sliding" is not met.
2. Knee and elbow spikes (12.5 and 14.1 a skater-minute). They are outside the score but they are there.
3. Seed 5's worst: men coming over the boards (`arriving`) and gliding into the faceoff (`relaxed>faceoff`).
4. `celly_point` (job 3) has the forearm in the chest for 60 of its 90 frames: most of what chest-probe still finds outside play.
5. `faceoff_crouch` has the stick through the thigh for 65 % of its frames, `pass` for 8 %.

Tools: `ten-men.mjs` (old and new side by side plus numbers; `--black=1`), `jerk-why.mjs` (what comes just before the jerks),
`chest-probe.mjs`, `man-film.mjs` (one man close up, strip and 60 fps film), `core-trace.mjs`, `skate-lab.mjs`.

Then the officials (`docs/handoff/officials.md`).

## For job 1: tall and short men

Every skater is one size today, so tall and short cannot show. What the core needs:
- One number per player, `tall` = his height over the middle man's, held to 0.94 - 1.06, from his real height in the player data and the
  same all game. The core already takes it: `styleFor(id, tall)` (tall men stride slower and stand taller). Nothing passes it yet.
- The bones scaled for real, and `rig.dims` with them. The core and `lastWord.ts` read leg, arm and stick lengths from `rig.dims`; a
  scale on the root alone would put skates and blade off the ice.
- Legs a little more than the back when tall. Gloves, skates, helmet and puck stay one size. Stick length with him (`dims.stickLen`).
- Per-body sleeves and sweater must follow, or the room for the sleeve (`SLEEVE_ROOM`, `GLOVE_ROOM` in lastWord.ts) is wrong.
