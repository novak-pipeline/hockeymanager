# 3D: the next level (overnight team, from 24 December 2026)

Max: "i want to see a sizeable difference in marked up quality all around with the 3d engine, animations, assets etc...
dont instruct the agents to just polish what is there, i want them to really think on how we can build or rework things
to get to the level of quality i want." Target: EA NHL (`K:/rink-lab/incoming/ea-look/`, ideas, look and timing only) and
real NHL footage (reference only). Read first: docs/3D-EA-STUDY.md, docs/3D-STUDY-2026-12.md, docs/3D-JANK-RUBRIC.md,
your handoff in docs/handoff/.

## Second pass (24 December, 14:35): read this first, it overrides what is below

Max, after playing the first pass: "definitely need some fixes for new jank that appears on arms and hands. Lets start the
swarm again... This time i also want some more fixes to presentation, crowd, and arena, like pregame it'll show darker
lights / light show with players warming up and can show the stats there - for rookies it'll show rookie lap, lets remove
the heavy shadow on the crowd and give them and the arena some love as well. and the rest can be continuing work we did
previously with animations and graphics to get this to the next level."

**Changed:** the crowd is NO LONGER kept dark. "Dark crowd" is struck from the settled list and from artStyle.ts's
comments. The stands become readable: people, club colours, faces turned to the play. The ice stays the brightest
thing in the picture. The freeze and the stat in goal replays are removed (Max).

| | Job | This pass | Done when |
|---|---|---|---|
| 1 | Player body | Armpit, cuffs, wrists, then pants (seams, fold shading) | No tear in any named shot; pants read as cloth from the wide camera |
| 2 | Skating | Passing hands, men leaving for the bench, getting up; then more variety in stride and glide | No jump of foot or hand that a viewer can see; ten men at once, no two in step |
| 3 | Puck actions | Catches, backhands, tips, jams; then more variants | Puck and blade together through every catch |
| 4 | Arena, light, ice, speed | Light on the stands with the heavy shadow gone; glass, boards, concourse, roof, banners, scoreboard; fewer draws | The still beside EA holds up from the wide AND the low cameras, and a frame costs no more than now |
| 5 | Cameras, replays | Freeze out; then the final films | Before/after film |
| 6 | **Arms and hands everywhere** | Not only celebrations and the bench: open play, line changes, faceoffs, goalies, officials. NEW jank first: compare with `b2161f61` and find which of last night's changes caused each kind | Worst frames of five seeds, before and after; no elbow or wrist outside human limits; no hand off its grip |
| 8 | **Pregame show** (new) | Dark house and light show, both teams warming up, players' numbers on the broadcast graphics, rookie lap for a debut | Max wants to watch it every time; skippable; true to the career's facts |
| 9 | **The crowd** (new) | The people themselves: shapes, clothes, club colours, variety, idle life, reactions to play | No two rows alike, nobody a dark blob, crowd reacts at the right moment, cost held |

Who touches what: job 9 owns `crowdImpostor.ts` and everything that is a spectator; job 4 owns the light, the building and
the frame budget (`arena.ts`, `houseLights.ts`, `artStyle.ts`, post passes); job 8 owns the pregame in its own new files and
asks job 4's `houseLights.ts` for a dim level instead of changing the look itself; job 6 owns arm and hand solving,
and jobs 2, 3 and 8 send it arm faults with seed and clock.

## The bet

The skaters look alike because no layer owns the pose: a clip plays, then trunk, stick, feet, hips and hands are each
re-solved over it, so every strong shape is averaged away. More clips on that stack would be flattened too. So the
centre of this push is a **rebuilt animation core**: authored full-body clips own the pose; code only does what a clip
cannot know (blade to puck, feet to ice, head to play, contact). Everything else (body, cloth, light, arena, cameras)
is judged by how much closer the whole frame gets to EA. **You may replace a system, not only tune it.** Before building,
write half a page in your handoff: what EA/NHL does, why ours cannot, two or three ways to rebuild it, which and why.
Prove the riskiest part on one player in the first hour. If it does not clearly win side by side, change the approach.

## The team: who owns what

