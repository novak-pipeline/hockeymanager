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

## Known and still open

- Still off in the sweep: `hockey_stop` (top glove 16 / 42 deg off), the first frames of
  `skate_start` before the grip eases to one hand, `pass` (34 / 78), `check_boards`, `poke`.
  The carry chokes the full 0.5 ft (`CARRY_CHOKE_FT`) and runs a steep lie (53 deg) because the
  sim's puck sits close to his feet.
- `posekit.py` puts the hands on the blade's side of the shaft; the runtime uses the shaft's top.
  They agree in the carry. Clips with an authored blade yaw could move to the top rule too.

## Next

- **Batch 3:** wrist-shot keys and timing from the five video poses (f8 load, f16 pull,
  f20 release, f24 / f28 follow-through; Pexels 6848071, footage stays outside the repo).
- **Batch 4:** pass releases, puck trailing about 2 ft after release, backhand heel under the
  ice, tips; then viewer-truth VT17 / VT20 / VT30 on the built app and one owner-model reel.
