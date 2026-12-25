# Anti-jank swarm, 25 December 2026

Max, 02:25: "now deploy an anti jank swarm refining what we have in 3d". No new features until this is done: what is
on screen now must move like people. Baseline: base `3d73b68c`; Max's play-test copy was `575f911e`.

## What Max saw (the list to close, in this order)
1. The puck carrier rocks when a defender is near him.
2. The stick snaps away from the body and back on some passes.
3. Arms, legs and torsos bend in unnatural ways during play; arms "in a lot of places".
4. The picture feels choppy.
5. Men float in the pregame.
6. Sleeves cover most of the glove.
7. The overhead camera does not show the men properly.
8. The goalie's bottle and drinking look unfinished.

## Who owns what
| Job | Area |
|---|---|
| 1 | Sleeves, cloth, sweater, letters |
| 2 | Legs, hips, trunk: pivot fix first, then the one-solve body |
| 3 | Stick against hands in passes, shots, tips |
| 4 | Late pictures, processor cost |
| 5 | Overhead and other cameras, match screen redraw |
| 6 | Arms, elbows, wrists, goalies |
| 8 | Floating men, feet on the ice before the game |
| 9 | Bottle (after job 6's goalie work) |
| 10 | The carrier's rocking, then his speed changing every quarter second |
| 12 | The hunter: watches whole periods with fresh eyes, finds, times and names jank; changes no game code |
Two jobs never change the same function: ask the owner.

## How a fix counts as done
1. Reproduce it first: game seed, second, man, camera. A film or strip that shows the fault.
2. Find the cause. No clamp or smoothing laid over a cause nobody has named.
3. Same seconds before and after, at normal speed first and then picture by picture, from the broadcast camera and one
   close camera. Look at every strip yourself (docs/3D-JANK-RUBRIC.md). A number alone does not close a fault, and
   neither does a still.
4. At an even 60 pictures a second AND at the choppy pace.
5. Nothing else worse: head, hand and foot jerks, stick to hands, clip-through, on seeds not tuned on.
6. Type checks 0/0 and the test files near your change green. The full set is run ONCE, by the coordinator, when your
   commit is merged (changed 02:50: ten full runs side by side made tests fail on time). Never widen a test's limit.
7. One fault, one small commit on the current base. Hand it over as soon as it is done; do not collect.
If it cannot be made better than what is there, say so and leave it out. Say what is still weak.

## Sharing the PC
- Pictures: `K:/Hockey Game/build/render-lock` and `render-lock-2`, one per job, ten minutes a turn.
- From 04:05 also `render-lock-3` and `render-lock-4`: the PC was 15% busy with two. Speed measurements take all four.
- Whole test runs: only the coordinator's.
- Measuring pages without pictures: one browser per job at a time, and close it when done. (03:30: nine of them starved
  every test.)
- Never remove another's lock. Speed measurements take both picture locks and wait for a quiet window from the coordinator.
- If Max opens the game (the coordinator says so): finish the step, release locks, write only.
- No sound. Never his saves. Never a real name, logo or brand in a commit.

**Max, 25 December 04:33:** will record gameplay with drawings (Epic Pen) and spoken comments on the decision making of the AI players. Remind at noon, then study the recording: play decisions, by game clock.
