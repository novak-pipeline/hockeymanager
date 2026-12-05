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
