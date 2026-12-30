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

## Status (2026-12-24, rounds 3 and 4)

**The core is on by default** (`skatingCore = true` in rink3dRenderer.ts). `?core=0` in the harness gives the old layers back.

Code: `src/render3d/motion/`: `core.ts` the solver, `moves.ts` key poses and pushes, `style.ts` body styles, `plugs.ts` how clips
plug in, `lastWord.ts` the last pass, `motion.test.ts`. The renderer's side is `coreFor()`.

**The last word (`lastWord.ts`).** Arms, stick and head were put right early and then moved again by later passes (the blend between
holds, sticks off the boards, goal gestures). `LastWord.step` now runs after all of them, for every man the core has: gloves and
elbows out of the chest with room for the loose sleeve, then stick, palms and head eased. Ordinary motion passes through untouched;
only a jump is spread over a few frames (`Eased`, `EasedPose`). From round 3 it also
eases trunk turns (passes, receptions and tie-ups flipped his chest 70 degrees in a frame) and runs in tie-ups too, not only when the core has him. A new pass that moves arms or stick must run BEFORE it.
- The core's own springs have caps too (`EASE` in core.ts), and a boot's tilt is eased.
- The blend between holds (`LiveBlend`) is skipped for men the core has; it lagged the arms behind the chest.
- `stickOffBoards` looks 0.14 s ahead and turns the stick round in good time, instead of whipping it.

**Stick carries (`skaterHabits.ts`).** `bladeAim`: off the puck every man lays his blade his own way, from in front to well out at
his side, turned a little toward the puck; working or near the puck it comes in front. The high carry comes down when he bends
(`coreLean`). A defender backing up in front of the carrier takes a hand off and holds the stick out at him (`guard`).
**Not done on purpose:** one hand with the stick trailing in a glide. Max's rule is both hands on, one off only in a full sprint or a
poke check, and `skaterHabits.test.ts` holds it. His call.

**The ice lock (`skate()` in core.ts, round 3).** The pose only gives each skate a goal. On the ice a blade moves along its own length
and nowhere else (`ICE.slip` ft/s of creep); its heading steers it back toward the goal; what is left over is `held`, given back in the
air. Held too far, a gliding skate is picked up and set down (`round`) and a push lets go early (`letGo`). A man who is all but still
stands on his skates where they are (`pin`) and steps. Stops are the exception: they skid, as they should. The leg's reach is
settled before the lock; nothing after it may pull the skate about.

**Body styles (`style.ts`)** come from the player: `src/domain/bodyBuild.ts` gives skating, strength and height (-1..1), carried as `build`
on the label (live games, highlight tapes, saved clips; older clips lack it and fall back to the id). `?build=0` turns it off.

**A correction.** Round 2's row "planted skate sliding 39.7 against 8.7 %" was mislabelled. It is the meter's `still-skate slide`: only
men whose body moves under 1.5 ft/s, any movement of the ankle over 0.5 ft/s. Sideways sliding while skating is `slip-probe.mjs`.

