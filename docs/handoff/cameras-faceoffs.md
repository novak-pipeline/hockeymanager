# Cameras, faceoffs, presentation (job 5): handoff

Branch `worktree-agent-a8e56128ed1aba6e9`, folder `K:/Hockey Game/.claude/worktrees/agent-a8e56128ed1aba6e9`. Nothing pushed.
What was built and its numbers: `docs/3D-EA-STUDY.md`, "Stage 2 is built". Pictures: `K:/Hockey Game/build/next-level/5/`.

## Round 1: done

- Seen on screen in the real match viewer: wipe, freeze with the number, names plate, whole goal stoppage.
- Found there and fixed: the wipe came after two flashed shots; the names plate never came up after a goal replay.
- Helmet shot: `Director.crowded` does not plan one when anybody comes within 6 ft; `lensCovered` (his own hands count too)
  swaps it for the scorer from outside when one part still hides over a tenth.
- Bench ride on (`BENCH_RIDE`, harness `?benchride=0` = off).

## Weak, seen on the films (round 2)

- Wide camera: men are small and dark stands take up to half the picture in the corners.
- First seconds of the main goal replay: a high corner view, half of it stands.
- After the crowd shot the wide camera drifts along the empty far side for 3 s.
- Names plate: the home club is always on the left, also when it stands on the right in the picture.
- Dark club colours cannot be read on the dark graphics (Buffalo's blue in the momentum box).
- The goal cards, plate, score bug and wipe do not look like one set.
- Winger's stick and centre's stick cross the linesman in the wait 2 s before the drop, before the men are set.

## Tools

- `scripts/dev/broadcast-film.mjs`: the real viewer filmed frame by frame, graphics included. Server:
  `node ../../../node_modules/vite/bin/vite.js --config scripts/dev/vite.renderer-dev.config.mjs --port 5215`.
- `scripts/dev/render3d-harness/faceoff-probe.mjs`: line-ups measured. My harness port is 5205.
- In `K:/rink-lab/out/ea-study/wip/`: `tmp-look.mjs` (3D clips, copy into the harness folder), `tmp-draws.mjs` (before/after
  stills of draws), `mkv5.py` (video), `newspot.patch` (second defenceman by the slot, left out: one director test fails, see below).

## Left out on purpose

Second defenceman beside the inside hash mark in his own end. 112 games each way: shots 65.4 / 65.2, goals 6.20 / 6.02, home draw
wins 49.6 / 50.0%. It changes every game, and `director.test.ts` "a live cutaway holds the puck" then fails (goalie, no pose).

Editing a source file reloads the page under a running probe: do not edit while one runs.
