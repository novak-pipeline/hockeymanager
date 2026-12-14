# AGENTS.md (for Codex and other non-Claude agents)

Read `CLAUDE.md` in this folder first: everything in it applies to you too (architecture, frozen contracts, gates, test
commands, writing rules). The extra rules for agents working in this repo:

- The repo is PUBLIC. Never commit or copy anything from `src/render3d/assets/owner/`, `build/`, `3D assets/`,
  `assets/3d/incoming/`, `assets/music/`, `SeedImages/`, or any video/footage. Owner Fab assets and anything derived
  from them must never be committed.
- Work only inside your own git worktree and branch. Never `git push`, never `git stash`, never rewrite history.
  `git add` exact paths. Commit messages end with a line naming you as co-author (e.g. `Co-Authored-By: Codex`).
- Gates before you say you're done: `export PATH="/c/Program Files/nodejs:$PATH"`; fresh-cache type check
  (`npx --no-install tsc --noEmit -p tsconfig.web.json --tsBuildInfoFile <tmp file>` and the same for
  `tsconfig.node.json`) must not exceed the counts in the brief; `npx --no-install vitest run --no-file-parallelism`
  on the folders you touched. Never widen a test bound or delete a test to make it pass.
- No game audio in any run: launch browsers/Electron with `--mute-audio`; set `HOCKEY_MUTE=1`. Real-app runs use
  `HOCKEY_USER_DATA=<scratch dir>` and `HOCKEY_OFFSCREEN=1`; never touch the owner's app, saves or settings.
- Don't install packages, download files or use the network unless the brief says so.
- The owner's work vault (`K:\KS-Knowledge`) is off limits. Don't write to any knowledge vault.
- Measure, don't assert: animation changes are judged with the harness tools in `scripts/dev/render3d-harness/`
  (clip-strip, clip-lint, jank-meter, clip-through) and `docs/3D-JANK-RUBRIC.md`; report numbers before and after.
- Animation is judged on the OWNER'S model (`--model=owner`), which is what the game shows, at the default broadcast
  camera: both hands on the stick in every frame (top hand on the knob palm down, bottom hand under the shaft palm up),
  checked with the grip/hold probes (`hold-sweep.mjs`, `grip-probe.mjs`, `arm-probe.mjs`), not only on the default
  Blender skater. The owner's model plays the pack's own clips, cut where the owner chose (`shotCuts` in
  `scripts/blender/owner_assets.json`); never replace or re-cut those without the owner's OK. (A slapshot rebuild was
  reverted on 2026-12-14 because it looked right on the Blender skater but pulled the hands off the stick on the owner's.)