Same base for both, seed 3 unless said (the base changed since round 2: job 3's passes and receptions):

| | old | core, round 3 |
|---|---|---|
| blade sideways over 3 ft/s while skating (slip-probe) | 15.2 % | 3.1 % without stops, 9.5 % with |
| the same over 1 ft/s | 31.4 % | 8.3 % without stops, 15.3 % with |
| still-skate slide, seed 3 / seed 5 | 5.3 / 18.9 % | 7.9 / 26.0 % |
| ankle skid over 3 ft/s (jank meter), seed 3 / seed 5 | 14.6 / 13.7 % | 17.0 / 18.5 % |
| jank score, seed 3 / seed 5 | 59.4 / 69.5 | 10.2 / 10.9 |
| knee jerks a skater-minute, seed 3 / seed 5 | - / 1.6 | 4.5 / 5.2 |
| elbow jerks, seed 3 / seed 5 | - / 47.4 | 8.6 / 11.7 |
| forearm in the chest, all / puck carriers | 0.96 / 10.0 % | 0.56 / 2.0 % |
| two men apart, 79-89 s, median (most alike 5 %) | 34.3 (10.5) deg | 37.6 (18.9) deg |

### Round 4 (men who stand, tie-ups, stops)

**What slow men were doing.** Open play, not bench step-ons or faceoffs: a planted boot rolling with the shin (the ankle swings), a skate
still coming home as he stops, tie-ups on the old layers. Now: a planted boot keeps its edge (`Leg.tip`), a skate in the air when he
slows becomes a step (up, over, down; the heel comes down over the step), a skate far out of place is stepped, not dragged, and
`tieStance.ts` pins the skates of men tied up and hands them back to the core where they stand. A hockey stop needs a real loss of
speed (`CORE.stopLost`). `skate-split.mjs` splits the meter's skid and slide by cause; "knocked down" is men lying or falling.

Same base, jank meter's rules (old = `?core=0`):

| | seed 5 old / core | seed 3 old / core | seed 11 old / core |
|---|---|---|---|
| still-skate slide % | 18.7 / 11.0 | 22.0 / 9.5 | 27.6 / 27.4 (men still on their feet: 17.2 / 14.7) |
| ankle skid % | 14.6 / 14.9 | 11.6 / 13.3 | 14.7 / 16.6 |
| of that, the blade itself sideways | 10.6 / 1.1 | 9.2 / 0.9 | 10.3 / 1.1 |
| jank score | 57.8 / 28.2 | 59.4 / 31.8 | - |

The jank score was 10 in round 3. The rise is hands, elbows and blade in passes: `lastWordFor` gives a passer's hands a shooter's speed
(commit 6b2de86e, job 3). Slip probe, blade sideways over 3 ft/s: old 16.3 %, core 2.2 % without stops, 7.0 % with.
Forearm through the torso 0.62 % of skater-frames (seed 3).

Open, in this order:
1. "Skates across, not braking", 1.7 to 3.0 %: tails of stops. Unexplained part of the skid; not removed.
2. Men twice share a beat a little more often than chance; not measured again this round.

Tools: `pass-trace.mjs` (each pass: throw of blade and hand, blade to puck at the release), `ten-men.mjs` (old and new side by side plus numbers; `--black=1`), `jerk-why.mjs` (what comes just before the jerks),
`chest-probe.mjs`, `slip-probe.mjs`, `man-film.mjs` (one man close up, strip and 60 fps film), `core-trace.mjs`, `skate-lab.mjs`.

Officials: `docs/handoff/officials.md`.

## Round 5 (24 December): passes, the bench, getting up

- **Passes.** The pass pose asks the blade to jump 1 to 2 ft in a frame; the shooter's speed limit let it. See `actions.md` (PassWord).
  `pass-trace.mjs --seed=3 --n=24`: hardest throw of the blade, median 964 to 280 m/s2; blade to the drawn puck at the release within 0.5 ft
  in 20 of 24 (the others 0.6, 1.1, 1.3 and 3.5 ft; why was not looked into).
- **Tie-ups.** The merge had brought back `watch: !!pose.netTie`, taken out in round 3: arms jumped (1318 m/s2). Out again.
- **To the bench.** A departing man had all of his speed in one frame, whichever way he was going (`leave()` in the renderer: from the
  speed he has, 48 ft/s2 at most). And a cut push's raised heel dropped in one frame if he skated off mid-step: it has its own clock
  (`Leg.heel`). Seed 5: worst foot 980 to 335, seventeen spikes over 1.2 x the limit to two.
- **Down and getting up.** One of his skates was under the ice in 45 % of the frames (to 0.7 ft); `skatesOnIce` (tieStance.ts, harness
  `?icefloor=0`) folds the leg until it is on it. His slide as he rises is the sim's: he is drawn within 0.3 ft of it.
  Seed 11's slide number did not move (27.4 to 27.7 %, knocked down 12.7 to 12.2): most of it is men still falling or lying, legs drawn under them.
- Jank score seed 3: 38.3 at the start of the round, 8.9 now. Seed 5: 28.2 at the end of round 4, 9.9 now.

What of this touches arms and hands, for job 6: `lastWord.ts` (caps on hands, blade and stick; steer in a pass), `lastWordFor` in the
renderer (`fast`, `watch`, `pass`), nothing else. Left in arms, seed 3: elbow 12.4 spikes a minute, `skating hold_two` to 348 m/s2 at the forearm,
`switch +pass` 300 at the blade.

## For job 1: tall and short men

Every skater is one size today, so tall and short cannot show. What the core needs:
- His height is already passed for style: `build.tall` (-1..1) on the label (`src/domain/bodyBuild.ts`); tall men stride slower and stand taller.
- The bones scaled for real, and `rig.dims` with them. The core and `lastWord.ts` read leg, arm and stick lengths from `rig.dims`; a
  scale on the root alone would put skates and blade off the ice.
- Legs a little more than the back when tall. Gloves, skates, helmet and puck stay one size. Stick length with him (`dims.stickLen`).
- Per-body sleeves and sweater must follow, or the room for the sleeve (`SLEEVE_ROOM`, `GLOVE_ROOM` in lastWord.ts) is wrong.

## Round 6 (24 December): what a seek leaves behind

Every replay is a seek (`seekFraction`). Two things went wrong there.

- **Memory of the old place.** `forgetBodies()` in rink3dRenderer.ts is now the ONE place where a man's past is dropped: the maps kept per man, what his
  pose keeps from frame to frame (`BODY_PAST`), `AthleteRig.forget()`, the core, the tie stance, the last word, the foot lock and the puck. If you add
  anything that remembers a man from frame to frame, add it there: `seekForgets.test.ts` fails when a map kept per man is missing.
- **Everybody started from a stand.** A seek set every speed to 0 and the whole picture lurched while the men were pulled up to the game's speed.
  `putDown()` now starts them at the speed the tape has them at (`startSpeed.ts`).
- Where a man is in his beat comes from who he is (`seedOf`), not from which body he got.
- A man coming over the boards has his own speed (`HOP_SPEED`), not that of the man who had his body before.

Measure: `seek-clean.mjs` plays the same moment on a fresh page and again after play elsewhere, and counts the jerks after the cut.
Still open: hands and stick differ by up to a foot or two between two visits (the choice of the top hand's seat, job 6's code), and a passer
caught mid-pass by up to 5 ft.

## Round 7 (24 December): men off the bench, the lance, variety

- **Off the bench.** A man over the boards was yanked to his place in the play (23 to 40 ft/s). `pose.join` in rink3dRenderer.ts now lets him skate up to
  it; for about a second he is a few feet behind the sim's spot.
- **Stick straight out in front.** `bladeAim` in skaterHabits.ts never goes under 0.18 rad. Measure: `lance.mjs`.
- **Rides.** A man who is not working hard strides in runs of 2 or 3 and rides between them (`run`, `runFor`, `rideFor`, `CORE.runTo`); one who is
  losing speed does not push at all (`CORE.coastAt`). Seed 3: riding on both skates 9 -> 16 % of the time.
- **Shapes.** Each type in style.ts has its own glide, turn and stop shape and its own way of bringing the leg back (`round`); each glide, turn and
  stop is picked a little different (`vary`), and so is each push (size, pace, angle).
- What that did, `variety.mjs`, two men in the same move at the same moment, middle pair, before -> after: glide 23.1 -> 25.3 deg, stop 37.6 -> 39.5,
  start 32.7 -> 34.6, stride 29.0 -> 28.8 (no change). The gain is in WHEN men ride, not in how a stride looks.

Jank score before -> after variety: seed 5 10.02 -> 8.25, seed 3 9.36 -> 9.74 (head jerks up, feet and hands down).

## Round 8 (24 December): the first step, five strides

- **The first step.** The hips used to be snatched down as a man set off with a skate still pinned. Now a man leaving a stand steps with the skate
  furthest behind (`CORE.setOff`, `stepLead`), the pin lets go when his hips are past it, and the hips come down on a spring (`short`), not on a clamp.
- **The head limiter** (lastWord.ts) works in an upright frame, also in a tie-up; what is left of a jump in height is taken by the hips.
- **Five strides** (`GAITS` in moves.ts): `classic`, `long`, `quick`, `tall`, `heavy`. Each has its own push curves, angle, length of beat, hip height,
  lean and width. Which one a man gets: `odds` in style.ts, from skating, strength, height and `defence`. First steps are still everybody's.
- **Crossovers and backward** too: `under`, `over`, `turn` and `cut`, `back` in each gait. `variety.mjs` has a line for two men at the same beat of
  the same push (the pairs at one moment mostly measure who is where in his beat): crossover 18.3 -> 21.0 deg, backward 17.7 -> 18.8.
- **Boots out of a tie-up.** TieStance keeps a boot tipped over as it stood; the core stands it up. The two agreed on the spot, not on the tilt, and
  the ankle jumped up to half a foot as the core took over. `TieStance.leg` now rights it over the hand-over. Seed 3 feet 2.51 -> 1.16 jerks a minute.
- **A deep seat belongs to the stride only.** `low` and `wide` as standing habits put the thigh through the stick, worst in stops (14 % of a low man's
  stop frames). Run `clip-through.mjs --at=60,404,1386,2036 --secs=15` after touching them; it now says which stride and move it comes from.
- **Gliding.** Real men, 43 judged by eye over one second each: about 54 % glide. Ours: 16 -> 27 % by the meter's moves (35 % of the moving time on
  two skates without a push). The rest is the sim: 39 % of the moving time it asks for hard work, and men do not glide through that.
  Longer rides were tried (up to 1.8 times): no change, the sim asks for something else before a ride is over.
- `man-film.mjs --black=1` films one man as a black shape. It also shows the parts the game leaves out for men off its own camera (lessWork.ts).

## Round 9 (24 December): first steps, stops and pivots of their own

**Where it is.** Each gait in `moves.ts` now also has `start` (his first steps) and `first` (how many), `stop` (`StopWay`) and `pivot`
(`PivotWay`). `core.ts` only reads them; the seat in a stop is still `style.ts` `stop`. Nothing in skating is shared by all men now
except the standing step (0.3 s, pinned skates).

| gait | first steps | stop | forward to backward and back |
|---|---|---|---|
| classic | three, knees driven | both skates across, side by side | skate by skate |
| long | three, low and long | sits over the rear skate, front leg straight ahead | wide open hips, slow |
| quick | five, on his toes | on the front skate, the rear one held up | quick high steps, shoulders first |
| tall | two easy pushes to the side | stands up in it, skates together, all of him side on | narrow, upright, hardly off the ice |
| heavy | three, toes out, wide | half turned and wide; the slower the squarer, a full snowplough under 14 ft/s | a wide step, shoulders first |

**What real men do** (looked at only, `K:/rink-lab/scripts/stop_strips.py`, 48 strips of hard stops and turn-backs out of 22 tracked
broadcast clips): full snow-spraying stops are rare. Most lose their speed narrow and upright, or square on a wide stance; the deep one
with the leg far ahead comes when they stop at a man or the puck. In a turn-back the skates stay near the ice and the hips go first.

