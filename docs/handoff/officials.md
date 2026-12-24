# Officials' skating: handoff (2026-12-24, stopped for a PC restart)

Max: "the ref/ linesman skate kind of weird". Branch `worktree-agent-a17ed569c02244583`, based on
`worktree-agent-a59abcc051ee061f3` (c33dc6c9). Work in progress: not ready to merge.

## What is in place
- `src/render3d/officialSkating.ts` (new): the officials' own stance and stride. `updatePose` still runs, then
  `OfficialSkating.pose()` writes hips, legs, trunk, head and arms over it. Each push is its own event, started only when
  he needs speed, so he glides otherwise. Standing skates are pinned and he steps to turn. A skate on the ice points the
  way it moves. Legs are solved to the ice, so skates cannot float.
- `src/render3d/officials.ts`: `walkTo` (push, cruise, coast in; gives room to other officials and skaters), `cruiseFor`,
  `readZone`, `squareUp`, `PACE`. Replaces `officialSpeed`. The crew reads the puck 1.5 s ahead, never across a whistle.
- `src/render3d/rink3dRenderer.ts`: only `updateOfficials`, `officialPosture` (faceoff bend goes on top through
  `crouchRig`), the officials' lines in `updateFight`, their fields and imports. `skatesDown` no longer runs for them.
- `graphics.test.ts`: the `officialSpeed` test now tests `walkTo`.
- `ref-look.mjs`: `--view=side|front|back|cast`, `--man`, `--film`, `--measure`, `--why=1` (causes of pops), fixed clock and
  seeded dice. `officials-probe.mjs`: new `dropper` line (is the linesman at the dot on time), not run yet.

The coordinator's `officials-skates.patch` (footLock settle for officials) was read and NOT used: the legs are re-solved
after footLock, so it would change nothing here.

## Measured (new model, seed 3, 4 stretches, 43,200 official-frames each)
"After" is the run BEFORE the last edits (see next section).

| | before | after |
|---|---|---|
| time under 1 / 1-6 / 6-14 / 14-20 / 20+ ft/s | 68.6 / 11.0 / 7.5 / 2.7 / 10.1 % | 56.5 / 16.0 / 23.3 / 3.2 / 0.9 % |
| trunk lean p50, standing / 3-14 / 16+ ft/s | 2.2 / 2.2 / 2.2 deg | 1.0 / 8.4 / 18.6 deg |
| straighter knee p50, standing | 58 deg | 25 deg |
| feet ahead of hips p50, standing / 16+ | -0.26 / -0.60 ft | 0.01 / 0.04 ft |
| lowest ankle off the ice p90 / p99, 16+ | 0.144 / 0.192 ft | -0.001 / 0.000 ft |
| higher ankle off the ice p99, 16+ | 1.24 ft | 0.31 ft |
| slide across the blade p90, 3-14 / 16+ | 6.22 / 1.93 ft/s | 1.78 / 1.81 ft/s |
| frames with a bone over 12 rad/s | 2343 | 616 (mostly feet) |

The before numbers were taken before the fixed clock was added; the old model (`--extra=teams=both`) gave the same ones.

## Edited after that run, NOT measured or looked at
More lean (`officialStance`), sideways pushes no longer normalised (leg flips), skate turn capped at 8 rad/s, straighter
standing legs. Web types were clean after these edits; 63 tests in 5 files (graphics, netFrontOfficials, official*) passed.

## Next
1. Measure again, look at the pops left (`--why=1`), then pictures from the side, front and broadcast camera.
2. Both models: default `skater=new&teams=both`, and `--extra=teams=both`.
3. Look at the faceoff bend and drop, signals, scrum and fight work: none has been looked at yet. Run `officials-probe.mjs`
   on old and new code (traffic, dropper, look).
4. Prove the skaters unchanged. NOT PROVEN: hashes differed between two runs of the old code, so the clock and dice were
   fixed. Compare the `skaters' pose hash` of old and new code with the harness as it is now, running the new code twice first.
5. Tests for `officialSkating.ts` (blade on the ice, no pops across stand/glide/stride, standing skates do not move);
   node types (`tsconfig.node.json`), full vitest, `npm run code-map`.
6. Deliver in `K:/Hockey Game/build/officials/`: after-standing.jpg, after-skating.jpg (same layout as before-*), and the
   silent before/after video (~20 s, side then broadcast, under 28 MB). No "before" film exists yet: record it from c33dc6c9
   with the current `ref-look.mjs`.

## Seen in pictures / open
- Standing and easy skating from the side (new model) read as a man on skates. The front view has not been checked.
- He skated through players on his way along the boards, and two linesmen skated inside each other after a drop. Room is now
  given in `walkTo`; not checked in pictures.
- Crossovers are mild: the outside skate lands a little across in a turn, no full crossover steps.
- Hands change from open to fist when he sets off; that swap may be visible close up.

## Commands (Git Bash, in the worktree)
    export PATH="/c/Program Files/nodejs:$PATH"
    nice -n 10 node ../../../node_modules/vite/bin/vite.js --config scripts/dev/render3d-harness/vite.config.mjs --port 5197 --strictPort
    node scripts/dev/render3d-harness/ref-look.mjs <out> --port=5197 --measure=180 --froms=0.1,0.35,0.55,0.8 --why=1
    node scripts/dev/render3d-harness/ref-look.mjs <out> --port=5197 --at=0.2 --man=3 --n=60 --every=20 --view=side
    R3D_PORT=5197 node scripts/dev/render3d-harness/officials-probe.mjs --q="skater=new&teams=both"
    node ../../../node_modules/vitest/vitest.mjs run --maxWorkers=1 src/render3d/graphics.test.ts src/render3d/netFrontOfficials.test.ts
    node ../../../node_modules/typescript/bin/tsc --noEmit -p tsconfig.web.json

A measure run takes over 3 minutes: run it in the background. The git-ignored `src/render3d/assets/owner` is already copied
into this worktree; never commit it.

## Files outside git: `K:/Hockey Game/build/officials/wip/`
`strips.jpg`, `cands.jpg`: real officials cut from the clips in `K:/rink-lab/incoming/vip-htd` (reference only, never in the
repo or the game; made by `find.py`, `strips.py`). `before-new.txt`, `before-old.txt`, `after1.txt`: measurements (`after2.txt`
is an unfinished run, empty). `s1.jpg`, `mv.jpg`: new standing and moving, before the last edits. `sheet.sh`, `run.sh`, `look.sh`:
helpers; the last two have an old scratchpad path in `O=` to change.
