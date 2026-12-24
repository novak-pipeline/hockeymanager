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
ride is always seen out); after it the picture opens on the cut to the draw. VT6's "replay not before" was lowered from the 11.7 s sequence to 6.1 s for this.

**Graphics.** One set, described at the top of `broadcast.css`: panel, slanted blade, light edge, condensed capitals,
all in picture units (`--u`).

## Round 2: status (2026-12-24, built, tests green)

Goal to drop on screen: 18.6 s plain, 23.7 s with the bench ride (was 32). Whole-game meter, 900 s of seeds 3/5/8: men
12% -> 14% of the picture's height, far stands 18-20% -> 6-7%, men in the picture 9.1 -> 8.3. The wipe starts at 5.85 s
(big: 8.05) so that it has shut when the director's shot ends; the cut itself is at 6.08 s.

THE METER FLATTERS: it counts near stands apart and misses part of the corner wedge. Dark surround counted on three filmed
corner-heavy clips: 32/43/40% -> 14/26/23% on average, worst frame 44%. Judge the corners on film, or fix the meter first.

## Weak, seen on the films after round 2

- Wide camera, play in the NEAR corner: still up to 44% dark stands. A harder pan stop loses the carrier (VT9 86%).
- Net camera replay: for its first second the goalie and a defender stand large and soft in front of the play.
- Scorer's close-up: a team-mate can skate through the foreground and cover him.
- A big goal's second replay is tested but not filmed.
- Hits, whistles and the cycle have no framing of their own yet. Crowd shot off (`CROWD_SHOT`) until job 4's crowd is in.
- Momentum box still covers the top right corner of the far boards.

## Tools

- `scripts/dev/broadcast-film.mjs`: the real viewer filmed frame by frame, graphics included. Server:
  `node ../../../node_modules/vite/bin/vite.js --config scripts/dev/vite.renderer-dev.config.mjs --port 5215`.
- `scripts/dev/render3d-harness/faceoff-probe.mjs`: line-ups measured. My harness port is 5205.
- In `K:/rink-lab/out/ea-study/wip/`: `tmp-look.mjs` (3D clips, copy into the harness folder), `tmp-draws.mjs` (before/after
  stills of draws), `mkv6.py` (video), `newspot.patch` (second defenceman by the slot, left out: one director test fails, see below).

## Left out on purpose

Second defenceman beside the inside hash mark in his own end. 112 games each way: shots 65.4 / 65.2, goals 6.20 / 6.02, home draw
wins 49.6 / 50.0%. It changes every game, and `director.test.ts` "a live cutaway holds the puck" then fails (goalie, no pose).

Editing a source file reloads the page under a running probe: do not edit while one runs.