**See it:** `skate-lab.mjs <out> --path=stop,pivot,start --gait=classic,long,quick,tall,heavy --black=1` films all of them in one page.

**Checked** against base 8a48078e, same meters: clip-through over 8 stretches 1.89 -> 1.84%; foot jerks a minute, seeds 3/5/7,
1.16/0.49/0.3 -> 0.96/0.39/0.4; head 24.1/18.3/23.0 -> 24.4/18.4/22.9. The high head numbers came with the base (they were
5.2/3.3/8.0 on 3032b7fb): the meter puts most new jerks under "G mode idle", the goalies. Every second frame of stops, pivots and
first steps looked at from the side: no jumps.

**Open:** the heavy man's stop was made wider after the last front view (his legs stood together in it), so his width has not been
seen yet: `skate-lab.mjs --path=stop --view=front --gait=heavy --black=1`. From the side classic, long and quick stops are close
relations (deep, legs ahead); tall and heavy are clearly their own.

### Gliding: what the engine asks (nothing changed)

Real men ride about 54% of their moving time, ours 37%. `build/next-level/2/rides.mjs`, seed 3, six stretches, men over 6 ft/s:

| what he is asked | share of his time | he rides | rides it cut short |
|---|---|---|---|
| gain over 4 ft/s2 | 28.3% | 11% of it | 48 (35%) |
| turn harder than 9 ft/s2 | 11.7% | 42% | 42 (30%) |
| gain 1.5 to 4 | 11.5% | 41% | 13 (9%) |
| hold his speed | 10.6% | 48% | 11 (8%) |
| lose speed | 17.0% | 69% | 10 (7%) |
| turn and gain | 8.5% | 6% | 7 (5%) |
| skate backward | 5.5% | 34% | 7 (5%) |
| stop | 6.9% | 71% | 0 |

So over a third of the time he is speeding up hard, and that is where the riding goes. In the engine (8 games, its own physics step
measured from outside) the legs have nothing to do 41% of the time, but only 21% in pieces of 0.4 s or longer: the middle free piece
is 0.25 s. 60% of his time is spent under commands of `urgency` 0.85 or more, where `PHYS.glideDeadband` does not apply. Of all time
spent gaining, over half is by men more than 40 ft from the puck.

Tried from outside the engine, 8 games each (4 for the coasting row): far too few to judge
goals and shots, so read only the first two columns:

| change | free 0.4 s+ | median speed | goals, shots |
|---|---|---|---|
| none | 20.9% | 14.4 | 6.6, 61 |
| coast until 4.5 or 6 ft/s out, then push until right (urgency under 0.85) | 19.1% | 14.3 | 6.3 / 4.3, 63 / 65 |
| a ride lasts at least 0.6 s / 1.2 s | 21.4 / 21.9% | 14.3 / 14.2 | 6.5 / 5.6, 63 / 62 |
| urgency at most 0.6 over 40 ft from the puck | 23.6% | 13.7 | 5.8, 60 |
| the same from 25 ft | 25.1% | 13.6 | 7.0, 65 |

**Smallest change worth trying:** the last row, one line where `agentSim.ts` hands the command to `stepBody`. It gives about a fifth more
long rides, but costs 0.8 ft/s of median speed, so it does NOT meet "no speeds touched". No small change found reaches 54%. My reading,
not measured: the places the men are sent to keep moving, so their legs do too. The real cure would then be a change to how often off-puck men are given a new place to be.

## Round 10 (25 December): the lurch

Max saw "the sort of lurching forward movement". The cause was in `core.ts`: hip height, back angle and depth all followed `need`, his fast
effort, which goes up and down with every push. The legs still take `need`. Everything about how deep he sits takes the slow follow:

- `s.seat`: his effort, half-life `CORE.seatS` (0.4 s). A stop holds it.
- `s.down`: how far he is from standing to skating. **The curve comes before the wait.** `sm(seat * 1.5)` after a slow follow is quick again: it
  took the back from 20 to 50 degrees in 0.3 s. Any new weight that follows `seat` has to be built the same way.
- `s.beat`: the small nod with each push, from the push's own phase, so the slow follow does not flatten the stride.
- A planted skate left behind no longer holds his hips down (`CORE.trail`).

Merged base 89b90990 -> da080a26, men without the puck. Lurches a minute (`lurch.mjs`, 45 s from 400), seeds not tuned on:

| seed | 60 | choppy |
|---|---|---|
| 8 | 10.3 -> 4.4 | 10.5 -> 5.3 |
| 31 | 10.4 -> 1.1 | 11.2 -> 2.0 |

Seed 58, back 15 degrees deeper within 0.3 s: 140 -> 57 times. Swing per push 2.2 -> 2.5 degrees; NHL film says 13, so a fuller stride is the
next step. Those counts are job 11's `lean-trace.mjs`.

Skates, after that:

- A skate in the air is where the leg let it be (`Eased.shift`, `CORE.shortFt`). Before, the hidden one ran up to 1.4 ft past the leg and snatched it in.
- A skate the hips have turned away from stays off the ice `CORE.skimS`. Before, it went up and down every other picture.
- Neither skate leaves the ice while the other is up (`waits` in `skate()`).

**The harness can draw the wrong man.** With `?model=owner` and no owner files it used to fall back silently to the stand-in. Now it stops
(`real-body.mjs`); a copy of the tree needs the owner folder in vite's `fs.allow`.

Open: `need` still takes the drawn speed, not the engine's; a skate can still jump when it is planted or let go (seed 12 p41 57.43, p1 25.78).

### Later the same day

- The nod of the trunk with a push is as big as the push (`l.amp` in `pushing`): job 11 made easy pushes smaller, and the nod had stayed full.
  Quick leans 1.06 -> 0.80 a man-minute on the tuned replays, nothing worse on seed 64. Hard to see.
- With the climb over the boards (e8d6f00f) hand jerks are higher on every seed (64: 3.5 -> 6.2, 5: 1.3 -> 6.3, 23: 1.0 -> 2.8, 11: 1.0 -> 4.6 a minute).
  Nearly all of it is 196.6 then 191.9 at the switch from arriving to play. Compare skating with `jank-meter.mjs --joint=hand`, which names each one.
- Clip-through, seed 58: skaters 0.97 -> 0.71% of their frames. What the meter calls "goalie" (2 of 735 -> 332 of 1599) are men the core does not
  drive: 329 of 331 were climbing the boards (job 6 found it; job 8 has it). The real goalies: 0.
- **Restart the harness server after every merge.** With HARNESS_NO_HMR=1 it went on serving an old climb.ts next to new files, and two
  verdicts were given on that mix.

## Round 11 (25 and 26 December): how low he sits, and gears for the man with the puck

All in `core.ts`, numbers in `CORE`; each can be switched off by a number, so before and after come from one tree
(`--set='{"gear":[0,0,0,0.6,1]}'`, `--habits='{..}'` in lurch, man-film, jank-meter, clip-through and surge; `set-numbers.mjs`).

- `rest`, `sit`: riding on his skates between pushes he comes up a little, and his hips have a soft floor at 0.6 of his leg.
- `trailTo`: a skate left behind no longer pulls his hips down once that leg has begun its push.
- `fast`: his back goes further down at top speed, slowly followed. When it followed the speed at once it came and went in every turn.
- `gear`, `gearFt`, `gearEasy` with `HABITS.pressFt`, `carry`, `carryOwn`: alone on the puck he stands up over it, with a man inside 6 ft
  he gets down, and he goes down to gain speed. He gets up slowly and only while his legs are easy; he keeps his stance through a pass.
