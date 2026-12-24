# 3D animation jank: handoff note

Short note so each batch can start in a fresh session. Update it at the end of every batch.

## Rules for this work

- The hold is settled: both hands overhand, fingers hooked under the shaft, thumbs toward each
  other. Do not explore other holds and do not ask the owner about it.
- Judge by numbers (clip lint, gym metrics). One picture per finished batch, for the owner.
- Each batch ends merged into `improve-loop`. Stop and report after each one.
- Owner model files, the lab blend and video frames are never committed
  (`src/render3d/assets/owner/`, `build/owner-assets/`, `build/blender/` are git-ignored).

## Tools

- Clip lint: `blender -b <file.blend> --python scripts/blender/clip_lint.py -- --grip skater_grip.json --out report.json`
- Gym (real renderer, fixed clock, metrics per frame):
  `R3D_PORT=5183 node scripts/dev/render3d-harness/event-strips.mjs <outDir> --ev=shot --n=6 --seed=3 --model=owner --pre=1.5`
  (harness server: `npx --no-install vite --config scripts/dev/render3d-harness/vite.config.mjs --port 5183`)
  Per frame it writes `offL/offR` (palm off the shaft, ft), `axL/axR` (glove's grip line off the
  shaft, degrees), `overL/overR` (wrist asked past its limits, rad), `handGap`, elbow angles,
  `heelY`, blade-to-puck `gap`.
- Rebuild owner clips after any `posekit.py` / `clips.py` change: `npm run import:owner-assets`.

## Done

- **Batch 1 (clips):** glove cuff no longer twists; clips rebaked with the settled hold; low-hand
  grip axis flipped in the importer. Clip-lint bad frames 2257 to 1975.
- **Batch 2 (live arms):** the same hold now drives the live carry arms
  (`athlete.ts`: `HOLD`, `gripArm`, `holdArm`, `holdFrame`, `holdAt`, `TOP_HAND_HELD`). Applies
  only to rigs with glove data (the owner models); the default skater still uses `placeArm`.
  Gym, live-arm frames, median / p90, before to after:
  top wrist past its limit 1.50 / 1.88 rad to 0.35 / 0.54; glove off the shaft line 17 / 69 deg
  to 7 / 17 (top) and 5 / 58 to 0 / 9 (low); palm off the shaft 0.07 to 0.01 ft; elbows inside
  72 to 158 degrees; blade heel no lower than 0.35 ft under the ice (was 1.10).

- **Batch 3 (stick seat, 2026-12-04):** the owner's screenshot (hands stacked, glove beside the
  shaft) was the stick's PLACEMENT, not the arm solve: the top hand choked up to 1.5 ft down the
  shaft, and the stick was placed in the root's frame whatever the chest did. Now `seatTop`
  (`athlete.ts`) puts the top hand at the knob on the sphere of the shaft's length round the
  blade, where both arms reach and the top glove's own hold is cheapest; the stick is placed in
  the chest's frame (`yawT`, `elbowPole`); the low hand keeps 0.9 to 1.4 ft from the top one;
  `skate_start` goes one-handed (`GripContext.starting`). Hold sweep, two-handed frames: top
  wrist past its limit 5% of frames; relaxed top glove 1 deg off (median), knob 0.4 ft past the
  hand (was 0.7 to 1.5), hands 1.0 ft apart.
- New tool, the hold sweep: every skater over a stretch of play, grouped by clip and grip, top
  hand / low hand whichever way he shoots:
  `R3D_PORT=5183 node scripts/dev/render3d-harness/hold-sweep.mjs <outDir> --secs=50 [--shots=N --only=<clip> --bad=1.01]`

- **Batch 4 (keys from footage, skid, carry, 2026-12-04):**
  - `shot_wrist` / `shot_wrist_b` re-keyed pose by pose from Pexels 6848071 and 6847959 (boards in
    `K:\mocap-lab\workoards`, never in the repo): load beside the feet with the hands at the hips,
    a held load, the release in the last two frames, a held finish with the stick pointing at the
    target. Contact frames 11 and 9. `pass` re-keyed the same way (draw back, sweep, low held
    finish; contact 7). `poke`: the blade reaches the ice.
  - **How to key a two-handed clip so the solver leaves it alone:** give the TOP HAND (at the
    hip: `top(-0.7, -0.25, 0.3)`; `hipY` is 0.55 ft higher on the owner profile than it reads)
    and the blade's LINE from it (`blade=(x, 0.02, z)`, no `yaw`). The stick is rigid, so hands at
    the hips put the blade about 3.5 ft away. In the air, keep the top hand at least 1.35 ft from
    its shoulder. Check with `CLIP_REPORT=<file.json> npm run import:owner-assets`: `shift` must be 0.
  - `athlete.ts`: a clip whose blade is on the ice keeps it on the REAL ice in play (the stick
    turns about the top hand; the root banks in turns and the blade was a foot up or under).
    `choreo.ts`: no hockey stop over a swing (it ate the follow-through of half the shots).
  - Skates: `skateHeading` eases in 0.02 s and starts 0.45 ft up. Skid p50 1.25 to 0.62 ft/s,
    p90 6.7 to 4.4.
  - Carry: `TOP_HAND_HELD.fwd` 0.5 to 0.25. Shaft 55 to 45 deg (median), top glove off the shaft
    11 / 74 to 7 / 30 deg.
  - Hold sweep now, top glove median / worst tenth: relaxed 5/34, carry 7/30, pass 26/37,
    hockey_stop 19/48, check_boards 79/81, poke 57/88. Top wrist past its limit 5.2% of two-handed
    frames. Motion probe: hand/stick pops 1.5 a skater-second, body 0.017, frame p95 12.5 ms.
- New tools: `clip-strip.mjs` + `clip-strip-tile.py` (one clip frozen frame by frame on the real
  renderer, side and front: the pose-and-check loop), `motion-probe` `skidContexts` (skid by cause).

- **Body dynamics (2026-12-04):** a new direction the owner agreed: motion from physics and
  code over a few strong key poses, not more keying. First piece: `src/render3d/bodyDynamics.ts`,
  the torso thrown by a CHANGE of the sim's velocity and settling on an underdamped spring
  (`rink3dRenderer.ts`, `bodyDynamics` flag; harness `?dyn=0` turns it off for before/after
  clips). Typical throw 2 deg, 11 deg on hard cuts before the gains went up a third. Next pieces,
  in order: the same layer for hits, dekes and fights (the owner asked); inertial blending in
  place of clip cross-fades (`animLayer.ts`); stride push timed to the sim's acceleration.

## Known and still open

- Hold: `check_boards` (79/81: the one-handed stick at head height; a stick across the body was
  tried and crossed his face), `poke` (57/88: the glove's line against a stick that continues the
  arm), `hockey_stop` (19/48, the owner's own clip, body only), the first frames of `skate_start`.
- Keys the solver still moves more than 0.3 ft (CLIP_REPORT): `deke_fb` 2.5, `deke_fake` 1.8,
  `shot_onetimer` 1.5, `stickhandle` 1.4, `faceoff_tieup` 1.0, `deke_toedrag` 0.9, `shot_backhand`
  0.9, `shot_onetimer_knee` 0.7, `shot_tip` 0.6, `shot_slap_b` 0.6. Re-key them like the wrist shot.
- Skid left (18% of on-ice samples over 3 ft/s): bodies travelling more than 45 deg off their
  facing with the skate's turn at its 0.85 rad limit. A facing problem, not a stride one.
- Under the stickhandle loop the low hand is more than 0.3 ft off the shaft in 5.9% of frames.
- The carry cannot run flatter than about 45 deg while the puck is drawn 2.7 ft from his middle
  (the sim carries it 2.3 ft dead ahead; drawn within 1 ft of that).
- `posekit.py` puts the hands on the blade's side of the shaft; the runtime uses the shaft's top.

## Next

- One-timer and slap shot timing by the same loop (references: 6847959, 10770419 in
  `K:\mocap-lab
aw`), then the dekes and `stickhandle` (blade cupping: 6848074).
- Puck trailing about 2 ft after release, backhand heel under the ice, tips; then viewer-truth
  VT17 / VT20 / VT30 on the built app and one owner-model reel.

## 2026-12-05: owner's flag list (the work queue; judged in the viewer on the owner model)

Viewer: `http://localhost:5183/?viewer=1&model=owner&engine=agent&seed=3&t=0.3` (harness `?viewer=1`:
orbit, zoom, slow motion, frame step, one skater alone, loop any clip; `&reel=1` + `reel-record.mjs`
records every clip in a row).

Grip, settled from the owner's Fab pack (Shooting clip, owner keyed the stick's roll and called the
hands correct): both thumbs point to the BLADE; top palm down; bottom hand grabs from UNDER the
shaft, palm up; wrists near straight; gloves closed. Faceoffs are the one exception: the bottom
hand flips over the top (the old overhand hold). Importer: `grip` axes, `fist_pose.json`,
`<clip>.stick.json` side files in `build/owner-assets/` (git-ignored, read from the pack).
Snap / wrist / slap shot are the pack's Shooting clip cut at pack frames 26-34 / 26-42 / 16-42.
Neutral two-hand hold reference: pack Shooting frames 25-29.

| Clip | Owner's flag |
|---|---|
| skate_start | hands clip through the body; arms jitter |
| skate_stride | fine; hands / stick clip the knee a little |
| skate_crossover_L/R | hands and stick clip through the leg |
| skate_back | good |
| hockey_stop | the body does not turn fully sideways |
| stickhandle | horrible: glitchy arms, and the stick is just held to the side moving slightly |
| pass | arms and hands start position look bad |
| shot_slap | arms jump |
| shot_onetimer | arms not smooth |
| shot_tip | glitchy arms |
| deke_* (all) | arms look REALLY bad |
| poke | one hand juts backwards |
| check | arms bad; does not lead with the shoulder |
| hit_fall | too cartoony; the owner suggests physics for falls |
| faceoff_* | fine but the bottom hand must flip to overhand here; faceoff_tieup looks bad |

Owner also wants three two-hand skating postures picked by speed: neutral (the reference hold),
pushing hard (leaned forward, deeper stride), gliding (more upright).

Shared cause to attack first: every clip's arms are re-solved live each frame (`holdArm`) on top
of the baked arms, and with the under-hand bottom grip that re-solve jitters (elbow pops 1.35 ->
2.7 a skater-second). Sleeve twisting needs the pack's twist bones (the rig merges 75 bones to 22).

