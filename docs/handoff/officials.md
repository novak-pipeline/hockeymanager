# Officials' skating: handoff (2026-12-24)

Max: "the ref/ linesman skate kind of weird". Branch `worktree-agent-a17ed569c02244583`, on the team base with the skating core.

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
  seeded dice. `officials-probe.mjs`: new `dropper` line (is the linesman at the dot on time).

## Measured (seed 3, 4 stretches of 60 s, 14,400 official-frames; before = c33dc6c9)

| | before | after |
|---|---|---|
| time under 1 / 1-6 / 6-14 / 14-20 / 20+ ft/s | 61.4 / 13.8 / 10.4 / 3.9 / 10.6 % | 30.8 / 27.2 / 35.3 / 5.0 / 1.7 % |
| trunk lean p50, standing / 3-14 / 16+ ft/s | 2.2 / 2.2 / 2.2 deg | 4.4 / 11.8 / 23.6 deg |
| straighter knee p50, standing | 60 deg | 21 deg |
| lowest blade against the ice p50, standing / 16+ | -0.12 / -0.10 ft (in the ice) | 0 / 0 |
| slide across the blade p90, 3-14 / 16+ | 6.2 / 1.9 ft/s | 2.0 / 1.5 ft/s |
| frames with a bone over 12 rad/s | 905 (mostly feet) | 96, legs at most 19 rad/s |

`officials-probe.mjs` old / new: within 3 ft of a skater 1.2 / 1.5 %, puck off his head's line p90 16 / 25.5 deg, skate by a fallen man 7 / 0 frames.
The base changed too (the skaters have the core), so "before" and "after" are not the same moments of a game.

Fixed last: the knee flipped sides when a skate pointed far off his hips (172 rad/s), and the arm jumped 54 degrees in a frame as the bend
for a drop began (`dropHand` re-solved the arm at full weight).

Pictures and film: `K:/Hockey Game/build/officials/` (before-*, after-*, before-after.mp4).

## Open
- Arms going up for a signal reach 28 rad/s: brisk, not looked at closely.
- Scrum and fight work, and the old model (`--extra=teams=both`), not looked at on this base.
- Crossovers are mild: no full crossover steps.
- He watches the puck a little more loosely than before (row above).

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