- `carriage`: the "upright" man carried himself upright (12 to 17 degrees) whatever was near him, because his style was added after
  his posture. Now it shows while he is at ease. Job 12 found it.

**Tried, and out again:** legs answering a new ask for speed at once (c2d64e75): two to five more lurches in a minute of play on seeds
31 and 58, also when kept to slow skating. So a man setting off after a hard brake still rides some way with his feet together
(seed 117 p41 3024.8, seed 83 p38 278.4).

**The gears sit close to the lurch limit.** Half as much again of standing up took men with the puck from 1.8 to 12.5 lurches a minute
(seed 58). Check any change to `gear` at a choppy pace too: the first version was clean at 60 and 14.3 a minute choppy.

With the real heights (base 448389ea; 93ba0f44 changed nothing here: seed 58 came out the same to the figure), before -> after
(same tree, the numbers switched off for "before"):

| | before | after |
|---|---|---|
| lurches, 60 a second (207:180, 311:50, 58:1386, 8:1000, 31:400, 113:600; 60 s each) | 117 | 93 |
| the same, choppy | 121 | 91 |
| of those with the puck, 60 / choppy (1.8 man-minutes) | 12 / 14 | 9 / 9 |
| surges a minute, seed 207 (180, 1500): with the puck / without | 2.67 / 6.36 | 2.67 / 6.43 |
| jerks a skater-minute, seed 64: hand, foot, head, blade, knee, elbow | 2.69 0.78 9.53 12.66 2.13 6.28 | 3.03 0.45 9.30 13.11 2.47 7.40 |
| the same, seed 23 | 1.11 0.81 8.80 5.97 5.56 4.25 | 1.31 0.81 8.90 5.97 5.46 3.94 |
| skaters' frames, seed 58: stick through thigh / shin, forearm through thigh / shin / torso | 0.31 0.06 0.34 0.12 0.07% | 0.20 0.05 0.28 0.13 0.10% |
| carriers' hips (share of the leg) alone / pressed / attacking, seed 77 | 0.73 0.71 0.68 | 0.79 0.68 0.69 |
| the same, seed 58 | 0.87 0.76 0.76 (one upright man, p20, is half of "alone") | 0.82 0.73 0.75 |

Pictures: `build/next-level/2/film/c4/`: `C4-carrier-gears-before-now.mp4` (from the broadcast camera's place, lens in to 11 degrees; seed 58 p20
from 110.1, seed 77 p43 from 134.9), `p20-old-over-new.jpg`, `stances.jpg` (one man alone, speeding up and pressed, at 173, 185 and 206 cm).

Still weak: the back hardly takes part in the change (2 to 6 degrees; a deeper bend under pressure went up again in every pass clip), so from the
broadcast camera it is the knees that tell. Hand and elbow jerks are a little up on seed 64. The push after a hard brake is open.

## Round 12 (27 December): a pass no longer stands him up

The rocking off and on the puck had a cause outside the core: `keyRig` lays every take, pass and stick tap over the skater with a back at one
authored angle (`keyUpper` in `swingRig.ts`), so a man bent over at 50 degrees was stood up to 20 and let down again within half a second
(seed 207 p29 199.8 and 190.6, p0 222.2). `atOwnLean` gives that pose his own bend for `CORE.passLean` (0.8) of the way; turn, side bend, arms and
blade stay the pose's. `--set='{"passLean":0}'` is the old way. Shots, the shield at the boards and face-offs keep their own backs.
Test: `passHold.test.ts` "his back in a pass".

**Tried first, and no use:** taking the lean out of the pass CLIP in the core. The core did as told and `keyRig` stood him up after it.
`why.mjs` (in `build/next-level/2`) prints the drawn back beside what the core asked for: start there when they differ.

| | Round 11 | with this |
|---|---|---|
| lurches, 60 a second (the six windows of Round 11) | 93 | 58 |
| the same, choppy | 91 | 56 |
| of those with the puck, 60 / choppy (1.8 man-minutes) | 9 / 9 | 6 / 6 |
| jerks a skater-minute, seed 64: hand, foot, head, blade, knee, elbow | 3.20 0.22 13.26 11.71 3.20 5.08 | 3.20 0.22 13.26 10.83 3.20 4.86 |
| the same, seed 23 | 1.31 0.81 8.90 5.97 5.46 3.94 | 1.31 0.81 8.90 5.46 5.46 4.15 |
| stick through thigh, forearm through thigh, seed 58 | 0.37 0.37% | 0.37 0.37% |
| the same, seed 207 | 0.27 0.32% | 0.28 0.32% |

Jerks and clip-through: one tree, switched off and on. The lurches of Round 11 were counted before base 93ba0f44 came in; that merge changed the
game of seed 64 (its jerks cannot be put beside the table above), and left seed 58 as it was.
Film: `build/next-level/2/film/pass-lean/passes-own-lean-before-now.mp4` (each at full speed, then at a quarter).

What is left: hips dropping 0.2 to 0.46 ft into a hard stop (207 p36 208.32, 31 p35 404.95) and coming up 0.3 to 0.5 ft as he turns or sets off
(31 p30 450.53, 58 p7 1429.15), and the poke check (58 p25 1419.82).

## Round 13 (27 December): hard stops

His hips went to 1.8 ft in a hard stop and shot up to 3.1 as he set off. The seat never asked for that: `s.top` (never higher than his skates let
him) pulled him down, because one skate stood out of reach of his legs; let go, he sprang back. Then he glided 0.4 to 0.6 s with the work at full,
because `hard` looked at the slow `s.gain`, which still held the brake. Three numbers in `CORE`, each 0 = the old way:

- `stopReach`: in a stop the skates stand no further from the hips than the legs reach at the height he carries.
- `sinkS`: his own height (not the rise of a push, a deke or a lean) moves at a body's pace.
- `againS`, `againSeat`: after a stop the work asked for NOW decides the first push, and his hips get down to it quickly. His back keeps its own slow
  pace (`s.seat`, `s.down`; the hips have `s.hips`): together they threw his chest 10 degrees forward and back.

**Tried and taken out:** `backSeat`, the deeper seat kept while skating backward: stick through thigh, seed 207, 0.35 to 0.44%, and no fewer swings.

