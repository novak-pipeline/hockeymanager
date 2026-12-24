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

## No lone straight arm (every celebration)

`loneArm.ts` runs on the drawn scorer after his clip and its blends. An empty arm that goes up on its own, from level to overhead,
becomes a bent fist pump: elbow by the ribs, fist by the chin, beating. Two arms up together stay. In "raise" the stick goes up in his
top hand, elbow bent, pushed three times. `loneArm.test.ts` runs the rule over every `celly_*` clip at 30 Hz. (A bend of 105 to 125
degrees with the elbow at the shoulder still read as a straight arm: the loose sleeve fills it. The outline has to break.)

## Passes and receptions (on; `?passes=0`, `?takes=0` are the old way, `?pass=sweep` forces one)

- `passMoves.ts`: sweep, snap, backhand, flick, saucer, drop, first-time. Shoulders, arms and stick only (`keyRig` without a `hip`), so
  he passes in stride. Every move works in any direction: the blade draws back from the man he passes to and follows at him.
- Forehand ahead and across, backhand from 0.25 rad out to the stick's side. Past that the low hand cannot reach a forehand.
- The blade is never nearer the top hand than the stick lies (`LIE_FT`): a straight draw back went through his feet and threw his
  arms out at shoulder height.
- Receiving (`takeFor`, `takePose`): read off the DRAWN puck. The blade goes out 0.9 ft to meet it, square, then gives 0.45 to 0.95 ft with
  it. Softness is the man's own. A puck from behind gets the blade turned to it, no reach.
- Weak: the low glove is off the shaft by 0.2 to 0.5 ft in the worst tenth of frames, as the move blends in and out. The old clip was 0.1.
  Leaning the trunk to the hand was tried and changed nothing in play. About one pass in ten leaves a foot or more from the blade, as before.
- 18 passes, old / new: low glove off the shaft in the worst tenth of frames 0.10 / 0.18 ft (middle pass), forearm in the trunk 1.8 / 6.2% of frames,
  stick through a thigh 1.3 / 4.2%. The new ones read better and touch the body more.
- One-frame jumps of the chest were 2 old, 23 new: a pass begun while he was still taking one dropped the reception at once. It now lies
  under the pass or shot (`taking`). The six passes that jumped went from 23 to 7; the full 18 were not run again. What is left: passes 440 and 480.
- Receptions were only looked at close, never at the wide camera.
- No bank pass: the engine has no such pass (the nearest is `rim`, and seed 3 has none).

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

## Stickhandling (first step)

`stickhandle.ts`: the blade is told 0.13 s early (`HANDLE.leadS`, the lag measured in the arms), each player has wide, plain or quick
hands (`handsOf`), and the puck rides the blade while he handles it. `handle-probe.mjs` measures it. Weak: he handles it in under half
of his carry time, and the blade is still up to 2.6 ft off the puck (p95). At the wide camera it hardly
reads (looked at 24 Dec): the sweep is held inside VT17's 1 ft of the sim's puck, so a wider one needs the engine to move the puck, not tuning here.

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
- Backhands (`back_sweep`, `back_roof`) are written but off: the stick changes sides in the load and the roof's gloves cover his
  face. Seed 3 has no backhand to judge them on; find a seed that has.
- To do: tips and jams still play the old clips.
