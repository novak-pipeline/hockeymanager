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

## Known and still open

- **Clip frames (partly fixed 2026-11-29):** `lockGrips` now re-solves the hold with `holdArm`,
  and `holdArm` searches the elbow swivel too. Top glove off the shaft, all frames, median 9 to
  2 deg. Still bad: `hockey_stop` (top glove ~54 deg off, wrist at its limit; the clip's stick
  pose itself needs retuning in `clips.py`). `skate_start` reads as crossed hands but the low
  hand is off the stick there (a span guard was tried and made no difference).
- Live carry: hands sit about 0.8 ft apart (real carry is 1.2 to 1.5). The low hand runs out of
  reach because the carry blade is 4.1 ft ahead; moving the carry blade to the forehand side
  means moving `GRIP_GEOM.carry` and `math.puckCarriedOffset` together.
- `posekit.py` puts the hands on the blade's side of the shaft; the runtime uses the shaft's top.
  They agree in the carry. Clips with an authored blade yaw could move to the top rule too.

## Next

- **Batch 3:** wrist-shot keys and timing from the five video poses (f8 load, f16 pull,
  f20 release, f24 / f28 follow-through; Pexels 6848071, footage stays outside the repo).
- **Batch 4:** pass releases, puck trailing about 2 ft after release, backhand heel under the
  ice, tips; then viewer-truth VT17 / VT20 / VT30 on the built app and one owner-model reel.
