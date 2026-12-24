# Cameras, faceoffs, presentation (job 5): handoff

Branch `worktree-agent-a8e56128ed1aba6e9`, folder `K:/Hockey Game/.claude/worktrees/agent-a8e56128ed1aba6e9`. Nothing pushed.
What was built and its numbers: `docs/3D-EA-STUDY.md`, "Stage 2 is built". Pictures: `K:/Hockey Game/build/next-level/5/`.

## Round 1: done

- Seen on screen in the real match viewer: wipe, freeze with the number, names plate, whole goal stoppage.
- Found there and fixed: the wipe came after two flashed shots; the names plate never came up after a goal replay.
- Helmet shot: `Director.crowded` does not plan one when anybody comes within 6 ft; `lensCovered` (his own hands count too)
  swaps it for the scorer from outside when one part still hides over a tenth.
- Bench ride on (`BENCH_RIDE`, harness `?benchride=0` = off).

## Round 2: the choices

**Wide camera.** EA and the real broadcasts shoot from about where ours stands, but their picture ends at the far boards:
men are 15-17% of the picture's height, the stands a thin band, the near boards run off the bottom. Ours aimed at the
middle of everybody and opened the lens (94-126 ft) until nine men were in: from 40 ft up a lens wider than about 82 ft
has nothing more to show than stands above and fans' backs below. Three ways: (a) move the stand closer (measured: 4 to
15 ft closer changes nothing but the speed of the pan, because the lens decides the size); (b) go back to a camera that
trucks along (the owner's still rink would be lost); (c) FIT THE ICE: same stand, tighter lens, and a tilt that stops at the
far glass, a pan that stops at the end boards, with play allowed to ride near the picture's edge there. (c), because it is
the only one that changes what the eye sees. `FIXED_STAND.farTopFt/puckTop/puckLow/puckOut/endPastFt`; farTopFt 0 = before.

**Replays.** The grey veil was one pane of glass: the camera behind the net stands a foot outside the end glass, and the
pane at the lens laid its haze over the whole picture. Panes within 5-14 ft of any lens now drop out (`arena.ts`,
openAtBenches), like the hole a real crew shoots through. The build-up is seen from the RAIL (over the side glass, 14 ft up,
looking down) instead of 36 ft over the end boards. Speed: 0.85 for the build-up, 0.34 through the shot (`replaySpeedAt`).

**Time.** One replay, two for `bigGoals`; the replay cuts in 6.1 s after a plain goal and 8.3 s after a big one (a bench
ride is always seen out); after it the picture opens on the cut to the draw. VT6's "replay not before" follows (6.1 s).

**Graphics.** One set, described at the top of `broadcast.css`: panel, slanted blade, light edge, condensed capitals,
all in picture units (`--u`).

## Weak, seen on the films after round 1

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