Test: `motion.test.ts` "a hard stop takes his hips down". Tools in `build/next-level/2`: `drops.mjs` (hip swings over 0.4 ft in 0.4 s, wait before the
first push), `hips.mjs` (one man's height and what makes it), `clip-who.mjs` (whose clip-through, which second). The fall of seed 207 p27 (72 to 73 s)
differs from run to run: leave it out when two runs are put beside each other.

Base 97af527a, one tree, switched off and on (`--set='{"stopReach":0,"againS":0,"sinkS":0}'` is the old way):

| | before | now |
|---|---|---|
| lurches, 60 a second (31:400 58:1386 207:180 401:300 402:1500 403:2600) | 53 | 21 |
| the same, choppy | 60 | 23 |
| of those on seeds never used before (401 402 403), 60 / choppy | 23 / 23 | 9 / 10 |
| of those with the puck, 60 / choppy (2.2 man-minutes) | 10 / 10 | 5 / 4 |
| hip swings over 0.4 ft in 0.4 s, seeds 31 and 403 | 51 | 12 |
| first push after a stop, median, seeds 31 / 403 (s) | 0.43 / 0.42 | 0.22 / 0.22 |
| jerks a skater-minute, seed 64: hand, foot, head, blade, knee, elbow | 3.51 0.38 11.48 11.00 3.23 7.40 | 3.32 0.09 11.95 11.57 2.85 7.40 |
| the same, seed 23 | 2.36 1.03 10.67 12.11 3.80 8.11 | 2.36 0.92 10.67 11.60 3.80 8.31 |
| stick through thigh, forearm through thigh, seed 58 | 0.27 0.13% | 0.29 0.14% |
| the same, seed 207 | 0.34 0.33% | 0.35 0.33% |

Film: `build/next-level/2/film/brake/hard-stops-before-now.mp4` (seed 31 p38 436.4 and p17 442.1, seed 403 p24 2610.8; each at full speed, then half).

What is left: the back, not the hips: 17 of the 21 are trunk only, 7 to 10 degrees (31 p17 436.97 and 424.07, p18 428.55; the poke check 31 p39 415.58).
A deke that begins in a stop still drops the hips 0.3 to 0.4 ft (31 p12 414.38, 401 p30 348.62). Head and blade jerks on seed 64 are a little up.

## Round 14 (27 December): back lurches, and a deke that begins in a stop (what was open here is answered in Round 15)

Causes: the crossover's share of the lean followed `crossDir`, which flips in a frame (an upright man rose 16 degrees for one step); the turn to
backward swapped the seat's bend for the posture's at once; poke, pass and deke clips laid their own bend on every man; in a stop the drops of the stop,
the deke and the pressed gear added up with no floor. Numbers in `CORE`, each 0 = the old way: `crossS`, `bendS`, `stopSit` ([0, 0.12]), `clipBend`
(`bend` per clip in `plugs.ts`). The old way: `--set='{"crossS":0,"bendS":0,"stopSit":[0,0.12],"clipBend":0}'`.

**Tried and taken out:** `bendS` on the whole seat (work too): stick through thigh, seed 503 at 300 and 2500, 0.43% against 0.31% without it.

Base 2d9325f3, one tree, off and on (code of 7d056879):

| | before | now |
|---|---|---|
| lurches, 60 / choppy (31:400 501:700 207:180 502:1200 58:1386 503:2600) | 24 / 28 | 11 / 12 |
| of those on seeds 501 502 503 (never used for tuning lurches), 60 / choppy | 12 / 14 | 6 / 7 |
| all clip-through pairs added, seed 503 | 0.88% | 0.95% |
| the same, seeds 504 / 207 / 58 | 1.46 / 1.06 / 0.64% | 1.47 / 0.98 / 0.70% |
| jerks a skater-minute, seed 64: hand, foot, head, blade, knee, elbow | 3.32 0.09 11.95 11.57 2.85 7.49 | 3.41 0.28 11.76 12.43 2.85 7.78 |

Seed 503 was used to choose the `bendS` change, so for clip-through only 504 is unseen.

To do: (1) name the extra blade and foot jerks on seed 64 (`--joint=blade`, off and on, then one number at a time); (2) seed 503 p40 at 311 s, 16 of the
extra frames, came in some runs and not in others: repeat off and on before calling it chance; (3) seed 23 jerks; (4) `film14.sh`, look at the strips;
nothing of this round has been looked at yet. Tools: `r14b.sh`, `iso.sh` (one number off at a time), `whox.py` (two clip-who files beside each other).

## Round 15 (27 December): the surge. Code 7c9118ef, NOT CLEARED: jerks and clip-through of `foreS` still to be counted, film not shot

**Max's "lurching forward" and the carrier's rocking near a man: found.** With a man on him the engine changes the carrier's speed about twice a second.
The core leaned him against every bit of it at once (`pullZ`), which threw his hips up to a foot forward and back over skates that went on evenly: seed 603
p38 1579.6 to 1581.1, skates 4 to 9 ft/s, hips 1, 10, 3, 11, 1. `lurch.mjs` cannot see it: it is travel, not bend. `CORE.foreS` (0.3 s, 0 = old way)
lets that lean come and go slowly; in a stop it keeps its own quick pace. What is left in that moment is his path speeding up and slowing (job 10).

Meter `build/next-level/2/fore.mjs`: slides of 0.35 ft or more one way in half a second, a minute. Off and on, one tree:

| | carrier, man near | carrier, open | everybody else |
|---|---|---|---|
| seed 603 (tuned on) | 70 to 30 | 47 to 15 | 37 to 16 |
| seed 605 (unseen) | 70 to 29 | 32 to 16 | 48 to 19 |
| seed 605, choppy | 70 to 31 | 32 to 19 | 50 to 19 |
| seed 606 (unseen) | 74 to 20 | 66 to 24 | 45 to 17 |

**Round 14's open questions.** Clip-through: `clip-who.mjs` let the page play live for two seconds first, so no two runs were alike; fixed, repeats are now
the same to the digit: seed 58 0.72% off and on, seed 503 0.93% off, 0.95% on. Jerks of round 14 alone, six seeds (64 23 601 602 603 604): blade down on five of
six, foot level or down on five; elbow level or up on five of six (all six added up 45.2 to 46.8). The body is within 1 to 4 degrees at those moments: the hands start the
pass from a slightly other spot and the whip shows in another joint. All joints added up: 206.8 to 207.0.

Lurches with everything on, against everything off: 31:400 501:700 207:180 502:1200, 21 to 7 (60), 24 to 8 (choppy); 605:1500, 0 to 0 and 2 to 0.

**To do:** `r16b.sh` from the jerk runs on (seed 64 came out: elbow 7.49 to 6.83, blade 11.57 to 11.29, knee 2.85 to 2.47, head 11.95 to 12.90, not explained);
`r16c.sh` (lurches 58:1386 503:2600, clip-through 503 58 207 605); `film16.sh`; look at a start from a standstill: the lean into it comes later now.

**Newest base (0df75696, with the slot-shooting work: other games, so off and on were both run again), code BEFORE `foreFrom`:** slides a minute, carrier with
a man near / open / the rest: seed 603 67 56 43 to 18 30 15; 607 (unseen) 95 38 39 to 34 15 17; 608 (unseen) 83 43 43 to 31 7 17. Lurches 58:1386 503:2600, 13 to 4 (60),
15 to 6 (choppy); 31:400 607:1200 off 22 and 19, on not run. Jerks: seed 64 head 14.01 to 14.68, elbow 8.35 to 8.16, blade 12.29 to 11.42, foot 0.77 to 0.96; seed 23 head 9.93 to
10.05, elbow 6.30 to 5.08, blade 8.72 to 8.60.

**The head jerks of seed 64:** men in their first strides after the boards (p20 241.0, p27 2332.3). They straighten up, the head goes back, and the quick lean into the
first stride used to take half of that away; `foreS` brought it too late. `CORE.foreFrom` ([2, 0.9]; first number 0 = without): from a stand, for 0.9 s, the lean
is quick again. In the bare core his head is 0.26 to 0.42 ft forward 0.35 s after he sets off, without it at most 0.11. Not yet seen in the game.

**28 December, base 859fcd4b merged (89b58efb):** near tests 78 of 78 with the final limits, types 0 and 0 from fresh build files. The four meters (jerks, slides, lurches,
clip-through) step their own fixed clock and draw nothing, so they do not need the graphics card. `build/next-level/2/r18.sh` runs what is missing, one after another, into `r18.txt`
(finished jerk runs in `jk/` are skipped; the runs before `foreFrom` are in `before-foreFrom/`). It needs the server on 5202 and `zz-jank-nodraw.mjs` copied into
`scripts/dev/render3d-harness/` (not for git; delete it afterwards).

**`foreFrom` did not reach the men it was written for** (seed 64, same numbers with and without it): a man over the boards gets a new record in the core while he already moves, so
"slower than 2 ft/s" never came. A new record now starts with the quick lean (c386a679). Seed 64 head jerks 14.68, then 14.11; off 14.01.

**All counts on c386a679, everything off to everything on** (`r18.txt`; off of 64 23 601 in `r17c.txt`):

| a minute | off | on |
|---|---|---|
| slides, carrier with a man near, 603 / 607 / 608 | 67 / 95 / 83 | 34 / 37 / 45 (before the quick first strides 18 / 34 / 31) |
| slides, everybody else | 43 / 39 / 43 | 22 / 20 / 20 |
| lurches, 58:1386 503:2600 31:400 607:1200, 60 and choppy | 35 and 34 | 13 and 15 |
| jerks, six seeds added up: blade | 62.5 | 63.4 |
| elbow | 42.0 | 39.4 |
| hand | 17.7 | 18.1 |
| head | 75.6 | 75.0 |
| foot | 3.2 | 3.0 |
| **knee** | 17.7 | **18.8, up on five of six** |

Clip-through, all pairs added up (%): 503 1.07 to 1.05, 58 1.11 to 0.85, 207 0.95 to 0.88, 605 1.15 to 0.92.

**The knees: not a fault of this round.** Each half alone gives the same small rise (17.7 off; 18.4 without `foreS`, 18.8 with only `foreS`), and six more seeds (605 to 610) are level:
23.22 to 23.17, 45 jerks gone, 46 new. All twelve: 68 gone, 83 new, within chance. The three strongest new ones, frame by frame: the same quick foot in both versions, a few frames
apart or somewhat bigger (601 p37, 602 p28: a foot lifted across in the turn to backwards; 604 p43: the end of a push). An old fault, still there, worth its own round.
Twelve seeds added up, off to on: blade 119.6 to 118.5, elbow 87.1 to 82.9, hand 35.6 to 36.3, head 149.4 to 147.8, foot 7.2 to 7.2, knee 40.9 to 42.0.

**The film said no (28 December).** Seed 603 p3 1566.5 to 1569.8 swayed almost as much as before; the slide meter had counted only quick slides. First strides off the boards (seed 64 p20, p27):
no difference to the eye. New measure, `build/next-level/2/swing.mjs` + `swing.py`: every swing of the hips of 0.25 ft or more over his spot, however slow. Three seeds (603 607 608), feet a minute:

| | carrier, man near | carrier, open | everybody else | p3 in the film, ft in 3.3 s |
|---|---|---|---|---|
| all off | 54 | 29 | 35 | 5.0 |
| as filmed (quick lean on every dip under 2 ft/s) | 29 | 17 | 21 | 4.0 |
| now: quick only after half a second of standing, or over the boards | 24 | 15 | 20 | 2.2 |
| `foreS` 0.5 instead of 0.3 | 15 | 10 | 15 | 1.5 |
| no lean into speed changes at all | 2 | 2 | 4 | 0.2 |

So the lean into his own speed changes is nearly all of it, and `foreFrom` had undone the cure for the men it was meant for. The speed changes themselves are the ENGINE'S (its own frames there: 9.4 5.9
1.2 1.5 3.2 4.8 2.5 2.2 6.2 9.5 5.5 7.6 ft/s); the line between frames does not make them (`dips.mjs`, engine, line and drawn man counted alike).

