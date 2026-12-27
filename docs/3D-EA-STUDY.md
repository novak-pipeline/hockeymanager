# Our 3D match beside NHL 27

23 December 2026. One full computer-against-computer game of NHL 27 (30 min of video) and its trailer, against our own
match, seeds 3 and 5. EA was used for timing, framing and ideas only. Nothing of theirs is in the repo.
Where EA and real hockey differ, real hockey wins (docs/FILM-STUDY.md). Side-by-side video and sheet: K:/rink-lab/out/ea-study/.

**In short.** EA's lead in ordinary play is the camera and the skaters' shapes, not the arena. Its dead time feels alive
because the camera goes in among the men. Our kits, boards, celebrations, close faceoff and overlays hold up. The five
cheapest wins are all camera and crowd work, and none of them waits for the new skater.

## The numbers

| | EA | Ours |
|---|---|---|
| Wide camera | One spot: centre ice, 95-98 ft from the middle, 39-41 ft up. Only pans (to 32 deg), tilts (18-28 deg down) and zooms | Slides up to 55 ft each way with the play, 51-68 ft up, 27-39 deg down |
| Ice across the picture | 77 ft neutral zone, 89 ft in the zone, 59 ft at the opening draw | 92 ft neutral zone, 80 ft in the zone |
| Skaters and goalies in the picture | Usually 8-10 (counted by eye) | 6.5 on average over 94 s; 4 or fewer for 20% of it |
| Cuts while the puck is live | None. Longest live stretch 146 s | 1.5 a minute with the Director at normal pace, plus closer pushes for 17% of live time |
| Whistle to drop | Median 14.8 s (9 stops, 13.4-30.8) | 7.0 s shown |
| Goal to drop | Median 57 s (5 goals, 47-63, viewer's pauses taken out) | 16 s, plus our replays: about 35-40 s |
| After a goal | 5-8 shots of 1.6-6.5 s, wipe, 2 replays, wipe, 1-2 shots, draw | 4-5 shots of 1.1-4.3 s, replays with a hard cut in and out |
| Ice brightness (0-100) and tint | 83, slightly warm | 88, slightly blue |
| Flow, per live minute | About 3 shots on goal, 4 hits | 0.9-1.0 shots, 0.7-1.0 hits, 12 passes |

Flow belongs to the sim: ours is close to a real game, EA packs a game into 13 live minutes. **Don't copy its pace.**
Ours for the sim's owner to know: the puck is loose 40% of the time, within 8 ft of the boards 40-43%, end zones 76%.

## Gaps, ranked (how much you notice x how cheap, each out of 5)

Times are minutes into the video for EA, and minutes into the match as played for ours (s3, s5 = seed).

| # | Gap | Seen at | Score |
|---|---|---|---|
| 1 | **Our near fans hide the play.** On a big hit they throw both arms up and cover the man who was hit. EA has a low dark ledge there | Ours s5 16:55, s3 56:44; EA 4:48 | 5x5 = 25 |
| 2 | **Our wide camera slides and looks down.** The net and boards stay flat to us. EA turns from one spot, so the zone opens up at an angle and more men fit | EA 19:31; ours s5 0:49 | 5x4 = 20 |
| 3 | **We go closer when we should stay wide.** "Held in: closer" leaves 3-4 men and sometimes no net | Ours s5 0:22-0:30 | 4x5 = 20 |
| 4 | **The goal replay is spoiled.** The red goal light turns the whole picture pink as the puck goes in, and a glass post stands in front | Ours s5 goal at 3:57; EA 3:09 | 4x5 = 20 |
| 5 | **After a goal we go far away.** The skate past the bench shows men a tenth of the picture tall. EA rides at the scorer's shoulder for 4-6 s | EA 21:17; ours s5 29:22 | 4x4 = 16 |
| 6 | **No wipe.** EA wraps every replay in one (1.3-2.8 s in, 1.4 s out). Ours just jumps | EA 5:47 | 4x4 = 16 |
| 7 | **The beaten goalie and the crowd shot are nearly still.** Our goalie holds one pose for 3 s; EA's turns away, head down | EA 1:44; ours s5 29:18 | 3x4 = 12 |
| 8 | **Replays have no "look at this" moment.** EA follows low and close, then freezes 3.3 s on the shot with one number about the shooter | EA 3:13 | 3x4 = 12 |
| 9 | **The draw has no build-up.** EA holds tight 4-5 s, both lines' names up, then eases wide. Half of ours stay wide with small men | EA 6:18, 9:20 | 3x4 = 12 |
| 10 | **Our skaters keep one shape.** In 1.75 s EA's carrier stands, drives and puts a leg right out behind him, one hand free. Ours barely changes | EA 19:31; ours s3 10:03 | 5x2 = 10 |
| 11 | Hit replays: EA runs low along the boards beside the hitter, then punches in at contact | EA 18:48 | 3x3 = 9 |
| 12 | Line colours: our red and blue are washed out, so the ice looks blank | EA 19:32 | 3x3 = 9 |
| 13 | Glass and ice: EA has reflections of the boards, bright lamp spots, visible glass panes; ours are fainter | EA 18:50 | 2x3 = 6 |
| 14 | Rinkside life: photographers, security, a scorer's table, coaches who move | EA 18:46 | 2x3 = 6 |

## The plan

Sizes: S under a session, M one or two, L three or more. 3D is frozen on 2027-02-01. "Open" means nobody has it yet.

**Stage 1, by 4 January: see the play.** Camera and crowd. Do 1 and 2 together: a lower camera sees more near fans.

| # | Change | Where | Success is | Size, risk, owner |
|---|---|---|---|---|
| 1 | Fans on the camera's side keep their arms down on a hit; hide any near row that covers live ice | `crowdImpostor.ts:173`, `rink3dRenderer.ts:4945`, `arena.ts` near rows | On the 10 hardest hits of seeds 3 and 5, the man hit is never covered | S, low, open |
| 2 | Wide camera on one stand (0, 40 ft up, 97 ft back), 86 ft of ice, no boom | `camera/broadcast.ts` `broadcastPose`, `lzFloor`, `BROADCAST_RIG`; tests in `camera.test.ts` | Puck never out of frame; at least 8 men on average; 4 or fewer under 10% of the time | M, medium (every wide shot changes), open |
| 3 | Drop "held in: closer"; keep the push for big hits. No cuts with the puck in an end zone at normal pace | `camera/director.ts:380` and the live cuts | Net in frame for 95% of end-zone play; live cuts under 0.5 a minute | S, low, open |
| 4 | On replays the goal light runs at about a fifth, and no glass post stands in the behind-net view | `rink3dRenderer.ts:7787`, `camera/replay.ts:39`, `arena.ts:558` | Ice stays white on every goal in both seeds; puck visible crossing the line | S, low, open |

A test of 2, with no other change (video part 9), took men in the picture from 6.1 to 7.2 and time with 4 or fewer from
23% to 16% over the same 20 s. On a near-boards hit it gained no men and showed more fans, so it needs change 1.
The camera also turns about twice as fast; check that it stays comfortable to watch.

**Stage 1 built, 2026-12-24.** First 15 minutes of seeds 3, 5 and 8, live play, Director at the normal pace, before / now
(`stage1-meter.mjs`; before = `&stand=truck&pathbank=0&livecuts=1`):

| | seed 3 | seed 5 | seed 8 |
|---|---|---|---|
| Men in the picture, average | 6.9 / 8.6 | 6.7 / 8.6 | 6.0 / 7.9 |
| Time with 4 or fewer | 19.5 / 1.2% | 18.6 / 1.4% | 26.6 / 5.9% |
| Cuts during live play | 16 / 0 | 26 / 0 | 22 / 0 |
| Pushed in: time under six men | 48 / 0.8% | 58 / 2.4% | 55 / 3.5% |
| Pushed in, puck deep: time without the net | 37 / 8% | 55 / 13% | 39 / 9% |
| Officials tipped over 35 degrees, times | 316 / 3 | 307 / 1 | 296 / 2 |
| Skaters leaning over 45 degrees sideways untouched, times | 904 / 23 | 748 / 21 | 713 / 19 |

Not met: seed 8 (7.9 men, 5.9%), and a push in still loses the net some of the time. The camera turns about twice as fast as before
(fastest tenth 16 degrees a second, was 8). The rows under the wide camera are drawn up to 4 ft lower while it is on
(`NEAR_BOWL_DROP_FT`), because their heads covered the near boards.

**Stage 2, by 17 January: dead time worth watching.** Total time from goal to drop must not grow.

| # | Change | Where | Success is | Size, risk, owner |
|---|---|---|---|---|
| 5 | Follow the scorer to the bench from the ice side, at his shoulder, for 3-4 s, bench soft behind | `rink3dRenderer.ts:485` `GOAL_SEQ`, new pose in `camera/directorCams.ts` | Scorer at least 40% of picture height, no body in the lens on all 14 goals | M, medium, open |
| 6 | One wipe: club colour and crest, 0.8 s, into a replay and out of it. Only for replays | `MatchViewer.tsx` `_startSession`, `_endReplay`; new part in `components/broadcast/` | The jump is fully hidden; works in 2D too | S, low, open |
| 7 | Beaten goalie: two or three moves (head down, look up at the board, tap the post). Crowd shot: people move and the camera drifts | `animCatalog.ts:463`, `choreo.ts`, `crowdImpostor.ts` | No pose held over 1 s in either shot | M, low. Goalie clips after the skater rework settles |
| 8 | Main replay ends low and close from the shooter's side, freezes about 2 s on the release, one true number about him | `camera/replay.ts`, `render2d/broadcast/replayPackage.ts`, `BroadcastOverlays.tsx` | Shooter and goalie both in the frozen frame on 12 of 14 goals; number matches the stats screen | M, medium, open |
| 9 | Use the close draw every time after a goal, a period start or an icing; show both lines from whistle to drop | `camera/director.ts` draws, `BroadcastOverlays.tsx` (reuse `StartingLineup` data) | Men at least 180 pixels tall before the drop; names match the men on the ice | S, low, open |

**Stage 2 is built (2026-12-24).** All five are in, seen on screen in the TV Broadcast look with the new man.

- 5, ride: on (`BENCH_RIDE`), only while his own bench is behind him and nobody is in the lens: 5 of 29 goals (seeds 3, 5, 8, 11).
- 6, wipe: 0.56 s, starts on the picture it leaves (it used to flash two later shots first). Not on the intermission reel.
- 7, goalie: four reactions. Crowd shot after home and road goals.
- 8, freeze: 2 s on the release, one number about the scorer from the season's own stats. **Removed 2026-12-24:** Max tried it in the game and asked for the freeze and the number to go; replays now run through without a stop. Don't bring it back.
- 9, draws: tight shot 4.5 s before the drop with both lines' names, 29 of 32 draws on seeds 3, 5, 8 (was 9 of 32).
- Wingers (Max's drawing): 5-16 deg off the dot for all 135 measured on seeds 3, 5, 8, no crossed sticks, nobody over a hash mark. Before: 54 deg, 128 of 167 crossed.
- Helmet shot: never with a hand or body over more than a tenth of the picture; not planned at all when anyone comes within 6 ft.
- Wide camera, seeds 3, 5, 8: men in the picture 8.64 to 8.73, 8.55 to 8.75, 7.87 to 8.05; net out of a pushed-in picture 8.3 to 1.9%, 13.1 to 1.1%, 9.4 to 2.3%; quickest pans (99th percentile) 28 to 22, 27 to 21, 31 to 26 deg/s; the rare peak is not lower.
- Costs: ordinary drops come about 1 s later, a goal stoppage takes about 10.5 s (was 10.3), the replay build-up is 3.6 s (was 5).

**Stage 3, by 29 January: shapes.** Builds on docs/3D-STUDY-2026-12.md; don't start a second skating system.

| # | Change | Where | Success is | Size, risk, owner |
|---|---|---|---|---|
| 10 | Widen the range of what we have: stands tall in a glide, one full leg extension when he drives, one hand free only in a full sprint | `pose.ts` `skaterPose`, `skaterHabits` | A viewer can sort black shapes into glide, drive and stop; trunk angle varies by 25 deg or more in a game, not 4 | L, high. After the skater model rework (another agent) picks its body |
| 11 | Low tracking view along the boards for hit replays | `camera/replay.ts` `tight` | Both men in frame from 1 s before contact | S, low, open |
| 12 | Stronger red and blue on the ice; ice a little less bright | `iceCanvas.ts:35`; brightness with the arena light | Ice 84-85 at the wide camera | S, low. Colours open; light is the coordinator's |

**After the freeze, or never:** 13 and 14, new faces (another agent has them), bench close-ups.

## For Max to decide

1. **Wide camera from one fixed stand?** My pick: yes. It is still wide, and it looks more like a TV game.
2. **Cuts to other cameras while the puck is live?** My pick: none at normal pace, keep them at lively. EA has none at all.
3. **A wipe around replays?** My pick: yes, short, club colours, replays only. EA's are too long and come too often.
4. **Freeze the goal replay with one number?** My pick: yes, on goals only.
5. **The ride past the bench?** You took bench close-ups out. My pick: try it with the scorer sharp and the bench soft, and
   drop it if the bench still looks bad.
6. **Ice slightly darker?** My pick: yes, a few points, with stronger lines.

## Don't copy

- Marks on the ice and floating skill labels ("pressure" rings, countdowns). They cover the play.
- The same group hug at 10:46, 11:21 and 18:43; the same coach on both benches. Ours vary more.
- Blank benches seconds after a goal, dull dark faces, men who jump from one pose to the next in celebrations.
- Men skating straight into hits, idle defenders, about four hits a minute.
- 15-30 s at every whistle. Ours at 7 s is right for a manager who wants the game to move.
- EA's motion system. Active patents: no learned motion matching, no learned fall predictor.

## Already as good

Sweaters, crests and numbers close up; boards and worn ice paint; the scorer's celebration and the huddle; our close faceoff
view; goal light in the live wide shot; variety in the crowd; clean ice with small name tags; scorebug, lower third, line-ups
and period reels, which exist already (compared from the code, not on screen).

## Bugs found on our side

1. **Fans hide the hit.** Every seat within 70 ft reacts, the camera's side too. `crowdImpostor.ts:173`, `rink3dRenderer.ts:4945`.
2. **Goal light washes out replays.** Strength 900, about 9 ft from the behind-net camera. `rink3dRenderer.ts:1914`, `:7793`.
3. **Glass post in the behind-net replay.** `camera/replay.ts:39` sits just behind the posts from `arena.ts:558`.
4. **A linesman tips almost flat for about 0.3 s** and stands up again. Seed 3 at 9:36. Cause not traced. First suspect is the
   lean into turns, which officials get in full: `rink3dRenderer.ts:6188`.
5. **A skater goes down alone at centre with no hit in the game's events.** Seed 3 at 9:36.8. Cause not traced.
6. Old comment: `render3d-harness/director-reel.mjs` ignores a `style` passed in `--q`, because it sets arenaLights first.

## Not judged

Sound; EA's normal camera options; EA fights, shootout and overtime (none in this game); our overlays in motion; frame rate.
"Men in the picture" for EA is a count by eye, and most of our numbers come from short clips of two games.

Measured with `scripts/dev/render3d-harness/`: `ea-study-measure.py` (cuts, clock, light, camera position),
`ea-study-events.mjs` (our flow), `ea-study-record.mjs` (our clips and the camera test).
