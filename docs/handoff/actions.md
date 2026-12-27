# Handoff: puck actions and celebrations (team job 3)

Files: `src/render3d/pointCelly.ts`, `goalGather.ts`, `swingPose.ts` / `swingRig.ts`, `animCatalog.ts`, `choreo.ts`, `passMoves.ts`, `loneArm.ts`,
`idleLife.ts`.

## The choice

**What EA and the NHL show.** A shot is one whole-body shape after another: weight on the back skate with the hands behind the
hip, then the whole man over the front skate with the stick held out at the target. The held finish is what reads at 120 px.
A carried puck crosses the body, and the hands, the head and the shoulders go with it.

**Why ours cannot.** A shot is an upper-body clip over skating legs, then blended, leaned, gripped and foot-locked by later
layers. Every layer pulls toward the mean, so load and finish both shrink. Two men with the same clip look the same.

**Three ways to rebuild.**
1. More Blender clips on the old layers: the same averaging, and every clip means a glb rebuild.
2. Bought or captured clips: none for sale that fit, ours looked bad on the rig (20 Dec).
3. **Keyed whole-body poses in TypeScript, written last (chosen).** `swingPose.ts` already does this for the slap shot: a table of
   what the hips, trunk, head, skates and stick do, timed from the release, solved onto the rig after everything else. The blade
   is pinned to the sim's puck at contact, sizes and aim are parameters, and a variant is another table.

Agreed with job 2 (skating core): `pose.swingW` counts as a full-body clip. The core's share is `1 - swingW`, `keyRig` stays the
last writer, and `swingW` must be continuous. Their `BodyAsk` gets `hips`, a signed `kick`, and `args { strength, variant, aim }`.

## The point (done, back in the pool for assisted goals only)

- The scorer looks at the passer, his chest follows, then a gloved index finger with two short jabs. The passer skates round in
  front of him, answers with his stick up or a finger back, and comes in.
- Never a salute: the upper arm hangs at the ribs, only the forearm points. `POINT.open` caps the elbow and `POINT.under` keeps the
  glove below the shoulder. `pointCelly.test.ts` holds both. The old clip's free arm is held down at load (`tamePoint`).
- If the passer is far round, the man turns skates and all (`POINT.round`, `POINT.spin`).
- The finger is `FollowSkeleton.finger`, so it only shows on the bought man.
- Check: `R3D_PORT=5203 node scripts/dev/render3d-harness/point-shots.mjs <dir> --goal=0`, then `tile.py`. It also prints the numbers.

He also jabs the finger three times, nods, and drops the arm as the passer gets there. There is no shout: no jaw work was done.

## A man turns to where he passes (C3, Max, 25 Dec)

It was the passes, not the shots (those turn the body 0.9 s ahead already; 60 of them within 28 to 74 degrees at the chest). A pass only turned his shoulders, 40
degrees at most, while his skates kept the sim's facing. `passFacing` in `passMoves.ts`: from 1 s before the pass he comes round, the way he is nearer to, until his skates
stand within 62 degrees of its line (28 ft and longer) to 85 (13 ft); shorter ones and drops he may leave behind him. At most 150 degrees/s, as for a shot.

Check: `face-puck.mjs --hard=13 --shots=0 --passes=60 --seed=95` (`--turn=0` = without). Untuned seeds 95 and 140, 120 passes: chest more than 60 degrees off 32 to 5,
more than 90 16 to 2, hips more than 100 41 to 20. Second before the pass, blade to puck .445 to .328 ft (seed 140), .314 to .245 (seed 7).
Weak: the hips lag the skates by up to 60 degrees when a stride or crossover has them turned; on seed 140 puck jumps 29 to 34 and elbows over the shoulder 2.0 to 2.4%
(seed 7: 31 to 14 and 2.1 to 1.6%). A man who gets the puck under a second before he sends it 180 degrees back does not make it all the way (seed 95 12.15 p12).

## Celebration arms: what bent them backwards (Max, 25 Dec, the third time; four causes)

The check is `scripts/dev/render3d-harness/celly-limits.mjs` (every man of the scoring side, both hands, from the goal to the bench, read off the bare
joints, so no cloth in it) and `src/render3d/cellyArms.test.ts` (every clip). `armTruth.ts` gained `behind` and `crease` and `FOLDED`, the limits.

1. **The point's stick arm** (both of Max's pictures, every point). The glove was put back at his hip with the shaft swung round behind him. The
   elbow was told to hang DOWN; from a shoulder that leans over the hip, down is forwards, so the elbow went in front and the forearm to his back. And a
   top hand has its thumb to the blade: a shaft behind him needs the forearm turned right over, hence the wrist at 100 degrees. Now `CARRY`: the hold he
   skates with, less the low hand. `keyDown` takes an `elbow` direction for this.
2. **`noLoneArm`**, my own rule: it bent the arm to a fist by his chin with "up" taken from the rink. Bent over on a knee (swipe, knee, pump) that is behind
   his back. It now bends in his trunk's frame, and an arm thrown out behind him comes round to the front.
3. **The mates' stick arm in the hug**: the glove at their own hip (elbow at 100 degrees, winged out behind). `GREET_STICK`: it hangs, the stick lies out beside.
4. **Men in the air and legs out to the side**: `standTall` put the hips up 0.42 ft over wherever the stride had the skates, and `braceRig` only bends legs, it
   does not reach. `standOver` brings the skates in under him and goes up no further than his legs do. The scorer stands up by it too.

Tried and left out: a price in `follow.ts` for a drawn shoulder that folds back. Rare to begin with (12 short runs in 20 goals), and in plain play it cost elbow
jerks (seed 3, 20 s at 60: 315 to 353) for almost nothing. `jank-meter.mjs` reads our bones, not the drawn arm: it cannot see a change in `follow.ts`.

`soundArm` is what is left: an empty arm's shoulder stops at 29 degrees behind him and an elbow bent the wrong way opens.