### Why the engine stops him (2026-12-28, nothing in the engine changed)

- **The p3 film** (`build/next-level/2/film/s19/surge-p3-three-ways.mp4`, before / as filmed / 1c71ac5a): the middle rock is clearly smaller, the swing after it as wide as before. Better, not cured. The 2.2 ft (from 5.0) flatters it.
- **Dips of 4 ft/s, the carrier, 48 games** (seeds 5300-5311, 5400-5439 count alike): about 80 a game with a man within 12 ft, 57 in the open (0.25 s looks; `dips.mjs` on the smoother stream finds fewer, ~70 and ~30).
- **The reason** (`tm.trace`, 8 games, seeds 5200-5207): two thirds are ONE order to turn round, not a target that flips. True flips (told another way, then back, or a new way out after changing his mind) are a sixth. A mate offside, a knock, a tie-up, a lower speed asked: a few a game together. 48 of ~130 turning orders a game come with the nearest man OVER 20 ft off.
- **The cause:** `decideCarrier` (`src/engine/agent/brain.ts`) works out how long a heading takes from his speed alone, `tc = distance / max(sp * 0.5 + top * 0.45, 10)`. Straight back at 20 ft/s costs what straight on costs; the stop and the new start are not in it.
- **Tried on a scratch copy** (`build/next-level/2/engcopy`, `r23.sh`; `TRY.turn`): the time to stop and start added, `tc + turn * sp * (1 - cos) / caps.brake`. 40 games not tuned on: dips 136 -> 81 a game at turn 1. But goals rose 5.8 -> 7.1, so it needs the realism ledger and a retune. Sticking to one choice (`VAL.carryKeep` x3, x8; `carryDir` at any speed) takes off 9-25% (12 games) and costs 16-32% of the passes: worse. Turn 0.5: 136 -> 97, goals 6.8.
- **Decided:** the turn cost goes into the engine at 0.5 with job a40b5bad. This job keeps out of the engine.

### The dips the drawing added (2026-12-28)