Not done / parked: RGBMocap is installed at `K:\RGBMoCap` (GVHMR, ExMR, FlowHMR ready; headless
via `worker_boot.py` stages, ExMR stages need `runtime_exmr`); the 14 reference clips were batched
to `K:\mocap-lab\work\rgbmocap\batch` (results unchecked); `K:\mocap-lab\scripts\smpl_to_track.py`
converts a solve to our joint-track format (lunge, follow-through and facing still wrong).
| stick blade | the blade mesh looks bad in game: a flat slab kinked at the heel (the pack's own stick looks right in Blender) |
| officials | the referees should be looking at the puck |
| skating to the bench | an elbow juts out as players skate off for a change (likely the one-handed carry's bent stick arm) |
| skating | owner found the steps heavy and choppy: cadence cut from 1.7 to 1.2 cycles/s cruising (pose.ts STRIDE_CYCLE_FT 9.5 -> 13), awaiting the owner's eye |

### Added 2026-12-05 (later)

- **Clip-through meter** (the owner's idea): `R3D_PORT=5183 node scripts/dev/render3d-harness/clip-through.mjs --secs=40`.
  Body as capsules on the rig's bones; counts frames where the stick shaft or a forearm is more than
  0.12 ft inside the torso, head, a thigh or a shin, grouped by clip. First reading, owner model:
  plain skating: stick through a thigh 33% of skater-frames, forearm through the torso 23%, forearm
  through a thigh 15%; stickhandle: forearm through torso 85%, stick through thigh 70%; check_boards
  forearm through torso 92%; skate_start forearm through torso 22%. After a thigh-clearance term in
  `seatTop` (`SEAT.leg`, `legW`): skating stick-through-thigh 26%. Not yet split by grip state (the
  one-handed carry does not go through `seatTop`). This is the number to drive down.
- **Momentum (owner):** a shot or any other action must not break the momentum the skater has built
  up: it has to read as one motion, never "he went into the shot animation". So: no whole-body
  takeover of a moving skater's legs and hips; actions layer over the skating; longer blends.
  The snap and wrist shots therefore stay upper-body; the slap shot's whole-body takeover is suspect.
- Scoring shots play at 0.55x for the last 1.3 s (`goalPace`, `goalSlowMo`). The cut to the bench
  in the goal sequence is OFF (identical frozen fist pumps). Bench heads ease after the puck.
- Stride cadence 1.7 -> 1.2 cycles/s cruising. The linesman's chest/neck/head follow the puck.
- Viewer: goals prev/next, rewind/skip, scrub bar, broadcast camera, follow the puck carrier,
  whole-body clip preview, every catalogue clip listed.
- **The rubber band at shots was `RELEASE_LEAD.maxFt` (5.5 ft):** the shooter's BODY was moved up to
  5.5 ft so his blade met the puck at release, then let go: on goal 1 he ran 5 ft ahead of the sim, slid
  6 ft backwards through the swing and caught up. Now 1 ft (worst offset from the sim during a shot
  1.2 ft on both goals of seed 3; puck-on-blade p90 0.19 ft, unchanged or better). A watched game
  runs at 0.85 of real time at 1x (`WATCH_PACE`); the eased slow motion through goals is off.

### Game flow (engine, not animation): the owner's "lull" complaint, 2026-12-05

"I can't stand how much lull states there are where a player is basically standing still holding
the puck in a corner with a defender slowly standing next to him... the game should feel more fast
paced in the flow of the game, not the playback speed."

Meter: `R3D_PORT=5183 node scripts/dev/render3d-harness/lull-meter.mjs --seed=3` (carrier under
5 ft/s with an opponent within 8 ft, runs of 1.5 s or more, from the timeline's own positions).
Agent engine, seeds 3 and 7: 24-27 lulls a game, 53-62 s in total (2.6-3% of the time the puck is
carried), longest 4.2-5.5 s; counting shorter spells too, about 200 s a game is spent slow with a
checker close (corner ~75 s, boards 40-80 s, open ice 60-90 s). Timestamps of the worst ones are
printed (seed 3: t=531 4.2 s, t=3692 3.6 s).

Fixed in the engine 2026-12-05 (`FLOW_PLAY` in `src/engine/agent/brain.ts`, on by default). Cause:
"protect" was a heading away from their net, which in a corner is into the boards (he stood on it);
the checker stepped in, the sim tied both up for 0.7 s and re-tied a man who spun off; and a carrier
behind the net and his checker in front pushed on the cage for up to 99 s. Headless meter:
`FLOW_MEASURE=1 FLOW_GAMES=96 FLOW_TRACE=1 FLOW_GATES=1 npx vitest run src/engine/agent/flow.measure.test.ts`
(output `.cache/flow.txt`; `FLOW_SET=FLOW_PLAY.on=0` reads the old play). 96 games off -> on: lulls
25.2 -> 7.7 a game, 53 -> 13 s, longest 99 -> 3.8 s; bad offensive-zone back passes 18.6 -> 2.7.
Open: VT12 against-the-push sits at 2.9% against its 3% bound with the switch on; a carrier still
stands on the puck with nobody near ~5 times a game (own side of the neutral zone on the wall);
one delayed-offside touch in 96 games goes unwhistled (seed 5003 P1). Nobody has watched it yet.

Second pass, 2026-12-06 (same branch of work, `FLOW_PLAY.danger / faceShot / dekes / clearSense /
commit / shape`, `DANGER_PLAY`, `DEKE_PLAY`, `HIT_PHYS.rubOut`; measures in
`src/engine/analysis/danger.ts`, printed by flow.measure as DANGER / SWARM / DEKES / BOARDS lines).
96 games, before -> after: passes to a man going off 49 -> 2.8 a game; passes from their slot back
to the point 27.6 -> 11.4; passes across his own slot 2.75 -> 1.5; dekes on a defender 2.8 -> 26 a
game (won 21% -> 59%); "backhands" released facing away 7.8 -> 4.3; against-the-push hits 2.65% ->
1.60%; goals 2.58 -> 2.84, shots 27.0 -> 27.5 a team-game; lulls 7.4 -> 10.0 a game (25.2 before
any of it). Tipped shots carry `tippedFrom` / `tipAfterS` (domain/events.ts TipSource).
Open: three defenders inside 12 ft of the carrier went UP (15.7 -> 24.1 s a game; the open slot man
is somebody's mark with the marker 9-15+ ft off: four fixes tried, the S1 coverage gate is back to
3.5 but this number did not move); board plays have no event (dumps emit none: ~440 a game are
decided, 269 of them the clear); takeaways 7.2 and giveaways 10.1 a team-game sit over the NHL's
6.1 / 7.8. Nobody has watched it.

(Earlier note, kept: replay those timestamps with the engine's telemetry to see which carrier option
wins there (brain.ts: `protect`, INCLOSE, the carry/hold EV, the checker's contain), then change
the decision, not the animation, and re-run the calibration measures (shots, goals, possession)
so the league numbers stay NHL-like.
| goalie, puck behind the net | he must not turn his back to the play: hug the post and look over his shoulder (owner, 2026-12-05) |
| carrying the puck | the puck looks dragged everywhere: add a passive, natural back-and-forth of the blade over the puck (left side, right side) as he skates with it; he may still just carry it some of the time |
| crowd and coaches | must be real 3D modelled people, not shapes (owner, 2026-12-05); an asset job: needs a model source the owner approves |

### Stopped here (usage limit), 2026-12-05

- Stick seat thigh clearance (`athlete.ts` `legCost`, `SEAT.leg` 0.55, `legW` 45, a FIXED crouch-thigh
  envelope off the hip joint). Clip-through with it: stick through thigh 26.6% -> 0.19% of skater-frames,
  forearm through thigh 14.6% -> 0.83%, forearm through torso 2.3% (meter now has an oval chest and
  splits by grip state). NOT yet re-measured for grip quality or twitch: an earlier, stronger version
  that followed the striding knee measured elbow pops 6.4 a skater-second (baseline ~2.5) and the
  owner saw it as twitchier. Run hold-sweep + arm-probe first thing; back the weight off if pops > 3.
- Owner flags still open: one-handed sprint carry (the "elbow jutting out"), weird arm bends in
  playback, a smoothness (jerk) measure for arms/hands/elbows by grip state, passive stickhandle while
  carrying, goalie with the puck behind the net, stick blade kink, faceoff grip, poke, check, hit fall,
  crowd and coaches as real 3D people (owner pointed at TRELLIS.2 / "Trellis Studio": MIT code and
  weights per search, but its NVIDIA nvdiffrast dependency has its own licence: verify before use).
- Two agents were running in worktrees: soundtrack + music player; hockey logic (lulls, back passes).
  Their branches are unmerged and unreviewed. A physics agent (hits, fights) was requested for later.
- RGBMocap at K:\RGBMoCap is the 2026-11-04 pin; facial mocap is in a newer version (update.cmd).

### Thigh clearance vs twitch: what was measured (2026-12-05, late)

Arm-probe elbow pops a skater-second / stick through a thigh / forearm through a thigh (% of skater-frames):
- no clearance (now committed, `SEAT.legW` 0): 2.6 / 35% / 17%.
- clearance penalty in `seatTop` (any weight 6-90, striding or fixed thigh): 6-10 pops / 0.2-8% / 1-10%. The owner saw the twitch. OFF.
- a smooth swing of the stick away from the thigh after the seat: no gain (37%), pushed it into the shins. Dropped.
- top-hand spot further forward/out (`TOP_HAND_HELD` fwd 0.5-1.1): clipping halves to quarters, but beyond fwd 0.5 pops 6-7 and the low glove comes off the shaft line in 77-86% of frames.
- the probes hung for an hour: they step time BACKWARDS once, and the new bench / linesman head easing blew up on a negative dt (fixed: `!(dt > 0)` snaps).

The pack's approved neutral two-hand hold, read on our skater (owner clip shot_wrist frame 0 = pack frame 26):
top hand 0.95 ft to his stick side, 0.72 ft IN FRONT of the hips, 0.38 ft ABOVE the hip joint; low hand 1.36 ft
across, 1.2 ft in front, 0.13 below; hands 2.4 ft apart; lie 18-37 deg. Ours: hands 0.9 ft apart, 0.25 ft in
front, below the hip. Feeding the pack's numbers to the live solver cleared the thighs and kept the twitch at
baseline (2.6-3.8) but put the top wrist past its limit in 54-80% of frames and the top forearm through the
chest: the live arm solve cannot make that pose.

**Plan (not built):** stop solving the neutral hold live. Bake the pack's own hold (Shooting frames 25-29) as an
upper-body clip with its stick (the importer's `shotCuts` + side-file mechanism already does this for the
shots), add it to the catalogue, and play it as the base layer whenever the grip state is relaxed / ready and
no swing is playing (the way `stickhandle` is started for the carrier, rink3dRenderer ~3655). Clips already
keep their own baked arms while the palm is on the shaft (`LOCK_MISS_FT`). The live solve then only serves
the carry and the one-handed states. Same idea for the one-handed sprint carry the owner dislikes.

### Built: the pack's neutral hold as a baked clip (`hold_two`), 2026-12-05

`owner_assets.json` `shotCuts` cuts pack Shooting frame 27 as `hold_two` (a one-frame cut is keyed twice, so it
loops without a seam); `animCatalog` `hold_two` (upper body, loop, owner only); `rink3dRenderer.gripFor` plays it
whenever the grip state is relaxed / ready, he is not the carrier or receiving, and no action clip is on
(`neutralHold`, harness `?hold=0` for before/after). `lockGrips`: a clip's own arm is NUDGED onto the shaft for
a miss up to `LOCK_MISS_FT[1]` (0.7 ft) and keeps its shape; the full live solve only beyond that (blending
toward the live solve turned the wide hold back into the bunched one).
Meters, before -> after: elbow pops 2.56 -> 2.39 a skater-second; stick through a thigh 35% -> 5.4%; forearm
through a thigh 17% -> 1.8%; low glove off the shaft line 9% -> 5.7%; top wrist past its limit 14% -> 30%
(worse: the pack's top hand asks more of our wrist); forearm through the chest 4% -> 20% in the hold (the
meter's oval chest vs the pack's top forearm close to the ribs: look before trusting it). What is left of the
thigh clipping is the CARRY (53-69% of carry frames): the carrier still uses the live solve.
Next: the same treatment for the carry (a baked carry pose with the blade free to follow the puck) and the
one-handed sprint.
- Tried and backed out: `hold_two` for the CARRIER too, the clip's stick turned about the top hand toward the
  puck. Thigh clipping fell to 2% and pops stayed 2.5, but the blade no longer reached the puck (puck-to-blade
  p90 0.19 -> 2.1 ft, over 1 ft in 43% of carrier frames): from the pack's hand position the rigid stick reaches
  3.1 ft along the ice and `carryDraw` puts the puck about that far and further. To make it work: draw the
  carrier's puck inside the baked hold's reach (or on the blade), or key a dedicated carry pose with the top
  hand lower. Passive stickhandling belongs to the same piece of work.
- No one-handed sprint on a rig with the baked hold (`GripContext.oneHandOk` false): both hands stay on the stick
  at speed and through `skate_start` / `hockey_stop` (the hold stays on under them). Elbow pops 2.39 -> 1.83 a
  skater-second, worst hundredth 11.6 -> 9.5 ft/s. This removes the owner's "elbow jutting out" sprint carry.
so the league numbers stay NHL-like.)
- **Stick blade (owner flag) fixed in `stickMesh.ts`:** the visible stick is the renderer's own (`StickMesh`), not
  the pack's skinned one, so importer weights were never the issue. Its blade face lay in the shaft's plane:
  with the shaft out to his side the blade leaned 30 deg in every hold and lay FLAT while receiving (70% of
  those frames). Now it stands on its edge, at most `BLADE_LEAN_MAX` (12 deg) off upright: mean uprightness
  0.87 -> 0.98, lying flat 0%, tilted 11-67% -> 0.1%.
- **Hosel:** no gap between shaft and blade (`stickMesh.ts`: the shaft's foot swells into a hosel block the
  blade's heel sits inside, the blade starts `HOSEL_BACK_FT` behind the heel, no horn at the heel).
- **Carrier's hold (`hold_carry`, clips.py + animCatalog + gripFor):** a keyed held pose, top hand back at the hip
  (posekit clamps the hand gap to 1.25 ft and the low arm is dead straight, 179 deg: to improve), played for the
  carrier in grip state carry. `athlete.ts` turns the clip's stick about the top hand onto the puck and works
  the blade `CARRY_WEAVE_FT` (0.3) either side of it on the stride phase (the owner's passive stickhandle).
  Meters: elbow pops 1.24 -> 1.11; puck to blade p90 0.19 -> 0.64 ft (over 1 ft in 5.7% of carrier frames, was
  3.8%); carrier's stick through a thigh 53% -> 20%, forearm through a thigh 18% -> 44% (worse: the straight low
  arm crosses his lead thigh).
- **Shots "by a player not facing it or near it" (owner):** measured with the new `shot-facing.mjs`. Facing is fine
  (median 45 deg off the net line; a band now turns a shooter to within 70 deg from 0.9 s before the release:
  `SHOT_FACE_MAX`). The real cause is TIPPED shots: the event fires at the point man's release but names only
  the tipper, so the tipper swings with the puck 24-66 ft away and the point man shows no shot (4-5 a game).
  Sent to the logic agent to add additive fields naming the point shooter; the renderer side is still to do.
- Dekes: only 11-16 `deke` events a game and nearly all on the goalie. Sent to the logic agent (item 5): dekes
  on defenders at the entry / off the rush / on the wall.
- `hold_carry` re-keyed further forward (lean 0.95, top hand at the hip, gap 1.5): the low elbow solves at 160 deg,
  not locked at 179.

### Stopped here (usage limit), 2026-12-05 evening

- Tipped shots fixed in the renderer (`choreo.tipSplits`, uses the engine's `tippedFrom` / `tipAfterS`). Committed.
- Fans and coaches as real models: the owner said yes to a pack ONLY IF it matches the players' quality and
  style. Free CC0 low-poly packs do not match the Fab player. Finding: the pack's own player without helmet,
  gloves and skates is a complete man (bald head, sweater, pants) in exactly the players' style, so fans (in
  team sweaters) and coaches can be built from the SAME owner model with different textures, plus hair / hats
  and shoes to add. Derivatives stay git-ignored like the owner model. Not started.
- Two agents were running and were told to commit and stop: hockey logic (danger areas / slot, 3 defenders
  dragged to the carrier, back passes, board play, dekes on defenders; branch worktree-agent-a3cc70880f79e4f9c)
  and physics hits / falls / fights (branch worktree-agent-a7fe81d009abf0710, notes in docs/PHYSICS-HITS.md).
  Both unmerged and unreviewed.
- Next in the main chat: sleeve / arm twisting (the fuller skeleton), top wrist past its limit in the neutral
  hold (30%), goalie with the puck behind the net, faceoff grip, poke / check / hockey stop, slow-motion goal
  replay, bench celebration.

### Coaches and fans from the owner's own man (2026-12-05, night)

- `scripts/blender/owner_civilian.py` (run by `npm run import:owner-assets` after the skater; standalone:
  `blender -b build/owner-assets/skater.blend --python scripts/blender/owner_civilian.py -- --preview`) writes
  `src/render3d/assets/owner/civilian.glb` (git-ignored) + `build/owner-assets/civilian.blend`: the skater with
  the helmet, visor, stick and skate steel removed, gloves shrunk to bare hands in his forehead's skin texel,
  and a hair shell lifted off the scalp. The hair is the `own:visor` material group (a civilian has no visor),
  so the renderer hands that group a hair material.
- Renderer: `OwnerAssets.civilian`; bench coaches use it when present (hair colour per coach, suit painted on
  the owner unwrap by `OwnerKitPainter.paintSuit`: jacket on the sweater texels, trousers on breezers + socks,
  shirt V and tie below the collar). Without the file they keep the authored suit body. Still:
  `R3D_PORT=5183 node scripts/dev/render3d-harness/coach-shot.mjs <out-prefix> [home|away]`.
- The people crowd (impostor cards + seats, `npm run build:arena`, `$ARENA_LAB/export`) was Clean Broadcast
  only; it now loads in every style when installed. Without it the crowd is still the block figures.
- `scripts/blender/arena/build_crowd.py` poses that same man as every fan when `civilian.blend` exists
  (12 variants x 6 poses x 3 views; hats, long hair, hoods are simple shapes on his head; sweater stripes come
  from the kit class map). `--mannequin` keeps the old modelled mannequins.
- Not done: women are the same body scaled (no female model); the coach's hands are shrunk gloves, not
  modelled hands; no 3D fans up close (cards only), fine from the broadcast camera, flat in a low close-up.

## Arm twist bones, physics and logic merges (2026-12-06)

- **Merged:** the physics branch (873c6d7; state and leftovers in `docs/PHYSICS-HITS.md`, not yet judged in
  motion) and the logic agent's second pass (danger areas, line-change passes, dekes on defenders, shot facing).
  Logic leftovers: three defenders on the carrier with the slot man open (5.1 s a game, not fixed), board plays
  emit no event (a new additive `GameEvent` variant is needed before the renderer can show a chip or rim).
- **Arm twist bones:** the importer now keeps the pack's `upperarm_twist_01` / `lowerarm_twist_01` skin as four
  optional bones (`uptwist_L/R`, `foretwist_L/R`, last in `BONE_NAMES`; `TWIST_BONES` in athlete.ts). They sit on
  their parent's head, nothing keys them, and `AthleteRig.settleTwist()` sets them last (end of `apply`, and again
  after the hit physics): the forearm bone keeps no turn about its own line (it moves to the hand, which stays
  put), the lower-forearm bone takes `TWIST.fore` of the hand's turn, the shoulder-end bone turns back
  `TWIST.up` of the humerus turn. Models without the bones (the committed default athletes) skip it.
- **Meters after both (owner model, seed 3):** elbow pops 0.52 per skater-second (was 1.02; the play also
  changed with the logic merge, so the split between the two causes is not known), elbowP99 6.8.
- **Meter caveat:** clip-through's "forearm through torso" in `hold_two` is the meter's oval trunk, not a
  visible fault (checked in close stills). The trunk shape in the meter still needs fixing.
- `import_owner.mjs` had a broken string (a raw line break inside quotes) since the civilian step was added, so
  `npm run import:owner-assets` could not start; fixed.

## WIP, stopped at a usage limit (2026-12-06): the stick rides in the hands (branch `wip/stick-rides-in-hands`)

NOT merged into `improve-loop`; one engine test fails on this branch (see below). What it does:
- `src/render3d/rideGrip.ts` + `AthleteRig.rideGrips` / `followArm` (athlete.ts): for owner models the stick is put in the
  TOP hand exactly as the playing clips hold it, the blade is brought to the ice / the puck by turning the stick about that
  hand, the low hand rides the stick, both arms keep the clip's own elbow shape. Replaces `lockGrips` for owner rigs
  (harness `?ride=0` = the old lock). The pack's clips hold the pack's 5.6 ft stick: the drawn 5 ft stick slides up into the
  top hand and the low hand closes up in proportion.
- `hold_two` / `hold_carry` are BASE holds (`animCatalog` `base`): always on, under every action clip. The carrier keeps
  `hold_two` (`Rink3dRenderer.carryHold` false; `?carryhold=1` for the keyed one). The keyed `stickhandle` loop is off for
  owner rigs (it stood the stick up like a cane).
- The frame loop ignores a timestamp that runs backwards (every probe stepped the clock back once and switched the hold
  off for a quarter of the skaters for 5-6 s: older probe readings are polluted by that).
- Engine: `physics.ts` `CARRY_AHEAD_FT` 2.9 (was 2.3) and `CARRY_FORE_FT` 0.9 (the puck is carried on his forehand side by
  handedness). `math.ts` `CARRY_DRAW` ahead 0.15, sideMin 1.5. FAILING: `agentSim.test` "carried puck on the blade":
  `src/engine/analysis/analyze.ts` still measures against `BLADE_REACH_FT` dead ahead; it must use the new blade point
  (then re-run the engine suite and `flow.measure` for the calibration bands; not done).
- New probe: `R3D_PORT=5183 node scripts/dev/render3d-harness/ride-probe.mjs --secs=45 --from=0.12`.
- Measured with holds as upper-body clips (owner model, seed 3): elbow pops 0.25-0.37 a skater-second (old lock 0.65 on
  the same reading), forearm through torso 1.6%, stick through a thigh 3.1%, forearm through a thigh 1.7%.
- Tried last and BACKED OUT in this commit: holds as arms-only clips (mask 'arms', torso left to the skating clip) with
  the hold keeping its tilt (`RIDE.leanKeep`): stick through a thigh went to 28%. The mask type and the tilt code are still
  there; the holds are back on 'upper'. NOT re-measured after backing out.
- Still open: hold under `skate_start` / `hockey_stop` (stick through thigh 20%, blade up to 1.7 ft off the ice on a
  start), poke / pass / check clips still pop, `npm run code-map` not run for the new files, owner clips were rebuilt with a
  re-keyed `hold_carry` (git-ignored glb in the main checkout).

### Stopped again at a usage limit (2026-12-06, evening), still on `wip/stick-rides-in-hands`

- DONE since the note above: the analysis measure follows the new blade point (engine suite 56/56 with the forehand-side carry);
  holds re-measured after backing out the arms-only experiment (pops 0.34 a skater-second; stick through thigh 4.5%, mostly
  `skate_start`); `rideGrip.test.ts` (4 tests); render3d suite green.
- IN THE TREE BUT NOT TESTED: the post-goal sequence in `agentSim.ts` (`GOAL_HUG_S` 3.6, `GOAL_GO_S` 3.8, `GOAL_TAPS_S` 2.8:
  gather on the scorer, skate to the end of their own bench, along it with the scorer first, THEN the change; direction by the
  scorer's handedness so his bottom hand is on the bench side). Engine suite and typecheck NOT run on it.
  `benchPeople.ts` `reach` + `AthleteRig.reachHand` (a bench man's glove over the boards by a real arm solve) are written but
  nothing calls them yet. `rink3dRenderer.ts` has a first `GOAL_SEQ` retime and a bench fly-by camera that must be REPLACED.
  `stickMoves.ts` (pass and dekes as blade movements over the hold) is written, unwired, untested.
- OWNER'S DIRECTION for the bench cut after a goal (2026-12-06): "fix how the camera cuts to the bench and they all do that
  weird bent arm thing... or just remove it, or a shot of the player that scored cam on him skating past bench taping gloves
  of people on bench... but cam in a way you only see their gloves to avoid jank". Plan: remove the director's `benchReaction`
  shot on goals (`render2d/broadcast/director.ts` goalSequence); goal sequence = scorer close-up (camera higher, it was inside
  the huddle) -> tracking shot while they skate to the bench -> glove cam: camera ON the boards (z = half-width - 0.2, y 4.9,
  fov 46, aimed along the bench and out to the ice) so bench bodies are outside the frame and only reaching gloves enter it;
  bench men at the boards use `look.reach`; the scorer's bottom hand reaches out (`GripInput.free`, to add in rideGrips);
  cut (never fly) between the shots; `GOAL_STOPPAGE_SHOWN_S` (playbackDirector) and `GOAL_SEQ_S` (viewerTruth) follow the new
  length (~10.5 s). The renderer already has a `lap` for departing scorers (rink3dRenderer ~3866-3928): switch it off when
  the engine has already brought them past the bench.
- Then: merge this branch (engine suite + `flow.measure` calibration first), stick moves, shootouts in 3D (the shared
  `shootout()` in fullSim.ts is a bare RNG tally with one nominal goal event: needs per-attempt events and frames), bench
  moments / player-feelings strip.
## Fights as a two-man interaction (2026-12-06 / 07)

The owner on the old fights: "fights look bad. just arms flopping". Two causes, both fixed on the fight branch
(`worktree-agent-ac1ca9473f023f09a`):

- **The flopping** was the baked neutral hold (`hold_two`) being started on the two fighters (and the linesmen),
  whose sticks are hidden: it and the fight clips replaced each other every third of a second (elbows swung
  50 degrees a frame). It no longer plays on a rig whose stick is hidden.
- **Two solo clips** on two men who happened to stand close: a grab that held nothing, punches at the air, chest
  inside chest. Replaced by a two-body solver. The solo clips are the fallback (`Rink3dRenderer.fightPose = false`,
  harness `?fightpose=0`).

How it works now:

- `src/render3d/fightMotion.ts` (pure, no THREE, unit-tested): the sim's beats become a script: keyed tracks per
  arm (guard, hold of the sweater, cock, strike ON the beat, follow through, tie-up) and per body (stance, load
  and drive of a punch, the slip of a miss, tie, takedown throw / tipped), the pair's gap and turn, the rock of
  a man hit (`hitShake`), planted skates that step after the body (`stepFeet`). All a function of the beats and
  the time: a seek or replay shows the same fight. Nothing decides an outcome.
- `src/render3d/fightPose.ts` (`FightSolver`): writes the bones. `begin()` before the skaters are posed (the pair's
  frame from the sim's two men; they stand a bent arm's reach apart, measured from the two bodies), `pose(rig)`
  right after a fighter's `AthleteRig.apply()` (root, legs by IK onto the planted skates, trunk), `finish()` once
  both are posed (head, and the hands by two-bone IK onto the OTHER man: collar, helmet, round his back),
  then `settleTwist()` last. Gloves come off (`bareHands`: the glove verts shrink to a fist in his skin texel).
  A man the ragdoll owns is left to it. The hooks in `rink3dRenderer.ts` are all marked `FIGHT-POSE hook`;
  `athlete.ts` is NOT changed.
- A landed punch no longer goes to the ragdoll under the solver (the solver rocks the head and trunk itself, the
  arms stay on their targets); only the fall does. The fall's launch is scaled (`HitImpact.kick`, new optional
  field; `DOWN_KICK` in `fightPhysics.ts`: 0.6 for a punch, 0.42 for a takedown, which also goes over sideways):
  he lands by the other man's skates, not 5 ft away. The man left standing steps back off him
  (`FightSolver.keepClear`), the linesmen's spots are pushed off his body (`clearOf`, `lyingPoints`).

Tools: `fight-meter.mjs` (the numbers below; `--q=fightpose=0` for the old clips, `--trace=1`), `fight-strip.mjs`
(the fight frozen at chosen moments from a side / front / top camera, tiled: the pose-and-check loop).
Fights after the knockdown change (`downDv` 8): seed 5 at 457.5 s (41 s, nobody down), seed 7 at 583.25 s
(39 s, a takedown at +30.7 s); seed 4 has none now.

Meter, owner model, seeds 5 + 7 (66 s of fighting), old clips -> solver:

| | old clips | solver |
|---|---|---|
| grab hand on the sweater (share of hold frames) | 55% (39% in the air, 5% through him) | 99.9% |
| landed punch: fist to helmet at the beat, worst | 0.27 ft (14 of 24 within 0.15 ft) | 0.03 ft (24 of 24) |
| missed punch passes cleanly beside the head | 2 of 25 (median 0.2 ft INSIDE the helmet) | 25 of 25 (0.11 to 0.29 ft) |
| forearm inside the other man / inside his own body | 23.9% / 46.2% | 0.2% / 0% |
| elbow outside 30..170 deg; wrist bend / turn past limit | 20.4%; 16.4% / 18.3% | 0%; 0% / 0% |
| arm one-frame spikes | 569 (3.95 a man-second) | 0 |
| arm speed p99 / max | 45.6 / 187.8 rad/s | 12.8 / 30.6 rad/s |
| core bones over 12 rad/s | 32 | 21 |
| skate under the ice | 6.9% of frames | 0% |
| skate skid across the blade over 1 ft/s | 0.4% | 1.2% (the steps of the shuffle) |
| standing on the man who is down: other fighter / a linesman | 0 / 3 frames | 0 / 5 frames |

Still wrong (blunt):

- The hands are fists on the end of the forearm (the hand bone is left at identity): the grab hand lies ON the
  collar, it does not close on cloth, and no sweater is pulled (no cloth).
- The tie-up is still a bit of an arch (both men bent at the hips, arms long over the other's back). More upright
  than it was (lean 0.74 -> 0.56, gap 2.4 -> 2.0 ft); closer than that and helmets meet (head in head 0.4% of
  frames in seed 7 now).
- "arm-probe pops" inside a fight read 4.5 a man-second: that probe counts any elbow over 12 ft/s, and a punch IS
  that fast. The honest pop number is the one-frame spikes (0).
- A linesman's skate is on the fallen man for 5 frames (0.08 s) as he arrives; linesmen still wear players' gloves
  and stand hunched (not touched here).
- The get-up after the fall and the walk to the box are the old clips.
- Only two fights exist in seeds 4, 5, 7 now; a punch knockdown (not a takedown) was not seen after the sim change,
  only its launch scale was unit-tested.
- Left punches are rare in the beats, so fights are mostly rights; variety comes from three punch styles
  (overhand, straight, hook) picked by a hash of the fight.

## Fights: bare fists, punches with physics, the polish round, the reason (2026-12-07)

The owner on the two-man fights: "better but their hands look like gloves, and the hits should have physics",
then "one more polish round, so it doesnt feel like watching rokem sockem robots", then "the reason for the fight
should be apparent". Four pieces, all on `worktree-agent-ac1ca9473f023f09a`.

**Bare hands** (`fightPose.ts`, `bareHands` / `gloveOf` / `bareVertex`; `athlete.ts` not touched). The first try
only scaled the hand bones and re-coloured hand-weighted verts: the cuff (skinned to the forearm) stayed, full
size, in team colours. Now an owner body has a second POSITION buffer per shared body (built once, 240 KB): every
gear triangle in the accessory quarter of the unwrap that hangs on `hand_*` / `forearm_*` / `foretwist_*` (the
stick left out) is moved in bind space: past the wrist the glove shrinks whole about the wrist joint
(`BARE.fist` 0.55), up the forearm the cuff keeps its place along the arm and closes in to a wrist (0.09 to
0.125 ft). The rig's own geometry points at that buffer while he is bare-handed and his own `uv` sends those
verts to the forehead's skin texel; nothing shared is written. One skin tone for everyone (the gear atlas has
one). The default (committed) athletes keep the old way: hand bones scaled, the gloves role in his skin colour.
Trap found: `SkinnedMesh.bindMatrixInverse` is NOT the inverse of `bindMatrix` on an attached mesh (three keeps
the inverse of the mesh's world matrix there); use `bindMatrix.clone().invert()`.

**Punches with physics** (`punchPhysics.ts`, new). Each fighter has a Rapier chain: pelvis (kinematic, carried
by the pose, so the skates stay planted), lower back, chest, head on its neck; ball joints; each body held to the
posed body by a spring (`PUNCH_PHYS.spring`), softer just after a blow. A landed punch (`FightSolver.landPunches`,
at the frame the beat passes) is an impulse on the head AT the fist, the way the fist was travelling the frame
before, plus a share high on the chest. The chain owns spine, chest, neck and head for 0.55 s (0.9 s heavy), then
hands back over 0.3 s; the solver re-solves both men's arms on the moved trunk (the grab stays on the collar).
`Stagger` (pure): where he stands is a mass on a damped spring, kicked along the punch: 0.12 ft for a light one,
0.6 ft for a heavy one, his skates step after it. A miss never reaches the physics. The chain is idle (no steps)
between blows, starts ON the pose with the pose's velocity, and its share of a drawn bone is rate-limited
(10 rad/s); neck and head are capped at 10.5 rad/s whatever moves them. `?punchphys=0` / `Rink3dRenderer.fightPhysics`
/ no Rapier = the old keyed rock (`hitShake`). A punch KNOCKDOWN (`down`, how = punch) is the ragdoll fall as
before, now aimed the way the last landed punch was travelling (`FightSolver.aimBlow` -> `FightBlow.dirX/dirZ`).
Looked at on screen: seed 42, fight at 808.25 s, the punch at +30.84 s, down at +31.09 s.

**The polish round** (`fightMotion.ts`; all a function of the beats, the seed and the time):
- every punch has its own `wind` / `lead` / `back` (short straight after his last one, longer as he tires:
  `fatigueOf`); the fist still lands ON the beat;
- four ways to throw (overhand, straight, hook, uppercut), three ways out of one (`dodge`: slip, duck, step in
  under it) and a braced head on half the punches that land;
- `pairTurn` up to about 0.5 rad with a jerk on every punch, `pairDrift` up to 0.9 ft, both back to zero before
  the linesmen come (`settleOut`: their spots are built on the sim's line);
- `workBody`: weight from skate to skate, head bob, the lurch when the puncher hauls the sweater; `slips`: a
  skate goes out and is planted again every 3 to 7 s;
- the fight close-up drifts 9 degrees each way round the pair (`FIGHT_ORBIT_DEG`); the fans nearest come up on a
  punch that lands (`FightSolver.onLand` -> `crowdReactHit`).
- `buildTrack`: a return to rest that would arrive on the heels of a later move now takes its time or is
  skipped (with varied recoveries it used to be crammed into two frames: arm spikes).
Tried and taken back: a closer, more upright tie-up (the right forearm went through his back 20% of tie-up
frames: the arms round him are fitted to the old stance) and a guard that drops with fatigue past 0.14 ft.

**The reason** (`FightEvent.why`, additive; `fightCard.ts` `fightReasonLine`; `director.ts`). The engine writes
what it knew at the drop: the hit a `code` fight answers (by, on, when, the call on it), the last earlier hit
between the two, the score, hits so far, the heat the clubs carried in. The FIGHT card goes up as the gloves
come off with one line from those facts (answering for a hit on a teammate / himself, an earlier hit between
them, three goals down, bad blood carried in, a heavy night, else "after the whistle"); the result card still
follows when the linesmen have them apart. No two reason lines in a game are the same.

Meter (`fight-meter.mjs`, owner model; before = seeds 5 + 7 at the start of this work, after = seeds 5 + 7 + 42):

| | before | after |
|---|---|---|
| grab hand on the sweater | 100% | 98.5% (1.4% in the air: a heavy stagger pulls it off for a moment) |
| landed punch: fist to helmet at the beat, worst | 0.04 ft (24 of 24) | 0.12 ft (36 of 36 within 0.15) |
| missed punch passes cleanly | 25 of 25 | 30 of 33 (three lefts pass 0.06 to 0.08 ft from the helmet) |
| head knocked off its pose by a landed punch | keyed | light p50 0.36 rad, heavy p50 0.54 rad; after a miss 0.06 at most |
| knocked off his spot | keyed 0.1 / 0.3 ft | light p50 0.12 ft, heavy p50 0.59 ft |
| core bones over 12 rad/s | 44 | 0 |
| arm one-frame spikes | 1 | 1 |
| arm speed max | 28.7 rad/s | 57.9 rad/s |
| forearm inside the other man | 0.2% | 2.4% |
| head in head | 0.4% | 0.3% |
| skate skid over 1 ft/s | 1.5% | 5.9% (the slips: meant) |

Still wrong (blunt):
- The fists are the glove's own mesh shrunk: a blocky mitt with finger ridges and no thumb you can read. From
  the broadcast cut it reads as a bare fist; in a tight close-up it is a shrunken glove in skin colour.
- Linesmen still wear players' gloves.
- The forearm-in-body number is worse than it was (2.4% from 0.2%): the smaller fist puts the wrist nearer his
  chest, and the tie-up's right arm still dips into his back.
- The tie-up is the same arch as before; the fatigue shows in slower punches and a hanging head, not in posture.
- Not done from the polish list: a jersey over the head, a helmet knocked askew (the sim has a `helmet` beat;
  nothing draws it), the winner landing on top, the winner's look at his bench, the loser's slow get-up (old
  clips), the other players pairing off, the benches standing. The crowd reacts only near the fight.
- The fight cut: a linesman can stand large in the foreground of the close-up for the whole fight.
- The build-up before the gloves drop is not staged: a `code` fight already starts from the answerer skating to
  the hitter (the sim's approach), but there is no shove, face-wash or words. Most fights are the scheduled
  kind: their honest reason is thin ("after the whistle") unless the score, an earlier hit or carried heat says more.
- The reason is on the card only. The story layer already reads fights (liveStory, rivalryHeat, heatLedger) but
  does not yet quote `why`.

### State at the usage limit, 2026-12-07 (branch `wip/stick-rides-in-hands`, NOT merged)

- Has `improve-loop` merged in (fights, officials, pace). Post-goal sequence works: gather, skate to own bench, along it with
  the bench reaching (`GOAL_HUG_S` 3.6 / `GOAL_GO_S` 4.6 / `GOAL_TAPS_S` 3.4; `GOAL_SEQ`; replay after it; no whole-bench cut).
  A power-play goal no longer swaps the units on the spot (the scorer vanished): `syncStrength` waits for the celebration.
- Carry is 2.6 ft ahead, 0.9 ft forehand (2.9 failed the S1 coverage gate).
- STILL FAILING (engine + render3d + render2d run, 642 pass): `agentSim.test` "the carrier makes plays (W3 S5)" (expected 0, got 1)
  and `recvGlide.test` "takes a puck from behind round his skates" (2.0 s against 0.35): both from the carry point moving.
  Fix those (never widen the bounds), then merge.
- Open on the sequence: skaters keep both hands on the stick (no tap), the five bunch at the end of the bench, the camera is
  from the ice side (the owner's "only gloves" lens on the boards put the scorer out of frame).
- Three agent branches are finished and unmerged: `worktree-agent-a3d456c5cedb07d27` (trades), `worktree-agent-a9c74202e64d5e9f3`
  (draft / scouting / offseason), `worktree-agent-a72d39076fc0579c3` (free agents + logic audit). All touch `career.ts`.
  Each reports `sfxPlan.test.ts` failing (242.5 against 240) in code it did not touch; delete the scratch tests they left
  (`zzDbg.test.ts`, `_dbg.test.ts`, `_scratchFa.test.ts`). Run the whole suite after merging.
- Owner asked for a MATCH-LOGIC agent (not started): goalie moves across and is visibly beaten (breakaways, one-timers);
  net-front shots / tie-ups / scrums that do not float; no breakaways from a whole team changing at once; a teammate
  supporting the man on the wall (the pace finding; `TEMPO` lever is off, see brain.ts).

## Match logic: goalie, net front, line changes, wall support (2026-12-07, branch `worktree-agent-a48877164c397459c`)

Measures: `ML_MEASURE=1 ML_GAMES=32 npx vitest run src/engine/agent/matchLogic.measure.test.ts` (writes `.cache/matchlogic.txt`;
judges in `src/engine/analysis/matchLogic.ts`; `ML_SET=GOALIE_PLAY.on=0,...` reads the old play). Goals to record by cause:
`R3D_PORT=5192 node scripts/dev/render3d-harness/goal-causes.mjs --seed=7`. Every table has `on: false` = the old behaviour.

- **Merged `wip/stick-rides-in-hands`.** `recvGlide` sent a puck arriving on the backhand side to a waypoint it could never
  leave (the blade now rides on the forehand side): it goes round him the short way, an arc at a time (`RECV_ARC_RAD`).
- **Goalie (`GOALIE_PLAY`, agentSim.ts).** A shot on target is weighed by the share of the mouth his body leaves open from the
  puck over what he would leave from his set spot (`netOpen`, x `openK`), he comes out to challenge (`depth*`), pushes across at
  10-15 ft/s and 36-52 ft/s2 (was 11-18 at 70), and during a shot's flight pushes to its line (a save: he gets there; a goal:
  he stops short of it). A goal goes in through the bigger opening. `GoalEvent.beat` says how (moving / screened / deked /
  downAndOut / tipped / cleanBeat / emptyNet), which side, where it crossed; `ShotEvent.goalieOffFt / goalieGap`, a real
  `target.y`; `SaveEvent.at`; goalie snapshots carry `facing`. Puck behind the goal line: chest never more than 65 deg off up
  the ice, the head does the looking (`goalieLook`, rink3dRenderer). Renderer: `beatenClipFor` plays the reach that matches.
  32 games, old -> new: clean beats 48% -> 30% of goals, "still moving" 24% -> 44%; shooting % by extra net open (none / to 10%
  / 10-30% / over 30%) 7.5 / 11.9 / 13.3 / 13.4 -> 6.2 / 8.7 / 14.7 / 21.3; one-timers off a pass across the slot find him
  0.7 -> 1.2 ft off his spot (median). The move on the goalie used to start beside the net 12-14 times a game and end behind
  the goal line nine times in ten (no shot); it now needs 9 ft of room in front (`DEKE.outFt`).
  OPEN, bluntly: the breakaway deke is now RARE (0.4 a game tried; `RUSH_PLAY.finishFt` 32 has him shoot first) so "deked"
  goals are ~1 in 100; the goalie's reach on a goal is hard to read in the picture and he stands bolt upright after it
  (`g_dejected`); cross-slot one-timers score 10% (unchanged) - he is off his spot but only by a foot.
- **Line changes (`CHANGE_PLAY`).** On the fly in ones and twos (`releaseChangers`): at most two men going, forwards nearest
  the door first, a defenceman only after a forward is over and never with his partner, each released only when safe
  (`changeSafe`), turned back if they take the puck (`abandonFt`). 32 games: breakaways against a change 9.3 -> 3.2 a game
  (against 3+ changing 5.8 -> 0.16), goals within 8 s of a rush against a change 0.66 -> 0.06, five-at-once changes 62 -> 0 a
  game, both defencemen at once 128 -> 0. Shift medians 34 -> 40 s (forwards), 36 -> 45 s (defence); the long tenth is 88 /
  101 s (was 78 / 90: hemmed-in shifts wait for a safe moment). S5's breakaways fell 118 -> ~25 in 40 games: most WERE changes.
- **Net front (`NET_FRONT`).** A box-out is a 1.3 s tie-up: both planted, the defender goal-side `gapFt` off, the loser walked
  `giveFt` off the spot instead of thrown at 5 ft/s; nobody in front of a net keeps more than `sideV` ft/s across his own
  facing. Sliding sideways over 9 ft/s in the box: 338 -> 72 man-seconds a game (5.7% -> 1.2%). NOT done: the pair's pose in the
  renderer (arms and sticks on each other), whacking at rebounds, the pile and the freeze. Bodies never overlapped in the sim
  (0.0 pair-s inside 2.2 ft); what reads as overlap is the picture.
- **Wall support (`SUPPORT_PLAY`, brain.ts).** The low forward comes to the wall carrier, the point slides down, a short pass
  to an open mate is worth more and holding it costs once such a man exists. 24 games: longest tenth of touches 4.25 -> 3.75 s,
  passes per 10 s of end-zone play 1.8 -> 2.0. TARGET MISSED: long wall carries 105 -> 104 a game, behind the net 51 -> 51.
  Why: a supporter (within 40 ft, 2.5 ft of ice, a lane) exists on 14% of wall thinks - the defence's man coverage sits on him
  and the carrier skates away from him round the perimeter. Next lever: the checker has to STOP the wall carrier (angle him to
  the boards) so the cycle pass is the only play; pricing the carry does not do it.
- Calibration (48 games, per team-game): goals 2.78, shots 26.4, hits 22.5, penalties 4.3, save% 0.906, PP% 16.4
  (`GOALIE_PLAY.finishK` 0.74 holds goals; before: 2.90 / 28.1 / 23.3 / 4.2 / 0.906 / 16.1).
- The 6- and 12-game VT15 gates in agentSim.test move with any change to the sim's random path (collapse lead read 0.089 /
  0.231 / 0.123 / 0.188 across four states of this branch). They are not a property of the play.

## Match logic 2: slow drift-in goals, pace on the wall, goalie beaten for a reason, change rushes (2026-12-13, branch `worktree-agent-a8679ae2994838b27`)

Measures (all skipped unless their env is set; tables can be tried without editing source, `*_SET=TABLE.key=v,...`):
- `ML_MEASURE=1 ML_GAMES=32 [ML_TAG=x] npx vitest run src/engine/agent/matchLogic.measure.test.ts` - goalie, net front, change rushes, and NEW:
  SLOW APPROACH / SLOW CARRY-IN (judgeOdd in `src/engine/analysis/matchLogic.ts`), GOALIE 2.5 s after a goal, NEAR MISSES, MOMENTUM,
  AFTER THE WHISTLE, ODDITIES (stood beside a loose puck, idle 5 s, free carrier skating back out of their zone).
- `PACE_MEASURE=1 PACE_GAMES=24 npx vitest run src/engine/agent/pace.measure.test.ts` - touches, long carries by area, NEW speed changes.
- `WALL_MEASURE=1 WALL_GAMES=8 npx vitest run src/engine/agent/wallPress.measure.test.ts` (new) - each wall / behind-net spell from the carrier
  trace: how long, how it ends, the nearest checker's distance, side, job and speed (the trace now carries `oppX/oppY`).
- `PERS_MEASURE=1 PERS_GAMES=16 npx vitest run src/engine/agent/personality.measure.test.ts` (new) - snipers / physical / stars against the rest.

Before -> after (32-48 games of the band sample, per game = both teams):

- **Slow drift-in goals (owner, top item).** A shot from inside 20 ft by a man under 8 ft/s over the last 1.5 s. Before: 1.38 of 2.69 close
  goals a game were slow; slow CARRY-INS scored 0.94 a game at 21%, most with a checker within 3.5 ft at some point (the goal-side checker's
  drag in command shaping is what slowed him, and the shot was scored as if he were alone); the man on the puck stood ~7 ft off at the release,
  held at the crease edge by the "no camping in the crease" push. Fix: `SHOT_CONTEST` (agentSim.ts) - inside 25 ft an opponent within 6 ft
  takes up to 60% of the finish (all of it at 3 ft); the presser on a carrier within 14 ft of the net is exempt from the crease push. After:
  slow close goals 0.88 of 2.27, slow carry-in goals 0.50, slow carry-ins with nobody within 3.5 ft 0.19 -> 0.06 a game. Untouched glide-ins
  (nobody within 6 ft) were already rare: 0.13 goals a game, unchanged in all shots (receivers who catch and shoot from a standstill in the
  slot - real hockey - are most of what is left).
- **Pace / wall play.** Diagnosis (wallPress measure): on a long wall spell the checker on him had job `puck` 87% of the time but sat ~8 ft
  off (the contain gap - "on the wall" for the man on the puck meant within 5 ft of the boards, the wall band runs 12 ft off them) and the
  carrier skated away from him. `WALL_PRESS` (brain.ts): settled in his end the man on the puck takes the angle 0.45 s ahead, 2.2 ft goal-side,
  flat out; a checker on the carrier's inside on the wall pins him like a goal-side one; and the pinned carrier (checker within 11 ft) prices
  a carry 0.04/s past 0.8 s (to 0.10) and gains 0.06/s (to 0.15) on a 60%+ pass to a mate in their zone - only him, not TEMPO's tax on
  every carry. Pace 24 games (final): touch p90 3.75 -> 3.00 s, wall carries over 2 s in their end 83 -> 67 a game (own end 22 -> 23,
  untouched), behind their net 40 -> 24; wall-press trace spells over 2 s 87 -> 41 a game (8 games). NOT at target (p90 2.5, wall halved): the long spells
  left have no checker within 10 ft (median) - a free man skating the wall - and pushing harder (carry 0.05 / pass 0.08) only took p90 to
  2.8 while shots rose more. Shots went 26.4 -> 30.3 a team-game (closer to NHL 30.0: the puck goes to the points and the slot).
- **Goalie beaten for a reason.** `GOALIE_PLAY` accBase 36 -> 26, accSpan 16 -> 12, moveK 0.3 -> 0.6: one-timers off a pass across the slot
  scored 10.9% -> 16.8% (final; 19.4% at finishK 1.10), he is 1.2 -> 1.3 ft off his spot at the release and more often moving: "moving"
  goals 44% -> 57%, clean beats 30% -> 23%. Shooting % by extra open net (none / to 10% / 10-30% / 30%+): 6.3 / 8.8 / 15.2 / 21.6 -> 3.6 /
  7.4 / 17.7 / 29.5 (finishK 1.10 run). Breakaway deke
  (`BREAKAWAY_DEKE`, brain.ts): on a breakaway with the chaser 9+ ft behind he means to take it in with a chance 0.45 x (0.4 + 1.2 x hands),
  drawn once per possession with a hashed draw (`stableDraw` - the sim's dice are untouched), carries in to 18 ft instead of shooting from 32,
  and values the move x2. Moves on the goalie 0.38 -> 1.17 a game, won 0.09 -> 0.42, deked goals 0.03 -> 0.19 a game (0.5% -> 3.2% of goals).
  Goalie after a goal: the engine has him on his crease and out of any save act 2.5 s after every goal (0% / 0%) - the bolt-upright look is
  the renderer's `g_dejected` clip (choreo.ts), not the engine; left for the render3d agent.
- **Change rushes.** 3+ men changing at once was already 0. Breakaways "against a change" stay ~3 a game, but those are against a man who
  has just come ON (fresh, within 2.5 s); against a man actually going OFF: breakaways 0.81 -> 0.44-0.46, odd-man rushes 0.75 -> 0.22-0.54 a game,
  goals within 8 s of a rush against a change 0.13 -> 0.00-0.19 (32-48 game runs; small counts, noisy - 0.19 in the final run). Fix: `CHANGE_PLAY.overdueTheirs` - an overdue shift no longer sends men to the door
  while the other side has the puck. Shift medians unchanged (39 / 45 s).
- **Calibration.** `AGENT_TUNING.finishK` 0.97 -> 1.08. Final, 48 games: goals 3.08, shots 30.4, save% .909 per team-game (NHL targets
  3.07 / 30.0 / .898; before 2.78 / 26.4 / .906); PP goals 0.50 a team-game. Final slow-drift numbers (same run): slow close goals 1.04 of
  2.33 a game, slow carry-in goals 0.60 (0.94 before); untouched slow shots (nobody within 6 ft) 0.83 a game, 0.27 goals - NOT better than
  the 16-game baseline's 0.13 (13 goals in 48 games against 2 in 16: small counts; most are catch-and-shoot receivers in the slot).
  Cross-slot one-timers 17.7%, deked goals 0.19 a game, change rushes with a man going off: breakaways 0.44, odd-man 0.54, goals 0.19.

The owner's second list (engine side, additive stream fields; final numbers are the 48-game run above):
- **A. Speed changes - NOT achieved.** `BURST` (agentSim.ts) sends the men with 30+ ft to cover flat out for 2.5 s after the puck changes
  hands. Measured (pace.measure SPEED CHANGES): 2.4% of skater time at 85%+ of top and 0.90 bursts (under half top to 80%+ within 2 s) per
  skater-minute, off and on alike - while goals rose ~0.3 a team-game. The limit is physics.ts: thrust tapers as (1 - (v/top)^2) and the
  energy model, so a louder command changes nothing. Left OFF. Next: a sprint thrust in physics (a few strides at full accel, then the drain).
- **B. Momentum swings - signal only, the push is OFF.** `MOMENTUM_PUSH` (agentSim.ts) marks a side surging after a goal (35 s), a
  knockdown or a hit over force 22 (20 s), or 35 live seconds of keeping the other side in its own end (25 s); one side at a time,
  `FrameEvent.surge: 'home' | 'away'` for the renderer and the story layer (the renderer's own momentum bar,
  `src/renderer/lib/gameFlow.ts`, is a separate read of the stream, untouched). A side surges ~19% of frames. The push itself
  (`SURGE` in brain.ts: +0.2 forecheck pressure in their end, D pinching 6 ft deeper) is coded but ZERO: with it on, the S1 job-flip
  gate (agentSim.test, under 28 a player-minute) read 28.06 (pinch only) to 28.43 (both) against 27.86 as a signal only - more
  contested pucks, more re-plans - and it added ~0.3 goals a team-game. To turn it on, first bring the re-plan count down (the flips are
  mostly the puck side's men toggling support <-> spot at each change of carrier; a hold on the loose-puck shape did nothing).
- **C. Near misses** as stream fields (`NEAR_MISS`): `MissedShotEvent.iron` post / crossbar (hashed split, 30% bar): 1.75 posts + 1.23 bars a
  game; `SaveEvent.across` (ft he covered across the shot, its flight plus 0.4 s of the push he was in): sliding saves 3+ ft 9.9 of 54 a
  game; `BlockedShotEvent.dive` (10+ ft out, the blocker moving 9+ ft/s): 8.0 of 33 blocks; `PokeCheckEvent.fromBehind` (nobody else
  goal-side - the breakaway stick check): 11.7 tried, 1.0 won a game. Before: posts existed (no bar), the rest were not in the stream.
- **D. Personality** (personality.measure, 16 games, per 60 of his ice time): physical players already hit by their hitting composite
  (physical.ts) - 5.1 against 3.0 hits/60. Stars' 1-on-1: `PERSONA.dekeBonus` - dekes on a skater/60, stars 8.5 -> 10.7, the rest 2.6 -> 2.3.
  Snipers to the high slot - NOT achieved: pulling their role target there (0.35 / 0.7 / 0.8 of the way) never separated them from the rest
  (15.7 vs 17.0% of OZ time before, 17.0 vs 17.0% at best); the role spots and getOpen decide where a forward stands. `slotPull` is 0.
- **E. After the whistle** (`AFTER_WHISTLE`, hashed draws): a freeze with both sides at the crease becomes a shove-and-jostle,
  `StoppageEvent.scrum` {players, s}: 2.7 of 18.5 freezes a game, 2.8 men, 2.5 s (the men are tied up in dead time); a man sent off has
  a word with the referee, `StoppageEvent.jaw` {player, s}: 2.2 of 6.5 penalty whistles, 2.9 s. The renderer does not draw either yet.

Oddities for the owner's list (per game, final): a skater standing 1 s beside a loose puck 1.5; a skater idle 5 s in live play 29.2
(mostly a D holding the point or the far side while play is in the other end - not judged further); a free carrier (nobody within 12 ft)
skating back out of their zone for 1 s+ 8.9 (before 10.6; regroups are part of it). Shot timeline per goal is in the ODD lines of
`.cache/matchlogic-<tag>.txt` (the slow goals with the nearest three checkers' role/job and distance).

Files: `src/engine/agent/agentSim.ts` (SHOT_CONTEST, GOALIE_PLAY, finishK, CHANGE_PLAY.overdueTheirs, BURST, NEAR_MISS, MOMENTUM_PUSH,
AFTER_WHISTLE, the wall pin in command shaping), `src/engine/agent/brain.ts` (WALL_PRESS, BREAKAWAY_DEKE + stableDraw, SURGE, PERSONA),
`src/engine/agent/world.ts` (Side.surge), `src/domain/events.ts` (additive: iron, across, dive, fromBehind, surge, scrum, jaw),
`src/engine/analysis/matchLogic.ts` (judgeOdd; change-rush split by men going off), measures as listed at the top.

## Match logic 3: sprints, the slot collapse, momentum lean, snipers, re-plan flicker (2026-12-13, branch `worktree-agent-a9afd9a44f9d8edbd`)

Measures as in Match logic 2, plus: the pace measure's SPEED CHANGES line has accelerations (8+ ft/s gained within 1 s) per skater-minute,
frame-to-frame accel p50 / p90 and the scorecard's 20+ / 22+ mph bursts per skater-game (band 0.3-3 / 0.02-0.6); `PACE_TAG` names the
file; `PACE_SET` / `ML_SET` / `WALL_SET` reach `SPRINT`, `SLOT_D`, `SURGE`, `PRESS_CLOSE` (ML also `JOB_HOLD`); the SLOW APPROACH line
splits off one-timers (released within 0.15 s of the catch); ODDITIES splits "idle 5 s" by job (support / spot as point-D or forward) and
puck distance. Before = this branch's start (improve-loop 28e30015) run in a scratch worktree, after = the commit; same seeds.
NOISE, bluntly: goals per game swing +-0.3 between 64-game runs, and the small gates (S1 job flips over 12 games, the goalie test's
"through his middle" over 6, S8's PK pressure lead) swing with ANY change to the sim's random path, a finishK tweak included. Judge on
64-96 games; A/B the S1 count on fresh seeds (900+12..35), then check the gate's own 12.

1. **Speed bursts (`SPRINT`, physics.ts; `BURST` on again, agentSim.ts; `SPRINT_CARRY`, brain.ts).** Thrust tapered as (1 - (v/cap)^2)
   and the shift's fatigue lowers the cap, so at 85% of top a man had ~2 ft/s2 left: commands could not make a sprint. Now a man going all
   out (urgency 0.95+, asking for 0.8+ of his cap) sprints: the flatter curve (1 - (v/cap)^4) and 1.3x push for 3.5 s of strides, the tank
   refilling over 10 s off it (twice as fast gliding). `freshK` 0: a sprint is acceleration, not a higher top end (at 0.5 the 20+ mph bursts
   left the band). BURST (2.5 s after a turnover, men with 40+ ft to cover go flat out) works now. The breakaway carrier sprints too
   (without it the sprinting chasers caught him: S5 net-attack 0.84, corner 0.25). Pace measure, before (24 g) -> after (32 g): skater time
   at 85%+ of his top 2.4% -> 4.1%; bursts (under half top to 80%+ within 2 s) 0.90 -> 1.29 a skater-minute; accelerations 5.40 -> 6.08 a
   skater-minute; frame accel p50 4.8 -> 4.9, p90 11.2 -> 12.3 ft/s2 (sports-science band for sprint starts 10-20); 20+ mph bursts 0.54 ->
   3.00-3.12 a skater-game (band 0.3-3: AT THE TOP EDGE, 3.12 in the final 32-game run - BURST.minFt 45 would take it under, at the cost
   of another round on the lottery gates); 22+ mph 0.00 -> 0.00 (band floor 0.02: the top speeds are unchanged, 23-35.4 ft/s). Against
   the real NHL numbers from the owner's clip (rink-lab, below) bursts and accelerations are still SHORT. 23% of skater time asks for
   a sprint and the tank is empty only 0.4% of it: the share at top speed is limited by how far men have to go, not by the legs now.
2. **Unchecked slow shots (`SLOT_D`, `JOB_HOLD` lane read, brain.ts).** With the puck in our zone (`dotsFt` 64: the whole zone - at 22,
   "below the dots", it measured worse, 0.70 vs 0.53, within noise of each other), a man in our slot with nobody of ours within 9 ft
   goal-side of him is taken by the nearest coverage man whose own man is not nearer the net, goal-side, tight, urgency 1; the man on a
   carrier or receiver in the house goes at him flat out (`inHouse`; not on the kill). 96 games: fully unchecked slow close shots 0.85 ->
   0.53 a game, their goals 0.28 -> 0.13 (of them one-timers 0.06 shots, 0.01 goals); slow close goals 1.18 -> 0.95 of 2.54. Most of the
   gain came with the sprint (defenders close faster): sprint alone read 0.61 / 0.14. Standstill receivers are not forced to one-time it:
   a quick release from a standstill still counts as "slow" in the judge, so it would raise the number; closing them down is what moved it.
3. **Pace (`PRESS_CLOSE`, brain.ts) - NOT achieved.** Settled in our end, the man on a free carrier (nobody within 10 ft) closes at a sprint,
   skating forward to him (facing him from out there had him half backward at 0.68 of his top). Touch p90 3.00 -> 3.00 s (target 2.5);
   wall carries over 2 s in their end 67 -> 70 a game; wall-press spells over 2 s (8 g) 51 -> 44-48. The wall measure says why it is
   short: the checker on a long wall spell is the man on the puck 82-84% of the time, told 29 ft/s, but moves at 15 ft/s against the
   carrier's 11 and sits 10-11 ft off (p50) - his target is 5 ft from the carrier (gap + 0.45 s lead) and he closes on a moving point in a
   stern chase. Next lever: cut the lead / take the carrier's line from the inside (the angle), not more speed.
4. **Momentum push (`SURGE.shiftFt` 5, `shiftD` 3, brain.ts).** A surging side's role SPOTS move 5 ft up the ice (D spots 3 ft) while the
   puck is in the other half - the forecheck in deeper, the points tight to the line - without changing who does what (the old pressure /
   pinch push changed jobs). It still costs re-plans (S1 on the gate's seeds read 28.15 at 5 / 3 against 27.81 at 3 / 0 before the
   re-plan fixes below); with them it passes at 5 / 3 (27.88 final). Goals 6.50 -> 6.47 a game with it on (64 g, same engine). `pressure` / `pinchFt` stay 0. Not measured: how far the lean
   shows on screen (no measure of shape depth while surging yet - the next one to add).
   Re-plan fixes that made room under S1 (`JOB_HOLD`, `PLAN`): the screen and the lane man read the man our / their pass is going to while
   it is in flight (they dropped the job for every pass and took it up on the catch: screen flicker 0.35 -> 0.10 a player-minute); the
   lane man holds his lane down to xG 0.018; a marked man stays in the coverage pool 8 ft further out; `PLAN.markHoldS` 1 -> 2 and
   `chaseKeepS` 0.25 -> 0.45. On 24 fresh seeds the S1 count went 28.90 -> 28.58 (JOB_HOLD) -> 28.07 (hold 1.5) -> 27.55 (hold 2); the
   old engine read 28.30 there.
5. **Snipers in the high slot (`PERSONA`).** Why the pull did nothing: (a) `sniperFrom` 0.6 on the raw composite against a league whose
   top-quarter forwards sit at 59-67 - a measured "sniper" got 10-20% of `slotPull`; (b) the pull ran only while a carrier was on our stick
   (`weHaveIt`), so every pass snapped him back to his role spot. Now `sniperFrom` 0.58 over `sniperSpan` 0.1 and the pull holds while
   the shape is ours (`shapeWithPuck`), `slotPull` 0.8. High slot share of OZ time, snipers vs the rest (16 g): 16.1 vs 16.7% -> 26.2 vs
   21.3% (slotPull 1: 29.4 vs 22.1). The rest rise too (the shape around a sniper in the slot moves) - the gap is 5 points, not a role.
6. **Idle 5 s in live play** 29.1 -> 13.7 a game (96 g; the drop came between two runs with the PLAN / JOB_HOLD / SURGE / sniper changes and
   is not attributed to one). What is left, judged: covering a man who stands (mark, 4.1) - legit; a D holding his spot at the line or the
   far side (spot point-D, 3.1) - legit; the screen (2.0) - legit; weak-side forwards in the D-zone shape (spot F, 0.9) - mostly legit;
   forwards standing while their side has it (support F, 2.3) - NOT fixed: most are the net-front role with the puck near (inside 45 ft no
   screen job, and the net-front role does not get open by design); a get-open for the net-front man with the puck low is the next step.

**Real NHL skating (K:\rink-lab\REPORT.md, rink-calibrated tracking of the owner's broadcast clip, 99 skater-seconds in-zone) against
the committed engine** (pace measure, 32 g, now printing all of these): bursts 1.29 a skater-minute (NHL 2.4-4.9, target 2.5-4: SHORT);
speeding up p90 12.6 ft/s2 (NHL 19-24: SHORT); slowing p90 11.9, p99 19.3 (NHL 20 / 28: SHORT); lateral over 8 ft/s p90 13.2, p99 18.2
(NHL turns 27-34: SHORT); end-zone time at 85%+ of top 1.9% (NHL 0.8%, but against the clip's lower-bound tops); nearest opponent in
the end zone p10 3.9 / p50 16.7 / p90 45.2 ft (NHL 9.6 / 20.7 / 44.8: our men stand closer - tight marking and box-outs). The caps are
now tunable (`PHYS.accelBase/accelK/brakeBase/brakeK/gripBase/gripK`, PACE_SET / ML_SET). TRIED at the report's numbers (accel 17 +
0.08/pt, brake 18 + 0.1, grip 20 + 0.12, SPRINT n 3 at 1.0x): bursts 2.42, speeding up p90 16.5, slowing p90 18.0 / p99 26.7, lateral
p99 27.6, touch p90 3.00 -> 2.25 s (the pace target, met), wall carries over 2 s in their end 70 -> 45 a game, idle 5 s 13.7 -> 3.9, slow
unchecked shots 0.46 / 0.13 goals, breakaways 10 -> 5 a game, odd-man rushes 44 -> 60; goals rose ~0.9 a game at finishK 1.02 (6.43 at
0.85, shots 31.4 a team-game). NOT COMMITTED: the S1 job-flip gate read 32.3 against its bound of 28 (accel alone 29.1, brake alone
28.6, grip alone 28.6, against 27.88): a quicker game re-plans more per minute. Never widened here; this is the owner's call (as the W3
S6 26 -> 28 change was). With his yes: set those PHYS values, finishK ~0.80 (re-measure on 96 games), then re-check S1 / S5 / VT15 /
the goalie test's middle share (all move with the random path).

**Real skating ON (OWNER DECISION 2026-12-14: "raise the limit, ship pace").** The caps follow the refreshed rink-lab numbers (8 NHL
games, VIP-HTD, 2,470 skater-seconds; the first clip's burst and stride lines were withdrawn): physics.ts `PHYS` start thrust 14 +
0.06/pt (14-20; was 10-18), hockey stop 14 + 0.08/pt (14-22; was 10-17), turn grip 22 + 0.12/pt (22-34; was 13-21), fastest skater
`MAX_TOP_FT` 33 (was 35.4; real max 32.1), `SPRINT.thrustK` 1.3 -> 1 (its flatter taper stays); `finishK` 1.02 -> 0.88. agentSim.test's
S1 bound `flipsPerPlayerMin` 28 -> 33 with an OWNER DECISION comment (32.3 measured with the first, stronger caps). And the goalie on a
goal (agentSim.ts): a goal not picked as a five-hole goes in behind a moving goalie (the side he left) and he stops short of the
crossing point too - with the quicker skating, goals "through his middle" (matchLogic.test, bound 0.25) read 0.26 over 40 games and
0.30-0.32 on the gate's 6; now 0.14 over 40 fresh games, 0.16 on the gate's 6.
Two knock-ons retuned: hits rose 22.5 -> 29.3 a team-game (band top 29.6; men close faster) - physical.ts `HIT_TUNING.intentK`
0.01 -> 0.0075, `incidentalClosing` 19 -> 21 ft/s: 23.3 on 64 games (NHL 22.8); and the breakaway carrier was caught more often -
`RUSH_PLAY.finishFt` 32 -> 36 (he finishes from further out, as the 24 -> 32 change did): S5 net-attack 0.91 -> 0.95 on 104 games.
Before (improve-loop cc754b45) -> after, same seeds (the calibration line is the final 96-game run with the hit retune, before
finishFt 36; the agentSim band test re-checks it on the final code):
- Pace (32 g): end-zone touch p90 3.00 -> 2.50 s (TARGET MET), wall carries over 2 s in their end 70 -> 52 a game, behind their net
  26 -> 14; bursts 1.29 -> 2.02 a skater-minute (real 0.5-2.5); time at 85%+ of top 4.1 -> 6.8% (real 7.6%); speeding up p90 12.6 ->
  14.3, slowing p90 11.9 -> 14.8 / p99 19.3 -> 22.5, lateral p99 18.2 -> 29.0 ft/s2 (frame-to-frame from 4 Hz positions, smoothed
  like the 0.5 s tracking: real 1 s gains p90 15 ft/s, turns 27-30 typical); 20+ mph bursts 3.12 -> 0.24 a skater-game (the 33 ft/s
  cap). Spacing NOT fixed: nearest opponent in the end zone p10 3.8 ft (real nearest skater p10 7.5) - our men crowd (tight marking,
  box-outs); the next item.
- Calibration (96 g, per team-game): goals 3.13 -> 3.02, shots 29.3 -> 31.1, save% .901 -> .913, PP goals 0.74 -> 0.69, hits ~22.5 ->
  23.3. Breakaways
  10.2 -> 4.9 a game, odd-man rushes 44 -> 57; idle 5 s 13.7 -> 7.1; fully unchecked slow close goals 0.13 -> 0.08 a game.
- Gates: S1 job flips 27.88 -> 30.88 on its 12 seeds (bound 33), 31.17 on 24 fresh seeds; quick reversals (a job and back within
  1 s) 2.52 -> 2.84 a player-minute - 18% of all flips before and after: the rise is more re-plans in a quicker game, not more
  flicker. S5 on its 40: net-attack 0.97, corner 0.03, caught 0.00; on 64 fresh: 0.97 / 0.00 / 0.05. Broadcast-camera strip
  (seed 5, 16 frames 0.4 s apart, agent engine, procedural models) checked by eye: the rush out and the re-entry are clean paths,
  no man stepping back and forth between jobs.

Calibration (96 games, the NHL band sample, per team-game; before -> after): goals 3.16 -> 3.13 (NHL 3.07), shots 30.2 -> 29.3 (30.0),
save% .904 -> .901 (.898), PP goals 0.63 -> 0.74; S8 sample PP% 21.9 (band 12-32). `AGENT_TUNING.finishK` 1.08 -> 1.02. Free carrier
skating back out of their zone 9.4 -> 7.2 a game; breakaways 10.9 -> 10.2; moves on the goalie 1.05 -> 1.83 tried, 0.20 -> 0.25 goals.
Gates: agentSim.test (band, S1 27.88, S5, VT15 systems, S8, mouth) and matchLogic.test pass; fresh-cache tsc web / node 177 / 157.
Full suite: see the commit message / report (timeouts under load rerun alone). The rink-lab paragraph above is superseded by
"Real skating ON" below it.

Files: `src/engine/agent/physics.ts` (SPRINT, Body.tank), `src/engine/agent/brain.ts` (SLOT_D, PRESS_CLOSE, JOB_HOLD, SPRINT_CARRY, SURGE
shift, PERSONA), `src/engine/agent/plans.ts` (markHoldS, chaseKeepS), `src/engine/agent/agentSim.ts` (BURST on, finishK),
`src/engine/analysis/matchLogic.ts` (idleBy, one-timer split), the pace / matchLogic / wallPress measures.

## Match logic 4: body orientation, the puck pickup, slot shooting, rush gap (2026-12-14, branch `worktree-agent-a9afd9a44f9d8edbd`)

Owner: "a defenseman will go retrieve the puck with his face to the boards and pass it backwards, a no-look pass... the player
receiving won't be facing the puck"; "the puck... sort of magnets to the player"; "a pass in the high slot... instead of shooting he
skates into the corner then passes it 50 feet backwards"; "the defenseman does a full turn... huge gap... standing next to the net".
Measure: `FACE_MEASURE=1 FACE_GAMES=8 [FACE_TAG=x] [FACE_SET=TABLE.key=v,...] npx vitest run src/engine/agent/facing.measure.test.ts`
(new; the band sample's seeds 5000+, so 2 games = the brief's 2 seeds - numbers below are 8 games). Before -> after, 8 games:
- **Passer** (`FACE_PLAY`, agentSim.ts pass release): a pass leaves within 100 deg of his chest on his forehand side, 69 deg on his
  backhand (a rim and a short drop pass excepted); otherwise he turns first - the release waits for the turn at his yaw rate (up to
  0.45 s) and he faces the target through it. Chest over 90 deg off the pass line at release 57.7% -> 26.4%, over 120 deg 33.5% -> 9.1%.
- **Receiver** (brain.ts chaser block): the man a pass is going to faces the puck, or (skating away from it) opens his blade side; a
  support man settling into his ice faces the carrier. Receiver chest within 90 deg of the puck at the catch 51.7% -> 71.9% (chest or
  blade side open 63.4% -> 78.1%); one-timer shooters set facing the passer 65.8% -> 81.7%.
- **Retrieval** (brain.ts): inside 16 ft of a loose puck the chaser opens up toward the ice (chest between the puck and up-ice, at
  most 57 deg off his line) and steers his blade, not his body, onto it. D retrievals in his own end passed within 5 s blind-backward
  (over 110 deg off his chest) 39.4% -> 11.0%.
- **The magnet** - NOT fixed in the engine: pickups need the puck within 5 ft of his body (REACH); a blade-only pickup (`FACE_PLAY.
  bladePick`, 2.2-3 ft of the blade) cut shots 62 -> 49 a game and goals ~2 for a snap that only fell 2.5 -> 2.1 ft (p50), so it is
  coded and OFF. The puck-to-blade gap on the frame before a loose pickup: p50 2.5 -> 2.1, p90 4.5 -> 4.1 ft (the facing work).
  The visible slide is the renderer's handoff: math.ts `puckTrackStep` bleeds a 2-4 ft carried/loose gap off with a 0.05 s
  half-life - the drawn puck jumps onto the blade in ~0.15 s. The fix belongs with the stick (blade reaching to the puck over
  that gap instead of the puck coming to the blade) - the Codex stick job's area, not touched here.
- **Slot shooting** (`SLOT_SHOOT`, brain.ts decideCarrier; the owner's rule): within 35 ft of the net inside the dots, at even
  strength or short, with xG >= 0.2 and a lane (laneOpen >= 0.5): shoot, or pass forward / across (never back behind him), or carry
  on in; without the lane, still no pass back over 20 ft and no carry out unless he is swarmed (pressure >= 0.6). Slot / high slot
  possessions ending in a shot 11.0% -> 17.5% (within 1.5 s 9.0% -> 14.2%), carry out 14.9% -> 8.8%, pass back 40.4% -> 36.7%
  (short ones mostly), pass forward/across 27.9% -> 29.2%. The owner's full rule (shoot whenever there is a lane, minXg 0) read
  shot 30%, but shots went 62 -> 90 a game: the engine has ~250 slot possessions a game, so the rule is limited to the real
  chances (xG 0.2+); long (40+ ft) backward passes in their end 90 -> 75 a game (most are low-to-high to the point).
- **Rush gap** (`RUSH_GAP`, brain.ts neutral-ice gap: 6 + 0.3/ft/s, 7-18 ft, was 10 + 0.55/ft/s, 8-30; `D_SAFETY.rushLook` 3 ->
  1.5 s - the safety line read the rush 3 s ahead, 60 ft behind a man at 20 ft/s, which is the D "standing next to the net"):
  nearest D when the carrier crosses the blue line p50 34.5 -> 22.5 ft, p90 53.9 -> 35.3; within 15 ft 12.8% -> 24.8%. D turnarounds
  from backward skating with the carrier still in front 4.8 -> 6.0 a game (most turnarounds, ~40, are after he is beaten: legit).
  NOT done: holding the blue line with support / meeting him at the line as a separate behaviour.
- **Renderer** (`FACE_AIM`, src/render3d/rink3dRenderer.ts only): the passer's upper body turns to his target through the release
  (from 0.35 s before), the receiver's to the incoming pass until it arrives, eased, at most 0.7 rad off the sim's chest facing
  (body.torsoYaw, the shot twist's channel). Strips looked at (owner model, broadcast and close-up): bodies follow the sim facing;
  the torso aim is small at broadcast distance - not judged further.
- Also: a man mid-deke who gets his own puck back keeps the deke's floor (VT12 found a deke cut short by the receive).
- Calibration (96 g, per team-game; before = the real-skating commit): goals 3.02 -> 2.82 at finishK 0.72, shots 31.1 -> 34.4, save%
  .913 -> .925; finishK 0.72 -> 0.76 for goals ~2.95 (not re-measured on 96 games). Shots run high: the slot rule adds them.

### Match logic 4b: hard facing rules, shots open to the net, calibration (2026-12-14)

Owner: "blind backwards passes should nearly be 0", "should never be able to shoot if they're facing backwards", "the player
isn't facing the net". The facing measure now reads the release on the frame NEARER it (the frame before biased it by up to 0.25 s).
Before (the facing commit's off-switch, `FACE_SET=on=0`) -> after, 8 games:
- Passes: a hard rule in pass selection (brain.ts) - no pass to a man over `FACE_PLAY.blindRad` (115 deg) off his chest except a short
  drop pass (15 ft) and rims / dumps; the passer faces his target through the WHOLE sweep (it was set on the decision frame only) and
  the release waits for the turn (up to `maxWaitS` 0.9 s, not inside 22 ft of their net), else the pass is called off. Chest over
  90 deg at release 56% -> 5.7%; over 120 deg 32.7% (319 a game) -> 2.7% (22.6 a game: drop passes 20.3, everything else 2.3).
  Passes back toward his own goal (10+ ft) 263 -> 219 a game: with a forward/across option and no pressure a back pass is worth 0.6
  of itself; most of what is left is pressured or the only option (D-to-D, regroups, low-to-high).
- Shots: a shot leaves only with his body open to the net (chest within 90 deg, or 115 deg with the net on his backhand side); the
  set waits for the turn (up to 1 s, not on the doorstep - waiting there was VT16 crease camping), else it is off; a one-timer only
  when open (else he takes the pass); a one-timer man sets up between the pass and the net (`otNetK`); every shooter faces the net
  through the set. Released facing away (over 90 deg) 20.3% -> 2.8% (2.9 a game: tips 1.5 - deflections with his back to the net -
  and backhands / snaps on the edge 1.4). Renderer: FACE_AIM now also turns the shooter's upper body to the net through the set.
- Calibration: `VAL.pointKeep` 1.2 -> 0.4 (a point shot's zone-keeping worth made the points shoot at will) and finishK 0.76 -> 0.84.
  96 games, per team-game: goals 3.03 (NHL 3.07), shots 31.5 (30.0), save% .913 (.898; was 2.82 / 34.4 / .925). Gates: agentSim.test
  (band, S1, S5, VT15, S8, mouth) and matchLogic.test all pass.

### Match logic 4c: the shot clip on the shot line (render3d, 2026-12-14)

Owner (a frame from a camera at the net): "side-on with his stick swinging out to his RIGHT, away from the net". The authored shot
clips sweep the blade well off the chest line (measured on the owner rig, left-shot terms: wrist -62 deg, snap -78, one-timer -18),
and the renderer only kept the body within 70 deg of the net. `SHOT_SWEEP` (rink3dRenderer.ts): through the shot window the body is
set off the shot line (to his own target) by half the clip's offset, mirrored for a right shot; the FACE_AIM torso twist is not
added on shots any more (it would take the sweep off the line again). Probe (blade path from the rig through the release against
the drawn puck's path, 25 shots, seed 5, owner model; `node .cache/shotprobe.mjs <port> <out> 25 [query]`): blade sweep off the shot
line median 62 -> 35 deg, over 90 deg 28-32% -> 12%. The full offset read 36 deg but the follow-through wrapped out to the other side
(seen from the net); half reads the same on the sweep and the stick finishes up and at the target. The horizontal follow-through
chord (blade 0.3 s after the release) stays ~80 deg off: the stick rises, so that number is not the look. Harness: `?shotsweep=0`
(old facing), `?sweepk=` (scale the offsets). Camera at the net (the shot's own target net, not the shooter's x sign):
`node .cache/fromnet.mjs <port> <outPrefix> <shotT> [query]`.

### Match logic 4d: sharp-angle shots (2026-12-14)

Owner: "shots from that close to the boards should have a lower chance of going in". The facing measure now has SHOT ZONES (shots on
goal and non-empty-net goals by zone: slot within 25 ft and 45 deg, high slot, circles, point beyond 50 ft, sharp angle / boards =
over 55 deg off the net or within 12 ft of the side boards, below the goal line) and where the boards shots come from. `SHARP_ANGLE`
(agentSim.ts shot resolution): past 45 deg off the net's line the finish falls to 0.4x at 75 deg (the goalie on his post covers the
near side whatever the open-net / moving reads said). finishK 0.84 -> 0.90. 8 games, before -> after: sharp angle / boards sh% 5.1%
-> 2.9% and 20.5% -> 9.1% of goals (NHL ~3%, well under a tenth of goals); slot 15.7% -> 23.7% sh%, 40.9% -> 49.1% of goals.
NOT moved: the share of shots from there (34%). They are mostly rush wrist shots from the wing 30-50 ft out (within 12 ft of the
boards, ~35-45 deg) and cycle snaps from the half-wall; scaling their zone-keeping worth in shotValue (tried: x0.3 inside 14 ft of the
boards) did not change the share, so it is not committed. Calibration, 96 games per team-game: goals 3.16, shots 31.3, save% .908;
gates (band, S1, S5, VT15, S8, mouth, goalie) pass.

### Match logic 4e: fewer shots off the boards (2026-12-14)

`WIDE_SHOT` (brain.ts decideCarrier, even strength / short): a shot from within 12 ft of the side boards or over 55 deg off the net,
inside 50 ft, is worth x0.5 - the winger drives wide, cuts in or moves it across instead. 8 games: boards / sharp-angle share of shots
on goal 33.7% -> 29.1% (slot 21.9 -> 22.9%, high slot 10.4 -> 12.1%). SHORT of the ~20% asked: x0.1 still read 28.4% - what is left
is not the carrier's choice: one-timers fed out wide (~4 a game; `VAL.otMaxY` 32 -> 22-24 did not move the share), cycle snaps from
10-20 ft on the half-wall and rush wrist shots the carrier takes when nothing else is on. Next lever: where the attack carries the
puck (wide entries, the cycle on the wall), not the shot value. Calibration, 96 games per team-game: goals 2.98, shots 30.6, save%
.912. Gates pass (the goal-mouth test timed out under load once, passes alone).

### Match logic 5: missed passes, sustained pressure (2026-12-14 / 15)

Measure: `pressure.measure.test.ts` (`PRESS_MEASURE=1 PRESS_GAMES=10 PRESS_TAG PRESS_SET`), stream only, so it runs on old versions.
`PassEvent.completed` is true for ANY team-mate who ends up with it; "clean" here means the man it was meant for, in time.

10 games, seeds 5000-5009 | before the facing rules (ea37b441) | before this job | now
--- | --- | --- | ---
passes taken clean | 66.5% | 67.1% | 80.1%
missed with no defender involved, a game | 143.5 | 129.1 | 68.4
passes inside their zone that end out over the line, a game | 59.4 | 50.7 | 22.6
point to point not taken clean / out of the zone | 32.2 / 6.6% | 31.1 / 6.9% | 17.8 / 2.2%
zone spell mean, over 10 s, over 20 s | 7.9 s, 26, 6.5% | 8.1 s, 28, 6.8% | 11.0 s, 41, 14.9%
passes a spell | 3.06 | 2.72 | 4.04
loose puck, share of live time | 32.6% | 30.8% | 24.3%
blocked shots a game | 40.8 | 39.7 | 21.2

The facing rules did not cause it (same miss rate before them). Causes, biggest first: aim error (median passer 0.12 rad, ~5 ft wide
at 40 ft); the lead drawn at the decision, up to 0.9 s before the release; the receiver carrying on with his support route through
the wind-up; a mate in the lane picking it off; a bobble running on at 60% of the pass speed. Levers: `PASS_PLAY`, `KEEP_IN`,
`ZONE_PLAY` (brain.ts). `finishK` 0.9 -> 0.82 (fewer harmless shots from distance, more from in close).

Not solved: missed shots still leave the zone 31% of the time (27.5% before) and travel ~127 ft; the carrier takes the puck back out
over the line himself in 19% of spells (15% before) - an EV penalty on "out" carries and passes had no effect at all and was removed,
so it is his skating under pressure, not a chosen option. Some spells run 20-30 passes on 1-2 attempts. Point shots are a small share.
Slot possessions that end in a shot slipped 18% -> 15% (8 games).
Calibration, 96 games, per team: goals 3.07, shots 30.6, save% .907.
None of the targets is from real data (no puck tracking in the rink tracker): pass completion 0.68-0.88 in MATCH-SCORECARD is an estimate.

### Match logic 5b: the defensive gap (2026-12-14 / 15)

Measure: `gap.measure.test.ts` (`GAP_MEASURE=1 GAP_GAMES GAP_TAG GAP_SET`). `GAP_PLAY` (brain.ts): the cushion is a stick length or two plus
1 s of the speed the D is NOT yet matching (`gapNeed`: reading and positioning ratings, his own speed, so skating and tiredness count),
for the D on the puck's side; his partner is deeper. It replaces a fixed line 1.5 s of the attacker's speed plus 12-22 ft behind their
deepest man. Outnumbered (more rushers than men goal-side) both keep the old deep line and the middle: clear breakaways 1.3 -> 0.8 a
game against the same gap without it (10 games).

16 games, nearest D to the carrier, median / p90 ft | gap rule off | on
--- | --- | ---
red line | 27.2 / 48.0 | 19.1 / 35.5
defensive blue line | 23.5 / 36.4 | 13.7 / 25.0
top of the circles | 23.6 / 37.6 | 19.4 / 37.3
nearest D over 25 ft at the blue line | 47.3% | 10.2%
no defender at all within 15 ft at the blue line | 18.0% | 19.1%
settled, carrier on the wall: nearest D / nearest of any | 21.0 / 7.5 | 17.4 / 6.9
clear breakaways, odd-man rushes a game | 0.6, 65.3 | 0.6, 61.5

Not solved: the share of entries with NOBODY within 15 ft has not moved (mostly turnovers under 4 s before and D across the ice);
settled coverage barely changed. A carrier with no defender strictly goal-side of him (men level with him included) is up, 10.1 -> 15.7 a game.
The gap targets are estimates; our docs have no measured gap.

### Match logic 6: slot shots, offsides, safe passes back (2026-12-15)

Measure: `danger.measure.test.ts` (`DANGER_MEASURE=1 DANGER_GAMES=10 DANGER_TAG DANGER_SET`): each shot set where it was DECIDED and where it
left, every time a man has the puck in the slot (35 ft, 22 ft of the middle) and what he did, shots by area, offsides and their cause.

A, slot shots. The facing rule was NOT the cause: sets decided in the slot lasted 0.28 s and 2% were called off. Men had the puck there 309
times a game and shot 11% of them (15% with a clear lane), skated out 32%. `DANGER` (brain.ts): one map (xG through the bodies in the lane)
read now and 0.3-1 s along his stride; value falling ahead = the moment to shoot, scaled by reading and composure; leaving a good spot
costs the chance he leaves; nothing goes into a covered slot; he arrives with his chest to the net and digs in through the set instead of
gliding on. `GET_OPEN`: a mate idling there cuts to the best open spot on the same map (VT13 standing about 41 -> 13 per 60).

B, offsides. 8.5 a game, nearly all a carrier held up at the line, his mates already clearing: `OFFSIDE_READ` 0.7 was rolled again on every
step he stood there. Now 0.985.

C, `SAFE_BACK`: a pass toward their line is priced by where a miss runs to, and needs a man who is set, facing it, inside the line, with room.

Shot mix (6b): A alone gave 71% of shots on goal from the slot and 4% from the point. `POINT_SHOT`: a D with a lane, or a lane and a mate in
front of the goalie, shoots. The total is held by what reaches the net, not by fewer decisions: `SHOT_BLOCK.base` 1.5 -> 2.1, `missBase`
0.3 -> 0.36, `missPress` 0.35 -> 0.8 (a man with a checker on him misses), `finishK` 0.82. First version, 10 games: slot 54%, point 15%, D 27% of shots on
goal; a man in the slot with a clear lane still shoots 32%. The targets (D a quarter to a third of shots on goal, about 30 shots a team) are
ESTIMATES: nothing in our docs measures them. Offsides: the pass check now reads the PUCK, not the carrier's body (he backed over the line
and passed it in on top of his mates): 2-3 a game, most of them a puck bouncing off a man on his way out.

Power play: it fell to 14% (from 16-18%): `SAFE_BACK` had priced the feed to the point out of the set-up (off on the power play now) and the
stronger blocking shut its lanes (`PP_LANE` 0.5 -> 0.38); `ppFinishK` 1.42 -> 1.6. Past INCLOSE.deadline in tight the danger rules let go of the
carrier and the shot comes first, from a decent angle only (VT16 camping came back without it, corner shots without the angle). The
shot is set ABOVE the best other option: a fixed lift was outbid by VAL.oz. Camping 0 in 120 games (the gate's 40 pass by luck at ~1 in 40).
A puck a side let slip over the line itself and a defender only knocked back in is a delayed offside (it was "the defenders put it in").

Same 32 seeds, 6498476a against now: left the slot, then shot 3.56 and 3.56 a game (from the corner 3.1 and 2.8); why, now: passed up a clear
lane 1.5, pushed wide by a man on him 1.1, wide on the goalie 0.7, lane blocked 0.3 - many of the first are shots loaded inside and released as
he crossed the edge. Clear lane and he shoots 31.2% and 28.4%: the same ~49 shots a game from more clear-lane touches (160 and 172).
Over 10 games these counts swing by more than one a game: compare them over 30.

A line change a whistle started is cut back to ones and twos when play is on again before they are off (both D were seen leaving at once).

Trap: `VAL.oz` also priced the puck LOST in a side's own end, so raising it made every breakout a panic (settled forechecks 28 -> 18 per three
games). `VAL.ozRisk` (0.14) now prices the loss. At the dots: of the carriers who bring it there themselves after an entry (a quarter of
entries) 12% have nobody within 8 ft, 3% through the middle. Tried and dropped: the goal-side man stepping out to a carrier chased from
behind - it released the chaser and the new man came late (27% alone).

The offside judge (VT18) and the sim disagree by 0.06 ft on when the puck has left the zone (0.75 against 0.625 + frames): a puck that bounces
off the boards at 24.3 ft and is picked up by a man who is onside can read as a missed call.

## Net front, glove taps, officials, fight tie-up (2026-12-13, branch `worktree-agent-ade9a8a49f7e0439e`)

Tools (all fixed 60 Hz clock, real renderer, `R3D_PORT=5193`): `netfront-probe.mjs` (every net-front tie-up and rebound
save of a game: chests' gap, drift / slide, engaged, braced, pen, shaft lie, own-trunk clips by arm), `goal-tap-probe.mjs`
(the post-goal walk along the bench: gloves that meet, the line's spread, elbows, the director's own frames),
`officials-probe.mjs` (crew count, traffic, middle of the ice, crowding at the drop, head-to-puck, on a fallen man;
`--fo=k` starts at the k-th faceoff). Harness switches: `?netfront=0`, `?glovetap=0`, `?nftie=key:value,...` (NET_TIE).
NOTE seed 3 now has one goal (an OT winner at the very end): use seed 5 for goals.

**Net front (`netFront.ts`, hooks marked in rink3dRenderer `netBlade` / `netFrontArms`, athlete.ts `preStick`).** The
engine's `battle` kind 'netFront' (defender, forward, holdS) is read as a tie-up. Both men BRACE (`braceRig`: hips down,
skates wider, legs re-solved onto the planted skates, run before the stick is placed so the hold comes down with him);
the defender leans in (only once the forward is within 3-4 ft), his bottom glove comes off the stick into the forward's
back on his own side (`backPoint`, a slow shove), his blade goes onto the forward's stick; the forward's blade sits on
the ice 4.4 ft ahead and to one side (`tipSideFt` -1.8: measured, fewer low-arm clips). A rebound save: an attacker
within 6 ft of the loose puck and facing it jabs at it (`jabTarget`). A `blockedShot`: the blocker drops into the lane
(`BLOCK`, same brace, deeper). Seed 3, 20 tie-ups, `netfront=0` -> on:
engaged (a glove or the shaft on the other man) 7.6% -> 47.9%; trunk in trunk 0 -> 0; shaft off the ice p50 44 -> 40 deg
(no canes: p90 54); forearm through the OTHER man 3.1% -> 6.0%; a forearm through his OWN trunk 0% -> 4.7% (forward's
low arm 41 frames, defender's reaching arm 32); braced (both skates planted) 34% -> 30%; box slide >4 ft/s 19.2% (the
engine's motion, unchanged); rebound blade at the puck 17.7% -> 18.8% (the jab barely shows: the sim gives the puck to
someone within a few frames). Clip-through (wall clock, whole play, noisy): forearm through torso 2.8 -> 3.3%.
Still not good enough: the own-trunk / other-man forearm numbers went UP; the forward has no arm on the defender; the
pile and the freeze after a goalie covers are not touched; drift p90 4 ft/s is the sim walking the pair.

**Post-goal (`gloveTaps`, benchPeople bump).** The bench men's reach is shorter (over the boards 0.45-0.7 ft, was
0.9-1.2: their elbows locked straight); a skater going past puts his BOTTOM hand (only if it is the one on the bench
side; the top hand keeps the stick) out to the nearest reaching glove, glove to glove (`GLOVE_TAP`). The tap lens is a
CUT once he is skating along the boards, from 21 ft out at 22 deg (at 13 ft a teammate on the inside filled the
frame), held for the phase. Seed 5, first 3 goals, before -> after: elbows out of range 237 of 838 -> 7-11 of 659
(skaters'); closest wrist-to-wrist with a bench glove 1.7 ft -> 0.75 ft on the goal whose bench stands (gloves about
touching, but his arm is at full stretch: the line skates ~3 ft off the boards, so the probe's 0.6 ft "met" is never
reached); goals whose bench men sit get nothing (only STANDING spots reach). The line bunching is the ENGINE's file
(agentSim celebration, 4.2 ft apart): 7 ft spread it (bunched frames 50-88% -> 44-53%) but moved the sim's random path
and VT15's PP% gate read 0.119 against 0.12, so it is backed out and left to the engine owner (ask: 7 ft file, and a
lane 2 ft nearer the boards so the glove reaches). Also seen: a referee holding his dead-time spot by the bench gate
can stand in the line's lane.

**Officials (`officials.ts`, `updateOfficials`, `officialPosture`).** Four on the ice: linesmen L1 (-z boards, -x blue
line) and L2 (+z, +x), referees R1 / R2 deep at the goal line by the boards in their end and trailing at the far blue
line; every spot pushed clear of skaters (5 ft) and anyone lying (2.6 ft), along the boards when pinned (`clearSpot`),
and off the circle at a faceoff (17 ft). The nearer linesman takes the puck to the dot from the whistle (he arrived late
from 2.2 s before the set) and drops it; then the pair trade boards if he works the other side. FOUND: every official's
facing was passed to `updatePose` as a renderer angle where it takes the sim's convention (`simFacingOf`); fight
linesmen too. Referees share the linesmen's atlas cells (no spare cell: no orange armbands). Seed 5, before -> after:
crew 1 -> 4; head off the puck p50/p90 10.7/69 -> 1.5/23 deg; traffic (within 3 ft of a skater) 1.3% -> 2.1%; middle of
the ice 0 -> 4% (transit after drops); others within 12 ft at a drop 0; on a fallen man 0.
Still: referees do not signal (penalty arm, goal point, washout); a linesman separating a fight still uses the old clip.

**Fights.** `ARM.tieR` (the arm round his back in a clinch) less deep: forearm inside the other man 3.6% -> 1.4% (seeds 5
+ 7, 2 fights). Not done: the arch, fatigue posture, endings.

**Coordinator's next list (not started):** A momentum (no engine signal in the stream yet), B near misses (posts are
`missedShot.result === 'post'`; no net jiggle or ping exists; blocks done as above), C story lower-thirds, D stoppages.

## Animation smoothness (2026-12-13, branch `worktree-agent-a79510008d846d3f1`)

The owner's problem is keyframed jank, and mocap is not an option. The agreed plan: most jank is at clip hand-offs
and contact, so (1) inertialization in place of cross-fades, (2) IK contact fixes after the clips, (3) procedural
skating from the real speed and turn rate, (4) Rapier ragdoll for impacts with blend-back, (5) about 25-30 curated
clips that each pass the lint, (6) a jank meter tracked like a test score. Phase 1 (this section) built the
meter and the lint and took baselines. No renderer file has been changed yet.

### Patent check (read 2026-12-13; not legal advice)

- **US 12,403,400 (EA, to ~2042):** motion matching on a phase manifold learned by a periodic autoencoder. We do
  no database search, no learned phases, and no matching, so it does not apply. Rule: no motion matching of any
  kind, and no per-limb phase channels.
- **US 10,765,944 (EA, to ~2038):** ML models trained on annotated replays predict an outcome (falls or not) that
  triggers an animation. Our falls and reactions come from the sim's events and Rapier, with no trained predictor.
  Rule: never train a model to decide hit or fall outcomes.
- **US 11,620,781 (Take-Two, not EA, to ~2040):** a data-driven hierarchy that picks clips (motion blocks, then
  motion-type blocks, then archetype blocks) with selection criteria from a blackboard. Our catalogue is flat,
  and choreo picks clips from sim events by fixed rules. Rule: do not build an archetype/blackboard clip library.
- **US 10,839,215 (EA):** an image-input AI controller. It is about the sim, not animation, and does not apply.
- **The plan's techniques have prior art and are outside all of these.** Inertialization was published by
  D. Bollo (GDC 2018, Gears of War 4) and ships in UE as the Inertialization node. Two-bone IK and foot or hand
  contact correction are decades-old textbook methods. Speed-driven procedural locomotion (stride length and
  cadence from speed, lean from turn rate) is also old. Ragdoll blend-back is in US 7,403,202, filed 2005 and
  now expired. Re-check before Steam launch (memory note `reference_ea-patents`).

### Tools

- **Jank meter:** `R3D_PORT=5203 node scripts/dev/render3d-harness/jank-meter.mjs --seed=5 [--windows=6
  --secs=40 --out=<dir outside repo> --calibrate]`. The pure part is `src/render3d/jankMeter.ts` (tested).
  Uses the real renderer, the owner model and a fixed 60 Hz clock. It takes six 40 s windows across the game
  (5% to 95%) and runs about 8-10 min a seed.
  Per frame and per rig (goalies too) it measures:
  - joint acceleration in the rig's own frame: hands, feet and head count toward the score; elbows, knees and the
    blade are reported as extras;
  - the root's own travel and turn;
  - the pop at each switch: the largest second difference over 0.3 s after a clip starts or stops, the grip state
    changes, the mode changes, the ragdoll or a fight takes over, or the shooting side flips;
  - skate skid across the blade, and a skate sliding while the body stands still;
  - each palm's distance from the shaft while a clip says that hand holds the stick.
  Every fault is put down to one cause, in this order: ragdoll, fight, a switch in the last 0.3 s, the clip
  playing, a net-front tie, a glove-tap lap, a grip blend, then plain skating.
  **Score** = spikes on hands, feet and head per skater-minute (lower is better).
- **Thresholds:** set on steady skating (only a base hold on, no switch for 0.6 s, no hard acceleration or
  turn; 72k frames over both seeds). Each threshold is just over the steady p99.9: hand 210, head 220, foot 250,
  elbow 210, knee 240, blade 180 m/s². **Steady skating is not smooth.** Its median is 2-17 m/s², but 10-13% of
  its head and hand frames, and 30-40% of its foot frames, are over the plan's 25 m/s². The cause is the
  procedural stride's cusp: at every push the head drops about 5 cm and bounces back in one frame (a V-shaped
  bob, not a smooth one). The meter reports this apart as `strideRough`. Smoothing it is plan step 3. Once it is
  smooth, lower the thresholds toward 25 and re-baseline.
- **Clip lint:** `R3D_PORT=5203 node scripts/dev/render3d-harness/clip-lint.mjs [--out=<dir>] [--only=<text>]`.
  The pure part is `src/render3d/clipLint.ts` (tested). It checks every runtime clip (the retargeted 30 fps
  samples the renderer plays), each against its limit, and adds the overruns into a badness used for ranking:
  - entry and exit poses against the neutral (base hold for arms and head, measured from the hips for
    upper-body clips; glide for the feet);
  - peak joint acceleration;
  - a loop's seam;
  - foot skid;
  - kinks in the hand path;
  - elbows inverted or off the hinge;
  - hands off the clip's own shaft.

### Baselines (owner model, 6 x 40 s windows, before any phase-2 change)

| | seed 5 | seed 7 |
|---|---|---|
| **score** (hand/foot/head spikes per skater-min) | **17.1** | **14.1** |
| extras per skater-min (elbow / knee / blade) | 28.0 | 24.9 |
| root spikes per skater-min | 15.3 | 16.3 |
| switches measured / mean pop | 1008 / 3.85 cm | 982 / 3.63 cm |
| stride roughness, head / hand / foot (% steady frames > 25 m/s²) | 10.2 / 9.6 / 29.7 | 13.5 / 12.5 / 40.1 |
| skate skid > 3 ft/s (on-ice frames) | 6.4% | 8.2% |
| still body, skate sliding > 0.5 ft/s | 48.6% | 65.7% |
| hand off the shaft > 0.3 ft (held frames) | 0.22% | 0.44% |

Worst switches (both seeds, mean / max pop):
- `+pass`: 13-14 / 20 cm, a spike in 94-98% of them. The worst single hand-off; 89 passes.
- `grip receive>carry`: 7-11 / 21-45 cm.
- `grip relaxed>carry`: 6 / 17-31 cm.
- `+skate_start`: 3-4 / 18-41 cm.
- `grip relaxed>faceoff` / `+faceoff_wing`: 6.4 cm.
- `+faceoff_draw`: 33 cm.
- `+poke`: 13 cm.
- `tie on/off`: 7-11 cm.
- `mirror`: 5 cm.
- `+check_boards`: 29 cm.
- `+pinned_boards` with `ragdoll on`: 62 cm.

Worst causes by count: plain skating (`skating hold_two`) leads on time alone (11-13 spikes a minute, most at the
blade while turning). Per minute, the worst are `+pass` and `in pass` (800-1300 a minute), the grip switches into
carry, the grip blends, poke, check and the ragdoll.

Clip lint, 75 clips, 16 clean. Worst by badness:
- `shot_slap` / `shot_slap_b`: entry 10 ft at the blade (a full-body takeover from the hold), blade 632 m/s².
- `shot_onetimer_knee`: hand 375, skid 13 ft/s, 7 kinks, hand off the shaft p90 1.2 ft.
- `shot_onetimer`: entry 6.9 ft.
- `hit_fall*`: exit 6.3 ft, skid 8-9 ft/s.
- `shot_wrist_b`: exit 6.8 ft.
- `shot_snap_b`: hand 427, 5 kinks, hand off 0.72 ft.
- `fight_punch_R`: hand 407.
- `shot_tip`, `poke`, `pinned_boards`: hand 515.
- `check_boards`: skid 12 ft/s.

The common pose 0.94 ft from the hold: nearly every action clip starts and ends at the same posekit neutral, which
sits 0.94 ft (blade) or 0.84 ft (hands) from `hold_two`. Every action hand-off travels that gap. Locomotion
loops: seams of 80 m/s² (`skate_stride`) and 185 m/s² (`g_skate_fwd`), and stride skid 8 ft/s.

### Phase 2 order (each step re-measured with both tools)

1. **Transitions.** Inertialization in `animLayer.ts` and on grip-state changes (the `+pass` and grip-into-carry
   pops first).
2. **Contact IK.** Planted skates (the still-skate slide), blade to puck, glove to glove, shoulder to chest, the
   existing grips.
3. **Procedural skating.** Remove the stride's V-bob, then lower the thresholds.
4. **Ragdoll blend-back.**
5. **Clip fixes,** worst lint first.

## The engine's marks drawn, net-front arms, the line along the bench, the beaten goalie (2026-12-13, branch `worktree-agent-abd29d9c2085c2d8c`)

New tool: `marks-probe.mjs` (fixed 60 Hz, real renderer, `--only=iron,across,dive,behind,scrum,jaw,surge`). New module:
`src/render3d/matchMarks.ts` (pure: iron hits timed to the frame the puck reaches the goal line, surge spans, scrums,
jaws, scrum pairs; tested). Harness switches: `?marks=0` (iron / surge / scrum / jaw / lunge off), `?dejected=0`.
NOTE the seed-5 game changes with ANY engine edit: the first runs of this round had my engine change in and showed
no posts at all; with the engine as on `improve-loop` seed 5 has 2 posts + 3 crossbars.

**1. What the engine marks, drawn (seed 5, first 5 of each).**
- `iron`: `Arena.ringNet` shudders the net on its pegs (a post twists it, the bar rocks it back; 9 Hz, gone in
  ~0.4 s; peak 0.015-0.025 rad), the broadcast keeps that net in frame for 0.9 s (54 frames each), the crowd gasps
  (excite 0.45 x shot speed, decaying 0.8 s). The deflection is the sim's own (agentSim puckBounce off the post).
  No shake (the director's rule: impact from overlays, never shake).
- `across` (3+ ft): always a pad save, toward the slide (`g_pad_save_L/R`): 5 of 5 sliding saves (choreo `SLIDE_SAVE_FT`).
- `dive`: `netFront.DIVE` - hips 2.9 -> 1.0-1.3 ft, down 0.3 s before, 0.45 s held, 0.9 s up (a plain block: 0.95 ft drop).
- `fromBehind`: the back-checker turns onto the carrier for the poke (face override 0.3 s, never more than his own
  line) and lunges (`LUNGE`, chest pitch 37 -> 60 deg at the poke: mostly the poke clip itself; lean kept at 0.1).
- `scrum`: the pairs (each man with the nearest opponent) are DRAWN in on each other in the dead time (`SCRUM_PULL`,
  to 2.6 ft root to root, at most 1.8 ft each: the engine leaves them 3-6 ft apart), lean in (`STOP_BRACE`) and the
  free glove shoves the other man's chest (backed off until no forearm is in a trunk); the NEARER linesman skates in
  between from the open side and plays `official_separate`, then still makes his drop. Glove on the man 6/24/38% of
  scrum man-frames (was 0), forearm in a trunk 0%, linesman 3.3 / 7.2 / 28 ft from the middle at the end.
- `jaw`: head and chest turn to the nearer referee (up to ~75 deg; he is often skating away from him), the free
  glove works at him; that referee turns to face him (2-8 deg off) and closes to 9 ft if further than 12.
- `surge`: crowd excite lifted 0.38 (home surge) / 0.14 (away), eased 1.6 s; the lens closes 8% while the surging
  side has the puck in its attacking end (`BroadcastInput.tighten`, additive; points to keep still open it).
  Values, not ears: crowd lift median 0.14 over surge frames vs 0.02 off; lens 74.6 ft vs 80.0 ft.

**2. Net-front arms (seed 3, 20 tie-ups; old = this engine with `?netfront=0` / last round's code).** Every reach
now aims at the near SURFACE of the other man's trunk (`trunkSurface`, a little inside: the reach places the wrist)
and is backed off (1, 2/3, 1/3, none) until neither forearm is inside a trunk (`reachClear`); a reach whose line
crosses his own trunk is not made; a low glove still crossing a trunk slides along the shaft (`clearLowHand`); the
forward's blade goes out on the side AWAY from the defender (`awaySide`); nobody leans in with under 2.2 ft of room
(`roomFt`); and the FORWARD now has an arm on the defender (bottom glove on his chest, an arm bar, `barW` 0.85).
Engaged 7.7% / 39.2% -> 50.8%; forearm through the other man 3.7% / 7.8% -> 2.6% (left: top hands, 19 D + 27 F
frames); through his own trunk 0% / 6.5% -> 0.0%. Shaft lie p50 37 deg, no canes. Box slide 20.8% is the engine's.
Not done: the pile-up after a freeze is the scrum above; nothing new for pile-ups in live play.

**3. Glove taps.** Moving the engine's line (lane 0.75 ft nearer, file 7 ft) passed the PP gate this time but
moved the S1 job-flip gate to 28.3 (bound 28) - any change to post-goal positions changes the whole game after it,
not just the random draws. Backed out; the engine is untouched. Instead the line is DRAWN where it should be
(`goalLineOffset`, dead time only): each man eased back by his place in the file (read along the bench, where the
engine's order has settled) to 7 ft apart and in to 40.9 ft (1.6 ft off the boards), in over the walk to the bench
end, out over 2.5 s after. Seed 5, `?glovetap=0` -> on: bunched frames 49 / 232 / 321 -> 0 / 42 / 13, spread p50
10.6 / 3.8 / 2.7 -> 13.9 / 6.0 / 5.3 ft; closest wrist to a bench glove 1.8 / 0.44 -> 0.76 / 0.57-0.71 ft. A seated
bench man now gets up and steps to the boards for it (no standing man within 2.2 ft). Officials stand 27 ft off the
bench boards along it for the whole celebration (the tap lens cuts from 21 ft out: at 11 ft a referee filled it).
STILL SHORT: "met" (0.6 ft) on 1-2 of 5 men a goal; goal 0 of seed 5 had no bench glove out at all (not chased).

**4. The beaten goalie.** The old `g_dejected` (Blender clip: hips at full height, lean 0.2, stick hanging) is no
longer played; `goalieDejected` slumps him over his stance from 0.9 s after the goal: trunk forward, head down with a
shake, up at the clock over centre ice from 3.4 s, out by 7 s. Head tilt from vertical (seed 5, 2 goals): 5 deg at
+2.2 s with it off -> 52-54 deg; back to 6-9 at +4.8 s.

**5. Fights, 6. referee signals: not started.**

Frame strips (outside the repo, scratchpad of this session): `marks3/` (iron, across, dive, behind, scrum, jaw),
`tap3/` (director frames of three goals), `nf3/` (net-front broadcast + close), `goalie/on-*` vs `goalie/off-*`.

### Phase 2 (2026-12-13/14): what moved the numbers

Re-baselined on improve-loop `daed9db5` (seed 5 / seed 7), then each step re-measured the same way (6 x 40 s,
phase-1 thresholds unless noted). Harness switches for before/after: `?inertia=1`, `?cubic=0`, `?feet=0`,
`?plant=0`, `?hips=0`, `?hiphl=<s>`, `?roll=0`, `?ihl=<s>`, `?ilegs=1`.

| | score s5 / s7 | mean pop cm | still-skate slide | head steady >25 m/s² | hand off shaft |
|---|---|---|---|---|---|
| baseline (daed9db5) | 17.1 / 14.5 | 3.86 / 3.77 | 48.7 / 65.7% | 10.2 / 13.5% | 0.20 / 0.52% |
| step 1 as planned (inertialization, all switches) | 16.6 / 14.9 | 5.44 / 5.51 | 47.0 / 64.5% | same | 0.67 / 0.93% |
| step 1 as kept (below) | 14.1 / 14.2 | 2.74 / 3.12 | 48.4 / 65.5% | same | 0.20 / 0.52% |
| + step 2 (plant) | 14.2 / 14.4 | 3.15 / 3.39 | **20.2 / 28.4%** | same | 0.20 / 0.52% |
| + step 3 (level hips, physics bank) = final | **9.3 / 10.1** | 3.44 / 3.77 | 19.5 / 28.5% | **0 / 0%** | 0.28 / 0.60% |

**Step 1, transitions.** Inertialization (`inertia.ts`, after Bollo GDC 2018; spring maths after Holden's
Spring-It-On, MIT, ported from the article, no code copied) was built and measured WORSE in every form tried:
- all bones, half-life 0.05 s;
- all bones, 0.12 s with velocity caps;
- upper body only.

At best it scored 15.7 against 14.9 on seed 5, with hands off the shaft 1.2% against 0.3%. Upper body only was
far worse, because the legs then switched in one frame. It is OFF (`Rink3dRenderer.inertia`, `?inertia=1`).

The pops it was meant to fix were not cross-fade pops. Frame-by-frame traces found three causes, all fixed:
- **The low hand jumped 15-20 cm on alternate frames in every pass.** This was the main one. In `rideGrips`
  (athlete.ts), when the clip's low-hand spot is out of reach, the hand slides along the shaft to a point the arm
  reaches. Of the two such points, it took the smaller slide each frame, and that flipped between them. Now it
  keeps the point nearer the last frame's, and the slide follows on a 0.04 s spring (`LOW_SLIDE_HL`).
  `+pass` went from 13.9 to 5.1 cm.
- **The top hand's give stopped dead at a hard clamp** (a 7 cm jolt). It is now a soft knee (`softSat`).
- **A clip started part-way in skipped its own fade-in.** The fade ran on the clip's time, so `faceoff_draw`
  started at its contact frame went in at full weight in one frame. The fade-in now runs on the clip's age
  (animLayer `age`).

Clip keys are also sampled Catmull-Rom instead of linear (`CUBIC_SAMPLING`). This is a small gain; it was not
the pass's cause.

**Step 2, contact IK.** `footLock.ts`: a skate on the ice is planted at its spot while the body is under
1.5-4 ft/s. The leg is solved onto the plant with the two-bone solve the net-front brace uses, and the plant is
released when the clip lifts the skate or it wanders 0.45 ft. Still-skate slide went from 49 / 66% to
20 / 28%. Net-front "braced" went from 18% to 22-25%.

**Step 3, procedural skating.**
- **Level hips.** The owner stride keys the hips 13 cm up and down with a V at each push. The hips' height now
  follows the clip's on a critically damped spring (half-life 0.07 s), and the legs are re-solved onto the
  clip's skates, so the knees take it up. Head roughness in steady skating went from 10-13% to 0%, and the score
  from 14 to 9-10.
- **Bank.** Rink-lab (`K:\rink-lab\REPORT.md`): bank = atan(v x yaw rate / 32.2), capped at 45 deg (`pose.ts
  ROLL`). The old rule capped at 23 deg. A net-front tie and the puck carrier keep the old small lean: the
  physics bank put a forearm through the other man (netfront 2.6% to 3.5%), and the carrier's low forearm through
  his chest (carry 18% to 29%). Stride length and cadence are unchanged (the lab says keep).
- **Test bound changed on the coordinator's instruction:** `graphics.test.ts` "banks into turns" asserted
  |roll| <= 0.4 rad. It now asserts <= ROLL.max (45 deg, under the measured 47) and checks the
  atan(v x yaw rate / g) value.

**Step 4, ragdoll blend-back:** not changed. `hitPhysics` already blends out over `BLEND_OUT_S`, and the meter
shows 3-9 `ragdoll off` switches a game at about 10 cm mean. The contact IK and the hip spring stand aside
while the ragdoll is on.

**Step 5, clip fixes:** done 2026-12-23. `shot_slap` is a keyed swing; `shot_onetimer_knee` keeps its clip (Max's pick) with its jumps
repaired; `shot_snap`, `shot_snap_b`, `shot_tip` and `poke` are smoothed as they load (`SOFT_CLIPS`, "3D leftovers" at the end).

**Guards at the final state** (seed 5; wall-clock clip-through is noisy, about ±0.3):
- clip-through against the baseline:
  - stick through thigh 4.83 to 4.67;
  - forearm through thigh 2.06 to 2.11;
  - forearm through torso 2.54 to 2.50;
  - stick through shin 1.28 to 1.11;
  - stick through torso 0.49 to 0.67: up, from the level hips, small;
- netfront:
  - engaged 57%;
  - braced 17.9% to 22.5%;
  - forearm through the other man 2.6% (equal);
  - trunk in trunk 0;
- officials: unchanged.

**Thresholds lowered.** Steady p99.9 is now head 22, hand 118, elbow 107, knee 172 m/s². The thresholds are now
hand 130, head 25, elbow 120, knee 190 (foot 250 and blade 180 kept). Scores under the new thresholds start a new
series: the final state reads **35.6 / 32.5** (seed 5 / 7). That is the number to drive down next. Most of it is
now the pass (`+pass` / `in pass`: 650-2100 spikes a minute of passing, head and hands) and the grip into carry,
which the old thresholds hid under the stride's bob.

**Left, ranked by the meter:**
- `grip receive>carry` / `relaxed>carry`: 7-9 cm mean, up to 48 cm, the stick turning onto a picked-up puck.
- The blade's own spikes: the biggest extras, up to 5000 m/s² while carrying, the stick swung onto the puck.
- `+skate_start` peaks of 39 cm.
- `tie on`: 22 cm, 8 a game.
- Foot roughness in steady skating: 32-43% of frames over 25 m/s², from the stride clip's own feet.

### Shots: rubber band, skates off the ice, missing swings; net-front glitching (2026-12-14)

The owner: "still seeing them rubber band when they shoot ... their skates are rising off the ground"; "sometimes I
still can't see a shot animation"; "players in front of the net just start glitching / rubber banding".

Probes:
- `shot-momentum.mjs` (new). For every shot of a game, from 1.0 s before the release to 1.2 s after, it reads:
  - the drawn body's stretch off the sim;
  - the frame-to-frame speed yank;
  - the speed dip, both drawn and the sim's own;
  - the lowest skate and the hips;
  - whether a shot clip is visible (weight 0.5 or more within 0.4 s).
- `moment-strip.mjs` (new): broadcast-camera strips of given moments, or `--ties=N`.
- `netfront-probe.mjs` gained a `snap` line: drawn root acceleration, the sim's own, and drawn-off-sim.

**Causes and fixes:**
- **The rubber band was the release lead (VT30).** Through the release the body was SET up to 3.5 ft onto the
  puck ("touch"), led up to 1 ft on a 0.035 s spring, then let go. Now the lead is at most 0.4 ft on the normal
  spring, and the touch at most 0.5 ft (`Rink3dRenderer.leadMaxFt / leadTouchFt / leadQuick`; harness
  `?rlead=old` for the old behaviour, `?rlead=0` for none).
  - With no lead at all, 10 of 60 releases had the puck over 2 ft from the blade (one-timers). With the old
    lead, 2. With this compromise, 6.
- **The speed dip through a shot is the engine's.** The sim itself slows the shooter (p50 9-10 ft/s, the same as
  the drawn dip). Reported to the coordinator; nothing changed in the engine.
- **Skates in and off the ice.**
  - The 45 deg physics bank (pose.ts ROLL) rolls the body about the root and put the inside skate up to 0.7 ft
    under the ice. footLock now puts a skate under the ice back on it (the leg re-solved).
  - Under a stick action (shot, pass, deke, poke, stickhandle), an upper-body clip's pelvis turn lifts both
    skates. footLock GROUND lets the body down onto the lower skate on a spring.
- **Missing swings.** `blockedShot` drew no swing: 16-17 of 60 attempts a game, a quarter. The choreographer now
  plays a shot for the shooter 0.1 s before the block.
- **Net-front glitching was not the root.** The drawn root's acceleration p99 is 33-43 ft/s² against the sim's
  own 117-121 (the engine's tie-ups jump over 80 ft/s² in 1.5-1.8% of frames; the drawn spring absorbs them), and
  it is the same with `?netfront=0`. The glitch was in the pose:
  - **A push-off `skate_start` firing inside tie-ups.** 18% of tie frames on seed 5, 2% on seed 7. There are no
    locomotion events in a tie now.
  - **The defender's glove switching on single frames** between the man's back and the stick (`tie on` pops
    26-28 cm). It is now eased (`NF_REACH_TAU_S`).

| seed 5 / 7 | before | after |
|---|---|---|
| shots with a visible clip | 73 / 72% | **100 / 100%** |
| stretch off the sim through a shot, p50 (ft) | 0.96 / 0.96 | **0.35 / 0.35** |
| yank, p90 (ft/s a frame) | 15.9 / 14.7 | **4.1 / 3.3** |
| skate_start inside tie-ups (share of tie frames) | 18 / 2% | **0 / 0%** |
| `tie on` peak acceleration (m/s²) | 2014 / 2419 | 1336 / 995 |

Lowest skate through a shot is p50 0.13 ft against 0.17 before. Most of what is left is the stride's own
recovery, where both skates are briefly up.

## Scrums stay together, checks read (2026-12-14)

- **Scrums** (`src/engine/agent/scrum.ts`, `AFTER_WHISTLE.hold`; harness `?scrumhold=0` = before): the engine only marked the men `tieUp`
  and sent them to the next dot from the whistle. Now the nearest opponents pair off (two pairs at most, an odd man piles in on a lone
  pair) 3 ft apart beside the net, drift and turn slowly, and no change takes them off until it breaks up. Nearest opponent from 0.75 s in,
  p50 10.7 -> 3.1 ft (p90 25.5 -> 3.6), skated p50 16.3 -> 4.1 ft (24 games, `scrum.measure.test.ts`). The closing takes the first half second.
- **Checks**: `docs/PHYSICS-HITS.md` "Reading from the broadcast camera" (`hitBody.ts`, `HitEvent.push`, `?hits=old`, `hit-meter.mjs`).

## Faceoffs: square, clear of each other, and dropped (2026-12-15)

Owner: "fix faceoffs, the players clip into each other and don't align / square up properly". Before, over 36 draws on
seeds 3, 5 and 11: the centres stood 1.4 ft off the dot (heads 0.7 ft apart), a body part of one man was inside another's
in 83% of set frames, chests were turned 44 deg off, and the puck fell from mid-air 3 ft from the linesman's hand.

- **Engine** (`src/engine/agent/faceoff.ts`): where everybody lines up and which way he faces, against the painted marks. Centres 3.1 ft
  back (toes on the front of the L), wingers 3.6 ft back on their own side of the hash marks and facing up ice (they all
  faced the dot), and on a kill a defenceman takes the open hash. The drop waits until every man is on his spot (centres
  1.2 ft, others 2) AND square (within 14 deg); the hold is 1.1-1.7 s (was 0.6-1.2, clock stopped). After the drop the two
  centres are locked up for 0.35 s (clean) or 0.55 s (tie-up): they used to skate through each other at once. Who wins, and
  where the puck goes, is drawn exactly as before.
- **Stance** (`src/render3d/faceoffPose.ts`, wired in rink3dRenderer `faceoffStance` / `faceoffPart` / `faceoffBlade` /
  `faceoffCrouch`): `faceoff_crouch` and `faceoff_wing` play `bodyOnly` (an ActionLayer option: trunk and legs, the stick stays in the
  hold_two palms). Code sets the trunk, flat skates, the blade's spot and a top hand back by the hip (`GripInput.seat`, `lowDown`).
  `foTrim` learns the blade's miss while he is set, because the ride gives way to arm reach. `faceoff_draw` and
  `faceoff_tieup` are no longer played: the clash, the winner's pull and the lock are `centreBlade`.
- **Off the draw** `faceoffRoom` draws any two men under 3.5 ft apart (the two centres 4.6 ft while they are bent) clear of each other,
  by 1.4 ft each at most, gone 2 s after the drop.
- **Linesman**: 3.2 ft off the dot, bends (`linesmanBend`), the puck is in his hand until he lets go (`dropHand`), then he backs off on the
  side the puck did not go. His helmet camera looks down at the dot while he is bent.

| 36 draws, seeds 3 / 5 / 11 | before | after |
|---|---|---|
| set: frames with a body in a body / a stick in a body | 1809 / 1125 of 2175 | **0 / 0 of 3270** |
| 1.2 s after the drop: the same | 847 / 921 of 2591 | **50 / 68 of 2592** |
| centres: heads / chests / skates apart (ft) | 0.7 / 2.3 / 2.0 | 3.1 / 5.2 / 5.5 |
| centres off square: body p50 (worst) / chest p50 (deg) | 3 (118) / 44 | 0 (0) / 14 |
| toes past the front of the L-mark (ft) | 1.7 over | 0.1 behind |
| off the dot's line, worst (ft) | 2.0 | 0.0 |
| wingers off facing up ice (deg) | 80 | 24 |
| blade off the ice, wingers (ft) | 0.31 | 0.02 |
| set to drop p50 (s) | 1.0 | 1.5 |
| whistle to drop p50 / p90 (s, 4 games) | 12.4 / 19.2 | 13.3 / 21.7 |

Calibration, the same 96 games (per team-game, before -> after): goals 3.18 -> 3.18, shots 32.6 -> 33.4, save% .906 -> .909, faceoffs
26.6 -> 27.1, PP% 18.1 -> 15.9 (about one standard error of the difference on ~700 power plays; the defenceman on the hash on a kill may be part of it).

Tools: `faceoff-probe.mjs` (the numbers above, and `--sheet=dir`: close, low, hash marks, overhead, linesman's eyes, broadcast) and
`faceoff-clip.mjs` (a silent clip on a fixed clock). Left: a centre is never waved out; what still overlaps is forearms as
the two centres come off the dot; a `skate_start` head pop of 0.3-0.5 ft a second after the drop was there before.

## Goal celebrations re-authored from footage (2026-12-15, checkpoint: one knee, glide pump)

Owner: "the goal celebrations are still bad, the arms are mangled". Two causes, neither in the old clips' keys:
- `animLayer.ts gripWeights`: a clip with its own hands over the base hold left the hold's grip at full weight, so `lockGrips`
  hauled both hands back onto the stick, through his chest. Every hands-'clip' clip had it (falls and get-ups too). Fixed there.
- Blender eased each joint from key pose to key pose, and the one-handed stick on its own. `scripts/blender/celly.py` instead keys
  plain numbers (hips, skates, fists, trunk, where he looks) on their own curves and solves the body on EVERY frame; the stick
  follows the glove. Read the module header before adding a clip; `reauthor.py` re-bakes named clips in 10 s with pictures.

Renderer: `goalGlide.ts` plans one path from his drawn speed (curls to open ice, digs in if the corner is too close) and the
lens rides in front of him on his stick side; `cellySeam` carries him in and out with the stick in his top hand's frame. His clip is
exempt from the foot lock, `groundStick` and `keepGrip`. The other side gives him the ice (`GoalGather.step` foes).
12 goals, seeds 3 and 5, 60 Hz: worst single-frame jump 0.12 ft hips/head/hands, 0.07 skates, 0.15 stick; elbows 58-161 deg;
knee slip under 0.4 ft/s. Still to do: arms_wide, stick_up_turn, glass_jump, calm, a second one_knee, the team-mates (still bent
over in a carry), choice by moment, a favourite that varies, and removing the old `goalFinish.ts` bends.
Rebuild: `npm run import:owner-assets` (adds the two clips, changes no other).

### Celebrations, delivery A: a punch, not a wave (2026-12-15)

The peak is an uppercut: elbow 90-110 deg, forearm upright beside the helmet, back of the glove outward (`Lt` about +1.5 turns the
palm to him; negative turns it to the camera and reads as a wave), torn down past the hip, then one short low pull. The chest runs
two frames behind the lower back. `GripInput.ownTorso`: `settleTorso` never let any trunk lean behind the vertical, which is why the
peak was a post; the scorer's clips are let off it, nothing else is. The stick arm's turn is evened out over a few frames.
The hands fix was checked by eye on every clip it reaches (falls, get-ups, stumbles, boards, fights, hug, salute) and on real falls,
fights and saves: free hands now brace on the ice or guard instead of crossing to the stick; nothing got worse, nothing gated.

### GEM-X skating set (2026-12-15, opt-in)

The harness loads the scratch owner skater with `?mc=1&model=owner`. With the switch off it uses the regular import.
Run Blender 5.1 in background on `build/owner-assets/skater.blend` with `--python scripts/blender/reauthor.py --`
and the following arguments (the private capture folders are siblings, each with its own marks.json).

```
--gem K:/codex-lab/mocap2 --only mc_stride,mc_stride_loop,mc_shot,mc_glide,mc_xover,mc_xstop,mc_back,mc_turnA,mc_turnB,mc_xover_loop,mc_xstop_loop,mc_xover_mirror,mc_xstop_mirror,mc_back_loop
```

The left-shot rig holds the knob in R. The backward coach shoots the other way, so mirror the rig for the
side-by-side. Circle direction is relative to shooting side until the rig's final mirror. Each mirrored circle
has its own R-arm solve. The recorded loop bounds are stride 4–81, coast 45–62, xover 14–64, xstop 48–93 and
back 10–76. The last key repeats the first. After a rebake remake the table in captureJoins.ts (it is worked out from the takes).
Tracking the horizontal hip line removes the turn heading from the capture. The renderer supplies
the heading. The bank adjustment uses the difference between the estimated recorded bank and atan(v * yawRate / g).
The capture clock yields to action clips. Stop and tight turn enter near the cut because there is no advance cue.
The full entry is in the solo take. The engine could supply advance stop timing if the whole entry is needed in play.

See K:/codex-lab/report-mocap2.md for the measured tradeoffs and proof. Keep experimental. In particular check
the coach's stacked gloves, the bottom glove during handoffs and skating speed coverage before widening use.

### The captured set flows in play (2026-12-15, still opt-in, `?mc=1`)

The takes are untouched; the choosing and the joins were the jank. What each file does:

- `captureSkating.ts`: the rules. Stride and glide are ONE take: the coach glides on two skates twice a cycle, so a glide is
  that take lingering there (no join), and a hard push runs the glides faster than the pushes. `mc_glide` and the two
  `mc_xstop_*` loops are no longer picked. A take is held 0.45 s and hands over where the skates are in the same place.
- `captureJoins.ts`: that table (frame of A -> frame of B, gap). Made offline by running the takes on the rig and comparing
  ankles and their speeds, with a penalty while a skate is high. Fixed numbers, no search in play.
- `captureAhead.ts`: his next second, from the stream: speed, turn, push, a stop or a reversal and how soon.
- `captureBlend.ts`: the hand-off. A fifth-order offset (0.48 s; 0.3 s to and from shots, passes, hits). **Arms are carried by
  where the gloves are, not joint by joint**: easing the joints threw both gloves up past the helmet, the largest pop of all.
- `capturePose.ts`: the curve's lean and a deeper or taller stance with the skates kept where the capture has them (legs
  re-solved), and `cleanTake`, a low pass over the keys (the bake set the hips off the lowest blade: a step at each landing).
- `athlete.ts` `guideCapture` / `closeCaptureGrip`: with the puck, the coach's own hold, top glove by the hip; crossovers and stops
  bring the trailed stick round in front. After the hand-off the shaft is put back under the top palm, so that grip cannot open.

60 s of play (six stretches of seed 3, every skater), pops = over 10 cm second difference at 30 Hz:

| | off | on, before | on, now |
|---|---|---|---|
| pops a skater-minute | 27.7 | 38.5 | 6.3 |
| moving over 4 ft/s: stride / glide / cross / back / stop and tight / ordinary pose (%) | all ordinary | 9 / 60 / 5 / 0 / 10 / 16 | 39 / 27 / 12 / 13 / 8 / 1 |
| slide (skate on the ice / body) | 0.956 | 1.047 | 1.036 |

Left: a long hard brake is still mostly a held crouch (one stop take, entered about a second before he stops); the coach's
backward stride is shallow at speed; a carried puck is drawn 1.6 ft (p50) off the sim's, out on the longer stick;
shots, passes, hits and net-front ties still use the ordinary pose; tight turns exist one way only; no stride from a standstill.

## 2026-12-21 | celly5
The broadcast scorer now has eight reactions. GoalGather chooses the reaction from the score context and scorer ID.
The knee uses the existing rig clip. scorerGesture.ts layers the other seven on the moving skater. The top palm and
skate correction run after cellySeam. Keep the bench cameras disabled. The group now turns inward with staggered
arrivals, reaches and departures. Reach targets can still fall short. The stream has no career-first marker.
See K:/codex-lab/report-celly5.md for the owner proof, measurements and scope of the collision checks.

## 2026-12-21 | celly6: gloves land

Order inside `goalGestures`, and it matters: scorer gesture, `cellySeam`, grip, edges, `standScorer`; then per teammate
`standTall` and `greetPlace` (where his body wants to be); `goalRoom` (spacing, then an acceleration-limited follower
kept in `GoalGather.arrivals`); `greet` (arms, solved from where he is really drawn); `clearShafts` (yaws a stick out of
a body). Solving arms before the follower puts the gloves back in the air. A paused frame uses `holdRoom`.
The scorer shot now holds to 5.36 s so the hug is seen; no bench cut was added. `previousReaction` stops the same scorer
repeating a reaction on consecutive goals.
Open: a second-row man who starts far away can arrive too late to touch (he keeps his glove down); knob ends still brush
bodies in a few frames; after 5.36 s the broadcast camera sits on the net with the huddle out of frame.
Meters and reel: K:/codex-lab/celly6/.

## 2026-12-21 | celly7: the leftovers

Meter: `scripts/dev/render3d-harness/celly-meter.mjs` (owner models, Arena Lights, broadcast camera, 60 Hz fixed clock,
eight runs over seeds 3 and 5, one forced reaction each; `--ending=huddle` for like-for-like). Before -> after:

| | before | after |
|---|---|---|
| group (scorer + the men who came in) fully in the wide picture, 5.36-9 s | 11% of frames, 0/8 goals | 100%, 8/8 |
| slotted team-mates within 3.6 ft of the scorer by 3.6 s / by 4.6 s / ever (huddle, 32 men) | 17 / 27 / 28 | 23 / 27 / 31 |
| frames a team-mate is drawn over the 40 ft/s skate rule; top drawn speed | 346; 1,409 ft/s (a 47 ft jump at 6.6 s) | 6; 48 ft/s |
| shaft or blade through a team-mate's body, frame-pairs 1.1-7.4 s (huddle) | 432 | 288 |
| endings | 8/8 the same huddle | huddle 56%, pair 24%, bench 20% over all goals; by reaction in `endingFor` |

- Camera: `goalGroupInput` feeds the broadcast camera the group (heads and skates as `keep` points, their middle as
  focus and puck) from `GOAL_SEQ.bench` until the faceoff is set. `goalSeq.group` is filled while the gather runs.
- Far men: `GoalGather.run` skates a man who started over 30 ft away along his own line from the speed he had
  (`JOIN`: 20 ft/s^2, 29 cruise, 33 top), setting off at ~0.35 s instead of on his turn. Near men keep the clock lerp.
  The hand-back is 2.3 s (was 1.47) and the gather lives to `GATHER_END` (8.2 s) so the followers in `goalRoom` let go
  at a skater's pace (the 6.6 s jump was the follower state being dropped). `goalRoom`'s follower is capped at 38 ft/s.
- Sticks: `clearShafts` tests the full body (trunk, helmet, arms, thighs, shins, blade), keeps a 0.6 ft margin before
  moving and 0.8 ft before coming back, picks the clear hold nearest to the current one, and can lift the stick
  blade-up over the group (`raise`) when no turn clears it. The scorer's own stick joins once his reaction is over (3.92 s).
- Endings: `endingFor(scorer, reaction, energy)` (seeded, a getter so a forced reaction re-reads it). 'pair': only slots
  +-1 join; the rest pull up ~10.5 ft off (`outer`). 'bench': nobody joins, the rest stand ~13 ft off and the scorer is
  handed back from 3.7 s so he goes to the bench for the glove taps (wide shot, no bench close-up). OT winners and hat
  tricks always get the huddle.
Open: about two-thirds of the remaining stick hits come while a stick is mid-move (onset is sudden as two men close);
a fully lifted stick can still touch a hugging man's helmet; a lifted stick at the near side of the close-up reads as a
long diagonal across the frame; team-mates catching the stream after the huddle still run at the 40 ft/s cap for a
second (the stream sends the line to the bench at 3.6 s).

## 2026-12-21 | Skates: the ankle in the boot, no flip-flop

Owner: skates "bend weird ways" and "jitter one way then the opposite way". Three causes, three fixes:

1. **A clobbered temporary (footLock.ts `skateContact`).** It borrowed the module's `_pq`, which `step()` had just
   filled with the boot's target. With 0 < skatingLoad < 1 (every glide blend), the boot was slerped toward the
   leftover instead: up to ~80 deg off the skater's heading, and the error swung frame to frame. It has its own
   temporary now (`_cq`).
2. **The 90-degree fold in `skateHeading` (rink3dRenderer.ts).** A man drifting sideways travels near 90 deg off his
   blades. The heel-first fold sent the skate to +49 deg one frame and -49 deg the next, again and again. The skate now
   keeps the way it was running until the travel is `SKATE_FOLD_HOLD` (0.35 rad) past square to the blade.
3. **`FootLock.align` (new, the last word on the legs, after `skateHeading`, via `skatesDown`).**
   - Each knee turns rigidly about its hip-ankle line, so the skate's spot and the knee's bend are exact. It turns to
     where the shin rises out of the boot's top, with the knee over the toes (`kneeSwing` at most 0.8 rad).
   - What the knee can't take, the boot takes by rolling onto its edge, past `foldDeg` (9 deg) only. The boot's
     whole roll rides a 0.03 s spring.
   - `skateHeading`'s turn reaches the knee eased (`kneeTurnHalflife` 0.06 s). A flick of the toe turns the boot
     under a steady knee and is not counted in the roll, so neither the knee nor the boot rocks with it.
   - The weight is full from a third of the skating load, on a spring (`weightHalflife`), reset to 0 while the legs
     are free (a fall or a fight).

Measured: owner model, 60 Hz fixed clock.
- Ankle probe: 20 s from t=0.3. It is in `.cache/ankle-probe.mjs`; `ankle-probe2` adds yaw and shin steps.
- Jank meter and clip-through: 3 x 30 s.

| seed | fold p50 / p90 / p99 / max (deg) | roll steps >3 deg / flips | jank score | knee /min | skid >3 ft/s | still slide |
|---|---|---|---|---|---|---|
| 3 before | 17.6 / 47.0 / 66.4 / 89 | 798 / 27 | 16.95 | 4.97 | 13.42% | 7.91% |
| 3 after | 2.8 / 10.5 / 38.0 / 64 | 188 / 7 | 16.75 | 5.56 | 13.68% | 7.93% |
| 5 before | 10.5 / 38.4 / 61.4 / 82 | 297 / 10 | 13.11 | 2.32 | 13.79% | 9.89% |
| 5 after | 2.5 / 8.3 / 23.5 / 66 | 123 / 6 | 13.05 | 2.05 | 13.39% | 9.93% |
| 7 before | 17.5 / 45.1 / 66.2 / 82 | 493 / 20 | 10.49 | 1.72 | 13.02% | 10.99% |
| 7 after | 2.7 / 9.7 / 30.4 / 69 | 149 / 6 | 10.49 | 2.97 | 13.49% | 10.95% |

- Skate yaw flips (a turn of more than 3 deg reversed the next frame), seed 3: 103 -> 33.
- Clip-through: totals within +-0.05% of skater-frames.

**Open: the fold's tail (max 64-69 deg) is skateHeading's own flick.**
- The skate snaps up to ~40 deg in a frame toward the ankle's travel (`SKATE_TURN_TAU_S` 0.016, nearly instant),
  where the procedural ankle path bends at a plant or a push. The knee now stays steady under it, so the boot
  twists alone for a frame or two.
- `SKATE_TURN_RATE` caps that turn. It is `Infinity` by default because it costs skid:

  | `SKATE_TURN_RATE` (rad/s) | skid >3 ft/s, seed 3 | fold max |
  |---|---|---|
  | Infinity | 13.7% | 64 deg |
  | 20 | 14.1% | 34 deg |
  | 12 | 14.7% | 31-33 deg |
  | 6 | 16.8% | (not measured) |

  The 12 rad/s row is with the knee following the turn faster.
- The real fix is upstream: an ankle path in `footLock.step` that doesn't bend in one frame.

Tried and dropped:
- Easing the knee in the skater's frame (it lagged the turn and the boot rocked to meet it).
- The knee following the skate's turn exactly (knee spikes up 5-20 a minute).
- Easing the ankle velocity in `skateHeading` (no gain once the fold flip was fixed).
- A spring on `skateHeading`'s turn (skid 15.3%).

## Skater habits, round 1 (2026-12-22)

`src/render3d/skaterHabits.ts` decides how tall a man stands, whether the stick is loose (blade up, one hand), where he
looks and when he pushes; `Rink3dRenderer.habitFor` feeds it the sim's facts. On by default (`skaterHabits`; harness
`?habits=0` = the old look). It replaces the constants that flattened every pose, it is not a layer on top:

- trunk lean: `settleTorso` 0.79 rad; hip height: `footLock.ts` 2.61 ft; blade on the ice: `rideGrips` seat and heel;
  glide feet: `footLock.ts` side by side; standing still: `load` in `updatePose`.
- `fitHeldStick` rebuilds the shaft from both palms. A hand that let go counts again only when its palm is back on the
  shaft (`letGo`), or the blade snaps several feet.
- The surge on each push is drawn only (`strideSurge`, 0.11 ft either side of the sim's spot, nothing on the puck).
- Not for goalies, officials, faceoffs, tie-ups, celebrations or a braced man.

Counting tools: `study-cap.mjs` logs each man's habit values (`ho`), blade height and free hand (`loose`). Targets from
138 real men in live play: tall / medium / low 24 / 47 / 29%, one hand 39%, blade up 29%, gliding 55%, head turned 30%.

Clean-up (same day). Jank meter, seeds 3 / 5 / 7: 9.0 / 9.9 / 13.0 (old look 9.9 / 10.2 / 13.3, round 1 26 / 28 / 26); top or
low forearm in the trunk 0.11% of frames (0.22%, 0.92%). A jump was called a pop when its peak acceleration was over three
times the median of the frames either side (the force lasts a frame or two), honest motion otherwise. Nearly all of
round 1's extra was pops, and each had a cause worth remembering:

- An exponential ease started on a step changes speed in one frame, and a spring pushes hardest in its first. Use
  `followStep` with its `most` cap for anything a whole body follows.
- `footLock.ts` had a 0.6 ft safety stop on the hips' height against the clip's crouch; a man standing tall sat on it.
- The stride clips swing the hips a third of a foot round a sharp corner; the hips' sway now follows on a spring
  (`swayHalflife`) as their height already did.
- A check, the boards or a fall takes his body, so the carriage lets go for them (`HABIT_CLIP`).
- `liveBlend.ts` restarts its transition on every action, which stopped a free arm dead in mid-swing (`loose`).
- Arms and trunk: how far the free arm hangs out (`freeLowArm`) and how far the top elbow swings (`followArm`, `elbowOut`)
  are solved against the trunk oval in the chest's own frame.

## Skater habits, round 2, and stickhandling (2026-12-22)

Max on round 1: "the one arm sticking out looks akward. just make them more relaxed but two hands on the stick". Both hands
stay on; one comes off only in a full sprint (`HABITS.sprintFt`, `sprintDrive`), so the footage's 39% one-hand share is no
longer the target. The free arm may swing only `FREE_ARM_OUT` past its rest. An open man whose side has the puck, and anyone
in the puck's end, is not relaxed (`inPlay`, `open`).

Stickhandling (`stickhandle.ts`, `Rink3dRenderer.handleFor`, the handle step in `rideGrips`): the puck slides forehand to
backhand, the blade pushes from behind it and hops over it to change sides. What to remember:

- The hold is solved and smoothed first and is far too slow for a 1 Hz sweep (a fifth of it survived), so the stick is
  swung about the top hand at the END, like a deke. The smoothing must keep its own wrist (`plainWrist`); fed the raised
  one it ran away to over his head within a second.
- The shaft's length and the hand's height set how far out the blade lies; only the puck's place across him is steered.
- `groundStick` presses any raised blade onto the ice: it is told the hop (`handle.lift`).
- `handle-probe.mjs` measures the sweep. Sweep p50 2.2 ft (was a 0.25 ft rock), blade to puck p50 0.19 ft (was 0.57).

Same machine, same day, before / after: jank seed 3 11.4 / 11.0, seed 5 11.8 / 11.5; hands off the shaft 21-23% / 2.4%.
(The meter reads higher than the 9.0 / 9.9 noted above on a busy PC: always measure the old version beside the new.)

## Match look, 2026-12-22

A graphics pass on the picture itself (no animation). Judge it with `?style=arenaLights` on the Director camera.

- **Ice** (`iceLook.ts`, `iceCanvas.ts`): near-neutral white, washed-out paint, skate cuts and snow that build up over the
  period (`wear`), and the boards' soft reflection at the wall. The reflection is worked out in the ice shader from the
  dasher picture; there is no mirror pass and no players in it. `iceSurface.boards: 0` in `artStyle.ts` turns it off.
- **Kit close up** (`kitDetail.ts`): one shared array of eight small tiles (knit, sock rib, nylon, leather, plastic, skin,
  twill, tape) laid over the existing unwrap, with its own shine per part. The colour multiplier averages to 1, so club
  colours and skin tones do not move. Mipmaps fade it out at the wide camera. Lettering is painted at 80% alpha in the
  owner atlas; the shader reads that as raised twill, so keep that alpha if the number painting changes.
- **Dark kits**: a small fibre glow in `clothesMaterial` (`fuzz`), so black breezers and socks keep their shape.
- **Boards, glass, net, crowd** (`arena.ts`, `crowdImpostor.ts`): the near boards fade with real blending (the old dots
  crawled on pans), the blue, red and goal lines run up the boards, the far glass is clearer with two rows of fans behind
  it, the net is blended so it no longer vanishes at distance. Boards draw at order 1.9, the net and ice spray at 1.95:
  anything new and see-through that stands near the boards needs an order above that.

How `assets/kit-detail.webp` was made: `scripts/dev/build-kit-detail.py`. Knit, rib, nylon, leather, plastic and tape start
as pictures from Qwen-Image-2512 (Apache-2.0), run locally on our own prompts; skin and twill are drawn in the script.
No footage, no bought model or texture went in.

Tools: `look-stills.mjs` (stills at fixed times; `--perf=1` for frame time, `--model=blender` for the committed skater).
Left: rounder snow spray, softer bank shadows, stick shaft wear, scoreboard.

## Battles on the boards (2026-12-22)

`boardBattle.ts` finds, in every `battle` on the boards, the two opponents nearest each other on the wall (about 40 tie-ups a
game) and draws them as a `netTie` with `wall: true`: the pinned man hip to the boards, the other square on his back, uneven
shoves going through both, both blades after the puck along the wall. Harness `?boards=0` = off; `wall-probe.mjs` measures and films.

- The sim keeps the two men 2.9 ft apart: the weight comes over the skates (`WALL_POSE.overFt`), the roots do not move.
- `nearestBoards().dist` has NO SIGN: 2 ft through the boards reads as 2 ft clear. Use `boardsRoom()`.
- The boards must have the last word on a stick (`stickOffBoards`, after `groundStick`): solved inside, it was dragged back
  through by the pose smoothing. It turns on a spring; snapping it or a plain ease cost 1.2 jank points.
- Turning the man behind off his man's back put his elbow in the air and his stick between his legs. Leave him square.

Off / on, seed 5: jank 11.54 / 11.77; in tie-ups a blade through the boards 46% and 13% (man behind, pinned man) / 7% and 6%, glove or
forearm on the other man 21% / 57%. Left: a blade still slips through for a few frames; stick through own thigh 0.23% / 0.48% of all frames.

## Shoving in front of the net (2026-12-22)

`battleShove` / `shoveBody` (netFront.ts, wired by `braceInFront`): the defender drives, the forward is rocked, digs in and shoves back; weight over on each
other between shoves. Hips, trunk and knees only, the skates stay where the sim has them. `netfront-probe.mjs`, seed 3, before / after: chests 2.64 / 2.40 ft,
a glove or shaft on the other man 19.5% / 22.9%, forearm through the other man 5.6% / 7.5% of tie frames, skates planted 54% / 55%.
Closer than `driveGapFt` 2.35 the arms go through (2.1: contact 31% but 11%). A tie-up lasts 1.3 s in the sim; that is what limits how much shoving is seen.

## The body behind shots and passes (2026-12-22, queue 1d)

All 77 clips ranked with `clip-lint.mjs` (slap shots, the knee one-timer and the falls are the roughest) and seen as stills: the shot, pass and deke clips move
the arms and trunk only, over frozen legs. `strokeBody.ts` adds the rest from the event times (`strokes`, setEventStream; `preStick`): hips load over the back
skate, drive onto the front one through the release, the back skate lifts behind a hard one (`braceRig` kickL). Slap shots are left out (their clip is whole-body).
`?stroke=0` turns it off. Seed 5, off / on: jank 11.95 / 12.20, stick through torso 0.71% / 0.70%, forearm through torso 0.20% / 0.19%.
Filmed: wrist, snap, one-timer, one backhand. Next: celebrations (only `celly_knee` and `celly_pump` are whole-body), then skating and stickhandling clips.

## The body under the scorer's gestures (2026-12-22, queue 1d)

`scorerBody.ts`: raise, double, punch, wide, point and salute get hips, knees and a free skate of their own (the knee slide keeps its clip, the tap stays quiet).
The skate lock (footLock.ts) pulled a skating man's hips back to one height and rounded his feet, which ate most of this and part of the shots' load:
`rig.bodyLed` hands it the hips and `rig.liftLed` the one lifted skate; the other stays the lock's (handing over both let his stride show through and he hovered).
Seed 5 with shots and celebrations: jank 12.18, stick through torso 0.81% (0.71% before), forearm through torso 0.22% (0.20%). `?stroke=0` turns both off.
Open: a scorer coming out of a hockey stop (`skatingLoad` 0) has both skates 0.2-0.3 ft up for half a second, with or without this (seed 3, second goal).

## Hovering skates (2026-12-22, queue 1d)

New `float-meter.mjs`: how often a skater has both skates off the ice, by clip. Seed 5: 26.4% of `skate_start` frames (max 0.39 ft), next to nothing elsewhere.
`skate_start` and `hockey_stop` now let the body down onto the lower skate like the shots do (`SKATES_DOWN_CLIP`): 7.7%, all play 1.7% -> 0.6%, jank unchanged (12.18).

## Low into the first strides (2026-12-22, queue 1d)

`START_BODY` in strokeBody.ts: while `skate_start` plays he is lower and leaned forward, coming up between 16 and 26 ft/s. Its weight is sprung (`startLow`) and it
runs UNDER whatever body move comes next: as one more branch of the preStick chain it switched off at once when he shot or was bumped mid-start (jank 12.59).
Jank seed 5 12.18 -> 12.36, seed 3 11.78 (11.58 with `?stroke=0`). Next: stickhandling clips, then the slap shot, knee one-timer and falls.

## The body goes with the puck (2026-12-22, queue 1d)

`HANDLE_BODY` in stickhandle.ts: hips over the puck, chest turned to it, neck turned back so his eyes stay up ice. `stickhandle().across` (-1 backhand .. 1 forehand) drives it
through a sprung `puckSway`, before the stick is placed; the blade is steered last, so puck and blade are unchanged (p50 0.19 ft). Half this size could not be seen.
Jank seed 5 12.36 -> 12.38; stick through torso 0.62%, through thigh 0.24%. He handles it in about half of the time he has it. `?stroke=0` turns it off.

## Slap shot (2026-12-23, queue 1d); the one-knee one-timer is the old clip again

The slap shot is a whole keyed swing, not a clip: `swingPose.ts` (key table, pure) and `swingRig.ts` (puts it on the bones, both hands on the shaft). The contact pose is
fitted to where the sim's puck is, so the blade is on it. `?swing=0` = the old clip. Seed 5, 5 slap shots, old / new: biggest one-frame speed change 8-24 / 0.8-1.5 ft/s.
The keyed one-knee swing was cut the same day (Max: "i think the old one looks better with less windup"). `shot_onetimer_knee` plays with its own windup, timing and
body; only two things are repaired (`touchEased`, and the blade held on the ice at contact in `groundStick`; `?touch=0` = before). 11 of them on seeds 5 and 3: the biggest
one-frame jump 7.5-18.3 to 1.6-5.3 ft/s on 8; the last three (12-15) are 6.8-7.9 since `KNEE_NUDGE_FTPS`; blade off the ice at release up to 0.84 to at most 0.10 ft.

## Falls and getting up (2026-12-23, queue 1d)

The ragdoll still throws him by the hit. New: he keeps the stick in his top glove (`HitImpact.hold`, jointed), braces with his arms, and gets up by keys (`getupPose.ts`,
`keyDown`): from his front over hands and knees, from his back by sitting up and rolling onto a knee, then one skate, stick down, up. `RISE_CAP` stops a spin or hop where
the fall left him twisted. While down his skating lean is taken out (`flatOf`): a tilted root stood the stick up like a flagpole. `?getup=0` = before.
A tripping call puts the man down in the ENGINE too (`TRIP_FALL`, constraints.ts; `PenaltyEvent.fell` tells the view when and where; `?tripfall=0` = before).
Seed 5, 18 falls, mean old / new: forearm through torso 23.1 / 11.9%, through thigh 19.6 / 10.8%, stick through torso 3.7 / 2.0%, through thigh 6.6 / 3.7%; a glove on the
stick 32 / 95% of the time, stick across the head 0.5 / 1.7%; skate sliding sideways p90 6.1 / 4.5 ft/s; biggest one-frame speed change 30 / 6.4 ft/s (that one is the hit).
The faults listed here at first (knee in the ice, stick through him, hitter standing in him) are fixed: see "3D leftovers" below.
Tool: `action-lab.mjs` + `action-tile.py`.

## 3D leftovers (2026-12-23, queue 1d, 1f, 1g, 6)

Every piece has a harness switch that gives the picture before it: `?down=0` falls, `?touch=0` release jumps, `?soft=0` clips, `?spray=0` snow, `?soft3=0` shadows, `?wear=0` stick.

- **Falls** (`downClear.ts`, `standClear` in the renderer). Seed 5, 18 falls, and seed 3, 11 falls: frames with a knee or skate in the ice 17 and 10 (up to 0.52 ft) to 0 and 0;
  stick through torso 1.23 to 0.66%, thigh 2.53 to 1.54%, shin 2.57 to 0.84%, head 0.31 to 0.31% (all of it as he skates off, not while down); another man standing in him, seed 3,
  2.76 to 1.58% of the time, but one single moment is still deep (a carrier joining a wall tie). Propped at the boards: up about half a second sooner.
- **Clips.** Worst hand acceleration in the clip, m/s2: snap_b 427 to 144, snap 376 to 116, tip 293 to 106, poke 204 to 58. In play the gain is smaller (snap 138 to 93, tip 102 to 84,
  poke 69 to 69: the runtime smoothing already hid it).
- **Slap shot skate slide: left alone.** In the bad ones the sim has him travelling 90-110 degrees off the way he faces at 15-20 ft/s; the ankles already turn all they may.
- **Snow** (`iceSpray.ts`): flakes from the skate's own edge, thrown to the outside of the turn or ahead of the stop, amount from speed and how hard he pulls. 100 s of seed 5: 19 hard
  stops, 41 sharp turns, no flakes at all in 56% of frames. `edge-scan.mjs` lists the stops and turns in a game.
- **Shadows on the ice** (`softShadow.ts`): replaces three's shadow lookup for the ice only. Tight and dark within about a foot of the ice, wide and faint above it. Bodies still
  shade each other the normal way.
- **Stick** (`stickWear.ts`): one painted picture per shaft colour, wrapped round the four sides. Averages to the plain colour at the game camera.
- **Scoreboard**: it already had the real score, period and clock (and holds them through a replay). It was a lamp and it strobed "GOAL!" with the home crest for a visitors' goal too.
  Now under the bloom threshold, no strobe, and a visitors' goal only changes the score. The wide camera never sees it; the `jumbotron` shot does.
- **Quality** (`qualityLadder.ts`, `Rink3dRenderer.setQuality`): one table says what goes at each step. The automatic drop used to shrink only directional lights' shadow maps, so the 4096
  bank shadows stayed on the slowest machines; they shrink now. The near crowd is not in the table: it is the same single draw as the rest. The player's own choice
  is Settings, Match graphics, "3D quality" (`QUALITY_MODE_STEP`): Auto = the automatic drop (default), High never drops, Medium holds step 1, Low step 3. `?quality=1..3` shows a step. Time things with `perf-ab.mjs`: all versions open at once and taking turns, because separate runs differ
  by 3 ms on this PC from other load alone. 1920x1080 at pixel ratio 2, frame ms (GPU wait), before these pieces / now / step 1 / 2 / 3: Arena Lights 11.5 (2.9) / 11.8 (3.0) / 10.0 (2.0) /
  9.8 (1.9) / 9.6 (1.7); TV Broadcast 15.6 (5.1) / 15.8 (5.4) / 11.3 (1.5) / 9.8 (1.8) / 10.7 (1.8). What is left at the bottom is 8-9 ms of CPU: posing the men and the draw calls.
- **Guards**, before / now: jank seed 5 17.84 / 17.99, seed 3 13.73 / 13.73 (both far above the 12.38 and 11.78 noted higher up, with these pieces off as well: the simulated
  games had changed, not the 3D: see "Stutter" below). Clip-through, 60 s of seed 5, share of all skater-frames, wall clock so the two runs do not see the same
  frames: stick through thigh 0.97 / 1.06% (nearly all of it the faceoff crouch, about 70% of it both times), shin 0.08 / 0.06, torso 0.01 / 0.06 (one fall), forearm through
  torso 0.17 / 0.06.

## Stutter (2026-12-23)

**Why the jank score rose.** Not the 3D code. The old 3D view (40223003, old skater file) reproduces its noted 12.38 on its own games (12.56) and gives 17.89 on today's games; today's
view gives 17.99. `jank-meter.mjs` looks at fixed clock windows, so when the sim changes, other moments fall into them. Never compare its score across a sim change: export both
versions (`git archive`) and measure them on the same sim.

Causes found by tracing one man's head frame by frame, and what was done (`?gentle=0` = before, except the glove taps):

- **Stops, starts, men coming on:** `LiveBlend`'s settling filter cut in at the change and stopped the trunk dead for one frame. The filter is unchanged; the speed it takes away is
  carried on top and let go (`carryOver.ts`). Replacing the filter by the carry-over alone was much worse (15.7 to 25.5): the clips need the filter.
- **Faceoffs:** men dropped into the set in 0.3 s with seconds to spare (now up to 0.85 s when there is time, `FACEOFF_POSE.easyS`; always down by the drop), and every released clip
  faded on a straight ramp, which kicks at both ends (now eased).
- **Hockey stop:** the lean comes on a few hundredths slower (`STOP_LEAN`).
- **Glove taps after a goal:** the arm went to the nearest glove at full strength and changed glove in one frame at every man passed, 117 jumps in 6 s. One sprung arm per man
  (`tapArms`) along the row of gloves: 0. Ease the hand's place, not the joints' turns: hold to reach is nearly half a turn and flips.
- **Knee one-timer:** the nudge onto the puck swung round with the blade; now at most 7 ft/s, and it only fades after the release.

Score, before / now: seed 5 17.99 / 11.2, seed 3 13.73 / 8.0. By movement, seed 5: faceoffs 4.7 / 2.0, stops 2.9 / 0.9, men coming on 1.8 / 1.3, plain skating (the taps) 2.2 / 1.3.
Clip-through on identical frames: stick through thigh 1.62 / 1.54%, shin 0.26 / 0.07, torso 0.77 / 0.75. Left: knees as men come up from the faceoff crouch (seed 5 second half 2.4 / 3.0,
not in the score), men coming on, falls, and sticks at `play>departing`.