| | Job | Owns | The big change | Done when |
|---|---|---|---|---|
| 1 | **Player body** | `whole*`, `ownerKit.ts`, `scripts/blender` model files | Loose simulated sleeves, open cuffs, smaller head; new model on by default with a clean fallback; cloth that moves with a man, folds that read at the wide camera; skin, visor, gloves, leather and socks with their own materials that take the light | At 3 m and at the wide camera it holds up beside an EA still; sleeve hangs loose at the wrist in every pose |
| 2 | **Skating core, and the officials' skating** | `official*`, `athlete.ts`, `pose.ts`, `animLayer.ts`, new `src/render3d/motion/`, skating clips | Rebuild: clip owns the pose. Long EA-like stride with full leg extension and recovery, glide, crossovers, C-cuts, stops, starts, tight turns, each at several speeds, several men's styles (upright, low, wide, choppy), chosen per player and stable | Black-shape test: a viewer names glide, drive, stop, backward at a glance; ten men on the ice never match; no foot sliding; carried weight in every speed change |
| 3 | **Puck actions** | `animCatalog.ts`, `choreo.ts`, `goalGather.ts`, action clips | A larger library: shots, passes, receptions, dekes, protection, battles, checks, reaches, idle life (looking round, tapping, resting), 3 or more variants of the common ones; the stick really moves the puck forehand to backhand. Celebrations: the point (below) | No two shots in a row look the same; load, release and held finish read at the wide camera |
| 4 | **Arena and picture** | `arena.ts`, `crowdImpostor.ts`, `iceCanvas.ts`, `artStyle.ts`, post passes | Real glass panes with reflections and scuffs, boards with gloss and depth, benches, penalty boxes, scorer's table, people at rinkside; crowd still DARK but made of people in club colours; ice reflections and wear | Same-camera still beside EA: a stranger's eye goes to the play, not to what is missing |
| 5 | **Cameras, faceoffs, presentation** | `camera/*`, `faceoff.ts`, `signalMotion.ts` | Faceoff line-ups (wingers shoulder to shoulder on the circle facing the dot), replays, broadcast graphics over the ice, crowd shot, pushes in that keep the net, no glove in the helmet shot | Whistle to drop looks like a broadcast |
| 6 | **Goalies** (Max: "goalie positioning and animations could use some love as well") | Goalie position and depth in the engine, goalie clips and pose code | Positioning: square to the puck, on his angle, depth by the threat (out on the rush, back on a pass across, on the post for a wraparound or behind the net), tracks through traffic. Movement: T-push, shuffle, butterfly slide, post seal, recovery, a real stand-up; saves that reach for where the puck really goes (glove, blocker, pads, stick, scramble), several of each; beaten goalie; life between whistles | From behind the net and from the wide camera he is where an NHL goalie would be on 9 of 10 shots; no sliding without a push; no two saves in a row alike; league save percentage stays in band |
| 7 | **Truth of play** (the shot-realism agent carries on) | `agentSim.ts` shooting, passing, facing | The sim's facing may not turn faster than a body can; no shot or pass leaves a man whose DRAWN back is to it; then missed shots, second shots, last-minute goals | See "Backwards shot"; league numbers in band |

Jobs 6 and 7 both move save and shot numbers: 7 merges first, 6 measures on top of it. The critic's work (side by side with
EA every round, ranked faults, frame cost no worse than tonight's start) is the coordinator's.

The coordinator (main session) owns light and colour decisions, `rink3dRenderer.ts` structure, merging, and what Max sees.
`rink3dRenderer.ts` is shared: put your work in your own file and add only small hooks there.

## Asked for by name

