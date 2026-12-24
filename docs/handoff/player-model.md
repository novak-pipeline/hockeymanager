# Handoff: the new player model (2026-12-24, before a PC restart)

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

## In progress: loose sleeves (Max's first job) - NOT SEEN IN THE GAME YET
Orders: sleeve as wide at the elbow as above it, flat sloped shoulder with the seam at mid upper arm, belly hanging under the
forearm, 2-3 big diagonal folds, folds that belong to the pose. Max, latest: the cuff must be loose, an open end clearly wider than
the glove's cuff, with a gap and shadow inside, hanging lower underneath, no ring at the wrist. Officials and goalies too.

How it works:
1. `scripts/blender/skater/sleeve_poses.py`: 20 arm poses picked from real games (18 clusters and the 2 furthest out).
2. `sleeves.py ... prep`: the let-out sleeve (`WIDE`, `MID`, `END`, `SLACK`) and the padded arm, moving from the T into each pose.
3. `sleeve_sim.py`: Blender cloth. `HANG="bend self steps"`; 15 to 30 for bend looked best, 0.35 gave far too many small wrinkles.
4. `sleeves.py ... bake <folder>`: writes `whole_skater.bin` (loose rest shape) and `whole_sleeves.bin` (folds per pose).
5. `src/render3d/sleeves.ts`: blends the 4 nearest poses in the vertex shader; `follow.ts` writes their shares; same in the shadow.

State: 1 of 20 poses hung (`out7.npy`; about 4 minutes each at `30 1 7`, so about 80 minutes for all). **The bake, the shader and the
shadow have never been run**, only type-checked (0 web, 0 node). `out7` is the first pose with the open cuff and has not been looked at.
Without `whole_sleeves.bin` the game shows the old plain sleeves, so this commit should change nothing on screen; no tests were run on it.

## In progress: head size (Max: heads too big)
- Ours and the bought model as delivered are the same head: chin to crown about 0.83 ft on about 6.0 ft without skates = 7.2 heads.
  Helmet 0.82 ft wide, 0.94 long. The chin was read off the profile, so allow a few percent.
- Real players, 3 upright men in wide broadcast clips, by eye: helmet about 0.13 of standing height, 0.28 to 0.35 of shoulder width.
- Set to `HEAD = .9` in `whole.py` (head, helmet, visor whole; neck half), about the head joint. **Written, never built or looked at.**
- To check: neck seam, collar, visor, helmet camera, look at the puck, coaches (hair and shirt), officials, goalies (mask is today's size).

## Next, in order
1. Merge `worktree-agent-a59abcc051ee061f3` (tvBroadcast look; keep types at 0/0).
2. Rebuild him with the smaller head, hang all 20 poses, bake, look: white, 900 px, 8 turns a pose, next to real frames.
3. Then: cloth sway on the hanging belly (none yet); goalie arm (`GOALIE_FIT.arm`/`cuff` squeeze the sleeve, probably unwanted now);
   lighter versions are cut from the plain rest shape and may lose folds; motion blur still uses the unhung sleeve;
   `mesh-through.mjs` does not know the sleeves; tests for `sleeves.ts`; code map.
4. ONE sheet: before, after, in white, black and referee stripes, 4 poses, plus head before/after full body front and side, in
   `style=tvBroadcast` and `arenaLights`; and a silent 10 s close-up of the arm moving.
5. Older: crest dents in the hardest reaches; frame time (new about 17.9 ms, today 16.8); wire `DETAIL.sooner` to the quality steps;
   stick through body recount; PNG against AVIF by eye; full tests; `docs/SKATER-REWORK.md`; fifth picture set.
- Correction for the next report: the third low-quality run before was 17.90 ms, not 16.9.

## Files
Kept in `K:\Hockey Game\build\player-model\wip\` (never add to git):
- `owner\`: the seven `whole_*` files (no sealed pack exists here; a build makes one). Working copies are in the worktree's `src/render3d/assets/owner/`. The main
  checkout needs them in its own owner folder to show the new man.
- `pm\`: scratch tools. `pm\w4`: `base.bin` (old head), `arms.json` (arms from real games), `poses.npz`, `sim\` (job, `out7.npy`),
  `peek.py`/`peek.sh` (look at a hung sleeve), `hang.sh`, `arms.mjs`. `pm\w2\whole.sh` builds him; `pm\w3` has the picture scripts.
  Several scripts have the old scratch path written in them: replace it with the wip path first.
- The bought model: `K:\Hockey Game\assets\3d\incoming\cgt-skater\GODOT RIG.glb`. Kit sheet: `pm\cgt\out\sheet.npz`.
- Pictures shown to Max: `K:\Hockey Game\build\player-model\whole\` (`fourth-*` is the "before" for the sleeves).

## Commands (Git Bash, in the worktree)
```
export PATH="/c/Program Files/nodejs:$PATH" PYTHONUTF8=1 S="K:/Hockey Game/build/player-model/wip/pm"
node "K:/Hockey Game/node_modules/vite/bin/vite.js" --config scripts/dev/render3d-harness/vite.config.mjs --port 5193 --strictPort
bash "$S/w2/whole.sh" --mesh            # builds and installs him (fix the paths in it); then copy whole/whole_skater.bin to w4/base.bin
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" prep     # rewrites the .pc2 files (left out of wip)
HANG="30 1 7" nice -n 19 "/c/Program Files/Blender Foundation/Blender 5.1/blender.exe" -b --factory-startup \
  --python scripts/blender/skater/sleeve_sim.py -- "$S/w4/sim" 0 20                              # or first last, a few at a time
python scripts/blender/skater/sleeves.py "$S/w4/base.bin" "$S/w4/poses.npz" "$S/w4/sim" bake src/render3d/assets/owner
```
Bake takes whichever poses are done, so 3 or 4 are enough for a first look.

## Watch out
- `sealSkater` now wants `whole_sleeves.bin` too: with the loose files but no sleeves it makes no new pack (an old pack is still used).
- Do not merge the sleeves for Max to see before they have been looked at.
- One Blender or browser at a time, `nice`, silent; stop only your own processes, by PID.