Still there: wrists bent sideways in the slow glide to the bench (t 9 to 11.5, the ordinary two-handed carry, not a celebration), and a stick that a
greeting man sweeps past at chest height as he comes in (job 12's item 4).

## No lone straight arm (every celebration)

`loneArm.ts` runs on the drawn scorer after his clip and its blends. An empty arm that goes up on its own, from level to overhead,
becomes a bent fist pump: elbow by the ribs, fist by the chin, beating. Two arms up together stay. In "raise" the stick goes up in his
top hand, elbow bent, pushed three times. `loneArm.test.ts` runs the rule over every `celly_*` clip at 30 Hz. (A bend of 105 to 125
degrees with the elbow at the shoulder still read as a straight arm: the loose sleeve fills it. The outline has to break.)

## Passes (on; `?passes=0` is the old way, `?pass=sweep` forces one) and receptions (OFF; `?takes=1`)

- `passMoves.ts`: sweep, snap, backhand, flick, saucer, drop, first-time. Shoulders, arms and stick only (`keyRig` without a `hip`), so
  he passes in stride. Every move works in any direction: the blade draws back from the man he passes to and follows at him.
- Forehand ahead and across, backhand from 0.25 rad out to the stick's side. Past that the low hand cannot reach a forehand.
- The blade is never nearer the top hand than the stick lies (`LIE_FT`): a straight draw back went through his feet and threw his
  arms out at shoulder height.
- Receiving (`takeFor`, `takePose`): read off the DRAWN puck. The blade goes out 0.9 ft to meet it, square, then gives 0.45 to 0.95 ft with
  it. Softness is the man's own. A puck from behind gets the blade turned to it, no reach.
- Weak: the low glove is off the shaft by 0.2 to 0.5 ft in the worst tenth of frames, as the move blends in and out. The old clip was 0.1.
  Leaning the trunk to the hand was tried and changed nothing in play. About one pass in ten leaves a foot or more from the blade, as before.
- 18 passes on the skating core, old / new (24 Dec, round 3): forearm in the trunk 0.7 / 1.6% of frames, stick through a thigh 0.3 / 1.1%,
  forearm in a thigh 0.4 / 0.6%, one-frame jumps 0 / 2 (both in pass 95). Low glove off the shaft in the worst tenth, middle pass: 0.12 / 0.29 ft.
- The core's `lastWord.ts` holds hands to a carry's speed unless `fast` says a swing is on. A pass no longer goes in `fast`:
  `passWordFor` hands over a `PassWord` instead (job 2, 24 Dec). `passQuick(move, u)` opens the cap (1.5 times, a shot is 8) only from 0.07 s before
  the second key to 0.18 s after the release; in the last 0.2 s the blade is steered to the puck. So the second key of a pass is where the sweep begins:
  keep that true in new moves. `seePass` moves a planned pass to when and where the DRAWN puck leaves him (up to 0.2 s before the event).
- Receptions are off: they meet the clipping limits (measured before the core) but at the wide camera hardly differ from the old
  (`build/next-level/3/shots/takes-wide-before-after.jpg`).
- No bank pass: the engine has no such pass (the nearest is `rim`, and seed 3 has none).

## Arms and stick kept out of the body (`armRoom.ts`, round 3)

- `stepRoom` takes the best small step each frame from where the arms are (turn about the blade, hands up, elbows out). Springing to the
  best answer of a grid did not work: it flips sides between frames. With no way out the move is toned down (`less`).
- `keyRig` uses it through `room` (only poses without a `hip` and with `level`: passes, receptions, the stick tap, not shots).
- `clearHold` (`swingRig.ts`) does the same for a two-handed hold some other pose left. On for faceoff centres (`holdRoom`, `?hold=0|all`).
  `all` gained almost nothing on the 18 passes, so it is not on. (Round 3 also said it did nothing for backhands: it never reached a shot.)
- After a shot's pose (`shotRoom`, `?sroom=1`) it mends the bad shots and spoils clean ones (one went from 0 to 9.7%), so only the backhands, which
  are off, use it. Forehand shots are mended in their tables.
- **The faceoff centre (round 4):** 1.1 ft further from the dot than the sim has him (`FACEOFF_POSE.back`, eased with the stance), chest turned 0.4,
  weight a little back, and his own limits (`drawRoom`): the stick may go round him, the hands may not go up. Top glove 2.4 ft up, his hips 2.3 (before:
  about 3.3). Four centres: stick through the thigh 0; one has a forearm on a thigh 8% of the window, the others under 1%.
- The point: the glove on the stick was placed off his skates, so his chest turned into it. It is placed off his chest now. Three scorers,
  forearm in the trunk 58 / 48 / 6% before, 0 / 1.5 / 2.9% after. Weak: scorer 1701.85 p38 still has a forearm in a thigh 20% of the window (24% before).

## Puck protection (OFF; `?shield=1`)

`shieldPose`: with a man within 5.2 ft the carrier gets low and puts his body between. It hardly shows at the wide camera (`shots/shield-wide.jpg`,
two men), and one of three men measured had a forearm in the trunk 9.7% of frames.

## Small life off the puck (on; `?idle=0`, `?idle=tap|look|knees` forces one)

`idleLife.ts`: an open man bangs his stick for the pass, a man looks over his shoulder, and at a whistle some lean on their knees with
the stick across. Each man has his own clock; in 45 s of seed 3 there were 16. To do: adjusting a glove, more at the whistle.

## Who owns the legs in a shot (tried on `?core=1`, 24 Dec)

The shot does. `pose.swingW` is 1 through a shot, the core's share is `1 - swingW`, and `keyRig` writes last. The same wrist shot drawn on
the old legs and on the core came out the same frame for frame. A pass, a reception and the idle life leave `swingW` at 0: the legs are
the core's all the way through. Only one wrist shot has been looked at. 18 passes on the core were
measured, not looked at: the same puck distance and stick numbers as on the old legs.

## The ask to job 7: a carried puck that goes side to side

**Why.** The drawn puck must stay within 1 ft of the sim's (VT17, and that stays). So the widest dangle we can draw is about 2 ft from
end to end, which cannot be seen from the wide camera. The sim's own puck has to move.

**Where.** Only in what the frame says: where `agentSim.ts` pushes the `frame` event (`puck: { x: clamp(pk.x ...`), while a skater
carries it. Leave `puck.x/y` (from `bladePoint`) alone, so steals, shots and passes are decided as today. No draw from the
random stream: use a phase from the player's id and the time, so results stay identical seed for seed.

**How far** (across the way he faces, from the blade point; plus = his forehand side):

| When | Path | Time for a full there and back |
|---|---|---|
| Under 18 ft/s, nearest opponent over 8 ft | 1.6 ft each way | 0.9 to 1.2 s, by the man |
| 18 ft/s and faster | 0.7 ft each way | 1.2 to 1.5 s |
| Opponent within 6 ft | held 1.2 ft to the side away from him, no swing | gets there in 0.35 s |

- Never faster across than 11 ft/s, eased (no corners), and never within 0.6 ft of the boards.
- Back to zero, eased over 0.2 s: before a shot's or a pass's wind-up starts, through a deke, a battle, a faceoff and the first 0.3 s of
  control. A release has to start from where the event says.
- If it helps, put the offset on the frame as an extra field (`puckSway`, ft): the renderer can then lead the hands by it.

**Check.** Same seed, same events before and after (only `frame.puck` differs), VT17 and VT18 still green.

**Built (job 7, 24 Dec): `src/engine/agent/puckSway.ts`.** The numbers above, in `PUCK_SWAY` (`on: false` = the old stream). It runs over the
finished game, not inside `emitFrame`: that way nothing in the game can read it, and it knows when the shot or pass is coming.
- `frame.puck` has the offset in it; `frame.puckSway` (ft, + = forehand) says how much of it is offset. Absent = none.
- 40 games, on against off, both leagues: identical box scores and events, and the same offside verdicts (`puckSway.test.ts`).
- A carried puck is moved in about 40% of its frames, some 1.7 ft from side to side over 1.2 s at the median.
- One change to the numbers above: the swing's middle is 0.6 ft to his forehand, not the sim's 0.9. With 0.9 the wide end was past his stick
  (the stream test allows 1.5 ft from a blade spot; 2% of carried frames were outside, the limit is 1%).
- Also still: the frames either side of a blue, red or goal line he carries it over, near the goalmouth, and when the sim's puck is
  not in front of him.
- **For job 3:** frames come every 0.23 s, so a 1 s swing is about four points with straight lines between them. Rounding the path between
  frames is the renderer's. `stickhandle.ts` still adds its own rocking on top; with `puckSway` present it may want less.
- **Not run:** VT17 and VT18 in the viewer itself (`viewer-truth.mjs` needs the built app). The rig model in `carryReach.measure.test.ts` keeps
  the blade within 0.05 ft of its target, with it on and off.

## The puck on his backhand for a backhand (job 7, 24 Dec)

`carryToBackhand` in `src/engine/agent/puckSway.ts` (`BACKHAND_CARRY.on`), on the same terms as the sway: the finished stream, results identical.
- At the release the puck is 0.7 ft to his backhand and 3.6 ft ahead. The shot event says where to draw it (`drawnFrom`; `from` is still where
  the engine shot from), and the flight eases back onto the sim's line in 0.25 s. Read by `timeline.ts`, `choreo.ts` and `releases` in the renderer.
- **Most backhands are caught and shot:** the engine lets them go about 0.25 s after he gets the puck, so there is no 0.4 s of carry. Those cross
  from the catch to the release. Only a longer carry has the puck there 0.4 s before; a load timed on 0.4 s will not fit the rest.
- About one backhand in five is left on the forehand (no `drawnFrom`): under 0.2 s on the puck, or blown dead as he shoots. Keep the old clip there.
- A backhand that is blocked is not in this: `blockedShot` does not say what kind of shot it was.
- Numbers: `SWAY_GAMES=10 npx vitest run src/render2d/backhandRelease.test.ts`. Not looked at in the viewer.

## For job 6: a trap in the arms (from stickhandling, 24 Dec; not checked in a celebration)

- `fitHeldStick` (`athlete.ts`) runs after the pose and lays the shaft through both palms whenever both hands count as on the stick. If the
  bottom arm cannot reach where the pose wants it, the whole stick turns to the glove that fell short: 0.5 ft short turned it 15-30 degrees,
  0.8 ft over 30. `LastWord` then fits both arms to that stick. So a bent arm may come from a reach that is too long, not from the clip.
- To see who moved it: log every write to `bones.stick.quaternion` (`_onChangeCallback`) with its stack, for one frame.

## Stickhandling (on; `?sway=0` leaves the engine's straight lines between frames)

- `puckPath.ts` turns the engine's `puckSway` points (one per 0.23 s) into a curve with its speed and the width of the swing he is in.
  `handleSwing` (`stickhandle.ts`) draws it up to 40% wider, inside the 1 ft (`CARRY_DRAW.maxOff`); the blade is behind the puck and hops over
  it 0.07 s before each turn. Where the engine holds the puck still (a man on him) he taps it, short and quick (`tapFt`, `tapHz`).
- **The hands go with it** (`HANDLE_HAND`, `athlete.ts`): the top glove is placed from the puck, 1.4 to 1.7 ft to the far side of his chest, at
  the height he carries it at anyway. Limits are off his CHEST, not his skates (it leans up to 1 ft off them). Only laid right over (`over`,
  1.4-2.2 ft) does it fade to the plain carry. Hips and shoulders: `HANDLE_BODY`.
- **Never bring that glove up or in, and never throw the elbow out to make room.** That was the bad arm Max saw on 24 December: up to 0.6 ft
  higher and 1 ft from the chest, the arm folded, the elbow stood over the shoulder (43% of frames in one test, 31% by more than 0.3 ft)
  and the glove came off the shaft (22%). The outflung elbow (`HANDLE_ELBOW`, `HANDLE_SIDE`) is gone.
- The hands are told 0.03 s early, not 0.13: the stick is turned after the smoothing now, so 0.13 put the blade ahead of the puck.
- **Both hands have to reach** (`HANDLE_REACH`): where the bottom arm is too short for a stick lying on the puck, the top glove comes in
  sideways, never nearer his chest's middle than 1.3 ft and never backwards (stick over his thigh). 1.4 let the blade off the ice in 2% of frames,
  1.0 turned the forearm over. Left short, `fitHeldStick` turns the whole stick to the glove that fell short and the blade stands in the air.
- **The stand-back changed on 25 December** (`CARRY_BACK`, `backStep` in carryAside.ts; engine-movement.md, "The lurch"): it may only drift now, 0.5 ft/s. The next
  point describes its size and limits, which stay.
- **He stands back from the puck** by what his blade overshoots, up to 2.3 ft (`carryStand`, `CARRY_STAND`; `?stand=0`), never nearer the boards
  than 3.2 ft or a man behind him than 3.4 ft (he looks 0.3 s ahead for one). Both blue lines, and the goal line within 7 ft of the middle, hold
  the puck to the engine's spot.
- **The catch** (`CATCH`, `catchPull`; `?catch=0`): he sees the puck 0.5 s out, aims the blade where it will be, eases back for it, and the puck is
  drawn to the blade by up to 0.9 ft over its last 0.15 s. 22 catches, seed 3: blade to puck at the catch 1.3 ft at the median
  (was 2.5), 0.36 at 0.07 s, 0.03 at 0.2 s; over 0.45 ft off in 32% of the first 0.3 s (was 38).
  Still far: catches where the engine hands him the puck from 4-14 ft away (seed 3: 416.08, 1386.38, 1393.58, 1397.13, 2039.12).
- **Arms, measured** with `armTruth.ts` on our bones, seeds 3 and 7, clock 60, 404, 1386, 2036, 8 s each, the carrier, `b2161f61` -> now. Top arm:
  elbow over the shoulder 50 -> 12%, by more than 0.3 ft 20 -> 0%; elbow folded past 145 degrees 11 -> 0.2%; wrist sideways past 45 degrees 73 -> 38%;
  glove off the shaft 3.7 -> 1.9%. Worse: forearm turned past 80 degrees 11.5 -> 19%, elbow over 16 ft/s 0 -> 1.7%. Bottom glove off the shaft
  11 -> 13%. Puck over 0.6 ft from the blade 23.5 -> 5.6%.
- **VT17 is red, and stays red for now** (coordinator, 24 Dec: the viewer sees blade and puck, never the engine's point; puck on the blade wins; the
  bound and the check stay as they are). Why: a stick held in two hands swings on an arc, blade 5 ft ahead of him in the middle and 2.5 to 3 at his
  side; the engine's puck crosses in a straight line 2.6 ft ahead. The rest has to come from where he stands, and a man or the boards behind him
  often leave no room. It was red on `b2161f61` too (built app, eight scenario kinds, drawn puck within 1 ft of the engine's: 23% then, 38% on `220575c3`).
  VT23 (puck on the blade) there: 86-99% by scenario.
- **Tried and dropped:** the puck drawn on that arc with the step back at its known 1.8 ft (harness, seed 3: 58 -> 62% within 1 ft, but 38 -> 36% in the
  app, and he came within 1 ft of another man's trunk); a firm leash at 0.95 ft (94% within 1 ft, but the puck on the blade fell from 86-98% to 18-79% by scenario); the glove
  further back (the arm turns over, the puck no nearer); a step sideways; the engine's puck carried up to 1 ft further out (no gain: what is left is men behind
  him and the first 0.4 s after he gets it).
- **Hand-overs** (101 of them, seeds 3, 5, 7): the puck is drawn about 21 ft/s faster than the engine's at the median and 60 at the 90th percentile
  while it makes up the gap; a loose puck catches up at most a quarter faster than it flies, so from 1.4 ft off it often takes longer than 0.15 s. One pass
  jumped 14 ft in one picture (seed 3, 417.0 s): the tracker let go past 12 ft; now 16, the largest let-go step on that seed is 2.4 ft. Open: seed 7,
  2046.1 s, the puck goes the wrong way for a few frames as p23 takes it and he moves it 2.3 ft in one.
- **VT18:** one delayed offside with no whistle (NAS v BUF, seed 1001, `dZoneCoverage` 1326.8 s, P2 19:37, away p42; on `75a54581`, other save). On the
  engine's stream alone, 24 games each: `b2161f61` 1 in 4,554 entries, now 0 in 4,770. The coordinator has it.

## The stick held straight out in front (24 Dec)

Share of men with it, no action clips, seeds 3 / 5 / 7: base 11 / 12 / 12%, with job 2's `bladeAim` (`6e21b65d`) 7 / 7 / 8%, with these two on top 5 / 5 / 6%
(`b2161f61`, seed 3: 7%). Meter: `lance.mjs`.
- One hand: the loose carry pointed the stick almost straight ahead. Now half way round to his forehand side (`athlete.ts`): 26 / 59 / 43 -> 9 / 12 / 7%.
- Chest turned to his backhand side: the stick went round with it until it pointed forward. It now takes 0.3 of that turn (`SHAFT_AWAY`), all of it the other way.
- Arms of men without the puck (`arm-guard.mjs`): top wrist past 60 degrees 12 / 12 / 13 -> 7 / 8 / 9%, forearm in the trunk unchanged.
- In the built app, eight scenario kinds, all men: 16-28% -> 5-9%.
- The carrier still has it in 12 / 25 / 22%: his blade goes where the puck is.

- **Next for the arms:** passes turn the top forearm past 80 degrees in 55% of frames (was 36) and bend the wrist past 60 in 12% (was 0); a check into
  the boards lifts the low elbow over the shoulder in 10%. Seed 3, six stretches of 20 s. Scripts and tables: `build/next-level/3/arms/`.

## Battles on the boards (on; `?boards=0`, `?wallroom=0` the old lean, `?wall=lean|hip|dig` forces a kind)

- Three kinds, by the pair and the time (`wallStyle`): `lean`, pinned low with his back turned and the other tall over it; `hip`, both low and side
  by side; `dig`, the man on the wall kicking at the puck. A pinned man with no puck turns away from the other wherever the puck is.
- `bulkApart` + `wallContact`: the two upper bodies come up against each other and not through each other. Measured along the line of their
  hips: leaning at each other they cross at the neck, and the nearest way out of that is on through.
- Eight battles, both men: frames with one inside the other 13.5 -> 4%, the pinned man's forearm in his own trunk about 20 -> under 5%.
- Weak: two of the eight still overlap for a moment (614 and 2322 s of seed 3); the pinned man's stick grazes his shin in up to 8% of frames.

## Shots (on: wrist, snap, one-timer; off: backhand)

- `shotMoves.ts`: one table per move, same format as the slap shot, plus `at` (the blade's path on the ice, off the release spot).
  Three wrist, three snap, two one-timers. A man has a favourite (55%) and the pick is the same on every replay.
- The blade stays on the ice and the puck on the blade through the load. That took four things in `swingRig.ts`, all under `level`: his
  own blade and top hand are moved onto the keyed ones (`from`), never two stick angles averaged; the draw-back swings wide of the
  skates (`WIDE_FT`); the top hand keeps its height; and the last word is the ice, not the low hand (`shaftThroughPalms` `down`).
- A shot with a planned move gets no last-inches nudge and one lead rule from the start (`swingOf`). With both rules he jumped
  a third of a foot in one frame as the move began.
- Compare: `?shots=0` is the old way, `?move=snap_kick` forces one move on every shot (not slap or the knee one-timer).
- The load (round 2): hands between hip and chest, the shaft well out from him, the blade behind the back skate, drawn off his body until
  the last 0.2 s. After the release he glides through the finish and his eyes follow the puck.
- Weak: the forearm still cuts the trunk just before a kick or low snap's release (4 to 6% of frames; the quick snap is clean).
- **Backhands wait for the puck.** The engine calls a shot a backhand when he faces away from the net (`shotType` in agentSim.ts), but the puck is
  still on his forehand: on four drawn men the blade was about 3 ft out on that side at the release. So the new load, on the backhand side, has to
  drag the stick across him. `back_sweep` and `back_roof` have new loads (searched on the bare rig: nothing inside him there), but drawn they still
  clip: forearm in the trunk 8 to 21% of frames (sweep), 5 to 36% (roof). Off; `?back=sweep|roof`. Needed: the puck on his backhand from about
  0.4 s before a backhand's release, some 0.7 ft to that side and 3.6 ft ahead of him.
- 27 forehand shots on the core: only wrist sweeps, kick snaps, one low snap and one slap touched him. The kick snap's hands went 0.3 ft forward
  at the release and its contact 0.3 ft out: seven kick snaps, 0% now (four of them clipped before, worst 12.5% stick through a thigh); one has 2 new one-frame jumps.

## The rest on the core (round 4)

- Celebrations, scorer 2254.60 p35 with each forced: up, raise and outta clean; ear and snipe under 3%; drag forearm in the thigh 10% (37% without the
  core); swipe 19% (14% without), the stick arm over the raised knee; the point 6% (0 without), the sleeve on the hip by about 0.1 ft.
  Moving the point's glove up or out did not change it: a later layer decides. The tap was not measured.
- Idle life, ten moments: eight clean; one stick tap has a forearm in the trunk 6.5%, one man leaning on his knees a forearm on the thigh 12%.
- To do: tips and jams still play the old clips.

## Taking the puck, blocked shots, a steadier shaft (24 Dec, evening)

- `takePuck.ts` (on; `?take=0`): the puck keeps the speed and way it came with and settles onto the blade; a brief touch leaves it on its path
  and the blade comes to it. 47 takes, old / new: change of speed in one picture, middle 28 / 14 ft/s, worst tenth 68 / 57.
- `blockedRelease.ts` (on; `?blocked=0`): a blocked shot's swing was timed 0.1 s before the block and placed at the blocker. Now it is read
  back along the puck's frames. 47 of them (seeds 3, 5), old / new: puck on the blade at contact 85 / 98%; 7 / 1 swings with the puck 11 ft or more away.
  The cues are read in `setEventStream`: a harness switch for them has to be set before that, not before `load`.
- Steadier shaft (always on, shots only, end of `keyRig`): laid from the top palm to the blade's spot, then the low glove goes onto it, instead of
  through both palms. 22 forehand shots of seed 5, pictures with over 0.4 ft of shake: 21 / 5.5%. For passes it was worse (low glove off 23 / 31%).
- New backhands `back_sweep`, `back_across`, `back_roof` (OFF; `?back=auto|sweep|across|roof`): the load works (0% in the trunk), the finish does not.
  Forearm in the trunk 1.3% on seed 7 and 7.0% on seed 1, limit 1.8; wrist past 60 degrees in 21 to 31%, the old clip 8 to 10%. Ten changes of
  trunk turn and glove place in the finish: what helped seed 1 hurt seed 7. Next try: give the finish back to his carrying hands, as in the load.
- p43, seed 5 at 238.6 s (the wind-up began while he was still taking the puck): the load now comes in from the moment he has the puck to 80% of
  the way to the release (`from`, `LOAD_IN`, `?load=0` the old way). His worst blade jolt 871 -> 542 m/s2, the puck's 707 -> 424. All shots held
  under 0.7 s, median worst jolt, seeds 5 / 3 / 7: 544 / 553 / 616 -> 493 / 506 / 543; the worst tenth is no better.

## Standing to the side of a carried puck (24 Dec, night; ON, `?aside=0` turns it off)

`carryAside`, `CARRY_ASIDE`: the puck stays where the engine has it, he stands up to 2.2 ft to the side until the middle of his stickhandling is
2.6 ft on his forehand side. The step fades out as another man comes from 9 to 6 ft (now or 0.4 s ahead): without that, seed 5's top elbow was over
the shoulder 3.1% of the time. Off -> on, seeds 3 / 5 / 7:

| | off | on |
|---|---|---|
| stick straight out | 14 / 25 / 23% | 9 / 21 / 17% |
| top elbow over the shoulder | 0 / 1.3 / 0% | 0.3 / 0 / 0% |
| low forearm in the trunk | 0 / 0.2 / 0% | 0 / 0.7 / 0% |
| top wrist past 60 | 25 / 23 / 15% | 18 / 18 / 14% |
| skate across its own line, worst tenth, ft/s, carrying | 4.3 / 6.1 / 6.3 | 1.5 / 6.8 / 5.0 |
| the same after he lets go | 0.5 / 0.6 / 4.4 | 1.1 / 0.8 / 4.5 |
| off the engine's path after he lets go, worst tenth, ft/s | 5.1 / 4.2 / 13.0 | 5.7 / 4.3 / 13.1 |

Film: one pass and one shot on seed 3, wide and close: same spot and pose at the release. The fade costs part of the gain (it was 7 / 19 / 14%).

## Jams and tips (24 Dec, night; ON, `?jams=0`, `?tips=0` the old clips)

- **Jams** (`jam_dig` two stabs, `jam_shove` a lean; `JAM`: a snap or wrist shot from under 9 ft by a man who has had the puck 0.12 s). 13 in seeds
  3, 5, 7. He gets down over it, the blade stays low; the old finish stood him up with the stick high. Forearm in trunk 0 / 0.5 / 0%
  (was 0 / 0 / 3.3), wrist past 60 5.7 / 5.9 / 7.0% (first version 29 / 35 / 32, old clip 19 / 27 / 16).
- **Tips** (`tip_lane` waits in the lane, `tip_sweep` comes into it late). The blade is put on the puck's lane, read off the engine's path (`tipMeet`),
  and stays on the ice 0.25 s after. Of 8 tips in seeds 3, 5, 7 four show a new move; three keep the clip (the puck passes behind him or on his
  backhand), and p10 (seed 3, 3097.7 s) is owned by the tie-up in front. Forearm in trunk 0% as before; wrist past 60 14.8 / 0 / 0.8% on seeds 3 / 5 / 7
  (first version 22 / - / 50, clip 15 / - / 3). What is left on seed 3 is mostly p10, whom the tie-up in front poses, not the tip.
- The wrists were tuned by a search over hands, trunk, hips, stick and feet, three seeds at once. It was scored on the same moments it was
  tuned on, so other seeds may read a little worse.
- **The tipped puck arrives on time**: its way in now ends on the drawn blade at the event (all five blade tips 0.0 ft, within 0.017 s; clip
  0.5 to 1.1 ft). **Off the leg**: where the lane is out of his blade's reach (`offLeg`) the puck strikes the nearer skate, 0.3 ft from the
  foot bone, and he plays no swing clip: p30 twice and p3 on seed 5 (his blade was 3 to 8 ft off before).
- The puck no longer stands still on the blade at a tip: the run-in ends in the drawn frame that shows the contact (`TIP_SHOWN`), and it is not
  held for a second one. Off a leg it slows to 7 to 33 ft/s for a picture or two.
- **Seeds never tuned on (11, 13), as they came out.** Jams: wrist past 60 6.8 / 4.9% (old clip 21.0 / 23.3), forearm in trunk 0 / 1.0% (0.3 / 0.7).
  Tips: wrist past 60 **8.2 / 4.9%, worse than the old clip's 2.0 / 2.2**, trunk 0; so the tips' wrists beat the clip only on the tuned seeds.
  Contact: all five blade tips 0.0 ft on time (clip 0.3 to 4.4). Off the leg: p25 (3080.1 s) 0.1 ft; p29 (seed 11, 2509.6 s) MISSES: the puck
  is 2.1 ft from him, as with the clip. Cause not looked into.
- Tried and dropped: a tip across to the backhand (forearm in the chest 5 to 30%, 60 variants), and `clearHold` on tips (more shake).
- `tableOf` is cached by the move's object, so a probe in the page can swap `SHOT_MOVES[k]` and measure many variants in one load.
- p38 "stick almost straight down", seed 3 at 2302.9 s (from job 2): not seen here: 60 degrees off upright, both hands, plain hold, no action of mine.

## The backhand and the takes, again (25 Dec)

- **Backhands stay OFF** (`?back=auto` to see them), decided on film. The load is better than the old clip: he faces the net and the blade crosses
  with the engine's puck (`puckOff`; his carrying hands swung 1.5 ft past it and back). The finish is worse: up on one leg with both arms
  straight out (sweep, across), or the hands folded by his face (roof). Next time: a new finish, low, the load kept.
- Numbers, sweep / across / roof (clip): wrist past 60 14.3 / 22.1 / 9.8% (9.8 / 11.9 / 15.8); forearm in trunk 0 / 13.1 / 0%; shake 0.5 to
  0.6 ft (0.13 to 0.2).
- Tried and dropped: the finish handed back to his carrying hands early (wrists worse). `armsOf` cannot do it: in `keyRig` it only counts while
  the blade is on the ice.
- Takes, from a clear angle: seed 5 at 2041 s: the puck is seen sliding in to the blade; with `?take=0` it lies on the blade 0.1 s
  sooner. Seed 7 at 2046 s is not judged: the lab's camera ends up in the bench from both sides tried.

## The stick that snapped away around a pass (Max, 25 Dec; two causes fixed, gone at a choppy pace, little changed at an even 60)

**The check**: `node scripts/dev/render3d-harness/stick-snap.mjs --port=5203 --seeds=12 --from=0 --secs=120 --pace=choppy|60 [--json=file]`. Every skater, every
picture, nobody drawn: gloves off the shaft, shaft out of both arms' reach, jumps of butt, blade and direction, away-and-back, and the step that did it. Not counted: a
fall, a fight, a celebration, the low glove while he is one-handed or tied up. **Serve a frozen copy** (`git archive` into `out/`), never the folder being edited.

**Causes, both seen in the run:**
1. `Eased.steer` (`motion/lastWord.ts`): in the last picture before the release it threw the blade six times what was left. Seed 3, choppy: the last word moved the blade 5-6 ft
   where the pose moved 0.4-3.3 (p40 at 216.62, p37 at 241.69, p24 at 1184.97, p18 at 1099.79). It now goes along the curve itself (`1fdf70fe`). `left` counts from the end of
   this picture, so the horizon is `left + dt`.
2. The pass's own pose flipped, at any pace: the blade was led straight under the top hand and came out the other side of him, and it changed its way of leading at 1 ft up and at full
   weight. It now goes round in front of the hand, one way from first to last (`swingRig.ts`, `passMoves.ts`; `07d7cba2`, `137f28af`). Test: `passHold.test.ts`.

**Around passes, old -> new, frozen copies (`4b4a0411` against `2f4301b4`), two minutes each:**

| seed, pace | blade jumps | turn jumps | top glove off | low glove off | butt jumps |
|---|---|---|---|---|---|
| 12 choppy (not tuned on) | 5 -> 0 | 5 -> 0 | 3 -> 0 | 11 -> 9 | 20 -> 19 |
| 7 choppy (not tuned on) | 2 -> 0 | 2 -> 0 | 2 -> 0 | 5 -> 6 | 11 -> 7 |
| 12 at 60 (not tuned on) | 2 -> 0 | 1 -> 0 | 4 -> 6 | 17 -> 11 | 23 -> 30 |
| 3 at 60 | 5 -> 4 | 2 -> 2 | 3 -> 5 | 15 -> 15 | 37 -> 38 |

**Weak:**
- The butt still jumps as often. Nearly all of it is the clip or hold under the pass, which moves up to 5 ft in a picture as the puck leaves. Not touched.
- At an even 60 the top glove trails a little more often (seed 3: p35 at 231.28 1.12 ft for 8 pictures, p36 at 273.05 1.08 ft for 10). It is put there by the last word's `step`, job 6's.
- Stick through the trunk, 24 passes on seed 12: 0.8% -> 1.8% of pictures (p32 at 152.15, p36 at 14.15, p42 at 21.95). Forearm in trunk 1.9 -> 1.3, stick through thigh 1.5 -> 0.2.
- Legs are level over those 24 passes, but one man (seed 3, p40 at 216.66) stands with his feet wide in the new code from one start of the film and not from another. Which way his legs
  choose hangs on differences of a hundredth of a foot. Whose choice that is has not been traced.
- `quality=3` not run, and no whole period on the final code.

**Two proposals to job 6, not in the branch**: a passer's glove beside the shaft does not count as let go (`LastWord.step`), and the carrier's low glove slides to the stick at the boards.

**Read in the quiet window, not run (25 Dec, 04:15).**
- The top glove off at 60: with the tag "last word" it comes into `LastWord.step` on the shaft (0.00-0.04 ft off; p36 at 273.05 0.39) and leaves it up to 1.12 ft off. In a pass that step lets the stick speed
  up by `stick 480 * passes 1.5` = 720 ft/s2 and the wrist by `wrist 215 * handPasses 1.8` = 387, each eased by itself: a stick that swings hard leaves the hand behind. Likely, not proven. Job 6's function.
- The butt at 60: more cases, each smaller. Seed 12: 23 -> 30 cases, 92 -> 100 pictures, largest 0.50 -> 0.40 ft. Seed 3: 37 -> 38, 119 -> 106, 0.48 -> 0.46. Those that start over 0.3 s after the release,
  as the pose hands back: 6 -> 12 and 11 -> 13.
- Films of the committed code at an even 60 (seed 3, p13 at 110.0, p15 at 98.75): `K:/Hockey Game/build/next-level/3/snap-1225/`. No choppy film of the committed code yet.

**After the window (25 Dec, 05:00-06:00).**
- Choppy films of the committed code hold (`snap-1225/choppy_p37.jpg`, `choppy_p18.jpg`, `choppy_p24.jpg`; job 4's real picture times, a 75 ms picture ending on the release). With real times the old faults are
  smaller (blade 1.9 ft in a picture) than in `--pace=choppy` (5 ft), which is harsher than the PC was.
- **The hand-back** (`3a253cdd`): `outS` in `PASS_MOVES` 1.4 times as long (tuned on seed 3; at 1.8 a snap or a touch lost its follow-through). Around passes, old code / snap fix / with this:
  seed 12 at 60 butt jumps 23 / 30 / 23 (92 / 100 / 63 pictures), top glove off 4 / 6 / 2; seed 12 choppy butt 20 / 19 / 15; seed 7 choppy butt 11 / 7 / 7. Blade and turn jumps stay at 0 on
  all three. Cost: forearm in trunk 1.9 / 1.3 / 1.9% over 24 passes; stick in trunk stays at 1.8% (old 0.8).
- **The top glove, traced** (job 6 owns `LastWord.step` and makes the change): it never lets go (`on` 1.00 throughout). p6 at 206.37 and p35 at 231.08: the wrist's own limit; with only that limit lifted
  0.71 -> 0.12 and 0.34 -> 0.12 ft, but p6's hand then goes 0.73 ft in one picture, so the hand has to follow the drawn stick. p36 at 273.04 (1.01 -> 0.47): the stick is eased up to 1.59 ft away
  from where the arm reaches, `short` is worked out before that step.

## The stick and the top arm through him around a pass (25 Dec)

Base `6ecdd117`. Counted as `action-lab.mjs` counts it, 24 passes a seed, but the shaft at 49 points instead of 9 (at 0.6 ft apart it passes his hip between two of them).

**Causes:**
1. The arm room (`armRoom.ts`) could turn the stick about its blade either way. Toward his stick's side it takes the top hand across his chest and past it, worse the further it went and with no small step
   back: seed 7 p19 at 131.4 turned 0.53 rad with the arm in him for 21 pictures. A pass or a reception never goes that way round now (`PASS_ROOM`).
2. The pass pose puts the blade off his skates and the hands off his shoulders, and a skater's shoulders are a foot or more ahead of his skates. With less than a stick between them the top hand was pushed
   back past his hip. Once the puck is gone the blade goes out by what is missing (`free` in `passPose`, `lay` in `keyRig`); up to the release it stays on the puck.
3. The shaft was judged at nine points and only just clear, and what comes after the pose drew it in. For passes and receptions it is now judged at its nearest point and kept 0.18 ft off (`shaftDepth`).

| | shaft in trunk, old code / base / now | forearm in trunk, old code / base / now |
|---|---|---|
| seed 12 | 1.5 / 1.5 / 0.0% | 1.9 / 0.8 / 1.2% |
| seed 3 (tuned on) | 1.0 / 0.7 / 0.1% | 1.4 / 2.6 / 0.8% |
| seed 7 | 1.5 / 0.8 / 0.0% | 2.7 / 3.1 / 1.9% |

Around passes, base -> now: butt jumps seed 12 at 60 20 -> 14 (44 -> 32 pictures), choppy 18 -> 11, seed 7 choppy 9 -> 5. Blade and turn jumps 0. Top glove off seed 12 at 60 1 -> 2. Receptions level
(seed 3 0.0 -> 0.0, seed 12 0.4 -> 0.3). Blade to puck at the release level (median within 0.03 ft). Tests: `passHold.test.ts`, a man in his crouch; without part 2 it fails.
Strips, base over new: `K:/Hockey Game/build/next-level/3/trunk-1225/`.

**Tried and left out:** letting a stuck arm look at the whole range and cross to the clear side: on the bench he went through himself five times as often on the way.

**Weak:**
- Seed 12's forearm is 0.4 worse than the base (still under the old code): p15 at 115.65 is new, 6 pictures as he hands back. What is left at the release is clear in the pose and drawn late by `LastWord.step`.
- Seed 12, p41 at 96.25: low glove off the shaft for 39 pictures, up to 1.08 ft (8 before) in the two-minute run; played from 2.5 s before, it stays on (0.05 ft). A loose glove not taken back: job 6's 13fed501
  is about that. Correction: the 2.5 s start only helps at an even 60. At the choppy pace it came off (up to 0.83 ft, 0.24 to 0.34 s after the pass) wherever the run started. Job 6 no longer sees it
  (96.13 to 96.90) with the glove work merged; not checked by job 3.
- p19 at 131.4 holds his top elbow at shoulder height for two pictures in the wind-up.
- Low glove events are fewer (12 -> 8) but longer (56 -> 89 pictures), nearly all of it p41.
- One reception still has the shaft in him: seed 12 p13 around 116.35, 7 pictures, the same before.

## The arms of a man without the puck (26 Dec; in the code, switched OFF: `?armswing=1`, or `armSwing` on the renderer)

Base `2ddff9f3`. `armDrive.ts`: how much a man swings (`armDrive`), his arms' own loose swing after the push (`loosely`), and what it does to the hold (`pump`).

- It follows the skating core's push (`core.beat`, agreed with job 2), never a clock. On NHL film the hand on the pushing side goes forward; our top hand went the wrong way, that term is faded out.
- Nothing in a glide, on the puck, or as a pass comes (gone in about 0.13 s then, over a push or two otherwise). Size and manner differ per man.
- The shoulders: only the renderer's `arms` input to the core changes. Job 2 agreed at most 1.0 (`turnMost`), not the 1.25 first asked for; to be measured again when their seat change is merged.
- `elbowWay.ts` (in `followArm`, job 6 agreed to this one step): the top elbow turned to its goal the shortest way, and where that led through his chest the limit put it back every picture. Seed 12 p18
  38.1 to 40.0: wrist held at 67 degrees for two seconds, 116 pictures over 60 degrees -> 0.

Top glove forward and back within 0.6 s (ft), old -> now; the film of real games shows 1.0 to 1.3:

| | cruising | speeding up | top speed | wrists bent past 60 degrees | arm in trunk |
|---|---|---|---|---|---|
| seed 12 from 20, 20 s (tuned on) | 0.32 -> 0.76 | 0.29 -> 0.88 | 0.34 -> 1.15 | 1.9 -> 2.3% | 0.1 -> 0.5% |
| seed 31 from 400, 20 s (not tuned on) | 0.23 -> 0.66 | 0.27 -> 0.57 | 0.26 -> 1.07 | 1.0 -> 1.9% | 0.0 -> 0.1% |

"Old" is `?armswing=0` on the same code, so it has the elbow step too. Lurches on seed 31 at 60, 45 s: 0.9 -> 0.9 a minute without the puck.

On 14aced94 with the shoulder turn down from .65 to .4 (`ARM_DRIVE.turn`; it cost lurches and hardly added swing), seed 31 from 400: top glove cruising 0.23 -> 0.62, speeding up 0.27 -> 0.55, top speed
0.26 -> 1.07; bent 1.1 -> 1.9%. At the choppy pace lurches a minute without the puck: seed 95 from 300 1.6 -> 1.6, seed 31 1.4 -> 1.7 (one more in 3.5 man-minutes). With .65: hand jerks 14 -> 13, lurches
at 60 0.9 -> 0.9. Film: `build/next-level/3/r15/armswing-close.jpg` (clear) and `armswing-broadcast.jpg` (three men, hardly to be seen): that is why it is off.

**Still to do before it is switched on:** the size (aim 0.8 to 1.0 cruising) without more lurches; hand and elbow jerks (jank meter), everything at the choppy pace, crossovers, a man whose two pushes overlap; job 6's list for the elbow (seed 12 p42 21.68 to 22.42,
p18 33.4 to 33.55, seeds 3 and 7 at both paces) against `2ddff9f3` itself; the elbow step on its own against the base.

**Weak:** cruising and speeding up are below the aim on seed 31 (0.8 to 1.0). Seed 12 p24 23.6 to 24.0: wrist at 71 degrees; what his wrist asks of the elbow lies in the middle of his chest, no way round helps.
A trial on the step that shares wrist bend with the elbow did not help him and is left out.

## The stick that snaps off and back on around a pass (Max's fault 7, 27 Dec)
**Cause.** A pass, a stick tap or a stick foul (`keyRig` with `room`) is laid over a hold he already has, and its low hand was solved from nothing: the palm
squarely under the shaft, whatever the pose's weight. Where the shaft lies far from that shoulder no wrist can do that, the solve ran the arm out straight and
left the glove half a foot off, and the last word made it more. So the moment such a pose began or ended, at next to no weight, a whole hold came apart:
seed 12 p41 654.15, a pass at weight .01: his own hold 0.00 ft off, drawn 1.02. p17 753.08, a tap at weight 0.00: .09, drawn .82.
**Now** the low hand starts from his own hold (palm, place on the shaft, elbow) and goes over to the keyed one by the pose's weight, no further than his
arm reaches, and slides along the shaft for the rest (`ownHold`, `easeHold`, swingRig.ts). Same two pictures: 0.00 and .12. Switch: `OWN_HOLD.on`.

`stick-snap.mjs`, 600 to 780 s, low glove off, times (pictures), before -> after. Seed 7 was not looked at while fixing:
| | in a pass | no puck near |
|---|---|---|
| seed 12, 60 fps | 11 (62) -> 6 (34) | 21 (209) -> 15 (139) |
| seed 7, 60 fps | 7 (13) -> 2 (6) | 20 (177) -> 12 (128) |
| seed 7, choppy | 3 (5) -> 1 (2) | 12 (49) -> 7 (32) |

No glove newly off by more than .45 ft. Butt jumps 33 -> 34 and 31 -> 32 times. Jerks a minute (seed 7, 160 s, counted one small step before the last code):
elbows 7.7 -> 7.9, hands 3.9 -> 3.9, blade 10.8 -> 10.7. Forearm through his own trunk .11 -> .08 % of pictures, the rest within .01.
Film: `K:/Hockey Game/build/next-level/3/pass-snap-1227/`. **The film does not sell it:** in these strips old and new are hard to tell apart, also close up.
Tried and out: only taking care in the solve (`SURE_ARM`) for these poses: 11 -> 9, the tap not helped.

**Left around passes:**
- The butt end's quick move, up to .4 ft a picture, as the puck leaves (19 on seed 12, 17 on seed 7): the hold under the pass goes over from carrying to resting. Not touched.
- Both gloves off together for 4 pictures, up to .8 ft, with a hold that goes into the last word whole: seed 12 p27 647.23, p41 612.97, p38 682.38. That is
  `LastWord.step`, job 6's.
- Taking a pass (9 on seed 12): the receive clip's own hold is .1 to .3 off already (p5 742.3). Not traced.
- The readings of 2.13 ft, 14 to 17 pictures, on men without the puck are one-handed moves: the hand leaves over half a second and comes back. No snap.

**Cuts, Key Moments, replays, clips:** all go through the same jump, so the faceoff fix covers them. Seeds 12 and 41: 366 holds after a cut, all whole at
once; a glove off 11 times, 23 pictures, worst 1.2 ft. In play 2 starts still come from nothing (seed 12 p40 560.8, seed 41 p27 1195.3), not traced.

## The group hug: level sticks, and men who sit low (27 Dec)
- **Level sticks.** `clearShafts` looked for any clear line, and a stick on its way up is often clear while it lies level at the others' shoulders: there it
  stayed. A level line now costs 3 s more than any other, and a stick that has room goes back down to the ice (`LEVEL.on`, goalContact.ts).
- **Sitting low.** A man who came in on a hard stop only got the same lift as the rest, from a foot lower down. His hips now come to at least .76 of his legs'
  length, no higher than his legs reach (his skates come in under him instead), and he begins to stand as he comes in (`STAND.low`, `STAND.wait`).

Every picture from 2.5 to 7 s after 12 or so goals (seeds 95, 31, 523, 60 fps), before -> after: a stick level at the shoulders 20.6 -> 7.9 s; a stick through a
team-mate 7.2 -> 5.5 s (1.4 -> 1.3, 2.1 -> 1.8, 3.7 -> 2.4), in 81 -> 81 separate moments; a stick turning faster than 9 rad/s 522 -> 374 pictures.
Choppy (seed 31): level 1.0 -> .7 s, through .3 -> .3 s. Hips under .76 after 3.8 s: 0 of 438 -> 0 of 432 on this base (8 of 886 before it), so the low man
is gone with or without this; what shows is that they come up a little sooner (seed 95 1809.8 p40, 3.6 s: .71 -> .80).

**Falls short:** the stick through a team-mate is down by a quarter, not gone, and just as often. Most are three or four pictures as men arrive at 10 ft/s, faster
than a stick can get out of the way. Longest left: seed 95 2732.1 p12 6.7 to 6.9 s, seed 95 1436.3 p20 2.5 to 2.7 s.
Tried and out (same goals, seconds through): keeping clear of where the others will be in .15 and .3 s, and a price on a way there that goes through a man. Both
came out worse than without (through 5.5 -> 6.6 to 7.5 s). Next idea: hold the last men a step further out until the sticks have settled.
Film: `K:/Hockey Game/build/next-level/3/hug-1227/` (the level stick is plain on both cameras, the standing up hardly shows).

## Sticks at a faceoff (Max, 27 Dec: "stick glitch sometimes detaches / floats during faceoffs")
Two causes, both measured on the drawn gloves with `faceoff-sticks.mjs` (every draw, all ten men, from the walk to the dot until 2 s after the drop, and after
jumps to five moments round each drop).

**After a jump in time (the big one).** Every replay is two jumps, and it hands back in the stoppage, just before the draw. A jump empties each man's clips
(`choreo.reset`), and the two-handed hold was then started like any clip: faded in over .3 s. Under it there was nothing, so his arms swung free beside a
stick that stood up in the air or lay feet away. A man put down somewhere else has had both hands on it all along: the hold is whole from the first picture
(`play(…, { settled })`, only on a jump and only when no hold is on). This was every jump, not only those near a draw. Switch: `renderer.holdAtOnce`.

**A centre over the dot.** `clearHold` turns the stick clear of his thigh and `solveArm` brings the low glove to it. Near the end of the arm's reach each
round of the solve missed by more than the one before, the other way, and the last one was drawn: half a foot off, somewhere else in the next picture, and
the last word took that for a hand that had let go. It keeps its best round now and goes on from there in half steps while it still misses. Switch:
`SURE_ARM.on` (swingRig.ts).
Only the man at the dot gets this. Given to every hold, passes and shots too, it made open play worse (seed 7, 2 min: hand jerks 3.7 -> 5.1 a minute, elbows
7.8 -> 10.3; the butt end jumped 10 times instead of 4 outside passes and shots in 4 min), so everything else keeps the old solve.

It is used for the reach only. The first version (a26648ea) also used it to choose the hold: that put the shaft in a centre's own legs or trunk in 70 of 3982
pictures at 60 fps where the old code had 3.

On base 458e22a9, the same draws before -> after, a glove over .35 ft off the shaft:
| | draws | times | pictures | worst (ft) |
|---|---|---|---|---|
| after a jump, all men, 60 fps (seeds 12, 95) | 16 | 473 -> 9 | 2457 -> 29 | 4.6 -> 1.3 |
| centres, played through, 60 fps (12, 95) | 16 | 20 -> 1 | 54 -> 2 | 1.1 -> .7 |
| centres, played through, choppy (41, 7) | 31 | 16 -> 3 | 25 -> 5 | 1.0 -> .8 |

A centre's shaft in his own legs or trunk: 3 -> 0 of 3980 pictures at 60 fps, 102 -> 94 of 3962 choppy. The jump row was counted with the first version. Counted
again on the final code (base 63e93fc6, 14 draws, no paired count before): 2 times, 6 pictures, worst 1.3 ft; the shaft in a centre's own legs or trunk 0 of 3478. Before the merge, on 40 draws of seeds 12, 41 and 95, the first version took jumps from 1221 to 22 times.

Left: wings and backs lose the shaft for a picture or a few now and then in play from .7 s after the drop (3 times in 16 draws, up to .9 ft, not changed by this).
Tried and out: a higher price for a glove off the shaft when the hold is chosen (.7 -> 2.5): the shaft went through the centre's legs three times as often.
The drop itself was filmed from one close side only, and the difference there is small; the jump is plain from the broadcast camera too.
Film: `K:/Hockey Game/build/next-level/3/faceoff-1227/`.
