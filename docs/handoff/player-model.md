# Handoff: the new player model (2026-12-24, after round 1)

Branch `worktree-agent-acbe7cf56be7d4d4a`, worktree `K:\Hockey Game\.claude\worktrees\agent-acbe7cf56be7d4d4a`.
Background and licence: `docs/SKATER-REWORK.md` (not yet updated for this round). The bought model and everything made from it,
pictures too, never go into git, online or into a generator. `scripts/blender/drape_sweater.py` (untracked) is not ours: leave it.

## Finished and committed, not merged into the session branch
- New man on by default where his files are; today's man where they are not (`?skater=today` in the harness).
- Files sealed into one pack for a release, with a package check. Two lighter versions for distance.
- Coaches: new head, hair, shirt cuffs, bare hands. Goalies: arms, front hem and stripe joins.
- Officials' posture and skates belong to another agent (`updateOfficials`, `officialPosture`). A patch for the floating skates
  is in `wip/pm/w4/officials-skates.patch`.
- The full `src/render3d` suite last ran mid-round: 723 passed, 3 failed. Those 3 were fixed; the full run was not repeated.

## Round 1 (overnight team, job 1): loose sleeves, smaller head, swinging sweater - in the game
**Why rebuilt.** Real and EA sweaters hang off the arm by gravity and move after it. Ours was skinned: cloth glued to bones, a tube
at the wrist, no swing. Ways: (a) fatter skinned sleeve: loose, but no belly or folds that belong to the pose; (b) live cloth for
every point: right, far too slow for 20 men; (c) cloth hung beforehand in 20 real arm poses and blended, plus a few live weights
for the swing. Chosen: (c).
- `sleeve_poses.py` -> `sleeves.py prep` -> `sleeve_sim.py` (`HANG="150 0 7"`: stiff, no self collision, big soft folds; all 20
  took about 11 minutes, 3 at a time) -> `sleeves.py bake` (irons out folds that went through themselves) -> `relight.mjs`
  (lighter versions cut with the folds). `sleeves.ts` blends the 4 nearest poses; shadow and motion blur do the same.
- `swing.ts`: 14 x 3 weights round the skirt, 3 a sleeve, on springs, written to spare bone slots. Socks do not swing yet.
- Head, helmet and visor x0.9 (`HEAD` in `whole.py`). Goalie arm squeeze: `GOALIE_FIT.arm` 0, `cuff` 0.12.
- The dark inside of the cloth is only drawn at cuffs, hem and collar (`vShut` in `wholeSkater.ts`).

Still open: officials' cuffs flare like a bell with the arms down; helmet camera and look-at-the-puck not checked with the smaller
head; speed not measured cleanly (take the lock with `pm/locked.sh`, which stops when it is held); `mesh-through.mjs` measures the trunk
only, not the hung sleeves; motion blur of the sleeve has run without errors but was not looked at by itself.

## Round 2, next
Folds over the whole back and chest by pose; socks that swing; visor reflections, glove and leather grain, sweat, snow, wear, skin;
dark kits that keep their shape; steps on `QUALITY_LADDER`. Older: crest dents, `DETAIL.sooner`, `docs/SKATER-REWORK.md`.

## Files
Kept in `K:\Hockey Game\build\player-model\wip\` (never add to git):
- `owner\`: the seven `whole_*` files (no sealed pack exists here; a build makes one). Working copies are in the worktree's `src/render3d/assets/owner/`. The main
  checkout needs them in its own owner folder to show the new man.
- `pm\`: scratch tools. `pm\w4`: `base.bin` (small head), `arms.json` (arms from real games), `poses.npz`, `sim\` (job, `out7.npy`),
  `peek.py`/`peek.sh` (look at a hung sleeve), `hang.sh`, `arms.mjs`. `pm\w2\whole.sh` builds him; `pm\w3` has the picture scripts.
  Several scripts have the old scratch path written in them: replace it with the wip path first.
- The bought model: `K:\Hockey Game\assets\3d\incoming\cgt-skater\GODOT RIG.glb`. Kit sheet: `pm\cgt\out\sheet.npz`.
- Pictures shown to Max: `K:\Hockey Game\build\player-model\whole\` (`fourth-*` is the "before" for the sleeves).

## Commands (Git Bash, in the worktree)
```
export PATH="/c/Program Files/nodejs:$PATH" PYTHONUTF8=1 S="K:/Hockey Game/build/player-model/wip/pm"
node "K:/Hockey Game/node_modules/vite/bin/vite.js" --config scripts/dev/render3d-harness/vite.config.mjs --port 5201 --strictPort
bash "$S/w2/whole.sh" --mesh            # builds and installs him (fix the paths in it); then copy whole/whole_skater.bin to w4/base.bin
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" prep     # rewrites the .pc2 files (left out of wip)
HANG="150 0 7" nice -n 19 "/c/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup \
  --python scripts/blender/skater/sleeve_sim.py -- "$S/w4/sim" 0 20                              # or first last, a few at a time
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" bake src/render3d/assets/owner
```
Bake takes whichever poses are done, so 3 or 4 are enough for a first look.

## Watch out
- `sealSkater` now wants `whole_sleeves.bin` too: with the loose files but no sleeves it makes no new pack (an old pack is still used).
- Do not merge the sleeves for Max to see before they have been looked at.
- One Blender or browser at a time, `nice`, silent; stop only your own processes, by PID.
