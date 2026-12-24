# Cameras and faceoffs: handoff (2026-12-24, before the PC restart)

Branch `worktree-agent-a8e56128ed1aba6e9`, folder `K:/Hockey Game/.claude/worktrees/agent-a8e56128ed1aba6e9`. Nothing pushed.
Background and Stage 2 list: `docs/3D-EA-STUDY.md` (its status and numbers for Stage 2 are not written in yet).

## Done and committed

| What | Where | Checked |
|---|---|---|
| Tight shot 4.5 s before ordinary drops, both lines' names | `camera/director.ts`, `BroadcastOverlays.tsx` FaceoffLines | 7 of 8, 10 of 11, 12 of 13 draws on seeds 3, 5, 8; the others open a period with about 2 s on tape |
| Beaten goalie (4 reactions), goal crowd, replay from behind the net, push-ins, wide camera pan | commits c97f545b, bd661ff5, 01042fe6, aadca1f1, 68f7d89a and the two "hurry" commits | drawn meter on seeds 3, 5, 8, full-size frames |
| Wipe around goal and stoppage replays; 2 s stop on the release with one true number about the scorer | 1f5f8182: `MatchViewer.tsx`, `BroadcastOverlays.tsx`, `render2d/broadcast/shooterFact.ts`, `replayPackage.ts` | unit tests and a career test of the numbers. **NOT yet seen on screen** |
| Wingers side by side, facing the dot | `render3d/faceoffPose.ts` `wingSet`, `rink3dRenderer.ts` `faceoffWing` | see below |

Wingers, drawn at the drop, seeds 3, 5 and 8. "After" was measured before the last change, which opens up the men whose blade
is on the inside; with it, seed 8 (10 draws, 40 wingers) gave 5-16 degrees, no crossed sticks and no skate over the hash mark.
Seeds 3 and 5 still have to be measured on the final code.

- Off the dot: before 54 degrees for every man (they squared up to each other); after 3-17.
- Sticks crossed on seed 3: before 42 of 55 wingers; after 0 of 56.
- The facing and the spots come from the engine (`engine/agent/faceoff.ts`). They are unchanged: the 3D view turns the men and
  moves them at most 1.7 ft, in with the stance, back out 0.7 s after they skate off. So win rate, shots and goals cannot change.

## In this WIP commit, not finished

1. **Helmet shot blocked by a glove** (goal at 921 s, seed 3). `largestCover` in `camera/project.ts` and `lensCovered` in
   `rink3dRenderer.ts`: when one hand, arm, head or trunk hides over 10% (`LENS_COVER_MAX`), a goal shot changes to the scorer
   seen from outside, a live one goes home. **Written, never run on screen.** To do: film 921 s and 1504.8 s (this one must stay
   a helmet shot), check there is no short flash of helmet before the change, add a unit test for `largestCover`.
2. **Ride past the bench** (`BENCH_RIDE` in `camera/directorCams.ts`, **off**; harness `?ride=1`). Looked at on 6 goals with the new
   model: far better than the old bench close-ups. Weak points: the nearest team-mates were still sharp, with blank faces and
   stiff waving arms. Since then the lens opening went from 1.8 to 3.6, the sharp zone is narrower (`focusLens`), and goals where
   somebody blocks the view are skipped (7 of 24 goals still get it). **Those last changes have not been filmed or judged.**
   `addRideLens` adds the blur pass outside `buildPost`, in looks that have none.

## Left out on purpose

- **Ice darkness and lines:** dropped, the coordinator has it. It was never committed.
- **Second defenceman beside the inside hash mark in his own end** (now he stands at the far post, 15 ft away; real teams and EA
  keep him by the slot). Engine change, patch in `K:/rink-lab/out/ea-study/wip/newspot.patch`. 112 games each way, old against
  new: shots 65.4 / 65.2, goals 6.20 / 6.02 (error of the difference 1.2 and 0.31), home draw wins 49.6 / 50.0%, better man
  wins 56.1 / 54.9%. It alters every game, and one test then fails: `director.test.ts` "a live cutaway holds the puck" (goalie
  under siege, no pose). Find out why the pose is missing before applying it.

## Next, in order

1. Merge `worktree-agent-a59abcc051ee061f3` (8 or more commits ahead: TV Broadcast look, near-board fade, carrier ring).
   Expect conflicts in `rink3dRenderer.ts`. Stay out of `artStyle.ts`, `iceCanvas.ts`, the ice shader in `arena.ts`,
   `buildPost`, `buildLighting` and the player model files.
2. Finish the two WIP items. Measure the wingers on seeds 3 and 5. Before/after stills at a centre, neutral and end dot from the faceoff camera.
3. See the wipe and the stat card on screen, over a replay, at full size.
4. Types 0 web / 0 node (check the exit code: a cut-off run prints 0 errors), all tests in `src/render3d`, `src/render2d`, `src/renderer`.
5. Video, silent, under 28 MB, new player model, to `K:/rink-lab/out/ea-study/stage2-before-after.mp4`.
6. Stage 2 status in `docs/3D-EA-STUDY.md`, `npm run code-map` (new files: `shooterFact.ts` and its test).

## Commands (Git Bash, in the worktree)

```
export PATH="/c/Program Files/nodejs:$PATH"
# harness server
nice -n 19 node ../../../node_modules/vite/bin/vite.js --config scripts/dev/render3d-harness/vite.config.mjs --port 5196 --strictPort
# faceoffs measured (add --sheet=DIR --shots=3 for pictures)
R3D_PORT=5196 node scripts/dev/render3d-harness/faceoff-probe.mjs --seed=5 --n=14 "--q=skater=new&teams=both" --quiet=1
# clips: copy wip/tmp-look.mjs into scripts/dev/render3d-harness/ first, delete it after
R3D_PORT=5196 node scripts/dev/render3d-harness/tmp-look.mjs OUTDIR JOBS.json
```

- Editing a source file reloads the page under a running probe: do not edit while one runs.
- One browser at a time; no sound; never stop programs by name.
- Do not use port 5197: another agent has it.
- The new player model needs its git-ignored files in `src/render3d/assets/owner/` (copied from the coordinator's worktree). Never commit them.
- The "before" picture is the code of f8a801ad, unpacked with `git archive f8a801ad src scripts tsconfig.json`, plus the owner files and `node_modules`.

## Saved in `K:/rink-lab/out/ea-study/wip/`

`j_new.json`, `j_old.json`, `j_ride.json` (clip lists), `tmp-look.mjs`, `mkvid.py` (side-by-side video), `cam.sh` + `cfg.json` (whole-game
camera meter), `pick.py` (stage part of a file), `stat.test.ts` (sim comparison), `tmp-plate/` (names plate drawn alone), `fo/`
(faceoff measures and sheets), `v3/new/` (ride clips), `v2/new/` (older clips, old model), `ref/` (frames of real draws and EA:
never into the repo).

## Tell Max in the final report

- About 1 s more is shown before each ordinary drop. Goal stoppages stay about the same (10.5 s, was 10.3 s): the replay's
  build-up is 3.6 s instead of 5 s to pay for the stop and the wipes.
- The linesman's-eyes draw view and the penalty box shot are gone at calm and normal pace. The crowd shot now also follows road goals.
- The wide camera's usual fast turns are slower (p99 27-31 to 21-26 degrees a second), but its rare peak is not (43-49).
- No wipe on the intermission reel.
