# One owner for the body (draft, 25 December)

Status: agreed by jobs 2 and 6, accepted by the coordinator. Version 1 is WRITTEN on both sides behind `?body=1` (`oneSolve`, off by default) and
has NOT been type-checked, tested or run: Max was playing. Read from 575f911e.

## Why
Max: "arms legs torsos just bending in un natural ways during gameplay". Every layer below is reasonable alone. They write the same bones one after
another, and nobody looks at the finished man. The jank meters judge jumps, not shapes.

## Who writes pelvis, trunk and legs in one frame, in order
| # | layer | writes | what is wrong where it meets the next |
|---|---|---|---|
| 1 | clips and `rig.apply` (athlete.ts) | all | thrown away where the core has him, mixed joint by joint while it comes or goes (.24 s in, .14 s out) |
| 2 | `preStick`: brace, crouch, block, lunge, start, puck sway, feint, stroke | hips, spine, chest, neck, legs | each adds its bend to the last one's; several can add up; no total |
| 3 | skating core `pose` (preStick too) | hips to head, both legs | its own sums have no total: see below |
| 4 | `settleTorso`, only where the core is off (tie-up, faceoff, brace, hit) | hips, spine, chest, neck | up to six bends; the crouch comes AFTER the lean limit (job 6) |
| 5 | hit physics, fight | all | takes over the whole man: right |
| 6 | `inertialize`: blends, foot lock, `core.restore` | all | the core's body is put back; the blend had been on the rest |
| 7 | keys: take, shot, pass, shield, idle, getting up | pass, take, shield, idle: spine to head. Shot, getting up: all | the chest is set in the ROOT's frame while the pelvis stays where the core has it: the difference lands in the waist |
| 8 | `skatesDown`: skate heading, `feet.align`, `TieStance`; `iceUnder` | feet, shins, legs | only where the core is not full; the knee keeps its old side |
| 9 | last word | trunk joints, SPINE alone for the head, hips up or down .25 ft, legs again | up to 51 degrees in one joint, after the arms were laid on that trunk |

## The core's own sums (mine)
- Pelvis: follows his travel to 57 degrees, plus the push, minus the turn's lead, plus the stop (43 to 70), plus the action's (to 60).
- Chest: 35% of the pelvis, plus 26% of his look (to 25), plus the turn's lead (to 25, the hips 8 the other way), plus stop, pivot and action.
- No limit on the difference. With the signs together it passes 52 degrees, where a trunk ends.
- Forward to backward, the pelvis' target jumps from about +57 to about -46 degrees and the chest follows by a third.
- Pelvis and chest are pitched along different headings, so a turn in a deep seat is a side bend too.
- The knee follows its skate by .6 of the sine of the angle between them, and nothing bounds what is left.
- **Round 9 raised some of it** (on paper): "quick" stop 33 -> 42 degrees of turn, "long" 33 -> 36, "tall" and "heavy" less (21, 25); pivots up to
  18 more on top. Whether that is seen in play is for the measurement.

## The design
`motion/trunk.ts`, one owner per man, pelvis to head and both legs.

**Where** (job 6's proposal, taken over by job 2). Behind `?body=1`, where `LastWord.step` runs today, after the stick is on the ice and off the
boards: 0. `Arms.note` (where the gloves hold the stick), 1. the trunk word (`motion/bodyWord.ts`: pelvis to head, and the legs, once), 2. `Arms.step`, the arm solve (collarbones, arms, hands, stick). Nothing writes a bone
after that. Both are called `step(rig, who, dt, watch)`, start anew on dt = 0 or another man, and only record while `watch` is on.

**In.** Version 1: the finished pose is the request. Version 2: pass, take, shield, idle, shot and brace stop writing bones and hand in requests,
so the owner knows what each wanted. From the arms, optional: `{ turn, lean }`, up to .2 rad, 0 at first.

**Settle:**
1. Take the request (version 2: mix the requests by weight).
2. Chest against pelvis inside a person's range: free up to "comfortable", ever stiffer to the end, never past it. Turn, bend and side count
   together (a man turned fully cannot also bend fully).
3. What does not fit goes to the pelvis as far as the legs allow; the rest is refused.
4. The bend is shared: spine and chest, then neck. The head is held steady by all three and moves when that is not enough.
5. Speed and acceleration are capped on the joint angles, not on points in space.
6. Legs from the final pelvis: the knee over its skate, hip and ankle in range. What does not fit turns or moves the skate if it is in the air, and
   the pelvis if it is on the ice.

**Out.** The five trunk bones and the legs final, matrices current, and `refused` (how much turn and lean was not given).

**Arms (job 6).** One solve per arm on the frozen trunk, collarbone included. The stick's own corrections (ice, boards, chest room) go into that
solve. The blade keeps its place when the shoulders move; an arm that cannot reach moves the hold.

**Not in it.** Goalies, ragdoll, fighters, getting up: each owns the whole man. Coming in and out of them is an ask with a weight.

**One table of limits**: `src/render3d/motion/bodyLimits.ts` (job 6 writes it; trunk, neck and leg rows are job 2's), used by both passes and the meter.

## Order of work, each step off until it beats the old
1. Measure: share of time past comfortable and past the end, per joint, per layer switched off; 575f911e against the base before round 9.
2. Version 1 of both passes behind `?body=1`; the last word's spine and hips parts go into the trunk word. Same moments measured and filmed.
3. The core's own sums put in range at the source (pelvis and chest on forward to backward, stop, pivot).
4. Version 2: pass, take, shield and idle as requests, then shots, then braces, faceoff, tie-ups. `settleTorso` goes away.

## Signed
- Job 2: yes.
- Job 6: yes (25 December), with `Arms.note` added in front.

## Written so far (job 2)
- `motion/bodyWord.ts` + `bodyWord.test.ts`: the trunk word. Turn, fold and side share ONE range, each gives by its part. The skates stay where they
  are; the pelvis comes round after skates that point too far off it, and takes .3 of a turn the back refuses. Until job 6's arms are merged it runs
  inside `LastWord.step` in place of its trunk and head blocks; after the merge it is the middle call of the three.
- The old way too (`core.ts`): the hips' goal goes from "facing it" to "back to it" over .41 to .49 s by man (it jumped in one frame), the chest goes
  for where the hips are going, and chest against pelvis is held in the same range.
- `?body=` also picks the player model in the harness (whole, bought, own): the value 1 is ours only.
- Known gap: on a seek (dt = 0) nothing of this runs, so the first still after a jump is the pose without limits.

## To pass before it goes on (nothing run yet)
- `body-truth.mjs`, seed 3, from 60 s, 1200 s: base before round 9, 575f911e, merged with the switch off, merged with `?body=1`.
- `stick-snap.mjs` (job 3, 31b9781e on their branch): `--seeds=3,5,7`, with `--pace=60`, `30`, `20` and `choppy`, with and without `--q=body=1`, and once
  with `--q=quality=3`. Max's picture was choppy; every meter so far ran at an even 60 at full quality, so the body needs the same uneven run.
- Jank meter seeds 3, 5, 7, 11, 13 and clip-through, against the base on the same tree.