- **Point celebration** (Max: "make them actually point with their finger and be looking at who assisted on it. right now
  it looks like a hitler salute"). It must NEVER read as a straight-arm salute from any camera: elbow clearly bent,
  arm not above the shoulder line, index finger out and the others curled, thumb relaxed, chest and head turned to the man
  who made the pass, who is on the ice and answers (stick lift, point back, skating in). Unassisted goal: a different
  celebration. Until it is right the pool does not use it. Check the "salute" finish in `goalGather.ts` for the same fault.
- **Backwards shot** (seed 3, play clock 144.25, p6 "Garrity"). The sim's facing goes 117, -139, -35, -139 degrees at
  quarter-second steps while he is checked; the net is at 14. `openToNet` passes on the one frame he spins through, and the
  drawn chest, which cannot turn that fast, is 146 degrees off. Fix the cause (turn rate, and the rule reads a facing the
  body can really have), then scan at least 5 seeds with `shot-facing.mjs`. Success: none drawn over 100 degrees off,
  except a true backhand or a between-the-legs or spin move that looks meant. League numbers must not move out of band.
- Longer stride; loose cuffs; smaller heads; faceoff line-ups; officials; more variety so nobody matches.
- Settled, leave alone: the stick hold, celebrations other than the point, the old one-knee one-timer, no lamp
  glow, no camera shake, no full-picture blur, no close-ups of the bench (one ride past it behind a switch).

## Rules

- **Licences.** Bought model, Fab models, their textures and renders: never in git, never into any generative AI or outside
  service. EA and NHL footage: look, never trace, capture, train on, or ship. No learned motion matching or learned fall
  prediction (EA patents). No downloads, purchases, accounts or paid credits without Max. New meshes and clips we make
  from nothing in Blender are ours and go in git.
- No audio anywhere. Never touch Max's saves or a running game. Never kill programs by name. No `git stash`, no push.
- Contracts are additive only. Never widen a test bound. Types stay at 0/0 and 3D tests green at every handover.
- **The PC is shared by six.** One browser and one Blender each, closed when idle; tests with one worker at low priority;
  heavy renders and reels two at a time since 24 December 11:35: take whichever is free of `K:/Hockey Game/build/render-lock` and `K:/Hockey Game/build/render-lock-2`, one per job; speed measurements take BOTH, so nothing else draws meanwhile (`mkdir` to take it, put
  your name in it, remove it when done; older than 20 minutes = ask the coordinator). Measuring scripts about a minute.
- Commit often in small green steps. Keep your handoff current so a crash costs under half an hour.

## The night

1. **First hour:** half-page rebuild choice, proof on one player or one corner, one before/after picture.
2. **Then rounds of about two hours:** build, judge against the rubric and an EA still at the same camera, commit, report.
   The coordinator merges each green round and everyone rebases, so jobs meet early and not at dawn.
3. **Last round:** no new work. Fix what the critic ranks highest, measure frame rate, run all tests.
4. **Morning, for Max:** one video per area, the same moments as the 24 December clips, before beside after; the
   critic's honest list of what still falls short; anything that needs a taste call.

If something new does not clearly beat the old, it stays off and the report says so.

## Aim higher than feels safe

Max, at the start: "i want to be blown away at the end result. i see all these amazing examples of what opus 5.6 can do
with graphics and animation, i know there's more we can reach." So:

- Ask "what would a studio build here?" before "what can I adjust?". Throw away your own old work when a better idea needs it.
- Look things up (three.js docs and examples, GDC talks, papers) when a technique is new to you. Techniques from published
  work are fine; write the code ourselves. No new npm packages and no downloaded assets without Max.
- The player's PC has a good graphics card but the game must also run on a modest one: expensive effects hang on the
  existing quality steps (`QUALITY_LADDER`).
- Look at your own frames constantly, at the wide camera and close, moving and still. Judge like an art director who has
  EA's frame open beside yours, and name what is worst. "Better than yesterday" is not the bar; "belongs in that game" is.
- A wow that breaks (pops, clipping, sliding) is not a wow. Big idea first, then make it solid.

## Practical

- Look: `style=tvBroadcast` is the only look from now on (the coordinator is removing the others; don't work on them).
- New man is on by default in the harness when his files are in `src/render3d/assets/owner/` (git-ignored; copy from the
  coordinator's worktree `agent-a59abcc051ee061f3`). `?skater=today` = the old one.
- Harness ports, `R3D_PORT`: 1 = 5201, 2 = 5202, 3 = 5203, 4 = 5204, 5 = 5205, 6 = 5206, 7 = 5207; coordinator 5195. Start with
  `node ../../../node_modules/vite/bin/vite.js --config scripts/dev/render3d-harness/vite.config.mjs --port <port> --strictPort` in the background.
- No `node_modules` in a worktree: `node ../../../node_modules/vitest/vitest.mjs run --config vitest.config.ts <paths> --maxWorkers=1`,
  `node ../../../node_modules/typescript/bin/tsc --noEmit -p tsconfig.web.json --tsBuildInfoFile <your scratch>/web.json` (and node).
  Prepend `/c/Program Files/nodejs` to PATH.
- Blender 5.1: `/c/Program Files/Blender Foundation/Blender 5.1/blender.exe -b --factory-startup --python ...`. Clip scripts: `scripts/blender/`.
- Baseline moments, seed 3: play 82 s rush, 125 and 400 s stills, 921 and 1504.8 s goals. Max's 24 December clips:
  `K:/Hockey Game/build/player-model/new-look-*.mp4`. Tools: `look-stills.mjs`, `director-reel.mjs`, `rush-video.mjs`, `ref-look.mjs`, `goal-times.mjs`.
- `docs/CODE-MAP.md` conflicts at every merge: take either side, run `npm run code-map --silent` from your worktree.
- Take the newest team base at the start of each round: `git merge worktree-agent-a59abcc051ee061f3`.
  Then always copy the player files that go with it: `cp "K:/Hockey Game/.claude/worktrees/agent-a59abcc051ee061f3/src/render3d/assets/owner/"whole_* src/render3d/assets/owner/`
  (code and files belong together; never in git). In the base now: job 5 round 1 (faceoffs, replays), job 1 round 1 (loose sleeves, smaller head).
- Pictures and videos for the coordinator: `K:/Hockey Game/build/next-level/<job number>/` (not in git), silent.
- **Finish a round by ending your turn** with a short report: commit, what a viewer now sees, pictures, numbers, what is still
  weak, what you want to do next. The coordinator merges and sends you on.