- **Cause, without the puck:** the follow (`updatePose`). To take off its own lag it aimed ahead along his eased speed of the last 0.1 s, a guess that comes late, and drew every change of speed up to 1.23 times as big (one or two a second). Falls of 3 ft/s became dips of 4. **Fix:** `placeAhead` reads off the line where he will be (`followAhead`); the guess stays only where the line jumps.
- **Cause, with the puck:** the same, and his stand-off from the puck (`offStep`), up to 2 ft/s along his own way. **Fix:** 0.7 ft/s along it at speed (`CARRY_OFF.alongFtS`), 2 to the side as before.
- Switched off one at a time and no part of it: release lead, room at the boards, joining from the bench, check spacing (seeds 603, 607).
- **Drawn dips of 4 ft/s, 4 x 60 s on each of 605, 608, 610, 612 (not tuned on):** with the puck 21 -> 11 (the line 14), of them with the engine falling under 4 at the time 5 -> 0. Without it 340 -> 252 (the line 273), with the engine under 4: 72 -> 17, and of those 17 most are men jumping at a stoppage or a check.
- **The two men in a check.** `contactAt` held each still on the meeting place for 0.07 s, then threw him after the play (p20, seed 610, 1428.17: 30 to 16 to 25 ft/s on a force of 0.24). **Fix:** he keeps the offset he had at the contact and it fades at `MEET.outFt` 3 ft/s, so he goes on at the engine's speed.
- **In Node, no browser** (`build/next-level/2/zz-hit.measure.test.ts`, copy into `src/render3d`, `HM=1`; the real `contactAt`, the springs copied; 8 unseen games, 402 checks): dips with the engine falling under 2 ft/s: hitters 122 -> 4, men hit who stay up 44 -> 0. The two drawn under 1.5 ft apart after the contact: 15 -> 3 checks (engine 0); half of them within 2.52 -> 2.42 ft. Furthest off the engine's place, 95%: 3.8 to 4.9 -> 1.2 ft.
- **The 0.7 rule, same games:** all dips 766 -> 770, those with the engine under 4 ft/s 58 -> 33. Kept for that. It costs 0.09 ft: he is 0.41 ft instead of 0.32 off where his stick wants him (his blade's need taken as a constant 1.5 ft), so look at the blade on the puck in the browser counts.
- p33 (seed 607, 351.47) falls 18 to 10 with no hit within 1.3 s: its target stands 2 ft off the line. Not explained.

**Counted, 1c71ac5a against d6c7ce4d (the blade: against 50dc2d29).** Nothing drawn, same seconds.

| | before | now |
|---|---|---|
| hips rocking over his spot, carrier with a man near / in the open / everybody else (ft a minute, seeds 603 607 608) | 24.3 / 15.4 / 20.0 | 18.5 / 13.4 / 18.2 |
| surges a minute with the puck, seeds 605 608 610 612 (engine's line: 3.1 3.3 3.4 1.3) | 11.2 11.2 13.7 5.2 | 6.1 3.3 3.4 1.3 |
| surges a minute without it, seeds 605 608 610 612 | 6.1 5.8 6.7 6.2 | 2.4 2.1 2.0 1.7 |
| jerks a minute, six seeds: head / blade / hand / elbow / knee / foot | 11.1 / 9.5 / 3.3 / 7.1 / 3.2 / 0.28 | 10.8 / 9.6 / 3.3 / 6.8 / 2.8 / 0.42 |
| clip-through, % of skater-frames, seeds 503 58 207 605 | 1.00 0.87 0.92 0.92 | 1.06 0.98 0.79 0.78 |
| blade to puck, middle, seeds 605 608 610 612 | 0.03 0.13 0.01 0.11 ft | 0.03 0.13 0.01 0.12 ft |
| blade to puck, 90% under | 0.31 0.67 0.74 0.33 ft | 0.31 0.74 0.79 0.42 ft |

Trunk lurches: the same or a touch fewer in all four windows. The feet are 17 jerks before and 26 now, most just over the line, other men and other moments, no one cause; knees went down by more. Clip-through on 503 and 58 is stick through thigh and shin, 10 to 60 frames; single moments, not looked into further.

**The 0.7 rule stays:** without it (`?off=2,8,2`) the worst tenth is 0.30 0.63 0.66 0.36 ft, at most an inch and a half nearer, and surges with the puck are 8.1 4.5 5.7 3.9 against 6.1 3.3 3.4 1.3.

**Wingers after a draw** (d6c7ce4d): the set held a wing on a fixed spot and changed sides as he crossed the dot's line: 12, 27, 10 ft/s in three pictures against the engine's 10 (seed 607 p33, 351.17). Counted from where he left it now (`wingFrom`). Found with `parts.mjs` in `build/next-level/2` (what each part adds to a man's place).

**Filmed (28 December, `build/next-level/2/film/s20`), before beside now, looked at picture by picture; not played.** The check (p20 seed 610): clearly better, also from the game camera: he no longer halts dead and shoots off. p3: a little better, the slide back along the boards nearly gone, but he still stops, starts and stops again (9, 0.7, 4.9, 1.1, 9 ft/s): the engine's own order. p36 seed 605: a little better (13, 5, 10 ft/s, now 12.5, 6.5, 10). p23 seed 608 and p35 seed 605: the same; their dips are the engine's (22 to 12, 25 to 16), and "gone" in the dip count only meant just under its threshold. The newest foot jerk (p18 seed 604, 220.17): not to be seen in either view.

**The lurch of a carrier is NOT gone at the game camera.** What is left waits for the turn cost in the engine.

**NEXT STEP:** the same films again (`film20.sh`, `film20b.sh`) once the turn cost is in. Keep the worktree `build/next-level/2/old-1c71` until then.

## A defender plays the puck, 29 December

Files: `pressStick.ts` (which man, aim, poke timing, his body), `coverPuck.ts` (the carrier's answer, OFF), the hold itself in `athlete.ts` `rideGrips` (`PRESS_HOLD`),
`CORE.chaseFt` (harder strides). Harness switches `?press=0`, `?jab=0`, `?chase=0`, `?cover=1`. The puck moves only when the engine moves it.

- **Why he looked passive.** With both hands on, his low arm is 1 to 1.5 ft too short to bring the blade across: only chest and hips turning help.
- **A poke** has one hand on, at hip height, stick flat, past the carrier on the puck's side (`pastHim`). His free arm hangs clear of his own thigh.
- **Body slower than stick going down** (`bodyHl`): at the stick's pace it doubled the lurches. **Up with the stick** (`upHl`): still low with the
  stick home, the shaft stood through his raised thigh.
- **The carrier turning his back is off** (`Rink3dRenderer.covering`). Chest over and back near a man, seed 610: 6.4 a minute without it, 9.6 following
  the man, 8.8 turning once, 8.8 holding the turn 1.2 s with less crouch. The turn adds to the stride's own swing. It needs a movement of its own in the core.
- **Passive** (within 10 ft, no stick, body or hard strides), the same plays before and now, 150 s of each game: 610 36.2 to 28.4, 602 34.0 to 32.0,
  622 48.4 to 44.2, 621 44.4 to 35.8, 603 42.9 to 35.5, 607 44.9 to 32.3 %; together 41.3 to 34.4 % (209 s), stretches over 1 s 16 to 9. A single game
  moves by 10 points with the play, so compare the same plays only (`?press=0`), never two engines on one or two games.
- **602, the least gain:** the carrier's body is between the man and the puck 61 % of the time there (28 to 44 % in the others); he sits on his back.
- **Engine rules on (`STAY_ON`, `BOX_MATCH` at 3ea201cd):** 32.2 % over 191 s of other plays, no clear difference. The gap still opens at over 3 ft/s a quarter
  of the time (25.2 to 24.1 %), and the puck is behind him more often (9.1 to 13.9 %).
- **The final engine set (76612d96 in cf9ca03c, all three rules on), the same six games and plays, `?press=0` and now:** passive 40.8 to 31.8 % (181 s near),
  no stick or body 52.6 to 38.8 %, stretches over 1 s 12 to 3, the longest 1.70 to 1.45 s. 610 44.7 to 25.9, 602 52.6 to 38.8, 622 39.7 to 33.3, 621 34.9 to
  32.2, 603 30.9 to 23.4, 607 35.7 to 35.9 (no gain). The goal of 12 % is not met.
- **What is left:** 12 points are the first half second after the puck changes men; half of these spells last 0.4 s or less. Tried: his stick out before
  the pass arrives. 25.9 to 25.4 and 38.8 to 37.9 % on 610 and 602: too little, left out. In the late cases read one by one he had just lost the puck, or
  came out of a faceoff or a pin. 8 points are a gap opening at over 3 ft/s.
- **For the engine:** the carrier's body is between the man and the puck 44 % of the time (42 % at 3ea201cd). Seed 622 at 1547.7 to 1549.5: he follows
  2.85 ft behind at the same pace, the puck 7 ft off. `STAY_ON.sideFt` (up beside him on the puck's side) is built and off.
- **Foot slip:** near the carrier a skate on the ice goes over 2 ft/s sideways in 2.37 to 2.52 % (610) and 2.54 to 3.06 % (622) of pictures. It is `chasing`:
  2.36 and 2.37 % without it. As many pushes, a little more slip in each. Open.
- **Meters that draw nothing** run with `--use-angle=swiftshader` and `R.renderer.render` stubbed: same figures, no graphics memory (see `lurch.mjs`).

### The poke is seen again (29 December, later; code 2a8eba9d, bd5b9880, 0b59bfef, 76baee6d)

Max on rush 610 at 944 s: the lunge is better in the new one, the visible poke attempt was good in the old one. Constants: `POKE_IN` in `pressStick.ts`; off with `?lunge=0`.

- **Cause.** The steady reach had the stick stretched out before the engine's poke and held it there after. 0.4 s after the poke at 947.5 the old blade was
  back past his feet, the reaching one had come back 1.6 ft.
- **Now.** Around an engine poke the reach lets the stick go, the clip shows whole, he stays low and goes in with it (`engineS`): back 3.5 ft in 0.4 s.
  His other jabs: in to his own side, a one-handed shot out with the back leg stretched, back in (2.7 to 6.7 ft toward the man in 0.3 s in that rush).
- **Chest open in an engine poke.** Turned to the puck it held the stick out after the poke.
- **Drawn in only to 0.9 of the reach** (`draw`, `back`). At 0.6 the glove left its place outside his hip and the forearm went into his chest.
- **Guards, on and `?lunge=0`, code 76baee6d:** lurches a minute 58 0.4/0.4, 607 0.7/0.7, 622 0.5/0.5, 610 0.6/0.3 (3.4 man-minutes); slip near the man over
  2 ft/s 610 3.55/3.56, 622 0.67/0.77 %; clip-through 58 1.02/1.07, 503 0.56/0.53 %, and 503 on the plays of 0b59bfef 0.85/0.87 %. 658 tests near it green.
  The press code costs 0.6 microseconds a frame more for ten men, timed alone.
- **On the base with the dekes (fac0d910):** lurches 610 the same two events with and without; clip-through 503 0.70/0.65 %: 202 pictures against 187 of 28252, all but
  two from one man in half a second (p41, 2515 s, a carrier going past him as he lunges). Two rules tried for it and taken out: no poke begins while he pivots
  (no change), no shot at a puck that went round him since he drew the stick in (202 to 200).
- **Passive, six games, the same plays, first 0.5 s left out (108 s):** `?press=0` 42.9, `?lunge=0` 31.0, now 35.3 %; with a drawn jab counted 42.9, 27.3, 30.7. The poke that
  can be seen COSTS 3 to 4 points in all six games: while the stick comes in and goes back it is not at the puck. Kept because Max asked for the poke itself.
- **Chrome and Node play the same seed differently:** look for a moment in the harness's own `__stream`, never by a second found in Node.
- **Film of a missed poke and the deke after it:** seed 622, playT 3838.75. About three won dekes a game come right after a missed stick, most along the boards.
- **Weak.** The second engine poke of the 610 rush is half hidden by the carrier's body.
- **Mended, see "The puck in a deke" below.** In that deke the puck is off the carrier's blade and jumps back onto it. Suspect, not proven: `dekeFollow` lets go of the blade within 3 ft of a blue line.

## The puck in a deke, 29 December

The puck lay off the blade in 40% of the dekes and leapt in 14%. Two causes, both in `dekeMove.ts` / `rink3dRenderer.ts`:

- The engine often names a deke in the tenth of a second he gets the puck, and the clip starts 0.3 s before its event.
  `dekeWait` starts the move 0.2 s after the puck is his, plays it up to 1.5 times as fast to land on the engine's moment, and drops
  it if it would be over 0.65 s late, if he does not keep the puck, or if it is over 0.15 s late with no opponent within 7 ft.
- `bladePoint` calls a blade over 0.6 ft up or over 7 ft out "no blade", and a toe drag lifts it: the puck went to the engine's spot
  for 1 to 8 pictures. In a deke the limits are 1.1 and 8 ft. At a blue line the puck stays on the blade unless a mate is over it.

The stream is handed over before the timeline: the cues are planned again in `load` (`actionCues`). Harness `?dekepuck=0` = as before.

| | before | now |
|---|---|---|
| off the blade over 1.5 ft for 3 pictures or more, 622 610 602 (86 dekes) | 34 | 1 of 78 drawn |
| jump over 1.5 ft in a picture | 12 | 2 |
| 621, not tuned on (29 dekes) | 12 and 2 | 2 and 0, of 27 drawn |

Planned in four games: 106 of 115 engine dekes, 75 on the engine's moment (0.05 s), 28 more than 0.2 s late (at most 0.53).
Open: 602 at 285.25 (he gets his own blocked shot back with the stick still up), 621 at 364.5 (near the goal line) and 3889.

## The idle defender turns in, 29 and 30 December

Max: defenders "just idly skate next to who has the puck". Drawing side only; where he stands is the engine's.

**Cause.** In more than half of the spells over a second he had his side or his back to the puck, where neither stick nor chest can act.
**Rule** (`TURN_IN`, `stepTurnIn` in `pressStick.ts`; off with `?turnin=0`): a defender on slow feet within 8 ft of the carrier turns to the
puck on the spot in about half a second, and keeps the side he began by.

One hour of six games (622 610 602 621 603 607), drawn, without and with it:

| a game | without | with |
|---|---|---|
| spells over 1 s in which the nearest man does nothing | 26 | 18 |
| the same without drawn board battles | 21 | 14 |
| spells over 0.7 s | 79 | 75 |
| longest, without board battles | 2.10 s | 1.75 s |
| all idle time | 239 s | 235 s |

97 turns a game, 8 of them begun again within 1.5 s. Lurch the same at 58:1386, 607:1200, 622:900 and 610:1500; clip-through 58 0.59 and
0.59, 503 0.70 and 0.69; slip the same.

**By eye** (frames, broadcast and close): plain at 602 828.0, where 45 had his back to the carrier for over a second. At 607 3198 and 603
2356 the difference is hard to see.

**Still open.** It breaks the long spells up, the total hardly moves. Left: men who face the puck and do nothing, a puck at the defender's own
feet, and drawn board battles, which the count calls idle.

## A carrier with open ice digs, 30 December

Max: "players with the puck will glide too much instead of doing a fast break they skate upright the whole time". Drawing side only.

**Cause.** The legs ride for about 1.6 s after two pushes unless the engine speeds a man up nearly flat out, and it rarely does that to a carrier.
**Rule** (`carrierRush.ts`, `CORE.rush`, `rushEasy`, `rushWide`; off with `?rush=0`): fast, with ice in front of him, he does not ride between
his pushes, sits lower and leans further over. He rides again near a man, before a pass, shot or move, before a hard turn, and when the engine slows him.

Carrier with nobody within 20 ft in front, over 60 % of his top speed, 300 s each of 610 602 621 607 (68 s of such carrying; 35 s of it in 621 and
607, which nothing was tuned on). The "without" of 610 and 602 is from an earlier run of the same seconds:

| | without | with | men without the puck |
|---|---|---|---|
| glides | 39 % | 13 % | 27 % |
| pushes | 43 % | 77 % | 60 % |
| pushes a second | 0.7 | 1.4 | 1.1 |
| size of a push | 0.75 | 0.83 | 0.89 |
| trunk lean | 38.1° | 41.8° | 36.3° |
| glides, 621 and 607 alone | 32 % | 11 % | 27 % |
| trunk lean, 621 and 607 alone | 39.6° | 43.4° | 37.6° |

Clip-through, without and with: 503 0.69 0.69, 58 0.59 0.62 (one poke, 5 frames), 621 0.99 0.97, 607 1.08 1.08. Lurch the same at 58:1386, 610:1500,
602:780, 610:690, but each of these holds only 0.2 to 0.4 man-minutes with the puck.

**By eye** (frames): clear close up at 602 796.4 and 610 1573.2, the second also at the broadcast camera. 602 811.2 looks the same.

**Tried and out.** One hand off the stick: the free arm stood straight out in front of him. Legs driven further back, and letting go before a hard
turn, as cures for the heavy man's stick through his thigh: neither cured it (the turn rule stayed). What did: `rushWide`, men of the wide, heavy stride
dig at 40 %.

**Still open.** Both hands stay on the stick in a full sprint with the puck. Heavy men still ride a good deal. The NHL film has about 47° of lean at
full speed.
